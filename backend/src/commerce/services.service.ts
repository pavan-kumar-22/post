import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import type { User } from './auth.js';
import { CommissionsService } from './commissions.service.js';
import { ConfigService } from './config.service.js';
import { DatabaseService } from './database.service.js';
import type { Query } from './database.service.js';
import { postLedger } from './ledger.js';
import { releaseEarnings, gstShare } from './earnings.js';
import { combine } from './materials.js';
import { advanceAmount } from './money.js';
import { ProvidersService } from './providers.service.js';
import { RateCardService, withoutCost } from './rate-card.service.js';
import type { PricedLine } from './rate-card.service.js';
import type {
  Assignment,
  ChangeOrderCreate,
  Expense,
  Hold,
  ManualPayment,
  Measurements,
  MilestonesSetup,
  NewEnquiry,
  Progress,
  Quote,
  ReportRange,
  SignContract,
  WorkOrder,
} from './schemas.js';

const COLUMNS = `e.id, e.request_no AS "requestNo", e.details, e.photos, e.category, e.description, e.address, e.status,
  e.staff_id AS "staffId", e.dealer_id AS "dealerId",
  e.fulfilment_type AS "fulfilmentType", e.visit_at AS "visitAt",
  e.measurements, e.quote, e.quote_version AS "quoteVersion",
  e.estimate, e.total_paise AS "totalPaise",
  e.contract, e.signed_at AS "signedAt", e.created_at AS "createdAt",
  e.work_order_no AS "workOrderNo", e.start_on::text AS "startOn",
  e.expected_on::text AS "expectedOn", e.crew, e.on_hold AS "onHold",
  e.hold_reason AS "holdReason", e.supervisor_id AS "supervisorId",
  (SELECT name FROM ~.users WHERE id = e.supervisor_id) AS "supervisorName"`;

export interface SavedQuote {
  lines: PricedLine[];
  subtotalPaise: number;
  gstPaise: number;
  totalPaise: number;
}

const DEFAULT_CONTRACT_TERMS = [
  'Work proceeds only after customer approval, OTP contract confirmation, and advance payment.',
  'Any size, material, or scope change after contract signing requires an approved Change Order.',
  'Payment: 10% advance after approval, 60% before the work starts and 30% after completion, unless other stages are written on the contract.',
];

/** The usual terms, naming anything the customer is bringing. */
function contractTerms(quote: SavedQuote | null) {
  const brought = quote?.lines.flatMap((line) => line.customerSupplies ?? []);
  if (!brought?.length) return DEFAULT_CONTRACT_TERMS;
  const list = brought.map((m) => `${m.name} ${m.qty} ${m.unit}`).join(', ');
  return [
    ...DEFAULT_CONTRACT_TERMS,
    `The customer supplies: ${list}. We do not guarantee material we did not supply.`,
  ];
}

/** The usual payment plan of a contract. */
const PAYMENT_PLAN = [
  { title: 'Advance after approval', percent: 10, dueOn: 'PROGRESS' },
  { title: 'Before work starts', percent: 60, dueOn: 'START' },
  { title: 'After completion', percent: 30, dueOn: 'COMPLETION' },
] as const;

type Purpose = 'ADVANCE' | 'MILESTONE' | 'FINAL';

@Injectable()
export class ServicesService {
  private readonly logger = new Logger(ServicesService.name);

  constructor(
    private readonly db: DatabaseService,
    private readonly providers: ProvidersService,
    private readonly rates: RateCardService,
    private readonly config: ConfigService,
    private readonly commissions: CommissionsService,
  ) {}

  async create(user: User, enquiry: NewEnquiry) {
    const estimate = enquiry.estimate
      ? await this.rates.estimate(enquiry.estimate)
      : null;
    const [row] = await this.db.query(
      `INSERT INTO ~.enquiries
         (customer_id, category, description, address, estimate, details, photos)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id, request_no AS "requestNo", status`,
      [
        user.id,
        enquiry.category,
        enquiry.description,
        JSON.stringify(enquiry.address),
        estimate && JSON.stringify(estimate),
        JSON.stringify(enquiry.details ?? {}),
        JSON.stringify(enquiry.photos),
      ],
    );
    return row;
  }

  mine(customerId: string) {
    return this.list('e.customer_id = $1', [customerId]);
  }

  assignedTo(staffId: string) {
    return this.list('e.staff_id = $1', [staffId]);
  }

  all() {
    return this.list('true', []);
  }

  /** Visible to its customer, assigned staff, accepted dealer, and admins only. */
  async get(user: User, id: string) {
    await this.confirmPayments(id);
    const [enquiry] = await this.db.query<{
      customerId: string;
      staffId: string | null;
      dealerId: string | null;
      dealerUserId: string | null;
      status: string;
      quote: SavedQuote | null;
      totalPaise: number | null;
    }>(
      `SELECT ${COLUMNS}, e.customer_id AS "customerId",
              d.user_id AS "dealerUserId"
         FROM ~.enquiries e
         LEFT JOIN ~.dealers d ON d.id = e.dealer_id
        WHERE e.id = $1`,
      [id],
    );
    const isAdmin = user.roles.includes('ADMIN');
    const isStaff = enquiry?.staffId === user.id;
    const isDealer = enquiry?.dealerUserId === user.id;
    const isCustomer = enquiry?.customerId === user.id;
    if (!enquiry || !(isAdmin || isStaff || isDealer || isCustomer)) {
      throw new NotFoundException('Enquiry not found');
    }
    if (
      !isAdmin &&
      !isStaff &&
      !isDealer &&
      ['MEASURED', 'QUOTE_DRAFT', 'LEAD_SENT'].includes(enquiry.status)
    ) {
      enquiry.quote = null;
      enquiry.totalPaise = null;
    }
    const materialList =
      isAdmin || isStaff
        ? combine(
            enquiry.quote?.lines.flatMap((line) => line.materials ?? []) ?? [],
          ).map((item) =>
            isAdmin
              ? item
              : {
                  name: item.name,
                  unit: item.unit,
                  qty: item.qty,
                  customerSupplied: item.customerSupplied,
                },
          )
        : undefined;
    if (!isAdmin && enquiry.quote) {
      enquiry.quote = {
        ...enquiry.quote,
        lines: enquiry.quote.lines.map(withoutCost),
      };
    }
    const updates = await this.db.query(
      `SELECT note, percent, photo_urls AS "photoUrls", at
         FROM ~.enquiry_updates WHERE enquiry_id = $1 ORDER BY id`,
      [id],
    );
    const payments = await this.db.query(
      `SELECT id, purpose, amount_paise AS "amountPaise", status, method,
              reference, created_at AS "createdAt"
         FROM ~.service_payments WHERE enquiry_id = $1 ORDER BY created_at`,
      [id],
    );
    // The customer opening their quotation is recorded once.
    if (isCustomer && !isAdmin) {
      await this.db.query(
        `UPDATE ~.service_quotations SET viewed_at = now()
          WHERE enquiry_id = $1 AND status IN ('SENT', 'APPROVED')
            AND viewed_at IS NULL`,
        [id],
      );
    }
    const quotations = await this.db.query(
      `SELECT version, shared_at AS "sharedAt", viewed_at AS "viewedAt", subtotal_paise AS "subtotalPaise",
              gst_paise AS "gstPaise", total_paise AS "totalPaise",
              status, valid_until AS "validUntil", created_at AS "createdAt"
         FROM ~.service_quotations
        WHERE enquiry_id = $1
          ${isCustomer && !isAdmin ? "AND status IN ('SENT', 'APPROVED', 'REJECTED', 'SUPERSEDED')" : ''}
        ORDER BY version DESC`,
      [id],
    );
    const milestones = await this.db.query(
      `SELECT id, seq, title, percent, amount_paise AS "amountPaise",
              status, due_on AS "dueOn", proof_urls AS "proofUrls",
              paid_at AS "paidAt",
              approved_at AS "approvedAt"
         FROM ~.service_milestones WHERE enquiry_id = $1 ORDER BY seq`,
      [id],
    );
    const changeOrders = await this.db.query(
      `SELECT id, description, amount_delta_paise AS "amountDeltaPaise",
              status, approved_at AS "approvedAt", created_at AS "createdAt"
         FROM ~.service_change_orders WHERE enquiry_id = $1 ORDER BY created_at`,
      [id],
    );
    return {
      ...enquiry,
      materialList,
      updates,
      payments,
      quotations,
      milestones,
      changeOrders,
    };
  }

  /** Requests by status, money collected, and money still to come. */
  async overview() {
    const statuses = await this.db.query<{ status: string; count: number }>(
      'SELECT status, count(*)::int AS count FROM ~.enquiries GROUP BY status',
    );
    const [money] = await this.db.query<{
      collectedPaise: number;
      pendingPaise: number;
    }>(
      `WITH paid AS (
         SELECT enquiry_id, sum(amount_paise) AS amount
           FROM ~.service_payments WHERE status = 'PAID' GROUP BY enquiry_id
       )
       SELECT COALESCE(sum(p.amount), 0)::bigint AS "collectedPaise",
              COALESCE(sum(GREATEST(e.total_paise - COALESCE(p.amount, 0), 0))
                FILTER (WHERE e.status IN ('APPROVED', 'ADVANCE_PAID',
                  'IN_PROGRESS', 'WORK_DONE', 'COMPLETED')), 0)::bigint
                AS "pendingPaise"
         FROM ~.enquiries e LEFT JOIN paid p ON p.enquiry_id = e.id`,
    );
    return { statuses, ...money };
  }

  async assign(id: string, { staffId, visitAt }: Assignment) {
    const [staff] = await this.db.query(
      `SELECT 1 FROM ~.user_roles
        WHERE user_id = $1 AND role = 'FIELD_STAFF'`,
      [staffId],
    );
    if (!staff) throw new BadRequestException('Choose a field staff member');
    return this.change(
      id,
      ['NEW', 'ASSIGNED', 'LEAD_SENT'],
      'ASSIGNED',
      `staff_id = $4, visit_at = $5, fulfilment_type = 'DIRECT', dealer_id = NULL`,
      [staffId, visitAt],
    );
  }

  async measure(user: User, id: string, { items }: Measurements) {
    const isAdmin = user.roles.includes('ADMIN');
    if (!isAdmin) await this.mustBeAssigned(user, id);
    return this.change(
      id,
      [...(isAdmin ? ['NEW'] : []), 'ASSIGNED', 'MEASURED', 'QUOTE_DRAFT'],
      'MEASURED',
      'measurements = $4, quote = NULL, total_paise = NULL',
      [JSON.stringify(items)],
    );
  }

  /** Staff or office prepares the versioned quote; the office sends it. */
  async quote(user: User, id: string, { lines }: Quote) {
    if (!user.roles.includes('ADMIN')) await this.mustBeAssigned(user, id);
    const priced = await this.rates.price(lines);
    if (priced.totalPaise < 100) {
      throw new BadRequestException('The quote is too small');
    }
    return this.db.transaction(async (query) => {
      const [current] = await query<{ quote_version: number; status: string }>(
        'SELECT quote_version, status FROM ~.enquiries WHERE id = $1 FOR UPDATE',
        [id],
      );
      const open = ['MEASURED', 'QUOTE_DRAFT', 'QUOTED'];
      if (user.roles.includes('ADMIN')) open.push('NEW', 'ASSIGNED');
      if (!current || !open.includes(current.status)) {
        throw new ConflictException(
          'That step is not possible at the current stage',
        );
      }
      const nextVersion = (current.quote_version ?? 0) + 1;
      await query(
        `UPDATE ~.service_quotations SET status = 'SUPERSEDED'
          WHERE enquiry_id = $1 AND status IN ('DRAFT', 'SENT')`,
        [id],
      );
      await query(
        `INSERT INTO ~.service_quotations
           (enquiry_id, version, created_by, quote,
            subtotal_paise, gst_paise, total_paise, status, valid_until)
         VALUES ($1, $2, $3, $4::jsonb, $5, $6, $7, 'DRAFT', now() + interval '15 days')`,
        [
          id,
          nextVersion,
          user.id,
          JSON.stringify(priced),
          priced.subtotalPaise,
          priced.gstPaise,
          priced.totalPaise,
        ],
      );
      const [row] = await query(
        `UPDATE ~.enquiries
            SET status = 'QUOTE_DRAFT',
                quote = $2::jsonb,
                total_paise = $3,
                quote_version = $4
          WHERE id = $1
          RETURNING id, status, quote_version AS "quoteVersion"`,
        [id, JSON.stringify(priced), priced.totalPaise, nextVersion],
      );
      return row;
    });
  }

  async addExpense(user: User, id: string, expense: Expense) {
    if (!user.roles.includes('ADMIN')) await this.mustBeAssigned(user, id);
    const [row] = await this.db.query(
      `INSERT INTO ~.enquiry_expenses
         (enquiry_id, type, amount_paise, note, by_user)
       SELECT id, $2, $3, $4, $5 FROM ~.enquiries WHERE id = $1
       RETURNING id`,
      [id, expense.type, expense.amountPaise, expense.note, user.id],
    );
    if (!row) throw new NotFoundException('Enquiry not found');
    return row;
  }

  async costing(id: string) {
    const [enquiry] = await this.db.query<{
      quote: SavedQuote | null;
      received: number;
    }>(
      `SELECT e.quote,
              COALESCE((SELECT sum(amount_paise) FROM ~.service_payments
                         WHERE enquiry_id = e.id AND status = 'PAID'), 0)
                ::bigint AS received
         FROM ~.enquiries e WHERE e.id = $1`,
      [id],
    );
    if (!enquiry) throw new NotFoundException('Enquiry not found');
    const expenses = await this.db.query<{ amountPaise: number }>(
      `SELECT type, amount_paise AS "amountPaise", note, at
         FROM ~.enquiry_expenses WHERE enquiry_id = $1 ORDER BY id`,
      [id],
    );
    const sales = enquiry.quote?.subtotalPaise ?? 0;
    const estimated =
      enquiry.quote?.lines.reduce(
        (sum, line) => sum + (line.costPaise ?? 0),
        0,
      ) ?? 0;
    const actual = expenses.reduce((sum, item) => sum + item.amountPaise, 0);
    return {
      salesPaise: sales,
      gstPaise: enquiry.quote?.gstPaise ?? 0,
      receivedPaise: enquiry.received,
      estimatedCostPaise: estimated,
      estimatedProfitPaise: sales - estimated,
      actualCostPaise: actual,
      actualProfitPaise: sales - actual,
      expenses,
    };
  }

  /** The confirmed job: who does it, and when. Can be changed until it ends. */
  async saveWorkOrder(actorId: string, id: string, order: WorkOrder) {
    if (order.supervisorId) {
      const [staff] = await this.db.query(
        `SELECT 1 FROM ~.user_roles WHERE user_id = $1 AND role = 'FIELD_STAFF'`,
        [order.supervisorId],
      );
      if (!staff) throw new BadRequestException('Choose a team member');
    }
    return this.db.transaction(async (query) => {
      const [row] = await query<{ workOrderNo: string }>(
        `UPDATE ~.enquiries SET
           work_order_no = COALESCE(work_order_no, 'WO-' ||
             to_char(now() AT TIME ZONE 'Asia/Kolkata', 'YYYY') || '-' ||
             to_char(nextval('~.work_order_numbers'), 'FM999990000')),
           work_order_at = COALESCE(work_order_at, now()),
           supervisor_id = $2, crew = $3::jsonb, start_on = $4, expected_on = $5
         WHERE id = $1
           AND status IN ('ADVANCE_PAID', 'IN_PROGRESS', 'WORK_DONE')
         RETURNING work_order_no AS "workOrderNo"`,
        [
          id,
          order.supervisorId ?? null,
          JSON.stringify(order.crew),
          order.startOn,
          order.expectedOn,
        ],
      );
      if (!row) {
        throw new ConflictException(
          'A work order can be made once the advance is received',
        );
      }
      await this.config.audit(query, actorId, 'enquiries', id, 'WORK_ORDER', {
        ...order,
      });
      return row;
    });
  }

  async setHold(actorId: string, id: string, { hold, reason }: Hold) {
    return this.db.transaction(async (query) => {
      const [row] = await query(
        `UPDATE ~.enquiries SET on_hold = $2, hold_reason = $3
          WHERE id = $1 AND status IN ('ADVANCE_PAID', 'IN_PROGRESS', 'WORK_DONE')
          RETURNING on_hold AS "onHold"`,
        [id, hold, hold ? reason : ''],
      );
      if (!row) {
        throw new ConflictException('Only work that has started can be held');
      }
      await this.config.audit(query, actorId, 'enquiries', id, 'HOLD', {
        hold,
        reason,
      });
      return row;
    });
  }

  /**
   * Business figures. Requests and contracts are counted by the date the
   * request came in; money received by the date it was received.
   */
  async reports({ from, to }: ReportRange) {
    const range = (column: string) =>
      `($1::date IS NULL OR ${column} >= $1::date) AND ($2::date IS NULL OR ${column} < $2::date + 1)`;
    const args = [from ?? null, to ?? null];
    const [funnel] = await this.db.query<{
      requests: number;
      quoted: number;
      contracts: number;
      contractPaise: number;
    }>(
      `SELECT count(*)::int AS requests,
              count(*) FILTER (WHERE status NOT IN ('NEW', 'LEAD_SENT',
                'ASSIGNED', 'MEASURED', 'QUOTE_DRAFT'))::int AS quoted,
              count(*) FILTER (WHERE signed_at IS NOT NULL)::int AS contracts,
              COALESCE(sum(total_paise) FILTER (WHERE signed_at IS NOT NULL), 0)
                ::bigint AS "contractPaise"
         FROM ~.enquiries e WHERE ${range('e.created_at')}`,
      args,
    );
    const byCategory = await this.db.query(
      `SELECT category, count(*)::int AS requests,
              count(*) FILTER (WHERE signed_at IS NOT NULL)::int AS contracts,
              COALESCE(sum(total_paise) FILTER (WHERE signed_at IS NOT NULL), 0)
                ::bigint AS "contractPaise"
         FROM ~.enquiries e WHERE ${range('e.created_at')}
        GROUP BY category ORDER BY requests DESC`,
      args,
    );
    const [collected] = await this.db.query<{ total: number }>(
      `SELECT COALESCE(sum(amount_paise), 0)::bigint AS total
         FROM ~.service_payments p
        WHERE status = 'PAID' AND ${range('p.created_at')}`,
      args,
    );
    const byMethod = await this.db.query(
      `SELECT method, count(*)::int AS payments,
              sum(amount_paise)::bigint AS "totalPaise"
         FROM ~.service_payments p
        WHERE status = 'PAID' AND ${range('p.created_at')}
        GROUP BY method ORDER BY 3 DESC`,
      args,
    );
    // Still to collect on every signed job that is not closed, as of now.
    const [outstanding] = await this.db.query<{ total: number }>(
      `SELECT COALESCE(sum(GREATEST(e.total_paise - COALESCE(
                (SELECT sum(amount_paise) FROM ~.service_payments
                  WHERE enquiry_id = e.id AND status = 'PAID'), 0), 0)), 0)
                ::bigint AS total
         FROM ~.enquiries e
        WHERE e.signed_at IS NOT NULL AND e.status <> 'CLOSED'`,
    );
    const expenses = await this.db.query(
      `SELECT x.type, sum(x.amount_paise)::bigint AS "totalPaise"
         FROM ~.enquiry_expenses x JOIN ~.enquiries e ON e.id = x.enquiry_id
        WHERE ${range('e.created_at')} GROUP BY x.type ORDER BY 2 DESC`,
      args,
    );
    const rows = await this.db.query<{
      id: string;
      requestNo: string;
      customer: string;
      category: string;
      status: string;
      totalPaise: number;
      quote: SavedQuote | null;
      actualPaise: number;
    }>(
      `SELECT e.id, e.request_no AS "requestNo", e.address->>'name' AS customer,
              e.category, e.status, e.total_paise AS "totalPaise", e.quote,
              COALESCE((SELECT sum(amount_paise) FROM ~.enquiry_expenses
                         WHERE enquiry_id = e.id), 0)::bigint AS "actualPaise"
         FROM ~.enquiries e
        WHERE e.signed_at IS NOT NULL AND ${range('e.created_at')}
        ORDER BY e.created_at DESC LIMIT 300`,
      args,
    );
    // Sales leave out GST. Cost is what was spent, or what was expected.
    const jobs = rows.map(({ quote, actualPaise, ...row }) => {
      const sales = quote?.subtotalPaise ?? row.totalPaise;
      const expected = (quote?.lines ?? []).reduce(
        (sum, line) => sum + (line.costPaise ?? 0),
        0,
      );
      const cost = actualPaise > 0 ? actualPaise : expected;
      return {
        ...row,
        salesPaise: sales,
        costPaise: cost,
        costIs: actualPaise > 0 ? 'ACTUAL' : 'EXPECTED',
        profitPaise: sales - cost,
      };
    });
    const customers = await this.db.query(
      `SELECT u.name, u.phone, count(*)::int AS requests,
              count(*) FILTER (WHERE e.signed_at IS NOT NULL)::int AS contracts,
              COALESCE(sum(e.total_paise) FILTER (WHERE e.signed_at IS NOT NULL), 0)
                ::bigint AS "contractPaise"
         FROM ~.enquiries e JOIN ~.users u ON u.id = e.customer_id
        WHERE ${range('e.created_at')}
        GROUP BY u.id ORDER BY 5 DESC, 3 DESC LIMIT 20`,
      args,
    );
    return {
      funnel,
      byCategory,
      money: {
        collectedPaise: collected.total,
        outstandingPaise: outstanding.total,
        byMethod,
      },
      expenses,
      jobs,
      profit: {
        salesPaise: jobs.reduce((sum, job) => sum + job.salesPaise, 0),
        costPaise: jobs.reduce((sum, job) => sum + job.costPaise, 0),
        profitPaise: jobs.reduce((sum, job) => sum + job.profitPaise, 0),
      },
      customers,
    };
  }

  /** The office gave the quotation to the customer outside the app. */
  async markShared(actorId: string, id: string) {
    const [row] = await this.db.query(
      `UPDATE ~.service_quotations SET shared_at = now()
        WHERE enquiry_id = $1
          AND version = (SELECT quote_version FROM ~.enquiries WHERE id = $1)
        RETURNING version, shared_at AS "sharedAt"`,
      [id],
    );
    if (!row) throw new NotFoundException('There is no quotation to share');
    await this.db.transaction((query) =>
      this.config.audit(query, actorId, 'enquiries', id, 'SHARE_QUOTE', {}),
    );
    return row;
  }

  async sendQuote(id: string) {
    return this.db.transaction(async (query) => {
      const row = await this.change(
        id,
        ['QUOTE_DRAFT'],
        'QUOTED',
        undefined,
        [],
        query,
      );
      await query(
        `UPDATE ~.service_quotations
            SET status = 'SENT'
          WHERE enquiry_id = $1
            AND version = (SELECT quote_version FROM ~.enquiries WHERE id = $1)`,
        [id],
      );
      return row;
    });
  }

  async decide(customerId: string, id: string, approve: boolean) {
    await this.mustOwn(customerId, id);
    return this.db.transaction(async (query) => {
      const row = await this.change(
        id,
        ['QUOTED'],
        approve ? 'APPROVED' : 'MEASURED',
        approve ? undefined : 'contract = NULL, signed_at = NULL',
        [],
        query,
      );
      await query(
        `UPDATE ~.service_quotations
            SET status = $2
          WHERE enquiry_id = $1
            AND version = (SELECT quote_version FROM ~.enquiries WHERE id = $1)`,
        [id, approve ? 'APPROVED' : 'REJECTED'],
      );
      return row;
    });
  }

  async requestContractOtp(user: User, id: string) {
    await this.mustOwn(user.id, id);
    const [enquiry] = await this.db.query<{ status: string }>(
      'SELECT status FROM ~.enquiries WHERE id = $1',
      [id],
    );
    if (!['QUOTED', 'APPROVED'].includes(enquiry.status)) {
      throw new ConflictException(
        'Quote must be ready before signing contract',
      );
    }
    const result = await this.providers.sendOtp(user.phone);
    await this.db.query(
      `INSERT INTO ~.otp_logins (session_id, phone, expires_at)
       VALUES ($1, $2, now() + interval '10 minutes')`,
      [result.sessionId, user.phone],
    );
    return result;
  }

  async signContract(user: User, id: string, body: SignContract) {
    await this.mustOwn(user.id, id);
    const [pending] = await this.db.query<{ phone: string }>(
      `SELECT phone FROM ~.otp_logins
        WHERE session_id = $1 AND expires_at > now()`,
      [body.sessionId],
    );
    if (!pending || pending.phone !== user.phone) {
      throw new BadRequestException('Ask for a new contract code');
    }
    await this.providers.verifyOtp(body.sessionId, body.otp);

    return this.db.transaction(async (query) => {
      await query('DELETE FROM ~.otp_logins WHERE session_id = $1', [
        body.sessionId,
      ]);
      const [enquiry] = await query<{
        status: string;
        total_paise: number;
        quote_version: number;
        quote: SavedQuote | null;
      }>(
        'SELECT status, total_paise, quote_version, quote FROM ~.enquiries WHERE id = $1 FOR UPDATE',
        [id],
      );
      if (!['QUOTED', 'APPROVED'].includes(enquiry.status)) {
        throw new ConflictException('Contract cannot be signed at this stage');
      }
      const contract = {
        signedBy: user.id,
        phone: user.phone,
        otpVerified: true,
        quoteVersion: enquiry.quote_version,
        totalPaise: enquiry.total_paise,
        terms: contractTerms(enquiry.quote),
        signedAt: new Date().toISOString(),
      };
      await query(
        `UPDATE ~.enquiries
            SET status = 'APPROVED',
                contract = $2::jsonb,
                signed_at = now()
          WHERE id = $1`,
        [id, JSON.stringify(contract)],
      );
      await query(
        `UPDATE ~.service_quotations
            SET status = 'APPROVED'
          WHERE enquiry_id = $1 AND version = $2`,
        [id, enquiry.quote_version],
      );
      const [planned] = await query(
        'SELECT 1 FROM ~.service_milestones WHERE enquiry_id = $1 LIMIT 1',
        [id],
      );
      if (!planned) {
        await this.insertStages(query, id, enquiry.total_paise, PAYMENT_PLAN);
      }
      await this.config.audit(
        query,
        user.id,
        'enquiries',
        id,
        'SIGN_CONTRACT_OTP',
        { quoteVersion: enquiry.quote_version },
      );
      return { id, status: 'APPROVED', contract };
    });
  }

  async setupMilestones(
    actorId: string,
    id: string,
    { milestones }: MilestonesSetup,
  ) {
    return this.db.transaction(async (query) => {
      const [enquiry] = await query<{ total_paise: number; status: string }>(
        'SELECT total_paise, status FROM ~.enquiries WHERE id = $1 FOR UPDATE',
        [id],
      );
      if (!enquiry?.total_paise) {
        throw new BadRequestException(
          'Enquiry needs a quote before milestones',
        );
      }
      const [started] = await query(
        'SELECT 1 FROM ~.service_payments WHERE enquiry_id = $1 LIMIT 1',
        [id],
      );
      if (started) {
        throw new ConflictException(
          'Stages cannot change after payments have started',
        );
      }
      if (milestones.reduce((sum, m) => sum + m.percent, 0) !== 100) {
        throw new BadRequestException('The stages must add up to 100%');
      }
      await query(
        `DELETE FROM ~.service_milestones
          WHERE enquiry_id = $1 AND status <> 'PAID'`,
        [id],
      );
      const created = await this.insertStages(
        query,
        id,
        enquiry.total_paise,
        milestones,
      );
      await this.config.audit(
        query,
        actorId,
        'enquiries',
        id,
        'SETUP_MILESTONES',
        { count: created.length },
      );
      return created;
    });
  }

  async addChangeOrder(user: User, id: string, body: ChangeOrderCreate) {
    const isAdmin = user.roles.includes('ADMIN');
    if (!isAdmin) await this.mustBeAssigned(user, id);
    const [row] = await this.db.query(
      `INSERT INTO ~.service_change_orders
         (enquiry_id, description, amount_delta_paise, created_by)
       SELECT id, $2, $3, $4 FROM ~.enquiries WHERE id = $1
       RETURNING id, description, amount_delta_paise AS "amountDeltaPaise", status`,
      [id, body.description, body.amountDeltaPaise, user.id],
    );
    if (!row) throw new NotFoundException('Enquiry not found');
    return row;
  }

  async decideChangeOrder(
    customerId: string,
    enquiryId: string,
    changeId: string,
    approve: boolean,
  ) {
    await this.mustOwn(customerId, enquiryId);
    return this.db.transaction(async (query) => {
      const [co] = await query<{
        id: string;
        amount_delta_paise: number;
        status: string;
      }>(
        `SELECT id, amount_delta_paise, status
           FROM ~.service_change_orders
          WHERE id = $1 AND enquiry_id = $2 FOR UPDATE`,
        [changeId, enquiryId],
      );
      if (!co) throw new NotFoundException('Change order not found');
      if (co.status !== 'PENDING') {
        throw new ConflictException('Change order already decided');
      }
      await query(
        `UPDATE ~.service_change_orders
            SET status = $2, approved_at = now()
          WHERE id = $1`,
        [changeId, approve ? 'APPROVED' : 'REJECTED'],
      );
      if (approve) {
        await query(
          `UPDATE ~.enquiries
              SET total_paise = GREATEST(100, COALESCE(total_paise, 0) + $2)
            WHERE id = $1`,
          [enquiryId, co.amount_delta_paise],
        );
      }
      return { id: changeId, status: approve ? 'APPROVED' : 'REJECTED' };
    });
  }

  /** Work cannot start until the advance payment is confirmed. */
  async addProgress(user: User, id: string, progress: Progress) {
    const isAdmin = user.roles.includes('ADMIN');
    if (!isAdmin) await this.mustBeAssigned(user, id);
    return this.db.transaction(async (query) => {
      const [held] = await query(
        'SELECT 1 FROM ~.enquiries WHERE id = $1 AND on_hold',
        [id],
      );
      if (held) {
        throw new ConflictException('This job is on hold: resume it first');
      }
      const [unpaid] = await query(
        `SELECT title FROM ~.service_milestones
          WHERE enquiry_id = $1 AND due_on = 'START' AND status <> 'PAID'`,
        [id],
      );
      if (unpaid) {
        throw new ConflictException(
          'The payment due before starting the work has not been received',
        );
      }
      const result = await this.change(
        id,
        ['ADVANCE_PAID', 'IN_PROGRESS'],
        progress.percent === 100 ? 'WORK_DONE' : 'IN_PROGRESS',
        undefined,
        [],
        query,
      );
      await query(
        `INSERT INTO ~.enquiry_updates
           (enquiry_id, note, percent, photo_urls, by_user)
         VALUES ($1, $2, $3, $4, $5)`,
        [
          id,
          progress.note,
          progress.percent,
          JSON.stringify(progress.photoUrls),
          user.id,
        ],
      );
      // Unlock next milestone when progress advances.
      await query(
        `UPDATE ~.service_milestones
            SET status = 'DUE', proof_urls = $2::jsonb
          WHERE id = (
            SELECT id FROM ~.service_milestones
             WHERE enquiry_id = $1 AND status = 'LOCKED'
               AND (due_on = 'PROGRESS' OR (due_on = 'COMPLETION' AND $3))
             ORDER BY seq LIMIT 1
          )`,
        [id, JSON.stringify(progress.photoUrls), progress.percent === 100],
      );
      return result;
    });
  }

  /** The office approves one stage, releasing the money paid for it. */
  async approveMilestone(actorId: string, id: string, milestoneId: string) {
    const { dealerCommissionBps } = await this.config.get();
    return this.db.transaction(async (query) => {
      const [stage] = await query(
        `UPDATE ~.service_milestones m SET approved_at = now()
           FROM ~.enquiries e
          WHERE m.id = $1 AND m.enquiry_id = $2 AND e.id = m.enquiry_id
            AND m.approved_at IS NULL
            AND e.status IN ('IN_PROGRESS', 'WORK_DONE')
        RETURNING m.id`,
        [milestoneId, id],
      );
      if (!stage) {
        throw new ConflictException(
          'A stage can be approved once, after work on it has started',
        );
      }
      await releaseEarnings(query, id, dealerCommissionBps);
      await this.config.audit(
        query,
        actorId,
        'enquiries',
        id,
        'APPROVE_MILESTONE',
        { milestoneId },
      );
      return { id: milestoneId, approved: true };
    });
  }

  /** The office has checked the finished work. */
  async passInspection(id: string) {
    const { dealerCommissionBps } = await this.config.get();
    return this.db.transaction(async (query) => {
      const row = await this.change(
        id,
        ['WORK_DONE'],
        'COMPLETED',
        undefined,
        [],
        query,
      );
      const [enq] = await query<{
        fulfilment_type: string;
        total_paise: number;
        quote: SavedQuote | null;
      }>(
        `SELECT fulfilment_type, total_paise, quote
           FROM ~.enquiries WHERE id = $1`,
        [id],
      );
      if (enq?.fulfilment_type === 'DIRECT' && enq.quote) {
        const expenses = await query<{ total: number }>(
          `SELECT COALESCE(sum(amount_paise), 0)::bigint AS total
             FROM ~.enquiry_expenses WHERE enquiry_id = $1`,
          [id],
        );
        const actualCost = expenses[0]?.total ?? 0;
        const estimatedCost = enq.quote.lines.reduce(
          (sum, line) => sum + (line.costPaise ?? 0),
          0,
        );
        const sales =
          enq.total_paise -
          gstShare(enq.total_paise, {
            totalPaise: enq.total_paise,
            gstPaise: enq.quote.gstPaise,
            quoteTotalPaise: enq.quote.totalPaise,
          });
        const margin = sales - (actualCost || estimatedCost);
        // Profit of our own job: kept apart from commission in every report.
        await this.commissions.record(query, {
          sourceType: 'DIRECT_SERVICE',
          sourceId: id,
          partyType: 'PLATFORM',
          basePaise: sales,
          rateBps: sales > 0 ? Math.round((margin * 10_000) / sales) : 0,
          commissionPaise: margin,
        });
      }
      await releaseEarnings(query, id, dealerCommissionBps);
      return row;
    });
  }

  /** Starts advance, milestone, or final payment, whichever is due. */
  async pay(user: User, id: string) {
    await this.mustOwn(user.id, id);
    await this.confirmPayments(id);
    const { enquiry, purpose, amount, milestoneId } = await this.due(id);
    const mode =
      process.env.CASHFREE_ENV === 'production' ? 'production' : 'sandbox';

    // Reopen the payment already waiting for this stage, never a second one.
    const [open] = await this.db.query<{
      id: string;
      amount_paise: number;
      payment_ref: string;
      payment_session_id: string;
    }>(
      `SELECT id, amount_paise, payment_ref, payment_session_id
         FROM ~.service_payments
        WHERE enquiry_id = $1 AND purpose = $2 AND status = 'PENDING'
          AND milestone_id IS NOT DISTINCT FROM $3`,
      [id, purpose, milestoneId],
    );
    if (open) {
      const remote = await this.providers.payment(open.payment_ref);
      if (remote.status === 'PAID') {
        await this.confirmPayments(id);
        throw new ConflictException('This payment has already been received');
      }
      const usable = remote.status === 'ACTIVE';
      if (usable && open.amount_paise === amount) {
        return {
          purpose,
          amountPaise: amount,
          paymentSessionId: open.payment_session_id,
          mode,
        };
      }
      // A replaced payment is still checked, in case money arrives for it.
      await this.db.query(
        'UPDATE ~.service_payments SET status = $2 WHERE id = $1',
        [open.id, usable ? 'SUPERSEDED' : 'FAILED'],
      );
    }

    const payment = await this.providers.createPayment({
      amountPaise: amount,
      name: enquiry.address.name,
      phone: enquiry.address.phone,
      returnPath: `/requests/${id}`,
    });
    try {
      await this.db.query(
        `INSERT INTO ~.service_payments (enquiry_id, purpose, milestone_id,
           amount_paise, payment_ref, payment_session_id)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [
          id,
          purpose,
          milestoneId,
          amount,
          payment.orderId,
          payment.paymentSessionId,
        ],
      );
    } catch (error) {
      if ((error as { code?: string }).code !== '23505') throw error;
      throw new ConflictException(
        'A payment is already being opened. Please try again.',
      );
    }
    return {
      purpose,
      amountPaise: amount,
      paymentSessionId: payment.paymentSessionId,
      mode: payment.mode,
    };
  }

  /** Cash, bank or UPI money the office has checked it received. */
  async recordPayment(actorId: string, id: string, payment: ManualPayment) {
    await this.confirmPayments(id);
    const { purpose, amount, milestoneId } = await this.due(id);
    if (payment.amountPaise !== amount) {
      throw new BadRequestException(
        `The amount due now is Rs ${(amount / 100).toFixed(2)}`,
      );
    }
    const { dealerCommissionBps } = await this.config.get();
    return this.db.transaction(async (query) => {
      // An online attempt for the same stage is no longer expected.
      await query(
        `UPDATE ~.service_payments SET status = 'SUPERSEDED'
          WHERE enquiry_id = $1 AND status = 'PENDING'`,
        [id],
      );
      const [row] = await query<{ id: string }>(
        `INSERT INTO ~.service_payments (enquiry_id, purpose, milestone_id,
           amount_paise, payment_ref, payment_session_id, status, method,
           reference, verified_by)
         VALUES ($1, $2, $3, $4, $5, '', 'PAID', $6, $7, $8) RETURNING id`,
        [
          id,
          purpose,
          milestoneId,
          amount,
          `manual-${randomUUID()}`,
          payment.method,
          payment.reference,
          actorId,
        ],
      );
      await this.settle(
        query,
        id,
        { purpose, milestone_id: milestoneId, amount_paise: amount },
        'BANK',
        dealerCommissionBps,
      );
      await this.config.audit(
        query,
        actorId,
        'enquiries',
        id,
        'RECORD_PAYMENT',
        { amountPaise: amount, method: payment.method },
      );
      return { id: row.id, purpose, amountPaise: amount };
    });
  }

  /** Called immediately by payment webhooks. */
  async confirmByPaymentRef(paymentRef: string) {
    const [row] = await this.db.query<{ enquiry_id: string }>(
      'SELECT enquiry_id FROM ~.service_payments WHERE payment_ref = $1',
      [paymentRef],
    );
    if (row) {
      await this.confirmPayments(row.enquiry_id);
    }
  }

  private async confirmPayments(enquiryId: string) {
    const pending = await this.db.query<{
      id: string;
      purpose: 'ADVANCE' | 'MILESTONE' | 'FINAL';
      milestone_id: string | null;
      amount_paise: number;
      payment_ref: string;
    }>(
      `SELECT * FROM ~.service_payments
        WHERE enquiry_id = $1 AND status IN ('PENDING', 'SUPERSEDED')`,
      [enquiryId],
    );
    if (!pending.length) return;
    const { dealerCommissionBps } = await this.config.get();
    for (const payment of pending) {
      const remote = await this.providers
        .payment(payment.payment_ref)
        .catch((error: unknown) => {
          this.logger.warn(`Payment check failed: ${String(error)}`);
          return undefined;
        });
      if (
        remote?.status !== 'PAID' ||
        Math.round(Number(remote.amount) * 100) !== payment.amount_paise
      ) {
        continue;
      }
      await this.db.transaction(async (query) => {
        const claimed = await query(
          `UPDATE ~.service_payments SET status = 'PAID'
            WHERE id = $1 AND status IN ('PENDING', 'SUPERSEDED')
          RETURNING id`,
          [payment.id],
        );
        if (!claimed.length) return;
        await this.settle(
          query,
          enquiryId,
          payment,
          'GATEWAY_RECEIVABLE',
          dealerCommissionBps,
        );
      });
    }
  }

  /** The stage the customer should pay now. */
  private async due(id: string) {
    const [enquiry] = await this.db.query<{
      status: string;
      total_paise: number;
      address: { name: string; phone: string };
      paid: number;
      signed: boolean;
    }>(
      `SELECT e.status, e.total_paise, e.address,
              COALESCE((SELECT sum(amount_paise) FROM ~.service_payments
                         WHERE enquiry_id = e.id AND status = 'PAID'), 0)
                ::bigint AS paid,
              COALESCE(e.signed_at IS NOT NULL
                AND (e.contract->>'quoteVersion')::int = e.quote_version
                AND (e.contract->>'totalPaise')::bigint = e.total_paise, false)
                AS signed
         FROM ~.enquiries e WHERE e.id = $1`,
      [id],
    );
    if (!enquiry) throw new NotFoundException('Enquiry not found');
    const [stage] = await this.db.query<{
      id: string;
      amount_paise: number;
    }>(
      `SELECT id, amount_paise FROM ~.service_milestones
        WHERE enquiry_id = $1 AND status = 'DUE' ORDER BY seq LIMIT 1`,
      [id],
    );
    const { advancePercent } = await this.config.get();

    let purpose: Purpose | undefined;
    let amount = 0;
    if (enquiry.status === 'APPROVED') {
      // A change order after signing needs a new signature before any money.
      if (!enquiry.signed && enquiry.paid === 0) {
        throw new ConflictException('Sign the contract first');
      }
      purpose = 'ADVANCE';
      amount = stage
        ? stage.amount_paise
        : advanceAmount(enquiry.total_paise, advancePercent);
    } else if (
      ['ADVANCE_PAID', 'IN_PROGRESS', 'WORK_DONE'].includes(enquiry.status) &&
      stage
    ) {
      purpose = 'MILESTONE';
      amount = Math.min(stage.amount_paise, enquiry.total_paise - enquiry.paid);
    } else if (enquiry.status === 'COMPLETED') {
      purpose = 'FINAL';
      amount = enquiry.total_paise - enquiry.paid;
    }
    if (!purpose || amount <= 0) {
      throw new ConflictException('No payment is due now');
    }
    return { enquiry, purpose, amount, milestoneId: stage?.id ?? null };
  }

  /** What follows from money that has really arrived. */
  private async settle(
    query: Query,
    enquiryId: string,
    payment: {
      purpose: Purpose;
      milestone_id: string | null;
      amount_paise: number;
    },
    account: 'GATEWAY_RECEIVABLE' | 'BANK',
    dealerCommissionBps: number,
  ) {
    if (payment.milestone_id) {
      await query(
        `UPDATE ~.service_milestones SET status = 'PAID', paid_at = now()
          WHERE id = $1`,
        [payment.milestone_id],
      );
      // The part due before starting opens as soon as the one before is paid.
      await query(
        `UPDATE ~.service_milestones SET status = 'DUE'
          WHERE id = (SELECT id FROM ~.service_milestones
                       WHERE enquiry_id = $1 AND status = 'LOCKED'
                       ORDER BY seq LIMIT 1)
            AND due_on = 'START'`,
        [enquiryId],
      );
    }
    if (payment.purpose === 'ADVANCE') {
      await query(
        `UPDATE ~.enquiries SET status = 'ADVANCE_PAID'
          WHERE id = $1 AND status = 'APPROVED'`,
        [enquiryId],
      );
    } else if (payment.purpose === 'FINAL') {
      await query(
        `UPDATE ~.enquiries SET status = 'CLOSED'
          WHERE id = $1 AND status = 'COMPLETED'`,
        [enquiryId],
      );
    }
    // Held for the customer until the work it pays for is approved.
    await postLedger(query, `enquiry:${enquiryId}`, [
      { account, debit: payment.amount_paise },
      { account: 'CUSTOMER_LIABILITY', credit: payment.amount_paise },
    ]);
    await releaseEarnings(query, enquiryId, dealerCommissionBps);
  }

  private async insertStages(
    query: Query,
    id: string,
    totalPaise: number,
    stages: readonly { title: string; percent: number; dueOn?: string }[],
  ) {
    const created = [];
    let allotted = 0;
    for (let i = 0; i < stages.length; i++) {
      const stage = stages[i];
      // The last stage takes the rounding difference.
      const amount: number =
        i === stages.length - 1
          ? totalPaise - allotted
          : advanceAmount(totalPaise, stage.percent);
      allotted += amount;
      const [row] = await query(
        `INSERT INTO ~.service_milestones
           (enquiry_id, seq, title, percent, amount_paise, status, due_on)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING id, seq, title, percent, amount_paise AS "amountPaise", status`,
        [
          id,
          i + 1,
          stage.title,
          stage.percent,
          amount,
          i === 0 ? 'DUE' : 'LOCKED',
          stage.dueOn ?? 'PROGRESS',
        ],
      );
      created.push(row);
    }
    return created;
  }

  private list(where: string, values: unknown[]) {
    return this.db.query(
      `SELECT e.id, e.request_no AS "requestNo", e.category, e.description,
              e.status, e.quote_version AS "quoteVersion",
              e.work_order_no AS "workOrderNo", e.on_hold AS "onHold",
              e.fulfilment_type AS "fulfilmentType",
              e.visit_at AS "visitAt", e.address,
              e.total_paise AS "totalPaise",
              e.created_at AS "createdAt", s.name AS "staffName",
              d.business_name AS "dealerName"
         FROM ~.enquiries e
         LEFT JOIN ~.users s ON s.id = e.staff_id
         LEFT JOIN ~.dealers d ON d.id = e.dealer_id
        WHERE ${where} ORDER BY e.created_at DESC LIMIT 100`,
      values,
    );
  }

  /** Moves the enquiry only if it is in one of the expected states. */
  private async change(
    id: string,
    from: string[],
    to: string,
    set?: string,
    values: unknown[] = [],
    query: Query = this.db.query,
  ) {
    const [row] = await query(
      `UPDATE ~.enquiries SET status = $3${set ? `, ${set}` : ''}
        WHERE id = $1 AND status = ANY($2::text[]) RETURNING id, status`,
      [id, from, to, ...values],
    );
    if (!row) {
      throw new ConflictException(
        'That step is not possible at the current stage',
      );
    }
    return row;
  }

  private async mustBeAssigned(user: User, id: string) {
    const [row] = await this.db.query(
      `SELECT 1 FROM ~.enquiries e
         LEFT JOIN ~.dealers d ON d.id = e.dealer_id
        WHERE e.id = $1 AND (e.staff_id = $2 OR d.user_id = $2)`,
      [id, user.id],
    );
    if (!row) throw new NotFoundException('This job is not assigned to you');
  }

  private async mustOwn(customerId: string, id: string) {
    const [row] = await this.db.query(
      'SELECT 1 FROM ~.enquiries WHERE id = $1 AND customer_id = $2',
      [id, customerId],
    );
    if (!row) throw new NotFoundException('Enquiry not found');
  }
}
