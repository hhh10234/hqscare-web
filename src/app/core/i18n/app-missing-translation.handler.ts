import { inject, Injectable } from '@angular/core';
import {
  MissingTranslationHandler,
  MissingTranslationHandlerParams,
  TranslateParser,
} from '@ngx-translate/core';

/**
 * Custom MissingTranslationHandler for ngx-translate under the English-as-key convention.
 * - For semantic HTML keys (prefixed with 'html.'): logs a warning and returns an empty string to prevent key leakage.
 * - For regular English text keys: interpolates parameters using TranslateParser and returns the English text directly.
 */
@Injectable({
  providedIn: 'root',
})
export class AppMissingTranslationHandler implements MissingTranslationHandler {
  private readonly parser = inject(TranslateParser);

  /**
   * Resolves a missing translation key based on the key prefix convention.
   *
   * @param {MissingTranslationHandlerParams} params - The context parameter containing key, interpolateParams, and translateService.
   * @returns {string} The interpolated English text, or an empty string for missing semantic HTML keys.
   */
  handle(params: MissingTranslationHandlerParams): string {
    const key = params.key;
    const currentLang =
      (typeof params.translateService?.currentLang === 'function'
        ? params.translateService.currentLang()
        : params.translateService?.getCurrentLang()) ?? 'vi';

    const logger = typeof globalThis !== 'undefined' ? globalThis.console : undefined;

    if (key.startsWith('html.')) {
      logger?.warn(
        `[i18n] Missing semantic HTML translation for key "${key}" in language "${currentLang}".`,
      );
      return '';
    }

    if (currentLang === 'vi') {
      logger?.warn(`[i18n] Missing Vietnamese translation for key "${key}".`);
    }

    const interpolated = this.parser.interpolate(key, params.interpolateParams);
    return interpolated ?? key;
  }
}
