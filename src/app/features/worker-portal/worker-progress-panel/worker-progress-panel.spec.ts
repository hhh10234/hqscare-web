import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { WorkerProgressUpdateItemResponse as WorkerProgressUpdateItemDto } from '@api/models/worker-progress-update-item-response';
import { WorkerTaskDetailResponse as WorkerTaskDetailDto } from '@api/models/worker-task-detail-response';
import { AppMissingTranslationHandler } from '@core/i18n/app-missing-translation.handler';
import { MissingTranslationHandler, provideTranslateService } from '@ngx-translate/core';
import { describe, expect, it, vi } from 'vitest';
import { WorkerCommitUnknownInfo, WorkerPortalParsedError } from '../models/worker-portal.model';
import { WorkerPortalFacadeService } from '../services/worker-portal-facade.service';
import { WorkerProgressPanel } from './worker-progress-panel';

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

describe('WorkerProgressPanel', () => {
  it('locks form when Scheduled, preserves note draft on 409 conflict, and triggers verify on CommitUnknown', async () => {
    const taskDetailSig = signal<WorkerTaskDetailDto | null>({
      id: 'task-1',
      executionDate: '2026-11-27',
      notes: null,
      reworkReason: null,
      rowVersion: 'rv-1',
      startedAt: null,
      status: 'Scheduled',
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
    const conflictKeySig = signal<string | null>(null);
    const commitUnknownSig = signal<WorkerCommitUnknownInfo | null>(null);
    const submitProgressSpy = vi.fn().mockResolvedValue(false);
    const refreshDetailSpy = vi.fn().mockResolvedValue(undefined);
    const verifyCommitSpy = vi.fn().mockResolvedValue(undefined);

    await TestBed.configureTestingModule({
      imports: [WorkerProgressPanel],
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
            taskDetail: taskDetailSig,
            taskLoading: signal(false),
            progressItems: signal<WorkerProgressUpdateItemDto[]>([]),
            progressMeta: signal({ pageNumber: 1, pageSize: 12, totalCount: 0, totalPages: 0 }),
            progressLoading: signal(false),
            progressSubmitting: signal(false),
            progressError: signal<WorkerPortalParsedError | null>(null),
            progressConflictKey: conflictKeySig,
            progressCommitUnknown: commitUnknownSig,
            submitProgressUpdate: submitProgressSpy,
            refreshTaskDetail: refreshDetailSpy,
            verifyAfterProgressCommitUnknown: verifyCommitSpy,
            loadProgressUpdatesPage: vi.fn().mockResolvedValue(undefined),
          },
        },
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(WorkerProgressPanel);
    fixture.detectChanges();
    const root = getRootElement(fixture);
    expect(root.textContent).toContain(
      'Progress updates can only be submitted while the care task is in progress.',
    );

    // Transition to InProgress and test 409 draft preservation
    const initialDetail = taskDetailSig();
    if (!initialDetail) {
      throw new Error('Expected initial detail fixture.');
    }
    taskDetailSig.set({
      ...initialDetail,
      status: 'InProgress',
    });
    fixture.detectChanges();

    const textarea = root.querySelector('textarea[name="note"]');
    if (!(textarea instanceof HTMLTextAreaElement)) {
      throw new Error('Missing progress textarea.');
    }
    textarea.value = 'Draft note surviving 409';
    textarea.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    conflictKeySig.set('Concurrency conflict. Please try again.');
    root.querySelector('form')?.dispatchEvent(new Event('submit'));
    fixture.detectChanges();
    expect(textarea.value).toBe('Draft note surviving 409');

    const reloadBtn = Array.from(root.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Reload latest task version'),
    );
    reloadBtn?.click();
    expect(refreshDetailSpy).toHaveBeenCalledTimes(1);

    conflictKeySig.set(null);
    commitUnknownSig.set({
      mutation: 'createProgress',
      messageKey:
        'The server action outcome could not be confirmed. Refresh status before retrying.',
    });
    fixture.detectChanges();
    const verifyBtn = Array.from(root.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Check progress & sync task status'),
    );
    verifyBtn?.click();
    expect(verifyCommitSpy).toHaveBeenCalledTimes(1);

    // Valid progress submission resets note on success
    commitUnknownSig.set(null);
    fixture.detectChanges();
    await fixture.whenStable();
    submitProgressSpy.mockResolvedValueOnce(true);
    textarea.value = 'Valid update';
    textarea.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    const submitBtn = Array.from(root.querySelectorAll('button[type="submit"]'))[0];
    if (!(submitBtn instanceof HTMLButtonElement)) {
      throw new Error('Missing submit button.');
    }
    submitBtn.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(submitProgressSpy).toHaveBeenCalledWith('Valid update', 'None');
  });
});
