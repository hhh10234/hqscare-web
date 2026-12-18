import { registerLocaleData } from '@angular/common';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import localeVi from '@angular/common/locales/vi';
import { signal, WritableSignal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import { MessageService } from 'primeng/api';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { formatLocalDate } from '@shared/utils/calendar-date.util';
import { ParsedOperationalExpenseError } from '@core/operational-expenses/models/operational-expense.model';
import {
  ExpenseLookupState,
  OperationalExpenseLookupService,
} from '@core/operational-expenses/services/operational-expense-lookup.service';
import { OperationalExpenseService } from '../services/operational-expense.service';
import { OperationalExpenseDialog } from './operational-expense-dialog';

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

describe('OperationalExpenseDialog', () => {
  let fixture: ComponentFixture<OperationalExpenseDialog>;
  let component: OperationalExpenseDialog;
  let translate: TranslateService;

  let mockSaving: WritableSignal<boolean>;
  let fakeService: {
    saving: WritableSignal<boolean>;
    create: ReturnType<typeof vi.fn>;
  };

  let mockMessageService: {
    add: ReturnType<typeof vi.fn>;
  };

  let mockZones: WritableSignal<ExpenseLookupState>;
  let mockCropSeasons: WritableSignal<ExpenseLookupState>;
  let mockCareTasks: WritableSignal<ExpenseLookupState>;
  let lookupMock: {
    zones: WritableSignal<ExpenseLookupState>;
    cropSeasons: WritableSignal<ExpenseLookupState>;
    careTasks: WritableSignal<ExpenseLookupState>;
    ensureZones: ReturnType<typeof vi.fn>;
    reloadZones: ReturnType<typeof vi.fn>;
    ensureCropSeasons: ReturnType<typeof vi.fn>;
    reloadCropSeasons: ReturnType<typeof vi.fn>;
    loadCareTasks: ReturnType<typeof vi.fn>;
  };

  /**
   * Find the native save button in the visible form footer.
   * @returns {HTMLButtonElement} The save button.
   */
  function saveButton(): HTMLButtonElement {
    const root = document.body;
    const label = translate.instant('Save expense');
    const button = Array.from(
      root.querySelectorAll<HTMLButtonElement>('.p-dialog-footer button'),
    ).find((candidate) => candidate.textContent?.trim() === label);
    if (!button) throw new Error('Save expense button missing');
    return button;
  }

  /** Click the native save button to exercise the form action. */
  function triggerSubmit(): void {
    saveButton().click();
  }

  beforeEach(async () => {
    mockSaving = signal<boolean>(false);
    fakeService = {
      saving: mockSaving,
      create: vi.fn(),
    };

    mockMessageService = {
      add: vi.fn(),
    };

    mockZones = signal<ExpenseLookupState>({
      options: [],
      loading: false,
      failed: false,
      truncated: false,
      loaded: false,
    });
    mockCropSeasons = signal<ExpenseLookupState>({
      options: [],
      loading: false,
      failed: false,
      truncated: false,
      loaded: false,
    });
    mockCareTasks = signal<ExpenseLookupState>({
      options: [],
      loading: false,
      failed: false,
      truncated: false,
      loaded: false,
    });

    lookupMock = {
      zones: mockZones,
      cropSeasons: mockCropSeasons,
      careTasks: mockCareTasks,
      ensureZones: vi.fn().mockImplementation(() => {
        mockZones.update((s) => ({ ...s, loaded: true }));
        return Promise.resolve();
      }),
      reloadZones: vi.fn().mockImplementation(() => {
        mockZones.update((s) => ({ ...s, loaded: true }));
        return Promise.resolve();
      }),
      ensureCropSeasons: vi.fn().mockImplementation(() => {
        mockCropSeasons.update((s) => ({ ...s, loaded: true }));
        return Promise.resolve();
      }),
      reloadCropSeasons: vi.fn().mockImplementation(() => {
        mockCropSeasons.update((s) => ({ ...s, loaded: true }));
        return Promise.resolve();
      }),
      loadCareTasks: vi.fn().mockImplementation(() => {
        mockCareTasks.update((s) => ({ ...s, loaded: true }));
        return Promise.resolve();
      }),
    };

    await TestBed.configureTestingModule({
      imports: [OperationalExpenseDialog],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTranslateService(),
        { provide: OperationalExpenseService, useValue: fakeService },
        { provide: MessageService, useValue: mockMessageService },
      ],
    })
      .overrideComponent(OperationalExpenseDialog, {
        set: {
          providers: [{ provide: OperationalExpenseLookupService, useValue: lookupMock }],
        },
      })
      .compileComponents();

    translate = TestBed.inject(TranslateService);
    translate.setTranslation('vi', viCatalog, true);
    translate.use('vi');

    fixture = TestBed.createComponent(OperationalExpenseDialog);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  afterEach(() => {
    if (fixture.nativeElement.parentNode) {
      fixture.nativeElement.parentNode.removeChild(fixture.nativeElement);
    }
    vi.restoreAllMocks();
  });

  it('resets the form to today with no link when shown', async () => {
    fixture.componentRef.setInput('visible', true);
    await fixture.whenStable();

    component['onShow']();
    await fixture.whenStable();

    const raw = component['form'].getRawValue();
    expect(raw.expenseDate).toBeInstanceOf(Date);
    expect(raw.amount).toBeNull();
    expect(raw.category).toBeNull();
    expect(raw.note).toBe('');
    expect(raw.linkType).toBe('None');
    expect(raw.targetId).toBeNull();

    expect(component['serverErrors']()).toEqual({});
    expect(component['formErrors']()).toEqual([]);
    expect(component['traceId']()).toBeNull();
    expect(component['submitted']()).toBe(false);
  });

  it('blocks saving and shows client errors for missing date, amount and category', async () => {
    fixture.componentRef.setInput('visible', true);
    await fixture.whenStable();

    component['onShow']();
    component['form'].reset({
      expenseDate: null,
      amount: null,
      category: null,
      note: '',
      linkType: 'None',
      targetId: null,
    });

    expect(saveButton().type).toBe('button');
    expect(saveButton().querySelectorAll('.pi')).toHaveLength(1);
    expect(saveButton().querySelector('.pi-plus')).toBeInstanceOf(HTMLElement);
    triggerSubmit();
    await fixture.whenStable();

    expect(fakeService.create).not.toHaveBeenCalled();
    expect(component['formErrors']()).toEqual(['Please check the highlighted fields.']);

    const dateErr = component['getFieldError']('expenseDate');
    const amountErr = component['getFieldError']('amount');
    const catErr = component['getFieldError']('category');

    expect(dateErr).toBe('Expense date is required.');
    expect(amountErr).toBe('Amount is required.');
    expect(catErr).toBe('Expense category is required.');

    if (dateErr && amountErr && catErr) {
      expect(translate.instant(dateErr)).toBe(viCatalog['Expense date is required.']);
      expect(translate.instant(amountErr)).toBe(viCatalog['Amount is required.']);
      expect(translate.instant(catErr)).toBe(viCatalog['Expense category is required.']);
    }
  });

  it('rejects 0 and accepts 0.01 as the amount', async () => {
    fixture.componentRef.setInput('visible', true);
    await fixture.whenStable();

    component['onShow']();
    component['form'].patchValue({
      expenseDate: new Date('2026-11-12'),
      amount: 0,
      category: 'Transport',
    });

    triggerSubmit();
    await fixture.whenStable();

    expect(fakeService.create).not.toHaveBeenCalled();
    expect(component['getFieldError']('amount')).toBe(
      'Amount must be greater than 0 with at most 2 decimal places.',
    );

    component['form'].patchValue({ amount: 0.01 });
    fakeService.create.mockResolvedValue({ ok: true, value: 'exp-1' });

    triggerSubmit();
    await fixture.whenStable();

    expect(fakeService.create).toHaveBeenCalledWith(
      expect.objectContaining({
        amount: 0.01,
      }),
    );
  });

  it('requires a target once a link type is chosen', async () => {
    fixture.componentRef.setInput('visible', true);
    await fixture.whenStable();

    component['onShow']();
    component['form'].patchValue({
      expenseDate: new Date('2026-11-12'),
      amount: 100000,
      category: 'Transport',
      linkType: 'CareTask',
      targetId: null,
    });

    triggerSubmit();
    await fixture.whenStable();

    expect(fakeService.create).not.toHaveBeenCalled();
    expect(component['getFieldError']('target')).toBe('Select the linked item.');
  });

  it('loads zones and crop seasons lazily when their link type is chosen', async () => {
    fixture.componentRef.setInput('visible', true);
    await fixture.whenStable();

    component['onShow']();
    await fixture.whenStable();

    expect(lookupMock.ensureZones).not.toHaveBeenCalled();
    expect(lookupMock.ensureCropSeasons).not.toHaveBeenCalled();

    component['form'].controls.linkType.setValue('Zone');
    await fixture.whenStable();

    expect(lookupMock.ensureZones).toHaveBeenCalledTimes(1);

    component['form'].controls.linkType.setValue('CropSeason');
    await fixture.whenStable();

    expect(lookupMock.ensureCropSeasons).toHaveBeenCalledTimes(1);
  });

  it('loads tasks for the expense date and reloads them when the date changes', async () => {
    fixture.componentRef.setInput('visible', true);
    await fixture.whenStable();

    component['onShow']();
    component['form'].controls.linkType.setValue('CareTask');
    await fixture.whenStable();

    expect(lookupMock.loadCareTasks).toHaveBeenCalledWith(formatLocalDate(new Date()));
    lookupMock.loadCareTasks.mockClear();

    const newDate = new Date(2026, 9, 15);
    component['form'].controls.expenseDate.setValue(newDate);
    await fixture.whenStable();

    expect(lookupMock.loadCareTasks).toHaveBeenCalledWith('2026-10-15');
  });

  it('clears a selected task that is no longer in the reloaded list', async () => {
    fixture.componentRef.setInput('visible', true);
    await fixture.whenStable();

    component['onShow']();
    component['form'].controls.linkType.setValue('CareTask');
    component['form'].controls.targetId.setValue('task-1');
    mockCareTasks.set({
      options: [
        {
          id: 'task-1',
          typeKey: null,
          text: 'Task 1',
          subtitle: null,
          statusKey: null,
          statusSeverity: null,
          searchText: 'Task 1',
        },
      ],
      loading: false,
      failed: false,
      truncated: false,
      loaded: true,
    });
    await fixture.whenStable();

    expect(component['form'].controls.targetId.value).toBe('task-1');

    lookupMock.loadCareTasks.mockImplementation(async () => {
      mockCareTasks.set({
        options: [
          {
            id: 'task-2',
            typeKey: null,
            text: 'Task 2',
            subtitle: null,
            statusKey: null,
            statusSeverity: null,
            searchText: 'Task 2',
          },
        ],
        loading: false,
        failed: false,
        truncated: false,
        loaded: true,
      });
    });

    await component['refreshCareTasks']();
    await fixture.whenStable();

    expect(component['form'].controls.targetId.value).toBeNull();
  });

  it('clears the target when the link type changes', async () => {
    fixture.componentRef.setInput('visible', true);
    await fixture.whenStable();

    component['onShow']();
    component['form'].controls.linkType.setValue('Zone');
    await fixture.whenStable();
    component['form'].controls.targetId.setValue('zone-1');
    expect(component['form'].controls.targetId.value).toBe('zone-1');

    component['form'].controls.linkType.setValue('CropSeason');
    await fixture.whenStable();

    expect(component['form'].controls.targetId.value).toBeNull();
  });

  it('keeps a newer zone selection when a previous care-task lookup completes', async () => {
    fixture.componentRef.setInput('visible', true);
    await fixture.whenStable();
    component['onShow']();
    const { linkType, targetId } = component['form'].controls;
    const section = document.querySelector('#expense-target-fields');
    expect(section?.hasAttribute('inert')).toBe(true);
    let finishLookup: (() => void) | undefined;
    const delayed = new Promise<void>((resolve) => {
      finishLookup = resolve;
    });
    lookupMock.loadCareTasks.mockReturnValueOnce(delayed);
    linkType.setValue('CareTask');
    await fixture.whenStable();
    expect(section?.hasAttribute('inert')).toBe(false);
    targetId.setValue('old-task');
    targetId.markAsTouched();
    linkType.setValue('Zone');
    expect(targetId.value).toBeNull();
    expect(targetId.touched).toBe(false);
    targetId.setValue('current-zone');
    mockCareTasks.update((state) => ({ ...state, loaded: true }));
    finishLookup?.();
    await fixture.whenStable();
    expect(targetId.value).toBe('current-zone');
    linkType.setValue('None');
    await fixture.whenStable();
    expect(section?.hasAttribute('inert')).toBe(true);
    expect(targetId.value).toBeNull();
  });

  it('sends a single task id and closes with a success toast', async () => {
    fixture.componentRef.setInput('visible', true);
    await fixture.whenStable();

    component['onShow']();
    const d = new Date(2026, 10, 12);
    component['form'].patchValue({
      expenseDate: d,
      amount: 250000,
      category: 'EquipmentRental',
      note: 'tractor rental',
      linkType: 'CareTask',
      targetId: 'task-42',
    });

    fakeService.create.mockResolvedValue({ ok: true, value: 'exp-123' });

    const savedSpy = vi.fn();
    component.saved.subscribe(savedSpy);

    triggerSubmit();
    await fixture.whenStable();

    expect(fakeService.create).toHaveBeenCalledWith({
      expenseDate: '2026-11-12',
      amount: 250000,
      category: 'EquipmentRental',
      note: 'tractor rental',
      linkType: 'CareTask',
      targetId: 'task-42',
    });
    expect(mockMessageService.add).toHaveBeenCalledWith({
      severity: 'success',
      summary: viCatalog['Operational expense recorded'],
    });
    expect(component.visible()).toBe(false);
    expect(savedSpy).toHaveBeenCalledWith('exp-123');
  });

  it('sends no link ids when the link type is None', async () => {
    fixture.componentRef.setInput('visible', true);
    await fixture.whenStable();

    component['onShow']();
    component['form'].patchValue({
      expenseDate: new Date(2026, 10, 12),
      amount: 100000,
      category: 'Other',
      note: '',
      linkType: 'None',
      targetId: null,
    });

    fakeService.create.mockResolvedValue({ ok: true, value: 'exp-999' });

    triggerSubmit();
    await fixture.whenStable();

    expect(fakeService.create).toHaveBeenCalledWith(
      expect.objectContaining({
        linkType: 'None',
        targetId: null,
      }),
    );
  });

  it('maps 400 field errors under each control and keeps the draft', async () => {
    fixture.componentRef.setInput('visible', true);
    await fixture.whenStable();

    component['onShow']();
    component['form'].patchValue({
      expenseDate: new Date(2026, 10, 12),
      amount: 100000,
      category: 'Transport',
      note: 'draft note',
      linkType: 'None',
      targetId: null,
    });

    const error: ParsedOperationalExpenseError = {
      kind: 'validation',
      status: 400,
      fieldErrors: {
        amount: ['Amount must be greater than 0 with at most 2 decimal places.'],
        note: ['Note must not exceed 500 characters.'],
      },
      formErrors: ['Please check the highlighted fields.'],
    };
    fakeService.create.mockResolvedValue({ ok: false, error });

    triggerSubmit();
    await fixture.whenStable();

    expect(component['getFieldError']('amount')).toBe(
      'Amount must be greater than 0 with at most 2 decimal places.',
    );
    expect(component['getFieldError']('note')).toBe('Note must not exceed 500 characters.');
    expect(component['form'].getRawValue().note).toBe('draft note');
    expect(component.visible()).toBe(true);
  });

  it('clears the task and reloads tasks on 409 RelatedCareTaskCancelled', async () => {
    fixture.componentRef.setInput('visible', true);
    await fixture.whenStable();

    component['onShow']();
    component['form'].patchValue({
      expenseDate: new Date(2026, 10, 12),
      amount: 100000,
      category: 'Transport',
      note: 'note 1',
      linkType: 'CareTask',
      targetId: 'task-cancelled-1',
    });

    lookupMock.loadCareTasks.mockClear();

    const error: ParsedOperationalExpenseError = {
      kind: 'taskCancelled',
      status: 409,
      target: 'CareTask',
      fieldErrors: {
        target: [
          'The selected task was cancelled, so the expense cannot be linked to it. Select another task.',
        ],
      },
      formErrors: [],
    };
    fakeService.create.mockResolvedValue({ ok: false, error });

    triggerSubmit();
    await fixture.whenStable();

    expect(component['form'].controls.targetId.value).toBeNull();
    expect(component['getFieldError']('target')).toBe(
      'The selected task was cancelled, so the expense cannot be linked to it. Select another task.',
    );
    expect(lookupMock.loadCareTasks).toHaveBeenCalled();
    expect(component['form'].controls.amount.value).toBe(100000);
    expect(component['form'].controls.note.value).toBe('note 1');
  });

  it('clears the zone and reloads zones on 404 Zone.NotFound', async () => {
    fixture.componentRef.setInput('visible', true);
    await fixture.whenStable();

    component['onShow']();
    component['form'].patchValue({
      expenseDate: new Date(2026, 10, 12),
      amount: 200000,
      category: 'ExternalService',
      note: 'zone note',
      linkType: 'Zone',
      targetId: 'zone-deleted',
    });

    lookupMock.reloadZones.mockClear();

    const error: ParsedOperationalExpenseError = {
      kind: 'targetNotFound',
      status: 404,
      target: 'Zone',
      fieldErrors: {
        target: ['The selected zone no longer exists. Select another one.'],
      },
      formErrors: [],
    };
    fakeService.create.mockResolvedValue({ ok: false, error });

    triggerSubmit();
    await fixture.whenStable();

    expect(component['form'].controls.targetId.value).toBeNull();
    expect(component['getFieldError']('target')).toBe(
      'The selected zone no longer exists. Select another one.',
    );
    expect(lookupMock.reloadZones).toHaveBeenCalledTimes(1);
    expect(component['form'].controls.note.value).toBe('zone note');
  });

  it('closes and emits orchardGone on MemberOrchard.NotFound', async () => {
    fixture.componentRef.setInput('visible', true);
    await fixture.whenStable();

    component['onShow']();
    component['form'].patchValue({
      expenseDate: new Date(2026, 10, 12),
      amount: 100000,
      category: 'Transport',
      linkType: 'None',
    });

    const error: ParsedOperationalExpenseError = {
      kind: 'orchardNotFound',
      status: 404,
      fieldErrors: {},
      formErrors: ['Orchard not found.'],
    };
    fakeService.create.mockResolvedValue({ ok: false, error });

    const orchardGoneSpy = vi.fn();
    component.orchardGone.subscribe(orchardGoneSpy);

    triggerSubmit();
    await fixture.whenStable();

    expect(component.visible()).toBe(false);
    expect(orchardGoneSpy).toHaveBeenCalledTimes(1);
  });

  it('shows the general banner with traceId on network errors and keeps the draft', async () => {
    fixture.componentRef.setInput('visible', true);
    await fixture.whenStable();

    component['onShow']();
    component['form'].patchValue({
      expenseDate: new Date(2026, 10, 12),
      amount: 100000,
      category: 'Transport',
      note: 'saved draft',
    });

    const error: ParsedOperationalExpenseError = {
      kind: 'network',
      status: 0,
      traceId: 'trace-12345',
      fieldErrors: {},
      formErrors: ["Couldn't save the expense. Your draft is kept. Try again."],
    };
    fakeService.create.mockResolvedValue({ ok: false, error });

    triggerSubmit();
    await fixture.whenStable();

    expect(component['formErrors']()).toEqual([
      "Couldn't save the expense. Your draft is kept. Try again.",
    ]);
    expect(component['traceId']()).toBe('trace-12345');
    expect(component['form'].controls.note.value).toBe('saved draft');
  });

  it('shows a retry action when a lookup fails', async () => {
    fixture.componentRef.setInput('visible', true);
    await fixture.whenStable();

    component['onShow']();
    component['form'].controls.linkType.setValue('Zone');
    mockZones.set({
      options: [],
      loading: false,
      failed: true,
      truncated: false,
      loaded: false,
    });
    await fixture.whenStable();

    const retryBtn = fixture.debugElement.query(By.css('p-button[icon="pi pi-refresh"] button'));
    expect(retryBtn).not.toBeNull();

    lookupMock.reloadZones.mockClear();
    retryBtn.nativeElement.click();
    await fixture.whenStable();

    expect(lookupMock.reloadZones).toHaveBeenCalledTimes(1);
  });

  it('shows the truncated hint for tasks', async () => {
    fixture.componentRef.setInput('visible', true);
    await fixture.whenStable();

    component['onShow']();
    component['form'].controls.linkType.setValue('CareTask');
    mockCareTasks.set({
      options: [],
      loading: false,
      failed: false,
      truncated: true,
      loaded: true,
    });
    await fixture.whenStable();

    expect(component['truncatedKey']()).toBe('Only the first 100 tasks in this period are shown.');
    expect(document.body.textContent).toContain(
      viCatalog['Only the first 100 tasks in this period are shown.'],
    );
  });

  it('disables the save button and ignores clicks while saving', async () => {
    fixture.componentRef.setInput('visible', true);
    await fixture.whenStable();

    component['onShow']();
    mockSaving.set(true);
    await fixture.whenStable();

    component['form'].patchValue({
      expenseDate: new Date(2026, 10, 12),
      amount: 100000,
      category: 'Transport',
      linkType: 'None',
    });

    expect(saveButton().disabled).toBe(true);
    triggerSubmit();
    await fixture.whenStable();

    expect(fakeService.create).not.toHaveBeenCalled();
  });
});
