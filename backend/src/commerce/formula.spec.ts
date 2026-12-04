import { compile, evaluate, FormulaError } from './formula.js';
import { priceJob } from './pricing.js';

const roof = {
  length: 20,
  width: 12,
  qty: 1,
  units: 240,
  area: 240,
  perimeter: 64,
};

describe('material formulas', () => {
  it('works out arithmetic on the job sizes', () => {
    expect(evaluate('ceil(length / 3.5) * ceil(width / 12) * qty', roof)).toBe(
      6,
    );
    expect(evaluate('max(2, floor(perimeter / 10)) + units * 0.5', roof)).toBe(
      126,
    );
  });

  it('refuses anything that is not arithmetic', () => {
    for (const text of [
      'process.exit()',
      'constructor',
      'length; 1',
      'ceil(1, 2)',
      '(length',
      '',
    ]) {
      expect(() => compile(text)).toThrow(FormulaError);
    }
  });

  it('refuses results that are not a quantity', () => {
    expect(() => evaluate('length / 0', roof)).toThrow(FormulaError);
    expect(() => evaluate('0 - length', roof)).toThrow(FormulaError);
  });
});

describe('price of a job', () => {
  const rate = {
    ratePaise: 10_000,
    materialCostPaise: 0,
    labourCostPaise: 1_000,
    wastagePct: 0,
    minUnits: 0,
  };
  const byRate = {
    method: 'RATE' as const,
    marginBps: 0,
    transportPaise: 5_000,
  };
  const costPlus = {
    ...byRate,
    method: 'COST_PLUS' as const,
    marginBps: 2_500,
  };

  it('keeps our profit the same when the customer brings material', () => {
    const ours = priceJob(rate, byRate, 100, {
      oursPaise: 500_000,
      customerPaise: 0,
    });
    const theirs = priceJob(rate, byRate, 100, {
      oursPaise: 200_000,
      customerPaise: 300_000,
    });
    expect(ours.amountPaise).toBe(1_005_000);
    expect(theirs.amountPaise).toBe(705_000);
    expect(theirs.amountPaise - theirs.costPaise).toBe(
      ours.amountPaise - ours.costPaise,
    );
  });

  it('never charges less than labour and transport', () => {
    const job = priceJob(rate, byRate, 100, {
      oursPaise: 0,
      customerPaise: 9_000_000,
    });
    expect(job.amountPaise).toBe(105_000);
  });

  it('adds the margin to materials, labour and transport', () => {
    const job = priceJob(rate, costPlus, 100, {
      oursPaise: 500_000,
      customerPaise: 0,
    });
    expect(job).toEqual({
      units: 100,
      costPaise: 605_000,
      amountPaise: 756_250,
    });
  });
});
