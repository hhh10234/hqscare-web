import { ModalActionToastService } from '@core/notifications/modal-action-toast.service';
import { AppTableComponent } from '@shared/components/app-table/app-table';
import { AppTableCellDirective } from '@shared/components/app-table/directives/table-cell.directive';
import { DatePipe, DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import {
  AbstractControl,
  NonNullableFormBuilder,
  ReactiveFormsModule,
  ValidationErrors,
} from '@angular/forms';
import { CareTaskDetailResponse as CareTaskDetailDto } from '@api/models/care-task-detail-response';
import { PaginationMetadata } from '@api/models/pagination-metadata';
import { WorkerInvitationResponse as WorkerInvitationResponseDto } from '@api/models/worker-invitation-response';
import { WorkerRejoinAdmissionReservationResponse as WorkerRejoinAdmissionReservationDto } from '@api/models/worker-rejoin-admission-reservation-response';
import { WorkerRejoinRequestItemResponse as WorkerRejoinRequestItemDto } from '@api/models/worker-rejoin-request-item-response';
import { isValidUuid } from '@core/routing/utils/route-param.util';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { AppFormLabelComponent } from '@shared/components/app-form-label/app-form-label';
import { ModalFocus } from '@shared/directives/modal-focus/modal-focus';
import { MessageService } from 'primeng/api';
import { Button, ButtonDirective } from 'primeng/button';
import { Dialog } from 'primeng/dialog';
import { InputText } from 'primeng/inputtext';
import { Message } from 'primeng/message';
import { Select } from 'primeng/select';
import { Skeleton } from 'primeng/skeleton';
import { Tag } from 'primeng/tag';
import { Tooltip } from 'primeng/tooltip';
import { validWorkerInvitationUrl } from '../utils/worker-invitation-link.util';
import { CARE_TASK_EXECUTION_LIMITS } from '@core/care-tasks/constants/care-task.constants';
import { CareTaskFailure, WorkerCandidateOption } from '@core/care-tasks/models/care-task.model';
import { CareTaskService } from '../services/care-task.service';
import {
  canManageWorkerInvitation,
  isPendingWorkerRejoinRequest,
  resolveRejoinSeatClassLabelKey,
  resolveRejoinStatusDisplay,
  resolveReservationStatusLabelKey,
  toWorkerCandidateOptions,
} from '@core/care-tasks/utils/care-task.util';

type WorkerSelectionMode = 'select' | 'manual';

/**
 * Validator enforcing required non-whitespace string within a trimmed max length.
 *
 * @param maxLength - Maximum trimmed character count.
 * @returns {(control: AbstractControl) => ValidationErrors | null} Angular validator function.
 */
function requiredTrimmedMaxValidator(
  maxLength: number,
): (control: AbstractControl) => ValidationErrors | null {
  return (control: AbstractControl): ValidationErrors | null => {
    const raw: unknown = control.value;
    if (typeof raw !== 'string' || raw.trim().length === 0) {
      return { required: true };
    }
    return raw.trim().length > maxLength ? { maxlength: true } : null;
  };
}

/**
 * Validator enforcing a valid UUID format when a non-empty worker identifier string is supplied.
 *
 * @param control - Form control holding candidate worker UUID text.
 * @returns {ValidationErrors | null} `{ required: true }`, `{ invalidUuid: true }`, or null.
 */
function requiredUuidValidator(control: AbstractControl): ValidationErrors | null {
  const raw: unknown = control.value;
  if (typeof raw !== 'string' || raw.trim().length === 0) {
    return { required: true };
  }
  return isValidUuid(raw.trim()) ? null : { invalidUuid: true };
}

/**
 * Owner worker portal invitation management, admission seat reservation, and rejoin request queue (`UC-056 O1-O7`).
 * Mounted in `CareTaskDetail` exclusively when `detail.executionMethod === 'Worker'`.
 */
@Component({
  selector: 'app-care-task-worker-invitation-panel',
  imports: [
    AppTableComponent,
    AppTableCellDirective,
    DatePipe,
    ReactiveFormsModule,
    TranslatePipe,
    Button,
    ButtonDirective,
    Dialog,
    ModalFocus,
    InputText,
    Message,
    Select,
    Skeleton,
    Tag,
    Tooltip,
    AppFormLabelComponent,
  ],
  templateUrl: './care-task-worker-invitation-panel.html',
  host: {
    '(window:blur)': 'onWorkerQueueBlur()',
    '(window:focus)': 'onWorkerQueueReturn()',
    '(document:visibilitychange)': 'onWorkerQueueReturn()',
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CareTaskWorkerInvitationPanel {
  private readonly service = inject(CareTaskService);
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly translate = inject(TranslateService);
  private readonly messageService = inject(MessageService, { optional: true });
  private readonly modalToast = inject(ModalActionToastService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly document = inject(DOCUMENT);

  /** Loaded `Worker` care task detail DTO from parent `CareTaskDetail`. */
  readonly detail = input.required<CareTaskDetailDto>();

  /** Emits localized English success key whenever invitation or rejoin mutations succeed. */
  readonly taskMutated = output<string>();

  /** Requests silent detail reload when concurrency conflict or status change occurs. */
  readonly reloadRequested = output<void>();

  protected readonly limits = CARE_TASK_EXECUTION_LIMITS;
  protected readonly rejoinPageSummaryKey =
    'Page {{page}} of {{totalPages}} ({{totalCount}} requests)';
  protected readonly approveIdentityPromptKey =
    'Confirm matching worker identity for {{name}} ({{phone}}).';
  protected readonly denyPromptKey = 'Deny the rejoin request from {{name}} ({{phone}})?';
  protected readonly skeletonRows: readonly number[] = [0, 1];

  private destroyed = false;
  private queueWasAway = false;
  private rejoinReadPage = 1;
  private readonly checkingWorkerState = signal(false);
  private loadGeneration = 0;
  private copyGeneration = 0;
  private copyResetTimer: ReturnType<typeof setTimeout> | null = null;
  private qrGeneration = 0;
  private readonly qrTrigger = viewChild<ElementRef<HTMLButtonElement>>('qrTrigger');
  private readonly qrSource = signal<{ taskId: string; url: string } | null>(null);
  private loadedKey: string | null = null;
  private lastSyncedDetailRowVersion: string | null = null;

  protected readonly invitationLoading = signal(false);
  protected readonly invitation = signal<WorkerInvitationResponseDto | null>(null);
  protected readonly invitationError = signal<CareTaskFailure | null>(null);
  protected readonly invitationMissing = signal(false);
  protected readonly invitationActionError = signal<CareTaskFailure | null>(null);
  protected readonly submittingInvitation = signal(false);
  protected readonly copiedInvitationUrl = signal(false);
  protected readonly invitationUrlVisible = signal(false);
  protected readonly qrDataUrl = signal<string | null>(null);
  protected readonly qrError = signal(false);
  protected readonly qrLoading = signal(false);
  protected readonly shareAvailable =
    typeof navigator !== 'undefined' && typeof navigator.share === 'function';
  protected readonly invitationForTask = computed(() => {
    const invitation = this.invitation();
    const task = this.detail();
    return task.executionMethod === 'Worker' && invitation?.taskId === task.id ? invitation : null;
  });
  protected readonly activeInvitationUrl = computed(() => {
    const invitation = this.invitationForTask();
    return !this.invitationLoading() && invitation?.invitationActive
      ? validWorkerInvitationUrl(invitation.invitationUrl)
      : null;
  });
  protected readonly qrDialogVisible = computed(() => {
    const source = this.qrSource();
    return (
      source !== null &&
      source.taskId === this.detail().id &&
      source.url === this.activeInvitationUrl()
    );
  });
  protected readonly revokeDialogVisible = signal(false);
  private revokeAttempt = 0;

  protected readonly rejoinLoading = signal(false);
  protected readonly rejoinError = signal<CareTaskFailure | null>(null);
  protected readonly rejoinItems = signal<readonly WorkerRejoinRequestItemDto[]>([]);
  protected readonly rejoinMetadata = signal<PaginationMetadata | null>(null);
  protected readonly showRejoinQueue = computed(
    () =>
      this.rejoinLoading() ||
      !!this.rejoinError() ||
      (this.rejoinMetadata()?.totalCount ?? this.rejoinItems().length) > 0,
  );
  protected readonly rejoinRowOffset = computed(() => {
    const page = this.rejoinMetadata();
    return page ? (page.pageNumber - 1) * page.pageSize : 0;
  });
  protected readonly rejoinPageNumber = signal(1);
  protected readonly latestTaskRowVersion = signal<string | null>(null);

  protected readonly submittingReservation = signal(false);
  protected readonly reservationSubmitted = signal(false);
  protected readonly reservationError = signal<CareTaskFailure | null>(null);
  protected readonly activeReservation = signal<WorkerRejoinAdmissionReservationDto | null>(null);
  protected readonly reservationExpanded = signal(false);

  protected readonly workerCandidates = signal<readonly WorkerCandidateOption[]>([]);
  protected readonly workerCandidatesLoading = signal(false);
  protected readonly workerCandidatesError = signal(false);
  protected readonly mutableWorkerCandidateOptions = computed<WorkerCandidateOption[]>(() => [
    ...this.workerCandidates(),
  ]);

  protected readonly approveDialogVisible = signal(false);
  protected readonly approveTarget = signal<WorkerRejoinRequestItemDto | null>(null);
  protected readonly approveMode = signal<WorkerSelectionMode>('select');
  protected readonly canSelectWorker = computed(
    () =>
      !this.workerCandidatesLoading() &&
      !this.workerCandidatesError() &&
      this.workerCandidates().length > 0,
  );
  protected readonly approveSubmitted = signal(false);
  protected readonly approveError = signal<CareTaskFailure | null>(null);

  protected readonly denyDialogVisible = signal(false);
  protected readonly denyTarget = signal<WorkerRejoinRequestItemDto | null>(null);
  protected readonly denyError = signal<CareTaskFailure | null>(null);
  protected readonly submittingDecision = signal(false);

  readonly reservationForm = this.fb.group({
    admissionReceiptId: this.fb.control('', [
      requiredTrimmedMaxValidator(CARE_TASK_EXECUTION_LIMITS.admissionReceiptIdMaxLength),
    ]),
  });

  readonly approveSelectedForm = this.fb.group({
    selectedWorkerId: this.fb.control('', [requiredUuidValidator]),
  });

  readonly approveManualForm = this.fb.group({
    manualWorkerId: this.fb.control('', [requiredUuidValidator]),
  });

  protected readonly canManageInvitation = computed(() =>
    canManageWorkerInvitation(this.detail().status, this.detail().executionMethod),
  );
  private invitationWriteVersion = 0;
  private wasCompleted = false;
  private reservationAttempt = 0;
  protected readonly canReserve = computed(
    () =>
      this.canManageInvitation() &&
      !this.invitationLoading() &&
      !this.submittingInvitation() &&
      this.invitationForTask()?.invitationActive === true,
  );
  protected readonly effectiveTaskRowVersion = computed(
    () => this.latestTaskRowVersion() || this.detail().rowVersion,
  );
  protected readonly isBusy = computed(
    () =>
      this.submittingInvitation() ||
      this.submittingReservation() ||
      this.submittingDecision() ||
      this.checkingWorkerState() ||
      this.service.saving(),
  );

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.destroyed = true;
      this.loadGeneration++;
      this.copyGeneration++;
      this.clearCopyTimer();
      this.closeInvitationQr();
    });

    effect(() => {
      const task = this.detail();
      const reopened = this.wasCompleted && task.status === 'InProgress';
      this.wasCompleted = task.status === 'Completed';
      const key = `${task.id}|${task.executionMethod}`;
      untracked(() => {
        if (task.executionMethod !== 'Worker') {
          this.resetAllState();
          this.loadedKey = null;
          this.lastSyncedDetailRowVersion = null;
          return;
        }
        if (!this.canManageInvitation()) {
          this.resetReservation();
        }
        if (this.loadedKey !== key || reopened) {
          this.loadedKey = key;
          this.lastSyncedDetailRowVersion = task.rowVersion;
          this.resetAllState();
          this.latestTaskRowVersion.set(task.rowVersion);
          void this.loadAllWorkerData(task.id, 1);
        } else if (task.rowVersion !== this.lastSyncedDetailRowVersion) {
          this.lastSyncedDetailRowVersion = task.rowVersion;
          this.latestTaskRowVersion.set(task.rowVersion);
        } else if (!this.latestTaskRowVersion()) {
          this.latestTaskRowVersion.set(task.rowVersion);
        }
      });
    });
  }

  /**
   * Returns true when reservation/approval forms or active worker portal mutations hold unsaved edits.
   *
   * @returns {boolean} Unsaved work indicator for `HasUnsavedChanges`.
   */
  hasUnsavedChanges(): boolean {
    if (this.destroyed) {
      return false;
    }
    if (this.submittingInvitation() || this.submittingReservation() || this.submittingDecision()) {
      return true;
    }
    if (this.reservationForm.dirty) {
      return true;
    }
    if (
      this.approveDialogVisible() &&
      (this.approveSelectedForm.dirty || this.approveManualForm.dirty)
    ) {
      return true;
    }
    return false;
  }

  /** Records a departure so focus and visibility events share a single return. */
  protected onWorkerQueueBlur(): void {
    this.queueWasAway = true;
  }

  /** Reads the invitation and current queue once after the owner returns to the task. */
  protected onWorkerQueueReturn(): void {
    if (this.document.visibilityState === 'hidden') {
      this.onWorkerQueueBlur();
      return;
    }
    if (!this.queueWasAway) {
      return;
    }
    this.queueWasAway = false;
    const task = this.detail();
    if (task.executionMethod !== 'Worker' || this.isBusy()) {
      return;
    }
    const generation = this.loadGeneration;
    if (!this.invitationLoading()) {
      void this.loadInvitation(task.id, generation);
    }
    if (!this.rejoinLoading()) {
      void this.loadRejoinRequests(task.id, this.rejoinReadPage, generation);
    }
    void this.reloadWorkerCandidates();
  }

  /**
   * Rechecks the task and its worker data after a decision fails on stale state.
   * @returns {Promise<void>} Resolves once the current queue has been read.
   */
  protected async onCheckWorkerState(): Promise<void> {
    const task = this.detail();
    if (task.executionMethod !== 'Worker' || this.isBusy()) {
      return;
    }
    this.checkingWorkerState.set(true);
    this.reloadRequested.emit();
    const read = this.loadAllWorkerData(task.id, this.rejoinReadPage);
    const generation = this.loadGeneration;
    await read;
    if (this.destroyed || generation !== this.loadGeneration || this.detail().id !== task.id) {
      return;
    }
    this.checkingWorkerState.set(false);
    if (this.rejoinError()) {
      return;
    }
    if (this.shouldCheckWorkerState(this.reservationError())) {
      this.reservationError.set(null);
    }
    const approved = this.approveTarget();
    const denied = this.denyTarget();
    for (const item of this.rejoinItems()) {
      if (!isPendingWorkerRejoinRequest(item)) {
        continue;
      }
      if (
        item.requestId === approved?.requestId &&
        this.shouldCheckWorkerState(this.approveError())
      ) {
        this.approveTarget.set(item);
        this.approveError.set(null);
      }
      if (item.requestId === denied?.requestId && this.shouldCheckWorkerState(this.denyError())) {
        this.denyTarget.set(item);
        this.denyError.set(null);
      }
    }
  }

  /**
   * Retries only the failed queue read at the requested page.
   * @returns {Promise<void>} Resolves once the queue read settles.
   */
  protected async onRetryQueue(): Promise<void> {
    if (this.rejoinLoading() || this.isBusy()) {
      return;
    }
    await this.loadRejoinRequests(this.detail().id, this.rejoinReadPage, this.loadGeneration);
  }

  /**
   * Retries loading worker invitation status (`GET /api/care-tasks/{id}/worker-invitation`).
   *
   * @returns {Promise<void>} Resolves once invitation load settles.
   */
  async onRetryInvitation(): Promise<void> {
    if (this.invitationLoading() || this.isBusy()) {
      return;
    }
    await this.loadInvitation(this.detail().id, this.loadGeneration);
  }

  /**
   * Creates or returns an active worker portal invitation link (`POST /api/care-tasks/{id}/worker-invitation`).
   *
   * @returns {Promise<void>} Resolves once creation finishes.
   */
  async createOrReturnInvitation(): Promise<void> {
    const task = this.detail();
    if (!this.canManageInvitation() || this.invitationLoading() || this.isBusy()) {
      return;
    }

    this.submittingInvitation.set(true);
    this.invitationActionError.set(null);
    const capturedTaskId = task.id;
    const generation = this.loadGeneration;
    const owns = (): boolean =>
      !this.destroyed &&
      generation === this.loadGeneration &&
      this.detail().id === capturedTaskId &&
      this.detail().executionMethod === 'Worker';

    const result = await this.service.createOrReturnWorkerInvitation(
      capturedTaskId,
      this.effectiveTaskRowVersion(),
      owns,
    );
    if (!owns()) {
      return;
    }
    this.submittingInvitation.set(false);

    if (result.ok) {
      this.updateInvitation(result.value);
      this.invitationMissing.set(false);
      this.invitationError.set(null);
      if (result.value.taskId !== capturedTaskId) {
        return;
      }
      this.invitationWriteVersion++;
      this.latestTaskRowVersion.set(result.value.rowVersion);
      const successKey = 'Worker invitation link is active.';
      this.notifySuccessToast(successKey);
      this.taskMutated.emit(successKey);
      return;
    }

    if (result.error.kind === 'discarded') {
      return;
    }
    this.invitationActionError.set(result.error);
  }

  /**
   * Copies the active invitation URL to the system clipboard while guarding destruction/task switch.
   *
   * @returns {Promise<void>} Resolves once clipboard write finishes.
   */
  async copyInvitationUrl(): Promise<void> {
    const url = this.activeInvitationUrl();
    if (
      !url ||
      this.isBusy() ||
      typeof navigator === 'undefined' ||
      !navigator.clipboard?.writeText
    ) {
      return;
    }
    const capturedGen = ++this.copyGeneration;
    const capturedTaskId = this.detail().id;

    try {
      await navigator.clipboard.writeText(url);
      if (
        this.destroyed ||
        capturedGen !== this.copyGeneration ||
        this.detail().id !== capturedTaskId ||
        this.activeInvitationUrl() !== url
      ) {
        return;
      }
      this.copiedInvitationUrl.set(true);
      this.clearCopyTimer();
      this.copyResetTimer = setTimeout(() => {
        if (!this.destroyed && capturedGen === this.copyGeneration) {
          this.copiedInvitationUrl.set(false);
        }
      }, 2000);
    } catch {
      // Clipboard API rejected (e.g. insecure context or denied permission); leave copied false silently.
    }
  }

  /**
   * Shares the current active invitation through the browser share sheet.
   * @returns {Promise<void>} Resolves after the browser share attempt.
   */
  async shareInvitationUrl(): Promise<void> {
    const url = this.activeInvitationUrl();
    if (!url || !this.shareAvailable || this.isBusy()) {
      return;
    }
    try {
      await navigator.share({ url });
    } catch {
      // User cancellation and unavailable share targets require no state change.
    }
  }

  /**
   * Toggles the full invitation URL without exposing it in the default view.
   */
  toggleInvitationUrl(): void {
    if (this.activeInvitationUrl() && !this.isBusy()) {
      this.invitationUrlVisible.update((visible) => !visible);
    }
  }

  /**
   * Opens the dialog immediately and generates its QR image locally for the current invitation.
   * @returns {Promise<void>} Resolves once this generation attempt settles.
   */
  async showInvitationQr(): Promise<void> {
    const url = this.activeInvitationUrl();
    if (!url || this.isBusy() || this.qrDialogVisible()) {
      return;
    }

    const generation = ++this.qrGeneration;
    this.qrDataUrl.set(null);
    this.qrError.set(false);
    this.qrLoading.set(true);
    this.qrSource.set({ taskId: this.detail().id, url });
    /**
     * Checks whether this QR request can still update the dialog.
     * @returns {boolean} True when this generation still owns the visible QR dialog.
     */
    const owns = (): boolean =>
      !this.destroyed && generation === this.qrGeneration && this.qrDialogVisible();

    try {
      const qrcode = await this.loadQrGenerator();
      if (!owns()) {
        return;
      }
      const qr = qrcode(0, 'M');
      qr.addData(url);
      qr.make();
      const moduleSize = 5;
      const quietZoneModules = 4;
      this.qrDataUrl.set(qr.createDataURL(moduleSize, moduleSize * quietZoneModules));
    } catch {
      if (owns()) {
        this.qrError.set(true);
      }
    } finally {
      if (owns()) {
        this.qrLoading.set(false);
      }
    }
  }

  /** Closes the modal and invalidates any unfinished generation before it can update the UI. */
  protected closeInvitationQr(): void {
    this.qrGeneration++;
    this.qrSource.set(null);
    this.qrDataUrl.set(null);
    this.qrError.set(false);
    this.qrLoading.set(false);
  }

  /** Restores focus after the dialog leaves if its trigger is still available. */
  protected restoreQrTriggerFocus(): void {
    if (!this.qrDialogVisible()) {
      this.qrTrigger()?.nativeElement.focus();
    }
  }

  /**
   * Loads the client-side generator on demand.
   * @returns {Promise<typeof import('qrcode-generator')>} The QR generator factory.
   */
  private async loadQrGenerator(): Promise<typeof import('qrcode-generator')> {
    const { default: qrcode } = await import('qrcode-generator');
    return qrcode;
  }

  /**
   * Opens the confirmation modal before revoking an active worker invitation.
   *
   * @returns {void}
   */
  openRevokeDialog(): void {
    if (!this.invitationForTask()?.invitationActive || this.invitationLoading() || this.isBusy()) {
      return;
    }
    this.invitationActionError.set(null);
    this.revokeAttempt++;
    this.revokeDialogVisible.set(true);
  }

  /**
   * Updates revoke modal visibility unless a revocation request is currently in flight.
   *
   * @param visible - Target visibility state.
   * @returns {void}
   */
  onRevokeDialogVisibleChange(visible: boolean): void {
    if (!visible && this.submittingInvitation()) {
      return;
    }
    this.revokeDialogVisible.set(visible);
  }

  /**
   * Revokes the active worker portal invitation (`POST /api/care-tasks/{id}/worker-invitation/revoke`).
   *
   * @returns {Promise<void>} Resolves once revocation completes.
   */
  async confirmRevokeInvitation(): Promise<void> {
    const task = this.detail();
    if (!this.invitationForTask()?.invitationActive || this.invitationLoading() || this.isBusy()) {
      return;
    }

    this.submittingInvitation.set(true);
    this.invitationActionError.set(null);
    const attempt = ++this.revokeAttempt;
    const capturedTaskId = task.id;
    const generation = this.loadGeneration;
    const owns = (): boolean =>
      !this.destroyed &&
      generation === this.loadGeneration &&
      this.detail().id === capturedTaskId &&
      this.detail().executionMethod === 'Worker';

    const result = await this.service.revokeWorkerInvitation(
      capturedTaskId,
      this.effectiveTaskRowVersion(),
      owns,
    );
    if (!owns()) {
      return;
    }
    this.submittingInvitation.set(false);

    if (result.ok) {
      this.revokeDialogVisible.set(false);
      this.updateInvitation(null);
      this.invitationMissing.set(true);
      this.latestTaskRowVersion.set(result.value.rowVersion);
      const successKey = 'Worker invitation has been revoked.';
      this.notifySuccessToast(successKey);
      this.taskMutated.emit(successKey);
      return;
    }

    this.revokeDialogVisible.set(false);
    const failure = result.error;
    if (failure.kind === 'discarded') {
      this.updateInvitation(null);
      return;
    }
    if (failure.kind === 'conflict' || failure.kind === 'invalidTransition') {
      this.invitationActionError.set(failure);
      await this.loadInvitation(capturedTaskId, generation);
    } else if (
      failure.kind === 'invitationNotFound' ||
      failure.kind === 'invitationNotAllowed' ||
      failure.kind === 'requestNotPending' ||
      failure.uncertain
    ) {
      this.updateInvitation(null);
      this.invitationActionError.set(failure);
    } else if (!result.globallyHandled) {
      this.modalToast.show({
        key: failure.messageKey,
        traceId: failure.traceId,
        owns: () => owns() && attempt === this.revokeAttempt,
      });
    }
  }

  /**
   * Reserves an owner rejoin admission seat using `admissionReceiptId` and `taskRowVersion`
   * (`POST /api/care-tasks/{id}/worker-rejoin-admission-reservations`).
   *
   * @returns {Promise<void>} Resolves once reservation completes.
   */
  async submitReservation(): Promise<void> {
    const invitation = this.invitationForTask();
    if (
      !invitation ||
      !this.canReserve() ||
      !this.reservationExpanded() ||
      this.isBusy() ||
      this.destroyed
    ) {
      return;
    }

    const attempt = ++this.reservationAttempt;
    const capturedTaskId = invitation.taskId;
    const owns = (): boolean =>
      !this.destroyed &&
      this.reservationAttempt === attempt &&
      this.canReserve() &&
      this.detail().id === capturedTaskId &&
      this.invitationForTask()?.generation === invitation.generation;

    this.reservationSubmitted.set(true);
    this.reservationError.set(null);
    this.reservationForm.markAllAsTouched();
    if (this.reservationForm.invalid || !owns() || !this.reservationExpanded() || this.isBusy()) {
      return;
    }

    this.submittingReservation.set(true);
    const receiptId = this.reservationForm.controls.admissionReceiptId.value.trim();

    const result = await this.service.reserveWorkerRejoinAdmission(
      capturedTaskId,
      {
        admissionReceiptId: receiptId,
        taskRowVersion: this.effectiveTaskRowVersion(),
      },
      owns,
    );
    if (!owns()) {
      return;
    }
    this.submittingReservation.set(false);

    if (result.ok) {
      if (result.value.taskId !== capturedTaskId) {
        return;
      }
      this.activeReservation.set(result.value);
      this.latestTaskRowVersion.set(result.value.taskRowVersion);
      this.reservationSubmitted.set(false);
      this.reservationForm.reset({ admissionReceiptId: '' });
      this.reservationForm.markAsPristine();
      const successKey = 'Admission seat reserved for the worker rejoin receipt.';
      this.notifySuccessToast(successKey);
      this.taskMutated.emit(successKey);
      void this.loadRejoinRequests(capturedTaskId, this.rejoinPageNumber(), this.loadGeneration);
      return;
    }

    if (result.error.kind === 'discarded') {
      return;
    }
    const failure = result.error;
    if (failure.kind === 'invitationNotFound' || failure.kind === 'invitationNotAllowed') {
      this.updateInvitation(null);
      this.invitationActionError.set(failure);
      return;
    }
    this.reservationError.set(failure);
    if (failure.kind === 'conflict' || failure.kind === 'invalidTransition') {
      await this.loadInvitation(capturedTaskId, this.loadGeneration);
    }
  }

  /**
   * Navigates to the previous or next rejoin queue page.
   *
   * @param delta - Page delta (`-1` or `+1`).
   * @returns {Promise<void>} Resolves once target page finishes loading.
   */
  async goToRejoinPage(delta: -1 | 1): Promise<void> {
    const nextPage = this.rejoinPageNumber() + delta;
    if (nextPage < 1 || this.rejoinLoading()) {
      return;
    }
    const totalPages = Math.max(1, this.rejoinMetadata()?.totalPages ?? 1);
    if (delta === 1 && nextPage > totalPages) {
      return;
    }
    await this.loadRejoinRequests(
      this.detail().id,
      Math.min(nextPage, totalPages),
      this.loadGeneration,
    );
  }

  /**
   * Opens a pending request in selection mode and keeps drafts when reopening that request.
   *
   * @param item - Target pending rejoin request item.
   * @returns {void}
   */
  openApproveDialog(item: WorkerRejoinRequestItemDto): void {
    if (!isPendingWorkerRejoinRequest(item) || this.isBusy()) {
      return;
    }
    const sameRequest = this.approveTarget()?.requestId === item.requestId;
    this.approveTarget.set(item);
    this.approveSubmitted.set(false);
    this.approveError.set(null);
    if (!sameRequest) {
      this.approveSelectedForm.reset({ selectedWorkerId: '' });
      this.approveManualForm.reset({ manualWorkerId: '' });
    }
    this.approveMode.set('select');
    this.approveDialogVisible.set(true);
    void this.reloadWorkerCandidates();
  }

  /**
   * Switches between selecting a worker from `TaskLaborCostDto.workers[]` and entering a UUID manually.
   *
   * @param mode - Selected worker picker mode.
   */
  onApproveModeChange(mode: WorkerSelectionMode): void {
    if (!this.approveDialogVisible() || this.isBusy()) {
      return;
    }
    if (this.approveMode() === mode) {
      return;
    }
    this.approveMode.set(mode);
    this.approveSubmitted.set(false);
    if (!this.shouldCheckWorkerState(this.approveError())) {
      this.approveError.set(null);
    }
    if (mode === 'select') {
      void this.reloadWorkerCandidates();
    }
  }

  /**
   * Reloads the confirmed workers without resetting the approval dialog or refreshing the queue.
   * @returns {Promise<void>} Resolves once the worker list settles.
   */
  async reloadWorkerCandidates(): Promise<void> {
    if (
      this.detail().executionMethod !== 'Worker' ||
      this.workerCandidatesLoading() ||
      this.isBusy()
    ) {
      return;
    }
    await this.loadWorkerCandidates(this.detail().id, this.loadGeneration);
  }

  /**
   * Closes the approve rejoin dialog unless an approve call is in flight.
   *
   * @param visible - Requested visibility flag.
   * @returns {void}
   */
  onApproveDialogVisibleChange(visible: boolean): void {
    if (!visible && this.submittingDecision()) {
      return;
    }
    this.approveDialogVisible.set(visible);
    if (!visible) {
      this.approveSelectedForm.markAsPristine();
      this.approveManualForm.markAsPristine();
      this.approveError.set(null);
    }
  }

  /**
   * Approves a pending worker rejoin request with both `requestRowVersion` and `taskRowVersion`
   * (`POST /api/care-tasks/{id}/worker-rejoin-requests/{requestId}/approve`).
   *
   * @returns {Promise<void>} Resolves once decision settles.
   */
  async confirmApproveRejoin(): Promise<void> {
    const target = this.approveTarget();
    const task = this.detail();
    if (
      !target ||
      !this.approveDialogVisible() ||
      !isPendingWorkerRejoinRequest(target) ||
      this.shouldCheckWorkerState(this.approveError()) ||
      this.isBusy()
    ) {
      return;
    }

    const selectingWorker = this.approveMode() === 'select';
    if (selectingWorker && !this.canSelectWorker()) {
      return;
    }
    this.approveSubmitted.set(true);
    this.approveError.set(null);

    const activeForm = selectingWorker ? this.approveSelectedForm : this.approveManualForm;
    activeForm.markAllAsTouched();
    if (activeForm.invalid) {
      return;
    }

    const selectedWorkerId = selectingWorker
      ? this.approveSelectedForm.controls.selectedWorkerId.value.trim()
      : this.approveManualForm.controls.manualWorkerId.value.trim();
    if (
      selectingWorker &&
      !this.workerCandidates().some((worker) => worker.value === selectedWorkerId)
    ) {
      return;
    }

    this.submittingDecision.set(true);
    const capturedTaskId = task.id;
    const owns = (): boolean => !this.destroyed && this.detail().id === capturedTaskId;
    const taskRv = this.latestTaskRowVersion() || target.taskRowVersion || task.rowVersion;

    const result = await this.service.approveWorkerRejoinRequest(
      capturedTaskId,
      target.requestId,
      {
        selectedWorkerId,
        requestRowVersion: target.requestRowVersion,
        taskRowVersion: taskRv,
      },
      owns,
    );
    if (!owns()) {
      return;
    }
    this.submittingDecision.set(false);

    if (result.ok) {
      this.latestTaskRowVersion.set(result.value.taskRowVersion);
      this.approveDialogVisible.set(false);
      this.approveTarget.set(null);
      this.approveSelectedForm.markAsPristine();
      this.approveManualForm.markAsPristine();
      const successKey = 'Worker rejoin request approved.';
      this.notifySuccessToast(successKey);
      this.taskMutated.emit(successKey);
      await this.loadAllWorkerData(capturedTaskId, this.rejoinPageNumber());
      return;
    }

    if (result.error.kind === 'discarded') {
      return;
    }
    this.approveError.set(result.error);
    if (
      !result.globallyHandled &&
      !this.shouldCheckWorkerState(result.error) &&
      Object.keys(result.error.fieldErrors).length === 0
    ) {
      const failure = result.error;
      this.modalToast.show({
        key: failure.messageKey,
        traceId: failure.traceId,
        owns: () => owns() && this.approveError() === failure && this.approveDialogVisible(),
      });
    }
  }

  /**
   * Opens the confirmation modal before denying a pending rejoin request.
   *
   * @param item - Pending rejoin request item.
   * @returns {void}
   */
  openDenyDialog(item: WorkerRejoinRequestItemDto): void {
    if (!isPendingWorkerRejoinRequest(item) || this.isBusy()) {
      return;
    }
    this.denyTarget.set(item);
    this.denyError.set(null);
    this.denyDialogVisible.set(true);
  }

  /**
   * Updates deny modal visibility unless a deny call is currently running.
   *
   * @param visible - Requested visibility flag.
   * @returns {void}
   */
  onDenyDialogVisibleChange(visible: boolean): void {
    if (!visible && this.submittingDecision()) {
      return;
    }
    this.denyDialogVisible.set(visible);
    if (!visible) {
      this.denyError.set(null);
    }
  }

  /**
   * Denies a pending worker rejoin request with both `requestRowVersion` and `taskRowVersion`
   * (`POST /api/care-tasks/{id}/worker-rejoin-requests/{requestId}/deny`).
   *
   * @returns {Promise<void>} Resolves once decision settles.
   */
  async confirmDenyRejoin(): Promise<void> {
    const target = this.denyTarget();
    const task = this.detail();
    if (!target || this.shouldCheckWorkerState(this.denyError()) || this.isBusy()) {
      return;
    }

    this.submittingDecision.set(true);
    this.denyError.set(null);
    const capturedTaskId = task.id;
    const owns = (): boolean => !this.destroyed && this.detail().id === capturedTaskId;
    const taskRv = this.latestTaskRowVersion() || target.taskRowVersion || task.rowVersion;

    const result = await this.service.denyWorkerRejoinRequest(
      capturedTaskId,
      target.requestId,
      {
        requestRowVersion: target.requestRowVersion,
        taskRowVersion: taskRv,
      },
      owns,
    );
    if (!owns()) {
      return;
    }
    this.submittingDecision.set(false);

    if (result.ok) {
      this.latestTaskRowVersion.set(result.value.taskRowVersion);
      this.denyDialogVisible.set(false);
      this.denyTarget.set(null);
      const successKey = 'Worker rejoin request denied.';
      this.notifySuccessToast(successKey);
      this.taskMutated.emit(successKey);
      await this.loadRejoinRequests(capturedTaskId, this.rejoinPageNumber(), this.loadGeneration);
      return;
    }

    if (result.error.kind === 'discarded') {
      return;
    }
    this.denyError.set(result.error);
    if (
      !result.globallyHandled &&
      !this.shouldCheckWorkerState(result.error) &&
      Object.keys(result.error.fieldErrors).length === 0
    ) {
      const failure = result.error;
      this.modalToast.show({
        key: failure.messageKey,
        traceId: failure.traceId,
        owns: () => owns() && this.denyError() === failure && this.denyDialogVisible(),
      });
    }
  }

  /**
   * Resolves PrimeNG Tag label and severity for a rejoin request status token.
   *
   * @param status - Rejoin status string.
   * @returns {{ labelKey: string; severity: 'success' | 'info' | 'warn' | 'secondary' | 'danger' | 'contrast' }} Status badge props.
   */
  protected getRejoinStatusDisplay(status: string | null | undefined) {
    return resolveRejoinStatusDisplay(status);
  }

  /**
   * Resolves localized label key for a rejoin seat class.
   *
   * @param seatClass - Seat class string.
   * @returns {string} Localized seat class label key.
   */
  protected getSeatClassLabel(seatClass: string | null | undefined): string {
    return resolveRejoinSeatClassLabelKey(seatClass);
  }

  /**
   * Resolves localized label key for a rejoin admission reservation status.
   *
   * @param status - Reservation status string.
   * @returns {string} Localized reservation status label key.
   */
  protected getReservationStatusLabel(status: string | null | undefined): string {
    return resolveReservationStatusLabelKey(status);
  }

  /**
   * Returns true when a rejoin request is eligible for owner approve/deny buttons (`status === 'Pending'`).
   *
   * @param item - Rejoin request item DTO.
   * @returns {boolean} True when pending owner decision.
   */
  protected isPendingRequest(item: WorkerRejoinRequestItemDto): boolean {
    return isPendingWorkerRejoinRequest(item);
  }

  /**
   * Returns validation/server error key for `admissionReceiptId`.
   *
   * @returns {string | null} Localized error key or null.
   */
  protected getReservationReceiptError(): string | null {
    const ctrl = this.reservationForm.controls.admissionReceiptId;
    if (ctrl.invalid && (ctrl.touched || ctrl.dirty || this.reservationSubmitted())) {
      if (ctrl.errors?.['required']) {
        return 'Admission receipt ID is required.';
      }
      if (ctrl.errors?.['maxlength']) {
        return 'Admission receipt ID must not exceed 128 characters.';
      }
    }
    return this.reservationError()?.fieldErrors['admissionReceiptId'] ?? null;
  }

  /**
   * Returns validation/server error key for the active `selectedWorkerId` control in Approve dialog.
   *
   * @returns {string | null} Localized error key or null.
   */
  protected getApproveWorkerError(): string | null {
    const ctrl =
      this.approveMode() === 'select'
        ? this.approveSelectedForm.controls.selectedWorkerId
        : this.approveManualForm.controls.manualWorkerId;
    if (ctrl.invalid && (ctrl.touched || ctrl.dirty || this.approveSubmitted())) {
      if (ctrl.errors?.['required']) {
        return 'Select or enter a valid worker ID to approve this rejoin request.';
      }
      if (ctrl.errors?.['invalidUuid']) {
        return 'Enter a valid worker UUID.';
      }
    }
    return this.approveError()?.fieldErrors['selectedWorkerId'] ?? null;
  }

  /**
   * Returns true when a worker portal failure reflects stale rowVersion or expired/decided request.
   *
   * @param failure - Structured failure payload.
   * @returns {boolean} Whether the owner must recheck the server state.
   */
  protected shouldCheckWorkerState(failure: CareTaskFailure | null): boolean {
    return (
      failure?.kind === 'conflict' ||
      failure?.kind === 'invalidTransition' ||
      failure?.kind === 'requestNotPending'
    );
  }

  /**
   * Loads invitation, rejoin queue page, and worker candidate options in parallel for the current task.
   *
   * @param taskId - Care task UUID.
   * @param pageNumber - Rejoin queue page number.
   * @returns {Promise<void>} Resolves after all initial reads settle.
   */
  private async loadAllWorkerData(taskId: string, pageNumber: number): Promise<void> {
    const gen = ++this.loadGeneration;
    await Promise.all([
      this.loadInvitation(taskId, gen),
      this.loadRejoinRequests(taskId, pageNumber, gen),
      this.loadWorkerCandidates(taskId, gen),
    ]);
  }

  /**
   * Loads worker invitation state; handles `404 WorkerPortal.InvitationNotFound` as silent empty state.
   *
   * @param taskId - Care task UUID.
   * @param expectedGen - Load generation token.
   * @returns {Promise<void>} Resolves once invitation state updates.
   */
  private async loadInvitation(taskId: string, expectedGen: number): Promise<void> {
    this.closeInvitationQr();
    this.invitationLoading.set(true);
    this.invitationError.set(null);

    const owns = (): boolean =>
      !this.destroyed &&
      this.loadGeneration === expectedGen &&
      this.detail().id === taskId &&
      this.detail().executionMethod === 'Worker';
    const result = await this.service.getWorkerInvitation(taskId, owns);
    if (!owns()) {
      return;
    }
    this.invitationLoading.set(false);

    if (result.ok) {
      this.updateInvitation(result.value);
      this.invitationMissing.set(false);
      this.invitationError.set(null);
      if (result.value.taskId === taskId) {
        this.invitationActionError.set(null);
        this.latestTaskRowVersion.set(result.value.rowVersion);
      }
      return;
    }

    this.updateInvitation(null);
    this.invitationMissing.set(false);
    if (result.error.kind === 'discarded') {
      return;
    }
    if (result.error.kind === 'invitationNotFound') {
      this.invitationActionError.set(null);
      this.invitationMissing.set(true);
      this.invitationError.set(null);
      return;
    }

    this.invitationError.set(result.error);
  }

  /**
   * Loads one page of worker rejoin requests via `invoke$Response` and stores `X-Task-RowVersion`.
   *
   * @param taskId - Care task UUID.
   * @param pageNumber - 1-based page number.
   * @param expectedGen - Load generation token.
   * @returns {Promise<void>} Resolves once queue signals update.
   */
  private async loadRejoinRequests(
    taskId: string,
    pageNumber: number,
    expectedGen: number,
  ): Promise<void> {
    this.rejoinReadPage = pageNumber;
    this.rejoinLoading.set(true);
    this.rejoinError.set(null);

    const owns = (): boolean =>
      !this.destroyed &&
      this.loadGeneration === expectedGen &&
      this.detail().id === taskId &&
      this.detail().executionMethod === 'Worker';
    const versionAtRead = this.invitationWriteVersion;
    const result = await this.service.getWorkerRejoinRequests(
      taskId,
      pageNumber,
      CARE_TASK_EXECUTION_LIMITS.rejoinQueuePageSize,
      this.detail().rowVersion,
      owns,
    );
    if (!owns()) {
      return;
    }
    this.rejoinLoading.set(false);

    if (result.ok) {
      this.rejoinItems.set(result.value.page.items);
      this.rejoinMetadata.set(result.value.page.metadata);
      this.rejoinPageNumber.set(result.value.page.metadata.pageNumber);
      if (result.value.taskRowVersion && versionAtRead === this.invitationWriteVersion) {
        this.latestTaskRowVersion.set(result.value.taskRowVersion);
      }
      return;
    }

    if (result.error.kind === 'discarded') {
      return;
    }
    this.rejoinError.set(result.error);
  }

  /**
   * Fetches worker candidate options from `CareTasks_GetLaborCost` for Approve dialog dropdown.
   *
   * @param taskId - Care task UUID.
   * @param expectedGen - Load generation token.
   * @returns {Promise<void>} Resolves once worker candidate options update.
   */
  private async loadWorkerCandidates(taskId: string, expectedGen: number): Promise<void> {
    this.workerCandidatesLoading.set(true);
    this.workerCandidatesError.set(false);
    const owns = (): boolean =>
      !this.destroyed &&
      this.loadGeneration === expectedGen &&
      this.detail().id === taskId &&
      this.detail().executionMethod === 'Worker';
    const result = await this.service.getLaborCost(taskId, owns);
    if (!owns()) {
      return;
    }
    this.workerCandidatesLoading.set(false);
    if (result.ok && result.value.taskId === taskId) {
      const joinedWorkers = result.value.workers.filter(
        (worker) => worker.joinedAt && worker.workerId && isValidUuid(worker.workerId),
      );
      const candidates = toWorkerCandidateOptions({ ...result.value, workers: joinedWorkers });
      const selected = this.approveSelectedForm.controls.selectedWorkerId;
      if (selected.value && !candidates.some((worker) => worker.value === selected.value)) {
        selected.reset('');
      }
      this.workerCandidates.set(candidates);
    } else if (result.ok || result.error.kind !== 'discarded') {
      this.workerCandidates.set([]);
      this.workerCandidatesError.set(true);
    }
  }

  /**
   * Invalidates displayed and pending sharing results when the invitation changes.
   * @param invitation - Current invitation response, or null when it is unavailable.
   */
  private updateInvitation(invitation: WorkerInvitationResponseDto | null): void {
    const previous = this.invitation();
    const identityChanged =
      previous?.taskId !== invitation?.taskId || previous?.generation !== invitation?.generation;
    if (
      identityChanged ||
      invitation?.invitationActive !== true ||
      invitation.taskId !== this.detail().id ||
      !this.canManageInvitation()
    ) {
      this.resetReservation();
    }
    if (
      identityChanged ||
      previous?.invitationActive !== invitation?.invitationActive ||
      previous?.invitationUrl !== invitation?.invitationUrl
    ) {
      this.resetInvitationSharing();
    }
    this.invitation.set(invitation);
  }

  /** Clears visible sharing data and invalidates pending clipboard and QR feedback. */
  private resetInvitationSharing(): void {
    this.copyGeneration++;
    this.clearCopyTimer();
    this.copiedInvitationUrl.set(false);
    this.invitationUrlVisible.set(false);
    this.closeInvitationQr();
  }

  /**
   * Clears any pending clipboard feedback timeout safely.
   *
   * @returns {void}
   */
  private clearCopyTimer(): void {
    if (this.copyResetTimer !== null) {
      clearTimeout(this.copyResetTimer);
      this.copyResetTimer = null;
    }
  }

  /**
   * Emits a success toast when global `MessageService` is available.
   *
   * @param messageKey - English translation key for toast detail.
   * @returns {void}
   */
  private notifySuccessToast(messageKey: string): void {
    if (!this.messageService) {
      return;
    }
    this.messageService.add({
      severity: 'success',
      summary: this.translate.instant('Success'),
      detail: this.translate.instant(messageKey),
    });
  }

  /**
   * Invalidates pending submissions and clears the invitation-specific form.
   *
   * @returns {void} Nothing.
   */
  private resetReservation(): void {
    this.reservationAttempt++;
    this.submittingReservation.set(false);
    this.reservationSubmitted.set(false);
    this.reservationError.set(null);
    this.activeReservation.set(null);
    this.reservationExpanded.set(false);
    this.reservationForm.reset({ admissionReceiptId: '' });
  }

  /**
   * Clears invitation, rejoin queue, reservation, and modal state when switching tasks or execution methods.
   *
   * @returns {void}
   */
  private resetAllState(): void {
    this.loadGeneration++;
    this.resetInvitationSharing();
    this.invitationLoading.set(false);
    this.invitation.set(null);
    this.invitationError.set(null);
    this.invitationMissing.set(false);
    this.invitationActionError.set(null);
    this.submittingInvitation.set(false);
    this.revokeDialogVisible.set(false);
    this.rejoinLoading.set(false);
    this.rejoinError.set(null);
    this.rejoinItems.set([]);
    this.rejoinMetadata.set(null);
    this.rejoinPageNumber.set(1);
    this.rejoinReadPage = 1;
    this.checkingWorkerState.set(false);
    this.queueWasAway = false;
    this.latestTaskRowVersion.set(null);
    this.resetReservation();
    this.workerCandidates.set([]);
    this.workerCandidatesLoading.set(false);
    this.workerCandidatesError.set(false);
    this.approveDialogVisible.set(false);
    this.approveTarget.set(null);
    this.approveError.set(null);
    this.approveSelectedForm.reset({ selectedWorkerId: '' });
    this.approveManualForm.reset({ manualWorkerId: '' });
    this.denyDialogVisible.set(false);
    this.denyTarget.set(null);
    this.denyError.set(null);
    this.submittingDecision.set(false);
  }
}
