import { TestBed } from '@angular/core/testing';
import {
  MissingTranslationHandler,
  MissingTranslationHandlerParams,
  provideTranslateService,
  TranslateService,
} from '@ngx-translate/core';
import { beforeEach, describe, expect, it } from 'vitest';
import { CooperativeContractSummaryResponse } from '@api/models/cooperative-contract-summary-response';
import { CooperativeContractsTable } from '@features/overview/components/cooperative-contracts-table/cooperative-contracts-table';
import { CooperativePublishedTable } from '@features/overview/components/cooperative-published-table/cooperative-published-table';
import { OwnerSeasonTable } from '@features/overview/components/owner-season-table/owner-season-table';

declare const require: (id: 'fs') => { readFileSync(path: string, encoding: string): string };
declare const process: { cwd(): string };
const viCatalog: Record<string, string> = JSON.parse(
  require('fs').readFileSync(`${process.cwd()}/public/i18n/vi.json`, 'utf8'),
);

class DisplayMissingTranslationHandler implements MissingTranslationHandler {
  /** Preserves the English-text fallback when a catalog intentionally has no entry.
   * @param params - Missing translation context.
   * @returns Original English-text key.
   */
  handle(params: MissingTranslationHandlerParams): string {
    return params.key;
  }
}

const contract: CooperativeContractSummaryResponse = {
  id: 'contract-1',
  contractNumber: 'CONTRACT-1',
  buyerName: 'Buyer',
  contractDate: '2026-12-01',
  deliveryDeadline: '2027-01-01',
  status: 'Open',
  progress: { totalItemsCount: 2, fulfilledItemsCount: 1, items: [] },
};

describe('FE07 display follow-up with shipped catalogs and real templates', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [CooperativeContractsTable, CooperativePublishedTable, OwnerSeasonTable],
      providers: [
        provideTranslateService({
          missingTranslationHandler: {
            provide: MissingTranslationHandler,
            useClass: DisplayMissingTranslationHandler,
          },
        }),
      ],
    }).compileComponents();
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('vi', viCatalog);
    translate.setTranslation('en', {});
    await translate.use('vi');
  });

  it('localizes each published contract state and keeps unknown enums neutral', async () => {
    const fixture = TestBed.createComponent(CooperativeContractsTable);
    const root: HTMLElement = fixture.nativeElement;
    for (const [status, label, severity] of [
      ['Open', 'Đang thực hiện', 'info'],
      ['Completed', viCatalog['Completed'], 'success'],
      ['ClosedShort', 'Đã đóng, chưa giao đủ', 'warn'],
      ['Cancelled', viCatalog['Cancelled'], 'danger'],
      ['FutureWireState', 'Chưa rõ trạng thái', 'secondary'],
    ]) {
      fixture.componentRef.setInput('contracts', [{ ...contract, status }]);
      await fixture.whenStable();
      const tag = root.querySelector('p-tag');
      expect(tag?.textContent).toContain(label);
      expect(tag?.classList.contains(`p-tag-${severity}`)).toBe(true);
      expect(root.textContent).not.toContain('FutureWireState');
      expect(root.querySelector('.data-b2-notice')).not.toBeNull();
    }
    fixture.componentRef.setInput('contracts', [contract]);
    await TestBed.inject(TranslateService).use('en');
    await fixture.whenStable();
    expect(root.querySelector('p-tag')?.textContent).toContain('Contract open for deliveries');
  });

  it('formats both contract dates as calendar dates across year boundaries and preserves missing values', async () => {
    const fixture = TestBed.createComponent(CooperativeContractsTable);
    fixture.componentRef.setInput('contracts', [contract]);
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    expect(root.textContent).toContain('01/12/2026');
    expect(root.textContent).toContain('01/01/2027');
    expect(root.textContent).not.toContain('2026-12-01');
    expect(root.textContent).not.toContain('2027-01-01');
    fixture.componentRef.setInput('contracts', [
      { ...contract, contractDate: '', deliveryDeadline: null },
    ]);
    await fixture.whenStable();
    expect(
      Array.from(root.querySelectorAll('td'), (cell) => cell.textContent?.trim()).filter(
        (text) => text === '—',
      ),
    ).toHaveLength(2);
  });

  it('formats the immutable publication date without substituting the publication timestamp', async () => {
    const fixture = TestBed.createComponent(CooperativePublishedTable);
    fixture.componentRef.setInput('publishedSummaries', [
      {
        summaryId: 'summary-1',
        cropSeasonId: 'season-1',
        seasonName: 'Season',
        orchardName: 'Orchard',
        totalYieldKg: 325,
        publicationDate: '2025-10-03',
        publishedAt: '2025-10-04T23:00:00Z',
      },
    ]);
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    expect(root.textContent).toContain('03/10/2025');
    expect(root.textContent).not.toContain('2025-10-03');
    expect(root.textContent).not.toContain('05/10/2025');
    expect(root.textContent).toContain('325');
  });

  it('uses plain estimated income-less-cost wording in the owner season header and English fallback', async () => {
    const fixture = TestBed.createComponent(OwnerSeasonTable);
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    expect(root.textContent).toContain('Chênh lệch thu – chi ước tính (đồng)');
    expect(root.textContent).not.toContain('Lợi nhuận ước tính');
    await TestBed.inject(TranslateService).use('en');
    await fixture.whenStable();
    expect(root.textContent).toContain('Estimated income less costs (VND)');
  });
});
