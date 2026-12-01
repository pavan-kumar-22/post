import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from './config.service.js';
import { DatabaseService } from './database.service.js';
import type { Query } from './database.service.js';
import { postLedger } from './ledger.js';
import type { SettlementPay, SettlementRun } from './schemas.js';

@Injectable()
export class CommissionsService {
  constructor(
    private readonly db: DatabaseService,
    private readonly config: ConfigService,
  ) {}

  async record(
    query: Query,
    entry: {
      sourceType: 'SHOP_ORDER' | 'DEALER_LEAD' | 'DIRECT_SERVICE';
      sourceId: string;
      partyType: 'SHOP' | 'DEALER' | 'PLATFORM';
      partyId?: string;
      basePaise: number;
      rateBps: number;
      commissionPaise: number;
    },
  ) {
    await query(
      `INSERT INTO ~.commission_records
         (source_type, source_id, party_type, party_id, base_paise, rate_bps, commission_paise)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [
        entry.sourceType,
        entry.sourceId,
        entry.partyType,
        entry.partyId ?? null,
        entry.basePaise,
        entry.rateBps,
        entry.commissionPaise,
      ],
    );
  }

  /** Unified commission, sales, and platform monitor for Admin. */
  async overview() {
    const [totals] = await this.db.query(
      `SELECT
         COALESCE(sum(commission_paise) FILTER (WHERE status <> 'REVERSED'), 0)::bigint AS "totalCommissionPaise",
         COALESCE(sum(commission_paise) FILTER (WHERE source_type = 'SHOP_ORDER' AND status <> 'REVERSED'), 0)::bigint AS "ecommerceCommissionPaise",
         COALESCE(sum(commission_paise) FILTER (WHERE source_type = 'DEALER_LEAD' AND status <> 'REVERSED'), 0)::bigint AS "dealerCommissionPaise",
         COALESCE(sum(commission_paise) FILTER (WHERE source_type = 'DIRECT_SERVICE' AND status <> 'REVERSED'), 0)::bigint AS "directServiceMarginPaise",
         COALESCE(sum(commission_paise) FILTER (WHERE status = 'ACCRUED'), 0)::bigint AS "unsettledCommissionPaise"
       FROM ~.commission_records`,
    );

    const [ops] = await this.db.query(
      `SELECT
         (SELECT count(*) FROM ~.shops WHERE active)::int AS "activeShops",
         (SELECT count(*) FROM ~.dealers WHERE active)::int AS "activeDealers",
         (SELECT count(*) FROM ~.orders WHERE status = 'PAID')::int AS "paidOnlineOrders",
         (SELECT COALESCE(sum(subtotal_paise), 0) FROM ~.shop_orders WHERE status = 'DELIVERED')::bigint AS "onlineGmvPaise",
         (SELECT count(*) FROM ~.pos_bills)::int AS "posBillsCount",
         (SELECT COALESCE(sum(total_paise), 0) FROM ~.pos_bills)::bigint AS "posSalesPaise",
         (SELECT count(*) FROM ~.pos_bills WHERE has_stock_conflict)::int AS "posConflicts",
         (SELECT count(*) FROM ~.enquiries WHERE status NOT IN ('CLOSED'))::int AS "openEnquiries",
         (SELECT count(*) FROM ~.leads WHERE status = 'SENT' AND expires_at > now())::int AS "activeLeads",
         (SELECT count(*) FROM ~.returns WHERE status = 'REQUESTED')::int AS "pendingReturns"`,
    );

    const byShop = await this.db.query(
      `SELECT s.id, s.name, s.city,
              count(DISTINCT so.id) FILTER (WHERE so.status = 'DELIVERED')::int AS "deliveredOrders",
              COALESCE(sum(so.subtotal_paise) FILTER (WHERE so.status = 'DELIVERED'), 0)::bigint AS "onlineSalesPaise",
              COALESCE(sum(so.commission_paise) FILTER (WHERE so.status = 'DELIVERED'), 0)::bigint AS "commissionPaise",
              COALESCE((SELECT sum(total_paise) FROM ~.pos_bills b WHERE b.shop_id = s.id), 0)::bigint AS "posSalesPaise",
              COALESCE((SELECT sum(credit_paise - debit_paise) FROM ~.ledger_entries l WHERE l.account = 'SHOP_PAYABLE' AND l.party_id = s.id), 0)::bigint AS "payablePaise"
         FROM ~.shops s
         LEFT JOIN ~.shop_orders so ON so.shop_id = s.id
        GROUP BY s.id
        ORDER BY s.name`,
    );

    const byDealer = await this.db.query(
      `SELECT d.id, d.business_name AS "businessName", d.city, d.commission_bps AS "commissionBps",
              count(DISTINCT l.id) FILTER (WHERE l.status = 'ACCEPTED')::int AS "wonLeads",
              COALESCE(sum(c.base_paise) FILTER (WHERE c.status <> 'REVERSED'), 0)::bigint AS "paidVolumePaise",
              COALESCE(sum(c.commission_paise) FILTER (WHERE c.status <> 'REVERSED'), 0)::bigint AS "commissionPaise"
         FROM ~.dealers d
         LEFT JOIN ~.leads l ON l.dealer_id = d.id
         LEFT JOIN ~.commission_records c ON c.party_type = 'DEALER' AND c.party_id = d.id
        GROUP BY d.id
        ORDER BY d.business_name`,
    );

    const recentRecords = await this.db.query(
      `SELECT id, source_type AS "sourceType", source_id AS "sourceId",
              party_type AS "partyType", party_id AS "partyId",
              base_paise AS "basePaise", rate_bps AS "rateBps",
              commission_paise AS "commissionPaise", status,
              created_at AS "createdAt"
         FROM ~.commission_records
        ORDER BY created_at DESC
        LIMIT 50`,
    );

    const recentAudits = await this.db.query(
      `SELECT id, entity, entity_id AS "entityId", action, data, at
         FROM ~.audit_logs ORDER BY id DESC LIMIT 30`,
    );

    return { totals, ops, byShop, byDealer, recentRecords, recentAudits };
  }

  async runSettlement(actorId: string, { partyType, partyId }: SettlementRun) {
    return this.db.transaction(async (query) => {
      if (partyType === 'SHOP') {
        const [shop] = await query<{ id: string; name: string }>(
          'SELECT id, name FROM ~.shops WHERE id = $1',
          [partyId],
        );
        if (!shop) throw new NotFoundException('Shop not found');

        const orders = await query<{
          id: string;
          subtotal_paise: number;
          delivery_method: string;
          delivery_paise: number;
          commission_paise: number;
        }>(
          `SELECT id, subtotal_paise, delivery_method, delivery_paise,
                  COALESCE(commission_paise, 0) AS commission_paise
             FROM ~.shop_orders
            WHERE shop_id = $1 AND status = 'DELIVERED' AND settlement_id IS NULL
            FOR UPDATE`,
          [partyId],
        );
        if (!orders.length) {
          throw new BadRequestException('No unsettled delivered orders for this shop');
        }
        const gross = orders.reduce(
          (sum, o) =>
            sum +
            o.subtotal_paise +
            (o.delivery_method === 'SHOP' ? o.delivery_paise : 0),
          0,
        );
        const fee = orders.reduce((sum, o) => sum + Number(o.commission_paise), 0);
        const net = gross - fee;

        const [settlement] = await query<{ id: string }>(
          `INSERT INTO ~.settlements
             (party_type, party_id, party_name, gross_paise, commission_paise, net_payable_paise)
           VALUES ('SHOP', $1, $2, $3, $4, $5)
           RETURNING id`,
          [partyId, shop.name, gross, fee, net],
        );
        const ids = orders.map((o) => o.id);
        await query(
          'UPDATE ~.shop_orders SET settlement_id = $2 WHERE id = ANY($1::uuid[])',
          [ids, settlement.id],
        );
        await query(
          `UPDATE ~.commission_records
              SET status = 'SETTLED', settlement_id = $2
            WHERE source_type = 'SHOP_ORDER' AND source_id = ANY($1::uuid[])`,
          [ids, settlement.id],
        );
        await postLedger(query, `settlement:${settlement.id}`, [
          { account: 'SHOP_PAYABLE', partyId, debit: net },
          { account: 'SETTLEMENT_CLEARING', partyId, credit: net },
        ]);
        await this.config.audit(
          query,
          actorId,
          'settlements',
          settlement.id,
          'CREATE_SETTLEMENT',
          { partyType, partyId, net },
        );
        return { id: settlement.id, partyName: shop.name, grossPaise: gross, commissionPaise: fee, netPayablePaise: net };
      }

      const [dealer] = await query<{ id: string; business_name: string }>(
        'SELECT id, business_name FROM ~.dealers WHERE id = $1',
        [partyId],
      );
      if (!dealer) throw new NotFoundException('Dealer not found');

      const records = await query<{
        id: string;
        base_paise: number;
        commission_paise: number;
      }>(
        `SELECT id, base_paise, commission_paise
           FROM ~.commission_records
          WHERE party_type = 'DEALER' AND party_id = $1 AND status = 'ACCRUED'
          FOR UPDATE`,
        [partyId],
      );
      if (!records.length) {
        throw new BadRequestException('No unsettled dealer records');
      }
      const gross = records.reduce((s, r) => s + Number(r.base_paise), 0);
      const fee = records.reduce((s, r) => s + Number(r.commission_paise), 0);
      const net = gross - fee;

      const [settlement] = await query<{ id: string }>(
        `INSERT INTO ~.settlements
           (party_type, party_id, party_name, gross_paise, commission_paise, net_payable_paise)
         VALUES ('DEALER', $1, $2, $3, $4, $5)
         RETURNING id`,
        [partyId, dealer.business_name, gross, fee, net],
      );
      await query(
        `UPDATE ~.commission_records
            SET status = 'SETTLED', settlement_id = $2
          WHERE id = ANY($1::uuid[])`,
        [records.map((r) => r.id), settlement.id],
      );
      await postLedger(query, `settlement:${settlement.id}`, [
        { account: 'DEALER_PAYABLE', partyId, debit: net },
        { account: 'SETTLEMENT_CLEARING', partyId, credit: net },
      ]);
      await this.config.audit(
        query,
        actorId,
        'settlements',
        settlement.id,
        'CREATE_SETTLEMENT',
        { partyType, partyId, net },
      );
      return {
        id: settlement.id,
        partyName: dealer.business_name,
        grossPaise: gross,
        commissionPaise: fee,
        netPayablePaise: net,
      };
    });
  }

  async markPaid(actorId: string, settlementId: string, { payoutRef }: SettlementPay) {
    return this.db.transaction(async (query) => {
      const [row] = await query<{
        id: string;
        party_id: string;
        net_payable_paise: number;
      }>(
        `UPDATE ~.settlements
            SET status = 'PAID', payout_ref = $2, paid_at = now()
          WHERE id = $1 AND status = 'PENDING'
          RETURNING id, party_id, net_payable_paise`,
        [settlementId, payoutRef],
      );
      if (!row) {
        throw new NotFoundException('Pending settlement not found');
      }
      await postLedger(query, `settlement-pay:${row.id}`, [
        {
          account: 'SETTLEMENT_CLEARING',
          partyId: row.party_id,
          debit: row.net_payable_paise,
        },
        { account: 'BANK', credit: row.net_payable_paise },
      ]);
      await this.config.audit(
        query,
        actorId,
        'settlements',
        row.id,
        'MARK_SETTLEMENT_PAID',
        { payoutRef },
      );
      return { id: row.id, status: 'PAID', payoutRef };
    });
  }

  listSettlements(partyId?: string) {
    return this.db.query(
      `SELECT id, party_type AS "partyType", party_id AS "partyId",
              party_name AS "partyName", gross_paise AS "grossPaise",
              commission_paise AS "commissionPaise",
              refunds_paise AS "refundsPaise",
              net_payable_paise AS "netPayablePaise",
              status, payout_ref AS "payoutRef",
              created_at AS "createdAt", paid_at AS "paidAt"
         FROM ~.settlements
        WHERE ($1::uuid IS NULL OR party_id = $1)
        ORDER BY created_at DESC
        LIMIT 100`,
      [partyId ?? null],
    );
  }
}
