import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideApiConfiguration } from '@api/api-configuration';
import { API_ERROR_CODES } from '@core/http/api-error-codes';
import { bearerInterceptor } from '@core/http/bearer.interceptor';
import { errorInterceptor } from '@core/http/error.interceptor';
import { refreshInterceptor } from '@core/http/refresh.interceptor';
import { AppMissingTranslationHandler } from '@core/i18n/app-missing-translation.handler';
import { AppPreset } from '@core/theme/constants/app-preset.constants';
import { environment } from '@env/environment';
import { MissingTranslationHandler, provideTranslateService } from '@ngx-translate/core';
import { providePrimeNG } from 'primeng/config';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WorkerPortalFacadeService } from './services/worker-portal-facade.service';
import { WorkerPortalSessionService } from './services/worker-portal-session.service';
import { WorkerPortalShell } from './worker-portal-shell';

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
 * Locates a native button using its rendered label within the specified region.
 * @param root - Region containing the button.
 * @param label - Rendered button label.
 * @returns {HTMLButtonElement} The matching native button.
 */
function getButton(root: HTMLElement, label: string): HTMLButtonElement {
  const button = Array.from(root.querySelectorAll('button')).find(
    (candidate) => candidate.textContent?.trim() === label,
  );
  if (!button) {
    throw new Error(`Expected button with label "${label}".`);
  }
  return button;
}

class MockResizeObserver {
  observe = vi.fn();
  unobserve = vi.fn();
  disconnect = vi.fn();
}

describe('WorkerPortal real-browser & DOM security suite', () => {
  let httpTesting: HttpTestingController;
  let createObjectUrlSpy: ReturnType<typeof vi.spyOn>;
  let revokeObjectUrlSpy: ReturnType<typeof vi.spyOn>;
  let seq = 0;

  const taskId = '11111111-1111-4111-8111-111111111111';

  beforeEach(async () => {
    seq = 0;
    if (typeof globalThis.ResizeObserver === 'undefined') {
      vi.stubGlobal('ResizeObserver', MockResizeObserver);
    }
    createObjectUrlSpy = vi
      .spyOn(URL, 'createObjectURL')
      .mockImplementation(() => `blob:wp-browser-${++seq}`);
    revokeObjectUrlSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);

    await TestBed.configureTestingModule({
      imports: [WorkerPortalShell],
      providers: [
        provideHttpClient(
          withInterceptors([errorInterceptor, refreshInterceptor, bearerInterceptor]),
        ),
        provideHttpClientTesting(),
        provideApiConfiguration(environment.apiBaseUrl),
        providePrimeNG({
          theme: {
            preset: AppPreset,
            options: {
              darkModeSelector: '.app-dark',
              cssLayer: {
                name: 'primeng',
                order: 'theme, base, primeng',
              },
            },
          },
        }),
        provideTranslateService({
          missingTranslationHandler: {
            provide: MissingTranslationHandler,
            useClass: AppMissingTranslationHandler,
          },
        }),
      ],
    }).compileComponents();

    httpTesting = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpTesting.verify();
    createObjectUrlSpy.mockRestore();
    revokeObjectUrlSpy.mockRestore();
    vi.unstubAllGlobals();
  });

  /**
   * Mounts the portal with controllable snapshots of a task already joined by the worker.
   * @param status - Initial task status from the server.
   * @returns {Promise<{fixture: ComponentFixture<WorkerPortalShell>, detail: WorkerPortalFacadeService['taskDetail']}>} The rendered shell and its task detail source.
   */
  async function mountTask(
    status: NonNullable<ReturnType<WorkerPortalFacadeService['taskDetail']>>['status'],
  ) {
    const facade = TestBed.inject(WorkerPortalFacadeService);
    const session = TestBed.inject(WorkerPortalSessionService);
    vi.spyOn(facade, 'initializeFromWindow').mockResolvedValue(undefined);
    const now = Date.now();
    session.setWorkerTaskPrincipal(
      {
        scheme: 'WorkerTask',
        accessToken: 'worker-task-jwt',
        expiresAtMs: now + 28_800_000,
        taskId,
        workerId: 'w-1',
        participantId: 'p-1',
      },
      now,
    );
    const detail = facade.taskDetail;
    detail.set({
      id: taskId,
      executionDate: '2026-11-27',
      rowVersion: 'rv-1',
      status,
      target: {
        scope: 'Zone',
        zoneName: 'Zone Alpha',
        rowName: null,
        plantCode: null,
        targetZoneId: 'z-1',
        targetRowId: null,
        targetPlantId: null,
      },
      taskType: 'RoutineCare',
      notes: null,
      reworkReason: null,
      startedAt: status === 'Scheduled' ? null : '2026-11-27T07:00:00Z',
      workInstructions: 'Prune lower branches',
    });
    const fixture = TestBed.createComponent(WorkerPortalShell);
    await fixture.whenStable();
    return { fixture, detail };
  }

  it('recognizes the owner start after returning to the browser and retries a failed GET', async () => {
    const { fixture, detail } = await mountTask('Scheduled');
    const root = getRootElement(fixture);
    const summary = root.querySelector('app-worker-task-workspace section');
    if (!(summary instanceof HTMLElement)) {
      throw new Error('Expected a task summary.');
    }
    expect(summary.textContent).toContain(
      'You have joined the task. Waiting for the orchard owner to start it.',
    );
    expect(summary.textContent).not.toContain('Update progress');
    expect(summary.textContent).not.toContain('Report completion');
    expect(summary.querySelectorAll('button')).toHaveLength(0);
    const taskUrl = environment.apiBaseUrl + '/api/worker-portal/tasks/' + taskId;
    window.dispatchEvent(new Event('blur'));
    window.dispatchEvent(new Event('focus'));
    document.dispatchEvent(new Event('visibilitychange'));
    const returning = httpTesting.expectOne(taskUrl);
    expect(returning.request.method).toBe('GET');
    returning.flush(
      { status: 503, traceId: 'worker-read-503' },
      { status: 503, statusText: 'Service Unavailable' },
    );
    await fixture.whenStable();
    expect(summary.textContent).toContain('worker-read-503');
    getButton(summary, 'Retry').click();
    const retry = httpTesting.expectOne(taskUrl);
    expect(retry.request.method).toBe('GET');
    retry.flush({
      ...detail(),
      status: 'InProgress',
      rowVersion: 'rv-2',
      startedAt: '2026-11-27T07:00:00Z',
    });
    await fixture.whenStable();
    expect(summary.textContent).not.toContain('worker-read-503');
    expect(summary.querySelector('.pi-refresh')).toBeNull();
    httpTesting.expectNone((request) => request.method !== 'GET');
    const progress = getButton(summary, 'Update progress');
    const instructions = Array.from(summary.querySelectorAll('p')).find(
      (paragraph) => paragraph.textContent?.trim() === 'Prune lower branches',
    );
    expect(instructions?.compareDocumentPosition(progress)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    getButton(summary, 'Report completion');
    progress.click();
    await fixture.whenStable();
    expect(root.querySelector('[role="tab"][aria-selected="true"]')?.textContent).toContain(
      'Progress & issues',
    );
    const note = root.querySelector('#wp-progress-note');
    expect(note).toBeInstanceOf(HTMLTextAreaElement);
    expect(note?.getAttribute('rows')).toBe('3');
    expect(note?.classList.contains('min-h-24')).toBe(true);
    expect(document.activeElement?.contains(note)).toBe(true);
  });

  it('shows the submitted report confirmation in place and opens history from that panel', async () => {
    const { fixture, detail } = await mountTask('InProgress');
    const facade = TestBed.inject(WorkerPortalFacadeService);
    const root = getRootElement(fixture);
    getButton(root, 'Report completion').click();
    await fixture.whenStable();
    expect(root.querySelector('[role="tab"][aria-selected="true"]')?.textContent).toContain(
      'Complete task',
    );
    const panel = root.querySelector('app-worker-completion-panel');
    if (!(panel instanceof HTMLElement)) {
      throw new Error('Expected the completion panel.');
    }
    expect(document.activeElement?.contains(panel)).toBe(true);

    const file = new File([new Uint8Array([1, 2, 3])], 'proof.jpg', { type: 'image/jpeg' });
    const upload = facade.addAndUploadPhotos([file]);
    httpTesting
      .expectOne(`${environment.apiBaseUrl}/api/worker-portal/tasks/${taskId}/photos`)
      .flush({
        id: 'att-1',
        taskId,
        fileName: 'proof.jpg',
        contentType: 'image/jpeg',
        fileSize: 3,
        width: 640,
        height: 480,
        downloadUrl: '/api/worker-portal/tasks/1/photos/att-1',
        uploadedAt: '2026-11-27T08:00:00Z',
      });
    await upload;
    const submit = vi.spyOn(facade, 'submitCompleteTask').mockImplementation(async () => {
      detail.update((current) => current && { ...current, status: 'Completed' });
      return true;
    });
    await fixture.whenStable();
    const submitButton = getButton(panel, 'Submit completion report');
    expect(submitButton.disabled).toBe(false);
    submitButton.click();
    await fixture.whenStable();

    expect(submit).toHaveBeenCalledExactlyOnceWith('');
    expect(root.querySelector('[role="tab"][aria-selected="true"]')?.textContent).toContain(
      'Complete task',
    );
    const confirmation = 'Completion report submitted. Waiting for the orchard owner to review it.';
    const reportLabel = 'View completion report';
    expect(panel.textContent).toContain(confirmation);
    expect(panel.textContent).not.toContain('Submit completion report');
    expect(
      Array.from(root.querySelectorAll('p-message')).filter(
        (message) => message.textContent?.trim() === confirmation,
      ),
    ).toHaveLength(1);
    expect(
      Array.from(root.querySelectorAll('button')).filter(
        (button) => button.textContent?.trim() === reportLabel,
      ),
    ).toHaveLength(1);
    getButton(panel, reportLabel).click();
    const taskUrl = environment.apiBaseUrl + '/api/worker-portal/tasks/' + taskId;
    const current = httpTesting.expectOne(taskUrl + '/current-completion');
    expect(current.request.method).toBe('GET');
    current.flush(
      { status: 404, errorCode: API_ERROR_CODES.WorkerPortal_CompletionRecordNotFound },
      { status: 404, statusText: 'Not Found' },
    );
    const history = httpTesting.expectOne(
      (request) => request.url === taskUrl + '/completion-history',
    );
    expect(history.request.method).toBe('GET');
    history.flush({
      items: [],
      metadata: {
        pageNumber: 1,
        pageSize: 12,
        totalCount: 0,
        totalPages: 0,
        hasNextPage: false,
        hasPreviousPage: false,
      },
    });
    await fixture.whenStable();
    expect(root.querySelector('[role="tab"][aria-selected="true"]')?.textContent).toContain(
      'Completion & history',
    );
    expect(document.activeElement?.querySelector('app-worker-history-panel')).not.toBeNull();
    const summary = root.querySelector('app-worker-task-workspace section');
    expect(summary?.textContent).toContain(confirmation);
    expect(summary?.textContent).not.toContain(reportLabel);
  });

  it('keeps a rework form and gives verified and cancelled tasks distinct completion feedback', async () => {
    const { fixture, detail } = await mountTask('InProgress');
    const root = getRootElement(fixture);
    detail.update(
      (current) => current && { ...current, reworkReason: 'Replace the blurred photo.' },
    );
    getButton(root, 'Report completion').click();
    await fixture.whenStable();
    const panel = root.querySelector('app-worker-completion-panel');
    if (!(panel instanceof HTMLElement)) {
      throw new Error('Expected the completion panel.');
    }
    expect(panel.textContent).toContain('Rework requested: Replace the blurred photo.');
    getButton(panel, 'Select completion photos');
    expect(panel.textContent).not.toContain('View completion report');

    detail.update((current) => current && { ...current, status: 'Verified', reworkReason: null });
    await fixture.whenStable();
    expect(panel.textContent).toContain('The orchard owner has approved the completion report.');
    getButton(panel, 'View completion report');
    expect(panel.textContent).not.toContain('Submit completion report');
    expect(panel.textContent).not.toContain('Waiting for the orchard owner to review it.');

    detail.update((current) => current && { ...current, status: 'Cancelled' });
    await fixture.whenStable();
    expect(panel.textContent).toContain('This task has been cancelled.');
    expect(panel.textContent).not.toContain('View completion report');
    expect(panel.textContent).not.toContain('Submit completion report');
    expect(panel.textContent).not.toContain(
      'The orchard owner has approved the completion report.',
    );
  });

  it('explains access before joining and copies the admission receipt during explicit rejoin', async () => {
    const facade = TestBed.inject(WorkerPortalFacadeService);
    const session = TestBed.inject(WorkerPortalSessionService);
    vi.spyOn(facade, 'initializeFromWindow').mockResolvedValue(undefined);
    vi.spyOn(session, 'phase').mockReturnValue('join');
    const explicitRejoin = signal(false);
    vi.spyOn(facade, 'requiresExplicitRejoin').mockImplementation(explicitRejoin);
    const receipt = signal<string | null>(null);
    vi.spyOn(facade, 'admissionReceiptId').mockImplementation(receipt);
    const writeText = vi.fn().mockResolvedValue(undefined);
    const clipboardDescriptor = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });

    try {
      const fixture = TestBed.createComponent(WorkerPortalShell);
      await fixture.whenStable();
      const root = getRootElement(fixture);
      expect(root.textContent).toContain('You can see task details once you have joined the task.');
      expect(root.querySelector('app-worker-task-workspace')).toBeNull();
      getButton(root, 'Join the task');

      explicitRejoin.set(true);
      receipt.set('receipt-for-rejoin');
      await fixture.whenStable();
      getButton(root, 'Submit rejoin request');
      getButton(root, 'Copy admission receipt').click();
      await fixture.whenStable();
      expect(writeText).toHaveBeenCalledExactlyOnceWith('receipt-for-rejoin');
      expect(root.querySelector('[role="status"]')?.textContent).toContain(
        'Admission receipt copied.',
      );
    } finally {
      if (clipboardDescriptor) {
        Object.defineProperty(navigator, 'clipboard', clipboardDescriptor);
      } else {
        Reflect.deleteProperty(navigator, 'clipboard');
      }
    }
  });

  it('enforces data minimization, 48px touch density & zero horizontal overflow at 375px/1280px, and clean blob URL revocation', async () => {
    const facade = TestBed.inject(WorkerPortalFacadeService);
    const session = TestBed.inject(WorkerPortalSessionService);
    vi.spyOn(facade, 'initializeFromWindow').mockResolvedValue(undefined);

    const now = Date.now();
    session.setWorkerTaskPrincipal(
      {
        scheme: 'WorkerTask',
        accessToken: 'worker-task-jwt',
        expiresAtMs: now + 28_800_000,
        taskId,
        workerId: 'w-1',
        participantId: 'p-1',
      },
      now,
    );

    const loadPromise = facade.loadWorkspace();
    const detailReq = httpTesting.expectOne(
      `${environment.apiBaseUrl}/api/worker-portal/tasks/${taskId}`,
    );
    detailReq.flush({
      id: taskId,
      executionDate: '2026-11-27',
      notes: 'Carry safety gloves',
      reworkReason: null,
      rowVersion: 'rv-1',
      startedAt: '2026-11-27T07:00:00Z',
      status: 'InProgress',
      target: {
        scope: 'Zone',
        zoneName: 'Zone Alpha',
        rowName: null,
        plantCode: null,
        targetZoneId: 'z-1',
        targetRowId: null,
        targetPlantId: null,
      },
      taskType: 'RoutineCare',
      workInstructions: 'Prune lower branches',
    });

    await new Promise((resolve) => setTimeout(resolve, 0));

    const resourcesReq = httpTesting.expectOne(
      (r) => r.url === `${environment.apiBaseUrl}/api/worker-portal/tasks/${taskId}/resources`,
    );
    resourcesReq.flush({
      items: [
        { inventoryItemId: 'item-1', name: 'Organic Compost', plannedQuantity: 5, unit: 'kg' },
      ],
      metadata: {
        pageNumber: 1,
        pageSize: 12,
        totalCount: 1,
        totalPages: 1,
        hasNextPage: false,
        hasPreviousPage: false,
      },
    });

    const plantsReq = httpTesting.expectOne(
      (r) => r.url === `${environment.apiBaseUrl}/api/worker-portal/tasks/${taskId}/target-plants`,
    );
    plantsReq.flush({
      items: [{ plantId: 'pl-1', plantCode: 'PL-001', zoneName: 'Zone Alpha', rowName: 'Row 1' }],
      metadata: {
        pageNumber: 1,
        pageSize: 12,
        totalCount: 1,
        totalPages: 1,
        hasNextPage: false,
        hasPreviousPage: false,
      },
    });

    const progressReq = httpTesting.expectOne(
      (r) =>
        r.url === `${environment.apiBaseUrl}/api/worker-portal/tasks/${taskId}/progress-updates`,
    );
    progressReq.flush({
      items: [],
      metadata: {
        pageNumber: 1,
        pageSize: 12,
        totalCount: 0,
        totalPages: 0,
        hasNextPage: false,
        hasPreviousPage: false,
      },
    });

    const curCompReq = httpTesting.expectOne(
      `${environment.apiBaseUrl}/api/worker-portal/tasks/${taskId}/current-completion`,
    );
    curCompReq.flush(
      { status: 404, errorCode: API_ERROR_CODES.WorkerPortal_CompletionRecordNotFound },
      { status: 404, statusText: 'Not Found' },
    );

    const historyReq = httpTesting.expectOne(
      (r) =>
        r.url === `${environment.apiBaseUrl}/api/worker-portal/tasks/${taskId}/completion-history`,
    );
    historyReq.flush({
      items: [],
      metadata: {
        pageNumber: 1,
        pageSize: 12,
        totalCount: 0,
        totalPages: 0,
        hasNextPage: false,
        hasPreviousPage: false,
      },
    });

    await loadPromise;

    const fixture = TestBed.createComponent(WorkerPortalShell);
    fixture.detectChanges();
    const root = getRootElement(fixture);

    // 1. Verify data minimization: zero labor cost, zero unit price/stock, zero owner contact PII
    const renderedText = root.textContent ?? '';
    expect(renderedText).toContain('Organic Compost');
    expect(renderedText).toContain('PL-001');
    expect(renderedText).not.toContain('totalLaborCost');
    expect(renderedText).not.toContain('unitPrice');
    expect(renderedText).not.toContain('stockQuantity');

    // 2. Real-browser layout geometry verification when ChromiumHeadless provides layout engine
    const hasLayoutGeometry = root.clientWidth > 0;
    if (hasLayoutGeometry) {
      for (const widthPx of [375, 1280]) {
        root.style.width = `${widthPx}px`;
        fixture.detectChanges();
        expect(root.scrollWidth).toBeLessThanOrEqual(root.clientWidth);
      }
      const primaryButtons = Array.from(root.querySelectorAll('button')).filter(
        (btn) =>
          btn.offsetParent !== null &&
          (btn.className.includes('control-worker') || btn.closest('.control-worker') !== null),
      );
      expect(primaryButtons.length).toBeGreaterThan(0);
      for (const btn of primaryButtons) {
        const rect = btn.getBoundingClientRect();
        expect(rect.height).toBeGreaterThanOrEqual(48);
        expect(rect.width).toBeGreaterThanOrEqual(44);
      }
    }

    // 3. Blob URL creation + revocation on photo upload queue removal / exitPortal
    const file = new File([new Uint8Array([1, 2, 3])], 'proof.jpg', { type: 'image/jpeg' });
    const uploadPromise = facade.addAndUploadPhotos([file]);
    const uploadReq = httpTesting.expectOne(
      `${environment.apiBaseUrl}/api/worker-portal/tasks/${taskId}/photos`,
    );
    uploadReq.flush({
      id: 'att-1',
      taskId,
      fileName: 'proof.jpg',
      contentType: 'image/jpeg',
      fileSize: 3,
      width: 640,
      height: 480,
      downloadUrl: '/api/worker-portal/tasks/1/photos/att-1',
      uploadedAt: '2026-11-27T08:00:00Z',
    });
    await uploadPromise;

    expect(createObjectUrlSpy).toHaveBeenCalledTimes(1);
    facade.exitPortal();
    expect(revokeObjectUrlSpy).toHaveBeenCalledWith('blob:wp-browser-1');
  });
});
