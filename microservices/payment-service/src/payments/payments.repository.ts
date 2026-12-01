
import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service.js';

export interface OrderRow {
  order_id: string;
  amount: string;
  currency: string;
  status: string;
}

export interface NewOrder {
  orderId: string;
  amount: number;
  currency: string;
  name: string;
  email: string;
  phone: string;
}

@Injectable()
export class PaymentsRepository {
  constructor(private readonly db: DatabaseService) {}

  async insert(order: NewOrder) {
    await this.db.query(
      `INSERT INTO payment_orders
         (order_id, amount, currency, status, customer_name, customer_email, customer_phone)
       VALUES ($1, $2, $3, 'CREATED', $4, $5, $6)`,
      [
        order.orderId,
        order.amount,
        order.currency,
        order.name,
        order.email,
        order.phone,
      ],
    );
  }

  async find(orderId: string) {
    const { rows } = await this.db.query<OrderRow>(
      `SELECT order_id, amount, currency, status
         FROM payment_orders WHERE order_id = $1`,
      [orderId],
    );
    return rows.at(0);
  }

  /** PAID is final: a late or out-of-order update never overwrites it. */
  async setStatus(orderId: string, status: string, cfOrderId?: string) {
    await this.db.query(
      `UPDATE payment_orders
          SET status = $2, cf_order_id = COALESCE($3, cf_order_id), updated_at = now()
        WHERE order_id = $1 AND status <> 'PAID'`,
      [orderId, status, cfOrderId ?? null],
    );
  }
}
