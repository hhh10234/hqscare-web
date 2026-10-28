/**
 * Supported application language codes.
 */
export type AppLang = 'vi' | 'en';

/**
 * Status outcomes of an asynchronous language settlement operation.
 */
export type SettlementStatus = 'target-success' | 'fallback-success' | 'all-failed';

/**
 * State snapshot describing the outcome and active language of an i18n settlement request.
 */
export interface SettlementState {
  status: SettlementStatus;
  lang: AppLang;
  requestId: number;
}
