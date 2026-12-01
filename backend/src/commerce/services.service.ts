import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import type { User } from './auth.js';
import { DatabaseService } from './database.service.js';
import type { Query } from './database.service.js';
import { combine } from './materials.js';
import { advanceAmount } from './money.js';
import { ProvidersService } from './providers.service.js';
import { RateCardService, withoutCost } from './rate-card.service.js';
import type { PricedLine } from './rate-card.service.js';
import type {
  Assignment,
  Expense,
  Measurements,
  NewEnquiry,
  Progress,
  Quote,
} from './schemas.js';

const advancePercent = () => Number(process.env.ADVANCE_PERCENT || 40);

const COLUMNS = `e.id, e.category, e.description, e.address, e.status,
  e.staff_id AS "staffId", e.visit_at AS "visitAt", e.measurements,
  e.quote, e.estimate, e.total_paise AS "totalPaise",
  e.created_at AS "createdAt"`;

export interface SavedQuote {
  lines: PricedLine[];
  subtotalPaise: number;
  gstPaise: number;
  totalPaise: number;
}

/**
 * The home service journey:
 * NEW > ASSIGNED > MEASURED > QUOTE_DRAFT > QUOTED > APPROVED >
 * ADVANCE_PAID > IN_PROGRESS > WORK_DONE > COMPLETED > CLOSED
 */
@Injectable()
export class ServicesService {
  private readonly logger = new Logger(ServicesService.name);

  constructor(
    private readonly db: DatabaseService,
    private readonly providers: ProvidersService,
    private readonly rates: RateCardService,
  ) {}

  async create(user: User, enquiry: NewEnquiry) {
    // Priced here, so the saved estimate is ours and not the browser's.
    const estimate = enquiry.estimate
      ? await this.rates.estimate(enquiry.estimate)
      : null;
    const [row] = await this.db.query(
      `INSERT INTO ~.enquiries
         (customer_id, category, description, address, estimate)
       VALUES ($1, $2, $3, $4, $5) RETURNING id, status`,
      [
        user.id,
        enquiry.category,
        enquiry.description,
        JSON.stringify(enquiry.address),
        estimate && JSON.stringify(estimate),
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

  /** Visible to its customer, its assigned staff member and admins only. */
  async get(user: User, id: string) {
    await this.confirmPayments(id);
    const [enquiry] = await this.db.query<{
      customerId: string;
      staffId: string | null;
      status: string;
      quote: SavedQuote | null;
      totalPaise: number | null;
    }>(
      `SELECT ${COLUMNS}, e.customer_id AS "customerId"
         FROM ~.enquiries e WHERE e.id = $1`,
      [id],
    );
    const isAdmin = user.roles.includes('ADMIN');
    const isStaff = enquiry?.staffId === user.id;
    const isCustomer = enquiry?.customerId === user.id;
    if (!enquiry || !(isAdmin || isStaff || isCustomer)) {
      throw new NotFoundException('Enquiry not found');
    }
    // A customer sees a quote only after the office has sent it.
    if (
      !isAdmin &&
      !isStaff &&
      ['MEASURED', 'QUOTE_DRAFT'].includes(enquiry.status)
    ) {
      enquiry.quote = null;
      enquiry.totalPaise = null;
    }
    // The office and the assigned staff get the shopping list; staff without
    // prices.
    const materialList =
      isAdmin || isStaff
        ? combine(
            enquiry.quote?.lines.flatMap((line) => line.materials ?? []) ?? [],
          ).map((item) =>
            isAdmin
              ? item
              : { name: item.name, unit: item.unit, qty: item.qty },
          )
        : undefined;
    // Our costs are for the office only.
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
      `SELECT purpose, amount_paise AS "amountPaise", status
         FROM ~.service_payments WHERE enquiry_id = $1 ORDER BY created_at`,
      [id],
    );
    return { ...enquiry, materialList, updates, payments };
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
      ['NEW', 'ASSIGNED'],
      'ASSIGNED',
      'staff_id = $4, visit_at = $5',
      [staffId, visitAt],
    );
  }

  async measure(user: User, id: string, { items }: Measurements) {
    await this.mustBeAssigned(user, id);
    return this.change(
      id,
      ['ASSIGNED', 'MEASURED', 'QUOTE_DRAFT'],
      'MEASURED',
      'measurements = $4, quote = NULL, total_paise = NULL',
      [JSON.stringify(items)],
    );
  }

  /** Staff or office prepares the price; the office sends it. */
  async quote(user: User, id: string, { lines }: Quote) {
    if (!user.roles.includes('ADMIN')) await this.mustBeAssigned(user, id);
    const priced = await this.rates.price(lines);
    if (priced.totalPaise < 100) {
      throw new BadRequestException('The quote is too small');
    }
    return this.change(
      id,
      ['MEASURED', 'QUOTE_DRAFT', 'QUOTED'],
      'QUOTE_DRAFT',
      'quote = $4, total_paise = $5',
      [JSON.stringify(priced), priced.totalPaise],
    );
  }

  /** Money spent on a job, noted by the assigned staff or the office. */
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

  /** Expected and real cost and profit of one job. GST is not income. */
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

  sendQuote(id: string) {
    return this.change(id, ['QUOTE_DRAFT'], 'QUOTED');
  }

  async decide(customerId: string, id: string, approve: boolean) {
    await this.mustOwn(customerId, id);
    return this.change(id, ['QUOTED'], approve ? 'APPROVED' : 'MEASURED');
  }

  /** Work cannot start until the advance payment is confirmed. */
  async addProgress(user: User, id: string, progress: Progress) {
    await this.mustBeAssigned(user, id);
    return this.db.transaction(async (query) => {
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
      return result;
    });
  }

  /** The office has checked the finished work. */
  passInspection(id: string) {
    return this.change(id, ['WORK_DONE'], 'COMPLETED');
  }

  /** Starts the advance or the final payment, whichever is due. */
  async pay(user: User, id: string) {
    await this.mustOwn(user.id, id);
    await this.confirmPayments(id);
    const [enquiry] = await this.db.query<{
      status: string;
      total_paise: number;
      address: { name: string; phone: string };
      paid: number;
    }>(
      `SELECT e.status, e.total_paise, e.address,
              COALESCE((SELECT sum(amount_paise) FROM ~.service_payments
                         WHERE enquiry_id = e.id AND status = 'PAID'), 0)
                ::bigint AS paid
         FROM ~.enquiries e WHERE e.id = $1`,
      [id],
    );
    const purpose =
      enquiry.status === 'APPROVED'
        ? 'ADVANCE'
        : enquiry.status === 'COMPLETED'
          ? 'FINAL'
          : undefined;
    if (!purpose) throw new ConflictException('No payment is due now');

    const amount =
      purpose === 'ADVANCE'
        ? advanceAmount(enquiry.total_paise, advancePercent())
        : enquiry.total_paise - enquiry.paid;
    const payment = await this.providers.createPayment({
      amountPaise: amount,
      name: enquiry.address.name,
      phone: enquiry.address.phone,
      returnPath: `/services/${id}`,
    });
    await this.db.query(
      `INSERT INTO ~.service_payments
         (enquiry_id, purpose, amount_paise, payment_ref, payment_session_id)
       VALUES ($1, $2, $3, $4, $5)`,
      [id, purpose, amount, payment.orderId, payment.paymentSessionId],
    );
    return {
      purpose,
      amountPaise: amount,
      paymentSessionId: payment.paymentSessionId,
      mode: payment.mode,
    };
  }

  private async confirmPayments(enquiryId: string) {
    const pending = await this.db.query<{
      id: string;
      purpose: 'ADVANCE' | 'FINAL';
      amount_paise: number;
      payment_ref: string;
    }>(
      `SELECT * FROM ~.service_payments
        WHERE enquiry_id = $1 AND status = 'PENDING'`,
      [enquiryId],
    );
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
            WHERE id = $1 AND status = 'PENDING' RETURNING id`,
          [payment.id],
        );
        if (!claimed.length) return;
        const [from, to] =
          payment.purpose === 'ADVANCE'
            ? ['APPROVED', 'ADVANCE_PAID']
            : ['COMPLETED', 'CLOSED'];
        await query(
          `UPDATE ~.enquiries SET status = $3
            WHERE id = $1 AND status = $2`,
          [enquiryId, from, to],
        );
        // Money received for work not yet recognised as revenue.
        await query(
          `INSERT INTO ~.ledger_entries
             (txn_id, account, debit_paise, credit_paise, ref)
           SELECT t.id, a.account, a.debit, a.credit, $2
             FROM (SELECT gen_random_uuid() AS id) t,
                  (VALUES ('GATEWAY_RECEIVABLE', $1::bigint, 0::bigint),
                          ('CUSTOMER_LIABILITY', 0, $1::bigint))
                    AS a(account, debit, credit)`,
          [payment.amount_paise, `enquiry:${enquiryId}`],
        );
      });
    }
  }

  private list(where: string, values: unknown[]) {
    return this.db.query(
      `SELECT e.id, e.category, e.description, e.status,
              e.visit_at AS "visitAt", e.address,
              e.created_at AS "createdAt", s.name AS "staffName"
         FROM ~.enquiries e LEFT JOIN ~.users s ON s.id = e.staff_id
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
      'SELECT 1 FROM ~.enquiries WHERE id = $1 AND staff_id = $2',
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
