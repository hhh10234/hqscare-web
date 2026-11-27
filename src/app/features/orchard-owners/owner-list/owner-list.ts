import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { OrchardOwnerDto, PaginationMetadata } from '@api/models';
import { ROUTES_REGISTRY } from '@core/routing/constants/routes.constants';
import { orchardOwnerUrl, orchardUrl } from '@core/routing/utils/route-url.util';
import { FeatureError, featureError } from '@core/http/utils/form-error.util';
import { AppTableComponent } from '@shared/components/app-table/app-table';
import { AppTableCellDirective } from '@shared/components/app-table/directives/table-cell.directive';
import { AppPaginationComponent } from '@shared/components/app-pagination/app-pagination';
import {
  PageChangeEvent,
  PageSize,
} from '@shared/components/app-pagination/models/pagination.model';
import { isValidPageSize } from '@shared/components/app-pagination/utils/pagination.util';
import { Button, ButtonDirective } from 'primeng/button';
import { Message } from 'primeng/message';
import { Tag } from 'primeng/tag';
import { OrchardOwnersService } from '../services/orchard-owners.service';
import { initials, ownerStatusLabel, ownerStatusSeverity } from '../utils/owner-form.util';

@Component({
  selector: 'app-owner-list',
  imports: [
    TranslatePipe,
    RouterLink,
    AppTableComponent,
    AppTableCellDirective,
    AppPaginationComponent,
    Button,
    ButtonDirective,
    Message,
    Tag,
  ],
  templateUrl: './owner-list.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OwnerList {
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly service = inject(OrchardOwnersService);
  private readonly destroy = inject(DestroyRef);
  private sequence = 0;
  private page = 1;
  private invalidQuery = false;
  protected readonly registry = ROUTES_REGISTRY;
  protected readonly pageSize = signal<PageSize>(25);
  protected readonly rows = signal<OrchardOwnerDto[]>([]);
  protected readonly metadata = signal<PaginationMetadata | null>(null);
  protected readonly loading = signal(false);
  protected readonly loadFailed = signal(false);
  protected readonly error = signal<FeatureError | null>(null);
  protected readonly detailUrl = orchardOwnerUrl;
  protected readonly orchardDetailUrl = orchardUrl;
  protected readonly severity = ownerStatusSeverity;
  protected readonly statusLabel = ownerStatusLabel;
  protected readonly initials = initials;

  constructor() {
    this.route.queryParamMap.pipe(takeUntilDestroyed()).subscribe((query) => {
      const page = Number(query.get('PageNumber') ?? '1');
      const size = Number(query.get('PageSize') ?? '25');
      if (
        !Number.isSafeInteger(page) ||
        page < 1 ||
        !isValidPageSize(size) ||
        (page - 1) * size > 2147483647
      ) {
        this.invalidQuery = true;
        this.sequence++;
        this.rows.set([]);
        this.metadata.set(null);
        this.loading.set(false);
        this.loadFailed.set(true);
        this.error.set({
          key: 'Invalid list filters. Reset the filters and try again.',
          fields: {},
          conflict: false,
        });
        return;
      }
      this.invalidQuery = false;
      this.page = page;
      this.pageSize.set(size);
      void this.load();
    });
  }

  /**
   * Loads the current page and ignores superseded responses.
   * @returns {Promise<void>} Completion of the list request.
   */
  protected async load(): Promise<void> {
    const ticket = ++this.sequence;
    this.loading.set(true);
    this.loadFailed.set(false);
    this.error.set(null);
    try {
      const result = await this.service.list({ PageNumber: this.page, PageSize: this.pageSize() });
      if (this.destroy.destroyed || ticket !== this.sequence) return;
      this.rows.set(result.items);
      this.metadata.set(result.metadata);
    } catch (error: unknown) {
      if (!this.destroy.destroyed && ticket === this.sequence) {
        this.rows.set([]);
        this.metadata.set(null);
        this.loadFailed.set(true);
        this.error.set(featureError(error));
      }
    } finally {
      if (!this.destroy.destroyed && ticket === this.sequence) this.loading.set(false);
    }
  }

  /**
   * Converts a zero-based page event into canonical URL query parameters.
   * @param event - Selected page and page size.
   * @returns {Promise<void>} Completion of navigation.
   */
  protected async paginate(event: PageChangeEvent): Promise<void> {
    if (!isValidPageSize(event.pageSize) || !Number.isSafeInteger(event.pageIndex)) return;
    const page = event.pageSize === this.pageSize() ? event.pageIndex + 1 : 1;
    await this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { PageNumber: page, PageSize: event.pageSize },
    });
  }

  /**
   * Retries a failed load, or resets an invalid page query to the defaults.
   * @returns {Promise<void>} Completion of the reload or navigation.
   */
  protected async retry(): Promise<void> {
    if (this.invalidQuery) {
      await this.router.navigate([], { relativeTo: this.route, queryParams: {} });
      return;
    }
    await this.load();
  }
}
