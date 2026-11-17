import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { CampaignSummaryDto } from '@api/models/campaign-summary-dto';
import { PaginationMetadata } from '@api/models/pagination-metadata';
import { InputCampaignMode } from '@api/models/input-campaign-mode';
import { InputCampaignStatus } from '@api/models/input-campaign-status';
import { LanguageService } from '@core/i18n/language.service';
import { AuthService } from '@core/auth/auth.service';
import { ROUTES_REGISTRY } from '@core/routing/constants/routes.constants';
import { TranslatePipe } from '@ngx-translate/core';
import { Button, ButtonDirective } from 'primeng/button';
import { InputText } from 'primeng/inputtext';
import { Select } from 'primeng/select';
import { Message } from 'primeng/message';
import { Tag } from 'primeng/tag';
import { AppPaginationComponent } from '@shared/components/app-pagination/app-pagination';
import { PageChangeEvent } from '@shared/components/app-pagination/models/pagination.model';
import { InputCampaignsService } from '../services/input-campaigns.service';
import { CampaignQuery, CoordinationFailure } from '../models/coordination-ui.model';
import {
  campaignRequest,
  campaignUrlQuery,
  defaultCampaignQuery,
  readCampaignQuery,
  validCampaignQuery,
} from '../utils/campaign-query.util';
import { coordinationFailure } from '../utils/coordination-error.util';
import { campaignDetailUrl } from '../utils/campaign-url.util';
import {
  CAMPAIGN_MODE_LABELS,
  CAMPAIGN_STATUS_LABELS,
} from '../constants/coordination-ui.constants';

@Component({
  selector: 'app-campaign-list',
  imports: [
    DatePipe,
    ReactiveFormsModule,
    RouterLink,
    TranslatePipe,
    Button,
    ButtonDirective,
    InputText,
    Select,
    Message,
    Tag,
    AppPaginationComponent,
  ],
  templateUrl: './campaign-list.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CampaignList {
  protected readonly language = inject(LanguageService);
  private readonly service = inject(InputCampaignsService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly auth = inject(AuthService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly epoch = this.auth.sessionEpoch();
  private readonly role = this.auth.role();
  private destroyed = false;
  private generation = 0;
  protected readonly sessionValid = computed(
    () =>
      this.auth.sessionState() === 'authenticated' &&
      this.auth.sessionEpoch() === this.epoch &&
      this.auth.role() === this.role,
  );
  protected readonly isCooperative = this.role === 'CooperativeRepresentative';
  protected readonly registry = ROUTES_REGISTRY;
  protected readonly modes = CAMPAIGN_MODE_LABELS;
  protected readonly statuses = CAMPAIGN_STATUS_LABELS;
  protected readonly query = signal<CampaignQuery>(defaultCampaignQuery());
  protected readonly invalidQuery = signal(false);
  protected readonly loading = signal(false);
  protected readonly failure = signal<CoordinationFailure | null>(null);
  protected readonly rows = signal<readonly CampaignSummaryDto[]>([]);
  protected readonly metadata = signal<PaginationMetadata | null>(null);
  protected readonly form = new FormGroup({
    searchTerm: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(100)] }),
    status: new FormControl<InputCampaignStatus | ''>('', { nonNullable: true }),
    mode: new FormControl<InputCampaignMode | ''>('', { nonNullable: true }),
  });
  protected readonly detailUrl = campaignDetailUrl;

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.destroyed = true;
      ++this.generation;
    });
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      ++this.generation;
      const query = readCampaignQuery(params);
      this.invalidQuery.set(query === null);
      this.rows.set([]);
      this.metadata.set(null);
      this.failure.set(null);
      this.loading.set(false);
      if (!query) return;
      this.query.set(query);
      this.form.setValue(
        { searchTerm: query.searchTerm, status: query.status, mode: query.mode },
        { emitEvent: false },
      );
      void this.load();
    });
  }
  /** @returns {boolean} Whether this mounted page owns the authenticated session. */
  private owns(): boolean {
    return !this.destroyed && this.sessionValid();
  }
  /** @returns {Promise<void>} Resolves after loading the current applied query. */
  protected async load(): Promise<void> {
    if (!this.owns() || this.invalidQuery()) return;
    const generation = ++this.generation;
    /** @returns {boolean} Whether this request still owns its mounted record and session. */
    const owns = () => this.owns() && generation === this.generation;
    this.loading.set(true);
    this.failure.set(null);
    this.rows.set([]);
    this.metadata.set(null);
    try {
      const result = await this.service.list(campaignRequest(this.query()), owns);
      if (!owns()) return;
      this.rows.set(result.items);
      this.metadata.set(result.metadata);
    } catch (error: unknown) {
      if (owns()) this.failure.set(coordinationFailure(error));
    } finally {
      if (owns()) this.loading.set(false);
    }
  }
  /**
   * Applies validated URL state and reloads unchanged filters explicitly.
   * @param next - Requested list state.
   * @returns {Promise<void>} Resolves after navigation or refresh.
   */
  private async navigate(next: CampaignQuery): Promise<void> {
    if (!this.owns() || !validCampaignQuery(next)) return;
    if (!this.invalidQuery() && JSON.stringify(next) === JSON.stringify(this.query())) {
      await this.load();
      return;
    }
    await this.router.navigate([], { relativeTo: this.route, queryParams: campaignUrlQuery(next) });
  }
  /** @returns {Promise<void>} Resolves after applying trimmed filters to page one. */
  protected async filter(): Promise<void> {
    this.form.controls.searchTerm.setValue(this.form.controls.searchTerm.value.trim());
    this.form.markAllAsTouched();
    if (this.form.invalid) return;
    await this.navigate({ ...this.query(), ...this.form.getRawValue(), pageNumber: 1 });
  }
  /** @returns {Promise<void>} Resolves after resetting list filters. */
  protected async reset(): Promise<void> {
    await this.navigate(defaultCampaignQuery());
  }
  /**
   * Converts shared pagination into one-based API state.
   * @param event - Validated shared paginator event.
   * @returns {Promise<void>} Resolves after a valid page transition.
   */
  protected async paginate(event: PageChangeEvent): Promise<void> {
    if (
      (event.pageSize !== 12 && event.pageSize !== 25 && event.pageSize !== 50) ||
      !Number.isSafeInteger(event.pageIndex) ||
      event.pageIndex < 0
    )
      return;
    await this.navigate({
      ...this.query(),
      pageSize: event.pageSize,
      pageNumber: event.pageSize === this.query().pageSize ? event.pageIndex + 1 : 1,
    });
  }
}
