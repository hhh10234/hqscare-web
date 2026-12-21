import { of } from 'rxjs';
import { LanguageService } from '@core/i18n/language.service';
import { registerLocaleData } from '@angular/common';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import localeVi from '@angular/common/locales/vi';
import { signal, WritableSignal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { TaskLaborCostResponse as TaskLaborCostDto } from '@api/models/task-labor-cost-response';
import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import { MessageService } from 'primeng/api';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LaborCostResult, ParsedLaborCostError } from '@core/labor-costs/models/labor-cost.model';
import { LaborCostService } from '../services/labor-cost.service';
import { LABOR_COST_ERROR_MESSAGES } from '../utils/labor-cost-error.util';
import { LaborCostDialog } from './labor-cost-dialog';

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
 * Creates a valid TaskLaborCostDto fixture with customizable field overrides.
 *
 * @param overrides - Partial fields to override defaults.
 * @returns {TaskLaborCostDto} Complete care task labor cost DTO.
 */
function makeLaborCost(overrides: Partial<TaskLaborCostDto> = {}): TaskLaborCostDto {
  return {
    taskId: 'task-001',
    taskType: 'RoutineCare',
    status: 'Completed',
    executionMethod: 'Worker',
    executionDate: '2026-11-12',
    startedAt: '2026-11-12T07:30:00Z',
    completedAt: '2026-11-12T11:00:00Z',
    verifiedAt: null,
    totalLaborCost: null,
    laborCostNote: null,
    rowVersion: 'rv-1',
    workers: [
      {
        workerId: 'worker-1',
        name: 'Nguyễn Văn A',
        joinedAt: '2026-11-12T07:30:00Z',
        completedAt: '2026-11-12T11:00:00Z',
      },
      {
        workerId: 'worker-2',
        name: 'Trần Thị B',
        joinedAt: '2026-11-12T08:00:00Z',
        completedAt: null,
      },
    ],
    ...overrides,
  };
}

describe('LaborCostDialog', () => {
  let fixture: ComponentFixture<LaborCostDialog>;
  let component: LaborCostDialog;
  let translate: TranslateService;

  let mockSaving: WritableSignal<boolean>;
  let fakeService: {
    saving: WritableSignal<boolean>;
    getLaborCost: ReturnType<typeof vi.fn>;
    recordLaborCost: ReturnType<typeof vi.fn>;
  };

  let mockMessageService: {
    add: ReturnType<typeof vi.fn>;
  };

  /**
   * Helper to open the dialog and trigger initial data loading exactly once.
   */
  async function openDialog(): Promise<void> {
    fixture.componentRef.setInput('visible', false);
    await fixture.whenStable();
    fixture.componentRef.setInput('visible', true);
    await Promise.resolve();
    await fixture.whenStable();
  }

  /**
   * Finds the dialog save button by its translated label in either recording mode.
   * @returns {HTMLButtonElement | undefined} The save button while the dialog is open.
   */
  function saveButton(): HTMLButtonElement | undefined {
    return Array.from(
      document.body.querySelectorAll<HTMLButtonElement>('.p-dialog-footer button'),
    ).find((button) => button.textContent?.trim() === viCatalog['Save labor cost']);
  }

  /**
   * Submits from the button when enabled, or exercises the validation guard directly.
   * @returns {Promise<void>} Completion of the manual submission path, if used.
   */
  async function triggerSubmit(): Promise<void> {
    const saveBtn = saveButton();
    if (saveBtn && !saveBtn.disabled) {
      saveBtn.click();
    } else {
      await component['submit']();
    }
  }

  beforeEach(async () => {
    mockSaving = signal<boolean>(false);
    fakeService = {
      saving: mockSaving,
      getLaborCost: vi.fn().mockResolvedValue({ ok: true, value: makeLaborCost() }),
      recordLaborCost: vi.fn().mockResolvedValue({ ok: true, value: undefined }),
    };

    mockMessageService = {
      add: vi.fn(),
    };

    await TestBed.configureTestingModule({
      imports: [LaborCostDialog],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTranslateService(),
        { provide: LaborCostService, useValue: fakeService },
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

    fixture = TestBed.createComponent(LaborCostDialog);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('taskId', 'task-001');
    await fixture.whenStable();
  });

  afterEach(() => {
    const dialogMasks = document.body.querySelectorAll('.p-dialog-mask, .p-dialog');
    dialogMasks.forEach((el) => el.remove());
    if (fixture.nativeElement.parentNode) {
      fixture.nativeElement.parentNode.removeChild(fixture.nativeElement);
    }
    vi.restoreAllMocks();
  });

  it('loads the labor cost on show and shows a skeleton while loading', async () => {
    let resolveLoad!: (value: LaborCostResult<TaskLaborCostDto>) => void;
    fakeService.getLaborCost.mockImplementation(
      () =>
        new Promise<LaborCostResult<TaskLaborCostDto>>((resolve) => {
          resolveLoad = resolve;
        }),
    );

    fixture.componentRef.setInput('visible', true);
    await Promise.resolve();
    await fixture.whenStable();

    expect(component['loadingDetail']()).toBe(true);
    const skeletons = document.body.querySelectorAll('p-skeleton');
    expect(skeletons.length).toBe(4);

    resolveLoad({ ok: true, value: makeLaborCost() });
    await Promise.resolve();
    await fixture.whenStable();

    expect(component['loadingDetail']()).toBe(false);
    const skeletonsAfter = document.body.querySelectorAll('p-skeleton');
    expect(skeletonsAfter.length).toBe(0);
    expect(component['current']()).not.toBeNull();
  });

  it('shows task info, the work period and the workers of a hired task', async () => {
    const sample = makeLaborCost({
      taskType: 'RoutineCare',
      status: 'Completed',
      executionDate: '2026-11-12',
      startedAt: '2026-11-12T07:30:00Z',
      completedAt: '2026-11-12T11:00:00Z',
      executionMethod: 'Worker',
      workers: [
        {
          workerId: 'worker-1',
          name: 'Nguyễn Văn A',
          joinedAt: '2026-11-12T07:30:00Z',
          completedAt: '2026-11-12T11:00:00Z',
        },
        {
          workerId: 'worker-2',
          name: 'Trần Thị B',
          joinedAt: '2026-11-12T08:00:00Z',
          completedAt: null,
        },
      ],
    });
    fakeService.getLaborCost.mockResolvedValue({ ok: true, value: sample });

    await openDialog();

    const text = document.body.textContent ?? '';
    expect(text).toContain('Nguyễn Văn A');
    expect(text).toContain('Trần Thị B');
    expect(text).toContain('NHÂN CÔNG (2)');
    expect(text).toContain('12/11/2026');
    expect(text).toContain('→');
    expect(text).not.toContain('Chủ vườn tự làm.');
  });

  it('shows that the owner did the task for a personal task', async () => {
    const sample = makeLaborCost({
      executionMethod: 'Personal',
      workers: [],
    });
    fakeService.getLaborCost.mockResolvedValue({ ok: true, value: sample });

    await openDialog();

    const text = document.body.textContent ?? '';
    expect(text).toContain('Chủ vườn tự làm.');
    const workersList = document.body.querySelector('ul');
    expect(workersList).toBeNull();
  });

  it('first recording has no correction reason and sends 0', async () => {
    const sample = makeLaborCost({ totalLaborCost: null, laborCostNote: null });
    fakeService.getLaborCost.mockResolvedValue({ ok: true, value: sample });
    fakeService.recordLaborCost.mockResolvedValue({ ok: true, value: undefined });

    await openDialog();

    expect(component['correction']()).toBe(false);
    expect(saveButton()?.type).toBe('button');
    expect(saveButton()?.querySelectorAll('.pi')).toHaveLength(1);
    expect(saveButton()?.querySelector('.pi-plus')).toBeInstanceOf(HTMLElement);
    const reasonEl = document.body.querySelector('#correctionReason');
    expect(reasonEl).toBeNull();

    component['form'].patchValue({
      totalLaborCost: 0,
      laborCostNote: '',
      correctionReason: '',
    });
    await triggerSubmit();
    await Promise.resolve();
    await fixture.whenStable();

    expect(fakeService.recordLaborCost).toHaveBeenCalledWith(
      'task-001',
      { totalLaborCost: 0, laborCostNote: '', correctionReason: '' },
      sample,
    );
  });

  it('blocks saving without an amount and with 3 decimals', async () => {
    fakeService.getLaborCost.mockResolvedValue({ ok: true, value: makeLaborCost() });
    await openDialog();

    component['form'].patchValue({ totalLaborCost: null });
    await triggerSubmit();
    await Promise.resolve();
    await fixture.whenStable();

    expect(component['formErrors']()).toEqual(['Please check the highlighted fields.']);
    expect(component['getFieldError']('totalLaborCost')).toBe('Total labor cost is required.');
    expect(fakeService.recordLaborCost).not.toHaveBeenCalled();

    component['form'].patchValue({ totalLaborCost: 100.123 });
    await triggerSubmit();
    await Promise.resolve();
    await fixture.whenStable();

    expect(component['form'].controls.totalLaborCost.hasError('invalidLaborCost')).toBe(true);
    expect(component['getFieldError']('totalLaborCost')).toBe(
      'Total labor cost must be 0 or more with at most 2 decimal places.',
    );
    expect(fakeService.recordLaborCost).not.toHaveBeenCalled();
  });

  it('correction shows the info banner, requires a reason and blocks an unchanged form', async () => {
    const sample = makeLaborCost({
      totalLaborCost: 500000,
      laborCostNote: 'ghi chú cũ',
    });
    fakeService.getLaborCost.mockResolvedValue({ ok: true, value: sample });

    await openDialog();

    expect(component['correction']()).toBe(true);
    expect(saveButton()?.disabled).toBe(true);
    expect(saveButton()?.querySelectorAll('.pi')).toHaveLength(1);
    expect(saveButton()?.querySelector('.pi-check')).toBeInstanceOf(HTMLElement);
    const infoBanner = document.body.querySelector('p-message[severity="info"]');
    expect(infoBanner).not.toBeNull();
    expect(infoBanner?.textContent).toContain('500.000');

    expect(component['unchanged']()).toBe(true);
    expect(component['canSave']()).toBe(false);
    expect(document.body.textContent).toContain('Số tiền và ghi chú chưa thay đổi.');

    component['form'].patchValue({ totalLaborCost: 600000, correctionReason: '' });
    expect(component['unchanged']()).toBe(false);
    expect(component['canSave']()).toBe(true);

    await triggerSubmit();
    await Promise.resolve();
    await fixture.whenStable();

    expect(component['form'].controls.correctionReason.hasError('required')).toBe(true);
    expect(component['getFieldError']('correctionReason')).toBe(
      'Enter a reason for changing the recorded cost.',
    );
    expect(fakeService.recordLaborCost).not.toHaveBeenCalled();
  });

  it('correction sends the reason when only the note changes', async () => {
    const sample = makeLaborCost({
      totalLaborCost: 500000,
      laborCostNote: 'ghi chú cũ',
    });
    fakeService.getLaborCost.mockResolvedValue({ ok: true, value: sample });
    fakeService.recordLaborCost.mockResolvedValue({ ok: true, value: undefined });

    await openDialog();

    component['form'].patchValue({
      totalLaborCost: 500000,
      laborCostNote: 'ghi chú mới',
      correctionReason: 'Cập nhật lại chi tiết ghi chú',
    });
    expect(component['unchanged']()).toBe(false);

    await triggerSubmit();
    await Promise.resolve();
    await fixture.whenStable();

    expect(fakeService.recordLaborCost).toHaveBeenCalledWith(
      'task-001',
      {
        totalLaborCost: 500000,
        laborCostNote: 'ghi chú mới',
        correctionReason: 'Cập nhật lại chi tiết ghi chú',
      },
      sample,
    );
  });

  it('toasts, closes and emits saved on success', async () => {
    const sample = makeLaborCost();
    fakeService.getLaborCost.mockResolvedValue({ ok: true, value: sample });
    fakeService.recordLaborCost.mockResolvedValue({ ok: true, value: undefined });

    await openDialog();

    const savedSpy = vi.fn();
    component.saved.subscribe(savedSpy);

    component['form'].patchValue({ totalLaborCost: 200000 });
    await triggerSubmit();
    await Promise.resolve();
    await fixture.whenStable();

    expect(mockMessageService.add).toHaveBeenCalledWith(
      expect.objectContaining({
        severity: 'success',
        summary: 'Đã lưu chi phí nhân công',
        detail: 'Chi phí nhân công của công việc đã được cập nhật.',
      }),
    );
    expect(component.visible()).toBe(false);
    expect(savedSpy).toHaveBeenCalledTimes(1);
  });

  it('shows server field errors under the matching controls', async () => {
    const sample = makeLaborCost({ totalLaborCost: 100000 });
    fakeService.getLaborCost.mockResolvedValue({ ok: true, value: sample });

    const valError: ParsedLaborCostError = {
      kind: 'validation',
      status: 400,
      fieldErrors: {
        totalLaborCost: ['Total labor cost is required.'],
        laborCostNote: ['Note must not exceed 500 characters.'],
        correctionReason: ['The reason must not exceed 500 characters.'],
      },
      formErrors: ['Please check the highlighted fields.'],
    };
    fakeService.recordLaborCost.mockResolvedValue({ ok: false, error: valError });

    await openDialog();

    component['form'].patchValue({
      totalLaborCost: 200000,
      laborCostNote: 'note',
      correctionReason: 'reason',
    });
    await triggerSubmit();
    await Promise.resolve();
    await fixture.whenStable();

    expect(component['getFieldError']('totalLaborCost')).toBe('Total labor cost is required.');
    expect(component['getFieldError']('laborCostNote')).toBe(
      'Note must not exceed 500 characters.',
    );
    expect(component['getFieldError']('correctionReason')).toBe(
      'The reason must not exceed 500 characters.',
    );
    expect(component['formErrors']()).toEqual(['Please check the highlighted fields.']);
    expect(component['bannerSeverity']()).toBe('error');
  });

  it('shows the unchanged banner from the server as a warning', async () => {
    const sample = makeLaborCost({ totalLaborCost: 100000 });
    fakeService.getLaborCost.mockResolvedValue({ ok: true, value: sample });

    const unchangedError: ParsedLaborCostError = {
      kind: 'unchanged',
      status: 400,
      fieldErrors: {},
      formErrors: ['The amount and note have not changed.'],
    };
    fakeService.recordLaborCost.mockResolvedValue({ ok: false, error: unchangedError });

    await openDialog();

    component['form'].patchValue({
      totalLaborCost: 120000,
      correctionReason: 'reason',
    });
    await triggerSubmit();
    await Promise.resolve();
    await fixture.whenStable();

    expect(component['formErrors']()).toEqual([]);
    expect(mockMessageService.add).toHaveBeenCalledWith(
      expect.objectContaining({
        severity: 'warn',
        summary: TestBed.inject(TranslateService).instant('The amount and note have not changed.'),
      }),
    );
  });

  it('keeps the draft and reloads on conflict, enabling the reason when a cost now exists', async () => {
    const initial = makeLaborCost({ totalLaborCost: null, rowVersion: 'rv-1' });
    const updated = makeLaborCost({ totalLaborCost: 150000, rowVersion: 'rv-2' });
    fakeService.getLaborCost
      .mockResolvedValueOnce({ ok: true, value: initial })
      .mockResolvedValueOnce({ ok: true, value: updated });

    await openDialog();

    expect(component['correction']()).toBe(false);

    component['form'].patchValue({
      totalLaborCost: 250000,
      laborCostNote: 'nháp của tôi',
    });

    const conflictError: ParsedLaborCostError = {
      kind: 'conflict',
      status: 409,
      fieldErrors: {},
      formErrors: ['The labor cost was just changed. Check the latest figures, then save again.'],
    };
    fakeService.recordLaborCost.mockResolvedValue({ ok: false, error: conflictError });

    await triggerSubmit();
    await Promise.resolve();
    await fixture.whenStable();

    expect(component['form'].getRawValue().totalLaborCost).toBe(250000);
    expect(component['form'].getRawValue().laborCostNote).toBe('nháp của tôi');

    expect(component['current']()?.totalLaborCost).toBe(150000);
    expect(component['current']()?.rowVersion).toBe('rv-2');

    expect(component['correction']()).toBe(true);
    expect(component['form'].controls.correctionReason.hasError('required')).toBe(true);

    expect(component['formErrors']()).toEqual([]);
    expect(mockMessageService.add).toHaveBeenCalledExactlyOnceWith({
      severity: 'error',
      summary:
        viCatalog['The labor cost was just changed. Check the latest figures, then save again.'],
    });
  });

  it('locks the form and reloads on LaborCostNotAllowed', async () => {
    const initial = makeLaborCost();
    const reloaded = makeLaborCost({ status: 'Scheduled' });
    fakeService.getLaborCost
      .mockResolvedValueOnce({ ok: true, value: initial })
      .mockResolvedValueOnce({ ok: true, value: reloaded });

    await openDialog();

    component['form'].patchValue({ totalLaborCost: 100000 });

    const notAllowedError: ParsedLaborCostError = {
      kind: 'notAllowed',
      status: 409,
      fieldErrors: {},
      formErrors: ['This task is not completed or verified, so its labor cost cannot be recorded.'],
    };
    fakeService.recordLaborCost.mockResolvedValue({ ok: false, error: notAllowedError });

    await triggerSubmit();
    await Promise.resolve();
    await fixture.whenStable();

    expect(component['locked']()).toBe(true);
    expect(component['canSave']()).toBe(false);
    expect(component['bannerSeverity']()).toBe('error');
    expect(component['formErrors']()).toEqual([
      'This task is not completed or verified, so its labor cost cannot be recorded.',
    ]);
    expect(fakeService.getLaborCost).toHaveBeenCalledTimes(2);
  });

  it('locks the form for a task that is not completed or verified', async () => {
    const sample = makeLaborCost({ status: 'Scheduled' });
    fakeService.getLaborCost.mockResolvedValue({ ok: true, value: sample });

    await openDialog();

    expect(component['recordable']()).toBe(false);
    expect(component['canSave']()).toBe(false);

    const warnMsg = document.body.querySelector('p-message[severity="warn"]');
    expect(warnMsg).not.toBeNull();
    expect(warnMsg?.textContent).toContain(
      'Công việc chưa ở trạng thái đã thực hiện, không ghi được chi phí.',
    );
  });

  it('closes and emits taskGone on CareTask.NotFound while loading and while saving', async () => {
    const notFoundError: ParsedLaborCostError = {
      kind: 'notFound',
      status: 404,
      fieldErrors: {},
      formErrors: [],
    };
    const taskGoneSpy = vi.fn();
    component.taskGone.subscribe(taskGoneSpy);

    // 1. While loading
    fakeService.getLaborCost.mockResolvedValueOnce({ ok: false, error: notFoundError });
    await openDialog();

    expect(component.visible()).toBe(false);
    expect(taskGoneSpy).toHaveBeenCalledTimes(1);

    // 2. While saving
    fakeService.getLaborCost.mockResolvedValueOnce({ ok: true, value: makeLaborCost() });
    fakeService.recordLaborCost.mockResolvedValueOnce({ ok: false, error: notFoundError });
    await openDialog();

    component['form'].patchValue({ totalLaborCost: 100000 });
    await triggerSubmit();
    await Promise.resolve();
    await fixture.whenStable();

    expect(component.visible()).toBe(false);
    expect(taskGoneSpy).toHaveBeenCalledTimes(2);
  });

  it('shows the load error without exposing the trace ID and retries', async () => {
    const loadErr: ParsedLaborCostError = {
      kind: 'network',
      status: 0,
      traceId: 'trace-xyz',
      fieldErrors: {},
      formErrors: ["Couldn't load the labor cost"],
    };
    fakeService.getLaborCost.mockResolvedValueOnce({ ok: false, error: loadErr });

    await openDialog();

    expect(component['loadError']()).toEqual(loadErr);
    const text = document.body.textContent ?? '';
    expect(text).toContain('Không tải được chi phí nhân công');
    expect(text).not.toContain('trace-xyz');

    fakeService.getLaborCost.mockResolvedValueOnce({ ok: true, value: makeLaborCost() });
    const retryBtn = document.body.querySelector<HTMLButtonElement>(
      'p-button[icon="pi pi-refresh"] button',
    );
    if (retryBtn) {
      retryBtn.click();
    } else {
      component['retryLoad']();
    }
    await Promise.resolve();
    await fixture.whenStable();

    expect(component['loadError']()).toBeNull();
    expect(component['current']()).not.toBeNull();
  });

  it('every new translation key exists in vi.json', () => {
    const requiredKeys = [
      'Labor Costs',
      'Record labor cost',
      'Edit labor cost',
      'Work period',
      '{{start}} → {{end}}',
      'WORKERS ({{count}})',
      '{{name}} · joined {{joined}} · finished {{finished}}',
      'The owner did the task.',
      'Editing the recorded cost: {{amount}} đ. The old amount is kept in the history.',
      'Total labor cost',
      'Total for the whole task, up to 2 decimal places. 0 means paid nothing.',
      'Correction reason',
      'Save labor cost',
      'Labor cost saved',
      'The task labor cost was updated.',
      "Couldn't load the labor cost",
      'This task is not in an executed state, so its labor cost cannot be recorded.',
      "Couldn't save. Your draft is kept. Try again.",
      'Total labor cost is required.',
      'Total labor cost must be 0 or more with at most 2 decimal places.',
      'The reason must not exceed 500 characters.',
      'Enter a reason for changing the recorded cost.',
      'The amount and note have not changed.',
      'This task is not completed or verified, so its labor cost cannot be recorded.',
      'The labor cost was just changed. Check the latest figures, then save again.',
      'The task no longer exists.',
      'The task version is missing or invalid. Reload and try again.',
      ...Object.values(LABOR_COST_ERROR_MESSAGES),
    ];

    for (const key of requiredKeys) {
      expect(typeof viCatalog[key]).toBe('string');
      expect(viCatalog[key].length).toBeGreaterThan(0);
    }
  });
});
