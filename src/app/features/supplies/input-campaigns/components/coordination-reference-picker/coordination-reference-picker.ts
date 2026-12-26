import { AppFilterComponent } from '@shared/components/app-filter/app-filter';
import { FilterApplyPayload, FilterField } from '@shared/components/app-filter/models/filter.model';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  OnInit,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { InputProductResponse as InputProductDto } from '@api/models/input-product-response';
import {
  campaignPurchaseLinks,
  campaignUnit,
} from '@app/features/supplies/input-campaigns/utils/campaign-form.util';
import { PaginationMetadata } from '@api/models/pagination-metadata';
import { TranslatePipe } from '@ngx-translate/core';
import { ModalFocus } from '@shared/directives/modal-focus/modal-focus';
import { Dialog } from 'primeng/dialog';
import { Button } from 'primeng/button';
import { Message } from 'primeng/message';
import { AppPaginationComponent } from '@shared/components/app-pagination/app-pagination';
import {
  PageChangeEvent,
  PageSize,
} from '@shared/components/app-pagination/models/pagination.model';
import { InputProductsService } from '@app/features/supplies/input-campaigns/services/input-products.service';
import { CoordinationReferencesService } from '@app/features/supplies/input-campaigns/services/coordination-references.service';
import {
  CampaignUnit,
  CoordinationFailure,
  ReferenceSelection,
} from '@app/features/supplies/input-campaigns/models/coordination-ui.model';
import { coordinationFailure } from '@app/features/supplies/input-campaigns/utils/coordination-error.util';

@Component({
  selector: 'app-coordination-reference-picker',
  imports: [
    TranslatePipe,
    Dialog,
    ModalFocus,
    Button,
    Message,
    AppFilterComponent,
    AppPaginationComponent,
  ],
  templateUrl: './coordination-reference-picker.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CoordinationReferencePicker implements OnInit {
  readonly kind = input.required<'product' | 'unit'>();
  readonly owner = input.required<() => boolean>();
  readonly product = input<InputProductDto | null>(null);
  readonly excludedProducts = input<ReadonlySet<string>>(new Set<string>());
  readonly selected = output<ReferenceSelection>();
  readonly closed = output<void>();
  private readonly products = inject(InputProductsService);
  private readonly references = inject(CoordinationReferencesService);
  private readonly destroyRef = inject(DestroyRef);
  private destroyed = false;
  private generation = 0;
  protected readonly filterFields: readonly FilterField[] = [
    {
      key: 'searchTerm',
      type: 'text',
      inputId: 'reference-search',
      labelKey: 'Search by name',
      maxLength: 100,
    },
  ];
  protected readonly applied = signal('');
  protected readonly page = signal(1);
  protected readonly size = signal<PageSize>(25);
  protected readonly loading = signal(false);
  protected readonly failure = signal<CoordinationFailure | null>(null);
  protected readonly metadata = signal<PaginationMetadata | null>(null);
  protected readonly productsPage = signal<readonly InputProductDto[]>([]);
  protected readonly unitsPage = signal<readonly CampaignUnit[]>([]);
  private readonly purchaseLinks = computed(() => campaignPurchaseLinks(this.product()));
  constructor() {
    this.destroyRef.onDestroy(() => {
      this.destroyed = true;
      ++this.generation;
    });
  }
  ngOnInit(): void {
    void this.load();
  }
  /** @returns {boolean} Whether the picker remains mounted for its caller. */
  private owns(): boolean {
    return !this.destroyed && this.owner()();
  }
  /** @returns {Promise<void>} Resolves after loading an active reference page. */
  protected async load(): Promise<void> {
    if (!this.owns()) return;
    const generation = ++this.generation;
    /** @returns {boolean} Whether this request still owns its mounted record and session. */
    const owns = () => this.owns() && generation === this.generation;
    this.loading.set(true);
    this.failure.set(null);
    this.metadata.set(null);
    this.productsPage.set([]);
    this.unitsPage.set([]);
    const params = {
      PageNumber: this.page(),
      PageSize: this.size(),
      ...(this.applied() ? { SearchTerm: this.applied() } : {}),
      Status: 'Active',
    } satisfies Parameters<InputProductsService['list']>[0];
    try {
      if (this.kind() === 'product') {
        const result = await this.products.list(params, owns);
        if (!owns()) return;
        this.productsPage.set(result.items);
        this.metadata.set(result.metadata);
      } else {
        const links = this.purchaseLinks();
        if (links !== null) {
          const term = this.applied().normalize('NFC').toLocaleLowerCase('vi');
          const matches = links.filter((link) =>
            link.unitName.normalize('NFC').toLocaleLowerCase('vi').includes(term),
          );
          const pageSize = this.size();
          const totalCount = matches.length;
          const totalPages = Math.ceil(totalCount / pageSize);
          const pageNumber = Math.min(this.page(), Math.max(1, totalPages));
          const start = (pageNumber - 1) * pageSize;
          this.page.set(pageNumber);
          this.unitsPage.set(matches.slice(start, start + pageSize).map(campaignUnit));
          this.metadata.set({
            pageNumber,
            pageSize,
            totalCount,
            totalPages,
            hasNextPage: pageNumber < totalPages,
            hasPreviousPage: pageNumber > 1,
          });
          return;
        }
        const result = await this.references.units(params, owns);
        if (!owns()) return;
        this.unitsPage.set(result.items);
        this.metadata.set(result.metadata);
      }
    } catch (error: unknown) {
      if (owns()) this.failure.set(coordinationFailure(error));
    } finally {
      if (owns()) this.loading.set(false);
    }
  }
  /**
   * Applies the submitted name to the first page of the picker.
   * @param payload - Shared filter apply event.
   * @returns {Promise<void>} Completion of the current reference lookup.
   */
  protected async filter({ values }: FilterApplyPayload): Promise<void> {
    const searchTerm = values['searchTerm'];
    if (typeof searchTerm === 'string' && searchTerm.length > 100) return;
    this.applied.set(typeof searchTerm === 'string' ? searchTerm.trim() : '');
    this.page.set(1);
    await this.load();
  }
  /**
   * Loads the requested page after filtering the eligible references.
   * @param event - Shared paginator event.
   * @returns {Promise<void>} Resolves after fetching valid pagination.
   */
  protected async paginate(event: PageChangeEvent): Promise<void> {
    if (
      (event.pageSize !== 12 && event.pageSize !== 25 && event.pageSize !== 50) ||
      !Number.isSafeInteger(event.pageIndex) ||
      event.pageIndex < 0 ||
      event.pageIndex * event.pageSize > 2147483647
    )
      return;
    this.page.set(event.pageSize === this.size() ? event.pageIndex + 1 : 1);
    this.size.set(event.pageSize);
    await this.load();
  }
  /**
   * Selects only an active product from the visible result page.
   * @param product - Current reference record.
   */
  protected chooseProduct(product: InputProductDto): void {
    if (
      this.owns() &&
      product.status === 'Active' &&
      !this.excludedProducts().has(product.id.toLowerCase()) &&
      this.productsPage().includes(product)
    )
      this.selected.emit({ kind: 'product', value: product });
  }
  /**
   * Selects only an active unit from the visible result page.
   * @param unit - Current reference record.
   */
  protected chooseUnit(unit: CampaignUnit): void {
    if (this.owns() && unit.status === 'Active' && this.unitsPage().includes(unit))
      this.selected.emit({ kind: 'unit', value: unit });
  }
  /** Invalidates pending requests before notifying the caller that the picker closed. */
  protected close(): void {
    ++this.generation;
    this.destroyed = true;
    this.closed.emit();
  }
}
