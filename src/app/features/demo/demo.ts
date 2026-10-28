import { DatePipe, DecimalPipe, JsonPipe, TitleCasePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { LanguageService } from '@core/i18n/language.service';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { AppFilterComponent } from '@shared/components/app-filter/app-filter';
import {
  FilterApplyPayload,
  FilterChangePayload,
  FilterField,
  FilterResetPayload,
  FilterSort,
} from '@shared/components/app-filter/models/filter.model';
import { AppTableComponent } from '@shared/components/app-table/app-table';
import { AppTableCellDirective } from '@shared/components/app-table/directives/table-cell.directive';
import { AppTableColumn } from '@shared/components/app-table/models/table.model';
import { AppPaginationComponent } from '@shared/components/app-pagination/app-pagination';
import {
  PageChangeEvent,
  PageSize,
} from '@shared/components/app-pagination/models/pagination.model';
import { isValidPageSize } from '@shared/components/app-pagination/utils/pagination.util';
import { MessageService } from 'primeng/api';
import { Button } from 'primeng/button';
import { Card } from 'primeng/card';
import { Dialog } from 'primeng/dialog';
import { InputText } from 'primeng/inputtext';
import { Message } from 'primeng/message';
import { Select } from 'primeng/select';
import { Skeleton } from 'primeng/skeleton';
import { TableModule } from 'primeng/table';
import { Tag } from 'primeng/tag';
import { ToggleSwitch } from 'primeng/toggleswitch';
import { of } from 'rxjs';
import { catchError, take, timeout } from 'rxjs/operators';

interface CityOption {
  name: string;
  code: string;
}

export interface HarvestPlot {
  code: string;
  nameKey: string;
  quantity: number;
  revenue: number;
  status: 'harvesting' | 'verified' | 'pending' | 'canceled';
  severity: 'info' | 'success' | 'warn' | 'danger';
}

export interface HarvestPlotTableRow {
  code: string;
  name: string;
  yield: number;
  active: boolean;
  harvestDate: string;
  status: 'harvesting' | 'verified' | 'pending';
}

export interface DensityOption {
  label: string;
  value: string;
}

@Component({
  selector: 'app-demo',
  imports: [
    DatePipe,
    DecimalPipe,
    JsonPipe,
    TitleCasePipe,
    FormsModule,
    TranslatePipe,
    Button,
    Card,
    Dialog,
    AppFilterComponent,
    AppTableComponent,
    AppTableCellDirective,
    AppPaginationComponent,
    InputText,
    Message,
    Select,
    Skeleton,
    TableModule,
    Tag,
    ToggleSwitch,
  ],
  templateUrl: './demo.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Demo {
  protected readonly languageService = inject(LanguageService);
  private readonly messageService = inject(MessageService);
  private readonly translateService = inject(TranslateService);

  /* --- Original Demo Signals & Properties (Preserved for Regression) --- */
  protected readonly count = signal(0);
  protected readonly featureEnabled = signal(false);
  protected readonly selectedCity = signal<string | null>(null);

  protected readonly cities = computed<CityOption[]>(() => {
    this.languageService.currentLang();
    return [
      { name: this.translateService.instant('Hanoi'), code: 'HN' },
      { name: this.translateService.instant('Ho Chi Minh City'), code: 'HCM' },
      { name: this.translateService.instant('Da Nang'), code: 'DN' },
    ];
  });

  protected readonly sampleDate = new Date('2026-10-02T14:30:00+07:00');
  protected readonly sampleAmount = 1234567.89;

  protected readonly clickCountKey = 'Click count: {{count}}';
  protected readonly dateSampleKey = 'Today is: {{date}}';
  protected readonly numberSampleKey = 'Number format: {{val}}';
  protected readonly tabularMeasurementKey =
    'Agricultural tabular measurement: {{val}} kg (right aligned, font-variant-numeric: tabular-nums).';
  protected readonly totalEventsReceivedKey = 'Total events received: {{count}}';
  protected readonly pageIndexKey = 'pageIndex: {{pageIndex}}';
  protected readonly pageSizeKey = 'pageSize: {{pageSize}}';
  protected readonly firstOffsetKey = 'first (offset): {{first}}';

  /* --- Showcase Showcase Signals & Data --- */
  protected readonly cropName = signal('');
  protected readonly cropNameTouched = signal(false);
  protected readonly cropNameInvalid = computed(
    () => this.cropNameTouched() && this.cropName().trim().length < 3,
  );

  protected readonly selectedDensity = signal<string | null>(null);
  protected readonly monitoringEnabled = signal(true);
  protected readonly densityOptions: DensityOption[] = [
    { label: 'Sparse (2.5m x 2.5m)', value: 'low' },
    { label: 'Standard (2.0m x 2.0m)', value: 'medium' },
    { label: 'Dense (1.5m x 1.5m)', value: 'high' },
  ];

  protected readonly harvestPlots = signal<HarvestPlot[]>([
    {
      code: 'LO-A01',
      nameKey: 'Cat Chu Mango - East Garden',
      quantity: 12500,
      revenue: 375000000,
      status: 'harvesting',
      severity: 'info',
    },
    {
      code: 'LO-A02',
      nameKey: 'Red Dragon Fruit - West Garden',
      quantity: 8400,
      revenue: 210000000,
      status: 'verified',
      severity: 'success',
    },
    {
      code: 'LO-B01',
      nameKey: 'Da Xanh Pomelo - Block B1',
      quantity: 15200,
      revenue: 684000000,
      status: 'pending',
      severity: 'warn',
    },
    {
      code: 'LO-B02',
      nameKey: 'Ri6 Durian - South Garden',
      quantity: 6300,
      revenue: 567000000,
      status: 'canceled',
      severity: 'danger',
    },
    {
      code: 'LO-C01',
      nameKey: 'Organic King Orange - Block C',
      quantity: 9800,
      revenue: 294000000,
      status: 'verified',
      severity: 'success',
    },
  ]);

  protected readonly dialogVisible = signal(false);
  protected readonly retryState = signal<'error' | 'loading' | 'success'>('error');
  protected readonly workerTaskState = signal<'idle' | 'started' | 'updated' | 'completed'>('idle');

  /**
   * Increments the reactive demo counter signal by 1.
   */
  protected increment(): void {
    this.count.update((c) => c + 1);
  }

  /**
   * Waits for active language settlement and displays a localized success PrimeNG toast message.
   */
  protected showToast(): void {
    this.languageService
      .waitForSettlement()
      .pipe(
        take(1),
        timeout({ first: 3000, with: () => of(null) }),
        catchError(() => of(null)),
      )
      .subscribe((settlement) => {
        if (!settlement || settlement.status === 'all-failed') {
          return;
        }
        this.messageService.add({
          severity: 'success',
          summary: this.translateService.instant('Success'),
          detail: this.translateService.instant('System operates normally'),
        });
      });
  }

  /**
   * Updates the crop name input signal value.
   *
   * @param value The new string value entered by the user.
   */
  protected onCropNameInput(value: string): void {
    this.cropName.set(value);
  }

  /**
   * Marks the crop name input field as touched to trigger validation states.
   */
  protected onCropNameBlur(): void {
    this.cropNameTouched.set(true);
  }

  protected readonly openDialogButton = viewChild<unknown, ElementRef<HTMLElement>>(
    'openDialogBtn',
    {
      read: ElementRef,
    },
  );

  private triggerElement: HTMLElement | null = null;

  /**
   * Opens the destructive confirmation modal dialog.
   *
   * @param event Optional click or keyboard event that invoked the dialog.
   */
  protected openDialog(event?: Event): void {
    if (event?.target instanceof HTMLElement) {
      this.triggerElement = event.target.closest('button') ?? event.target;
    } else if (
      typeof document !== 'undefined' &&
      document.activeElement instanceof HTMLElement &&
      document.activeElement !== document.body
    ) {
      this.triggerElement = document.activeElement;
    } else {
      this.triggerElement = this.openDialogButton()?.nativeElement.querySelector('button') ?? null;
    }
    this.dialogVisible.set(true);
  }

  /**
   * Closes the destructive confirmation dialog on user cancellation.
   */
  protected cancelDialog(): void {
    this.dialogVisible.set(false);
  }

  /**
   * Confirms the destructive action and closes the modal dialog.
   */
  protected confirmDialog(): void {
    this.dialogVisible.set(false);
  }

  /**
   * Restores focus to the native trigger button when the dialog closes.
   */
  protected onDialogHide(): void {
    const trigger =
      this.triggerElement ?? this.openDialogButton()?.nativeElement.querySelector('button');
    trigger?.focus();
    this.triggerElement = null;
  }

  /**
   * Initiates a mock retry transition from error to loading and then success.
   */
  protected onRetry(): void {
    this.retryState.set('loading');
    setTimeout(() => {
      this.retryState.set('success');
    }, 100);
  }

  /**
   * Starts the worker task execution.
   */
  protected onWorkerStart(): void {
    this.workerTaskState.set('started');
  }

  /**
   * Updates progress for the active worker task.
   */
  protected onWorkerProgress(): void {
    this.workerTaskState.set('updated');
  }

  /**
   * Marks the worker task as completed.
   */
  protected onWorkerFinish(): void {
    this.workerTaskState.set('completed');
  }

  /* --- Section 9: Shared App-Filter Showcase --- */
  protected readonly demoFilterFields: readonly FilterField[] = [
    {
      type: 'text',
      key: 'code',
      labelKey: 'Plot Code Filter',
      placeholderKey: 'Enter plot code (e.g. LO-2026)...',
      defaultValue: '',
      minLength: 2,
      maxLength: 30,
    },
    {
      type: 'number',
      key: 'yieldMin',
      labelKey: 'Minimum Yield (tons)',
      placeholderKey: 'Enter minimum yield...',
      min: 0,
      max: 100000,
      step: 10,
    },
    {
      type: 'select',
      key: 'status',
      labelKey: 'Plot Status',
      placeholderKey: 'Select status...',
      options: [
        { labelKey: 'Harvesting', value: 'harvesting' },
        { labelKey: 'Verified', value: 'verified' },
        { labelKey: 'Pending', value: 'pending' },
      ],
      showClear: true,
    },
    {
      type: 'multi-select',
      key: 'regions',
      labelKey: 'Garden Regions',
      placeholderKey: 'Select regions...',
      options: [
        { labelKey: 'North Garden', value: 'north' },
        { labelKey: 'South Garden', value: 'south' },
        { labelKey: 'East Garden', value: 'east' },
        { labelKey: 'West Garden', value: 'west' },
      ],
      showClear: true,
    },
    {
      type: 'date',
      key: 'inspectDate',
      labelKey: 'Inspection Date',
      minDate: '2025-01-01',
      maxDate: '2027-12-31',
      showClear: true,
    },
    {
      type: 'date-range',
      key: 'harvestRange',
      labelKey: 'Harvest Date Range',
      allowPartial: false,
      showClear: true,
    },
    {
      type: 'boolean',
      key: 'sensorActive',
      labelKey: 'Sensor Monitoring',
      showClear: true,
    },
  ];

  protected readonly demoFilterInitialValues = {
    status: null,
    sensorActive: null,
  };

  protected readonly demoFilterLoading = signal<boolean>(false);
  protected readonly demoFilterDisabled = signal<boolean>(false);

  protected readonly lastAppliedFilter = signal<FilterApplyPayload | null>(null);
  protected readonly lastResetFilter = signal<FilterResetPayload | null>(null);
  protected readonly draftFilterState = signal<FilterChangePayload | null>(null);
  protected readonly applyCount = signal<number>(0);
  protected readonly resetCount = signal<number>(0);
  protected readonly demoFilterInitialSort: FilterSort | null = null;

  /**
   * Handles draft values changes emitted by app-filter.
   *
   * @param payload - The change payload containing draft values, validity, dirty state, and sort.
   */
  protected onDemoFilterChange(payload: FilterChangePayload): void {
    this.draftFilterState.set(payload);
  }

  /**
   * Handles explicit apply event emitted by app-filter when user submits a valid form.
   *
   * @param payload - The applied filter payload containing values and sort.
   */
  protected onDemoFilterApply(payload: FilterApplyPayload): void {
    this.lastAppliedFilter.set(payload);
    this.applyCount.update((c) => c + 1);
  }

  /**
   * Handles reset event emitted by app-filter when user clicks reset button.
   *
   * @param payload - The restored baseline filter payload containing values and sort.
   */
  protected onDemoFilterReset(payload: FilterResetPayload): void {
    this.lastResetFilter.set(payload);
    this.resetCount.update((c) => c + 1);
  }

  /**
   * Toggles the loading input state of the demo filter.
   */
  protected toggleDemoFilterLoading(): void {
    this.demoFilterLoading.update((l) => !l);
  }

  /**
   * Toggles the disabled input state of the demo filter.
   */
  protected toggleDemoFilterDisabled(): void {
    this.demoFilterDisabled.update((d) => !d);
  }

  /* --- Section 10: Shared App-Table Showcase --- */
  protected readonly demoTableLoading = signal<boolean>(false);
  protected readonly demoTableEmpty = signal<boolean>(false);
  protected readonly lastSelectedPlot = signal<HarvestPlotTableRow | null>(null);

  protected readonly demoTableData = signal<readonly HarvestPlotTableRow[]>([
    {
      code: 'PL-01',
      name: 'Xoài Cát Chu Lô A1',
      yield: 12500,
      active: true,
      harvestDate: '2026-10-26',
      status: 'harvesting',
    },
    {
      code: 'PL-02',
      name: 'Sầu Riêng Ri6 Lô B3',
      yield: 8400,
      active: false,
      harvestDate: '2026-10-27',
      status: 'verified',
    },
    {
      code: 'PL-03',
      name: 'Bưởi Da Xanh Lô C2',
      yield: 0,
      active: true,
      harvestDate: '2026-10-28',
      status: 'pending',
    },
  ]);

  protected readonly effectiveTableData = computed<readonly HarvestPlotTableRow[]>(() =>
    this.demoTableEmpty() ? [] : this.demoTableData(),
  );

  protected readonly demoTableColumns = computed<readonly AppTableColumn<HarvestPlotTableRow>[]>(
    () => {
      // Read currentLang to establish reactive dependency on language switching
      void this.languageService.currentLang();
      return [
        {
          kind: 'data',
          field: 'code',
          name: this.translateService.instant('Plot Code'),
          width: '120px',
          align: 'start',
        },
        {
          kind: 'data',
          field: 'name',
          name: this.translateService.instant('Produce Name'),
          align: 'start',
        },
        {
          kind: 'data',
          field: 'yield',
          name: this.translateService.instant('Yield (tons)'),
          type: 'number',
          bodyClass: 'tabular-nums',
          align: 'end',
        },
        {
          kind: 'data',
          field: 'active',
          name: this.translateService.instant('Monitoring'),
          type: 'boolean',
          trueLabel: this.translateService.instant('Active'),
          falseLabel: this.translateService.instant('Inactive'),
          align: 'center',
        },
        {
          kind: 'data',
          field: 'harvestDate',
          name: this.translateService.instant('Harvest Date'),
          type: 'date',
          align: 'start',
        },
        {
          kind: 'custom',
          key: 'statusCol',
          name: this.translateService.instant('Status'),
          align: 'center',
        },
        {
          kind: 'custom',
          key: 'actionsCol',
          name: this.translateService.instant('Actions'),
          align: 'center',
        },
      ];
    },
  );

  /**
   * Toggles the loading state of the demo table.
   */
  protected toggleDemoTableLoading(): void {
    this.demoTableLoading.update((l) => !l);
  }

  /**
   * Toggles the empty state of the demo table.
   */
  protected toggleDemoTableEmpty(): void {
    this.demoTableEmpty.update((e) => !e);
  }

  /**
   * Handles user selection of a harvest plot row record.
   *
   * @param plot - The selected harvest plot record.
   */
  protected onSelectPlot(plot: HarvestPlotTableRow): void {
    this.lastSelectedPlot.set(plot);
  }

  /* --- Section 11: Shared App-Pagination Showcase State & Methods --- */
  protected readonly demoPaginationPageIndex = signal<number>(0);
  protected readonly demoPaginationPageSize = signal<PageSize>(12);
  protected readonly demoPaginationTotalRecords = signal<number>(120);
  protected readonly demoPaginationEventCount = signal<number>(0);
  protected readonly demoPaginationLastEvent = signal<PageChangeEvent | null>(null);

  protected readonly demoPaginationListName = computed<string>(() => {
    this.languageService.currentLang();
    return this.translateService.instant('products');
  });

  /**
   * Handles page change emitted by demo app-pagination component.
   * @param event - Emitted PageChangeEvent payload.
   */
  protected onDemoPaginationChange(event: PageChangeEvent): void {
    this.demoPaginationPageIndex.set(event.pageIndex);
    if (isValidPageSize(event.pageSize)) {
      this.demoPaginationPageSize.set(event.pageSize);
    }
    this.demoPaginationEventCount.update((count) => count + 1);
    this.demoPaginationLastEvent.set(event);
  }

  /**
   * Sets the total records in demo pagination showcase.
   * @param total - New total records count.
   */
  protected setDemoPaginationTotal(total: number): void {
    this.demoPaginationTotalRecords.set(total);
  }

  /**
   * Sets active page index in demo pagination showcase.
   * @param pageIndex - New page index to set.
   */
  protected setDemoPaginationPage(pageIndex: number): void {
    this.demoPaginationPageIndex.set(pageIndex);
  }
}
