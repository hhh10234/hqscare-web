import { AppFilterComponent } from '@shared/components/app-filter/app-filter';
import { DecimalPipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { InputProductResponse as InputProductDto } from '@api/models/input-product-response';
import { MasterDataStatus } from '@api/models/master-data-status';
import { PaginationMetadata } from '@api/models/pagination-metadata';
import { AuthService } from '@core/auth/auth.service';
import { LanguageService } from '@core/i18n/language.service';
import { isRecordId } from '@core/routing/utils/route-url.util';
import { TranslatePipe } from '@ngx-translate/core';
import { AppTableComponent } from '@shared/components/app-table/app-table';
import { AppTableTextComponent } from '@shared/components/app-table/app-table-text';
import { AppTableCellDirective } from '@shared/components/app-table/directives/table-cell.directive';
import { AppPaginationComponent } from '@shared/components/app-pagination/app-pagination';
import { PageChangeEvent } from '@shared/components/app-pagination/models/pagination.model';
import { ModalFocus } from '@shared/directives/modal-focus/modal-focus';
import { Button } from 'primeng/button';
import { Dialog } from 'primeng/dialog';
import { InputText } from 'primeng/inputtext';
import { Message } from 'primeng/message';
import { Select } from 'primeng/select';
import { Tag } from 'primeng/tag';
import { Tooltip } from 'primeng/tooltip';
import { InputProductsService } from '@app/features/supplies/input-campaigns/services/input-products.service';
import {
  inputProductFailure,
  ProductFailure,
} from '@app/features/supplies/input-campaigns/utils/input-product-error.util';
import {
  defaultProductQuery,
  ProductListState,
  productRequest,
  productUrlQuery,
  readProductQuery,
  validProductQuery,
} from '@app/features/supplies/input-campaigns/utils/input-product-query.util';

@Component({
  selector: 'app-input-products',
  imports: [
    Tooltip,
    DecimalPipe,
    ReactiveFormsModule,
    TranslatePipe,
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
    Select,
    Tag,
  ],
  templateUrl: './input-products.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class InputProducts {
  private readonly service = inject(InputProductsService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly auth = inject(AuthService);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly language = inject(LanguageService);
  private readonly epoch = this.auth.sessionEpoch();
  private readonly role = this.auth.role();
  private destroyed = false;
  private listGeneration = 0;
  private detailGeneration = 0;

  protected readonly sessionValid = computed(
    () =>
      this.auth.sessionState() === 'authenticated' &&
      this.auth.sessionEpoch() === this.epoch &&
      this.auth.role() === this.role,
  );
  protected readonly form = new FormGroup({
    searchTerm: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(100)] }),
    category: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(50)] }),
    status: new FormControl<MasterDataStatus | ''>('', { nonNullable: true }),
  });
  protected readonly query = signal<ProductListState>(defaultProductQuery());
  protected readonly invalidQuery = signal(false);
  protected readonly rows = signal<readonly InputProductDto[]>([]);
  protected readonly metadata = signal<PaginationMetadata | null>(null);
  protected readonly loading = signal(false);
  protected readonly loadFailed = signal(false);
  protected readonly failure = signal<ProductFailure | null>(null);
  protected readonly serverFields = signal<Readonly<Record<string, string>>>({});
  protected readonly hasFilters = computed(
    () => !!(this.query().searchTerm || this.query().category || this.query().status),
  );
  protected readonly dialogVisible = signal(false);
  protected readonly selectedId = signal<string | null>(null);
  protected readonly detail = signal<InputProductDto | null>(null);
  protected readonly detailLoading = signal(false);
  protected readonly detailFailure = signal<ProductFailure | null>(null);

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.destroyed = true;
      ++this.listGeneration;
      ++this.detailGeneration;
    });
    this.form.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.serverFields.set({}));
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      ++this.listGeneration;
      const query = readProductQuery(params);
      this.invalidQuery.set(query === null);
      this.rows.set([]);
      this.metadata.set(null);
      this.failure.set(null);
      this.serverFields.set({});
      this.loading.set(false);
      this.loadFailed.set(false);
      if (!query) return;
      this.query.set(query);
      this.form.setValue(
        { searchTerm: query.searchTerm, category: query.category, status: query.status },
        { emitEvent: false },
      );
      void this.load();
    });
  }

  /**
   * Checks whether a request still belongs to the mounted session.
   * @returns {boolean} Whether asynchronous results may update this page.
   */
  private ownsSession(): boolean {
    return !this.destroyed && this.sessionValid();
  }

  /**
   * Loads the applied server page while discarding obsolete responses.
   * @returns {Promise<void>} Resolves when the current request settles or is discarded.
   */
  protected async load(): Promise<void> {
    if (!this.ownsSession() || this.invalidQuery()) return;
    const generation = ++this.listGeneration;
    this.loading.set(true);
    this.loadFailed.set(false);
    this.failure.set(null);
    this.serverFields.set({});
    this.rows.set([]);
    this.metadata.set(null);
    try {
      const result = await this.service.list(productRequest(this.query()));
      if (!this.ownsSession() || generation !== this.listGeneration) return;
      this.rows.set(result.items);
      this.metadata.set(result.metadata);
    } catch (error: unknown) {
      if (!this.ownsSession() || generation !== this.listGeneration) return;
      const failure = inputProductFailure(error);
      if (!failure) return;
      this.loadFailed.set(true);
      this.failure.set(failure);
      this.serverFields.set(failure.fields);
    } finally {
      if (this.ownsSession() && generation === this.listGeneration) this.loading.set(false);
    }
  }

  /**
   * Applies validated filters to the URL, or explicitly reloads an unchanged query.
   * @param state - Next validated filter state.
   * @returns {Promise<void>} Resolves after navigation or an explicit reload.
   */
  private async navigateQuery(state: ProductListState): Promise<void> {
    if (!this.ownsSession() || !validProductQuery(state)) return;
    const current = this.query();
    if (
      !this.invalidQuery() &&
      JSON.stringify(productRequest(current)) === JSON.stringify(productRequest(state))
    ) {
      await this.load();
      return;
    }
    await this.router.navigate([], {
      relativeTo: this.route,
      queryParamsHandling: 'merge',
      preserveFragment: true,
      queryParams: {
        ...productUrlQuery(state),
        SearchTerm: state.searchTerm || null,
        Category: state.category || null,
        Status: state.status || null,
      },
    });
  }

  /**
   * Trims draft filters and resets the applied page before searching.
   * @returns {Promise<void>} Resolves after applying the search or rejecting invalid input.
   */
  protected async filter(): Promise<void> {
    const values = this.form.getRawValue();
    this.form.patchValue({
      searchTerm: values.searchTerm.trim(),
      category: values.category.trim(),
    });
    this.form.markAllAsTouched();
    if (this.form.invalid) return;
    const state = { ...this.query(), ...this.form.getRawValue(), pageNumber: 1 };
    await this.navigateQuery(state);
  }

  /**
   * Clears applied criteria and restores the first page.
   * @returns {Promise<void>} Resolves after navigation or a reload of the defaults.
   */
  protected async reset(): Promise<void> {
    this.form.reset({ searchTerm: '', category: '', status: '' });
    await this.navigateQuery(defaultProductQuery());
  }

  /**
   * Converts shared zero-based pagination into validated server page parameters.
   * @param event - Shared pagination event.
   * @returns {Promise<void>} Resolves after applying a valid page transition.
   */
  protected async paginate(event: PageChangeEvent): Promise<void> {
    if (event.pageSize !== 12 && event.pageSize !== 25 && event.pageSize !== 50) return;
    const state: ProductListState = {
      ...this.query(),
      pageSize: event.pageSize,
      pageNumber: event.pageSize === this.query().pageSize ? event.pageIndex + 1 : 1,
    };
    if (!Number.isSafeInteger(event.pageIndex) || event.pageIndex < 0 || !validProductQuery(state))
      return;
    await this.navigateQuery(state);
  }

  /**
   * Resolves local and server field failures without displaying backend messages.
   * @param field - Editable filter control name.
   * @returns {string | null} English translation key for the field, if any.
   */
  protected fieldError(field: 'searchTerm' | 'category' | 'status'): string | null {
    const control = this.form.controls[field];
    if (control.hasError('maxlength') && (control.dirty || control.touched))
      return 'This value is too long.';
    return this.serverFields()[field] ?? null;
  }

  /**
   * Opens fresh details and rejects malformed IDs before dispatching HTTP.
   * @param id - Selected product identifier.
   * @returns {Promise<void>} Resolves when details load or fail.
   */
  protected async openDetail(id: string): Promise<void> {
    if (!this.ownsSession()) return;
    const generation = ++this.detailGeneration;
    this.selectedId.set(id);
    this.dialogVisible.set(true);
    this.detail.set(null);
    this.detailFailure.set(null);
    this.detailLoading.set(false);
    if (!isRecordId(id)) {
      this.detailFailure.set({ key: 'Enter a valid record ID.', fields: {}, notFound: false });
      return;
    }
    this.detailLoading.set(true);
    try {
      const result = await this.service.detail(id);
      if (!this.ownsSession() || generation !== this.detailGeneration || !this.dialogVisible())
        return;
      this.detail.set(result);
    } catch (error: unknown) {
      if (!this.ownsSession() || generation !== this.detailGeneration || !this.dialogVisible())
        return;
      this.detailFailure.set(inputProductFailure(error));
    } finally {
      if (this.ownsSession() && generation === this.detailGeneration) this.detailLoading.set(false);
    }
  }

  /**
   * Retries only the currently selected read request.
   * @returns {Promise<void>} Resolves when the detail request finishes.
   */
  protected async retryDetail(): Promise<void> {
    const id = this.selectedId();
    if (id) await this.openDetail(id);
  }

  /**
   * Invalidates pending detail work when the user closes the dialog.
   */
  protected closeDetail(): void {
    ++this.detailGeneration;
    this.dialogVisible.set(false);
    this.selectedId.set(null);
    this.detail.set(null);
    this.detailFailure.set(null);
    this.detailLoading.set(false);
  }
}
