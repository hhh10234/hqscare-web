import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  effect,
  inject,
  Injector,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { CropSeasonDetailResponse } from '@api/models/crop-season-detail-response';
import { AuthService } from '@core/auth/auth.service';
import { CropSeasonResult } from '@core/crop-seasons/models/crop-season.model';
import { formatCropSeasonCalendarDate } from '@core/crop-seasons/utils/crop-season.util';
import { CROP_SEASON_LIMITS } from '@core/crop-seasons/constants/crop-season.constants';
import { ModalActionToastService } from '@core/notifications/modal-action-toast.service';
import { isRecordId } from '@core/routing/utils/route-url.util';
import { TranslatePipe } from '@ngx-translate/core';
import { AppFormLabelComponent } from '@shared/components/app-form-label/app-form-label';
import { ModalFocus } from '@shared/directives/modal-focus/modal-focus';
import { formatLocalDate, parseLocalDate } from '@shared/utils/calendar-date.util';
import { Button } from 'primeng/button';
import { DatePicker } from 'primeng/datepicker';
import { Dialog } from 'primeng/dialog';
import { InputText } from 'primeng/inputtext';
import { Message } from 'primeng/message';
import { Textarea } from 'primeng/textarea';
import { CropSeasonService } from '../services/crop-season.service';
import { CropSeasonCreate } from './crop-season-create';

export type SeasonIntent = 'edit' | 'close' | 'cancel';

@Component({
  selector: 'app-crop-season-actions',
  imports: [
    ReactiveFormsModule,
    TranslatePipe,
    AppFormLabelComponent,
    ModalFocus,
    Button,
    DatePicker,
    Dialog,
    InputText,
    Message,
    Textarea,
    CropSeasonCreate,
  ],
  templateUrl: './crop-season-actions.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CropSeasonActions {
  private readonly service = inject(CropSeasonService);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ModalActionToastService);
  private readonly destroy = inject(DestroyRef);
  private readonly epoch = this.auth.sessionEpoch();
  private readonly editor = viewChild(CropSeasonCreate);
  private readonly editorHost = viewChild<CropSeasonCreate, ElementRef<HTMLElement>>(
    CropSeasonCreate,
    { read: ElementRef },
  );
  private readonly injector = inject(Injector);
  private readonly actionForm = viewChild<ElementRef<HTMLFormElement>>('actionForm');
  protected readonly saving = signal(false);
  protected readonly opener = signal<HTMLButtonElement | null>(null);
  private generation = 0;
  private orchard: string | null = null;
  readonly changed = output<void>();
  readonly canManage = computed(
    () =>
      this.auth.sessionEpoch() === this.epoch &&
      this.auth.sessionState() === 'authenticated' &&
      this.auth.currentRole() === 'CooperativeRepresentative',
  );
  readonly busy = computed(() => this.saving() || this.editor()?.busy() === true);
  protected readonly season = signal<CropSeasonDetailResponse | null>(null);
  protected readonly mode = signal<SeasonIntent | 'rename'>('edit');
  protected readonly discard = signal(false);
  protected readonly visible = computed(
    () =>
      this.canManage() &&
      this.service.orchardState() === 'ready' &&
      !!this.season() &&
      this.season()?.memberOrchardId === this.service.orchardId(),
  );
  readonly buttons = [
    { intent: 'edit', label: 'Edit crop season', icon: 'pi pi-pencil', severity: 'primary' },
    {
      intent: 'close',
      label: 'Close crop season',
      icon: 'pi pi-check-circle',
      severity: 'secondary',
    },
    {
      intent: 'cancel',
      label: 'Cancel crop season',
      icon: 'pi pi-times-circle',
      severity: 'danger',
    },
  ] as const;
  private source: CropSeasonDetailResponse | null = null;
  private readonly checked = new WeakMap<
    CropSeasonDetailResponse,
    CropSeasonDetailResponse | null
  >();

  constructor() {
    effect(() => {
      if (this.season() && !this.visible()) this.reset();
    });
  }

  /**
   * Checks the common fields shared by summary and detail records.
   * @param row - Selected record.
   * @returns {boolean} Whether the current owner can request a snapshot.
   */
  eligible(row: CropSeasonDetailResponse): boolean {
    return (
      this.canManage() &&
      this.service.orchardState() === 'ready' &&
      !!this.service.orchardId?.() &&
      row.status === 'Active' &&
      !!row.id &&
      isRecordId(row.id) &&
      typeof row.rowVersion === 'string' &&
      !!row.rowVersion.trim()
    );
  }

  /**
   * Gives foreground reads precedence over older permissions.
   * @param row - Original page record.
   * @param preview - Matching detail response.
   * @returns {CropSeasonDetailResponse | null} Verified rights for this record.
   */
  rights(
    row: CropSeasonDetailResponse,
    preview: CropSeasonDetailResponse | null,
  ): CropSeasonDetailResponse | null {
    const checked = this.checked;
    const item = checked.has(row) ? checked.get(row) : preview;
    return item &&
      this.eligible(item) &&
      item.id === row.id &&
      item.rowVersion === row.rowVersion &&
      item.memberOrchardId === this.service.orchardId()
      ? item
      : null;
  }

  /**
   * Requires an explicit closing grant and a calendar start date.
   * @param item - Verified snapshot.
   * @returns {boolean} Whether closing is available.
   */
  canClose(item: CropSeasonDetailResponse | null): boolean {
    return item?.canClose === true && !!parseLocalDate(item.startDate);
  }

  protected readonly fieldError = signal('');
  protected readonly stale = signal(false);
  protected readonly name = new FormControl('', { nonNullable: true });
  protected readonly reason = new FormControl('', { nonNullable: true });
  protected readonly end = new FormControl<Date | null>(null);
  protected readonly start = computed(() => parseLocalDate(this.season()?.startDate));
  protected readonly dateLabel = formatCropSeasonCalendarDate;
  protected readonly lockedFields = computed(() => {
    const item = this.season();
    return [
      { label: 'Zone', value: item?.zoneName },
      { label: 'Variety', value: item?.varietyName },
      { label: 'Growth stage', value: item?.currentLifecycleStageName },
      {
        label: 'Initial seasonal stage',
        value: item?.initialSeasonalStageId
          ? item.stages?.find((stage) => stage.stageId === item.initialSeasonalStageId)?.stageName
          : null,
      },
      { label: 'Start date', value: this.dateLabel(item?.startDate) },
      { label: 'End date', value: this.dateLabel(item?.endDate) },
    ];
  });
  protected readonly maxName = CROP_SEASON_LIMITS.seasonNameMaxLength;

  /** @returns {boolean} Whether leaving would interrupt a write or discard a draft. */
  hasUnsavedChanges(): boolean {
    return (
      this.busy() ||
      !!this.editor()?.hasUnsavedChanges() ||
      (!!this.season() && (this.name.dirty || this.reason.dirty || this.end.dirty))
    );
  }

  /**
   * Leaves nested overlays and pending writes in control of dismissal.
   * @param event - Escape from the active dialog.
   * @returns {void}
   */
  protected escape(event: Event): void {
    if (this.discard() || event.defaultPrevented || this.busy() || !this.season()) return;
    const target = event.target;
    if (target instanceof Element && target !== target.ownerDocument.body) {
      const dialog = target.closest('[role="dialog"]');
      const content = this.actionForm()?.nativeElement ?? this.editorHost()?.nativeElement;
      if (!dialog || dialog !== content?.closest('[role="dialog"]')) return;
    }
    const editor = this.editor();
    if (editor) {
      void editor.onCancelClick();
    } else {
      this.dismiss();
    }
  }

  /** Confirms dismissal of a modified action form. */
  protected dismiss(): void {
    if (this.busy()) return;
    if (this.hasUnsavedChanges()) this.discard.set(true);
    else this.reset();
  }

  /** Stops outstanding responses when the host changes records. */
  reset(): void {
    ++this.generation;
    this.discard.set(false);
    this.source = null;
    this.orchard = null;
    this.season.set(null);
    this.saving.set(false);
  }

  /**
   * Opens an action only from an eligible row with verified permissions.
   * @param row - Current page record.
   * @param intent - Requested operation.
   * @param rights - Verified preview or detail.
   * @param trigger - Native invoking button.
   * @param current - Host selection guard.
   * @returns {Promise<void>} Settles after foreground validation.
   */
  async open(
    row: CropSeasonDetailResponse,
    intent: SeasonIntent,
    rights: CropSeasonDetailResponse | null,
    trigger: EventTarget | null,
    current: () => boolean,
  ): Promise<void> {
    if (this.season() || this.busy() || this.service.saving() || !current() || !this.eligible(row))
      return;
    const grant = this.rights(row, rights);
    if (
      (intent === 'cancel' && grant?.canCancel !== true) ||
      (intent === 'close' && !this.canClose(grant))
    )
      return;
    this.source = row;
    this.opener.set(trigger instanceof HTMLButtonElement ? trigger : null);
    await this.load(row, intent, current);
  }

  /** Rechecks the original operation without replaying the write. */
  protected reload(): void {
    const item = this.season();
    const mode = this.mode();
    if (item && this.visible() && !this.busy() && !this.service.saving()) {
      void this.load(item, mode === 'rename' ? 'edit' : mode, () => this.visible());
    }
  }

  /**
   * Revalidates the selected action against fresh server data.
   * @param row - Selected season.
   * @param intent - Original operation.
   * @param current - Host selection guard.
   * @returns {Promise<void>} Settles after validation.
   */
  private async load(
    row: CropSeasonDetailResponse,
    intent: SeasonIntent,
    current: () => boolean,
  ): Promise<void> {
    const id = row.id;
    const orchard = this.service.orchardId();
    if (!id || !orchard || !this.eligible(row)) return;
    const generation = ++this.generation;
    /** @returns {boolean} Whether this response belongs to the current selection. */
    const owns = (): boolean =>
      !this.destroy.destroyed &&
      this.canManage() &&
      generation === this.generation &&
      orchard === this.service.orchardId() &&
      current();
    this.saving.set(true);
    const result = await this.service.getById(id, owns);
    if (generation === this.generation) this.saving.set(false);
    if (!owns()) return;
    if (this.source) {
      this.checked.set(this.source, result.ok ? result.value : null);
    }
    if (!result.ok) {
      afterNextRender(
        () => {
          if (generation !== this.generation || !this.canManage()) return;
          const content = this.actionForm()?.nativeElement ?? this.editorHost()?.nativeElement;
          const target = content?.closest<HTMLElement>('[role="dialog"]') ?? this.opener();
          if (target?.ownerDocument.activeElement === target?.ownerDocument.body) target?.focus();
        },
        { injector: this.injector },
      );
      if (result.error.kind !== 'discarded' && !result.handledGlobally) {
        this.toast.show({ key: result.error.messageKey, owns });
      }
      return;
    }
    const item = result.value;
    if (
      !this.eligible(item) ||
      item.id !== id ||
      item.memberOrchardId !== orchard ||
      (intent === 'cancel' && item.canCancel !== true) ||
      (intent === 'close' && !this.canClose(item)) ||
      (intent === 'edit' && item.canEditSetup === true && !item.baselineLifecycleId?.trim())
    ) {
      this.toast.show({
        key: 'This season is unavailable for changes. Reload the latest data.',
        owns: () => this.canManage() && !this.destroy.destroyed,
      });
      this.reset();
      this.changed.emit();
      return;
    }
    this.orchard = orchard;
    const reloaded = !!this.season();
    const draftName =
      this.editor()?.draftSeasonName() ?? (reloaded && this.name.dirty ? this.name.value : null);
    this.mode.set(intent === 'edit' && item.canEditSetup !== true ? 'rename' : intent);
    this.stale.set(false);
    this.fieldError.set('');
    this.name.reset(draftName ?? item.seasonName ?? '');
    if (draftName !== null) this.name.markAsDirty();
    this.reason.reset();
    this.end.reset(parseLocalDate(item.endDate));
    this.season.set({ ...item });
    if (reloaded) {
      afterNextRender(
        () => {
          if (generation !== this.generation || !this.visible()) return;
          const content = this.actionForm()?.nativeElement ?? this.editorHost()?.nativeElement;
          content?.closest<HTMLElement>('[role="dialog"]')?.focus();
        },
        { injector: this.injector },
      );
    }
  }

  /** Closes the dialog after a successful write. */
  protected finish(): void {
    this.toast.show({
      key: 'Crop season updated.',
      severity: 'success',
      owns: () => this.canManage(),
    });
    this.reset();
    this.changed.emit();
  }

  /**
   * Commits only the confirmed operation using the displayed version.
   * @returns {Promise<void>} Resolves when the write settles.
   */
  protected async save(): Promise<void> {
    const item = this.season();
    const mode = this.mode();
    if (
      !this.visible() ||
      this.discard() ||
      !item?.id ||
      !this.eligible(item) ||
      !item.rowVersion ||
      this.busy() ||
      this.service.saving() ||
      this.stale() ||
      this.orchard !== this.service.orchardId()
    )
      return;
    const { id, rowVersion } = item;
    const generation = this.generation;
    /** @returns {boolean} Whether this action still owns the dialog. */
    const owns = (): boolean =>
      !this.destroy.destroyed &&
      this.canManage() &&
      generation === this.generation &&
      this.orchard === this.service.orchardId();
    const seasonName = this.name.value.trim();
    const reason = this.reason.value.trim();
    const endDate = formatLocalDate(this.end.value);
    const field = mode === 'close' ? 'endDate' : mode === 'cancel' ? 'reason' : 'seasonName';
    this.fieldError.set('');
    this.saving.set(true);
    try {
      let result: CropSeasonResult<unknown>;
      if (mode === 'close' && item.canClose === true) {
        if (!this.start() || !item.startDate || !endDate || endDate < item.startDate) {
          this.fieldError.set('End date must be on or after start date.');
          return;
        }
        result = await this.service.close(id, { endDate, rowVersion }, owns);
      } else if (mode === 'cancel' && item.canCancel === true) {
        if (!reason || reason.length > 500) {
          this.fieldError.set('Enter a cancellation reason of 1 to 500 characters.');
          return;
        }
        result = await this.service.cancel(id, { reason, rowVersion }, owns);
      } else if (mode === 'rename' && item.canEditSetup !== true) {
        if (!seasonName || seasonName.length > this.maxName) {
          this.fieldError.set(
            seasonName ? 'Season name must not exceed 150 characters.' : 'Season name is required.',
          );
          return;
        }
        result = await this.service.rename(id, { seasonName, rowVersion }, owns);
      } else return;
      if (!owns()) return;
      if (result.ok) {
        this.finish();
      } else if (result.error.kind !== 'discarded') {
        const error = result.error;
        this.stale.set(error.kind !== 'validation');
        if (this.stale() && this.source) this.checked.set(this.source, null);
        const message = error.fieldErrors[field];
        if (message) {
          this.fieldError.set(
            mode === 'cancel' ? 'Enter a cancellation reason of 1 to 500 characters.' : message,
          );
        }
        if (
          !result.handledGlobally &&
          (!message ||
            this.stale() ||
            error.unmappedErrors.length ||
            Object.keys(error.fieldErrors).some((key) => key !== field))
        ) {
          this.toast.show({ key: error.unmappedErrors[0] ?? error.messageKey, owns });
        }
      }
    } finally {
      if (generation === this.generation) this.saving.set(false);
      if (owns() && this.fieldError()) {
        afterNextRender(
          () => {
            if (owns() && !this.busy() && this.fieldError()) {
              this.actionForm()
                ?.nativeElement.querySelector<HTMLElement>(
                  '#season-rename, #season-end, #season-reason',
                )
                ?.focus();
            }
          },
          { injector: this.injector },
        );
      }
    }
  }
}
