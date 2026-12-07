import { toSignal } from '@angular/core/rxjs-interop';
import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  OnInit,
  signal,
} from '@angular/core';
import {
  FormControl,
  NonNullableFormBuilder,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { RouterLink } from '@angular/router';
import { CarePlanAdjustmentApprovalStatus } from '@api/models/care-plan-adjustment-approval-status';
import { ProtocolExceptionItemDto } from '@api/models/protocol-exception-item-dto';
import { MemberOrchardDetailDto } from '@api/models/member-orchard-detail-dto';
import { AuthService } from '@core/auth/auth.service';
import { ROUTES_REGISTRY } from '@core/routing/constants/routes.constants';
import { isValidUuid } from '@core/routing/utils/route-param.util';
import { featureError, FeatureError } from '@core/http/utils/form-error.util';
import { AppPaginationComponent } from '@shared/components/app-pagination/app-pagination';
import {
  PageChangeEvent,
  PageSize,
} from '@shared/components/app-pagination/models/pagination.model';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { Button } from 'primeng/button';
import { Dialog } from 'primeng/dialog';
import { InputText } from 'primeng/inputtext';
import { Message } from 'primeng/message';
import { Select } from 'primeng/select';
import { Tag } from 'primeng/tag';
import { Textarea } from 'primeng/textarea';
import { VarietyLifecycleService } from '../services/variety-lifecycle.service';
import {
  formatCalendarDateDisplay,
  requiredTrimmedValidator,
} from '../utils/variety-lifecycle.util';

const STANDARD_CARE_ACTIONS = ['Watering', 'Fertilizing', 'Fertilization', 'Pruning', 'Pesticide'];

@Component({
  selector: 'app-variety-lifecycle-exceptions',
  templateUrl: './variety-lifecycle-exceptions.html',
  imports: [
    AppPaginationComponent,
    Button,
    DatePipe,
    Dialog,
    InputText,
    Message,
    ReactiveFormsModule,
    RouterLink,
    Select,
    Tag,
    Textarea,
    TranslatePipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class VarietyLifecycleExceptions implements OnInit {
  protected readonly service = inject(VarietyLifecycleService);
  private readonly auth = inject(AuthService);
  private readonly destroy = inject(DestroyRef);
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly epoch = this.auth.sessionEpoch();
  private generation = 0;

  protected readonly protocolRoute = ROUTES_REGISTRY.cooperativeVarietyLifecycles.router;
  protected readonly rows = signal<ProtocolExceptionItemDto[]>([]);
  protected readonly loading = signal(true);
  protected readonly error = signal<FeatureError | null>(null);
  protected readonly lookupError = signal(false);
  protected readonly orchards = signal<MemberOrchardDetailDto[]>([]);
  protected readonly pageIndex = signal(0);
  protected readonly pageSize = signal<PageSize>(12);
  protected readonly total = signal(0);
  private readonly approvalStatuses: CarePlanAdjustmentApprovalStatus[] = [
    'PendingExceptionReview',
    'AutoApproved',
    'ApprovedException',
    'Rejected',
  ];
  private readonly translate = inject(TranslateService);
  private readonly careActionLabels = this.translate.translate(STANDARD_CARE_ACTIONS);
  private readonly optionLabels = this.translate.translate([
    'All statuses',
    'All varieties',
    'All orchards',
    'Choose a decision',
    'Approve',
    'Reject',
    ...this.approvalStatuses,
  ]);
  protected readonly approvalStatusOptions = computed(() => [
    { value: null, label: this.optionLabel('All statuses') },
    ...this.approvalStatuses.map((value) => ({ value, label: this.optionLabel(value) })),
  ]);
  protected readonly varietyOptions = computed(() => [
    { value: null, label: this.optionLabel('All varieties') },
    ...this.service
      .varieties()
      .options.map((option) => ({ value: option.id, label: option.label })),
  ]);
  protected readonly orchardOptions = computed(() => [
    { value: null, label: this.optionLabel('All orchards') },
    ...this.orchards().map((option) => ({ value: option.id, label: option.orchardName })),
  ]);
  protected readonly filters = this.fb.group({
    varietyId: new FormControl<string | null>(null),
    memberOrchardId: new FormControl<string | null>(null),
    approvalStatus: new FormControl<CarePlanAdjustmentApprovalStatus | null>(
      'PendingExceptionReview',
    ),
  });

  protected readonly review = signal<ProtocolExceptionItemDto | null>(null);
  protected readonly canApproveSelected = computed<boolean>(
    () => this.review()?.phiDecision?.canApprove === true,
  );
  protected readonly decisionOptions = computed(() => {
    const values: ('Approve' | 'Reject')[] =
      this.review()?.phiDecision?.canApprove === true ? ['Approve', 'Reject'] : ['Reject'];
    return [
      { value: null, label: this.optionLabel('Choose a decision') },
      ...values.map((value) => ({ value, label: this.optionLabel(value) })),
    ];
  });
  protected readonly reviewNotice = signal<readonly string[]>([]);
  protected readonly saving = signal(false);
  protected readonly reviewError = signal<FeatureError | null>(null);
  protected readonly form = this.fb.group({
    decision: new FormControl<'Approve' | 'Reject' | null>(null, Validators.required),
    reviewDecisionNote: this.fb.control('', requiredTrimmedValidator),
    reviewerCredentialRef: this.fb.control('', requiredTrimmedValidator),
  });

  protected readonly decision = toSignal(this.form.controls.decision.valueChanges, {
    initialValue: null,
  });

  ngOnInit(): void {
    void this.loadLookups();
    void this.load();
  }

  /**
   * Resolves an option label from the current translation dictionary.
   * @param key - Option label key.
   * @returns {string} Translated label or its English text.
   */
  private optionLabel(key: string): string {
    const label = this.optionLabels()[key];
    return typeof label === 'string' ? label : key;
  }

  protected careActionName(careType: string | null | undefined): string {
    const trimmed = careType?.trim();
    if (!trimmed) {
      return '—';
    }
    if (!STANDARD_CARE_ACTIONS.includes(trimmed)) {
      return trimmed;
    }
    const label = this.careActionLabels()[trimmed];
    return typeof label === 'string' ? label : trimmed;
  }

  protected formatDate(value: string | null | undefined): string {
    return formatCalendarDateDisplay(value);
  }

  /**
   * Checks that work still belongs to the mounted cooperative member session.
   * @returns {boolean} Whether results can be applied.
   */
  private owns(): boolean {
    return (
      !this.destroy.destroyed &&
      this.auth.sessionEpoch() === this.epoch &&
      this.auth.currentRole() === 'CooperativeRepresentative'
    );
  }

  /**
   * Loads variety and orchard choices for the queue filters.
   * @returns {Promise<void>} Queue filters have populated or display a retry.
   */
  protected async loadLookups(): Promise<void> {
    this.lookupError.set(false);
    try {
      const [orchards] = await Promise.all([
        this.service.loadProtocolOrchards(() => this.owns()),
        this.service.reloadVarieties(),
      ]);
      if (this.owns()) this.orchards.set(orchards);
    } catch {
      if (this.owns()) this.lookupError.set(true);
    }
  }

  /**
   * Applies a fresh filter selection from the first page.
   */
  protected applyFilters(): void {
    this.pageIndex.set(0);
    void this.load();
  }

  /**
   * Applies a requested page and page size.
   * @param event - Shared pagination event.
   */
  protected changePage(event: PageChangeEvent): void {
    this.pageIndex.set(event.pageIndex);
    if (event.pageSize === 12 || event.pageSize === 25 || event.pageSize === 50)
      this.pageSize.set(event.pageSize);
    void this.load();
  }

  /**
   * Refreshes the queue under the current filters and discards late responses.
   * @returns {Promise<void>} Latest response has settled.
   */
  protected async load(): Promise<void> {
    const generation = ++this.generation;
    /** @returns {boolean} Whether this is the current queue refresh. */
    const owns = (): boolean => this.owns() && generation === this.generation;
    this.loading.set(true);
    this.error.set(null);
    this.rows.set([]);
    const filters = this.filters.getRawValue();
    try {
      const result = await this.service.getExceptions(
        {
          pageNumber: this.pageIndex() + 1,
          pageSize: this.pageSize(),
          approvalStatus: filters.approvalStatus ?? undefined,
          memberOrchardId: filters.memberOrchardId ?? undefined,
          varietyId: filters.varietyId ?? undefined,
        },
        owns,
      );
      if (!owns()) return;
      this.total.set(result.metadata.totalCount);
      if (
        !result.items.length &&
        this.pageIndex() > Math.max(0, Math.ceil(result.metadata.totalCount / this.pageSize()) - 1)
      ) {
        this.pageIndex.set(
          Math.max(0, Math.ceil(result.metadata.totalCount / this.pageSize()) - 1),
        );
        await this.load();
        return;
      }
      this.rows.set(result.items);
      const adjustmentId = this.review()?.adjustmentId;
      if (adjustmentId) {
        const updated = result.items.find((row) => row.adjustmentId === adjustmentId);
        if (updated) {
          this.review.set(updated);
        } else if (this.reviewError()) {
          this.review.update((item) => (item ? { ...item, approvalStatus: undefined } : null));
        }
      }
    } catch (error: unknown) {
      if (owns())
        this.error.set(
          featureError(error) ?? {
            key: "Couldn't load protocol exceptions.",
            fields: {},
            conflict: false,
          },
        );
    } finally {
      if (owns()) this.loading.set(false);
    }
  }

  /**
   * Opens a review for a pending adjustment.
   * @param item - Queue item selected by the representative.
   */
  protected openReview(item: ProtocolExceptionItemDto): void {
    if (
      !this.owns() ||
      item.approvalStatus !== 'PendingExceptionReview' ||
      !isValidUuid(item.adjustmentId)
    )
      return;
    this.form.reset();
    this.reviewError.set(null);
    this.review.set(item);
    if (!item.seasonRowVersion) {
      this.reviewError.set({
        key: 'Reload the current exception before saving a decision.',
        fields: {},
        conflict: true,
      });
      void this.load();
    }
  }

  /**
   * Dismisses the review while no decision is being submitted.
   */
  protected closeReview(): void {
    if (!this.saving()) this.review.set(null);
  }

  /**
   * Submits a decision and refreshes the affected queue page.
   * @returns {Promise<void>} Decision complete or actionable server error displayed.
   */
  protected async submitReview(): Promise<void> {
    const item = this.review();
    const adjustmentId = item?.adjustmentId;
    if (
      !isValidUuid(adjustmentId) ||
      !this.owns() ||
      this.saving() ||
      item?.approvalStatus !== 'PendingExceptionReview'
    )
      return;
    this.form.markAllAsTouched();
    if (this.form.invalid) return;
    const draft = this.form.getRawValue();
    const rowVersion = item.seasonRowVersion;
    if (
      !draft.decision ||
      !rowVersion ||
      (draft.decision === 'Approve' && item.phiDecision?.canApprove !== true)
    )
      return;
    /** @returns {boolean} Whether this action still belongs to the active review. */
    const owns = (): boolean => this.owns() && this.review()?.adjustmentId === adjustmentId;
    this.saving.set(true);
    this.reviewError.set(null);
    try {
      const result = await this.service.reviewException(
        {
          adjustmentId,
          body: {
            decision: draft.decision,
            rowVersion,
            reviewDecisionNote: draft.reviewDecisionNote.trim(),
            reviewerCredentialRef: draft.reviewerCredentialRef.trim(),
          },
        },
        owns,
      );
      if (!owns()) return;
      const reasons = result.phiDecision?.reasonCodes ?? [];
      this.review.set(null);
      this.reviewNotice.set(reasons);
      await this.load();
    } catch (error: unknown) {
      if (!owns()) return;
      const failure = featureError(error);
      this.reviewError.set(failure);
      this.form.controls.decision.reset();
      this.review.set({ ...item, seasonRowVersion: undefined });
      await this.load();
    } finally {
      if (this.owns()) this.saving.set(false);
    }
  }
}
