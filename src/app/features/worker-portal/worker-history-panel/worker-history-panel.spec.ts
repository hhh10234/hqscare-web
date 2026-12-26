import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { WorkerCompletionHistoryItemResponse as WorkerCompletionHistoryItemDto } from '@api/models/worker-completion-history-item-response';
import { AppMissingTranslationHandler } from '@core/i18n/app-missing-translation.handler';
import { MissingTranslationHandler, provideTranslateService } from '@ngx-translate/core';
import { describe, expect, it, vi } from 'vitest';
import {
  WorkerCurrentCompletionView,
  WorkerHistoryDetailView,
  WorkerPortalParsedError,
} from '../models/worker-portal.model';
import { WorkerPortalFacadeService } from '../services/worker-portal-facade.service';
import { WorkerHistoryPanel } from './worker-history-panel';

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

describe('WorkerHistoryPanel', () => {
  /**
   * Mounts the real timeline with independently controllable read lanes.
   * @returns {Promise<object>} A fixture and its observable facade state.
   */
  async function setup() {
    const selectedHistoryDetail = signal<WorkerHistoryDetailView | null>(null);
    const openDetailSpy = vi.fn(async (item: WorkerCompletionHistoryItemDto, page: number) => {
      selectedHistoryDetail.set({
        item,
        completionNotesText: 'Previous notes',
        reworkReasonText: 'Missing evidence',
        photos: currentSig()?.photos ?? [],
        photoPageNumber: page,
        photoTotalCount: 1,
        photoTotalPages: 1,
        loading: false,
      });
    });
    const closeDetailSpy = vi.fn(() => selectedHistoryDetail.set(null));
    const loadCurrentSpy = vi.fn().mockResolvedValue(undefined);
    const loadHistorySpy = vi.fn().mockResolvedValue(undefined);
    const historyItem: WorkerCompletionHistoryItemDto = {
      completedAt: '2026-11-27T08:00:00Z',
      completedByWorkerId: 'w-1',
      completionNotes: { isNull: false, chunkCount: 1 },
      historyOrdinal: 0,
      photoCount: 1,
      reworkReason: { isNull: false, chunkCount: 1 },
      reworkRequestedAt: '2026-11-27T09:00:00Z',
    };

    const currentSig = signal<WorkerCurrentCompletionView | null>({
      dto: {
        completedAt: '2026-11-27T10:00:00Z',
        completedByWorkerId: 'w-1',
        completionNotes: { isNull: false, chunkCount: 1 },
        photoCount: 1,
        reworkReason: { isNull: true, chunkCount: 0 },
      },
      historyRowVersion: 'hrv-1',
      completionNotesText: 'Assembled completion summary',
      reworkReasonText: null,
      photos: [
        {
          item: {
            id: 'photo-1',
            contentType: 'image/jpeg',
            downloadUrl: 'https://secret-direct-url/never-use-in-img-src',
            fileName: 'proof-current.jpg',
            fileSize: 1024,
            photoOrdinal: 0,
            uploadedAt: '2026-11-27T10:00:00Z',
          },
          blobUrl: 'blob:protected-current-1',
          loading: false,
          error: null,
        },
      ],
      photoPageNumber: 1,
      photoTotalCount: 1,
      photoTotalPages: 1,
      loadingDetails: false,
    });

    const currentCompletionError = signal<WorkerPortalParsedError | null>(null);
    const historyError = signal<WorkerPortalParsedError | null>(null);

    const historyItems = signal([historyItem]);
    const historyMeta = signal({ pageNumber: 1, pageSize: 12, totalCount: 1, totalPages: 1 });
    const historyRowVersion = signal<string | null>('hrv-1');
    const currentCompletionAbsent = signal(false);
    const currentCompletionLoading = signal(false);
    const sessionGeneration = signal(1);
    const taskPrincipal = signal<{ taskId: string } | null>({ taskId: 'task-a' });
    const progressSubmitting = signal(false);
    const completeSubmitting = signal(false);
    const photoQueue = signal<{ status: string }[]>([]);
    await TestBed.configureTestingModule({
      imports: [WorkerHistoryPanel],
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
            session: { sessionGeneration, taskPrincipal },
            progressSubmitting,
            completeSubmitting,
            photoQueue,
            currentCompletion: currentSig,
            currentCompletionLoading,
            currentCompletionError,
            canRetryWorkspaceRead: (error: WorkerPortalParsedError) => error.kind === 'unavailable',
            currentCompletionAbsent,
            historyItems,
            historyMeta,
            historyRowVersion,
            historyLoading: signal(false),
            historyError,
            selectedHistoryDetail,
            retryCurrentCompletionRead: loadCurrentSpy,
            loadCurrentCompletionPhotosPage: vi.fn().mockResolvedValue(undefined),
            retryHistoryRead: loadHistorySpy,
            openHistoryDetail: openDetailSpy,
            closeHistoryDetail: closeDetailSpy,
          },
        },
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(WorkerHistoryPanel);
    await fixture.whenStable();
    const root = getRootElement(fixture);

    return {
      sessionGeneration,
      taskPrincipal,
      progressSubmitting,
      completeSubmitting,
      photoQueue,
      selectedHistoryDetail,
      fixture,
      root,
      currentSig,
      historyItem,
      historyItems,
      historyMeta,
      historyRowVersion,
      currentCompletionAbsent,
      currentCompletionLoading,
      currentCompletionError,
      historyError,
      openDetailSpy,
      closeDetailSpy,
      loadCurrentSpy,
      loadHistorySpy,
    };
  }

  const emptyText = 'No completion report has been submitted for this task yet.';
  const failure: WorkerPortalParsedError = {
    kind: 'unavailable',
    messageKey: 'Unavailable',
    status: 503,
    traceId: 'hidden-1',
    retryAfterSeconds: null,
    fieldErrors: {},
  };

  it('requires both successful reads before showing a single empty state', async () => {
    const {
      root,
      fixture,
      currentSig,
      currentCompletionAbsent,
      historyItems,
      historyMeta,
      historyRowVersion,
      historyError,
    } = await setup();
    currentSig.set(null);
    historyItems.set([]);
    historyMeta.update((meta) => ({ ...meta, totalCount: 0, totalPages: 0 }));
    await fixture.whenStable();
    expect(root.textContent).not.toContain(emptyText);
    historyRowVersion.set(null);
    currentCompletionAbsent.set(true);
    await fixture.whenStable();
    expect(root.textContent).not.toContain(emptyText);
    historyRowVersion.set('v2');
    historyError.set(failure);
    await fixture.whenStable();
    expect(root.textContent).not.toContain(emptyText);
    historyError.set(null);
    await fixture.whenStable();
    expect(root.textContent?.split(emptyText)).toHaveLength(2);
  });

  it('merges equivalent errors and retries both failed reads without exposing trace identifiers', async () => {
    const {
      fixture,
      root,
      currentSig,
      currentCompletionError,
      historyError,
      loadCurrentSpy,
      loadHistorySpy,
    } = await setup();
    currentSig.set(null);
    currentCompletionError.set(failure);
    historyError.set({ ...failure, traceId: 'hidden-2' });
    await fixture.whenStable();
    expect(root.querySelectorAll('p-message')).toHaveLength(1);
    expect(root.textContent?.split('Unavailable')).toHaveLength(2);
    expect(root.outerHTML).not.toMatch(/hidden-[12]/);
    expect(root.textContent).not.toContain(emptyText);
    const retries = Array.from(root.querySelectorAll('button')).filter(
      (button) => button.textContent?.trim() === 'Retry',
    );
    expect(retries).toHaveLength(1);
    retries[0].click();
    expect(loadCurrentSpy).toHaveBeenCalledTimes(1);
    expect(loadHistorySpy).toHaveBeenCalledTimes(1);
    currentCompletionError.set({ ...failure, kind: 'unknown' });
    await fixture.whenStable();
    Array.from(root.querySelectorAll('button'))
      .find((button) => button.textContent?.trim() === 'Retry')
      ?.click();
    expect(loadCurrentSpy).toHaveBeenCalledTimes(1);
    expect(loadHistorySpy).toHaveBeenCalledTimes(2);
  });

  it('orders by ordinal, waits for confirmed absence and respects collapse and pagination', async () => {
    const {
      root,
      fixture,
      currentSig,
      historyItem,
      historyItems,
      historyMeta,
      currentCompletionAbsent,
      currentCompletionLoading,
      openDetailSpy,
      closeDetailSpy,
    } = await setup();
    const newest = { ...historyItem, historyOrdinal: 7 };
    historyItems.set([historyItem, newest, { ...newest }]);
    await fixture.whenStable();
    const rows = root.querySelectorAll('ol > li');
    expect(rows).toHaveLength(3);
    expect(rows[0].textContent).toContain('Current completion report');
    expect(rows[1].textContent).toContain('Submission #8');
    expect(rows[2].textContent).toContain('Submission #1');
    expect(openDetailSpy).not.toHaveBeenCalled();
    currentSig.set(null);
    currentCompletionLoading.set(true);
    await fixture.whenStable();
    expect(openDetailSpy).not.toHaveBeenCalled();
    currentCompletionLoading.set(false);
    await fixture.whenStable();
    expect(openDetailSpy).not.toHaveBeenCalled();
    currentCompletionAbsent.set(true);
    await fixture.whenStable();
    expect(openDetailSpy).toHaveBeenCalledExactlyOnceWith(newest, 1);
    const button = rows[1].querySelector('button');
    expect(button?.getAttribute('aria-expanded')).toBe('true');
    expect(button?.tabIndex).toBe(0);
    expect(
      rows[1].querySelector('#' + button?.getAttribute('aria-controls'))?.textContent,
    ).toContain('Missing evidence');
    expect(rows[1].textContent).toContain('Rework requested at');
    button?.click();
    await fixture.whenStable();
    expect(closeDetailSpy).toHaveBeenCalledOnce();
    expect(button?.getAttribute('aria-expanded')).toBe('false');
    expect(root.textContent).not.toContain('Missing evidence');
    historyMeta.update((meta) => ({ ...meta, pageNumber: 2, totalPages: 2, totalCount: 14 }));
    await fixture.whenStable();
    expect(openDetailSpy).toHaveBeenCalledOnce();
  });

  it('waits for all writes and a principal, then remembers collapse per session and task', async () => {
    const {
      fixture,
      root,
      currentSig,
      currentCompletionAbsent,
      historyItems,
      historyItem,
      progressSubmitting,
      completeSubmitting,
      photoQueue,
      taskPrincipal,
      sessionGeneration,
      openDetailSpy,
      selectedHistoryDetail,
      historyMeta,
    } = await setup();
    const first = { ...historyItem, photoCount: 0 };
    historyItems.set([first]);
    currentSig.set(null);
    currentCompletionAbsent.set(true);
    progressSubmitting.set(true);
    await fixture.whenStable();
    expect(openDetailSpy).not.toHaveBeenCalled();
    progressSubmitting.set(false);
    completeSubmitting.set(true);
    await fixture.whenStable();
    expect(openDetailSpy).not.toHaveBeenCalled();
    completeSubmitting.set(false);
    photoQueue.set([{ status: 'uploading' }]);
    await fixture.whenStable();
    expect(openDetailSpy).not.toHaveBeenCalled();
    photoQueue.set([]);
    taskPrincipal.set(null);
    await fixture.whenStable();
    expect(openDetailSpy).not.toHaveBeenCalled();
    taskPrincipal.set({ taskId: 'task-a' });
    await fixture.whenStable();
    expect(openDetailSpy).toHaveBeenCalledExactlyOnceWith(first, 1);
    const button = root.querySelector<HTMLButtonElement>('button[aria-controls="worker-report-0"]');
    expect(button?.textContent).toContain('Submission #1');
    expect(button?.textContent).toContain('Photos: 0');
    expect(root.querySelector('img')).toBeNull();
    button?.focus();
    button?.click();
    await fixture.whenStable();
    expect(document.activeElement).toBe(button);
    expect(button?.getAttribute('aria-expanded')).toBe('false');
    historyMeta.update((meta) => ({ ...meta, pageNumber: 2 }));
    await fixture.whenStable();
    historyMeta.update((meta) => ({ ...meta, pageNumber: 1 }));
    await fixture.whenStable();
    expect(openDetailSpy).toHaveBeenCalledOnce();
    sessionGeneration.update((value) => value + 1);
    await fixture.whenStable();
    expect(openDetailSpy).toHaveBeenCalledTimes(2);
    selectedHistoryDetail.set(null);
    taskPrincipal.set({ taskId: 'task-b' });
    await fixture.whenStable();
    expect(openDetailSpy).toHaveBeenCalledTimes(3);
  });

  it('opens exactly once when the write ends without any list change', async () => {
    const {
      fixture,
      currentSig,
      currentCompletionAbsent,
      completeSubmitting,
      historyItem,
      openDetailSpy,
    } = await setup();
    completeSubmitting.set(true);
    currentSig.set(null);
    currentCompletionAbsent.set(true);
    await fixture.whenStable();
    expect(openDetailSpy).not.toHaveBeenCalled();
    completeSubmitting.set(false);
    await fixture.whenStable();
    expect(openDetailSpy).toHaveBeenCalledExactlyOnceWith(historyItem, 1);
  });

  it('does not loop or consume a rejected open before a fresh list arrives', async () => {
    const {
      fixture,
      currentSig,
      currentCompletionAbsent,
      historyItems,
      historyItem,
      openDetailSpy,
    } = await setup();
    openDetailSpy.mockResolvedValueOnce(undefined);
    currentSig.set(null);
    currentCompletionAbsent.set(true);
    await fixture.whenStable();
    expect(openDetailSpy).toHaveBeenCalledOnce();
    historyItems.set([{ ...historyItem }]);
    await fixture.whenStable();
    expect(openDetailSpy).toHaveBeenCalledTimes(2);
  });

  it('renders protected photos ONLY via blob URLs and wires inline history details', async () => {
    const {
      root,
      fixture,
      historyItem,
      openDetailSpy,
      currentCompletionError,
      historyError,
      loadCurrentSpy,
      loadHistorySpy,
      historyMeta,
      closeDetailSpy,
    } = await setup();
    expect(root.textContent).toContain('Assembled completion summary');
    const imgs = Array.from(root.querySelectorAll('img'));
    expect(imgs).toHaveLength(1);
    expect(imgs[0].getAttribute('src')).toBe('blob:protected-current-1');
    expect(root.innerHTML).not.toContain('https://secret-direct-url/never-use-in-img-src');

    const viewBtn = Array.from(root.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Submission #1'),
    );
    viewBtn?.focus();
    viewBtn?.click();
    expect(openDetailSpy).toHaveBeenCalledWith(historyItem, 1);

    await fixture.whenStable();
    expect(document.activeElement).toBe(viewBtn);
    expect(root.querySelector('[id="worker-report-0"] img')?.getAttribute('src')).toBe(
      'blob:protected-current-1',
    );
    expect(root.innerHTML).not.toContain('https://secret-direct-url/never-use-in-img-src');
    expect(root.textContent).toContain('Previous notes');
    expect(root.querySelector('p-dialog')).toBeNull();

    /** Returns all controls currently mounted in the panel.
     * @returns {HTMLButtonElement[]} Rendered buttons.
     */
    const buttons = () => Array.from(root.querySelectorAll('button'));
    expect(buttons().some((button) => /refresh|retry|pi-refresh/i.test(button.outerHTML))).toBe(
      false,
    );
    currentCompletionError.set({
      kind: 'unavailable',
      messageKey: 'Could not load report.',
      traceId: 'current-report-read',
      retryAfterSeconds: null,
      fieldErrors: {},
      status: 503,
    });
    await fixture.whenStable();
    expect(root.textContent).toContain('Could not load report.');
    expect(root.outerHTML).not.toContain('current-report-read');
    buttons()
      .find((button) => button.textContent?.trim() === 'Retry')
      ?.click();
    expect(loadCurrentSpy).toHaveBeenCalledTimes(1);
    expect(loadHistorySpy).not.toHaveBeenCalled();

    currentCompletionError.set(null);
    historyError.set({
      kind: 'unavailable',
      messageKey: 'Could not load history.',
      traceId: 'history-list-read',
      retryAfterSeconds: null,
      fieldErrors: {},
      status: 503,
    });
    await fixture.whenStable();
    expect(root.textContent).toContain('Could not load history.');
    expect(root.outerHTML).not.toContain('history-list-read');
    buttons()
      .find((button) => button.textContent?.trim() === 'Retry')
      ?.click();
    expect(loadCurrentSpy).toHaveBeenCalledTimes(1);
    expect(loadHistorySpy).toHaveBeenCalledTimes(1);
    historyMeta.update((meta) => ({ ...meta, pageNumber: 2, totalPages: 2, totalCount: 14 }));
    await fixture.whenStable();
    expect(root.textContent).not.toContain('Assembled completion summary');
    fixture.destroy();
    expect(closeDetailSpy).toHaveBeenCalledOnce();
  });
});
