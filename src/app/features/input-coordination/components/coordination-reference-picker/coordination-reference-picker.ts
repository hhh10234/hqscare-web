import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { InputProductDto } from '@api/models/input-product-dto';
import { UnitDto } from '@api/models/unit-dto';
import { PaginationMetadata } from '@api/models/pagination-metadata';
import { TranslatePipe } from '@ngx-translate/core';
import { Dialog } from 'primeng/dialog';
import { Button } from 'primeng/button';
import { InputText } from 'primeng/inputtext';
import { Message } from 'primeng/message';
import { AppPaginationComponent } from '@shared/components/app-pagination/app-pagination';
import {
  PageChangeEvent,
  PageSize,
} from '@shared/components/app-pagination/models/pagination.model';
import { InputProductsService } from '@app/features/input-coordination/services/input-products.service';
import { CoordinationReferencesService } from '@app/features/input-coordination/services/coordination-references.service';
import {
  CoordinationFailure,
  ReferenceSelection,
} from '@app/features/input-coordination/models/coordination-ui.model';
import { coordinationFailure } from '@app/features/input-coordination/utils/coordination-error.util';

@Component({
  selector: 'app-coordination-reference-picker',
  imports: [
    ReactiveFormsModule,
    TranslatePipe,
    Dialog,
    Button,
    InputText,
    Message,
    AppPaginationComponent,
  ],
  templateUrl: './coordination-reference-picker.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CoordinationReferencePicker implements OnInit {
  readonly kind = input.required<'product' | 'unit'>();
  readonly owner = input.required<() => boolean>();
  readonly selected = output<ReferenceSelection>();
  readonly closed = output<void>();
  private readonly products = inject(InputProductsService);
  private readonly references = inject(CoordinationReferencesService);
  private readonly destroyRef = inject(DestroyRef);
  private destroyed = false;
  private generation = 0;
  protected readonly search = new FormControl('', {
    nonNullable: true,
    validators: [Validators.maxLength(100)],
  });
  protected readonly applied = signal('');
  protected readonly page = signal(1);
  protected readonly size = signal<PageSize>(25);
  protected readonly loading = signal(false);
  protected readonly failure = signal<CoordinationFailure | null>(null);
  protected readonly metadata = signal<PaginationMetadata | null>(null);
  protected readonly productsPage = signal<readonly InputProductDto[]>([]);
  protected readonly unitsPage = signal<readonly UnitDto[]>([]);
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
  /** @returns {Promise<void>} Resolves after applying a trimmed search to page one. */
  protected async filter(): Promise<void> {
    this.search.markAsTouched();
    if (this.search.invalid) return;
    this.applied.set(this.search.value.trim());
    this.page.set(1);
    await this.load();
  }
  /**
   * Loads a requested server page.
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
    if (this.owns() && product.status === 'Active' && this.productsPage().includes(product))
      this.selected.emit({ kind: 'product', value: product });
  }
  /**
   * Selects only an active unit from the visible result page.
   * @param unit - Current reference record.
   */
  protected chooseUnit(unit: UnitDto): void {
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
