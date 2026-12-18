import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { WorkerTaskDetailResponse as WorkerTaskDetailDto } from '@api/models/worker-task-detail-response';
import { AppMissingTranslationHandler } from '@core/i18n/app-missing-translation.handler';
import { MissingTranslationHandler, provideTranslateService } from '@ngx-translate/core';
import { describe, expect, it, vi } from 'vitest';
import { WorkerPhotoQueueItem, WorkerPortalParsedError } from '../models/worker-portal.model';
import { WorkerPortalFacadeService } from '../services/worker-portal-facade.service';
import { WorkerCompletionPanel } from './worker-completion-panel';

/**
 * Safely narrows Angular fixture nativeElement without type assertions.
 *
 * @param {ComponentFixture<T>} fixture - Component fixture under test.
 * @returns {HTMLElement} Verified HTML root element.
 */
function getRootElement<T>(fixture: ComponentFixture<T>): HTMLElement {
  const el: unknown = fixture.nativeElement;
  if (!(el instanceof HTMLElement)) {
    throw new Error('Expected HTMLElement root element.');
  }
  return el;
}

describe('WorkerCompletionPanel', () => {
  it('enforces photo readiness, wires retry/remove/notes validation, and triggers submitCompleteTask', async () => {
    const queueSig = signal<WorkerPhotoQueueItem[]>([]);
    const submitCompleteSpy = vi.fn().mockResolvedValue(true);
    const removeSpy = vi.fn();
    const retrySpy = vi.fn().mockResolvedValue(undefined);
    const detailSig = signal<WorkerTaskDetailDto | null>({
      id: 'task-1',
      executionDate: '2026-11-27',
      notes: null,
      reworkReason: null,
      rowVersion: 'rv-1',
      startedAt: '2026-11-27T07:00:00Z',
      status: 'InProgress',
      target: {
        scope: 'Orchard',
        zoneName: null,
        rowName: null,
        plantCode: null,
        targetZoneId: null,
        targetRowId: null,
        targetPlantId: null,
      },
      taskType: 'RoutineCare',
      workInstructions: null,
    });

    await TestBed.configureTestingModule({
      imports: [WorkerCompletionPanel],
      providers: [
        provideTranslateService({
          missingTranslationHandler: {
            provide: MissingTranslationHandler,
            useClass: AppMissingTranslationHandler,
          },
        }),
        {
          provide: WorkerPortalFacadeService,
          useValue: {
            taskDetail: detailSig,
            taskLoading: signal(false),
            currentCompletionLoading: signal(false),
            photoQueue: queueSig,
            photoSelectionMessageKey: signal<string | null>(null),
            completeSubmitting: signal(false),
            completeError: signal<WorkerPortalParsedError | null>(null),
            completeCommitUnknown: signal(null),
            completeConflictKey: signal<string | null>(null),
            addAndUploadPhotos: vi.fn().mockResolvedValue(undefined),
            retryPhotoUpload: retrySpy,
            removeQueuedPhoto: removeSpy,
            submitCompleteTask: submitCompleteSpy,
            refreshTaskDetail: vi.fn().mockResolvedValue(undefined),
            verifyAfterCompleteCommitUnknown: vi.fn().mockResolvedValue(undefined),
          },
        },
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(WorkerCompletionPanel);
    fixture.detectChanges();
    const root = getRootElement(fixture);

    const findSubmitBtn = (): HTMLButtonElement | undefined =>
      Array.from(root.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Submit completion report'),
      );

    expect(findSubmitBtn()?.disabled).toBe(true);

    const file = new File([new Uint8Array([1, 2])], 'done.jpg', { type: 'image/jpeg' });
    queueSig.set([
      {
        clientId: 'wp-photo-1',
        file,
        fileName: 'done.jpg',
        fileSize: 2,
        contentType: 'image/jpeg',
        idempotencyKey: 'idem-1',
        status: 'commitUnknown',
        attachment: null,
        previewUrl: 'blob:local-preview-1',
        error: null,
      },
    ]);
    fixture.detectChanges();

    const retryBtn = Array.from(root.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Retry upload'),
    );
    retryBtn?.click();
    expect(retrySpy).toHaveBeenCalledWith('wp-photo-1');

    queueSig.set([
      {
        clientId: 'wp-photo-1',
        file,
        fileName: 'done.jpg',
        fileSize: 2,
        contentType: 'image/jpeg',
        idempotencyKey: 'idem-1',
        status: 'uploaded',
        attachment: {
          id: 'att-1',
          taskId: 'task-1',
          fileName: 'done.jpg',
          contentType: 'image/jpeg',
          fileSize: 2,
          width: 100,
          height: 100,
          downloadUrl: '/api/worker-portal/tasks/task-1/photos/att-1',
          uploadedAt: '2026-11-27T08:00:00Z',
        },
        previewUrl: 'blob:local-preview-1',
        error: null,
      },
    ]);
    fixture.detectChanges();
    expect(findSubmitBtn()?.disabled).toBe(false);

    const notesEl = root.querySelector('textarea[name="completionNotes"]');
    if (!(notesEl instanceof HTMLTextAreaElement)) {
      throw new Error('Missing completionNotes textarea.');
    }
    notesEl.value = 'x'.repeat(501);
    notesEl.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    findSubmitBtn()?.click();
    fixture.detectChanges();
    expect(submitCompleteSpy).not.toHaveBeenCalled();
    expect(root.textContent).toContain('Completion notes must not exceed 500 characters.');

    notesEl.value = 'Done cleanly';
    notesEl.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    findSubmitBtn()?.click();
    expect(submitCompleteSpy).toHaveBeenCalledWith('Done cleanly');

    const removeBtn = Array.from(root.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Remove photo'),
    );
    removeBtn?.click();
    expect(removeSpy).toHaveBeenCalledWith('wp-photo-1');
  });
});
