import { inject, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { CooperativeCoordinationDashboardResponse as CooperativeCoordinationDashboardDto } from '@api/models/cooperative-coordination-dashboard-response';
import { PaginatedListOfCooperativeIndicatorItemResponse as PaginatedListOfCooperativeIndicatorItemDto } from '@api/models/paginated-list-of-cooperative-indicator-item-response';
import {
  MissingTranslationHandler,
  MissingTranslationHandlerParams,
  provideTranslateService,
  TranslateParser,
} from '@ngx-translate/core';
import { describe, expect, it, vi } from 'vitest';
import { OverviewChart } from '../components/overview-chart/overview-chart';
import {
  CooperativeCanonicalIndicator,
  CooperativeError,
  CooperativeSafeRecordType,
  ValidatedCooperativeRecordDetail,
} from '@core/monitoring/models/cooperative-dashboard.model';
import { CooperativeDashboardService } from '../services/cooperative-dashboard.service';
import { CooperativeDashboard } from './cooperative-dashboard';

class TestMissingTranslationHandler implements MissingTranslationHandler {
  private readonly parser = inject(TranslateParser);

  /**
   * Resolves English-text keys and interpolates preview counts.
   * @param params - Missing translation and its interpolation parameters.
   * @returns {string} English test text.
   */
  handle(params: MissingTranslationHandlerParams): string {
    return this.parser.interpolate(params.key, params.interpolateParams) ?? params.key;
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
        provideRouter([]),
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
      .overrideComponent(OverviewChart, { set: { template: '', imports: [] } })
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

  it('binds authoritative section counts to the priority buttons', () => {
    const root: HTMLElement = fixture.nativeElement;
    expect(root.querySelectorAll('button[data-indicator]')).toHaveLength(6);
    expect(
      root.querySelector('[data-indicator="ActiveCampaigns"] .priority-count')?.textContent?.trim(),
    ).toBe('3');
    expect(
      root.querySelector('[data-indicator="OutputContracts"] .priority-count')?.textContent?.trim(),
    ).toBe('2');
    expect(
      root
        .querySelector('[data-indicator="PublishedSummaries"] .priority-count')
        ?.textContent?.trim(),
    ).toBe('5');
  });

  it('renders VietGAP bars in the original links with a common scale and a visible zero', () => {
    const dashboard = makeMockCoopDashboard();
    dashboard.protocolGovernance = {
      activePhiWarningsCount: 0,
      pendingAdoptionAcknowledgmentsCount: 4,
      overdueMandatoryCareCount: 2,
      pendingProtocolExceptionsCount: 1,
      upcomingMandatoryCareCount: 5,
      publishedProtocolsCount: 12,
    };
    mockService.data.set(dashboard);
    fixture.detectChanges();

    const links = fixture.debugElement.queryAll(By.css('a.priority-row'));
    expect(links).toHaveLength(6);
    const bars = links.map((link) =>
      link.query(By.directive(OverviewChart)).injector.get(OverviewChart).model(),
    );
    expect(bars).toMatchObject(
      [0, 4, 2, 1, 5, 12].map((value) => ({ kind: 'priorityBar', value, maximum: 12 })),
    );
    const firstLink: HTMLAnchorElement = links[0].nativeElement;
    expect(firstLink.getAttribute('href')).toBe('/vietgap-governance/protocol-compliance');
    expect(firstLink.querySelector('.priority-count')?.textContent?.trim()).toBe('0');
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

  it('retries only the failed dashboard region and retains the requested indicator page', async () => {
    const root: HTMLElement = fixture.nativeElement;
    expect(
      root.querySelector(
        'button .pi-refresh, button.pi-refresh, [aria-label*="Refresh" i], [title*="Refresh" i], [aria-label="Reload record"], [title="Reload record"]',
      ),
    ).toBeNull();
    expect(
      Array.from(root.querySelectorAll('button'), (button) => button.textContent?.trim()),
    ).not.toContainEqual(expect.stringMatching(/^(?:Refresh|Reload record|Retry)$/i));
    component.onSelectIndicator('PublishedSummaries');
    component.onPageChange({ first: 40, rows: 20 });
    mockService.loadDashboardCalls = 0;
    mockService.loadIndicatorCalls = [];
    mockService.error.set({ kind: 'http', status: 500, errorCode: 'Unavailable' });
    mockService.indicatorError.set({ kind: 'http', status: 500, errorCode: 'Unavailable' });
    await fixture.whenStable();
    const overview = root.querySelector<HTMLButtonElement>('.data-overview-error button');
    const indicator = root.querySelector<HTMLButtonElement>('.data-indicator-error button');
    expect(overview?.textContent?.trim()).toBe('Retry');
    expect(indicator?.textContent?.trim()).toBe('Retry');
    overview?.click();
    expect(mockService.loadDashboardCalls).toBe(1);
    expect(mockService.loadIndicatorCalls).toEqual([]);
    indicator?.click();
    expect(mockService.loadIndicatorCalls).toEqual([
      { indicator: 'PublishedSummaries', pageNumber: 3, pageSize: 20 },
    ]);
    expect(mockService.loadDashboardCalls).toBe(1);
    mockService.error.set(null);
    mockService.indicatorError.set(null);
    await fixture.whenStable();
    expect(root.querySelector('.data-overview-error, .data-indicator-error')).toBeNull();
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

  it('charts the campaign item chosen with the keyboard and distinguishes a missing handover from zero', async ({
    onTestFinished,
  }) => {
    if (!Element.prototype.scrollIntoView) {
      Element.prototype.scrollIntoView = vi.fn();
      onTestFinished(() => {
        Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
      });
    }

    const dashboard = makeMockCoopDashboard();
    const first = dashboard.inputDemandSummary.itemDemands[0];
    dashboard.inputDemandSummary.itemDemands = [
      { ...first, totalHandedOverQuantity: undefined },
      {
        ...first,
        campaignItemId: 'item-2',
        campaignName: 'Summer 2026',
        productName: 'Compost',
        unitName: 'kg',
        totalRequestedQuantity: 100,
        totalPurchasedQuantity: 75,
        totalReceivedQuantity: 55,
        totalConfirmedReceivedQuantity: 25,
        totalHandedOverQuantity: 0,
      },
    ];
    mockService.data.set(dashboard);
    await fixture.whenStable();

    const chart = fixture.debugElement
      .queryAll(By.directive(OverviewChart))
      .map((node) => node.injector.get(OverviewChart))
      .find((candidate) => {
        const model = candidate.model();
        return model.kind === 'bar' && model.title === 'Purchasing progress';
      });
    if (!chart) throw new Error('Purchasing chart is absent');
    expect(chart.model()).toMatchObject({
      unit: 'Bao (50kg)',
      points: [{ value: 500 }, { value: 450 }, { value: null }],
    });

    const root: HTMLElement = fixture.nativeElement;
    const select = root.querySelector<HTMLElement>('#overview-campaign-item[role="combobox"]');
    if (!select) throw new Error('Campaign item selector is absent');
    expect(root.querySelector('#overview-campaign-item-label')?.textContent?.trim()).toBe(
      'Campaign item',
    );
    expect(select.getAttribute('aria-labelledby')).toBe('overview-campaign-item-label');
    expect(select.tabIndex).toBe(0);
    expect(select.textContent?.trim()).toBe('Spring 2026 · Organic NPK Fertilizer (Bao (50kg))');

    select.focus();
    expect(root.ownerDocument.activeElement).toBe(select);
    select.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Enter',
        code: 'Enter',
        bubbles: true,
        cancelable: true,
      }),
    );
    await fixture.whenStable();
    expect(select.getAttribute('aria-expanded')).toBe('true');
    const optionListId = select.getAttribute('aria-controls');
    const optionList = await vi.waitFor(() => {
      const list = optionListId && root.ownerDocument.getElementById(optionListId);
      if (!list) throw new Error('Campaign item options are absent');
      return list;
    });
    expect(optionList.getAttribute('role')).toBe('listbox');
    // PrimeNG marks the list as open again when its enter step runs, so wait for that step first.
    await vi.waitFor(() =>
      expect(optionList.closest<HTMLElement>('.p-overlay')?.style.zIndex).toBeTruthy(),
    );
    const options = Array.from(optionList.querySelectorAll('[role="option"]'));
    expect(options.map((option) => option.textContent?.trim())).toEqual([
      'Spring 2026 · Organic NPK Fertilizer (Bao (50kg))',
      'Summer 2026 · Compost (kg)',
    ]);

    select.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'ArrowDown',
        code: 'ArrowDown',
        bubbles: true,
        cancelable: true,
      }),
    );
    await fixture.whenStable();
    expect(select.getAttribute('aria-activedescendant')).toBe(options[1].id);
    select.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Enter',
        code: 'Enter',
        bubbles: true,
        cancelable: true,
      }),
    );
    await fixture.whenStable();

    await vi.waitFor(() => expect(select.getAttribute('aria-expanded')).toBe('false'));
    await vi.waitFor(() => expect(optionList.isConnected).toBe(false));
    expect(select.textContent?.trim()).toBe('Summer 2026 · Compost (kg)');
    expect(chart.model()).toMatchObject({
      unit: 'kg',
      points: [{ value: 100 }, { value: 75 }, { value: 0 }],
    });
  });

  it('limits the production chart to the overview items and opens a point by summary ID', () => {
    const root: HTMLElement = fixture.nativeElement;
    const chart = fixture.debugElement
      .queryAll(By.directive(OverviewChart))
      .map((node) => node.injector.get(OverviewChart))
      .find((candidate) => {
        const model = candidate.model();
        return model.kind === 'bar' && model.title === 'Published production by season';
      });
    if (!chart) throw new Error('Published production chart is absent');

    expect(root.querySelector('.data-published-scope')?.textContent?.trim()).toBe('Showing 1 of 5');
    expect(chart.model()).toMatchObject({
      unit: 'kg',
      points: [{ label: 'Durian 2026 · Green Orchard', value: 40000 }],
    });
    chart.pointSelected.emit(-1);
    expect(mockService.loadRecordCalls).toEqual([]);
    chart.pointSelected.emit(0);
    expect(mockService.loadRecordCalls).toEqual([
      { recordType: 'SeasonProductionSummary', recordId: 'sum-1' },
    ]);
  });

  it('opens a bounded supplementary request through the authorized detail path', () => {
    const root: HTMLElement = fixture.nativeElement;
    root
      .querySelector<HTMLButtonElement>(
        '[aria-labelledby="cooperative-requests-heading"] .record-row',
      )
      ?.click();

    expect(mockService.loadRecordCalls).toEqual([
      { recordType: 'SupplementaryRequest', recordId: 'req-1' },
    ]);
  });
});
