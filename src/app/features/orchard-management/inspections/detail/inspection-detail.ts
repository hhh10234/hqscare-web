import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { ModalActionToastService } from '@core/notifications/modal-action-toast.service';
import { formatLocalDate } from '@shared/utils/calendar-date.util';
import { TextareaModule } from 'primeng/textarea';
import { INSPECTION_OUTCOME_OPTIONS } from '@app/features/orchard-management/constants/inspection-finding.constants';
import { DatePipe } from '@angular/common';
import { AuthService } from '@core/auth/auth.service';
import {
  ChangeDetectionStrategy,
  afterNextRender,
  Injector,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  OnInit,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { InspectionDetailResponse as InspectionDetailDto } from '@api/models/inspection-detail-response';
import { ROUTE_LINKS } from '@core/routing/constants/routes.constants';
import { HasUnsavedChanges } from '@core/routing/dirty-navigation.guard';
import { TranslatePipe } from '@ngx-translate/core';
import { ModalFocus } from '@shared/directives/modal-focus/modal-focus';
import { ButtonModule } from 'primeng/button';
import { Dialog } from 'primeng/dialog';
import { MessageModule } from 'primeng/message';
import { SkeletonModule } from 'primeng/skeleton';
import { TagModule } from 'primeng/tag';
import { FindingCreate } from '@app/features/orchard-management/findings/components/finding-create';
import {
  InspectionDetailViewState,
  InspectionFindingFailure,
} from '@app/features/orchard-management/models/inspection-finding.model';
import { InspectionService } from '../services/inspection.service';
import {
  buildCreateFindingQueryParamsFromInspection,
  formatInspectionFindingDate,
  maxVietnamTodayDate,
  formatInspectionTargetHierarchy,
  isNonZeroUuid,
  resolveInspectionOutcomeDisplay,
  resolveInspectionScopeLabelKey,
} from '@app/features/orchard-management/utils/inspection-finding.util';

/**
 * Orchard field inspection detail page (`UC-063` — `/orchard-management/inspections/:id`).
 * Displays recorded inspection metadata, target hierarchy, notes, and provides a direct CTA
 * to report an abnormal finding with the inspection context already filled in.
 */
@Component({
  selector: 'app-inspection-detail',
  imports: [
    DatePipe,
    ReactiveFormsModule,
    TextareaModule,
    RouterLink,
    TranslatePipe,
    ButtonModule,
    MessageModule,
    SkeletonModule,
    TagModule,
    Dialog,
    ModalFocus,
    FindingCreate,
  ],
  templateUrl: './inspection-detail.html',
  host: { '(document:keydown.escape)': 'escapeCorrection($event)' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class InspectionDetail implements OnInit, HasUnsavedChanges {
  private readonly route = inject(ActivatedRoute, { optional: true });
  private readonly destroyRef = inject(DestroyRef);
  private readonly findingForm = viewChild(FindingCreate);
  private readonly reportTrigger = viewChild<ElementRef<HTMLButtonElement>>('reportTrigger');
  protected readonly findingPrefill = signal<Record<string, string> | null>(null);

  /** When true, reads `inspectionIdInput` and emits actions instead of route navigation. */
  readonly embeddedModal = input(false);
  /** Target inspection UUID when rendered inside a modal dialog. */
  readonly inspectionIdInput = input<string | null>(null);
  /** Optionally hides the "Report abnormal finding" escalation banner (e.g. from FindingDetail). */
  readonly hideReportFindingCta = input(false);
  /** Emitted when the user chooses to report an abnormal finding from this modal. */
  readonly reportFinding = output<Record<string, string>>();
  /** Emitted when the user closes the embedded inspection detail modal. */
  readonly closed = output<void>();

  /** Feature service loading inspection details. */
  readonly service = inject(InspectionService);
  private readonly auth = inject(AuthService);
  private readonly historyEpoch = signal<number | null>(null);
  protected readonly historyOwner = computed(
    () =>
      this.auth.sessionState() === 'authenticated' &&
      this.auth.role() === 'OrchardOwner' &&
      this.historyEpoch() === this.auth.sessionEpoch(),
  );
  /** Centralized route registry for navigation. */
  readonly registry = ROUTE_LINKS;

  private destroyed = false;
  private detailLoadToken = 0;

  /** Active route `:id` parameter. */
  readonly inspectionId = signal<string | null>(null);
  /** Loaded inspection detail DTO. */
  readonly detail = signal<InspectionDetailDto | null>(null);
  readonly loading = signal(false);
  readonly notFound = signal(false);
  readonly loadError = signal<InspectionFindingFailure | null>(null);
  private readonly toast = inject(ModalActionToastService);
  private readonly injector = inject(Injector);
  private readonly correctionFields = viewChild<ElementRef<HTMLElement>>('correctionFields');

  /** Directs focus to the first editable field rejected during correction. */
  private focusCorrectionError(): void {
    afterNextRender(
      () => {
        const fields =
          this.correctionFields()?.nativeElement.querySelectorAll<HTMLElement>('[formControlName]');
        if (!fields) return;
        Array.from(fields)
          .find((field) => this.errors()[field.getAttribute('formControlName') ?? ''])
          ?.focus();
      },
      { injector: this.injector },
    );
  }
  protected readonly outcomes = INSPECTION_OUTCOME_OPTIONS;
  readonly editing = signal(false);
  protected readonly discardOpen = signal(false);
  private pendingDiscard: ((allow: boolean) => void) | null = null;

  /**
   * Handles Escape inside the correction editor.
   * @param event - Current key event.
   */
  protected escapeCorrection(event: Event): void {
    if (!this.editing() || this.discardOpen() || event.defaultPrevented) return;
    event.preventDefault();
    void this.closeCorrection();
  }

  /**
   * Settles the pending discard decision.
   * @param allow - Whether to discard the draft.
   */
  protected settleDiscard(allow: boolean): void {
    this.pendingDiscard?.(allow);
    this.pendingDiscard = null;
    this.discardOpen.set(false);
  }

  /**
   * Checks the draft before dismissal or conflict reload.
   * @param reload - Whether to reload the detail.
   * @returns {Promise<void>} Settles after the discard decision.
   */
  protected async closeCorrection(reload = false): Promise<void> {
    if (!(await this.confirmDiscardChanges()) || this.destroyed) return;
    this.editing.set(false);
    if (reload) this.onRetry();
  }
  protected readonly confirming = signal(false);
  protected readonly stale = signal(false);
  protected readonly errors = signal<Readonly<Record<string, string>>>({});
  protected readonly correction = new FormGroup({
    inspectionDate: new FormControl('', { nonNullable: true }),
    result: new FormControl('', { nonNullable: true }),
    notes: new FormControl('', { nonNullable: true }),
    reason: new FormControl('', { nonNullable: true }),
  });
  protected readonly canCorrect = computed(() => {
    const d = this.detail();
    return (
      !!d?.id &&
      d.id === this.inspectionId() &&
      !!d.rowVersion?.trim() &&
      !!d.memberOrchardId &&
      d.memberOrchardId === this.service.orchardId() &&
      !!d.inspectionDate &&
      !!d.result &&
      !!d.scope
    );
  });

  /**
   * Starts from the current detail without copying unrelated display fields.
   * @returns Nothing.
   */
  protected editInspection(): void {
    const d = this.detail();
    if (!d || !this.canCorrect() || this.stale() || this.service.saving()) return;
    this.correction.reset({
      inspectionDate: d.inspectionDate ?? '',
      result: d.result ?? '',
      notes: d.notes ?? '',
      reason: '',
    });
    this.errors.set({});
    this.confirming.set(false);
    this.editing.set(true);
  }

  /**
   * Validates the draft, then submits only on a separate confirmation.
   * @returns Completion of the current review or save.
   */
  protected async saveCorrection(): Promise<void> {
    const d = this.detail();
    if (!d?.id || !this.canCorrect() || !this.editing() || this.stale() || this.service.saving())
      return;
    const draft = this.correction.getRawValue();
    const reason = draft.reason.trim();
    const errors: Record<string, string> = {};
    if (!reason || reason.length > 500) {
      errors['reason'] = 'A reason is required. Maximum 500 characters.';
    }
    if (draft.notes.trim().length > 1000)
      errors['notes'] = 'Notes must not exceed 1000 characters.';
    if (d.hasFindings === false) {
      if (!draft.inspectionDate) errors['inspectionDate'] = 'Inspection date is required.';
      else if (draft.inspectionDate > (formatLocalDate(maxVietnamTodayDate()) ?? '')) {
        errors['inspectionDate'] = 'Inspection date cannot be in the future.';
      }
      if (!this.outcomes.some((option) => option.value === draft.result)) {
        errors['result'] = 'Select a valid inspection result.';
      }
    }
    this.errors.set(errors);
    if (Object.keys(errors).length) {
      this.confirming.set(false);
      this.focusCorrectionError();
      return;
    }
    if (!this.confirming()) {
      this.confirming.set(true);
      return;
    }
    const owns = () => !this.destroyed && this.detail() === d && this.canCorrect();
    const response = await this.service.correct(
      d.id,
      {
        inspectionDate: d.hasFindings === false ? draft.inspectionDate : d.inspectionDate,
        result: d.hasFindings === false ? draft.result : d.result,
        scope: d.scope,
        targetZoneId: d.targetZoneId,
        targetRowId: d.targetRowId,
        targetPlantId: d.targetPlantId,
        plannedCareActionId: d.plannedCareActionId,
        notes: draft.notes === (d.notes ?? '') ? d.notes : draft.notes.trim() || null,
        rowVersion: d.rowVersion,
        reason,
      },
      owns,
    );
    if (!owns()) return;
    this.confirming.set(false);
    if (response.ok) {
      this.toast.show({
        key: 'Field inspection corrected.',
        severity: 'success',
        owns: () => !this.destroyed && this.inspectionId() === d.id,
      });
      await this.loadInspection(d.id);
      return;
    }
    const error = response.error;
    if (error.kind === 'discarded') return;
    this.errors.set(error.fieldErrors);
    this.focusCorrectionError();
    this.stale.set(
      error.kind === 'conflict' || !!error.fieldErrors['rowVersion'] || error.uncertain,
    );
    if (!response.globallyHandled) {
      this.toast.show({
        key: error.fieldErrors['rowVersion'] ?? error.unmappedErrors[0] ?? error.messageKey,
        traceId: error.traceId,
        owns,
      });
    }
  }

  readonly viewState = computed<InspectionDetailViewState>(() => {
    const id = this.inspectionId();
    if (id !== null && !isNonZeroUuid(id)) {
      return 'invalidId';
    }
    if (this.service.orchardState() === 'orchardNotFound') {
      return 'orchardNotFound';
    }
    if (this.loading() || id === null) {
      return 'loading';
    }
    if (this.notFound()) {
      return 'notFound';
    }
    if (this.loadError() !== null) {
      return 'error';
    }
    if (this.detail() !== null) {
      return 'ready';
    }
    return 'loading';
  });

  readonly outcomeDisplay = computed(() => resolveInspectionOutcomeDisplay(this.detail()?.result));
  readonly scopeLabelKey = computed(() => resolveInspectionScopeLabelKey(this.detail()?.scope));
  readonly targetHierarchy = computed(() => {
    const d = this.detail();
    return d ? formatInspectionTargetHierarchy(d) : '—';
  });
  readonly isAbnormalityFound = computed(() => this.detail()?.result === 'AbnormalityFound');
  readonly createFindingQueryParams = computed<Record<string, string>>(() => {
    const d = this.detail();
    return d ? buildCreateFindingQueryParamsFromInspection(d) : {};
  });

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.settleDiscard(false);
      this.destroyed = true;
    });

    effect(() => {
      if (!this.embeddedModal()) {
        return;
      }
      const id = this.inspectionIdInput();
      untracked(() => {
        this.inspectionId.set(id);
        if (id && isNonZeroUuid(id)) {
          void this.loadInspection(id);
        } else {
          this.detail.set(null);
          this.notFound.set(false);
          this.loadError.set(null);
        }
      });
    });
  }

  ngOnInit(): void {
    if (this.embeddedModal()) {
      return;
    }
    this.route?.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      const id = params.get('id');
      if (id !== this.inspectionId()) {
        this.closeFindingModal();
      }
      this.inspectionId.set(id);
      if (id && isNonZeroUuid(id)) {
        void this.loadInspection(id);
      } else {
        this.detail.set(null);
        this.notFound.set(false);
        this.loadError.set(null);
      }
    });
  }

  /**
   * Opens the prefilled finding form or delegates to the embedded detail host.
   * @returns Nothing.
   */
  protected openFindingModal(): void {
    const prefill = this.createFindingQueryParams();
    if (this.embeddedModal()) {
      this.reportFinding.emit(prefill);
      return;
    }
    this.findingPrefill.set(prefill);
  }

  /**
   * Reports an active inspection or finding draft.
   * @returns {boolean} Whether router deactivation needs to be checked.
   */
  hasUnsavedChanges(): boolean {
    if (this.editing()) return this.service.saving() || this.correction.dirty;
    return this.findingForm()?.hasUnsavedChanges() ?? false;
  }

  /**
   * Checks the active correction or finding form.
   * @returns {Promise<boolean>} Whether the user may leave the inspection.
   */
  confirmDiscardChanges(): Promise<boolean> {
    if (this.editing()) {
      if (this.service.saving() || this.pendingDiscard) return Promise.resolve(false);
      if (!this.correction.dirty) return Promise.resolve(true);
      this.discardOpen.set(true);
      return new Promise<boolean>((resolve) => {
        this.pendingDiscard = resolve;
      });
    }
    return this.findingForm()?.confirmDiscardChanges() ?? Promise.resolve(true);
  }

  /**
   * Closes the finding form from the header only after checking its draft.
   * @returns Completes when the close request settles.
   */
  protected async requestCloseFindingModal(): Promise<void> {
    if (await this.confirmDiscardChanges()) {
      this.closeFindingModal();
    }
  }

  /** Closes the finding form after save or confirmed discard. */
  protected closeFindingModal(): void {
    this.findingPrefill.set(null);
  }

  /** Restores focus to the report button after the dialog has closed. */
  protected restoreReportFocus(): void {
    const trigger = this.reportTrigger()?.nativeElement;
    if (this.findingPrefill() === null && trigger?.isConnected) {
      trigger.focus();
    }
  }

  /**
   * Retries loading inspection details after context or API failure.
   *
   * @returns {void}
   */
  onRetry(): void {
    const id = this.inspectionId();
    if (id && isNonZeroUuid(id)) {
      void this.loadInspection(id, true);
    }
  }

  /**
   * Formats a backend calendar date (`YYYY-MM-DD`) to `dd/MM/yyyy`.
   *
   * @param dateStr - Backend calendar date string.
   * @returns {string} Formatted date string.
   */
  formatDate(dateStr: string | null | undefined): string {
    return formatInspectionFindingDate(dateStr);
  }

  /**
   * Loads the inspection detail DTO after resolving the active orchard context.
   *
   * @param id - Validated inspection UUID.
   * @param retryContext - Whether to force retrying orchard context initialization.
   * @returns {Promise<void>} Completes once state updates or discards on unmount/route change.
   */
  private async loadInspection(id: string, retryContext = false): Promise<void> {
    const token = ++this.detailLoadToken;
    this.editing.set(false);
    this.stale.set(false);
    this.detail.set(null);
    this.loading.set(true);
    this.notFound.set(false);
    this.loadError.set(null);

    const orchardId = await this.service.ensureOrchardReady(retryContext);
    if (this.destroyed || token !== this.detailLoadToken || this.inspectionId() !== id) {
      return;
    }

    if (!orchardId) {
      this.loading.set(false);
      if (this.service.orchardState() !== 'orchardNotFound') {
        this.loadError.set({
          kind: 'error',
          messageKey: "Couldn't load your orchard",
          fieldErrors: {},
          resourceErrors: {},
          unmappedErrors: [],
          uncertain: true,
        });
      }
      return;
    }

    const epoch = this.auth.sessionEpoch();
    const res = await this.service.getById(id, () => !this.destroyed && this.inspectionId() === id);
    if (this.destroyed || token !== this.detailLoadToken || this.inspectionId() !== id) {
      return;
    }

    this.loading.set(false);
    if (res.ok) {
      this.historyEpoch.set(epoch);
      this.detail.set(res.value);
    } else if (res.error.kind === 'notFound') {
      this.detail.set(null);
      this.notFound.set(true);
    } else if (res.error.kind !== 'discarded' && res.error.kind !== 'orchardNotFound') {
      this.detail.set(null);
      this.loadError.set(res.error);
    }
  }
}
