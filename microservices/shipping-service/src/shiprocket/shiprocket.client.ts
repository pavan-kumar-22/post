import { Injectable, Logger } from '@nestjs/common';
import { RpcException } from '@nestjs/microservices';
import { shiprocketMode } from './shiprocket.mode.js';
import { simulate } from './shiprocket.simulator.js';

const BASE_URL = 'https://apiv2.shiprocket.in/v1/external';
// Tokens last 10 days; renew a day early.
const TOKEN_LIFETIME_MS = 9 * 24 * 60 * 60 * 1000;

/** Authenticated access to the Shiprocket API. */
@Injectable()
export class ShiprocketClient {
  private readonly logger = new Logger(ShiprocketClient.name);
  private session?: { token: Promise<string>; expiresAt: number };

  get<T>(path: string) {
    return this.request<T>(path);
  }

  post<T>(path: string, body: object) {
    return this.request<T>(path, {
      method: 'POST',
      body: JSON.stringify(body),
    });
  }

  private async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    if (shiprocketMode() === 'test') return simulate(path) as T;

    let response = await this.send(path, init, await this.token());
    if (response.status === 401) {
      // The token was revoked or expired early: sign in once more.
      this.session = undefined;
      response = await this.send(path, init, await this.token());
    }
    const data = (await response.json().catch(() => null)) as {
      message?: string;
    } | null;

    if (!response.ok || !data) {
      this.logger.error(
        `Shiprocket answered ${response.status}: ${JSON.stringify(data)}`,
      );
      const rejected = [400, 404, 422].includes(response.status);
      throw new RpcException({
        statusCode: rejected ? 400 : 502,
        message:
          (rejected && data?.message) || 'Shiprocket could not do that request',
      });
    }
    return data as T;
  }

  private token() {
    if (!this.session || Date.now() >= this.session.expiresAt) {
      // Concurrent requests share one sign-in.
      const token = this.signIn();
      this.session = { token, expiresAt: Date.now() + TOKEN_LIFETIME_MS };
      token.catch(() => (this.session = undefined));
    }
    return this.session.token;
  }

  private async signIn() {
    const email = process.env.SHIPROCKET_EMAIL;
    const password = process.env.SHIPROCKET_PASSWORD;
    if (!email || !password) {
      throw new RpcException({
        statusCode: 503,
        message:
          'Shiprocket is not configured: set SHIPROCKET_EMAIL and SHIPROCKET_PASSWORD',
      });
    }
    const response = await this.send('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    const data = (await response.json().catch(() => null)) as {
      token?: string;
    } | null;
    if (!response.ok || !data?.token) {
      this.logger.error(`Shiprocket sign-in failed: ${response.status}`);
      throw new RpcException({
        statusCode: 502,
        message: 'Shiprocket sign-in failed: check the API user and password',
      });
    }
    return data.token;
  }

  private async send(path: string, init: RequestInit, token?: string) {
    try {
      return await fetch(BASE_URL + path, {
        ...init,
        headers: {
          'content-type': 'application/json',
          ...(token && { authorization: `Bearer ${token}` }),
        },
        signal: AbortSignal.timeout(12_000),
      });
    } catch (error) {
      this.logger.error(`Shiprocket request failed: ${String(error)}`);
      throw new RpcException({
        statusCode: 502,
        message: 'Could not reach Shiprocket',
      });
    }
  }
}
