import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  model,
  signal,
} from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { PaginatedListOfUnitNameOptionResponse } from '@api/models/paginated-list-of-unit-name-option-response';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { ButtonDirective } from 'primeng/button';
import { InputText } from 'primeng/inputtext';
import { Message } from 'primeng/message';
import { Tooltip } from 'primeng/tooltip';
import { ProductUnitLookupService } from '../services/product-unit-lookup.service';
import {
  editProductUnits,
  hasProductUnit,
  inactiveUnitLocks,
  isPurchase,
  isStock,
  parseUnitFactor,
  ProductUnitDraft,
  UnitEdit,
  UnitRole,
  validProductUnits,
} from '../utils/input-product-unit.util';

const labels: Record<UnitRole, string> = {
  pending: 'Not Configured',
  stock: 'Stock',
  purchase: 'Purchase',
  both: 'Both',
};
let nextEditorId = 0;

@Component({
  selector: 'app-input-product-unit-editor',
  imports: [ReactiveFormsModule, TranslatePipe, ButtonDirective, InputText, Message, Tooltip],
  templateUrl: './input-product-unit-editor.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block w-full min-w-0 max-w-full' },
})
export class InputProductUnitEditor {
  readonly units = model<readonly ProductUnitDraft[]>([]);
  readonly readOnly = input(false);
  readonly saving = input(false);
  readonly showErrors = input(false);
  readonly valid = computed(() => validProductUnits(this.units()));

  private readonly lookup = inject(ProductUnitLookupService);
  private request = 0;
  private readonly touched = signal<ReadonlySet<string>>(new Set());
  private readonly language = inject(TranslateService).currentLang;
  private readonly formatter = computed(
    () =>
      new Intl.NumberFormat(this.language() ?? 'vi', {
        maximumFractionDigits: 4,
        useGrouping: false,
      }),
  );
  protected readonly prefix = 'product-unit-' + nextEditorId++ + '-';
  protected readonly locks = computed(() => inactiveUnitLocks(this.units()));
  protected readonly roles: readonly UnitRole[] = ['pending', 'stock', 'purchase', 'both'];
  protected readonly stockRole = isStock;
  protected readonly pickerOpen = signal(false);
  protected readonly labels = labels;
  protected readonly pageLabel = 'Page {{page}} of {{total}}';
  protected readonly equation = '1 {{package}} = {{factor}} {{unit}}';
  protected readonly term = new FormControl('', { nonNullable: true });
  protected readonly loading = signal(false);
  protected readonly failed = signal(false);
  protected readonly page = signal<PaginatedListOfUnitNameOptionResponse | null>(null);
  protected readonly options = computed(
    () =>
      this.page()
        ?.items.filter((unit) => unit.status === 'Active')
        .map((unit) => ({ unit, selected: hasProductUnit(this.units(), unit) })) ?? [],
  );
  protected readonly base = computed(() => this.units().find((row) => isStock(row.role))?.unit);
  protected readonly rows = computed(() =>
    this.units().map((row) => {
      const factor = parseUnitFactor(row.factorText);
      const reveal = this.touched().has(row.unit.id) || this.showErrors();
      const purchaseOnly = row.role === 'purchase';
      return {
        ...row,
        editable: !this.readOnly() && row.unit.status === 'Active',
        stock: isStock(row.role),
        purchase: isPurchase(row.role),
        factor: factor === null ? null : this.formatter().format(factor),
        validStockFactor: factor === 1,
        missingBase: purchaseOnly && !this.base() && reveal,
        needsBase: purchaseOnly && !this.base(),
        invalidFactor: purchaseOnly && !!this.base() && factor === null && reveal,
        fieldId: this.prefix + row.unit.id,
      };
    }),
  );

  /** Load the first page on opening and ignore pending results after closing. */
  protected togglePicker(): void {
    if (this.readOnly() || this.saving()) return;
    this.pickerOpen.update((open) => !open);
    this.term.reset();
    this.clearResults();
    if (this.pickerOpen()) void this.search();
  }

  /**
   * Keep only the last requested result page without replacing the selected links.
   * @param pageNumber - One-based page, reset when starting a search.
   * @returns {Promise<void>} Resolves after the lookup settles.
   */
  protected async search(pageNumber = 1): Promise<void> {
    if (this.readOnly() || this.saving()) return;
    const request = ++this.request;
    this.page.set(null);
    this.loading.set(true);
    this.failed.set(false);
    try {
      const result = await this.lookup.search(this.term.value, pageNumber);
      if (request === this.request) this.page.set(result);
    } catch {
      if (request === this.request) this.failed.set(true);
    } finally {
      if (request === this.request) this.loading.set(false);
    }
  }

  /**
   * Reveal validation on the field the user visited.
   * @param id - Selected unit identity.
   */
  protected touch(id: string): void {
    if (this.saving() || this.readOnly()) return;
    this.touched.update((ids) => new Set(ids).add(id));
  }

  /** Discard results when the search term changes or the picker closes. */
  protected clearResults(): void {
    this.request++;
    this.page.set(null);
    this.failed.set(false);
    this.loading.set(false);
  }

  /**
   * Publish a new immutable draft through unitsChange.
   * @param edit - Action on a unit in this product.
   */
  protected edit(edit: UnitEdit): void {
    if (this.readOnly() || this.saving()) return;
    const next = editProductUnits(this.units(), edit);
    if (next === this.units()) return;
    if (edit.kind === 'factor' || edit.kind === 'role') this.touch(edit.id);
    if (this.base()?.id !== next.find((row) => isStock(row.role))?.unit.id) {
      for (const row of next) if (row.role === 'purchase') this.touch(row.unit.id);
    }
    this.units.set(next);
  }
}
