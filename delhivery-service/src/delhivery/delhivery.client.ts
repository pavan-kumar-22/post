import { Injectable, Logger } from '@nestjs/common';
import { RpcException } from '@nestjs/microservices';
import { delhiveryMode } from './delhivery.mode.js';
import { simulate } from './delhivery.simulator.js';

const BASE_URLS = {
  staging: 'https://staging-express.delhivery.com',
  live: 'https://track.delhivery.com',
};

/** Authenticated access to the Delhivery API. */
@Injectable()
export class DelhiveryClient {
  private readonly logger = new Logger(DelhiveryClient.name);

  get<T>(path: string) {
    return this.request<T>(path);
  }

  /** Delhivery takes JSON wrapped in a "format=json&data=..." form body. */
  postData<T>(path: string, data: object) {
    return this.request<T>(path, {
      method: 'POST',
      body: new URLSearchParams({ format: 'json', data: JSON.stringify(data) }),
    });
  }

  private async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const mode = delhiveryMode();
    if (mode === 'test') return simulate(path) as T;

    const token = process.env.DELHIVERY_TOKEN;
    if (!token) {
      throw new RpcException({
        statusCode: 503,
        message: 'Delhivery is not configured: set DELHIVERY_TOKEN',
      });
    }

    let response: Response;
    try {
      response = await fetch(BASE_URLS[mode] + path, {
        ...init,
        headers: {
          accept: 'application/json',
          authorization: `Token ${token}`,
        },
        signal: AbortSignal.timeout(12_000),
      });
    } catch (error) {
      this.logger.error(`Delhivery request failed: ${String(error)}`);
      throw new RpcException({
        statusCode: 502,
        message: 'Could not reach Delhivery',
      });
    }

    const text = await response.text();
    if (response.ok) {
      try {
        return JSON.parse(text) as T;
      } catch {
        // Falls through: a reply that is not JSON is a failure.
      }
    }
    this.logger.error(
      `Delhivery answered ${response.status}: ${text.slice(0, 500)}`,
    );
    throw new RpcException({
      statusCode: 502,
      message: [401, 403].includes(response.status)
        ? `Delhivery refused the token: check it belongs to ${mode}`
        : 'Delhivery could not do that request',
    });
  }
}
