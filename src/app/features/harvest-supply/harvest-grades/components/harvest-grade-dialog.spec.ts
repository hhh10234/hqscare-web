import { of } from 'rxjs';
import { LanguageService } from '@core/i18n/language.service';
import { registerLocaleData } from '@angular/common';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import localeVi from '@angular/common/locales/vi';
import { signal, WritableSignal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HarvestGradeResponse as HarvestGradeDto } from '@api/models/harvest-grade-response';
import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import { MessageService } from 'primeng/api';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  HarvestGradeErrorKind,
  HarvestGradeResult,
  ParsedHarvestGradeError,
} from '../models/harvest-grade.model';
import { HarvestGradeService } from '../services/harvest-grade.service';
import { HARVEST_GRADE_ERROR_MESSAGES } from '../utils/harvest-grade-error.util';
import { HarvestGradeDialog } from './harvest-grade-dialog';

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
    varietyId: 'variety-1',
    gradeName: 'Loại 1',
    gradeOrder: 1,
    description: null,
    status: 'Active',
    isUsed: false,
    rowVersion: 'AAAA',
    ...overrides,
  };
}

describe('HarvestGradeDialog', () => {
  let fixture: ComponentFixture<HarvestGradeDialog>;
  let component: HarvestGradeDialog;
  let translate: TranslateService;

  let mockSaving: WritableSignal<boolean>;
  let fakeService: {
    saving: WritableSignal<boolean>;
    create: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
  };

  let mockMessageService: {
    add: ReturnType<typeof vi.fn>;
  };

  beforeEach(async () => {
    mockSaving = signal<boolean>(false);
    fakeService = {
      saving: mockSaving,
      create: vi.fn(),
      update: vi.fn(),
    };

    mockMessageService = {
      add: vi.fn(),
    };

    await TestBed.configureTestingModule({
      imports: [HarvestGradeDialog],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTranslateService(),
        { provide: HarvestGradeService, useValue: fakeService },
        { provide: MessageService, useValue: mockMessageService },
        {
          provide: LanguageService,
          useValue: {
            waitForSettlement: () => of({ status: 'target-success', lang: 'en', requestId: 1 }),
          },
        },
      ],
    }).compileComponents();

    translate = TestBed.inject(TranslateService);
    translate.setTranslation('vi', viCatalog, true);
    translate.use('vi');

    fixture = TestBed.createComponent(HarvestGradeDialog);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  afterEach(() => {
    if (fixture.nativeElement.parentNode) {
      fixture.nativeElement.parentNode.removeChild(fixture.nativeElement);
    }
    vi.restoreAllMocks();
  });

  it('opens in create mode with the next grade order and an empty name', async () => {
    fixture.componentRef.setInput('visible', true);
    fixture.componentRef.setInput('grade', null);
    fixture.componentRef.setInput('grades', [
      makeGrade({ id: 'g-1', gradeOrder: 1 }),
      makeGrade({ id: 'g-2', gradeOrder: 3 }),
    ]);
    fixture.componentRef.setInput('varietyName', 'Ri6');
    await fixture.whenStable();

    component['onShow']();
    fixture.detectChanges();
    await fixture.whenStable();

    const raw = component['form'].getRawValue();
    expect(raw.gradeName).toBe('');
    expect(raw.gradeOrder).toBe(4);
    expect(raw.description).toBe('');

    expect(component['isEdit']()).toBe(false);
    expect(component['isRetired']()).toBe(false);

    expect(component['serverErrors']()).toEqual({});
    expect(component['formErrors']()).toEqual([]);
    expect(component['traceId']()).toBeNull();
    expect(component['submitted']()).toBe(false);

    const expectedHeader = viCatalog['Add grade · {{variety}}'].replace('{{variety}}', 'Ri6');
    expect(document.body.textContent).toContain(expectedHeader);
  });

  it('opens in edit mode with the grade values and a blank description for null', async () => {
    const grade = makeGrade({
      id: 'g-edit',
      gradeName: 'Loại Đặc Biệt',
      gradeOrder: 2,
      description: null,
      status: 'Active',
    });
    fixture.componentRef.setInput('visible', true);
    fixture.componentRef.setInput('grade', grade);
    fixture.componentRef.setInput('varietyName', 'Ri6');
    await fixture.whenStable();

    component['onShow']();
    fixture.detectChanges();
    await fixture.whenStable();

    const raw = component['form'].getRawValue();
    expect(raw.gradeName).toBe('Loại Đặc Biệt');
    expect(raw.gradeOrder).toBe(2);
    expect(raw.description).toBe('');

    expect(component['isEdit']()).toBe(true);
    expect(component['isRetired']()).toBe(false);

    const expectedHeader = viCatalog['Edit grade · {{variety}}'].replace('{{variety}}', 'Ri6');
    expect(document.body.textContent).toContain(expectedHeader);
  });

  it('shows the retired note only when editing a retired grade', async () => {
    fixture.componentRef.setInput('visible', true);
    fixture.componentRef.setInput('grade', makeGrade({ status: 'Active' }));
    await fixture.whenStable();
    component['onShow']();
    fixture.detectChanges();
    await fixture.whenStable();

    const retiredMsg = viCatalog['This grade is retired. Saving changes does not reactivate it.'];
    expect(component['isRetired']()).toBe(false);
    expect(document.body.textContent).not.toContain(retiredMsg);

    fixture.componentRef.setInput('grade', makeGrade({ status: 'Retired' }));
    await fixture.whenStable();
    component['onShow']();
    fixture.detectChanges();
    await fixture.whenStable();

    expect(component['isRetired']()).toBe(true);
    expect(document.body.textContent).toContain(retiredMsg);
  });

  it('disables Save until the form is valid and, when editing, changed', async () => {
    fixture.componentRef.setInput('visible', true);
    fixture.componentRef.setInput('grade', null);
    fixture.componentRef.setInput('grades', []);
    await fixture.whenStable();
    component['onShow']();
    fixture.detectChanges();
    await fixture.whenStable();

    // Create mode: empty name -> disabled
    expect(component['canSave']()).toBe(false);

    // Enter name -> enabled
    component['form'].patchValue({ gradeName: 'Loại 1' });
    fixture.detectChanges();
    await fixture.whenStable();
    expect(component['canSave']()).toBe(true);

    // Saving true -> disabled
    mockSaving.set(true);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(component['canSave']()).toBe(false);
    mockSaving.set(false);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(component['canSave']()).toBe(true);

    // Switch to edit mode
    const g = makeGrade({ gradeName: 'Loại 1', gradeOrder: 1, description: 'cũ' });
    fixture.componentRef.setInput('grade', g);
    await fixture.whenStable();
    component['onShow']();
    fixture.detectChanges();
    await fixture.whenStable();

    // Unchanged -> disabled
    expect(component['canSave']()).toBe(false);

    // Change order -> enabled
    component['form'].patchValue({ gradeOrder: 2 });
    fixture.detectChanges();
    await fixture.whenStable();
    expect(component['canSave']()).toBe(true);

    // Change back to 1 -> disabled
    component['form'].patchValue({ gradeOrder: 1 });
    fixture.detectChanges();
    await fixture.whenStable();
    expect(component['canSave']()).toBe(false);
  });

  it('shows client errors only after touch or submit', async () => {
    const retired = makeGrade({ id: 'g-ret', gradeName: 'Loại Cũ', status: 'Retired' });
    fixture.componentRef.setInput('visible', true);
    fixture.componentRef.setInput('grade', null);
    fixture.componentRef.setInput('grades', [retired]);
    await fixture.whenStable();
    component['onShow']();
    await fixture.whenStable();

    component['form'].patchValue({ gradeName: '  loại cũ  ' });
    await fixture.whenStable();

    expect(component['getFieldError']('gradeName')).toBeNull();

    component['form'].controls.gradeName.markAsTouched();
    await fixture.whenStable();

    const err = component['getFieldError']('gradeName');
    expect(err).toBe(HARVEST_GRADE_ERROR_MESSAGES['HarvestGrade.DuplicateName']);
    if (err) {
      expect(translate.instant(err)).toBe(
        viCatalog['This grade name already exists for the variety (including retired grades).'],
      );
    }
  });

  it('counts name and description length after trimming', async () => {
    fixture.componentRef.setInput('visible', true);
    await fixture.whenStable();
    component['onShow']();
    await fixture.whenStable();

    component['form'].patchValue({
      gradeName: '  Loại 1   ',
      description: '   Mô tả chi tiết quả   ',
    });
    await fixture.whenStable();

    expect(component['nameLength']()).toBe('Loại 1'.length);
    expect(component['descriptionLength']()).toBe('Mô tả chi tiết quả'.length);
  });

  it('creates with the normalized form values then toasts, closes and emits saved', async () => {
    fixture.componentRef.setInput('visible', true);
    fixture.componentRef.setInput('grade', null);
    await fixture.whenStable();
    component['onShow']();
    await fixture.whenStable();

    component['form'].patchValue({
      gradeName: '  Loại 4 ',
      gradeOrder: 4,
      description: '',
    });

    fakeService.create.mockResolvedValue({ ok: true, value: 'grade-new-id' });

    const savedSpy = vi.fn();
    component.saved.subscribe(savedSpy);

    await component['submit']();
    await fixture.whenStable();

    expect(fakeService.create).toHaveBeenCalledWith({
      gradeName: '  Loại 4 ',
      gradeOrder: 4,
      description: '',
    });
    expect(mockMessageService.add).toHaveBeenCalledWith({
      severity: 'success',
      summary: viCatalog['Grade {{name}} added'].replace('{{name}}', 'Loại 4'),
    });
    expect(component.visible()).toBe(false);
    expect(savedSpy).toHaveBeenCalledWith('Loại 4');
  });

  it('updates the edited grade with the form values', async () => {
    const existing = makeGrade({
      id: 'g-edit-1',
      gradeName: 'Loại 2',
      gradeOrder: 2,
      description: 'Mô tả cũ',
    });
    fixture.componentRef.setInput('visible', true);
    fixture.componentRef.setInput('grade', existing);
    await fixture.whenStable();
    component['onShow']();
    await fixture.whenStable();

    component['form'].patchValue({
      gradeName: '  Loại 2 Mới ',
      gradeOrder: 5,
      description: '  Mô tả mới  ',
    });

    fakeService.update.mockResolvedValue({ ok: true, value: undefined });

    const savedSpy = vi.fn();
    component.saved.subscribe(savedSpy);

    await component['submit']();
    await fixture.whenStable();

    expect(fakeService.update).toHaveBeenCalledWith(existing, {
      gradeName: '  Loại 2 Mới ',
      gradeOrder: 5,
      description: '  Mô tả mới  ',
    });
    expect(mockMessageService.add).toHaveBeenCalledWith({
      severity: 'success',
      summary: viCatalog['Grade {{name}} updated'].replace('{{name}}', 'Loại 2 Mới'),
    });
    expect(component.visible()).toBe(false);
    expect(savedSpy).toHaveBeenCalledWith('Loại 2 Mới');
  });

  it('maps server validation errors to fields and the banner', async () => {
    fixture.componentRef.setInput('visible', true);
    fixture.componentRef.setInput('grade', null);
    await fixture.whenStable();
    component['onShow']();
    await fixture.whenStable();

    component['form'].patchValue({
      gradeName: 'Loại 1',
      gradeOrder: 1,
      description: '',
    });

    const error: ParsedHarvestGradeError = {
      kind: 'validation',
      status: 400,
      fieldErrors: {
        gradeName: ['Grade name must not exceed 50 characters.'],
        gradeOrder: ['Grade order must be a whole number from 1 to 1000.'],
      },
      formErrors: ['Please check the highlighted fields.'],
    };
    fakeService.create.mockResolvedValue({ ok: false, error });

    await component['submit']();
    await fixture.whenStable();

    expect(component['getFieldError']('gradeName')).toBe(
      'Grade name must not exceed 50 characters.',
    );
    expect(component['getFieldError']('gradeOrder')).toBe(
      'Grade order must be a whole number from 1 to 1000.',
    );
    expect(component['formErrors']()).toEqual(['Please check the highlighted fields.']);
  });

  it('keeps the dialog open with a name error on DuplicateName', async () => {
    fixture.componentRef.setInput('visible', true);
    fixture.componentRef.setInput('grade', null);
    await fixture.whenStable();
    component['onShow']();
    await fixture.whenStable();

    component['form'].patchValue({
      gradeName: 'Loại 1',
      gradeOrder: 1,
      description: 'nháp giữ nguyên',
    });

    const error: ParsedHarvestGradeError = {
      kind: 'duplicateName',
      status: 409,
      fieldErrors: {
        gradeName: ['This grade name already exists for the variety (including retired grades).'],
      },
      formErrors: [],
    };
    fakeService.create.mockResolvedValue({ ok: false, error });

    await component['submit']();
    await fixture.whenStable();

    expect(component.visible()).toBe(true);
    expect(component['getFieldError']('gradeName')).toBe(
      'This grade name already exists for the variety (including retired grades).',
    );
    expect(component['formErrors']()).toEqual(['Please check the highlighted fields.']);
    expect(component['form'].getRawValue().description).toBe('nháp giữ nguyên');
  });

  it('closes and emits the kind for page-level errors', async () => {
    const pageKinds: HarvestGradeErrorKind[] = [
      'limitExceeded',
      'varietyInactive',
      'varietyNotFound',
      'gradeNotFound',
      'concurrency',
      'alreadyRetired',
      'cannotDeleteReferenced',
      'orchardNotFound',
    ];

    for (const kind of pageKinds) {
      fixture.componentRef.setInput('visible', true);
      await fixture.whenStable();
      component['onShow']();
      await fixture.whenStable();

      component['form'].patchValue({ gradeName: 'Loại Test', gradeOrder: 1, description: '' });

      const error: ParsedHarvestGradeError = {
        kind,
        status: 409,
        fieldErrors: {},
        formErrors: [],
      };
      fakeService.create.mockResolvedValue({ ok: false, error });

      const closedSpy = vi.fn();
      component.closedWithPageError.subscribe(closedSpy);

      await component['submit']();
      await fixture.whenStable();

      expect(component.visible(), `Expected dialog to close for kind: ${kind}`).toBe(false);
      expect(closedSpy, `Expected closedWithPageError to emit kind: ${kind}`).toHaveBeenCalledWith(
        kind,
      );
    }
  });

  it('shows one translated toast for a network error and keeps the draft', async () => {
    fixture.componentRef.setInput('visible', true);
    await fixture.whenStable();
    component['onShow']();
    await fixture.whenStable();

    component['form'].patchValue({
      gradeName: 'Loại Nháp',
      gradeOrder: 3,
      description: 'bản nháp quan trọng',
    });

    const error: ParsedHarvestGradeError = {
      kind: 'network',
      status: 0,
      traceId: 'trace-12345',
      fieldErrors: {},
      formErrors: ["Couldn't save the grade. Your draft is kept. Try again."],
    };
    fakeService.create.mockResolvedValue({ ok: false, error });

    await component['submit']();
    await fixture.whenStable();

    expect(component.visible()).toBe(true);
    expect(component['formErrors']()).toEqual([]);
    expect(mockMessageService.add).toHaveBeenCalledExactlyOnceWith({
      severity: 'error',
      summary: TestBed.inject(TranslateService).instant(
        "Couldn't save the grade. Your draft is kept. Try again.",
      ),
    });
    expect(component['traceId']()).toBeNull();
    expect(document.body.innerHTML).not.toContain('trace-12345');
    expect(component['form'].getRawValue().gradeName).toBe('Loại Nháp');
    expect(component['form'].getRawValue().description).toBe('bản nháp quan trọng');
  });

  it('ignores a late result after the dialog was reopened', async () => {
    fixture.componentRef.setInput('visible', true);
    await fixture.whenStable();
    component['onShow']();
    await fixture.whenStable();

    component['form'].patchValue({ gradeName: 'Loại 1', gradeOrder: 1, description: '' });

    let resolveCreate = (_value: HarvestGradeResult<string>): void => {
      void _value;
    };
    const pendingPromise = new Promise<HarvestGradeResult<string>>((resolve) => {
      resolveCreate = resolve;
    });
    fakeService.create.mockReturnValue(pendingPromise);

    const savedSpy = vi.fn();
    component.saved.subscribe(savedSpy);

    const submitPromise = component['submit']();

    // Reopen dialog before response arrives
    component['onShow']();

    // Resolve late result
    resolveCreate({ ok: true, value: 'new-id' });
    await submitPromise;
    await fixture.whenStable();

    expect(mockMessageService.add).not.toHaveBeenCalled();
    expect(savedSpy).not.toHaveBeenCalled();
  });

  it('Cancel closes without calling the service', async () => {
    fixture.componentRef.setInput('visible', true);
    await fixture.whenStable();
    component['onShow']();
    await fixture.whenStable();

    component['cancel']();
    expect(component.visible()).toBe(false);
    expect(fakeService.create).not.toHaveBeenCalled();
    expect(fakeService.update).not.toHaveBeenCalled();
  });

  it('every new UI key has a Vietnamese translation', () => {
    const keys = [
      'Add grade · {{variety}}',
      'Edit grade · {{variety}}',
      'This grade is retired. Saving changes does not reactivate it.',
      'e.g. Grade 1',
      'Smaller numbers are shown first; duplicates are allowed. 1–1000.',
      'Grading criteria (weight, skin colour…)',
      "Couldn't save the grade. Your draft is kept. Try again.",
      'Grade {{name}} added',
      'Grade {{name}} updated',
    ];

    for (const key of keys) {
      expect(viCatalog[key], `Missing translation for key: "${key}"`).toBeDefined();
      expect(viCatalog[key].length).toBeGreaterThan(0);
    }
  });
  it('resets the form as soon as it becomes visible without waiting for onShow', async () => {
    fixture.componentRef.setInput('grades', [
      makeGrade({ id: 'g1', gradeName: 'Loại 1', gradeOrder: 3 }),
    ]);
    component['form'].patchValue({ gradeName: 'stale', gradeOrder: 9, description: 'x' });
    component['submitted'].set(true);

    fixture.componentRef.setInput('visible', true);
    TestBed.tick();
    await fixture.whenStable();

    expect(component['form'].getRawValue()).toEqual({
      gradeName: '',
      gradeOrder: 4,
      description: '',
    });
    expect(component['submitted']()).toBe(false);
  });

  it('does not flag the saved name as a duplicate when the list reloads before closing', async () => {
    fixture.componentRef.setInput('grades', [makeGrade({ id: 'g1', gradeName: 'Loại 1' })]);
    fixture.componentRef.setInput('visible', true);
    TestBed.tick();
    await fixture.whenStable();
    component['form'].patchValue({ gradeName: 'Loại 2', gradeOrder: 2, description: '' });
    component['submitted'].set(true);

    fixture.componentRef.setInput('grades', [
      makeGrade({ id: 'g1', gradeName: 'Loại 1' }),
      makeGrade({ id: 'g2', gradeName: 'Loại 2', gradeOrder: 2 }),
    ]);
    TestBed.tick();
    await fixture.whenStable();

    expect(component['getFieldError']('gradeName')).toBeNull();
  });
});
