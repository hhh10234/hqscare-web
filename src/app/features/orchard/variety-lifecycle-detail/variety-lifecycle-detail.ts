import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  AbstractControl,
  FormControl,
  NonNullableFormBuilder,
  ReactiveFormsModule,
  ValidationErrors,
  ValidatorFn,
  Validators,
} from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { VarietyLifecycleDetailDto } from '@api/models/variety-lifecycle-detail-dto';
import { VarietyLifecycleVersionDto } from '@api/models/variety-lifecycle-version-dto';
import { AuthService } from '@core/auth/auth.service';
import { ROUTES_REGISTRY } from '@core/routing/constants/routes.constants';
import { HasUnsavedChanges } from '@core/routing/dirty-navigation.guard';
import { isRecordId } from '@core/routing/utils/route-url.util';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { AppFormLabelComponent } from '@shared/components/app-form-label/app-form-label';
import { parseLocalDate } from '@shared/utils/calendar-date.util';
import { MessageService } from 'primeng/api';
import { Button, ButtonDirective } from 'primeng/button';
import { DatePicker } from 'primeng/datepicker';
import { Dialog } from 'primeng/dialog';
import { Message } from 'primeng/message';
import { Skeleton } from 'primeng/skeleton';
import { Tag } from 'primeng/tag';
import { Textarea } from 'primeng/textarea';
import {
  VARIETY_LIFECYCLE_DATE_BOUNDS,
  VARIETY_LIFECYCLE_LIMITS,
  VARIETY_LIFECYCLE_SKELETON_ROWS,
} from '../constants/variety-lifecycle.constants';
import {
  InventoryItemLookupOption,
  NodeErrorMap,
  VarietyLifecycleDetailViewState,
  VarietyLifecycleFailure,
} from '../models/variety-lifecycle.model';
import { VarietyLifecycleService } from '../services/variety-lifecycle.service';
import {
  buildGrowthStagesFormArray,
  detailStagesToDrafts,
  extractLifecycleDraftAndSnapshot,
  formatCalendarDateDisplay,
  isEffectiveDateOnOrAfter,
  mergeInventoryItemOptions,
  parseCalendarDateInput,
  toUpdateVarietyLifecycleRequest,
  validateLifecycleStagePresence,
} from '../utils/variety-lifecycle.util';
import { VarietyLifecycleTreeEditor } from '../variety-lifecycle-tree-editor/variety-lifecycle-tree-editor';
import { VarietyLifecycleTreeView } from '../variety-lifecycle-tree-view/variety-lifecycle-tree-view';

/**
 * Displays a specific variety lifecycle version and full version history (`UC-046`).
 * Strictly distinguishes editable current versions (`isCurrent === true`) from
 * read-only historical versions (`isCurrent === false`).
 */
@Component({
  selector: 'app-variety-lifecycle-detail',
  imports: [
    DatePipe,
    ReactiveFormsModule,
    RouterLink,
    TranslatePipe,
    Button,
    ButtonDirective,
    DatePicker,
    Dialog,
    Message,
    Skeleton,
    Tag,
    Textarea,
    AppFormLabelComponent,
    VarietyLifecycleTreeView,
    VarietyLifecycleTreeEditor,
  ],
  templateUrl: './variety-lifecycle-detail.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class VarietyLifecycleDetail implements HasUnsavedChanges {
  private readonly fb = inject(NonNullableFormBuilder);
  protected readonly service = inject(VarietyLifecycleService);
  private readonly authService = inject(AuthService);
  private readonly messageService = inject(MessageService);
  private readonly translate = inject(TranslateService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  private readonly initialEpoch = this.authService.sessionEpoch();
  private destroyed = false;
  private loadGeneration = 0;
  private uidSequence = 0;
  private discardResolve: ((accept: boolean) => void) | null = null;

  /** Stable client UID factory for edit-mode form nodes. */
  protected readonly nextUid = (): string => `vl-edit-${++this.uidSequence}`;

  protected readonly registry = ROUTES_REGISTRY;
  protected readonly limits = VARIETY_LIFECYCLE_LIMITS;
  protected readonly dateBounds = VARIETY_LIFECYCLE_DATE_BOUNDS;
  protected readonly skeletonRows = VARIETY_LIFECYCLE_SKELETON_ROWS;
  protected readonly traceIdKey = 'Trace ID: {{traceId}}';

  protected readonly routeId = signal('');
  protected readonly viewState = signal<VarietyLifecycleDetailViewState>('loading');
  protected readonly detail = signal<VarietyLifecycleDetailDto | null>(null);
  protected readonly versions = signal<readonly VarietyLifecycleVersionDto[]>([]);
  protected readonly loadFailure = signal<VarietyLifecycleFailure | null>(null);

  protected readonly editMode = signal(false);
  protected readonly submitted = signal(false);
  protected readonly saving = signal(false);
  protected readonly discardVisible = signal(false);
  protected readonly failure = signal<VarietyLifecycleFailure | null>(null);
  protected readonly treeStructureError = signal<string | null>(null);
  protected readonly conflictDismissed = signal(false);

  /** Authoritative flag controlling whether any edit or update operation is allowed. */
  protected readonly isCurrentVersion = computed<boolean>(() => this.detail()?.isCurrent === true);

  /** UUID of the active current version from version history (used for shortcut navigation). */
  protected readonly currentVersionId = computed<string | null>(() => {
    const match = this.versions().find(
      (version) =>
        version.isCurrent === true && typeof version.id === 'string' && isRecordId(version.id),
    );
    return match?.id ?? null;
  });

  /** Earliest selectable effective Date enforced on update to prevent preceding current version. */
  protected readonly minEffectiveDate = computed<Date>(() => {
    return parseLocalDate(this.detail()?.effectiveDate) ?? this.dateBounds.min;
  });

  /** Inventory lookup options merged with any retired items already assigned on this template. */
  protected readonly mergedInventoryOptions = computed<readonly InventoryItemLookupOption[]>(() =>
    mergeInventoryItemOptions(this.service.inventoryItems().options, this.detail()?.stages),
  );

  /** Banner error message lines derived from submit/concurrency failures. */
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

  /** Node-scoped validation errors forwarded to the tree editor. */
  protected readonly nodeErrors = computed<NodeErrorMap>(() => this.failure()?.nodeErrors ?? {});

  /**
   * Validator enforcing that edited `effectiveDate` stays on or after the current version effectiveDate.
   *
   * @returns {ValidatorFn} Angular validator function emitting `{ effectiveDatePrecedesCurrent: true }` when earlier.
   */
  private readonly effectiveDateOnOrAfterValidator: ValidatorFn = (
    control: AbstractControl,
  ): ValidationErrors | null => {
    const value: unknown = control.value;
    if (!(value instanceof Date)) {
      return null;
    }
    return isEffectiveDateOnOrAfter(value, this.detail()?.effectiveDate)
      ? null
      : { effectiveDatePrecedesCurrent: true };
  };

  protected stages = buildGrowthStagesFormArray(this.fb, [], this.nextUid);

  protected readonly editForm = this.fb.group({
    effectiveDate: new FormControl<Date | null>(null, {
      validators: [Validators.required, this.effectiveDateOnOrAfterValidator],
    }),
    reason: this.fb.control('', [Validators.maxLength(VARIETY_LIFECYCLE_LIMITS.reasonMaxLength)]),
    stages: this.stages,
  });

  constructor() {
    /**
     * Prompts native browser unload confirmation when leaving while editing unsaved changes.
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
    this.destroyRef.onDestroy(() => {
      this.destroyed = true;
      ++this.loadGeneration;
      this.discardResolve?.(false);
      window.removeEventListener('beforeunload', handleBeforeUnload);
    });

    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      const nextId = params.get('id') ?? '';
      ++this.loadGeneration;
      this.routeId.set(nextId);
      this.editMode.set(false);
      this.submitted.set(false);
      this.failure.set(null);
      this.treeStructureError.set(null);
      this.conflictDismissed.set(false);
      this.loadFailure.set(null);
      this.detail.set(null);
      this.versions.set([]);
      this.resetEditFormClean();
      void this.loadVersionData(nextId);
    });
  }

  /**
   * Checks whether this component instance still owns the active route parameter and authenticated session.
   *
   * @returns {boolean} True when mounted under the original OrchardOwner session epoch.
   */
  private owns(): boolean {
    return (
      !this.destroyed &&
      this.authService.sessionState() === 'authenticated' &&
      this.authService.sessionEpoch() === this.initialEpoch &&
      this.authService.currentRole() === 'OrchardOwner'
    );
  }

  /**
   * Resets editForm to an empty pristine baseline without leaving dirty edit state behind.
   *
   * @returns {void}
   */
  private resetEditFormClean(): void {
    this.stages = buildGrowthStagesFormArray(this.fb, [], this.nextUid);
    this.editForm.setControl('stages', this.stages);
    this.editForm.controls.effectiveDate.setValue(null, { emitEvent: false });
    this.editForm.controls.reason.setValue('', { emitEvent: false });
    this.editForm.markAsPristine();
    this.editForm.markAsUntouched();
  }

  /**
   * Loads the requested lifecycle version detail and version history with race-safe generation tokens.
   *
   * @param id - Route lifecycle version ID.
   * @param options - Optional flags preserving an active error banner after reload.
   * @returns {Promise<void>} Resolves once detail and version history reads finish or discard.
   */
  protected async loadVersionData(
    id: string,
    options?: { readonly preserveFailure?: boolean },
  ): Promise<void> {
    if (!this.owns()) {
      return;
    }

    if (!isRecordId(id)) {
      this.viewState.set('invalidId');
      return;
    }

    const generation = this.loadGeneration;
    /**
     * Checks whether this async load still owns the mounted detail route and session.
     *
     * @returns {boolean} True when still current.
     */
    const ownsLoad = (): boolean =>
      this.owns() && generation === this.loadGeneration && this.routeId() === id;

    this.viewState.set('loading');
    this.loadFailure.set(null);
    if (!options?.preserveFailure) {
      this.failure.set(null);
    }

    const orchardId = await this.service.ensureOrchardReady();
    if (!ownsLoad()) {
      return;
    }

    if (!orchardId) {
      this.viewState.set('error');
      this.loadFailure.set({
        kind: this.service.orchardState() === 'noOrchard' ? 'orchardNotFound' : 'error',
        messageKey:
          this.service.orchardState() === 'noOrchard'
            ? 'No orchard assigned yet'
            : "Couldn't load your orchard",
        rootFieldErrors: {},
        nodeErrors: {},
        unmappedErrors: [],
        uncertain: false,
      });
      return;
    }

    const [detailResult, versionsResult] = await Promise.all([
      this.service.getById(id, ownsLoad),
      this.service.getVersions(id, ownsLoad),
    ]);

    if (!ownsLoad()) {
      return;
    }

    if (!detailResult.ok) {
      if (detailResult.error.kind === 'discarded') {
        return;
      }
      this.loadFailure.set(detailResult.error);
      if (detailResult.error.kind === 'orchardNotFound') {
        this.viewState.set('orchardNotFound');
      } else if (detailResult.error.kind === 'notFound') {
        this.viewState.set('notFound');
      } else {
        this.viewState.set('error');
      }
      return;
    }

    this.detail.set(detailResult.value);
    if (versionsResult.ok) {
      this.versions.set(versionsResult.value);
    } else {
      this.versions.set([]);
    }

    if (detailResult.value.isCurrent !== true) {
      this.editMode.set(false);
      this.resetEditFormClean();
    }

    this.viewState.set('ready');
    void this.service.ensureInventoryItems();
  }

  /**
   * Formats a backend calendar date string safely without timezone shifts.
   *
   * @param dateStr - Backend `YYYY-MM-DD` date string.
   * @returns {string} Localized `dd/MM/yyyy` text or `'—'`.
   */
  protected formatCalendarDate(dateStr: string | null | undefined): string {
    return formatCalendarDateDisplay(dateStr);
  }

  /**
   * Builds the canonical router URL for any version ID in the version switcher.
   *
   * @param versionId - Lifecycle version UUID.
   * @returns {string | null} Internal detail route URL or null when ID is invalid.
   */
  protected versionUrl(versionId: string | null | undefined): string | null {
    if (!versionId || !isRecordId(versionId)) {
      return null;
    }
    return this.registry.orchardVarietyLifecycleDetail.router.replace(
      ':id',
      encodeURIComponent(versionId),
    );
  }

  /**
   * Transitions the view into edit mode ONLY when viewing the current active version (`isCurrent === true`).
   * Strictly rejects attempts on historical versions.
   *
   * @returns {void}
   */
  protected enterEdit(): void {
    const current = this.detail();
    if (!this.owns() || !current || !this.isCurrentVersion() || this.viewState() !== 'ready') {
      return;
    }

    const drafts = detailStagesToDrafts(current.stages, this.nextUid);
    this.stages = buildGrowthStagesFormArray(this.fb, drafts, this.nextUid);
    this.editForm.setControl('stages', this.stages);
    this.editForm.controls.effectiveDate.setValue(
      parseCalendarDateInput(current.effectiveDate) ?? new Date(),
      { emitEvent: false },
    );
    this.editForm.controls.effectiveDate.updateValueAndValidity({ emitEvent: false });
    this.editForm.controls.reason.setValue('', { emitEvent: false });
    this.editForm.markAsPristine();
    this.editForm.markAsUntouched();

    this.submitted.set(false);
    this.failure.set(null);
    this.treeStructureError.set(null);
    this.conflictDismissed.set(false);
    this.editMode.set(true);

    void this.service.ensureInventoryItems();
  }

  /**
   * Cancels edit mode and restores the read-only display of the loaded current version.
   *
   * @returns {void}
   */
  protected cancelEdit(): void {
    if (this.saving()) {
      return;
    }
    this.editMode.set(false);
    this.submitted.set(false);
    this.failure.set(null);
    this.treeStructureError.set(null);
    this.conflictDismissed.set(false);
    this.resetEditFormClean();
  }

  /**
   * Retries loading orchard inventory lookup items inside edit mode.
   *
   * @returns {void}
   */
  protected onRetryInventory(): void {
    void this.service.reloadInventoryItems();
  }

  /**
   * Retries loading this detail record following a load failure.
   *
   * @returns {void}
   */
  protected onRetryLoad(): void {
    ++this.loadGeneration;
    void this.loadVersionData(this.routeId());
  }

  /**
   * Determines whether leaving or switching versions risks losing active edits or an in-flight update.
   * Always returns false when inspecting historical read-only versions.
   *
   * @returns {boolean} True when current edit mode holds unsaved changes or an active update.
   */
  hasUnsavedChanges(): boolean {
    return (
      this.owns() &&
      this.isCurrentVersion() &&
      this.editMode() &&
      (this.saving() || this.editForm.dirty)
    );
  }

  /**
   * Opens a translated discard confirmation modal when router navigation triggers `dirtyNavigationGuard`.
   *
   * @returns {Promise<boolean>} Resolves true to discard edits and leave, false to stay.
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
   * Resolves the discard confirmation dialog.
   *
   * @param accept - True to discard edits and allow navigation.
   * @returns {void}
   */
  protected resolveDiscard(accept: boolean): void {
    this.discardVisible.set(false);
    this.discardResolve?.(accept);
    this.discardResolve = null;
  }

  /**
   * Marks the edit form dirty when the child tree editor mutates rows or recurrence values.
   *
   * @returns {void}
   */
  protected onTreeMutated(): void {
    this.editForm.markAsDirty();
    this.treeStructureError.set(null);
  }

  /**
   * Clears server error state for a top-level edit field after user modification.
   *
   * @param field - Top-level edit form field name (`effectiveDate`, `reason`).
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
   * Clears node-scoped server validation errors for a modified tree node field.
   *
   * @param event - Edited node UID and field name.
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
   * Evaluates whether a top-level edit field should display validation or server errors.
   *
   * @param controlName - Edit form control name (`effectiveDate` or `reason`).
   * @returns {boolean} True when error styling and message should render.
   */
  protected hasRootError(controlName: 'effectiveDate' | 'reason'): boolean {
    if (this.getRootError(controlName) !== null) {
      return true;
    }
    const ctrl = this.editForm.controls[controlName];
    return ctrl.invalid && (ctrl.touched || ctrl.dirty || this.submitted());
  }

  /**
   * Resolves the localized error message key for a top-level edit field.
   *
   * @param controlName - Edit form control name (`effectiveDate` or `reason`).
   * @returns {string | null} Localized translation key or null.
   */
  protected getRootError(controlName: 'effectiveDate' | 'reason'): string | null {
    const serverMsg = this.failure()?.rootFieldErrors[controlName];
    if (serverMsg) {
      return serverMsg;
    }
    const ctrl = this.editForm.controls[controlName];
    if (!ctrl.invalid || (!ctrl.touched && !ctrl.dirty && !this.submitted())) {
      return null;
    }
    if (controlName === 'reason') {
      return 'Update reason must not exceed 500 characters.';
    }
    if (ctrl.hasError('effectiveDatePrecedesCurrent')) {
      return 'New version effective date must be on or after the current version effective date.';
    }
    return 'Effective date is required.';
  }

  /**
   * Returns `aria-describedby` linking the active error message element ID for an edit control.
   *
   * @param controlName - Edit form control name.
   * @param errorId - Error DOM element ID.
   * @returns {string | null} `errorId` when error is active, else null.
   */
  protected getRootDescribedBy(
    controlName: 'effectiveDate' | 'reason',
    errorId: string,
  ): string | null {
    return this.hasRootError(controlName) ? errorId : null;
  }

  /**
   * Reloads the latest server state after a `409 Common.ConcurrencyConflict` failure, discarding local draft edits.
   *
   * @returns {void}
   */
  protected reloadAfterConflict(): void {
    this.editMode.set(false);
    this.conflictDismissed.set(false);
    this.failure.set(null);
    this.resetEditFormClean();
    ++this.loadGeneration;
    void this.loadVersionData(this.routeId());
  }

  /**
   * Dismisses the concurrency conflict prompt while preserving the user's current form edits for review.
   *
   * @returns {void}
   */
  protected keepDraftAfterConflict(): void {
    this.conflictDismissed.set(true);
    this.failure.set(null);
  }

  /**
   * Validates and submits `PUT /api/variety-lifecycles/{id}` for the current active version only.
   * Strictly aborts if the displayed version is historical (`isCurrent !== true`),
   * handles concurrency conflicts (`409`), historical version blocks, and version UUID transitions cleanly.
   *
   * @returns {Promise<void>} Completes once the update attempt settles.
   */
  protected async submitUpdate(): Promise<void> {
    const current = this.detail();
    const id = this.routeId();
    if (
      !this.owns() ||
      !current ||
      !this.isCurrentVersion() ||
      !this.editMode() ||
      this.saving() ||
      !isRecordId(id)
    ) {
      return;
    }

    this.submitted.set(true);
    this.failure.set(null);
    this.conflictDismissed.set(false);
    this.editForm.markAllAsTouched();

    const { drafts, snapshot } = extractLifecycleDraftAndSnapshot(this.stages);
    const presenceError = validateLifecycleStagePresence(drafts);
    this.treeStructureError.set(presenceError);

    const effectiveDate = this.editForm.controls.effectiveDate.value;
    const rowVersion = current.rowVersion;

    if (!rowVersion || rowVersion.trim().length === 0) {
      this.failure.set({
        kind: 'conflict',
        messageKey: 'Lifecycle version token is missing. Reload the latest version before saving.',
        rootFieldErrors: {},
        nodeErrors: {},
        unmappedErrors: [],
        uncertain: false,
      });
      return;
    }

    if (this.editForm.invalid || presenceError !== null || !effectiveDate) {
      return;
    }

    const activeGeneration = this.loadGeneration;
    /**
     * Guards against applying update responses after route navigation, destruction, or session drift.
     *
     * @returns {boolean} True when this update still owns the mounted current record.
     */
    const ownsUpdate = (): boolean =>
      this.owns() && activeGeneration === this.loadGeneration && this.routeId() === id;

    this.saving.set(true);
    try {
      const request = toUpdateVarietyLifecycleRequest(
        effectiveDate,
        this.editForm.controls.reason.value,
        rowVersion,
        drafts,
      );

      const result = await this.service.update(id, request, snapshot, ownsUpdate);
      if (!ownsUpdate()) {
        return;
      }

      if (!result.ok) {
        if (result.error.kind === 'discarded') {
          return;
        }
        if (result.error.kind === 'historicalReadOnly') {
          this.editMode.set(false);
          this.resetEditFormClean();
          this.failure.set(result.error);
          ++this.loadGeneration;
          await this.loadVersionData(id, { preserveFailure: true });
          return;
        }
        this.failure.set(result.error);
        if (result.error.rootFieldErrors['stages']) {
          this.treeStructureError.set(result.error.rootFieldErrors['stages']);
        }
        return;
      }

      const updated = result.value;
      this.editForm.markAsPristine();
      this.editMode.set(false);
      this.failure.set(null);
      this.treeStructureError.set(null);

      this.messageService.add({
        severity: 'success',
        summary: this.translate.instant('Lifecycle template updated'),
        detail: this.translate.instant('Version v{{version}} is now active.', {
          version: updated.version ?? (current.version ?? 1) + 1,
        }),
      });

      if (updated.id && isRecordId(updated.id) && updated.id !== id) {
        const nextUrl = this.versionUrl(updated.id);
        if (nextUrl) {
          await this.router.navigateByUrl(nextUrl);
          return;
        }
      }

      this.detail.set(updated);
      this.resetEditFormClean();
      const refreshedVersions = await this.service.getVersions(updated.id ?? id, ownsUpdate);
      if (ownsUpdate() && refreshedVersions.ok) {
        this.versions.set(refreshedVersions.value);
      }
    } finally {
      if (this.owns()) {
        this.saving.set(false);
      }
    }
  }
}
