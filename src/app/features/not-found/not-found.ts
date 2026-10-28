import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ROUTES_REGISTRY } from '@core/routing/constants/routes.constants';
import { TranslatePipe } from '@ngx-translate/core';
import { ButtonDirective, ButtonIcon, ButtonLabel } from 'primeng/button';

@Component({
  selector: 'app-not-found',
  imports: [RouterLink, TranslatePipe, ButtonDirective, ButtonLabel, ButtonIcon],
  templateUrl: './not-found.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NotFound {
  protected readonly routesRegistry = ROUTES_REGISTRY;
}
