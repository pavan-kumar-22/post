import { splitRelease } from './earnings.js';
import { gstIncluded, proportion } from './money.js';

// The plan's roof job: Rs 37,200 plus 18% GST.
const job = {
  totalPaise: 4_389_600,
  quoteTotalPaise: 4_389_600,
  gstPaise: 669_600,
};

describe('releasing earnings by stage', () => {
  it('takes dealer commission on the value without GST', () => {
    const all = splitRelease(0, job.totalPaise, job, 1000);

    expect(all.withoutGst).toBe(3_720_000);
    expect(all.commission).toBe(372_000);
  });

  it('adds up exactly over the four stages', () => {
    const stages = [1_755_840, 3_072_720, 3_950_640, 4_389_600];
    let released = 0;
    let commission = 0;
    let gst = 0;
    for (const upTo of stages) {
      const share = splitRelease(released, upTo, job, 1000);
      released = upTo;
      commission += share.commission;
      gst += share.gst;
    }

    expect(commission).toBe(372_000);
    expect(gst).toBe(669_600);
  });
});

describe('prices that include GST', () => {
  it('finds the GST inside a price', () => {
    // Rs 1,000 including 18% is Rs 847.46 plus Rs 152.54.
    expect(gstIncluded(100_000, 1800)).toBe(15_254);
    expect(gstIncluded(100_000, 0)).toBe(0);
  });

  it('takes the matching share for a part return', () => {
    expect(proportion(5932, 42_373, 84_746)).toBe(2966);
    expect(proportion(5932, 0, 0)).toBe(0);
  });
});
