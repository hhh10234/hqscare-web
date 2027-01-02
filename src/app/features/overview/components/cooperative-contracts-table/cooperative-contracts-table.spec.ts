import { ComponentFixture, TestBed } from '@angular/core/testing';
import { CooperativeContractSummaryResponse as CooperativeContractSummaryDto } from '@api/models/cooperative-contract-summary-response';
import {
  MissingTranslationHandler,
  MissingTranslationHandlerParams,
  provideTranslateService,
  TranslateService,
} from '@ngx-translate/core';
import { describe, expect, it } from 'vitest';
import { firstValueFrom } from 'rxjs';

declare const require: (id: 'fs') => { readFileSync(path: string, encoding: string): string };

/** Reads shipped copy while rejecting malformed catalog entries.
 * @returns {Record<string, string>} Validated translations.
 */
function shippedDictionary(): Record<string, string> {
  const raw: unknown = JSON.parse(require('fs').readFileSync('public/i18n/vi.json', 'utf8'));
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('Invalid catalog');
  const result: Record<string, string> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (typeof value !== 'string') throw new Error('Invalid translation');
    result[key] = value;
  }
  return result;
}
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
    progress: { totalItemsCount: 2, fulfilledItemsCount: 1, items: [] },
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
    expect(compiled.textContent).toContain('15/10/2026');
    expect(compiled.textContent).toContain('20/12/2026');
    expect(compiled.textContent).not.toContain('2026-10-15');
    expect(compiled.textContent).not.toContain('2026-12-20');
    expect(compiled.textContent).toContain('Delivery Deadline');
    // Mixed-unit notice is preserved
    expect(compiled.querySelector('.data-b2-notice')).toBeTruthy();
  });

  it('shows plain Vietnamese copy and full identities while suppressing all mixed-unit aggregates', async () => {
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('vi', shippedDictionary());
    translate.setTranslation('en', {});
    await firstValueFrom(translate.use('vi'));
    const contract: CooperativeContractSummaryDto = {
      ...mockContract,
      contractNumber: 'HD-USER-ENTERED-VERY-LONG-CONTRACT-NUMBER-2026-123456789',
      buyerName: 'Bên mua nông sản của các vườn thành viên có tên dài cần đọc đầy đủ',
      status: 'Open',
      progress: {
        totalItemsCount: 21,
        fulfilledItemsCount: 1,
        items: [
          {
            contractItemId: 'item-kg',
            fruitTypeId: 'fruit-1',
            varietyId: null,
            qualityCriteria: 'VietGAP',
            unitId: 'unit-kg',
            unitName: 'kg',
            requiredQuantity: 987654321,
            acceptedQuantity: 876543210,
            shortfallQuantity: 111111111,
            deliveryDeadline: '2026-12-20',
          },
        ],
      },
    };
    fixture.componentRef.setInput('contracts', [contract]);
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    expect(root.querySelector('h3')?.textContent).toContain('Hợp đồng bán nông sản');
    expect(root.textContent).toContain('Xem bên mua, hạn giao hàng và trạng thái từng hợp đồng.');
    const notice = root.querySelector('.data-b2-notice');
    expect(notice?.textContent).toContain(
      'Hợp đồng có đơn vị tính khác nhau nên chưa hiển thị tổng số lượng và tỷ lệ hoàn thành.',
    );
    expect(notice?.querySelector('p')?.classList.contains('text-lg')).toBe(true);
    expect(root.textContent).not.toMatch(/987[.,]?654[.,]?321|876[.,]?543[.,]?210|%/);
    for (const [selector, value] of [
      ['[data-contract-number]', contract.contractNumber],
      ['[data-contract-buyer]', contract.buyerName],
    ]) {
      const element = root.querySelector(selector);
      expect(element?.textContent?.trim()).toBe(value);
      expect(element?.classList.contains('wrap-anywhere')).toBe(true);
      expect(element?.closest('td')?.querySelector('app-table-text, .truncate')).toBeNull();
    }
    expect(root.textContent).toContain('15/10/2026');
    expect(root.textContent).toContain('20/12/2026');
    expect(root.querySelector('p-tag')?.textContent).toContain('Đang thực hiện');
    expect(root.querySelector('.p-button-sm')).toBeNull();
    await firstValueFrom(translate.use('en'));
    await fixture.whenStable();
    expect(root.querySelector('h3')?.textContent).toContain('Produce sales contracts');
    expect(notice?.textContent).toContain(
      'Contract quantities use different units, so totals and completion percentages are not shown.',
    );
    expect(root.querySelector('[data-contract-buyer]')?.textContent?.trim()).toBe(
      contract.buyerName,
    );
    expect(root.querySelector('p-tag')?.textContent).toContain('Contract open for deliveries');
  });

  it('retains ordered identity, calendar/status fallbacks, selected object and skeleton/empty behavior', async () => {
    const second: CooperativeContractSummaryDto = {
      ...mockContract,
      id: 'second',
      contractNumber: 'HD-SECOND',
      status: 'FutureStatus',
    };
    fixture.componentRef.setInput('contracts', [mockContract, second]);
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    expect(
      Array.from(root.querySelectorAll('[data-contract-number]'), (node) =>
        node.textContent?.trim(),
      ),
    ).toEqual([mockContract.contractNumber, second.contractNumber]);
    const selected: CooperativeContractSummaryDto[] = [];
    component.selectContract.subscribe((contract) => selected.push(contract));
    root.querySelectorAll<HTMLButtonElement>('.data-view-contract-btn')[1]?.click();
    expect(selected).toHaveLength(1);
    expect(selected[0]).toBe(second);
    expect(root.querySelectorAll('p-tag')[1]?.textContent).toContain(
      'Technical status unavailable',
    );
    expect(root.textContent).not.toContain('FutureStatus');
    fixture.componentRef.setInput('contracts', []);
    fixture.componentRef.setInput('loading', true);
    await fixture.whenStable();
    expect(root.querySelector('app-table')?.getAttribute('data-loading-mode')).toBe('skeleton');
    expect(root.querySelector('tbody p-skeleton')).not.toBeNull();
    fixture.componentRef.setInput('loading', false);
    await fixture.whenStable();
    expect(root.querySelector('tbody')?.textContent).toContain('No output contracts recorded.');
    expect(root.querySelector('.data-b2-notice')).not.toBeNull();
  });
});
