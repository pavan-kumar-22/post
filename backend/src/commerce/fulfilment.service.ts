import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CatalogueService } from './catalogue.service.js';
import { uberStop } from './checkout.service.js';
import type { Shop } from './checkout.service.js';
import { CommissionsService } from './commissions.service.js';
import { DatabaseService } from './database.service.js';
import type { Query } from './database.service.js';
import { postLedger } from './ledger.js';
import { commission } from './money.js';
import { ProvidersService } from './providers.service.js';
import type { Address, DeliveryMethod, ShopOrderAction } from './schemas.js';

interface ShopOrder {
  id: string;
  order_id: string;
  shop_id: string;
  status: string;
  subtotal_paise: number;
  tax_paise: number;
  delivery_method: DeliveryMethod;
  delivery_paise: number;
}

/** What a shop owner does with paid orders. */
@Injectable()
export class FulfilmentService {
  constructor(
    private readonly db: DatabaseService,
    private readonly catalogue: CatalogueService,
    private readonly providers: ProvidersService,
    private readonly commissions: CommissionsService,
  ) {}

  async orders(ownerId: string) {
    return this.db.query(
      `SELECT so.id, so.status, so.subtotal_paise AS "subtotalPaise",
              so.tax_paise AS "taxPaise",
              so.delivery_method AS "deliveryMethod",
              so.delivery_paise AS "deliveryPaise",
              so.delivery_ref AS "deliveryRef",
              so.tracking_url AS "trackingUrl",
              so.accept_by AS "acceptBy",
              so.commission_paise AS "commissionPaise",
              so.settlement_id AS "settlementId",
              o.address, o.created_at AS "createdAt",
              json_agg(json_build_object('name', i.name, 'qty', i.qty)) AS items
         FROM ~.shop_orders so
         JOIN ~.orders o ON o.id = so.order_id
         JOIN ~.order_items i ON i.shop_order_id = so.id
        WHERE so.shop_id = $1 AND so.status <> 'AWAITING_PAYMENT'
        GROUP BY so.id, o.id ORDER BY o.created_at DESC LIMIT 100`,
      [await this.catalogue.shopOf(ownerId)],
    );
  }

  async summary(ownerId: string) {
    const shopId = await this.catalogue.shopOf(ownerId);
    const [totals] = await this.db.query(
      `SELECT
         count(*) FILTER (WHERE status = 'NEW')::int AS "newOrders",
         COALESCE(sum(subtotal_paise) FILTER (WHERE status = 'DELIVERED'), 0)
           ::bigint AS "deliveredSalesPaise",
         COALESCE(sum(commission_paise), 0)::bigint AS "commissionPaise"
         FROM ~.shop_orders WHERE shop_id = $1`,
      [shopId],
    );
    const [pos] = await this.db.query(
      `SELECT count(*)::int AS "posBillsCount",
              COALESCE(sum(total_paise), 0)::bigint AS "posSalesPaise"
         FROM ~.pos_bills WHERE shop_id = $1`,
      [shopId],
    );
    const [payable] = await this.db.query(
      `SELECT COALESCE(sum(credit_paise - debit_paise), 0)::bigint
                AS "payablePaise"
         FROM ~.ledger_entries
        WHERE account = 'SHOP_PAYABLE' AND party_id = $1`,
      [shopId],
    );
    return { shopId, ...totals, ...pos, ...payable };
  }

  async act(ownerId: string, id: string, action: ShopOrderAction) {
    const shopId = await this.catalogue.shopOf(ownerId);
    const [order] = await this.db.query<ShopOrder>(
      'SELECT * FROM ~.shop_orders WHERE id = $1 AND shop_id = $2',
      [id, shopId],
    );
    if (!order) throw new NotFoundException('Order not found');

    switch (action) {
      case 'accept':
        await this.move(this.db.query, id, 'NEW', 'ACCEPTED');
        break;
      case 'pack':
        await this.move(this.db.query, id, 'ACCEPTED', 'PACKED');
        break;
      case 'reject':
        await this.reject(order);
        break;
      case 'dispatch':
        await this.dispatch(order);
        break;
      case 'deliver':
        await this.deliver(order);
        break;
    }
    const [updated] = await this.db.query(
      `SELECT id, status, delivery_ref AS "deliveryRef",
              tracking_url AS "trackingUrl"
         FROM ~.shop_orders WHERE id = $1`,
      [id],
    );
    return updated;
  }

  /** Changes status only from the expected one, so no step happens twice. */
  private async move(query: Query, id: string, from: string, to: string) {
    const rows = await query(
      `UPDATE ~.shop_orders SET status = $3
        WHERE id = $1 AND status = $2 RETURNING id`,
      [id, from, to],
    );
    if (!rows.length) {
      throw new ConflictException(`This order is not ${from.toLowerCase()}`);
    }
  }

  /** The office cancels an order the shop did not accept in time. */
  async cancelOverdue(actorId: string, id: string) {
    const [order] = await this.db.query<ShopOrder>(
      `SELECT * FROM ~.shop_orders
        WHERE id = $1 AND status = 'NEW' AND accept_by < now()`,
      [id],
    );
    if (!order) {
      throw new ConflictException(
        'Only an order past its accept time can be cancelled',
      );
    }
    await this.reject(order);
    await this.db.query(
      `INSERT INTO ~.audit_logs (actor_id, entity, entity_id, action)
       VALUES ($1, 'shop_orders', $2, 'CANCEL_NOT_ACCEPTED')`,
      [actorId, id],
    );
    return { id, status: 'REJECTED' };
  }

  private reject(order: ShopOrder) {
    return this.db.transaction(async (query) => {
      await this.move(query, order.id, 'NEW', 'REJECTED');
      const items = await query<{ product_id: string; qty: number }>(
        `SELECT product_id, qty FROM ~.order_items
          WHERE shop_order_id = $1 ORDER BY product_id`,
        [order.id],
      );
      for (const item of items) {
        await query(
          'UPDATE ~.stock SET on_hand = on_hand + $2 WHERE product_id = $1',
          [item.product_id, item.qty],
        );
        await query(
          `INSERT INTO ~.stock_movements (product_id, type, qty, ref)
           VALUES ($1, 'RETURN', $2, $3)`,
          [item.product_id, item.qty, order.order_id],
        );
      }
      const amount =
        order.subtotal_paise + order.tax_paise + order.delivery_paise;
      await query(
        `UPDATE ~.orders SET refund_due_paise = refund_due_paise + $2
          WHERE id = $1`,
        [order.order_id, amount],
      );
      await postLedger(query, `shop-order:${order.id}`, [
        { account: 'CUSTOMER_LIABILITY', debit: amount },
        { account: 'REFUND_PAYABLE', credit: amount },
      ]);
    });
  }

  /** Books the courier. The order is claimed first, so it is booked once. */
  private async dispatch(order: ShopOrder) {
    if (order.delivery_method === 'PICKUP') {
      throw new ConflictException('The customer collects this order');
    }
    await this.move(this.db.query, order.id, 'PACKED', 'BOOKING');
    try {
      const booking = await this.book(order);
      await this.db.query(
        `UPDATE ~.shop_orders SET status = 'OUT_FOR_DELIVERY',
                delivery_ref = $2, tracking_url = $3 WHERE id = $1`,
        [order.id, booking.ref ?? null, booking.trackingUrl ?? null],
      );
    } catch (error) {
      await this.move(this.db.query, order.id, 'BOOKING', 'PACKED');
      throw error;
    }
  }

  private async book(
    order: ShopOrder,
  ): Promise<{ ref?: string; trackingUrl?: string }> {
    const method = order.delivery_method;
    if (method === 'SHOP' || method === 'PICKUP') return {};

    const [shop] = await this.db.query<Shop>(
      'SELECT * FROM ~.shops WHERE id = $1',
      [order.shop_id],
    );
    const [{ address }] = await this.db.query<{ address: Address }>(
      'SELECT address FROM ~.orders WHERE id = $1',
      [order.order_id],
    );
    const items = await this.db.query<{
      name: string;
      qty: number;
      unit_price_paise: number;
      weight_grams: number;
    }>(
      `SELECT i.name, i.qty, i.unit_price_paise, p.weight_grams
         FROM ~.order_items i JOIN ~.products p ON p.id = i.product_id
        WHERE i.shop_order_id = $1`,
      [order.id],
    );
    const label =
      items.length === 1 ? items[0].name : `${items.length} shop items`;

    if (method === 'UBER') {
      const stops = { pickup: uberStop(shop), dropoff: uberStop(address) };
      const { quoteId } = await this.providers.uberCall<{ quoteId: string }>(
        'delivery.quote',
        stops,
      );
      const delivery = await this.providers.uberCall<{
        id: string;
        trackingUrl?: string;
      }>('delivery.create', {
        quoteId,
        ...stops,
        item: { name: label, quantity: 1 },
      });
      return { ref: delivery.id, trackingUrl: delivery.trackingUrl };
    }

    const grams = items.reduce((sum, i) => sum + i.qty * i.weight_grams, 0);
    const created = await this.providers.courier<{
      shipmentId: string | number;
      awb?: string;
    }>(method, 'shipping.create-order', {
      customer: {
        name: address.name,
        email: process.env.COURIER_CONTACT_EMAIL || 'orders@example.com',
        phone: address.phone.slice(-10),
        address: address.street,
        city: address.city,
        state: address.state,
        pincode: address.pincode,
      },
      item: {
        name: label,
        sku: order.id.slice(0, 8),
        units: 1,
        price: (order.subtotal_paise + order.tax_paise) / 100,
      },
      parcel: { length: 20, breadth: 20, height: 10, weight: grams / 1000 },
      paymentMethod: 'Prepaid',
    });
    return { ref: String(created.awb ?? created.shipmentId) };
  }

  /** Delivery completes the sale: commission is fixed and the shop is owed. */
  private deliver(order: ShopOrder) {
    const pickup = order.delivery_method === 'PICKUP';
    return this.db.transaction(async (query) => {
      await this.move(
        query,
        order.id,
        pickup ? 'PACKED' : 'OUT_FOR_DELIVERY',
        'DELIVERED',
      );
      const items = await query<{ amount: number; bps: number }>(
        `SELECT i.qty * i.unit_price_paise - i.tax_paise AS amount,
                COALESCE(s.commission_bps, c.commission_bps) AS bps
           FROM ~.order_items i
           JOIN ~.products p ON p.id = i.product_id
           JOIN ~.categories c ON c.id = p.category_id
           JOIN ~.shops s ON s.id = p.shop_id
          WHERE i.shop_order_id = $1`,
        [order.id],
      );
      const fee = items.reduce(
        (sum, item) => sum + commission(Number(item.amount), item.bps),
        0,
      );
      const effectiveBps =
        order.subtotal_paise > 0
          ? Math.round((fee * 10_000) / order.subtotal_paise)
          : 0;
      await query(
        `UPDATE ~.shop_orders SET commission_paise = $2, delivered_at = now()
          WHERE id = $1`,
        [order.id, fee],
      );
      await this.commissions.record(query, {
        sourceType: 'SHOP_ORDER',
        sourceId: order.id,
        partyType: 'SHOP',
        partyId: order.shop_id,
        basePaise: order.subtotal_paise,
        rateBps: effectiveBps,
        commissionPaise: fee,
      });

      const shopDelivered = order.delivery_method === 'SHOP';
      const delivery = order.delivery_paise;
      const tax = order.tax_paise;
      await postLedger(query, `shop-order:${order.id}`, [
        {
          account: 'CUSTOMER_LIABILITY',
          debit: order.subtotal_paise + tax + delivery,
        },
        {
          account: 'SHOP_PAYABLE',
          partyId: order.shop_id,
          credit:
            order.subtotal_paise + tax - fee + (shopDelivered ? delivery : 0),
        },
        { account: 'COMMISSION_INCOME', credit: fee },
        { account: 'DELIVERY_INCOME', credit: shopDelivered ? 0 : delivery },
      ]);
    });
  }
}
