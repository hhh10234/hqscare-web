import { ChangeDetectionStrategy, Component, computed, input, model } from '@angular/core';
import type { InputProductResponse } from '@api/models';
import {
  isPurchase,
  isStock,
  parseUnitFactor,
  UnitRole,
} from '@app/features/catalogs/input-products/utils/input-product-unit.util';
import { TranslatePipe } from '@ngx-translate/core';
import { ButtonDirective } from 'primeng/button';
import { InputText } from 'primeng/inputtext';
import { Message } from 'primeng/message';
import { StockNameResolver, UnitProductOption, UnitProductPicker } from './unit-product-picker';

export interface UnitProductDraft {
  readonly product: UnitProductOption;
  readonly status: InputProductResponse['status'];
  readonly role: UnitRole;
  readonly factorText: string;
  readonly defaultPurchase: boolean;
}

const labels: Record<UnitRole, string> = {
  pending: 'Not Configured',
  stock: 'Stock',
  purchase: 'Purchase',
  both: 'Both',
};

@Component({
  selector: 'app-unit-product-editor',
  imports: [UnitProductPicker, TranslatePipe, ButtonDirective, InputText, Message],
  templateUrl: './unit-product-editor.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block min-w-0' },
})
export class UnitProductEditor {
  readonly inputId = input.required<string>();
  readonly products = model<readonly UnitProductDraft[]>([]);
  readonly stockNameFor = input<StockNameResolver>();
  readonly readOnly = input(false);
  readonly disabled = input(false);
  readonly showErrors = input(false);

  protected readonly roles: readonly UnitRole[] = ['pending', 'stock', 'purchase', 'both'];
  protected readonly labels = labels;
  protected readonly selected = computed(() => this.products().map((row) => row.product));
  protected readonly rows = computed(() =>
    this.products().map((row) => ({
      ...row,
      fieldId: this.inputId() + '-' + row.product.id,
      editable: !this.readOnly() && row.status === 'Active',
      purchase: isPurchase(row.role),
      stock: isStock(row.role),
      invalidFactor: row.role === 'purchase' && parseUnitFactor(row.factorText) === null,
    })),
  );
  readonly valid = computed(() => {
    const rows = this.rows();
    return (
      new Set(rows.map((row) => row.product.id)).size === rows.length &&
      rows.every(
        (row) =>
          !row.invalidFactor &&
          (!row.defaultPurchase || row.purchase) &&
          (row.stock
            ? parseUnitFactor(row.factorText) === 1
            : row.purchase || row.factorText === ''),
      )
    );
  });

  /**
   * Keep existing drafts by identity across searches and pages.
   * @param options - Complete selection including off-page products.
   */
  protected select(options: readonly UnitProductOption[]): void {
    if (this.disabled() || this.readOnly()) return;
    const existing = new Map(this.products().map((row) => [row.product.id, row]));
    const unique = new Map(options.map((product) => [product.id, product]));
    this.products.set(
      [...unique.values()].map(
        (product): UnitProductDraft =>
          existing.get(product.id) ?? {
            product,
            status: 'Active',
            role: 'pending',
            factorText: '',
            defaultPurchase: false,
          },
      ),
    );
  }

  /**
   * Unlink a product, including an inactive historical choice.
   * @param id - Product identifier.
   */
  protected remove(id: string): void {
    if (!this.disabled() && !this.readOnly())
      this.products.update((rows) => rows.filter((row) => row.product.id !== id));
  }

  /**
   * Apply a role, factor or default change to one active product.
   * @param id - Product identifier.
   * @param change - Single field edited by the user.
   */
  protected edit(
    id: string,
    change: { role: UnitRole } | { text: string } | { toggle: true },
  ): void {
    if (this.disabled() || this.readOnly()) return;
    this.products.update((rows) =>
      rows.map((row) => {
        if (row.product.id !== id || row.status !== 'Active') return row;
        if ('text' in change)
          return row.role === 'purchase' ? { ...row, factorText: change.text } : row;
        if ('toggle' in change)
          return isPurchase(row.role) ? { ...row, defaultPurchase: !row.defaultPurchase } : row;
        const role = change.role;
        if (role === row.role) return row;
        return {
          ...row,
          role,
          factorText: isStock(role) ? '1' : '',
          defaultPurchase: isPurchase(role) && row.defaultPurchase,
        };
      }),
    );
  }
}
