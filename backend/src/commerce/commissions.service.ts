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
         COALESCE(sum(commission_paise - reversed_paise) FILTER (WHERE status <> 'REVERSED' AND source_type <> 'DIRECT_SERVICE'), 0)::bigint AS "totalCommissionPaise",
         COALESCE(sum(commission_paise - reversed_paise) FILTER (WHERE source_type = 'SHOP_ORDER' AND status <> 'REVERSED'), 0)::bigint AS "ecommerceCommissionPaise",
         COALESCE(sum(commission_paise) FILTER (WHERE source_type = 'DEALER_LEAD' AND status <> 'REVERSED'), 0)::bigint AS "dealerCommissionPaise",
         COALESCE(sum(commission_paise) FILTER (WHERE source_type = 'DIRECT_SERVICE' AND status <> 'REVERSED'), 0)::bigint AS "directServiceMarginPaise",
         COALESCE(sum(commission_paise - reversed_paise) FILTER (WHERE status = 'ACCRUED' AND source_type <> 'DIRECT_SERVICE'), 0)::bigint AS "unsettledCommissionPaise"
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

  /**
   * Pays what the ledger says a shop or dealer is owed and has not been paid:
   * sales less commission, less approved returns. A shop's order counts only
   * after its return time has passed and no return is waiting. Deductions that
   * are larger than new sales carry forward.
   */
  async runSettlement(actorId: string, { partyType, partyId }: SettlementRun) {
    const { returnWindowDays } = await this.config.get();
    return this.db.transaction(async (query) => {
      // Locking the party stops two runs paying the same lines.
      const [party] = await query<{ name: string }>(
        partyType === 'SHOP'
          ? 'SELECT name FROM ~.shops WHERE id = $1 FOR UPDATE'
          : 'SELECT business_name AS name FROM ~.dealers WHERE id = $1 FOR UPDATE',
        [partyId],
      );
      if (!party) {
        throw new NotFoundException(
          partyType === 'SHOP' ? 'Shop not found' : 'Dealer not found',
        );
      }
      const lines = await query<{
        id: number;
        debit_paise: number;
        credit_paise: number;
        shop_order_id: string | null;
        commission_paise: number | null;
      }>(
        partyType === 'SHOP'
          ? `SELECT l.id, l.debit_paise, l.credit_paise,
                    so.id AS shop_order_id, so.commission_paise
               FROM ~.ledger_entries l
               LEFT JOIN ~.returns r ON l.ref = 'return:' || r.id
               JOIN ~.shop_orders so
                 ON so.id = r.shop_order_id OR l.ref = 'shop-order:' || so.id
              WHERE l.account = 'SHOP_PAYABLE' AND l.party_id = $1
                AND so.delivered_at <= now() - make_interval(days => $2)
                AND NOT EXISTS (SELECT 1 FROM ~.returns w
                      WHERE w.shop_order_id = so.id AND w.status = 'REQUESTED')
                AND NOT EXISTS (SELECT 1 FROM ~.settlement_entries se
                      WHERE se.ledger_id = l.id)`
          : `SELECT l.id, l.debit_paise, l.credit_paise,
                    NULL AS shop_order_id, NULL AS commission_paise
               FROM ~.ledger_entries l
              WHERE l.account = 'DEALER_PAYABLE' AND l.party_id = $1
                AND l.ref LIKE 'release:%' AND $2::int >= 0
                AND NOT EXISTS (SELECT 1 FROM ~.settlement_entries se
                      WHERE se.ledger_id = l.id)`,
        [partyId, returnWindowDays],
      );
      const credit = lines.reduce((sum, l) => sum + l.credit_paise, 0);
      const refunds = lines.reduce((sum, l) => sum + l.debit_paise, 0);
      const net = credit - refunds;
      if (net <= 0) {
        throw new BadRequestException(
          'Nothing is payable now. Newer sales count after the return time, and deductions carry forward.',
        );
      }
      const orderIds = lines
        .filter((line) => line.credit_paise > 0 && line.shop_order_id)
        .map((line) => line.shop_order_id);
      let fee = lines
        .filter((line) => line.credit_paise > 0)
        .reduce((sum, line) => sum + (line.commission_paise ?? 0), 0);
      if (partyType === 'DEALER') {
        const [total] = await query<{ fee: number }>(
          `SELECT COALESCE(sum(commission_paise - reversed_paise), 0)::bigint
                    AS fee
             FROM ~.commission_records
            WHERE party_type = 'DEALER' AND party_id = $1
              AND status = 'ACCRUED'`,
          [partyId],
        );
        fee = total.fee;
      }
      const gross = credit + fee;

      const [settlement] = await query<{ id: string }>(
        `INSERT INTO ~.settlements (party_type, party_id, party_name,
           gross_paise, commission_paise, refunds_paise, net_payable_paise)
         VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
        [partyType, partyId, party.name, gross, fee, refunds, net],
      );
      await query(
        `INSERT INTO ~.settlement_entries (ledger_id, settlement_id)
         SELECT unnest($1::bigint[]), $2`,
        [lines.map((line) => line.id), settlement.id],
      );
      await query(
        'UPDATE ~.shop_orders SET settlement_id = $2 WHERE id = ANY($1::uuid[])',
        [orderIds, settlement.id],
      );
      await query(
        `UPDATE ~.commission_records SET status = 'SETTLED', settlement_id = $3
          WHERE status = 'ACCRUED' AND party_type = $1
            AND ($1 = 'DEALER' AND party_id = $2
                 OR $1 = 'SHOP' AND source_id = ANY($4::uuid[]))`,
        [partyType, partyId, settlement.id, orderIds],
      );
      await postLedger(query, `settlement:${settlement.id}`, [
        {
          account: partyType === 'SHOP' ? 'SHOP_PAYABLE' : 'DEALER_PAYABLE',
          partyId,
          debit: net,
        },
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
        partyName: party.name,
        grossPaise: gross,
        commissionPaise: fee,
        refundsPaise: refunds,
        netPayablePaise: net,
      };
    });
  }

  async markPaid(
    actorId: string,
    settlementId: string,
    { payoutRef }: SettlementPay,
  ) {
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
