interface Locale {
  locale: string;
  currency: string;
  timeZone: string;
}

/** Turns a value into the text to print. Money is in minor units (paise). */
export function formatValue(
  value: unknown,
  format: string | undefined,
  { locale, currency, timeZone }: Locale,
) {
  if (value === null || value === undefined || value === '') return '';
  if (format === 'money' || format === 'number') {
    const number = Number(value);
    if (!Number.isFinite(number)) return String(value);
    if (format === 'number') {
      return new Intl.NumberFormat(locale).format(number);
    }
    const money = new Intl.NumberFormat(locale, {
      style: 'currency',
      currency,
    });
    const digits = money.resolvedOptions().maximumFractionDigits ?? 2;
    return money.format(number / 10 ** digits);
  }
  if (format === 'date' || format === 'datetime') {
    const date = new Date(value as string);
    if (Number.isNaN(date.getTime())) return String(value);
    return new Intl.DateTimeFormat(locale, {
      timeZone,
      dateStyle: 'medium',
      ...(format === 'datetime' && { timeStyle: 'short' }),
    }).format(date);
  }
  return String(value);
}
