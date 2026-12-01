import { Injectable, Logger } from '@nestjs/common';
import type { OnApplicationShutdown } from '@nestjs/common';
import pg from 'pg';
import { SCHEMA_SQL } from './schema.js';

// bigint columns hold paise, which stay far below the safe integer limit.
pg.types.setTypeParser(20, Number);

/**
 * Runs one statement. "~" in the text is replaced by the schema name, because a
 * pooled connection cannot keep a search_path. Use "$n" values for all input.
 */
export type Query = <Row extends pg.QueryResultRow = pg.QueryResultRow>(
  text: string,
  values?: unknown[],
) => Promise<Row[]>;

@Injectable()
export class DatabaseService implements OnApplicationShutdown {
  private readonly logger = new Logger(DatabaseService.name);
  private connection?: Promise<pg.Pool>;

  /** True once something has used the database. */
  get started() {
    return this.connection !== undefined;
  }

  query: Query = async <Row extends pg.QueryResultRow>(
    text: string,
    values?: unknown[],
  ) => {
    const pool = await this.pool();
    return (await pool.query<Row>(this.named(text), values)).rows;
  };

  /** Runs `work` in one transaction; any error undoes all of it. */
  async transaction<T>(work: (query: Query) => Promise<T>): Promise<T> {
    const client = await (await this.pool()).connect();
    const query: Query = async <Row extends pg.QueryResultRow>(
      text: string,
      values?: unknown[],
    ) => (await client.query<Row>(this.named(text), values)).rows;
    try {
      await client.query('BEGIN');
      const result = await work(query);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async onApplicationShutdown() {
    await (await this.connection)?.end();
  }

  /** Connects and creates missing tables on first use. */
  private pool() {
    if (!this.connection) {
      this.connection = this.connect();
      this.connection.catch(() => (this.connection = undefined));
    }
    return this.connection;
  }

  private async connect() {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) throw new Error('DATABASE_URL is not set');
    const pool = new pg.Pool({
      connectionString,
      connectionTimeoutMillis: 20_000,
    });
    // An idle connection dropped by the server must not crash the process.
    pool.on('error', (error) => this.logger.warn(error.message));

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      // Stops two instances creating the tables at the same time.
      await client.query('SELECT pg_advisory_xact_lock(727001)');
      await client.query(this.named(SCHEMA_SQL));
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      client.release();
      await pool.end();
      throw error;
    }
    client.release();
    return pool;
  }

  private named(text: string) {
    const schema = process.env.COMMERCE_SCHEMA || 'commerce';
    if (!/^[a-z_]+$/.test(schema)) throw new Error('Invalid COMMERCE_SCHEMA');
    return text.replaceAll('~', schema);
  }
}
