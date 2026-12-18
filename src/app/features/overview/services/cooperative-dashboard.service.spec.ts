import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Api } from '@api/api';
import { dashboardsGetCooperativeCoordinationDashboard } from '@api/fn/dashboards/dashboards-get-cooperative-coordination-dashboard';
import { dashboardsGetCooperativeCoordinationIndicator } from '@api/fn/dashboards/dashboards-get-cooperative-coordination-indicator';
import { dashboardsGetRecordDetail } from '@api/fn/dashboards/dashboards-get-record-detail';
import { CooperativeCoordinationDashboardResponse as CooperativeCoordinationDashboardDto } from '@api/models/cooperative-coordination-dashboard-response';
import { PaginatedListOfCooperativeIndicatorItemResponse as PaginatedListOfCooperativeIndicatorItemDto } from '@api/models/paginated-list-of-cooperative-indicator-item-response';
import { AuthService } from '@core/auth/auth.service';
import { SessionState } from '@core/auth/models/auth.model';
import { HandledHttpError } from '@core/http/utils/http-error.util';
import { SYSTEM_ROLES } from '@core/routing/constants/roles.constants';
import { describe, expect, it, vi } from 'vitest';
import { CooperativeDashboardService } from './cooperative-dashboard.service';

function makeMockCoopDto(): CooperativeCoordinationDashboardDto {
  return {
    asOfDate: '2026-11-20 10:00',
    inputDemandSummary: {
      totalCampaignsCount: 3,
      totalItemsCount: 15,
      totalParticipatingOrchardsCount: 30,
      itemDemands: [],
    },
    activeCampaigns: {
      totalCount: 3,
      items: [],
    },
    outputContracts: {
      totalCount: 2,
      items: [],
    },
    openSupplementaryRequests: {
      totalCount: 1,
      items: [],
    },
    publishedSummaries: {
      totalCount: 5,
      items: [],
    },
    unpublishedOrchards: {
      totalCount: 2,
      items: [],
    },
  };
}

class MockAuthService {
  readonly sessionState = signal<SessionState>('authenticated');
  readonly role = signal<string | null>(SYSTEM_ROLES[0]); // CooperativeRepresentative
  readonly sessionEpoch = signal<number>(1);
}

class MockApi {
  invoke = vi.fn();
}

describe('CooperativeDashboardService', () => {
  let service: CooperativeDashboardService;
  let mockAuth: MockAuthService;
  let mockApi: MockApi;

  beforeEach(() => {
    mockAuth = new MockAuthService();
    mockApi = new MockApi();

    TestBed.configureTestingModule({
      providers: [
        CooperativeDashboardService,
        { provide: AuthService, useValue: mockAuth },
        { provide: Api, useValue: mockApi },
      ],
    });

    service = TestBed.inject(CooperativeDashboardService);
  });

  it('enforces role authorization: returns null when not CooperativeRepresentative', async () => {
    mockAuth.role.set(SYSTEM_ROLES[1]); // OrchardOwner

    mockApi.invoke.mockResolvedValue(makeMockCoopDto());
    await service.loadDashboard();

    expect(service.data()).toBeNull();
    expect(service.loading()).toBe(false);
    expect(mockApi.invoke).not.toHaveBeenCalled();
  });

  it('loads cooperative coordination dashboard when authorized', async () => {
    const mockDto = makeMockCoopDto();
    mockApi.invoke.mockResolvedValue(mockDto);

    const promise = service.loadDashboard();
    expect(service.loading()).toBe(true);

    await promise;

    expect(mockApi.invoke).toHaveBeenCalledWith(dashboardsGetCooperativeCoordinationDashboard, {
      boundedLimit: 5,
    });
    expect(service.loading()).toBe(false);
    expect(service.data()).toEqual(mockDto);
    expect(service.error()).toBeNull();
  });

  it('handles HTTP error in loadDashboard', async () => {
    const error = new HandledHttpError({
      status: 500,
      message: 'Server error',
    });
    mockApi.invoke.mockRejectedValue(error);

    await service.loadDashboard();

    expect(service.loading()).toBe(false);
    expect(service.data()).toBeNull();
    expect(service.error()?.kind).toBe('http');
    expect(service.error()?.status).toBe(500);
  });

  it('discards stale response when a newer loadDashboard request supersedes it', async () => {
    let resolveFirst!: (val: CooperativeCoordinationDashboardDto) => void;
    const firstPromise = new Promise<CooperativeCoordinationDashboardDto>((res) => {
      resolveFirst = res;
    });

    const secondDto = { ...makeMockCoopDto(), asOfDate: '2026-11-21 11:00' };

    mockApi.invoke
      .mockImplementationOnce(() => firstPromise)
      .mockImplementationOnce(() => Promise.resolve(secondDto));

    const p1 = service.loadDashboard();
    const p2 = service.loadDashboard();

    await p2;
    expect(service.data()?.asOfDate).toBe('2026-11-21 11:00');

    // First settles after second
    const staleDto = { ...makeMockCoopDto(), asOfDate: '2026-11-19 09:00' };
    resolveFirst(staleDto);
    await p1;

    // Stale result must not overwrite the newer result
    expect(service.data()?.asOfDate).toBe('2026-11-21 11:00');
  });

  it('loadIndicator ignores unlisted indicators and clamps pagination params', async () => {
    await service.loadIndicator('InvalidIndicator', -5, 0);
    expect(mockApi.invoke).not.toHaveBeenCalled();

    const mockPage: PaginatedListOfCooperativeIndicatorItemDto = {
      items: [
        {
          id: 'camp-1',
          indicator: 'ActiveCampaigns',
          title: 'Spring 2026',
          status: 'Active',
          subtitle: null,
          date: null,
          additionalInfo: null,
        },
      ],
      metadata: {
        pageNumber: 1,
        pageSize: 20,
        totalCount: 1,
        totalPages: 1,
        hasPreviousPage: false,
        hasNextPage: false,
      },
    };
    mockApi.invoke.mockResolvedValue(mockPage);

    await service.loadIndicator('ActiveCampaigns', -1, 0);

    expect(mockApi.invoke).toHaveBeenCalledWith(dashboardsGetCooperativeCoordinationIndicator, {
      indicator: 'ActiveCampaigns',
      pageNumber: 1,
      pageSize: 1,
    });
    expect(service.indicatorPage()).toEqual(mockPage);
  });

  it('loadRecordDetail resolves and validates safe record payload', async () => {
    const rawDetail = {
      recordType: 'OutputContract',
      recordId: 'contract-1',
      status: 'InProgress',
      title: 'Contract 1',
      outputContract: {
        id: 'contract-1',
        contractCode: 'CTR-001',
        deliveryDeadline: '2026-12-01',
        status: 'InProgress',
      },
    };
    mockApi.invoke.mockResolvedValue(rawDetail);

    await service.loadRecordDetail('OutputContract', 'contract-1');

    expect(mockApi.invoke).toHaveBeenCalledWith(dashboardsGetRecordDetail, {
      recordType: 'OutputContract',
      recordId: 'contract-1',
    });
    const detail = service.recordDetail();
    expect(detail?.recordType).toBe('OutputContract');
    if (detail?.recordType === 'OutputContract') {
      expect(detail.outputContract.contractCode).toBe('CTR-001');
    }
    expect(service.detailError()).toBeNull();
  });

  it('loadRecordDetail sets client error when payload validation fails', async () => {
    const invalidRaw = {
      recordType: 'OutputContract',
      recordId: 'different-id', // mismatch
    };
    mockApi.invoke.mockResolvedValue(invalidRaw);

    await service.loadRecordDetail('OutputContract', 'contract-1');

    expect(service.recordDetail()).toBeNull();
    expect(service.detailError()?.kind).toBe('client');
  });

  it('clear resets overview and indicator snapshots', async () => {
    mockApi.invoke.mockResolvedValue(makeMockCoopDto());
    await service.loadDashboard();
    expect(service.data()).toBeTruthy();

    service.clear();

    expect(service.data()).toBeNull();
    expect(service.loading()).toBe(false);
  });

  it('clearRecordDetail resets recordDetail without clearing indicatorPage', async () => {
    const mockPage: PaginatedListOfCooperativeIndicatorItemDto = {
      items: [],
      metadata: {
        pageNumber: 1,
        pageSize: 20,
        totalCount: 0,
        totalPages: 0,
        hasPreviousPage: false,
        hasNextPage: false,
      },
    };
    mockApi.invoke.mockResolvedValueOnce(mockPage);
    await service.loadIndicator('ActiveCampaigns', 1, 20);

    const rawDetail = {
      recordType: 'OutputContract',
      recordId: 'c-1',
      status: 'Active',
      title: 'CTR',
      outputContract: { id: 'c-1' },
    };
    mockApi.invoke.mockResolvedValueOnce(rawDetail);
    await service.loadRecordDetail('OutputContract', 'c-1');

    expect(service.recordDetail()).toBeTruthy();
    expect(service.indicatorPage()).toBeTruthy();

    service.clearRecordDetail();

    expect(service.recordDetail()).toBeNull();
    expect(service.indicatorPage()).toBeTruthy();
  });
});
