import { DecimalPipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  model,
  output,
  signal,
} from '@angular/core';
import { InventoryItemDto } from '@api/models/inventory-item-dto';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { ConfirmationService, MessageService } from 'primeng/api';
import { Button } from 'primeng/button';
import { ConfirmDialog } from 'primeng/confirmdialog';
import { Drawer } from 'primeng/drawer';
import { Message } from 'primeng/message';
import { Skeleton } from 'primeng/skeleton';
import { Tag } from 'primeng/tag';
import { ParsedInventoryItemError } from '../models/inventory-item.model';
import { InventoryAdjustmentDialog } from '../inventory-adjustment/inventory-adjustment-dialog';
import { InventoryMovementHistoryDialog } from '../inventory-movements/inventory-movement-history-dialog';
import { InventoryReceiptDialog } from '../inventory-receipt/inventory-receipt-dialog';
import { InventoryToolPurchaseDialog } from '../inventory-tool-purchase/inventory-tool-purchase-dialog';
import { InventoryToolStatusDialog } from '../inventory-tool-status/inventory-tool-status-dialog';
import { InventoryItemService } from '../services/inventory-item.service';
import { stockWarning } from '../utils/inventory-movement.util';

/**
 * Drawer component presenting detailed information, stock quantities, and status actions
 * for a selected orchard inventory item.
 */
@Component({
  selector: 'app-inventory-item-detail',
  imports: [
    TranslatePipe,
    DecimalPipe,
    Drawer,
    Button,
    Tag,
    Message,
    Skeleton,
    ConfirmDialog,
    InventoryReceiptDialog,
    InventoryToolPurchaseDialog,
    InventoryAdjustmentDialog,
    InventoryToolStatusDialog,
    InventoryMovementHistoryDialog,
  ],
  providers: [ConfirmationService],
  templateUrl: './inventory-item-detail.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class InventoryItemDetail {
  protected readonly service = inject(InventoryItemService);
  private readonly confirmationService = inject(ConfirmationService);
  private readonly messageService = inject(MessageService);
  private readonly translate = inject(TranslateService);

  private openGeneration = 0;

  readonly visible = model<boolean>(false);
  readonly itemId = input<string | null>(null);

  readonly editRequested = output<InventoryItemDto>();
  readonly changed = output<void>();
  readonly conflictDetected = output<ParsedInventoryItemError>();
  readonly itemGone = output<void>();

  readonly item = signal<InventoryItemDto | null>(null);
  readonly loading = signal<boolean>(false);
  readonly loadFailed = signal<boolean>(false);

  protected readonly receiptVisible = signal(false);
  protected readonly purchaseVisible = signal(false);
  protected readonly adjustmentVisible = signal(false);
  protected readonly toolStatusVisible = signal(false);
  protected readonly historyVisible = signal(false);
  protected readonly warning = computed(() => {
    const current = this.item();
    return current === null ? null : stockWarning(current);
  });
  protected readonly negativeStockKey =
    'Stock on hand is negative by {{value}} {{unit}}. Do a stock count to match reality.';
  protected readonly shortageKey =
    'Short by {{value}} {{unit}} against the quantity reserved for tasks.';

  protected readonly conversionFactorPattern = '1 {{package}} = {{factor}} {{unit}}';
  /** Translation key of the legacy free-text package kept for items created before package units. */
  protected readonly legacyPackageKey = 'Old description: {{text}}';
  protected readonly averageCostPattern = '{{amount}} đ / {{unit}}';

  /**
   * Resets component state and loads item details when the drawer is opened.
   */
  protected onDrawerShow(): void {
    this.openGeneration++;
    this.receiptVisible.set(false);
    this.purchaseVisible.set(false);
    this.adjustmentVisible.set(false);
    this.toolStatusVisible.set(false);
    this.historyVisible.set(false);
    this.item.set(null);
    void this.loadDetail();
  }

  /**
   * Loads inventory item details by identifier for display in the drawer.
   * @returns {Promise<void>} Resolves when the item request completes.
   */
  protected async loadDetail(): Promise<void> {
    const generation = this.openGeneration;
    const id = this.itemId();
    if (!id) {
      this.item.set(null);
      return;
    }
    this.loading.set(true);
    this.loadFailed.set(false);
    try {
      const result = await this.service.getById(id);
      if (generation !== this.openGeneration) {
        return;
      }
      if (result.ok) {
        this.item.set(result.value);
        return;
      }
      if (result.error.kind === 'notFound' || result.error.kind === 'orchardNotFound') {
        this.receiptVisible.set(false);
        this.purchaseVisible.set(false);
        this.adjustmentVisible.set(false);
        this.toolStatusVisible.set(false);
        this.historyVisible.set(false);
        this.visible.set(false);
        this.itemGone.emit();
        return;
      }
      if (result.error.kind === 'discarded') {
        return;
      }
      this.item.set(null);
      this.loadFailed.set(true);
    } finally {
      if (generation === this.openGeneration) {
        this.loading.set(false);
      }
    }
  }

  /**
   * Opens the confirmation dialog for retiring the current active item.
   */
  protected confirmRetire(): void {
    const current = this.item();
    if (!current || current.id !== this.itemId()) {
      return;
    }
    this.confirmationService.confirm({
      header: this.translate.instant('Retire item?'),
      message: this.translate.instant(
        '"{{name}}" cannot be edited until it is reactivated. Stock ({{onHand}} {{unit}}) and movement history are kept.',
        {
          name: current.itemName,
          onHand: current.onHandQuantity,
          unit: current.stockUnitName,
        },
      ),
      icon: 'pi pi-exclamation-triangle',
      acceptVisible: true,
      rejectVisible: true,
      acceptLabel: this.translate.instant('Retire'),
      rejectLabel: this.translate.instant('Cancel'),
      accept: () => {
        void this.changeStatus(false);
      },
    });
  }

  /**
   * Opens the confirmation dialog for reactivating the current retired item.
   */
  protected confirmReactivate(): void {
    const current = this.item();
    if (!current || current.id !== this.itemId()) {
      return;
    }
    this.confirmationService.confirm({
      header: this.translate.instant('Reactivate item?'),
      message: this.translate.instant('"{{name}}" can be edited again.', {
        name: current.itemName,
      }),
      icon: 'pi pi-exclamation-triangle',
      acceptVisible: true,
      rejectVisible: true,
      acceptLabel: this.translate.instant('Reactivate'),
      rejectLabel: this.translate.instant('Cancel'),
      accept: () => {
        void this.changeStatus(true);
      },
    });
  }

  /**
   * Updates the active status of the current item and handles outcomes.
   * @param isActive - Desired active status (true to reactivate, false to retire).
   * @returns {Promise<void>} Resolves when status update handling completes.
   */
  private async changeStatus(isActive: boolean): Promise<void> {
    const current = this.item();
    if (!current || current.id !== this.itemId()) {
      return;
    }
    const generation = this.openGeneration;
    const result = await this.service.setStatus(current.id, isActive, current.rowVersion);
    if (generation !== this.openGeneration) {
      return;
    }
    if (result.ok) {
      const summary = this.translate.instant(isActive ? 'Item reactivated' : 'Item retired');
      const detail = this.translate.instant(
        isActive
          ? 'The item definition can be edited again.'
          : 'You can reactivate it at any time.',
      );
      this.messageService.add({ severity: 'success', summary, detail });
      await this.loadDetail();
      if (generation !== this.openGeneration) {
        return;
      }
      this.changed.emit();
      return;
    }
    await this.handleMutationError(result.error, generation);
  }

  /**
   * Emits the edit requested event with the current item detail.
   */
  protected onEdit(): void {
    const current = this.item();
    if (current && current.id === this.itemId()) {
      this.editRequested.emit(current);
    }
  }

  /**
   * Opens the stock receipt dialog for a consumable item or the purchase dialog for a tool.
   */
  protected openRecord(): void {
    const current = this.item();
    if (!current || current.id !== this.itemId() || current.status !== 'Active') {
      return;
    }
    if (current.itemType === 'ConsumableMaterial') {
      this.receiptVisible.set(true);
      return;
    }
    if (current.itemType === 'ReusableTool') {
      this.purchaseVisible.set(true);
    }
  }

  /**
   * Opens the stock count dialog for a consumable item or the status change dialog for a tool.
   */
  protected openCorrection(): void {
    const current = this.item();
    if (!current || current.id !== this.itemId() || current.status !== 'Active') {
      return;
    }
    if (current.itemType === 'ConsumableMaterial') {
      this.adjustmentVisible.set(true);
      return;
    }
    if (current.itemType === 'ReusableTool') {
      this.toolStatusVisible.set(true);
    }
  }

  /**
   * Opens the movement history dialog for the loaded item, whatever its status.
   */
  protected openHistory(): void {
    const current = this.item();
    if (!current || current.id !== this.itemId()) {
      return;
    }
    this.historyVisible.set(true);
  }

  /**
   * Handles successful movement or correction recording by reloading item detail and emitting change.
   * @returns {Promise<void>} Resolves when reloading completes.
   */
  protected async onRecorded(): Promise<void> {
    const generation = this.openGeneration;
    await this.loadDetail();
    if (generation !== this.openGeneration) {
      return;
    }
    this.changed.emit();
  }

  /**
   * Handles concurrency conflict during recording or correction by reloading item detail.
   * @returns {Promise<void>} Resolves when reloading completes.
   */
  protected async onRecordConflict(): Promise<void> {
    // The dialog keeps the draft; reloading gives it the latest rowVersion through the item binding.
    await this.loadDetail();
  }

  /**
   * Handles retired item detected during recording or correction by reloading detail and emitting change.
   * @returns {Promise<void>} Resolves when reloading completes.
   */
  protected async onRecordRetired(): Promise<void> {
    const generation = this.openGeneration;
    await this.loadDetail();
    if (generation !== this.openGeneration) {
      return;
    }
    this.changed.emit();
  }

  /**
   * Handles item deletion detected during recording or correction by closing the drawer and dialogs.
   */
  protected onRecordItemGone(): void {
    this.receiptVisible.set(false);
    this.purchaseVisible.set(false);
    this.adjustmentVisible.set(false);
    this.toolStatusVisible.set(false);
    this.historyVisible.set(false);
    this.visible.set(false);
    this.itemGone.emit();
  }

  /**
   * Processes API mutation failure outcomes according to error classification.
   * @param error - Parsed inventory item error.
   * @param generation - The generation token captured when mutation was initiated.
   * @returns {Promise<void>} Resolves when error handling completes.
   */
  private async handleMutationError(
    error: ParsedInventoryItemError,
    generation: number,
  ): Promise<void> {
    if (generation !== this.openGeneration) {
      return;
    }
    switch (error.kind) {
      case 'conflict':
        await this.loadDetail();
        if (generation !== this.openGeneration) {
          return;
        }
        this.conflictDetected.emit(error);
        break;
      case 'statusChanged':
      case 'retired':
        await this.loadDetail();
        if (generation !== this.openGeneration) {
          return;
        }
        this.changed.emit();
        break;
      case 'notFound':
      case 'orchardNotFound':
        this.visible.set(false);
        this.itemGone.emit();
        break;
      case 'discarded':
        break;
      default:
        break;
    }
  }
}
