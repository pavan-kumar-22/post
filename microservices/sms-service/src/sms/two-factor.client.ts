import { Injectable, Logger } from '@nestjs/common';
import { RpcException } from '@nestjs/microservices';

const BASE_URL = 'https://2factor.in/API/V1';

export interface TwoFactorReply {
  Status?: string;
  Details?: string;
}

/**
 * 2Factor.in's API. The API key is part of the address, so addresses are
 * never logged.
 */
@Injectable()
export class TwoFactorClient {
  private readonly logger = new Logger(TwoFactorClient.name);

  async call(path: string, form?: Record<string, string>) {
    const key = process.env.TWOFACTOR_API_KEY;
    if (!key) {
      throw new RpcException({
        statusCode: 503,
        message: '2Factor is not configured: set TWOFACTOR_API_KEY',
      });
    }
    let response: Response;
    try {
      response = await fetch(
        `${BASE_URL}/${encodeURIComponent(key)}/${path}`,
        {
          method: form ? 'POST' : 'GET',
          body: form && new URLSearchParams(form),
          signal: AbortSignal.timeout(12_000),
        },
      );
    } catch {
      this.logger.error('2Factor request failed');
      throw new RpcException({
        statusCode: 502,
        message: 'Could not reach 2Factor',
      });
    }
    const reply = (await response
      .json()
      .catch(() => null)) as TwoFactorReply | null;

    if (reply?.Status !== 'Success' || !reply.Details) {
      const detail = reply?.Details?.replaceAll(key, '***');
      this.logger.error(`2Factor answered ${response.status}: ${detail}`);
      throw new RpcException({
        statusCode: response.status < 500 && detail ? 400 : 502,
        message: detail ?? '2Factor could not do that request',
      });
    }
    return reply.Details;
  }
}
