import { createHmac } from 'node:crypto';
import { CashfreeService } from './cashfree.service.js';

describe('CashfreeService.isValidSignature', () => {
  const body = Buffer.from('{"data":{"order":{"order_amount":499.00}}}');
  const timestamp = '1700000000000';
  const service = new CashfreeService();
  const signature = createHmac('sha256', 'secret')
    .update(timestamp + body.toString())
    .digest('base64');

  beforeEach(() => {
    vi.stubEnv('CASHFREE_APP_ID', 'id');
    vi.stubEnv('CASHFREE_SECRET_KEY', 'secret');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('accepts a correct signature', () => {
    expect(service.isValidSignature(body, timestamp, signature)).toBe(true);
  });

  it('rejects a changed body, timestamp or signature', () => {
    const changed = Buffer.from(body.toString().replace('499', '1'));
    expect(service.isValidSignature(changed, timestamp, signature)).toBe(false);
    expect(service.isValidSignature(body, '1', signature)).toBe(false);
    expect(service.isValidSignature(body, timestamp, 'bad')).toBe(false);
  });
});
