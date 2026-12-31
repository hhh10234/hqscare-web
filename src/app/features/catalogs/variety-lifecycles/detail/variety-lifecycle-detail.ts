import { GrantPreview } from '@api/models/grant-preview';
import { AppTableTextComponent } from '@shared/components/app-table/app-table-text';
import { AppTableComponent } from '@shared/components/app-table/app-table';
import { AppTableCellDirective } from '@shared/components/app-table/directives/table-cell.directive';
import { ProtocolAdoptionSummaryResponse as ProtocolAdoptionSummaryDto } from '@api/models/protocol-adoption-summary-response';
import { InputProductResponse as InputProductDto } from '@api/models/input-product-response';
import { MemberOrchardDetailResponse as MemberOrchardDetailDto } from '@api/models/member-orchard-detail-response';
import { DatePipe, DOCUMENT } from '@angular/common';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  HostAttributeToken,
  inject,
  Injector,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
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
import { VarietyLifecycleDetailResponse as VarietyLifecycleDetailDto } from '@api/models/variety-lifecycle-detail-response';
import { VarietyLifecycleVersionResponse as VarietyLifecycleVersionDto } from '@api/models/variety-lifecycle-version-response';
import { AuthService } from '@core/auth/auth.service';
import { API_ERROR_CODES } from '@core/http/api-error-codes';
import { ProtocolAcknowledgmentSource } from '@api/models/protocol-acknowledgment-source';
import { ROUTE_LINKS } from '@core/routing/constants/routes.constants';
import { HasUnsavedChanges } from '@core/routing/dirty-navigation.guard';
import { isRecordId } from '@core/routing/utils/route-url.util';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { AppFormLabelComponent } from '@shared/components/app-form-label/app-form-label';
import { ModalFocus } from '@shared/directives/modal-focus/modal-focus';
import { parseLocalDate } from '@shared/utils/calendar-date.util';
import { MessageService } from 'primeng/api';
import { Button, ButtonDirective } from 'primeng/button';
import { DatePicker } from 'primeng/datepicker';
import { Dialog } from 'primeng/dialog';
import { InputText } from 'primeng/inputtext';
import { Message } from 'primeng/message';
import { MultiSelect } from 'primeng/multiselect';
import { Select } from 'primeng/select';
import { Skeleton } from 'primeng/skeleton';
import { Tag } from 'primeng/tag';
import { Textarea } from 'primeng/textarea';
import { Tooltip } from 'primeng/tooltip';
import { map } from 'rxjs';
import {
  VARIETY_LIFECYCLE_DATE_BOUNDS,
  VARIETY_LIFECYCLE_LIMITS,
  VARIETY_LIFECYCLE_SKELETON_ROWS,
} from '@core/variety-lifecycles/constants/variety-lifecycle.constants';
import {
  EMBEDDED_VARIETY_LIFECYCLE_MODAL,
  NodeErrorMap,
  VarietyLifecycleDetailViewState,
  VarietyLifecycleFailure,
} from '@core/variety-lifecycles/models/variety-lifecycle.model';
import { VarietyLifecycleService } from '@core/variety-lifecycles/services/variety-lifecycle.service';
import {
  buildGrowthStagesFormArray,
  detailStagesToDrafts,
  extractLifecycleDraftAndSnapshot,
  formatCalendarDateDisplay,
  isEffectiveDateOnOrAfter,
  parseCalendarDateInput,
  toUpdateVarietyLifecycleRequest,
  validateLifecycleStagePresence,
  createProtocolMetadataForm,
  protocolMetadataPayload,
  hasProhibitedProtocolProduct,
  VIETGAP_STANDARD_CODE,
} from '@core/variety-lifecycles/utils/variety-lifecycle.util';
import { EmbeddedCropSeasonCreate } from '@core/crop-seasons/embedded/embedded-crop-season-create';
import { EmbeddedPhiEvidence } from '@core/crop-seasons/embedded/embedded-phi-evidence';
import { ModalActionToastService } from '@core/notifications/modal-action-toast.service';
import { VarietyLifecycleTreeEditor } from '../components/variety-lifecycle-tree-editor';
import { VarietyLifecycleTreeView } from '../components/variety-lifecycle-tree-view';
import { ProtocolImpactReview } from '@core/variety-lifecycles/utils/protocol-impact-review';
import { ProtocolImpact } from '../components/protocol-impact';
import {
  createProtocolScopeForm,
  ProtocolScopeFields,
  protocolScopePayload,
} from '../components/protocol-scope-fields';

/**
 * Displays a specific variety lifecycle version and full version history (`UC-046`).
 * Strictly distinguishes editable current versions (`isCurrent === true`) from
 * read-only historical versions (`isCurrent === false`).
 */
@Component({
  selector: 'app-variety-lifecycle-detail',
  imports: [
    AppTableTextComponent,
    Tooltip,
    AppTableComponent,
    AppTableCellDirective,
    DatePipe,
    ReactiveFormsModule,
    RouterLink,
    TranslatePipe,
    Button,
    ButtonDirective,
    DatePicker,
    Dialog,
    ModalFocus,
    InputText,
    Message,
    MultiSelect,
    Select,
    Skeleton,
    Tag,
    Textarea,
    AppFormLabelComponent,
    VarietyLifecycleTreeView,
    VarietyLifecycleTreeEditor,
    ProtocolImpact,
    ProtocolScopeFields,
    EmbeddedCropSeasonCreate,
    EmbeddedPhiEvidence,
  ],
  templateUrl: './variety-lifecycle-detail.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class VarietyLifecycleDetail implements HasUnsavedChanges {
  private readonly fb = inject(NonNullableFormBuilder);
  protected readonly service = inject(VarietyLifecycleService);
  private readonly authService = inject(AuthService);
  private readonly messageService = inject(MessageService, { optional: true });
  private readonly modalToast = inject(ModalActionToastService);
  private adoptionAttempt = 0;
  private readonly translate = inject(TranslateService);
  private readonly route = inject(ActivatedRoute, { optional: true });
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly embeddedAttr = inject(new HostAttributeToken('data-embedded-modal'), {
    optional: true,
  });
  private readonly embeddedToken = inject(EMBEDDED_VARIETY_LIFECYCLE_MODAL, { optional: true });
  private readonly isEmbeddedHost = this.embeddedAttr === 'true' || this.embeddedToken === true;
  private readonly document = inject(DOCUMENT);
  private readonly orchardScopePicker = viewChild<Select>('orchardScopePicker');
  private readonly orchardPicker = viewChild<MultiSelect>('orchardPicker');
  private readonly orchardsSubmitted = signal(false);
  private readonly approvalSubmitted = signal(false);
  private readonly updateForm = viewChild<ElementRef<HTMLFormElement>>('updateForm');
  private readonly editHeading = viewChild<ElementRef<HTMLHeadingElement>>('editHeading');
  private readonly updateFailure = viewChild<ElementRef<HTMLElement>>('updateFailure');
  private readonly createSeasonComp = viewChild(EmbeddedCropSeasonCreate);

  private readonly initialEpoch = this.authService.sessionEpoch();
  private destroyed = false;
  private loadGeneration = 0;
  private loadedOrchardId: string | null = null;
  private uidSequence = 0;
  private discardResolve: ((accept: boolean) => void) | null = null;

  /** Stable client UID factory for edit-mode form nodes. */
  protected readonly nextUid = (): string => `vl-edit-${++this.uidSequence}`;

  protected readonly registry = ROUTE_LINKS;
  protected readonly isCooperative = computed(
    () => this.authService.currentRole() === 'CooperativeRepresentative',
  );
  protected readonly listRoute = computed(() =>
    this.isCooperative()
      ? this.registry.cooperativeVarietyLifecycles.router
      : this.registry.orchardVarietyLifecycles.router,
  );
  protected readonly adoptionBusy = signal(false);
  protected readonly adoptionError = signal<string | null>(null);
  protected readonly limits = VARIETY_LIFECYCLE_LIMITS;
  protected readonly dateBounds = VARIETY_LIFECYCLE_DATE_BOUNDS;
  protected readonly skeletonRows = VARIETY_LIFECYCLE_SKELETON_ROWS;

  protected readonly routeId = signal('');
  protected readonly viewState = signal<VarietyLifecycleDetailViewState>('loading');
  protected readonly detail = signal<VarietyLifecycleDetailDto | null>(null);

  /**
   * Identifies an adoption by its ID or its orchard for legacy records.
   * @param adoption - The displayed adoption.
   * @returns The stable identifier used to track the row.
   */
  protected readonly adoptionRowKey = (adoption: ProtocolAdoptionSummaryDto): string =>
    adoption.id ?? adoption.memberOrchardId ?? adoption.orchardName ?? '—';
  protected readonly versions = signal<readonly VarietyLifecycleVersionDto[]>([]);
  protected readonly loadFailure = signal<VarietyLifecycleFailure | null>(null);

  protected readonly editMode = signal(false);
  protected readonly showVersionsInEdit = signal(false);
  protected readonly submitted = signal(false);
  protected readonly blockedUpdate = signal(false);
  protected readonly draftSaved = signal(false);
  protected readonly saving = signal(false);
  protected readonly modeChanged = signal(false);

  /** Keep the original scope and row version until the editor explicitly reloads. */
  private writeModeRequest = 0;
  private readonly draftRetry = signal(false);
  protected readonly writeBlocked = computed(
    () =>
      this.modeChanged() &&
      !(
        this.draftRetry() &&
        this.isDraft() &&
        this.detail()?.orchardScopesEnabled === true &&
        this.editMetadata()?.publishImmediately === false
      ),
  );

  /**
   * Refreshes the capability after a conflict without updating the draft token.
   * @returns A promise that settles after the current request has been handled.
   */
  protected async refreshWriteMode(): Promise<void> {
    const request = ++this.writeModeRequest;
    const current = this.detail();
    const generation = this.loadGeneration;
    const owns = (): boolean =>
      this.owns() &&
      generation === this.loadGeneration &&
      this.writeModeRequest === request &&
      this.detail() === current &&
      this.editMode();
    if (!owns()) return;
    this.modeChanged.set(true);
    this.draftRetry.set(false);
    if (!current?.varietyId) return;
    try {
      const mode = await this.service.getWriteMode(current.varietyId, owns);
      if (owns()) {
        this.modeChanged.set(
          mode.orchardScopesEnabled !== (current.orchardScopesEnabled === true) ||
            mode.legacyPublicationLocked !== false,
        );
      }
    } catch {
      // A manual retry of an existing draft still sends its original mode and row version.
      // Never publish or switch scope while a capability check is unavailable.
      if (owns()) {
        this.draftRetry.set(
          this.failure()?.errorCode === API_ERROR_CODES.Common_ConcurrencyConflict,
        );
      }
    }
  }
  protected readonly publicationReview = new ProtocolImpactReview();
  protected readonly publicationLabel = computed(() => {
    if (this.detail()?.orchardScopesEnabled) {
      if (!this.editMetadata()?.publishImmediately) return 'Save draft';
      return this.publicationReview.result() ? 'Confirm publication' : 'Review publication';
    }
    if (!this.isDraft()) return 'Publish new version';
    return this.editMetadata()?.publishImmediately ? 'Publish protocol' : 'Save draft';
  });
  protected readonly discardVisible = signal(false);
  protected readonly failure = signal<VarietyLifecycleFailure | null>(null);
  protected readonly treeStructureError = signal<string | null>(null);
  protected readonly conflictDismissed = signal(false);
  protected readonly grants = signal<GrantPreview | null>(null);
  protected readonly preview = signal<GrantPreview | null>(null);
  protected readonly selectedOrchards = signal<string[]>([]);
  protected readonly grantSearch = signal('');
  protected readonly missingOnly = signal(false);
  protected readonly grantReason = signal('');
  protected readonly grantBusy = signal(false);
  protected readonly grantMessage = signal('');
  protected readonly candidates = computed(() =>
    (this.grants()?.options ?? []).filter(
      (row) =>
        (!this.missingOnly() || !row.currentVersion) &&
        (row.orchard.name + ' ' + (row.orchard.ownerName ?? ''))
          .toLocaleLowerCase()
          .includes(this.grantSearch().trim().toLocaleLowerCase()),
    ),
  );

  /** Updates the selection and invalidates the previous preview.
   * @param id Orchard identifier.
   */
  protected toggleGrant(id: string): void {
    this.preview.set(null);
    this.selectedOrchards.update((ids) =>
      ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id],
    );
  }

  /** Loads grant candidates, previews affected owners or commits an approved selection.
   * @param mode Operation requested by the representative.
   */
  protected async extend(mode: 'list' | 'preview' | 'confirm'): Promise<void> {
    const lifecycleId = this.detail()?.id;
    if (!this.isCooperative() || !lifecycleId || this.grantBusy()) return;
    const token = this.preview()?.impactToken;
    if (mode === 'confirm' && (!token || this.preview()?.blockedReason)) return;
    this.grantBusy.set(true);
    this.grantMessage.set('');
    this.preview.set(null);
    try {
      const impact = await this.service.extend({
        lifecycleId,
        orchardIds: mode === 'list' ? null : this.selectedOrchards(),
        reason: this.grantReason() || null,
        impactToken: mode === 'confirm' ? (token ?? null) : null,
      });
      if (this.detail()?.id !== lifecycleId || !this.isCooperative()) return;
      if (mode === 'preview') {
        const list = this.grants();
        if (list) {
          const refreshed = new Map(impact.options.map((row) => [row.orchard.id, row]));
          this.grants.set({
            ...list,
            blockedReason: impact.blockedReason,
            options: list.options.map((row) => refreshed.get(row.orchard.id) ?? row),
          });
        }
        if (impact.options.some((row) => row.decision !== 'Assign' && row.decision !== 'Prepare')) {
          this.selectedOrchards.set([]);
          this.grantMessage.set('Check eligibility and reload the preview');
          return;
        }
        this.preview.set(impact);
      } else {
        this.selectedOrchards.set([]);
        this.grants.set(mode === 'list' ? impact : null);
        if (mode === 'confirm') {
          this.grantMessage.set('Protocol assigned');
          this.onSeasonCreatedFromProtocol();
        }
      }
    } catch {
      this.grants.set(null);
      this.selectedOrchards.set([]);
      this.grantMessage.set('Check eligibility and reload the preview');
    } finally {
      this.grantBusy.set(false);
    }
  }

  protected readonly createSeasonVarietyId = signal<string | null>(null);
  protected readonly createSeasonModalOpen = signal(false);
  protected readonly phiModalSeasonId = signal<string | null>(null);

  /** When true, hides standalone back navigation and keeps version switching inside the modal. */
  readonly embeddedModal = input(false);
  /** Target lifecycle version UUID when hosted inside an embedded `<p-dialog>` modal. */
  readonly lifecycleIdInput = input<string | null>(null);
  /** When true (e.g., inside Create Crop Season modal), hides "Create crop season with this protocol". */
  readonly hideCreateSeasonAction = input(false);
  /** Optional callback invoked when the protocol is updated or acknowledged in embedded modal mode. */
  readonly onEmbeddedUpdated = input<(() => void) | null>(null);
  /** Emitted when adoption acknowledgment or template updates succeed. */
  readonly updated = output<void>();
  /** Emitted when embedded Close actions dismiss this view. */
  readonly closed = output<void>();

  /** Opens the Create Crop Season modal prefilled with this protocol's variety ID. */
  protected openCreateSeasonModal(varietyId: string | null | undefined): void {
    if (!this.isCooperative() || this.detail()?.status !== 'Published') return;
    this.createSeasonVarietyId.set(varietyId ?? null);
    this.createSeasonModalOpen.set(true);
  }

  /** Prompts for discard confirmation if dirty, then closes the Create Crop Season modal. */
  protected async requestCloseCreateSeasonModal(): Promise<void> {
    const comp = this.createSeasonComp();
    if (comp && comp.hasUnsavedChanges() && !(await comp.confirmDiscardChanges())) {
      return;
    }
    this.createSeasonModalOpen.set(false);
  }

  /** Closes the Create Crop Season modal and reloads protocol adoption details. */
  protected onSeasonCreatedFromProtocol(): void {
    this.createSeasonModalOpen.set(false);
    const id = this.routeId();
    if (id && isRecordId(id)) {
      void this.loadVersionData(id);
    }
  }

  /** Identifies the published version currently in effect. */
  protected readonly isCurrentVersion = computed<boolean>(() => this.detail()?.isCurrent === true);
  protected readonly isDraft = computed(() => this.detail()?.status === 'Draft');
  protected readonly canEditVersion = computed(
    () =>
      this.isCooperative() &&
      (this.detail()?.canRevise ?? (this.isDraft() || this.isCurrentVersion())),
  );

  protected readonly deletion = signal<VarietyLifecycleDetailDto | null>(null);
  protected readonly deleteFailed = signal(false);
  protected readonly canDeleteDraft = computed(() => {
    const draft = this.detail();
    return (
      this.owns() &&
      this.isCooperative() &&
      !this.editMode() &&
      this.viewState() === 'ready' &&
      draft?.status === 'Draft' &&
      draft.isCurrent === false &&
      draft.approvedAt == null &&
      !draft.adoptions?.length &&
      draft.id === this.routeId() &&
      isRecordId(this.routeId()) &&
      !!draft.varietyName?.trim() &&
      Number.isInteger(draft.version) &&
      /^[A-Za-z0-9+/]{10}[AEIMQUYcgkosw048]=$/.test(draft.rowVersion ?? '')
    );
  });

  /** Drops the confirmation and optionally fetches the latest version. */
  protected dismissDeletion(): void {
    if (this.saving()) return;
    this.deletion.set(null);
    if (this.deleteFailed()) {
      this.deleteFailed.set(false);
      void this.loadVersionData(this.routeId());
    }
  }

  /**
   * Removes only the version still displayed in the confirmation.
   * @returns {Promise<void>} Settles after deletion and list handoff.
   */
  protected async deleteDraft(): Promise<void> {
    const draft = this.deletion();
    if (!draft?.id || !draft.rowVersion || this.saving() || this.deleteFailed()) return;
    /** @returns {boolean} Whether the confirmed draft still owns this view. */
    const owns = (): boolean =>
      this.deletion() === draft && this.detail() === draft && this.canDeleteDraft();
    if (!owns()) return;
    this.saving.set(true);
    try {
      const result = await this.service.deleteDraft(
        { id: draft.id, body: { rowVersion: draft.rowVersion } },
        owns,
      );
      if (!owns()) return;
      if (!result.ok) {
        this.deleteFailed.set(true);
        if (!result.handledGlobally && result.error.kind !== 'discarded') {
          const key =
            result.error.errorCode === API_ERROR_CODES.VarietyLifecycle_DraftDeletionNotAllowed
              ? 'Only unreferenced drafts can be deleted.'
              : result.error.messageKey;
          this.modalToast.show({ key, owns });
        }
        return;
      }
      this.deletion.set(null);
      this.detail.set(null);
      this.viewState.set('notFound');
      this.modalToast.show({
        key: 'Protocol draft deleted.',
        severity: 'success',
        owns: () => this.owns(),
      });
      if (this.embeddedModal()) {
        this.updated.emit();
        this.onEmbeddedUpdated()?.();
        this.closed.emit();
      } else {
        await this.router.navigateByUrl(this.listRoute(), { replaceUrl: true });
      }
    } finally {
      this.saving.set(false);
    }
  }

  /** UUID of the active current version from version history (used for shortcut navigation). */
  protected readonly currentVersionId = computed<string | null>(() => {
    const match = this.versions().find(
      (version) =>
        version.isCurrent === true && typeof version.id === 'string' && isRecordId(version.id),
    );
    return match?.id ?? null;
  });

  protected hasValidCreatedAt(value: string | null | undefined): boolean {
    return typeof value === 'string' && value.trim().length > 0 && !value.startsWith('0001-01-01');
  }

  /** Earliest selectable effective Date enforced on update to prevent preceding current version. */
  protected readonly minEffectiveDate = computed<Date>(() => {
    return this.isCurrentVersion()
      ? (parseLocalDate(this.detail()?.effectiveDate) ?? this.dateBounds.min)
      : this.dateBounds.min;
  });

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
    if (!this.isCurrentVersion() || !(value instanceof Date)) {
      return null;
    }
    return isEffectiveDateOnOrAfter(value, this.detail()?.effectiveDate)
      ? null
      : { effectiveDatePrecedesCurrent: true };
  };

  protected stages = buildGrowthStagesFormArray(this.fb, [], this.nextUid);

  protected readonly standardCode = VIETGAP_STANDARD_CODE;
  protected readonly products = signal<readonly InputProductDto[]>([]);
  protected readonly scopeOrchards = signal<MemberOrchardDetailDto[]>([]);
  protected readonly lookupFailed = signal(false);
  protected readonly lookupsLoading = signal(false);

  protected readonly editForm = this.fb.group({
    metadata: createProtocolMetadataForm(this.fb),
    scope: createProtocolScopeForm(),
    effectiveDate: new FormControl<Date | null>(null, {
      validators: [Validators.required, this.effectiveDateOnOrAfterValidator],
    }),
    reason: this.fb.control('', [Validators.maxLength(VARIETY_LIFECYCLE_LIMITS.reasonMaxLength)]),
    stages: this.stages,
  });

  // Observe the parent form so metadata changes still notify the view after enterEdit replaces it.
  protected readonly editMetadata = toSignal(
    this.editForm.valueChanges.pipe(map(({ metadata }) => metadata)),
    { initialValue: this.editForm.value.metadata },
  );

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
    let metadata = this.editForm.controls.metadata;
    let previous = metadata.getRawValue();
    this.editForm.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.publicationReview.clear();
      const current = this.editForm.controls.metadata;
      const next = current.getRawValue();
      const sameDraft = current === metadata;
      const scopeChanged = previous.scopeType !== next.scopeType;
      const publicationChanged = previous.publishImmediately !== next.publishImmediately;
      metadata = current;
      previous = next;
      if (!sameDraft) return;
      if (scopeChanged) this.resetScopeFeedback(next.scopeType === 'DesignatedOrchards');
      if (publicationChanged) this.resetApprovalFeedback(next.publishImmediately);
    });
    this.destroyRef.onDestroy(() => {
      this.destroyed = true;
      ++this.loadGeneration;
      this.discardResolve?.(false);
      window.removeEventListener('beforeunload', handleBeforeUnload);
    });

    effect(() => {
      const orchardId = this.service.orchardId?.() ?? null;
      if (
        this.isCooperative() ||
        this.loadedOrchardId === null ||
        orchardId === this.loadedOrchardId
      )
        return;
      untracked(() => {
        this.loadedOrchardId = null;
        ++this.loadGeneration;
        this.detail.set(null);
        this.versions.set([]);
        this.adoptionBusy.set(false);
        this.adoptionError.set(null);
        void this.loadVersionData(this.routeId());
      });
    });

    if (!this.isEmbeddedHost) {
      this.route?.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
        this.applyVersionSelection(params.get('id') ?? '');
      });
    }

    effect(() => {
      if (!this.embeddedModal()) {
        return;
      }
      const nextId = this.lifecycleIdInput() ?? '';
      untracked(() => {
        this.applyVersionSelection(nextId);
      });
    });
  }

  /**
   * Resets transient detail/edit state and loads the specified lifecycle version ID.
   *
   * @param nextId - Target lifecycle version ID.
   * @returns {void}
   */
  private applyVersionSelection(nextId: string): void {
    this.deletion.set(null);
    this.deleteFailed.set(false);
    ++this.loadGeneration;
    this.routeId.set(nextId);
    this.editMode.set(false);
    this.submitted.set(false);
    this.orchardsSubmitted.set(false);
    this.approvalSubmitted.set(false);
    this.blockedUpdate.set(false);
    this.draftSaved.set(false);
    this.failure.set(null);
    this.treeStructureError.set(null);
    this.conflictDismissed.set(false);
    this.loadFailure.set(null);
    this.adoptionBusy.set(false);
    this.adoptionError.set(null);
    this.detail.set(null);
    this.versions.set([]);
    this.resetEditFormClean();
    void this.loadVersionData(nextId);
  }

  /**
   * Switches the inspected version in-place when hosted inside a modal dialog.
   *
   * @param versionId - Target lifecycle version UUID.
   * @returns {Promise<void>} Resolves once version data finishes loading.
   */
  protected async switchEmbeddedVersion(versionId: string | null | undefined): Promise<void> {
    if (!versionId || !isRecordId(versionId) || versionId === this.routeId()) {
      return;
    }
    if (this.hasUnsavedChanges() && !(await this.confirmDiscardChanges())) {
      return;
    }
    this.applyVersionSelection(versionId);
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
      (this.authService.currentRole() === 'OrchardOwner' || this.isCooperative())
    );
  }

  /**
   * Resets editForm to an empty pristine baseline without leaving dirty edit state behind.
   *
   * @returns {void}
   */
  private resetEditFormClean(): void {
    this.publicationReview.clear();
    this.editForm.controls.scope.reset({}, { emitEvent: false });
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

    if (!orchardId && !this.isCooperative()) {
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

    this.loadedOrchardId = orchardId;
    /** @returns {boolean} Whether the record context is unchanged while reading the selected version. */
    const ownsOrchard = (): boolean =>
      ownsLoad() &&
      (this.isCooperative() || (this.service.orchardId?.() ?? orchardId) === orchardId);

    const [detailResult, versionsResult] = await Promise.all([
      this.service.getById(id, ownsOrchard),
      this.service.getVersions(id, ownsOrchard),
    ]);

    if (!ownsOrchard()) {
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

    if (!this.canEditVersion()) {
      this.editMode.set(false);
      this.resetEditFormClean();
    }

    this.viewState.set('ready');
  }

  /**
   * Confirms adoption for the loaded version and the current owner orchard.
   * @returns {Promise<void>} Completes after the acknowledgment or its error is visible.
   */
  protected async acknowledgeAdoption(): Promise<void> {
    const detail = this.detail();
    const id = this.routeId();
    const orchardId = this.service.orchardId();
    if (
      this.isCooperative() ||
      !this.owns() ||
      !isRecordId(id) ||
      !orchardId ||
      this.adoptionBusy() ||
      this.viewState() !== 'ready' ||
      detail?.canSelectForNewSeason !== true ||
      detail.currentOrchardAdoptionStatus !== 'PendingAcknowledgment'
    )
      return;
    const generation = this.loadGeneration;
    const attempt = ++this.adoptionAttempt;
    /** @returns {boolean} Whether this action still owns the same owner, orchard and version. */
    const owns = (): boolean =>
      this.owns() &&
      this.loadGeneration === generation &&
      this.adoptionAttempt === attempt &&
      this.service.orchardId() === orchardId &&
      this.routeId() === id;
    this.adoptionBusy.set(true);
    this.adoptionError.set(null);
    try {
      const result = await this.service.acknowledgeAdoption(id, owns);
      if (!owns()) return;
      if (result.ok) {
        this.detail.set({ ...detail, currentOrchardAdoptionStatus: result.value.adoptionStatus });
        this.updated.emit();
        this.onEmbeddedUpdated()?.();
        await this.loadVersionData(id);
      } else if (result.error.kind !== 'discarded') {
        if (!this.embeddedModal()) {
          this.adoptionError.set(result.error.messageKey);
        } else if (!result.handledGlobally) {
          this.modalToast.show({
            key: result.error.messageKey,
            traceId: result.error.traceId,
            owns,
          });
        }
      }
    } finally {
      if (owns()) this.adoptionBusy.set(false);
    }
  }

  /**
   * Formats a backend calendar date string safely without timezone shifts.
   *
   * @param dateStr - Backend `YYYY-MM-DD` date string.
   * @returns {string} Localized `dd/MM/yyyy` text or `'—'`.
   */
  protected acknowledgmentLabel(source: ProtocolAcknowledgmentSource): string {
    switch (source) {
      case 'Explicit':
        return 'Acknowledged by the orchard owner';
      case 'ViaApply':
        return 'Recorded when the care plan was applied';
      default:
        return 'Legacy acknowledgment source unknown';
    }
  }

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
    const route = this.isCooperative()
      ? this.registry.cooperativeVarietyLifecycleDetail
      : this.registry.orchardVarietyLifecycleDetail;
    return route.router.replace(':id', encodeURIComponent(versionId));
  }

  /**
   * Opens the editor for the selected draft or the current published version.
   *
   * @returns {void}
   */
  protected enterEdit(): void {
    const current = this.detail();
    if (!this.owns() || !current || !this.canEditVersion() || this.viewState() !== 'ready') {
      return;
    }

    ++this.writeModeRequest;
    this.modeChanged.set(false);
    this.editForm.setControl('metadata', createProtocolMetadataForm(this.fb, current));
    this.publicationReview.clear();
    if (current.orchardScopesEnabled) {
      const draftScopes = current.scopeRows?.filter((scope) => scope.state === 'Proposed') ?? [];
      this.editForm.controls.metadata.controls.publishImmediately.setValue(false);
      if (current.status === 'Draft' && draftScopes.length > 0) {
        this.editForm.controls.metadata.controls.designatedOrchardIds.setValue(
          draftScopes.filter((scope) => !scope.reason).map((scope) => scope.memberOrchardId),
        );
      }
      this.editForm.controls.scope.setValue({
        effectiveTo: current.effectiveTo ?? '',
        reviewOn: current.reviewOn ?? '',
        excludedOrchardIds: draftScopes
          .filter((scope) => !!scope.reason)
          .map((scope) => scope.memberOrchardId),
      });
    }
    const drafts = detailStagesToDrafts(current.stages, this.nextUid);
    this.stages = buildGrowthStagesFormArray(this.fb, drafts, this.nextUid);
    this.editForm.setControl('stages', this.stages);
    this.editForm.controls.effectiveDate.setValue(
      parseCalendarDateInput(current.effectiveDate) ?? new Date(),
      { emitEvent: false },
    );
    this.editForm.controls.effectiveDate.updateValueAndValidity({ emitEvent: false });
    this.editForm.controls.reason.setValue(
      current.scopeRows?.find((scope) => scope.state === 'Proposed' && scope.reason)?.reason ?? '',
      { emitEvent: false },
    );
    this.editForm.markAsPristine();
    this.editForm.markAsUntouched();

    this.submitted.set(false);
    this.orchardsSubmitted.set(false);
    this.approvalSubmitted.set(false);
    this.failure.set(null);
    this.treeStructureError.set(null);
    this.conflictDismissed.set(false);
    this.blockedUpdate.set(false);
    this.draftSaved.set(false);
    this.showVersionsInEdit.set(false);
    this.editMode.set(true);
    afterNextRender(
      {
        write: () => {
          const heading = this.editHeading()?.nativeElement;
          heading?.scrollIntoView?.({ block: 'start' });
          heading?.focus({ preventScroll: true });
        },
      },
      { injector: this.injector },
    );
    void this.loadProtocolLookups();
  }

  /**
   * Opens draft editing directly in publish mode so technical approval fields are visible.
   *
   * @returns {void}
   */
  protected enterPublishDraft(): void {
    this.enterEdit();
    if (!this.editMode()) {
      return;
    }
    const metadata = this.editForm.controls.metadata;
    metadata.controls.publishImmediately.setValue(true);
    metadata.updateValueAndValidity();
  }

  /**
   * Toggles the version switcher panel while editing in full-width mode.
   *
   * @returns {void}
   */
  protected toggleVersionsInEdit(): void {
    this.showVersionsInEdit.update((open) => !open);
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
    this.showVersionsInEdit.set(false);
    this.submitted.set(false);
    this.orchardsSubmitted.set(false);
    this.approvalSubmitted.set(false);
    this.failure.set(null);
    this.treeStructureError.set(null);
    this.conflictDismissed.set(false);
    this.resetEditFormClean();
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
      this.canEditVersion() &&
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
   * @param field - Canonical server error key for a top-level edit field.
   * @returns {void}
   */
  protected onRootFieldEdited(field: string): void {
    const current = this.failure();
    if (
      (field === 'reason' || field === 'changeSummary') &&
      current?.errorCode === API_ERROR_CODES.VarietyLifecycle_ChangeSummaryRequired
    ) {
      this.failure.set(null);
      return;
    }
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
   * Returns the message for an invalid protocol name after editing or trying to save.
   * @returns {string | null} Protocol name error key when visible.
   */
  protected protocolNameError(): string | null {
    const serverError = this.failure()?.rootFieldErrors['protocolName'];
    const name = this.editForm.controls.metadata.controls.protocolName;
    if (serverError) return serverError;
    if (!name.invalid || (!name.touched && !name.dirty && !this.submitted())) return null;
    return name.hasError('required')
      ? 'Enter the protocol name.'
      : 'The protocol name must be at most 200 characters.';
  }

  /**
   * Discards orchard selection feedback and data that no longer apply to the draft scope.
   * @param designated - Whether the designated orchard branch is active.
   */
  private resetScopeFeedback(designated: boolean): void {
    this.orchardsSubmitted.set(false);
    this.onRootFieldEdited('designatedOrchardIds');
    const orchardIds = this.editForm.controls.metadata.controls.designatedOrchardIds;
    if (designated) {
      orchardIds.markAsUntouched({ onlySelf: true });
      orchardIds.markAsPristine({ onlySelf: true });
      return;
    }
    const overlay = this.orchardPicker();
    const fields = this.document.getElementById('edit-designated-orchards-fields');
    if (overlay?.overlayVisible || fields?.contains(this.document.activeElement)) {
      overlay?.hide(false);
      this.orchardScopePicker()?.focus();
    }
    orchardIds.reset([], { emitEvent: false });
  }

  /**
   * Restarts validation on publication mode changes while preserving entered approval details.
   * @param enabled - Whether immediate publication was selected.
   */
  private resetApprovalFeedback(enabled: boolean): void {
    this.approvalSubmitted.set(false);
    const controls = this.editForm.controls.metadata.controls;
    for (const field of ['approverTechnicalTitle', 'approverCredentialRef'] as const) {
      controls[field].markAsUntouched({ onlySelf: true });
      controls[field].markAsPristine({ onlySelf: true });
      this.onRootFieldEdited(field);
    }
    const approval = this.document.getElementById('edit-approval-fields');
    if (!enabled && approval?.contains(this.document.activeElement)) {
      this.document.getElementById('edit-publish-immediately')?.focus();
    }
  }

  /**
   * Resolves an orchard-selection error for the designated scope after a save attempt.
   * @returns {string | null} Orchard selection error key when visible.
   */
  protected orchardSelectionError(): string | null {
    const metadata = this.editForm.controls.metadata;
    if (metadata.controls.scopeType.value !== 'DesignatedOrchards') return null;
    const orchardIds = metadata.controls.designatedOrchardIds;
    return (
      this.failure()?.rootFieldErrors['designatedOrchardIds'] ??
      ((this.orchardsSubmitted() || orchardIds.touched || orchardIds.dirty) &&
      metadata.hasError('missingOrchards')
        ? 'Select at least one member orchard.'
        : null)
    );
  }

  /**
   * Reports the missing approval details only on the field that needs correction.
   * @param field - Technical title or credential field.
   * @returns {string | null} Approval error key when visible.
   */
  protected approvalFieldError(
    field: 'approverTechnicalTitle' | 'approverCredentialRef',
  ): string | null {
    const metadata = this.editForm.controls.metadata;
    if (!metadata.controls.publishImmediately.value) return null;
    const control = metadata.controls[field];
    return (
      this.failure()?.rootFieldErrors[field] ??
      ((this.approvalSubmitted() || control.touched || control.dirty) &&
      metadata.hasError('missingApproval') &&
      !control.value.trim()
        ? field === 'approverTechnicalTitle'
          ? 'Enter the approver’s technical title.'
          : 'Enter the approver’s credential reference.'
        : null)
    );
  }

  /**
   * Connects the publication-level summary rejection to the editable summary field.
   * @returns {string | null} Change summary message when the server rejects the update.
   */
  protected changeSummaryError(): string | null {
    const failure = this.failure();
    if (failure?.errorCode === API_ERROR_CODES.VarietyLifecycle_ChangeSummaryRequired) {
      return 'Enter a change summary or update reason before publishing a new version.';
    }
    return failure?.rootFieldErrors['changeSummary'] ?? null;
  }

  /**
   * Moves focus to the first visible invalid control or the relevant feedback when none can receive focus.
   * @param serverFailure - Whether to fall back to the server error banner instead of the local form summary.
   */
  private focusUpdateFeedback(serverFailure: boolean): void {
    const generation = this.loadGeneration;
    afterNextRender(
      {
        write: () => {
          if (!this.owns() || this.loadGeneration !== generation || !this.editMode()) return;
          const form = this.updateForm()?.nativeElement;
          const invalidControl = form?.querySelector<HTMLElement>(
            'input[aria-invalid="true"]:not(:disabled), [role="combobox"][aria-invalid="true"][tabindex="0"], textarea[aria-invalid="true"]:not(:disabled)',
          );
          const summary = serverFailure
            ? this.updateFailure()?.nativeElement
            : form?.querySelector<HTMLElement>('#edit-validation-summary');
          const feedback = invalidControl ?? summary;
          feedback?.scrollIntoView?.({ block: 'center' });
          feedback?.focus({ preventScroll: true });
        },
      },
      { injector: this.injector },
    );
  }

  /**
   * Reloads a conflicted version after confirming that scoped draft edits can be discarded.
   *
   * @returns {Promise<void>} Resolves after the reload or when the editor no longer owns the action.
   */
  protected async reloadAfterConflict(): Promise<void> {
    if (this.saving() || !this.owns()) return;

    const id = this.routeId();
    const generation = this.loadGeneration;
    if (this.detail()?.orchardScopesEnabled && this.hasUnsavedChanges()) {
      if (!(await this.confirmDiscardChanges())) return;
      if (!this.owns() || this.routeId() !== id || this.loadGeneration !== generation) return;
    }

    if (this.saving()) return;
    this.cancelEdit();
    ++this.loadGeneration;
    await this.loadVersionData(id);
  }
  protected canReloadConflict(): boolean {
    return this.failure()?.errorCode !== API_ERROR_CODES.VarietyLifecycle_ImpactChanged;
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
   * Fetches both cooperative catalogs for the current form.
   * @returns {Promise<void>} Resolves once selectors have loaded or surfaced an error.
   */
  protected async loadProtocolLookups(): Promise<void> {
    const id = this.routeId();
    /** @returns {boolean} Whether the editor still owns these catalog requests. */
    const owns = (): boolean => this.owns() && id === this.routeId() && this.editMode();
    this.lookupFailed.set(false);
    this.lookupsLoading.set(true);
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
    } finally {
      if (owns()) this.lookupsLoading.set(false);
    }
  }

  /**
   * Updates a draft or publishes the successor to the current version using its concurrency token.
   *
   * @returns {Promise<void>} Completes once the update attempt settles.
   */
  protected async submitUpdate(): Promise<void> {
    const current = this.detail();
    const id = this.routeId();
    if (
      !this.owns() ||
      !current ||
      !this.canEditVersion() ||
      !this.editMode() ||
      this.writeBlocked() ||
      this.saving() ||
      !isRecordId(id)
    ) {
      return;
    }

    this.submitted.set(true);
    const { scopeType, publishImmediately } = this.editForm.controls.metadata.getRawValue();
    this.orchardsSubmitted.set(scopeType === 'DesignatedOrchards');
    this.approvalSubmitted.set(publishImmediately);
    this.blockedUpdate.set(false);
    this.failure.set(null);
    this.conflictDismissed.set(false);
    this.editForm.markAllAsTouched();

    const { drafts, snapshot } = extractLifecycleDraftAndSnapshot(this.stages);
    const presenceError = hasProhibitedProtocolProduct(drafts, this.products())
      ? 'Prohibited products cannot be assigned to a VietGAP care action.'
      : validateLifecycleStagePresence(drafts);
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
      this.focusUpdateFeedback(true);
      return;
    }

    if (this.editForm.invalid || presenceError !== null || !effectiveDate) {
      this.blockedUpdate.set(true);
      this.focusUpdateFeedback(false);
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
      const request = {
        ...protocolMetadataPayload(this.editForm.controls.metadata),
        expectedOrchardScopesEnabled: current.orchardScopesEnabled === true,
        ...(current.orchardScopesEnabled ? protocolScopePayload(this.editForm.controls.scope) : {}),
        ...toUpdateVarietyLifecycleRequest(
          effectiveDate,
          this.editForm.controls.reason.value,
          rowVersion,
          drafts,
        ),
      };

      let impactToken: string | undefined;
      if (current.orchardScopesEnabled && request.publishImmediately) {
        const proposal = { update: request, create: null, targetLifecycleId: id };
        const review = await this.publicationReview.confirm(proposal, () =>
          this.service.previewPublication(proposal, snapshot, ownsUpdate),
        );
        if (!ownsUpdate()) return;
        if (!review.ready) {
          if (review.error) this.failure.set(review.error);
          if (review.error?.kind === 'conflict') await this.refreshWriteMode();
          return;
        }
        impactToken = review.impactToken;
      }

      const result = await this.service.update(
        id,
        impactToken ? { ...request, impactToken } : request,
        snapshot,
        ownsUpdate,
      );
      this.publicationReview.clear();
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
        if (result.error.kind === 'conflict') {
          await this.refreshWriteMode();
          if (!ownsUpdate()) return;
        }
        if (
          this.embeddedModal() &&
          !result.handledGlobally &&
          result.error.kind !== 'conflict' &&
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
              owns: ownsUpdate,
            });
          }
        }
        if (result.error.rootFieldErrors['stages']) {
          this.treeStructureError.set(result.error.rootFieldErrors['stages']);
        }
        this.focusUpdateFeedback(true);
        return;
      }

      const updated = result.value;
      this.editForm.markAsPristine();
      this.editMode.set(false);
      this.failure.set(null);
      this.treeStructureError.set(null);
      this.draftSaved.set(updated.status === 'Draft');

      this.messageService?.add({
        severity: 'success',
        summary: this.translate.instant(
          updated.status === 'Draft' ? 'Protocol draft saved' : 'Protocol version published',
        ),
        detail:
          updated.status === 'Draft'
            ? undefined
            : this.translate.instant(
                current.orchardScopesEnabled
                  ? 'Version v{{version}} has been published.'
                  : 'Version v{{version}} is now active.',
                {
                  version: updated.version ?? current.version ?? 1,
                },
              ),
      });
      this.updated.emit();
      this.onEmbeddedUpdated()?.();

      if (updated.id && isRecordId(updated.id) && updated.id !== id) {
        if (this.embeddedModal()) {
          ++this.loadGeneration;
          this.routeId.set(updated.id);
          this.detail.set(updated);
          this.resetEditFormClean();
          if (current.orchardScopesEnabled) {
            await this.loadVersionData(updated.id);
            return;
          }
          const refreshedVersions = await this.service.getVersions(
            updated.id,
            () => this.owns() && this.routeId() === updated.id,
          );
          if (this.owns() && this.routeId() === updated.id && refreshedVersions.ok) {
            this.versions.set(refreshedVersions.value);
          }
          return;
        }
        const nextUrl = this.versionUrl(updated.id);
        if (nextUrl) {
          await this.router.navigateByUrl(nextUrl);
          return;
        }
      }

      this.detail.set(updated);
      this.resetEditFormClean();
      if (current.orchardScopesEnabled) {
        await this.loadVersionData(id);
        return;
      }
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
