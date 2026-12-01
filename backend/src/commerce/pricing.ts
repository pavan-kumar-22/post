/**
 * Feet-based pricing for carpentry, fencing, roofing sheets and similar work.
 * All money is whole paise.
 */

export type PricingUnit = 'SQFT' | 'RFT' | 'PIECE' | 'FIXED';

export interface Size {
  lengthFt?: number;
  widthFt?: number;
  qty: number;
}

const round2 = (value: number) => Math.round(value * 100) / 100;

/**
 * How many units a job is:
 *   SQFT   length x width x qty   (roofing sheets, doors, wardrobes)
 *   RFT    length x qty           (fencing, pipes, railings)
 *   PIECE  qty
 *   FIXED  1
 * Returns undefined when a needed measurement is missing.
 */
export function units(unit: PricingUnit, { lengthFt, widthFt, qty }: Size) {
  if (unit === 'FIXED') return 1;
  if (unit === 'PIECE') return qty;
  if (!lengthFt) return undefined;
  if (unit === 'RFT') return round2(lengthFt * qty);
  return widthFt ? round2(lengthFt * widthFt * qty) : undefined;
}

export interface Rate {
  /** Selling price for one unit. */
  ratePaise: number;
  /** What one unit costs us. */
  materialCostPaise: number;
  labourCostPaise: number;
  /** Extra material lost in cutting and overlap. */
  wastagePct: number;
  /** The smallest number of units charged for a job. */
  minUnits: number;
}

/** What the customer pays, and what the work is expected to cost us. */
export function price(rate: Rate, measured: number) {
  const charged = Math.max(measured, rate.minUnits);
  const material =
    measured * rate.materialCostPaise * (1 + rate.wastagePct / 100);
  return {
    units: charged,
    amountPaise: Math.round(charged * rate.ratePaise),
    // Cost follows the real size, not the minimum charge.
    costPaise: Math.round(material + measured * rate.labourCostPaise),
  };
}

export function withGst(subtotalPaise: number, percent: number) {
  const gstPaise = Math.round((subtotalPaise * percent) / 100);
  return { subtotalPaise, gstPaise, totalPaise: subtotalPaise + gstPaise };
}
