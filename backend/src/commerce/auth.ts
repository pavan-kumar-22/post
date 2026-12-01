import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
  createParamDecorator,
  mixin,
} from '@nestjs/common';
import type { CanActivate, ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import { DatabaseService } from './database.service.js';
import { ProvidersService } from './providers.service.js';
import type { Login } from './schemas.js';

export type Role = 'ADMIN' | 'SHOP_OWNER' | 'FIELD_STAFF' | 'DEALER' | 'RIDER';

/** Everyone who signs in is a customer; roles add to that. */
export interface User {
  id: string;
  phone: string;
  name: string;
  roles: Role[];
}

type AuthedRequest = Request & { user?: User };

const SESSION_DAYS = 30;
const hash = (token: string) =>
  createHash('sha256').update(token).digest('hex');
const bearer = (request: Request) =>
  request.headers.authorization?.match(/^Bearer ([A-Za-z0-9_-]{20,})$/)?.[1];

export function hasValidAdminKey(request: Request) {
  const expected = process.env.ADMIN_KEY;
  if (!expected) return false;
  const given = Buffer.from(String(request.headers['x-admin-key'] ?? ''));
  const key = Buffer.from(expected);
  return given.length === key.length && timingSafeEqual(given, key);
}

@Injectable()
export class AuthService {
  constructor(
    private readonly db: DatabaseService,
    private readonly providers: ProvidersService,
  ) {}

  async requestOtp(phone: string) {
    // The test code is public, so it must never open a production system.
    if (
      process.env.NODE_ENV === 'production' &&
      process.env.SMS_MODE !== 'live'
    ) {
      throw new ServiceUnavailableException('Sign-in needs SMS_MODE=live');
    }
    const result = await this.providers.sendOtp(phone);
    // Remember whose code this is: the caller cannot choose the number later.
    await this.db.query(
      `INSERT INTO ~.otp_logins (session_id, phone, expires_at)
       VALUES ($1, $2, now() + interval '10 minutes')`,
      [result.sessionId, phone],
    );
    return result;
  }

  async login({ sessionId, otp, name }: Login) {
    const [pending] = await this.db.query<{ phone: string }>(
      `SELECT phone FROM ~.otp_logins
        WHERE session_id = $1 AND expires_at > now()`,
      [sessionId],
    );
    if (!pending) throw new BadRequestException('Ask for a new code');
    await this.providers.verifyOtp(sessionId, otp);

    const token = randomBytes(32).toString('base64url');
    await this.db.transaction(async (query) => {
      const used = await query(
        'DELETE FROM ~.otp_logins WHERE session_id = $1 RETURNING phone',
        [sessionId],
      );
      if (!used.length) throw new BadRequestException('Ask for a new code');

      const userId = await this.findOrCreate(query, pending.phone, name);
      const rawAdmin = process.env.ADMIN_PHONE?.trim() ?? '';
      const adminDigits = rawAdmin.slice(-10);
      if (adminDigits.length === 10 && pending.phone === `+91${adminDigits}`) {
        await query(
          `INSERT INTO ~.user_roles (user_id, role) VALUES ($1, 'ADMIN')
           ON CONFLICT DO NOTHING`,
          [userId],
        );
      }
      await query(
        `INSERT INTO ~.sessions (token_hash, user_id, expires_at)
         VALUES ($1, $2, now() + make_interval(days => $3))`,
        [hash(token), userId, SESSION_DAYS],
      );
    });
    return { token, user: await this.userFor(token) };
  }

  /** Creates the account if needed; a name never overwrites an existing one. */
  async findOrCreate(
    query: DatabaseService['query'],
    phone: string,
    name = '',
  ) {
    const [user] = await query<{ id: string }>(
      `INSERT INTO ~.users (phone, name) VALUES ($1, $2)
       ON CONFLICT (phone) DO UPDATE
         SET name = CASE WHEN users.name = '' THEN $2 ELSE users.name END
       RETURNING id`,
      [phone, name],
    );
    return user.id;
  }

  async userFor(token: string) {
    const [user] = await this.db.query<User>(
      `SELECT u.id, u.phone, u.name,
              COALESCE(array_agg(r.role) FILTER (WHERE r.role IS NOT NULL),
                       '{}') AS roles
         FROM ~.sessions s
         JOIN ~.users u ON u.id = s.user_id
         LEFT JOIN ~.user_roles r ON r.user_id = u.id
        WHERE s.token_hash = $1 AND s.expires_at > now()
        GROUP BY u.id`,
      [hash(token)],
    );
    return user;
  }

  async logout(request: Request) {
    await this.db.query('DELETE FROM ~.sessions WHERE token_hash = $1', [
      hash(bearer(request) ?? ''),
    ]);
  }
}

/** Requires a signed-in user and, when roles are given, one of them. */
export function SignedIn(...roles: Role[]) {
  @Injectable()
  class Guard implements CanActivate {
    constructor(readonly auth: AuthService) {}

    async canActivate(context: ExecutionContext) {
      const request = context.switchToHttp().getRequest<AuthedRequest>();
      const token = bearer(request);
      const user = token ? await this.auth.userFor(token) : undefined;
      if (!user) throw new UnauthorizedException('Please sign in');
      if (roles.length && !roles.some((role) => user.roles.includes(role))) {
        throw new ForbiddenException('You do not have access to this');
      }
      request.user = user;
      return true;
    }
  }
  return mixin(Guard);
}

/** Allows either a signed-in user with one of `roles` or a valid x-admin-key. */
export function SignedInOrAdminKey(...roles: Role[]) {
  @Injectable()
  class Guard implements CanActivate {
    constructor(readonly auth: AuthService) {}

    async canActivate(context: ExecutionContext) {
      const request = context.switchToHttp().getRequest<AuthedRequest>();
      if (hasValidAdminKey(request)) return true;
      const token = bearer(request);
      const user = token ? await this.auth.userFor(token) : undefined;
      if (!user) throw new UnauthorizedException('Please sign in');
      if (roles.length && !roles.some((role) => user.roles.includes(role))) {
        throw new ForbiddenException('You do not have access to this');
      }
      request.user = user;
      return true;
    }
  }
  return mixin(Guard);
}

export const CurrentUser = createParamDecorator(
  (_data: unknown, context: ExecutionContext) =>
    context.switchToHttp().getRequest<AuthedRequest>().user,
);
