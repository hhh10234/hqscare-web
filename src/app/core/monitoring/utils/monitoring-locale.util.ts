/**
 * Resolves localized BCP 47 language tag for monitoring formatting.
 *
 * @param {string} lang - Active language code ('vi' or 'en').
 * @returns {string} Locale tag ('vi-VN' or 'en-US').
 */
export function getMonitoringLocale(lang: string): string {
  return lang === 'en' ? 'en-US' : 'vi-VN';
}

/**
 * Formats a numeric kilogram quantity reactively according to active language.
 *
 * @param {number | null | undefined} kg - Weight in kg.
 * @param {string} lang - Active language code.
 * @returns {string} Formatted weight string or dash.
 */
export function formatMonitoringKg(kg: number | null | undefined, lang: string): string {
  if (kg == null) {
    return '—';
  }
  const locale = getMonitoringLocale(lang);
  return new Intl.NumberFormat(locale).format(kg) + ' kg';
}

/**
 * Formats a numeric Vietnamese Dong amount reactively according to active language.
 *
 * @param {number | null | undefined} vnd - Monetary amount in VND.
 * @param {string} lang - Active language code.
 * @returns {string} Formatted currency string or dash.
 */
export function formatMonitoringVnd(vnd: number | null | undefined, lang: string): string {
  if (vnd == null) {
    return '—';
  }
  const locale = getMonitoringLocale(lang);
  return new Intl.NumberFormat(locale).format(vnd) + ' ₫';
}

/**
 * Formats a numeric percentage reactively according to active language, preserving 0.
 *
 * @param {number | null | undefined} pct - Percentage value.
 * @param {string} lang - Active language code.
 * @returns {string} Formatted percentage string or dash.
 */
export function formatMonitoringPercentage(pct: number | null | undefined, lang: string): string {
  if (pct == null) {
    return '—';
  }
  const locale = getMonitoringLocale(lang);
  return (
    new Intl.NumberFormat(locale, {
      minimumFractionDigits: 0,
      maximumFractionDigits: 1,
    }).format(pct) + '%'
  );
}
