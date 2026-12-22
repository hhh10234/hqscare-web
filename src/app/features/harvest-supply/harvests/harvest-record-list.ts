import { AppFilterComponent } from '@shared/components/app-filter/app-filter';
import {
  injectOrchardListQuery,
  queryId,
} from '@core/orchard-context/utils/orchard-list-query.util';
import { PhiAssessment } from '@core/components/phi-assessment/phi-assessment';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  OnInit,
  signal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { ModalFocus } from '@shared/directives/modal-focus/modal-focus';
import { Button } from 'primeng/button';
import { Dialog } from 'primeng/dialog';
import { Message } from 'primeng/message';
import { Select } from 'primeng/select';
import { Skeleton } from 'primeng/skeleton';
import { Tag } from 'primeng/tag';
import { Tooltip } from 'primeng/tooltip';
import { merge, startWith, switchMap } from 'rxjs';
import { HarvestRecordResponse as HarvestRecordDto } from '@api/models/harvest-record-response';
import { LanguageService } from '@core/i18n/language.service';
import { ROUTE_LINKS } from '@core/routing/constants/routes.constants';
import { AppPaginationComponent } from '@shared/components/app-pagination/app-pagination';
import { PageChangeEvent } from '@shared/components/app-pagination/models/pagination.model';
import { AppTableComponent } from '@shared/components/app-table/app-table';
import { AppTableTextComponent } from '@shared/components/app-table/app-table-text';
import { AppTableCellDirective } from '@shared/components/app-table/directives/table-cell.directive';
import { AppTableColumn } from '@shared/components/app-table/models/table.model';
import {
  HARVEST_SEASON_STATUS_LABELS,
  HARVEST_SEASON_STATUS_SEVERITY,
} from '@core/harvests/constants/harvest-record.constants';
import { HarvestRecordDialog } from './components/harvest-record-dialog';
import { EmbeddedPhiEvidence } from '@core/crop-seasons/embedded/embedded-phi-evidence';
import { CropSeasonOption } from '@core/harvests/models/harvest-record.model';
import { HarvestRecordBlockReason, HarvestRecordService } from './services/harvest-record.service';
import { formatCalendarDate, formatQuantity } from '@core/harvests/utils/harvest-record.util';

const COLUMN_KEYS = [
  'Harvest date',
  'Entered quantity',
  'Total (kg)',
  'Graded (kg)',
  'Estimated discarded (kg)',
  'By grade',
  'Note',
  'Actions',
] as const;

/**
 * Composite view state for the harvest record list page.
 */
export type HarvestRecordListViewState =
  | 'loading'
  | 'noOrchard'
  | 'orchardNotFound'
  | 'orchardError'
  | 'seasonsError'
  | 'noSeasons'
  | 'noSelection'
  | 'seasonError'
  | 'recordsError'
  | 'recordsLoading'
  | 'empty'
  | 'data';

/**
 * Manages the harvest record list display, season selection, filtering, and record actions.
 */
@Component({
  selector: 'app-harvest-record-list',
  imports: [
    AppFilterComponent,
    PhiAssessment,
    TranslatePipe,
    FormsModule,
    Select,
    Button,
    Dialog,
    ModalFocus,
    Tag,
    Message,
    Skeleton,
    Tooltip,
    AppTableComponent,
    AppTableTextComponent,
    AppTableCellDirective,
    AppPaginationComponent,
    HarvestRecordDialog,
    EmbeddedPhiEvidence,
  ],
  templateUrl: './harvest-record-list.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HarvestRecordList implements OnInit {
  protected readonly service = inject(HarvestRecordService);
  private readonly translate = inject(TranslateService);
  private readonly destroy = inject(DestroyRef);
  private detailSequence = 0;
  protected readonly assessmentRecord = signal<HarvestRecordDto | null>(null);
  protected readonly assessmentError = signal<string | null>(null);
  protected readonly assessmentLoading = signal(false);
  private readonly language = inject(LanguageService);

  protected readonly lang = computed(() => this.language.currentLang());
  protected readonly dialogVisible = signal(false);
  protected readonly phiModalOpen = signal(false);
  protected readonly correctingRecord = signal<HarvestRecordDto | null>(null);

  protected readonly seasonLabels = HARVEST_SEASON_STATUS_LABELS;
  protected readonly seasonSeverity = HARVEST_SEASON_STATUS_SEVERITY;
  protected readonly skeletonRows: readonly number[] = [0, 1, 2, 3, 4];

  protected readonly blockReasonLabels: Readonly<Record<HarvestRecordBlockReason, string>> = {
    noSeason: 'Choose a crop season first',
    seasonLoading: 'Loading the crop season…',
    seasonClosed: 'The crop season is closed',
    unitsLoading: 'Loading units…',
    unitsError: "Couldn't load units",
    noUnits: 'No kg, quintal or tonne unit',
  };

  protected readonly phiEvidenceLink = computed<string | null>(() => {
    const seasonId = this.service.selectedSeasonId();
    return seasonId ? ROUTE_LINKS.cropSeasonPhiEvidence.router.replace(':id', seasonId) : null;
  });

  protected readonly headerTitleKey = 'Harvests — {{name}}';
  protected readonly startsLabelKey = 'Starts {{date}} · {{count}} harvests';
  protected readonly latestReasonKey = 'Latest reason: {{reason}}';
  protected readonly correctDateKey = 'Correct the harvest of {{date}}';

  private readonly columnLabels = toSignal(
    merge(this.translate.onLangChange, this.translate.onTranslationChange).pipe(
      startWith(null),
      switchMap(() => this.translate.get([...COLUMN_KEYS])),
    ),
    { initialValue: {} },
  );

  protected readonly columns = computed<readonly AppTableColumn<HarvestRecordDto>[]>(() => {
    const labels = this.columnLabels();
    return [
      {
        kind: 'custom',
        name: this.labelFor(labels, 'Harvest date'),
        key: 'harvestDate',
      },
      {
        kind: 'custom',
        name: this.labelFor(labels, 'Entered quantity'),
        key: 'enteredQuantity',
      },
      {
        kind: 'custom',
        name: this.labelFor(labels, 'Total (kg)'),
        key: 'totalHarvestedQuantityKg',
      },
      {
        kind: 'custom',
        name: this.labelFor(labels, 'Graded (kg)'),
        key: 'gradedQuantityKg',
      },
      {
        kind: 'custom',
        name: this.labelFor(labels, 'Estimated discarded (kg)'),
        key: 'estimatedDiscardedQuantityKg',
      },
      {
        kind: 'custom',
        name: this.labelFor(labels, 'By grade'),
        key: 'gradeQuantities',
      },
      {
        kind: 'custom',
        name: this.labelFor(labels, 'Note'),
        key: 'isCorrected',
      },
      {
        kind: 'custom',
        name: this.labelFor(labels, 'Actions'),
        key: 'actions',
        align: 'end',
      },
    ];
  });

  protected readonly noticeSeverity = computed<'warn' | 'error'>(() => {
    const kind = this.service.notice()?.kind;
    switch (kind) {
      case 'seasonClosed':
      case 'seasonNotFound':
      case 'recordNotFound':
      case 'concurrency':
        return 'warn';
      default:
        return 'error';
    }
  });

  protected readonly noticeMessage = computed<string>(
    () => this.service.notice()?.formErrors[0] ?? "Couldn't complete the action. Please try again.",
  );

  protected readonly viewState = computed<HarvestRecordListViewState>(() => {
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

    if (this.service.seasonsError() !== null) {
      return 'seasonsError';
    }
    if (this.service.seasonsLoaded() && this.service.seasons().length === 0) {
      return 'noSeasons';
    }
    if (this.service.selectedSeasonId() === null) {
      return 'noSelection';
    }
    if (this.service.seasonDetailError() !== null) {
      return 'seasonError';
    }
    if (this.service.recordsError() !== null) {
      return 'recordsError';
    }
    if (this.service.recordsLoading() && this.service.records().length === 0) {
      return 'recordsLoading';
    }
    if (this.service.records().length === 0) {
      return 'empty';
    }
    return 'data';
  });

  /**
   * Initializes the service to load orchard context, seasons, and units.
   */
  private readonly listQuery = injectOrchardListQuery(
    (params) => queryId(params, 'CropSeasonId'),
    (id) => ({ CropSeasonId: id }),
  );

  ngOnInit(): void {
    this.listQuery.watch(({ filter, page }, initial, filterChanged) => {
      if (initial) {
        void this.service.init(filter, page);
      } else {
        this.closeAssessment();
        if (filterChanged) void this.service.selectSeason(filter, page);
        else void this.service.setPage(page);
      }
    });
  }

  /**
   * Handles user selection change on the season dropdown and loads harvest records.
   * @param id - Selected crop season identifier or null when cleared.
   * @returns {void}
   */
  protected onSeasonChange(id: string | null): void {
    this.listQuery.applyFilter(id);
  }

  /**
   * Handles page change events from pagination and updates the records list.
   * @param event - Zero-based pagination change event.
   * @returns {void}
   */
  protected onPageChange(event: PageChangeEvent): void {
    this.listQuery.selectPage(event, this.service.pageSize());
  }

  /**
   * Opens the current PHI assessment for an existing harvest record.
   * @param row - Selected harvest record.
   * @returns {Promise<void>} Completion of the detail read.
   */
  protected async readAssessment(row: HarvestRecordDto): Promise<void> {
    const ticket = ++this.detailSequence;
    this.assessmentRecord.set(null);
    this.assessmentError.set(null);
    this.assessmentLoading.set(true);
    const result = await this.service.refreshRecord(row.id);
    if (this.destroy.destroyed || ticket !== this.detailSequence) return;
    this.assessmentLoading.set(false);
    if (result.ok) this.assessmentRecord.set(result.value);
    else if (result.error.kind !== 'discarded')
      this.assessmentError.set(result.error.formErrors[0] ?? "Couldn't load harvest records.");
  }

  /**
   * Dismisses the assessment and invalidates any outstanding read.
   */
  protected closeAssessment(): void {
    this.detailSequence++;
    this.assessmentRecord.set(null);
    this.assessmentError.set(null);
    this.assessmentLoading.set(false);
  }

  /**
   * Opens the harvest record creation dialog.
   * @returns {void}
   */
  protected openCreate(): void {
    this.correctingRecord.set(null);
    this.dialogVisible.set(true);
  }

  /**
   * Opens the harvest record correction dialog for the specified record.
   * @param row - Harvest record item being corrected.
   * @returns {void}
   */
  protected openCorrect(row: HarvestRecordDto): void {
    this.correctingRecord.set(row);
    this.dialogVisible.set(true);
  }

  /**
   * Retries orchard context initialization.
   * @returns {void}
   */
  protected onRetryContext(): void {
    void this.service.retryContext();
  }

  /**
   * Retries loading crop seasons for the current orchard.
   * @returns {void}
   */
  protected onRetrySeasons(): void {
    void this.service.loadSeasons();
  }

  /**
   * Retries reloading the currently selected crop season detail and records.
   * @returns {void}
   */
  protected onRetrySeason(): void {
    void this.service.reloadSeason();
  }

  /**
   * Retries loading harvest records for the selected crop season.
   * @returns {void}
   */
  protected onRetryRecords(): void {
    void this.service.loadRecords();
  }

  /**
   * Retries loading catalog measurement units.
   * @returns {void}
   */
  protected onRetryUnits(): void {
    void this.service.loadUnits();
  }

  /**
   * Formats a calendar date in YYYY-MM-DD format to DD/MM/YYYY.
   * @param value - Date string in YYYY-MM-DD format.
   * @returns {string} Formatted date string in DD/MM/YYYY.
   */
  protected formatDate(value: string): string {
    return formatCalendarDate(value);
  }

  /**
   * Formats a numeric quantity according to current language locale.
   * @param value - Numeric quantity.
   * @returns {string} Formatted quantity string.
   */
  protected formatQty(value: number): string {
    return formatQuantity(value, this.lang());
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

  /**
   * Type guard narrowing an untyped select option to a valid CropSeasonOption.
   * @param option - Option emitted by PrimeNG Select template.
   * @returns {boolean} True if the option conforms to CropSeasonOption.
   */
  protected isSeasonOption(option: unknown): option is CropSeasonOption {
    return (
      typeof option === 'object' &&
      option !== null &&
      'status' in option &&
      (option.status === 'Active' || option.status === 'Closed')
    );
  }
}
