export interface UberQuote {
  id: string;
  /** In the smallest unit of the currency, such as cents or paise. */
  fee: number;
  currency: string;
  /** Minutes until delivery. */
  duration?: number;
  expires?: string;
}

export interface UberDelivery {
  id: string;
  status: string;
  fee: number;
  currency: string;
  tracking_url?: string;
  live_mode?: boolean;
}
