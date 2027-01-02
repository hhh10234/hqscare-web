import { Injectable } from '@angular/core';
import { OrchardContextService } from './orchard-context.service';

/** Keeps the FE03/FE07 selection independent from the fixed legacy owner workspace. */
@Injectable({ providedIn: 'root' })
export class SelectedOrchardContextService extends OrchardContextService {
  protected override readonly selectable: boolean = true;
}
