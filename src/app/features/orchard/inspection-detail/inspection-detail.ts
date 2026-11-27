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
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { InspectionDetailDto } from '@api/models/inspection-detail-dto';
import { ROUTES_REGISTRY } from '@core/routing/constants/routes.constants';
import { TranslatePipe } from '@ngx-translate/core';
import { ButtonModule } from 'primeng/button';
import { MessageModule } from 'primeng/message';
import { SkeletonModule } from 'primeng/skeleton';
import { TagModule } from 'primeng/tag';
import {
  InspectionDetailViewState,
  InspectionFindingFailure,
} from '../models/inspection-finding.model';
import { InspectionService } from '../services/inspection.service';
import {
  buildCreateFindingQueryParamsFromInspection,
  formatInspectionFindingDate,
  formatInspectionTargetHierarchy,
  isNonZeroUuid,
  resolveInspectionOutcomeDisplay,
  resolveInspectionScopeLabelKey,
} from '../utils/inspection-finding.util';

/**
 * Orchard field inspection detail page (`UC-063` — `/orchard/inspections/:id`).
 * Displays recorded inspection metadata, target hierarchy, notes, and provides a direct CTA
 * to `/orchard/findings/create?inspectionResultId=<id>...` whenever `result === 'AbnormalityFound'`.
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
  ],
  templateUrl: './inspection-detail.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class InspectionDetail implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);

  /** Feature service loading inspection details. */
  readonly service = inject(InspectionService);
  /** Centralized route registry for navigation. */
  readonly registry = ROUTES_REGISTRY;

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
  }

  ngOnInit(): void {
    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      const id = params.get('id');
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
