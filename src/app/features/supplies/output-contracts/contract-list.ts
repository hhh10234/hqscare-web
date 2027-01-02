import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Params, Router, RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { OutputContractSummaryResponse, PaginationMetadata } from '@api/models';
import { ModalActionToastService } from '@core/notifications/modal-action-toast.service';
import { HasUnsavedChanges } from '@core/routing/dirty-navigation.guard';
import { ROUTE_LINKS } from '@core/routing/constants/routes.constants';
import { outputContractUrl } from '@core/routing/utils/route-url.util';
import { FeatureError, featureError } from '@core/http/utils/form-error.util';
import { AppFilterComponent } from '@shared/components/app-filter/app-filter';
import {
  FilterApplyPayload,
  FilterField,
  FilterValues,
} from '@shared/components/app-filter/models/filter.model';
import { AppTableComponent } from '@shared/components/app-table/app-table';
import { AppTableTextComponent } from '@shared/components/app-table/app-table-text';
import { AppTableCellDirective } from '@shared/components/app-table/directives/table-cell.directive';
import { AppPaginationComponent } from '@shared/components/app-pagination/app-pagination';
import {
  PageChangeEvent,
  PageSize,
} from '@shared/components/app-pagination/models/pagination.model';
import { isValidPageSize } from '@shared/components/app-pagination/utils/pagination.util';
import { ModalFocus } from '@shared/directives/modal-focus/modal-focus';
import { Button, ButtonDirective, ButtonIcon } from 'primeng/button';
import { Dialog } from 'primeng/dialog';
import { Message } from 'primeng/message';
import { Tag } from 'primeng/tag';
import { Tooltip } from 'primeng/tooltip';
import { ContractCreate } from './components/contract-create';
import { OutputContractsService } from './services/output-contracts.service';
import { contractStatusLabel, contractStatusSeverity } from './utils/contract-format.util';
import {
  CONTRACT_STATUSES,
  ContractListQuery,
  contractListFilters,
  contractStatus,
  readContractListQuery,
} from './utils/contract-list-query.util';

@Component({
  selector: 'app-contract-list',
  imports: [
    ButtonIcon,
    Tooltip,
    TranslatePipe,
    RouterLink,
    AppFilterComponent,
    AppTableComponent,
    AppTableTextComponent,
    AppTableCellDirective,
    AppPaginationComponent,
    Button,
    ButtonDirective,
    Dialog,
    ModalFocus,
    Message,
    Tag,
    ContractCreate,
  ],
  templateUrl: './contract-list.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ContractList implements HasUnsavedChanges {
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly service = inject(OutputContractsService);
  private readonly destroy = inject(DestroyRef);
  private readonly toast = inject(ModalActionToastService);
  private sequence = 0;
  protected readonly registry = ROUTE_LINKS;
  /** Page and filters from the address; null while the address is written wrongly. */
  protected readonly query = signal<ContractListQuery | null>(null);
  protected readonly pageSize = computed<PageSize>(() => this.query()?.pageSize ?? 25);
  protected readonly filtered = computed(() => {
    const query = this.query();
    return !!query && Object.keys(contractListFilters(query)).length > 0;
  });
  protected readonly filterValues = computed<FilterValues>(() => {
    const query = this.query();
    return {
      searchTerm: query?.searchTerm ?? '',
      status: query?.status ?? null,
      signed: [query?.signedFrom ?? null, query?.signedTo ?? null],
    };
  });
  protected readonly filterFields: readonly FilterField[] = [
    {
      key: 'searchTerm',
      type: 'text',
      inputId: 'contract-search',
      labelKey: 'Contract code or buyer',
      placeholderKey: 'Search contract code or buyer',
      maxLength: 200,
    },
    {
      key: 'status',
      type: 'select',
      inputId: 'contract-status',
      labelKey: 'Status',
      allLabelKey: 'All statuses',
      options: CONTRACT_STATUSES.map((value) => ({ value, labelKey: contractStatusLabel(value) })),
    },
    {
      key: 'signed',
      type: 'date-range',
      inputId: 'contract-signed',
      labelKey: 'Signing date',
      allowPartial: true,
    },
  ];
  protected readonly rows = signal<OutputContractSummaryResponse[]>([]);
  protected readonly metadata = signal<PaginationMetadata | null>(null);
  protected readonly loading = signal(false);
  protected readonly loadFailed = signal(false);
  protected readonly error = signal<FeatureError | null>(null);
  protected readonly createModalOpen = signal(false);
  private readonly createComp = viewChild(ContractCreate);
  protected readonly detailUrl = outputContractUrl;
  protected readonly statusLabel = contractStatusLabel;
  protected readonly statusSeverity = contractStatusSeverity;

  /** Reports whether the open output contract form would lose a draft or an in-flight save. */
  hasUnsavedChanges(): boolean {
    return this.createComp()?.hasUnsavedChanges() ?? false;
  }

  /** Delegates guarded navigation to the open output contract form. */
  confirmDiscardChanges(): Promise<boolean> {
    return this.createComp()?.confirmDiscardChanges() ?? Promise.resolve(true);
  }

  /** Prompts for discard confirmation when dirty, then closes the Create Contract modal. */
  protected async requestCloseCreateModal(): Promise<void> {
    const comp = this.createComp();
    if (comp && comp.hasUnsavedChanges() && !(await comp.confirmDiscardChanges())) {
      return;
    }
    this.createModalOpen.set(false);
  }

  /**
   * Confirms the new contract and opens it, because its supply request comes next.
   * @param id - Created contract UUID.
   * @returns {Promise<void>} Completion of navigation.
   */
  protected async onContractCreated(id: string): Promise<void> {
    this.createModalOpen.set(false);
    this.toast.show({ key: 'Contract created.', severity: 'success', owns: () => true });
    await this.router.navigateByUrl(outputContractUrl(id));
  }

  constructor() {
    this.route.queryParamMap.pipe(takeUntilDestroyed()).subscribe((params) => {
      const query = readContractListQuery(params);
      this.query.set(query);
      if (query) {
        void this.load();
        return;
      }
      this.sequence++;
      this.rows.set([]);
      this.metadata.set(null);
      this.loading.set(false);
      this.loadFailed.set(true);
      this.error.set({
        key: 'Invalid list filters. Reset the filters and try again.',
        fields: {},
        conflict: false,
      });
    });
  }

  /**
   * Loads the current page of contracts and ignores superseded responses.
   * @returns {Promise<void>} Completion of the list request.
   */
  protected async load(): Promise<void> {
    const query = this.query();
    if (!query) return;
    const ticket = ++this.sequence;
    this.loading.set(true);
    this.loadFailed.set(false);
    this.error.set(null);
    try {
      const result = await this.service.listContracts({
        pageNumber: query.page,
        pageSize: query.pageSize,
        ...contractListFilters(query),
      });
      if (this.destroy.destroyed || ticket !== this.sequence) return;
      this.rows.set(result.items);
      this.metadata.set(result.metadata);
    } catch (error: unknown) {
      if (!this.destroy.destroyed && ticket === this.sequence) {
        this.loadFailed.set(true);
        this.error.set(featureError(error));
      }
    } finally {
      if (!this.destroy.destroyed && ticket === this.sequence) this.loading.set(false);
    }
  }

  /**
   * Converts a zero-based page event into canonical URL query parameters.
   * @param event - Selected page and page size.
   * @returns {Promise<void>} Completion of navigation.
   */
  protected async paginate(event: PageChangeEvent): Promise<void> {
    if (
      !isValidPageSize(event.pageSize) ||
      !Number.isSafeInteger(event.pageIndex) ||
      event.pageIndex < 0
    )
      return;
    const page = event.pageSize === this.pageSize() ? event.pageIndex + 1 : 1;
    if ((page - 1) * event.pageSize > 2147483647) return;
    await this.router.navigate([], {
      relativeTo: this.route,
      queryParamsHandling: 'merge',
      preserveFragment: true,
      queryParams: { PageNumber: page, PageSize: event.pageSize },
    });
  }

  /**
   * Applies the filters from the first page; the address keeps them, so going back finds the same list.
   * @param payload - Validated filter values.
   * @returns {Promise<void>} Completion of navigation or reload.
   */
  protected async filter({ values }: FilterApplyPayload): Promise<void> {
    const { searchTerm, signed } = values;
    /**
     * Reads one end of the signing period.
     * @param index - 0 for the start, 1 for the end.
     * @returns {string | null} Calendar date, or null when left open.
     */
    const bound = (index: 0 | 1): string | null => {
      const day = Array.isArray(signed) ? signed[index] : null;
      return typeof day === 'string' ? day : null;
    };
    const filters = contractListFilters({
      page: 1,
      pageSize: this.pageSize(),
      searchTerm: typeof searchTerm === 'string' ? searchTerm.trim() : '',
      status: contractStatus(values['status']),
      signedFrom: bound(0),
      signedTo: bound(1),
    });
    const current = this.query();
    if (
      current?.page === 1 &&
      JSON.stringify(filters) === JSON.stringify(contractListFilters(current))
    )
      return this.load();
    await this.showFilters(filters);
  }

  /**
   * Clears every filter.
   * @returns {Promise<void>} Completion of navigation.
   */
  protected resetFilters(): Promise<void> {
    return this.showFilters({});
  }

  /**
   * Retries a failed load, or resets a wrongly written address to the defaults.
   * @returns {Promise<void>} Completion of the reload or navigation.
   */
  protected retry(): Promise<void> {
    return this.query() ? this.load() : this.showFilters({}, { PageSize: null });
  }

  /**
   * Puts the filters in the address and returns to the first page.
   * @param filters - Filters that are set.
   * @param extra - Other parameters to change.
   * @returns {Promise<void>} Completion of navigation.
   */
  private async showFilters(
    filters: ReturnType<typeof contractListFilters>,
    extra: Params = {},
  ): Promise<void> {
    await this.router.navigate([], {
      relativeTo: this.route,
      queryParamsHandling: 'merge',
      preserveFragment: true,
      queryParams: {
        PageNumber: null,
        SearchTerm: filters.searchTerm ?? null,
        Status: filters.status ?? null,
        SignedFrom: filters.signedFrom ?? null,
        SignedTo: filters.signedTo ?? null,
        ...extra,
      },
    });
  }
}
