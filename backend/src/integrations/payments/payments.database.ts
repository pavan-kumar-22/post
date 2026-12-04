import { Injectable, Logger } from '@nestjs/common';
import type { OnApplicationShutdown, OnModuleInit } from '@nestjs/common';
import pg from 'pg';

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS payment_orders (
    order_id           text PRIMARY KEY,
    cf_order_id        text,
    amount             numeric(10, 2) NOT NULL,
    currency           text NOT NULL,
    status             text NOT NULL,
    customer_name      text NOT NULL,
    customer_email     text NOT NULL,
    customer_phone     text NOT NULL,
    created_at         timestamptz NOT NULL DEFAULT now(),
    updated_at         timestamptz NOT NULL DEFAULT now()
  )
`;

@Injectable()
export class PaymentsDatabase implements OnModuleInit, OnApplicationShutdown {
  private readonly logger = new Logger(PaymentsDatabase.name);
  private pool: pg.Pool;

  async onModuleInit() {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) throw new Error('DATABASE_URL is not set');
    this.pool = new pg.Pool({
      connectionString,
      connectionTimeoutMillis: 20_000,
    });
    // An idle connection dropped by the server must not crash the process.
    this.pool.on('error', (error) => this.logger.warn(error.message));
    await this.pool.query(SCHEMA);
  }

  query<Row extends pg.QueryResultRow>(text: string, values?: unknown[]) {
    return this.pool.query<Row>(text, values);
  }

  async onApplicationShutdown() {
    await this.pool?.end();
  }
}
