import { DestroyRef, inject, Injectable } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Title } from '@angular/platform-browser';
import { RouterStateSnapshot, TitleStrategy } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import { combineLatest, merge, Observable, of, Subject } from 'rxjs';
import { catchError, distinctUntilChanged, map, startWith, switchMap } from 'rxjs/operators';
import { SITE_IDENTITY } from '@core/constants/site-identity.constants';
import { LanguageService } from './language.service';

@Injectable({
  providedIn: 'root',
})
export class AppTitleStrategy extends TitleStrategy {
  private readonly title = inject(Title);
  private readonly translateService = inject(TranslateService);
  private readonly languageService = inject(LanguageService, { optional: true });
  private readonly destroyRef = inject(DestroyRef);

  private readonly titleKeySubject = new Subject<string | undefined>();

  constructor() {
    super();

    const langTriggers$: Observable<{ lang?: string; status?: string } | null> = this
      .languageService
      ? merge(
          this.translateService.onLangChange.pipe(
            map((e) => ({ lang: e.lang, status: 'target-success' })),
          ),
          this.languageService.settlement$.pipe(map((s) => ({ lang: s.lang, status: s.status }))),
        ).pipe(startWith(null))
      : this.translateService.onLangChange.pipe(
          map((e) => ({ lang: e.lang, status: 'target-success' })),
          startWith(null),
        );

    this.titleKeySubject
      .pipe(
        switchMap((key) => {
          return langTriggers$.pipe(
            switchMap((event) => {
              if (
                event?.status === 'all-failed' ||
                this.languageService?.lastSettlement()?.status === 'all-failed'
              ) {
                return of(SITE_IDENTITY.title);
              }
              return this.resolveTitle$(key, event?.lang);
            }),
            catchError(() => of(SITE_IDENTITY.title)),
          );
        }),
        distinctUntilChanged(),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((title) => {
        this.title.setTitle(title);
      });
  }

  /**
   * Extracts the route title translation key from the router snapshot and emits it to the title pipeline.
   * @param snapshot - The active router state snapshot.
   */
  override updateTitle(snapshot: RouterStateSnapshot): void {
    const titleKey = this.buildTitle(snapshot);
    this.titleKeySubject.next(titleKey);
  }

  /**
   * Resolves the translated page title combined with the brand name using the active language dictionary.
   * @param key - The i18n title key defined on the route, or undefined for default brand title.
   * @param lang - Optional language code override to resolve titles for.
   * @returns {Observable<string>} An observable emitting the fully formatted page title string.
   */
  private resolveTitle$(key: string | undefined, lang?: string): Observable<string> {
    const activeLang =
      lang ||
      this.translateService.getCurrentLang() ||
      this.languageService?.currentLang() ||
      this.translateService.getFallbackLang() ||
      'vi';

    const brand$ = this.translateService
      .get(SITE_IDENTITY.title, undefined, activeLang)
      .pipe(catchError(() => of(SITE_IDENTITY.title)));

    if (!key) {
      return brand$;
    }

    const page$ = this.translateService
      .get(key, undefined, activeLang)
      .pipe(catchError(() => of('')));

    return combineLatest([page$, brand$]).pipe(
      map(([pageTitle, brand]) => {
        if (!pageTitle) {
          return brand;
        }
        // Under the English-as-key convention, pageTitle === key is completely valid in 'en' locale.
        const formatted = this.translateService.instant(
          '{{page}} - {{brand}}',
          { page: pageTitle, brand },
          activeLang,
        );
        return formatted || `${pageTitle} - ${brand}`;
      }),
      catchError(() => of(SITE_IDENTITY.title)),
    );
  }
}
