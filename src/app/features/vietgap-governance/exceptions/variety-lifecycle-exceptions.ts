import { AppTableComponent } from '@shared/components/app-table/app-table';
import { AppTableTextComponent } from '@shared/components/app-table/app-table-text';
import { AppTableCellDirective } from '@shared/components/app-table/directives/table-cell.directive';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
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
import { ParamMap, RouterLink } from '@angular/router';
import { CarePlanAdjustmentApprovalStatus } from '@api/models/care-plan-adjustment-approval-status';
import { ProtocolExceptionItemResponse as ProtocolExceptionItemDto } from '@api/models/protocol-exception-item-response';
import { MemberOrchardDetailResponse as MemberOrchardDetailDto } from '@api/models/member-orchard-detail-response';
import { AuthService } from '@core/auth/auth.service';
import { WaiterTimeoutError } from '@core/auth/utils/auth-errors.util';
import { extractProblemDetails } from '@core/http/utils/http-error.util';
import { ModalActionToastService } from '@core/notifications/modal-action-toast.service';
import { ROUTE_LINKS } from '@core/routing/constants/routes.constants';
import {
  injectListRouteQuery,
  readListPageIndex,
  readSingleListParam,
} from '@core/routing/utils/list-route-query';
import { isValidUuid } from '@core/routing/utils/route-param.util';
import { isRecordId } from '@core/routing/utils/route-url.util';
import { featureError, FeatureError } from '@core/http/utils/form-error.util';
import { AppPaginationComponent } from '@shared/components/app-pagination/app-pagination';
import { DEFAULT_PAGE_SIZE } from '@shared/components/app-pagination/constants/pagination.constants';
import {
  PageChangeEvent,
  PageSize,
} from '@shared/components/app-pagination/models/pagination.model';
import { isValidPageSize } from '@shared/components/app-pagination/utils/pagination.util';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { AppFilterComponent } from '@shared/components/app-filter/app-filter';
import {
  FilterApplyPayload,
  FilterField,
  FilterLiteralOption,
} from '@shared/components/app-filter/models/filter.model';
import { ModalFocus } from '@shared/directives/modal-focus/modal-focus';
import { Button, ButtonDirective, ButtonIcon } from 'primeng/button';
import { Dialog } from 'primeng/dialog';
import { InputText } from 'primeng/inputtext';
import { Message } from 'primeng/message';
import { Select } from 'primeng/select';
import { Tag } from 'primeng/tag';
import { Textarea } from 'primeng/textarea';
import { Tooltip } from 'primeng/tooltip';
import { VarietyLifecycleService } from '@core/variety-lifecycles/services/variety-lifecycle.service';
import { ProtocolRule } from '../protocol-rule/protocol-rule';
import {
  formatCalendarDateDisplay,
  requiredTrimmedValidator,
} from '@core/variety-lifecycles/utils/variety-lifecycle.util';

const STANDARD_CARE_ACTIONS = ['Watering', 'Fertilizing', 'Fertilization', 'Pruning', 'Pesticide'];
const DEFAULT_APPROVAL_STATUS = 'PendingExceptionReview';

interface ExceptionFilters {
  varietyId: string | null;
  memberOrchardId: string | null;
  approvalStatus: CarePlanAdjustmentApprovalStatus | null;
}

const DEFAULT_FILTERS: ExceptionFilters = {
  varietyId: null,
  memberOrchardId: null,
  approvalStatus: DEFAULT_APPROVAL_STATUS,
};

@Component({
  selector: 'app-variety-lifecycle-exceptions',
  templateUrl: './variety-lifecycle-exceptions.html',
  imports: [
    AppFilterComponent,
    AppTableComponent,
    AppTableTextComponent,
    ProtocolRule,
    AppTableCellDirective,
    AppPaginationComponent,
    Button,
    ButtonDirective,
    ButtonIcon,
    DatePipe,
    Dialog,
    ModalFocus,
    InputText,
    Message,
    ReactiveFormsModule,
    RouterLink,
    Select,
    Tag,
    Textarea,
    Tooltip,
    TranslatePipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class VarietyLifecycleExceptions implements OnInit {
  protected readonly service = inject(VarietyLifecycleService);
  private readonly auth = inject(AuthService);
  private readonly destroy = inject(DestroyRef);
  private readonly modalToast = inject(ModalActionToastService);
  private reviewAttempt = 0;
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly routeQuery = injectListRouteQuery();
  private readonly epoch = this.auth.sessionEpoch();
  private generation = 0;
  private appliedFilters: ExceptionFilters | undefined;

  protected readonly protocolRoute = ROUTE_LINKS.cooperativeVarietyLifecycles.router;
  protected readonly rows = signal<ProtocolExceptionItemDto[]>([]);
  protected readonly loading = signal(true);

  /**
   * Identifies an exception within the current page.
   * @param item - The displayed exception.
   * @returns The adjustment ID or its legacy context when the ID is missing.
   */
  protected readonly exceptionRowKey = (item: ProtocolExceptionItemDto): string =>
    item.adjustmentId ?? [item.cropSeasonId, item.careActionId, item.effectiveDate].join(':');
  protected readonly error = signal<FeatureError | null>(null);
  protected readonly lookupError = signal(false);
  protected readonly orchards = signal<MemberOrchardDetailDto[]>([]);
  protected readonly pageIndex = signal(0);
  protected readonly pageSize = signal<PageSize>(DEFAULT_PAGE_SIZE);
  protected readonly total = signal(0);
  private readonly approvalStatuses: CarePlanAdjustmentApprovalStatus[] = [
    DEFAULT_APPROVAL_STATUS,
    'AutoApproved',
    'ApprovedException',
    'Rejected',
  ];
  private readonly translate = inject(TranslateService);
  private readonly careActionLabels = this.translate.translate(STANDARD_CARE_ACTIONS);
  private readonly optionLabels = this.translate.translate([
    'Choose a decision',
    'Approve',
    'Reject',
  ]);

  protected readonly filterInitialValues = signal({ ...DEFAULT_FILTERS });

  private readonly varietyOptions = computed<FilterLiteralOption<string>[]>(() => [
    ...this.service.varieties().options.map(({ id, label }): FilterLiteralOption<string> => ({
      value: id,
      label,
      labelKey: '',
    })),
    ...this.unlistedOption(
      this.filterInitialValues().varietyId,
      this.service.varieties().options.map(({ id }) => id),
    ),
  ]);

  private readonly orchardOptions = computed<FilterLiteralOption<string>[]>(() => [
    ...this.orchards().map(({ id, orchardName }): FilterLiteralOption<string> => ({
      value: id,
      label: orchardName,
      labelKey: '',
    })),
    ...this.unlistedOption(
      this.filterInitialValues().memberOrchardId,
      this.orchards().map(({ id }) => id),
    ),
  ]);

  protected readonly filterFields = computed<readonly FilterField[]>(() => [
    {
      type: 'select',
      key: 'approvalStatus',
      inputId: 'exception-approval-status',
      labelKey: 'Approval status',
      allLabelKey: 'All statuses',
      options: this.approvalStatuses.map((value) => ({ value, labelKey: value })),
    },
    {
      type: 'select',
      key: 'varietyId',
      inputId: 'exception-variety',
      labelKey: 'Variety',
      allLabelKey: 'All varieties',
      options: this.varietyOptions(),
    },
    {
      type: 'select',
      key: 'memberOrchardId',
      inputId: 'exception-orchard',
      labelKey: 'Orchard',
      allLabelKey: 'All orchards',
      options: this.orchardOptions(),
    },
  ]);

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
  protected readonly formTick = signal(0);
  protected readonly form = this.fb.group({
    decision: new FormControl<'Approve' | 'Reject' | null>(null, Validators.required),
    reviewDecisionNote: this.fb.control('', requiredTrimmedValidator),
    reviewerCredentialRef: this.fb.control('', requiredTrimmedValidator),
  });

  protected readonly decision = toSignal(this.form.controls.decision.valueChanges, {
    initialValue: null,
  });

  constructor() {
    this.form.events.pipe(takeUntilDestroyed()).subscribe(() => this.formTick.update((n) => n + 1));
  }

  /**
   * Resolves visible server or client required validation error for the exception review fields.
   * @param field - Form field key in the exception review dialog.
   * @returns {string | null} Error translation key when visible.
   */
  protected fieldErrorKey(
    field: 'decision' | 'reviewDecisionNote' | 'reviewerCredentialRef',
  ): string | null {
    const serverErr = this.reviewError()?.fields?.[field];
    if (serverErr) return serverErr;
    const ctrl = this.form.controls[field];
    if (!ctrl.invalid || !ctrl.touched) return null;
    return field === 'decision' ? 'Choose a decision.' : 'This field is required.';
  }

  ngOnInit(): void {
    if (this.owns()) {
      this.routeQuery.watch((params) => this.restoreQuery(params));
      void this.loadLookups();
    }
  }

  /**
   * Offers the active ID while its lookup is pending or the selected record is outside the lookup.
   * @param id - Applied record ID.
   * @param knownIds - IDs returned by the regular lookup.
   * @returns A single additional select option when the ID was absent.
   */
  private unlistedOption(
    id: string | null,
    knownIds: readonly (string | undefined)[],
  ): FilterLiteralOption<string>[] {
    return id && !knownIds.includes(id) ? [{ value: id, label: id, labelKey: '' }] : [];
  }

  /**
   * Restores a typed, cooperative-scoped queue query before issuing the next request.
   * @param params - Active route query parameters.
   */
  private restoreQuery(params: ParamMap): void {
    if (!this.owns()) return;
    const rawSize = readSingleListParam(params, 'PageSize');
    const size = Number(rawSize);
    const pageSize = isValidPageSize(size) && String(size) === rawSize ? size : DEFAULT_PAGE_SIZE;
    const pageIndex = readListPageIndex(readSingleListParam(params, 'PageNumber'), pageSize);
    const status = readSingleListParam(params, 'ApprovalStatus');
    const filters = {
      varietyId: this.validFilterId(readSingleListParam(params, 'VarietyId')),
      memberOrchardId: this.validFilterId(readSingleListParam(params, 'MemberOrchardId')),
      approvalStatus:
        status === 'All'
          ? null
          : (this.approvalStatuses.find((value) => value === status) ?? DEFAULT_APPROVAL_STATUS),
    };
    const previous = this.appliedFilters;
    if (
      previous &&
      previous.varietyId === filters.varietyId &&
      previous.memberOrchardId === filters.memberOrchardId &&
      previous.approvalStatus === filters.approvalStatus &&
      this.pageIndex() === pageIndex &&
      this.pageSize() === pageSize
    )
      return;
    this.appliedFilters = filters;
    this.filterInitialValues.set(filters);
    this.pageIndex.set(pageIndex);
    this.pageSize.set(pageSize);
    void this.load();
  }

  /**
   * Validates a candidate record ID before using it in a query.
   * @param id - Candidate filter value.
   * @returns The nonempty UUID or null.
   */
  private validFilterId(id: string | null): string | null {
    return id && isRecordId(id) ? id : null;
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

  /**
   * Localizes standard care actions while showing custom action names as entered.
   * @param careType - Care action from the exception item.
   * @returns The display name.
   */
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

  /**
   * Formats a calendar date without applying a timezone offset.
   * @param value - Calendar date from the exception item.
   * @returns The formatted date.
   */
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
   * @param event - Values submitted by the shared filter.
   */
  protected applyFilters({ values }: FilterApplyPayload): void {
    if (!this.owns()) return;
    const varietyId = this.validFilterId(
      typeof values['varietyId'] === 'string' ? values['varietyId'] : null,
    );
    const memberOrchardId = this.validFilterId(
      typeof values['memberOrchardId'] === 'string' ? values['memberOrchardId'] : null,
    );
    const approvalStatus =
      values['approvalStatus'] === null
        ? null
        : (this.approvalStatuses.find((value) => value === values['approvalStatus']) ??
          DEFAULT_APPROVAL_STATUS);
    this.routeQuery.update({
      VarietyId: varietyId,
      MemberOrchardId: memberOrchardId,
      ApprovalStatus: approvalStatus === DEFAULT_APPROVAL_STATUS ? null : (approvalStatus ?? 'All'),
      PageNumber: null,
    });
  }

  /**
   * Applies a requested page and page size.
   * @param event - Shared pagination event.
   */
  protected changePage(event: PageChangeEvent): void {
    if (!this.owns() || !isValidPageSize(event.pageSize)) return;
    const pageIndex = event.pageSize === this.pageSize() ? event.pageIndex : 0;
    this.routeQuery.update({
      PageNumber: pageIndex ? pageIndex + 1 : null,
      PageSize: event.pageSize === DEFAULT_PAGE_SIZE ? null : event.pageSize,
    });
  }

  /**
   * Refreshes the queue under the current filters and discards late responses.
   * @returns {Promise<void>} Latest response has settled.
   */
  protected async load(): Promise<void> {
    const filters = this.appliedFilters;
    if (!filters || !this.owns()) return;
    const generation = ++this.generation;
    /** @returns {boolean} Whether this is the current queue refresh. */
    const owns = (): boolean => this.owns() && generation === this.generation;
    this.loading.set(true);
    this.error.set(null);
    this.rows.set([]);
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
      const pageIndex = Math.max(0, Math.ceil(result.metadata.totalCount / this.pageSize()) - 1);
      if (!result.items.length && this.pageIndex() > pageIndex) {
        this.pageIndex.set(pageIndex);
        this.routeQuery.update({ PageNumber: pageIndex ? pageIndex + 1 : null }, true);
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
    ++this.reviewAttempt;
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
    if (!this.saving()) {
      ++this.reviewAttempt;
      this.review.set(null);
    }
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
    this.formTick.update((n) => n + 1);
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
    const attempt = ++this.reviewAttempt;
    const owns = (): boolean =>
      this.owns() && attempt === this.reviewAttempt && this.review()?.adjustmentId === adjustmentId;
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
      const failure = error instanceof WaiterTimeoutError ? null : featureError(error);
      this.reviewError.set(failure);
      if (failure && !failure.conflict) {
        const unmapped = Object.entries(failure.fields).find(
          ([field]) => !Object.hasOwn(this.form.controls, field),
        )?.[1];
        const formValidation = extractProblemDetails(error)?.validationErrors?.some(
          ({ field, code }) => !field || !code || code.startsWith('Common.'),
        );
        if (formValidation || unmapped || !Object.keys(failure.fields).length) {
          this.modalToast.show({
            key: formValidation ? failure.key : (unmapped ?? failure.key),
            traceId: failure.traceId,
            owns,
          });
        }
      }
      this.form.controls.decision.reset();
      this.review.set({ ...item, seasonRowVersion: undefined });
      await this.load();
    } finally {
      if (this.owns()) this.saving.set(false);
    }
  }
}
