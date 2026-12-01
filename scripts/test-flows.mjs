// End-to-end tests of the business flows through the real HTTP API.
//   npm run test:flows
//
// Starts the backend and the services it needs on spare ports, in test mode,
// using a throwaway database schema (commerce_test). Payments open real Cashfree
// SANDBOX orders; "paying" is simulated by marking the payment row PAID. Only
// what the test created is removed afterwards.
import assert from 'node:assert/strict';
import { execSync, spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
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
const SERVICES = [
  ['payment-service', 'PAYMENT_SERVICE_PORT', 4971],
  ['shipping-service', 'SHIPPING_SERVICE_PORT', 4973],
  ['maps-service', 'MAPS_SERVICE_PORT', 4975],
  ['delhivery-service', 'DELHIVERY_SERVICE_PORT', 4976],
  ['uber-service', 'UBER_SERVICE_PORT', 4977],
  ['sms-service', 'SMS_SERVICE_PORT', 4979],
  ['pdf-service', 'PDF_SERVICE_PORT', 4981],
];

if (process.env.CASHFREE_ENV === 'production') {
  throw new Error('Refusing to run: CASHFREE_ENV is production');
}

const env = {
  ...process.env,
  PORT: '3969',
  COMMERCE_SCHEMA: SCHEMA,
  ADMIN_PHONE: '9000000001',
  SMS_MODE: 'test',
  GOOGLE_MAPS_MODE: 'test',
  UBER_MODE: 'test',
  DELHIVERY_MODE: 'test',
  SHIPROCKET_MODE: 'test',
  CASHFREE_ENV: 'sandbox',
  SERVICE_GST_PERCENT: '0',
  ADVANCE_PERCENT: '40',
  // Keeps the SMS service from reading or writing its saved sessions file.
  VITEST: '1',
  ...Object.fromEntries(
    SERVICES.flatMap(([, name, port]) => [
      [name, String(port)],
      [name.replace('_PORT', '_HOST'), '127.0.0.1'],
    ]),
  ),
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const step = (text) => console.log('ok -', text);

// ---------- database
let db;
const paymentRefs = new Set();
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
  for (const port of [3969, ...SERVICES.map(([, , port]) => port)]) {
    const busy = await new Promise((resolve) => {
      const socket = net.connect({ port, host: '127.0.0.1' });
      socket.once('connect', () => resolve(!!socket.destroy()));
      socket.once('error', () => resolve(false));
    });
    if (busy) throw new Error(`Port ${port} is busy`);
  }
  const folders = [
    backendDir,
    ...SERVICES.map(([name]) => join(root, 'microservices', name)),
  ];
  for (const folder of folders) {
    execSync('npm run build', { cwd: folder, stdio: 'pipe' });
    if (!existsSync(join(folder, 'dist/main.js'))) {
      throw new Error(`Build wrote nothing in ${folder}`);
    }
    const child = spawn(process.execPath, ['dist/main.js'], {
      cwd: folder,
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
  }
  for (let i = 0; i < 90; i++) {
    const up = children.every((c) => /listening|successfully/.test(c.log));
    if (up) return sleep(500);
    await sleep(1000);
  }
  throw new Error('Not every app started');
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
  await call('GET', '/orders', { expect: 401 });
  const [{ count }] = await sql(
    'SELECT count(*)::int AS count FROM ~.schema_migrations',
  );
  assert.equal(count, 2);
  step('sign in, roles, database migrations');

  const category = await asAdmin('POST', '/admin/categories', {
    name: 'Hardware',
    commissionBps: 800,
  });
  const makeShop = async (phone, name, commissionBps) => {
    await asAdmin('POST', '/admin/shops', {
      ...place,
      name,
      phone,
      ownerPhone: phone,
      commissionBps,
    });
    const owner = await signIn(phone);
    const product = await call('POST', '/shop/products', {
      token: owner.token,
      body: {
        categoryId: category.id,
        name: `${name} item`,
        pricePaise: 50_000,
        weightGrams: 400,
        openingStock: 10,
        gstBps: 1800,
      },
    });
    return { token: owner.token, productId: product.id };
  };
  const shop = await makeShop('9000000003', 'Shop A', 700);
  const other = await makeShop('9000000005', 'Shop B', 800);
  const stock = async () => {
    const [row] = await sql(
      'SELECT on_hand, reserved FROM ~.stock WHERE product_id = $1',
      [shop.productId],
    );
    return row;
  };

  // ----- counter sales
  const bill = {
    clientUuid: randomUUID(),
    billNo: 'A-1',
    paymentMode: 'CASH',
    items: [{ productId: shop.productId, qty: 3, unitPricePaise: 50_000 }],
  };
  const sync = (who, bills) =>
    call('POST', '/pos/sync', { token: who.token, body: { bills } });
  const [first, again] = await Promise.all([
    sync(shop, [bill]),
    sync(shop, [bill]),
  ]);
  const results = [...first.bills, ...again.bills];
  assert.equal(results.filter((r) => !r.duplicate).length, 1);
  assert.equal((await sync(shop, [bill])).bills[0].duplicate, true);
  assert.equal((await stock()).on_hand, 7);
  const [saved] = await sql('SELECT * FROM ~.pos_bills');
  assert.equal(saved.total_paise, 150_000);
  assert.equal(saved.tax_paise, 22_881);
  const foreign = await sync(other, [
    {
      ...bill,
      items: [{ productId: other.productId, qty: 1, unitPricePaise: 50_000 }],
    },
  ]);
  assert.equal(foreign.bills[0].duplicate, false);
  const cheap = await sync(shop, [
    {
      ...bill,
      clientUuid: randomUUID(),
      billNo: 'A-2',
      items: [{ productId: shop.productId, qty: 20, unitPricePaise: 40_000 }],
    },
  ]);
  assert.equal(cheap.bills[0].priceDifferences.length, 1);
  assert.equal(cheap.bills[0].hasStockConflict, true);
  assert.equal((await stock()).on_hand, 0);
  await call('POST', `/shop/products/${shop.productId}/stock`, {
    token: shop.token,
    body: { qty: 7, reason: 'recount' },
  });
  step('counter bills sync once; stock conflicts and price changes flagged');

  // ----- online orders
  const items = (qty) => [{ productId: shop.productId, qty }];
  const [option] = await asCustomer('POST', '/checkout/options', {
    items: items(2),
    address,
  });
  assert.deepEqual(option.delivery.map((d) => d.method).sort(), [
    'DELHIVERY',
    'PICKUP',
    'SHIPROCKET',
    'SHOP',
    'UBER',
  ]);
  assert.equal(option.subtotalPaise, 84_746);
  assert.equal(option.taxPaise, 15_254);
  const place1 = async (qty, method) => {
    const order = await asCustomer('POST', '/orders', {
      items: items(qty),
      address,
      delivery: { [option.shopId]: method },
    });
    return order.orderId;
  };
  const orderState = (id) => asCustomer('GET', `/orders/${id}`);
  const shopOrderId = async (orderId) => (await orderState(orderId)).shops[0].id;
  const act = (id, action, expect) =>
    call('POST', `/shop/orders/${id}`, {
      token: shop.token,
      body: { action },
      expect,
    });
  const buy = async (qty, method = 'PICKUP') => {
    const orderId = await place1(qty, method);
    await pay('orders', 'id', orderId);
    assert.equal((await orderState(orderId)).status, 'PAID');
    return { orderId, id: await shopOrderId(orderId) };
  };
  const deliver = async ({ id }, method = 'PICKUP') => {
    await act(id, 'accept');
    await act(id, 'pack');
    if (method !== 'PICKUP') await act(id, 'dispatch');
    await act(id, 'deliver');
    await act(id, 'deliver', 409);
  };
  const age = (id, days) =>
    sql(
      `UPDATE ~.shop_orders
          SET delivered_at = now() - make_interval(days => $2) WHERE id = $1`,
      [id, days],
    );

  const first1 = await place1(2, 'UBER');
  assert.deepEqual(await stock(), { on_hand: 7, reserved: 2 });
  assert.equal((await orderState(first1)).status, 'PENDING_PAYMENT');
  await asCustomer(
    'POST',
    '/orders',
    { items: items(6), address, delivery: { [option.shopId]: 'PICKUP' } },
    400,
  );
  await pay('orders', 'id', first1);
  assert.equal((await orderState(first1)).status, 'PAID');
  assert.deepEqual(await stock(), { on_hand: 5, reserved: 0 });
  const orderA = { orderId: first1, id: await shopOrderId(first1) };
  await act(orderA.id, 'dispatch', 409);
  await deliver(orderA, 'UBER');
  let summary = await call('GET', '/shop/summary', { token: shop.token });
  assert.equal(summary.commissionPaise, 5932);
  assert.equal(summary.payablePaise, 94_068);
  const invoice = await asCustomer('GET', `/pdf/orders/${first1}`);
  assert.equal(invoice.subarray(0, 4).toString(), '%PDF');
  step('online order: GST inside price, held stock, commission, invoice PDF');

  // ----- return window, part return, settlement
  const shopRow = (await asAdmin('GET', '/admin/shops')).find(
    (s) => s.name === 'Shop A',
  );
  const settle = (expect) =>
    asAdmin(
      'POST',
      '/admin/settlements/run',
      { partyType: 'SHOP', partyId: shopRow.id },
      expect,
    );
  await settle(400);
  const returnItem = (id, qty, expect) =>
    asCustomer(
      'POST',
      `/shop-orders/${id}/return`,
      { reason: 'Damaged', items: [{ productId: shop.productId, qty }] },
      expect,
    );
  await returnItem(orderA.id, 3, 400);
  const part = await returnItem(orderA.id, 1);
  assert.equal(part.refundPaise, 50_000);
  await returnItem(orderA.id, 1, 409);
  await age(orderA.id, 8);
  await settle(400);
  const resolved = await asAdmin(
    'POST',
    `/admin/returns/${part.id}/resolve`,
    { approve: true },
  );
  assert.equal(resolved.commissionReversedPaise, 2966);
  assert.equal((await stock()).on_hand, 6);
  const paid1 = await settle();
  assert.equal(paid1.grossPaise, 100_000);
  assert.equal(paid1.commissionPaise, 5932);
  assert.equal(paid1.refundsPaise, 47_034);
  assert.equal(paid1.netPayablePaise, 47_034);
  await settle(400);
  await asAdmin('POST', `/admin/settlements/${paid1.id}/pay`, {
    payoutRef: 'BANK-1',
  });
  let overview = await asAdmin('GET', '/admin/commissions');
  assert.equal(overview.totals.totalCommissionPaise, 2966);
  step('part return restocks and reverses its share; settlement matches ledger');

  const late = await buy(1);
  await deliver(late);
  await age(late.id, 8);
  await returnItem(late.id, 1, 409);
  step('return refused after the return time');

  // A return approved after payout is taken from the next settlement.
  await settle(); // pays "late": 50,000 - 7% of 42,373
  const config = (patch) => asAdmin('PATCH', '/admin/app-config', patch);
  await config({ returnWindowDays: 30 });
  const back = await returnItem(late.id, 1);
  await asAdmin('POST', `/admin/returns/${back.id}/resolve`, {
    approve: true,
  });
  await config({ returnWindowDays: 7 });
  await settle(400);
  const next = await buy(2);
  await deliver(next);
  await age(next.id, 8);
  const paid3 = await settle();
  assert.equal(paid3.netPayablePaise, 94_068 - 47_034);
  step('a return after payout is deducted from the next settlement');

  // ----- accept time and refunds
  const slow = await buy(1);
  await asAdmin('POST', `/admin/shop-orders/${slow.id}/cancel`, undefined, 409);
  await sql(
    `UPDATE ~.shop_orders SET accept_by = now() - interval '1 minute'
      WHERE id = $1`,
    [slow.id],
  );
  const listed = await asAdmin('GET', '/admin/orders');
  const overdue = listed.find((o) => o.id === slow.orderId).shops[0].overdue;
  assert.equal(overdue, true);
  const before = (await stock()).on_hand;
  await asAdmin('POST', `/admin/shop-orders/${slow.id}/cancel`);
  assert.equal((await stock()).on_hand, before + 1);
  const refund = (amountPaise, expect) =>
    asAdmin(
      'POST',
      `/admin/orders/${slow.orderId}/refund`,
      { amountPaise, reference: 'UPI-1' },
      expect,
    );
  await refund(50_001, 409);
  assert.equal((await refund(50_000)).refundDuePaise, 0);
  await refund(1, 409);
  step('late order cancelled, stock returned, refund recorded once');

  const expiring = await place1(1, 'PICKUP');
  await sql(
    `UPDATE ~.orders SET reserved_until = now() - interval '1 minute'
      WHERE id = $1`,
    [expiring],
  );
  const held = (await stock()).on_hand;
  await place1(held, 'PICKUP');
  assert.equal((await orderState(expiring)).status, 'EXPIRED');
  await pay('orders', 'id', expiring);
  assert.equal((await orderState(expiring)).status, 'REFUND_DUE');
  step('unpaid stock released; late payment without stock marked for refund');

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
  overview = await asAdmin('GET', '/admin/commissions');
  assert.ok(overview.totals.directServiceMarginPaise > 0);
  const shopOnly = overview.totals.totalCommissionPaise;
  assert.equal(shopOnly, overview.totals.ecommerceCommissionPaise);
  step('stages released on approval; job income separate from commission');

  // ----- dealer jobs
  const makeDealer = async (phone, businessName) => {
    const dealer = await asAdmin('POST', '/admin/dealers', {
      phone,
      businessName,
      city: 'Vijayawada',
      pincode: '520001',
      lat: 16.5,
      lng: 80.65,
      categories: ['ROOFING'],
      commissionBps: 1000,
    });
    return { id: dealer.id, token: (await signIn(phone)).token };
  };
  const one = await makeDealer('9000000006', 'Dealer One');
  const two = await makeDealer('9000000007', 'Dealer Two');
  const dealerJob = await enquire('Dealer shed');
  const dispatch = (id) =>
    asAdmin('POST', `/admin/enquiries/${id}/dispatch-leads`, {});
  await dispatch(dealerJob.id);
  const leadsOf = (dealer) =>
    call('GET', '/dealer/leads', { token: dealer.token });
  const respond = async (dealer, enquiryId) => {
    const lead = (await leadsOf(dealer)).find((l) => l.enquiryId === enquiryId);
    return fetch(`${API}/dealer/leads/${lead.id}/respond`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${dealer.token}`,
      },
      body: JSON.stringify({ accept: true }),
    }).then((r) => r.status);
  };
  const race = await Promise.all([
    respond(one, dealerJob.id),
    respond(two, dealerJob.id),
  ]);
  assert.equal(race.filter((status) => status === 200).length, 1);
  const winner = race[0] === 200 ? one : two;
  const D = (method, path, body, expect) =>
    call(method, path, { token: winner.token, body, expect });
  const stale = await enquire('Second dealer shed');
  await dispatch(stale.id);
  await sql(
    `UPDATE ~.leads SET expires_at = now() - interval '1 minute'
      WHERE enquiry_id = $1`,
    [stale.id],
  );
  const late2 = (await leadsOf(one)).find((l) => l.enquiryId === stale.id);
  assert.equal(late2.status, 'EXPIRED');
  await call('POST', `/dealer/leads/${late2.id}/respond`, {
    token: one.token,
    body: { accept: true },
    expect: 409,
  });
  step('only the first dealer wins a lead; an expired lead cannot be taken');

  await D('POST', `/dealer/jobs/${dealerJob.id}/quote`, {
    lines: [{ description: 'Complete shed', qty: 1, ratePaise: 1_000_000 }],
  });
  await asAdmin('POST', `/admin/enquiries/${dealerJob.id}/send-quote`);
  await asCustomer('POST', `/enquiries/${dealerJob.id}/approve`);
  await sign(dealerJob.id);
  assert.equal((await jobPay(dealerJob.id)).amountPaise, 472_000);
  await pay('service_payments', 'enquiry_id', dealerJob.id);
  await asCustomer('GET', `/enquiries/${dealerJob.id}`);
  assert.equal(await balance('DEALER_PAYABLE', winner.id), 0);
  const settleDealer = (expect) =>
    asAdmin(
      'POST',
      '/admin/settlements/run',
      { partyType: 'DEALER', partyId: winner.id },
      expect,
    );
  await settleDealer(400);
  step('dealer is owed nothing when only the advance is paid');

  for (const percent of [50, 100]) {
    await D('POST', `/dealer/jobs/${dealerJob.id}/progress`, {
      note: `Dealer ${percent}`,
      percent,
    });
  }
  await asAdmin('POST', `/admin/enquiries/${dealerJob.id}/inspection`);
  assert.equal(await balance('DEALER_PAYABLE', winner.id), 432_000);
  assert.equal((await jobPay(dealerJob.id)).amountPaise, 708_000);
  await pay('service_payments', 'enquiry_id', dealerJob.id);
  await asCustomer('GET', `/enquiries/${dealerJob.id}`);
  assert.equal(await balance('DEALER_PAYABLE', winner.id), 1_080_000);
  const dealerPaid = await settleDealer();
  assert.equal(dealerPaid.netPayablePaise, 1_080_000);
  assert.equal(dealerPaid.commissionPaise, 100_000);
  assert.equal(await balance('DEALER_PAYABLE', winner.id), 0);
  step('dealer paid after approved work; commission on value without GST');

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
  await cleanUp().catch((error) =>
    console.error(`Clean-up failed: ${error.message}`),
  );
  await db?.end().catch(() => {});
  console.log('test data removed');
  process.exit(failed ? 1 : 0);
}
