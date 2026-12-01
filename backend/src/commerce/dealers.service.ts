import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AuthService } from './auth.js';
import type { User } from './auth.js';
import { ConfigService } from './config.service.js';
import { DatabaseService } from './database.service.js';
import { RateCardService } from './rate-card.service.js';
import type {
  DispatchLeads,
  LeadResponse,
  NewDealer,
  Quote,
} from './schemas.js';

@Injectable()
export class DealersService {
  constructor(
    private readonly db: DatabaseService,
    private readonly auth: AuthService,
    private readonly config: ConfigService,
    private readonly rates: RateCardService,
  ) {}

  register(input: NewDealer) {
    return this.db.transaction(async (query) => {
      const userId = await this.auth.findOrCreate(
        query,
        input.phone,
        input.businessName,
      );
      await query(
        `INSERT INTO ~.user_roles (user_id, role) VALUES ($1, 'DEALER')
         ON CONFLICT DO NOTHING`,
        [userId],
      );
      const [dealer] = await query<{ id: string }>(
        `INSERT INTO ~.dealers
           (user_id, business_name, phone, city, pincode, lat, lng,
            categories, commission_bps)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9)
         ON CONFLICT (user_id) DO UPDATE SET
           business_name = EXCLUDED.business_name,
           city = EXCLUDED.city,
           pincode = EXCLUDED.pincode,
           lat = EXCLUDED.lat,
           lng = EXCLUDED.lng,
           categories = EXCLUDED.categories,
           commission_bps = EXCLUDED.commission_bps,
           active = true
         RETURNING id`,
        [
          userId,
          input.businessName,
          input.phone,
          input.city,
          input.pincode,
          input.lat,
          input.lng,
          JSON.stringify(input.categories),
          input.commissionBps,
        ],
      );
      return dealer;
    });
  }

  list() {
    return this.db.query(
      `SELECT id, user_id AS "userId", business_name AS "businessName",
              phone, city, pincode, lat, lng, categories,
              commission_bps AS "commissionBps", active,
              created_at AS "createdAt"
         FROM ~.dealers ORDER BY business_name`,
    );
  }

  async dispatchLeads(
    actorId: string,
    enquiryId: string,
    body: DispatchLeads,
  ) {
    const cfg = await this.config.get();
    const minutes = body.expiresMinutes ?? cfg.leadExpiryMinutes;

    return this.db.transaction(async (query) => {
      const [enquiry] = await query<{
        id: string;
        category: string;
        status: string;
      }>(
        'SELECT id, category, status FROM ~.enquiries WHERE id = $1 FOR UPDATE',
        [enquiryId],
      );
      if (!enquiry) throw new NotFoundException('Enquiry not found');
      if (!['NEW', 'LEAD_SENT'].includes(enquiry.status)) {
        throw new ConflictException(
          'Leads can only be dispatched before assignment',
        );
      }

      const dealers = body.dealerIds?.length
        ? await query<{ id: string; business_name: string }>(
            `SELECT id, business_name FROM ~.dealers
              WHERE active AND id = ANY($1::uuid[])`,
            [body.dealerIds],
          )
        : await query<{ id: string; business_name: string }>(
            `SELECT id, business_name FROM ~.dealers
              WHERE active AND categories @> $1::jsonb
              LIMIT 10`,
            [JSON.stringify([enquiry.category])],
          );

      if (!dealers.length) {
        throw new BadRequestException(
          'No active dealers found for this service category',
        );
      }

      const created = [];
      for (const dealer of dealers) {
        const [existing] = await query<{ id: string }>(
          `SELECT id FROM ~.leads
            WHERE enquiry_id = $1 AND dealer_id = $2 AND status = 'SENT'`,
          [enquiryId, dealer.id],
        );
        if (existing) continue;
        const [lead] = await query<{ id: string; expires_at: string }>(
          `INSERT INTO ~.leads (enquiry_id, dealer_id, expires_at)
           VALUES ($1, $2, now() + make_interval(mins => $3))
           RETURNING id, expires_at`,
          [enquiryId, dealer.id, minutes],
        );
        created.push({
          leadId: lead.id,
          dealerId: dealer.id,
          businessName: dealer.business_name,
          expiresAt: lead.expires_at,
        });
      }

      await query(
        `UPDATE ~.enquiries
            SET status = 'LEAD_SENT', fulfilment_type = 'DEALER'
          WHERE id = $1`,
        [enquiryId],
      );
      await this.config.audit(
        query,
        actorId,
        'enquiries',
        enquiryId,
        'DISPATCH_LEADS',
        { count: created.length, expiresMinutes: minutes },
      );
      return { enquiryId, leads: created };
    });
  }

  async expireStaleLeads() {
    await this.db.query(
      `UPDATE ~.leads SET status = 'EXPIRED'
        WHERE status = 'SENT' AND expires_at < now()`,
    );
  }

  async myLeads(user: User) {
    await this.expireStaleLeads();
    const [dealer] = await this.db.query<{ id: string }>(
      'SELECT id FROM ~.dealers WHERE user_id = $1',
      [user.id],
    );
    if (!dealer) return [];

    const rows = await this.db.query<{
      id: string;
      enquiryId: string;
      status: string;
      sentAt: string;
      expiresAt: string;
      lockedUntil: string | null;
      etaDays: number | null;
      note: string;
      category: string;
      description: string;
      enquiryStatus: string;
      address: {
        name: string;
        phone: string;
        street: string;
        city: string;
        pincode: string;
      };
      totalPaise: number | null;
      quote: object | null;
      commissionBps: number;
    }>(
      `SELECT l.id, l.enquiry_id AS "enquiryId", l.status,
              l.sent_at AS "sentAt", l.expires_at AS "expiresAt",
              l.locked_until AS "lockedUntil", l.eta_days AS "etaDays", l.note,
              e.category, e.description, e.status AS "enquiryStatus",
              e.address, e.total_paise AS "totalPaise", e.quote,
              d.commission_bps AS "commissionBps"
         FROM ~.leads l
         JOIN ~.dealers d ON d.id = l.dealer_id
         JOIN ~.enquiries e ON e.id = l.enquiry_id
        WHERE l.dealer_id = $1
        ORDER BY l.sent_at DESC
        LIMIT 100`,
      [dealer.id],
    );

    // Mask customer phone & exact street until the dealer wins the lead.
    return rows.map((row) => {
      if (row.status === 'ACCEPTED') return row;
      return {
        ...row,
        address: {
          name: 'Customer (locked until accepted)',
          phone: '**********',
          street: row.address.city,
          city: row.address.city,
          pincode: row.address.pincode,
        },
      };
    });
  }

  async respond(user: User, leadId: string, body: LeadResponse) {
    await this.expireStaleLeads();
    const cfg = await this.config.get();

    return this.db.transaction(async (query) => {
      const [lead] = await query<{
        id: string;
        enquiry_id: string;
        dealer_id: string;
        status: string;
        expired: boolean;
      }>(
        `SELECT l.id, l.enquiry_id, l.dealer_id, l.status,
                (l.expires_at < now()) AS expired
           FROM ~.leads l
           JOIN ~.dealers d ON d.id = l.dealer_id
          WHERE l.id = $1 AND d.user_id = $2
          FOR UPDATE`,
        [leadId, user.id],
      );
      if (!lead) throw new NotFoundException('Lead not found');
      if (lead.status !== 'SENT' || lead.expired) {
        if (lead.expired && lead.status === 'SENT') {
          await query(`UPDATE ~.leads SET status = 'EXPIRED' WHERE id = $1`, [
            leadId,
          ]);
        }
        throw new ConflictException('This lead is no longer open');
      }

      if (!body.accept) {
        await query(
          `UPDATE ~.leads SET status = 'REJECTED', responded_at = now(), note = $2
            WHERE id = $1`,
          [leadId, body.note],
        );
        return { leadId, status: 'REJECTED' };
      }

      const [accepted] = await query<{ locked_until: string }>(
        `UPDATE ~.leads
            SET status = 'ACCEPTED',
                responded_at = now(),
                locked_until = now() + make_interval(months => $2),
                eta_days = $3,
                note = $4
          WHERE id = $1 AND status = 'SENT'
          RETURNING locked_until`,
        [leadId, cfg.leadLockMonths, body.etaDays ?? null, body.note],
      );
      await query(
        `UPDATE ~.leads SET status = 'EXPIRED'
          WHERE enquiry_id = $1 AND id <> $2 AND status = 'SENT'`,
        [lead.enquiry_id, leadId],
      );
      await query(
        `UPDATE ~.enquiries
            SET status = 'MEASURED',
                fulfilment_type = 'DEALER',
                dealer_id = $2
          WHERE id = $1`,
        [lead.enquiry_id, lead.dealer_id],
      );
      await this.config.audit(
        query,
        user.id,
        'leads',
        leadId,
        'DEALER_ACCEPTED_LEAD',
        { enquiryId: lead.enquiry_id, dealerId: lead.dealer_id },
      );

      return {
        leadId,
        status: 'ACCEPTED',
        enquiryId: lead.enquiry_id,
        lockedUntil: accepted.locked_until,
      };
    });
  }

  async dealerQuote(user: User, enquiryId: string, body: Quote) {
    const [dealer] = await this.db.query<{
      id: string;
      commission_bps: number;
    }>(
      `SELECT d.id, d.commission_bps
         FROM ~.dealers d
         JOIN ~.enquiries e ON e.dealer_id = d.id
        WHERE d.user_id = $1 AND e.id = $2 AND e.fulfilment_type = 'DEALER'`,
      [user.id, enquiryId],
    );
    if (!dealer) throw new NotFoundException('Dealer job not found');

    const priced = await this.rates.price(body.lines);
    if (priced.totalPaise < 100) {
      throw new BadRequestException('Quote amount is too small');
    }

    return this.db.transaction(async (query) => {
      const [enq] = await query<{ quote_version: number; status: string }>(
        'SELECT quote_version, status FROM ~.enquiries WHERE id = $1 FOR UPDATE',
        [enquiryId],
      );
      if (!['MEASURED', 'QUOTE_DRAFT', 'QUOTED'].includes(enq.status)) {
        throw new ConflictException('Cannot update quote at current stage');
      }
      const nextVersion = (enq.quote_version ?? 0) + 1;
      await query(
        `UPDATE ~.service_quotations SET status = 'SUPERSEDED'
          WHERE enquiry_id = $1 AND status IN ('DRAFT', 'SENT')`,
        [enquiryId],
      );
      await query(
        `INSERT INTO ~.service_quotations
           (enquiry_id, version, created_by, dealer_id, quote,
            subtotal_paise, gst_paise, total_paise, commission_bps, status, valid_until)
         VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7, $8, $9, 'DRAFT', now() + interval '15 days')`,
        [
          enquiryId,
          nextVersion,
          user.id,
          dealer.id,
          JSON.stringify(priced),
          priced.subtotalPaise,
          priced.gstPaise,
          priced.totalPaise,
          dealer.commission_bps,
        ],
      );
      const [updated] = await query(
        `UPDATE ~.enquiries
            SET status = 'QUOTE_DRAFT',
                quote = $2::jsonb,
                total_paise = $3,
                quote_version = $4
          WHERE id = $1
          RETURNING id, status, quote_version AS "quoteVersion", total_paise AS "totalPaise"`,
        [enquiryId, JSON.stringify(priced), priced.totalPaise, nextVersion],
      );
      return updated;
    });
  }

  allLeads() {
    return this.db.query(
      `SELECT l.id, l.enquiry_id AS "enquiryId", l.dealer_id AS "dealerId",
              d.business_name AS "dealerName", l.status,
              l.sent_at AS "sentAt", l.expires_at AS "expiresAt",
              l.locked_until AS "lockedUntil", l.eta_days AS "etaDays",
              e.category, e.address->>'city' AS city
         FROM ~.leads l
         JOIN ~.dealers d ON d.id = l.dealer_id
         JOIN ~.enquiries e ON e.id = l.enquiry_id
        ORDER BY l.sent_at DESC
        LIMIT 100`,
    );
  }
}
