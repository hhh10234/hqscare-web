import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import {
  MissingTranslationHandler,
  MissingTranslationHandlerParams,
  provideTranslateService,
} from '@ngx-translate/core';
import { describe, expect, it } from 'vitest';
import { ValidatedCooperativeRecordDetail } from '@app/features/monitoring/models/cooperative-dashboard.model';
import { CooperativeRecordDetailDrawer } from './cooperative-record-detail-drawer';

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
    expect(compiled.textContent).toContain('Durian Season 2026');
    expect(compiled.textContent).toContain('Grade A');
    expect(compiled.textContent).toContain('12.000 kg');
    expect(compiled.textContent).toContain('60%');
  });
});
