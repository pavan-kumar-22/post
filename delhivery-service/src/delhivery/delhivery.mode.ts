export type DelhiveryMode = 'test' | 'staging' | 'live';

/** Anything other than exactly "staging" or "live" stays in local test mode. */
export function delhiveryMode(): DelhiveryMode {
  const mode = process.env.DELHIVERY_MODE;
  return mode === 'staging' || mode === 'live' ? mode : 'test';
}
