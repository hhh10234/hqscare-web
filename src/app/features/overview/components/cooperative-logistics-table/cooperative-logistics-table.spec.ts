import { ComponentFixture, TestBed } from '@angular/core/testing';
import { CooperativeCampaignItemDemandSummaryResponse as CooperativeCampaignItemDemandSummaryDto } from '@api/models/cooperative-campaign-item-demand-summary-response';
import {
  MissingTranslationHandler,
  MissingTranslationHandlerParams,
  provideTranslateService,
  TranslateService,
} from '@ngx-translate/core';
import { describe, expect, it } from 'vitest';
import { LanguageService } from '@core/i18n/language.service';
import { firstValueFrom } from 'rxjs';

declare const require: (id: 'fs') => { readFileSync(path: string, encoding: string): string };

/** Reads the shipped labels without accepting invalid catalog values.
 * @returns {Record<string, string>} Validated dictionary.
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

/** Normalizes visible whitespace while preserving number and unit text.
 * @param node - Rendered element.
 * @returns {string} Visible content.
 */
function text(node: Element | null): string {
  return node?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
}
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

    const root: HTMLElement = fixture.nativeElement;
    const button = root.querySelector<HTMLButtonElement>('tbody button[aria-label="View Details"]');
    expect(button?.querySelector('.p-button-icon.pi-eye')).not.toBeNull();
    expect(button?.textContent?.trim()).toBe('');
    button?.click();
    expect(selected).toEqual(mockItem);
  });

  it('keeps the desktop table for loading and empty, and renders cards when items are available', () => {
    fixture.componentRef.setInput('items', []);
    fixture.componentRef.setInput('loading', true);
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    const table = root.querySelector('app-table');
    expect(table?.getAttribute('data-loading-mode')).toBe('skeleton');
    expect(table?.querySelector('tbody p-skeleton')).not.toBeNull();

    fixture.componentRef.setInput('loading', false);
    fixture.detectChanges();
    expect(root.querySelector('app-table')).toBe(table);
    expect(table?.querySelector('tbody td[colspan]')?.textContent).toContain(
      'No input demand items currently recorded.',
    );
    expect(table?.parentElement?.classList.contains('hidden')).toBe(false);

    fixture.componentRef.setInput('items', [mockItem]);
    fixture.detectChanges();
    expect(root.querySelector('app-table')).toBe(table);
    expect(table?.parentElement?.classList.contains('hidden')).toBe(true);
    expect(root.querySelector('.md\\:hidden')?.textContent).toContain(mockItem.productName);
  });

  it('shows six distinct localized quantities and original units in both layouts without turning missing into zero', async () => {
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('vi', shippedDictionary());
    translate.setTranslation('en', {});
    await firstValueFrom(translate.use('vi'));
    const language = TestBed.inject(LanguageService);
    language.currentLang.set('vi');
    const item: CooperativeCampaignItemDemandSummaryDto = {
      ...mockItem,
      productName: 'Vật tư của gia đình có tên rất dài cần đọc đầy đủ không bị cắt',
      campaignName: 'User entered campaign name with a long identifier',
      unitName: 'bao 50 kg',
      totalRequestedQuantity: 0,
      totalAllocatedQuantity: -12.5,
      totalPurchasedQuantity: 1234567,
      totalReceivedQuantity: 56,
      totalHandedOverQuantity: undefined,
      totalConfirmedReceivedQuantity: undefined,
    };
    fixture.componentRef.setInput('items', [item]);
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    const table = root.querySelector('app-table');
    const card = root.querySelector('.data-logistics-card');
    expect(text(root.querySelector('h3'))).toBe('Tiến độ mua và giao vật tư');
    expect(text(root)).toContain('Mỗi loại vật tư được hiển thị theo đúng đơn vị tính');
    expect(text(root)).toContain('Kéo bảng sang ngang');
    expect(text(table?.querySelector('thead') ?? null)).toContain('Đợt mua chung');
    expect(text(table?.querySelector('thead') ?? null)).toContain('Đã nhận từ nhà cung cấp');
    expect(text(table?.querySelector('thead') ?? null)).toContain('Thành viên xác nhận đã nhận');
    for (const layout of [table, card]) {
      expect(text(layout?.querySelector('[data-logistics-product]') ?? null)).toBe(
        item.productName,
      );
      expect(text(layout?.querySelector('[data-logistics-campaign]') ?? null)).toBe(
        item.campaignName,
      );
      expect(
        layout?.querySelector('[data-logistics-product]')?.classList.contains('wrap-anywhere'),
      ).toBe(true);
      expect(layout?.querySelector('app-table-text, .truncate')).toBeNull();
    }
    const expectedVi = [
      '0 bao 50 kg',
      '-12,5 bao 50 kg',
      '1.234.567 bao 50 kg',
      '56 bao 50 kg',
      'Chưa xác định',
      'Chưa xác định',
    ];
    const selectors = [
      '.data-req-qty',
      '.data-alloc-qty',
      '.data-purch-qty',
      '.data-recv-qty',
      '.data-hand-qty',
      '.data-conf-qty',
    ];
    expect(selectors.map((selector) => text(table?.querySelector(selector) ?? null))).toEqual(
      expectedVi,
    );
    expect(Array.from(card?.querySelectorAll('dd') ?? [], (node) => text(node))).toEqual(
      expectedVi,
    );
    expect(card?.querySelector('dl')?.classList.contains('grid-cols-1')).toBe(true);
    expect(text(card?.querySelector('button') ?? null)).toBe('Xem chi tiết');
    expect(root.querySelector('.p-button-sm')).toBeNull();
    expect(component.formatQty(null)).toBeNull();
    await firstValueFrom(translate.use('en'));
    language.currentLang.set('en');
    await fixture.whenStable();
    const expectedEn = [
      '0 bao 50 kg',
      '-12.5 bao 50 kg',
      '1,234,567 bao 50 kg',
      '56 bao 50 kg',
      'Undetermined',
      'Undetermined',
    ];
    expect(selectors.map((selector) => text(table?.querySelector(selector) ?? null))).toEqual(
      expectedEn,
    );
    expect(Array.from(card?.querySelectorAll('dd') ?? [], (node) => text(node))).toEqual(
      expectedEn,
    );
    expect(text(root.querySelector('h3'))).toBe('Input supply progress');
  });

  it('keeps ordered rows and emits the exact selected object from desktop and mobile', async () => {
    const second: CooperativeCampaignItemDemandSummaryDto = {
      ...mockItem,
      campaignItemId: 'item-2',
      campaignName: undefined,
      unitName: 'lít',
    };
    fixture.componentRef.setInput('items', [mockItem, second]);
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    const selected: CooperativeCampaignItemDemandSummaryDto[] = [];
    component.selectItem.subscribe((item) => selected.push(item));
    expect(root.querySelectorAll('.data-logistics-row')).toHaveLength(2);
    expect(root.querySelectorAll('.data-logistics-card')).toHaveLength(2);
    expect(
      text(
        root
          .querySelectorAll('.data-logistics-card')[1]
          ?.querySelector('[data-logistics-campaign]') ?? null,
      ),
    ).toBe('Undetermined');
    root.querySelectorAll<HTMLButtonElement>('.data-view-item-btn')[1]?.click();
    root
      .querySelectorAll('.data-logistics-card')[1]
      ?.querySelector<HTMLButtonElement>('button')
      ?.click();
    expect(selected).toHaveLength(2);
    expect(selected[0]).toBe(second);
    expect(selected[1]).toBe(second);
  });
});
