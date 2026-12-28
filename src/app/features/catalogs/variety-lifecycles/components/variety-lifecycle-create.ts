import { DOCUMENT } from '@angular/common';
import { InputProductResponse as InputProductDto } from '@api/models/input-product-response';
import { MemberOrchardDetailResponse as MemberOrchardDetailDto } from '@api/models/member-orchard-detail-response';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  input,
  OnInit,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import {
  FormControl,
  NonNullableFormBuilder,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { AuthService } from '@core/auth/auth.service';
import { HasUnsavedChanges } from '@core/routing/dirty-navigation.guard';
import { isRecordId } from '@core/routing/utils/route-url.util';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { AppFormLabelComponent } from '@shared/components/app-form-label/app-form-label';
import { ModalFocus } from '@shared/directives/modal-focus/modal-focus';
import { formatLocalDate, parseLocalDate } from '@shared/utils/calendar-date.util';
import { MessageService } from 'primeng/api';
import { ModalActionToastService } from '@core/notifications/modal-action-toast.service';
import { Button } from 'primeng/button';
import { Checkbox } from 'primeng/checkbox';
import { DatePicker } from 'primeng/datepicker';
import { Dialog } from 'primeng/dialog';
import { InputText } from 'primeng/inputtext';
import { Message } from 'primeng/message';
import { MultiSelect } from 'primeng/multiselect';
import { Select } from 'primeng/select';
import { Skeleton } from 'primeng/skeleton';
import { Textarea } from 'primeng/textarea';
import {
  VARIETY_LIFECYCLE_DATE_BOUNDS,
  VARIETY_LIFECYCLE_SKELETON_ROWS,
} from '@core/variety-lifecycles/constants/variety-lifecycle.constants';
import {
  NodeErrorMap,
  VarietyLifecycleFailure,
  VarietyLookupOption,
} from '@core/variety-lifecycles/models/variety-lifecycle.model';
import { VarietyLifecycleService } from '@core/variety-lifecycles/services/variety-lifecycle.service';
import {
  buildGrowthStagesFormArray,
  extractLifecycleDraftAndSnapshot,
  toCreateVarietyLifecycleCommand,
  validateLifecycleStagePresence,
  createProtocolMetadataForm,
  protocolMetadataPayload,
  hasProhibitedProtocolProduct,
  VIETGAP_STANDARD_CODE,
} from '@core/variety-lifecycles/utils/variety-lifecycle.util';
import { VarietyLifecycleTreeEditor } from './variety-lifecycle-tree-editor';
import { ProtocolImpactReview } from '@core/variety-lifecycles/utils/protocol-impact-review';
import { ProtocolImpact } from './protocol-impact';
import {
  createProtocolScopeForm,
  ProtocolScopeFields,
  protocolScopePayload,
} from './protocol-scope-fields';

const APPROVAL_FIELDS = ['approverTechnicalTitle', 'approverCredentialRef'] as const;

/**
 * Modal form for defining a new orchard variety lifecycle template (`UC-045`),
 * including 3-level hierarchy validation, draft unsaved-changes guard, and race-safe submission.
 */
@Component({
  selector: 'app-variety-lifecycle-create',
  imports: [
    ReactiveFormsModule,
    TranslatePipe,
    Button,
    Checkbox,
    InputText,
    Textarea,
    Select,
    MultiSelect,
    DatePicker,
    Message,
    Dialog,
    ModalFocus,
    Skeleton,
    AppFormLabelComponent,
    VarietyLifecycleTreeEditor,
    ProtocolImpact,
    ProtocolScopeFields,
  ],
  host: { '(document:visibilitychange)': 'refreshEffectiveDateBounds()' },
  templateUrl: './variety-lifecycle-create.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class VarietyLifecycleCreate implements OnInit, HasUnsavedChanges {
  private readonly fb = inject(NonNullableFormBuilder);
  protected readonly service = inject(VarietyLifecycleService);
  private readonly authService = inject(AuthService);
  private readonly messageService = inject(MessageService, { optional: true });
  private readonly modalToast = inject(ModalActionToastService);
  private submissionToken = 0;
  private readonly translate = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly document = inject(DOCUMENT);
  private readonly orchardScopePicker = viewChild<Select>('orchardScopePicker');
  private readonly orchardOverlay = viewChild<MultiSelect>('orchardPicker');
  private readonly orchardsSubmitted = signal(false);
  private readonly injector = inject(Injector);
  private readonly orchardPicker = viewChild<unknown, ElementRef<HTMLElement>>('orchardPicker', {
    read: ElementRef,
  });

  private readonly initialEpoch = this.authService.sessionEpoch();
  private destroyed = false;
  private uidSequence = 0;
  private discardResolve: ((accept: boolean) => void) | null = null;
  private activeShortcutToken = 0;
  private approvalValidationRevision = 0;
  private midnightTimer: ReturnType<typeof setTimeout> | undefined;
  private readonly typedEffectiveDateError = signal<string | null>(null);

  /** Stable node UID factory bound for child tree editor invocations. */
  protected readonly nextUid = (): string => `vl-node-${++this.uidSequence}`;

  protected readonly earliestEffectiveDate = signal(new Date());
  protected readonly latestEffectiveDate = VARIETY_LIFECYCLE_DATE_BOUNDS.max;
  protected readonly skeletonRows = VARIETY_LIFECYCLE_SKELETON_ROWS;

  protected readonly submitted = signal(false);
  protected readonly approvalSubmitted = signal(false);
  protected readonly formTick = signal(0);
  protected readonly saving = signal(false);
  protected readonly publicationReview = new ProtocolImpactReview();
  protected readonly publicationLabel = computed(() => {
    if (!this.publishImmediately()) return 'Save draft';
    return this.publicationReview.result() ? 'Confirm publication' : 'Publish protocol';
  });
  protected readonly savedSuccessfully = signal(false);
  protected readonly discardVisible = signal(false);
  protected readonly failure = signal<VarietyLifecycleFailure | null>(null);
  protected readonly treeStructureError = signal<string | null>(null);
  protected readonly openingExisting = signal(false);

  /** Optional variety UUID preselected when launched from an empty variety prompt. */
  readonly prefillVarietyId = input<string | null>(null);
  /** Emitted with the created lifecycle UUID (or null) after successful creation. */
  readonly created = output<string | null>();
  /** Emitted when Cancel is confirmed. */
  readonly cancelled = output<void>();
  /** Emitted when 409 ActiveLifecycleAlreadyExists prompts opening the existing active version. */
  readonly openExisting = output<string>();

  protected readonly stages = buildGrowthStagesFormArray(this.fb, [], this.nextUid);

  protected readonly standardCode = VIETGAP_STANDARD_CODE;
  protected readonly products = signal<readonly InputProductDto[]>([]);
  protected readonly scopedMode = signal<boolean | null>(null);
  protected readonly modeFailed = signal(false);
  protected readonly retainedScope = signal(false);
  protected readonly publicationLocked = signal(false);
  private modeRevision = 0;

  protected async loadWriteMode(): Promise<void> {
    const varietyId = this.form.controls.varietyId.value;
    const revision = ++this.modeRevision;
    this.publicationReview.clear();
    this.retainedScope.set(Object.keys(protocolScopePayload(this.form.controls.scope)).length > 0);
    this.scopedMode.set(null);
    this.modeFailed.set(false);
    this.publicationLocked.set(false);
    if (!varietyId || !isRecordId(varietyId) || !this.owns()) return;
    const owns = (): boolean => this.owns() && revision === this.modeRevision;
    try {
      const mode = await this.service.getWriteMode(varietyId, owns);
      if (!owns()) return;
      if (
        typeof mode.orchardScopesEnabled !== 'boolean' ||
        typeof mode.legacyPublicationLocked !== 'boolean' ||
        (!mode.orchardScopesEnabled && this.retainedScope())
      ) {
        this.modeFailed.set(true);
        return;
      }
      this.scopedMode.set(mode.orchardScopesEnabled === true);
      this.publicationLocked.set(mode.legacyPublicationLocked === true);
    } catch {
      if (owns()) this.modeFailed.set(true);
    }
  }

  protected readonly scopeOrchards = signal<MemberOrchardDetailDto[]>([]);
  protected readonly lookupFailed = signal(false);

  protected readonly form = this.fb.group({
    metadata: createProtocolMetadataForm(this.fb),
    scope: createProtocolScopeForm(),
    varietyId: new FormControl<string | null>(null, { validators: [Validators.required] }),
    effectiveDate: new FormControl<Date | null>(null, {
      validators: [
        Validators.required,
        (control) => {
          const error =
            this.typedEffectiveDateError() ?? this.getEffectiveDateRangeError(control.value);
          return error ? { effectiveDate: error } : null;
        },
      ],
    }),
    stages: this.stages,
  });

  private readonly standardVersion = this.form.controls.metadata.controls.standardVersion.value;

  protected readonly scopeType = toSignal(
    this.form.controls.metadata.controls.scopeType.valueChanges,
    {
      initialValue: this.form.controls.metadata.controls.scopeType.value,
    },
  );

  protected readonly publishImmediately = toSignal(
    this.form.controls.metadata.controls.publishImmediately.valueChanges,
    { initialValue: this.form.controls.metadata.controls.publishImmediately.value },
  );

  /** Mutable variety options array compatible with PrimeNG Select `[options]` input typing. */
  protected readonly varietyOptions = computed<VarietyLookupOption[]>(() => [
    ...this.service.varieties().options,
  ]);

  /** Banner error message lines extracted from server failure state. */
  protected readonly bannerErrors = computed<readonly string[]>(() => {
    const err = this.failure();
    if (!err) {
      return [];
    }
    const items: string[] = [err.messageKey];
    for (const extra of err.unmappedErrors) {
      if (!items.includes(extra)) {
        items.push(extra);
      }
    }
    return items;
  });

  /** Node-scoped server validation errors forwarded to the tree editor. */
  protected readonly nodeErrors = computed<NodeErrorMap>(() => this.failure()?.nodeErrors ?? {});

  constructor() {
    /**
     * Requests native browser confirmation before unloading when unsaved draft changes exist.
     *
     * @param event - Native browser beforeunload event.
     * @returns {void}
     */
    const handleBeforeUnload = (event: BeforeUnloadEvent): void => {
      if (this.hasUnsavedChanges()) {
        event.preventDefault();
        event.returnValue = '';
      }
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    this.setApprovalValidation(this.publishImmediately());
    this.form.controls.metadata.controls.publishImmediately.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((enabled) => this.setApprovalValidation(enabled));
    this.form.controls.metadata.controls.scopeType.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((scope) => this.onScopeContextChanged(scope === 'DesignatedOrchards'));
    this.form.controls.varietyId.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => void this.loadWriteMode());
    this.form.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.publicationReview.clear());
    this.form.events
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.formTick.update((n) => n + 1));
    this.destroyRef.onDestroy(() => {
      this.destroyed = true;
      ++this.activeShortcutToken;
      this.discardResolve?.(false);
      clearTimeout(this.midnightTimer);
      window.removeEventListener('beforeunload', handleBeforeUnload);
    });
  }

  /**
   * Initializes orchard context, preselects a valid `?varietyId=` query parameter if provided,
   * and loads the active variety lookup.
   *
   * @returns {void}
   */
  ngOnInit(): void {
    this.refreshEffectiveDateBounds();
    const varietyId = this.prefillVarietyId();
    if (varietyId && isRecordId(varietyId)) {
      this.form.controls.varietyId.setValue(varietyId, { emitEvent: false });
    }
    this.form.markAsPristine();
    void this.loadWriteMode();
    void this.initializePage();
  }

  /**
   * Handles modal Cancel clicks with unsaved-changes confirmation.
   *
   * @returns {Promise<void>} Completes once discard check settles.
   */
  protected async requestCancel(): Promise<void> {
    if (this.saving()) {
      return;
    }
    if (!this.hasUnsavedChanges() || (await this.confirmDiscardChanges())) {
      ++this.submissionToken;
      this.cancelled.emit();
    }
  }

  /**
   * Checks whether async operations still belong to the mounted component, session epoch, and owner role.
   *
   * @returns {boolean} True when this component still owns the current session.
   */
  private owns(): boolean {
    return (
      !this.destroyed &&
      this.authService.sessionState() === 'authenticated' &&
      this.authService.sessionEpoch() === this.initialEpoch &&
      this.authService.currentRole() === 'CooperativeRepresentative'
    );
  }

  /**
   * Bootstraps owner orchard context before loading active variety options.
   *
   * @returns {Promise<void>} Completes when the variety lookup settles.
   */
  protected async initializePage(): Promise<void> {
    await this.service.ensureOrchardReady();
    if (!this.owns()) {
      return;
    }
    await Promise.all([this.service.ensureVarieties(), this.loadProtocolLookups()]);
  }

  /**
   * Retries initializing orchard context after a bootstrap failure.
   *
   * @returns {void}
   */
  protected onRetryContext(): void {
    void this.retryContextAndLookups();
  }

  /**
   * Retries orchard context initialization and reloads lookup lists when ready.
   *
   * @returns {Promise<void>} Completes after retry settles.
   */
  private async retryContextAndLookups(): Promise<void> {
    await this.service.ensureOrchardReady(true);
    if (!this.owns()) {
      return;
    }
    await Promise.all([this.service.ensureVarieties(), this.loadProtocolLookups()]);
  }

  /**
   * Retries loading active varieties lookup after a failed lookup call.
   *
   * @returns {void}
   */
  protected onRetryVarieties(): void {
    void this.service.reloadVarieties();
  }

  /**
   * Determines whether leaving this page risks losing unsaved template drafts or an in-flight save.
   *
   * @returns {boolean} True when navigation requires confirmation.
   */
  hasUnsavedChanges(): boolean {
    return this.owns() && !this.savedSuccessfully() && (this.saving() || this.form.dirty);
  }

  /**
   * Prompts the user with a translated discard confirmation dialog before allowing route deactivation.
   *
   * @returns {Promise<boolean>} Resolves true to discard and navigate away, false to stay.
   */
  confirmDiscardChanges(): Promise<boolean> {
    if (this.saving()) {
      return Promise.resolve(false);
    }
    this.discardVisible.set(true);
    return new Promise((resolve) => {
      this.discardResolve?.(false);
      this.discardResolve = resolve;
    });
  }

  /**
   * Resolves the pending route discard confirmation dialog.
   *
   * @param accept - True when the user chose to discard unsaved edits.
   * @returns {void}
   */
  protected resolveDiscard(accept: boolean): void {
    this.discardVisible.set(false);
    this.discardResolve?.(accept);
    this.discardResolve = null;
  }

  /**
   * Marks the top-level form dirty when the child tree editor mutates rows or recurrence values.
   *
   * @returns {void}
   */
  protected onTreeMutated(): void {
    this.form.markAsDirty();
    this.treeStructureError.set(null);
  }

  /**
   * Clears server error state for a specific root field once edited by the user.
   *
   * @param field - Top-level form field identifier (`varietyId`, `effectiveDate`).
   * @returns {void}
   */
  protected onRootFieldEdited(field: string): void {
    const current = this.failure();
    if (!current || !Object.prototype.hasOwnProperty.call(current.rootFieldErrors, field)) {
      return;
    }
    const nextRoot = { ...current.rootFieldErrors };
    delete nextRoot[field];
    this.failure.set({
      ...current,
      rootFieldErrors: nextRoot,
    });
  }

  /**
   * Clears server validation error state for a single node field once edited by the user.
   *
   * @param event - Edited node UID and field identifier.
   * @returns {void}
   */
  protected onNodeFieldEdited(event: { uid: string; field: string }): void {
    const current = this.failure();
    if (!current || !Object.prototype.hasOwnProperty.call(current.nodeErrors, event.uid)) {
      return;
    }
    const existingNode = current.nodeErrors[event.uid];
    if (!existingNode || !Object.prototype.hasOwnProperty.call(existingNode, event.field)) {
      return;
    }
    const nextNode = { ...existingNode };
    delete nextNode[event.field];
    const nextNodeErrors: Record<string, Readonly<Record<string, string>>> = {
      ...current.nodeErrors,
    };
    if (Object.keys(nextNode).length === 0) {
      delete nextNodeErrors[event.uid];
    } else {
      nextNodeErrors[event.uid] = nextNode;
    }
    this.failure.set({
      ...current,
      nodeErrors: nextNodeErrors,
    });
  }

  /**
   * Resolves whether a top-level field should display validation or server errors.
   *
   * @param controlName - Top-level reactive control key (`varietyId` or `effectiveDate`).
   * @returns {boolean} True when error styling and message should render.
   */
  protected hasRootError(controlName: 'varietyId' | 'effectiveDate'): boolean {
    if (this.getRootError(controlName) !== null) {
      return true;
    }
    const ctrl = this.form.controls[controlName];
    return ctrl.invalid && (ctrl.touched || ctrl.dirty || this.submitted());
  }

  /**
   * Resynchronizes the local calendar and schedules the next midnight refresh.
   * @returns {void}
   */
  protected refreshEffectiveDateBounds(): void {
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    if (this.earliestEffectiveDate().getTime() !== today.getTime()) {
      this.earliestEffectiveDate.set(today);
      this.form.controls.effectiveDate.updateValueAndValidity();
    }

    const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    clearTimeout(this.midnightTimer);
    this.midnightTimer = setTimeout(
      () => this.refreshEffectiveDateBounds(),
      tomorrow.getTime() - now.getTime(),
    );
  }

  /**
   * Validates native date input, including a paste that PrimeNG may ignore.
   * @param event - Native input event from the date picker.
   * @returns {void}
   */
  protected onEffectiveDateInput(event: Event): void {
    if (!(event.target instanceof HTMLInputElement)) {
      return;
    }

    const text = event.target.value;
    const parts = text.split('/');
    const date = parts.length === 3 ? parseLocalDate(parts.reverse().join('-')) : null;
    this.typedEffectiveDateError.set(
      text && !date ? 'Enter a valid date in dd/mm/yyyy format.' : null,
    );
    const control = this.form.controls.effectiveDate;
    control.markAsDirty();
    control.setValue(date, { emitModelToViewChange: date !== null });
    this.onRootFieldEdited('effectiveDate');
  }

  /**
   * Clears typed validation when selecting a calendar date or using the clear icon.
   * @returns {void}
   */
  protected onEffectiveDateSelection(): void {
    this.typedEffectiveDateError.set(null);
    this.form.controls.effectiveDate.updateValueAndValidity();
    this.onRootFieldEdited('effectiveDate');
  }

  /**
   * Validates a date value against the active local calendar bounds.
   * @param value - Current value of the effective date control.
   * @returns {string | null} Error translation key when the value is outside the bounds.
   */
  private getEffectiveDateRangeError(value: unknown): string | null {
    if (value == null) {
      return null;
    }
    const date = value instanceof Date ? formatLocalDate(value) : null;
    if (!date) {
      return 'Enter a valid date in dd/mm/yyyy format.';
    }
    if (date < (formatLocalDate(this.earliestEffectiveDate()) ?? '')) {
      return 'Choose today or a future date.';
    }
    if (date > (formatLocalDate(this.latestEffectiveDate) ?? '')) {
      return 'The effective date exceeds the supported range.';
    }
    return null;
  }

  /**
   * Returns the localized error message key for a top-level form field when invalid.
   *
   * @param controlName - Top-level reactive control key (`varietyId` or `effectiveDate`).
   * @returns {string | null} Localized translation key or null.
   */
  protected getRootError(controlName: 'varietyId' | 'effectiveDate'): string | null {
    const serverMsg = this.failure()?.rootFieldErrors[controlName];
    if (serverMsg) {
      return serverMsg;
    }
    const ctrl = this.form.controls[controlName];
    if (!ctrl.invalid || (!ctrl.touched && !ctrl.dirty && !this.submitted())) {
      return null;
    }
    const dateError: unknown = ctrl.getError('effectiveDate');
    if (typeof dateError === 'string') {
      return dateError;
    }
    return controlName === 'varietyId' ? 'Variety is required.' : 'Effective date is required.';
  }

  /**
   * Computes `aria-describedby` for a top-level field referencing its `<p-message>` ID when active.
   *
   * @param controlName - Top-level form field name.
   * @param errorId - Error DOM element ID.
   * @returns {string | null} `errorId` when active, else null.
   */
  protected getRootDescribedBy(
    controlName: 'varietyId' | 'effectiveDate',
    errorId: string,
  ): string | null {
    return this.hasRootError(controlName) ? errorId : null;
  }

  /**
   * Fetches both cooperative catalogs for the current form.
   * @returns {Promise<void>} Resolves once selectors have loaded or surfaced an error.
   */
  protected async loadProtocolLookups(): Promise<void> {
    /** @returns {boolean} Whether the editor still owns these catalog requests. */
    const owns = (): boolean => this.owns();
    this.lookupFailed.set(false);
    try {
      const [products, orchards] = await Promise.all([
        this.service.loadProtocolProducts(owns),
        this.service.loadProtocolOrchards(owns),
      ]);
      if (!owns()) return;
      this.products.set(products);
      this.scopeOrchards.set([...orchards]);
    } catch {
      if (owns()) this.lookupFailed.set(true);
    }
  }

  /**
   * Validates the complete creation form and nested tree, submits `POST /api/variety-lifecycles`,
   * displays localized toast on success, and navigates to the new lifecycle template detail route.
   *
   * @returns {Promise<void>} Completes once submission settles.
   */
  protected async submit(): Promise<void> {
    if (!this.owns() || this.saving() || this.service.orchardState() !== 'ready') {
      return;
    }

    this.submitted.set(true);
    this.orchardsSubmitted.set(this.scopeType() === 'DesignatedOrchards');
    this.approvalSubmitted.set(this.publishImmediately());
    this.failure.set(null);
    this.refreshEffectiveDateBounds();
    this.form.markAllAsTouched();

    const { drafts, snapshot } = extractLifecycleDraftAndSnapshot(this.stages);
    const presenceError = hasProhibitedProtocolProduct(drafts, this.products())
      ? 'Prohibited products cannot be assigned to a VietGAP care action.'
      : validateLifecycleStagePresence(drafts);
    this.treeStructureError.set(presenceError);

    const varietyId = this.form.controls.varietyId.value;
    const effectiveDate = this.form.controls.effectiveDate.value;

    if (this.form.invalid || presenceError !== null || !varietyId || !effectiveDate) {
      this.focusInvalidOrchardPicker();
      return;
    }

    const scoped = this.scopedMode();
    if (scoped === null || (this.publicationLocked() && this.publishImmediately())) return;
    this.saving.set(true);
    const token = ++this.submissionToken;
    const orchardId = this.service.orchardId();
    /** @returns Whether the create draft still owns the pending result. */
    const ownsSubmission = (): boolean =>
      this.owns() && this.submissionToken === token && this.service.orchardId() === orchardId;
    const approvalValidationRevision = this.approvalValidationRevision;
    try {
      const command = {
        ...protocolMetadataPayload(this.form.controls.metadata),
        expectedOrchardScopesEnabled: scoped,
        ...(scoped ? protocolScopePayload(this.form.controls.scope) : {}),
        ...toCreateVarietyLifecycleCommand(varietyId, effectiveDate, drafts),
        standardCode: this.standardCode,
        standardVersion: this.standardVersion,
        protocolCode: this.form.controls.metadata.controls.protocolCode.value.trim() || null,
      };
      let impactToken: string | undefined;
      if (scoped && command.publishImmediately) {
        const proposal = { create: command, update: null, targetLifecycleId: null };
        const review = await this.publicationReview.confirm(proposal, () =>
          this.service.previewPublication(proposal, snapshot, ownsSubmission),
        );
        if (!ownsSubmission()) return;
        if (!review.ready) {
          if (review.error) this.failure.set(review.error);
          if (review.error?.kind === 'conflict') await this.loadWriteMode();
          return;
        }
        impactToken = review.impactToken;
      }

      const result = await this.service.create(
        impactToken ? { ...command, impactToken } : command,
        snapshot,
        ownsSubmission,
      );
      this.publicationReview.clear();
      if (!ownsSubmission()) {
        return;
      }

      if (!result.ok) {
        if (result.error.kind !== 'discarded') {
          this.failure.set(result.error);
          if (result.error.kind === 'conflict') {
            await this.loadWriteMode();
            if (!ownsSubmission()) return;
          }
          if (
            !result.handledGlobally &&
            result.error.kind !== 'activeAlreadyExists' &&
            !result.error.uncertain
          ) {
            const key = result.error.unmappedErrors[0];
            if (
              key ||
              (!Object.keys(result.error.rootFieldErrors).length &&
                !Object.keys(result.error.nodeErrors).length)
            ) {
              this.modalToast.show({
                key: key ?? result.error.messageKey,
                traceId: result.error.traceId,
                owns: ownsSubmission,
              });
            }
          }
          if (
            !command.publishImmediately ||
            approvalValidationRevision !== this.approvalValidationRevision
          ) {
            this.clearApprovalFieldErrors();
          }
          if (result.error.rootFieldErrors['stages']) {
            this.treeStructureError.set(result.error.rootFieldErrors['stages']);
          }
          this.focusInvalidOrchardPicker();
        }
        return;
      }

      this.savedSuccessfully.set(true);
      this.form.markAsPristine();

      this.messageService?.add({
        severity: 'success',
        summary: this.translate.instant(
          command.publishImmediately ? 'Lifecycle template created' : 'Protocol draft saved',
        ),
      });

      const createdId = result.value.id;
      this.created.emit(createdId && isRecordId(createdId) ? createdId : null);
    } finally {
      if (this.owns()) {
        this.saving.set(false);
      }
    }
  }

  /**
   * Clears selection feedback when switching protocol scope and closes the old picker.
   * @param designated - Whether the designated orchard form is active.
   */
  private onScopeContextChanged(designated: boolean): void {
    this.orchardsSubmitted.set(false);
    this.onRootFieldEdited('designatedOrchardIds');
    const orchardIds = this.form.controls.metadata.controls.designatedOrchardIds;
    if (designated) {
      orchardIds.markAsUntouched({ onlySelf: true });
      orchardIds.markAsPristine({ onlySelf: true });
      return;
    }
    const overlay = this.orchardOverlay();
    const active = this.document.activeElement;
    if (overlay?.overlayVisible || this.orchardPicker()?.nativeElement.contains(active)) {
      overlay?.hide(false);
      if (active !== this.document.body) this.orchardScopePicker()?.focus();
    }
    orchardIds.reset([], { emitEvent: false });
  }

  /**
   * Resolves the message associated with the designated orchard picker.
   *
   * @returns {string | null} The visible error key, if any.
   */
  protected orchardSelectionError(): string | null {
    if (this.scopeType() !== 'DesignatedOrchards') return null;
    const orchardIds = this.form.controls.metadata.controls.designatedOrchardIds;
    return (
      this.failure()?.rootFieldErrors['designatedOrchardIds'] ??
      ((this.orchardsSubmitted() || orchardIds.touched || orchardIds.dirty) &&
      this.form.controls.metadata.hasError('missingOrchards')
        ? 'Select at least one member orchard.'
        : null)
    );
  }

  /**
   * Resolves validation or server error key for protocol code.
   * @returns {string | null} Localized error key when visible.
   */
  protected protocolCodeError(): string | null {
    const serverError = this.failure()?.rootFieldErrors['protocolCode'];
    if (serverError) return serverError;
    const code = this.form.controls.metadata.controls.protocolCode;
    if (!code.invalid || (!code.touched && !code.dirty && !this.submitted())) return null;
    return code.hasError('required')
      ? 'Enter the protocol code.'
      : 'The protocol code must be at most 50 characters.';
  }

  /**
   * Resolves validation or server error key for protocol name.
   * @returns {string | null} Localized error key when visible.
   */
  protected protocolNameError(): string | null {
    const serverError = this.failure()?.rootFieldErrors['protocolName'];
    if (serverError) return serverError;
    const name = this.form.controls.metadata.controls.protocolName;
    if (!name.invalid || (!name.touched && !name.dirty && !this.submitted())) return null;
    return name.hasError('required')
      ? 'Enter the protocol name.'
      : 'The protocol name must be at most 200 characters.';
  }

  /**
   * Resolves validation or server error key for approver fields when immediate publish is enabled.
   * @param field - Approval field control key.
   * @returns {string | null} Localized error key when visible.
   */
  protected approvalFieldError(field: (typeof APPROVAL_FIELDS)[number]): string | null {
    if (!this.publishImmediately()) return null;
    const serverError = this.failure()?.rootFieldErrors[field];
    if (serverError) return serverError;
    const control = this.form.controls.metadata.controls[field];
    if ((control.touched || control.dirty) && !control.value.trim()) {
      return field === 'approverTechnicalTitle'
        ? 'Enter the approver’s technical title.'
        : 'Enter the approver’s credential reference.';
    }
    return null;
  }

  /**
   * Starts a fresh approval interaction when switching modes while retaining the input values.
   * @param enabled - Whether the current version will be published immediately.
   */
  private setApprovalValidation(enabled: boolean): void {
    this.approvalSubmitted.set(false);
    for (const field of APPROVAL_FIELDS) {
      const control = this.form.controls.metadata.controls[field];
      control.markAsUntouched({ onlySelf: true });
      control.markAsPristine({ onlySelf: true });
      if (enabled) control.enable({ emitEvent: false });
      else control.disable({ emitEvent: false });
    }
    if (!enabled) {
      this.approvalValidationRevision += 1;
      this.clearApprovalFieldErrors();
    }
  }

  /**
   * Removes approval errors while retaining server feedback for other fields.
   */
  private clearApprovalFieldErrors(): void {
    for (const field of APPROVAL_FIELDS) {
      this.onRootFieldEdited(field);
    }
  }

  /**
   * Focuses the native orchard combobox once its validation feedback has rendered.
   *
   * @returns {void}
   */
  private focusInvalidOrchardPicker(): void {
    if (!this.orchardSelectionError()) return;
    afterNextRender(
      {
        write: () => {
          if (!this.owns()) return;
          this.orchardPicker()
            ?.nativeElement.querySelector<HTMLInputElement>(
              '#create-designated-orchards[aria-invalid="true"]',
            )
            ?.focus();
        },
      },
      { injector: this.injector },
    );
  }

  /**
   * Requests the active lifecycle detail modal when creation returns `ActiveLifecycleAlreadyExists`.
   *
   * @returns {Promise<void>} Completes after looking up the active version.
   */
  protected async openExistingActiveVersion(): Promise<void> {
    const varietyId = this.form.controls.varietyId.value;
    if (!varietyId || !isRecordId(varietyId) || this.openingExisting() || !this.owns()) {
      return;
    }

    const token = ++this.activeShortcutToken;
    this.openingExisting.set(true);
    try {
      const result = await this.service.getCurrentByVariety(
        varietyId,
        () => this.owns() && token === this.activeShortcutToken,
      );
      if (!this.owns() || token !== this.activeShortcutToken) {
        return;
      }
      if (result.ok && result.value.id && isRecordId(result.value.id)) {
        this.openExisting.emit(result.value.id);
      }
    } finally {
      if (this.owns() && token === this.activeShortcutToken) {
        this.openingExisting.set(false);
      }
    }
  }
}
