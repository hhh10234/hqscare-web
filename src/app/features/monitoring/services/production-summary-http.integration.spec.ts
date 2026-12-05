import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Api } from '@api/api';
import { provideApiConfiguration } from '@api/api-configuration';
import { SeasonProductionSummaryDto } from '@api/models/season-production-summary-dto';
import { AuthService } from '@core/auth/auth.service';
import { SessionState } from '@core/auth/models/auth.model';
import { TokenStorageService } from '@core/auth/token-storage.service';
import { API_ERROR_CODES } from '@core/http/api-error-codes';
import { errorInterceptor } from '@core/http/error.interceptor';
import { HandledHttpError } from '@core/http/utils/http-error.util';
import { LanguageService } from '@core/i18n/language.service';
import { SYSTEM_ROLES } from '@core/routing/constants/roles.constants';
import { environment } from '@env/environment';
import { TranslateService } from '@ngx-translate/core';
import { MessageService } from 'primeng/api';
import { of } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ProductionSummaryService } from './production-summary.service';

const seasonId = '20261204-0000-4000-8000-000000000001';
const summaryUrl = `${environment.apiBaseUrl}/api/crop-seasons/${seasonId}/production-summary`;
const published: SeasonProductionSummaryDto = {
  id: '20261204-0000-4000-8000-000000000002',
  cropSeasonId: seasonId,
  isPublished: true,
  seasonName: 'Test season',
  orchardId: '20261204-0000-4000-8000-000000000003',
  orchardName: 'Test orchard',
  publishedByUserId: '20261204-0000-4000-8000-000000000004',
  zoneId: '20261204-0000-4000-8000-000000000005',
  zoneName: 'Test zone',
  totalYield: 325,
  publicationDate: '2026-12-04',
  publishedAt: '2026-12-03T17:00:00Z',
  summaryGrades: [],
};

describe('Production summary HTTP error ownership', () => {
  let service: ProductionSummaryService;
  let http: HttpClient;
  let controller: HttpTestingController;
  const addMessage = vi.fn();

  beforeEach(() => {
    addMessage.mockReset();
    TestBed.configureTestingModule({
      providers: [
        ProductionSummaryService,
        Api,
        provideApiConfiguration(environment.apiBaseUrl),
        provideHttpClient(withInterceptors([errorInterceptor])),
        provideHttpClientTesting(),
        {
          provide: AuthService,
          useValue: {
            sessionState: signal<SessionState>('authenticated'),
            role: signal<string | null>(SYSTEM_ROLES[1]),
            sessionEpoch: signal(1),
          },
        },
        {
          provide: TokenStorageService,
          useValue: {
            getSharedEpoch: () => 1,
            getTombstone: () => null,
            getRevokedEpoch: () => null,
            isRevoked: () => false,
          },
        },
        { provide: MessageService, useValue: { add: addMessage } },
        {
          provide: LanguageService,
          useValue: {
            waitForSettlement: () => of({ status: 'target-success', lang: 'vi', requestId: 1 }),
          },
        },
        {
          provide: TranslateService,
          useValue: {
            instant: (key: string, params?: Record<string, unknown>) =>
              params?.['traceId'] ? ` (Trace ID: ${params['traceId']})` : key,
          },
        },
      ],
    });
    service = TestBed.inject(ProductionSummaryService);
    http = TestBed.inject(HttpClient);
    controller = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    try {
      controller.verify();
    } finally {
      TestBed.resetTestingModule();
    }
  });

  it('opens an AlreadyPublished report without a conflict toast through the real client', async () => {
    const loading = service.loadSummary(seasonId);
    const preview = controller.expectOne(`${summaryUrl}/preview`);
    expect(preview.request.method).toBe('GET');
    preview.flush(
      {
        errorCode: API_ERROR_CODES.SeasonProductionSummary_AlreadyPublished,
        traceId: 'existing-report',
      },
      { status: 409, statusText: 'Conflict' },
    );
    await Promise.resolve();
    await Promise.resolve();
    const report = controller.expectOne(summaryUrl);
    expect(report.request.method).toBe('GET');
    report.flush(published);
    await loading;

    expect(service.summary()?.totalYield).toBe(325);
    expect(service.summary()?.isPublished).toBe(true);
    expect(service.mode()).toBe('published');
    expect(service.error()).toBeNull();
    expect(service.loading()).toBe(false);
    expect(service.canPublish()).toBe(false);
    expect(addMessage).not.toHaveBeenCalled();
    controller.expectNone((request) => request.method === 'POST');
  });

  it.each([
    { status: 400, code: API_ERROR_CODES.SeasonProductionSummary_NoHarvestRecords },
    { status: 400, code: API_ERROR_CODES.SeasonProductionSummary_AlreadyPublished },
    { status: 409, code: 'Unexpected.Conflict' },
    { status: 409, code: undefined },
    { status: 404, code: 'CropSeason.NotFound' },
  ])(
    'preserves $status/$code inline without querying a published report',
    async ({ status, code }) => {
      const loading = service.loadSummary(seasonId);
      controller
        .expectOne(`${summaryUrl}/preview`)
        .flush(
          { errorCode: code, traceId: 'preview-failure', detail: 'Private server detail' },
          { status, statusText: 'Request failed' },
        );
      await loading;

      controller.expectNone(summaryUrl);
      expect(service.summary()).toBeNull();
      expect(service.error()?.status).toBe(status);
      expect(service.error()?.errorCode).toBe(code);
      expect(service.error()?.message).toContain('preview-failure');
      expect(service.error()?.message).not.toContain('Private server detail');
      if (code === API_ERROR_CODES.SeasonProductionSummary_NoHarvestRecords) {
        expect(service.error()?.message).toBe(
          'No harvest records exist for this crop season yet. (Trace ID: preview-failure)',
        );
      }
      expect(service.canPublish()).toBe(false);
      expect(addMessage).not.toHaveBeenCalled();
    },
  );

  it('reports the published read failure instead of claiming recovery succeeded', async () => {
    const loading = service.loadSummary(seasonId);
    controller
      .expectOne(`${summaryUrl}/preview`)
      .flush(
        { errorCode: API_ERROR_CODES.SeasonProductionSummary_AlreadyPublished },
        { status: 409, statusText: 'Conflict' },
      );
    await Promise.resolve();
    await Promise.resolve();
    controller.expectOne(summaryUrl).flush(
      {
        errorCode: API_ERROR_CODES.SeasonProductionSummary_NotFound,
        traceId: 'published-missing',
      },
      { status: 404, statusText: 'Not Found' },
    );
    await loading;

    expect(service.summary()).toBeNull();
    expect(service.error()?.status).toBe(404);
    expect(service.error()?.message).toContain('published-missing');
    expect(service.canPublish()).toBe(false);
    expect(addMessage).not.toHaveBeenCalled();
  });

  it.each([403, 429, 500])(
    'retains global handling of preview HTTP%s without fallback',
    async (status) => {
      const loading = service.loadSummary(seasonId);
      controller
        .expectOne(`${summaryUrl}/preview`)
        .flush(
          { traceId: 'global-failure' },
          { status, statusText: 'Request failed', headers: { 'Retry-After': '12' } },
        );
      await loading;

      controller.expectNone(summaryUrl);
      expect(service.error()?.status).toBe(status);
      expect(addMessage).toHaveBeenCalledTimes(1);
      expect(addMessage).toHaveBeenCalledWith(
        expect.objectContaining({
          severity: status === 429 ? 'warn' : 'error',
        }),
      );
      if (status === 429) {
        expect(addMessage).toHaveBeenCalledWith(
          expect.objectContaining({
            detail: 'Please try again in {{seconds}} seconds. (Trace ID: global-failure)',
          }),
        );
      }
    },
  );

  it('retains unrelated conflict notifications', () => {
    const failed = vi.fn();
    http.post(`${environment.apiBaseUrl}/api/unrelated-resource`, {}).subscribe({ error: failed });
    controller
      .expectOne(`${environment.apiBaseUrl}/api/unrelated-resource`)
      .flush({ errorCode: 'Unexpected.Conflict' }, { status: 409, statusText: 'Conflict' });

    expect(failed).toHaveBeenCalledWith(expect.any(HandledHttpError));
    expect(addMessage).toHaveBeenCalledTimes(1);
    expect(addMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        severity: 'error',
        summary: 'Data conflict.',
      }),
    );
  });
});
