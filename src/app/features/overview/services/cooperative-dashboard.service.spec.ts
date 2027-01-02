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
import { fulfillmentGetSummary } from '@api/fn/fulfillment/fulfillment-get-summary';
import { outputContractsGetById } from '@api/fn/output-contracts/output-contracts-get-by-id';
import { unitsGetById } from '@api/fn/units/units-get-by-id';
import { fruitTypesGetById } from '@api/fn/fruit-types/fruit-types-get-by-id';
import { FulfillmentSummaryResponse } from '@api/models/fulfillment-summary-response';
import { OutputContractDetailResponse } from '@api/models/output-contract-detail-response';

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

  it('loads typed per-item progress and retries without replacing the safe header', async () => {
    const summary: FulfillmentSummaryResponse = {
      contractId: 'c1',
      rowVersion: 'v1',
      status: 'Open',
      items: [
        {
          contractItemId: 'i1',
          unitId: 'u1',
          deliveryDeadline: '2026-12-30',
          isOverdue: false,
          requiredQuantity: 100,
          totalCommitted: 90,
          totalAllocated: 80,
          totalDelivered: 70,
          pendingInspectionQuantity: 10,
          totalAccepted: 55,
          totalRejected: 5,
          remainingQuantity: 45,
        },
      ],
    };
    const contract: OutputContractDetailResponse = {
      id: 'c1',
      status: 'Open',
      rowVersion: 'v1',
      items: [
        {
          id: 'i1',
          unitId: 'u1',
          fruitTypeId: 'f1',
          varietyId: null,
          deliveryTranches: [],
          tolerancePercent: 0,
          deliveryDeadline: '2026-12-30',
          requiredQuantity: 100,
          agreedUnitPrice: 999,
          qualityCriteria: '',
          quantityDeliveredToBuyer: 0,
        },
      ],
    };
    const safe = {
      recordType: 'OutputContract',
      recordId: 'c1',
      status: 'Open',
      title: 'C1',
      outputContract: { id: 'c1' },
    };
    mockApi.invoke
      .mockResolvedValueOnce(safe)
      .mockRejectedValueOnce(new Error('unavailable'))
      .mockResolvedValueOnce(contract);
    await service.loadRecordDetail('OutputContract', 'c1');
    expect(service.recordDetail()?.recordId).toBe('c1');
    expect(service.contractProgress()).toBeNull();
    expect(service.contractProgressError()).not.toBeNull();
    mockApi.invoke
      .mockResolvedValueOnce(summary)
      .mockResolvedValueOnce(contract)
      .mockResolvedValueOnce({ id: 'u1', name: 'Thùng' })
      .mockResolvedValueOnce({ id: 'f1', name: 'Sầu riêng' });
    await service.loadContractProgress();
    expect(mockApi.invoke).toHaveBeenCalledWith(fulfillmentGetSummary, { id: 'c1' });
    expect(mockApi.invoke).toHaveBeenCalledWith(outputContractsGetById, { id: 'c1' });
    expect(mockApi.invoke).toHaveBeenCalledWith(unitsGetById, { id: 'u1' });
    expect(mockApi.invoke).toHaveBeenCalledWith(fruitTypesGetById, { id: 'f1' });
    expect(service.contractProgress()?.items[0]).toMatchObject({
      totalAccepted: 55,
      totalDelivered: 70,
      unitName: 'Thùng',
    });
    expect(service.contractProgressError()).toBeNull();
    expect(service.loadingContractProgress()).toBe(false);
    service.clearRecordDetail();
    expect(service.contractProgress()).toBeNull();
    await service.loadContractProgress();
    expect(service.loadingContractProgress()).toBe(false);
  });

  it('discards pending contract progress after close, auth epoch change or destruction', async () => {
    for (const invalidate of [
      () => service.clearRecordDetail(),
      () => mockAuth.sessionEpoch.update((value) => value + 1),
      () => service.ngOnDestroy(),
    ]) {
      let resolveSummary: ((value: FulfillmentSummaryResponse) => void) | undefined;
      const pending = new Promise<FulfillmentSummaryResponse>((resolve) => {
        resolveSummary = resolve;
      });
      mockApi.invoke
        .mockResolvedValueOnce({
          recordType: 'OutputContract',
          recordId: 'c1',
          status: 'Open',
          title: 'C1',
          outputContract: { id: 'c1' },
        })
        .mockReturnValueOnce(pending)
        .mockResolvedValueOnce({ id: 'c1', items: [], status: 'Open', rowVersion: 'v1' });
      const load = service.loadRecordDetail('OutputContract', 'c1');
      await Promise.resolve();
      expect(service.loadingContractProgress()).toBe(true);
      invalidate();
      resolveSummary?.({ contractId: 'c1', items: [], rowVersion: 'v1', status: 'Open' });
      await load;
      expect(service.contractProgress()).toBeNull();
      expect(service.loadingContractProgress()).toBe(false);
    }
  });

  it('rejects mismatched progress identities without fetching labels and keeps the safe header', async () => {
    const summary: FulfillmentSummaryResponse = {
      contractId: 'c1',
      items: [],
      status: 'Open',
      rowVersion: 'v1',
    };
    const contract: OutputContractDetailResponse = {
      id: 'c1',
      items: [],
      status: 'Open',
      rowVersion: 'v1',
    };
    for (const [progress, metadata] of [
      [{ ...summary, contractId: 'other' }, contract],
      [summary, { ...contract, id: 'other' }],
      [summary, { ...contract, items: undefined }],
      [summary, { ...contract, rowVersion: 'v2' }],
    ] satisfies [FulfillmentSummaryResponse, OutputContractDetailResponse][]) {
      mockApi.invoke.mockClear();
      mockApi.invoke
        .mockResolvedValueOnce({
          recordType: 'OutputContract',
          recordId: 'c1',
          status: 'Open',
          title: 'C1',
          outputContract: { id: 'c1' },
        })
        .mockResolvedValueOnce(progress)
        .mockResolvedValueOnce(metadata);
      await service.loadRecordDetail('OutputContract', 'c1');
      expect(service.recordDetail()?.recordId).toBe('c1');
      expect(service.contractProgress()).toBeNull();
      expect(service.contractProgressError()?.kind).toBe('client');
      expect(service.loadingContractProgress()).toBe(false);
      expect(mockApi.invoke).toHaveBeenCalledTimes(3);
    }
  });

  it('keeps newer progress when an older retry resolves or rejects later', async () => {
    const summary: FulfillmentSummaryResponse = {
      contractId: 'c1',
      items: [],
      status: 'Open',
      rowVersion: 'v1',
    };
    const contract: OutputContractDetailResponse = {
      id: 'c1',
      items: [],
      status: 'Open',
      rowVersion: 'v1',
    };
    mockApi.invoke
      .mockResolvedValueOnce({
        recordType: 'OutputContract',
        recordId: 'c1',
        status: 'Open',
        title: 'C1',
        outputContract: { id: 'c1' },
      })
      .mockResolvedValueOnce(summary)
      .mockResolvedValueOnce(contract);
    await service.loadRecordDetail('OutputContract', 'c1');
    for (const fail of [false, true]) {
      let resolve: ((value: FulfillmentSummaryResponse) => void) | undefined;
      let reject: ((reason: Error) => void) | undefined;
      const pending = new Promise<FulfillmentSummaryResponse>((res, rej) => {
        resolve = res;
        reject = rej;
      });
      mockApi.invoke.mockReturnValueOnce(pending).mockResolvedValueOnce(contract);
      const older = service.loadContractProgress();
      mockApi.invoke.mockResolvedValueOnce(summary).mockResolvedValueOnce(contract);
      await service.loadContractProgress();
      expect(service.contractProgress()).toEqual({ contractId: 'c1', items: [] });
      if (fail) reject?.(new Error('late failure'));
      else resolve?.({ ...summary, contractId: 'wrong' });
      await older;
      expect(service.contractProgress()).toEqual({ contractId: 'c1', items: [] });
      expect(service.contractProgressError()).toBeNull();
      expect(service.loadingContractProgress()).toBe(false);
    }
  });

  it('deduplicates exact label reads, rejects wrong label identities and handles lookup HTTP failures', async () => {
    const row = {
      contractItemId: 'i1',
      unitId: 'u1',
      deliveryDeadline: '2026-12-30',
      isOverdue: false,
      requiredQuantity: 100,
      totalCommitted: 90,
      totalAllocated: 80,
      totalDelivered: 70,
      pendingInspectionQuantity: 10,
      totalAccepted: 55,
      totalRejected: 5,
      remainingQuantity: 45,
    } satisfies import('@api/models/fulfillment-item-summary-response').FulfillmentItemSummaryResponse;
    const summary: FulfillmentSummaryResponse = {
      contractId: 'c1',
      status: 'Open',
      rowVersion: 'v1',
      items: [row, { ...row, contractItemId: 'i2' }],
    };
    const contract: OutputContractDetailResponse = {
      id: 'c1',
      status: 'Open',
      rowVersion: 'v1',
      items: summary.items.map((item) => ({
        id: item.contractItemId,
        unitId: item.unitId,
        fruitTypeId: 'f1',
        varietyId: 'v1',
        deliveryTranches: [],
        tolerancePercent: 0,
        deliveryDeadline: item.deliveryDeadline,
        requiredQuantity: item.requiredQuantity,
        agreedUnitPrice: 999,
        qualityCriteria: '',
        quantityDeliveredToBuyer: 0,
      })),
    };
    const unit = {
      id: 'u1',
      name: 'Thùng',
      code: 'THUNG',
      description: null,
      rowVersion: 'v1',
      status: 'Active',
    } satisfies import('@api/models/unit-response').UnitResponse;
    const fruit = {
      id: 'f1',
      name: 'Sầu riêng',
      description: null,
      rowVersion: 'v1',
      status: 'Active',
    } satisfies import('@api/models/fruit-type-response').FruitTypeResponse;
    const variety = {
      id: 'v1',
      name: 'Ri6',
      fruitTypeId: 'f1',
      fruitTypeName: 'Sầu riêng',
      description: null,
      rowVersion: 'v1',
      status: 'Active',
    } satisfies import('@api/models/variety-response').VarietyResponse;
    mockApi.invoke
      .mockResolvedValueOnce({
        recordType: 'OutputContract',
        recordId: 'c1',
        status: 'Open',
        title: 'C1',
        outputContract: { id: 'c1' },
      })
      .mockResolvedValueOnce(summary)
      .mockResolvedValueOnce(contract)
      .mockResolvedValueOnce(unit)
      .mockResolvedValueOnce(fruit)
      .mockResolvedValueOnce(variety);
    await service.loadRecordDetail('OutputContract', 'c1');
    expect(mockApi.invoke).toHaveBeenCalledTimes(6);
    expect(mockApi.invoke.mock.calls.slice(3).map((call) => call[1])).toEqual([
      { id: 'u1' },
      { id: 'f1' },
      { id: 'v1' },
    ]);
    expect(
      service.contractProgress()?.items.map((item) => [item.unitName, item.varietyName]),
    ).toEqual([
      ['Thùng', 'Ri6'],
      ['Thùng', 'Ri6'],
    ]);
    mockApi.invoke
      .mockResolvedValueOnce(summary)
      .mockResolvedValueOnce(contract)
      .mockResolvedValueOnce({ ...unit, id: 'wrong' })
      .mockResolvedValueOnce(fruit)
      .mockResolvedValueOnce(variety);
    await service.loadContractProgress();
    expect(service.contractProgress()).toBeNull();
    expect(service.contractProgressError()?.kind).toBe('client');
    mockApi.invoke
      .mockResolvedValueOnce(summary)
      .mockResolvedValueOnce(contract)
      .mockRejectedValueOnce(new HandledHttpError({ status: 503, message: 'Unavailable' }))
      .mockResolvedValueOnce(fruit)
      .mockResolvedValueOnce(variety);
    await service.loadContractProgress();
    expect(service.contractProgressError()?.kind).toBe('http');
    expect(service.recordDetail()?.recordId).toBe('c1');
    expect(service.loadingContractProgress()).toBe(false);
  });

  it('discards label results and label errors after the open detail is replaced or cleared', async () => {
    const summary: FulfillmentSummaryResponse = {
      contractId: 'c1',
      status: 'Open',
      rowVersion: 'v1',
      items: [
        {
          contractItemId: 'i1',
          unitId: 'u1',
          deliveryDeadline: '2026-12-30',
          isOverdue: false,
          requiredQuantity: 10,
          totalCommitted: 0,
          totalAllocated: 0,
          totalDelivered: 0,
          pendingInspectionQuantity: 0,
          totalAccepted: 0,
          totalRejected: 0,
          remainingQuantity: 10,
        },
      ],
    };
    const contract: OutputContractDetailResponse = {
      id: 'c1',
      status: 'Open',
      rowVersion: 'v1',
      items: [
        {
          id: 'i1',
          unitId: 'u1',
          fruitTypeId: 'f1',
          varietyId: null,
          deliveryTranches: [],
          tolerancePercent: 0,
          deliveryDeadline: '2026-12-30',
          requiredQuantity: 10,
          agreedUnitPrice: 1,
          qualityCriteria: '',
          quantityDeliveredToBuyer: 0,
        },
      ],
    };
    const unit = {
      id: 'u1',
      name: 'Thùng',
      code: 'THUNG',
      description: null,
      rowVersion: 'v1',
      status: 'Active',
    } satisfies import('@api/models/unit-response').UnitResponse;
    const fruit = {
      id: 'f1',
      name: 'Sầu riêng',
      description: null,
      rowVersion: 'v1',
      status: 'Active',
    } satisfies import('@api/models/fruit-type-response').FruitTypeResponse;
    for (const fail of [false, true]) {
      let resolve: ((value: import('@api/models/unit-response').UnitResponse) => void) | undefined;
      let reject: ((reason: Error) => void) | undefined;
      let started: (() => void) | undefined;
      const lookupStarted = new Promise<void>((res) => {
        started = res;
      });
      const pending = new Promise<import('@api/models/unit-response').UnitResponse>((res, rej) => {
        resolve = res;
        reject = rej;
      });
      mockApi.invoke
        .mockResolvedValueOnce({
          recordType: 'OutputContract',
          recordId: 'c1',
          status: 'Open',
          title: 'C1',
          outputContract: { id: 'c1' },
        })
        .mockResolvedValueOnce(summary)
        .mockResolvedValueOnce(contract)
        .mockImplementationOnce(() => {
          started?.();
          return pending;
        })
        .mockResolvedValueOnce(fruit);
      const load = service.loadRecordDetail('OutputContract', 'c1');
      await lookupStarted;
      expect(service.loadingContractProgress()).toBe(true);
      if (fail) service.clearRecordDetail();
      else {
        mockApi.invoke.mockResolvedValueOnce({
          recordType: 'InputCampaign',
          recordId: 'campaign1',
          status: 'Active',
          title: 'Campaign',
          inputCampaign: { id: 'campaign1', items: [] },
        });
        await service.loadRecordDetail('InputCampaign', 'campaign1');
      }
      if (fail) reject?.(new Error('late label failure'));
      else resolve?.(unit);
      await load;
      expect(service.recordDetail()?.recordId ?? null).toBe(fail ? null : 'campaign1');
      expect(service.contractProgress()).toBeNull();
      expect(service.contractProgressError()).toBeNull();
      expect(service.loadingContractProgress()).toBe(false);
    }
  });

  it('does not fetch progress for a campaign, unauthorized session or destroyed service', async () => {
    mockApi.invoke.mockResolvedValueOnce({
      recordType: 'InputCampaign',
      recordId: 'campaign1',
      status: 'Active',
      title: 'Campaign',
      inputCampaign: { id: 'campaign1', items: [] },
    });
    await service.loadRecordDetail('InputCampaign', 'campaign1');
    mockApi.invoke.mockClear();
    await service.loadContractProgress();
    mockAuth.role.set(SYSTEM_ROLES[1]);
    await service.loadContractProgress();
    service.ngOnDestroy();
    await service.loadContractProgress();
    expect(mockApi.invoke).not.toHaveBeenCalled();
    expect(service.contractProgress()).toBeNull();
    expect(service.contractProgressError()).toBeNull();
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
