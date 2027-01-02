import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { provideRouter } from '@angular/router';
import { By } from '@angular/platform-browser';
import {
  MissingTranslationHandler,
  MissingTranslationHandlerParams,
  provideTranslateService,
  TranslateService,
} from '@ngx-translate/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CooperativeIndicatorItemResponse } from '@api/models/cooperative-indicator-item-response';
import { PaginatedListOfCooperativeIndicatorItemResponse } from '@api/models/paginated-list-of-cooperative-indicator-item-response';
import {
  CooperativeCanonicalIndicator,
  CooperativeContractProgress,
  ValidatedCooperativeRecordDetail,
} from '@core/monitoring/models/cooperative-dashboard.model';
import { LanguageService } from '@core/i18n/language.service';
import { CooperativeRecordDetailDrawer } from '@features/overview/components/cooperative-record-detail-drawer/cooperative-record-detail-drawer';
import { CooperativeDashboard } from '@features/overview/cooperative-dashboard/cooperative-dashboard';
import { CooperativeDashboardService } from '@features/overview/services/cooperative-dashboard.service';

declare const require: (id: 'fs') => { readFileSync(path: string, encoding: string): string };
declare const process: { cwd(): string };
const catalog: Record<string, string> = JSON.parse(
  require('fs').readFileSync(`${process.cwd()}/public/i18n/vi.json`, 'utf8'),
);
const B2 =
  'Contract fulfillment aggregates and completion rates are unavailable due to unnormalized units.';

class CooperativeMissingHandler implements MissingTranslationHandler {
  /**
   * Keeps intentionally empty English catalogs independent of cached Vietnamese entries.
   * @param params - Missing English-text key.
   * @returns {string} Original source key.
   */
  handle(params: MissingTranslationHandlerParams): string {
    return params.key;
  }
}

const campaign: ValidatedCooperativeRecordDetail = {
  recordType: 'InputCampaign',
  recordId: 'technical-campaign-id',
  status: 'Purchased',
  title: 'Đợt mua vật tư',
  inputCampaign: {
    id: 'technical-campaign-id',
    campaignName: 'Đợt mua vật tư',
    status: 'Purchased',
    startDate: '2026-12-31',
    endDate: '2027-01-01',
    itemsCount: 1,
    items: [
      {
        campaignItemId: 'item-1',
        productName: '<b>Vật tư</b>',
        unitName: 'bao',
        requestedQuantity: 100,
        allocatedQuantity: 90,
        purchasedQuantity: 0,
        supplierReceivedQuantity: 0,
        handedOverQuantity: 0,
        confirmedReceivedQuantity: 0,
      },
    ],
  },
};
const contract = {
  recordType: 'OutputContract',
  recordId: 'technical-contract-id',
  status: 'Open',
  title: 'Hợp đồng',
  outputContract: {
    id: 'technical-contract-id',
    contractCode: 'HD-01',
    status: 'Open',
    deliveryDeadline: '2027-01-01',
    progress: {
      totalItemsCount: 2,
      fulfilledItemsCount: 1,
      items: [
        {
          contractItemId: 'item-1',
          fruitTypeId: 'fruit-1',
          varietyId: null,
          qualityCriteria: 'VietGAP',
          unitId: 'kg',
          unitName: 'kg',
          requiredQuantity: 987654,
          acceptedQuantity: 123456,
          shortfallQuantity: 864198,
          deliveryDeadline: '2027-01-01',
        },
      ],
    },
  },
} satisfies ValidatedCooperativeRecordDetail;

/**
 * Creates fresh typed signals for the list template without replacing the real template.
 * @returns An isolated cooperative service test double.
 */
function createListService() {
  return {
    data: signal(null),
    loading: signal(false),
    error: signal(null),
    indicatorPage: signal<PaginatedListOfCooperativeIndicatorItemResponse | null>(null),
    loadingIndicator: signal(false),
    indicatorError: signal(null),
    selectedIndicator: signal<CooperativeCanonicalIndicator | null>(null),
    recordDetail: signal<ValidatedCooperativeRecordDetail | null>(null),
    loadingDetail: signal(false),
    detailError: signal(null),
    contractProgress: signal<CooperativeContractProgress | null>(null),
    loadingContractProgress: signal(false),
    contractProgressError: signal(null),
    loadContractProgress: vi.fn().mockResolvedValue(undefined),
    loadDashboard: vi.fn().mockResolvedValue(undefined),
    loadIndicator: vi.fn().mockResolvedValue(undefined),
    clear: vi.fn(),
    clearRecordDetail: vi.fn(),
    loadRecordDetail: vi.fn().mockResolvedValue(undefined),
  };
}

describe('FE07 cooperative Vietnamese actual template integration', () => {
  let mock: ReturnType<typeof createListService>;
  beforeEach(async () => {
    mock = createListService();
    await TestBed.configureTestingModule({
      imports: [CooperativeRecordDetailDrawer, CooperativeDashboard],
      providers: [
        provideRouter([]),
        provideTranslateService({
          missingTranslationHandler: {
            provide: MissingTranslationHandler,
            useClass: CooperativeMissingHandler,
          },
        }),
      ],
    })
      .overrideComponent(CooperativeDashboard, {
        set: { providers: [{ provide: CooperativeDashboardService, useValue: mock }] },
      })
      .compileComponents();
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('vi', catalog);
    translate.setTranslation('en', {});
    await translate.use('vi');
  });

  it('translates Purchased, formats calendar boundaries and keeps technical IDs collapsed while preserving zero and escaped product names', async () => {
    const fixture = TestBed.createComponent(CooperativeRecordDetailDrawer);
    fixture.componentRef.setInput('visible', true);
    fixture.componentRef.setInput('detail', campaign);
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    expect(root.querySelector('p-tag[severity="secondary"]')?.textContent).toContain('Đã mua');
    expect(root.textContent).not.toContain('Purchased');
    expect(root.textContent).toContain('31/12/2026');
    expect(root.textContent).toContain('01/01/2027');
    expect(root.textContent).not.toContain('2026-12-31');
    const support = root.querySelector<HTMLDetailsElement>('details[data-cooperative-support]');
    expect(support?.open).toBe(false);
    expect(support?.querySelector('summary')?.textContent).toContain('Chi tiết hỗ trợ');
    expect(support?.textContent).toContain('Mã bản ghi dùng khi cần hỗ trợ');
    expect(support?.textContent).toContain(campaign.recordId);
    const branch = root.querySelector('.data-branch-input-campaign');
    expect(branch?.textContent).toContain('<b>Vật tư</b>');
    expect(branch?.querySelector('b')).toBeNull();
    expect(
      Array.from(branch?.querySelectorAll('span.font-mono') ?? [], (e) => e.textContent?.trim()),
    ).toEqual(['100', '90', '0', '0 bao', '0 bao', '0 bao']);
    expect(branch?.querySelector('.grid.grid-cols-1')).not.toBeNull();
    fixture.componentRef.setInput('detail', {
      ...campaign,
      inputCampaign: { ...campaign.inputCampaign, startDate: null, endDate: null },
    });
    await fixture.whenStable();
    expect(
      root.querySelector('.data-branch-input-campaign')?.textContent?.match(/—/g),
    ).toHaveLength(1);
    expect(root.querySelector('.data-branch-input-campaign')?.textContent).toContain(
      'Chưa có thông tin',
    );
    await TestBed.inject(TranslateService).use('en');
    TestBed.inject(LanguageService).currentLang.set('en');
    await fixture.whenStable();
    expect(support?.querySelector('summary')?.textContent).toContain('Support details');
    expect(root.querySelector('p-tag[severity="secondary"]')?.textContent).toContain('Purchased');
    expect(root.textContent).not.toContain('Đã mua');
  });

  it('binds item progress through the dashboard into the Vietnamese detail drawer', async () => {
    const fixture = TestBed.createComponent(CooperativeDashboard);
    mock.recordDetail.set(contract);
    mock.contractProgress.set({
      contractId: contract.recordId,
      items: [
        {
          contractItemId: 'i1',
          unitId: 'u1',
          deliveryDeadline: '2027-01-01',
          isOverdue: false,
          requiredQuantity: 100,
          totalCommitted: 90,
          totalAllocated: 80,
          totalDelivered: 70,
          pendingInspectionQuantity: 10,
          totalAccepted: 55,
          totalRejected: 5,
          remainingQuantity: 45,
          fruitName: 'Sầu riêng',
          varietyName: null,
          qualityCriteria: 'VietGAP, nguyên vẹn',
          unitName: 'Thùng',
        },
      ],
    });
    fixture.componentInstance.isDrawerOpen.set(true);
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    expect(root.querySelector('[data-progress-accepted]')?.textContent?.trim()).toBe('55 Thùng');
    expect(root.querySelector('[data-progress-delivered]')?.textContent?.trim()).toBe('70 Thùng');
    expect(root.textContent).toContain('Tiến độ giao từng mặt hàng');
    expect(root.querySelector('[data-progress-quality]')?.textContent).toContain(
      'VietGAP, nguyên vẹn',
    );
    expect(root.textContent).toContain('Đã đạt kiểm phẩm');
    expect(root.textContent).not.toContain('Contract item accepted quantity');
    expect(root.textContent).not.toMatch(/123[.,]?456|987[.,]?654/);
  });

  it('uses contextual contract status in both header and body while suppressing aggregate quantities', async () => {
    const fixture = TestBed.createComponent(CooperativeRecordDetailDrawer);
    fixture.componentRef.setInput('visible', true);
    fixture.componentRef.setInput('detail', contract);
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    expect(root.querySelector('p-tag[severity="secondary"]')?.textContent).toContain(
      'Đang thực hiện',
    );
    const branch = root.querySelector('.data-branch-output-contract');
    expect(branch?.textContent).toContain('Đang thực hiện');
    expect(branch?.textContent).toContain('01/01/2027');
    expect(branch?.textContent).toContain('HD-01');
    expect(branch?.textContent).toContain(catalog[B2]);
    expect(branch?.textContent).not.toContain('Open');
    expect(root.textContent).not.toMatch(/123[.,]?456|987[.,]?654/);
    await TestBed.inject(TranslateService).use('en');
    await fixture.whenStable();
    expect(branch?.textContent).toContain('Contract open for deliveries');
  });

  it('keeps request status contextual and orchard identifiers secondary without translating user notes', async () => {
    const fixture = TestBed.createComponent(CooperativeRecordDetailDrawer);
    const detail: ValidatedCooperativeRecordDetail = {
      recordType: 'SupplementaryRequest',
      recordId: 'request-id',
      title: 'Yêu cầu',
      status: 'Open',
      supplementaryRequest: {
        id: 'request-id',
        requestCode: 'YC-01',
        status: 'Open',
        memberOrchardId: 'orchard-id',
        additionalQuantity: 0,
        reason: '<b>Ghi chú</b>',
      },
    };
    fixture.componentRef.setInput('visible', true);
    fixture.componentRef.setInput('detail', detail);
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    const branch = root.querySelector('.data-branch-supplementary-request');
    expect(branch?.textContent).toContain('Đang tiếp nhận');
    expect(branch?.textContent).toContain('YC-01');
    expect(branch?.querySelector('[data-supplementary-quantity]')?.textContent?.trim()).toBe('0');
    expect(branch?.textContent).not.toContain('kg');
    expect(branch?.textContent).toContain('Chi tiết này chưa có thông tin đơn vị tính.');
    expect(branch?.textContent).toContain('<b>Ghi chú</b>');
    expect(branch?.querySelector('b')).toBeNull();
    expect(branch?.textContent).not.toContain('orchard-id');
    expect(root.querySelector('details[data-cooperative-support]')?.textContent).toContain(
      'orchard-id',
    );
  });

  it('preserves published yield, timestamp and report link without removed grade projections', async () => {
    const fixture = TestBed.createComponent(CooperativeRecordDetailDrawer);
    const detail: ValidatedCooperativeRecordDetail = {
      recordType: 'SeasonProductionSummary',
      recordId: 'summary-id',
      title: 'Mùa vụ',
      status: 'Published',
      seasonProductionSummary: {
        id: 'summary-id',
        cropSeasonId: 'season-id',
        seasonName: 'Mùa vụ',
        totalYieldKg: 325,
        publishedAt: '2025-10-03T02:00:00Z',
      },
    };
    fixture.componentRef.setInput('visible', true);
    fixture.componentRef.setInput('detail', detail);
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    expect(root.querySelector('[data-cooperative-grade-note]')).toBeNull();
    expect(root.textContent).toContain('325 kg');
    expect(root.textContent).not.toContain('%');
    expect(root.textContent).toContain('09:00 03/10/2025');
    const link = root.querySelector<HTMLAnchorElement>('a.data-production-summary-link');
    expect(link?.getAttribute('href')).toContain('cropSeasonId=season-id');
    expect(link?.tabIndex).toBe(0);
    expect(fixture.componentInstance.detail()).toEqual(detail);
    await TestBed.inject(TranslateService).use('en');
    await fixture.whenStable();
    expect(root.querySelector('[data-cooperative-grade-note]')).toBeNull();
    expect(root.textContent).toContain('325 kg');
  });

  it('localizes every indicator context without parsing English metadata or exposing mixed-unit ratios', async () => {
    const fixture = TestBed.createComponent(CooperativeDashboard);
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    for (const [indicator, status, label, subtitle, additionalInfo] of [
      ['OutputContracts', 'Open', 'Đang thực hiện', 'Tên bên mua', 'Accepted: 123456 / 987654'],
      ['ActiveCampaigns', 'Purchased', 'Đã mua', 'Deadline: 2027-01-01', 'Items: 10'],
      [
        'OpenSupplementaryRequests',
        'Open',
        'Đang tiếp nhận',
        'Quantity: 50',
        '<b>Ghi chú của người dùng</b>',
      ],
      ['PublishedSummaries', 'Published', 'Đã công bố', 'Tên vườn', 'Total Yield: 325 kg'],
      [
        'UnpublishedOrchards',
        'Unshared',
        'Chưa có báo cáo được công bố',
        null,
        'No published summaries',
      ],
      [
        'ItemDemands',
        'Active',
        'Đang theo dõi',
        'Tên đợt mua (bao)',
        'Req: 100, Alloc: 90, Pur: 80',
      ],
    ] satisfies [CooperativeCanonicalIndicator, string, string, string | null, string][]) {
      const item: CooperativeIndicatorItemResponse = {
        indicator,
        status,
        id: 'record-id',
        title:
          indicator === 'OpenSupplementaryRequests'
            ? 'Supplementary Request'
            : 'Tên <b>người dùng</b>',
        date: '2026-12-21',
        subtitle,
        additionalInfo,
        contractProgress: indicator === 'OutputContracts' ? contract.outputContract.progress : null,
      };
      mock.selectedIndicator.set(indicator);
      mock.indicatorPage.set({
        items: [item],
        metadata: {
          pageNumber: 1,
          pageSize: 10,
          totalCount: 1,
          totalPages: 1,
          hasNextPage: false,
          hasPreviousPage: false,
        },
      });
      await fixture.whenStable();
      const row = root.querySelector('.overview-record');
      expect(row?.querySelector('p-tag')?.textContent).toContain(label);
      expect(row?.textContent).not.toMatch(
        /Accepted:|Deadline:|Items:|Quantity:|Total Yield:|Req:|Alloc:|Pur:|No published summaries/,
      );
      expect(row?.querySelector('b')).toBeNull();
      if (indicator === 'OutputContracts') {
        expect(row?.querySelector('[data-contract-item-count]')?.textContent).toMatch(
          /Đủ lượng\s+1\/2\s+mặt hàng/,
        );
        expect(row?.textContent).toContain('Tên bên mua');
        expect(row?.textContent).not.toMatch(/123456|987654/);
        const button = fixture.debugElement.query(By.css('.data-indicator-item-view-btn'));
        button.triggerEventHandler('click');
        expect(mock.loadRecordDetail).toHaveBeenCalledWith('OutputContract', 'record-id');
      }
      if (indicator === 'OpenSupplementaryRequests') {
        expect(row?.textContent).toContain(catalog['Supplementary Request']);
        expect(row?.textContent).toContain('<b>Ghi chú của người dùng</b>');
      }
      if (indicator === 'ItemDemands') expect(row?.textContent).toContain('Tên đợt mua (bao)');
    }
  });
});
