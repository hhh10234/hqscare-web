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
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { provideApiConfiguration } from '@api/api-configuration';
import { AuthService } from '@core/auth/auth.service';
import { errorInterceptor } from '@core/http/error.interceptor';
import { AppMissingTranslationHandler } from '@core/i18n/app-missing-translation.handler';
import { LanguageService } from '@core/i18n/language.service';
import { AppPreset } from '@core/theme/constants/app-preset.constants';
import { ThemeService } from '@core/theme/theme.service';
import { MissingTranslationHandler, provideTranslateService } from '@ngx-translate/core';
import { provideTranslateHttpLoader } from '@ngx-translate/http-loader';
import { MessageService } from 'primeng/api';
import { providePrimeNG } from 'primeng/config';
import { orchardPreviewHttpInterceptor } from './orchard-preview-http.interceptor';
import { PREVIEW_ROUTES } from './orchard-preview.routes';
import { PreviewAuthService } from './preview-auth.fixture';

registerLocaleData(localeVi, 'vi');

/**
 * Application configuration dedicated to synthetic browser preview.
 * Configures the fail-closed synthetic HTTP interceptor and Auth DI fixture,
 * isolating presentation and interaction testing from real authentication and backend networks.
 */
export const previewAppConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideHttpClient(withInterceptors([errorInterceptor, orchardPreviewHttpInterceptor])),
    provideRouter(PREVIEW_ROUTES, withComponentInputBinding()),
    provideApiConfiguration(''),
    { provide: AuthService, useClass: PreviewAuthService },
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
