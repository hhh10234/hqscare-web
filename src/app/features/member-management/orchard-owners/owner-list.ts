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
import { OrchardOwnerResponse as OrchardOwnerDto, PaginationMetadata } from '@api/models';
import { HasUnsavedChanges } from '@core/routing/dirty-navigation.guard';
import { ROUTE_LINKS } from '@core/routing/constants/routes.constants';
import { isRecordId, orchardOwnerUrl, orchardUrl } from '@core/routing/utils/route-url.util';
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
import { Button } from 'primeng/button';
import { Dialog } from 'primeng/dialog';
import { Message } from 'primeng/message';
import { Tag } from 'primeng/tag';
import { Tooltip } from 'primeng/tooltip';
import { OwnerCreate } from './components/owner-create/owner-create';
import { OwnerDetail } from './detail/owner-detail';
import { OrchardOwnersService } from './services/orchard-owners.service';
import { initials, ownerStatusLabel, ownerStatusSeverity } from './utils/owner-form.util';

@Component({
  selector: 'app-owner-list',
  imports: [
    TranslatePipe,
    RouterLink,
    AppTableComponent,
    AppTableTextComponent,
    AppTableCellDirective,
    AppPaginationComponent,
    Button,
    Dialog,
    ModalFocus,
    Message,
    Tag,
    Tooltip,
    OwnerCreate,
    OwnerDetail,
  ],
  templateUrl: './owner-list.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OwnerList implements HasUnsavedChanges {
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly service = inject(OrchardOwnersService);
  private readonly destroy = inject(DestroyRef);
  private sequence = 0;
  private page = 1;
  private invalidQuery = false;
  private createRequested = false;
  private createTrigger: HTMLElement | null = null;
  protected readonly registry = ROUTE_LINKS;
  protected readonly pageSize = signal<PageSize>(25);
  protected readonly rows = signal<OrchardOwnerDto[]>([]);
  protected readonly metadata = signal<PaginationMetadata | null>(null);
  protected readonly loading = signal(false);
  protected readonly loadFailed = signal(false);
  protected readonly error = signal<FeatureError | null>(null);
  protected readonly createModalOpen = signal(false);
  protected readonly createdNotice = signal(false);
  protected readonly detailOwnerId = signal<string | null>(null);
  protected readonly createComp = viewChild(OwnerCreate);
  private readonly detailComp = viewChild(OwnerDetail);
  protected readonly detailUrl = orchardOwnerUrl;
  protected readonly orchardDetailUrl = orchardUrl;
  protected readonly severity = ownerStatusSeverity;
  protected readonly statusLabel = ownerStatusLabel;
  protected readonly initials = initials;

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
      const createRequested = query.get('create') === '1';
      if (createRequested && !this.createRequested) this.createModalOpen.set(true);
      this.createRequested = createRequested;
      void this.load();
    });
  }

  /**
   * Loads the current page and ignores superseded responses.
   * @returns {Promise<void>} Completion of the list request.
   */
  protected async load(): Promise<void> {
    const ticket = ++this.sequence;
    this.loading.set(true);
    this.loadFailed.set(false);
    this.error.set(null);
    try {
      const result = await this.service.list({ PageNumber: this.page, PageSize: this.pageSize() });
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

  /** Reports whether the open owner account creation form would lose a draft or an in-flight save. */
  hasUnsavedChanges(): boolean {
    return this.createComp()?.hasUnsavedChanges() ?? false;
  }

  /** Delegates guarded navigation to the open owner account creation form. */
  confirmDiscardChanges(): Promise<boolean> {
    return this.createComp()?.confirmDiscardChanges() ?? Promise.resolve(true);
  }

  /**
   * Opens owner account creation and records the trigger for focus restoration.
   * @param event - Native activation of the create button.
   */
  protected openCreateModal(event: MouseEvent): void {
    this.createTrigger = event.currentTarget instanceof HTMLElement ? event.currentTarget : null;
    this.createdNotice.set(false);
    this.createModalOpen.set(true);
  }

  /** Confirms closing the owner account draft and blocks dismissal during creation. */
  protected async requestCloseCreateModal(): Promise<void> {
    const form = this.createComp();
    if (form?.discardOpen()) return;
    if (form?.hasUnsavedChanges() && !(await form.confirmDiscardChanges())) return;
    this.createModalOpen.set(false);
  }

  /** Returns focus to the account creation trigger after the dialog closes. */
  protected restoreCreateFocus(): void {
    if (this.createTrigger?.isConnected) this.createTrigger.focus();
    this.createTrigger = null;
  }

  /** Shows account creation success and refreshes the current page. */
  protected onOwnerCreated(): void {
    this.createModalOpen.set(false);
    this.createdNotice.set(true);
    void this.load();
  }

  /** Opens the owner management detail modal for a validated owner UUID. */
  protected openDetailModal(id: string | null | undefined): void {
    if (id && isRecordId(id)) {
      this.detailOwnerId.set(id);
    }
  }

  /** Prompts for discard confirmation if dirty, then closes the owner detail modal. */
  protected async requestCloseDetailModal(): Promise<void> {
    const comp = this.detailComp();
    if (comp && comp.hasUnsavedChanges() && !(await comp.confirmDiscardChanges())) {
      return;
    }
    this.detailOwnerId.set(null);
  }

  /** Reloads the owner accounts list when owner details or access change inside the modal. */
  protected onOwnerUpdated(): void {
    void this.load();
  }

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
