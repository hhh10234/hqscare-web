import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { ProtocolImpactResponse } from '@api/models/protocol-impact-response';
import { TranslatePipe } from '@ngx-translate/core';

const decisionLabels: Partial<Record<string, string>> = {
  Assign: 'Assign new version',
  Prepare: 'Assigned for preparation',
  Keep: 'Keep current version',
  Exclude: 'Exclude orchard',
  Unavailable: 'No available version',
  Conflict: 'Conflict',
};

@Component({
  selector: 'app-protocol-impact',
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './protocol-impact.html',
})
export class ProtocolImpact {
  readonly result = input.required<ProtocolImpactResponse>();
  protected readonly decisions = decisionLabels;
}
