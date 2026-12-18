import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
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
    RouterLink,
    TranslatePipe,
    ButtonModule,
    MessageModule,
    SkeletonModule,
    TagModule,
    Dialog,
    FindingCreate,
  ],
  templateUrl: './inspection-detail.html',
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
  /** Centralized route registry for navigation. */
  readonly registry = ROUTE_LINKS;

  protected readonly traceIdKey = 'Trace ID: {{traceId}}';

  private destroyed = false;
  private detailLoadToken = 0;

  /** Active route `:id` parameter. */
  readonly inspectionId = signal<string | null>(null);
  /** Loaded inspection detail DTO. */
  readonly detail = signal<InspectionDetailDto | null>(null);
  readonly loading = signal(false);
  readonly notFound = signal(false);
  readonly loadError = signal<InspectionFindingFailure | null>(null);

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
   * Reports unsaved changes or an active submission in the finding form.
   * @returns Whether router deactivation needs to be checked.
   */
  hasUnsavedChanges(): boolean {
    return this.findingForm()?.hasUnsavedChanges() ?? false;
  }

  /**
   * Delegates navigation confirmation to the active finding form.
   * @returns Whether the user may leave the inspection.
   */
  confirmDiscardChanges(): Promise<boolean> {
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

    const res = await this.service.getById(id, () => !this.destroyed && this.inspectionId() === id);
    if (this.destroyed || token !== this.detailLoadToken || this.inspectionId() !== id) {
      return;
    }

    this.loading.set(false);
    if (res.ok) {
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
