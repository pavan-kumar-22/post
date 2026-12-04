import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import type { OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import type { User } from './auth.js';
import { CheckoutService } from './checkout.service.js';
import { ConfigService } from './config.service.js';
import { DatabaseService } from './database.service.js';
import type { Query } from './database.service.js';
import { postLedger } from './ledger.js';
import { proportion } from './money.js';
import { ProvidersService } from './providers.service.js';
import type { NewOrder } from './schemas.js';

export const RESERVATION_MINUTES = 10;

interface OrderRow {
  id: string;
  status: string;
  total_paise: number;
  payment_ref: string | null;
  expired: boolean;
}

interface ItemRow {
  product_id: string;
  qty: number;
}

const itemsOf = (query: Query, orderId: string) =>
  query<ItemRow>(
    `SELECT i.product_id, i.qty FROM ~.order_items i
       JOIN ~.shop_orders so ON so.id = i.shop_order_id
      WHERE so.order_id = $1 ORDER BY i.product_id`,
    [orderId],
  );

@Injectable()
export class OrdersService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(OrdersService.name);
  private timer?: NodeJS.Timeout;

  constructor(
    private readonly db: DatabaseService,
    private readonly checkout: CheckoutService,
    private readonly providers: ProvidersService,
    private readonly config: ConfigService,
  ) {}

  onModuleInit() {
    this.timer = setInterval(() => {
      if (!this.db.started) return;
      this.releaseExpired().catch((error: unknown) =>
        this.logger.warn(`Could not release stock: ${String(error)}`),
      );
    }, 60_000);
    this.timer.unref();
  }

  onModuleDestroy() {
    clearInterval(this.timer);
  }

  /** Prices the order again, holds the stock and opens a payment. */
  async create(user: User, { items, address, delivery }: NewOrder) {
    await this.releaseExpired();
    const carts = await this.checkout.carts(items);
    const priced = await Promise.all(
      carts.map(async (cart) => {
        const method = delivery[cart.shop.id];
        const [option] = method
          ? await this.checkout.deliveryOptions(cart, address, method)
          : [];
        if (!option) {
          throw new BadRequestException(
            `Choose an available delivery option for ${cart.shop.name}`,
          );
        }
        return { cart, option };
      }),
    );
    const taxTotal = priced.reduce((sum, { cart }) => sum + cart.taxPaise, 0);
    const total = priced.reduce(
      (sum, { cart, option }) =>
        sum + cart.subtotalPaise + cart.taxPaise + option.feePaise,
      0,
    );

    const orderId = await this.db.transaction(async (query) => {
      const [order] = await query<{ id: string }>(
        `INSERT INTO ~.orders
           (customer_id, status, total_paise, tax_paise, address, reserved_until)
         VALUES ($1, 'PENDING_PAYMENT', $2, $3, $4,
                 now() + make_interval(mins => $5))
         RETURNING id`,
        [
          user.id,
          total,
          taxTotal,
          JSON.stringify(address),
          RESERVATION_MINUTES,
        ],
      );
      for (const { cart, option } of priced) {
        const [shopOrder] = await query<{ id: string }>(
          `INSERT INTO ~.shop_orders (order_id, shop_id, status,
             subtotal_paise, tax_paise, delivery_method, delivery_paise)
           VALUES ($1, $2, 'AWAITING_PAYMENT', $3, $4, $5, $6) RETURNING id`,
          [
            order.id,
            cart.shop.id,
            cart.subtotalPaise,
            cart.taxPaise,
            option.method,
            option.feePaise,
          ],
        );
        for (const line of cart.lines) {
          await query(
            `INSERT INTO ~.order_items
               (shop_order_id, product_id, name, qty, unit_price_paise, tax_paise, hsn_code)
             VALUES ($1, $2, $3, $4, $5, $6, $7)`,
            [
              shopOrder.id,
              line.productId,
              line.name,
              line.qty,
              line.unitPaise,
              line.taxPaise,
              line.hsnCode,
            ],
          );
        }
      }
      // Always in the same product order, so two buyers cannot deadlock.
      for (const item of await itemsOf(query, order.id)) {
        const held = await query(
          `UPDATE ~.stock SET reserved = reserved + $2
            WHERE product_id = $1 AND on_hand - reserved >= $2
          RETURNING product_id`,
          [item.product_id, item.qty],
        );
        if (!held.length) {
          throw new BadRequestException('Someone just bought the last items');
        }
      }
      return order.id;
    });

    try {
      const payment = await this.providers.createPayment({
        amountPaise: total,
        name: address.name,
        phone: address.phone,
        returnPath: `/orders/${orderId}`,
      });
      await this.db.query(
        `UPDATE ~.orders SET payment_ref = $2, payment_session_id = $3
          WHERE id = $1`,
        [orderId, payment.orderId, payment.paymentSessionId],
      );
      return {
        orderId,
        totalPaise: total,
        taxPaise: taxTotal,
        paymentSessionId: payment.paymentSessionId,
        mode: payment.mode,
      };
    } catch (error) {
      await this.release(orderId, 'CANCELLED');
      throw error;
    }
  }

  async list(customerId: string) {
    return this.db.query(
      `SELECT id, status, total_paise AS "totalPaise", tax_paise AS "taxPaise",
              created_at AS "createdAt"
         FROM ~.orders WHERE customer_id = $1
        ORDER BY created_at DESC LIMIT 50`,
      [customerId],
    );
  }

  /** Admin view of all orders across shops. */
  allOrders() {
    return this.db.query(
      `SELECT o.id, o.status, o.total_paise AS "totalPaise",
              o.tax_paise AS "taxPaise", o.refund_due_paise AS "refundDuePaise",
              o.address->>'name' AS "customerName",
              o.address->>'phone' AS "customerPhone",
              o.address->>'city' AS city,
              o.created_at AS "createdAt",
              COALESCE(
                json_agg(json_build_object(
                  'id', so.id, 'shopName', s.name, 'status', so.status,
                  'deliveryMethod', so.delivery_method,
                  'subtotalPaise', so.subtotal_paise,
                  'commissionPaise', so.commission_paise,
                  'overdue', so.status = 'NEW' AND so.accept_by < now()
                )) FILTER (WHERE so.id IS NOT NULL),
                '[]'
              ) AS shops
         FROM ~.orders o
         LEFT JOIN ~.shop_orders so ON so.order_id = o.id
         LEFT JOIN ~.shops s ON s.id = so.shop_id
        GROUP BY o.id
        ORDER BY o.created_at DESC
        LIMIT 100`,
    );
  }

  /** One of the customer's orders, after checking whether it has been paid. */
  async get(customerId: string, orderId: string) {
    const [own] = await this.db.query(
      'SELECT id FROM ~.orders WHERE id = $1 AND customer_id = $2',
      [orderId, customerId],
    );
    if (!own) throw new NotFoundException('Order not found');
    await this.confirmPayment(orderId).catch((error: unknown) =>
      this.logger.warn(`Payment check failed: ${String(error)}`),
    );
    const [order] = await this.db.query(
      `SELECT id, status, total_paise AS "totalPaise", tax_paise AS "taxPaise",
              refund_due_paise AS "refundDuePaise", address,
              payment_session_id AS "paymentSessionId",
              reserved_until AS "reservedUntil", created_at AS "createdAt"
         FROM ~.orders WHERE id = $1`,
      [orderId],
    );
    const shops = await this.db.query(
      `SELECT so.id, s.name AS "shopName", so.status,
              so.subtotal_paise AS "subtotalPaise",
              so.tax_paise AS "taxPaise",
              so.delivery_method AS "deliveryMethod",
              so.delivery_paise AS "deliveryPaise",
              so.delivery_ref AS "deliveryRef",
              so.tracking_url AS "trackingUrl",
              so.accept_by AS "acceptBy",
              CASE WHEN so.delivery_method = 'PICKUP' THEN
                json_build_object(
                  'phone', s.phone, 'street', s.street, 'city', s.city,
                  'state', s.state, 'pincode', s.pincode
                )
              ELSE NULL END AS "pickupLocation",
              json_agg(json_build_object(
                'name', i.name, 'qty', i.qty,
                'unitPricePaise', i.unit_price_paise,
                'taxPaise', i.tax_paise,
                'hsnCode', i.hsn_code
              )) AS items
         FROM ~.shop_orders so
         JOIN ~.shops s ON s.id = so.shop_id
         JOIN ~.order_items i ON i.shop_order_id = so.id
        WHERE so.order_id = $1 GROUP BY so.id, s.id`,
      [orderId],
    );
    const paymentMode =
      process.env.CASHFREE_ENV === 'production' ? 'production' : 'sandbox';
    return { ...order, paymentMode, shops };
  }

  /** Called immediately by payment webhooks. */
  async confirmByPaymentRef(paymentRef: string) {
    const [order] = await this.db.query<{ id: string }>(
      'SELECT id FROM ~.orders WHERE payment_ref = $1',
      [paymentRef],
    );
    if (order) {
      await this.confirmPayment(order.id);
    }
  }

  /**
   * Marks the order paid only when the payment service says so. Safe to call
   * again and again.
   */
  async confirmPayment(orderId: string) {
    const [order] = await this.db.query<OrderRow>(
      'SELECT * FROM ~.orders WHERE id = $1',
      [orderId],
    );
    if (
      !order?.payment_ref ||
      !['PENDING_PAYMENT', 'EXPIRED'].includes(order.status)
    ) {
      return;
    }
    const payment = await this.providers.payment(order.payment_ref);
    if (
      payment.status !== 'PAID' ||
      Math.round(Number(payment.amount) * 100) !== order.total_paise
    ) {
      return;
    }
    const cfg = await this.config.get();
    await this.db.transaction(async (query) => {
      const [current] = await query<OrderRow>(
        'SELECT * FROM ~.orders WHERE id = $1 FOR UPDATE',
        [orderId],
      );
      const held = current.status === 'PENDING_PAYMENT';
      if (!held && current.status !== 'EXPIRED') return;

      const items = await itemsOf(query, orderId);
      let inStock = true;
      if (!held) {
        for (const item of items) {
          const [stock] = await query<{ available: number }>(
            `SELECT on_hand - reserved AS available FROM ~.stock
              WHERE product_id = $1 FOR UPDATE`,
            [item.product_id],
          );
          inStock &&= stock.available >= item.qty;
        }
      }
      await postLedger(query, `order:${orderId}`, [
        { account: 'GATEWAY_RECEIVABLE', debit: current.total_paise },
        { account: 'CUSTOMER_LIABILITY', credit: current.total_paise },
      ]);
      if (!inStock) {
        await query(
          `UPDATE ~.orders SET status = 'REFUND_DUE',
                  refund_due_paise = total_paise WHERE id = $1`,
          [orderId],
        );
        await postLedger(query, `order:${orderId}`, [
          { account: 'CUSTOMER_LIABILITY', debit: current.total_paise },
          { account: 'REFUND_PAYABLE', credit: current.total_paise },
        ]);
        return;
      }
      for (const item of items) {
        await query(
          `UPDATE ~.stock SET on_hand = on_hand - $2,
                  reserved = reserved - $3 WHERE product_id = $1`,
          [item.product_id, item.qty, held ? item.qty : 0],
        );
        await query(
          `INSERT INTO ~.stock_movements (product_id, type, qty, ref)
           VALUES ($1, 'SALE_ONLINE', $2, $3)`,
          [item.product_id, -item.qty, orderId],
        );
      }
      await query(`UPDATE ~.orders SET status = 'PAID' WHERE id = $1`, [
        orderId,
      ]);
      await query(
        `UPDATE ~.shop_orders
            SET status = 'NEW',
                accept_by = now() + make_interval(mins => $2)
          WHERE order_id = $1`,
        [orderId, cfg.shopAcceptMinutes],
      );
    });
  }

  /** A return of some or all items, inside the return window. */
  async requestReturn(
    customerId: string,
    shopOrderId: string,
    reason: string,
    wanted?: { productId: string; qty: number }[],
  ) {
    const { returnWindowDays } = await this.config.get();
    const [so] = await this.db.query<{ status: string; open: boolean }>(
      `SELECT so.status,
              so.delivered_at >= now() - make_interval(days => $3) AS open
         FROM ~.shop_orders so
         JOIN ~.orders o ON o.id = so.order_id
        WHERE so.id = $1 AND o.customer_id = $2`,
      [shopOrderId, customerId, returnWindowDays],
    );
    if (!so) throw new NotFoundException('Shop order not found');
    if (so.status !== 'DELIVERED') {
      throw new ConflictException('Returns can be requested after delivery');
    }
    if (!so.open) {
      throw new ConflictException(
        `The ${returnWindowDays}-day return time has passed`,
      );
    }
    const bought = await this.db.query<{
      product_id: string;
      qty: number;
      unit_price_paise: number;
      tax_paise: number;
    }>(
      `SELECT product_id, qty, unit_price_paise, tax_paise
         FROM ~.order_items WHERE shop_order_id = $1`,
      [shopOrderId],
    );
    const items = (
      wanted ?? bought.map((i) => ({ productId: i.product_id, qty: i.qty }))
    ).map(({ productId, qty }, index, all) => {
      const line = bought.find((item) => item.product_id === productId);
      const repeated =
        all.findIndex((i) => i.productId === productId) !== index;
      if (!line || repeated || qty > line.qty) {
        throw new BadRequestException('Check the items you want to return');
      }
      return {
        productId,
        qty,
        refundPaise: qty * line.unit_price_paise,
        taxPaise: proportion(line.tax_paise, qty, line.qty),
      };
    });
    const refundPaise = items.reduce((sum, item) => sum + item.refundPaise, 0);

    return this.db.transaction(async (query) => {
      // Locked, so two quick requests cannot both be accepted.
      await query('SELECT 1 FROM ~.shop_orders WHERE id = $1 FOR UPDATE', [
        shopOrderId,
      ]);
      const [existing] = await query(
        `SELECT 1 FROM ~.returns
          WHERE shop_order_id = $1 AND status <> 'REJECTED'`,
        [shopOrderId],
      );
      if (existing) {
        throw new ConflictException('A return request already exists');
      }
      const [created] = await query(
        `INSERT INTO ~.returns
           (shop_order_id, customer_id, reason, refund_paise, items)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING id, status, refund_paise AS "refundPaise"`,
        [shopOrderId, customerId, reason, refundPaise, JSON.stringify(items)],
      );
      return created;
    });
  }

  /** Records money the office has sent back to a customer. */
  async recordRefund(
    actorId: string,
    orderId: string,
    amountPaise: number,
    reference: string,
  ) {
    return this.db.transaction(async (query) => {
      const [order] = await query<{ refund_due_paise: number }>(
        `UPDATE ~.orders SET refund_due_paise = refund_due_paise - $2
          WHERE id = $1 AND refund_due_paise >= $2
        RETURNING refund_due_paise`,
        [orderId, amountPaise],
      );
      if (!order) {
        throw new ConflictException('This is more than the refund due');
      }
      const [refund] = await query<{ id: string }>(
        `INSERT INTO ~.refunds (order_id, amount_paise, reference, by_user)
         VALUES ($1, $2, $3, $4) RETURNING id`,
        [orderId, amountPaise, reference, actorId],
      );
      await postLedger(query, `refund:${refund.id}`, [
        { account: 'REFUND_PAYABLE', debit: amountPaise },
        { account: 'BANK', credit: amountPaise },
      ]);
      await this.config.audit(query, actorId, 'orders', orderId, 'REFUND', {
        amountPaise,
        reference,
      });
      return { id: refund.id, refundDuePaise: order.refund_due_paise };
    });
  }

  listReturns() {
    return this.db.query(
      `SELECT r.id, r.shop_order_id AS "shopOrderId", r.reason, r.status,
              r.refund_paise AS "refundPaise",
              r.commission_reversed_paise AS "commissionReversedPaise",
              r.created_at AS "createdAt", s.name AS "shopName"
         FROM ~.returns r
         JOIN ~.shop_orders so ON so.id = r.shop_order_id
         JOIN ~.shops s ON s.id = so.shop_id
        ORDER BY r.created_at DESC
        LIMIT 100`,
    );
  }

  async resolveReturn(
    actorId: string,
    returnId: string,
    approve: boolean,
    restock = true,
  ) {
    return this.db.transaction(async (query) => {
      const [ret] = await query<{
        shop_order_id: string;
        status: string;
        refund_paise: number;
        items: { productId: string; qty: number; taxPaise: number }[];
      }>('SELECT * FROM ~.returns WHERE id = $1 FOR UPDATE', [returnId]);
      if (!ret) throw new NotFoundException('Return request not found');
      if (ret.status !== 'REQUESTED') {
        throw new ConflictException('Return is already resolved');
      }
      if (!approve) {
        await query(
          `UPDATE ~.returns SET status = 'REJECTED', resolved_at = now()
            WHERE id = $1`,
          [returnId],
        );
        return { id: returnId, status: 'REJECTED' };
      }

      const [so] = await query<{
        order_id: string;
        shop_id: string;
        subtotal_paise: number;
        commission_paise: number;
        bought: number;
      }>(
        `SELECT so.order_id, so.shop_id, so.subtotal_paise,
                COALESCE(so.commission_paise, 0) AS commission_paise,
                (SELECT sum(qty) FROM ~.order_items
                  WHERE shop_order_id = so.id)::int AS bought
           FROM ~.shop_orders so WHERE so.id = $1 FOR UPDATE`,
        [ret.shop_order_id],
      );
      const returned = ret.items.reduce((sum, item) => sum + item.qty, 0);
      const full = returned === so.bought;
      const tax = ret.items.reduce((sum, item) => sum + item.taxPaise, 0);
      const reversed = full
        ? so.commission_paise
        : proportion(
            so.commission_paise,
            ret.refund_paise - tax,
            so.subtotal_paise,
          );

      if (restock) {
        for (const item of ret.items) {
          await query(
            'UPDATE ~.stock SET on_hand = on_hand + $2 WHERE product_id = $1',
            [item.productId, item.qty],
          );
          await query(
            `INSERT INTO ~.stock_movements
               (product_id, type, qty, ref, actor_id)
             VALUES ($1, 'RETURN', $2, $3, $4)`,
            [item.productId, item.qty, returnId, actorId],
          );
        }
      }
      await query(
        `UPDATE ~.returns SET status = 'APPROVED', restocked = $3,
                commission_reversed_paise = $2, resolved_at = now()
          WHERE id = $1`,
        [returnId, reversed, restock],
      );
      if (full) {
        await query(
          `UPDATE ~.shop_orders SET status = 'RETURNED' WHERE id = $1`,
          [ret.shop_order_id],
        );
      }
      await query(
        `UPDATE ~.orders SET refund_due_paise = refund_due_paise + $2
          WHERE id = $1`,
        [so.order_id, ret.refund_paise],
      );
      await query(
        `UPDATE ~.commission_records
            SET reversed_paise = reversed_paise + $2,
                status = CASE WHEN reversed_paise + $2 >= commission_paise
                              THEN 'REVERSED' ELSE status END
          WHERE source_type = 'SHOP_ORDER' AND source_id = $1`,
        [ret.shop_order_id, reversed],
      );
      // Taken from what the shop is owed, now or at its next settlement.
      await postLedger(query, `return:${returnId}`, [
        {
          account: 'SHOP_PAYABLE',
          partyId: so.shop_id,
          debit: ret.refund_paise - reversed,
        },
        { account: 'COMMISSION_INCOME', debit: reversed },
        { account: 'REFUND_PAYABLE', credit: ret.refund_paise },
      ]);
      await this.config.audit(
        query,
        actorId,
        'returns',
        returnId,
        'APPROVE_RETURN',
        { refundPaise: ret.refund_paise, commissionReversedPaise: reversed },
      );
      return {
        id: returnId,
        status: 'APPROVED',
        refundPaise: ret.refund_paise,
        commissionReversedPaise: reversed,
      };
    });
  }

  /** Returns held stock for orders that were not paid in time. */
  async releaseExpired() {
    const due = await this.db.query<{ id: string }>(
      `SELECT id FROM ~.orders
        WHERE status = 'PENDING_PAYMENT' AND reserved_until < now() LIMIT 20`,
    );
    for (const { id } of due) {
      await this.confirmPayment(id).catch(() => undefined);
      await this.release(id, 'EXPIRED');
    }
  }

  private release(orderId: string, status: 'CANCELLED' | 'EXPIRED') {
    return this.db.transaction(async (query) => {
      const changed = await query(
        `UPDATE ~.orders SET status = $2
          WHERE id = $1 AND status = 'PENDING_PAYMENT' RETURNING id`,
        [orderId, status],
      );
      if (!changed.length) return;
      for (const item of await itemsOf(query, orderId)) {
        await query(
          `UPDATE ~.stock SET reserved = reserved - $2 WHERE product_id = $1`,
          [item.product_id, item.qty],
        );
      }
    });
  }
}
