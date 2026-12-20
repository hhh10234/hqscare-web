import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  Directive,
  ElementRef,
  OnInit,
  computed,
  inject,
  output,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, NavigationEnd, Router, RouterLink } from '@angular/router';
import { CropCatalogVarietyResponse, FruitTypeResponse } from '@api/models';
import { AuthService } from '@core/auth/auth.service';
import { FeatureError } from '@core/http/utils/form-error.util';
import { ROUTES_REGISTRY } from '@core/routing/constants/routes.constants';
import { injectListRouteQuery, readSingleListParam } from '@core/routing/utils/list-route-query';
import { isRecordId } from '@core/routing/utils/route-url.util';
import { TranslatePipe } from '@ngx-translate/core';
import { AppFilterComponent } from '@shared/components/app-filter/app-filter';
import { FilterApplyPayload, FilterField } from '@shared/components/app-filter/models/filter.model';
import { AppTableComponent } from '@shared/components/app-table/app-table';
import { AppTableCellDirective } from '@shared/components/app-table/directives/table-cell.directive';
import { AppTableColumn } from '@shared/components/app-table/models/table.model';
import { Button, ButtonDirective } from 'primeng/button';
import { Message } from 'primeng/message';
import { Tag } from 'primeng/tag';
import { Tooltip } from 'primeng/tooltip';
import { filter } from 'rxjs';
import { VarietyDialog } from './components/variety-dialog/variety-dialog';
import { CropNavigationTooltip } from '../crop-navigation-tooltip';
import { CropVarietyBatch, CropVarietyPages } from '../crop-variety-pages';
import { CatalogsService } from '@app/features/catalogs/services/catalogs.service';
import { catalogReadError } from '@app/features/catalogs/utils/catalog-error.util';
import {
  CROP_CATALOG_VARIETY_PAGE_SIZE,
  CropCatalogFilters,
  cropCatalogFilterKey,
  cropCatalogReadFilters,
  readCropCatalogQuery,
} from '@app/features/catalogs/utils/crop-catalog-query.util';

const SEARCH_PARAM = 'VarietySearchTerm';
const STATUS_PARAM = 'VarietyStatus';

/** Listens to the keyboard-scrollable app-table viewport without changing the shared component. */
@Directive({ selector: '[appCropVarietyScroll]' })
export class CropVarietyScroll implements AfterViewInit {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly destroy = inject(DestroyRef);
  readonly nearEnd = output<void>();

  ngAfterViewInit(): void {
    this.host.addEventListener('scroll', this.onScroll, { capture: true, passive: true });
    this.destroy.onDestroy(() => this.host.removeEventListener('scroll', this.onScroll, true));
  }

  /**
   * Signals that a user scrolled to within 64 pixels of the end of the table viewport.
   * @param event - Captured scroll event, including its actual scrolling element.
   */
  private readonly onScroll = (event: Event): void => {
    const viewport = event.target;
    if (
      viewport instanceof HTMLElement &&
      viewport.classList.contains('app-table-viewport') &&
      viewport.scrollTop > 0 &&
      viewport.scrollHeight - viewport.scrollTop - viewport.clientHeight <= 64
    ) {
      this.nearEnd.emit();
    }
  };
}

@Component({
  selector: 'app-crop-varieties',
  imports: [
    AppFilterComponent,
    AppTableComponent,
    AppTableCellDirective,
    Button,
    ButtonDirective,
    CropNavigationTooltip,
    CropVarietyScroll,
    Message,
    RouterLink,
    Tag,
    Tooltip,
    TranslatePipe,
    VarietyDialog,
  ],
  templateUrl: './crop-varieties.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CropVarieties implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly catalogs = inject(CatalogsService);
  private readonly destroy = inject(DestroyRef);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly listRoute = injectListRouteQuery();
  private readonly pages = new CropVarietyPages<CropCatalogVarietyResponse>();
  private readonly filters = signal<CropCatalogFilters>({
    fruitTypeId: '',
    searchTerm: '',
    status: '',
    filterScope: null,
  });
  private requestKey: string | undefined;
  private typeRequest = 0;
  protected readonly parentId = computed(() => this.filters().fruitTypeId);
  protected readonly parent = signal<FruitTypeResponse | null>(null);
  protected readonly parentLoading = signal(false);
  protected readonly parentError = signal<FeatureError | null>(null);
  protected readonly state = computed(() => this.pages.group(this.parentId()));
  protected readonly backUrl = ROUTES_REGISTRY.catalogs.child.crops.router;
  protected readonly backQuery = { [SEARCH_PARAM]: null, [STATUS_PARAM]: null };
  protected readonly canWrite = computed(
    () =>
      this.auth.role() === 'CooperativeRepresentative' &&
      this.auth.sessionState() === 'authenticated',
  );
  protected readonly filterValues = computed(() => {
    const { searchTerm, status } = this.filters();
    return { searchTerm, status: status || null };
  });
  protected readonly fields: readonly FilterField[] = [
    {
      key: 'searchTerm',
      type: 'text',
      inputId: 'crop-varieties-search',
      labelKey: 'Search by name',
      placeholderKey: 'Search by name',
      maxLength: 100,
    },
    {
      key: 'status',
      type: 'select',
      inputId: 'crop-varieties-status',
      labelKey: 'Status',
      allLabelKey: 'All statuses',
      showClear: true,
      options: [
        { labelKey: 'Currently in use', value: 'Active' },
        { labelKey: 'No longer in use', value: 'Inactive' },
      ],
    },
  ];
  protected readonly columns: readonly AppTableColumn<CropCatalogVarietyResponse>[] = [
    {
      kind: 'data',
      field: 'name',
      name: 'Name',
      textSize: 'name',
      translateName: true,
      rowHeader: true,
    },
    { kind: 'custom', key: 'status', name: 'Status', translateName: true, width: '10rem' },
    {
      kind: 'custom',
      key: 'actions',
      name: 'Actions',
      translateName: true,
      width: 'var(--crop-variety-actions-width, 5rem)',
    },
  ];

  ngOnInit(): void {
    this.destroy.onDestroy(() => this.pages.dispose());
    this.readRoute();
    // One settled snapshot avoids loading an old parent with the next query during route reuse.
    this.router.events
      .pipe(
        filter((event) => event instanceof NavigationEnd),
        takeUntilDestroyed(this.destroy),
      )
      .subscribe(() => this.readRoute());
  }

  /** Applies the selected variety filters from a settled route snapshot. */
  private readRoute(): void {
    const { paramMap, queryParamMap } = this.route.snapshot;
    const id = paramMap.get('fruitTypeId') ?? '';
    const parentQuery = readCropCatalogQuery(queryParamMap);
    const search = readSingleListParam(queryParamMap, SEARCH_PARAM)?.trim();
    const status = readSingleListParam(queryParamMap, STATUS_PARAM);
    const searchTerm =
      search === undefined ? parentQuery.searchTerm : search.length <= 100 ? search : '';
    const nextStatus =
      status === null
        ? parentQuery.status
        : status === 'Active' || status === 'Inactive'
          ? status
          : '';
    const next: CropCatalogFilters = {
      fruitTypeId: isRecordId(id) ? id.toLowerCase() : '',
      searchTerm,
      status: nextStatus,
      filterScope:
        search === undefined && status === null
          ? parentQuery.filterScope
          : searchTerm || nextStatus
            ? 'Variety'
            : null,
    };
    const key = cropCatalogFilterKey(next);
    if (key === this.requestKey) return;
    const parentChanged = this.requestKey === undefined || this.parentId() !== next.fruitTypeId;
    this.requestKey = key;
    this.filters.set(next);
    this.pages.setFilter(key);
    if (parentChanged) void this.loadParent();
    if (next.fruitTypeId) void this.pages.open(next.fruitTypeId, this.readVarieties);
  }

  /**
   * Reads the type name and create context from the URL ID, including on refresh.
   * @returns {Promise<void>} Completion of the latest parent detail read.
   */
  protected async loadParent(): Promise<void> {
    const ticket = ++this.typeRequest;
    const id = this.parentId();
    this.parent.set(null);
    this.parentError.set(null);
    this.parentLoading.set(Boolean(id));
    if (!id) return;

    try {
      const parent = await this.catalogs.fruitTypesGetById({ id });
      if (this.destroy.destroyed || this.typeRequest !== ticket) return;
      if (parent.id.toLowerCase() !== id) throw new Error('Unexpected fruit type identity');
      this.parent.set(parent);
    } catch (error: unknown) {
      if (!this.destroy.destroyed && this.typeRequest === ticket) {
        this.parentError.set(catalogReadError(error));
      }
    } finally {
      if (!this.destroy.destroyed && this.typeRequest === ticket) this.parentLoading.set(false);
    }
  }

  /**
   * Updates variety-only filters without altering the parent's return URL.
   * @param event - Search and status values applied from the table filter.
   */
  protected apply({ values }: FilterApplyPayload): void {
    const { searchTerm, status } = values;
    this.listRoute.update({
      [SEARCH_PARAM]: typeof searchTerm === 'string' ? searchTerm.trim() : '',
      [STATUS_PARAM]: status === 'Active' || status === 'Inactive' ? status : '',
    });
  }

  /** Clears the variety filters while retaining the parent's original search and status. */
  protected reset(): void {
    this.listRoute.update({ [SEARCH_PARAM]: '', [STATUS_PARAM]: '' });
  }

  /**
   * Reads one batch using the applied variety filters and server continuation.
   * @param id - Fruit type owning the varieties.
   * @param cursor - Opaque continuation for the current parent and filters.
   * @returns {Promise<CropVarietyBatch<CropCatalogVarietyResponse>>} Batch for the cursor state.
   */
  private readonly readVarieties = async (
    id: string,
    cursor?: string,
  ): Promise<CropVarietyBatch<CropCatalogVarietyResponse>> => {
    const { items, metadata } = await this.catalogs.cropCatalogGetVarieties({
      FruitTypeId: id,
      PageSize: CROP_CATALOG_VARIETY_PAGE_SIZE,
      Cursor: cursor,
      ...cropCatalogReadFilters(this.filters()),
    });
    return {
      rows: items,
      nextCursor: metadata.hasNextPage ? (metadata.nextCursor ?? undefined) : undefined,
    };
  };

  /** Appends the next batch on scroll and leaves failures to explicit retry. */
  protected loadNearEnd(): void {
    const state = this.state();
    if (state.canLoadMore && !state.error) {
      void this.pages.loadMore(this.parentId(), this.readVarieties);
    }
  }

  /**
   * Loads or retries a page and moves focus to the results if the action would disappear.
   * @param region - Results section used as a focus fallback.
   * @param action - Button initiating the request.
   * @returns {Promise<void>} Settlement of the request.
   */
  protected async loadMore(region: HTMLElement, action: HTMLButtonElement): Promise<void> {
    const state = this.state();
    if (state.loading) return;
    const filters = this.filters();
    const focused = action === region.ownerDocument.activeElement;
    if (!state.loaded && state.error && focused) {
      region.focus();
    }
    await this.pages.loadMore(filters.fruitTypeId, this.readVarieties);
    const current = this.state();
    const activeElement = region.ownerDocument.activeElement;
    if (
      focused &&
      this.filters() === filters &&
      !current.canLoadMore &&
      !current.error &&
      region.isConnected &&
      (action === activeElement ||
        (!action.isConnected && activeElement === region.ownerDocument.body))
    ) {
      region.focus();
    }
  }

  /**
   * Reloads the active list after a successful variety write.
   * @param id - Fruit type reported by the editor.
   */
  protected refreshAfterWrite(id: string): void {
    const parentId = this.parentId();
    if (id.toLowerCase() !== parentId) return;
    this.pages.invalidate(parentId);
    void this.pages.open(parentId, this.readVarieties);
  }
}
