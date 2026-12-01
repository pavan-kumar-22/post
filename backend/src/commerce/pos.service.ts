import { BadRequestException, Injectable } from '@nestjs/common';
import { CatalogueService } from './catalogue.service.js';
import { ConfigService } from './config.service.js';
import { DatabaseService } from './database.service.js';
import { gstIncluded } from './money.js';
import type { PosBill, PosSync } from './schemas.js';

export interface ConflictItem {
  productId: string;
  name: string;
  billedQty: number;
  deductedQty: number;
  shortQty: number;
}

@Injectable()
export class PosService {
  constructor(
    private readonly db: DatabaseService,
    private readonly catalogue: CatalogueService,
    private readonly config: ConfigService,
  ) {}

  /**
   * Idempotently syncs offline or online POS bills.
   * Online reserved/paid orders always win stock conflicts: if counter stock
   * exceeds available stock, we deduct what is available and flag the bill.
   */
  async sync(ownerId: string, { bills }: PosSync) {
    const shopId = await this.catalogue.shopOf(ownerId);
    const results = [];
    for (const bill of bills) {
      results.push(
        await this.recordBill(ownerId, shopId, bill).catch((error: unknown) => {
          // The same bill arrived twice at once: read the one that was saved.
          if ((error as { code?: string }).code !== '23505') throw error;
          return this.recordBill(ownerId, shopId, bill);
        }),
      );
    }
    return { synced: results.length, bills: results };
  }

  private async recordBill(ownerId: string, shopId: string, bill: PosBill) {
    const [existing] = await this.db.query<{
      id: string;
      bill_no: string;
      has_stock_conflict: boolean;
      total_paise: number;
    }>(
      `SELECT id, bill_no, has_stock_conflict, total_paise
         FROM ~.pos_bills WHERE client_uuid = $1 AND shop_id = $2`,
      [bill.clientUuid, shopId],
    );
    if (existing) {
      return {
        id: existing.id,
        clientUuid: bill.clientUuid,
        billNo: existing.bill_no,
        totalPaise: existing.total_paise,
        hasStockConflict: existing.has_stock_conflict,
        duplicate: true,
      };
    }

    return this.db.transaction(async (query) => {
      const [dup] = await query<{
        id: string;
        bill_no: string;
        has_stock_conflict: boolean;
        total_paise: number;
      }>(
        `SELECT id, bill_no, has_stock_conflict, total_paise
           FROM ~.pos_bills WHERE client_uuid = $1 AND shop_id = $2`,
        [bill.clientUuid, shopId],
      );
      if (dup) {
        return {
          id: dup.id,
          clientUuid: bill.clientUuid,
          billNo: dup.bill_no,
          totalPaise: dup.total_paise,
          hasStockConflict: dup.has_stock_conflict,
          duplicate: true,
        };
      }

      const sorted = [...bill.items].sort((a, b) =>
        a.productId.localeCompare(b.productId),
      );
      const productIds = [...new Set(sorted.map((item) => item.productId))];
      const products = await query<{
        id: string;
        name: string;
        gst_bps: number;
        price_paise: number;
      }>(
        `SELECT id, name, gst_bps, price_paise FROM ~.products
          WHERE shop_id = $1 AND id = ANY($2::uuid[])`,
        [shopId, productIds],
      );
      if (products.length !== productIds.length) {
        throw new BadRequestException(
          'One or more billed products do not belong to your shop',
        );
      }

      // The customer already paid the device's price, so it stands; anything
      // that differs from the catalogue is flagged for review.
      const differences: object[] = [];
      let subtotal = 0;
      let taxTotal = 0;
      const lines = sorted.map((item) => {
        const product = products.find((p) => p.id === item.productId)!;
        const paid = item.qty * item.unitPricePaise;
        const gstBps = product.gst_bps;
        const taxPaise = gstIncluded(paid, gstBps);
        subtotal += paid - taxPaise;
        taxTotal += taxPaise;
        if (
          item.unitPricePaise !== product.price_paise ||
          (item.gstBps && item.gstBps !== gstBps)
        ) {
          differences.push({
            productId: item.productId,
            name: product.name,
            billedPaise: item.unitPricePaise,
            cataloguePaise: product.price_paise,
            billedGstBps: item.gstBps,
            catalogueGstBps: gstBps,
          });
        }
        return { ...item, name: product.name, gstBps, taxPaise };
      });
      const total = subtotal + taxTotal;

      const conflicts: ConflictItem[] = [];
      const deductions: { productId: string; qty: number }[] = [];

      for (const item of lines) {
        const [stock] = await query<{ available: number }>(
          `SELECT on_hand - reserved AS available
             FROM ~.stock WHERE product_id = $1 FOR UPDATE`,
          [item.productId],
        );
        const available = Math.max(0, stock?.available ?? 0);
        const deduct = Math.min(item.qty, available);
        if (deduct < item.qty) {
          conflicts.push({
            productId: item.productId,
            name: item.name,
            billedQty: item.qty,
            deductedQty: deduct,
            shortQty: item.qty - deduct,
          });
        }
        if (deduct > 0) {
          await query(
            'UPDATE ~.stock SET on_hand = on_hand - $2 WHERE product_id = $1',
            [item.productId, deduct],
          );
          deductions.push({ productId: item.productId, qty: deduct });
        }
      }

      const [saved] = await query<{ id: string }>(
        `INSERT INTO ~.pos_bills
           (shop_id, client_uuid, bill_no, customer_name, customer_phone,
            subtotal_paise, tax_paise, total_paise, payment_mode,
            has_stock_conflict, conflict_items, billed_at, price_differences)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb, $12, $13::jsonb)
         RETURNING id`,
        [
          shopId,
          bill.clientUuid,
          bill.billNo,
          bill.customerName,
          bill.customerPhone,
          subtotal,
          taxTotal,
          total,
          bill.paymentMode,
          conflicts.length > 0,
          JSON.stringify(conflicts),
          bill.billedAt ?? new Date().toISOString(),
          JSON.stringify(differences),
        ],
      );

      for (const item of lines) {
        await query(
          `INSERT INTO ~.pos_bill_items
             (bill_id, product_id, name, qty, unit_price_paise, gst_bps, tax_paise)
           VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          [
            saved.id,
            item.productId,
            item.name,
            item.qty,
            item.unitPricePaise,
            item.gstBps,
            item.taxPaise,
          ],
        );
      }

      for (const d of deductions) {
        await query(
          `INSERT INTO ~.stock_movements (product_id, type, qty, ref, actor_id)
           VALUES ($1, 'SALE_POS', $2, $3, $4)`,
          [d.productId, -d.qty, saved.id, ownerId],
        );
      }

      if (conflicts.length > 0) {
        await this.config.audit(
          query,
          ownerId,
          'pos_bills',
          saved.id,
          'POS_STOCK_CONFLICT',
          { billNo: bill.billNo, conflicts },
        );
      }

      if (differences.length > 0) {
        await this.config.audit(
          query,
          ownerId,
          'pos_bills',
          saved.id,
          'POS_PRICE_DIFFERENCE',
          { billNo: bill.billNo, differences },
        );
      }

      return {
        priceDifferences: differences,
        id: saved.id,
        clientUuid: bill.clientUuid,
        billNo: bill.billNo,
        totalPaise: total,
        hasStockConflict: conflicts.length > 0,
        conflictItems: conflicts,
        duplicate: false,
      };
    });
  }

  async shopBills(ownerId: string) {
    const shopId = await this.catalogue.shopOf(ownerId);
    return this.list('b.shop_id = $1', [shopId]);
  }

  allBills() {
    return this.list('true', []);
  }

  async shopDaySummary(ownerId: string) {
    const shopId = await this.catalogue.shopOf(ownerId);
    const [summary] = await this.db.query(
      `SELECT
         count(*)::int AS "billCount",
         COALESCE(sum(total_paise), 0)::bigint AS "totalSalesPaise",
         COALESCE(sum(total_paise) FILTER (WHERE payment_mode = 'CASH'), 0)::bigint AS "cashPaise",
         COALESCE(sum(total_paise) FILTER (WHERE payment_mode = 'UPI'), 0)::bigint AS "upiPaise",
         COALESCE(sum(total_paise) FILTER (WHERE payment_mode = 'CARD'), 0)::bigint AS "cardPaise",
         count(*) FILTER (WHERE has_stock_conflict)::int AS "conflictBills"
       FROM ~.pos_bills
       WHERE shop_id = $1 AND billed_at::date = now()::date`,
      [shopId],
    );
    return summary;
  }

  private list(where: string, values: unknown[]) {
    return this.db.query(
      `SELECT b.id, b.shop_id AS "shopId", s.name AS "shopName",
              b.client_uuid AS "clientUuid", b.bill_no AS "billNo",
              b.customer_name AS "customerName", b.customer_phone AS "customerPhone",
              b.subtotal_paise AS "subtotalPaise", b.tax_paise AS "taxPaise",
              b.total_paise AS "totalPaise", b.payment_mode AS "paymentMode",
              b.has_stock_conflict AS "hasStockConflict",
              b.conflict_items AS "conflictItems",
              b.price_differences AS "priceDifferences",
              b.billed_at AS "billedAt", b.synced_at AS "syncedAt",
              COALESCE(
                json_agg(json_build_object(
                  'name', i.name, 'qty', i.qty,
                  'unitPricePaise', i.unit_price_paise, 'taxPaise', i.tax_paise
                )) FILTER (WHERE i.id IS NOT NULL),
                '[]'
              ) AS items
         FROM ~.pos_bills b
         JOIN ~.shops s ON s.id = b.shop_id
         LEFT JOIN ~.pos_bill_items i ON i.bill_id = b.id
        WHERE ${where}
        GROUP BY b.id, s.name
        ORDER BY b.billed_at DESC
        LIMIT 100`,
      values,
    );
  }
}
