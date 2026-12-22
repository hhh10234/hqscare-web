import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AttachmentResponse as AttachmentDto } from '@api/models/attachment-response';
import { CareTaskActionResponse as CareTaskActionResponseDto } from '@api/models/care-task-action-response';
import { CareTaskDetailResponse as CareTaskDetailDto } from '@api/models/care-task-detail-response';
import { AppMissingTranslationHandler } from '@core/i18n/app-missing-translation.handler';
import { MissingTranslationHandler, provideTranslateService } from '@ngx-translate/core';
import { MessageService } from 'primeng/api';
import { CareTaskResult } from '@core/care-tasks/models/care-task.model';
import { CareTaskService } from '../services/care-task.service';
import { CareTaskExecutionPanel } from './care-task-execution-panel';

const TASK_ID = '11111111-1111-4111-8111-111111111111';

/**
 * Builds a `CareTaskDetailDto` fixture for execution panel tests.
 *
 * @param overrides - Partial property overrides.
 * @returns {CareTaskDetailDto} Task detail DTO.
 */
function makeTask(overrides: Partial<CareTaskDetailDto> = {}): CareTaskDetailDto {
  return {
    id: TASK_ID,
    memberOrchardId: '00000000-0000-4000-8000-000000000001',
    taskType: 'RoutineCare',
    status: 'Scheduled',
    targetScope: 'Zone',
    targetZoneId: '22222222-2222-4222-8222-222222222222',
    targetRowId: null,
    targetPlantId: null,
    specificPlantIds: [],
    executionDate: '2026-11-27',
    executionMethod: 'Personal',
    workInstructions: 'Water base evenly',
    notes: null,
    cropSeasonId: null,
    cropSeasonStageId: null,
    expectedCareId: null,
    findingId: null,
    chosenTreatment: null,
    cycleIntervalDays: null,
    isOverdue: false,
    resources: [],
    rowVersion: 'rv-1',
    ...overrides,
  };
}

describe('CareTaskExecutionPanel', () => {
  let fixture: ComponentFixture<CareTaskExecutionPanel>;
  let savingSig: ReturnType<typeof signal<boolean>>;
  let startTaskSpy: ReturnType<typeof vi.fn>;
  let uploadPhotoSpy: ReturnType<typeof vi.fn>;
  let completeTaskSpy: ReturnType<typeof vi.fn>;

  /**
   * Mounts `CareTaskExecutionPanel` with a task fixture and mocked `CareTaskService`.
   *
   * @param task - Initial care task DTO.
   * @returns {Promise<void>} Resolves once view stabilizes.
   */
  async function mountPanel(task: CareTaskDetailDto): Promise<void> {
    savingSig = signal(false);
    startTaskSpy = vi.fn().mockResolvedValue({
      ok: true,
      value: { id: TASK_ID, status: 'InProgress', rowVersion: 'rv-2' },
    } satisfies CareTaskResult<CareTaskActionResponseDto>);
    uploadPhotoSpy = vi.fn().mockResolvedValue({
      ok: true,
      value: {
        id: 'att-1',
        taskId: TASK_ID,
        fileName: 'proof.jpg',
        fileSize: 2048,
        contentType: 'image/jpeg',
        width: 800,
        height: 600,
        uploadedAt: '2026-11-27T01:00:00Z',
      },
    } satisfies CareTaskResult<AttachmentDto>);
    completeTaskSpy = vi.fn().mockResolvedValue({
      ok: true,
      value: { id: TASK_ID, status: 'Completed', rowVersion: 'rv-3' },
    } satisfies CareTaskResult<CareTaskActionResponseDto>);

    await TestBed.configureTestingModule({
      imports: [CareTaskExecutionPanel],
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
            startTask: startTaskSpy,
            uploadPhoto: uploadPhotoSpy,
            completeTask: completeTaskSpy,
          },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(CareTaskExecutionPanel);
    fixture.componentRef.setInput('detail', task);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  afterEach(() => {
    vi.restoreAllMocks();
    TestBed.resetTestingModule();
  });

  it('starts a Scheduled task (even when assigned to Worker) and emits taskMutated', async () => {
    await mountPanel(makeTask({ status: 'Scheduled', executionMethod: 'Worker' }));
    const mutated: string[] = [];
    fixture.componentInstance.taskMutated.subscribe((k) => mutated.push(k));

    expect(fixture.nativeElement.textContent).toContain('Start task');
    await fixture.componentInstance.onStartTask();
    expect(startTaskSpy).toHaveBeenCalledWith(TASK_ID, 'rv-1', expect.any(Function));
    expect(mutated).toEqual(['Care task started and is now in progress.']);
  });

  it('blocks worker completion and file actions even when called directly', async () => {
    await mountPanel(makeTask({ status: 'InProgress', executionMethod: 'Worker' }));
    const panel = fixture.componentInstance;
    const host: HTMLElement = fixture.nativeElement;
    expect(host.querySelector('input[type=file]')).toBeNull();
    expect(host.querySelector('form')).toBeNull();
    const input = document.createElement('input');
    input.type = 'file';
    Object.defineProperty(input, 'files', {
      value: [new File(['image'], 'proof.jpg', { type: 'image/jpeg' })],
    });
    input.onchange = (event) => panel.onPhotoFilesSelected(event);
    input.dispatchEvent(new Event('change'));
    panel.retryPhotoUpload('exec-photo-1');
    await panel.submitCompletion();
    expect(panel.completionForm.touched).toBe(false);
    expect(uploadPhotoSpy).not.toHaveBeenCalled();
    expect(completeTaskSpy).not.toHaveBeenCalled();
  });

  it('drops upload errors and prevents retry when a personal task changes to Worker', async () => {
    const task = makeTask({ status: 'InProgress' });
    await mountPanel(task);
    const host: HTMLElement = fixture.nativeElement;
    const input = host.querySelector('input[type=file]');
    if (!(input instanceof HTMLInputElement)) throw new Error('Missing photo input');
    uploadPhotoSpy.mockResolvedValueOnce({
      ok: false,
      error: { kind: 'forbidden', messageKey: 'Upload refused' },
    });
    Object.defineProperty(input, 'files', {
      value: [new File(['image'], 'proof.jpg', { type: 'image/jpeg' })],
    });
    input.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    expect(host.textContent).toContain('Upload refused');
    fixture.componentRef.setInput('detail', { ...task, executionMethod: 'Worker' });
    fixture.componentInstance.retryPhotoUpload('exec-photo-1');
    fixture.detectChanges();
    expect(uploadPhotoSpy).toHaveBeenCalledTimes(1);
    expect(fixture.componentInstance.hasUnsavedChanges()).toBe(false);
    fixture.componentRef.setInput('detail', task);
    fixture.detectChanges();
    expect(host.textContent).not.toContain('Upload refused');
    expect(host.textContent).not.toContain('proof.jpg');
  });

  it('clears personal drafts and ignores late completion after a version change', async () => {
    const task = makeTask({ status: 'InProgress' });
    await mountPanel(task);
    const panel = fixture.componentInstance;
    const host: HTMLElement = fixture.nativeElement;
    const input = host.querySelector('input[type=file]');
    if (!(input instanceof HTMLInputElement)) throw new Error('Missing photo input');
    Object.defineProperty(input, 'files', {
      value: [new File(['image'], 'proof.jpg', { type: 'image/jpeg' })],
    });
    input.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    panel.completionForm.controls.completionNotes.setValue('Old notes');
    const mutated = vi.fn();
    panel.taskMutated.subscribe(mutated);
    const pending = panel.submitCompletion();
    expect(completeTaskSpy).toHaveBeenCalledTimes(1);
    fixture.componentRef.setInput('detail', { ...task, rowVersion: 'rv-2' });
    fixture.detectChanges();
    await pending;
    expect(mutated).not.toHaveBeenCalled();
    expect(panel.completionForm.controls.completionNotes.value).toBe('');
    expect(host.textContent).not.toContain('proof.jpg');
    expect(panel.hasUnsavedChanges()).toBe(false);
  });

  it('blocks unsupported or oversized photo files client-side without calling uploadPhoto, revokes Blob URLs on remove/destroy, and keeps Idempotency-Key across retry', async () => {
    let urlSeq = 0;
    const createUrlSpy = vi
      .spyOn(URL, 'createObjectURL')
      .mockImplementation(() => `blob:preview-${++urlSeq}`);
    const revokeUrlSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);

    await mountPanel(makeTask({ status: 'InProgress' }));

    const fileInput = fixture.nativeElement.querySelector('#care-task-completion-photo-input');
    expect(fileInput instanceof HTMLInputElement).toBe(true);
    if (!(fileInput instanceof HTMLInputElement)) {
      return;
    }

    // 1) Invalid GIF + oversized file rejected before API call
    const badGif = new File([new Uint8Array([1, 2])], 'anim.gif', { type: 'image/gif' });
    const hugePng = new File([new Uint8Array([1, 2])], 'huge.png', { type: 'image/png' });
    Object.defineProperty(hugePng, 'size', { value: 10_000_001 });
    Object.defineProperty(fileInput, 'files', {
      configurable: true,
      value: [badGif, hugePng],
    });
    fileInput.dispatchEvent(new Event('change'));
    fixture.detectChanges();

    expect(uploadPhotoSpy).not.toHaveBeenCalled();
    expect(fixture.nativeElement.textContent).toContain(
      'Only static JPEG, PNG, and WEBP photos are supported.',
    );

    // 2) First attempt fails transiently (503) -> retry MUST reuse exact same Idempotency-Key
    uploadPhotoSpy.mockResolvedValueOnce({
      ok: false,
      error: {
        kind: 'storageUnavailable',
        messageKey: 'Photo storage service is temporarily unavailable. Try again.',
        fieldErrors: {},
        resourceErrors: {},
        unmappedErrors: [],
        uncertain: true,
      },
    });
    const validFile = new File([new Uint8Array([1, 2, 3])], 'tree.jpg', { type: 'image/jpeg' });
    Object.defineProperty(fileInput, 'files', {
      configurable: true,
      value: [validFile],
    });
    fileInput.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    fixture.detectChanges();

    expect(createUrlSpy).toHaveBeenCalledTimes(1);
    expect(uploadPhotoSpy).toHaveBeenCalledTimes(1);
    const firstKey = uploadPhotoSpy.mock.calls[0]?.[2];
    expect(typeof firstKey).toBe('string');

    uploadPhotoSpy.mockResolvedValueOnce({
      ok: true,
      value: {
        id: 'att-retry-ok',
        taskId: TASK_ID,
        fileName: 'tree.jpg',
        fileSize: 3,
        contentType: 'image/jpeg',
        width: 100,
        height: 100,
        uploadedAt: '2026-11-27T01:00:00Z',
      },
    });
    const retryBtn = Array.from<HTMLButtonElement>(
      fixture.nativeElement.querySelectorAll('button'),
    ).find((b) => b.textContent?.includes('Retry upload'));
    expect(retryBtn).toBeTruthy();
    retryBtn?.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(uploadPhotoSpy).toHaveBeenCalledTimes(2);
    expect(uploadPhotoSpy.mock.calls[1]?.[2]).toBe(firstKey);
    expect(fixture.componentInstance.hasUnsavedChanges()).toBe(true);

    // 3) Submit completion requires at least 1 photo; with att-retry-ok it submits and revokes URL
    fixture.componentInstance.completionForm.controls.completionNotes.setValue(
      'Pruned dead branches',
    );
    await fixture.componentInstance.submitCompletion();

    expect(completeTaskSpy).toHaveBeenCalledWith(
      TASK_ID,
      {
        photoAttachmentIds: ['att-retry-ok'],
        completionNotes: 'Pruned dead branches',
        rowVersion: 'rv-1',
      },
      expect.any(Function),
    );
    expect(revokeUrlSpy).toHaveBeenCalledWith('blob:preview-1');
  });

  it('requires at least 1 uploaded photo before submitting completion and revokes preview URLs on destroy', async () => {
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:destroy-check');
    const revokeUrlSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);

    await mountPanel(makeTask({ status: 'InProgress' }));

    await fixture.componentInstance.submitCompletion();
    fixture.detectChanges();
    expect(completeTaskSpy).not.toHaveBeenCalled();
    expect(fixture.nativeElement.textContent).toContain(
      'Upload at least one completion photo (maximum 10).',
    );

    const fileInput = fixture.nativeElement.querySelector('#care-task-completion-photo-input');
    if (!(fileInput instanceof HTMLInputElement)) {
      return;
    }
    const validPng = new File([new Uint8Array([4, 5])], 'leaf.png', { type: 'image/png' });
    Object.defineProperty(fileInput, 'files', {
      configurable: true,
      value: [validPng],
    });
    fileInput.dispatchEvent(new Event('change'));
    await fixture.whenStable();

    fixture.destroy();
    expect(revokeUrlSpy).toHaveBeenCalledWith('blob:destroy-check');
  });
});
