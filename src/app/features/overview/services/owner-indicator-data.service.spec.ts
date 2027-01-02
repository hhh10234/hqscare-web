import { HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';
import { Api } from '@api/api';
import { PaginatedListOfOrchardIndicatorItemResponse as PaginatedListOfOrchardIndicatorItemDto } from '@api/models/paginated-list-of-orchard-indicator-item-response';
import { SafeRecordDetailResponse as SafeRecordDetailDto } from '@api/models/safe-record-detail-response';
import { createCareTaskBranch } from '@app/testing/notification-safe-fixtures.test-support';
import { SessionDiscardedError, WaiterTimeoutError } from '@core/auth/utils/auth-errors.util';
import { API_ERROR_CODES } from '@core/http/api-error-codes';
import { HandledHttpError, ValidationErrors } from '@core/http/utils/http-error.util';
import { SYSTEM_ROLES } from '@core/routing/constants/roles.constants';
import { environment } from '@env/environment';
import { OwnerIndicatorDataService } from './owner-indicator-data.service';
import {
  setupOwnerOperationalTestBed,
  tearDownOwnerOperationalTestBed,
} from './owner-operational-data.spec-support';

const INDICATOR_BASE_URL = `${environment.apiBaseUrl}/api/dashboards/orchard-operational/indicators`;
const RECORD_BASE_URL = `${environment.apiBaseUrl}/api/dashboards/records`;

function makePaginatedDto(
  pageNumber = 1,
  pageSize = 10,
  totalCount = 1,
): PaginatedListOfOrchardIndicatorItemDto {
  return {
    items: [
      {
        id: 'item-1',
        title: 'Task 1',
        indicator: 'TodayWork',
        status: 'Scheduled',
        subtitle: 'High',
        date: '2026-11-08',
        additionalInfo: null,
      },
    ],
    metadata: {
      pageNumber,
      pageSize,
      totalCount,
      totalPages: Math.ceil(totalCount / pageSize),
      hasNextPage: false,
      hasPreviousPage: pageNumber > 1,
    },
  };
}

describe('OwnerIndicatorDataService', () => {
  it('invalidates indicator and detail state across orchard selection and ignores late A results', async () => {
    const ctx = setupOwnerOperationalTestBed();
    const http = TestBed.inject(HttpTestingController);
    const service = TestBed.runInInjectionContext(() => new OwnerIndicatorDataService());
    const old = service.loadIndicator('TodayWork', 1, 10);
    const requestA = http.expectOne(
      (request) =>
        request.url.startsWith(INDICATOR_BASE_URL) &&
        request.params.get('orchardId') === ctx.orchardIdSignal(),
    );
    const secondId = '22222222-2222-2222-2222-222222222222';
    ctx.orchardIdSignal.set(secondId);
    ctx.orchardRevisionSignal.update((value) => value + 1);
    expect(service.indicatorPage()).toBeNull();
    expect(service.selectedIndicator()).toBeNull();
    expect(service.recordDetail()).toBeNull();
    const current = service.loadIndicator('TodayWork', 1, 10);
    const requestB = http.expectOne(
      (request) =>
        request.url.startsWith(INDICATOR_BASE_URL) && request.params.get('orchardId') === secondId,
    );
    requestA.flush(makePaginatedDto());
    await old;
    expect(service.loadingIndicator()).toBe(true);
    expect(service.indicatorPage()).toBeNull();
    const dtoB = makePaginatedDto();
    dtoB.items[0].title = 'B task';
    requestB.flush(dtoB);
    await current;
    expect(service.indicatorPage()?.items[0].title).toBe('B task');
    tearDownOwnerOperationalTestBed(http);
  });

  it('initializes with idle signal state', () => {
    setupOwnerOperationalTestBed();
    const service = TestBed.runInInjectionContext(() => new OwnerIndicatorDataService());

    expect(service.indicatorPage()).toBeNull();
    expect(service.loadingIndicator()).toBe(false);
    expect(service.indicatorError()).toBeNull();
    expect(service.selectedIndicator()).toBeNull();
    expect(service.recordDetail()).toBeNull();
    expect(service.loadingDetail()).toBe(false);
    expect(service.detailError()).toBeNull();
  });

  describe('Pre-request authorization guard', () => {
    it('discards loadIndicator and loadRecordDetail when session is anonymous', async () => {
      const ctx = setupOwnerOperationalTestBed();
      const httpTesting = TestBed.inject(HttpTestingController);
      ctx.sessionStateSignal.set('anonymous');

      const service = TestBed.runInInjectionContext(() => new OwnerIndicatorDataService());

      await service.loadIndicator('TodayWork', 1, 10);
      await service.loadRecordDetail('CareTask', 'task-1');

      httpTesting.expectNone(() => true);
      expect(service.loadingIndicator()).toBe(false);
      expect(service.loadingDetail()).toBe(false);

      tearDownOwnerOperationalTestBed(httpTesting);
    });

    it('discards loadIndicator and loadRecordDetail when role is not OrchardOwner', async () => {
      const ctx = setupOwnerOperationalTestBed();
      const httpTesting = TestBed.inject(HttpTestingController);
      ctx.sessionRoleSignal.set(SYSTEM_ROLES[0]); // SystemAdmin

      const service = TestBed.runInInjectionContext(() => new OwnerIndicatorDataService());

      await service.loadIndicator('TodayWork', 1, 10);
      await service.loadRecordDetail('CareTask', 'task-1');

      httpTesting.expectNone(() => true);
      expect(service.loadingIndicator()).toBe(false);
      expect(service.loadingDetail()).toBe(false);

      tearDownOwnerOperationalTestBed(httpTesting);
    });
  });

  describe('Indicator lane bounds validation', () => {
    it('rejects unsupported indicator name without sending HTTP request', async () => {
      setupOwnerOperationalTestBed();
      const httpTesting = TestBed.inject(HttpTestingController);
      const service = TestBed.runInInjectionContext(() => new OwnerIndicatorDataService());

      const pending = service.loadIndicator('InvalidIndicator', 1, 10);
      httpTesting.expectNone(() => true);
      expect(service.indicatorPage()).toBeNull();
      expect(service.loadingIndicator()).toBe(false);
      expect(service.indicatorError()).toEqual({
        kind: 'validation',
        errorCode: API_ERROR_CODES.Dashboard_Indicator_Invalid,
        validationErrors: [
          { field: 'indicator', code: API_ERROR_CODES.Dashboard_Indicator_Invalid },
        ],
      });
      await pending;

      tearDownOwnerOperationalTestBed(httpTesting);
    });

    it('rejects non-integer or < 1 pageNumber without sending HTTP request', async () => {
      setupOwnerOperationalTestBed();
      const httpTesting = TestBed.inject(HttpTestingController);
      const service = TestBed.runInInjectionContext(() => new OwnerIndicatorDataService());

      const pendingZero = service.loadIndicator('TodayWork', 0, 10);
      httpTesting.expectNone(() => true);
      expect(service.indicatorError()?.errorCode).toBe(
        API_ERROR_CODES.Common_PageNumber_OutOfRange,
      );
      await pendingZero;

      const pendingFraction = service.loadIndicator('TodayWork', 1.5, 10);
      httpTesting.expectNone(() => true);
      expect(service.indicatorError()?.errorCode).toBe(
        API_ERROR_CODES.Common_PageNumber_OutOfRange,
      );
      await pendingFraction;

      tearDownOwnerOperationalTestBed(httpTesting);
    });

    it('rejects non-integer, < 1, or > 100 pageSize without sending HTTP request', async () => {
      setupOwnerOperationalTestBed();
      const httpTesting = TestBed.inject(HttpTestingController);
      const service = TestBed.runInInjectionContext(() => new OwnerIndicatorDataService());

      const pendingZero = service.loadIndicator('TodayWork', 1, 0);
      httpTesting.expectNone(() => true);
      expect(service.indicatorError()?.errorCode).toBe(API_ERROR_CODES.Common_PageSize_OutOfRange);
      await pendingZero;

      const pendingOver = service.loadIndicator('TodayWork', 1, 101);
      httpTesting.expectNone(() => true);
      expect(service.indicatorError()?.errorCode).toBe(API_ERROR_CODES.Common_PageSize_OutOfRange);
      await pendingOver;

      const pendingFraction = service.loadIndicator('TodayWork', 1, 10.5);
      httpTesting.expectNone(() => true);
      expect(service.indicatorError()?.errorCode).toBe(API_ERROR_CODES.Common_PageSize_OutOfRange);
      await pendingFraction;

      tearDownOwnerOperationalTestBed(httpTesting);
    });

    it('invalidB supersedesA: invalid request B supersedes in-flight request A and discards A response', async () => {
      setupOwnerOperationalTestBed();
      const httpTesting = TestBed.inject(HttpTestingController);
      const service = TestBed.runInInjectionContext(() => new OwnerIndicatorDataService());

      // Request A (valid, in-flight)
      const promiseA = service.loadIndicator('TodayWork', 1, 10);
      expect(service.loadingIndicator()).toBe(true);

      const reqA = httpTesting.expectOne(
        `${INDICATOR_BASE_URL}/TodayWork?pageNumber=1&pageSize=10&orchardId=11111111-1111-1111-1111-111111111111`,
      );

      // Request B (invalid bounds) arrives while A is still pending
      await service.loadIndicator('TodayWork', -1, 10);

      // B immediately sets validation error and clears indicatorPage
      expect(service.loadingIndicator()).toBe(false);
      expect(service.indicatorPage()).toBeNull();
      expect(service.indicatorError()?.errorCode).toBe(
        API_ERROR_CODES.Common_PageNumber_OutOfRange,
      );

      // Now request A resolves
      reqA.flush(makePaginatedDto(1, 10, 1));
      await promiseA;

      // Response A MUST BE DISCARDED: no stale resurrection of indicatorPage
      expect(service.indicatorPage()).toBeNull();
      expect(service.indicatorError()?.errorCode).toBe(
        API_ERROR_CODES.Common_PageNumber_OutOfRange,
      );

      tearDownOwnerOperationalTestBed(httpTesting);
    });
  });

  describe('Indicator lane successful loading and envelope validation', () => {
    it('loads indicator data successfully on valid envelope', async () => {
      setupOwnerOperationalTestBed();
      const httpTesting = TestBed.inject(HttpTestingController);
      const service = TestBed.runInInjectionContext(() => new OwnerIndicatorDataService());

      const promise = service.loadIndicator('UpcomingWork', 2, 10);
      expect(service.loadingIndicator()).toBe(true);
      expect(service.selectedIndicator()).toBe('UpcomingWork');

      const req = httpTesting.expectOne(
        `${INDICATOR_BASE_URL}/UpcomingWork?pageNumber=2&pageSize=10&orchardId=11111111-1111-1111-1111-111111111111`,
      );
      expect(req.request.method).toBe('GET');

      const dto = makePaginatedDto(2, 10, 15);
      req.flush(dto);
      await promise;

      expect(service.loadingIndicator()).toBe(false);
      expect(service.indicatorError()).toBeNull();
      expect(service.indicatorPage()).toEqual(dto);

      tearDownOwnerOperationalTestBed(httpTesting);
    });

    it('rejects response when items is not an array or items exceed pageSize', async () => {
      setupOwnerOperationalTestBed();
      const httpTesting = TestBed.inject(HttpTestingController);
      const service = TestBed.runInInjectionContext(() => new OwnerIndicatorDataService());

      // items not array
      const promise1 = service.loadIndicator('TodayWork', 1, 5);
      const req1 = httpTesting.expectOne(
        `${INDICATOR_BASE_URL}/TodayWork?pageNumber=1&pageSize=5&orchardId=11111111-1111-1111-1111-111111111111`,
      );
      req1.flush({
        items: 'not-array',
        metadata: {
          pageNumber: 1,
          pageSize: 5,
          totalCount: 0,
          totalPages: 0,
          hasNextPage: false,
          hasPreviousPage: false,
        },
      });
      await promise1;
      expect(service.indicatorPage()).toBeNull();
      expect(service.indicatorError()).toEqual({ kind: 'unknown' });

      // items length > pageSize
      const promise2 = service.loadIndicator('TodayWork', 1, 1);
      const req2 = httpTesting.expectOne(
        `${INDICATOR_BASE_URL}/TodayWork?pageNumber=1&pageSize=1&orchardId=11111111-1111-1111-1111-111111111111`,
      );
      req2.flush({
        items: [{ id: '1' }, { id: '2' }],
        metadata: {
          pageNumber: 1,
          pageSize: 1,
          totalCount: 2,
          totalPages: 2,
          hasNextPage: true,
          hasPreviousPage: false,
        },
      });
      await promise2;
      expect(service.indicatorPage()).toBeNull();
      expect(service.indicatorError()).toEqual({ kind: 'unknown' });

      tearDownOwnerOperationalTestBed(httpTesting);
    });

    it('rejects response when metadata pageNumber or pageSize does not match request', async () => {
      setupOwnerOperationalTestBed();
      const httpTesting = TestBed.inject(HttpTestingController);
      const service = TestBed.runInInjectionContext(() => new OwnerIndicatorDataService());

      // pageNumber mismatch
      const promise1 = service.loadIndicator('TodayWork', 1, 10);
      const req1 = httpTesting.expectOne(
        `${INDICATOR_BASE_URL}/TodayWork?pageNumber=1&pageSize=10&orchardId=11111111-1111-1111-1111-111111111111`,
      );
      req1.flush(makePaginatedDto(2, 10, 5)); // returns page 2 instead of 1
      await promise1;
      expect(service.indicatorPage()).toBeNull();
      expect(service.indicatorError()).toEqual({ kind: 'unknown' });

      // pageSize mismatch
      const promise2 = service.loadIndicator('TodayWork', 1, 10);
      const req2 = httpTesting.expectOne(
        `${INDICATOR_BASE_URL}/TodayWork?pageNumber=1&pageSize=10&orchardId=11111111-1111-1111-1111-111111111111`,
      );
      req2.flush(makePaginatedDto(1, 20, 5)); // returns pageSize 20 instead of 10
      await promise2;
      expect(service.indicatorPage()).toBeNull();
      expect(service.indicatorError()).toEqual({ kind: 'unknown' });

      tearDownOwnerOperationalTestBed(httpTesting);
    });

    it('rejects response when metadata has negative counts or non-boolean page flags', async () => {
      setupOwnerOperationalTestBed();
      const httpTesting = TestBed.inject(HttpTestingController);
      const service = TestBed.runInInjectionContext(() => new OwnerIndicatorDataService());

      const promise = service.loadIndicator('TodayWork', 1, 10);
      const req = httpTesting.expectOne(
        `${INDICATOR_BASE_URL}/TodayWork?pageNumber=1&pageSize=10&orchardId=11111111-1111-1111-1111-111111111111`,
      );
      req.flush({
        items: [],
        metadata: {
          pageNumber: 1,
          pageSize: 10,
          totalCount: -1,
          totalPages: 0,
          hasNextPage: 'true', // not boolean
          hasPreviousPage: false,
        },
      });
      await promise;

      expect(service.indicatorPage()).toBeNull();
      expect(service.indicatorError()).toEqual({ kind: 'unknown' });

      tearDownOwnerOperationalTestBed(httpTesting);
    });
  });

  describe('Indicator lane error handling and stale response handling', () => {
    it('discards response if service was destroyed while in-flight', async () => {
      setupOwnerOperationalTestBed();
      const httpTesting = TestBed.inject(HttpTestingController);
      const service = TestBed.runInInjectionContext(() => new OwnerIndicatorDataService());

      const promise = service.loadIndicator('TodayWork', 1, 10);
      const req = httpTesting.expectOne(
        `${INDICATOR_BASE_URL}/TodayWork?pageNumber=1&pageSize=10&orchardId=11111111-1111-1111-1111-111111111111`,
      );

      service.ngOnDestroy();
      req.flush(makePaginatedDto(1, 10, 1));
      await promise;

      expect(service.indicatorPage()).toBeNull();

      tearDownOwnerOperationalTestBed(httpTesting);
    });

    it('resets indicator lane on SessionDiscardedError while preserving detail lane', async () => {
      setupOwnerOperationalTestBed();
      const service = TestBed.runInInjectionContext(() => new OwnerIndicatorDataService());
      const api = TestBed.inject(Api);

      const err = new SessionDiscardedError('test-expired');
      const mapped = service.mapError(err);
      expect(mapped).toEqual({ kind: 'unknown' });

      const invokeSpy = vi.spyOn(api, 'invoke').mockRejectedValueOnce(err);
      await service.loadIndicator('TodayWork', 1, 10);

      expect(service.loadingIndicator()).toBe(false);
      expect(service.indicatorPage()).toBeNull();
      expect(service.selectedIndicator()).toBeNull();
      expect(service.indicatorError()).toBeNull();

      invokeSpy.mockRestore();
    });

    it('maps ValidationErrors and HandledHttpError correctly', () => {
      setupOwnerOperationalTestBed();
      const service = TestBed.runInInjectionContext(() => new OwnerIndicatorDataService());

      const valError = new ValidationErrors(
        [{ field: 'indicator', code: 'Dashboard.Indicator.Invalid', message: 'raw server msg' }],
        { errorCode: 'Common.ValidationFailed', traceId: 'trace-123' },
      );

      const mappedVal = service.mapError(valError);
      expect(mappedVal.kind).toBe('validation');
      if (mappedVal.kind === 'validation') {
        expect(mappedVal.errorCode).toBe('Common.ValidationFailed');
        expect(mappedVal.traceId).toBe('trace-123');
        expect(mappedVal.validationErrors).toEqual([
          { field: 'indicator', code: 'Dashboard.Indicator.Invalid' },
        ]);
      }

      const handledHttp = new HandledHttpError({
        status: 404,
        errorCode: 'Dashboard.OrchardNotFound',
        traceId: 'trace-456',
        problem: { errorCode: 'Dashboard.OrchardNotFound' },
      });
      const mappedHttp = service.mapError(handledHttp);
      expect(mappedHttp.kind).toBe('http');
      if (mappedHttp.kind === 'http') {
        expect(mappedHttp.status).toBe(404);
        expect(mappedHttp.errorCode).toBe('Dashboard.OrchardNotFound');
        expect(mappedHttp.traceId).toBe('trace-456');
      }

      const timeoutErr = new WaiterTimeoutError('Timed out');
      expect(service.mapError(timeoutErr)).toEqual({ kind: 'timeout' });

      expect(service.mapError(new Error('Random'))).toEqual({ kind: 'unknown' });
    });
  });

  describe('Safe record detail lane', () => {
    it('rejects invalid recordType or empty recordId', async () => {
      setupOwnerOperationalTestBed();
      const httpTesting = TestBed.inject(HttpTestingController);
      const service = TestBed.runInInjectionContext(() => new OwnerIndicatorDataService());

      const pendingType = service.loadRecordDetail('InvalidType', 'id-1');
      httpTesting.expectNone(() => true);
      expect(service.detailError()?.errorCode).toBe(API_ERROR_CODES.Dashboard_RecordType_Invalid);
      await pendingType;

      const pendingEmpty = service.loadRecordDetail('CareTask', '');
      httpTesting.expectNone(() => true);
      expect(service.detailError()?.errorCode).toBe(API_ERROR_CODES.Dashboard_RecordId_Required);
      await pendingEmpty;

      const pendingWhitespace = service.loadRecordDetail('CareTask', '   ');
      httpTesting.expectNone(() => true);
      expect(service.detailError()?.errorCode).toBe(API_ERROR_CODES.Dashboard_RecordId_Required);
      await pendingWhitespace;

      tearDownOwnerOperationalTestBed(httpTesting);
    });

    it('loads and validates safe record detail successfully', async () => {
      setupOwnerOperationalTestBed();
      const httpTesting = TestBed.inject(HttpTestingController);
      const service = TestBed.runInInjectionContext(() => new OwnerIndicatorDataService());

      const promise = service.loadRecordDetail('CareTask', 'task-1');
      expect(service.loadingDetail()).toBe(true);

      const req = httpTesting.expectOne(`${RECORD_BASE_URL}/CareTask/task-1`);
      expect(req.request.method).toBe('GET');

      const mockDto: SafeRecordDetailDto = {
        recordId: 'task-1',
        recordType: 'CareTask',
        status: 'Scheduled',
        title: 'Pruning Task',
        careTask: createCareTaskBranch('task-1', {
          executionDate: '2026-11-08',
          materialsCount: 0,
          priority: 'High',
          status: 'Scheduled',
          taskName: 'Pruning Task',
          totalLaborCost: 100000,
        }),
      };

      req.flush(mockDto);
      await promise;

      expect(service.loadingDetail()).toBe(false);
      expect(service.detailError()).toBeNull();
      const detail = service.recordDetail();
      expect(detail).not.toBeNull();
      expect(detail?.recordType).toBe('CareTask');
      expect(detail?.recordId).toBe('task-1');

      tearDownOwnerOperationalTestBed(httpTesting);
    });

    it('sets unknown detailError when server response fails validation', async () => {
      setupOwnerOperationalTestBed();
      const httpTesting = TestBed.inject(HttpTestingController);
      const service = TestBed.runInInjectionContext(() => new OwnerIndicatorDataService());

      const promise = service.loadRecordDetail('CareTask', 'task-1');
      const req = httpTesting.expectOne(`${RECORD_BASE_URL}/CareTask/task-1`);

      // Server returns mismatched inner id
      req.flush({
        recordId: 'task-1',
        recordType: 'CareTask',
        status: 'Scheduled',
        title: 'Pruning',
        careTask: {
          id: 'wrong-id',
          executionDate: '2026-11-08',
          materialsCount: 0,
          priority: null,
          status: 'Scheduled',
          taskName: 'Pruning',
          totalLaborCost: null,
        },
      });
      await promise;

      expect(service.loadingDetail()).toBe(false);
      expect(service.recordDetail()).toBeNull();
      expect(service.detailError()).toEqual({ kind: 'unknown' });

      tearDownOwnerOperationalTestBed(httpTesting);
    });

    it('clearRecordDetail clears detail lane and cancels in-flight detail response', async () => {
      setupOwnerOperationalTestBed();
      const httpTesting = TestBed.inject(HttpTestingController);
      const service = TestBed.runInInjectionContext(() => new OwnerIndicatorDataService());

      const promise = service.loadRecordDetail('CareTask', 'task-1');
      const req = httpTesting.expectOne(`${RECORD_BASE_URL}/CareTask/task-1`);

      service.clearRecordDetail();
      expect(service.loadingDetail()).toBe(false);
      expect(service.recordDetail()).toBeNull();

      // In-flight response arrives later
      req.flush({
        recordId: 'task-1',
        recordType: 'CareTask',
        status: 'Scheduled',
        title: 'Task',
        careTask: {
          id: 'task-1',
          executionDate: '2026-11-08',
          materialsCount: 0,
          priority: null,
          status: 'Scheduled',
          taskName: 'Task',
          totalLaborCost: null,
        },
      });
      await promise;

      // Discarded!
      expect(service.recordDetail()).toBeNull();

      tearDownOwnerOperationalTestBed(httpTesting);
    });

    it('handles HTTP 404 error when loading safe record detail', async () => {
      setupOwnerOperationalTestBed();
      const httpTesting = TestBed.inject(HttpTestingController);
      const service = TestBed.runInInjectionContext(() => new OwnerIndicatorDataService());

      const promise = service.loadRecordDetail('CareTask', 'task-404');
      const req = httpTesting.expectOne(`${RECORD_BASE_URL}/CareTask/task-404`);

      req.flush(
        { errorCode: 'Dashboard.RecordNotFound' },
        { status: 404, statusText: 'Not Found' },
      );
      await promise;

      expect(service.loadingDetail()).toBe(false);
      expect(service.recordDetail()).toBeNull();
      expect(service.detailError()).toEqual({
        kind: 'http',
        status: 404,
        errorCode: 'Dashboard.RecordNotFound',
        traceId: null,
      });

      tearDownOwnerOperationalTestBed(httpTesting);
    });

    it('maps problem details object without HandledHttpError wrapper in mapError', () => {
      setupOwnerOperationalTestBed();
      const service = TestBed.runInInjectionContext(() => new OwnerIndicatorDataService());

      const rawProblem = { status: 422, errorCode: 'Validation.Failed', traceId: 'trace-999' };
      const mapped = service.mapError(rawProblem);
      expect(mapped).toEqual({
        kind: 'http',
        status: 422,
        errorCode: 'Validation.Failed',
        traceId: 'trace-999',
      });
    });

    it('clear resets both indicator and detail lanes', () => {
      setupOwnerOperationalTestBed();
      const service = TestBed.runInInjectionContext(() => new OwnerIndicatorDataService());

      service.clear();

      expect(service.indicatorPage()).toBeNull();
      expect(service.loadingIndicator()).toBe(false);
      expect(service.indicatorError()).toBeNull();
      expect(service.selectedIndicator()).toBeNull();
      expect(service.recordDetail()).toBeNull();
      expect(service.loadingDetail()).toBe(false);
      expect(service.detailError()).toBeNull();
    });
  });

  describe('Unconditional Snapshot-First Evaluation', () => {
    it('maintains reactive subscription when transitioning between authenticated and anonymous', async () => {
      const ctx = setupOwnerOperationalTestBed();
      const httpTesting = TestBed.inject(HttpTestingController);
      const service = TestBed.runInInjectionContext(() => new OwnerIndicatorDataService());

      // 1. Authenticated user loads data
      const promise = service.loadIndicator('DueCare', 1, 10);
      const req = httpTesting.expectOne(
        `${INDICATOR_BASE_URL}/DueCare?pageNumber=1&pageSize=10&orchardId=11111111-1111-1111-1111-111111111111`,
      );
      const dto = makePaginatedDto(1, 10, 5);
      req.flush(dto);
      await promise;

      expect(service.indicatorPage()).toEqual(dto);

      // 2. Auth changes to anonymous: all computed signals immediately return null/false/idle
      ctx.sessionStateSignal.set('anonymous');
      expect(service.indicatorPage()).toBeNull();
      expect(service.loadingIndicator()).toBe(false);

      // 3. User logs back in as OrchardOwner: state is cleanly reset to idle (no stale data leak across sessions)
      ctx.sessionStateSignal.set('authenticated');
      expect(service.indicatorPage()).toBeNull();

      tearDownOwnerOperationalTestBed(httpTesting);
    });

    it('M8: discards in-flight indicator response on auth roundtrip (pending -> anonymous -> authenticated with same role/epoch) without resurrecting state on resolve', async () => {
      const ctx = setupOwnerOperationalTestBed();
      const httpTesting = TestBed.inject(HttpTestingController);
      const service = TestBed.runInInjectionContext(() => new OwnerIndicatorDataService());

      // 1. Authenticated user starts loading indicator
      const promise = service.loadIndicator('DueCare', 1, 10);
      expect(service.loadingIndicator()).toBe(true);

      const req = httpTesting.expectOne(
        `${INDICATOR_BASE_URL}/DueCare?pageNumber=1&pageSize=10&orchardId=11111111-1111-1111-1111-111111111111`,
      );

      // 2. Auth transitions to anonymous while request is still pending in-flight
      ctx.sessionStateSignal.set('anonymous');

      // 3. Public getter to materialize context under anonymous
      expect(service.indicatorPage()).toBeNull();
      expect(service.loadingIndicator()).toBe(false);
      expect(service.indicatorError()).toBeNull();

      // 4. Auth transitions back to authenticated with same role and same epoch
      ctx.sessionStateSignal.set('authenticated');

      // 5. Public getter to materialize context under renewed authenticated session (new contextToken generated)
      expect(service.indicatorPage()).toBeNull();
      expect(service.loadingIndicator()).toBe(false);
      expect(service.indicatorError()).toBeNull();

      // 6. Late HTTP flush resolves with valid DTO
      const dto = makePaginatedDto(1, 10, 5);
      req.flush(dto);
      await promise;

      // 7. Assert idle/null/no resurrection (contextToken mismatch prevented stale settlement)
      expect(service.indicatorPage()).toBeNull();
      expect(service.loadingIndicator()).toBe(false);
      expect(service.indicatorError()).toBeNull();

      tearDownOwnerOperationalTestBed(httpTesting);
    });

    it('M8: discards in-flight indicator error on auth roundtrip without resurrecting error state on reject', async () => {
      const ctx = setupOwnerOperationalTestBed();
      const httpTesting = TestBed.inject(HttpTestingController);
      const service = TestBed.runInInjectionContext(() => new OwnerIndicatorDataService());

      const promise = service.loadIndicator('DueCare', 1, 10);
      expect(service.loadingIndicator()).toBe(true);

      const req = httpTesting.expectOne(
        `${INDICATOR_BASE_URL}/DueCare?pageNumber=1&pageSize=10&orchardId=11111111-1111-1111-1111-111111111111`,
      );

      ctx.sessionStateSignal.set('anonymous');
      expect(service.indicatorPage()).toBeNull();
      expect(service.loadingIndicator()).toBe(false);

      ctx.sessionStateSignal.set('authenticated');
      expect(service.indicatorPage()).toBeNull();
      expect(service.loadingIndicator()).toBe(false);

      req.flush(
        { message: 'Internal Server Error' },
        { status: 500, statusText: 'Internal Server Error' },
      );
      await promise;

      expect(service.indicatorPage()).toBeNull();
      expect(service.loadingIndicator()).toBe(false);
      expect(service.indicatorError()).toBeNull();

      tearDownOwnerOperationalTestBed(httpTesting);
    });

    it('M8: discards in-flight record detail response on auth roundtrip without resurrecting detail state on resolve', async () => {
      const ctx = setupOwnerOperationalTestBed();
      const httpTesting = TestBed.inject(HttpTestingController);
      const service = TestBed.runInInjectionContext(() => new OwnerIndicatorDataService());

      const promise = service.loadRecordDetail('CareTask', 'task-1');
      expect(service.loadingDetail()).toBe(true);

      const req = httpTesting.expectOne(`${RECORD_BASE_URL}/CareTask/task-1`);

      ctx.sessionStateSignal.set('anonymous');
      expect(service.recordDetail()).toBeNull();
      expect(service.loadingDetail()).toBe(false);
      expect(service.detailError()).toBeNull();

      ctx.sessionStateSignal.set('authenticated');
      expect(service.recordDetail()).toBeNull();
      expect(service.loadingDetail()).toBe(false);
      expect(service.detailError()).toBeNull();

      const mockDto: SafeRecordDetailDto = {
        recordId: 'task-1',
        recordType: 'CareTask',
        status: 'Scheduled',
        title: 'Pruning Task',
        careTask: createCareTaskBranch('task-1', {
          executionDate: '2026-11-08',
          materialsCount: 0,
          priority: 'High',
          status: 'Scheduled',
          taskName: 'Pruning Task',
          totalLaborCost: 100000,
        }),
      };

      req.flush(mockDto);
      await promise;

      expect(service.recordDetail()).toBeNull();
      expect(service.loadingDetail()).toBe(false);
      expect(service.detailError()).toBeNull();

      tearDownOwnerOperationalTestBed(httpTesting);
    });

    it('M8: discards in-flight record detail error on auth roundtrip without resurrecting detail error state on reject', async () => {
      const ctx = setupOwnerOperationalTestBed();
      const httpTesting = TestBed.inject(HttpTestingController);
      const service = TestBed.runInInjectionContext(() => new OwnerIndicatorDataService());

      const promise = service.loadRecordDetail('CareTask', 'task-1');
      expect(service.loadingDetail()).toBe(true);

      const req = httpTesting.expectOne(`${RECORD_BASE_URL}/CareTask/task-1`);

      ctx.sessionStateSignal.set('anonymous');
      expect(service.recordDetail()).toBeNull();
      expect(service.loadingDetail()).toBe(false);

      ctx.sessionStateSignal.set('authenticated');
      expect(service.recordDetail()).toBeNull();
      expect(service.loadingDetail()).toBe(false);

      req.flush(
        { message: 'Internal Server Error' },
        { status: 500, statusText: 'Internal Server Error' },
      );
      await promise;

      expect(service.recordDetail()).toBeNull();
      expect(service.loadingDetail()).toBe(false);
      expect(service.detailError()).toBeNull();

      tearDownOwnerOperationalTestBed(httpTesting);
    });
  });
});
