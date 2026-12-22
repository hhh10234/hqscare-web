import { AppFilterComponent } from '@shared/components/app-filter/app-filter';
import { injectListRouteQuery } from '@core/routing/utils/list-route-query';
import { queryId, queryOption } from '@core/orchard-context/utils/orchard-list-query.util';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  OnInit,
  signal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { ConfirmationService, MessageService } from 'primeng/api';
import { Button } from 'primeng/button';
import { ConfirmDialog } from 'primeng/confirmdialog';
import { Message } from 'primeng/message';
import { Select } from 'primeng/select';
import { SelectButton } from 'primeng/selectbutton';
import { Skeleton } from 'primeng/skeleton';
import { Tag } from 'primeng/tag';
import { Tooltip } from 'primeng/tooltip';
import { merge, startWith, switchMap } from 'rxjs';
import { HarvestGradeResponse as HarvestGradeDto } from '@api/models/harvest-grade-response';
import { AppTableComponent } from '@shared/components/app-table/app-table';
import { AppTableTextComponent } from '@shared/components/app-table/app-table-text';
import { AppTableCellDirective } from '@shared/components/app-table/directives/table-cell.directive';
import { AppTableColumn } from '@shared/components/app-table/models/table.model';
import { ModalFocus } from '@shared/directives/modal-focus/modal-focus';
import {
  HARVEST_GRADE_STATUS_FILTER_OPTIONS,
  HARVEST_GRADE_STATUS_LABELS,
  HARVEST_GRADE_STATUS_SEVERITY,
} from './constants/harvest-grade.constants';
import { HarvestGradeActions, HarvestGradeStatusFilter } from './models/harvest-grade.model';
import { HarvestGradeDialog } from './components/harvest-grade-dialog';
import { HarvestGradeService } from './services/harvest-grade.service';
import { HARVEST_GRADE_ERROR_MESSAGES } from './utils/harvest-grade-error.util';
import { harvestGradeActions } from './utils/harvest-grade.util';

const COLUMN_KEYS = [
  'Grade order',
  'Grade name',
  'Grade description',
  'Status',
  'Usage',
  'Actions',
] as const;

/**
 * Composite view state for the harvest grade list view.
 */
export type HarvestGradeListViewState =
  | 'loading'
  | 'noOrchard'
  | 'orchardNotFound'
  | 'orchardError'
  | 'varietiesError'
  | 'noVariety'
  | 'gradesError'
  | 'gradesLoading'
  | 'empty'
  | 'emptyFiltered'
  | 'data';

/**
 * Manages display, status filtering, creation, retirement, and deletion of quality grades per variety.
 */
@Component({
  selector: 'app-harvest-grade-list',
  imports: [
    Tooltip,
    AppFilterComponent,
    TranslatePipe,
    FormsModule,
    Select,
    SelectButton,
    Button,
    Tag,
    Message,
    Skeleton,
    ConfirmDialog,
    ModalFocus,
    AppTableComponent,
    AppTableTextComponent,
    AppTableCellDirective,
    HarvestGradeDialog,
  ],
  templateUrl: './harvest-grade-list.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [ConfirmationService],
})
export class HarvestGradeList implements OnInit {
  protected readonly service = inject(HarvestGradeService);
  private readonly translate = inject(TranslateService);
  private readonly confirmationService = inject(ConfirmationService);
  private readonly messageService = inject(MessageService);

  protected readonly dialogVisible = signal(false);
  protected readonly editingGrade = signal<HarvestGradeDto | null>(null);
  protected readonly selectedVarietyName = computed(
    () => this.service.selectedVariety()?.name ?? '',
  );

  protected readonly statusOptions = [...HARVEST_GRADE_STATUS_FILTER_OPTIONS];
  protected readonly statusLabels = HARVEST_GRADE_STATUS_LABELS;
  protected readonly statusSeverity = HARVEST_GRADE_STATUS_SEVERITY;
  protected readonly limitMessage = HARVEST_GRADE_ERROR_MESSAGES['HarvestGrade.LimitExceeded'];
  protected readonly skeletonRows: readonly number[] = [0, 1, 2, 3, 4];

  private readonly columnLabels = toSignal(
    merge(this.translate.onLangChange, this.translate.onTranslationChange).pipe(
      startWith(null),
      switchMap(() => this.translate.get([...COLUMN_KEYS])),
    ),
    { initialValue: {} },
  );

  protected readonly columns = computed<readonly AppTableColumn<HarvestGradeDto>[]>(() => {
    const labels = this.columnLabels();
    return [
      {
        kind: 'custom',
        name: this.labelFor(labels, 'Grade order'),
        key: 'gradeOrder',
      },
      {
        kind: 'custom',
        name: this.labelFor(labels, 'Grade name'),
        key: 'gradeName',
      },
      {
        kind: 'custom',
        name: this.labelFor(labels, 'Grade description'),
        key: 'description',
      },
      {
        kind: 'custom',
        name: this.labelFor(labels, 'Status'),
        key: 'status',
      },
      {
        kind: 'custom',
        name: this.labelFor(labels, 'Usage'),
        key: 'usage',
      },
      {
        kind: 'custom',
        name: this.labelFor(labels, 'Actions'),
        key: 'actions',
        align: 'end',
      },
    ];
  });

  protected readonly noticeSeverity = computed<'warn' | 'info' | 'error'>(() => {
    const kind = this.service.notice()?.kind;
    switch (kind) {
      case 'cannotDeleteReferenced':
      case 'concurrency':
      case 'gradeNotFound':
      case 'varietyInactive':
      case 'varietyNotFound':
        return 'warn';
      case 'alreadyRetired':
      case 'limitExceeded':
        return 'info';
      default:
        return 'error';
    }
  });

  protected readonly noticeMessage = computed<string>(
    () => this.service.notice()?.formErrors[0] ?? "Couldn't complete the action. Please try again.",
  );

  protected readonly viewState = computed<HarvestGradeListViewState>(() => {
    const orchard = this.service.orchardState();
    if (orchard === 'idle' || orchard === 'loading') {
      return 'loading';
    }
    if (orchard === 'noOrchard') {
      return 'noOrchard';
    }
    if (orchard === 'orchardNotFound') {
      return 'orchardNotFound';
    }
    if (orchard === 'error') {
      return 'orchardError';
    }

    if (this.service.varietiesError() !== null) {
      return 'varietiesError';
    }
    if (this.service.selectedVarietyId() === null) {
      return 'noVariety';
    }
    if (this.service.gradesError() !== null) {
      return 'gradesError';
    }
    if (this.service.gradesLoading() && this.service.grades().length === 0) {
      return 'gradesLoading';
    }
    if (this.service.grades().length === 0) {
      return 'empty';
    }
    if (this.service.visibleGrades().length === 0) {
      return 'emptyFiltered';
    }
    return 'data';
  });

  /**
   * Initializes the service to load orchard context and variety options.
   */
  private readonly listQuery = injectListRouteQuery();

  ngOnInit(): void {
    let lastSelection: string | null | undefined;
    let lastStatus: HarvestGradeStatusFilter | undefined;
    this.listQuery.watch((params) => {
      const id = queryId(params, 'VarietyId');
      const initial = lastSelection === undefined;
      const status =
        queryOption(
          params,
          'Status',
          HARVEST_GRADE_STATUS_FILTER_OPTIONS.map((option) => option.value),
        ) ?? 'All';
      if (lastStatus !== status) {
        lastStatus = status;
        this.service.setStatusFilter(status);
      }
      if (lastSelection !== id) {
        lastSelection = id;
        if (initial) void this.service.init(id);
        else void this.service.selectVariety(id);
      }
    });
  }

  /**
   * Handles user selection change on the variety dropdown and loads grades.
   * @param id - Selected variety identifier or null when cleared.
   * @returns {void}
   */
  protected onVarietyChange(id: string | null): void {
    this.listQuery.update({ VarietyId: id });
  }

  /**
   * Updates the status filter applied to the grade list.
   * @param value - Selected filter option.
   * @returns {void}
   */
  protected onStatusFilterChange(value: HarvestGradeStatusFilter): void {
    this.listQuery.update({ Status: value === 'All' ? null : value });
  }

  /**
   * Opens the grade creation dialog.
   * @returns {void}
   */
  protected openCreate(): void {
    this.editingGrade.set(null);
    this.dialogVisible.set(true);
  }

  /**
   * Opens the grade edit dialog for the specified row.
   * @param row - Harvest grade item to edit.
   * @returns {void}
   */
  protected openEdit(row: HarvestGradeDto): void {
    this.editingGrade.set(row);
    this.dialogVisible.set(true);
  }

  /**
   * Resolves the allowable actions for a harvest grade row based on usage and status.
   * @param row - Harvest grade item to inspect.
   * @returns {HarvestGradeActions} Calculated action flags.
   */
  protected actionsOf(row: HarvestGradeDto): HarvestGradeActions {
    return harvestGradeActions(row);
  }

  /**
   * Prompts user confirmation before retiring a grade.
   * @param row - Harvest grade item to retire.
   * @returns {void}
   */
  protected confirmRetire(row: HarvestGradeDto): void {
    const name = row.gradeName;
    this.confirmationService.confirm({
      header: this.translate.instant('Retire grade?'),
      message: this.translate.instant(
        '“{{name}}” can no longer be chosen for new harvests. Existing harvest records keep it. A retired grade cannot be used again.',
        { name },
      ),
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: this.translate.instant('Retire'),
      rejectLabel: this.translate.instant('Cancel'),
      accept: () => {
        void this.retire(row);
      },
    });
  }

  /**
   * Prompts user confirmation before permanently deleting an unused grade.
   * @param row - Harvest grade item to delete.
   * @returns {void}
   */
  protected confirmDelete(row: HarvestGradeDto): void {
    const name = row.gradeName;
    this.confirmationService.confirm({
      header: this.translate.instant('Delete grade?'),
      message: this.translate.instant('Permanently delete “{{name}}”? This cannot be undone.', {
        name,
      }),
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: this.translate.instant('Delete'),
      rejectLabel: this.translate.instant('Cancel'),
      acceptButtonProps: { severity: 'danger' },
      accept: () => {
        void this.remove(row);
      },
    });
  }

  /**
   * Dispatches the retire request and shows a success toast upon completion.
   * @param row - Harvest grade item to retire.
   * @returns {Promise<void>} Resolves when retire request settles.
   */
  private async retire(row: HarvestGradeDto): Promise<void> {
    const result = await this.service.retire(row);
    if (result.ok) {
      this.messageService.add({
        severity: 'success',
        summary: this.translate.instant('Grade {{name}} retired', {
          name: row.gradeName,
        }),
      });
    }
  }

  /**
   * Dispatches the delete request and shows a success toast upon completion.
   * @param row - Harvest grade item to delete.
   * @returns {Promise<void>} Resolves when remove request settles.
   */
  private async remove(row: HarvestGradeDto): Promise<void> {
    const result = await this.service.remove(row);
    if (result.ok) {
      this.messageService.add({
        severity: 'success',
        summary: this.translate.instant('Grade {{name}} deleted', {
          name: row.gradeName,
        }),
      });
    }
  }

  /**
   * Retries orchard context initialization.
   * @returns {void}
   */
  protected onRetryContext(): void {
    void this.service.retryContext();
  }

  /**
   * Retries fetching variety dropdown options.
   * @returns {void}
   */
  protected onRetryVarieties(): void {
    void this.service.loadVarieties();
  }

  /**
   * Retries fetching the harvest grade list for the selected variety.
   * @returns {void}
   */
  protected onRetryGrades(): void {
    void this.service.loadGrades();
  }

  /**
   * Resolves a translated column label from a dictionary object with safe fallback.
   * @param labels - Translation dictionary object or unknown emission.
   * @param key - The dictionary key to resolve.
   * @returns {string} The resolved translated string or the original key.
   */
  private labelFor(labels: unknown, key: string): string {
    if (this.isRecord(labels) && Object.prototype.hasOwnProperty.call(labels, key)) {
      const value = labels[key];
      if (typeof value === 'string') {
        return value;
      }
    }
    return key;
  }

  /**
   * Type guard checking whether an unknown value is a non-null object record.
   * @param value - The value to inspect.
   * @returns {boolean} True if value is an object record.
   */
  private isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
  }
}
