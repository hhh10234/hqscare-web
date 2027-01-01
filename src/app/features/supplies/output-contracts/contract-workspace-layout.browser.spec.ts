import { Type } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import { providePrimeNG } from 'primeng/config';
import { page } from 'vitest/browser';
import { AppPreset } from '@core/theme/constants/app-preset.constants';
import { ContributionPanel } from './components/contribution-panel/contribution-panel';
import { DeliveryLotPanel } from './components/delivery-lot-panel/delivery-lot-panel';
import { SupplyRequestPanel } from './components/supply-request-panel/supply-request-panel';
import { ContractContext } from './models/contract-context.model';
import { OutputContractsService } from './services/output-contracts.service';

const emptyPage = { items: [], metadata: { hasNextPage: false } };
const criteria = ['Trái 1,2–1,8 kg, vỏ xanh, không sâu bệnh', 'Trái 0,8–1,2 kg, vỏ có vết nhẹ'];
const context: ContractContext = {
  contractId: 'contract',
  open: true,
  items: criteria.map((qualityCriteria, index) => ({
    id: `item-${index}`,
    fruitTypeId: 'fruit',
    varietyId: null,
    unitId: 'unit',
    qualityCriteria,
    requiredQuantity: 2000,
    agreedUnitPrice: 45000,
    deliveryDeadline: '2099-12-31',
    quantityDeliveredToBuyer: 0,
    tolerancePercent: 0,
    deliveryTranches: [],
  })),
  lookups: {
    units: [{ id: 'unit', label: 'Kilôgam (KG)', shortLabel: 'KG', active: true }],
    fruitTypes: [{ id: 'fruit', label: 'Bưởi', active: true }],
    varieties: [],
    orchards: [],
  },
};
const catalog = {
  'Member purchase price (VND)': 'Giá thu mua thành viên (VND)',
  'Substandard purchase price (VND)': 'Giá mua hàng dưới chuẩn (VND)',
  'Service fee per unit (VND)': 'Phí dịch vụ mỗi đơn vị (VND)',
  'Awaiting inspection': 'Chờ kiểm định',
  'Lot cancelled': 'Đã hủy',
  'All statuses': 'Tất cả trạng thái',
};

describe('Contract workspace layout', () => {
  beforeEach(async () => {
    await page.viewport(1440, 900);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideTranslateService({ lang: 'vi' }),
        providePrimeNG({ theme: { preset: AppPreset } }),
        {
          provide: OutputContractsService,
          useValue: {
            listSupplyRequests: vi.fn().mockResolvedValue(emptyPage),
            listDeliveryLots: vi.fn().mockResolvedValue(emptyPage),
            fulfillmentContributions: vi.fn().mockResolvedValue(emptyPage),
          },
        },
      ],
    });
  });

  /**
   * Renders one panel at the width of the contract page on a laptop.
   * @param type - Panel component.
   * @returns {Promise<ComponentFixture<T>>} Stable fixture attached to the page.
   */
  async function render<T>(type: Type<T>): Promise<ComponentFixture<T>> {
    TestBed.inject(TranslateService).setTranslation('vi', catalog);
    const fixture = TestBed.createComponent(type);
    fixture.nativeElement.style.cssText = 'display:block;width:1140px';
    fixture.componentRef.setInput('context', context);
    await fixture.whenStable();
    return fixture;
  }

  it('lines up every field of a new supply request in its row', async () => {
    const fixture = await render(SupplyRequestPanel);
    fixture.componentInstance['create']();
    await fixture.whenStable();
    const tops = new Map<number, number[]>();
    for (const label of document.querySelectorAll<HTMLLabelElement>('li label[for^="sr-"]')) {
      const field = document.getElementById(label.htmlFor);
      if (!field) throw new Error(`Missing field: ${label.htmlFor}`);
      const row = Math.round(label.getBoundingClientRect().top);
      const box = field.closest('p-select, p-datepicker') ?? field;
      tops.set(row, [...(tops.get(row) ?? []), Math.round(box.getBoundingClientRect().top)]);
    }
    const rows = [...tops.values()];
    expect(rows.map((row) => row.length)).toEqual([2, 3, 2, 1, 2, 3, 2, 1]);
    for (const row of rows) expect(new Set(row).size).toBe(1);
  });

  it.each([
    { panel: DeliveryLotPanel, values: ['Received', 'Cancelled', null], apply: 'status' },
    { panel: ContributionPanel, values: ['item-0', 'item-1', null], apply: 'itemId' },
  ])(
    'keeps the $apply filter in place whatever value is chosen',
    async ({ panel, values, apply }) => {
      const fixture = await render<object>(panel);
      const root: HTMLElement = fixture.nativeElement;
      const box = (): string => {
        const select = root.querySelector('p-select');
        if (!select) throw new Error('Missing filter');
        const { left, top, width } = select.getBoundingClientRect();
        return [left, top, width].map(Math.round).join();
      };
      const first = box();
      const table = root.querySelector('app-table')?.getBoundingClientRect();
      expect(Math.round(root.querySelector('label')?.getBoundingClientRect().left ?? -1)).toBe(
        Math.round(table?.left ?? 0),
      );
      for (const value of values) {
        Reflect.get(fixture.componentInstance, apply).set(value);
        await fixture.whenStable();
        expect(box()).toBe(first);
      }
    },
  );
});
