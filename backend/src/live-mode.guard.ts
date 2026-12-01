import { timingSafeEqual } from 'node:crypto';
import {
  ServiceUnavailableException,
  UnauthorizedException,
  mixin,
} from '@nestjs/common';
import type { CanActivate, ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';

/**
 * While the setting named `modeVariable` is "live", requests need an
 * x-admin-key header equal to ADMIN_KEY. Test mode needs no key.
 */
export function LiveModeGuard(modeVariable: string) {
  class Guard implements CanActivate {
    canActivate(context: ExecutionContext) {
      if (process.env[modeVariable] !== 'live') return true;

      const expected = process.env.ADMIN_KEY;
      if (!expected) {
        throw new ServiceUnavailableException('Set ADMIN_KEY to use live mode');
      }
      const request = context.switchToHttp().getRequest<Request>();
      const given = Buffer.from(String(request.headers['x-admin-key'] ?? ''));
      const key = Buffer.from(expected);
      if (given.length !== key.length || !timingSafeEqual(given, key)) {
        throw new UnauthorizedException('Wrong access key');
      }
      return true;
    }
  }
  return mixin(Guard);
}
