import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { CropCatalogFruitTypeResponse } from '@api/models';
import { AuthService } from '@core/auth/auth.service';
import { FeatureError } from '@core/http/utils/form-error.util';
import { ROUTES_REGISTRY } from '@core/routing/constants/routes.constants';
import { injectListRouteQuery } from '@core/routing/utils/list-route-query';
import { TranslatePipe } from '@ngx-translate/core';
import { AppFilterComponent } from '@shared/components/app-filter/app-filter';
import { FilterApplyPayload, FilterField } from '@shared/components/app-filter/models/filter.model';
import { AppPaginationComponent } from '@shared/components/app-pagination/app-pagination';
import { PageChangeEvent } from '@shared/components/app-pagination/models/pagination.model';
import { isValidPageSize } from '@shared/components/app-pagination/utils/pagination.util';
import { AppTableComponent } from '@shared/components/app-table/app-table';
import { AppTableTextComponent } from '@shared/components/app-table/app-table-text';
import { AppTableCellDirective } from '@shared/components/app-table/directives/table-cell.directive';
import { AppTableColumn } from '@shared/components/app-table/models/table.model';
import { Button, ButtonDirective } from 'primeng/button';
import { Message } from 'primeng/message';
import { Tooltip } from 'primeng/tooltip';
import { FruitTypeDialog } from './components/fruit-type-dialog/fruit-type-dialog';
import { VarietyDialog } from './varieties/components/variety-dialog/variety-dialog';
import { CatalogsService } from '../services/catalogs.service';
import { catalogReadError } from '../utils/catalog-error.util';
import {
  CROP_CATALOG_PAGE_SIZE,
  CropCatalogQuery,
  cropCatalogFilterKey,
  cropCatalogReadFilters,
  readCropCatalogQuery,
} from '../utils/crop-catalog-query.util';
import { CropNavigationTooltip } from './crop-navigation-tooltip';

const DEFAULT_QUERY: CropCatalogQuery = {
  pageNumber: 1,
  pageSize: CROP_CATALOG_PAGE_SIZE,
  searchTerm: '',
  filterScope: null,
};

@Component({
  selector: 'app-crops',
  imports: [
    TranslatePipe,
    RouterLink,
    AppFilterComponent,
    AppPaginationComponent,
    AppTableComponent,
    AppTableCellDirective,
    AppTableTextComponent,
    Button,
    ButtonDirective,
    Message,
    Tooltip,
    CropNavigationTooltip,
    FruitTypeDialog,
    VarietyDialog,
  ],
  templateUrl: './crops.html',
  styleUrl: './crops.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Crops implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly destroy = inject(DestroyRef);
  private readonly catalogs = inject(CatalogsService);
  private readonly listRoute = injectListRouteQuery();
  private typeRequest = 0;
  private currentQueryKey = '';
  protected readonly query = signal(DEFAULT_QUERY);
  protected readonly rows = signal<readonly CropCatalogFruitTypeResponse[]>([]);
  protected readonly totalCount = signal(0);
  protected readonly loading = signal(false);
  protected readonly error = signal<FeatureError | null>(null);
  protected readonly canWrite = computed(
    () =>
      this.auth.role() === 'CooperativeRepresentative' &&
      this.auth.sessionState() === 'authenticated',
  );
  protected readonly filterValues = computed(() => ({ searchTerm: this.query().searchTerm }), {
    equal: (a, b) => a.searchTerm === b.searchTerm,
  });
  protected readonly fields: readonly FilterField[] = [
    {
      key: 'searchTerm',
      type: 'text',
      inputId: 'crop-catalog-search',
      labelKey: 'Search by name',
      placeholderKey: 'Search by name',
      maxLength: 100,
    },
  ];
  protected readonly typeColumns: readonly AppTableColumn<CropCatalogFruitTypeResponse>[] = [
    { kind: 'custom', name: 'Name', key: 'name', translateName: true, rowHeader: true },
    {
      kind: 'data',
      field: 'varietyCount',
      type: 'number',
      name: 'Variety count',
      translateName: true,
      align: 'end',
      width: 'var(--crop-count-width)',
    },
    {
      kind: 'custom',
      name: 'Actions',
      key: 'actions',
      translateName: true,
      width: 'var(--crop-actions-width)',
    },
  ];

  ngOnInit(): void {
    this.listRoute.watch((params) => {
      if (params.has('Status') || params.has('FruitTypeId') || params.has('VarietyStatus')) {
        this.listRoute.update({ Status: null, FruitTypeId: null, VarietyStatus: null }, true);
        return;
      }
      const query = readCropCatalogQuery(params);
      const key = JSON.stringify(query);
      if (key === this.currentQueryKey) return;
      const filterKey = cropCatalogFilterKey(query);
      if (filterKey !== cropCatalogFilterKey(this.query())) {
        this.totalCount.set(0);
      }
      this.currentQueryKey = key;
      this.query.set(query);
      this.rows.set([]);
      void this.loadTypes();
    });
  }

  /**
   * Applies the name search and restarts parent paging.
   * @param event - Applied filter values from the shared filter.
   */
  protected apply({ values }: FilterApplyPayload): void {
    const { searchTerm } = values;
    this.listRoute.update({
      SearchTerm: typeof searchTerm === 'string' ? searchTerm.trim() || null : null,
      FilterScope: null,
      PageNumber: null,
    });
  }

  /** Clears the filter draft and applied filters while retaining the parent page size. */
  protected reset(): void {
    this.listRoute.update({
      SearchTerm: null,
      FilterScope: null,
      PageNumber: null,
    });
  }

  /**
   * Moves to a numbered page of fruit types through the route query.
   * @param event - Parent paginator selection.
   */
  protected changePage({ pageIndex, pageSize }: PageChangeEvent): void {
    if (!isValidPageSize(pageSize)) return;
    this.listRoute.update({
      PageNumber: pageIndex ? pageIndex + 1 : null,
      PageSize: pageSize === CROP_CATALOG_PAGE_SIZE ? null : pageSize,
    });
  }

  /**
   * Reads one authoritative parent page and discards responses from superseded requests.
   * @returns {Promise<void>} Settlement of the parent read.
   */
  protected async loadTypes(): Promise<void> {
    const query = this.query();
    const ticket = ++this.typeRequest;
    this.loading.set(true);
    this.error.set(null);
    try {
      const { items, metadata } = await this.catalogs.cropCatalogGetFruitTypes({
        PageNumber: query.pageNumber,
        PageSize: query.pageSize,
        ...cropCatalogReadFilters(query),
      });
      if (this.destroy.destroyed || ticket !== this.typeRequest) return;
      const lastPage = Math.max(1, Math.ceil(metadata.totalCount / query.pageSize));
      if (query.pageNumber > lastPage) {
        this.listRoute.update({ PageNumber: lastPage > 1 ? lastPage : null }, true);
        return;
      }
      this.rows.set(items);
      this.totalCount.set(metadata.totalCount);
    } catch (error: unknown) {
      if (!this.destroy.destroyed && ticket === this.typeRequest) {
        this.error.set(catalogReadError(error));
      }
    } finally {
      if (!this.destroy.destroyed && ticket === this.typeRequest) this.loading.set(false);
    }
  }

  /**
   * Links a fruit type to the dedicated varieties page.
   * @param id - Fruit type returned by the catalog.
   * @returns {string} Internal route for the selected fruit type.
   */
  protected varietyListUrl(id: string): string {
    return ROUTES_REGISTRY.catalogs.child.crops.child.fruitType.child.varieties.router.replace(
      ':fruitTypeId',
      encodeURIComponent(id),
    );
  }
}
