import { RateLimiter } from './rate-limit.js';

describe('rate limiter', () => {
  it('blocks after the limit and allows again after the window', () => {
    const limiter = new RateLimiter(2, 1000);
    expect(limiter.allow('a', 0)).toBe(true);
    expect(limiter.allow('a', 10)).toBe(true);
    expect(limiter.allow('a', 20)).toBe(false);
    expect(limiter.allow('b', 20)).toBe(true);
    expect(limiter.allow('a', 1005)).toBe(true);
  });
});
