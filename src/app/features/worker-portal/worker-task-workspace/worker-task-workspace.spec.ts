import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { WorkerCompletionHistoryItemResponse as WorkerCompletionHistoryItemDto } from '@api/models/worker-completion-history-item-response';
import { WorkerProgressUpdateItemResponse as WorkerProgressUpdateItemDto } from '@api/models/worker-progress-update-item-response';
import { WorkerResourceItemResponse as WorkerResourceItemDto } from '@api/models/worker-resource-item-response';
import { WorkerTargetPlantItemResponse as WorkerTargetPlantItemDto } from '@api/models/worker-target-plant-item-response';
import { WorkerTaskDetailResponse as WorkerTaskDetailDto } from '@api/models/worker-task-detail-response';
import { AppMissingTranslationHandler } from '@core/i18n/app-missing-translation.handler';
import { MissingTranslationHandler, provideTranslateService } from '@ngx-translate/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  WorkerCommitUnknownInfo,
  WorkerCurrentCompletionView,
  WorkerHistoryDetailView,
  WorkerPhotoQueueItem,
  WorkerPortalParsedError,
} from '../models/worker-portal.model';
import { WorkerPortalFacadeService } from '../services/worker-portal-facade.service';
import { WorkerTaskWorkspace } from './worker-task-workspace';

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

/**
 * Builds a minimal `WorkerTaskDetailDto` fixture for task workspace unit tests.
 *
 * @param {string} taskType - Backend `CareTaskType` string.
 * @returns {WorkerTaskDetailDto} Care task detail DTO.
 */
function makeTaskDetail(taskType: string): WorkerTaskDetailDto {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    executionDate: '2026-11-30',
    notes: null,
    reworkReason: null,
    rowVersion: 'rv-1',
    startedAt: '2026-11-30T07:00:00Z',
    status: 'InProgress',
    target: {
      scope: 'Zone',
      zoneName: 'Zone A',
      rowName: null,
      plantCode: null,
      targetZoneId: '22222222-2222-4222-8222-222222222222',
      targetRowId: null,
      targetPlantId: null,
    },
    taskType,
    workInstructions: 'Prune damaged branches',
  };
}

class MockResizeObserver {
  observe = vi.fn();
  unobserve = vi.fn();
  disconnect = vi.fn();
}

describe('WorkerTaskWorkspace', () => {
  beforeEach(() => {
    if (typeof globalThis.ResizeObserver === 'undefined') {
      vi.stubGlobal('ResizeObserver', MockResizeObserver);
    }
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('maps OpenAPI Corrective taskType to WorkerPortal.TaskType.CorrectiveCare instead of RoutineCare fallback', async () => {
    const task = makeTaskDetail('Corrective');
    const taskDetailSig = signal<WorkerTaskDetailDto | null>(task);
    const retryTaskRead = vi.fn().mockResolvedValue(undefined);
    const taskError = signal<WorkerPortalParsedError | null>(null);

    await TestBed.configureTestingModule({
      imports: [WorkerTaskWorkspace],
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
            session: {
              sessionGeneration: signal(1),
              taskPrincipal: signal({ taskId: task.id }),
            },
            taskDetail: taskDetailSig,
            taskLoading: signal(false),
            taskError,
            canRetryWorkspaceRead: (error: WorkerPortalParsedError) => error.kind === 'unavailable',
            resources: signal<WorkerResourceItemDto[]>([]),
            resourcesMeta: signal({ pageNumber: 1, pageSize: 12, totalCount: 0, totalPages: 0 }),
            resourcesLoading: signal(false),
            resourcesError: signal<WorkerPortalParsedError | null>(null),
            targetPlants: signal<WorkerTargetPlantItemDto[]>([]),
            targetPlantsMeta: signal({ pageNumber: 1, pageSize: 12, totalCount: 0, totalPages: 0 }),
            targetPlantsLoading: signal(false),
            targetPlantsError: signal<WorkerPortalParsedError | null>(null),
            progressItems: signal<WorkerProgressUpdateItemDto[]>([]),
            progressMeta: signal({ pageNumber: 1, pageSize: 12, totalCount: 0, totalPages: 0 }),
            progressLoading: signal(false),
            progressSubmitting: signal(false),
            progressError: signal<WorkerPortalParsedError | null>(null),
            progressConflictKey: signal<string | null>(null),
            progressCommitUnknown: signal<WorkerCommitUnknownInfo | null>(null),
            photoQueue: signal<WorkerPhotoQueueItem[]>([]),
            photoSelectionMessageKey: signal<string | null>(null),
            completeSubmitting: signal(false),
            completeError: signal<WorkerPortalParsedError | null>(null),
            completeCommitUnknown: signal<WorkerCommitUnknownInfo | null>(null),
            completeConflictKey: signal<string | null>(null),
            currentCompletion: signal<WorkerCurrentCompletionView | null>(null),
            currentCompletionLoading: signal(false),
            currentCompletionError: signal<WorkerPortalParsedError | null>(null),
            currentCompletionAbsent: signal(false),
            historyItems: signal<WorkerCompletionHistoryItemDto[]>([]),
            historyMeta: signal({ pageNumber: 1, pageSize: 12, totalCount: 0, totalPages: 0 }),
            historyLoading: signal(false),
            historyError: signal<WorkerPortalParsedError | null>(null),
            selectedHistoryDetail: signal<WorkerHistoryDetailView | null>(null),
            retryTaskRead,
            loadResourcesPage: vi.fn().mockResolvedValue(undefined),
            loadTargetPlantsPage: vi.fn().mockResolvedValue(undefined),
            loadProgressUpdatesPage: vi.fn().mockResolvedValue(undefined),
            submitProgressUpdate: vi.fn().mockResolvedValue(false),
            verifyAfterProgressCommitUnknown: vi.fn().mockResolvedValue(undefined),
            addAndUploadPhotos: vi.fn().mockResolvedValue(undefined),
            retryPhotoUpload: vi.fn().mockResolvedValue(undefined),
            removeQueuedPhoto: vi.fn(),
            submitCompleteTask: vi.fn().mockResolvedValue(false),
            verifyAfterCompleteCommitUnknown: vi.fn().mockResolvedValue(undefined),
            loadCurrentCompletion: vi.fn().mockResolvedValue(undefined),
            loadCurrentCompletionPhotosPage: vi.fn().mockResolvedValue(undefined),
            loadCompletionHistoryPage: vi.fn().mockResolvedValue(undefined),
            openHistoryDetail: vi.fn().mockResolvedValue(undefined),
            closeHistoryDetail: vi.fn(),
          },
        },
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(WorkerTaskWorkspace);
    fixture.detectChanges();
    const root = getRootElement(fixture);

    const heading = root.querySelector('h1');
    expect(heading?.textContent?.trim()).toBe('WorkerPortal.TaskType.CorrectiveCare');
    expect(heading?.textContent).not.toContain('WorkerPortal.TaskType.RoutineCare');

    taskDetailSig.set(makeTaskDetail('AbnormalFindingFix'));
    fixture.detectChanges();
    expect(root.querySelector('h1')?.textContent?.trim()).toBe(
      'WorkerPortal.TaskType.AbnormalFindingFix',
    );
    const summary = root.querySelector('section');
    expect(summary?.querySelector('.pi-refresh')).toBeNull();
    taskDetailSig.set(null);
    taskError.set({
      kind: 'unavailable',
      messageKey: 'Task is temporarily unavailable.',
      traceId: 'task-read-trace',
      retryAfterSeconds: null,
      fieldErrors: {},
      status: 503,
    });
    await fixture.whenStable();
    expect(summary?.textContent).not.toContain('task-read-trace');
    const retry = Array.from(summary?.querySelectorAll('button') ?? []).find(
      (button) => button.textContent?.trim() === 'Retry',
    );
    expect(retry).toBeDefined();
    retry?.click();
    expect(retryTaskRead).toHaveBeenCalledTimes(1);
  });
});
