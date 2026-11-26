import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { CooperativeCoordinationDashboardDto } from '@api/models/cooperative-coordination-dashboard-dto';
import { PaginatedListOfCooperativeIndicatorItemDto } from '@api/models/paginated-list-of-cooperative-indicator-item-dto';
import {
  MissingTranslationHandler,
  MissingTranslationHandlerParams,
  provideTranslateService,
} from '@ngx-translate/core';
import { describe, expect, it } from 'vitest';
import { CooperativeIndicatorCard } from '@app/features/monitoring/components/cooperative-indicator-card/cooperative-indicator-card';
import { MonitoringDevSampleService } from '@app/features/monitoring/services/monitoring-dev-sample.service';
import {
  CooperativeCanonicalIndicator,
  CooperativeError,
  CooperativeSafeRecordType,
  ValidatedCooperativeRecordDetail,
} from '@app/features/monitoring/models/cooperative-dashboard.model';
import { CooperativeDashboardService } from '@app/features/monitoring/services/cooperative-dashboard.service';
import { CooperativeDashboard } from './cooperative-dashboard';

class TestMissingTranslationHandler implements MissingTranslationHandler {
  handle(params: MissingTranslationHandlerParams): string {
    return params.key;
  }
}

function makeMockCoopDashboard(): CooperativeCoordinationDashboardDto {
  return {
    asOfDate: '2026-11-20 15:00',
    inputDemandSummary: {
      totalCampaignsCount: 4,
      totalItemsCount: 18,
      totalParticipatingOrchardsCount: 35,
      itemDemands: [
        {
          campaignItemId: 'item-1',
          campaignId: 'camp-1',
          campaignName: 'Spring 2026',
          productName: 'Organic NPK Fertilizer',
          unitName: 'Bao (50kg)',
          totalRequestedQuantity: 500,
          totalAllocatedQuantity: 500,
          totalPurchasedQuantity: 450,
          totalReceivedQuantity: 400,
          totalHandedOverQuantity: 300,
          totalConfirmedReceivedQuantity: 280,
        },
      ],
    },
    activeCampaigns: {
      totalCount: 3,
      items: [
        {
          id: 'camp-1',
          campaignName: 'Spring 2026',
          status: 'Active',
          registrationStartDate: '2026-01-01',
          registrationEndDate: '2026-03-31',
          totalDemandsCount: 10,
        },
      ],
    },
    outputContracts: {
      totalCount: 2,
      items: [
        {
          id: 'contract-1',
          contractNumber: 'CTR-001',
          buyerName: 'MegaCorp Foods',
          contractDate: '2026-10-01',
          deliveryDeadline: '2026-12-31',
          status: 'InProgress',
          totalContractedQuantity: 100000,
          totalAcceptedQuantity: 60000,
        },
      ],
    },
    openSupplementaryRequests: {
      totalCount: 1,
      items: [
        {
          id: 'req-1',
          contractItemId: 'c-item-1',
          status: 'Pending',
          requestedQuantity: 500,
          approvedQuantity: null,
          createdAt: '2026-11-15',
          reason: 'Hail damage shortfall',
        },
      ],
    },
    publishedSummaries: {
      totalCount: 5,
      items: [
        {
          summaryId: 'sum-1',
          cropSeasonId: 'season-1',
          seasonName: 'Durian 2026',
          orchardName: 'Green Orchard',
          totalYieldKg: 40000,
          publicationDate: '2026-11-10',
          publishedAt: '2026-11-10T10:00:00Z',
        },
      ],
    },
    unpublishedOrchards: {
      totalCount: 2,
      items: [
        {
          orchardId: 'orchard-9',
          orchardName: 'Highland Farm',
          orchardCode: 'ORC-009',
        },
      ],
    },
  };
}

class MockCooperativeDashboardService {
  readonly data = signal<CooperativeCoordinationDashboardDto | null>(makeMockCoopDashboard());
  readonly loading = signal<boolean>(false);
  readonly error = signal<CooperativeError | null>(null);

  readonly indicatorPage = signal<PaginatedListOfCooperativeIndicatorItemDto | null>(null);
  readonly loadingIndicator = signal<boolean>(false);
  readonly indicatorError = signal<CooperativeError | null>(null);
  readonly selectedIndicator = signal<CooperativeCanonicalIndicator | null>(null);

  readonly recordDetail = signal<ValidatedCooperativeRecordDetail | null>(null);
  readonly loadingDetail = signal<boolean>(false);
  readonly detailError = signal<CooperativeError | null>(null);

  loadDashboardCalls = 0;
  loadIndicatorCalls: {
    indicator: CooperativeCanonicalIndicator;
    pageNumber: number;
    pageSize: number;
  }[] = [];
  loadRecordCalls: { recordType: CooperativeSafeRecordType; recordId: string }[] = [];
  clearCalled = 0;
  clearDetailCalled = 0;

  loadDashboard(): Promise<void> {
    this.loadDashboardCalls++;
    return Promise.resolve();
  }

  loadIndicator(
    indicator: CooperativeCanonicalIndicator,
    pageNumber: number,
    pageSize: number,
  ): Promise<void> {
    this.selectedIndicator.set(indicator);
    this.loadIndicatorCalls.push({ indicator, pageNumber, pageSize });
    return Promise.resolve();
  }

  loadRecordDetail(recordType: CooperativeSafeRecordType, recordId: string): Promise<void> {
    this.loadRecordCalls.push({ recordType, recordId });
    return Promise.resolve();
  }

  clear(): void {
    this.clearCalled++;
  }

  clearRecordDetail(): void {
    this.clearDetailCalled++;
    this.recordDetail.set(null);
  }
}

describe('CooperativeDashboard', () => {
  let fixture: ComponentFixture<CooperativeDashboard>;
  let component: CooperativeDashboard;
  let mockService: MockCooperativeDashboardService;

  beforeEach(async () => {
    mockService = new MockCooperativeDashboardService();

    await TestBed.configureTestingModule({
      imports: [CooperativeDashboard],
      providers: [
        provideTranslateService({
          missingTranslationHandler: {
            provide: MissingTranslationHandler,
            useClass: TestMissingTranslationHandler,
          },
        }),
      ],
    })
      .overrideComponent(CooperativeDashboard, {
        set: {
          providers: [{ provide: CooperativeDashboardService, useValue: mockService }],
        },
      })
      .compileComponents();

    fixture = TestBed.createComponent(CooperativeDashboard);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('ngOnInit triggers loadDashboard on cooperative service', () => {
    expect(mockService.loadDashboardCalls).toBeGreaterThanOrEqual(1);
  });

  it('renders 3 key metrics from inputDemandSummary', () => {
    const totalCampaignsEl = fixture.nativeElement.querySelector('.data-total-campaigns');
    const totalItemsEl = fixture.nativeElement.querySelector('.data-total-items');
    const participatingOrchardsEl = fixture.nativeElement.querySelector(
      '.data-participating-orchards',
    );

    expect(totalCampaignsEl?.textContent?.trim()).toBe('4');
    expect(totalItemsEl?.textContent?.trim()).toBe('18');
    expect(participatingOrchardsEl?.textContent?.trim()).toBe('35');
  });

  it('binds authoritative totalCount rather than items.length to indicator cards', () => {
    const cards = fixture.debugElement.queryAll(By.directive(CooperativeIndicatorCard));
    expect(cards.length).toBe(6);

    const activeCampaignsCard = cards.find(
      (c) => c.componentInstance.indicatorType() === 'ActiveCampaigns',
    );
    expect(activeCampaignsCard).toBeTruthy();
    expect(activeCampaignsCard?.componentInstance.count()).toBe(3);

    const outputContractsCard = cards.find(
      (c) => c.componentInstance.indicatorType() === 'OutputContracts',
    );
    expect(outputContractsCard?.componentInstance.count()).toBe(2);

    const summariesCard = cards.find(
      (c) => c.componentInstance.indicatorType() === 'PublishedSummaries',
    );
    expect(summariesCard?.componentInstance.count()).toBe(5);
  });

  it('renders distinct overview error state without leaking raw error', () => {
    mockService.error.set({ kind: 'http', status: 500, errorCode: 'Internal error' });
    fixture.detectChanges();

    const errBox = fixture.nativeElement.querySelector('.data-overview-error');
    expect(errBox).toBeTruthy();
    expect(errBox.textContent).toContain(
      'Unable to load cooperative coordination dashboard. Please try again.',
    );
  });

  it('selecting an indicator card loads page 1 with approved pageSize 20', () => {
    component.onSelectIndicator('OutputContracts');
    fixture.detectChanges();

    expect(mockService.loadIndicatorCalls).toContainEqual({
      indicator: 'OutputContracts',
      pageNumber: 1,
      pageSize: 20,
    });
  });

  it('selecting a contract row from output contracts table opens detail drawer with OutputContract', () => {
    const contract = makeMockCoopDashboard().outputContracts.items[0];
    component.onSelectContract(contract);
    fixture.detectChanges();

    expect(component.isDrawerOpen()).toBe(true);
    expect(mockService.loadRecordCalls).toContainEqual({
      recordType: 'OutputContract',
      recordId: 'contract-1',
    });
  });

  it('selecting a logistics item opens detail drawer with InputCampaign', () => {
    const item = makeMockCoopDashboard().inputDemandSummary.itemDemands[0];
    component.onSelectLogisticsItem(item);
    fixture.detectChanges();

    expect(component.isDrawerOpen()).toBe(true);
    expect(mockService.loadRecordCalls).toContainEqual({
      recordType: 'InputCampaign',
      recordId: 'camp-1',
    });
  });

  it('selecting a published summary opens detail drawer with SeasonProductionSummary', () => {
    const summary = makeMockCoopDashboard().publishedSummaries.items[0];
    component.onSelectPublishedSummary(summary);
    fixture.detectChanges();

    expect(component.isDrawerOpen()).toBe(true);
    expect(mockService.loadRecordCalls).toContainEqual({
      recordType: 'SeasonProductionSummary',
      recordId: 'sum-1',
    });
  });

  it('selecting an item from indicator page opens detail drawer with mapped record type', () => {
    mockService.selectedIndicator.set('OpenSupplementaryRequests');
    fixture.detectChanges();

    component.onSelectIndicatorItem({
      id: 'req-99',
      title: 'Shortfall supplement',
      indicator: 'OpenSupplementaryRequests',
      status: 'Pending',
      subtitle: null,
      date: null,
      additionalInfo: null,
    });
    fixture.detectChanges();

    expect(component.isDrawerOpen()).toBe(true);
    expect(mockService.loadRecordCalls).toContainEqual({
      recordType: 'SupplementaryRequest',
      recordId: 'req-99',
    });
  });

  it('closing drawer sets isDrawerOpen to false and clears detail state', () => {
    component.isDrawerOpen.set(true);
    component.onCloseDrawer();
    expect(component.isDrawerOpen()).toBe(false);
    expect(mockService.clearDetailCalled).toBe(1);
  });

  it('refresh reloads cooperative dashboard and active indicator with pageSize 20', () => {
    mockService.selectedIndicator.set('PublishedSummaries');
    mockService.loadDashboardCalls = 0;
    mockService.loadIndicatorCalls = [];

    component.refresh();

    expect(mockService.loadDashboardCalls).toBe(1);
    expect(mockService.loadIndicatorCalls).toContainEqual({
      indicator: 'PublishedSummaries',
      pageNumber: 1,
      pageSize: 20,
    });
  });

  it('paginator page change requests next page with validated bounds', () => {
    mockService.selectedIndicator.set('OutputContracts');
    fixture.detectChanges();

    component.onPageChange({ first: 20, rows: 20 });
    expect(mockService.loadIndicatorCalls).toContainEqual({
      indicator: 'OutputContracts',
      pageNumber: 2,
      pageSize: 20,
    });
  });

  it('mapIndicatorToRecordType maps all canonical cooperative indicators correctly', () => {
    expect(component.mapIndicatorToRecordType('ActiveCampaigns')).toBe('InputCampaign');
    expect(component.mapIndicatorToRecordType('ItemDemands')).toBe('InputCampaign');
    expect(component.mapIndicatorToRecordType('OutputContracts')).toBe('OutputContract');
    expect(component.mapIndicatorToRecordType('OpenSupplementaryRequests')).toBe(
      'SupplementaryRequest',
    );
    expect(component.mapIndicatorToRecordType('PublishedSummaries')).toBe(
      'SeasonProductionSummary',
    );
    expect(component.mapIndicatorToRecordType('UnpublishedOrchards')).toBeNull();
  });

  describe('DEV-ONLY sample mode', () => {
    let devSampleService: MonitoringDevSampleService;

    beforeEach(() => {
      devSampleService = TestBed.inject(MonitoringDevSampleService);
      devSampleService.enableSampleMode();
      fixture.detectChanges();
    });

    afterEach(() => {
      devSampleService.disableSampleMode();
    });

    it('renders synthetic sample data when sample mode is active', () => {
      expect(component.dashboard()?.asOfDate).toBe('2026-11-25T08:00:00Z');
      expect(component.loadingDashboard()).toBe(false);
      expect(component.overviewError()).toBeNull();
    });

    it('handles indicator selection across canonical indicators in sample mode', () => {
      component.onSelectIndicator('OutputContracts');
      expect(component.sampleSelectedIndicator()).toBe('OutputContracts');
      expect(component.indicatorPage()?.items[0].id).toBe('contract-01');

      component.onSelectIndicator('OpenSupplementaryRequests');
      expect(component.sampleSelectedIndicator()).toBe('OpenSupplementaryRequests');
      expect(component.indicatorPage()?.items[0].id).toBe('supp-req-01');

      component.onSelectIndicator('PublishedSummaries');
      expect(component.sampleSelectedIndicator()).toBe('PublishedSummaries');
      expect(component.indicatorPage()?.items[0].id).toBe('summary-01');

      component.onSelectIndicator('ActiveCampaigns');
      expect(component.sampleSelectedIndicator()).toBe('ActiveCampaigns');
      expect(component.indicatorPage()?.items.length).toBeGreaterThan(0);
    });

    it('opens drawer with matching ValidatedCooperativeRecordDetail on item click in sample mode', () => {
      // SupplementaryRequest
      component.onSelectIndicator('OpenSupplementaryRequests');
      component.onSelectIndicatorItem({
        id: 'supp-1',
        title: 'Supp 1',
        indicator: 'OpenSupplementaryRequests',
        status: 'Pending',
        subtitle: null,
        date: null,
        additionalInfo: null,
      });
      expect(component.isDrawerOpen()).toBe(true);
      expect(component.sampleRecordDetail()?.recordType).toBe('SupplementaryRequest');

      // SeasonProductionSummary
      component.onSelectIndicator('PublishedSummaries');
      component.onSelectIndicatorItem({
        id: 'sum-1',
        title: 'Sum 1',
        indicator: 'PublishedSummaries',
        status: 'Completed',
        subtitle: null,
        date: null,
        additionalInfo: null,
      });
      expect(component.sampleRecordDetail()?.recordType).toBe('SeasonProductionSummary');

      // OutputContract
      component.onSelectIndicator('OutputContracts');
      component.onSelectIndicatorItem({
        id: 'cont-1',
        title: 'Contract 1',
        indicator: 'OutputContracts',
        status: 'Active',
        subtitle: null,
        date: null,
        additionalInfo: null,
      });
      expect(component.sampleRecordDetail()?.recordType).toBe('OutputContract');
    });

    it('opens drawer on contract, logistics, and published summary row clicks in sample mode', () => {
      const contract = makeMockCoopDashboard().outputContracts.items[0];
      component.onSelectContract(contract);
      expect(component.isDrawerOpen()).toBe(true);
      expect(component.sampleRecordDetail()?.recordType).toBe('OutputContract');

      const logistics = makeMockCoopDashboard().inputDemandSummary.itemDemands[0];
      component.onSelectLogisticsItem(logistics);
      expect(component.isDrawerOpen()).toBe(true);
      expect(component.sampleRecordDetail()?.recordType).toBe('InputCampaign');

      const summary = makeMockCoopDashboard().publishedSummaries.items[0];
      component.onSelectPublishedSummary(summary);
      expect(component.isDrawerOpen()).toBe(true);
      expect(component.sampleRecordDetail()?.recordType).toBe('SeasonProductionSummary');

      component.onCloseDrawer();
      expect(component.isDrawerOpen()).toBe(false);
      expect(component.sampleRecordDetail()).toBeNull();
    });

    it('suppresses live calls on refresh and onPageChange in sample mode', () => {
      mockService.loadDashboardCalls = 0;
      mockService.loadIndicatorCalls = [];

      component.refresh();
      expect(mockService.loadDashboardCalls).toBe(0);

      component.onPageChange({ first: 0, rows: 10 });
      expect(mockService.loadIndicatorCalls.length).toBe(0);
    });

    it('handles sample mode exit by reloading live cooperative dashboard (R1)', () => {
      mockService.loadDashboardCalls = 0;
      devSampleService.disableSampleMode();
      TestBed.flushEffects();

      expect(mockService.loadDashboardCalls).toBe(1);
    });
  });
});
