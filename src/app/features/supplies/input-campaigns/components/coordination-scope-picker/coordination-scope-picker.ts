import { AppFilterComponent } from '@shared/components/app-filter/app-filter';
import { FilterApplyPayload, FilterField } from '@shared/components/app-filter/models/filter.model';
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
import { CampaignItemResponse as CampaignItemDto } from '@api/models/campaign-item-response';
import { MemberOrchardDetailResponse as MemberOrchardDetailDto } from '@api/models/member-orchard-detail-response';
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
import { InputCampaignsService } from '@app/features/supplies/input-campaigns/services/input-campaigns.service';
import { CooperativeCoordinationService } from '@app/features/supplies/input-campaigns/services/cooperative-coordination.service';
import { ScopeSelection } from '@app/features/supplies/input-campaigns/models/purchase-coordination.model';
import { CoordinationFailure } from '@app/features/supplies/input-campaigns/models/coordination-ui.model';
import { coordinationFailure } from '@app/features/supplies/input-campaigns/utils/coordination-error.util';
import { validCoordinationPage } from '@app/features/supplies/input-campaigns/utils/coordination-page.util';

@Component({
  selector: 'app-coordination-scope-picker',
  imports: [
    TranslatePipe,
    Dialog,
    ModalFocus,
    Button,
    Message,
    AppFilterComponent,
    AppPaginationComponent,
  ],
  templateUrl: './coordination-scope-picker.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CoordinationScopePicker implements OnInit {
  readonly campaignId = input.required<string>();
  readonly kind = input.required<'campaignItem' | 'orchard'>();
  readonly owner = input.required<() => boolean>();
  readonly selected = output<ScopeSelection>();
  readonly closed = output<void>();
  private readonly campaigns = inject(InputCampaignsService);
  private readonly service = inject(CooperativeCoordinationService);
  private readonly destroyRef = inject(DestroyRef);
  private generation = 0;
  private destroyed = false;
  protected readonly filterFields: readonly FilterField[] = [
    {
      key: 'searchTerm',
      type: 'text',
      inputId: 'scope-search',
      labelKey: 'Search by name',
      maxLength: 100,
    },
  ];
  protected readonly applied = signal('');
  protected readonly page = signal(1);
  protected readonly size = signal<PageSize>(25);
  protected readonly items = signal<readonly CampaignItemDto[]>([]);
  protected readonly orchards = signal<readonly MemberOrchardDetailDto[]>([]);
  protected readonly metadata = signal<PaginationMetadata | null>(null);
  protected readonly loading = signal(false);
  protected readonly failure = signal<CoordinationFailure | null>(null);
  constructor() {
    this.destroyRef.onDestroy(() => {
      this.destroyed = true;
      ++this.generation;
    });
  }
  ngOnInit(): void {
    void this.load();
  }
  /** @returns {boolean} Whether the picker remains owned by its mounted caller. */
  private owns(): boolean {
    return !this.destroyed && this.owner()();
  }
  /** @returns {Promise<void>} Resolves after one supported reference page. */
  protected async load(): Promise<void> {
    if (!this.owns()) return;
    const generation = ++this.generation,
      id = this.campaignId(),
      kind = this.kind();
    /** @returns {boolean} Whether this read still belongs to its original picker scope. */
    const owns = () =>
      this.owns() &&
      generation === this.generation &&
      id === this.campaignId() &&
      kind === this.kind();
    this.loading.set(true);
    this.failure.set(null);
    this.items.set([]);
    this.orchards.set([]);
    this.metadata.set(null);
    try {
      if (kind === 'campaignItem') {
        const result = await this.campaigns.items(id, this.page(), this.size(), owns);
        if (!owns()) return;
        if (!validCoordinationPage(result, this.page(), this.size()))
          throw new Error('Invalid item page');
        this.items.set(result.items);
        this.metadata.set(result.metadata);
      } else {
        const result = await this.service.orchards(
          {
            PageNumber: this.page(),
            PageSize: this.size(),
            ...(this.applied() ? { SearchTerm: this.applied() } : {}),
          },
          owns,
        );
        if (!owns()) return;
        if (!validCoordinationPage(result, this.page(), this.size()))
          throw new Error('Invalid orchard page');
        this.orchards.set(result.items);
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
    if (this.kind() !== 'orchard') return;
    this.applied.set(typeof searchTerm === 'string' ? searchTerm.trim() : '');
    this.page.set(1);
    await this.load();
  }
  /**
   * Changes one valid reference page without changing the selected filter.
   * @param event - Shared pagination event.
   * @returns {Promise<void>} Resolves after the reference read.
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
   * Emits a visible campaign item with its authoritative name and unit.
   * @param value - Visible item reference.
   */
  protected chooseItem(value: CampaignItemDto): void {
    if (this.owns() && this.items().includes(value))
      this.selected.emit({ kind: 'campaignItem', value });
  }
  /**
   * Emits a visible orchard, including inactive historical references.
   * @param value - Visible orchard reference.
   */
  protected chooseOrchard(value: MemberOrchardDetailDto): void {
    if (this.owns() && this.orchards().includes(value))
      this.selected.emit({ kind: 'orchard', value });
  }
  /** Invalidates pending reads before closing the picker. */
  protected close(): void {
    this.destroyed = true;
    ++this.generation;
    this.closed.emit();
  }
}
