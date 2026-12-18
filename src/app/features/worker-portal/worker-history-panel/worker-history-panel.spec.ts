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
  it('renders protected photos ONLY via blob: URLs (never direct downloadUrl) and wires history detail dialog', async () => {
    const openDetailSpy = vi.fn().mockResolvedValue(undefined);
    const closeDetailSpy = vi.fn();
    const loadCurrentSpy = vi.fn().mockResolvedValue(undefined);
    const loadHistorySpy = vi.fn().mockResolvedValue(undefined);
    const historyItem: WorkerCompletionHistoryItemDto = {
      completedAt: '2026-11-27T08:00:00Z',
      completedByWorkerId: 'w-1',
      completionNotes: { isNull: false, chunkCount: 1 },
      historyOrdinal: 1,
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
            photoOrdinal: 1,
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
            currentCompletion: currentSig,
            currentCompletionLoading: signal(false),
            currentCompletionError,
            canRetryWorkspaceRead: (error: WorkerPortalParsedError) => error.kind === 'unavailable',
            currentCompletionAbsent: signal(false),
            historyItems: signal([historyItem]),
            historyMeta: signal({ pageNumber: 1, pageSize: 12, totalCount: 1, totalPages: 1 }),
            historyLoading: signal(false),
            historyError,
            selectedHistoryDetail: signal<WorkerHistoryDetailView | null>(null),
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
    fixture.detectChanges();
    const root = getRootElement(fixture);

    expect(root.textContent).toContain('Assembled completion summary');
    const imgs = Array.from(root.querySelectorAll('img'));
    expect(imgs).toHaveLength(1);
    expect(imgs[0].getAttribute('src')).toBe('blob:protected-current-1');
    expect(root.innerHTML).not.toContain('https://secret-direct-url/never-use-in-img-src');

    const viewBtn = Array.from(root.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('View details'),
    );
    viewBtn?.click();
    expect(openDetailSpy).toHaveBeenCalledWith(historyItem, 1);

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
    expect(root.textContent).toContain('current-report-read');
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
    expect(root.textContent).toContain('history-list-read');
    buttons()
      .find((button) => button.textContent?.trim() === 'Retry')
      ?.click();
    expect(loadCurrentSpy).toHaveBeenCalledTimes(1);
    expect(loadHistorySpy).toHaveBeenCalledTimes(1);
  });
});
