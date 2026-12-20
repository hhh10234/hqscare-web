import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { AuthService } from '@core/auth/auth.service';
import { TranslatePipe } from '@ngx-translate/core';
import { CooperativeDashboard } from './cooperative-dashboard/cooperative-dashboard';
import { OwnerDashboard } from './owner-dashboard/owner-dashboard';

@Component({
  selector: 'app-overview',
  imports: [CooperativeDashboard, OwnerDashboard, TranslatePipe],
  templateUrl: './overview.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Overview {
  private readonly authService = inject(AuthService);

  protected readonly activeSession = computed(() =>
    this.authService.sessionState() === 'authenticated'
      ? [{ epoch: this.authService.sessionEpoch(), role: this.authService.role() }]
      : [],
  );
}
