/** Real Shiprocket calls happen only when this is set to exactly "live". */
export function shiprocketMode(): 'test' | 'live' {
  return process.env.SHIPROCKET_MODE === 'live' ? 'live' : 'test';
}
