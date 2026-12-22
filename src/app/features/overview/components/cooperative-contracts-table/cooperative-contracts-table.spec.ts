import { ComponentFixture, TestBed } from '@angular/core/testing';
import { CooperativeContractSummaryResponse as CooperativeContractSummaryDto } from '@api/models/cooperative-contract-summary-response';
import {
  MissingTranslationHandler,
  MissingTranslationHandlerParams,
  provideTranslateService,
} from '@ngx-translate/core';
import { describe, expect, it } from 'vitest';
import { CooperativeContractsTable } from './cooperative-contracts-table';

class TestMissingTranslationHandler implements MissingTranslationHandler {
  handle(params: MissingTranslationHandlerParams): string {
    return params.key;
  }
}

describe('CooperativeContractsTable', () => {
  let fixture: ComponentFixture<CooperativeContractsTable>;
  let component: CooperativeContractsTable;

  const mockContract: CooperativeContractSummaryDto = {
    id: 'contract-1',
    contractNumber: 'CTR-2026-99',
    buyerName: 'VinEco Wholesale',
    contractDate: '2026-10-15',
    deliveryDeadline: '2026-12-20',
    status: 'InProgress',
    totalContractedQuantity: 50000,
    totalAcceptedQuantity: 30000,
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [CooperativeContractsTable],
      providers: [
        provideTranslateService({
          missingTranslationHandler: {
            provide: MissingTranslationHandler,
            useClass: TestMissingTranslationHandler,
          },
        }),
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(CooperativeContractsTable);
    component = fixture.componentInstance;
  });

  it('renders contracts rows and FE07-032 / B2 warning notice', () => {
    fixture.componentRef.setInput('contracts', [mockContract]);
    fixture.detectChanges();

    const compiled = fixture.nativeElement;
    expect(compiled.querySelector('.data-contract-row')).toBeTruthy();
    expect(compiled.querySelector('.data-b2-notice')).toBeTruthy();
    expect(compiled.textContent).toContain('CTR-2026-99');
    expect(compiled.textContent).toContain('VinEco Wholesale');
    // Aggregate fulfillment quantities must NOT be rendered as table summary
    expect(compiled.textContent).not.toContain('50000 kg');
  });

  it('emits selectContract when View Details is clicked', () => {
    fixture.componentRef.setInput('contracts', [mockContract]);
    fixture.detectChanges();

    let selected: CooperativeContractSummaryDto | null = null;
    component.selectContract.subscribe((contract) => {
      selected = contract;
    });

    const root: HTMLElement = fixture.nativeElement;
    const button = root.querySelector<HTMLButtonElement>('tbody button[aria-label="View Details"]');
    expect(button?.querySelector('.p-button-icon.pi-eye')).not.toBeNull();
    expect(button?.textContent?.trim()).toBe('');
    button?.click();
    expect(selected).toEqual(mockContract);
  });

  it('emits viewAll when View All Contracts button is clicked', () => {
    let triggered = false;
    component.viewAll.subscribe(() => {
      triggered = true;
    });

    const button = fixture.nativeElement.querySelector('.data-view-all-contracts-btn');
    button.click();
    expect(triggered).toBe(true);
  });

  it('renders separate deliveryDeadline calendar date without timezone shift while preserving mixed-unit guards (UC-084)', () => {
    fixture.componentRef.setInput('contracts', [mockContract]);
    fixture.detectChanges();

    const compiled = fixture.nativeElement;
    // Both contractDate and deliveryDeadline are rendered as separate calendar dates
    expect(compiled.textContent).toContain('2026-10-15');
    expect(compiled.textContent).toContain('2026-12-20');
    expect(compiled.textContent).toContain('Delivery Deadline');
    // Mixed-unit notice is preserved
    expect(compiled.querySelector('.data-b2-notice')).toBeTruthy();
  });
});
