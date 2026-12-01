import { createHmac, timingSafeEqual } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { RpcException } from '@nestjs/microservices';

const API_VERSION = '2026-01-01';

export interface CashfreeOrder {
  cf_order_id: string;
  order_id: string;
  order_status: string;
  payment_session_id: string;
}

export interface CreateCashfreeOrder {
  order_id: string;
  order_amount: number;
  order_currency: string;
  customer_details: {
    customer_id: string;
    customer_name: string;
    customer_email?: string;
    customer_phone: string;
  };
  order_meta: { return_url: string; notify_url?: string };
}

@Injectable()
export class CashfreeService {
  private readonly logger = new Logger(CashfreeService.name);

  get mode(): 'sandbox' | 'production' {
    return process.env.CASHFREE_ENV === 'production' ? 'production' : 'sandbox';
  }

  assertConfigured() {
    this.credentials();
  }

  createOrder(order: CreateCashfreeOrder) {
    return this.request('/orders', {
      method: 'POST',
      body: JSON.stringify(order),
    });
  }

  getOrder(orderId: string) {
    return this.request(`/orders/${encodeURIComponent(orderId)}`);
  }

  /** Cashfree signs `timestamp + raw body` with the client secret. */
  isValidSignature(rawBody: Buffer, timestamp: string, signature: string) {
    const expected = createHmac('sha256', this.credentials().secret)
      .update(timestamp)
      .update(rawBody)
      .digest('base64');
    const a = Buffer.from(expected);
    const b = Buffer.from(signature);
    return a.length === b.length && timingSafeEqual(a, b);
  }

  private credentials() {
    const id = process.env.CASHFREE_APP_ID;
    const secret = process.env.CASHFREE_SECRET_KEY;
    if (!id || !secret) {
      throw new RpcException({
        statusCode: 503,
        message:
          'Cashfree is not configured: set CASHFREE_APP_ID and CASHFREE_SECRET_KEY',
      });
    }
    return { id, secret };
  }

  private async request(
    path: string,
    init: RequestInit = {},
  ): Promise<CashfreeOrder> {
    const { id, secret } = this.credentials();
    const base =
      this.mode === 'production'
        ? 'https://api.cashfree.com/pg'
        : 'https://sandbox.cashfree.com/pg';

    let response: Response;
    try {
      response = await fetch(base + path, {
        ...init,
        headers: {
          'content-type': 'application/json',
          'x-api-version': API_VERSION,
          'x-client-id': id,
          'x-client-secret': secret,
        },
        signal: AbortSignal.timeout(10_000),
      });
    } catch (error) {
      this.logger.error(`Cashfree request failed: ${String(error)}`);
      throw new RpcException({
        statusCode: 502,
        message: 'Could not reach Cashfree',
      });
    }

    if (!response.ok) {
      this.logger.error(
        `Cashfree answered ${response.status}: ${await response.text()}`,
      );
      throw new RpcException({
        statusCode: 502,
        message: 'Cashfree rejected the request',
      });
    }
    return (await response.json()) as CashfreeOrder;
  }
}
