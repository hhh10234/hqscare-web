import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { MemberOrchardDetailDto, PaginationMetadata } from '@api/models';
import { MemberOrchardsGetPaged$Params } from '@api/fn/member-orchards/member-orchards-get-paged';
import { ROUTES_REGISTRY } from '@core/routing/constants/routes.constants';
import { isRecordId, orchardUrl } from '@core/routing/utils/route-url.util';
import { FeatureError, featureError } from '@core/http/utils/form-error.util';
import { AppTableComponent } from '@shared/components/app-table/app-table';
import { AppTableCellDirective } from '@shared/components/app-table/directives/table-cell.directive';
import { AppPaginationComponent } from '@shared/components/app-pagination/app-pagination';
import {
  PageSize,
  PageChangeEvent,
} from '@shared/components/app-pagination/models/pagination.model';
import { isValidPageSize } from '@shared/components/app-pagination/utils/pagination.util';
import { Button, ButtonDirective } from 'primeng/button';
import { InputText } from 'primeng/inputtext';
import { Message } from 'primeng/message';
import { Select } from 'primeng/select';
import { Tag } from 'primeng/tag';
import { MemberOrchardsService } from '../services/member-orchards.service';

@Component({
  selector: 'app-orchard-entry',
  imports: [
    TranslatePipe,
    RouterLink,
    ReactiveFormsModule,
    AppTableComponent,
    AppTableCellDirective,
    AppPaginationComponent,
    Button,
    ButtonDirective,
    InputText,
    Message,
    Select,
    Tag,
  ],
  templateUrl: './orchard-entry.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OrchardEntry {
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly service = inject(MemberOrchardsService);
  private readonly destroy = inject(DestroyRef);
  private sequence = 0;
  protected readonly registry = ROUTES_REGISTRY;
  protected readonly id = new FormControl('', { nonNullable: true });
  protected readonly invalidId = signal(false);
  protected readonly search = new FormControl('', {
    nonNullable: true,
    validators: Validators.maxLength(100),
  });
  protected readonly status = new FormControl('', { nonNullable: true });
  protected readonly pageSize = signal<PageSize>(25);
  protected readonly rows = signal<MemberOrchardDetailDto[]>([]);
  protected readonly metadata = signal<PaginationMetadata | null>(null);
  protected readonly loading = signal(false);
  protected readonly loadFailed = signal(false);
  protected readonly error = signal<FeatureError | null>(null);
  private readonly params = signal<MemberOrchardsGetPaged$Params>({ PageNumber: 1, PageSize: 25 });
  private validQuery = true;
  protected readonly detailUrl = orchardUrl;

  constructor() {
    this.route.queryParamMap.pipe(takeUntilDestroyed()).subscribe((query) => {
      const page = Number(query.get('PageNumber') ?? '1');
      const size = Number(query.get('PageSize') ?? '25');
      const term = (query.get('SearchTerm') ?? '').trim();
      const status = query.get('Status') ?? '';
      this.validQuery =
        Number.isSafeInteger(page) &&
        page >= 1 &&
        isValidPageSize(size) &&
        (page - 1) * size <= 2147483647 &&
        term.length <= 100 &&
        (status === '' || status === 'Active' || status === 'Inactive');
      this.search.setValue(term);
      this.status.setValue(status);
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
   * Applies trimmed search/status criteria from page one, retaining them in the URL.
   * @returns {Promise<void>} Completion of navigation or a same-filter reload.
   */
  protected async filter(): Promise<void> {
    this.search.setValue(this.search.value.trim());
    this.search.markAsTouched();
    if (this.search.invalid) return;
    const status = this.status.value;
    await this.navigate({
      PageNumber: 1,
      PageSize: this.pageSize(),
      ...(this.search.value.trim() ? { SearchTerm: this.search.value.trim() } : {}),
      ...(status === 'Active' || status === 'Inactive' ? { Status: status } : {}),
    });
  }

  /**
   * Resets invalid or active filters to the default list view.
   * @returns {Promise<void>} Completion of list navigation.
   */
  protected async reset(): Promise<void> {
    await this.navigate({ PageNumber: 1, PageSize: 25 });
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
    await this.router.navigate([], { relativeTo: this.route, queryParams: params });
  }

  /**
   * Opens a validated orchard ID while preserving the current list query.
   * @returns {Promise<void>} Completion of internal navigation when the ID is valid.
   */
  protected async open(): Promise<void> {
    const id = this.id.value.trim();
    this.invalidId.set(!isRecordId(id));
    if (isRecordId(id))
      await this.router.navigate([orchardUrl(id)], { queryParamsHandling: 'preserve' });
  }
}
