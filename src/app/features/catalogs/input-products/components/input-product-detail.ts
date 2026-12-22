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
import { InputProductResponse as InputProductDto } from '@api/models/input-product-response';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { ModalFocus } from '@shared/directives/modal-focus/modal-focus';
import { ConfirmationService, MessageService } from 'primeng/api';
import { Button } from 'primeng/button';
import { ConfirmDialog } from 'primeng/confirmdialog';
import { Drawer } from 'primeng/drawer';
import { Message } from 'primeng/message';
import { Skeleton } from 'primeng/skeleton';
import { Tag } from 'primeng/tag';
import { ParsedInputProductError } from '../models/input-product.model';
import { InputProductService } from '../services/input-product.service';
import { productUnitRows } from '../utils/input-product-form.util';
import { InputProductUnitEditor } from './input-product-unit-editor';

import { VIETGAP_PRODUCT_STATUSES } from '../constants/input-product.constants';

/**
 * Drawer component presenting detailed information, status toggling, and removal
 * actions for a selected input product.
 */
@Component({
  selector: 'app-input-product-detail',
  imports: [
    TranslatePipe,
    Drawer,
    ModalFocus,
    Button,
    Tag,
    Message,
    Skeleton,
    ConfirmDialog,
    InputProductUnitEditor,
  ],
  providers: [ConfirmationService],
  templateUrl: './input-product-detail.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class InputProductDetail {
  protected readonly permittedStatuses = VIETGAP_PRODUCT_STATUSES;
  protected readonly service = inject(InputProductService);
  private readonly confirmationService = inject(ConfirmationService);
  private readonly messageService = inject(MessageService);
  private readonly translate = inject(TranslateService);

  private openGeneration = 0;

  readonly visible = model<boolean>(false);
  readonly productId = input<string | null>(null);
  readonly initialProduct = input<InputProductDto | null>(null);

  readonly editRequested = output<InputProductDto>();
  readonly changed = output<void>();
  readonly conflictDetected = output<ParsedInputProductError>();
  readonly productGone = output<void>();

  readonly product = signal<InputProductDto | null>(null);
  protected readonly units = computed(() => productUnitRows(this.product()?.unitLinks));
  readonly loading = signal<boolean>(false);
  readonly loadFailed = signal<boolean>(false);

  /**
   * Resets component state and loads product details when the drawer is opened.
   */
  protected onDrawerShow(): void {
    this.openGeneration++;
    const initial = this.initialProduct();
    if (initial && initial.id === this.productId()) {
      this.product.set(initial);
      this.loading.set(false);
      this.loadFailed.set(false);
      return;
    }
    this.product.set(null);
    void this.loadDetail();
  }

  /**
   * Loads product details by identifier for display in the drawer.
   * @returns {Promise<void>} Resolves when the product request completes.
   */
  async loadDetail(): Promise<void> {
    const generation = this.openGeneration;
    const id = this.productId();
    if (!id) {
      this.product.set(null);
      return;
    }
    this.loading.set(true);
    this.loadFailed.set(false);
    try {
      const result = await this.service.getById(id);
      if (generation !== this.openGeneration || this.productId() !== id || !this.visible()) {
        return;
      }
      if (result.ok) {
        this.product.set(result.value.id === id ? result.value : null);
        this.loadFailed.set(result.value.id !== id);
        return;
      }
      if (result.error.kind === 'notFound') {
        this.visible.set(false);
        this.productGone.emit();
        return;
      }
      if (result.error.kind === 'discarded') {
        return;
      }
      this.product.set(null);
      this.loadFailed.set(true);
    } finally {
      if (generation === this.openGeneration) {
        this.loading.set(false);
      }
    }
  }

  /**
   * Opens the confirmation dialog for retiring the current active product.
   */
  confirmRetire(): void {
    const prod = this.product();
    if (!prod || prod.id !== this.productId()) {
      return;
    }
    this.confirmationService.confirm({
      header: this.translate.instant('Stop using this product?'),
      message: this.translate.instant(
        '"{{name}}" will no longer be selectable for new input campaigns or orchard inventory items. Existing links stay in place. You can resume using it later.',
        { name: prod.productName },
      ),
      icon: 'pi pi-exclamation-triangle',
      acceptVisible: true,
      rejectVisible: true,
      acceptLabel: this.translate.instant('Stop using'),
      rejectLabel: this.translate.instant('Cancel'),
      accept: () => {
        void this.changeStatus(false);
      },
    });
  }

  /**
   * Opens the confirmation dialog for reactivating the current inactive product.
   */
  confirmReactivate(): void {
    const prod = this.product();
    if (!prod || prod.id !== this.productId()) {
      return;
    }
    this.confirmationService.confirm({
      header: this.translate.instant('Resume using this product?'),
      message: this.translate.instant(
        '"{{name}}" can be selected again for input campaigns and orchard inventory.',
        { name: prod.productName },
      ),
      icon: 'pi pi-exclamation-triangle',
      acceptVisible: true,
      rejectVisible: true,
      acceptLabel: this.translate.instant('Resume use'),
      rejectLabel: this.translate.instant('Cancel'),
      accept: () => {
        void this.changeStatus(true);
      },
    });
  }

  /**
   * Opens the confirmation dialog for permanently deleting the product.
   */
  confirmDelete(): void {
    const prod = this.product();
    if (!prod || prod.id !== this.productId()) {
      return;
    }
    this.confirmationService.confirm({
      header: this.translate.instant('Delete product from the catalog?'),
      message: this.translate.instant(
        'You can delete "{{name}}" only if no input campaign or orchard inventory uses it. This cannot be undone.',
        { name: prod.productName },
      ),
      icon: 'pi pi-exclamation-triangle',
      acceptVisible: true,
      rejectVisible: true,
      acceptLabel: this.translate.instant('Delete product'),
      rejectLabel: this.translate.instant('Cancel'),
      acceptButtonProps: { severity: 'danger' },
      accept: () => {
        void this.remove();
      },
    });
  }

  /**
   * Updates the active status of the current product and handles outcomes.
   * @param isActive - Desired active status.
   * @returns {Promise<void>} Resolves when status update handling completes.
   */
  async changeStatus(isActive: boolean): Promise<void> {
    const prod = this.product();
    if (!prod || prod.id !== this.productId()) {
      return;
    }
    const generation = this.openGeneration;
    const result = await this.service.setStatus(prod.id, isActive, prod.rowVersion);
    if (generation !== this.openGeneration) {
      return;
    }
    if (result.ok) {
      const summary = this.translate.instant(
        isActive ? 'Product available for use again' : 'Product no longer in use',
      );
      const detail = this.translate.instant(
        isActive
          ? 'It can be selected for input campaigns and orchard inventory again.'
          : 'You can resume using this product at any time.',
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
   * Removes the product from the catalog and closes the drawer on success.
   * @returns {Promise<void>} Resolves when deletion handling completes.
   */
  async remove(): Promise<void> {
    const prod = this.product();
    if (!prod || prod.id !== this.productId()) {
      return;
    }
    const generation = this.openGeneration;
    const result = await this.service.remove(prod.id, prod.rowVersion);
    if (generation !== this.openGeneration) {
      return;
    }
    if (result.ok) {
      const summary = this.translate.instant('Product deleted');
      const detail = this.translate.instant('The product was removed from the catalog.');
      this.messageService.add({ severity: 'success', summary, detail });
      this.visible.set(false);
      this.changed.emit();
      return;
    }
    if (result.error.kind === 'inUse') {
      this.showInUseDialog(prod);
      return;
    }
    await this.handleMutationError(result.error, generation);
  }

  /**
   * Emits the edit requested event with the current product detail.
   */
  protected onEdit(): void {
    const prod = this.product();
    if (this.service.canManage() && !this.loading() && prod && prod.id === this.productId()) {
      this.editRequested.emit(prod);
    }
  }

  /**
   * Opens a confirmation dialog explaining that an in-use product cannot be deleted,
   * offering the user an option to retire it if currently active.
   * @param prod - Current product attempting deletion.
   */
  private showInUseDialog(prod: InputProductDto): void {
    const isActive = prod.status === 'Active';
    if (isActive) {
      this.confirmationService.confirm({
        key: 'inUse',
        header: this.translate.instant('Cannot delete a product in use'),
        message: this.translate.instant(
          'This product is linked to input campaigns or orchard inventory and cannot be deleted. You can stop using it.',
        ),
        icon: 'pi pi-exclamation-triangle',
        acceptVisible: true,
        rejectVisible: true,
        acceptLabel: this.translate.instant('Stop using this product'),
        rejectLabel: this.translate.instant('Close'),
        accept: () => {
          this.confirmRetire();
        },
      });
    } else {
      this.confirmationService.confirm({
        key: 'inUse',
        header: this.translate.instant('Cannot delete a product in use'),
        message: this.translate.instant(
          'This product is linked to input campaigns or orchard inventory and cannot be deleted.',
        ),
        icon: 'pi pi-exclamation-triangle',
        acceptVisible: false,
        rejectVisible: true,
        rejectLabel: this.translate.instant('Close'),
      });
    }
  }

  /**
   * Processes API mutation failure outcomes according to error classification.
   * @param error - Parsed error returned by the service.
   * @param generation - The generation token captured when mutation was initiated.
   * @returns {Promise<void>} Resolves when error handling completes.
   */
  private async handleMutationError(
    error: ParsedInputProductError,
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
        await this.loadDetail();
        if (generation !== this.openGeneration) {
          return;
        }
        this.changed.emit();
        break;
      case 'notFound':
        this.visible.set(false);
        this.productGone.emit();
        break;
      case 'discarded':
        break;
      default:
        break;
    }
  }
}
