import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Injectable } from '@nestjs/common';
import { ServiceError } from '../service-error.js';
import type { TemplateMessage, VerifyOtp } from './sms.schemas.js';
import { TwoFactorClient } from './two-factor.client.js';

export const TEST_OTP = '123456';
const RESEND_AFTER_MS = 30_000;
const OTP_LIFETIME_MS = 10 * 60_000;
const MAX_ATTEMPTS = 5;
const STATE_FILE = join(import.meta.dirname, '../../../.sms-sessions.json');

interface Session {
  expiresAt: number;
  attempts: number;
}

@Injectable()
export class SmsService {
  private readonly sessions = new Map<string, Session>();
  private readonly lastSent = new Map<string, number>();

  constructor(private readonly provider: TwoFactorClient) {
    this.loadState();
  }

  private loadState() {
    if (process.env.VITEST || !existsSync(STATE_FILE)) return;
    try {
      const raw = JSON.parse(readFileSync(STATE_FILE, 'utf8')) as {
        sessions?: [string, Session][];
        lastSent?: [string, number][];
      };
      for (const [id, s] of raw.sessions ?? []) this.sessions.set(id, s);
      for (const [phone, ts] of raw.lastSent ?? [])
        this.lastSent.set(phone, ts);
      this.forgetOld();
    } catch {
      // Ignore corrupt cache file and start clean.
    }
  }

  private saveState() {
    if (process.env.VITEST) return;
    try {
      writeFileSync(
        STATE_FILE,
        JSON.stringify({
          sessions: [...this.sessions.entries()],
          lastSent: [...this.lastSent.entries()],
        }),
      );
    } catch {
      // Best-effort persistence across restarts.
    }
  }

  /** 2Factor is contacted only when this is set to exactly "live". */
  getMode(): 'test' | 'live' {
    return process.env.SMS_MODE === 'live' ? 'live' : 'test';
  }

  async sendOtp(phone: string) {
    this.forgetOld();
    if (this.lastSent.has(phone)) {
      throw new ServiceError({
        statusCode: 429,
        message: 'Wait 30 seconds before asking for another code',
      });
    }
    // Claimed before sending, so two quick requests cannot both get through.
    this.lastSent.set(phone, Date.now());

    let sessionId: string;
    try {
      const template = process.env.TWOFACTOR_OTP_TEMPLATE;
      const suffix = template ? `/${encodeURIComponent(template)}` : '';
      sessionId =
        this.getMode() === 'test'
          ? `test-${randomUUID()}`
          : await this.provider.call(
              `SMS/${encodeURIComponent(phone)}/AUTOGEN${suffix}`,
            );
    } catch (error) {
      this.lastSent.delete(phone);
      throw error;
    }
    this.sessions.set(sessionId, {
      expiresAt: Date.now() + OTP_LIFETIME_MS,
      attempts: 0,
    });
    this.saveState();
    return {
      sessionId,
      ...(this.getMode() === 'test' && { testOtp: TEST_OTP }),
    };
  }

  async verifyOtp({ sessionId, otp }: VerifyOtp) {
    this.forgetOld();
    const session = this.sessions.get(sessionId);
    if (!session || session.attempts >= MAX_ATTEMPTS) {
      throw new ServiceError({
        statusCode: 400,
        message: 'This code has expired or had too many tries: send a new one',
      });
    }
    session.attempts++;
    this.saveState();

    if (this.getMode() === 'test') {
      if (otp !== TEST_OTP) {
        throw new ServiceError({ statusCode: 400, message: 'Wrong code' });
      }
    } else {
      // Throws unless 2Factor reports success.
      const result = await this.provider.call(
        `SMS/VERIFY/${encodeURIComponent(sessionId)}/${otp}`,
      );
      if (result !== 'OTP Matched') {
        throw new ServiceError({ statusCode: 400, message: result });
      }
    }
    // A code works once.
    this.sessions.delete(sessionId);
    this.saveState();
    return { verified: true };
  }

  async sendMessage({ phone, templateName, variables }: TemplateMessage) {
    if (this.getMode() === 'test') {
      return { id: `test-${randomUUID()}` };
    }
    const sender = process.env.TWOFACTOR_SENDER_ID;
    if (!sender) {
      throw new ServiceError({
        statusCode: 503,
        message: 'Set TWOFACTOR_SENDER_ID to send template messages',
      });
    }
    const id = await this.provider.call('ADDON_SERVICES/SEND/TSMS', {
      From: sender,
      To: phone,
      TemplateName: templateName,
      ...Object.fromEntries(
        variables.map((value, index) => [`VAR${index + 1}`, value]),
      ),
    });
    return { id };
  }

  private forgetOld() {
    const now = Date.now();
    for (const [phone, sentAt] of this.lastSent) {
      if (now - sentAt >= RESEND_AFTER_MS) this.lastSent.delete(phone);
    }
    for (const [id, session] of this.sessions) {
      if (now >= session.expiresAt) this.sessions.delete(id);
    }
  }
}
