import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import { ButtonDirective } from 'primeng/button';
import { Checkbox } from 'primeng/checkbox';
import { Message } from 'primeng/message';
import { Select } from 'primeng/select';
import { Tag } from 'primeng/tag';
import { SeasonOption, ZoneOption } from '@app/features/monitoring/models/season-compare.model';
import { ZoneMapPicker } from '@shared/components/app-zone-map-picker/zone-map-picker';

/**
 * Presentational selector component for Zone selection and multi-season selection (2-20).
 * Handles B1 warning display when fewer than 2 seasons are available.
 */
@Component({
  selector: 'app-season-compare-selector',
  imports: [
    Select,
    Checkbox,
    ButtonDirective,
    Message,
    Tag,
    FormsModule,
    TranslatePipe,
    ZoneMapPicker,
  ],
  templateUrl: './season-compare-selector.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SeasonCompareSelector {
  /**
   * List of available zones.
   */
  readonly zones = input<readonly ZoneOption[]>([]);

  /**
   * Mutable array for PrimeNG Select options binding.
   */
  readonly selectOptions = computed<ZoneOption[]>(() => [...this.zones()]);

  /**
   * Currently selected zone ID.
   */
  readonly selectedZoneId = input<string | null>(null);

  /**
   * List of seasons discovered for current zone.
   */
  readonly seasons = input<readonly SeasonOption[]>([]);

  /**
   * Array of currently selected season IDs.
   */
  readonly selectedSeasonIds = input<readonly string[]>([]);

  /**
   * Loading state.
   */
  readonly loading = input<boolean>(false);

  /**
   * Emitted when user selects a different zone.
   */
  readonly zoneChange = output<string>();

  /**
   * Emitted when user toggles a season checkbox.
   */
  readonly seasonToggle = output<string>();

  /**
   * Emitted when user clicks Compare.
   */
  readonly compare = output<void>();

  /**
   * Checks if a season is currently selected.
   *
   * @param {string} seasonId - The season ID.
   * @returns {boolean} True if selected.
   */
  isSeasonSelected(seasonId: string): boolean {
    return this.selectedSeasonIds().includes(seasonId);
  }

  /**
   * Handles zone change event from p-select.
   *
   * @param {string} zoneId - New zone ID.
   */
  onZoneSelect(zoneId: string): void {
    if (zoneId && zoneId !== this.selectedZoneId()) {
      this.zoneChange.emit(zoneId);
    }
  }

  /**
   * Handles zone selection originating from `<app-zone-map-picker>`.
   *
   * @param {string | null} zoneId - Selected zone UUID or null.
   */
  onZonePickedFromMap(zoneId: string | null): void {
    if (zoneId) {
      this.onZoneSelect(zoneId);
    }
  }

  /**
   * Handles season checkbox click.
   *
   * @param {string} seasonId - Season ID toggled.
   */
  onSeasonToggle(seasonId: string): void {
    this.seasonToggle.emit(seasonId);
  }

  /**
   * Triggers compare action.
   */
  onCompare(): void {
    this.compare.emit();
  }
}
