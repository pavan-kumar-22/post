// End-to-end tests of the business flows through the real HTTP API.
//   npm run test:flows
//
// Builds and starts the backend on a spare port, in test mode, using a throwaway
// database schema (commerce_test). Payments open real Cashfree SANDBOX orders;
// "paying" is simulated by marking the payment row PAID. Only what the test
// created is removed afterwards.
import assert from 'node:assert/strict';
import { execSync, spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import net from 'node:net';
import { join } from 'node:path';
import { stripVTControlCharacters } from 'node:util';
import { root } from './apps.mjs';

net.setDefaultAutoSelectFamilyAttemptTimeout(3000);
const backendDir = join(root, 'backend');
process.loadEnvFile(join(backendDir, '.env'));
const pg = createRequire(join(backendDir, 'package.json'))('pg');
// bigint columns hold paise; read them as numbers, as the backend does.
pg.types.setTypeParser(20, Number);

const SCHEMA = 'commerce_test';
const API = 'http://localhost:3969';
if (process.env.CASHFREE_ENV === 'production') {
  throw new Error('Refusing to run: CASHFREE_ENV is production');
}

const env = {
  ...process.env,
  PORT: '3969',
  COMMERCE_SCHEMA: SCHEMA,
  ADMIN_PHONE: '9000000001',
  SMS_MODE: 'test',
  S3_MODE: 'test',
  CASHFREE_ENV: 'sandbox',
  OTP_LIMIT: '10000',
  LOGIN_LIMIT: '10000',
  SERVICE_GST_PERCENT: '0',
  ADVANCE_PERCENT: '40',
  // Keeps the SMS code from reading or writing its saved sessions file.
  VITEST: '1',
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const step = (text) => console.log('ok -', text);

// ---------- database
let db;
const paymentRefs = new Set();
const uploads = [];
async function connect() {
  db = new pg.Client({
    connectionString: process.env.DATABASE_URL,
    connectionTimeoutMillis: 30_000,
  });
  // A dropped connection fails the next query instead of ending the process.
  db.on('error', () => {});
  await db.connect();
}
const sql = (text, values) =>
  db.query(text.replaceAll('~', SCHEMA), values).then((result) => result.rows);

async function cleanUp() {
  await db?.end().catch(() => {});
  await connect();
  const [{ t }] = await sql(`SELECT to_regclass('~.service_payments') AS t`);
  if (t) {
    const rows = await sql(
      `SELECT payment_ref AS ref FROM ~.orders
       UNION SELECT payment_ref FROM ~.service_payments`,
    );
    for (const { ref } of rows) if (ref) paymentRefs.add(ref);
  }
  await db.query('DELETE FROM payment_orders WHERE order_id = ANY($1)', [
    [...paymentRefs],
  ]);
  await db.query(`DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE`);
}

/** Marks the gateway rows paid, as a successful sandbox payment would. */
async function pay(table, column, id) {
  const rows = await sql(
    `SELECT payment_ref FROM ~.${table} WHERE ${column} = $1`,
    [id],
  );
  for (const { payment_ref: ref } of rows) {
    paymentRefs.add(ref);
    await db.query(
      `UPDATE payment_orders SET status = 'PAID' WHERE order_id = $1`,
      [ref],
    );
  }
}

// ---------- HTTP
async function call(method, path, { token, body, expect, retry = 2 } = {}) {
  const response = await fetch(API + path, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(token && { authorization: `Bearer ${token}` }),
    },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(60_000),
  });
  // The payment sandbox is sometimes unreachable for a moment.
  if ([502, 503].includes(response.status) && retry > 0) {
    await sleep(3000);
    return call(method, path, { token, body, expect, retry: retry - 1 });
  }
  const type = response.headers.get('content-type') ?? '';
  const data = type.includes('application/pdf')
    ? Buffer.from(await response.arrayBuffer())
    : await response.json().catch(() => null);
  const ok = expect ? response.status === expect : response.ok;
  assert.ok(
    ok,
    `${method} ${path} -> ${response.status} ${JSON.stringify(data)?.slice(0, 400)}`,
  );
  return data;
}

async function otp(request) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await request();
    } catch (error) {
      // A phone can ask for a new code only every 30 seconds.
      if (attempt > 6 || !String(error).includes('429')) throw error;
      await sleep(6000);
    }
  }
}
async function signIn(phone) {
  const { sessionId, testOtp } = await otp(() =>
    call('POST', '/auth/otp', { body: { phone } }),
  );
  return call('POST', '/auth/login', {
    body: { sessionId, otp: testOtp, name: `User ${phone.slice(-2)}` },
  });
}

// ---------- processes
const children = [];
async function startAll() {
  const busy = await new Promise((resolve) => {
    const socket = net.connect({ port: 3969, host: '127.0.0.1' });
    socket.once('connect', () => resolve(!!socket.destroy()));
    socket.once('error', () => resolve(false));
  });
  if (busy) throw new Error('Port 3969 is busy');
  execSync('npm run build', { cwd: backendDir, stdio: 'pipe' });
  if (!existsSync(join(backendDir, 'dist/main.js'))) {
    throw new Error('The build wrote nothing');
  }
  const child = spawn(process.execPath, ['dist/main.js'], {
    cwd: backendDir,
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.log = '';
  for (const stream of [child.stdout, child.stderr]) {
    stream.on('data', (chunk) => {
      child.log = (child.log + chunk).slice(-4000);
    });
  }
  children.push(child);
  for (let i = 0; i < 90; i++) {
    if (/successfully started/.test(child.log)) return sleep(500);
    if (child.exitCode !== null) break;
    await sleep(1000);
  }
  throw new Error(`The backend did not start\n${child.log}`);
}

// ---------- the scenarios
const place = {
  street: '1 MG Road',
  city: 'Vijayawada',
  state: 'Andhra Pradesh',
  pincode: '520001',
  lat: 16.5062,
  lng: 80.648,
};
const address = {
  ...place,
  name: 'Test Buyer',
  phone: '9000000002',
  pincode: '520002',
  lng: 80.695,
};

async function run() {
  const admin = await signIn('9000000001');
  const customer = await signIn('9000000002');
  assert.deepEqual(admin.user.roles, ['ADMIN']);
  const A = { token: admin.token };
  const C = { token: customer.token };
  const asAdmin = (method, path, body, expect) =>
    call(method, path, { ...A, body, expect });
  const asCustomer = (method, path, body, expect) =>
    call(method, path, { ...C, body, expect });
  await asCustomer('GET', '/admin/summary', undefined, 403);
  await call('GET', '/enquiries', { expect: 401 });
  const [{ count }] = await sql(
    'SELECT count(*)::int AS count FROM ~.schema_migrations',
  );
  assert.equal(count, 8);
  step('sign in, roles, database migrations');

  const config = (patch) => asAdmin('PATCH', '/admin/app-config', patch);
  for (const path of ['/products', '/shop/orders', '/pos/bills', '/delivery/mode']) {
    await call('GET', path, { token: customer.token, expect: 404 });
  }
  step('shop and courier addresses are switched off');

  // ----- a customer request with details and photos
  const form = new FormData();
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
    'base64',
  );
  form.append('file', new Blob([png], { type: 'image/png' }), 'site.png');
  const uploaded = await fetch(`${API}/uploads`, {
    method: 'POST',
    headers: { authorization: `Bearer ${customer.token}` },
    body: form,
  }).then((r) => r.json());
  assert.match(uploaded.url, /^\/files\/uploads\/[0-9a-f-]{36}\.png$/);
  uploads.push(uploaded.key);
  const shown1 = await fetch(API + uploaded.url);
  assert.equal(shown1.headers.get('content-type'), 'image/png');
  assert.equal((await fetch(`${API}/files/uploads/..%2F..%2F.env`)).status, 404);

  const { lat, lng, ...noMap } = address;
  const request = (extra) =>
    asCustomer('POST', '/enquiries', {
      category: 'FENCING',
      description: 'Fence around the farm',
      address: noMap,
      details: {
        workType: 'Chain-link fencing',
        length: 200,
        height: 5,
        material: 'GI wire',
      },
      photos: [{ kind: 'SITE', url: uploaded.url }],
      ...extra,
    });
  const asked = await request();
  const second1 = await request();
  assert.match(asked.requestNo, /^REQ-\d{4}-\d{4}$/);
  assert.notEqual(asked.requestNo, second1.requestNo);
  const stored = await asAdmin('GET', `/enquiries/${asked.id}`);
  assert.equal(stored.details.length, 200);
  assert.equal(stored.details.jobType, 'NEW');
  assert.equal(stored.photos[0].url, uploaded.url);
  step('customer request: number, sizes, photos; no map position needed');


  // ----- direct service job
  const staffUser = await asAdmin('POST', '/admin/staff', {
    phone: '9000000004',
    name: 'Field Ravi',
  });
  const staff = await signIn('9000000004');
  const S = (method, path, body, expect) =>
    call(method, path, { token: staff.token, body, expect });
  const sheet = await asAdmin('POST', '/admin/service-items', {
    category: 'ROOFING',
    name: 'Roofing sheet work',
    nameTe: 'రేకుల పని',
    unit: 'SQFT',
    ratePaise: 12_000,
    materialCostPaise: 7000,
    labourCostPaise: 1500,
    materials: [
      {
        name: 'Sheet 12 ft',
        unit: 'sheet',
        basis: 'SHEETS',
        value: 3.5,
        value2: 12,
        unitCostPaise: 200_000,
      },
      {
        name: 'Screws',
        unit: 'nos',
        basis: 'PER_UNIT',
        value: 0.5,
        unitCostPaise: 300,
      },
    ],
  });
  const shown = await call('GET', '/service-items');
  assert.ok(shown.every((i) => !('materialCostPaise' in i) && !i.materials));
  await config({ serviceGstPercent: 18 });
  const sizes = [
    { serviceItemId: sheet.id, lengthFt: 20, widthFt: 12, qty: 1 },
  ];
  const lines = [
    ...sizes,
    { description: 'Transport', qty: 1, ratePaise: 120_000 },
  ];
  const estimate = await call('POST', '/estimate', { body: { lines } });
  assert.equal(estimate.totalPaise, 3_540_000);
  assert.ok(estimate.lines.every((l) => !('costPaise' in l)));
  step('rate card, feet calculator and GST; costs hidden from the public');

  const roofSheet = await asAdmin('POST', '/admin/materials', {
    name: 'Test sheet',
    nameTe: 'రేకు',
    unit: 'sheet',
    costPaise: 100_000,
  });
  const shed = await asAdmin('POST', '/admin/service-items', {
    category: 'ROOFING',
    name: 'Test shed repair',
    nameTe: 'షెడ్డు మరమ్మత్తు',
    unit: 'SQFT',
    jobType: 'REPAIR',
    priceMethod: 'COST_PLUS',
    marginBps: 2000,
    transportPaise: 50_000,
    materialCostPaise: 0,
    labourCostPaise: 1000,
    materials: [
      {
        name: 'Sheet',
        unit: 'sheet',
        basis: 'FORMULA',
        formula: 'ceil(length / 3.5) * ceil(width / 12) * qty',
        materialId: roofSheet.id,
        customerCanSupply: true,
      },
    ],
    questions: [
      { key: 'leak', label: 'Where does it leak?', type: 'TEXT' },
      { key: 'power', label: 'Power at site', type: 'YES_NO', ask: 'STAFF' },
    ],
  });
  await asAdmin(
    'POST',
    '/admin/service-items',
    { ...shed, materials: [{ name: 'x', unit: 'nos', basis: 'FORMULA', formula: 'process.exit()' }] },
    400,
  );
  const publicShed = (await asCustomer('GET', '/service-items')).find(
    (item) => item.id === shed.id,
  );
  assert.deepEqual(publicShed.questions.map((q) => q.key), ['leak']);
  assert.deepEqual(publicShed.customerOptions.map((o) => o.name), ['Sheet']);
  for (const secret of ['materials', 'marginBps', 'labourCostPaise']) {
    assert.ok(!(secret in publicShed), secret);
  }
  const size = { serviceItemId: shed.id, lengthFt: 20, widthFt: 12, qty: 1 };
  const quoteFor = async (line) =>
    (await asAdmin('POST', '/admin/price-preview', { lines: [line] })).lines[0];
  // 6 sheets + 240 sq ft labour + transport, plus 20%.
  const ours = await quoteFor(size);
  assert.equal(ours.costPaise, 890_000);
  assert.equal(ours.amountPaise, 1_068_000);
  await asAdmin('PATCH', `/admin/materials/${roofSheet.id}`, { costPaise: 110_000 });
  assert.equal((await quoteFor(size)).costPaise, 950_000);
  const theirs = await asCustomer('POST', '/estimate', {
    lines: [{ ...size, customerMaterials: ['Sheet'] }],
  });
  assert.equal(theirs.lines[0].amountPaise, 348_000);
  assert.deepEqual(theirs.lines[0].customerSupplies.map((m) => m.qty), [6]);
  assert.ok(!('materials' in theirs.lines[0]));
  step('service creation: material price list, formula, cost plus, own material');

  const enquire = (description) =>
    asCustomer('POST', '/enquiries', {
      category: 'ROOFING',
      description,
      address,
      estimate: sizes,
    });
  const job = await enquire('Shed roof sheets');
  const get = (as = asCustomer) => as('GET', `/enquiries/${job.id}`);
  await asAdmin('POST', `/admin/enquiries/${job.id}/assign`, {
    staffId: staffUser.id,
    visitAt: '2026-12-05T10:00:00+05:30',
  });
  await S('POST', `/staff/jobs/${job.id}/measurements`, {
    items: [{ name: 'Roof', lengthFt: 20, widthFt: 12, qty: 1 }],
  });
  await S('POST', `/staff/jobs/${job.id}/quote`, { lines });
  assert.equal((await get()).quote, null);
  await asAdmin('POST', `/admin/enquiries/${job.id}/send-quote`);
  await asCustomer('POST', `/enquiries/${job.id}/approve`);
  const jobPay = (id, expect) =>
    asCustomer('POST', `/enquiries/${id}/pay`, undefined, expect);
  await jobPay(job.id, 409);
  const sign = async (id) => {
    const code = await otp(() =>
      asCustomer('POST', `/enquiries/${id}/contract/otp`),
    );
    await asCustomer('POST', `/enquiries/${id}/contract/sign`, {
      sessionId: code.sessionId,
      otp: code.testOtp,
    });
  };
  await sign(job.id);
  const contract = await asCustomer(
    'GET',
    `/pdf/enquiries/${job.id}/contract`,
  );
  assert.equal(contract.subarray(0, 4).toString(), '%PDF');
  step('no advance before the contract is signed with a code');

  const stages = (percents, expect) =>
    asAdmin(
      'POST',
      `/admin/enquiries/${job.id}/milestones`,
      {
        milestones: percents.map((percent, i) => ({
          title: `Stage ${i + 1}`,
          percent,
        })),
      },
      expect,
    );
  await stages([40, 30], 400);
  await stages([40, 30, 30]);
  const advance = await jobPay(job.id);
  assert.equal(advance.amountPaise, 1_416_000);
  assert.equal(
    (await jobPay(job.id)).paymentSessionId,
    advance.paymentSessionId,
  );
  const [{ open }] = await sql(
    'SELECT count(*)::int AS open FROM ~.service_payments',
  );
  assert.equal(open, 1);
  await stages([50, 50], 409);
  await pay('service_payments', 'enquiry_id', job.id);
  assert.equal((await get()).status, 'ADVANCE_PAID');
  const balance = async (account, party) => {
    const [row] = await sql(
      `SELECT COALESCE(sum(credit_paise - debit_paise), 0)::int AS value
         FROM ~.ledger_entries
        WHERE account = $1 AND ($2::uuid IS NULL OR party_id = $2)`,
      [account, party ?? null],
    );
    return row.value;
  };
  assert.equal(await balance('SERVICE_INCOME'), 0);
  step('one payment per stage; advance held until work is approved');

  const progress = (percent) =>
    S('POST', `/staff/jobs/${job.id}/progress`, {
      note: `Done ${percent}`,
      percent,
    });
  await progress(50);
  const stage1 = (await get(asAdmin)).milestones[0];
  const approve = (expect) =>
    asAdmin(
      'POST',
      `/admin/enquiries/${job.id}/milestones/${stage1.id}/approve`,
      undefined,
      expect,
    );
  await approve();
  await approve(409);
  assert.equal(await balance('SERVICE_INCOME'), 1_200_000);
  assert.equal(await balance('GST_PAYABLE'), 216_000);
  const second = await jobPay(job.id);
  assert.equal(second.amountPaise, 1_062_000);
  await pay('service_payments', 'enquiry_id', job.id);
  await get();
  await progress(100);
  await asAdmin('POST', `/admin/enquiries/${job.id}/inspection`);
  const forStaff = await get(S);
  assert.deepEqual(forStaff.materialList, [
    { name: 'Sheet 12 ft', unit: 'sheet', qty: 6 },
    { name: 'Screws', unit: 'nos', qty: 120 },
  ]);
  const final = await jobPay(job.id);
  assert.equal(final.amountPaise, 1_062_000);
  await pay('service_payments', 'enquiry_id', job.id);
  const closed = await get();
  assert.equal(closed.status, 'CLOSED');
  assert.equal(closed.materialList, undefined);
  assert.equal(await balance('SERVICE_INCOME'), 3_000_000);
  assert.equal(await balance('GST_PAYABLE'), 540_000);
  await S('POST', `/staff/jobs/${job.id}/expenses`, {
    type: 'MATERIAL',
    amountPaise: 1_800_000,
    note: 'Sheets',
  });
  const costing = await asAdmin(
    'GET',
    `/admin/enquiries/${job.id}/costing`,
  );
  assert.equal(costing.actualCostPaise, 1_800_000);
  const overview = await asAdmin('GET', '/admin/commissions');
  assert.ok(overview.totals.directServiceMarginPaise > 0);
  step('stages released on approval; job income separate from commission');

  // ----- a design with a photo, estimated by the customer, quoted by admin
  const picture = new FormData();
  picture.append('file', new Blob([png], { type: 'image/png' }), 'gate.png');
  const photo = await fetch(`${API}/uploads`, {
    method: 'POST',
    headers: { authorization: `Bearer ${admin.token}` },
    body: picture,
  }).then((r) => r.json());
  uploads.push(photo.key);
  const design = await asAdmin('POST', '/admin/service-items', {
    category: 'FENCING',
    name: 'Test gate design',
    unit: 'SQFT',
    ratePaise: 20_000,
    materialCostPaise: 12_000,
    labourCostPaise: 3_000,
    images: [photo.url],
  });
  await asAdmin('PATCH', `/admin/service-items/${design.id}`, {
    images: ['javascript:alert(1)'],
  }, 400);
  const onSite = (await call('GET', '/service-items')).find(
    (item) => item.id === design.id,
  );
  assert.deepEqual(onSite.images, [photo.url]);
  assert.ok(!('materialCostPaise' in onSite));
  const wanted = { serviceItemId: design.id, lengthFt: 10, widthFt: 6, qty: 1 };
  const chosen = await request({ estimate: [wanted] });
  const received = await asAdmin('GET', `/enquiries/${chosen.id}`);
  const [line] = received.estimate.lines;
  assert.equal(line.serviceItemId, design.id);
  assert.equal(line.amountPaise, 1_200_000);
  assert.ok(!('costPaise' in line));
  await asAdmin('POST', `/admin/enquiries/${chosen.id}/quote`, {
    lines: [wanted],
  });
  const worked = await asAdmin('GET', `/admin/enquiries/${chosen.id}/costing`);
  assert.equal(worked.estimatedProfitPaise, 300_000);
  step('design with photo: customer estimate reaches admin and becomes a quote');

  // ----- the usual contract: measure, quote, sign, 10/60/30 by bank.
  // GST of 18% is still set, so Rs 1,00,000 of work is Rs 1,18,000.
  const own = `/admin/enquiries/${second1.id}`;
  await asAdmin('POST', `${own}/measurements`, {
    items: [{ name: 'Boundary', lengthFt: 210, qty: 1 }],
  });
  await asAdmin('POST', `${own}/quote`, {
    lines: [{ description: 'Complete fence', qty: 1, ratePaise: 10_000_000 }],
  });
  await asAdmin('POST', `${own}/send-quote`);
  await asCustomer('POST', `/enquiries/${second1.id}/approve`);
  const record = (amountPaise, expect) =>
    asAdmin(
      'POST',
      `${own}/payments`,
      { method: 'BANK', reference: 'UTR-1', amountPaise },
      expect,
    );
  await record(1_000_000, 409);
  const code = await otp(() =>
    asCustomer('POST', `/enquiries/${second1.id}/contract/otp`),
  );
  await asCustomer('POST', `/enquiries/${second1.id}/contract/sign`, {
    sessionId: code.sessionId,
    otp: code.testOtp,
  });
  const view = () => asAdmin('GET', `/enquiries/${second1.id}`);
  assert.deepEqual(
    (await view()).milestones.map((m) => m.amountPaise),
    [1_180_000, 7_080_000, 3_540_000],
  );
  await record(5, 400);
  await record(1_180_000);
  const work = (percent, expect) =>
    call('POST', `/staff/jobs/${second1.id}/progress`, {
      token: crew.token,
      body: { note: `Done ${percent}`, percent },
      expect,
    });
  await asAdmin('POST', '/admin/staff', { phone: '9000000008', name: 'Crew' });
  const crew = await signIn('9000000008');
  const people = await asAdmin('GET', '/admin/staff');
  await sql('UPDATE ~.enquiries SET staff_id = $2 WHERE id = $1', [
    second1.id,
    people.find((p) => p.phone.endsWith('9000000008')).id,
  ]);
  await work(50, 409);
  await record(7_080_000);
  const orderBody = {
    supervisorId: people.find((p) => p.phone.endsWith('9000000008')).id,
    crew: ['Raju', 'Suresh'],
    startOn: '2026-12-10',
    expectedOn: '2026-12-20',
  };
  await asAdmin('POST', `${own}/work-order`, { ...orderBody, expectedOn: '2026-12-01' }, 400);
  const created = await asAdmin('POST', `${own}/work-order`, orderBody);
  assert.match(created.workOrderNo, /^WO-\d{4}-\d{4}$/);
  const changed = await asAdmin('POST', `${own}/work-order`, { ...orderBody, crew: ['Raju'] });
  assert.equal(changed.workOrderNo, created.workOrderNo);
  await asAdmin('POST', `${own}/hold`, { hold: true }, 400);
  await asAdmin('POST', `${own}/hold`, { hold: true, reason: 'Rain for a week' });
  await work(50, 409);
  assert.equal((await view()).onHold, true);
  await asAdmin('POST', `${own}/hold`, { hold: false });
  await work(50);
  const ordered = await view();
  assert.equal(ordered.workOrderNo, created.workOrderNo);
  assert.deepEqual(ordered.crew, ['Raju']);
  assert.equal(ordered.startOn, '2026-12-10');
  assert.equal(ordered.supervisorName, 'Crew');
  assert.equal((await view()).milestones[2].status, 'LOCKED');
  await record(3_540_000, 409);
  await work(100);
  await asAdmin('POST', `${own}/inspection`);
  await record(3_540_000);
  const done = await view();
  assert.equal(done.status, 'CLOSED');
  assert.ok(done.milestones.every((m) => m.status === 'PAID'));
  assert.ok(done.payments.every((p) => p.method === 'BANK'));
  const shared = await asAdmin('POST', `${own}/quote-shared`);
  assert.ok(shared.sharedAt);
  const seen = await asCustomer('GET', `/enquiries/${second1.id}`);
  assert.ok(seen.quotations[0].viewedAt);
  const [{ id: paymentId }] = await sql(
    'SELECT id FROM ~.service_payments WHERE enquiry_id = $1 ORDER BY created_at',
    [second1.id],
  );
  const receipt = await asCustomer(
    'GET',
    `/pdf/enquiries/${second1.id}/payments/${paymentId}`,
  );
  assert.equal(receipt.subarray(0, 4).toString(), '%PDF');
  await asCustomer(
    'GET',
    `/pdf/enquiries/${second1.id}/payments/${randomUUID()}`,
    undefined,
    404,
  );
  const report = await asAdmin('GET', '/admin/reports');
  assert.ok(report.funnel.contracts >= 1);
  assert.ok(report.money.collectedPaise >= 11_800_000);
  const mine = report.jobs.find((job) => job.requestNo === done.requestNo);
  assert.equal(mine.salesPaise, 10_000_000);
  assert.equal(mine.costIs, 'EXPECTED');
  assert.equal(
    report.profit.profitPaise,
    report.jobs.reduce((sum, job) => sum + job.profitPaise, 0),
  );
  const none = await asAdmin('GET', '/admin/reports?from=2000-01-01&to=2000-01-02');
  assert.equal(none.funnel.requests, 0);
  await asAdmin('GET', '/admin/reports?from=bad', undefined, 400);
  await asCustomer('GET', '/admin/reports', undefined, 403);
  const board = await asAdmin('GET', '/admin/overview');
  assert.ok(board.collectedPaise >= 11_800_000);
  assert.ok(board.statuses.some((row) => row.status === 'CLOSED'));
  await asAdmin('POST', `${own}/progress`, { note: 'x', percent: 10 }, 409);
  await asCustomer('GET', '/admin/overview', undefined, 403);
  step('10 / 60 / 30 contract: no work before 60%, balance after completion');

  const [books] = await sql(
    `SELECT sum(debit_paise)::int AS debit, sum(credit_paise)::int AS credit
       FROM ~.ledger_entries`,
  );
  assert.equal(books.debit, books.credit);
  const unbalanced = await sql(
    `SELECT txn_id FROM ~.ledger_entries GROUP BY txn_id
     HAVING sum(debit_paise) <> sum(credit_paise)`,
  );
  assert.equal(unbalanced.length, 0);
  await asCustomer('POST', '/auth/logout', undefined, 204);
  await asCustomer('GET', '/auth/me', undefined, 401);
  step('every ledger transaction balances');
}

let failed = false;
try {
  await cleanUp();
  await startAll();
  await run();
  console.log('ALL FLOWS PASSED');
} catch (error) {
  failed = true;
  console.error(`\nFAILED: ${error.message}`);
  await sleep(500);
  for (const child of children) {
    // Show each error and the lines after it, without colour codes.
    const lines = stripVTControlCharacters(child.log).split('\n');
    const at = lines.findLastIndex((line) => line.includes('ERROR'));
    if (at >= 0) console.error(lines.slice(at, at + 12).join('\n'));
  }
} finally {
  for (const child of children) child.kill();
  for (const key of uploads) rmSync(join(backendDir, key), { force: true });
  await cleanUp().catch((error) =>
    console.error(`Clean-up failed: ${error.message}`),
  );
  await db?.end().catch(() => {});
  console.log('test data removed');
  process.exit(failed ? 1 : 0);
}
