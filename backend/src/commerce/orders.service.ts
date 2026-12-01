import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import type { OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import type { User } from './auth.js';
import { CheckoutService } from './checkout.service.js';
import { DatabaseService } from './database.service.js';
import type { Query } from './database.service.js';
import { postLedger } from './ledger.js';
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
    // Fees are worked out here: nothing the browser says about money counts.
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
    const total = priced.reduce(
      (sum, { cart, option }) => sum + cart.subtotalPaise + option.feePaise,
      0,
    );

    const orderId = await this.db.transaction(async (query) => {
      const [order] = await query<{ id: string }>(
        `INSERT INTO ~.orders
           (customer_id, status, total_paise, address, reserved_until)
         VALUES ($1, 'PENDING_PAYMENT', $2, $3,
                 now() + make_interval(mins => $4))
         RETURNING id`,
        [user.id, total, JSON.stringify(address), RESERVATION_MINUTES],
      );
      for (const { cart, option } of priced) {
        const [shopOrder] = await query<{ id: string }>(
          `INSERT INTO ~.shop_orders (order_id, shop_id, status,
             subtotal_paise, delivery_method, delivery_paise)
           VALUES ($1, $2, 'AWAITING_PAYMENT', $3, $4, $5) RETURNING id`,
          [
            order.id,
            cart.shop.id,
            cart.subtotalPaise,
            option.method,
            option.feePaise,
          ],
        );
        for (const line of cart.lines) {
          await query(
            `INSERT INTO ~.order_items
               (shop_order_id, product_id, name, qty, unit_price_paise)
             VALUES ($1, $2, $3, $4, $5)`,
            [shopOrder.id, line.productId, line.name, line.qty, line.unitPaise],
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
      `SELECT id, status, total_paise AS "totalPaise",
              created_at AS "createdAt"
         FROM ~.orders WHERE customer_id = $1
        ORDER BY created_at DESC LIMIT 50`,
      [customerId],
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
      `SELECT id, status, total_paise AS "totalPaise",
              refund_due_paise AS "refundDuePaise", address,
              payment_session_id AS "paymentSessionId",
              reserved_until AS "reservedUntil", created_at AS "createdAt"
         FROM ~.orders WHERE id = $1`,
      [orderId],
    );
    const shops = await this.db.query(
      `SELECT so.id, s.name AS "shopName", so.status,
              so.subtotal_paise AS "subtotalPaise",
              so.delivery_method AS "deliveryMethod",
              so.delivery_paise AS "deliveryPaise",
              so.delivery_ref AS "deliveryRef",
              so.tracking_url AS "trackingUrl",
              json_agg(json_build_object('name', i.name, 'qty', i.qty,
                'unitPricePaise', i.unit_price_paise)) AS items
         FROM ~.shop_orders so
         JOIN ~.shops s ON s.id = so.shop_id
         JOIN ~.order_items i ON i.shop_order_id = so.id
        WHERE so.order_id = $1 GROUP BY so.id, s.name`,
      [orderId],
    );
    // Needed to reopen the payment page for an unpaid order.
    const paymentMode =
      process.env.CASHFREE_ENV === 'production' ? 'production' : 'sandbox';
    return { ...order, paymentMode, shops };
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
    await this.db.transaction(async (query) => {
      const [current] = await query<OrderRow>(
        'SELECT * FROM ~.orders WHERE id = $1 FOR UPDATE',
        [orderId],
      );
      const held = current.status === 'PENDING_PAYMENT';
      if (!held && current.status !== 'EXPIRED') return;

      const items = await itemsOf(query, orderId);
      // A late payment may find the released stock already sold.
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
        `UPDATE ~.shop_orders SET status = 'NEW' WHERE order_id = $1`,
        [orderId],
      );
    });
  }

  /** Returns held stock for orders that were not paid in time. */
  async releaseExpired() {
    const due = await this.db.query<{ id: string }>(
      `SELECT id FROM ~.orders
        WHERE status = 'PENDING_PAYMENT' AND reserved_until < now() LIMIT 20`,
    );
    for (const { id } of due) {
      // Do not expire an order that was paid at the last moment.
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
