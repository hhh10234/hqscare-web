import { SafeTaskResourceDetailResponse as SafeTaskResourceDetailDto } from '@api/models/safe-task-resource-detail-response';
import { AppTableComponent } from '@shared/components/app-table/app-table';
import { AppTableCellDirective } from '@shared/components/app-table/directives/table-cell.directive';
import { AppTableColumn } from '@shared/components/app-table/models/table.model';
import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { LanguageService } from '@core/i18n/language.service';
import type { ResolvedSafeBranch } from '@app/features/notifications/models/notification-safe-branch.model';
import {
  formatDrawerDateOnly,
  formatDrawerNumber,
} from '@core/monitoring/utils/notification-drawer-formatting.util';

/**
 * OnPush standalone view rendering confirmed CareTask detail payload.
 */
@Component({
  selector: 'app-care-task-branch-view',
  imports: [AppTableComponent, AppTableCellDirective, TranslatePipe],
  templateUrl: './notification-care-task-view.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CareTaskBranchView {
  protected readonly materialColumns: readonly AppTableColumn<SafeTaskResourceDetailDto>[] = [
    {
      kind: 'data',
      field: 'itemName',
      textSize: 'name',
      name: 'Item Name',
      translateName: true,
      bodyClass: 'font-medium text-surface-900 dark:text-surface-0',
    },
    {
      kind: 'custom',
      key: 'plannedQuantity',
      name: 'Planned',
      translateName: true,
      align: 'end',
      bodyClass: 'font-mono',
    },
    {
      kind: 'custom',
      key: 'reservedQuantity',
      name: 'Reserved',
      translateName: true,
      align: 'end',
      bodyClass: 'font-mono',
    },
    {
      kind: 'custom',
      key: 'actualQuantityUsed',
      name: 'Actual Used',
      translateName: true,
      align: 'end',
      bodyClass: 'font-mono',
    },
    {
      kind: 'custom',
      key: 'returnedQuantity',
      name: 'Returned',
      translateName: true,
      align: 'end',
      bodyClass: 'font-mono',
    },
    {
      kind: 'custom',
      key: 'damagedQuantity',
      name: 'Damaged',
      translateName: true,
      align: 'end',
      bodyClass: 'font-mono',
    },
    {
      kind: 'custom',
      key: 'lostQuantity',
      name: 'Lost',
      translateName: true,
      align: 'end',
      bodyClass: 'font-mono',
    },
  ];

  private readonly _lang = inject(LanguageService);

  readonly branch = input.required<Extract<ResolvedSafeBranch, { recordType: 'CareTask' }>>();

  /**
   * Formats wire YYYY-MM-DD or date-only string.
   *
   * @param val - Wire date string.
   * @returns {string} Formatted dd/MM/yyyy date string or placeholder.
   */
  formatDateOnly(val: string | null | undefined): string {
    return formatDrawerDateOnly(val);
  }

  /**
   * Formats numeric amounts using reactive locale representation.
   *
   * @param val - Numerical amount to format.
   * @returns {string} Formatted localized string or placeholder.
   */
  formatNumber(val: number | null | undefined): string {
    return formatDrawerNumber(val, this._lang.currentLang());
  }
}
