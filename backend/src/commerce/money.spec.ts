import {
  advanceAmount,
  commission,
  gstFromExclusive,
  ownDeliveryFee,
} from './money.js';

describe('money formulas', () => {
  it('matches the examples in the design document', () => {
    // Rs 2,000 at 8% is Rs 160; 5 km is 20 + 3 x 8 = Rs 44.
    expect(commission(200_000, 800)).toBe(16_000);
    expect(ownDeliveryFee(5000)).toBe(4400);
  });

  it('charges only the base fee when close, and refuses far addresses', () => {
    expect(ownDeliveryFee(1500)).toBe(2000);
    expect(ownDeliveryFee(10_001)).toBeUndefined();
  });

  it('splits off the advance in whole paise', () => {
    expect(advanceAmount(438_499, 40)).toBe(175_400);
  });

  it('computes exclusive GST from basis points', () => {
    expect(gstFromExclusive(100_000, 1800)).toBe(18_000);
    expect(gstFromExclusive(100_000, 0)).toBe(0);
  });
});
