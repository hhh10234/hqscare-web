import { ComponentFixture, TestBed } from '@angular/core/testing';
import { CooperativeCampaignItemDemandSummaryDto } from '@api/models/cooperative-campaign-item-demand-summary-dto';
import {
  MissingTranslationHandler,
  MissingTranslationHandlerParams,
  provideTranslateService,
} from '@ngx-translate/core';
import { describe, expect, it } from 'vitest';
import { CooperativeLogisticsTable } from './cooperative-logistics-table';

class TestMissingTranslationHandler implements MissingTranslationHandler {
  handle(params: MissingTranslationHandlerParams): string {
    return params.key;
  }
}

describe('CooperativeLogisticsTable', () => {
  let fixture: ComponentFixture<CooperativeLogisticsTable>;
  let component: CooperativeLogisticsTable;

  const mockItem: CooperativeCampaignItemDemandSummaryDto = {
    campaignItemId: 'item-1',
    campaignId: 'camp-1',
    campaignName: 'Spring 2026',
    productName: 'NPK Fertilizer',
    unitName: 'Bao (50kg)',
    totalRequestedQuantity: 1000,
    totalAllocatedQuantity: 1000,
    totalPurchasedQuantity: 800,
    totalReceivedQuantity: 600,
    totalHandedOverQuantity: 400,
    totalConfirmedReceivedQuantity: 350,
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [CooperativeLogisticsTable],
      providers: [
        provideTranslateService({
          missingTranslationHandler: {
            provide: MissingTranslationHandler,
            useClass: TestMissingTranslationHandler,
          },
        }),
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(CooperativeLogisticsTable);
    component = fixture.componentInstance;
  });

  it('renders table rows with 6 logistics quantities', () => {
    fixture.componentRef.setInput('items', [mockItem]);
    fixture.detectChanges();

    const compiled = fixture.nativeElement;
    expect(compiled.querySelector('.data-logistics-row')).toBeTruthy();
    expect(compiled.querySelector('.data-req-qty')?.textContent?.trim()).toContain('1.000');
    expect(compiled.querySelector('.data-alloc-qty')?.textContent?.trim()).toContain('1.000');
    expect(compiled.querySelector('.data-purch-qty')?.textContent?.trim()).toContain('800');
    expect(compiled.querySelector('.data-recv-qty')?.textContent?.trim()).toContain('600');
    expect(compiled.querySelector('.data-hand-qty')?.textContent?.trim()).toContain('400');
    expect(compiled.querySelector('.data-conf-qty')?.textContent?.trim()).toContain('350');
  });

  it('emits selectItem when View Details is clicked', () => {
    fixture.componentRef.setInput('items', [mockItem]);
    fixture.detectChanges();

    let selected: CooperativeCampaignItemDemandSummaryDto | null = null;
    component.selectItem.subscribe((item) => {
      selected = item;
    });

    const button = fixture.nativeElement.querySelector('.data-view-item-btn');
    button.click();
    expect(selected).toEqual(mockItem);
  });

  it('renders empty message when items array is empty', () => {
    fixture.componentRef.setInput('items', []);
    fixture.detectChanges();

    const empty = fixture.nativeElement.querySelector('.data-logistics-empty');
    expect(empty).toBeTruthy();
  });
});
