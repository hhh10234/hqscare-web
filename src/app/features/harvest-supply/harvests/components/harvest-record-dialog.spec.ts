import { of } from 'rxjs';
import { registerLocaleData } from '@angular/common';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import localeVi from '@angular/common/locales/vi';
import { signal, WritableSignal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { HarvestGradeResponse as HarvestGradeDto } from '@api/models/harvest-grade-response';
import { HarvestRecordResponse as HarvestRecordDto } from '@api/models/harvest-record-response';
import { PhiAssessmentResponse as PhiAssessmentDto } from '@api/models/phi-assessment-response';
import { UnitResponse as UnitDto } from '@api/models/unit-response';
import { LanguageService } from '@core/i18n/language.service';
import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import { MessageService } from 'primeng/api';
import { DatePicker } from 'primeng/datepicker';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CropSeasonOption,
  HarvestRecordErrorKind,
  HarvestSeasonDetail,
  ParsedHarvestRecordError,
} from '@core/harvests/models/harvest-record.model';
import { HarvestRecordService } from '../services/harvest-record.service';
import {
  HARVEST_RECORD_ERROR_MESSAGES,
  HARVEST_RECORD_MSG64,
} from '@core/harvests/utils/harvest-record-error.util';
import { HarvestRecordDialog } from './harvest-record-dialog';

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
 * Creates a mock HarvestGradeDto object for testing.
 *
 * @param overrides - Partial properties to override defaults.
 * @returns {HarvestGradeDto} Populated grade DTO.
 */
function makeGrade(overrides: Partial<HarvestGradeDto> = {}): HarvestGradeDto {
  return {
    id: 'grade-1',
    varietyId: 'var-1',
    gradeName: 'Loại 1',
    gradeOrder: 1,
    description: null,
    status: 'Active',
    isUsed: false,
    rowVersion: 'AAAA',
    ...overrides,
  };
}

/**
 * Creates a mock HarvestRecordDto object for testing.
 *
 * @param overrides - Partial properties to override defaults.
 * @returns {HarvestRecordDto} Populated harvest record DTO.
 */
function makeRecord(overrides: Partial<HarvestRecordDto> = {}): HarvestRecordDto {
  return {
    id: 'rec-1',
    cropSeasonId: 'season-1',
    zoneId: 'zone-1',
    harvestDate: '2026-06-12',
    measurementUnitId: 'u-ta',
    measurementUnitCode: 'TA',
    measurementUnitName: 'Tạ',
    enteredQuantity: 9.8,
    totalHarvestedQuantityKg: 980,
    gradedQuantityKg: 600,
    estimatedDiscardedQuantityKg: null,
    gradeQuantities: [
      {
        harvestGradeId: 'g-1',
        gradeName: 'Hạng 1',
        gradeOrder: 1,
        gradeStatus: 'Active',
        quantityKg: 520,
      },
      {
        harvestGradeId: 'g-9',
        gradeName: 'Hạng 9',
        gradeOrder: 9,
        gradeStatus: 'Retired',
        quantityKg: 80,
      },
    ],
    isCorrected: true,
    correctionReason: 'cân lại tại kho',
    rowVersion: 'AAAAAAAAB9E=',
    ...overrides,
  };
}

const DEFAULT_UNITS: UnitDto[] = [
  {
    id: 'u-kg',
    code: 'KG',
    name: 'Kilôgam',
    status: 'Active',
    description: null,
    rowVersion: 'AAAA',
  },
  {
    id: 'u-ta',
    code: 'TA',
    name: 'Tạ',
    status: 'Active',
    description: null,
    rowVersion: 'AAAA',
  },
  {
    id: 'u-tan',
    code: 'TAN',
    name: 'Tấn',
    status: 'Active',
    description: null,
    rowVersion: 'AAAA',
  },
];

const DEFAULT_SEASON: CropSeasonOption = {
  id: 'season-1',
  label: 'Vụ Hè Thu 2026 · Khu A · Ri6',
  seasonName: 'Vụ Hè Thu 2026',
  status: 'Active',
  startDate: '2026-05-01',
};

const DEFAULT_SEASON_DETAIL: HarvestSeasonDetail = {
  id: 'season-1',
  varietyId: 'var-1',
  startDate: '2026-05-01',
  status: 'Active',
};

describe('HarvestRecordDialog', () => {
  let fixture: ComponentFixture<HarvestRecordDialog>;
  let component: HarvestRecordDialog;
  let translate: TranslateService;

  let mockSelectedSeason: WritableSignal<CropSeasonOption | null>;
  let mockSeasonDetail: WritableSignal<HarvestSeasonDetail | null>;
  let mockIsSeasonClosed: WritableSignal<boolean>;
  let mockUnitDtos: WritableSignal<UnitDto[]>;
  let mockGrades: WritableSignal<HarvestGradeDto[]>;
  let mockGradesLoading: WritableSignal<boolean>;
  let mockGradesError: WritableSignal<ParsedHarvestRecordError | null>;
  let mockSaving: WritableSignal<boolean>;

  let fakeService: {
    selectedSeason: WritableSignal<CropSeasonOption | null>;
    seasonDetail: WritableSignal<HarvestSeasonDetail | null>;
    isSeasonClosed: WritableSignal<boolean>;
    unitDtos: WritableSignal<UnitDto[]>;
    grades: WritableSignal<HarvestGradeDto[]>;
    gradesLoading: WritableSignal<boolean>;
    gradesError: WritableSignal<ParsedHarvestRecordError | null>;
    saving: WritableSignal<boolean>;
    loadGrades: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    correct: ReturnType<typeof vi.fn>;
    refreshRecord: ReturnType<typeof vi.fn>;
  };

  let mockMessageService: {
    add: ReturnType<typeof vi.fn>;
  };

  let currentLangSignal: WritableSignal<'vi' | 'en'>;

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-06-20T03:00:00Z'));

    mockSelectedSeason = signal<CropSeasonOption | null>(DEFAULT_SEASON);
    mockSeasonDetail = signal<HarvestSeasonDetail | null>(DEFAULT_SEASON_DETAIL);
    mockIsSeasonClosed = signal<boolean>(false);
    mockUnitDtos = signal<UnitDto[]>(DEFAULT_UNITS);
    mockGrades = signal<HarvestGradeDto[]>([]);
    mockGradesLoading = signal<boolean>(false);
    mockGradesError = signal<ParsedHarvestRecordError | null>(null);
    mockSaving = signal<boolean>(false);

    fakeService = {
      selectedSeason: mockSelectedSeason,
      seasonDetail: mockSeasonDetail,
      isSeasonClosed: mockIsSeasonClosed,
      unitDtos: mockUnitDtos,
      grades: mockGrades,
      gradesLoading: mockGradesLoading,
      gradesError: mockGradesError,
      saving: mockSaving,
      loadGrades: vi.fn(),
      create: vi.fn(),
      correct: vi.fn(),
      refreshRecord: vi.fn(),
    };

    mockMessageService = {
      add: vi.fn(),
    };

    currentLangSignal = signal<'vi' | 'en'>('vi');

    await TestBed.configureTestingModule({
      imports: [HarvestRecordDialog],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        provideTranslateService(),
        { provide: HarvestRecordService, useValue: fakeService },
        { provide: MessageService, useValue: mockMessageService },
        {
          provide: LanguageService,
          useValue: {
            currentLang: currentLangSignal,
            waitForSettlement: () => of({ status: 'target-success', lang: 'en', requestId: 1 }),
          },
        },
      ],
    }).compileComponents();

    translate = TestBed.inject(TranslateService);
    translate.setTranslation('vi', viCatalog, true);
    translate.use('vi');

    fixture = TestBed.createComponent(HarvestRecordDialog);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  afterEach(() => {
    if (fixture.nativeElement.parentNode) {
      fixture.nativeElement.parentNode.removeChild(fixture.nativeElement);
    }
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('opens with today, KG and empty quantities', async () => {
    fixture.componentRef.setInput('visible', true);
    await fixture.whenStable();

    component['onShow']();
    fixture.detectChanges();
    await fixture.whenStable();

    expect(component['today']()).toBe('2026-06-20');
    expect(component['value']().harvestDate).toBe('2026-06-20');
    expect(component['dateValue']()).toEqual(new Date(2026, 5, 20, 0, 0, 0, 0));
    expect(component['value']().measurementUnitId).toBe('u-kg');
    expect(component['value']().enteredQuantity).toBeNull();
    expect(component['value']().estimatedDiscardedQuantityKg).toBeNull();
    expect(component['value']().gradeQuantities).toEqual({});
    expect(component['submitted']()).toBe(false);
    expect(component['dirty']().size).toBe(0);

    const expectedHeader = viCatalog['Record harvest · {{season}}'].replace(
      '{{season}}',
      'Vụ Hè Thu 2026',
    );
    expect(document.body.textContent).toContain(expectedHeader);
    expect(document.body.textContent).toContain('Vụ Hè Thu 2026 · Khu A · Ri6');
  });

  it('limits the date picker between the season start and today', async () => {
    fixture.componentRef.setInput('visible', true);
    await fixture.whenStable();

    component['onShow']();
    fixture.detectChanges();
    await fixture.whenStable();

    expect(component['minDate']()).toEqual(new Date(2026, 4, 1, 0, 0, 0, 0));
    expect(component['maxDate']()).toEqual(new Date(2026, 5, 20, 0, 0, 0, 0));
    expect(component['formattedSeasonStart']()).toBe('01/05/2026');

    const expectedNote = viCatalog['From {{start}} (season start) to today.'].replace(
      '{{start}}',
      '01/05/2026',
    );
    expect(document.body.textContent).toContain(expectedNote);

    const picker = fixture.debugElement.query(By.directive(DatePicker));
    expect(picker).not.toBeNull();
    expect(picker.componentInstance.showOnFocus).toBe(false);
  });

  it('leaves the date empty when today is before the season start', async () => {
    mockSeasonDetail.set({
      id: 'season-future',
      varietyId: 'var-1',
      startDate: '2026-07-01',
      status: 'Active',
    });

    fixture.componentRef.setInput('visible', true);
    await fixture.whenStable();

    component['onShow']();
    fixture.detectChanges();
    await fixture.whenStable();

    expect(component['value']().harvestDate).toBeNull();
    expect(component['dateValue']()).toBeNull();
  });

  it('shows the kg conversion note for TA and TAN only', async () => {
    fixture.componentRef.setInput('visible', true);
    await fixture.whenStable();

    component['onShow']();
    component['patchNumber']('enteredQuantity', 5);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(component['selectedUnitCode']()).toBe('KG');
    expect(component['showKgConversion']()).toBe(false);
    expect(document.body.textContent).not.toContain('= 5 kg');

    component['patch']('measurementUnitId', 'u-ta');
    fixture.detectChanges();
    await fixture.whenStable();

    expect(component['selectedUnitCode']()).toBe('TA');
    expect(component['showKgConversion']()).toBe(true);
    expect(document.body.textContent).toContain('= 500 kg');

    component['patch']('measurementUnitId', 'u-tan');
    fixture.detectChanges();
    await fixture.whenStable();

    expect(component['selectedUnitCode']()).toBe('TAN');
    expect(component['showKgConversion']()).toBe(true);
    expect(document.body.textContent).toContain('= 5.000 kg');
  });

  it('renders one input per active grade and the no-grades message with a link', async () => {
    mockGrades.set([
      makeGrade({ id: 'g-1', gradeName: 'Hạng Đặc Biệt', gradeOrder: 1 }),
      makeGrade({ id: 'g-2', gradeName: 'Hạng Tiêu Chuẩn', gradeOrder: 2 }),
    ]);

    fixture.componentRef.setInput('visible', true);
    await fixture.whenStable();

    component['onShow']();
    fixture.detectChanges();
    await fixture.whenStable();

    expect(component['lines']().length).toBe(2);
    expect(document.body.textContent).toContain('Hạng Đặc Biệt');
    expect(document.body.textContent).toContain('Hạng Tiêu Chuẩn');

    mockGrades.set([]);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(component['lines']().length).toBe(0);
    const noGradesMsg =
      viCatalog[
        'This variety has no harvest grades yet. You can still record the total; set up grades on the Harvest grades page.'
      ];
    expect(document.body.textContent).toContain(noGradesMsg);
    const link = document.body.querySelector('a[href="/harvest-supply/harvest-grades"]');
    expect(link).not.toBeNull();
  });

  it('shows the grade load warning with retry and disables saving while grades fail or load', async () => {
    mockGradesLoading.set(true);

    fixture.componentRef.setInput('visible', true);
    await fixture.whenStable();

    component['onShow']();
    fixture.detectChanges();
    await fixture.whenStable();

    expect(component['canSave']()).toBe(false);
    expect(document.body.querySelectorAll('p-skeleton').length).toBe(3);

    component['patchNumber']('enteredQuantity', 100);
    mockGradesLoading.set(false);
    mockGradesError.set({
      kind: 'unknown',
      status: 500,
      fieldErrors: {},
      gradeLineErrors: {},
      gradesErrors: [],
      balanceErrors: [],
      formErrors: [],
    });
    fixture.detectChanges();
    await fixture.whenStable();

    expect(component['canSave']()).toBe(false);
    expect(document.body.textContent).toContain(viCatalog["Couldn't load the grade list"]);

    mockGradesError.set(null);
    expect(component['canSave']()).toBe(true);
    mockGradesError.set({
      kind: 'unknown',
      status: 500,
      fieldErrors: {},
      gradeLineErrors: {},
      gradesErrors: [],
      balanceErrors: [],
      formErrors: [],
    });
    fixture.detectChanges();
    await fixture.whenStable();

    const retryBtn = document.body.querySelector('p-message[severity="warn"] button');
    expect(retryBtn).not.toBeNull();
    if (retryBtn instanceof HTMLElement) {
      retryBtn.click();
    }
    expect(fakeService.loadGrades).toHaveBeenCalled();
  });

  it('updates the balance box live and blocks saving when graded plus discarded exceeds the total', async () => {
    mockGrades.set([
      makeGrade({ id: 'g-1', gradeName: 'Hạng 1' }),
      makeGrade({ id: 'g-2', gradeName: 'Hạng 2' }),
    ]);

    fixture.componentRef.setInput('visible', true);
    await fixture.whenStable();

    component['onShow']();
    component['patchNumber']('enteredQuantity', 100);
    component['patchGrade']('g-1', 60);
    component['patchGrade']('g-2', 30);
    component['patchNumber']('estimatedDiscardedQuantityKg', 10);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(component['balance']().totalKg).toBe(100);
    expect(component['balance']().allocatedKg).toBe(100);
    expect(component['balance']().remainingKg).toBe(0);
    expect(component['balance']().exceeds).toBe(false);
    expect(component['canSave']()).toBe(true);

    component['patchGrade']('g-2', 40);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(component['balance']().allocatedKg).toBe(110);
    expect(component['balance']().remainingKg).toBe(-10);
    expect(component['balance']().exceeds).toBe(true);
    expect(component['canSave']()).toBe(false);

    const exceedMsg = viCatalog[
      'Graded and discarded quantities ({{allocated}} kg) exceed the total harvested quantity ({{total}} kg).'
    ]
      .replace('{{allocated}}', '110')
      .replace('{{total}}', '100');
    expect(document.body.textContent).toContain(exceedMsg);
  });

  it('shows a grade line error at once for a zero quantity', async () => {
    mockGrades.set([makeGrade({ id: 'g-1', gradeName: 'Hạng 1' })]);

    fixture.componentRef.setInput('visible', true);
    await fixture.whenStable();

    component['onShow']();
    component['patchGrade']('g-1', 0);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(component['lineError']('g-1')).toBe(
      HARVEST_RECORD_ERROR_MESSAGES['HarvestRecord.GradeQuantitiesQuantityKg.Required'],
    );
    expect(document.body.textContent).toContain(
      viCatalog['Quantity must be greater than 0; leave it blank if none.'],
    );
  });

  it('shows field errors only after submit or after editing the field', async () => {
    fixture.componentRef.setInput('visible', true);
    await fixture.whenStable();

    component['onShow']();
    fixture.detectChanges();
    await fixture.whenStable();

    expect(component['hasError']('enteredQuantity')).toBe(false);

    component['patchNumber']('enteredQuantity', null);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(component['hasError']('enteredQuantity')).toBe(true);

    component['patch']('harvestDate', null);
    component['submitted'].set(true);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(component['hasError']('harvestDate')).toBe(true);
  });

  it('submits the create request built from the effective value and closes with a toast', async () => {
    mockGrades.set([makeGrade({ id: 'g-1' })]);

    fixture.componentRef.setInput('visible', true);
    await fixture.whenStable();

    component['onShow']();
    component['patch']('harvestDate', '2026-06-20');
    component['patch']('measurementUnitId', 'u-kg');
    component['patchNumber']('enteredQuantity', 100);
    component['patchNumber']('estimatedDiscardedQuantityKg', 10);
    component['patchGrade']('g-1', 50);

    // Phantom grade quantity that should be filtered out by effectiveValue
    component['value'].update((v) => ({
      ...v,
      gradeQuantities: { ...v.gradeQuantities, 'g-phantom': 20 },
    }));

    fakeService.create.mockResolvedValue({
      ok: true,
      value: { id: 'record-new-id', hasPhiWarning: true, phiWarningDetails: null },
    });
    const emitSpy = vi.spyOn(component.saved, 'emit');

    await component['submit']();

    expect(fakeService.create).toHaveBeenCalledWith(
      expect.objectContaining({
        harvestDate: '2026-06-20',
        measurementUnitId: 'u-kg',
        enteredQuantity: 100,
        estimatedDiscardedQuantityKg: 10,
        gradeQuantities: { 'g-1': 50 },
      }),
      expect.any(Array),
    );
    expect(component.visible()).toBe(false);
    expect(emitSpy).toHaveBeenCalledWith('2026-06-20');
    expect(mockMessageService.add).toHaveBeenCalledWith(
      expect.objectContaining({
        severity: 'warn',
        sticky: true,
        summary: viCatalog['VietGAP pre-harvest interval warning'],
      }),
    );
    expect(mockMessageService.add).toHaveBeenCalledWith(
      expect.objectContaining({
        severity: 'success',
        summary: viCatalog['Harvest of {{date}} recorded'].replace('{{date}}', '20/06/2026'),
      }),
    );
  });

  it.each([
    {
      status: 'Violation',
      severity: 'error',
      label: 'PHI violation',
      details: null,
      safeHarvestDate: '2026-06-21',
      expectedDetail: '2026-06-21',
    },
    {
      status: 'Violation',
      severity: 'error',
      label: 'PHI violation',
      details: 'Recorded warning for the harvest on 2026-06-20.',
      safeHarvestDate: '2026-06-21',
      expectedDetail: 'Recorded warning for the harvest on 2026-06-20. · 2026-06-21',
    },
    {
      status: 'Violation',
      severity: 'error',
      label: 'PHI violation',
      details: 'The harvest was too early. The earliest safe harvest date was 2026-06-21.',
      safeHarvestDate: '2026-06-21',
      expectedDetail: 'The harvest was too early. The earliest safe harvest date was 2026-06-21.',
    },
    {
      status: 'Violation',
      severity: 'error',
      label: 'PHI violation',
      details: 'The harvest was too early.',
      safeHarvestDate: null,
      expectedDetail: 'The harvest was too early.',
    },
    {
      status: 'Violation',
      severity: 'error',
      label: 'PHI violation',
      details: null,
      safeHarvestDate: null,
      expectedDetail: undefined,
    },
    {
      status: 'InsufficientEvidence',
      severity: 'warn',
      label: 'Insufficient PHI evidence',
      details: null,
      safeHarvestDate: '2026-06-21',
      expectedDetail: '2026-06-21',
    },
    {
      status: 'Compliant',
      severity: 'success',
      label: 'PHI compliant',
      details: null,
      safeHarvestDate: '2026-06-21',
      expectedDetail: '2026-06-21',
    },
  ] as const)('shows PHI $status with detail $expectedDetail', async (test) => {
    fixture.componentRef.setInput('visible', true);
    await fixture.whenStable();

    component['onShow']();
    component['patch']('harvestDate', '2026-06-20');
    component['patch']('measurementUnitId', 'u-kg');
    component['patchNumber']('enteredQuantity', 100);

    const phiAssessment: PhiAssessmentDto = {
      status: test.status,
      applications: [],
      reasonCodes: [],
      harvestDate: '2026-06-20',
      earliestSafeHarvestDate: test.safeHarvestDate,
      permitsAcceptance: test.status === 'Compliant',
      permitsDelivery: test.status === 'Compliant',
    };
    fakeService.create.mockResolvedValue({
      ok: true,
      value: {
        id: 'record-new-id',
        hasPhiWarning: test.status === 'Violation',
        phiWarningDetails: test.details,
        phiAssessment,
      },
    });

    await component['submit']();

    expect(mockMessageService.add).toHaveBeenCalledWith(
      expect.objectContaining({
        severity: test.severity,
        summary: viCatalog[test.label],
        detail: test.expectedDetail,
        sticky: test.status === 'Violation',
      }),
    );
    expect(mockMessageService.add).toHaveBeenCalledTimes(2);
  });

  it('maps server field, grade line, grade block and balance errors into the dialog', async () => {
    mockGrades.set([makeGrade({ id: 'g-1' })]);

    fixture.componentRef.setInput('visible', true);
    await fixture.whenStable();

    component['onShow']();
    component['patch']('harvestDate', '2026-06-20');
    component['patch']('measurementUnitId', 'u-kg');
    component['patchNumber']('enteredQuantity', 100);

    const error: ParsedHarvestRecordError = {
      kind: 'validation',
      status: 400,
      fieldErrors: {
        enteredQuantity: [
          HARVEST_RECORD_ERROR_MESSAGES['HarvestRecord.EnteredQuantityExceedsAllowedRange'],
        ],
      },
      gradeLineErrors: {
        'g-1': [HARVEST_RECORD_ERROR_MESSAGES['HarvestRecord.GradeQuantitiesQuantityKg.Required']],
      },
      gradesErrors: [HARVEST_RECORD_ERROR_MESSAGES['HarvestRecord.GradeQuantities.TooMany']],
      balanceErrors: [HARVEST_RECORD_ERROR_MESSAGES['HarvestRecord.ExceedsTotalHarvested']],
      formErrors: ['Please check the highlighted fields.'],
    };

    fakeService.create.mockResolvedValue({ ok: false, error });

    await component['submit']();
    fixture.detectChanges();
    await fixture.whenStable();

    expect(component['serverFieldErrors']().enteredQuantity).toEqual([
      HARVEST_RECORD_ERROR_MESSAGES['HarvestRecord.EnteredQuantityExceedsAllowedRange'],
    ]);
    expect(component['serverLineErrors']()['g-1']).toEqual([
      HARVEST_RECORD_ERROR_MESSAGES['HarvestRecord.GradeQuantitiesQuantityKg.Required'],
    ]);
    expect(component['serverGradesErrors']()).toEqual([
      HARVEST_RECORD_ERROR_MESSAGES['HarvestRecord.GradeQuantities.TooMany'],
    ]);
    expect(component['serverBalanceErrors']()).toEqual([
      HARVEST_RECORD_ERROR_MESSAGES['HarvestRecord.ExceedsTotalHarvested'],
    ]);
    expect(component['formErrors']()).toEqual(['Please check the highlighted fields.']);
  });

  it('keeps the draft and shows a reloaded-grades message for gradesChanged', async () => {
    fixture.componentRef.setInput('visible', true);
    await fixture.whenStable();

    component['onShow']();
    component['patch']('harvestDate', '2026-06-20');
    component['patch']('measurementUnitId', 'u-kg');
    component['patchNumber']('enteredQuantity', 100);

    const error: ParsedHarvestRecordError = {
      kind: 'gradesChanged',
      status: 400,
      fieldErrors: {},
      gradeLineErrors: {},
      gradesErrors: [HARVEST_RECORD_ERROR_MESSAGES['HarvestRecord.GradeVarietyMismatch']],
      balanceErrors: [],
      formErrors: [],
    };

    fakeService.create.mockResolvedValue({ ok: false, error });

    await component['submit']();

    expect(component.visible()).toBe(true);
    expect(component['serverGradesErrors']()).toEqual([
      HARVEST_RECORD_ERROR_MESSAGES['HarvestRecord.GradeVarietyMismatch'],
    ]);
  });

  it('shows unit errors under the unit field for unitInactive and unitNotFound', async () => {
    fixture.componentRef.setInput('visible', true);
    await fixture.whenStable();

    component['onShow']();
    component['patch']('harvestDate', '2026-06-20');
    component['patch']('measurementUnitId', 'u-kg');
    component['patchNumber']('enteredQuantity', 100);

    const errorInactive: ParsedHarvestRecordError = {
      kind: 'unitInactive',
      status: 409,
      fieldErrors: {
        measurementUnitId: [HARVEST_RECORD_ERROR_MESSAGES['HarvestRecord.MeasurementUnitInactive']],
      },
      gradeLineErrors: {},
      gradesErrors: [],
      balanceErrors: [],
      formErrors: [],
    };

    fakeService.create.mockResolvedValue({ ok: false, error: errorInactive });
    await component['submit']();

    expect(component['fieldError']('measurementUnitId')).toBe(
      HARVEST_RECORD_ERROR_MESSAGES['HarvestRecord.MeasurementUnitInactive'],
    );
    expect(component.visible()).toBe(true);

    const errorNotFound: ParsedHarvestRecordError = {
      kind: 'unitNotFound',
      status: 404,
      fieldErrors: {
        measurementUnitId: [HARVEST_RECORD_ERROR_MESSAGES['Unit.NotFound']],
      },
      gradeLineErrors: {},
      gradesErrors: [],
      balanceErrors: [],
      formErrors: [],
    };

    fakeService.create.mockResolvedValue({ ok: false, error: errorNotFound });
    await component['submit']();

    expect(component['fieldError']('measurementUnitId')).toBe(
      HARVEST_RECORD_ERROR_MESSAGES['Unit.NotFound'],
    );
    expect(component.visible()).toBe(true);
  });

  it('closes and emits the kind for seasonClosed and seasonNotFound', async () => {
    fixture.componentRef.setInput('visible', true);
    await fixture.whenStable();

    component['onShow']();
    component['patch']('harvestDate', '2026-06-20');
    component['patch']('measurementUnitId', 'u-kg');
    component['patchNumber']('enteredQuantity', 100);

    const emitSpy = vi.spyOn(component.closedWithPageError, 'emit');

    const errorClosed: ParsedHarvestRecordError = {
      kind: 'seasonClosed',
      status: 409,
      fieldErrors: {},
      gradeLineErrors: {},
      gradesErrors: [],
      balanceErrors: [],
      formErrors: [],
    };

    fakeService.create.mockResolvedValue({ ok: false, error: errorClosed });
    await component['submit']();

    expect(component.visible()).toBe(false);
    expect(emitSpy).toHaveBeenCalledWith('seasonClosed');

    component.visible.set(true);
    const errorNotFound: ParsedHarvestRecordError = {
      kind: 'seasonNotFound',
      status: 404,
      fieldErrors: {},
      gradeLineErrors: {},
      gradesErrors: [],
      balanceErrors: [],
      formErrors: [],
    };

    fakeService.create.mockResolvedValue({ ok: false, error: errorNotFound });
    await component['submit']();

    expect(component.visible()).toBe(false);
    expect(emitSpy).toHaveBeenCalledWith('seasonNotFound');
  });

  it('shows one translated toast for a network error and keeps the draft', async () => {
    fixture.componentRef.setInput('visible', true);
    await fixture.whenStable();

    component['onShow']();
    component['patch']('harvestDate', '2026-06-20');
    component['patch']('measurementUnitId', 'u-kg');
    component['patchNumber']('enteredQuantity', 100);

    const error: ParsedHarvestRecordError = {
      kind: 'network',
      status: 0,
      traceId: 'TR-NET-777',
      fieldErrors: {},
      gradeLineErrors: {},
      gradesErrors: [],
      balanceErrors: [],
      formErrors: [],
    };

    fakeService.create.mockResolvedValue({ ok: false, error });
    await component['submit']();

    expect(component.visible()).toBe(true);
    expect(component['formErrors']()).toEqual([]);
    expect(mockMessageService.add).toHaveBeenCalledExactlyOnceWith({
      severity: 'error',
      summary: viCatalog["Couldn't record the harvest. Your draft is kept. Try again."],
    });
    expect(component['traceId']()).toBeNull();

    fixture.detectChanges();
    await fixture.whenStable();

    expect(component['value']()).toMatchObject({
      harvestDate: '2026-06-20',
      measurementUnitId: 'u-kg',
      enteredQuantity: 100,
    });
    expect(document.body.innerHTML).not.toContain('TR-NET-777');
  });

  it('ignores results from a previous opening', async () => {
    fixture.componentRef.setInput('visible', true);
    await fixture.whenStable();

    component['onShow']();
    component['patch']('harvestDate', '2026-06-20');
    component['patch']('measurementUnitId', 'u-kg');
    component['patchNumber']('enteredQuantity', 100);

    let resolvePromise!: (val: unknown) => void;
    fakeService.create.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolvePromise = resolve;
        }),
    );

    const submitTask = component['submit']();

    // Reopen dialog in another generation
    component['onShow']();

    resolvePromise({ ok: true, value: 'old-record' });
    await submitTask;

    expect(mockMessageService.add).not.toHaveBeenCalled();
  });

  it('opens in correct mode with the record figures and a read-only date', async () => {
    const rec = makeRecord();
    fixture.componentRef.setInput('record', rec);
    fixture.componentRef.setInput('visible', true);
    await fixture.whenStable();

    component['onShow']();
    fixture.detectChanges();
    await fixture.whenStable();

    expect(component['isCorrect']()).toBe(true);
    expect(component['baseRecord']()).toEqual(rec);
    expect(component['value']().harvestDate).toBe('2026-06-12');
    expect(component['value']().measurementUnitId).toBe('u-ta');
    expect(component['value']().enteredQuantity).toBe(9.8);
    expect(component['value']().gradeQuantities).toEqual({
      'g-1': 520,
      'g-9': 80,
    });
    expect(component['value']().correctionReason).toBe('');

    const expectedHeader = viCatalog['Correct harvest · {{date}}'].replace(
      '{{date}}',
      '12/06/2026',
    );
    expect(document.body.textContent).toContain(expectedHeader);

    const expectedDateNote = viCatalog[
      'Harvest date: {{date}} — it cannot be changed when correcting.'
    ].replace('{{date}}', '12/06/2026');
    expect(document.body.textContent).toContain(expectedDateNote);
  });

  it("lists the record's inactive unit with a no-longer-in-use label", async () => {
    mockUnitDtos.set([
      {
        id: 'u-kg',
        code: 'KG',
        name: 'Kilôgam',
        status: 'Active',
        description: null,
        rowVersion: 'AAAA',
      },
    ]);
    const rec = makeRecord();
    fixture.componentRef.setInput('record', rec);
    fixture.componentRef.setInput('visible', true);
    await fixture.whenStable();

    component['onShow']();
    fixture.detectChanges();
    await fixture.whenStable();

    const units = component['units']();
    expect(units).toHaveLength(2);
    const inactiveUnit = units.find((u) => u.id === 'u-ta');
    expect(inactiveUnit).toBeDefined();
    expect(inactiveUnit?.isInactive).toBe(true);

    const expectedInactiveLabel = viCatalog['(no longer in use)'];
    expect(document.body.textContent).toContain(expectedInactiveLabel);
  });

  it('shows active grades plus retired grades already on the record', async () => {
    mockGrades.set([
      makeGrade({ id: 'g-1', gradeName: 'Hạng 1', gradeOrder: 1, status: 'Active' }),
      makeGrade({ id: 'g-2', gradeName: 'Hạng 2', gradeOrder: 2, status: 'Active' }),
    ]);
    const rec = makeRecord();
    fixture.componentRef.setInput('record', rec);
    fixture.componentRef.setInput('visible', true);
    await fixture.whenStable();

    component['onShow']();
    fixture.detectChanges();
    await fixture.whenStable();

    const lines = component['lines']();
    expect(lines).toHaveLength(3);
    expect(lines.map((l) => l.harvestGradeId)).toEqual(['g-1', 'g-2', 'g-9']);
    expect(lines.find((l) => l.harvestGradeId === 'g-9')?.isRetired).toBe(true);

    expect(document.body.textContent).toContain('Hạng 1');
    expect(document.body.textContent).toContain('Hạng 2');
    expect(document.body.textContent).toContain('Hạng 9');
    expect(document.body.textContent).toContain(viCatalog['Retired']);
  });

  it('requires a reason with MSG-64 for closed seasons and a generic message otherwise', async () => {
    mockIsSeasonClosed.set(true);
    const rec = makeRecord();
    fixture.componentRef.setInput('record', rec);
    fixture.componentRef.setInput('visible', true);
    await fixture.whenStable();

    component['onShow']();
    fixture.detectChanges();
    await fixture.whenStable();

    component['patchNumber']('enteredQuantity', 10.0);

    expect(component['clientErrors']().fieldErrors['correctionReason']).toBe(HARVEST_RECORD_MSG64);
    expect(component['reasonLength']()).toBe(0);

    mockIsSeasonClosed.set(false);
    expect(component['clientErrors']().fieldErrors['correctionReason']).toBe(
      HARVEST_RECORD_ERROR_MESSAGES['HarvestRecord.CorrectionReason.Required'],
    );

    component['patchReason']('a'.repeat(501));
    expect(component['reasonLength']()).toBe(501);
    expect(component['clientErrors']().fieldErrors['correctionReason']).toBe(
      HARVEST_RECORD_ERROR_MESSAGES['HarvestRecord.CorrectionReason.TooLong'],
    );

    fixture.detectChanges();
    await fixture.whenStable();
    expect(document.body.textContent).toContain('501/500');
  });

  it('disables saving until a figure changes and shows the hint', async () => {
    const rec = makeRecord();
    fixture.componentRef.setInput('record', rec);
    fixture.componentRef.setInput('visible', true);
    await fixture.whenStable();

    component['onShow']();
    fixture.detectChanges();
    await fixture.whenStable();

    component['patchReason']('Valid correction reason');
    fixture.detectChanges();
    await fixture.whenStable();

    expect(component['unchanged']()).toBe(true);
    expect(component['canSave']()).toBe(false);
    expect(document.body.textContent).toContain(
      viCatalog['Change at least one figure to save a correction.'],
    );

    component['patchNumber']('enteredQuantity', 10.5);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(component['unchanged']()).toBe(false);
    expect(component['canSave']()).toBe(true);
  });

  it('submits the correction with the record row version and closes with a toast', async () => {
    const rec = makeRecord();
    fixture.componentRef.setInput('record', rec);
    fixture.componentRef.setInput('visible', true);
    await fixture.whenStable();

    component['onShow']();
    component['patchNumber']('enteredQuantity', 10.5);
    component['patchReason']('Cân lại tại kho');

    fakeService.correct.mockResolvedValue({ ok: true, value: undefined });

    let savedDate: string | undefined;
    component.saved.subscribe((d) => {
      savedDate = d;
    });

    await component['submit']();

    expect(fakeService.correct).toHaveBeenCalledWith(
      rec,
      expect.objectContaining({
        enteredQuantity: 10.5,
        correctionReason: 'Cân lại tại kho',
      }),
      component['lines'](),
    );

    const expectedToast = viCatalog['Harvest of {{date}} corrected'].replace(
      '{{date}}',
      '12/06/2026',
    );
    expect(mockMessageService.add).toHaveBeenCalledWith(
      expect.objectContaining({
        severity: 'success',
        summary: expectedToast,
      }),
    );
    expect(component.visible()).toBe(false);
    expect(savedDate).toBe('2026-06-12');
  });

  it('keeps the draft and shows current figures after a concurrency conflict', async () => {
    const rec = makeRecord();
    fixture.componentRef.setInput('record', rec);
    fixture.componentRef.setInput('visible', true);
    await fixture.whenStable();

    component['onShow']();
    component['patchNumber']('enteredQuantity', 12.0);
    component['patchReason']('Draft reason');

    const conflictError: ParsedHarvestRecordError = {
      kind: 'concurrency',
      status: 409,
      fieldErrors: {},
      gradeLineErrors: {},
      gradesErrors: [],
      balanceErrors: [],
      formErrors: [],
    };
    fakeService.correct.mockResolvedValue({ ok: false, error: conflictError });

    const freshRecord = makeRecord({
      enteredQuantity: 11.0,
      totalHarvestedQuantityKg: 1100,
      gradedQuantityKg: 600,
      rowVersion: 'NEW_ROW_VERSION',
    });
    fakeService.refreshRecord.mockResolvedValue({ ok: true, value: freshRecord });

    await component['submit']();
    fixture.detectChanges();
    await fixture.whenStable();

    expect(component['conflict']()).toBe(true);
    expect(component['baseRecord']()).toEqual(freshRecord);
    expect(component['value']().enteredQuantity).toBe(12.0);
    expect(component['value']().correctionReason).toBe('Draft reason');
    expect(component['formErrors']()).toEqual([]);

    expect(document.body.textContent).toContain(
      viCatalog[HARVEST_RECORD_ERROR_MESSAGES['Common.ConcurrencyConflict']],
    );
    expect(document.body.textContent).toContain('Số liệu hiện tại trên hệ thống:');

    fakeService.correct.mockResolvedValue({ ok: true, value: undefined });
    await component['submit']();

    expect(fakeService.correct).toHaveBeenLastCalledWith(
      freshRecord,
      expect.anything(),
      expect.anything(),
    );
  });

  it('closes and emits recordNotFound when the record is gone during a conflict refresh', async () => {
    const rec = makeRecord();
    fixture.componentRef.setInput('record', rec);
    fixture.componentRef.setInput('visible', true);
    await fixture.whenStable();

    component['onShow']();
    component['patchNumber']('enteredQuantity', 12.0);
    component['patchReason']('Lý do');

    const conflictError: ParsedHarvestRecordError = {
      kind: 'concurrency',
      status: 409,
      fieldErrors: {},
      gradeLineErrors: {},
      gradesErrors: [],
      balanceErrors: [],
      formErrors: [],
    };
    fakeService.correct.mockResolvedValue({ ok: false, error: conflictError });

    const notFoundError: ParsedHarvestRecordError = {
      kind: 'recordNotFound',
      status: 404,
      fieldErrors: {},
      gradeLineErrors: {},
      gradesErrors: [],
      balanceErrors: [],
      formErrors: [],
    };
    fakeService.refreshRecord.mockResolvedValue({ ok: false, error: notFoundError });

    let closedError: HarvestRecordErrorKind | undefined;
    component.closedWithPageError.subscribe((err) => {
      closedError = err;
    });

    await component['submit']();

    expect(component.visible()).toBe(false);
    expect(closedError).toBe('recordNotFound');
  });

  it('shows the latest correction reason for corrected records', async () => {
    const rec = makeRecord({ isCorrected: true, correctionReason: 'cân lại tại kho' });
    fixture.componentRef.setInput('record', rec);
    fixture.componentRef.setInput('visible', true);
    await fixture.whenStable();

    component['onShow']();
    fixture.detectChanges();
    await fixture.whenStable();

    const expectedText = viCatalog['Latest correction reason: {{reason}}'].replace(
      '{{reason}}',
      'cân lại tại kho',
    );
    expect(document.body.textContent).toContain(expectedText);
  });

  it('toasts the correction error once and keeps the correction draft on a network error', async () => {
    const rec = makeRecord();
    fixture.componentRef.setInput('record', rec);
    fixture.componentRef.setInput('visible', true);
    await fixture.whenStable();

    component['onShow']();
    component['patchNumber']('enteredQuantity', 12.0);
    component['patchReason']('Lý do');

    const networkError: ParsedHarvestRecordError = {
      kind: 'network',
      status: 0,
      traceId: 'trace-correction-network',
      fieldErrors: {},
      gradeLineErrors: {},
      gradesErrors: [],
      balanceErrors: [],
      formErrors: [],
    };
    fakeService.correct.mockResolvedValue({ ok: false, error: networkError });

    await component['submit']();
    await fixture.whenStable();

    const summary = viCatalog["Couldn't save the correction. Your draft is kept. Try again."];
    expect(mockMessageService.add).toHaveBeenCalledExactlyOnceWith({
      severity: 'error',
      summary,
    });
    expect(component['formErrors']()).toEqual([]);
    expect(document.body.textContent).not.toContain(summary);
    expect(document.body.textContent).not.toContain('trace-correction-network');
    expect(component.visible()).toBe(true);
    expect(component['value']().enteredQuantity).toBe(12.0);
    expect(component['value']().correctionReason).toBe('Lý do');
    expect(component['conflict']()).toBe(false);
    expect(fakeService.refreshRecord).not.toHaveBeenCalled();
  });
});
