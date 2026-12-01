/** Business formulas. All amounts are whole paise; rates are basis points. */

/** 800 basis points = 8%. */
export function commission(amountPaise: number, rateBps: number) {
  return Math.round((amountPaise * rateBps) / 10_000);
}

/** The GST inside a price that includes it (MRP); 1800 bps = 18%. */
export function gstIncluded(amountPaise: number, gstBps: number) {
  if (gstBps <= 0 || amountPaise <= 0) return 0;
  return Math.round((amountPaise * gstBps) / (10_000 + gstBps));
}

/** The share of `amount` that matches `part` out of `whole`. */
export function proportion(amountPaise: number, part: number, whole: number) {
  return whole > 0 ? Math.round((amountPaise * part) / whole) : 0;
}

export const OWN_DELIVERY = {
  basePaise: 2000,
  freeKm: 2,
  perKmPaise: 800,
  maxKm: 10,
};

/** Shop's own delivery: base fee plus a rate for each km after the free ones. */
export function ownDeliveryFee(distanceMeters: number) {
  const { basePaise, freeKm, perKmPaise, maxKm } = OWN_DELIVERY;
  const km = distanceMeters / 1000;
  if (km > maxKm) return undefined;
  return basePaise + Math.round(Math.max(0, km - freeKm) * perKmPaise);
}

export function advanceAmount(totalPaise: number, percent: number) {
  return Math.round((totalPaise * percent) / 100);
}
