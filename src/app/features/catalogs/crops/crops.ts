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
import { isRecordId } from '@core/routing/utils/route-url.util';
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
import { MotionDirective } from 'primeng/motion';
import { Tag } from 'primeng/tag';
import { Tooltip } from 'primeng/tooltip';
import { FruitTypeDialog } from './components/fruit-type-dialog/fruit-type-dialog';
import { FruitTypePicker } from '../components/fruit-type-picker/fruit-type-picker';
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
  status: '',
  fruitTypeId: '',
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
    MotionDirective,
    Tag,
    Tooltip,
    CropNavigationTooltip,
    FruitTypeDialog,
    FruitTypePicker,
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
  protected readonly pickerOpen = signal(false);
  protected readonly pickerMounted = signal(false);
  protected readonly draftType = signal('');
  protected readonly canWrite = computed(
    () =>
      this.auth.role() === 'CooperativeRepresentative' &&
      this.auth.sessionState() === 'authenticated',
  );
  protected readonly appliedFilters = computed(
    () => {
      const { searchTerm, status, fruitTypeId, filterScope } = this.query();
      return { searchTerm, status, fruitTypeId, filterScope };
    },
    { equal: (a, b) => cropCatalogFilterKey(a) === cropCatalogFilterKey(b) },
  );
  protected readonly filterValues = computed(() => {
    const { searchTerm, status } = this.appliedFilters();
    return { searchTerm, status: status || null };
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
    {
      key: 'status',
      type: 'select',
      inputId: 'crop-catalog-status',
      labelKey: 'Status',
      allLabelKey: 'All statuses',
      showClear: true,
      options: [
        { labelKey: 'Currently in use', value: 'Active' },
        { labelKey: 'No longer in use', value: 'Inactive' },
      ],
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
      name: 'Status',
      key: 'status',
      translateName: true,
      width: 'var(--crop-status-width)',
    },
    {
      kind: 'custom',
      name: 'Actions',
      key: 'actions',
      translateName: true,
      width: 'var(--crop-actions-width)',
    },
  ];

  /**
   * Reads the existing parent picker page when the filter control is opened.
   * @param params - Generated query for the existing fruit-type picker.
   * @returns The selected picker page from the existing catalog service.
   */
  protected readonly loadTypeOptions: CatalogsService['fruitTypesGetPaged'] = (params) =>
    this.catalogs.fruitTypesGetPaged(params);

  ngOnInit(): void {
    this.listRoute.watch((params) => {
      const query = readCropCatalogQuery(params);
      const key = JSON.stringify(query);
      if (key === this.currentQueryKey) return;
      const filterKey = cropCatalogFilterKey(query);
      if (filterKey !== cropCatalogFilterKey(this.query())) {
        this.totalCount.set(0);
      }
      if (query.fruitTypeId !== this.query().fruitTypeId) this.draftType.set(query.fruitTypeId);
      this.currentQueryKey = key;
      this.query.set(query);
      this.rows.set([]);
      void this.loadTypes();
    });
  }

  /**
   * Applies the search and statuses with the selected fruit type and restarts parent paging.
   * @param event - Applied filter values from the shared filter.
   */
  protected apply({ values }: FilterApplyPayload): void {
    const { searchTerm, status } = values;
    const parent = this.draftType();
    this.listRoute.update({
      SearchTerm: typeof searchTerm === 'string' ? searchTerm.trim() || null : null,
      Status: status === 'Active' || status === 'Inactive' ? status : null,
      FruitTypeId: isRecordId(parent) ? parent : null,
      FilterScope: null,
      PageNumber: null,
    });
  }

  /** Clears the filter draft and applied filters while retaining the parent page size. */
  protected reset(): void {
    this.draftType.set('');
    this.listRoute.update({
      SearchTerm: null,
      Status: null,
      FruitTypeId: null,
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
        FruitTypeId: query.fruitTypeId || undefined,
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
   * Reveals the picker lazily and restores focus if closing the panel from within it.
   * @param trigger - Native disclosure button for the picker.
   * @param panel - Container that stays mounted through the leave animation.
   */
  protected togglePicker(trigger: HTMLButtonElement, panel: HTMLElement): void {
    const open = !this.pickerOpen();
    if (open) {
      this.pickerMounted.set(true);
    } else if (panel.contains(panel.ownerDocument.activeElement)) {
      trigger.focus();
    }
    this.pickerOpen.set(open);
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
