import { registerLocaleData } from '@angular/common';
import { DATE_PIPE_DEFAULT_OPTIONS } from '@angular/common';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import localeVi from '@angular/common/locales/vi';
import { signal, WritableSignal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import { MessageService } from 'primeng/api';
import { Button } from 'primeng/button';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ExecutedCareTaskResponse as ExecutedCareTaskDto } from '@api/models/executed-care-task-response';
import { FilterApplyPayload } from '@shared/components/app-filter/models/filter.model';
import {
  PageChangeEvent,
  PageSize,
} from '@shared/components/app-pagination/models/pagination.model';
import { isValidPageSize } from '@shared/components/app-pagination/utils/pagination.util';
import {
  CARE_TASK_STATUS_LABELS,
  CARE_TASK_TYPE_LABELS,
  EXECUTION_METHOD_LABELS,
  LABOR_COST_DEFAULT_FILTER,
} from '@core/labor-costs/constants/labor-cost.constants';
import { InventoryOrchardState } from '@core/inventory/models/inventory-item.model';
import { LaborCostFilter, ParsedLaborCostError } from '@core/labor-costs/models/labor-cost.model';
import { LaborCostDialog } from './components/labor-cost-dialog';
import { LaborCostService } from './services/labor-cost.service';
import { LaborCostList } from './labor-cost-list';

registerLocaleData(localeVi, 'vi');

interface FsModule {
  readFileSync: (path: string, encoding: string) => string;
}
interface PathModule {
  resolve: (...paths: string[]) => string;
}
interface NodeRequire {
  (id: 'fs'): FsModule;
  (id: 'path'): PathModule;
}
declare const require: NodeRequire;
declare const process: { cwd: () => string };

const fs = require('fs');
const path = require('path');
const viContent = fs.readFileSync(path.resolve(process.cwd(), 'public/i18n/vi.json'), 'utf-8');
const viCatalog: Record<string, string> = JSON.parse(viContent);

/**
 * Creates an ExecutedCareTaskDto fixture with sensible defaults and optional overrides.
 *
 * @param overrides - Partial fields to override on the base task.
 * @returns {ExecutedCareTaskDto} The constructed fixture.
 */
function makeTask(overrides: Partial<ExecutedCareTaskDto> = {}): ExecutedCareTaskDto {
  const base = {
    taskId: 'task-001',
    taskType: 'RoutineCare',
    status: 'Completed',
    executionMethod: 'Worker',
    targetScope: 'Zone',
    executionDate: '2026-11-10',
    completedAt: '2026-11-10T14:30:00Z',
    verifiedAt: null,
    cropSeasonId: 'season-001',
    cropSeasonName: 'Vụ Thu Đông 2026',
    zoneId: 'zone-001',
    zoneName: 'A',
    rowId: null,
    rowName: null,
    plantId: null,
    plantPositionCode: null,
    targetPlantCount: null,
    workerCount: 3,
    totalLaborCost: 450000,
  } satisfies ExecutedCareTaskDto;
  return { ...base, ...overrides };
}

describe('LaborCostList', () => {
  let fixture: ComponentFixture<LaborCostList>;
  let translate: TranslateService;

  let mockItems: WritableSignal<ExecutedCareTaskDto[]>;
  let mockTotalCount: WritableSignal<number>;
  let mockPageIndex: WritableSignal<number>;
  let mockPageSize: WritableSignal<PageSize>;
  let mockFilter: WritableSignal<LaborCostFilter>;
  let mockLoading: WritableSignal<boolean>;
  let mockLoadError: WritableSignal<ParsedLaborCostError | null>;
  let mockFilterError: WritableSignal<string | null>;
  let mockOrchardState: WritableSignal<InventoryOrchardState>;
  let mockOrchardName: WritableSignal<string>;

  let fakeService: {
    items: WritableSignal<ExecutedCareTaskDto[]>;
    totalCount: WritableSignal<number>;
    pageIndex: WritableSignal<number>;
    pageSize: WritableSignal<PageSize>;
    filter: WritableSignal<LaborCostFilter>;
    loading: WritableSignal<boolean>;
    loadError: WritableSignal<ParsedLaborCostError | null>;
    filterError: WritableSignal<string | null>;
    orchardState: WritableSignal<InventoryOrchardState>;
    orchardName: WritableSignal<string>;
    init: ReturnType<typeof vi.fn>;
    retryContext: ReturnType<typeof vi.fn>;
    load: ReturnType<typeof vi.fn>;
    setFilter: ReturnType<typeof vi.fn>;
    setPage: ReturnType<typeof vi.fn>;
    saving: WritableSignal<boolean>;
    getLaborCost: ReturnType<typeof vi.fn>;
    recordLaborCost: ReturnType<typeof vi.fn>;
  };

  beforeEach(async () => {
    mockItems = signal<ExecutedCareTaskDto[]>([]);
    mockTotalCount = signal<number>(0);
    mockPageIndex = signal<number>(0);
    mockPageSize = signal<PageSize>(12);
    mockFilter = signal<LaborCostFilter>({ ...LABOR_COST_DEFAULT_FILTER });
    mockLoading = signal<boolean>(false);
    mockLoadError = signal<ParsedLaborCostError | null>(null);
    mockFilterError = signal<string | null>(null);
    mockOrchardState = signal<InventoryOrchardState>('ready');
    mockOrchardName = signal<string>('Vườn Bưởi Ba Tri');

    fakeService = {
      items: mockItems,
      totalCount: mockTotalCount,
      pageIndex: mockPageIndex,
      pageSize: mockPageSize,
      filter: mockFilter,
      loading: mockLoading,
      loadError: mockLoadError,
      filterError: mockFilterError,
      orchardState: mockOrchardState,
      orchardName: mockOrchardName,
      init: vi.fn().mockResolvedValue(undefined),
      retryContext: vi.fn().mockResolvedValue(undefined),
      load: vi.fn().mockResolvedValue(undefined),
      setFilter: vi.fn().mockImplementation((f: LaborCostFilter) => {
        mockFilter.set(f);
        return Promise.resolve();
      }),
      setPage: vi.fn().mockImplementation((e: PageChangeEvent) => {
        mockPageIndex.set(e.pageIndex);
        if (isValidPageSize(e.pageSize)) {
          mockPageSize.set(e.pageSize);
        }
        return Promise.resolve();
      }),
      // Used by the embedded labor cost dialog.
      saving: signal<boolean>(false),
      getLaborCost: vi.fn().mockResolvedValue({
        ok: false,
        error: { kind: 'discarded', status: -1, fieldErrors: {}, formErrors: [] },
      }),
      recordLaborCost: vi.fn(),
    };

    await TestBed.configureTestingModule({
      imports: [LaborCostList],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTranslateService(),
        { provide: LaborCostService, useValue: fakeService },
        { provide: MessageService, useValue: { add: vi.fn() } },
        {
          provide: DATE_PIPE_DEFAULT_OPTIONS,
          useValue: { timezone: '+0700', dateFormat: 'dd/MM/yyyy HH:mm' },
        },
      ],
    }).compileComponents();

    translate = TestBed.inject(TranslateService);
    translate.setTranslation('vi', viCatalog, true);
    translate.use('vi');

    fixture = TestBed.createComponent(LaborCostList);
  });

  afterEach(() => {
    vi.clearAllMocks();
    document.querySelectorAll('.p-confirmdialog, .p-dialog, .p-tooltip').forEach((el) => {
      el.remove();
    });
  });

  it('calls init on start and shows skeleton rows while loading', async () => {
    mockLoading.set(true);
    mockItems.set([]);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(fakeService.init).toHaveBeenCalled();
    const table = fixture.debugElement.query(By.css('app-table table'));
    expect(table).not.toBeNull();
    expect(table.query(By.css('tbody p-skeleton'))).not.toBeNull();
    expect(table.nativeElement.textContent).not.toContain(viCatalog['No executed tasks yet']);
  });

  it('shows the no orchard, orchard not found and orchard error states', async () => {
    mockOrchardState.set('noOrchard');
    fixture.detectChanges();
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain(viCatalog['No orchard assigned yet']);

    mockOrchardState.set('orchardNotFound');
    fixture.detectChanges();
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain(viCatalog['Orchard not found']);

    mockOrchardState.set('error');
    fixture.detectChanges();
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain(viCatalog["Couldn't load your orchard"]);

    const buttons = fixture.debugElement.queryAll(By.directive(Button));
    const retryBtn = buttons.find((btn) =>
      btn.nativeElement.textContent?.includes(viCatalog['Try again']),
    );
    expect(retryBtn).toBeDefined();
    const nativeBtn = retryBtn?.nativeElement.querySelector('button');
    if (nativeBtn) {
      nativeBtn.click();
    } else {
      retryBtn?.nativeElement.click();
    }
    expect(fakeService.retryContext).toHaveBeenCalled();
  });

  it('shows the translated list error and retries', async () => {
    mockOrchardState.set('ready');
    const mockError: ParsedLaborCostError = {
      kind: 'network',
      status: 0,
      traceId: 'tr-test-999',
      fieldErrors: {},
      formErrors: [],
    };
    mockLoadError.set(mockError);
    fixture.detectChanges();
    await fixture.whenStable();

    const text = fixture.nativeElement.textContent;
    expect(text).toContain(viCatalog["Couldn't load the task list"]);
    expect(fixture.nativeElement.outerHTML).not.toContain('tr-test-999');

    const buttons = fixture.debugElement.queryAll(By.directive(Button));
    const retryBtn = buttons.find((btn) =>
      btn.nativeElement.textContent?.includes(viCatalog['Try again']),
    );
    expect(retryBtn).toBeDefined();
    const nativeBtn = retryBtn?.nativeElement.querySelector('button');
    if (nativeBtn) {
      nativeBtn.click();
    } else {
      retryBtn?.nativeElement.click();
    }
    await fixture.whenStable();
    expect(fakeService.load).toHaveBeenCalled();
  });

  it('shows the empty and the filtered empty states', async () => {
    mockOrchardState.set('ready');
    mockFilter.set({ ...LABOR_COST_DEFAULT_FILTER });
    mockItems.set([]);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(fixture.nativeElement.textContent).toContain(viCatalog['No executed tasks yet']);

    fixture.componentInstance['onFilterApply']({ values: { status: 'Completed' }, sort: null });
    fixture.detectChanges();
    await fixture.whenStable();

    expect(fixture.nativeElement.textContent).toContain(viCatalog['No tasks match the filters']);

    const buttons = fixture.debugElement.queryAll(By.directive(Button));
    const clearBtn = buttons.find((b) =>
      b.nativeElement.textContent?.includes(viCatalog['Clear filters']),
    );
    expect(clearBtn).toBeDefined();

    if (clearBtn) {
      const nativeBtn = clearBtn.nativeElement.querySelector('button');
      if (nativeBtn) {
        nativeBtn.click();
      } else {
        clearBtn.nativeElement.click();
      }
    }
    await fixture.whenStable();

    expect(fakeService.setFilter).toHaveBeenCalledWith(LABOR_COST_DEFAULT_FILTER);
  });

  it('renders a row with type, season, target, method, completion time, status and a recorded cost', async () => {
    mockOrchardState.set('ready');
    const task = makeTask({
      taskId: 'task-001',
      taskType: 'RoutineCare',
      cropSeasonName: 'Vụ Thu Đông 2026',
      targetScope: 'Zone',
      zoneName: 'A',
      executionMethod: 'Worker',
      workerCount: 5,
      completedAt: '2026-11-10T14:30:00Z',
      status: 'Completed',
      totalLaborCost: 500000,
    });
    mockItems.set([task]);
    mockTotalCount.set(1);
    fixture.detectChanges();
    await fixture.whenStable();

    const text = fixture.nativeElement.textContent;
    expect(text).toContain(viCatalog['Routine care']);
    expect(text).toContain('Vụ Thu Đông 2026');
    expect(text).toContain('Khu A');
    expect(text).toContain('Thuê nhân công · 5 người');
    expect(text).toContain(viCatalog['Awaiting verification']);
    expect(text).toContain('500.000 đ');
  });

  it('shows Not recorded and Record cost for a task without a cost and Edit for a recorded one', async () => {
    mockOrchardState.set('ready');
    const unrecordedTask = makeTask({
      taskId: 'task-unrecorded',
      totalLaborCost: null,
    });
    const recordedTask = makeTask({
      taskId: 'task-recorded',
      totalLaborCost: 250000,
    });
    mockItems.set([unrecordedTask, recordedTask]);
    mockTotalCount.set(2);
    fixture.detectChanges();
    await fixture.whenStable();

    const host: HTMLElement = fixture.nativeElement;
    const record = host.querySelector(`tbody button[aria-label="${viCatalog['Record cost']}"]`);
    const edit = host.querySelector(`tbody button[aria-label="${viCatalog['Edit']}"]`);
    expect(record?.querySelector('.pi-plus')).not.toBeNull();
    expect(record?.closest('tr')?.textContent).toContain(viCatalog['Not recorded']);
    expect(edit?.querySelector('.pi-pencil')).not.toBeNull();
    expect(edit?.closest('tr')?.textContent).toContain('250.000 đ');
  });

  it('shows 0 đ and Edit for a cost recorded as zero instead of Not recorded', async () => {
    mockOrchardState.set('ready');
    mockItems.set([makeTask({ taskId: 'task-zero', totalLaborCost: 0 })]);
    mockTotalCount.set(1);
    fixture.detectChanges();
    await fixture.whenStable();

    const host: HTMLElement = fixture.nativeElement;
    const edit = host.querySelector(`tbody button[aria-label="${viCatalog['Edit']}"]`);
    expect(edit?.querySelector('.pi-pencil')).not.toBeNull();
    expect(edit?.closest('tr')?.textContent).toContain('0 đ');
    expect(host.textContent).not.toContain(viCatalog['Not recorded']);
    expect(host.querySelector(`tbody button[aria-label="${viCatalog['Record cost']}"]`)).toBeNull();
  });

  it('renders target labels for zone, row, plant and specific plants', async () => {
    mockOrchardState.set('ready');
    const zoneTask = makeTask({
      taskId: 't-zone',
      targetScope: 'Zone',
      zoneName: 'Bắc',
    });
    const rowTask = makeTask({
      taskId: 't-row',
      targetScope: 'Row',
      rowName: 'Ven suối',
      zoneName: 'Bắc',
    });
    const plantTask = makeTask({
      taskId: 't-plant',
      targetScope: 'Plant',
      plantPositionCode: 12,
      rowName: 'Ven suối',
    });
    const specificTask = makeTask({
      taskId: 't-specific',
      targetScope: 'SpecificPlants',
      targetPlantCount: 8,
      zoneName: 'Bắc',
      rowName: 'Ven suối',
    });
    mockItems.set([zoneTask, rowTask, plantTask, specificTask]);
    mockTotalCount.set(4);
    fixture.detectChanges();
    await fixture.whenStable();

    const text = fixture.nativeElement.textContent;
    expect(text).toContain('Khu Bắc');
    expect(text).toContain('Luống Ven suối · Khu Bắc');
    expect(text).toContain('Cây tại vị trí 12 · Luống Ven suối');
    expect(text).toContain('8 cây · Khu Bắc · Luống Ven suối');
  });

  it('maps applied filters to status, laborCostRecorded and dates', () => {
    fixture.detectChanges();
    const payload: FilterApplyPayload = {
      values: {
        status: 'Verified',
        laborCost: 'notRecorded',
        executionDate: ['2026-11-01', null],
      },
      sort: null,
    };
    const component = fixture.componentInstance;
    component['onFilterApply'](payload);

    expect(fakeService.setFilter).toHaveBeenCalledWith({
      status: 'Verified',
      laborCostRecorded: false,
      fromDate: '2026-11-01',
      toDate: null,
    });
  });

  it('resets filters to the default filter', () => {
    fixture.detectChanges();
    const component = fixture.componentInstance;
    component['onFilterApply']({ values: { status: 'Completed' }, sort: null });
    component['onFilterReset']();

    expect(fakeService.setFilter).toHaveBeenLastCalledWith(LABOR_COST_DEFAULT_FILTER);
  });

  it('shows the filter date error from the service', async () => {
    mockOrchardState.set('ready');
    mockFilterError.set('The end date must be on or after the start date.');
    fixture.detectChanges();
    await fixture.whenStable();

    const msg = fixture.debugElement.query(By.css('p-message[severity="error"]'));
    expect(msg).not.toBeNull();
    expect(msg.nativeElement.textContent).toContain(
      viCatalog['The end date must be on or after the start date.'] ??
        'The end date must be on or after the start date.',
    );
  });

  it('forwards page changes to the service', () => {
    fixture.detectChanges();
    const event: PageChangeEvent = { pageIndex: 2, pageSize: 25, first: 50 };
    const component = fixture.componentInstance;
    component['onPageChange'](event);

    expect(fakeService.setPage).toHaveBeenCalledWith({ pageIndex: 0, pageSize: 25, first: 0 });
  });

  it('opens the selected task when the action is clicked', async () => {
    mockOrchardState.set('ready');
    const task = makeTask({ taskId: 'task-action-123' });
    mockItems.set([task]);
    mockTotalCount.set(1);
    fixture.detectChanges();
    await fixture.whenStable();

    const component = fixture.componentInstance;
    expect(component['selectedTaskId']()).toBeNull();

    const actionBtn = fixture.debugElement.query(By.css('app-table p-button'));
    expect(actionBtn).not.toBeNull();
    const btnEl = actionBtn.nativeElement.querySelector('button');
    if (btnEl) {
      btnEl.click();
    } else {
      actionBtn.nativeElement.click();
    }
    await fixture.whenStable();

    expect(component['selectedTaskId']()).toBe('task-action-123');
  });

  it('opens the labor cost dialog for the clicked task', async () => {
    mockOrchardState.set('ready');
    const task = makeTask({ taskId: 'task-dialog-999' });
    mockItems.set([task]);
    mockTotalCount.set(1);
    fixture.detectChanges();
    await fixture.whenStable();

    const component = fixture.componentInstance;
    expect(component['dialogVisible']()).toBe(false);

    const actionBtn = fixture.debugElement.query(By.css('app-table p-button'));
    expect(actionBtn).not.toBeNull();
    const btnEl = actionBtn.nativeElement.querySelector('button');
    if (btnEl) {
      btnEl.click();
    } else {
      actionBtn.nativeElement.click();
    }
    fixture.detectChanges();
    await fixture.whenStable();

    expect(component['dialogVisible']()).toBe(true);

    const dialogDebugEl = fixture.debugElement.query(By.directive(LaborCostDialog));
    expect(dialogDebugEl).not.toBeNull();
    const dialogComponent = dialogDebugEl.componentInstance;
    expect(dialogComponent.taskId()).toBe('task-dialog-999');
  });

  it('reloads the list when the dialog reports taskGone', async () => {
    mockOrchardState.set('ready');
    fixture.detectChanges();
    await fixture.whenStable();

    const dialogDebugEl = fixture.debugElement.query(By.directive(LaborCostDialog));
    expect(dialogDebugEl).not.toBeNull();
    const dialogComponent = dialogDebugEl.componentInstance;

    dialogComponent.taskGone.emit();
    expect(fakeService.load).toHaveBeenCalled();
  });

  it('every new translation key exists in vi.json', () => {
    const tableKeys = [
      'Labor costs',
      'Labor costs — {{name}}',
      'Executed tasks of your orchard. Record the total labor cost of each task; changes need a reason.',
      'Labor cost',
      'Not recorded',
      'Recorded',
      'Awaiting verification',
      'Verified',
      'Scheduled',
      'In progress',
      'Cancelled',
      'Execution date',
      'Task',
      'Target',
      'Method',
      'Completed at',
      'Routine care',
      'Corrective',
      'Not in a crop season',
      'Done by the owner',
      'Hired workers',
      'Hired workers · {{count}}',
      'Record cost',
      'tasks',
      'Zone {{zoneName}}',
      'Row {{rowName}} · Zone {{zoneName}}',
      'Plant at position {{position}} · Row {{rowName}}',
      'Plant at position {{position}} · Zone {{zoneName}}',
      '{{count}} plants · Zone {{zoneName}} · Row {{rowName}}',
      '{{count}} plants · Zone {{zoneName}}',
      'No executed tasks yet',
      'Completed tasks appear here so you can record their labor cost.',
      'No tasks match the filters',
      "Couldn't load the task list",
      'The selected status is invalid.',
    ];
    const enumKeys = [
      ...Object.values(CARE_TASK_TYPE_LABELS),
      ...Object.values(CARE_TASK_STATUS_LABELS),
      ...Object.values(EXECUTION_METHOD_LABELS),
    ];
    const allKeys = Array.from(new Set([...tableKeys, ...enumKeys]));

    for (const key of allKeys) {
      expect(viCatalog[key], `Missing translation key: "${key}"`).toBeDefined();
    }
  });
});
