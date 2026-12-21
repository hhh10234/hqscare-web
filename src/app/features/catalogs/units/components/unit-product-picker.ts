import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  model,
  signal,
  untracked,
} from '@angular/core';
import { FormControl, FormsModule, ReactiveFormsModule } from '@angular/forms';
import { InputProductResponse, PaginatedListOfInputProductResponse } from '@api/models';
import { TranslatePipe } from '@ngx-translate/core';
import { Button } from 'primeng/button';
import { InputText } from 'primeng/inputtext';
import { Message } from 'primeng/message';
import { MultiSelect } from 'primeng/multiselect';
import { Select } from 'primeng/select';
import { UnitProductLookupService } from './unit-product-lookup.service';

export type UnitProductOption = Pick<InputProductResponse, 'id'> & {
  name: InputProductResponse['productName'];
  stockName?: string;
};

export type StockNameResolver = (product: InputProductResponse) => string | undefined;

@Component({
  selector: 'app-unit-product-picker',
  imports: [
    NgTemplateOutlet,
    FormsModule,
    ReactiveFormsModule,
    TranslatePipe,
    Button,
    InputText,
    Message,
    MultiSelect,
    Select,
  ],
  templateUrl: './unit-product-picker.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block min-w-0' },
})
export class UnitProductPicker {
  readonly inputId = input.required<string>();
  readonly mode = input<'multiple' | 'filter'>('multiple');
  readonly disabled = input(false);
  readonly embedded = input(false);
  readonly stockNameFor = input<StockNameResolver>();
  readonly selected = model<readonly UnitProductOption[]>([]);
  readonly filterProduct = model<UnitProductOption | null>(null);

  private readonly lookup = inject(UnitProductLookupService);
  private readonly query = signal({ term: '', page: 1 });
  private readonly result = signal<PaginatedListOfInputProductResponse | null>(null);
  protected readonly search = new FormControl('', { nonNullable: true });
  protected readonly loading = signal(false);
  protected readonly failed = signal(false);
  protected readonly metadata = computed(() => this.result()?.metadata);
  protected readonly options = computed(() => {
    const products = new Map<string, UnitProductOption>();
    for (const item of this.result()?.items ?? []) {
      if (this.mode() === 'filter' || item.status === 'Active') {
        const stockName = this.mode() === 'multiple' ? this.stockNameFor()?.(item) : undefined;
        products.set(item.id, {
          id: item.id,
          name: item.productName,
          ...(stockName ? { stockName } : {}),
        });
      }
    }
    return [...products.values()];
  });
  protected readonly pageIds = computed(() => {
    const ids = new Set(this.options().map((item) => item.id));
    return this.selected()
      .map((item) => item.id)
      .filter((id) => ids.has(id));
  });

  protected readonly pageNames = computed(() => {
    const ids = new Set(this.pageIds());
    return this.options()
      .filter((item) => ids.has(item.id))
      .map((item) => item.name)
      .join(', ');
  });

  constructor() {
    effect((cleanup) => {
      const { term, page } = this.query();
      const multiple = this.mode() === 'multiple';
      let current = true;
      cleanup(() => {
        current = false;
      });
      this.loading.set(true);
      this.failed.set(false);
      this.result.set(null);
      const request = untracked(() =>
        this.lookup.list({
          PageNumber: page,
          PageSize: 12,
          ...(term ? { SearchTerm: term } : {}),
          ...(multiple ? { Status: 'Active' } : {}),
        }),
      );
      void request.then(
        (result) => {
          if (current) {
            this.result.set(result);
            this.loading.set(false);
          }
        },
        () => {
          if (current) {
            this.failed.set(true);
            this.loading.set(false);
          }
        },
      );
    });
  }

  /** Restore the first unfiltered lookup page on a parent reset. */
  resetSearch(): void {
    this.search.reset();
    if (this.query().term || this.query().page !== 1 || this.failed())
      this.query.set({ term: '', page: 1 });
  }

  /**
   * Submit a trimmed search once, including keyboard submission inside a parent form.
   * @param event - Optional Enter key event.
   */
  protected submit(event?: Event): void {
    event?.preventDefault();
    event?.stopPropagation();
    if (this.disabled()) return;
    const term = this.search.value.trim();
    const query = this.query();
    if (term === query.term && query.page === 1 && !this.failed()) return;
    this.query.set({ term, page: 1 });
  }

  /**
   * Navigate within the committed search or retry the failed page.
   * @param offset - Relative page step, or zero for retry.
   */
  protected navigate(offset: -1 | 0 | 1): void {
    if (this.disabled() || this.loading()) return;
    const meta = this.metadata();
    if (offset === 0 && !this.failed()) return;
    if (offset === 1 && !meta?.hasNextPage) return;
    if (offset === -1 && !meta?.hasPreviousPage) return;
    this.query.update((query) => ({ ...query, page: query.page + offset }));
  }

  /**
   * Replace only visible selections so keyboard bulk selection preserves other pages.
   * @param value - IDs emitted by the current multiselect page.
   */
  protected chooseMany(value: unknown): void {
    if (this.disabled() || this.loading() || !Array.isArray(value)) return;
    const chosen = new Set<unknown>(value);
    const visible = new Set(this.options().map((item) => item.id));
    const kept = this.selected().filter((item) => !visible.has(item.id) || chosen.has(item.id));
    const existing = new Set(kept.map((item) => item.id));
    this.selected.set([
      ...kept,
      ...this.options().filter((item) => chosen.has(item.id) && !existing.has(item.id)),
    ]);
  }

  /**
   * Remove a saved selection even when it is no longer offered by the server.
   * @param id - Selected product identifier.
   */
  protected remove(id: string): void {
    if (!this.disabled()) this.selected.update((items) => items.filter((item) => item.id !== id));
  }

  /**
   * Resolve the filter against known options or explicitly clear it.
   * @param value - Selected product ID or null.
   */
  protected chooseOne(value: unknown): void {
    if (this.disabled()) return;
    if (value === null) {
      this.filterProduct.set(null);
      return;
    }
    const item = this.options().find((option) => option.id === value);
    if (item) this.filterProduct.set(item);
  }
}
