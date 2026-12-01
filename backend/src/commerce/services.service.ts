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
import { combine } from './materials.js';
import { advanceAmount, commission } from './money.js';
import { ProvidersService } from './providers.service.js';
import { RateCardService, withoutCost } from './rate-card.service.js';
import type { PricedLine } from './rate-card.service.js';
import type {
  Assignment,
  ChangeOrderCreate,
  Expense,
  Measurements,
  MilestonesSetup,
  NewEnquiry,
  Progress,
  Quote,
  SignContract,
} from './schemas.js';

const COLUMNS = `e.id, e.category, e.description, e.address, e.status,
  e.staff_id AS "staffId", e.dealer_id AS "dealerId",
  e.fulfilment_type AS "fulfilmentType", e.visit_at AS "visitAt",
  e.measurements, e.quote, e.quote_version AS "quoteVersion",
  e.estimate, e.total_paise AS "totalPaise",
  e.contract, e.signed_at AS "signedAt", e.created_at AS "createdAt"`;

export interface SavedQuote {
  lines: PricedLine[];
  subtotalPaise: number;
  gstPaise: number;
  totalPaise: number;
}

const DEFAULT_CONTRACT_TERMS = [
  'Work proceeds only after customer approval, OTP contract confirmation, and advance payment.',
  'Any size, material, or scope change after contract signing requires an approved Change Order.',
  'Payments follow agreed project milestones with photo verification.',
];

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
              : { name: item.name, unit: item.unit, qty: item.qty },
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
      `SELECT purpose, amount_paise AS "amountPaise", status, created_at AS "createdAt"
         FROM ~.service_payments WHERE enquiry_id = $1 ORDER BY created_at`,
      [id],
    );
    const quotations = await this.db.query(
      `SELECT version, subtotal_paise AS "subtotalPaise",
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
              status, proof_urls AS "proofUrls", paid_at AS "paidAt"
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
    await this.mustBeAssigned(user, id);
    return this.change(
      id,
      ['ASSIGNED', 'MEASURED', 'QUOTE_DRAFT'],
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
      if (
        !current ||
        !['MEASURED', 'QUOTE_DRAFT', 'QUOTED'].includes(current.status)
      ) {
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
        undefined,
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
      throw new ConflictException('Quote must be ready before signing contract');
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
      }>(
        'SELECT status, total_paise, quote_version FROM ~.enquiries WHERE id = $1 FOR UPDATE',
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
        terms: DEFAULT_CONTRACT_TERMS,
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
        throw new BadRequestException('Enquiry needs a quote before milestones');
      }
      await query(
        `DELETE FROM ~.service_milestones
          WHERE enquiry_id = $1 AND status <> 'PAID'`,
        [id],
      );
      const created = [];
      for (let i = 0; i < milestones.length; i++) {
        const m = milestones[i];
        const amount = advanceAmount(enquiry.total_paise, m.percent);
        const [row] = await query(
          `INSERT INTO ~.service_milestones
             (enquiry_id, seq, title, percent, amount_paise, status)
           VALUES ($1, $2, $3, $4, $5, $6)
           RETURNING id, seq, title, percent, amount_paise AS "amountPaise", status`,
          [
            id,
            i + 1,
            m.title,
            m.percent,
            amount,
            i === 0 ? 'DUE' : 'LOCKED',
          ],
        );
        created.push(row);
      }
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
             ORDER BY seq LIMIT 1
          )`,
        [id, JSON.stringify(progress.photoUrls)],
      );
      return result;
    });
  }

  /** The office has checked the finished work. */
  async passInspection(id: string) {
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
        quote: SavedQuote | null;
      }>('SELECT fulfilment_type, quote FROM ~.enquiries WHERE id = $1', [id]);
      if (enq?.fulfilment_type === 'DIRECT' && enq.quote) {
        const expenses = await query<{ total: number }>(
          'SELECT COALESCE(sum(amount_paise), 0)::bigint AS total FROM ~.enquiry_expenses WHERE enquiry_id = $1',
          [id],
        );
        const actualCost = Number(expenses[0]?.total ?? 0);
        const estCost = enq.quote.lines.reduce(
          (sum, line) => sum + (line.costPaise ?? 0),
          0,
        );
        const cost = actualCost > 0 ? actualCost : estCost;
        const margin = enq.quote.subtotalPaise - cost;
        const rateBps =
          enq.quote.subtotalPaise > 0
            ? Math.round((margin * 10_000) / enq.quote.subtotalPaise)
            : 0;
        await this.commissions.record(query, {
          sourceType: 'DIRECT_SERVICE',
          sourceId: id,
          partyType: 'PLATFORM',
          basePaise: enq.quote.subtotalPaise,
          rateBps,
          commissionPaise: margin,
        });
      }
      return row;
    });
  }

  /** Starts advance, milestone, or final payment, whichever is due. */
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
    const [dueMilestone] = await this.db.query<{
      id: string;
      amount_paise: number;
    }>(
      `SELECT id, amount_paise FROM ~.service_milestones
        WHERE enquiry_id = $1 AND status = 'DUE' ORDER BY seq LIMIT 1`,
      [id],
    );

    const cfg = await this.config.get();
    let purpose: 'ADVANCE' | 'MILESTONE' | 'FINAL' | undefined;
    let amount = 0;
    let milestoneId: string | null = null;

    if (enquiry.status === 'APPROVED') {
      purpose = 'ADVANCE';
      amount = dueMilestone
        ? dueMilestone.amount_paise
        : advanceAmount(enquiry.total_paise, cfg.advancePercent);
      milestoneId = dueMilestone?.id ?? null;
    } else if (
      ['ADVANCE_PAID', 'IN_PROGRESS', 'WORK_DONE'].includes(enquiry.status) &&
      dueMilestone
    ) {
      purpose = 'MILESTONE';
      amount = Math.min(dueMilestone.amount_paise, enquiry.total_paise - enquiry.paid);
      milestoneId = dueMilestone.id;
    } else if (enquiry.status === 'COMPLETED') {
      purpose = 'FINAL';
      amount = enquiry.total_paise - enquiry.paid;
    }

    if (!purpose || amount <= 0) {
      throw new ConflictException('No payment is due now');
    }

    const payment = await this.providers.createPayment({
      amountPaise: amount,
      name: enquiry.address.name,
      phone: enquiry.address.phone,
      returnPath: `/services/${id}`,
    });
    await this.db.query(
      `INSERT INTO ~.service_payments
         (enquiry_id, purpose, milestone_id, amount_paise, payment_ref, payment_session_id)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [id, purpose, milestoneId, amount, payment.orderId, payment.paymentSessionId],
    );
    return {
      purpose,
      amountPaise: amount,
      paymentSessionId: payment.paymentSessionId,
      mode: payment.mode,
    };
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
        if (payment.milestone_id) {
          await query(
            `UPDATE ~.service_milestones SET status = 'PAID', paid_at = now()
              WHERE id = $1`,
            [payment.milestone_id],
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

        const [enq] = await query<{
          fulfilment_type: string;
          dealer_id: string | null;
          commission_bps: number | null;
        }>(
          `SELECT e.fulfilment_type, e.dealer_id, d.commission_bps
             FROM ~.enquiries e
             LEFT JOIN ~.dealers d ON d.id = e.dealer_id
            WHERE e.id = $1`,
          [enquiryId],
        );
        if (enq?.fulfilment_type === 'DEALER' && enq.dealer_id) {
          const cfg = await this.config.get();
          const bps = enq.commission_bps ?? cfg.dealerCommissionBps;
          const fee = commission(payment.amount_paise, bps);
          const dealerNet = payment.amount_paise - fee;
          await this.commissions.record(query, {
            sourceType: 'DEALER_LEAD',
            sourceId: payment.id,
            partyType: 'DEALER',
            partyId: enq.dealer_id,
            basePaise: payment.amount_paise,
            rateBps: bps,
            commissionPaise: fee,
          });
          await postLedger(query, `service-pay:${payment.id}`, [
            { account: 'GATEWAY_RECEIVABLE', debit: payment.amount_paise },
            { account: 'DEALER_PAYABLE', partyId: enq.dealer_id, credit: dealerNet },
            { account: 'COMMISSION_INCOME', credit: fee },
          ]);
        } else {
          await postLedger(query, `enquiry:${enquiryId}`, [
            { account: 'GATEWAY_RECEIVABLE', debit: payment.amount_paise },
            { account: 'CUSTOMER_LIABILITY', credit: payment.amount_paise },
          ]);
        }
      });
    }
  }

  private list(where: string, values: unknown[]) {
    return this.db.query(
      `SELECT e.id, e.category, e.description, e.status,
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
