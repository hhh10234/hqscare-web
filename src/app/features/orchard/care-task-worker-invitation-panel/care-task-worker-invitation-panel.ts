import { DatePipe } from '@angular/common';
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
} from '@angular/core';
import {
  AbstractControl,
  FormsModule,
  NonNullableFormBuilder,
  ReactiveFormsModule,
  ValidationErrors,
} from '@angular/forms';
import { CareTaskDetailDto } from '@api/models/care-task-detail-dto';
import { PaginationMetadata } from '@api/models/pagination-metadata';
import { WorkerInvitationResponseDto } from '@api/models/worker-invitation-response-dto';
import { WorkerRejoinAdmissionReservationDto } from '@api/models/worker-rejoin-admission-reservation-dto';
import { WorkerRejoinRequestItemDto } from '@api/models/worker-rejoin-request-item-dto';
import { isValidUuid } from '@core/routing/utils/route-param.util';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { AppFormLabelComponent } from '@shared/components/app-form-label/app-form-label';
import { MessageService } from 'primeng/api';
import { Button } from 'primeng/button';
import { Dialog } from 'primeng/dialog';
import { InputText } from 'primeng/inputtext';
import { Message } from 'primeng/message';
import { Select } from 'primeng/select';
import { SelectButton } from 'primeng/selectbutton';
import { Skeleton } from 'primeng/skeleton';
import { Tag } from 'primeng/tag';
import { Tooltip } from 'primeng/tooltip';
import { CARE_TASK_EXECUTION_LIMITS } from '../constants/care-task.constants';
import { CareTaskFailure, WorkerCandidateOption } from '../models/care-task.model';
import { CareTaskService } from '../services/care-task.service';
import {
  canManageWorkerInvitation,
  isPendingWorkerRejoinRequest,
  resolveRejoinSeatClassLabelKey,
  resolveRejoinStatusDisplay,
  resolveReservationStatusLabelKey,
  toWorkerCandidateOptions,
} from '../utils/care-task.util';

type WorkerSelectionMode = 'select' | 'manual';

interface WorkerSelectModeOption {
  readonly value: WorkerSelectionMode;
  readonly label: string;
}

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
    DatePipe,
    FormsModule,
    ReactiveFormsModule,
    TranslatePipe,
    Button,
    Dialog,
    InputText,
    Message,
    Select,
    SelectButton,
    Skeleton,
    Tag,
    Tooltip,
    AppFormLabelComponent,
  ],
  templateUrl: './care-task-worker-invitation-panel.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CareTaskWorkerInvitationPanel {
  private readonly service = inject(CareTaskService);
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly translate = inject(TranslateService);
  private readonly messageService = inject(MessageService, { optional: true });
  private readonly destroyRef = inject(DestroyRef);

  /** Loaded `Worker` care task detail DTO from parent `CareTaskDetail`. */
  readonly detail = input.required<CareTaskDetailDto>();

  /** Emits localized English success key whenever invitation or rejoin mutations succeed. */
  readonly taskMutated = output<string>();

  /** Requests silent detail reload when concurrency conflict or status change occurs. */
  readonly reloadRequested = output<void>();

  protected readonly limits = CARE_TASK_EXECUTION_LIMITS;
  protected readonly traceIdKey = 'Trace ID: {{traceId}}';
  protected readonly generationKey = 'Generation #{{generation}}';
  protected readonly rejoinPageSummaryKey =
    'Page {{page}} of {{totalPages}} ({{totalCount}} requests)';
  protected readonly approveIdentityPromptKey =
    'Confirm matching worker identity for {{name}} ({{phone}}).';
  protected readonly denyPromptKey = 'Deny the rejoin request from {{name}} ({{phone}})?';
  protected readonly skeletonRows: readonly number[] = [0, 1];

  private destroyed = false;
  private loadGeneration = 0;
  private copyGeneration = 0;
  private copyResetTimer: ReturnType<typeof setTimeout> | null = null;
  private loadedKey: string | null = null;
  private lastSyncedDetailRowVersion: string | null = null;

  protected readonly invitationLoading = signal(false);
  protected readonly invitation = signal<WorkerInvitationResponseDto | null>(null);
  protected readonly invitationError = signal<CareTaskFailure | null>(null);
  protected readonly invitationMissing = signal(false);
  protected readonly invitationActionError = signal<CareTaskFailure | null>(null);
  protected readonly submittingInvitation = signal(false);
  protected readonly copiedInvitationUrl = signal(false);
  protected readonly revokeDialogVisible = signal(false);

  protected readonly rejoinLoading = signal(false);
  protected readonly rejoinError = signal<CareTaskFailure | null>(null);
  protected readonly rejoinItems = signal<readonly WorkerRejoinRequestItemDto[]>([]);
  protected readonly rejoinMetadata = signal<PaginationMetadata | null>(null);
  protected readonly rejoinPageNumber = signal(1);
  protected readonly latestTaskRowVersion = signal<string | null>(null);

  protected readonly submittingReservation = signal(false);
  protected readonly reservationSubmitted = signal(false);
  protected readonly reservationError = signal<CareTaskFailure | null>(null);
  protected readonly activeReservation = signal<WorkerRejoinAdmissionReservationDto | null>(null);

  protected readonly workerCandidates = signal<readonly WorkerCandidateOption[]>([]);
  protected readonly mutableWorkerCandidateOptions = computed<WorkerCandidateOption[]>(() => [
    ...this.workerCandidates(),
  ]);

  protected readonly approveDialogVisible = signal(false);
  protected readonly approveTarget = signal<WorkerRejoinRequestItemDto | null>(null);
  protected readonly approveMode = signal<WorkerSelectionMode>('manual');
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
  protected readonly effectiveTaskRowVersion = computed(
    () => this.latestTaskRowVersion() || this.detail().rowVersion,
  );
  protected readonly mutableApproveModeOptions = computed<WorkerSelectModeOption[]>(() => [
    {
      value: 'select',
      label: this.translate.instant('Choose from task workers'),
    },
    {
      value: 'manual',
      label: this.translate.instant('Enter worker UUID'),
    },
  ]);
  protected readonly isBusy = computed(
    () =>
      this.submittingInvitation() ||
      this.submittingReservation() ||
      this.submittingDecision() ||
      this.service.saving(),
  );

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.destroyed = true;
      this.loadGeneration++;
      this.copyGeneration++;
      this.clearCopyTimer();
    });

    effect(() => {
      const task = this.detail();
      const key = `${task.id}|${task.executionMethod}`;
      untracked(() => {
        if (task.executionMethod !== 'Worker') {
          this.resetAllState();
          this.loadedKey = null;
          this.lastSyncedDetailRowVersion = null;
          return;
        }
        if (this.loadedKey !== key) {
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

  /**
   * Reloads invitation, rejoin request queue, and worker candidate lists cleanly.
   *
   * @returns {Promise<void>} Resolves once refresh settles.
   */
  async onRefreshAll(): Promise<void> {
    const task = this.detail();
    if (task.executionMethod !== 'Worker') {
      return;
    }
    this.invitationActionError.set(null);
    this.reservationError.set(null);
    this.reloadRequested.emit();
    await this.loadAllWorkerData(task.id, this.rejoinPageNumber());
  }

  /**
   * Retries loading worker invitation status (`GET /api/care-tasks/{id}/worker-invitation`).
   *
   * @returns {Promise<void>} Resolves once invitation load settles.
   */
  async onRetryInvitation(): Promise<void> {
    await this.loadInvitation(this.detail().id, this.loadGeneration);
  }

  /**
   * Creates or returns an active worker portal invitation link (`POST /api/care-tasks/{id}/worker-invitation`).
   *
   * @returns {Promise<void>} Resolves once creation finishes.
   */
  async createOrReturnInvitation(): Promise<void> {
    const task = this.detail();
    if (!this.canManageInvitation() || this.isBusy()) {
      return;
    }

    this.submittingInvitation.set(true);
    this.invitationActionError.set(null);
    const capturedTaskId = task.id;
    const owns = (): boolean => !this.destroyed && this.detail().id === capturedTaskId;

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
      this.invitation.set(result.value);
      this.invitationMissing.set(false);
      this.invitationError.set(null);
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
    const url = this.invitation()?.invitationUrl;
    if (!url || typeof navigator === 'undefined' || !navigator.clipboard?.writeText) {
      return;
    }
    const capturedGen = ++this.copyGeneration;
    const capturedTaskId = this.detail().id;

    try {
      await navigator.clipboard.writeText(url);
      if (
        this.destroyed ||
        capturedGen !== this.copyGeneration ||
        this.detail().id !== capturedTaskId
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
   * Opens the confirmation modal before revoking an active worker invitation.
   *
   * @returns {void}
   */
  openRevokeDialog(): void {
    if (!this.invitation()?.invitationActive || this.isBusy()) {
      return;
    }
    this.invitationActionError.set(null);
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
    if (!this.invitation()?.invitationActive || this.isBusy()) {
      return;
    }

    this.submittingInvitation.set(true);
    this.invitationActionError.set(null);
    const capturedTaskId = task.id;
    const owns = (): boolean => !this.destroyed && this.detail().id === capturedTaskId;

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
      this.invitation.set(null);
      this.invitationMissing.set(true);
      this.copiedInvitationUrl.set(false);
      this.latestTaskRowVersion.set(result.value.rowVersion);
      const successKey = 'Worker invitation has been revoked.';
      this.notifySuccessToast(successKey);
      this.taskMutated.emit(successKey);
      return;
    }

    if (result.error.kind === 'discarded') {
      return;
    }
    this.revokeDialogVisible.set(false);
    this.invitationActionError.set(result.error);
  }

  /**
   * Reserves an owner rejoin admission seat using `admissionReceiptId` and `taskRowVersion`
   * (`POST /api/care-tasks/{id}/worker-rejoin-admission-reservations`).
   *
   * @returns {Promise<void>} Resolves once reservation completes.
   */
  async submitReservation(): Promise<void> {
    const task = this.detail();
    if (task.executionMethod !== 'Worker' || this.isBusy()) {
      return;
    }

    this.reservationSubmitted.set(true);
    this.reservationError.set(null);
    this.reservationForm.markAllAsTouched();
    if (this.reservationForm.invalid) {
      return;
    }

    this.submittingReservation.set(true);
    const capturedTaskId = task.id;
    const owns = (): boolean => !this.destroyed && this.detail().id === capturedTaskId;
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
    this.reservationError.set(result.error);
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
    const totalPages = this.rejoinMetadata()?.totalPages ?? 1;
    if (nextPage > Math.max(1, totalPages)) {
      return;
    }
    await this.loadRejoinRequests(this.detail().id, nextPage, this.loadGeneration);
  }

  /**
   * Opens the approve rejoin dialog for a pending request, defaulting to `'select'`
   * when worker candidates are available from `CareTasks_GetLaborCost`, else `'manual'`.
   *
   * @param item - Target pending rejoin request item.
   * @returns {void}
   */
  openApproveDialog(item: WorkerRejoinRequestItemDto): void {
    if (!isPendingWorkerRejoinRequest(item) || this.isBusy()) {
      return;
    }
    this.approveTarget.set(item);
    this.approveSubmitted.set(false);
    this.approveError.set(null);
    this.approveSelectedForm.reset({ selectedWorkerId: '' });
    this.approveManualForm.reset({ manualWorkerId: '' });
    this.approveSelectedForm.markAsPristine();
    this.approveManualForm.markAsPristine();
    this.approveMode.set(this.workerCandidates().length > 0 ? 'select' : 'manual');
    this.approveDialogVisible.set(true);
  }

  /**
   * Switches between selecting a worker from `TaskLaborCostDto.workers[]` and entering a UUID manually.
   *
   * @param mode - Selected worker picker mode.
   * @returns {void}
   */
  onApproveModeChange(mode: WorkerSelectionMode | null): void {
    if (!mode) {
      return;
    }
    this.approveMode.set(mode);
    this.approveSubmitted.set(false);
    this.approveError.set(null);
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
    if (!target || this.isBusy()) {
      return;
    }

    this.approveSubmitted.set(true);
    this.approveError.set(null);

    const activeForm =
      this.approveMode() === 'select' ? this.approveSelectedForm : this.approveManualForm;
    activeForm.markAllAsTouched();
    if (activeForm.invalid) {
      return;
    }

    const selectedWorkerId =
      this.approveMode() === 'select'
        ? this.approveSelectedForm.controls.selectedWorkerId.value.trim()
        : this.approveManualForm.controls.manualWorkerId.value.trim();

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
    if (!target || this.isBusy()) {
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
   * @returns {boolean} True when refresh CTA should display.
   */
  protected shouldShowRefreshRecovery(failure: CareTaskFailure | null): boolean {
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
    this.invitationLoading.set(true);
    this.invitationError.set(null);

    const owns = (): boolean =>
      !this.destroyed && this.loadGeneration === expectedGen && this.detail().id === taskId;
    const result = await this.service.getWorkerInvitation(taskId, owns);
    if (!owns()) {
      return;
    }
    this.invitationLoading.set(false);

    if (result.ok) {
      this.invitation.set(result.value);
      this.invitationMissing.set(false);
      this.invitationError.set(null);
      this.latestTaskRowVersion.set(result.value.rowVersion);
      return;
    }

    if (result.error.kind === 'discarded') {
      return;
    }
    if (result.error.kind === 'invitationNotFound') {
      this.invitation.set(null);
      this.invitationMissing.set(true);
      this.invitationError.set(null);
      return;
    }

    this.invitation.set(null);
    this.invitationMissing.set(false);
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
    this.rejoinLoading.set(true);
    this.rejoinError.set(null);

    const owns = (): boolean =>
      !this.destroyed && this.loadGeneration === expectedGen && this.detail().id === taskId;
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
      if (result.value.taskRowVersion) {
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
    const owns = (): boolean =>
      !this.destroyed && this.loadGeneration === expectedGen && this.detail().id === taskId;
    const result = await this.service.getLaborCost(taskId, owns);
    if (!owns()) {
      return;
    }
    if (result.ok) {
      this.workerCandidates.set(toWorkerCandidateOptions(result.value));
    } else if (result.error.kind !== 'discarded') {
      this.workerCandidates.set([]);
    }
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
   * Clears invitation, rejoin queue, reservation, and modal state when switching tasks or execution methods.
   *
   * @returns {void}
   */
  private resetAllState(): void {
    this.loadGeneration++;
    this.copyGeneration++;
    this.clearCopyTimer();
    this.copiedInvitationUrl.set(false);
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
    this.latestTaskRowVersion.set(null);
    this.submittingReservation.set(false);
    this.reservationSubmitted.set(false);
    this.reservationError.set(null);
    this.activeReservation.set(null);
    this.reservationForm.reset({ admissionReceiptId: '' });
    this.reservationForm.markAsPristine();
    this.workerCandidates.set([]);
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
