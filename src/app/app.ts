import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { Toast, type ToastPassThroughOptions } from 'primeng/toast';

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
  protected readonly toastPt = APP_TOAST_PT;
}
