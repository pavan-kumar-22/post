export type UberMode = 'test' | 'sandbox' | 'live';

/** Anything other than exactly "sandbox" or "live" stays in local test mode. */
export function uberMode(): UberMode {
  const mode = process.env.UBER_MODE;
  return mode === 'sandbox' || mode === 'live' ? mode : 'test';
}
