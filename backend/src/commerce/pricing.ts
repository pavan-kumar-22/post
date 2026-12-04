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

export interface Costing {
  method: 'RATE' | 'COST_PLUS';
  /** COST_PLUS: added on top of our cost. */
  marginBps: number;
  /** Once for each job line. */
  transportPaise: number;
}

/**
 * The price of one job line once its materials are counted. A material the
 * customer brings costs us nothing: with RATE pricing the price drops by what
 * it would have cost, so our profit stays the same; with COST_PLUS it is simply
 * not charged. The price never goes below labour and transport.
 */
export function priceJob(
  rate: Rate,
  costing: Costing,
  measured: number,
  /** Left out when the service has no material rules. */
  materials?: { oursPaise: number; customerPaise: number },
) {
  const charged = Math.max(measured, rate.minUnits);
  const material =
    materials?.oursPaise ??
    measured * rate.materialCostPaise * (1 + rate.wastagePct / 100);
  const labour = measured * rate.labourCostPaise;
  const costPaise = Math.round(material + labour + costing.transportPaise);
  const listed = Math.round(charged * rate.ratePaise + costing.transportPaise);
  const customerPaise = materials?.customerPaise ?? 0;
  const lowest = Math.min(listed, Math.round(labour + costing.transportPaise));
  const amountPaise =
    costing.method === 'COST_PLUS'
      ? Math.round((costPaise * (10_000 + costing.marginBps)) / 10_000)
      : Math.max(Math.round(listed - customerPaise), lowest);
  return {
    units: costing.method === 'COST_PLUS' ? measured : charged,
    amountPaise,
    costPaise,
  };
}

export function withGst(subtotalPaise: number, percent: number) {
  const gstPaise = Math.round((subtotalPaise * percent) / 100);
  return { subtotalPaise, gstPaise, totalPaise: subtotalPaise + gstPaise };
}
