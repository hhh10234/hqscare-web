import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ButtonDirective } from 'primeng/button';
import { MonitoringDevSampleService } from '@app/features/monitoring/services/monitoring-dev-sample.service';

/**
 * DEV-ONLY Sample Mode banner component for UC-083 to UC-087.
 * Renders a transparent control allowing developers to toggle between
 * live backend data and synthetic domain data for visual inspection.
 * Guarded strictly by Angular isDevMode().
 */
@Component({
  selector: 'app-dev-sample-banner',
  imports: [ButtonDirective, TranslatePipe],
  templateUrl: './dev-sample-banner.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DevSampleBanner {
  readonly devSampleService = inject(MonitoringDevSampleService);

  readonly isDev = this.devSampleService.isDev;
  readonly isSampleActive = this.devSampleService.isSampleModeActive;

  /**
   * Toggles sample mode.
   */
  toggleMode(): void {
    this.devSampleService.toggleSampleMode();
  }

  /**
   * Exits sample mode and returns to live API data.
   */
  exitSampleMode(): void {
    this.devSampleService.disableSampleMode();
  }
}
