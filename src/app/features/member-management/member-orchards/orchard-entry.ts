import { AppFilterComponent } from '@shared/components/app-filter/app-filter';
import {
  FilterApplyPayload,
  FilterChangePayload,
  FilterField,
  FilterValues,
} from '@shared/components/app-filter/models/filter.model';
import { readSingleListParam } from '@core/routing/utils/list-route-query';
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
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import {
  MemberOrchardDetailResponse as MemberOrchardDetailDto,
  PaginationMetadata,
} from '@api/models';
import { MemberOrchardsGetPaged$Params } from '@api/fn/member-orchards/member-orchards-get-paged';
import { HasUnsavedChanges } from '@core/routing/dirty-navigation.guard';
import { ROUTE_LINKS } from '@core/routing/constants/routes.constants';
import { isRecordId, orchardUrl } from '@core/routing/utils/route-url.util';
import { FeatureError, featureError } from '@core/http/utils/form-error.util';
import { AppTableComponent } from '@shared/components/app-table/app-table';
import { AppTableTextComponent } from '@shared/components/app-table/app-table-text';
import { AppTableCellDirective } from '@shared/components/app-table/directives/table-cell.directive';
import { AppPaginationComponent } from '@shared/components/app-pagination/app-pagination';
import {
  PageSize,
  PageChangeEvent,
} from '@shared/components/app-pagination/models/pagination.model';
import { isValidPageSize } from '@shared/components/app-pagination/utils/pagination.util';
import { ModalFocus } from '@shared/directives/modal-focus/modal-focus';
import { Button } from 'primeng/button';
import { Dialog } from 'primeng/dialog';
import { InputText } from 'primeng/inputtext';
import { Message } from 'primeng/message';
import { Tag } from 'primeng/tag';
import { Tooltip } from 'primeng/tooltip';
import { OrchardDetail } from './detail/orchard-detail';
import { OrchardRegister } from './components/orchard-register/orchard-register';
import { MemberOrchardsService } from './services/member-orchards.service';

@Component({
  selector: 'app-orchard-entry',
  imports: [
    Tooltip,
    TranslatePipe,
    RouterLink,
    ReactiveFormsModule,
    AppFilterComponent,
    AppTableComponent,
    AppTableTextComponent,
    AppTableCellDirective,
    AppPaginationComponent,
    Button,
    Dialog,
    ModalFocus,
    InputText,
    Message,
    Tag,
    OrchardRegister,
    OrchardDetail,
  ],
  templateUrl: './orchard-entry.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OrchardEntry implements HasUnsavedChanges {
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly service = inject(MemberOrchardsService);
  private readonly destroy = inject(DestroyRef);
  private sequence = 0;
  private registerTrigger: HTMLElement | null = null;
  protected readonly registry = ROUTE_LINKS;
  protected readonly id = new FormControl('', { nonNullable: true });
  protected readonly invalidId = signal(false);
  protected readonly filterFields: readonly FilterField[] = [
    {
      key: 'searchTerm',
      type: 'text',
      inputId: 'orchard-search',
      labelKey: 'Search by name',
      placeholderKey: 'Type a name…',
      maxLength: 100,
    },
    {
      key: 'status',
      type: 'select',
      inputId: 'orchard-status',
      labelKey: 'Status',
      allLabelKey: 'All statuses',
      options: [
        { value: 'Active', labelKey: 'Active' },
        { value: 'Inactive', labelKey: 'Inactive' },
      ],
    },
  ];
  protected readonly filterInitialValues = signal<FilterValues>({});
  private draftStatus: 'Active' | 'Inactive' | null = null;
  protected readonly pageSize = signal<PageSize>(25);
  protected readonly rows = signal<MemberOrchardDetailDto[]>([]);
  protected readonly metadata = signal<PaginationMetadata | null>(null);
  protected readonly loading = signal(false);
  protected readonly loadFailed = signal(false);
  protected readonly error = signal<FeatureError | null>(null);
  private readonly params = signal<MemberOrchardsGetPaged$Params>({ PageNumber: 1, PageSize: 25 });
  protected readonly hasAppliedFilters = computed(
    () => !!(this.params().SearchTerm || this.params().Status),
  );
  private validQuery = true;
  protected readonly detailUrl = orchardUrl;
  protected readonly registerComp = viewChild(OrchardRegister);
  protected readonly registerModalOpen = signal(false);
  protected readonly detailOrchardId = signal<string | null>(null);
  private readonly detailComp = viewChild(OrchardDetail);

  /** Reports whether the open orchard registration form would lose a draft or an in-flight save. */
  hasUnsavedChanges(): boolean {
    return this.registerComp()?.hasUnsavedChanges() ?? false;
  }

  /** Delegates guarded navigation to the open orchard registration form. */
  confirmDiscardChanges(): Promise<boolean> {
    return this.registerComp()?.confirmDiscardChanges() ?? Promise.resolve(true);
  }

  /**
   * Opens registration and records the trigger for focus restoration.
   * @param event - Native activation of the registration button.
   */
  protected openRegisterModal(event: MouseEvent): void {
    this.registerTrigger = event.currentTarget instanceof HTMLElement ? event.currentTarget : null;
    this.registerModalOpen.set(true);
  }

  /** Confirms closing the registration draft if it owns the top dialog. */
  protected async requestCloseRegisterModal(): Promise<void> {
    const form = this.registerComp();
    if (form?.overlayActive()) return;
    if (form?.hasUnsavedChanges() && !(await form.confirmDiscardChanges())) return;
    this.registerModalOpen.set(false);
  }

  /** Returns focus to the registration trigger after the dialog closes. */
  protected restoreRegisterFocus(): void {
    if (this.registerTrigger?.isConnected) this.registerTrigger.focus();
    this.registerTrigger = null;
  }

  /** Closes the orchard registration modal and refreshes the orchard list. */
  protected onOrchardRegistered(): void {
    this.registerModalOpen.set(false);
    void this.load();
  }

  /** Opens the orchard detail modal for a validated orchard ID. */
  protected openDetailModal(id: string | null | undefined): void {
    if (id && isRecordId(id)) {
      this.detailOrchardId.set(id);
    }
  }

  /** Prompts for discard confirmation if dirty, then closes the orchard detail modal. */
  protected async requestCloseDetailModal(): Promise<void> {
    const comp = this.detailComp();
    if (comp && comp.hasUnsavedChanges() && !(await comp.confirmDiscardChanges())) {
      return;
    }
    this.detailOrchardId.set(null);
  }

  /** Reloads the orchard list when details or status change inside the modal. */
  protected onOrchardUpdated(): void {
    void this.load();
  }

  constructor() {
    this.route.queryParamMap.pipe(takeUntilDestroyed()).subscribe((query) => {
      const rawPage = readSingleListParam(query, 'PageNumber') ?? '1';
      const rawSize = readSingleListParam(query, 'PageSize') ?? '25';
      const page = /^[1-9]\d*$/.test(rawPage) ? Number(rawPage) : NaN;
      const size = /^(12|25|50)$/.test(rawSize) ? Number(rawSize) : NaN;
      const term = (query.get('SearchTerm') ?? '').trim();
      const status = query.get('Status') ?? '';
      this.validQuery =
        ['PageNumber', 'PageSize', 'SearchTerm', 'Status'].every(
          (key) => query.getAll(key).length <= 1,
        ) &&
        Number.isSafeInteger(page) &&
        page >= 1 &&
        isValidPageSize(size) &&
        (page - 1) * size <= 2147483647 &&
        term.length <= 100 &&
        (status === '' || status === 'Active' || status === 'Inactive');
      this.draftStatus = status === 'Active' || status === 'Inactive' ? status : null;
      this.filterInitialValues.set({ searchTerm: term, status: this.draftStatus });
      if (!this.validQuery || !isValidPageSize(size)) {
        this.sequence++;
        this.loading.set(false);
        this.rows.set([]);
        this.metadata.set(null);
        this.loadFailed.set(true);
        this.error.set({
          key: 'Invalid list filters. Reset the filters and try again.',
          fields: {},
          conflict: false,
        });
        return;
      }
      this.pageSize.set(size);
      this.params.set({
        PageNumber: page,
        PageSize: size,
        ...(term ? { SearchTerm: term } : {}),
        ...(status === 'Active' || status === 'Inactive' ? { Status: status } : {}),
      });
      void this.load();
    });
  }

  /**
   * Loads a single page and ignores responses from superseded filters or destroyed views.
   * @returns {Promise<void>} Completion of the current list request.
   */
  protected async load(): Promise<void> {
    if (!this.validQuery) return;
    const ticket = ++this.sequence;
    this.loading.set(true);
    this.loadFailed.set(false);
    this.error.set(null);
    try {
      const result = await this.service.list(this.params());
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
   * Applies the current name and status from page one.
   * @param payload - Current filter draft.
   * @returns {Promise<void>} Completion of navigation or a same-filter reload.
   */
  protected async filter({ values }: FilterApplyPayload): Promise<void> {
    const term = typeof values['searchTerm'] === 'string' ? values['searchTerm'].trim() : '';
    const status = values['status'];
    this.draftStatus = status === 'Active' || status === 'Inactive' ? status : null;
    if (term.length > 100) return;
    this.filterInitialValues.set({ searchTerm: term, status: this.draftStatus });
    await this.navigate({
      PageNumber: 1,
      PageSize: this.pageSize(),
      SearchTerm: term || undefined,
      Status: this.draftStatus ?? undefined,
    });
  }

  /**
   * Applies the current draft immediately when the status selection changes.
   * @param payload - Shared filter draft change.
   * @returns {Promise<void>} Completion of the status navigation.
   */
  protected async changeFilterStatus(payload: FilterChangePayload): Promise<void> {
    const value = payload.values['status'];
    const status = value === 'Active' || value === 'Inactive' ? value : null;
    if (!payload.dirty || status === this.draftStatus) return;
    await this.filter(payload);
  }

  /**
   * Resets invalid or active filters to the default list view.
   * @returns {Promise<void>} Completion of list navigation.
   */
  protected async reset(): Promise<void> {
    this.draftStatus = null;
    this.filterInitialValues.set({});
    await this.router.navigate([], {
      relativeTo: this.route,
      queryParamsHandling: 'merge',
      preserveFragment: true,
      queryParams: { PageNumber: null, PageSize: null, SearchTerm: null, Status: null },
    });
  }

  /**
   * Converts a shared zero-based page event to a bounded backend page query.
   * @param event - Selected page and supported page size.
   * @returns {Promise<void>} Completion of pagination navigation.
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
    await this.navigate({ ...this.params(), PageNumber: page, PageSize: event.pageSize });
  }

  /**
   * Updates canonical query parameters or refreshes when they have not changed.
   * @param params - Generated list query parameters.
   * @returns {Promise<void>} Completion of router navigation or reload.
   */
  private async navigate(params: MemberOrchardsGetPaged$Params): Promise<void> {
    if (this.validQuery && JSON.stringify(params) === JSON.stringify(this.params())) {
      await this.load();
      return;
    }
    await this.router.navigate([], {
      relativeTo: this.route,
      queryParamsHandling: 'merge',
      preserveFragment: true,
      queryParams: {
        ...params,
        SearchTerm: params.SearchTerm ?? null,
        Status: params.Status ?? null,
      },
    });
  }

  /**
   * Opens a validated orchard ID while preserving the current list query.
   * @returns {Promise<void>} Completion of internal navigation when the ID is valid.
   */
  protected async open(): Promise<void> {
    const id = this.id.value.trim();
    this.invalidId.set(!isRecordId(id));
    if (isRecordId(id)) {
      this.detailOrchardId.set(id);
    }
  }
}
