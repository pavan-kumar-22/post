import { Injectable } from '@nestjs/common';
import { DatabaseService } from './database.service.js';
import type { Query } from './database.service.js';

export type CustomerAppMode = 'BOTH' | 'COMMERCE_ONLY' | 'SERVICES_ONLY';

export interface PlatformConfig {
  appName: string;
  customerAppMode: CustomerAppMode;
  enabledServiceCategories: string[];
  serviceGstPercent: number;
  advancePercent: number;
  leadExpiryMinutes: number;
  leadLockMonths: number;
  defaultCommerceCommissionBps: number;
  dealerCommissionBps: number;
  shopAcceptMinutes: number;
  returnWindowDays: number;
}

const DEFAULT_CATEGORIES = [
  'CARPENTRY',
  'FENCING',
  'ROOFING',
  'ALUMINIUM',
  'DOORS_WINDOWS',
  'FURNITURE',
  'OTHER',
];

@Injectable()
export class ConfigService {
  constructor(private readonly db: DatabaseService) {}

  defaults(): PlatformConfig {
    return {
      appName: process.env.APP_BRAND_NAME || 'Fencing & Wood Works',
      customerAppMode: 'BOTH',
      enabledServiceCategories: DEFAULT_CATEGORIES,
      serviceGstPercent: Number(process.env.SERVICE_GST_PERCENT || 0),
      advancePercent: Number(process.env.ADVANCE_PERCENT || 40),
      leadExpiryMinutes: 30,
      leadLockMonths: 12,
      defaultCommerceCommissionBps: 800,
      dealerCommissionBps: 1000,
      shopAcceptMinutes: 5,
      returnWindowDays: 7,
    };
  }

  async get(): Promise<PlatformConfig> {
    const [row] = await this.db.query<{ value: Partial<PlatformConfig> }>(
      `SELECT value FROM ~.app_settings WHERE key = 'platform_config'`,
    );
    return { ...this.defaults(), ...row?.value };
  }

  async update(actorId: string, patch: Partial<PlatformConfig>) {
    const current = await this.get();
    const next: PlatformConfig = { ...current, ...patch };
    await this.db.transaction(async (query) => {
      await query(
        `INSERT INTO ~.app_settings (key, value, updated_at)
         VALUES ('platform_config', $1::jsonb, now())
         ON CONFLICT (key) DO UPDATE
           SET value = EXCLUDED.value, updated_at = now()`,
        [JSON.stringify(next)],
      );
      await this.audit(
        query,
        actorId,
        'app_settings',
        'platform_config',
        'UPDATE_CONFIG',
        patch,
      );
    });
    return next;
  }

  async audit(
    query: Query,
    actorId: string | undefined,
    entity: string,
    entityId: string,
    action: string,
    data: object = {},
  ) {
    await query(
      `INSERT INTO ~.audit_logs (actor_id, entity, entity_id, action, data)
       VALUES ($1, $2, $3, $4, $5::jsonb)`,
      [actorId ?? null, entity, entityId, action, JSON.stringify(data)],
    );
  }
}
