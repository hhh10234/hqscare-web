import { readSingleListParam } from '@core/routing/utils/list-route-query';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import {
  CooperativeIndicatorItemResponse as CooperativeIndicatorItemDto,
  PaginationMetadata,
} from '@api/models';
import { HasUnsavedChanges } from '@core/routing/dirty-navigation.guard';
import { ROUTE_LINKS } from '@core/routing/constants/routes.constants';
import { outputContractUrl } from '@core/routing/utils/route-url.util';
import { FeatureError, featureError } from '@core/http/utils/form-error.util';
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

@Component({
  selector: 'app-contract-list',
  imports: [
    ButtonIcon,
    Tooltip,
    TranslatePipe,
    RouterLink,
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
  private sequence = 0;
  private page = 1;
  private invalidQuery = false;
  protected readonly registry = ROUTE_LINKS;
  protected readonly pageSize = signal<PageSize>(25);
  protected readonly rows = signal<CooperativeIndicatorItemDto[]>([]);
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

  /** Closes the Create Contract modal and reloads the contracts directory. */
  protected onContractCreated(): void {
    this.createModalOpen.set(false);
    void this.load();
  }

  constructor() {
    this.route.queryParamMap.pipe(takeUntilDestroyed()).subscribe((query) => {
      const rawPage = readSingleListParam(query, 'PageNumber') ?? '1';
      const rawSize = readSingleListParam(query, 'PageSize') ?? '25';
      const page = /^[1-9]\d*$/.test(rawPage) ? Number(rawPage) : NaN;
      const size = /^(12|25|50)$/.test(rawSize) ? Number(rawSize) : NaN;
      if (
        ['PageNumber', 'PageSize'].some((key) => query.getAll(key).length > 1) ||
        !Number.isSafeInteger(page) ||
        page < 1 ||
        !isValidPageSize(size) ||
        (page - 1) * size > 2147483647
      ) {
        this.invalidQuery = true;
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
        return;
      }
      this.invalidQuery = false;
      this.page = page;
      this.pageSize.set(size);
      void this.load();
    });
  }

  /**
   * Loads the current page of contracts and ignores superseded responses.
   * @returns {Promise<void>} Completion of the list request.
   */
  protected async load(): Promise<void> {
    const ticket = ++this.sequence;
    this.loading.set(true);
    this.loadFailed.set(false);
    this.error.set(null);
    try {
      const result = await this.service.listContracts({
        pageNumber: this.page,
        pageSize: this.pageSize(),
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
   * Retries a failed load, or resets an invalid page query to the defaults.
   * @returns {Promise<void>} Completion of the reload or navigation.
   */
  protected async retry(): Promise<void> {
    if (this.invalidQuery) {
      await this.router.navigate([], {
        relativeTo: this.route,
        queryParamsHandling: 'merge',
        preserveFragment: true,
        queryParams: { PageNumber: null, PageSize: null },
      });
      return;
    }
    await this.load();
  }
}
