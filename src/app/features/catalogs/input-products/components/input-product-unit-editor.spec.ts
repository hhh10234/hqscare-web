import { ComponentFixture, TestBed } from '@angular/core/testing';
import { PaginatedListOfUnitNameOptionResponse } from '@api/models/paginated-list-of-unit-name-option-response';
import { CatalogsService } from '@app/features/catalogs/services/catalogs.service';
import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ProductUnitDraft } from '../utils/input-product-unit.util';
import { InputProductUnitEditor } from './input-product-unit-editor';

/**
 * Build an active result page with distinct unit IDs.
 * @param pageNumber - Page to return.
 * @returns {PaginatedListOfUnitNameOptionResponse} Generated lookup result fixture.
 */
function page(pageNumber: number): PaginatedListOfUnitNameOptionResponse {
  return {
    items: [
      {
        id: String(pageNumber),
        name: pageNumber === 1 ? 'kg' : 'Bag',
        description: null,
        rowVersion: 'v1',
        status: 'Active',
      },
    ],
    metadata: {
      pageNumber,
      pageSize: 10,
      totalCount: 11,
      totalPages: 2,
      hasNextPage: pageNumber === 1,
      hasPreviousPage: pageNumber === 2,
    },
  };
}
const kg: ProductUnitDraft = {
  unit: { id: '1', name: 'kg', status: 'Active' },
  role: 'stock',
  factorText: '1',
  defaultPurchase: false,
};
const bag: ProductUnitDraft = {
  unit: { id: '2', name: 'Bag', status: 'Active' },
  role: 'purchase',
  factorText: '25',
  defaultPurchase: true,
};

describe('InputProductUnitEditor', () => {
  let fixture: ComponentFixture<InputProductUnitEditor>;
  let root: HTMLElement;
  const lookup = vi.fn<CatalogsService['unitsGetNameOptions']>();

  /**
   * Activate a visible editor action.
   * @param label - English text of the action.
   * @returns {Promise<void>} Resolves after the view settles.
   */
  async function click(label: string): Promise<void> {
    const button = Array.from(root.querySelectorAll('button')).find(
      (item) => (item.getAttribute('aria-label') ?? item.textContent?.trim()) === label,
    );
    if (!button) throw new Error('Missing action ' + label);
    button.click();
    await fixture.whenStable();
  }

  beforeEach(async () => {
    lookup.mockReset();
    TestBed.configureTestingModule({
      imports: [InputProductUnitEditor],
      providers: [
        provideTranslateService(),
        { provide: CatalogsService, useValue: { unitsGetNameOptions: lookup } },
      ],
    });
    fixture = TestBed.createComponent(InputProductUnitEditor);
    root = fixture.nativeElement;
    await fixture.whenStable();
  });
  it('keeps selected units across active server pages and emits drafts', async () => {
    lookup
      .mockResolvedValueOnce(page(1))
      .mockResolvedValueOnce(page(1))
      .mockResolvedValueOnce(page(2));
    const changed = vi.fn();
    fixture.componentInstance.units.subscribe(changed);
    await click('Add unit of measure');
    expect(lookup).toHaveBeenCalledExactlyOnceWith({
      PageNumber: 1,
      PageSize: 10,
      Status: 'Active',
      SearchTerm: undefined,
    });
    const search = root.querySelector('input');
    if (!search) throw new Error('Missing search');
    search.value = ' kg ';
    search.dispatchEvent(new Event('input'));
    await click('Search');
    await click('kg');
    await click('Next');
    await click('Bag');
    expect(lookup).toHaveBeenLastCalledWith({
      PageNumber: 2,
      PageSize: 10,
      Status: 'Active',
      SearchTerm: 'kg',
    });
    expect(changed).toHaveBeenLastCalledWith([
      expect.objectContaining({ unit: kg.unit }),
      expect.objectContaining({ unit: bag.unit, role: 'pending', factorText: '' }),
    ]);
  });
  it('ignores a late response after a new search and recovers from errors', async () => {
    let resolvePage: (result: PaginatedListOfUnitNameOptionResponse) => void = () => {
      throw new Error('No pending request');
    };
    lookup
      .mockReturnValueOnce(
        new Promise<PaginatedListOfUnitNameOptionResponse>((resolve) => {
          resolvePage = resolve;
        }),
      )
      .mockRejectedValueOnce(new Error())
      .mockResolvedValueOnce(page(2));
    await click('Add unit of measure');
    await click('Search');
    expect(root.textContent).toContain('Could not load units.');
    await click('Retry');
    resolvePage(page(1));
    await Promise.resolve();
    await fixture.whenStable();
    expect(root.querySelector('li')?.textContent).toContain('Bag');
  });
  it('shows conversions without editing or loading options in read-only mode', async () => {
    fixture.componentRef.setInput('units', [kg, bag]);
    fixture.componentRef.setInput('readOnly', true);
    TestBed.inject(TranslateService).setTranslation('en', {
      '1 {{package}} = {{factor}} {{unit}}': '1 {{package}} = {{factor}} {{unit}}',
    });
    TestBed.inject(TranslateService).use('en');
    await fixture.whenStable();
    expect(root.textContent).toContain('1 Bag = 25 kg');
    expect(root.querySelector('button,input')).toBeNull();
    expect(lookup).not.toHaveBeenCalled();
  });
  it('links invalid input to its field error and clears it after correction', async () => {
    fixture.componentRef.setInput('units', [kg, bag]);
    await fixture.whenStable();
    const input = root.querySelector<HTMLInputElement>('input[inputmode="decimal"]');
    if (!input) throw new Error('Missing factor');
    input.value = '2.55555';
    input.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    expect(fixture.componentInstance.valid()).toBe(false);
    expect(input.getAttribute('aria-describedby')).toBe(root.querySelector('p-message')?.id);
    input.value = '2,5';
    input.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    expect(fixture.componentInstance.valid()).toBe(true);
    expect(root.querySelector('p-message')).toBeNull();
    expect(input.hasAttribute('aria-describedby')).toBe(false);
  });
});
