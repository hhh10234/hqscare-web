import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import { TableModule, TablePageEvent } from 'primeng/table';
import { ButtonModule } from 'primeng/button';
import { SelectModule } from 'primeng/select';
import { TagModule } from 'primeng/tag';
import { MessageModule } from 'primeng/message';
import { PlantingRowDto } from '@api/models/planting-row-dto';
import { ZoneDto } from '@api/models/zone-dto';
import {
  calculateLineStringLengthMeters,
  isLineStringCoordinates,
} from '../workspace-transition.gate';

/**
 * Presenter component for Zone selection dropdown, Planting Rows paginated data table,
 * row selection, and row table action controls.
 *
 * Dumb presenter rendered spanning the full width below the Map and side panel during Row mode.
 */
@Component({
  selector: 'app-row-table',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    TranslatePipe,
    TableModule,
    ButtonModule,
    SelectModule,
    TagModule,
    MessageModule,
  ],
  templateUrl: './row-table.presenter.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RowTablePresenter {
  // Inputs
  public readonly allZones = input<ZoneDto[]>([]);
  public readonly selectedZoneId = input<string | null>(null);
  public readonly rows = input<PlantingRowDto[]>([]);
  public readonly selectedRowId = input<string | null>(null);
  public readonly totalCount = input<number>(0);
  public readonly pageIndex = input<number>(0);
  public readonly pageSize = input<number>(20);
  public readonly isLoading = input<boolean>(false);
  public readonly isAllZonesComplete = input<boolean>(true);
  public readonly disabled = input<boolean>(false);
  public readonly rowsError = input<string | null>(null);
  public readonly detailError = input<string | null>(null);

  // Outputs
  public readonly selectZone = output<string>();
  public readonly selectRow = output<PlantingRowDto>();
  public readonly pageChange = output<{ pageIndex: number; pageSize: number }>();
  public readonly startCreate = output<void>();
  public readonly startEdit = output<PlantingRowDto>();
  public readonly deleteRow = output<PlantingRowDto>();
  public readonly retryLoadZones = output<void>();
  public readonly retryLoadRows = output<void>();
  public readonly retryLoadDetail = output<void>();

  /**
   * PassThrough configuration for p-table to ensure paginator buttons meet AC-W07 touch target size (>= 49px).
   */
  public readonly tablePt = {
    pcPaginator: {
      first: { class: 'min-h-[49px] min-w-[49px] flex items-center justify-center' },
      prev: { class: 'min-h-[49px] min-w-[49px] flex items-center justify-center' },
      page: { class: 'min-h-[49px] min-w-[49px] flex items-center justify-center' },
      next: { class: 'min-h-[49px] min-w-[49px] flex items-center justify-center' },
      last: { class: 'min-h-[49px] min-w-[49px] flex items-center justify-center' },
    },
  };

  /**
   * PassThrough configuration for zone selector p-select to ensure full combobox hit area meets AC-W07 (min-h-[49px]).
   */
  public readonly selectPt = {
    root: { class: 'min-h-[49px] flex items-center' },
  };

  /**
   * Calculates the line length in meters for a given planting row DTO.
   *
   * @param row The planting row DTO.
   * @returns Length in meters rounded or 0 if coordinates invalid.
   */
  public getRowLengthMeters(row: PlantingRowDto): number {
    const coords = row.rowLineGeometry?.coordinates;
    if (isLineStringCoordinates(coords)) {
      return calculateLineStringLengthMeters(coords);
    }
    return 0;
  }

  /**
   * Handles user selection of a zone in the dropdown.
   *
   * @param zoneId The selected zone ID.
   */
  public onZoneChange(zoneId: string): void {
    if (zoneId && !this.disabled()) {
      this.selectZone.emit(zoneId);
    }
  }

  /**
   * Handles user click on a row in the table.
   *
   * @param row The clicked planting row DTO.
   */
  public onRowSelect(row: PlantingRowDto): void {
    if (!this.disabled()) {
      this.selectRow.emit(row);
    }
  }

  /**
   * Handles lazy page event from PrimeNG p-table.
   *
   * @param event The table page event.
   */
  public onPage(event: TablePageEvent): void {
    const rows = event.rows ?? 20;
    const first = event.first ?? 0;
    const pageIndex = Math.floor(first / rows);
    this.pageChange.emit({ pageIndex, pageSize: rows });
  }

  /**
   * Emits startCreate to begin drawing a new row.
   */
  public onStartCreate(): void {
    if (!this.disabled()) {
      this.startCreate.emit();
    }
  }

  /**
   * Emits startEdit to modify a row directly from table action.
   *
   * @param row The row to edit.
   */
  public onStartEdit(row: PlantingRowDto): void {
    if (!this.disabled()) {
      this.startEdit.emit(row);
    }
  }

  /**
   * Emits deleteRow to request deletion of a row.
   *
   * @param row The row to delete.
   */
  public onDeleteRow(row: PlantingRowDto): void {
    if (!this.disabled()) {
      this.deleteRow.emit(row);
    }
  }

  /**
   * Emits retryLoadZones when zone loading failed.
   */
  public onRetryLoadZones(): void {
    this.retryLoadZones.emit();
  }

  /**
   * Emits retryLoadRows when loading rows failed.
   */
  public onRetryLoadRows(): void {
    this.retryLoadRows.emit();
  }

  /**
   * Emits retryLoadDetail when loading row detail failed.
   */
  public onRetryLoadDetail(): void {
    this.retryLoadDetail.emit();
  }
}
