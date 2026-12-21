import { AppFilterComponent } from '@shared/components/app-filter/app-filter';
import {
  FilterApplyPayload,
  FilterField,
  FilterValues,
} from '@shared/components/app-filter/models/filter.model';
import { AppTableComponent } from '@shared/components/app-table/app-table';
import { AppTableTextComponent } from '@shared/components/app-table/app-table-text';
import { AppTableCellDirective } from '@shared/components/app-table/directives/table-cell.directive';
import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { CampaignSummaryResponse as CampaignSummaryDto } from '@api/models/campaign-summary-response';
import { PaginationMetadata } from '@api/models/pagination-metadata';
import { LanguageService } from '@core/i18n/language.service';
import { AuthService } from '@core/auth/auth.service';
import { HasUnsavedChanges } from '@core/routing/dirty-navigation.guard';
import { ROUTE_LINKS } from '@core/routing/constants/routes.constants';
import { TranslatePipe } from '@ngx-translate/core';
import { ModalFocus } from '@shared/directives/modal-focus/modal-focus';
import { Button, ButtonDirective, ButtonIcon } from 'primeng/button';
import { Dialog } from 'primeng/dialog';
import { CampaignCreate } from './components/campaign-create';
import { Message } from 'primeng/message';
import { Tag } from 'primeng/tag';
import { Tooltip } from 'primeng/tooltip';
import { AppPaginationComponent } from '@shared/components/app-pagination/app-pagination';
import { PageChangeEvent } from '@shared/components/app-pagination/models/pagination.model';
import { InputCampaignsService } from './services/input-campaigns.service';
import { CampaignQuery, CoordinationFailure } from './models/coordination-ui.model';
import {
  campaignRequest,
  campaignUrlQuery,
  defaultCampaignQuery,
  readCampaignQuery,
  validCampaignQuery,
} from './utils/campaign-query.util';
import { coordinationFailure } from './utils/coordination-error.util';
import { campaignDetailUrl } from './utils/campaign-url.util';
import {
  CAMPAIGN_MODE_LABELS,
  CAMPAIGN_STATUS_LABELS,
} from './constants/coordination-ui.constants';

@Component({
  selector: 'app-campaign-list',
  imports: [
    ButtonIcon,
    Tooltip,
    AppFilterComponent,
    AppTableComponent,
    AppTableTextComponent,
    AppTableCellDirective,
    DatePipe,
    RouterLink,
    TranslatePipe,
    Button,
    ButtonDirective,
    Dialog,
    ModalFocus,
    Message,
    Tag,
    AppPaginationComponent,
    CampaignCreate,
  ],
  templateUrl: './campaign-list.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CampaignList implements HasUnsavedChanges {
  protected readonly language = inject(LanguageService);
  private readonly service = inject(InputCampaignsService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly auth = inject(AuthService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly epoch = this.auth.sessionEpoch();
  private readonly role = this.auth.role();
  private destroyed = false;
  private generation = 0;
  protected readonly sessionValid = computed(
    () =>
      this.auth.sessionState() === 'authenticated' &&
      this.auth.sessionEpoch() === this.epoch &&
      this.auth.role() === this.role,
  );
  protected readonly isCooperative = this.role === 'CooperativeRepresentative';
  protected readonly registry = ROUTE_LINKS;
  protected readonly modes = CAMPAIGN_MODE_LABELS;
  protected readonly statuses = CAMPAIGN_STATUS_LABELS;
  protected readonly query = signal<CampaignQuery>(defaultCampaignQuery());
  protected readonly invalidQuery = signal(false);
  protected readonly loading = signal(false);
  protected readonly failure = signal<CoordinationFailure | null>(null);
  protected readonly rows = signal<readonly CampaignSummaryDto[]>([]);
  protected readonly metadata = signal<PaginationMetadata | null>(null);
  protected readonly filterFields: readonly FilterField[] = [
    {
      key: 'searchTerm',
      type: 'text',
      inputId: 'campaign-search',
      labelKey: 'Round name or code',
      placeholderKey: 'Search round name or code',
      maxLength: 100,
    },
    {
      key: 'status',
      type: 'select',
      inputId: 'campaign-status',
      labelKey: 'Status',
      allLabelKey: 'All statuses',
      options: Object.entries(CAMPAIGN_STATUS_LABELS).map(([value, labelKey]) => ({
        value,
        labelKey,
      })),
    },
    {
      key: 'mode',
      type: 'select',
      inputId: 'campaign-mode',
      labelKey: 'Round type',
      allLabelKey: 'All round types',
      options: Object.entries(CAMPAIGN_MODE_LABELS).map(([value, labelKey]) => ({
        value,
        labelKey,
      })),
    },
  ];
  protected readonly filterInitialValues = signal<FilterValues>({});
  protected readonly detailUrl = campaignDetailUrl;
  protected readonly createModalOpen = signal(false);
  protected readonly createComp = viewChild(CampaignCreate);

  /** Opens the Create Purchase Round modal dialog. */
  protected openCreateModal(): void {
    this.createModalOpen.set(true);
  }

  /** Reports whether the open purchase round form would lose a draft or an in-flight save. */
  hasUnsavedChanges(): boolean {
    return this.createComp()?.hasUnsavedChanges() ?? false;
  }

  /** Delegates guarded navigation to the open purchase round form. */
  confirmDiscardChanges(): Promise<boolean> {
    return this.createComp()?.confirmDiscardChanges() ?? Promise.resolve(true);
  }

  /** Prompts for discard confirmation if dirty, then closes the Create Purchase Round modal. */
  protected async requestCloseCreateModal(): Promise<void> {
    const comp = this.createComp();
    if (comp && comp.hasUnsavedChanges() && !(await comp.confirmDiscardChanges())) {
      return;
    }
    this.createModalOpen.set(false);
  }

  /** Closes the Create Purchase Round modal and reloads the campaigns list. */
  protected onCampaignCreated(): void {
    this.createModalOpen.set(false);
    void this.load();
  }

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.destroyed = true;
      ++this.generation;
    });
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      ++this.generation;
      const query = readCampaignQuery(params);
      this.invalidQuery.set(query === null);
      this.rows.set([]);
      this.metadata.set(null);
      this.failure.set(null);
      this.loading.set(false);
      if (!query) return;
      this.query.set(query);
      this.filterInitialValues.set({
        searchTerm: query.searchTerm,
        status: query.status || null,
        mode: query.mode || null,
      });
      void this.load();
    });
  }
  /** @returns {boolean} Whether this mounted page owns the authenticated session. */
  private owns(): boolean {
    return !this.destroyed && this.sessionValid();
  }
  /** @returns {Promise<void>} Resolves after loading the current applied query. */
  protected async load(): Promise<void> {
    if (!this.owns() || this.invalidQuery()) return;
    const generation = ++this.generation;
    /** @returns {boolean} Whether this request still owns its mounted record and session. */
    const owns = () => this.owns() && generation === this.generation;
    this.loading.set(true);
    this.failure.set(null);
    this.rows.set([]);
    this.metadata.set(null);
    try {
      const result = await this.service.list(campaignRequest(this.query()), owns);
      if (!owns()) return;
      this.rows.set(result.items);
      this.metadata.set(result.metadata);
    } catch (error: unknown) {
      if (owns()) this.failure.set(coordinationFailure(error));
    } finally {
      if (owns()) this.loading.set(false);
    }
  }
  /**
   * Applies validated URL state and reloads unchanged filters explicitly.
   * @param next - Requested list state.
   * @returns {Promise<void>} Resolves after navigation or refresh.
   */
  private async navigate(next: CampaignQuery): Promise<void> {
    if (!this.owns() || !validCampaignQuery(next)) return;
    if (!this.invalidQuery() && JSON.stringify(next) === JSON.stringify(this.query())) {
      await this.load();
      return;
    }
    const params = campaignUrlQuery(next);
    await this.router.navigate([], {
      relativeTo: this.route,
      queryParamsHandling: 'merge',
      preserveFragment: true,
      queryParams: {
        ...params,
        SearchTerm: params['SearchTerm'] ?? null,
        Status: params['Status'] ?? null,
        Mode: params['Mode'] ?? null,
      },
    });
  }
  /**
   * Applies a validated draft to the first page of the current result set.
   * @param payload - Shared filter apply event.
   * @returns {Promise<void>} Completion of navigation or reload.
   */
  protected async filter({ values }: FilterApplyPayload): Promise<void> {
    if (this.loading()) return;
    const searchTerm = typeof values['searchTerm'] === 'string' ? values['searchTerm'].trim() : '';
    const status = values['status'];
    const mode = values['mode'];
    const next: CampaignQuery = {
      ...this.query(),
      searchTerm,
      status:
        status === 'Draft' ||
        status === 'Open' ||
        status === 'RegistrationClosed' ||
        status === 'Purchased' ||
        status === 'Cancelled'
          ? status
          : '',
      mode: mode === 'DemandCollection' || mode === 'QuantityLimitedOffer' ? mode : '',
      pageNumber: 1,
    };
    if (!this.owns() || !validCampaignQuery(next)) return;
    this.filterInitialValues.set({
      searchTerm,
      status: next.status || null,
      mode: next.mode || null,
    });
    await this.navigate(next);
  }
  /** @returns {Promise<void>} Resolves after resetting list filters. */
  protected async reset(): Promise<void> {
    if (!this.owns()) return;
    this.filterInitialValues.set({});
    await this.router.navigate([], {
      relativeTo: this.route,
      queryParamsHandling: 'merge',
      preserveFragment: true,
      queryParams: { PageNumber: null, PageSize: null, SearchTerm: null, Status: null, Mode: null },
    });
  }
  /**
   * Converts shared pagination into one-based API state.
   * @param event - Validated shared paginator event.
   * @returns {Promise<void>} Resolves after a valid page transition.
   */
  protected async paginate(event: PageChangeEvent): Promise<void> {
    if (
      (event.pageSize !== 12 && event.pageSize !== 25 && event.pageSize !== 50) ||
      !Number.isSafeInteger(event.pageIndex) ||
      event.pageIndex < 0
    )
      return;
    await this.navigate({
      ...this.query(),
      pageSize: event.pageSize,
      pageNumber: event.pageSize === this.query().pageSize ? event.pageIndex + 1 : 1,
    });
  }
}
