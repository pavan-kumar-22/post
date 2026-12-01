import { randomUUID } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { RpcException } from '@nestjs/microservices';
import { CashfreeService } from '../cashfree/cashfree.service.js';
import { PaymentsRepository } from './payments.repository.js';
import type { AmountPayment, CreateOrder } from './payments.schemas.js';

// The price lives on the server so the browser cannot change it.
export const PRODUCT = {
  name: 'Sample product',
  amount: 499,
  currency: 'INR',
};

@Injectable()
export class PaymentsService {
  private readonly logger = new Logger(PaymentsService.name);

  constructor(
    private readonly cashfree: CashfreeService,
    private readonly orders: PaymentsRepository,
  ) {}

  getProduct() {
    return PRODUCT;
  }

  createOrder(customer: CreateOrder) {
    return this.open(customer, PRODUCT.amount, '/');
  }

  /** A payment for the amount of a shop order or a service stage. */
  createForAmount({ amountPaise, name, phone, returnPath }: AmountPayment) {
    return this.open(
      { name, email: '', phone: phone.slice(-10) },
      amountPaise / 100,
      returnPath,
    );
  }

  private async open(
    customer: CreateOrder,
    amount: number,
    returnPath: string,
  ) {
    this.cashfree.assertConfigured();

    const orderId = `order_${randomUUID().replaceAll('-', '')}`;
    await this.orders.insert({
      orderId,
      amount,
      currency: PRODUCT.currency,
      ...customer,
    });

    const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:5180';
    const publicApiUrl = process.env.PUBLIC_API_URL;

    try {
      const order = await this.cashfree.createOrder({
        order_id: orderId,
        order_amount: amount,
        order_currency: PRODUCT.currency,
        customer_details: {
          customer_id: `cust_${randomUUID().replaceAll('-', '')}`,
          customer_name: customer.name,
          customer_email: customer.email || undefined,
          customer_phone: customer.phone,
        },
        order_meta: {
          return_url: `${frontendUrl}${returnPath}?order_id=${orderId}`,
          notify_url: publicApiUrl
            ? `${publicApiUrl}/payments/webhook`
            : undefined,
        },
      });
      await this.orders.setStatus(
        orderId,
        order.order_status,
        order.cf_order_id,
      );
      return {
        orderId,
        paymentSessionId: order.payment_session_id,
        mode: this.cashfree.mode,
      };
    } catch (error) {
      await this.orders.setStatus(orderId, 'FAILED');
      throw error;
    }
  }

  async getOrder(orderId: string) {
    let order = await this.findOrFail(orderId);
    if (order.status === 'ACTIVE') {
      await this.syncStatus(orderId);
      order = await this.findOrFail(orderId);
    }
    return {
      orderId: order.order_id,
      amount: order.amount,
      currency: order.currency,
      status: order.status,
    };
  }

  async handleWebhook(rawBody: Buffer, timestamp: string, signature: string) {
    if (!this.cashfree.isValidSignature(rawBody, timestamp, signature)) {
      throw new RpcException({ statusCode: 401, message: 'Invalid signature' });
    }
    const event = JSON.parse(rawBody.toString('utf8')) as {
      data?: { order?: { order_id?: string } };
    };
    const orderId = event.data?.order?.order_id;
    // Acknowledge events for orders we don't know, such as dashboard tests.
    if (!orderId || !(await this.orders.find(orderId))) {
      this.logger.warn(`Ignored webhook for unknown order ${orderId}`);
      return { received: true };
    }
    // Ask Cashfree for the current state instead of trusting event order.
    const status = await this.syncStatus(orderId);
    return { received: true, orderId, status };
  }

  private async findOrFail(orderId: string) {
    const order = await this.orders.find(orderId);
    if (!order) {
      throw new RpcException({ statusCode: 404, message: 'Order not found' });
    }
    return order;
  }

  private async syncStatus(orderId: string) {
    const remote = await this.cashfree.getOrder(orderId);
    await this.orders.setStatus(orderId, remote.order_status);
    return remote.order_status;
  }
}
