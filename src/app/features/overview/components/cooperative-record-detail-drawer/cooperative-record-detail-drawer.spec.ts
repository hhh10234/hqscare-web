import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import {
  MissingTranslationHandler,
  MissingTranslationHandlerParams,
  provideTranslateService,
  TranslateService,
} from '@ngx-translate/core';
import { describe, expect, it } from 'vitest';
import { ValidatedCooperativeRecordDetail } from '@core/monitoring/models/cooperative-dashboard.model';
import { LanguageService } from '@core/i18n/language.service';
import { CooperativeRecordDetailDrawer } from './cooperative-record-detail-drawer';

interface FsModule {
  readFileSync: (path: string, encoding: string) => string;
}

interface PathModule {
  resolve: (...paths: string[]) => string;
}

interface NodeRequire {
  (id: 'fs'): FsModule;
  (id: 'path'): PathModule;
}

declare const require: NodeRequire;
declare const process: { cwd: () => string };

const fs = require('fs');
const path = require('path');

/**
 * Loads the actual Vietnamese translation catalog from public/i18n/vi.json.
 *
 * @returns {Record<string, string>} Key-value map of string translation entries.
 */
function loadActualViCatalog(): Record<string, string> {
  const fullPath = path.resolve(process.cwd(), 'public/i18n/vi.json');
  const raw = fs.readFileSync(fullPath, 'utf8');
  const parsed: unknown = JSON.parse(raw);
  const result: Record<string, string> = {};
  if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) {
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === 'string') {
        result[k] = v;
      }
    }
  }
  return result;
}

class TestMissingTranslationHandler implements MissingTranslationHandler {
  handle(params: MissingTranslationHandlerParams): string {
    return params.key;
  }
}

describe('CooperativeRecordDetailDrawer', () => {
  let fixture: ComponentFixture<CooperativeRecordDetailDrawer>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [CooperativeRecordDetailDrawer],
      providers: [
        provideRouter([]),
        provideTranslateService({
          missingTranslationHandler: {
            provide: MissingTranslationHandler,
            useClass: TestMissingTranslationHandler,
          },
        }),
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(CooperativeRecordDetailDrawer);
  });

  it('renders InputCampaign detail branch correctly', () => {
    const detail: ValidatedCooperativeRecordDetail = {
      recordType: 'InputCampaign',
      recordId: 'camp-1',
      status: 'Active',
      title: 'Spring Campaign',
      inputCampaign: {
        id: 'camp-1',
        campaignName: 'Spring Fertilizer Campaign',
        status: 'Active',
        startDate: '2026-03-01',
        endDate: '2026-06-30',
        itemsCount: 1,
        items: [
          {
            campaignItemId: 'item-1',
            productName: 'NPK',
            unitName: 'Bao',
            requestedQuantity: 100,
            allocatedQuantity: 100,
            purchasedQuantity: 80,
            supplierReceivedQuantity: 80,
            handedOverQuantity: 50,
            confirmedReceivedQuantity: 50,
          },
        ],
      },
    };

    fixture.componentRef.setInput('visible', true);
    fixture.componentRef.setInput('detail', detail);
    fixture.detectChanges();

    const compiled = fixture.nativeElement;
    expect(compiled.querySelector('.data-branch-input-campaign')).toBeTruthy();
    expect(compiled.textContent).toContain('Spring Fertilizer Campaign');
    expect(compiled.textContent).toContain('NPK');
  });

  it('renders OutputContract and strictly enforces B2 suppression of quantities', () => {
    const detail: ValidatedCooperativeRecordDetail = {
      recordType: 'OutputContract',
      recordId: 'contract-1',
      status: 'InProgress',
      title: 'Output Contract 1',
      outputContract: {
        id: 'contract-1',
        contractCode: 'CTR-001',
        deliveryDeadline: '2026-12-01',
        status: 'InProgress',
        totalQuantity: 50000,
        acceptedQuantity: 40000,
      },
    };

    fixture.componentRef.setInput('visible', true);
    fixture.componentRef.setInput('detail', detail);
    fixture.detectChanges();

    const compiled = fixture.nativeElement;
    expect(compiled.querySelector('.data-branch-output-contract')).toBeTruthy();
    expect(compiled.textContent).toContain('CTR-001');
    // Must NOT display 50000 or 40000 quantities
    expect(compiled.textContent).not.toContain('50000');
    expect(compiled.textContent).not.toContain('40000');
    expect(compiled.textContent).toContain(
      'Contract fulfillment aggregates and completion rates are unavailable due to unnormalized units.',
    );
  });

  it('renders SeasonProductionSummary with grades list', () => {
    const detail: ValidatedCooperativeRecordDetail = {
      recordType: 'SeasonProductionSummary',
      recordId: 'sum-1',
      status: 'Published',
      title: 'Summary 1',
      seasonProductionSummary: {
        id: 'sum-1',
        cropSeasonId: 'season-1',
        seasonName: 'Durian Season 2026',
        totalYieldKg: 20000,
        publishedAt: '2026-11-20',
        grades: [
          {
            harvestGradeId: 'g-1',
            gradeName: 'Grade A',
            quantityKg: 12000,
            percentage: 60,
          },
        ],
      },
    };

    fixture.componentRef.setInput('visible', true);
    fixture.componentRef.setInput('detail', detail);
    fixture.detectChanges();

    const compiled = fixture.nativeElement;
    expect(compiled.querySelector('.data-branch-production-summary')).toBeTruthy();
    expect(compiled.querySelector('.data-production-summary-link')?.getAttribute('href')).toBe(
      '/monitoring/production-summary?cropSeasonId=season-1',
    );
    expect(compiled.textContent).toContain('Durian Season 2026');
    expect(compiled.textContent).toContain('Grade A');
    expect(compiled.textContent).toContain('12.000 kg');
    expect(compiled.textContent).toContain('60%');
  });

  it('renders responsive header container with shrink-0 and wrap classes', () => {
    const detail: ValidatedCooperativeRecordDetail = {
      recordType: 'SeasonProductionSummary',
      recordId: 'sum-1',
      status: 'Published',
      title: 'Summary 1',
      seasonProductionSummary: {
        id: 'sum-1',
        cropSeasonId: 'season-1',
        seasonName: 'Durian Season 2026',
        totalYieldKg: 20000,
        publishedAt: '2026-11-20T10:30:00Z',
        grades: [],
      },
    };

    fixture.componentRef.setInput('visible', true);
    fixture.componentRef.setInput('detail', detail);
    fixture.detectChanges();

    const compiled = fixture.nativeElement;
    const headerTitle = compiled.querySelector('h2');
    expect(headerTitle).toBeTruthy();
    expect(headerTitle?.classList.contains('shrink-0')).toBe(true);

    const headerContainer = headerTitle?.parentElement;
    expect(headerContainer).toBeTruthy();
    expect(headerContainer?.classList.contains('flex-wrap')).toBe(true);
    expect(headerContainer?.classList.contains('min-w-0')).toBe(true);
    expect(headerContainer?.classList.contains('pr-6')).toBe(true);
  });

  it('translates record type and status via real Vietnamese catalog and formats +07:00 datetime and percentage', () => {
    const translateService = TestBed.inject(TranslateService);
    const languageService = TestBed.inject(LanguageService);

    const actualViCatalog = loadActualViCatalog();
    translateService.setTranslation('vi', actualViCatalog);
    translateService.use('vi');
    languageService.currentLang.set('vi');

    const detail: ValidatedCooperativeRecordDetail = {
      recordType: 'SeasonProductionSummary',
      recordId: 'sum-2',
      status: 'Published',
      title: 'Báo cáo vụ sầu riêng 2026',
      seasonProductionSummary: {
        id: 'sum-2',
        cropSeasonId: 'season-2',
        seasonName: 'Vụ sầu riêng',
        totalYieldKg: 1500,
        publishedAt: '2026-11-05T17:30:00Z', // UTC 17:30 -> +07:00 next day 00:30 06/11/2026
        grades: [
          {
            harvestGradeId: 'g-1',
            gradeName: 'Hạng A',
            quantityKg: 1000,
            percentage: 66.67,
          },
          {
            harvestGradeId: 'g-2',
            gradeName: 'Hạng B',
            quantityKg: 0,
            percentage: 0,
          },
        ],
      },
    };

    fixture.componentRef.setInput('visible', true);
    fixture.componentRef.setInput('detail', detail);
    fixture.detectChanges();

    const compiled = fixture.nativeElement;
    // Real Vietnamese translations from actual vi.json
    expect(compiled.textContent).toContain('Chi tiết bản ghi');
    expect(compiled.textContent).toContain('Báo cáo tổng kết mùa vụ');
    expect(compiled.textContent).toContain('Đã công bố');

    // +07:00 Datetime formatting with UTC rollover
    expect(compiled.textContent).toContain('00:30 06/11/2026');

    // Percentage localized in vi: 66,67% and 0%
    expect(compiled.textContent).toContain('66,67%');
    expect(compiled.textContent).toContain('0%');

    // Switch to en and verify English labels, no Vietnamese labels, and decimal point percentage formatting
    translateService.setTranslation('en', {});
    translateService.use('en');
    languageService.currentLang.set('en');
    fixture.detectChanges();

    expect(compiled.textContent).toContain('Record Detail');
    expect(compiled.textContent).toContain('Season Production Summary');
    expect(compiled.textContent).toContain('Already published');
    const statusTagEn = compiled.querySelector('.flex.items-center.justify-between p-tag');
    expect(statusTagEn?.textContent?.trim()).toBe('Already published');
    expect(compiled.textContent).toContain('66.67%');
    expect(compiled.textContent).not.toContain('Chi tiết bản ghi');
    expect(compiled.textContent).not.toContain('Báo cáo tổng kết mùa vụ');
    expect(compiled.textContent).not.toContain('Đã công bố');
    expect(compiled.textContent).not.toContain('66,67%');
  });

  it('preserves raw fallback without generic translation for unmapped recordType and statuses with actual catalog', () => {
    const translateService = TestBed.inject(TranslateService);
    const languageService = TestBed.inject(LanguageService);

    const actualViCatalog = loadActualViCatalog();
    translateService.setTranslation('vi', actualViCatalog);
    translateService.use('vi');
    languageService.currentLang.set('vi');

    // Test SupplementaryRequest with status 'Pending' (exists in vi.json as 'Chờ nghiệm thu')
    const detail: ValidatedCooperativeRecordDetail = {
      recordType: 'SupplementaryRequest',
      recordId: 'req-pending-1',
      status: 'Pending',
      title: 'Yêu cầu phân bón',
      supplementaryRequest: {
        id: 'req-pending-1',
        requestCode: 'REQ-001',
        memberOrchardId: 'orchard-1',
        additionalQuantity: 50,
        status: 'Pending',
        reason: 'Thiếu vật tư',
      },
    };

    fixture.componentRef.setInput('visible', true);
    fixture.componentRef.setInput('detail', detail);
    fixture.detectChanges();

    const compiled = fixture.nativeElement;
    // Mapped recordType translates to Vietnamese via actual catalog
    expect(compiled.textContent).toContain('Yêu cầu bổ sung');
    // Unmapped status 'Pending' MUST display raw 'Pending' and NOT 'Chờ nghiệm thu'
    expect(compiled.textContent).toContain('Pending');
    expect(compiled.textContent).not.toContain('Chờ nghiệm thu');

    // Test OutputContract with status 'Rejected' (exists in vi.json as 'Loại dạt')
    const contractDetail: ValidatedCooperativeRecordDetail = {
      recordType: 'OutputContract',
      recordId: 'contract-rej-1',
      status: 'Rejected',
      title: 'Hợp đồng xuất khẩu',
      outputContract: {
        id: 'contract-rej-1',
        contractCode: 'CTR-001',
        acceptedQuantity: 0,
        totalQuantity: 1000,
        deliveryDeadline: '2026-12-01',
        status: 'Rejected',
      },
    };

    fixture.componentRef.setInput('detail', contractDetail);
    fixture.detectChanges();

    expect(compiled.textContent).toContain('Hợp đồng đầu ra');
    // Unmapped status 'Rejected' MUST display raw 'Rejected' and NOT 'Loại dạt'
    expect(compiled.textContent).toContain('Rejected');
    expect(compiled.textContent).not.toContain('Loại dạt');
  });

  it('enforces outer row flex-wrap, full UUID break-all/min-w-0, and status tag shrink-0/whitespace-nowrap on mapped Published and raw Pending branches', () => {
    const translateService = TestBed.inject(TranslateService);
    const languageService = TestBed.inject(LanguageService);
    const actualViCatalog = loadActualViCatalog();
    translateService.setTranslation('vi', actualViCatalog);
    translateService.use('vi');
    languageService.currentLang.set('vi');

    const fullUuid = 'e3b0c442-98fc-1c14-9afbf4c8996fb924-2026';

    // 1. Mapped branch: SeasonProductionSummary with status 'Published'
    const publishedDetail: ValidatedCooperativeRecordDetail = {
      recordType: 'SeasonProductionSummary',
      recordId: fullUuid,
      status: 'Published',
      title: 'Tổng kết sản lượng mùa vụ 2026',
      seasonProductionSummary: {
        id: fullUuid,
        seasonName: 'Mùa vụ 2026',
        totalYieldKg: 15000,
        publishedAt: '2026-11-20T08:00:00Z',
        cropSeasonId: 'season-pub-1',
        grades: [],
      },
    };

    fixture.componentRef.setInput('visible', true);
    fixture.componentRef.setInput('detail', publishedDetail);
    fixture.detectChanges();

    const compiled = fixture.nativeElement;
    const outerRow = compiled.querySelector('.flex.items-center.justify-between');
    expect(outerRow).toBeTruthy();
    expect(outerRow?.classList.contains('flex-wrap')).toBe(true);
    expect(outerRow?.classList.contains('justify-between')).toBe(true);
    expect(outerRow?.classList.contains('gap-2')).toBe(true);

    const uuidSpan = outerRow?.querySelector('span.font-mono');
    expect(uuidSpan).toBeTruthy();
    expect(uuidSpan?.classList.contains('break-all')).toBe(true);
    expect(uuidSpan?.classList.contains('min-w-0')).toBe(true);
    expect(uuidSpan?.textContent?.trim()).toBe(fullUuid);

    const tagHostPublished = outerRow?.querySelector('p-tag');
    expect(tagHostPublished).toBeTruthy();
    expect(tagHostPublished?.classList.contains('shrink-0')).toBe(true);
    expect(tagHostPublished?.classList.contains('whitespace-nowrap')).toBe(true);

    const tagInnerPublished = tagHostPublished?.querySelector('.p-tag') ?? tagHostPublished;
    expect(tagInnerPublished?.classList.contains('shrink-0')).toBe(true);
    expect(tagInnerPublished?.classList.contains('whitespace-nowrap')).toBe(true);
    expect(tagHostPublished?.textContent?.trim()).toBe('Đã công bố');

    // 2. Raw fallback branch: SupplementaryRequest with unmapped status 'Pending'
    const pendingDetail: ValidatedCooperativeRecordDetail = {
      recordType: 'SupplementaryRequest',
      recordId: fullUuid,
      status: 'Pending',
      title: 'Yêu cầu phân bón',
      supplementaryRequest: {
        id: fullUuid,
        requestCode: 'REQ-999',
        memberOrchardId: 'orchard-999',
        additionalQuantity: 100,
        status: 'Pending',
        reason: 'Bổ sung khẩn cấp',
      },
    };

    fixture.componentRef.setInput('detail', pendingDetail);
    fixture.detectChanges();

    const tagHostPending = outerRow?.querySelector('p-tag');
    expect(tagHostPending).toBeTruthy();
    expect(tagHostPending?.classList.contains('shrink-0')).toBe(true);
    expect(tagHostPending?.classList.contains('whitespace-nowrap')).toBe(true);

    const tagInnerPending = tagHostPending?.querySelector('.p-tag') ?? tagHostPending;
    expect(tagInnerPending?.classList.contains('shrink-0')).toBe(true);
    expect(tagInnerPending?.classList.contains('whitespace-nowrap')).toBe(true);
    expect(tagHostPending?.textContent?.trim()).toBe('Pending');
  });
});
