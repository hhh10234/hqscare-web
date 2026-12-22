import { registerLocaleData } from '@angular/common';
import localeVi from '@angular/common/locales/vi';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { OperationalExpenseResponse as OperationalExpenseDto } from '@api/models/operational-expense-response';
import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OperationalExpenseService } from '../services/operational-expense.service';
import { OperationalExpenseDetail } from './operational-expense-detail';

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
 * Creates an OperationalExpenseDto fixture for testing.
 * @param overrides - Partial fields to customize test values.
 * @returns {OperationalExpenseDto} Complete fixture DTO.
 */
function makeExpense(overrides: Partial<OperationalExpenseDto> = {}): OperationalExpenseDto {
  return {
    id: 'exp-1',
    expenseDate: '2026-11-08',
    category: 'Transport',
    amount: 3500000,
    note: 'Line 1\nLine 2',
    relatedCareTaskId: null,
    relatedCareTaskExecutionDate: null,
    relatedCareTaskType: null,
    relatedZoneId: null,
    relatedZoneName: null,
    relatedCropSeasonId: null,
    relatedCropSeasonName: null,
    rowVersion: 'rv-1',
    ...overrides,
  };
}

describe('OperationalExpenseDetail', () => {
  let fixture: ComponentFixture<OperationalExpenseDetail>;
  let component: OperationalExpenseDetail;
  let translate: TranslateService;
  let fakeService: {
    getById: ReturnType<typeof vi.fn>;
    ownerScope: () => null;
  };

  beforeEach(async () => {
    fakeService = {
      ownerScope: () => null,
      getById: vi.fn().mockResolvedValue({ ok: true, value: makeExpense() }),
    };

    await TestBed.configureTestingModule({
      imports: [OperationalExpenseDetail],
      providers: [
        provideTranslateService(),
        { provide: OperationalExpenseService, useValue: fakeService },
      ],
    }).compileComponents();

    translate = TestBed.inject(TranslateService);
    translate.setTranslation('vi', viCatalog, true);
    translate.use('vi');

    fixture = TestBed.createComponent(OperationalExpenseDetail);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('expenseId', 'exp-1');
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

  it('loads the expense by id when shown and renders all fields', async () => {
    const expense = makeExpense({
      expenseDate: '2026-11-08',
      category: 'Transport',
      amount: 3500000,
      note: 'Line 1\nLine 2',
    });
    fakeService.getById.mockResolvedValue({ ok: true, value: expense });

    fixture.componentRef.setInput('visible', true);
    await Promise.resolve();
    await fixture.whenStable();

    expect(fakeService.getById).toHaveBeenCalledWith('exp-1');

    const bodyText = document.body.textContent ?? '';
    expect(bodyText).toContain('08/11/2026');
    expect(bodyText).toContain('Vận chuyển');
    expect(bodyText).toContain('3.500.000 đ');
    expect(bodyText).toContain('Line 1\nLine 2');
  });

  it('renders task, zone, crop season and no-link labels', async () => {
    // 1. Task link
    fakeService.getById.mockResolvedValue({
      ok: true,
      value: makeExpense({
        relatedCareTaskId: 'task-1',
        relatedCareTaskType: 'RoutineCare',
        relatedCareTaskExecutionDate: '2026-11-08',
      }),
    });
    fixture.componentRef.setInput('visible', true);
    await Promise.resolve();
    await fixture.whenStable();

    let bodyText = document.body.textContent ?? '';
    expect(bodyText).toContain('Công việc');
    expect(bodyText).toContain('Chăm sóc định kỳ');
    expect(bodyText).toContain('08/11/2026');

    // 2. Zone link
    fixture.componentRef.setInput('visible', false);
    await fixture.whenStable();
    fakeService.getById.mockResolvedValue({
      ok: true,
      value: makeExpense({
        relatedZoneId: 'zone-1',
        relatedZoneName: 'Khu A',
      }),
    });
    fixture.componentRef.setInput('visible', true);
    await Promise.resolve();
    await fixture.whenStable();

    bodyText = document.body.textContent ?? '';
    expect(bodyText).toContain('Phân vùng');
    expect(bodyText).toContain('Khu A');

    // 3. Crop season link
    fixture.componentRef.setInput('visible', false);
    await fixture.whenStable();
    fakeService.getById.mockResolvedValue({
      ok: true,
      value: makeExpense({
        relatedCropSeasonId: 'season-1',
        relatedCropSeasonName: 'Vụ Thu Đông 2026',
      }),
    });
    fixture.componentRef.setInput('visible', true);
    await Promise.resolve();
    await fixture.whenStable();

    bodyText = document.body.textContent ?? '';
    expect(bodyText).toContain('Mùa vụ');
    expect(bodyText).toContain('Vụ Thu Đông 2026');

    // 4. No link
    fixture.componentRef.setInput('visible', false);
    await fixture.whenStable();
    fakeService.getById.mockResolvedValue({
      ok: true,
      value: makeExpense({
        relatedCareTaskId: null,
        relatedZoneId: null,
        relatedCropSeasonId: null,
      }),
    });
    fixture.componentRef.setInput('visible', true);
    await Promise.resolve();
    await fixture.whenStable();

    bodyText = document.body.textContent ?? '';
    expect(bodyText).toContain('Không liên kết');
  });

  it('shows a dash for a missing note', async () => {
    fakeService.getById.mockResolvedValue({
      ok: true,
      value: makeExpense({ note: null }),
    });
    fixture.componentRef.setInput('visible', true);
    await Promise.resolve();
    await fixture.whenStable();

    const dds = Array.from(document.body.querySelectorAll('dd'));
    const noteDd = dds[dds.length - 1];
    expect(noteDd?.textContent?.trim()).toBe('—');
  });

  it('does not load without an expense id', async () => {
    fixture.componentRef.setInput('expenseId', null);
    fixture.componentRef.setInput('visible', true);
    await Promise.resolve();
    await fixture.whenStable();

    expect(fakeService.getById).not.toHaveBeenCalled();
  });

  it('shows skeletons while loading', async () => {
    let resolveLoad!: (value: unknown) => void;
    fakeService.getById.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveLoad = resolve;
        }),
    );

    fixture.componentRef.setInput('visible', true);
    await Promise.resolve();
    await fixture.whenStable();

    expect(component['loading']()).toBe(true);
    const skeletons = document.body.querySelectorAll('p-skeleton');
    expect(skeletons.length).toBe(5);

    resolveLoad({ ok: true, value: makeExpense() });
    await Promise.resolve();
    await fixture.whenStable();

    expect(component['loading']()).toBe(false);
    expect(document.body.querySelectorAll('p-skeleton').length).toBe(0);
    expect(component['expense']()).not.toBeNull();
  });

  it('closes and emits gone on OperationalExpense.NotFound', async () => {
    let goneEmitted = false;
    component.gone.subscribe(() => {
      goneEmitted = true;
    });

    fakeService.getById.mockResolvedValue({
      ok: false,
      error: {
        kind: 'expenseNotFound',
        status: 404,
        errorCode: 'OperationalExpense.NotFound',
        fieldErrors: {},
        formErrors: [],
      },
    });

    fixture.componentRef.setInput('visible', true);
    await Promise.resolve();
    await fixture.whenStable();

    expect(component.visible()).toBe(false);
    expect(goneEmitted).toBe(true);
  });

  it('closes and emits orchardGone on MemberOrchard.NotFound', async () => {
    let orchardGoneEmitted = false;
    component.orchardGone.subscribe(() => {
      orchardGoneEmitted = true;
    });

    fakeService.getById.mockResolvedValue({
      ok: false,
      error: {
        kind: 'orchardNotFound',
        status: 404,
        errorCode: 'MemberOrchard.NotFound',
        fieldErrors: {},
        formErrors: [],
      },
    });

    fixture.componentRef.setInput('visible', true);
    await Promise.resolve();
    await fixture.whenStable();

    expect(component.visible()).toBe(false);
    expect(orchardGoneEmitted).toBe(true);
  });

  it('shows the error banner without exposing the trace ID and retries', async () => {
    fakeService.getById.mockResolvedValueOnce({
      ok: false,
      error: {
        kind: 'network',
        status: 0,
        traceId: 'trace-test-123',
        fieldErrors: {},
        formErrors: [],
      },
    });

    fixture.componentRef.setInput('visible', true);
    await Promise.resolve();
    await fixture.whenStable();

    let bodyText = document.body.textContent ?? '';
    expect(bodyText).toContain('Không tải được chi tiết chi phí.');
    expect(bodyText).not.toContain('trace-test-123');

    fakeService.getById.mockResolvedValueOnce({
      ok: true,
      value: makeExpense({ amount: 1500000 }),
    });

    const retryBtn =
      document.body.querySelector<HTMLButtonElement>('p-button[icon="pi pi-refresh"] button') ??
      document.body.querySelector<HTMLButtonElement>('button.p-button');
    if (retryBtn) {
      retryBtn.click();
    } else {
      await component['load']();
    }
    await Promise.resolve();
    await fixture.whenStable();

    bodyText = document.body.textContent ?? '';
    expect(bodyText).not.toContain('Không tải được chi tiết chi phí.');
    expect(bodyText).toContain('1.500.000 đ');
  });

  it('ignores a late response after the dialog was hidden', async () => {
    let resolveLate!: (value: unknown) => void;
    fakeService.getById.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveLate = resolve;
        }),
    );

    fixture.componentRef.setInput('visible', true);
    await Promise.resolve();
    await fixture.whenStable();

    expect(component['loading']()).toBe(true);

    fixture.componentRef.setInput('visible', false);
    await Promise.resolve();
    await fixture.whenStable();

    expect(component['loading']()).toBe(false);

    resolveLate({ ok: true, value: makeExpense() });
    await Promise.resolve();
    await fixture.whenStable();

    expect(component['expense']()).toBeNull();
  });
});
