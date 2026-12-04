import { evaluate } from './formula.js';

/**
 * Works out what to buy for a job from its size in feet. The rules are set per
 * work type in the rate card, because sheet sizes and post spacing differ.
 */

export type MaterialBasis =
  /** An amount for every measured unit: screws per sq ft, wire per ft. */
  | 'PER_UNIT'
  /** Roofing sheets: how many cover the length, times how many the width. */
  | 'SHEETS'
  /** Feet of pipe in rows spaced across the width (roof purlins). */
  | 'ROWS'
  /** Posts spaced along the length, with something for each post (fencing). */
  | 'POSTS'
  /** The same amount once for every job line. */
  | 'PER_JOB'
  /** A formula typed by the office, for anything the others cannot say. */
  | 'FORMULA';

export interface MaterialRule {
  name: string;
  nameTe?: string;
  /** What it is bought in: sheet, ft, nos, bag, kg. */
  unit: string;
  basis: MaterialBasis;
  /**
   * PER_UNIT and PER_JOB: the amount. SHEETS: width one sheet covers (ft).
   * ROWS and POSTS: the spacing (ft). Not used by FORMULA.
   */
  value?: number;
  /** SHEETS: sheet length (ft). POSTS: amount for each post. */
  value2?: number;
  /** FORMULA: arithmetic on length, width, qty, units, area, perimeter. */
  formula?: string;
  wastagePct: number;
  /** The shared material this is, if chosen from the list. */
  materialId?: string;
  unitCostPaise: number;
  customerCanSupply?: boolean;
}

export interface Material {
  name: string;
  nameTe?: string;
  /** The customer brings it: no cost to us. */
  customerSupplied?: boolean;
  unit: string;
  qty: number;
  unitCostPaise?: number;
  costPaise?: number;
}

export interface Measure {
  lengthFt?: number;
  widthFt?: number;
  qty: number;
  /** Measured square feet, running feet or pieces. */
  units: number;
}

/** Rounds up, ignoring the tiny errors of decimal arithmetic. */
const up = (value: number) => Math.ceil(value - 1e-9);

function rawQuantity(rule: MaterialRule, job: Measure) {
  const { lengthFt = 0, widthFt = 0, qty, units } = job;
  if (rule.basis === 'FORMULA') {
    return evaluate(rule.formula!, {
      length: lengthFt,
      width: widthFt,
      qty,
      units,
      area: lengthFt * widthFt * qty,
      perimeter: 2 * (lengthFt + widthFt) * qty,
    });
  }
  const value = rule.value!;
  switch (rule.basis) {
    case 'PER_UNIT':
      return units * value;
    case 'PER_JOB':
      return value;
    case 'SHEETS':
      return up(lengthFt / value) * up(widthFt / rule.value2!) * qty;
    case 'ROWS':
      // One row at each end, plus the rows between.
      return (up(widthFt / value) + 1) * lengthFt * qty;
    case 'POSTS':
      return (up(lengthFt / value) + 1) * (rule.value2 ?? 1) * qty;
  }
}

/** Quantities are rounded up to whole units, as they are bought. */
export function materialsFor(rules: MaterialRule[], job: Measure): Material[] {
  return rules.map((rule) => {
    const qty = up(rawQuantity(rule, job) * (1 + rule.wastagePct / 100));
    return {
      name: rule.name,
      ...(rule.nameTe && { nameTe: rule.nameTe }),
      unit: rule.unit,
      qty,
      unitCostPaise: rule.unitCostPaise,
      costPaise: Math.round(qty * rule.unitCostPaise),
    };
  });
}

/** One shopping list for a whole job. */
export function combine(materials: Material[]) {
  const total = new Map<string, Material>();
  for (const item of materials) {
    const key = JSON.stringify([
      item.name,
      item.unit,
      item.unitCostPaise,
      item.customerSupplied ?? false,
    ]);
    const found = total.get(key);
    if (!found) {
      total.set(key, { ...item });
      continue;
    }
    found.qty += item.qty;
    if (found.costPaise !== undefined) found.costPaise += item.costPaise ?? 0;
  }
  return [...total.values()];
}

/** Which rules make sense for how a work type is measured. */
export const BASES_FOR = {
  SQFT: ['PER_UNIT', 'SHEETS', 'ROWS', 'PER_JOB', 'FORMULA'],
  RFT: ['PER_UNIT', 'POSTS', 'PER_JOB', 'FORMULA'],
  PIECE: ['PER_UNIT', 'PER_JOB', 'FORMULA'],
  FIXED: ['PER_JOB', 'FORMULA'],
} as const satisfies Record<string, readonly MaterialBasis[]>;
