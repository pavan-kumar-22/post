import { Injectable, Logger } from '@nestjs/common';
import { RpcException } from '@nestjs/microservices';
import { uberMode } from './uber.mode.js';
import { UberSimulator } from './uber.simulator.js';

const AUTH_URL = 'https://auth.uber.com/oauth/v2/token';
const API_URL = 'https://api.uber.com/v1/customers';
const DAY_MS = 24 * 60 * 60 * 1000;

/** Authenticated access to the Uber Direct API. */
@Injectable()
export class UberClient {
  private readonly logger = new Logger(UberClient.name);
  private readonly simulator = new UberSimulator();
  private session?: { token: Promise<string>; expiresAt: number };

  get<T>(path: string) {
    return this.request<T>(path);
  }

  post<T>(path: string, body: object = {}) {
    return this.request<T>(path, body);
  }

  private async request<T>(path: string, body?: object): Promise<T> {
    if (uberMode() === 'test') return this.simulator.reply(path, body) as T;

    const customerId = this.setting('UBER_CUSTOMER_ID');
    const send = async () =>
      this.fetch(`${API_URL}/${encodeURIComponent(customerId)}${path}`, {
        method: body ? 'POST' : 'GET',
        body: body && JSON.stringify(body),
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${await this.token()}`,
        },
      });

    let response = await send();
    if (response.status === 401) {
      this.session = undefined;
      response = await send();
    }
    const data = (await response.json().catch(() => null)) as {
      message?: string;
    } | null;

    if (!response.ok || !data) {
      this.logger.error(
        `Uber answered ${response.status}: ${JSON.stringify(data)}`,
      );
      const rejected = [400, 404, 409].includes(response.status);
      throw new RpcException({
        statusCode: rejected ? response.status : 502,
        message:
          (rejected && data?.message) || 'Uber could not do that request',
      });
    }
    return data as T;
  }

  /** Tokens last 30 days and token requests are limited, so reuse them. */
  private token() {
    if (!this.session || Date.now() >= this.session.expiresAt) {
      const token = this.signIn();
      this.session = { token, expiresAt: Date.now() + 29 * DAY_MS };
      token.catch(() => (this.session = undefined));
    }
    return this.session.token;
  }

  private async signIn() {
    const response = await this.fetch(AUTH_URL, {
      method: 'POST',
      body: new URLSearchParams({
        client_id: this.setting('UBER_CLIENT_ID'),
        client_secret: this.setting('UBER_CLIENT_SECRET'),
        grant_type: 'client_credentials',
        scope: 'eats.deliveries',
      }),
    });
    const data = (await response.json().catch(() => null)) as {
      access_token?: string;
    } | null;
    if (!response.ok || !data?.access_token) {
      this.logger.error(`Uber sign-in failed: ${response.status}`);
      throw new RpcException({
        statusCode: 502,
        message: 'Uber sign-in failed: check the client ID and secret',
      });
    }
    return data.access_token;
  }

  private setting(name: string) {
    const value = process.env[name];
    if (!value) {
      throw new RpcException({
        statusCode: 503,
        message: `Uber Direct is not configured: set ${name}`,
      });
    }
    return value;
  }

  private async fetch(url: string, init: RequestInit) {
    try {
      return await fetch(url, { ...init, signal: AbortSignal.timeout(12_000) });
    } catch (error) {
      this.logger.error(`Uber request failed: ${String(error)}`);
      throw new RpcException({
        statusCode: 502,
        message: 'Could not reach Uber',
      });
    }
  }
}
