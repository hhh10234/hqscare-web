import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { CareTaskActionResponse as CareTaskActionResponseDto } from '@api/models/care-task-action-response';
import { CareTaskDetailResponse as CareTaskDetailDto } from '@api/models/care-task-detail-response';
import { TaskLaborCostResponse as TaskLaborCostDto } from '@api/models/task-labor-cost-response';
import { AppMissingTranslationHandler } from '@core/i18n/app-missing-translation.handler';
import {
  MissingTranslationHandler,
  provideTranslateService,
  TranslateService,
} from '@ngx-translate/core';
import { MessageService } from 'primeng/api';
import { CareTaskResult } from '@core/care-tasks/models/care-task.model';
import { firstValueFrom, Subject } from 'rxjs';
import { CareTaskService } from '../services/care-task.service';
import { parseCareTaskError } from '../utils/care-task-error.util';
import { CareTaskVerificationPanel } from './care-task-verification-panel';

const TASK_ID = '11111111-1111-4111-8111-111111111111';
const TASK_ID_2 = '99999999-9999-4999-8999-999999999999';
const MAT_ID = '22222222-2222-4222-8222-222222222221';
const TOOL_ID = '22222222-2222-4222-8222-222222222222';

/**
 * Creates a `CareTaskDetailDto` fixture for verification panel tests.
 *
 * @param overrides - Partial property overrides.
 * @returns {CareTaskDetailDto} Care task detail DTO.
 */
function makeCompletedTask(overrides: Partial<CareTaskDetailDto> = {}): CareTaskDetailDto {
  return {
    id: TASK_ID,
    memberOrchardId: '00000000-0000-4000-8000-000000000001',
    taskType: 'RoutineCare',
    status: 'Completed',
    targetScope: 'Zone',
    targetZoneId: '33333333-3333-4333-8333-333333333333',
    targetRowId: null,
    targetPlantId: null,
    specificPlantIds: [],
    executionDate: '2026-11-26',
    executionMethod: 'Worker',
    workInstructions: 'Apply fertilizer and prune',
    notes: null,
    cropSeasonId: null,
    cropSeasonStageId: null,
    expectedCareId: null,
    findingId: null,
    chosenTreatment: null,
    cycleIntervalDays: null,
    isOverdue: false,
    resources: [
      {
        inventoryItemId: MAT_ID,
        inventoryItemName: 'NPK 16-16-8',
        itemType: 'ConsumableMaterial',
        unitName: 'kg',
        plannedQuantity: 10,
        reservedQuantity: 10,
        isShortage: false,
        shortageQuantity: 0,
      },
      {
        inventoryItemId: TOOL_ID,
        inventoryItemName: 'Pruning Shears',
        itemType: 'ReusableTool',
        unitName: 'pcs',
        plannedQuantity: 3,
        reservedQuantity: 3,
        isShortage: false,
        shortageQuantity: 0,
      },
    ],
    rowVersion: 'rv-comp-1',
    currentCompletion: {
      completedAt: '2026-11-26T09:00:00Z',
      completedByWorkerId: null,
      completionNotes: 'Done in Zone A',
      photos: [
        {
          photoId: 'photo-curr-1',
          fileName: 'after.webp',
          contentType: 'image/webp',
          fileSize: 4096,
          uploadedAt: '2026-11-26T08:55:00Z',
          downloadUrl: '/api/care-tasks/x/photos/photo-curr-1',
        },
      ],
    },
    completionHistory: [
      {
        completedAt: '2026-11-25T09:00:00Z',
        completedByWorkerId: null,
        completionNotes: 'First attempt',
        reworkReason: 'Photo was out of focus',
        reworkRequestedAt: '2026-11-25T10:00:00Z',
        photos: [],
      },
    ],
    ...overrides,
  };
}

describe('CareTaskVerificationPanel', () => {
  let fixture: ComponentFixture<CareTaskVerificationPanel>;
  let savingSig: ReturnType<typeof signal<boolean>>;
  let getPhotoBlobSpy: ReturnType<typeof vi.fn>;
  let getLaborCostSpy: ReturnType<typeof vi.fn>;
  let reworkTaskSpy: ReturnType<typeof vi.fn>;
  let verifyTaskSpy: ReturnType<typeof vi.fn>;

  /**
   * Configures TestBed and mounts `CareTaskVerificationPanel`.
   *
   * @param task - Initial care task DTO.
   * @returns {Promise<void>} Resolves when initial photo blobs and bindings settle.
   */
  async function mountPanel(task: CareTaskDetailDto = makeCompletedTask()): Promise<void> {
    savingSig = signal(false);
    getPhotoBlobSpy = vi.fn().mockResolvedValue({
      ok: true,
      value: new Blob([new Uint8Array([1, 2])], { type: 'image/webp' }),
    });
    getLaborCostSpy = vi.fn().mockResolvedValue({
      ok: true,
      value: {
        taskId: TASK_ID,
        taskType: 'RoutineCare',
        status: 'Completed',
        executionMethod: 'Worker',
        executionDate: '2026-11-26',
        startedAt: '2026-11-26T01:00:00Z',
        completedAt: '2026-11-26T09:00:00Z',
        verifiedAt: null,
        workers: [],
        totalLaborCost: 350000,
        laborCostNote: null,
        rowVersion: 'rv-comp-1',
      },
    } satisfies CareTaskResult<TaskLaborCostDto>);
    reworkTaskSpy = vi.fn().mockResolvedValue({
      ok: true,
      value: { id: TASK_ID, status: 'InProgress', rowVersion: 'rv-rw-2' },
    } satisfies CareTaskResult<CareTaskActionResponseDto>);
    verifyTaskSpy = vi.fn().mockResolvedValue({
      ok: true,
      value: { id: TASK_ID, status: 'Verified', rowVersion: 'rv-ver-2' },
    } satisfies CareTaskResult<CareTaskActionResponseDto>);

    await TestBed.configureTestingModule({
      imports: [CareTaskVerificationPanel],
      providers: [
        MessageService,
        provideTranslateService({
          missingTranslationHandler: {
            provide: MissingTranslationHandler,
            useClass: AppMissingTranslationHandler,
          },
        }),
        {
          provide: CareTaskService,
          useValue: {
            saving: savingSig,
            getPhotoBlob: getPhotoBlobSpy,
            getLaborCost: getLaborCostSpy,
            reworkTask: reworkTaskSpy,
            verifyTask: verifyTaskSpy,
          },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(CareTaskVerificationPanel);
    fixture.componentRef.setInput('detail', task);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  afterEach(() => {
    vi.restoreAllMocks();
    TestBed.resetTestingModule();
  });

  it('loads private completion photos via authenticated Blob URL and revokes all URLs on task switch and destroy', async () => {
    let seq = 0;
    const createSpy = vi
      .spyOn(URL, 'createObjectURL')
      .mockImplementation(() => `blob:verif-${++seq}`);
    const revokeSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);

    await mountPanel(makeCompletedTask());

    expect(getPhotoBlobSpy).toHaveBeenCalledWith(
      TASK_ID,
      'photo-curr-1',
      'image/webp',
      expect.any(Function),
    );
    expect(createSpy).toHaveBeenCalledTimes(1);
    expect(fixture.nativeElement.textContent).toContain('Done in Zone A');
    expect(fixture.nativeElement.textContent).toContain('Photo was out of focus');

    const img: HTMLImageElement | null = fixture.nativeElement.querySelector('img');
    expect(img?.getAttribute('src')).toBe('blob:verif-1');

    // Switching task detail MUST revoke old blob URL
    fixture.componentRef.setInput(
      'detail',
      makeCompletedTask({
        id: TASK_ID_2,
        currentCompletion: {
          completedAt: '2026-11-26T10:00:00Z',
          completedByWorkerId: null,
          completionNotes: 'Task 2',
          photos: [
            {
              photoId: 'photo-task-2',
              fileName: 'task2.jpg',
              contentType: 'image/jpeg',
              fileSize: 2048,
              uploadedAt: '2026-11-26T10:00:00Z',
              downloadUrl: '/api/care-tasks/x/photos/photo-task-2',
            },
          ],
        },
      }),
    );
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(revokeSpy).toHaveBeenCalledWith('blob:verif-1');

    fixture.destroy();
    expect(revokeSpy).toHaveBeenCalledWith('blob:verif-2');
  });

  describe('pending completion photos', () => {
    let response: Subject<CareTaskResult<Blob>>;
    let pending: Promise<CareTaskResult<Blob>>;
    let task: CareTaskDetailDto;
    let host: HTMLElement;

    beforeEach(async () => {
      await mountPanel(makeCompletedTask({ currentCompletion: null }));
      host = fixture.nativeElement;
      response = new Subject<CareTaskResult<Blob>>();
      pending = firstValueFrom(response);
      getPhotoBlobSpy.mockReturnValueOnce(pending);
      task = makeCompletedTask();
      fixture.componentRef.setInput('detail', task);
      await fixture.whenStable();
      expect(getPhotoBlobSpy).toHaveBeenCalledTimes(1);
      expect(host.querySelector('p-skeleton')).not.toBeNull();
    });

    it.each(['InProgress', 'Verified'] as const)(
      'renders the original download after the same task becomes %s',
      async (status) => {
        const current = task.currentCompletion;
        if (!current) throw new Error('Missing completion fixture');
        vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:retained');
        const rework = status === 'InProgress';
        fixture.componentRef.setInput('detail', {
          ...task,
          status,
          rowVersion: 'rv-next',
          currentCompletion: rework ? null : current,
          completionHistory: rework ? [current] : [],
        } satisfies CareTaskDetailDto);
        await fixture.whenStable();
        expect(getPhotoBlobSpy).toHaveBeenCalledTimes(1);

        response.next({ ok: true, value: new Blob() });
        await pending;
        await fixture.whenStable();
        expect(host.querySelector('img')?.getAttribute('src')).toBe('blob:retained');
        expect(host.querySelector('p-skeleton')).toBeNull();
      },
    );

    it.each(['remove', 'switch', 'destroy'])('ignores a late response after %s', async (action) => {
      const create = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:replacement');
      if (action === 'destroy') {
        fixture.destroy();
      } else {
        if (action === 'remove') {
          fixture.componentRef.setInput('detail', { ...task, currentCompletion: null });
          await fixture.whenStable();
        }
        const replacement = action === 'remove' ? task : { ...task, id: TASK_ID_2 };
        fixture.componentRef.setInput('detail', replacement);
        await fixture.whenStable();
        expect(getPhotoBlobSpy).toHaveBeenCalledTimes(2);
        expect(host.querySelector('img')?.getAttribute('src')).toBe('blob:replacement');
      }

      response.next({ ok: true, value: new Blob() });
      await pending;
      expect(create).toHaveBeenCalledTimes(action === 'destroy' ? 0 : 1);
    });
  });

  it('validates mandatory rework reason and submits rework payload cleanly', async () => {
    await mountPanel(makeCompletedTask());
    const mutated: string[] = [];
    fixture.componentInstance.taskMutated.subscribe((msg) => mutated.push(msg));

    fixture.componentInstance.openReworkDialog();
    fixture.detectChanges();
    expect(fixture.componentInstance.hasUnsavedChanges()).toBe(false);

    fixture.componentInstance.reworkForm.controls.reworkReason.setValue('   ');
    await fixture.componentInstance.submitRework();
    expect(reworkTaskSpy).not.toHaveBeenCalled();

    fixture.componentInstance.reworkForm.controls.reworkReason.setValue('Please retake photo');
    fixture.componentInstance.reworkForm.controls.reworkReason.markAsDirty();
    expect(fixture.componentInstance.hasUnsavedChanges()).toBe(true);

    await fixture.componentInstance.submitRework();
    expect(reworkTaskSpy).toHaveBeenCalledWith(
      TASK_ID,
      { reworkReason: 'Please retake photo', rowVersion: 'rv-comp-1' },
      expect.any(Function),
    );
    expect(mutated).toEqual(['Rework requested. The care task has returned to In progress.']);
  });

  it.each([
    {
      status: 400,
      errorCode: 'CareTask.VerificationDateOutOfRange',
      message:
        'The verification date would put the next occurrence outside the supported calendar.',
      fieldError: true,
    },
    {
      status: 409,
      errorCode: 'CareTask.NextOccurrenceDateOutOfRange',
      message:
        'The saved recurrence places the next occurrence or its due window outside the supported calendar.',
      fieldError: false,
    },
  ])(
    'shows $errorCode at the correct level and keeps the verification open',
    async ({ status, errorCode, message, fieldError }) => {
      await mountPanel(
        makeCompletedTask({ resources: [], currentCompletion: null, completionHistory: [] }),
      );
      const comp = fixture.componentInstance;
      const translate = TestBed.inject(TranslateService);
      translate.setTranslation('en', { 'Trace ID: {{traceId}}': 'Trace ID: {{traceId}}' });
      await firstValueFrom(translate.use('en'));
      const traceId = 'trace-verify-date';
      verifyTaskSpy.mockResolvedValueOnce({
        ok: false,
        error: parseCareTaskError(
          new HttpErrorResponse({ status, error: { status, errorCode, traceId } }),
          { dateFieldName: 'actualVerifiedDate' },
        ),
      });
      const mutation = vi.fn();
      const reload = vi.fn();
      comp.taskMutated.subscribe(mutation);
      comp.reloadRequested.subscribe(reload);
      const chosenDate = new Date(2026, 10, 26);
      comp.openVerifyPanel();
      await fixture.whenStable();
      comp.verifyForm.controls.actualVerifiedDate.setValue(chosenDate);

      await comp.submitVerify();
      await fixture.whenStable();

      expect(verifyTaskSpy).toHaveBeenCalledWith(
        TASK_ID,
        expect.objectContaining({ actualVerifiedDate: '2026-11-26', rowVersion: 'rv-comp-1' }),
        [],
        expect.any(Function),
      );
      const view: HTMLElement = fixture.nativeElement;
      const dateError = view.querySelector('#care-task-verify-date-error');
      expect(view.textContent).toContain(message);
      if (fieldError) {
        expect(dateError?.textContent).toContain(message);
      } else {
        expect(dateError).toBeNull();
      }
      expect(view.outerHTML).not.toContain(traceId);
      expect(view.textContent).not.toContain('Reload latest task');
      expect(view.querySelector('#care-task-verify-date')).not.toBeNull();
      expect(comp.verifyForm.controls.actualVerifiedDate.value).toEqual(chosenDate);
      expect(comp.detail()).toMatchObject({ status: 'Completed', rowVersion: 'rv-comp-1' });
      expect(mutation).not.toHaveBeenCalled();
      expect(reload).not.toHaveBeenCalled();
    },
  );

  describe('actual verification date edits', () => {
    let input: HTMLInputElement;
    let host: HTMLElement;

    beforeEach(async () => {
      vi.setSystemTime(new Date('2026-12-20T17:01:00Z'));
      await mountPanel(
        makeCompletedTask({ resources: [], currentCompletion: null, completionHistory: [] }),
      );
      fixture.componentInstance.openVerifyPanel();
      await fixture.whenStable();
      host = fixture.nativeElement;
      const field = host.querySelector('#care-task-verify-date');
      if (!(field instanceof HTMLInputElement)) throw new Error('Missing verification date input');
      input = field;
      expect(input.value).toBe('');
      expect(host.querySelector('#care-task-verify-date-error')).toBeNull();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it.each(['paste', 'typing'])('keeps Vietnam today after %s and blur', async (mode) => {
      const text = '21/12/2026';
      if (mode === 'typing') {
        for (const key of text) {
          input.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
          input.value += key;
          input.dispatchEvent(new Event('input', { bubbles: true }));
        }
      } else {
        input.value = text;
        input.dispatchEvent(new Event('input', { bubbles: true }));
      }
      input.dispatchEvent(new FocusEvent('blur'));
      await fixture.whenStable();
      expect(input.value).toBe(text);
      expect(host.querySelector('#care-task-verify-date-error')).toBeNull();
      await fixture.componentInstance.submitVerify();
      expect(verifyTaskSpy).toHaveBeenCalledWith(
        TASK_ID,
        expect.objectContaining({ actualVerifiedDate: '2026-12-21', rowVersion: 'rv-comp-1' }),
        [],
        expect.any(Function),
      );
    });

    it('submits a replacement date once Vietnam reaches midnight', async () => {
      const comp = fixture.componentInstance;
      const control = comp.verifyForm.controls.actualVerifiedDate;
      control.setValue(new Date(2026, 11, 21));
      input.value = '22/12/2026';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      await comp.submitVerify();
      expect(verifyTaskSpy).not.toHaveBeenCalled();
      expect(control.hasError('futureDate')).toBe(true);

      vi.setSystemTime(new Date('2026-12-21T17:00:00Z'));
      await comp.submitVerify();
      expect(verifyTaskSpy).toHaveBeenCalledWith(
        TASK_ID,
        expect.objectContaining({ actualVerifiedDate: '2026-12-22' }),
        [],
        expect.any(Function),
      );
    });

    it.each([
      ['31/02/2026', 'Enter a valid date in dd/mm/yyyy format.'],
      ['1/12/2026', 'Enter a valid date in dd/mm/yyyy format.'],
      ['31/12/1999', 'Enter a valid date in dd/mm/yyyy format.'],
      ['22/12/2026', 'Actual verified date cannot be in the future.'],
      ['', 'Actual verified date is required.'],
    ])('rejects replacement "%s" without reusing the selected date', async (text, message) => {
      const comp = fixture.componentInstance;
      comp.verifyForm.controls.actualVerifiedDate.setValue(new Date(2026, 11, 21));
      await fixture.whenStable();
      expect(input.value).toBe('21/12/2026');
      expect(comp.verifyForm.valid).toBe(true);

      input.value = text;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new FocusEvent('blur'));
      await fixture.whenStable();
      expect(input.value).toBe(text);
      expect(input.getAttribute('aria-describedby')).toBe('care-task-verify-date-error');
      expect(host.querySelector('#care-task-verify-date-error')?.textContent).toContain(message);
      await comp.submitVerify();
      expect(verifyTaskSpy).not.toHaveBeenCalled();

      comp.verifyForm.controls.actualVerifiedDate.setValue(new Date(2000, 0, 1));
      input.dispatchEvent(new FocusEvent('blur'));
      await fixture.whenStable();
      expect(input.value).toBe('01/01/2000');
      expect(host.querySelector('#care-task-verify-date-error')).toBeNull();
      await comp.submitVerify();
      expect(verifyTaskSpy).toHaveBeenCalledWith(
        TASK_ID,
        expect.objectContaining({ actualVerifiedDate: '2000-01-01' }),
        [],
        expect.any(Function),
      );
    });
  });

  it('blocks tool quantity mismatch and future Vietnam verified dates while prefilling suggested labor cost cleanly', async () => {
    await mountPanel(makeCompletedTask());

    fixture.componentInstance.openVerifyPanel();
    await fixture.whenStable();
    fixture.detectChanges();

    // Actual verified date defaults to null and totalLaborCost gets prefilled from TaskLaborCostDto
    expect(fixture.componentInstance.verifyForm.controls.actualVerifiedDate.value).toBeNull();
    expect(fixture.componentInstance.verifyForm.controls.totalLaborCost.value).toBe(350000);

    // Mismatched tool sum (1 + 1 + 0 != 3) blocks verifyTask
    const rows = fixture.componentInstance.resourceVerificationRows;
    const toolGroup = rows.at(1);
    toolGroup.controls.returnedQuantity.setValue(1);
    toolGroup.controls.damagedQuantity.setValue(1);
    toolGroup.controls.lostQuantity.setValue(0);
    fixture.componentInstance.verifyForm.controls.actualVerifiedDate.setValue(new Date(2099, 0, 1));

    await fixture.componentInstance.submitVerify();
    fixture.detectChanges();
    expect(verifyTaskSpy).not.toHaveBeenCalled();
    expect(fixture.nativeElement.textContent).toContain(
      'Returned, damaged, and lost quantities must sum to the planned tool quantity.',
    );
    expect(fixture.nativeElement.textContent).toContain(
      'Actual verified date cannot be in the future.',
    );

    // Fix date & tool reconciliation (2 returned + 1 damaged + 0 lost = 3 planned)
    toolGroup.controls.returnedQuantity.setValue(2);
    fixture.componentInstance.verifyForm.controls.actualVerifiedDate.setValue(
      new Date(2026, 10, 26),
    );
    rows.at(0).controls.actualQuantityUsed.setValue(8.5);
    fixture.componentInstance.verifyForm.controls.totalLaborCost.setValue(400000);

    await fixture.componentInstance.submitVerify();
    expect(verifyTaskSpy).toHaveBeenCalledWith(
      TASK_ID,
      {
        actualVerifiedDate: '2026-11-26',
        totalLaborCost: 400000,
        rowVersion: 'rv-comp-1',
        resourceVerifications: [
          {
            inventoryItemId: MAT_ID,
            actualQuantityUsed: 8.5,
            returnedQuantity: null,
            damagedQuantity: null,
            lostQuantity: null,
          },
          {
            inventoryItemId: TOOL_ID,
            actualQuantityUsed: null,
            returnedQuantity: 2,
            damagedQuantity: 1,
            lostQuantity: 0,
          },
        ],
      },
      [MAT_ID, TOOL_ID],
      expect.any(Function),
    );
  });
});
