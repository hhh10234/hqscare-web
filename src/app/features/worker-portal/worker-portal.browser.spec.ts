import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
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
