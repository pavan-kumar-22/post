import { priceJob, units, withGst } from './pricing.js';

const sheet = {
  ratePaise: 12_000,
  materialCostPaise: 7000,
  labourCostPaise: 1500,
  wastagePct: 10,
  minUnits: 100,
};

const listPrice = (units: number) =>
  priceJob(sheet, { method: 'RATE', marginBps: 0, transportPaise: 0 }, units);

describe('feet-based pricing', () => {
  it('measures roofing in square feet and fencing in running feet', () => {
    expect(units('SQFT', { lengthFt: 20, widthFt: 15, qty: 1 })).toBe(300);
    expect(units('RFT', { lengthFt: 120.5, qty: 2 })).toBe(241);
    expect(units('PIECE', { qty: 3 })).toBe(3);
    expect(units('FIXED', { qty: 5 })).toBe(1);
  });

  it('refuses a size that is incomplete', () => {
    expect(units('SQFT', { lengthFt: 20, qty: 1 })).toBeUndefined();
    expect(units('RFT', { qty: 1 })).toBeUndefined();
  });

  it('gives the price, and the cost with wastage on material only', () => {
    // 300 sq ft: sells at 120; costs 70 material + 10% waste, and 15 labour.
    expect(listPrice(300)).toEqual({
      units: 300,
      amountPaise: 3_600_000,
      costPaise: 2_760_000,
    });
  });

  it('charges the minimum for a small job but counts only its real cost', () => {
    expect(listPrice(40)).toEqual({
      units: 100,
      amountPaise: 1_200_000,
      costPaise: 368_000,
    });
  });

  it('adds GST on top', () => {
    expect(withGst(1_000_000, 18).totalPaise).toBe(1_180_000);
    expect(withGst(1_000_000, 0).gstPaise).toBe(0);
  });
});
