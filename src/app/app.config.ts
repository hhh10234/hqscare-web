import { registerLocaleData } from '@angular/common';
import { DATE_PIPE_DEFAULT_OPTIONS } from '@angular/common';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import localeVi from '@angular/common/locales/vi';
import {
  ApplicationConfig,
  inject,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import { provideRouter, TitleStrategy, withRouterConfig } from '@angular/router';
import { provideApiConfiguration } from '@api/api-configuration';
import { AuthService } from '@core/auth/auth.service';
import { bearerInterceptor } from '@core/http/bearer.interceptor';
import { errorInterceptor } from '@core/http/error.interceptor';
import { refreshInterceptor } from '@core/http/refresh.interceptor';
import { AppMissingTranslationHandler } from '@core/i18n/app-missing-translation.handler';
import { AppTitleStrategy } from '@core/i18n/app-title-strategy';
import { LanguageService } from '@core/i18n/language.service';
import { ZoneMapSnapshotLoaderService } from '@core/orchard-map/zone-map-snapshot-loader.service';
import { orchardWriteInterceptor } from '@core/orchard-context/orchard-write.interceptor';
import { SELECTABLE_ORCHARD_MAP } from '@core/orchard-context/orchard-map-mode';
import { AppPreset } from '@core/theme/constants/app-preset.constants';
import { ThemeService } from '@core/theme/theme.service';
import { environment } from '@env/environment';
import { MissingTranslationHandler, provideTranslateService } from '@ngx-translate/core';
import { provideTranslateHttpLoader } from '@ngx-translate/http-loader';
import { ZONE_MAP_SNAPSHOT_LOADER } from '@shared/components/app-zone-map-picker/models/zone-map-picker.model';
import { MessageService } from 'primeng/api';
import { providePrimeNG } from 'primeng/config';

import { routes } from './app.routes';
import { SEASON_FEATURE_PROVIDERS } from './season-feature.composition';

registerLocaleData(localeVi, 'vi');

export const appConfig: ApplicationConfig = {
  providers: [
    ...SEASON_FEATURE_PROVIDERS,
    { provide: SELECTABLE_ORCHARD_MAP, useValue: true },
    provideBrowserGlobalErrorListeners(),
    provideHttpClient(
      withInterceptors([
        orchardWriteInterceptor,
        errorInterceptor,
        refreshInterceptor,
        bearerInterceptor,
      ]),
    ),
    provideRouter(routes, withRouterConfig({ canceledNavigationResolution: 'computed' })),
    { provide: TitleStrategy, useClass: AppTitleStrategy },
    provideApiConfiguration(environment.apiBaseUrl),
    providePrimeNG({
      theme: {
        preset: AppPreset,
        options: {
          darkModeSelector: '.app-dark',
          cssLayer: {
            name: 'primeng',
            order: 'theme, base, primeng',
          },
        },
      },
    }),
    MessageService,
    { provide: ZONE_MAP_SNAPSHOT_LOADER, useExisting: ZoneMapSnapshotLoaderService },
    provideTranslateService({
      loader: provideTranslateHttpLoader({
        prefix: '/i18n/',
        suffix: '.json',
        failOnError: true,
      }),
      missingTranslationHandler: {
        provide: MissingTranslationHandler,
        useClass: AppMissingTranslationHandler,
      },
    }),
    {
      provide: DATE_PIPE_DEFAULT_OPTIONS,
      useValue: { timezone: '+0700', dateFormat: 'dd/MM/yyyy HH:mm' },
    },
    provideAppInitializer(() => {
      inject(ThemeService).init();
      inject(LanguageService).init();
      void inject(AuthService).bootstrap();
    }),
  ],
};
