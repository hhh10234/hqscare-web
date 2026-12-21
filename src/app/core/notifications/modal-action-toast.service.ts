import { inject, Injectable } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { MessageService } from 'primeng/api';
import { catchError, of, take, timeout } from 'rxjs';

import { LanguageService } from '@core/i18n/language.service';

interface ModalActionToastOptions {
  key: string;
  traceId?: string | null;
  owns: () => boolean;
  messages?: MessageService | null;
  severity?: 'error' | 'success' | 'info' | 'warn';
  params?: Record<string, unknown>;
}

@Injectable({ providedIn: 'root' })
export class ModalActionToastService {
  private readonly rootMessages = inject(MessageService, { optional: true });
  private readonly translate = inject(TranslateService, { optional: true });
  private readonly language = this.translate ? inject(LanguageService, { optional: true }) : null;

  /**
   * Publishes an action result once the active dictionary settles and the caller still owns it.
   * @param options - The safe translation key, notification target, and ownership check.
   */
  show({ key, owns, messages, severity = 'error', params }: ModalActionToastOptions): void {
    const target = messages ?? this.rootMessages;
    if (!target || !this.language || !this.translate || !owns()) return;

    this.language
      .waitForSettlement()
      .pipe(
        take(1),
        timeout({ first: 3000 }),
        catchError(() => of(null)),
      )
      .subscribe((settlement) => {
        if (!settlement || settlement.status === 'all-failed' || !owns()) return;
        const summary = this.resolve(key, params);
        target.add({ severity, summary });
      });
  }

  /**
   * Resolves an approved English-text key with the application's dictionary fallback.
   * @param key - The translation key.
   * @param params - Optional interpolation parameters.
   * @returns The localized text or English key.
   */
  private resolve(key: string, params?: Record<string, unknown>): string {
    const value: unknown = this.translate?.instant(key, params);
    return typeof value === 'string' && value.length > 0 ? value : key;
  }
}
