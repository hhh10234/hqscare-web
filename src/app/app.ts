import { DOCUMENT } from '@angular/common';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
} from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { Toast, type ToastPassThroughOptions } from 'primeng/toast';

/**
 * Responsive breakpoints configuration for root PrimeNG Toast.
 */
export const APP_TOAST_BREAKPOINTS = {
  '420px': { width: 'calc(100vw - 2rem)', right: '1rem', left: '1rem' },
};

/**
 * Global PassThrough configuration for root PrimeNG Toast.
 * Configures messageContent with items-start to prevent vertical centering across summary + detail,
 * and messageIcon with shrink-0, overflow-visible, mt-0.5 to prevent SVG viewBox clipping and optically align with summary text.
 */
export const APP_TOAST_PT: ToastPassThroughOptions = {
  messageContent: {
    class: 'items-start',
  },
  messageIcon: {
    class: 'shrink-0 overflow-visible mt-1',
  },
};

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, Toast],
  templateUrl: './app.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class App {
  protected readonly toastBreakpoints = APP_TOAST_BREAKPOINTS;
  protected readonly toastPt = APP_TOAST_PT;

  constructor() {
    const documentRef = inject(DOCUMENT);
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      void import('@core/theme/native-scrollbar-fade').then(
        ({ connectNativeScrollbarFade }) => {
          if (!destroyRef.destroyed) {
            destroyRef.onDestroy(connectNativeScrollbarFade(documentRef));
          }
        },
        () => undefined,
      );
    });
  }
}
