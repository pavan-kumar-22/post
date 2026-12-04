import { HttpException, mixin } from '@nestjs/common';
import type { CanActivate, ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';

/** Counts requests per key inside a time window. */
export class RateLimiter {
  private readonly hits = new Map<string, number[]>();

  constructor(
    private readonly max: number,
    private readonly windowMs: number,
  ) {}

  /** True when this request is allowed. */
  allow(key: string, now = Date.now()) {
    const recent = (this.hits.get(key) ?? []).filter(
      (at) => now - at < this.windowMs,
    );
    if (recent.length >= this.max) {
      this.hits.set(key, recent);
      return false;
    }
    recent.push(now);
    this.hits.set(key, recent);
    if (this.hits.size > 10_000) this.sweep(now);
    return true;
  }

  private sweep(now: number) {
    for (const [key, list] of this.hits) {
      if (list.every((at) => now - at >= this.windowMs)) this.hits.delete(key);
    }
  }
}

/**
 * Limits one address to `max` requests in `minutes`. `setting` names an
 * environment variable that can change the limit. Behind a proxy or load
 * balancer, the app must trust it for the real address to be seen.
 */
export function Limit(setting: string, max: number, minutes: number) {
  class Guard implements CanActivate {
    readonly limiter = new RateLimiter(
      Number(process.env[setting]) || max,
      minutes * 60_000,
    );

    canActivate(context: ExecutionContext) {
      const request = context.switchToHttp().getRequest<Request>();
      if (!this.limiter.allow(request.ip ?? 'unknown')) {
        throw new HttpException(
          'Too many attempts. Please wait a few minutes and try again.',
          429,
        );
      }
      return true;
    }
  }
  return mixin(Guard);
}
