import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import { AppTableTextComponent } from '@shared/components/app-table/app-table-text';
import { Tag } from 'primeng/tag';
import { ToggleSwitch } from 'primeng/toggleswitch';
import { Tooltip } from 'primeng/tooltip';

@Component({
  selector: 'app-crop-status',
  imports: [FormsModule, TranslatePipe, AppTableTextComponent, Tag, ToggleSwitch, Tooltip],
  templateUrl: './crop-status.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CropStatus {
  readonly name = input.required<string>();
  readonly active = input.required<boolean>();
  readonly writable = input.required<boolean>();
  readonly busy = input.required<boolean>();
  readonly requested = output<boolean>();

  /**
   * Keep the native checkbox and the read-only PrimeNG model at the saved state until confirmation.
   * @param event - Native click from a pointer or the keyboard's Space key.
   */
  protected requestChange(event: Event): void {
    event.preventDefault();
    if (this.writable() && !this.busy()) this.requested.emit(!this.active());
  }
}
