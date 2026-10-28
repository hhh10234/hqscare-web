import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ROUTES_REGISTRY } from '@core/routing/constants/routes.constants';
import { TranslatePipe } from '@ngx-translate/core';
import { ButtonDirective, ButtonIcon, ButtonLabel } from 'primeng/button';

@Component({
  selector: 'app-landing',
  imports: [RouterLink, TranslatePipe, ButtonDirective, ButtonLabel, ButtonIcon],
  templateUrl: './landing.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Landing {
  protected readonly routesRegistry = ROUTES_REGISTRY;
}
