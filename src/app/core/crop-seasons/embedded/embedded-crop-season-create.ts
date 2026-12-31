import {
  ComponentRef,
  DestroyRef,
  Directive,
  inject,
  input,
  OnChanges,
  OnInit,
  output,
  PendingTasks,
  ViewContainerRef,
} from '@angular/core';
import { CreateCropSeasonResponse } from '@api/models/create-crop-season-response';
import { CropSeasonForm, LOAD_CROP_SEASON_CREATE } from './season-feature-loaders';

/** Hosts one crop season form and delegates its draft confirmation to the mounted instance. */
@Directive({ selector: 'ng-container[appEmbeddedCropSeasonCreate]' })
export class EmbeddedCropSeasonCreate implements OnChanges, OnInit {
  private readonly load = inject(LOAD_CROP_SEASON_CREATE);
  private readonly view = inject(ViewContainerRef);
  private readonly destroyRef = inject(DestroyRef);
  private readonly pendingTasks = inject(PendingTasks);
  private component: ComponentRef<CropSeasonForm> | undefined;

  readonly embeddedModal = input(false);
  readonly prefillVarietyId = input<string | null>(null);
  readonly prefillLifecycleId = input<string | null>(null);
  readonly completed = output<CreateCropSeasonResponse>();
  readonly cancelled = output<void>();

  ngOnChanges(): void {
    this.syncInputs();
  }

  ngOnInit(): void {
    this.pendingTasks.run(async () => {
      const component = await this.load();
      if (this.destroyRef.destroyed) return;
      const form = this.view.createComponent(component);
      form.instance.completed.subscribe((result) => this.completed.emit(result));
      form.instance.cancelled.subscribe(() => this.cancelled.emit());
      this.component = form;
      this.syncInputs();
    });
  }

  /** Passes the latest host inputs to the mounted season form. */
  private syncInputs(): void {
    this.component?.setInput(
      'prefillLifecycleId' satisfies keyof CropSeasonForm,
      this.prefillLifecycleId(),
    );
    this.component?.setInput('embeddedModal' satisfies keyof CropSeasonForm, this.embeddedModal());
    this.component?.setInput(
      'prefillVarietyId' satisfies keyof CropSeasonForm,
      this.prefillVarietyId(),
    );
  }

  /**
   * Reads the mounted form’s draft state.
   * @returns {boolean} Whether that form has unsaved changes.
   */
  hasUnsavedChanges(): boolean {
    return this.component?.instance.hasUnsavedChanges() ?? false;
  }

  /**
   * Asks the mounted form to confirm discarding its draft.
   * @returns {boolean | Promise<boolean>} The form’s decision or approval when it has not mounted.
   */
  confirmDiscardChanges(): boolean | Promise<boolean> {
    return this.component?.instance.confirmDiscardChanges() ?? true;
  }
}
