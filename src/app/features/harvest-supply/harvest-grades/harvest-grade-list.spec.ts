import { registerLocaleData } from '@angular/common';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import localeVi from '@angular/common/locales/vi';
import { computed, Signal, signal, WritableSignal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import { ConfirmationService, MessageService } from 'primeng/api';
import { Select } from 'primeng/select';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HarvestGradeResponse as HarvestGradeDto } from '@api/models/harvest-grade-response';
import {
  HarvestGradeStatusFilter,
  ParsedHarvestGradeError,
  VarietyOption,
} from './models/harvest-grade.model';
import { InventoryOrchardState } from '@core/inventory/models/inventory-item.model';
import { HarvestGradeDialog } from './components/harvest-grade-dialog';
import { HarvestGradeService } from './services/harvest-grade.service';
import { HARVEST_GRADE_ERROR_MESSAGES } from './utils/harvest-grade-error.util';
import { canCreateGrade, filterGradesByStatus } from './utils/harvest-grade.util';
import { HarvestGradeList } from './harvest-grade-list';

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
 * Creates a HarvestGradeDto fixture with sensible defaults and optional overrides.
 *
 * @param overrides - Partial fields to override on the base grade.
 * @returns {HarvestGradeDto} The constructed fixture.
 */
function makeGrade(overrides: Partial<HarvestGradeDto> = {}): HarvestGradeDto {
  const base: HarvestGradeDto = {
    id: 'grade-01',
    varietyId: 'var-01',
    gradeName: 'Hạng 1',
    gradeOrder: 1,
    description: 'Hạng loại 1 quả to đều',
    status: 'Active',
    isUsed: false,
    rowVersion: 'AAAAAAAAB9A=',
  };
  return { ...base, ...overrides };
}

/**
 * Creates a VarietyOption fixture with sensible defaults and optional overrides.
 *
 * @param overrides - Partial fields to override on the base variety option.
 * @returns {VarietyOption} The constructed fixture.
 */
function makeVarietyOption(overrides: Partial<VarietyOption> = {}): VarietyOption {
  const base: VarietyOption = {
    id: 'var-01',
    label: 'Bưởi Da Xanh · Bưởi',
    name: 'Bưởi Da Xanh',
    isInactive: false,
  };
  return { ...base, ...overrides };
}

describe('HarvestGradeList', () => {
  let fixture: ComponentFixture<HarvestGradeList>;
  let translate: TranslateService;
  let mockMessageService: { add: ReturnType<typeof vi.fn> };

  let mockVarieties: WritableSignal<VarietyOption[]>;
  let mockVarietiesLoading: WritableSignal<boolean>;
  let mockVarietiesError: WritableSignal<ParsedHarvestGradeError | null>;
  let mockVarietiesTruncated: WritableSignal<boolean>;
  let mockSelectedVarietyId: WritableSignal<string | null>;
  let mockGrades: WritableSignal<HarvestGradeDto[]>;
  let mockGradesLoading: WritableSignal<boolean>;
  let mockGradesError: WritableSignal<ParsedHarvestGradeError | null>;
  let mockStatusFilter: WritableSignal<HarvestGradeStatusFilter>;
  let mockNotice: WritableSignal<ParsedHarvestGradeError | null>;
  let mockOrchardState: WritableSignal<InventoryOrchardState>;
  let mockOrchardName: WritableSignal<string>;
  let mockSaving: WritableSignal<boolean>;
  let mockBusyGradeId: WritableSignal<string | null>;

  let fakeService: {
    varieties: WritableSignal<VarietyOption[]>;
    varietiesLoading: WritableSignal<boolean>;
    varietiesError: WritableSignal<ParsedHarvestGradeError | null>;
    varietiesTruncated: WritableSignal<boolean>;
    selectedVarietyId: WritableSignal<string | null>;
    selectedVariety: Signal<VarietyOption | null>;
    grades: WritableSignal<HarvestGradeDto[]>;
    gradesLoading: WritableSignal<boolean>;
    gradesError: WritableSignal<ParsedHarvestGradeError | null>;
    statusFilter: WritableSignal<HarvestGradeStatusFilter>;
    visibleGrades: Signal<HarvestGradeDto[]>;
    canCreate: Signal<boolean>;
    notice: WritableSignal<ParsedHarvestGradeError | null>;
    orchardState: WritableSignal<InventoryOrchardState>;
    orchardName: Signal<string>;
    saving: WritableSignal<boolean>;
    busyGradeId: WritableSignal<string | null>;
    init: ReturnType<typeof vi.fn>;
    retryContext: ReturnType<typeof vi.fn>;
    loadVarieties: ReturnType<typeof vi.fn>;
    selectVariety: ReturnType<typeof vi.fn>;
    setStatusFilter: ReturnType<typeof vi.fn>;
    clearNotice: ReturnType<typeof vi.fn>;
    loadGrades: ReturnType<typeof vi.fn>;
    retire: ReturnType<typeof vi.fn>;
    remove: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
  };

  beforeEach(async () => {
    mockVarieties = signal<VarietyOption[]>([makeVarietyOption()]);
    mockVarietiesLoading = signal<boolean>(false);
    mockVarietiesError = signal<ParsedHarvestGradeError | null>(null);
    mockVarietiesTruncated = signal<boolean>(false);
    mockSelectedVarietyId = signal<string | null>('var-01');
    mockGrades = signal<HarvestGradeDto[]>([makeGrade()]);
    mockGradesLoading = signal<boolean>(false);
    mockGradesError = signal<ParsedHarvestGradeError | null>(null);
    mockStatusFilter = signal<HarvestGradeStatusFilter>('All');
    mockNotice = signal<ParsedHarvestGradeError | null>(null);
    mockOrchardState = signal<InventoryOrchardState>('ready');
    mockOrchardName = signal<string>('Vườn Bưởi Ba Tri');
    mockSaving = signal<boolean>(false);
    mockBusyGradeId = signal<string | null>(null);

    mockMessageService = {
      add: vi.fn(),
    };

    fakeService = {
      varieties: mockVarieties,
      varietiesLoading: mockVarietiesLoading,
      varietiesError: mockVarietiesError,
      varietiesTruncated: mockVarietiesTruncated,
      selectedVarietyId: mockSelectedVarietyId,
      selectedVariety: computed(
        () => mockVarieties().find((v) => v.id === mockSelectedVarietyId()) ?? null,
      ),
      grades: mockGrades,
      gradesLoading: mockGradesLoading,
      gradesError: mockGradesError,
      statusFilter: mockStatusFilter,
      visibleGrades: computed(() => filterGradesByStatus(mockGrades(), mockStatusFilter())),
      canCreate: computed(
        () =>
          !mockGradesLoading() &&
          mockGradesError() === null &&
          canCreateGrade(
            mockGrades(),
            mockVarieties().find((v) => v.id === mockSelectedVarietyId()) ?? null,
          ),
      ),
      notice: mockNotice,
      orchardState: mockOrchardState,
      orchardName: computed(() => mockOrchardName()),
      saving: mockSaving,
      busyGradeId: mockBusyGradeId,
      init: vi.fn().mockResolvedValue(undefined),
      retryContext: vi.fn().mockResolvedValue(undefined),
      loadVarieties: vi.fn().mockResolvedValue(undefined),
      selectVariety: vi.fn().mockImplementation((id: string | null) => {
        mockSelectedVarietyId.set(id);
        return Promise.resolve();
      }),
      setStatusFilter: vi.fn().mockImplementation((f: HarvestGradeStatusFilter) => {
        mockStatusFilter.set(f);
      }),
      clearNotice: vi.fn().mockImplementation(() => {
        mockNotice.set(null);
      }),
      loadGrades: vi.fn().mockResolvedValue(undefined),
      retire: vi.fn().mockResolvedValue({ ok: true, value: undefined }),
      remove: vi.fn().mockResolvedValue({ ok: true, value: undefined }),
      create: vi.fn().mockResolvedValue({ ok: true, value: 'new-id' }),
      update: vi.fn().mockResolvedValue({ ok: true, value: undefined }),
    };

    await TestBed.configureTestingModule({
      imports: [HarvestGradeList],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTranslateService(),
        { provide: HarvestGradeService, useValue: fakeService },
        { provide: MessageService, useValue: mockMessageService },
      ],
    }).compileComponents();

    translate = TestBed.inject(TranslateService);
    translate.setTranslation('vi', viCatalog, true);
    translate.use('vi');

    fixture = TestBed.createComponent(HarvestGradeList);
  });

  afterEach(() => {
    vi.clearAllMocks();
    document.querySelectorAll('.p-confirmdialog, .p-dialog, .p-tooltip').forEach((el) => {
      el.remove();
    });
  });

  it('calls init on load', () => {
    fixture.detectChanges();
    expect(fakeService.init).toHaveBeenCalled();
  });

  it('shows each page state from the view state', async () => {
    // 1. loading
    mockOrchardState.set('loading');
    fixture.detectChanges();
    await fixture.whenStable();
    expect(fixture.debugElement.queryAll(By.css('p-skeleton')).length).toBe(5);

    // 2. noOrchard
    mockOrchardState.set('noOrchard');
    fixture.detectChanges();
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain(viCatalog['No orchard assigned yet']);

    // 3. orchardNotFound
    mockOrchardState.set('orchardNotFound');
    fixture.detectChanges();
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain(viCatalog['Orchard not found']);

    // 4. orchardError
    mockOrchardState.set('error');
    fixture.detectChanges();
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain(viCatalog["Couldn't load your orchard"]);

    // 5. varietiesError
    mockOrchardState.set('ready');
    mockVarietiesError.set({
      kind: 'unknown',
      status: 500,
      fieldErrors: {},
      formErrors: [],
    });
    fixture.detectChanges();
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain(
      viCatalog["Couldn't load the variety list"],
    );

    // 6. noVariety
    mockVarietiesError.set(null);
    mockSelectedVarietyId.set(null);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain(viCatalog['Choose a variety']);
    expect(fixture.nativeElement.textContent).toContain(
      viCatalog['Choose a variety to view and configure its harvest grades.'],
    );

    // 7. gradesError
    mockSelectedVarietyId.set('var-01');
    mockGradesError.set({
      kind: 'network',
      status: 0,
      fieldErrors: {},
      formErrors: [],
    });
    fixture.detectChanges();
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain(viCatalog["Couldn't load the grade list"]);
    expect(fixture.nativeElement.textContent).toContain(
      viCatalog['Check your connection and try again.'],
    );

    // 8. gradesLoading
    mockGradesError.set(null);
    mockGradesLoading.set(true);
    mockGrades.set([]);
    fixture.detectChanges();
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    const table = root.querySelector('app-table table');
    expect(table).not.toBeNull();
    expect(table?.querySelector('tbody p-skeleton')).not.toBeNull();
    expect(table?.textContent).not.toContain(viCatalog['This variety has no grades yet']);

    // 9. empty
    mockGradesLoading.set(false);
    mockGrades.set([]);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain(
      viCatalog['This variety has no grades yet'],
    );
    expect(fixture.nativeElement.textContent).toContain(
      viCatalog['Add the first grade, for example “Grade 1”, “Grade 2”.'],
    );
    expect(root.querySelector('app-table table')).toBe(table);
    expect(table?.querySelector('tbody td[colspan]')?.textContent).toContain(
      viCatalog['This variety has no grades yet'],
    );

    // 10. emptyFiltered
    mockGrades.set([makeGrade({ status: 'Active' })]);
    mockStatusFilter.set('Retired');
    fixture.detectChanges();
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain(viCatalog['No grades with this status']);
    expect(fixture.nativeElement.textContent).toContain(
      viCatalog['Choose All to see every grade of the variety.'],
    );
  });

  it('renders exactly one Add grade button in the shared filter with and without grades', async () => {
    mockGrades.set([makeGrade({ status: 'Active' })]);
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    const table = root.querySelector('app-table table');
    /**
     * Finds all grade creation controls, including any duplicates outside the filter.
     * @returns {HTMLButtonElement[]} Matching buttons in the page.
     */
    const createButtons = (): HTMLButtonElement[] =>
      Array.from(root.querySelectorAll<HTMLButtonElement>('button')).filter(
        (button) => button.textContent?.trim() === viCatalog['Add grade'],
      );

    expect(createButtons()).toHaveLength(1);
    expect(createButtons()[0]?.closest('app-filter')).not.toBeNull();
    expect(createButtons()[0]?.type).toBe('button');
    expect(createButtons()[0]?.disabled).toBe(false);

    mockGrades.set([]);
    await fixture.whenStable();
    expect(root.querySelector('app-table table')).toBe(table);
    expect(createButtons()).toHaveLength(1);
    expect(createButtons()[0]?.closest('app-filter')).not.toBeNull();

    mockSelectedVarietyId.set(null);
    await fixture.whenStable();
    expect(root.querySelector('app-table')).toBeNull();
    expect(createButtons()).toHaveLength(1);
    expect(createButtons()[0]?.disabled).toBe(true);
  });

  it('renders the toolbar only when the orchard is ready', async () => {
    mockOrchardState.set('loading');
    fixture.detectChanges();
    await fixture.whenStable();
    expect(fixture.debugElement.query(By.css('p-select'))).toBeNull();

    mockOrchardState.set('ready');
    fixture.detectChanges();
    await fixture.whenStable();
    expect(fixture.debugElement.query(By.css('p-select'))).not.toBeNull();
  });

  it('selecting a variety calls selectVariety and the status filter calls setStatusFilter', async () => {
    fixture.detectChanges();
    await fixture.whenStable();

    const component = fixture.componentInstance;
    component['onVarietyChange']('22222222-2222-4222-8222-222222222222');
    expect(fakeService.selectVariety).toHaveBeenCalledWith('22222222-2222-4222-8222-222222222222');

    component['onStatusFilterChange']('Active');
    expect(fakeService.setStatusFilter).toHaveBeenCalledWith('Active');
  });

  it('marks discontinued varieties with a tag in the dropdown option', async () => {
    const inactive = makeVarietyOption({
      id: 'var-inact',
      label: 'Bưởi Năm Roi · Bưởi',
      isInactive: true,
    });
    mockVarieties.set([inactive]);
    mockSelectedVarietyId.set('var-inact');
    fixture.detectChanges();
    await fixture.whenStable();

    const select = fixture.debugElement.query(By.directive(Select)).injector.get(Select);
    select.show();
    fixture.detectChanges();
    await fixture.whenStable();

    expect(document.body.textContent).toContain(viCatalog['Discontinued variety']);
  });

  it('shows the grade count including retired grades', async () => {
    mockSelectedVarietyId.set('var-01');
    mockGradesLoading.set(false);
    mockGrades.set([makeGrade({ id: 'g1' }), makeGrade({ id: 'g2', status: 'Retired' })]);
    fixture.detectChanges();
    await fixture.whenStable();

    const expectedCounter = viCatalog['{{count}}/50 grades'].replace('{{count}}', '2');
    expect(fixture.nativeElement.textContent).toContain(expectedCounter);
    expect(fixture.nativeElement.textContent).toContain(viCatalog['including retired grades']);
  });

  it('disables Add grade when canCreate is false and enables it otherwise', async () => {
    mockSelectedVarietyId.set(null);
    fixture.detectChanges();
    await fixture.whenStable();

    const addBtn = fixture.debugElement.query(By.css('p-button[icon="pi pi-plus"]'));
    expect(addBtn.componentInstance.disabled).toBe(true);

    mockSelectedVarietyId.set('var-01');
    fixture.detectChanges();
    await fixture.whenStable();
    expect(addBtn.componentInstance.disabled).toBe(false);
  });

  it('renders grade rows with order, name, description dash, status tag and usage', async () => {
    const g1 = makeGrade({
      id: 'g1',
      gradeOrder: 1,
      gradeName: 'Loại 1',
      description: 'Quả đẹp loại 1',
      status: 'Active',
      isUsed: true,
    });
    const g2 = makeGrade({
      id: 'g2',
      gradeOrder: 2,
      gradeName: 'Loại 2',
      description: null,
      status: 'Retired',
      isUsed: false,
    });
    mockGrades.set([g1, g2]);
    fixture.detectChanges();
    await fixture.whenStable();

    const text = fixture.nativeElement.textContent;
    expect(text).toContain('1');
    expect(text).toContain('Loại 1');
    expect(text).toContain('Quả đẹp loại 1');
    expect(text).toContain(viCatalog['Grade active']);
    expect(text).toContain(viCatalog['Used in harvests']);

    expect(text).toContain('2');
    expect(text).toContain('Loại 2');
    expect(text).toContain('—');
    expect(text).toContain(viCatalog['Retired']);
    expect(text).toContain(viCatalog['Not used yet']);
  });

  it('shows Edit, Retire and Delete according to the used and status matrix', async () => {
    const g1 = makeGrade({
      id: 'g1',
      gradeName: 'G1',
      status: 'Active',
      isUsed: false,
    });
    const g2 = makeGrade({
      id: 'g2',
      gradeName: 'G2',
      status: 'Active',
      isUsed: true,
    });
    const g3 = makeGrade({
      id: 'g3',
      gradeName: 'G3',
      status: 'Retired',
      isUsed: false,
    });
    const g4 = makeGrade({
      id: 'g4',
      gradeName: 'G4',
      status: 'Retired',
      isUsed: true,
    });
    mockGrades.set([g1, g2, g3, g4]);
    fixture.detectChanges();
    await fixture.whenStable();

    const tableRows = fixture.debugElement.queryAll(By.css('tbody tr'));
    expect(tableRows.length).toBe(4);

    // Row 1: Active + !isUsed -> Edit, Retire, Delete (3 buttons)
    const r1Buttons = tableRows[0].queryAll(By.css('p-button'));
    expect(r1Buttons.length).toBe(3);
    expect(r1Buttons[0].componentInstance.ariaLabel).toContain('Sửa hạng G1');
    expect(r1Buttons[1].componentInstance.ariaLabel).toContain('Ngưng dùng hạng G1');
    expect(r1Buttons[2].componentInstance.ariaLabel).toContain('Xoá hạng G1');

    // Row 2: Active + isUsed -> Edit, Retire (2 buttons)
    const r2Buttons = tableRows[1].queryAll(By.css('p-button'));
    expect(r2Buttons.length).toBe(2);
    expect(r2Buttons[0].componentInstance.ariaLabel).toContain('Sửa hạng G2');
    expect(r2Buttons[1].componentInstance.ariaLabel).toContain('Ngưng dùng hạng G2');

    // Row 3: Retired + !isUsed -> Edit, Delete (2 buttons)
    const r3Buttons = tableRows[2].queryAll(By.css('p-button'));
    expect(r3Buttons.length).toBe(2);
    expect(r3Buttons[0].componentInstance.ariaLabel).toContain('Sửa hạng G3');
    expect(r3Buttons[1].componentInstance.ariaLabel).toContain('Xoá hạng G3');

    // Row 4: Retired + isUsed -> Edit (1 button)
    const r4Buttons = tableRows[3].queryAll(By.css('p-button'));
    expect(r4Buttons.length).toBe(1);
    expect(r4Buttons[0].componentInstance.ariaLabel).toContain('Sửa hạng G4');
  });

  it('disables row retire and delete while that grade is busy', async () => {
    const g1 = makeGrade({ id: 'g1', status: 'Active', isUsed: false });
    mockGrades.set([g1]);
    mockBusyGradeId.set('g1');
    fixture.detectChanges();
    await fixture.whenStable();

    const rowButtons = fixture.debugElement.queryAll(By.css('tbody tr p-button'));
    expect(rowButtons.length).toBe(3);
    // Edit not disabled
    expect(rowButtons[0].componentInstance.disabled).toBeFalsy();
    // Retire disabled
    expect(rowButtons[1].componentInstance.disabled).toBe(true);
    // Delete disabled
    expect(rowButtons[2].componentInstance.disabled).toBe(true);
  });

  it('confirming retire calls the service and shows a success toast', async () => {
    fixture.detectChanges();
    await fixture.whenStable();

    const confirmationService = fixture.debugElement.injector.get(ConfirmationService);
    const confirmSpy = vi.spyOn(confirmationService, 'confirm');
    const grade = makeGrade({ id: 'g1', gradeName: 'Loại 1' });
    const component = fixture.componentInstance;

    component['confirmRetire'](grade);
    expect(confirmSpy).toHaveBeenCalled();
    const confirmation = confirmSpy.mock.calls[0][0];
    confirmation.accept?.();

    await fixture.whenStable();
    expect(fakeService.retire).toHaveBeenCalledWith(grade);
    expect(mockMessageService.add).toHaveBeenCalledWith(
      expect.objectContaining({
        severity: 'success',
        summary: viCatalog['Grade {{name}} retired'].replace('{{name}}', 'Loại 1'),
      }),
    );
  });

  it('rejecting the confirmation does not call the service', async () => {
    fixture.detectChanges();
    await fixture.whenStable();

    const confirmationService = fixture.debugElement.injector.get(ConfirmationService);
    const confirmSpy = vi.spyOn(confirmationService, 'confirm');
    const grade = makeGrade({ id: 'g1', gradeName: 'Loại 1' });
    const component = fixture.componentInstance;

    component['confirmRetire'](grade);
    expect(confirmSpy).toHaveBeenCalled();
    const confirmation = confirmSpy.mock.calls[0][0];
    confirmation.reject?.();

    await fixture.whenStable();
    expect(fakeService.retire).not.toHaveBeenCalled();
    expect(mockMessageService.add).not.toHaveBeenCalled();
  });

  it('confirming delete uses the danger button and shows a success toast on success', async () => {
    fixture.detectChanges();
    await fixture.whenStable();

    const confirmationService = fixture.debugElement.injector.get(ConfirmationService);
    const confirmSpy = vi.spyOn(confirmationService, 'confirm');
    const grade = makeGrade({ id: 'g1', gradeName: 'Loại 1' });
    const component = fixture.componentInstance;

    component['confirmDelete'](grade);
    expect(confirmSpy).toHaveBeenCalled();
    const confirmation = confirmSpy.mock.calls[0][0];
    expect(confirmation.acceptButtonProps).toEqual({ severity: 'danger' });
    confirmation.accept?.();

    await fixture.whenStable();
    expect(fakeService.remove).toHaveBeenCalledWith(grade);
    expect(mockMessageService.add).toHaveBeenCalledWith(
      expect.objectContaining({
        severity: 'success',
        summary: viCatalog['Grade {{name}} deleted'].replace('{{name}}', 'Loại 1'),
      }),
    );
  });

  it('does not toast when retire or delete fails', async () => {
    fakeService.retire.mockResolvedValueOnce({
      ok: false,
      error: { kind: 'unknown', status: 500, fieldErrors: {}, formErrors: [] },
    });
    fakeService.remove.mockResolvedValueOnce({
      ok: false,
      error: { kind: 'unknown', status: 500, fieldErrors: {}, formErrors: [] },
    });

    fixture.detectChanges();
    await fixture.whenStable();

    const confirmationService = fixture.debugElement.injector.get(ConfirmationService);
    const confirmSpy = vi.spyOn(confirmationService, 'confirm');
    const grade = makeGrade({ id: 'g1', gradeName: 'Loại 1' });
    const component = fixture.componentInstance;

    component['confirmRetire'](grade);
    confirmSpy.mock.calls[0][0].accept?.();
    await fixture.whenStable();

    component['confirmDelete'](grade);
    confirmSpy.mock.calls[1][0].accept?.();
    await fixture.whenStable();

    expect(mockMessageService.add).not.toHaveBeenCalled();
  });

  it('shows the notice with its severity, message and trace id and clears it on close', async () => {
    // 1. cannotDeleteReferenced -> warn + MSG-63
    mockNotice.set({
      kind: 'cannotDeleteReferenced',
      status: 409,
      fieldErrors: {},
      formErrors: [HARVEST_GRADE_ERROR_MESSAGES['HarvestGrade.CannotDeleteReferenced']],
    });
    fixture.detectChanges();
    await fixture.whenStable();

    expect(fixture.componentInstance['noticeSeverity']()).toBe('warn');
    expect(fixture.nativeElement.textContent).toContain(
      viCatalog[
        'This harvest grade has been used in harvest data and cannot be deleted. Please retire it instead.'
      ],
    );

    // 2. network with traceId -> error + default message + traceId
    mockNotice.set({
      kind: 'network',
      status: 0,
      traceId: 'TR-999',
      fieldErrors: {},
      formErrors: [],
    });
    fixture.detectChanges();
    await fixture.whenStable();

    expect(fixture.componentInstance['noticeSeverity']()).toBe('error');
    expect(fixture.nativeElement.textContent).toContain(
      viCatalog["Couldn't complete the action. Please try again."],
    );
    const expectedTrace = viCatalog['Trace ID: {{traceId}}']
      ? viCatalog['Trace ID: {{traceId}}'].replace('{{traceId}}', 'TR-999')
      : 'Trace ID: TR-999';
    expect(fixture.nativeElement.textContent).toContain(expectedTrace);

    // 3. Clear on close
    const messageEl = fixture.debugElement.query(By.css('p-message'));
    messageEl.triggerEventHandler('onClose');
    expect(fakeService.clearNotice).toHaveBeenCalled();
  });

  it('shows the discontinued variety warning and the 50-grade info message', async () => {
    // Discontinued variety warning
    const inactive = makeVarietyOption({ id: 'var-inact', isInactive: true });
    mockVarieties.set([inactive]);
    mockSelectedVarietyId.set('var-inact');
    fixture.detectChanges();
    await fixture.whenStable();

    expect(fixture.nativeElement.textContent).toContain(
      viCatalog[
        'This variety is discontinued. You can still edit, retire or delete its existing grades, but you cannot add new ones.'
      ],
    );

    // 50-grade info message
    const active = makeVarietyOption({ id: 'var-act', isInactive: false });
    mockVarieties.set([active]);
    mockSelectedVarietyId.set('var-act');
    const fiftyGrades = Array.from({ length: 50 }, (_, i) =>
      makeGrade({ id: `g-${i}`, gradeName: `Grade ${i}`, gradeOrder: i + 1 }),
    );
    mockGrades.set(fiftyGrades);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(fixture.nativeElement.textContent).toContain(
      viCatalog[
        'This variety already has the maximum of 50 grades (including retired grades). Delete an unused grade to add a new one.'
      ],
    );
  });

  it('Add grade and Edit set the dialog signals', () => {
    fixture.detectChanges();
    const component = fixture.componentInstance;
    const grade = makeGrade({ id: 'g-edit', gradeName: 'Edit Me' });

    component['openCreate']();
    expect(component['editingGrade']()).toBeNull();
    expect(component['dialogVisible']()).toBe(true);

    component['openEdit'](grade);
    expect(component['editingGrade']()).toBe(grade);
    expect(component['dialogVisible']()).toBe(true);
  });

  it('retry buttons call retryContext, loadVarieties and loadGrades', () => {
    fixture.detectChanges();
    const component = fixture.componentInstance;

    component['onRetryContext']();
    expect(fakeService.retryContext).toHaveBeenCalled();

    component['onRetryVarieties']();
    expect(fakeService.loadVarieties).toHaveBeenCalled();

    component['onRetryGrades']();
    expect(fakeService.loadGrades).toHaveBeenCalled();
  });

  it('renders the grade dialog closed with the variety grades and name', async () => {
    fixture.detectChanges();
    await fixture.whenStable();

    const dialogDebug = fixture.debugElement.query(By.directive(HarvestGradeDialog));
    expect(dialogDebug).not.toBeNull();
    if (!dialogDebug) {
      return;
    }
    const dialogComponent = dialogDebug.injector.get(HarvestGradeDialog);
    expect(dialogComponent.visible()).toBe(false);
    expect(dialogComponent.grades()).toEqual(fakeService.grades());
    expect(dialogComponent.varietyName()).toBe(fakeService.selectedVariety()?.name ?? '');
  });

  it('Add grade opens the dialog in create mode', async () => {
    fixture.detectChanges();
    await fixture.whenStable();

    const addBtn = fixture.debugElement.query(By.css('p-button[icon="pi pi-plus"]'));
    expect(addBtn).not.toBeNull();
    if (!addBtn) {
      return;
    }
    addBtn.triggerEventHandler('onClick');
    fixture.detectChanges();
    await fixture.whenStable();

    const dialogDebug = fixture.debugElement.query(By.directive(HarvestGradeDialog));
    expect(dialogDebug).not.toBeNull();
    if (!dialogDebug) {
      return;
    }
    const dialogComponent = dialogDebug.injector.get(HarvestGradeDialog);
    expect(dialogComponent.visible()).toBe(true);
    expect(dialogComponent.grade()).toBeNull();
  });

  it('Edit opens the dialog with the row grade', async () => {
    const g1 = makeGrade({
      id: 'g1',
      gradeOrder: 1,
      gradeName: 'Loại 1',
      description: 'Quả đẹp loại 1',
      status: 'Active',
      isUsed: false,
    });
    const g2 = makeGrade({
      id: 'g2',
      gradeOrder: 2,
      gradeName: 'Loại 2',
      description: 'Quả đẹp loại 2',
      status: 'Active',
      isUsed: false,
    });
    mockGrades.set([g1, g2]);
    fixture.detectChanges();
    await fixture.whenStable();

    const tableRows = fixture.debugElement.queryAll(By.css('tbody tr'));
    expect(tableRows.length).toBe(2);
    const row2 = tableRows[1];
    if (!row2) {
      return;
    }
    const editBtn = row2.query(By.css('p-button[icon="pi pi-pencil"]'));
    expect(editBtn).not.toBeNull();
    if (!editBtn) {
      return;
    }
    editBtn.triggerEventHandler('onClick');
    fixture.detectChanges();
    await fixture.whenStable();

    const dialogDebug = fixture.debugElement.query(By.directive(HarvestGradeDialog));
    expect(dialogDebug).not.toBeNull();
    if (!dialogDebug) {
      return;
    }
    const dialogComponent = dialogDebug.injector.get(HarvestGradeDialog);
    expect(dialogComponent.visible()).toBe(true);
    expect(dialogComponent.grade()).toEqual(g2);
  });

  it('every new UI key has a Vietnamese translation', () => {
    const expectedKeys = [
      'Harvest grades',
      'Harvest grades — {{name}}',
      'Fruit quality grades used when recording harvests, per variety.',
      'Variety',
      'Choose a variety',
      'Discontinued variety',
      '{{count}}/50 grades',
      'including retired grades',
      'Add grade',
      'Only the first 1,000 varieties are shown.',
      'Grade active',
      'Grade order',
      'Grade name',
      'Grade description',
      'Usage',
      'Used in harvests',
      'Not used yet',
      'Edit grade {{name}}',
      'Retire grade {{name}}',
      'Delete grade {{name}}',
      'Retired grades cannot be chosen for new harvests; existing records keep them.',
      'This variety is discontinued. You can still edit, retire or delete its existing grades, but you cannot add new ones.',
      "Couldn't load the variety list",
      'Choose a variety to view and configure its harvest grades.',
      "Couldn't load the grade list",
      'This variety has no grades yet',
      'Add the first grade, for example “Grade 1”, “Grade 2”.',
      'No grades with this status',
      'Choose All to see every grade of the variety.',
      'Retire grade?',
      '“{{name}}” can no longer be chosen for new harvests. Existing harvest records keep it. A retired grade cannot be used again.',
      'Delete grade?',
      'Permanently delete “{{name}}”? This cannot be undone.',
      'Grade {{name}} retired',
      'Grade {{name}} deleted',
      "Couldn't complete the action. Please try again.",
      'Enter the grade name.',
      'Grade name must not exceed 50 characters.',
      'This grade name already exists for the variety (including retired grades).',
      'Enter the grade order.',
      'Grade order must be a whole number from 1 to 1000.',
      'Description must not exceed 500 characters.',
      'This variety already has the maximum of 50 grades (including retired grades). Delete an unused grade to add a new one.',
      'This variety is no longer in use, so new grades cannot be added.',
      'The variety is no longer in the catalog. Choose another variety.',
      'This grade no longer exists.',
      'This grade was already retired.',
      'This harvest grade has been used in harvest data and cannot be deleted. Please retire it instead.',
      'This grade was changed elsewhere. The data has been reloaded; please try again.',
    ];

    for (const key of expectedKeys) {
      expect(viCatalog[key], `Missing translation for key: "${key}"`).toBeDefined();
      expect(viCatalog[key].length).toBeGreaterThan(0);
    }
  });

  it('uses the Grade description label for the description column', async () => {
    fixture.detectChanges();
    await fixture.whenStable();

    const headers = fixture.debugElement.queryAll(By.css('th'));
    expect(headers.length).toBeGreaterThanOrEqual(4);
    expect(headers[3]?.nativeElement.textContent?.trim()).toBe('Mô tả');
  });
});
