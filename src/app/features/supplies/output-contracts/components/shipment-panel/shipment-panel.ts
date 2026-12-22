import { DatePipe, DecimalPipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
  WritableSignal,
} from '@angular/core';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import {
  BuyerReturnReason,
  BuyerReturnResponse as BuyerReturnDto,
  BuyerShipmentResponse as BuyerShipmentDto,
  DeliveryTrancheResponse as DeliveryTrancheDto,
  OutputContractDetailResponse as OutputContractDetailDto,
  OutputContractItemResponse as OutputContractItemDto,
  ShipmentDocumentResponse as ShipmentDocumentDto,
} from '@api/models';
import { FeatureError, featureError } from '@core/http/utils/form-error.util';
import { AppTableComponent } from '@shared/components/app-table/app-table';
import { AppTableTextComponent } from '@shared/components/app-table/app-table-text';
import { AppTableCellDirective } from '@shared/components/app-table/directives/table-cell.directive';
import { formatLocalDate } from '@shared/utils/calendar-date.util';
import { Button } from 'primeng/button';
import { Message } from 'primeng/message';
import { Tag } from 'primeng/tag';
import { Tooltip } from 'primeng/tooltip';
import { ContractContext } from '@app/features/supplies/output-contracts/models/contract-context.model';
import { OutputContractsService } from '@app/features/supplies/output-contracts/services/output-contracts.service';
import {
  contractItemLabel,
  shortLabelOf,
} from '@app/features/supplies/output-contracts/utils/contract-format.util';
import {
  isViewable,
  saveBlob,
  VIEW_BLOCKED_KEY,
  viewFile,
} from '@app/features/supplies/output-contracts/utils/file-download.util';
import { DeliveryScheduleDialog } from './delivery-schedule-dialog';
import { RecordReturnDialog } from './record-return-dialog';
import { RecordShipmentDialog } from './record-shipment-dialog';

/** Translation keys of the reasons a buyer returns goods for. */
export const RETURN_REASON_LABELS: Record<BuyerReturnReason, string> = {
  Quality: 'Quality below the contract',
  PesticideResidue: 'Pesticide residue',
  WrongSpecification: 'Wrong specification',
  Other: 'Other',
};

/** Delivery schedule, shipments to the buyer and returned goods (UC-095, UC-096, UC-101). */
@Component({
  selector: 'app-shipment-panel',
  imports: [
    AppTableComponent,
    AppTableTextComponent,
    AppTableCellDirective,
    TranslatePipe,
    DatePipe,
    DecimalPipe,
    Button,
    Message,
    Tag,
    Tooltip,
    DeliveryScheduleDialog,
    RecordReturnDialog,
    RecordShipmentDialog,
  ],
  templateUrl: './shipment-panel.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShipmentPanel {
  private readonly service = inject(OutputContractsService);
  private readonly destroy = inject(DestroyRef);
  private readonly translate = inject(TranslateService);
  private sequence = 0;
  readonly context = input.required<ContractContext>();
  /** Row version of the contract, sent back when its delivery schedule changes. */
  readonly rowVersion = input.required<string>();
  /** Emits after a shipment or a return changed the shipped totals. */
  readonly changed = output<void>();
  /** Emits the contract after its delivery schedule changed. */
  readonly scheduled = output<OutputContractDetailDto>();

  protected readonly shipments = signal<BuyerShipmentDto[]>([]);
  protected readonly loading = signal(false);
  protected readonly loadFailed = signal(false);
  protected readonly error = signal<FeatureError | null>(null);
  protected readonly downloading = signal<string | null>(null);
  protected readonly viewing = signal<string | null>(null);
  protected readonly recording = signal(false);
  protected readonly returning = signal<BuyerShipmentDto | null>(null);
  protected readonly scheduling = signal<OutputContractItemDto | null>(null);
  protected readonly reasonLabels = RETURN_REASON_LABELS;
  protected readonly viewable = isViewable;
  protected readonly canReturn = computed(
    () => this.context().open || this.context().ended === true,
  );
  private readonly today = formatLocalDate(new Date()) ?? '';

  constructor() {
    effect(() => {
      this.context();
      untracked(() => void this.load());
    });
  }

  /**
   * Labels a contract item of this contract.
   * @param contractItemId - Contract item UUID.
   * @returns {string} Product label.
   */
  protected itemLabel(contractItemId: string): string {
    const ctx = this.context();
    return contractItemLabel(
      ctx.items.find((i) => i.id === contractItemId),
      ctx.lookups,
    );
  }

  /**
   * Labels the unit of a contract item.
   * @param contractItemId - Contract item UUID.
   * @returns {string} Unit code.
   */
  protected unitLabel(contractItemId: string): string {
    const ctx = this.context();
    return shortLabelOf(ctx.lookups.units, ctx.items.find((i) => i.id === contractItemId)?.unitId);
  }

  /**
   * Whether a tranche is past its deadline and not shipped in full.
   * @param tranche - Delivery tranche.
   * @returns {boolean} True when the tranche is late.
   */
  protected late(tranche: DeliveryTrancheDto): boolean {
    return (
      this.context().open &&
      tranche.shippedQuantity < tranche.quantity &&
      tranche.deadline.slice(0, 10) < this.today
    );
  }

  /**
   * Whether some quantity of the shipment can still be returned.
   * @param shipment - Recorded shipment.
   * @returns {boolean} True when a line is not returned in full.
   */
  protected returnable(shipment: BuyerShipmentDto): boolean {
    return this.canReturn() && shipment.lines.some((line) => line.returnedQuantity < line.quantity);
  }

  /**
   * Describes the lots and quantities of one return.
   * @param shipment - Shipment the goods came back from.
   * @param item - Recorded return.
   * @returns {string} Lot codes with quantities, for example "LG-01: 200".
   */
  protected returnLines(
    shipment: BuyerShipmentDto,
    item: BuyerReturnDto,
  ): { lotCode: string; quantity: number; unit: string }[] {
    return item.lines.map((line) => {
      const source = shipment.lines.find((l) => l.id === line.shipmentLineId);
      return {
        lotCode: source?.lotCode ?? '—',
        quantity: line.quantity,
        unit: source ? this.unitLabel(source.contractItemId) : '',
      };
    });
  }

  /**
   * Loads the recorded shipments, ignoring superseded responses.
   * @returns {Promise<void>} Completion of the list request.
   */
  protected async load(): Promise<void> {
    const ticket = ++this.sequence;
    this.loading.set(true);
    this.loadFailed.set(false);
    this.error.set(null);
    try {
      const shipments = await this.service.listShipments({ id: this.context().contractId });
      if (this.destroy.destroyed || ticket !== this.sequence) return;
      this.shipments.set(shipments);
    } catch (error: unknown) {
      if (this.destroy.destroyed || ticket !== this.sequence) return;
      this.loadFailed.set(true);
      this.error.set(featureError(error));
    } finally {
      if (!this.destroy.destroyed && ticket === this.sequence) this.loading.set(false);
    }
  }

  /**
   * Reloads the shipments and tells the workspace that shipped totals changed.
   * @returns {void}
   */
  protected onRecorded(): void {
    void this.load();
    this.changed.emit();
  }

  /**
   * Downloads one document of a shipment.
   * @param document - Shipment document.
   * @returns {Promise<void>} Completion of the download.
   */
  protected download(document: ShipmentDocumentDto): Promise<void> {
    return this.open(document, this.downloading, async (load) => {
      const blob = await load();
      if (!this.destroy.destroyed) saveBlob(blob, document.fileName);
    });
  }

  /**
   * Shows one PDF or image document of a shipment in a new tab.
   * @param document - Shipment document.
   * @returns {Promise<void>} Completion of the request.
   */
  protected view(document: ShipmentDocumentDto): Promise<void> {
    return this.open(document, this.viewing, async (load) => {
      if (!(await viewFile(document.fileName, this.translate.instant('Loading…'), load)))
        this.error.set({ key: VIEW_BLOCKED_KEY, fields: {}, conflict: false });
    });
  }

  /**
   * Reads one shipment document for a download or a view and reports a failure in the panel.
   * @param document - Shipment document.
   * @param busy - Signal that marks the document of the running action.
   * @param use - Uses the file through the given loader.
   * @returns {Promise<void>} Completion of the action.
   */
  private async open(
    document: ShipmentDocumentDto,
    busy: WritableSignal<string | null>,
    use: (load: () => Promise<Blob>) => Promise<void>,
  ): Promise<void> {
    if (this.downloading() || this.viewing()) return;
    busy.set(document.attachmentId);
    this.error.set(null);
    try {
      await use(() =>
        this.service.downloadAttachment({
          id: this.context().contractId,
          attachmentId: document.attachmentId,
        }),
      );
    } catch (error: unknown) {
      if (!this.destroy.destroyed) this.error.set(featureError(error));
    } finally {
      if (!this.destroy.destroyed) busy.set(null);
    }
  }
}
