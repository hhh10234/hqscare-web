import { ROUTE_LINKS } from '@core/routing/constants/routes.constants';
import { AppFilterComponent } from '@shared/components/app-filter/app-filter';
import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import { ButtonDirective } from 'primeng/button';
import { Checkbox } from 'primeng/checkbox';
import { Message } from 'primeng/message';
import { Select } from 'primeng/select';
import { Tag } from 'primeng/tag';
import { SeasonOption, ZoneOption } from '@core/monitoring/models/season-compare.model';
import { ZoneMapPicker } from '@shared/components/app-zone-map-picker/zone-map-picker';
import { formatDrawerDateOnly } from '@core/monitoring/utils/notification-drawer-formatting.util';

/**
 * Presentational selector component for Zone selection and multi-season selection (2-20).
 * Handles B1 warning display when fewer than 2 seasons are available.
 */
@Component({
  selector: 'app-season-compare-selector',
  imports: [
    AppFilterComponent,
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
  protected readonly orchardMapUrl = ROUTE_LINKS.orchardMap.router;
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
   * Format a wire calendar date without shifting it across timezones.
   * @param value - Calendar date received from the API.
   * @returns {string} Day/month/year text or a dash for missing dates.
   */
  formatDate(value: string | null | undefined): string {
    return formatDrawerDateOnly(value);
  }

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
    if (!this.selectedZoneId() || this.loading()) return;
    this.seasonToggle.emit(seasonId);
  }

  /**
   * Triggers compare action.
   */
  onCompare(): void {
    const count = this.selectedSeasonIds().length;
    if (!this.selectedZoneId() || this.loading() || count < 2 || count > 20) return;
    this.compare.emit();
  }
}
