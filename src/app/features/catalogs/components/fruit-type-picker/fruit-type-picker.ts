import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { FormControl, FormsModule, ReactiveFormsModule } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import { FruitTypeResponse as FruitTypeDto, PaginationMetadata } from '@api/models';
import { FeatureError, featureError } from '@core/http/utils/form-error.util';
import { isRecordId } from '@core/routing/utils/route-url.util';
import { FruitTypesGetPaged$Params } from '@api/fn/fruit-types/fruit-types-get-paged';
import { PaginatedListOfFruitTypeResponse as PaginatedListOfFruitTypeDto } from '@api/models';
import { Select } from 'primeng/select';
import { InputText } from 'primeng/inputtext';
import { Button } from 'primeng/button';
import { Message } from 'primeng/message';

@Component({
  selector: 'app-fruit-type-picker',
  imports: [FormsModule, ReactiveFormsModule, TranslatePipe, Select, InputText, Button, Message],
  templateUrl: './fruit-type-picker.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FruitTypePicker implements OnInit {
  private readonly destroy = inject(DestroyRef);
  private sequence = 0;
  readonly loadPage =
    input.required<(params: FruitTypesGetPaged$Params) => Promise<PaginatedListOfFruitTypeDto>>();
  readonly inputId = input.required<string>();
  readonly value = input('');
  readonly disabled = input(false);
  readonly invalid = input(false);
  readonly describedBy = input<string | null>(null);
  readonly valueChange = output<string>();
  protected readonly search = new FormControl('', { nonNullable: true });
  protected readonly rows = signal<FruitTypeDto[]>([]);
  protected readonly selected = signal<FruitTypeDto | null>(null);
  protected readonly metadata = signal<PaginationMetadata | null>(null);
  protected readonly loading = signal(false);
  protected readonly error = signal<FeatureError | null>(null);
  private term = '';
  protected readonly options = computed(() => {
    const selected = this.selected();
    const rows = this.rows();
    return selected && selected.id === this.value() && !rows.some((row) => row.id === selected.id)
      ? [selected, ...rows]
      : rows;
  });
  ngOnInit(): void {
    void this.load(true);
  }
  /**
   * Loads a backend page and refreshes the selected label only from the current request.
   * @param reset - Whether to start a new search from page one.
   * @returns {Promise<void>} Completion of the selected page request.
   */
  protected async load(reset: boolean): Promise<void> {
    if (!reset && this.loading()) return;
    if (reset) {
      this.term = this.search.value.trim();
      if (this.term.length > 100) return;
      this.rows.set([]);
      this.metadata.set(null);
    }
    const ticket = ++this.sequence;
    this.loading.set(true);
    this.error.set(null);
    try {
      const result = await this.loadPage()({
        PageNumber: reset ? 1 : (this.metadata()?.pageNumber ?? 0) + 1,
        PageSize: 20,
        ...(this.term ? { SearchTerm: this.term } : {}),
      });
      if (this.destroy.destroyed || ticket !== this.sequence) return;
      this.rows.update((rows) => {
        if (reset) return result.items;
        const merged = new Map(rows.map((row) => [row.id, row]));
        for (const item of result.items) merged.set(item.id, item);
        return [...merged.values()];
      });
      const selected = this.rows().find((item) => item.id === this.value());
      if (selected) this.selected.set(selected);
      this.metadata.set(result.metadata);
    } catch (error: unknown) {
      if (!this.destroy.destroyed && ticket === this.sequence) this.error.set(featureError(error));
    } finally {
      if (!this.destroy.destroyed && ticket === this.sequence) this.loading.set(false);
    }
  }
  /**
   * Emits only validated parent identifiers and retains the selected option across remote pages.
   * @param value - Value emitted by PrimeNG Select.
   */
  protected choose(value: unknown): void {
    if (value === null || value === '') {
      this.selected.set(null);
      this.valueChange.emit('');
      return;
    }
    if (typeof value === 'string' && isRecordId(value)) {
      this.selected.set(this.options().find((row) => row.id === value) ?? null);
      this.valueChange.emit(value);
    }
  }
}
