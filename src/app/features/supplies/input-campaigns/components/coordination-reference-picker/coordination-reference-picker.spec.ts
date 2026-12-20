import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { InputProductsService } from '@app/features/supplies/input-campaigns/services/input-products.service';
import { CoordinationReferencesService } from '@app/features/supplies/input-campaigns/services/coordination-references.service';
import { CoordinationReferencePicker } from './coordination-reference-picker';
@Component({
  selector: 'app-picker-harness',
  template: '',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class Harness extends CoordinationReferencePicker {
  readonly t = {
    load: this.load.bind(this),
    filter: this.filter.bind(this),
    paginate: this.paginate.bind(this),
    products: this.productsPage,
    units: this.unitsPage,
    metadata: this.metadata,
    failure: this.failure,
    loading: this.loading,
    chooseProduct: this.chooseProduct.bind(this),
    chooseUnit: this.chooseUnit.bind(this),
    close: this.close.bind(this),
  };
}
const product = {
  id: 'product',
  productName: 'NPK',
  category: 'Fertilizer',
  purchasePackage: 'Bag',
  rowVersion: '+/8AAQIDBAU=',
  brand: null,
  manufacturer: null,
  activeIngredient: null,
  status: 'Active',
} satisfies Awaited<ReturnType<InputProductsService['list']>>['items'][number];
const unit = {
  id: 'unit',
  name: 'KG',
  code: 'KG',
  description: null,
  rowVersion: 'v',
  status: 'Active',
} satisfies Awaited<ReturnType<CoordinationReferencesService['units']>>['items'][number];
const metadata = {
  pageNumber: 1,
  pageSize: 25,
  totalCount: 76,
  totalPages: 4,
  hasPreviousPage: false,
  hasNextPage: true,
};
describe('CoordinationReferencePicker remote paging', () => {
  const products = { list: vi.fn<InputProductsService['list']>() };
  const references = { units: vi.fn<CoordinationReferencesService['units']>() };
  const owned = signal(true);
  beforeEach(() => {
    vi.resetAllMocks();
    owned.set(true);
    products.list.mockResolvedValue({ items: [product], metadata });
    references.units.mockResolvedValue({ items: [unit], metadata });
    TestBed.configureTestingModule({
      imports: [Harness],
      providers: [
        provideTranslateService(),
        { provide: InputProductsService, useValue: products },
        { provide: CoordinationReferencesService, useValue: references },
      ],
    });
  });
  it.each(['product', 'unit'])('uses active %s references with server totals', async (kind) => {
    const fixture = TestBed.createComponent(Harness);
    fixture.componentRef.setInput('kind', kind);
    fixture.componentRef.setInput('owner', () => owned());
    await fixture.whenStable();
    const v = fixture.componentInstance.t;
    expect(v.metadata()?.totalCount).toBe(76);
    await v.filter({ values: { searchTerm: ' kg ' }, sort: null });
    await v.paginate({ pageIndex: 2, pageSize: 25, first: 50 });
    const fn = kind === 'product' ? products.list : references.units;
    expect(fn).toHaveBeenLastCalledWith(
      { PageNumber: 3, PageSize: 25, SearchTerm: 'kg', Status: 'Active' },
      expect.any(Function),
    );
    const selected = vi.fn();
    fixture.componentInstance.selected.subscribe(selected);
    if (kind === 'product') v.chooseProduct(product);
    else v.chooseUnit(unit);
    expect(selected).toHaveBeenCalledWith({ kind, value: kind === 'product' ? product : unit });
    owned.set(false);
    if (kind === 'product') v.chooseProduct(product);
    else v.chooseUnit(unit);
    expect(selected).toHaveBeenCalledTimes(1);
  });
  it('shows read failure, retries safely and suppresses notifications after closing', async () => {
    products.list.mockRejectedValue(new Error('Network'));
    const fixture = TestBed.createComponent(Harness);
    fixture.componentRef.setInput('kind', 'product');
    fixture.componentRef.setInput('owner', () => true);
    await fixture.whenStable();
    const v = fixture.componentInstance.t;
    expect(v.failure()).not.toBeNull();
    await v.filter({ values: { searchTerm: 'x'.repeat(101) }, sort: null });
    expect(products.list).toHaveBeenCalledTimes(1);
    products.list.mockResolvedValue({ items: [product], metadata });
    await v.load();
    expect(v.failure()).toBeNull();
    const close = vi.fn();
    fixture.componentInstance.closed.subscribe(close);
    v.close();
    expect(close).toHaveBeenCalledTimes(1);
    expect(products.list.mock.calls[1]?.[1]?.()).toBe(false);
    await v.load();
    expect(products.list).toHaveBeenCalledTimes(2);
  });
});
