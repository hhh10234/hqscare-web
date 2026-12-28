import { DatePipe, DecimalPipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  OnInit,
  afterNextRender,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { isValidPageSize } from '@shared/components/app-pagination/utils/pagination.util';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import {
  CampaignDetailResponse,
  CampaignItemBalanceResponse,
  CampaignItemResponse,
  InputDemandResponse,
  InputHandoverLineResponse,
  InputHandoverResponse,
  InventoryItemResponse,
  SupplierDeliveryResponse,
  SupplierDeliveryLineResponse,
  OrchardMapResponse,
} from '@api/models';
import { LanguageService } from '@core/i18n/language.service';
import { ModalActionToastService } from '@core/notifications/modal-action-toast.service';
import { HandledHttpError } from '@core/http/utils/http-error.util';
import { TranslatePipe } from '@ngx-translate/core';
import { AppTableComponent } from '@shared/components/app-table/app-table';
import { AppTableCellDirective } from '@shared/components/app-table/directives/table-cell.directive';
import { AppPaginationComponent } from '@shared/components/app-pagination/app-pagination';
import {
  PageChangeEvent,
  PageSize,
} from '@shared/components/app-pagination/models/pagination.model';
import { isValidCalendarDateString } from '@shared/utils/calendar-date.util';
import { Button } from 'primeng/button';
import { Message } from 'primeng/message';
import { InputText } from 'primeng/inputtext';
import { Select } from 'primeng/select';
import { Tooltip } from 'primeng/tooltip';
import { CampaignFulfillmentService } from '@app/features/supplies/input-campaigns/services/campaign-fulfillment.service';
import { InputCampaignsService } from '@app/features/supplies/input-campaigns/services/input-campaigns.service';
import { coordinationFailure } from '@app/features/supplies/input-campaigns/utils/coordination-error.util';
import { coordinationNumber } from '@app/features/supplies/input-campaigns/utils/coordination-number.util';
import {
  bindFulfillmentErrors,
  fulfillmentRow,
  FulfillmentRow,
  scaled,
} from '@app/features/supplies/input-campaigns/utils/fulfillment-form.util';

type Ticket = SupplierDeliveryResponse | InputHandoverResponse;
type Line = SupplierDeliveryLineResponse | InputHandoverLineResponse;
const DUPLICATE_HANDOVER_CODE = 'This handover code is already in use. Enter a different code.';

@Component({
  selector: 'app-campaign-fulfillment',
  imports: [
    DatePipe,
    DecimalPipe,
    TranslatePipe,
    ReactiveFormsModule,
    Button,
    InputText,
    Select,
    Message,
    Tooltip,
    AppTableComponent,
    AppTableCellDirective,
    AppPaginationComponent,
  ],
  templateUrl: './campaign-fulfillment.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CampaignFulfillment implements OnInit {
  readonly round = input.required<CampaignDetailResponse>();
  readonly cooperative = input.required<boolean>();
  readonly orchard = input.required<OrchardMapResponse | null>();
  readonly active = input.required<() => boolean>();
  readonly initialSupplier = input(false);
  readonly refresh = output<boolean>();
  private readonly destroy = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly api = inject(CampaignFulfillmentService);
  private readonly campaigns = inject(InputCampaignsService);
  private readonly toast = inject(ModalActionToastService);
  protected readonly language = inject(LanguageService);
  protected readonly factorPattern = '1 {{package}} = {{factor}} {{unit}}';
  private readonly locale = this.language.currentLang();
  private readonly rejectedHandoverCodes = new Set<string>();
  readonly saving = signal(false);
  readonly editing = signal(false);
  protected readonly busy = signal(false);
  protected readonly blocked = signal(false);
  protected readonly supplier = signal(false);
  protected readonly title = computed(() =>
    this.supplier() ? 'Supplier deliveries' : 'Orchard handovers',
  );
  protected readonly tickets = signal<Ticket[]>([]);
  protected readonly ticket = signal<Ticket | null>(null);
  protected readonly handover = computed(() => {
    const ticket = this.ticket();
    return ticket && 'handoverCode' in ticket ? ticket : null;
  });
  protected readonly canConfirm = computed(
    () =>
      !this.cooperative() &&
      this.orchard()?.status === 'Active' &&
      this.handover()?.status === 'WaitingForConfirmation' &&
      this.handover()?.targetOrchardId === this.orchard()?.orchardId,
  );
  protected readonly lines = signal<Line[]>([]);
  protected readonly balances = signal(new Map<string, CampaignItemBalanceResponse>());
  protected readonly allocations = signal<InputDemandResponse[]>([]);
  protected readonly orchards = computed(() => [
    ...new Map(this.allocations().map((a) => [a.targetOrchardId, a])).values(),
  ]);
  protected readonly target = new FormControl('', { nonNullable: true });
  protected readonly code = new FormControl('', { nonNullable: true });
  protected readonly date = new FormControl('', { nonNullable: true });
  protected readonly notes = new FormControl('', { nonNullable: true });
  protected readonly rows = signal<FulfillmentRow[]>([]);
  protected readonly reviewed = signal<FulfillmentRow[]>([]);
  protected readonly excess = signal(false);
  protected readonly approved = signal(false);
  protected readonly issue = signal('');
  protected readonly offset = signal(0);
  protected readonly size = signal<PageSize>(25);
  protected readonly total = signal(0);
  protected readonly visibleRows = computed(() => {
    const rows = this.reviewed().length ? this.reviewed() : this.rows();
    return rows.slice(this.offset(), this.offset() + this.size());
  });
  protected readonly records = computed(() =>
    this.tickets().map((ticket) => ({
      ticket,
      id: ticket.id,
      code: 'deliveryReference' in ticket ? ticket.deliveryReference : ticket.handoverCode,
      date: 'deliveryDate' in ticket ? ticket.deliveryDate : ticket.handoverDate,
      handover: 'status' in ticket ? ticket : null,
    })),
  );
  protected readonly delivery = computed(() => {
    const ticket = this.ticket();
    return ticket && 'deliveryReference' in ticket ? ticket : null;
  });
  protected readonly visibleLines = computed(() =>
    this.lines()
      .slice(this.offset(), this.offset() + this.size())
      .map((line) => ({
        ...line,
        handed: 'handoverQuantity' in line ? line.handoverQuantity : null,
        remark: 'note' in line ? line.note : line.discrepancyReason,
      })),
  );
  protected readonly count = computed(() =>
    this.editing()
      ? this.reviewed().length || this.rows().length
      : this.ticket()
        ? this.lines().length
        : this.total(),
  );
  private snapshot = '';
  private orchardSnapshot?: string;
  private cooperativeSnapshot = false;
  private version = '';

  ngOnInit(): void {
    this.snapshot = this.round().id;
    this.cooperativeSnapshot = this.cooperative();
    this.orchardSnapshot = this.orchard()?.orchardId;
    this.version = this.round().version;
    void this.history(this.cooperative() && this.initialSupplier());
    if (this.cooperative()) void this.refreshBalances();
  }

  /** Refreshes the cooperative summary when a campaign is remounted after a write.
   * @returns {Promise<void>} Settles after the current summary is available.
   */
  private async refreshBalances(): Promise<void> {
    try {
      const balances = await this.api.collect(
        (pageNumber) =>
          this.api.inputCampaignsGetDemandSummaryPaged(
            { campaignId: this.snapshot, pageNumber, pageSize: 25 },
            this.owns,
          ),
        this.owns,
      );
      if (this.owns() && !this.editing() && !this.balances().size)
        this.balances.set(new Map(balances.map((b) => [b.id, b])));
    } catch (error) {
      if (!this.editing()) this.readError(error);
    }
  }

  /** Checks scope before requests and after each asynchronous boundary.
   * @returns {boolean} Whether the mounted record still owns the result.
   */
  private readonly owns = (): boolean =>
    !this.destroy.destroyed &&
    this.active()() &&
    this.round().id === this.snapshot &&
    this.round().version === this.version &&
    this.round().effectiveStatus === 'Purchased' &&
    this.cooperativeSnapshot === this.cooperative() &&
    (this.cooperative() ||
      (!!this.orchardSnapshot && this.orchardSnapshot === this.orchard()?.orchardId));

  /** Restricts returned documents to the current campaign and orchard.
   * @param ticket - Server record.
   * @returns {boolean} Whether this ticket belongs in this view.
   */
  private accepts(ticket: Ticket): boolean {
    return (
      ticket.campaignId === this.snapshot &&
      (this.cooperative() ||
        ('targetOrchardId' in ticket && ticket.targetOrchardId === this.orchard()?.orchardId))
    );
  }

  /** Loads a single history page and resets any previous editor.
   * @param supplier - Selects cooperative delivery history.
   * @param offset - First row of the requested page.
   * @returns {Promise<void>} Settles after refreshing the history.
   */
  protected async history(supplier: boolean, offset = 0): Promise<void> {
    if (
      !this.owns() ||
      this.busy() ||
      this.saving() ||
      this.blocked() ||
      (supplier && !this.cooperative())
    )
      return;
    this.busy.set(true);
    this.supplier.set(supplier);
    this.offset.set(offset);
    this.ticket.set(null);
    this.tickets.set([]);
    this.total.set(0);
    this.editing.set(false);
    this.rows.set([]);
    this.reviewed.set([]);
    this.issue.set('');
    const params = {
      campaignId: this.snapshot,
      pageSize: this.size(),
      pageNumber: offset / this.size() + 1,
    };
    try {
      const page = supplier
        ? await this.api.supplierDeliveriesGetPaged(params, this.owns)
        : await this.api.inputHandoversGetPaged(
            {
              ...params,
              targetOrchardId: this.cooperative() ? undefined : this.orchard()?.orchardId,
            },
            this.owns,
          );
      if (!this.owns()) return;
      if (!page.items.every((t) => this.accepts(t))) throw new Error('Invalid ticket scope');
      this.tickets.set(page.items);
      this.total.set(page.metadata.totalCount);
    } catch (error) {
      this.readError(error);
    } finally {
      this.busy.set(false);
    }
  }

  /** Changes server history pages or navigates a complete paged snapshot.
   * @param event - Shared pagination selection.
   */
  protected page(event: PageChangeEvent): void {
    if (this.busy() || this.saving() || this.blocked() || !this.owns()) return;
    if (
      !isValidPageSize(event.pageSize) ||
      !Number.isSafeInteger(event.pageIndex) ||
      event.pageIndex < 0
    )
      return;
    const offset = event.pageSize === this.size() ? event.pageIndex * event.pageSize : 0;
    this.size.set(event.pageSize);
    if (this.editing() || this.ticket()) this.offset.set(offset);
    else void this.history(this.supplier(), offset);
  }

  /** Stops writes after an incomplete read.
   * @param error - Read failure.
   */
  private readError(error: unknown): void {
    if (!this.owns()) return;
    this.blocked.set(true);
    this.issue.set(coordinationFailure(error)?.key ?? 'Submitted data is invalid.');
  }

  /** Opens one verified ticket and all of its server line pages.
   * @param record - Selected history entry.
   * @returns {Promise<void>} Settles after loading the complete ticket.
   */
  protected async open(record: Ticket): Promise<void> {
    if (!this.owns() || this.busy() || this.blocked() || this.editing() || !this.accepts(record))
      return;
    const id = record.id,
      campaignId = this.snapshot;
    this.busy.set(true);
    try {
      const ticket =
        this.supplier() && this.cooperative()
          ? await this.api.supplierDeliveriesGetById({ campaignId, id }, this.owns)
          : await this.api.inputHandoversGetById({ id }, this.owns);
      if (!this.owns()) return;
      if (ticket.id !== id || !this.accepts(ticket)) throw new Error('Unexpected ticket');
      const lines =
        'deliveryReference' in ticket
          ? await this.api.collect(
              (p) =>
                this.api.supplierDeliveriesGetLinesPaged(
                  { campaignId, id, pageNumber: p, pageSize: 25 },
                  this.owns,
                ),
              this.owns,
            )
          : await this.api.collect(
              (p) =>
                this.api.inputHandoversGetLinesPaged(
                  { id, pageNumber: p, pageSize: 25 },
                  this.owns,
                ),
              this.owns,
            );
      if (!this.owns()) return;
      const lineIds = lines.map((line) =>
        'handoverQuantity' in line ? line.id : line.campaignItemId,
      );
      if (
        !lines.length ||
        lines.length !== ticket.lineCount ||
        lineIds.some((id) => !id) ||
        new Set(lineIds).size !== lines.length ||
        new Set(lines.map((l) => l.campaignItemId)).size !== lines.length
      )
        throw new Error('Invalid lines');
      this.lines.set(lines);
      this.ticket.set(ticket);
      this.offset.set(0);
    } catch (error) {
      this.readError(error);
    } finally {
      this.busy.set(false);
    }
  }

  /** Verifies both publication snapshots before matching orchard inventory.
   * @param item - Original campaign material.
   * @param line - Handover line for that material.
   * @returns {string | null} Published stock unit, or null for a legacy receipt.
   */
  private publishedStockUnit(
    item: CampaignItemResponse,
    line: InputHandoverLineResponse,
  ): string | null {
    const unit = line.stockUnitIdAtPublication ?? null;
    const factor = line.conversionFactorAtPublication ?? null;
    if (
      (item.stockUnitIdAtPublication ?? null) !== unit ||
      (item.conversionFactorAtPublication ?? null) !== factor ||
      (line.inputProductId != null && line.inputProductId !== item.inputProductId)
    ) {
      throw new Error('Inconsistent handover material');
    }
    if (unit === null && factor === null) return null;
    if (
      line.inputProductId !== item.inputProductId ||
      !unit?.trim() ||
      !Number.isFinite(factor) ||
      !coordinationNumber(String(factor), 'en', 'quantity').ok ||
      (unit === item.unitId && factor !== 1)
    ) {
      throw new Error('Invalid published conversion');
    }
    return unit;
  }

  /** Compares legacy unit labels without locale rules or multi-character case expansions.
   * @param label - Stored package label.
   * @param unit - Campaign unit code or name.
   * @returns {boolean} Whether the nonblank labels match ignoring ordinal case.
   */
  private sameUnitLabel(label: string | null, unit: string): boolean {
    if (!label?.trim() || !unit?.trim() || label.length !== unit.length) return false;
    const characters = Array.from(unit);
    return Array.from(label).every((character, index) => {
      const other = characters[index];
      if (character === other) return true;
      if (!other || /[ıſ]/u.test(character + other)) return false;
      const upper = character.toUpperCase();
      return Array.from(upper).length === 1 && upper === other.toUpperCase();
    });
  }

  /** Matches legacy stock by material and unit, using text only for unlinked packages.
   * @param stock - Active consumable from the receiving orchard.
   * @param item - Campaign material resolved by the handover line's campaign item ID.
   * @returns {boolean} Whether the stock can receive this legacy line.
   */
  private matchesLegacyStock(stock: InventoryItemResponse, item: CampaignItemResponse): boolean {
    return (
      (stock.inputProductId === null || stock.inputProductId === item.inputProductId) &&
      (stock.stockUnitId === item.unitId ||
        stock.purchasePackageUnitId === item.unitId ||
        (stock.purchasePackageUnitId === null &&
          (this.sameUnitLabel(stock.purchasePackage, item.unitCode) ||
            this.sameUnitLabel(stock.purchasePackage, item.unitName))))
    );
  }

  /** Prepares materials from complete, scoped server pages before enabling review.
   * @returns {Promise<void>} Resolves after all required references are available.
   */
  protected async begin(): Promise<void> {
    if (
      !this.owns() ||
      this.busy() ||
      this.blocked() ||
      this.editing() ||
      (this.cooperative() ? !!this.ticket() : !this.canConfirm())
    )
      return;
    this.busy.set(true);
    const campaignId = this.snapshot;
    try {
      const items = await this.api.collect(
        (p) => this.campaigns.items(campaignId, p, 25, this.owns),
        this.owns,
      );
      const materials = new Map(items.map((i) => [i.id, i]));
      if (
        new Set(items.map((i) => i.inputProductId)).size !== items.length ||
        items.some((i) => !i.inputProductId || !i.unitId)
      )
        throw new Error('Invalid materials');
      let rows: FulfillmentRow[];
      if (this.cooperative()) {
        const balances = await this.api.collect(
          (pageNumber) =>
            this.api.inputCampaignsGetDemandSummaryPaged(
              { campaignId, pageNumber, pageSize: 25 },
              this.owns,
            ),
          this.owns,
        );
        this.balances.set(new Map(balances.map((b) => [b.id, b])));
        if (!this.supplier()) {
          const allocations = await this.api.collect(
            (pageNumber) =>
              this.api.inputDemandsGetAllocationsPaged(
                { campaignId, pageNumber, pageSize: 25 },
                this.owns,
              ),
            this.owns,
          );
          const valid = allocations.filter(
            (a) =>
              a.targetOrchardId &&
              materials.has(a.campaignItemId) &&
              Number.isFinite(a.allocatedQuantity) &&
              (a.allocatedQuantity ?? 0) > 0,
          );
          if (
            new Set(valid.map((a) => a.targetOrchardId + ':' + a.campaignItemId)).size !==
            valid.length
          )
            throw new Error('Duplicate allocation');
          this.allocations.set(valid);
        }
        rows = items
          .filter((i) => i.purchasedQuantity !== null)
          .map((item) => {
            const b = this.balances().get(item.id);
            if (!b || b.unitId !== item.unitId || b.purchasedQuantity !== item.purchasedQuantity)
              throw new Error('Inconsistent balance');
            return fulfillmentRow(item, item.id, 0);
          });
      } else {
        const orchardId = this.orchard()?.orchardId;
        if (!orchardId || !this.canConfirm()) return;
        const stock = await this.api.collect(
          (pageNumber) =>
            this.api.inventoryItemsGetItems(
              {
                orchardId,
                pageNumber,
                pageSize: 25,
                itemType: 'ConsumableMaterial',
                status: 'Active',
              },
              this.owns,
            ),
          this.owns,
        );
        if (!this.owns() || !this.canConfirm() || this.orchard()?.orchardId !== orchardId) return;
        rows = this.lines().map((line) => {
          const item = materials.get(line.campaignItemId);
          if (
            !item ||
            !('handoverQuantity' in line) ||
            item.unitId !== line.unitId ||
            !(line.handoverQuantity > 0) ||
            !Number.isFinite(line.handoverQuantity)
          )
            throw new Error('Invalid material');
          const publishedUnit = this.publishedStockUnit(item, line);
          return fulfillmentRow(
            item,
            line.id,
            line.handoverQuantity,
            stock.filter(
              (s) =>
                s.orchardId === orchardId &&
                s.status === 'Active' &&
                s.itemType === 'ConsumableMaterial' &&
                !!s.id?.trim() &&
                !!s.rowVersion?.trim() &&
                !!s.stockUnitId?.trim() &&
                (publishedUnit !== null
                  ? s.inputProductId === item.inputProductId && s.stockUnitId === publishedUnit
                  : this.matchesLegacyStock(s, item)),
            ),
          );
        });
      }
      if (!this.owns()) return;
      this.code.reset();
      this.rejectedHandoverCodes.clear();
      this.target.reset();
      this.notes.reset();
      this.date.reset(this.round().serverBusinessDate);
      this.allRows = rows;
      this.rows.set(this.cooperative() && !this.supplier() ? [] : rows);
      this.offset.set(0);
      this.editing.set(true);
    } catch (error) {
      this.readError(error);
    } finally {
      this.busy.set(false);
    }
  }

  private allRows: FulfillmentRow[] = [];
  protected readonly prior = signal(new Map<string, bigint>());

  /** Rebuilds the editable selection for one allocated orchard.
   * @param id - Orchard selected by the cooperative.
   * @returns {Promise<void>} Resolves after accounting for earlier handovers to this orchard.
   */
  protected async choose(id: string): Promise<void> {
    if (
      !this.owns() ||
      !this.cooperative() ||
      this.supplier() ||
      this.busy() ||
      this.reviewed().length ||
      this.saving() ||
      !this.orchards().some((a) => a.targetOrchardId === id)
    )
      return;
    this.offset.set(0);
    this.issue.set('');
    this.rows.set([]);
    this.busy.set(true);
    try {
      const prior = new Map<string, bigint>();
      const tickets = await this.api.collect(
        (pageNumber) =>
          this.api.inputHandoversGetPaged(
            {
              campaignId: this.snapshot,
              targetOrchardId: id,
              pageNumber,
              pageSize: 25,
            },
            this.owns,
          ),
        this.owns,
      );
      for (const ticket of tickets) {
        if (!this.accepts(ticket) || ticket.targetOrchardId !== id)
          throw new Error('Unexpected orchard');
        const lines = await this.api.collect(
          (pageNumber) =>
            this.api.inputHandoversGetLinesPaged(
              {
                id: ticket.id,
                pageNumber,
                pageSize: 25,
              },
              this.owns,
            ),
          this.owns,
        );
        if (
          lines.length !== ticket.lineCount ||
          new Set(lines.map((l) => l.campaignItemId)).size !== lines.length
        )
          throw new Error('Incomplete handover');
        for (const line of lines) {
          const material = this.allRows.find((r) => r.id === line.campaignItemId)?.item;
          if (!material || line.unitId !== material.unitId)
            throw new Error('Invalid handover material');
          prior.set(material.id, (prior.get(material.id) ?? 0n) + scaled(line.handoverQuantity));
        }
      }
      if (!this.owns() || this.target.value !== id) return;
      this.prior.set(prior);
      this.rows.set(
        this.allRows.flatMap(({ item }) => {
          const a = this.allocations().find(
            (a) => a.targetOrchardId === id && a.campaignItemId === item.id,
          );
          return a?.allocatedQuantity && scaled(a.allocatedQuantity) > (prior.get(item.id) ?? 0n)
            ? [fulfillmentRow(item, item.id, a.allocatedQuantity)]
            : [];
        }),
      );
    } catch (error) {
      this.readError(error);
    } finally {
      this.busy.set(false);
    }
  }

  /** Formats prior quantities in base units for the material table.
   * @param id - Campaign item identifier.
   * @returns {number} Prior handover quantity for display.
   */
  protected handed(id: string): number {
    return Number(this.prior().get(id) ?? 0n) / 10000;
  }

  /** Exits the frozen review without losing entered quantities. */
  protected revise(): void {
    if (this.saving() || this.blocked()) return;
    this.reviewed.set([]);
    this.approved.set(false);
    this.offset.set(0);
  }

  /** Returns the first erroneous row to the viewport after local or server validation. */
  private reveal(): void {
    this.reviewed.set([]);
    this.approved.set(false);
    const index = this.rows().findIndex(
      (r) => r.quantity.invalid || r.note.invalid || r.inventory.invalid,
    );
    this.offset.set(Math.floor(Math.max(0, index) / this.size()) * this.size());
    this.issue.set('');
    afterNextRender(
      () => {
        if (!this.owns() || !this.editing() || this.reviewed().length) return;
        this.host.nativeElement
          .querySelector<HTMLElement>(
            'input[aria-invalid="true"], p-select[aria-invalid="true"] [role="combobox"]',
          )
          ?.focus();
      },
      { injector: this.injector },
    );
  }

  /** Validates the exact selection and computes excess before a separate explicit decision. */
  protected review(): void {
    if (
      !this.owns() ||
      !this.editing() ||
      this.busy() ||
      this.blocked() ||
      this.saving() ||
      this.reviewed().length
    )
      return;
    const selected = this.rows().filter(
      (r) => !this.cooperative() || r.quantity.value.trim() || r.note.value.trim(),
    );
    this.issue.set('');
    this.excess.set(false);
    this.approved.set(false);
    if (this.cooperative()) {
      for (const field of [this.code, this.target, this.date, this.notes]) field.setErrors(null);
      if (!this.code.value.trim() || this.code.value.trim().length > (this.supplier() ? 100 : 50))
        this.code.setErrors({ message: 'Submitted data is invalid.' });
      else if (!this.supplier() && this.rejectedHandoverCodes.has(this.code.value.trim()))
        this.code.setErrors({ message: DUPLICATE_HANDOVER_CODE });
      if (!isValidCalendarDateString(this.date.value))
        this.date.setErrors({ message: 'Submitted data is invalid.' });
      if (!this.supplier() && !this.orchards().some((a) => a.targetOrchardId === this.target.value))
        this.target.setErrors({ message: 'This field is required.' });
      if (this.notes.value.trim().length > (this.supplier() ? 1000 : 500))
        this.notes.setErrors({ message: 'Submitted data is invalid.' });
    }
    for (const row of this.rows()) {
      for (const field of [row.quantity, row.note, row.inventory]) field.setErrors(null);
      if (!selected.includes(row)) continue;
      const result = coordinationNumber(
        row.quantity.value,
        this.locale,
        this.cooperative() ? 'quantity' : 'nonnegativeQuantity',
      );
      if (!result.ok) {
        row.quantity.setErrors({ message: result.key });
        continue;
      }
      if (row.note.value.trim().length > (this.supplier() ? 1000 : 500))
        row.note.setErrors({ message: 'Submitted data is invalid.' });
      if (!this.cooperative()) {
        if (result.value !== row.limit && !row.note.value.trim())
          row.note.setErrors({ message: 'Explain the difference in quantity.' });
        if (result.value > 0 && !row.stock.some((s) => s.id === row.inventory.value))
          row.inventory.setErrors({
            message: 'Choose matching orchard stock for a positive receipt.',
          });
      } else {
        const b = this.balances().get(row.id);
        if (
          !b ||
          b.purchasedQuantity === null ||
          ![b.purchasedQuantity, b.supplierReceivedTotal, b.remainingSupplierStock].every(
            (n) => coordinationNumber(String(n), 'en', 'nonnegativeQuantity').ok,
          )
        ) {
          row.quantity.setErrors({ message: 'Submitted data is invalid.' });
        } else if (this.supplier()) {
          if (
            scaled(b.supplierReceivedTotal) + scaled(result.value) >
            scaled(b.purchasedQuantity)
          ) {
            this.excess.set(true);
            if (!row.note.value.trim())
              row.note.setErrors({ message: 'Explain the excess delivery.' });
          }
        } else if (
          scaled(result.value) + (this.prior().get(row.id) ?? 0n) > scaled(row.limit) ||
          result.value > b.remainingSupplierStock ||
          !this.allocations().some(
            (a) =>
              a.targetOrchardId === this.target.value &&
              a.campaignItemId === row.id &&
              a.allocatedQuantity === row.limit,
          )
        )
          row.quantity.setErrors({ message: 'Check the allocation and remaining supplier stock.' });
      }
    }
    if (
      [this.code, this.date, this.notes, this.target].some((c) => c.invalid) ||
      selected.some((r) => r.quantity.invalid || r.note.invalid || r.inventory.invalid)
    )
      return this.reveal();
    if (!selected.length || selected.length > 100) {
      this.issue.set('Enter quantities for 1 to 100 materials.');
      return;
    }
    this.offset.set(0);
    this.reviewed.set(selected);
  }

  /** Submits only a reviewed immutable selection, preserving server error indexes.
   * @returns {Promise<void>} Settles after a single write attempt.
   */
  protected async save(): Promise<void> {
    const rows = this.reviewed(),
      campaignId = this.snapshot,
      ticket = this.handover();
    if (
      !this.owns() ||
      !this.editing() ||
      this.busy() ||
      this.saving() ||
      this.blocked() ||
      !rows.length ||
      !this.version ||
      (this.excess() && !this.approved()) ||
      (!this.cooperative() &&
        (!this.canConfirm() || !ticket?.version || rows.length !== ticket.lineCount))
    )
      return;
    this.saving.set(true);
    const submittedCode = this.code.value.trim();
    const fields = new Map<string, FormControl<string>>();
    const controls = rows.map((r) => {
      const map = new Map<string, FormControl<string>>();
      if (this.cooperative()) map.set('campaignItemId', r.quantity);
      map.set(
        this.cooperative() && !this.supplier() ? 'handoverQuantity' : 'receivedQuantity',
        r.quantity,
      );
      if (this.supplier()) map.set('note', r.note);
      if (!this.cooperative()) {
        map.set('discrepancyReason', r.note);
        map.set('inventoryItemId', r.inventory);
        map.set('expectedInventoryVersion', r.inventory);
      }
      return map;
    });
    try {
      const quantities = rows.map((r) => {
        const result = coordinationNumber(
          r.quantity.value,
          this.locale,
          this.cooperative() ? 'quantity' : 'nonnegativeQuantity',
        );
        if (!result.ok) throw new Error('Invalid quantity');
        return { row: r, value: result.value };
      });
      const notes = this.notes.value.trim() || null;
      if (this.cooperative()) {
        const expectedVersion = this.version;
        if (this.supplier()) {
          fields
            .set('deliveryReference', this.code)
            .set('deliveryDate', this.date)
            .set('note', this.notes);
          await this.api.supplierDeliveriesCreate(
            {
              campaignId,
              body: {
                expectedVersion,
                deliveryReference: this.code.value.trim(),
                deliveryDate: this.date.value,
                note: notes,
                ...(this.excess() && this.approved() ? { confirmedExcess: true } : {}),
                lines: quantities.map(({ row, value }) => ({
                  campaignItemId: row.id,
                  receivedQuantity: value,
                  note: row.note.value.trim() || null,
                })),
              },
            },
            this.owns,
          );
        } else {
          fields
            .set('handoverCode', this.code)
            .set('handoverDate', this.date)
            .set('targetOrchardId', this.target)
            .set('notes', this.notes);
          await this.api.inputHandoversCreate(
            {
              campaignId,
              body: {
                expectedVersion,
                handoverCode: submittedCode,
                handoverDate: this.date.value,
                targetOrchardId: this.target.value,
                notes,
                lines: quantities.map(({ row, value }) => ({
                  campaignItemId: row.id,
                  handoverQuantity: value,
                })),
              },
            },
            this.owns,
          );
        }
      } else if (ticket) {
        await this.api.inputHandoversConfirm(
          {
            id: ticket.id,
            body: {
              expectedVersion: ticket.version,
              lines: quantities.map(({ row, value }) => {
                const stock =
                  value > 0 ? row.stock.find((s) => s.id === row.inventory.value) : undefined;
                if (value > 0 && !stock) throw new Error('Missing stock');
                return {
                  handoverLineId: row.id,
                  receivedQuantity: value,
                  discrepancyReason: row.note.value.trim() || null,
                  ...(stock
                    ? { inventoryItemId: stock.id, expectedInventoryVersion: stock.rowVersion }
                    : {}),
                };
              }),
            },
          },
          this.owns,
        );
      }
      if (!this.owns()) return;
      this.blocked.set(true);
      this.editing.set(false);
      this.toast.show({ key: 'Success', severity: 'success', owns: this.owns });
      this.refresh.emit(this.supplier());
    } catch (error) {
      if (!this.owns()) return;
      const failure = coordinationFailure(error);
      if (!failure) return;
      if (
        fields.has('handoverCode') &&
        failure.status === 409 &&
        failure.code === 'Common.UniqueConstraintViolation'
      ) {
        this.rejectedHandoverCodes.add(submittedCode);
        this.code.markAsTouched();
        this.code.setErrors({ message: DUPLICATE_HANDOVER_CODE });
        this.reveal();
        if (!(error instanceof HandledHttpError))
          this.toast.show({ key: DUPLICATE_HANDOVER_CODE, owns: this.owns });
        return;
      }
      if (
        failure.conflict ||
        failure.uncertain ||
        failure.status === 401 ||
        failure.status === 403 ||
        failure.status === 404
      )
        this.blocked.set(true);
      if (failure.status === 400) {
        const complete = bindFulfillmentErrors(error, fields, controls);
        this.reveal();
        if (complete) return;
      }
      if (!(error instanceof HandledHttpError))
        this.toast.show({ key: failure.key, owns: this.owns });
    } finally {
      this.saving.set(false);
    }
  }
}
