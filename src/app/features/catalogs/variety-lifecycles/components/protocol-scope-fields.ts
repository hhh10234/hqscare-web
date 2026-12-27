import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { MemberOrchardDetailResponse } from '@api/models/member-orchard-detail-response';
import { TranslatePipe } from '@ngx-translate/core';
import { MultiSelect } from 'primeng/multiselect';

export function createProtocolScopeForm() {
  return new FormGroup({
    effectiveTo: new FormControl('', { nonNullable: true }),
    reviewOn: new FormControl('', { nonNullable: true }),
    excludedOrchardIds: new FormControl<string[]>([], { nonNullable: true }),
  });
}

export function protocolScopePayload(form: ReturnType<typeof createProtocolScopeForm>) {
  const { effectiveTo, reviewOn, excludedOrchardIds } = form.getRawValue();
  return {
    ...(effectiveTo ? { effectiveTo } : {}),
    ...(reviewOn ? { reviewOn } : {}),
    ...(excludedOrchardIds.length ? { excludedOrchardIds } : {}),
  };
}

@Component({
  selector: 'app-protocol-scope-fields',
  imports: [ReactiveFormsModule, TranslatePipe, MultiSelect],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './protocol-scope-fields.html',
})
export class ProtocolScopeFields {
  readonly form = input.required<ReturnType<typeof createProtocolScopeForm>>();
  readonly orchards = input.required<MemberOrchardDetailResponse[]>();
  readonly idPrefix = input.required<string>();
}
