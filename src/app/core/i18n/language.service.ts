import { inject, Injectable, signal } from '@angular/core';
import { Observable, of, ReplaySubject } from 'rxjs';
import { filter, take } from 'rxjs/operators';
import { TranslateService } from '@ngx-translate/core';
import { PrimeNG } from 'primeng/config';
import { MessageService } from 'primeng/api';
import { vi } from 'primelocale/js/vi.js';
import { en } from 'primelocale/js/en.js';
import { AppLang, SettlementState } from './models/language.model';
import { isDictionaryObject, isNonEmptyDictionary } from './utils/dictionary.util';

const STORAGE_KEY = 'app.lang';

@Injectable({
  providedIn: 'root',
})
export class LanguageService {
  private readonly translateService = inject(TranslateService);
  private readonly primeNg = inject(PrimeNG, { optional: true });
  private readonly messageService = inject(MessageService, { optional: true });

  readonly currentLang = signal<AppLang>('vi');
  readonly lastSettlement = signal<SettlementState | null>(null);
  private activeRequestId = 0;
  private lastSettledRequestId = 0;
  private isPending = false;
  private currentSettlement: SettlementState | null = null;
  private readonly settlementSubject = new ReplaySubject<SettlementState>(1);
  readonly settlement$ = this.settlementSubject.asObservable();

  /**
   * Initializes the active language to Vietnamese as default upon application startup.
   */
  init(): void {
    this.setLanguage('vi');
  }

  /**
   * Initiates loading and switching to the specified target language, handling fallback on error.
   * @param targetLang - The desired application language ('vi' or 'en').
   */
  setLanguage(targetLang: AppLang): void {
    const validLang: AppLang = targetLang === 'en' ? 'en' : 'vi';
    const requestId = ++this.activeRequestId;
    this.isPending = true;
    this.lastSettlement.set(null);

    this.translateService.use(validLang).subscribe({
      next: (translations: unknown) => {
        if (requestId !== this.activeRequestId) return;
        const isValidDict =
          validLang === 'vi'
            ? isNonEmptyDictionary(translations)
            : isDictionaryObject(translations);
        if (!isValidDict) {
          this.translateService.resetLang(validLang);
          if (validLang !== 'vi') {
            this.fallbackToVi(requestId);
          } else {
            this.handleAllFailed(requestId);
          }
          return;
        }
        this.isPending = false;
        this.lastSettledRequestId = requestId;
        this.applyLanguage(validLang);
        this.saveStorage(validLang);
        this.currentSettlement = { status: 'target-success', lang: validLang, requestId };
        this.lastSettlement.set(this.currentSettlement);
        this.settlementSubject.next(this.currentSettlement);
      },
      error: () => {
        if (requestId !== this.activeRequestId) return;
        this.translateService.resetLang(validLang);
        if (validLang !== 'vi') {
          this.fallbackToVi(requestId);
        } else {
          this.handleAllFailed(requestId);
        }
      },
    });
  }

  /**
   * Returns an observable that emits the settlement state of the latest requested language transition.
   * @returns {Observable<SettlementState>} An observable emitting the current or next matching settlement state.
   */
  waitForSettlement(): Observable<SettlementState> {
    if (
      !this.isPending &&
      this.currentSettlement &&
      this.currentSettlement.requestId === this.activeRequestId
    ) {
      return of(this.currentSettlement);
    }
    return this.settlementSubject.pipe(
      filter((s) => s.requestId === this.activeRequestId),
      take(1),
    );
  }

  /**
   * Attempts to load the default Vietnamese dictionary as fallback when the target language fails to load.
   * @param requestId - The unique sequential ID of the active language transition request.
   */
  private fallbackToVi(requestId: number): void {
    this.translateService.use('vi').subscribe({
      next: (translations: unknown) => {
        if (requestId !== this.activeRequestId) return;
        if (!isNonEmptyDictionary(translations)) {
          this.translateService.resetLang('vi');
          this.handleAllFailed(requestId);
          return;
        }
        this.isPending = false;
        this.lastSettledRequestId = requestId;
        this.applyLanguage('vi');
        this.saveStorage('vi');

        const summary = this.translateService.instant('Language Loading Warning');
        const detail = this.translateService.instant(
          'Could not load target language dictionary. Falling back to Vietnamese.',
        );
        if (
          summary &&
          summary !== 'Language Loading Warning' &&
          detail &&
          detail !== 'Could not load target language dictionary. Falling back to Vietnamese.'
        ) {
          this.messageService?.add({
            severity: 'warn',
            summary,
            detail,
          });
        }

        this.currentSettlement = { status: 'fallback-success', lang: 'vi', requestId };
        this.lastSettlement.set(this.currentSettlement);
        this.settlementSubject.next(this.currentSettlement);
      },
      error: () => {
        if (requestId !== this.activeRequestId) return;
        this.translateService.resetLang('vi');
        this.handleAllFailed(requestId);
      },
    });
  }

  /**
   * Handles total i18n failure when both the target language and fallback Vietnamese dictionaries fail to load.
   * @param requestId - The unique sequential ID of the active language transition request.
   */
  private handleAllFailed(requestId: number): void {
    this.isPending = false;
    this.lastSettledRequestId = requestId;
    this.applyLanguage('vi');
    this.saveStorage('vi');

    this.messageService?.add({
      severity: 'error',
      summary: 'Lỗi tải ngôn ngữ',
      detail: 'Không thể tải tệp ngôn ngữ từ máy chủ.',
    });

    this.currentSettlement = { status: 'all-failed', lang: 'vi', requestId };
    this.lastSettlement.set(this.currentSettlement);
    this.settlementSubject.next(this.currentSettlement);
  }

  /**
   * Updates reactive language signals, synchronizes HTML document lang attribute, and sets PrimeNG locale.
   * @param lang - The application language to activate.
   */
  private applyLanguage(lang: AppLang): void {
    this.currentLang.set(lang);

    if (typeof document !== 'undefined' && document.documentElement) {
      document.documentElement.lang = lang;
    }

    if (lang === 'vi') {
      this.primeNg?.setTranslation(vi);
    } else {
      this.primeNg?.setTranslation(en);
    }
  }

  /**
   * Reads the stored language preference from local storage, defaulting to 'vi' on missing or invalid data.
   * @returns {AppLang} The saved language code or 'vi' default.
   */
  private readStorage(): AppLang {
    try {
      if (typeof localStorage !== 'undefined') {
        const value = localStorage.getItem(STORAGE_KEY);
        if (value === 'vi' || value === 'en') {
          return value;
        }
      }
    } catch {
      // Storage unavailable or blocked
    }
    return 'vi';
  }

  /**
   * Persists the selected language preference into local storage.
   * @param lang - The application language to save.
   */
  private saveStorage(lang: AppLang): void {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(STORAGE_KEY, lang);
      }
    } catch {
      // Storage unavailable or blocked
    }
  }
}
