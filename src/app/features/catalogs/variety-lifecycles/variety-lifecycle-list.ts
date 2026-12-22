import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  untracked,
  inject,
  OnInit,
  signal,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ParamMap } from '@angular/router';
import { ProtocolLifecycleStatus } from '@api/models/protocol-lifecycle-status';
import { VarietyLifecycleSummaryResponse as VarietyLifecycleSummaryDto } from '@api/models/variety-lifecycle-summary-response';
import { AuthService } from '@core/auth/auth.service';
import { ROUTE_LINKS } from '@core/routing/constants/routes.constants';
import {
  injectListRouteQuery,
  readListPageIndex,
  readSingleListParam,
} from '@core/routing/utils/list-route-query';
import { isRecordId } from '@core/routing/utils/route-url.util';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { AppFilterComponent } from '@shared/components/app-filter/app-filter';
import {
  FilterApplyPayload,
  FilterChangePayload,
  FilterField,
  FilterSelectField,
} from '@shared/components/app-filter/models/filter.model';
import { AppPaginationComponent } from '@shared/components/app-pagination/app-pagination';
import { DEFAULT_PAGE_SIZE } from '@shared/components/app-pagination/constants/pagination.constants';
import { PageChangeEvent } from '@shared/components/app-pagination/models/pagination.model';
import { isValidPageSize } from '@shared/components/app-pagination/utils/pagination.util';
import { AppTableComponent } from '@shared/components/app-table/app-table';
import { AppTableTextComponent } from '@shared/components/app-table/app-table-text';
import { AppTableCellDirective } from '@shared/components/app-table/directives/table-cell.directive';
import { AppTableColumn } from '@shared/components/app-table/models/table.model';
import { ModalFocus } from '@shared/directives/modal-focus/modal-focus';
import { Button } from 'primeng/button';
import { Dialog } from 'primeng/dialog';
import { Message } from 'primeng/message';
import { Tag } from 'primeng/tag';
import { Tooltip } from 'primeng/tooltip';
import { merge, startWith, switchMap } from 'rxjs';
import { VarietyLifecycleListViewState } from '@core/variety-lifecycles/models/variety-lifecycle.model';
import {
  VarietyLifecycleListQuery,
  VarietyLifecycleService,
} from '@core/variety-lifecycles/services/variety-lifecycle.service';
import { formatCalendarDateDisplay } from '@core/variety-lifecycles/utils/variety-lifecycle.util';
import { VarietyLifecycleCreate } from './components/variety-lifecycle-create';
import { VarietyLifecycleDetail } from './detail/variety-lifecycle-detail';

const PROTOCOL_STATUSES: readonly ProtocolLifecycleStatus[] = [
  'Draft',
  'Published',
  'Superseded',
  'Retired',
];

const PROTOCOL_STATUS_FIELD: FilterSelectField<ProtocolLifecycleStatus> = {
  type: 'select',
  key: 'status',
  labelKey: 'Protocol status',
  allLabelKey: 'All statuses',
  options: PROTOCOL_STATUSES.map((status) => ({ labelKey: status, value: status })),
};

const COLUMN_KEYS = [
  'Variety',
  'Protocol',
  'Fruit type',
  'Current version',
  'Effective date',
  'Growth stages',
  'Actions',
] as const;

/**
 * Displays the orchard's variety lifecycle templates, variety filter,
 * current-by-variety quick inspection modal shortcut, and paginated listing.
 */
@Component({
  selector: 'app-variety-lifecycle-list',
  imports: [
    TranslatePipe,
    Button,
    Dialog,
    ModalFocus,
    Message,
    Tag,
    Tooltip,
    AppFilterComponent,
    AppTableComponent,
    AppTableTextComponent,
    AppTableCellDirective,
    AppPaginationComponent,
    VarietyLifecycleCreate,
    VarietyLifecycleDetail,
  ],
  templateUrl: './variety-lifecycle-list.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class VarietyLifecycleList implements OnInit {
  protected readonly service = inject(VarietyLifecycleService);
  private readonly translate = inject(TranslateService);
  private readonly authService = inject(AuthService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly routeQuery = injectListRouteQuery();
  private readonly createComp = viewChild(VarietyLifecycleCreate);
  private readonly detailComp = viewChild(VarietyLifecycleDetail);
  protected readonly filter = viewChild(AppFilterComponent);

  private readonly initialEpoch = this.authService.sessionEpoch();
  private previousOrchardId: string | null = null;
  private destroyed = false;
  private shortcutToken = 0;
  private appliedQuery: VarietyLifecycleListQuery | undefined;

  protected readonly registry = ROUTE_LINKS;
  protected readonly isCooperative = computed(
    () => this.authService.currentRole() === 'CooperativeRepresentative',
  );
  private readonly filterDraftContext = signal<{
    revision: number;
    values: Pick<VarietyLifecycleListQuery, 'varietyId' | 'status'>;
  }>({
    revision: 0,
    values: { varietyId: null, status: null },
  });
  // Give each restored list state a fresh filter draft.
  protected readonly filterContexts = computed(() => {
    const { revision, values } = this.filterDraftContext();
    return [{ key: `${this.service.orchardId()}:${revision}`, values }];
  });
  protected readonly selectedVarietyDraft = signal<string | null>(null);
  protected readonly shortcutLoading = signal(false);
  protected readonly shortcutNotFoundVarietyId = signal<string | null>(null);
  protected readonly shortcutError = signal<{ messageKey: string; traceId?: string } | null>(null);
  protected readonly createModalOpen = signal(false);
  protected readonly createModalVarietyId = signal<string | null>(null);
  protected readonly detailLifecycleId = signal<string | null>(null);

  /** Opens the Create Variety Lifecycle modal with an optional preselected variety ID. */
  protected openCreateModal(varietyId: string | null = null): void {
    this.createModalVarietyId.set(varietyId);
    this.createModalOpen.set(true);
  }

  /** Prompts for discard confirmation if dirty, then closes the Create modal. */
  protected async requestCloseCreateModal(): Promise<void> {
    const comp = this.createComp();
    if (comp && comp.hasUnsavedChanges() && !(await comp.confirmDiscardChanges())) {
      return;
    }
    this.closeCreateModal();
  }

  /** Closes the Create modal after any required discard confirmation has settled. */
  protected closeCreateModal(): void {
    this.createModalOpen.set(false);
  }

  /** Closes the Create modal and reloads the protocol list. */
  protected onLifecycleCreated(): void {
    this.createModalOpen.set(false);
    this.onRetryLoad();
  }

  /** Switches from a duplicate-template warning inside Create directly to the active detail modal. */
  protected onOpenExistingFromCreate(existingId: string): void {
    this.createModalOpen.set(false);
    this.openDetailModal(existingId);
  }

  /** Opens the Variety Lifecycle Detail modal for the given protocol UUID. */
  protected openDetailModal(id: string | null | undefined): void {
    if (id && isRecordId(id)) {
      this.detailLifecycleId.set(id);
    }
  }

  /** Prompts for discard confirmation if editing is dirty, then closes the Detail modal. */
  protected async requestCloseDetailModal(): Promise<void> {
    const comp = this.detailComp();
    if (comp && comp.hasUnsavedChanges() && !(await comp.confirmDiscardChanges())) {
      return;
    }
    this.detailLifecycleId.set(null);
  }

  /** Refreshes the list whenever protocol adoption or versions update inside the Detail modal. */
  protected onDetailUpdated(): void {
    this.onRetryLoad();
  }

  protected readonly filterFields = computed<readonly FilterField[]>(() => {
    const lookup = this.service.varieties();
    const options = lookup.options.map(({ id, label }) => ({ label, labelKey: '', value: id }));
    const appliedVariety = this.filterDraftContext().values.varietyId;
    if (appliedVariety && !options.some(({ value }) => value === appliedVariety)) {
      const label = this.service
        .items()
        .find(({ varietyId }) => varietyId === appliedVariety)?.varietyName;
      options.push({ value: appliedVariety, label: label ?? appliedVariety, labelKey: '' });
    }
    const variety: FilterSelectField<string> = {
      type: 'select',
      key: 'varietyId',
      labelKey: 'Filter by variety',
      allLabelKey: 'All varieties',
      searchable: true,
      loading: lookup.loading,
      options,
    };
    return this.isCooperative() ? [variety, PROTOCOL_STATUS_FIELD] : [variety];
  });

  private readonly columnLabels = toSignal(
    merge(this.translate.onLangChange, this.translate.onTranslationChange).pipe(
      startWith(null),
      switchMap(() => this.translate.get([...COLUMN_KEYS])),
    ),
    { initialValue: {} },
  );

  /** Table column definitions reactive to active translation updates. */
  protected readonly columns = computed<readonly AppTableColumn<VarietyLifecycleSummaryDto>[]>(
    () => {
      const labels = this.columnLabels();
      return [
        {
          kind: 'custom',
          name: this.labelFor(labels, 'Protocol'),
          key: 'protocol',
          width: '26%',
          headerClass: 'min-w-36 px-4',
          bodyClass: 'px-4',
        },
        {
          kind: 'custom',
          name: this.labelFor(labels, 'Variety'),
          key: 'varietyName',
          width: '18%',
          headerClass: 'min-w-28 px-4',
          bodyClass: 'px-4',
        },
        {
          kind: 'custom',
          name: this.labelFor(labels, 'Fruit type'),
          key: 'fruitTypeName',
          width: '16%',
          headerClass: 'min-w-28 px-4',
          bodyClass: 'px-4',
        },
        {
          kind: 'custom',
          name: this.labelFor(labels, 'Current version'),
          key: 'currentVersion',
          headerClass: 'min-w-32 px-4',
          bodyClass: 'px-4',
        },
        {
          kind: 'custom',
          name: this.labelFor(labels, 'Effective date'),
          key: 'effectiveDate',
          headerClass: 'min-w-32 px-4',
          bodyClass: 'px-4',
        },
        {
          kind: 'custom',
          name: this.labelFor(labels, 'Growth stages'),
          key: 'stageCount',
          align: 'end',
          headerClass: 'min-w-28 px-4',
          bodyClass: 'px-4',
        },
        {
          kind: 'custom',
          name: this.labelFor(labels, 'Actions'),
          key: 'actions',
          align: 'end',
          headerClass: 'min-w-24 px-4',
          bodyClass: 'px-4',
        },
      ];
    },
  );

  /** Independent orchard context and list failure states. */
  protected readonly viewState = computed<VarietyLifecycleListViewState>(() => {
    const orchard = this.service.orchardState();
    if (orchard === 'noOrchard') {
      return 'noOrchard';
    }
    if (orchard === 'orchardNotFound') {
      return 'orchardNotFound';
    }
    if (orchard === 'error') {
      return 'orchardError';
    }
    if (orchard === 'ready' && this.service.loadError() !== null) {
      return 'listError';
    }
    return 'table';
  });

  /** Keeps the table busy while resolving the orchard or fetching list results. */
  protected readonly tableLoading = computed(
    () => this.service.orchardState() !== 'ready' || this.service.loading(),
  );

  protected readonly hasAppliedFilters = computed(
    () => this.service.selectedVarietyId() !== null || this.service.appliedStatus() !== null,
  );

  /** Describes empty results according to the applied filters. */
  protected readonly emptyMessageKey = computed(() => {
    if (this.service.appliedStatus() !== null) return 'No matching records found.';
    if (this.service.selectedVarietyId() !== null) {
      return 'No lifecycle templates match the selected variety';
    }
    return 'No variety lifecycles yet';
  });

  constructor() {
    effect(() => {
      const orchardId = this.service.orchardId();
      const changedOrchard =
        this.previousOrchardId !== null && this.previousOrchardId !== orchardId;
      this.previousOrchardId = orchardId;
      const options = this.service.varieties().options;
      untracked(() => {
        const draft = this.selectedVarietyDraft();
        if (
          draft &&
          draft !== this.filterDraftContext().values.varietyId &&
          !options.some(({ id }) => id === draft)
        ) {
          this.selectedVarietyDraft.set(null);
          this.clearShortcut();
        }
        if (changedOrchard && this.owns() && this.appliedQuery) {
          const cleared = { ...this.appliedQuery, varietyId: null, status: null, pageIndex: 0 };
          this.restoreQuery(cleared, true);
          this.routeQuery.update({ VarietyId: null, Status: null, PageNumber: null }, true);
        }
      });
    });
    this.destroyRef.onDestroy(() => {
      this.destroyed = true;
      ++this.shortcutToken;
    });
  }

  /**
   * Initializes orchard context, active varieties lookup, and the initial lifecycle page.
   *
   * @returns {void}
   */
  ngOnInit(): void {
    this.routeQuery.watch((params) => this.readRoute(params));
  }

  /**
   * Restores the applied list query for the mounted role.
   * @param params - Current route query parameters.
   */
  private readRoute(params: ParamMap): void {
    if (!this.owns()) return;
    const rawSize = readSingleListParam(params, 'PageSize');
    const size = Number(rawSize);
    const pageSize = isValidPageSize(size) && String(size) === rawSize ? size : DEFAULT_PAGE_SIZE;
    const rawStatus = this.isCooperative() ? readSingleListParam(params, 'Status') : null;
    this.restoreQuery({
      varietyId: this.readVarietyId(readSingleListParam(params, 'VarietyId')),
      status: PROTOCOL_STATUSES.find((value) => value === rawStatus) ?? null,
      pageIndex: readListPageIndex(readSingleListParam(params, 'PageNumber'), pageSize),
      pageSize,
    });
  }

  /**
   * Updates the filters and loads the page from one validated state.
   * @param query - Applied filters and page.
   * @param restartContext - Whether the active orchard changed.
   */
  private restoreQuery(query: VarietyLifecycleListQuery, restartContext = false): void {
    const previous = this.appliedQuery;
    const filtersChanged =
      previous?.varietyId !== query.varietyId || previous?.status !== query.status;
    if (
      !restartContext &&
      !filtersChanged &&
      previous?.pageIndex === query.pageIndex &&
      previous.pageSize === query.pageSize
    )
      return;
    this.appliedQuery = query;
    this.filterDraftContext.update(({ revision }) => ({
      revision: revision + 1,
      values: { varietyId: query.varietyId, status: query.status },
    }));
    this.selectedVarietyDraft.set(query.varietyId);
    this.clearShortcut();
    const load =
      !previous || restartContext || this.service.orchardState() !== 'ready'
        ? this.service.init(query)
        : this.service.applyListQuery(query);
    void this.syncClampedPage(load, query);
  }

  /**
   * Keeps the URL on the last available page when the service clamps an out-of-range request.
   * @param load - The active list request, including any final-page retry.
   * @param query - State associated with the request.
   */
  private async syncClampedPage(
    load: Promise<void>,
    query: VarietyLifecycleListQuery,
  ): Promise<void> {
    await load;
    const pageIndex = this.service.pageIndex();
    if (
      !this.owns() ||
      this.appliedQuery !== query ||
      this.service.orchardState() !== 'ready' ||
      this.service.loadError() ||
      pageIndex === query.pageIndex
    )
      return;
    this.appliedQuery = { ...query, pageIndex };
    this.routeQuery.update({ PageNumber: pageIndex ? pageIndex + 1 : null }, true);
  }

  /**
   * Checks whether asynchronous navigation or shortcut work still owns this view and session.
   *
   * @returns {boolean} True when mounted under the original authenticated OrchardOwner session.
   */
  private owns(): boolean {
    return (
      !this.destroyed &&
      this.authService.sessionState() === 'authenticated' &&
      this.authService.sessionEpoch() === this.initialEpoch &&
      (this.authService.currentRole() === 'OrchardOwner' || this.isCooperative())
    );
  }

  /**
   * Computes a stable unique row key for shared table rendering.
   *
   * @param row - Variety lifecycle summary row DTO.
   * @returns {string} Lifecycle UUID or variety fallback key.
   */
  protected readonly rowKeyFn = (row: VarietyLifecycleSummaryDto): string =>
    row.id ?? row.varietyId ?? '';

  /**
   * Formats a backend calendar date string safely without timezone shifts.
   *
   * @param dateStr - Backend calendar date (`YYYY-MM-DD`).
   * @returns {string} Localized `dd/MM/yyyy` display string or `'—'`.
   */
  protected formatCalendarDate(dateStr: string | null | undefined): string {
    return formatCalendarDateDisplay(dateStr);
  }

  /**
   * Resolves the canonical detail route path for a lifecycle template row when its ID is a valid UUID.
   *
   * @param id - Candidate lifecycle template ID.
   * @returns {string | null} Internal detail route path or null if invalid.
   */
  protected detailRoute(id: string | null | undefined): string | null {
    if (!id || !isRecordId(id)) {
      return null;
    }
    const route = this.isCooperative()
      ? this.registry.cooperativeVarietyLifecycleDetail
      : this.registry.orchardVarietyLifecycleDetail;
    return route.router.replace(':id', encodeURIComponent(id));
  }

  /**
   * Updates the shortcut draft when the shared filter's variety changes.
   *
   * @param payload - The shared filter's current draft values.
   */
  protected onFilterValuesChange(payload: FilterChangePayload): void {
    if (!payload.dirty) return;
    const varietyId = this.readVarietyId(payload.values['varietyId']);
    if (varietyId !== this.selectedVarietyDraft()) {
      this.selectedVarietyDraft.set(varietyId);
      this.clearShortcut();
    }
  }

  /**
   * Applies the submitted filters to the paginated list using the active role.
   *
   * @param payload - The explicitly submitted filter values.
   */
  protected onFilterApply(payload: FilterApplyPayload): void {
    this.shortcutNotFoundVarietyId.set(null);
    this.shortcutError.set(null);
    const varietyId = this.readVarietyId(payload.values['varietyId']);
    const status = this.isCooperative()
      ? (PROTOCOL_STATUSES.find((value) => value === payload.values['status']) ?? null)
      : null;
    this.applyFilters(varietyId, status);
  }

  /**
   * Resets the shortcut and reloads the unfiltered list after the shared form returns to baseline.
   */
  protected onFilterReset(): void {
    this.selectedVarietyDraft.set(null);
    this.clearShortcut();
    this.applyFilters(null, null);
  }

  /**
   * Writes explicitly applied filters on the first page, or retries the same selection.
   * @param varietyId - Selected variety or null for all varieties.
   * @param status - Selected protocol status available to cooperative representatives.
   */
  private applyFilters(varietyId: string | null, status: ProtocolLifecycleStatus | null): void {
    if (!this.owns()) return;
    const previous = this.appliedQuery;
    this.routeQuery.update({ VarietyId: varietyId, Status: status, PageNumber: null });
    if (
      previous &&
      previous.varietyId === varietyId &&
      previous.status === status &&
      previous.pageIndex === 0
    ) {
      this.onRetryLoad();
    }
  }

  /** Invalidates pending shortcut results and clears their loading and feedback. */
  private clearShortcut(): void {
    ++this.shortcutToken;
    this.shortcutLoading.set(false);
    this.shortcutNotFoundVarietyId.set(null);
    this.shortcutError.set(null);
  }

  /**
   * Checks whether the filter value is a supported variety identifier.
   *
   * @param value - A value emitted by the shared filter.
   * @returns {string | null} The identifier or null for an empty or invalid value.
   */
  private readVarietyId(value: unknown): string | null {
    return typeof value === 'string' && isRecordId(value) ? value : null;
  }

  /**
   * Looks up and opens the active lifecycle template for the currently selected variety.
   * Surfaces an inline create-template prompt when the variety has no active template yet (`404`).
   *
   * @returns {Promise<void>} Completes once the modal or inline feedback is updated.
   */
  protected async onOpenCurrentByVariety(): Promise<void> {
    const varietyId = this.selectedVarietyDraft();
    if (!varietyId || this.shortcutLoading() || !this.owns()) {
      return;
    }

    const token = ++this.shortcutToken;
    const orchardId = this.service.orchardId();
    /**
     * Checks ownership of the current lookup at the point of use.
     *
     * @returns {boolean} Whether this view still owns the lookup.
     */
    const ownsShortcut = () =>
      this.owns() && token === this.shortcutToken && orchardId === this.service.orchardId();
    this.shortcutLoading.set(true);
    this.shortcutNotFoundVarietyId.set(null);
    this.shortcutError.set(null);

    try {
      const result = await this.service.getCurrentByVariety(varietyId, ownsShortcut);
      if (!ownsShortcut()) {
        return;
      }

      if (result.ok) {
        if (result.value.id && isRecordId(result.value.id)) {
          this.openDetailModal(result.value.id);
        } else {
          this.shortcutError.set({ messageKey: 'Variety lifecycle template was not found.' });
        }
        return;
      }

      if (result.error.kind === 'discarded') {
        return;
      }

      if (result.error.kind === 'notFound') {
        this.shortcutNotFoundVarietyId.set(varietyId);
        return;
      }

      this.shortcutError.set({
        messageKey: result.error.messageKey,
        traceId: result.error.traceId,
      });
    } finally {
      if (ownsShortcut()) {
        this.shortcutLoading.set(false);
      }
    }
  }

  /**
   * Forwards shared pagination updates to the service.
   *
   * @param event - Pagination page/size change event.
   * @returns {void}
   */
  protected onPageChange(event: PageChangeEvent): void {
    if (!this.owns() || !isValidPageSize(event.pageSize)) return;
    const pageIndex = event.pageSize === this.service.pageSize() ? event.pageIndex : 0;
    this.routeQuery.update({
      VarietyId: this.appliedQuery?.varietyId ?? null,
      Status: this.isCooperative() ? (this.appliedQuery?.status ?? null) : null,
      PageNumber: pageIndex ? pageIndex + 1 : null,
      PageSize: event.pageSize === DEFAULT_PAGE_SIZE ? null : event.pageSize,
    });
  }

  /**
   * Retries loading orchard context following a bootstrap error.
   *
   * @returns {void}
   */
  protected onRetryContext(): void {
    if (this.appliedQuery) {
      void this.syncClampedPage(this.service.retryContext(this.appliedQuery), this.appliedQuery);
    }
  }

  /**
   * Retries loading the paginated lifecycle list following a fetch failure.
   *
   * @returns {void}
   */
  protected onRetryLoad(): void {
    if (this.appliedQuery) {
      void this.syncClampedPage(this.service.load(), this.appliedQuery);
    }
  }

  /**
   * Retries loading active varieties for the filter dropdown.
   *
   * @returns {void}
   */
  protected onRetryVarieties(): void {
    void this.service.reloadVarieties();
  }

  /**
   * Safely extracts a translated table column header label with key fallback.
   *
   * @param labels - Dictionary emitted by TranslateService.
   * @param key - Column English header key.
   * @returns {string} Localized column heading.
   */
  private labelFor(labels: unknown, key: string): string {
    if (typeof labels === 'object' && labels !== null && !Array.isArray(labels)) {
      const value = Object.getOwnPropertyDescriptor(labels, key)?.value;
      if (typeof value === 'string') {
        return value;
      }
    }
    return key;
  }
}
