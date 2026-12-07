import { InputProductDto } from '@api/models/input-product-dto';
import { MemberOrchardDetailDto } from '@api/models/member-orchard-detail-dto';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  OnInit,
  signal,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  FormControl,
  NonNullableFormBuilder,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AuthService } from '@core/auth/auth.service';
import { ROUTES_REGISTRY } from '@core/routing/constants/routes.constants';
import { HasUnsavedChanges } from '@core/routing/dirty-navigation.guard';
import { isRecordId } from '@core/routing/utils/route-url.util';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { AppFormLabelComponent } from '@shared/components/app-form-label/app-form-label';
import { MessageService } from 'primeng/api';
import { Button, ButtonDirective } from 'primeng/button';
import { DatePicker } from 'primeng/datepicker';
import { Dialog } from 'primeng/dialog';
import { InputText } from 'primeng/inputtext';
import { Message } from 'primeng/message';
import { MultiSelect } from 'primeng/multiselect';
import { Select } from 'primeng/select';
import { Skeleton } from 'primeng/skeleton';
import {
  VARIETY_LIFECYCLE_DATE_BOUNDS,
  VARIETY_LIFECYCLE_SKELETON_ROWS,
} from '../constants/variety-lifecycle.constants';
import {
  NodeErrorMap,
  VarietyLifecycleFailure,
  VarietyLookupOption,
} from '../models/variety-lifecycle.model';
import { VarietyLifecycleService } from '../services/variety-lifecycle.service';
import {
  buildGrowthStagesFormArray,
  extractLifecycleDraftAndSnapshot,
  toCreateVarietyLifecycleCommand,
  validateLifecycleStagePresence,
  createProtocolMetadataForm,
  protocolMetadataPayload,
  hasProhibitedProtocolProduct,
  VIETGAP_STANDARD_CODE,
} from '../utils/variety-lifecycle.util';
import { VarietyLifecycleTreeEditor } from '../variety-lifecycle-tree-editor/variety-lifecycle-tree-editor';

/**
 * Create page for defining a new orchard variety lifecycle template (`UC-045`),
 * including 3-level hierarchy validation, draft unsaved-changes guard, and race-safe submission.
 */
@Component({
  selector: 'app-variety-lifecycle-create',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    TranslatePipe,
    Button,
    ButtonDirective,
    InputText,
    Select,
    MultiSelect,
    DatePicker,
    Message,
    Dialog,
    Skeleton,
    AppFormLabelComponent,
    VarietyLifecycleTreeEditor,
  ],
  templateUrl: './variety-lifecycle-create.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class VarietyLifecycleCreate implements OnInit, HasUnsavedChanges {
  private readonly fb = inject(NonNullableFormBuilder);
  protected readonly service = inject(VarietyLifecycleService);
  private readonly authService = inject(AuthService);
  private readonly messageService = inject(MessageService);
  private readonly translate = inject(TranslateService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly orchardPicker = viewChild<unknown, ElementRef<HTMLElement>>('orchardPicker', {
    read: ElementRef,
  });

  private readonly initialEpoch = this.authService.sessionEpoch();
  private destroyed = false;
  private uidSequence = 0;
  private discardResolve: ((accept: boolean) => void) | null = null;
  private activeShortcutToken = 0;

  /** Stable node UID factory bound for child tree editor invocations. */
  protected readonly nextUid = (): string => `vl-node-${++this.uidSequence}`;

  protected readonly registry = ROUTES_REGISTRY;
  protected readonly dateBounds = VARIETY_LIFECYCLE_DATE_BOUNDS;
  protected readonly skeletonRows = VARIETY_LIFECYCLE_SKELETON_ROWS;
  protected readonly traceIdKey = 'Trace ID: {{traceId}}';

  protected readonly submitted = signal(false);
  protected readonly saving = signal(false);
  protected readonly savedSuccessfully = signal(false);
  protected readonly discardVisible = signal(false);
  protected readonly failure = signal<VarietyLifecycleFailure | null>(null);
  protected readonly treeStructureError = signal<string | null>(null);
  protected readonly openingExisting = signal(false);

  protected readonly stages = buildGrowthStagesFormArray(
    this.fb,
    [
      {
        uid: this.nextUid(),
        stageOrder: 1,
        stageName: '',
        technicalGuidance: '',
        seasonalStages: [
          {
            uid: this.nextUid(),
            stageOrder: 1,
            stageName: '',
            careActions: [],
          },
        ],
      },
    ],
    this.nextUid,
  );

  protected readonly standardCode = VIETGAP_STANDARD_CODE;
  protected readonly products = signal<readonly InputProductDto[]>([]);
  protected readonly scopeOrchards = signal<MemberOrchardDetailDto[]>([]);
  protected readonly lookupFailed = signal(false);

  protected readonly form = this.fb.group({
    metadata: createProtocolMetadataForm(this.fb),
    varietyId: new FormControl<string | null>(null, { validators: [Validators.required] }),
    effectiveDate: new FormControl<Date | null>(null, { validators: [Validators.required] }),
    stages: this.stages,
  });

  protected readonly scopeType = toSignal(
    this.form.controls.metadata.controls.scopeType.valueChanges,
    {
      initialValue: this.form.controls.metadata.controls.scopeType.value,
    },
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
    this.destroyRef.onDestroy(() => {
      this.destroyed = true;
      ++this.activeShortcutToken;
      this.discardResolve?.(false);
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
    const queryVarietyId = this.route.snapshot.queryParamMap.get('varietyId');
    if (queryVarietyId && isRecordId(queryVarietyId)) {
      this.form.controls.varietyId.setValue(queryVarietyId, { emitEvent: false });
    }
    this.form.markAsPristine();
    void this.initializePage();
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
    this.failure.set(null);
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

    this.saving.set(true);
    try {
      const command = {
        ...protocolMetadataPayload(this.form.controls.metadata),
        ...toCreateVarietyLifecycleCommand(varietyId, effectiveDate, drafts),
        protocolCode: this.form.controls.metadata.controls.protocolCode.value.trim() || null,
      };
      const result = await this.service.create(command, snapshot, () => this.owns());
      if (!this.owns()) {
        return;
      }

      if (!result.ok) {
        if (result.error.kind !== 'discarded') {
          this.failure.set(result.error);
          if (result.error.rootFieldErrors['stages']) {
            this.treeStructureError.set(result.error.rootFieldErrors['stages']);
          }
          this.focusInvalidOrchardPicker();
        }
        return;
      }

      this.savedSuccessfully.set(true);
      this.form.markAsPristine();

      this.messageService.add({
        severity: 'success',
        summary: this.translate.instant('Lifecycle template created'),
      });

      const createdId = result.value.id;
      if (createdId && isRecordId(createdId)) {
        const detailUrl = this.registry.cooperativeVarietyLifecycleDetail.router.replace(
          ':id',
          encodeURIComponent(createdId),
        );
        await this.router.navigateByUrl(detailUrl);
      } else {
        await this.router.navigateByUrl(this.registry.cooperativeVarietyLifecycles.router);
      }
    } finally {
      if (this.owns()) {
        this.saving.set(false);
      }
    }
  }

  /**
   * Resolves the message associated with the designated orchard picker.
   *
   * @returns {string | null} The visible error key, if any.
   */
  protected orchardSelectionError(): string | null {
    return (
      this.failure()?.rootFieldErrors['designatedOrchardIds'] ??
      (this.submitted() && this.form.controls.metadata.hasError('missingOrchards')
        ? 'Select at least one member orchard.'
        : null)
    );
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
   * Navigates to the existing active lifecycle template when creation fails due to `ActiveLifecycleAlreadyExists`.
   *
   * @returns {Promise<void>} Completes once active lookup and navigation settle.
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
        const detailUrl = this.registry.cooperativeVarietyLifecycleDetail.router.replace(
          ':id',
          encodeURIComponent(result.value.id),
        );
        await this.router.navigateByUrl(detailUrl);
      }
    } finally {
      if (this.owns() && token === this.activeShortcutToken) {
        this.openingExisting.set(false);
      }
    }
  }
}
