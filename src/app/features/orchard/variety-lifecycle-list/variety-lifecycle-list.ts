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
} from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { VarietyLifecycleSummaryDto } from '@api/models/variety-lifecycle-summary-dto';
import { AuthService } from '@core/auth/auth.service';
import { ROUTES_REGISTRY } from '@core/routing/constants/routes.constants';
import { isRecordId } from '@core/routing/utils/route-url.util';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { AppFormLabelComponent } from '@shared/components/app-form-label/app-form-label';
import { AppPaginationComponent } from '@shared/components/app-pagination/app-pagination';
import { PageChangeEvent } from '@shared/components/app-pagination/models/pagination.model';
import { AppTableComponent } from '@shared/components/app-table/app-table';
import { AppTableCellDirective } from '@shared/components/app-table/directives/table-cell.directive';
import { AppTableColumn } from '@shared/components/app-table/models/table.model';
import { Button, ButtonDirective } from 'primeng/button';
import { Message } from 'primeng/message';
import { Select } from 'primeng/select';
import { Skeleton } from 'primeng/skeleton';
import { Tag } from 'primeng/tag';
import { Tooltip } from 'primeng/tooltip';
import { merge, startWith, switchMap } from 'rxjs';
import { toSignal } from '@angular/core/rxjs-interop';
import { VARIETY_LIFECYCLE_SKELETON_ROWS } from '../constants/variety-lifecycle.constants';
import {
  VarietyLifecycleListViewState,
  VarietyLookupOption,
} from '../models/variety-lifecycle.model';
import { VarietyLifecycleService } from '../services/variety-lifecycle.service';
import { formatCalendarDateDisplay } from '../utils/variety-lifecycle.util';

import { ProtocolLifecycleStatus } from '@api/models/protocol-lifecycle-status';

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
 * current-by-variety quick navigation shortcut, and paginated listing.
 */
@Component({
  selector: 'app-variety-lifecycle-list',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    TranslatePipe,
    Button,
    ButtonDirective,
    Message,
    Select,
    Skeleton,
    Tag,
    Tooltip,
    AppFormLabelComponent,
    AppTableComponent,
    AppTableCellDirective,
    AppPaginationComponent,
  ],
  templateUrl: './variety-lifecycle-list.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class VarietyLifecycleList implements OnInit {
  protected readonly service = inject(VarietyLifecycleService);
  private readonly translate = inject(TranslateService);
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  private readonly initialEpoch = this.authService.sessionEpoch();
  private previousOrchardId: string | null = null;
  private destroyed = false;
  private shortcutToken = 0;

  protected readonly registry = ROUTES_REGISTRY;
  protected readonly skeletonRows = VARIETY_LIFECYCLE_SKELETON_ROWS;
  protected readonly isCooperative = computed(
    () => this.authService.currentRole() === 'CooperativeRepresentative',
  );
  protected readonly filterStatusControl = new FormControl<ProtocolLifecycleStatus | null>(null);
  protected readonly filterVarietyControl = new FormControl<string | null>(null);
  protected readonly selectedVarietyDraft = signal<string | null>(null);
  protected readonly shortcutLoading = signal(false);
  protected readonly shortcutNotFoundVarietyId = signal<string | null>(null);
  protected readonly shortcutError = signal<{ messageKey: string; traceId?: string } | null>(null);
  protected readonly traceIdKey = 'Trace ID: {{traceId}}';

  /** Mutable variety options array compatible with PrimeNG Select `[options]` typing. */
  protected readonly varietyOptions = computed<VarietyLookupOption[]>(() => [
    ...this.service.varieties().options,
  ]);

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
        { kind: 'custom', name: this.labelFor(labels, 'Protocol'), key: 'protocol' },
        { kind: 'custom', name: this.labelFor(labels, 'Variety'), key: 'varietyName' },
        { kind: 'custom', name: this.labelFor(labels, 'Fruit type'), key: 'fruitTypeName' },
        { kind: 'custom', name: this.labelFor(labels, 'Current version'), key: 'currentVersion' },
        { kind: 'custom', name: this.labelFor(labels, 'Effective date'), key: 'effectiveDate' },
        {
          kind: 'custom',
          name: this.labelFor(labels, 'Growth stages'),
          key: 'stageCount',
          align: 'end',
        },
        { kind: 'custom', name: this.labelFor(labels, 'Actions'), key: 'actions', align: 'end' },
      ];
    },
  );

  /** Composite view state balancing orchard context, errors, filter state, and rows. */
  protected readonly viewState = computed<VarietyLifecycleListViewState>(() => {
    const orchard = this.service.orchardState();
    if (orchard === 'loading' || orchard === 'idle') {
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
    if (this.service.loadError() !== null) {
      return 'listError';
    }
    if (this.service.loading() && this.service.items().length === 0) {
      return 'loading';
    }
    if (this.service.items().length === 0) {
      return this.service.selectedVarietyId() !== null || this.filterStatusControl.value !== null
        ? 'emptyFiltered'
        : 'empty';
    }
    return 'data';
  });

  constructor() {
    effect(() => {
      const orchardId = this.service.orchardId?.() ?? null;
      const changedOrchard =
        this.previousOrchardId !== null && this.previousOrchardId !== orchardId;
      this.previousOrchardId = orchardId;
      if (changedOrchard && this.owns()) {
        untracked(() => {
          ++this.shortcutToken;
          this.shortcutLoading.set(false);
          this.shortcutError.set(null);
          this.shortcutNotFoundVarietyId.set(null);
          void this.service.init();
        });
      }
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
    void this.service.init();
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
   * Updates draft filter signal and clears previous current-by-variety shortcut notifications when selection changes.
   *
   * @param value - Newly selected variety UUID or null.
   * @returns {void}
   */
  protected onVarietySelectionChange(value: unknown): void {
    const normalized = typeof value === 'string' && value.length > 0 ? value : null;
    this.selectedVarietyDraft.set(normalized);
    this.shortcutNotFoundVarietyId.set(null);
    this.shortcutError.set(null);
  }

  /**
   * Applies the selected variety filter to the paginated template list.
   *
   * @returns {void}
   */
  protected onFilterApply(): void {
    this.shortcutNotFoundVarietyId.set(null);
    this.shortcutError.set(null);
    void (this.isCooperative()
      ? this.service.setVarietyFilter(
          this.filterVarietyControl.value,
          this.filterStatusControl.value,
        )
      : this.service.setVarietyFilter(this.filterVarietyControl.value));
  }

  /**
   * Clears the variety filter and reloads the unfiltered lifecycle template list.
   *
   * @returns {void}
   */
  protected onFilterReset(): void {
    this.filterStatusControl.setValue(null);
    this.filterVarietyControl.setValue(null);
    this.selectedVarietyDraft.set(null);
    this.shortcutNotFoundVarietyId.set(null);
    this.shortcutError.set(null);
    void this.service.setVarietyFilter(null);
  }

  /**
   * Looks up and navigates directly to the active lifecycle template for the currently selected variety.
   * Surfaces an inline create-template prompt when the variety has no active template yet (`404`).
   *
   * @returns {Promise<void>} Completes once navigation or inline feedback settles.
   */
  protected async onOpenCurrentByVariety(): Promise<void> {
    const varietyId = this.filterVarietyControl.value;
    if (!varietyId || !isRecordId(varietyId) || this.shortcutLoading() || !this.owns()) {
      return;
    }

    const token = ++this.shortcutToken;
    this.shortcutLoading.set(true);
    this.shortcutNotFoundVarietyId.set(null);
    this.shortcutError.set(null);

    try {
      const result = await this.service.getCurrentByVariety(
        varietyId,
        () => this.owns() && token === this.shortcutToken,
      );
      if (!this.owns() || token !== this.shortcutToken) {
        return;
      }

      if (result.ok) {
        const target = this.detailRoute(result.value.id);
        if (target) {
          await this.router.navigateByUrl(target);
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
      if (this.owns() && token === this.shortcutToken) {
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
    void this.service.setPage(event);
  }

  /**
   * Retries loading orchard context following a bootstrap error.
   *
   * @returns {void}
   */
  protected onRetryContext(): void {
    void this.service.retryContext();
  }

  /**
   * Retries loading the paginated lifecycle list following a fetch failure.
   *
   * @returns {void}
   */
  protected onRetryLoad(): void {
    void this.service.load();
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
