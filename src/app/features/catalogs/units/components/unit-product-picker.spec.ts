import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { Api } from '@api/api';
import {
  inputProductsGetPaged,
  InputProductsGetPaged$Params,
} from '@api/fn/input-products/input-products-get-paged';
import { InputProductResponse, PaginatedListOfInputProductResponse } from '@api/models';
import { provideTranslateService } from '@ngx-translate/core';
import { MultiSelect } from 'primeng/multiselect';
import { Select } from 'primeng/select';
import { vi } from 'vitest';
import { UnitProductPicker } from './unit-product-picker';

/**
 * Build one generated product page with a deliberately repeated display name.
 * @param pageNumber - One-based server page.
 * @param status - Product availability.
 * @returns {PaginatedListOfInputProductResponse} A page with safe fixture data.
 */
function page(
  pageNumber: number,
  status: InputProductResponse['status'] = 'Active',
): PaginatedListOfInputProductResponse {
  const product = {
    id: 'internal-' + pageNumber,
    productName: 'Lime',
    category: 'Soil',
    purchasePackage: 'Bag',
    activeIngredient: null,
    manufacturer: null,
    brand: null,
    registrationCode: 'hidden-code',
    rowVersion: 'version',
    status,
  } satisfies InputProductResponse;
  return {
    items: [product],
    metadata: {
      pageNumber,
      pageSize: 12,
      totalCount: 13,
      totalPages: 2,
      hasPreviousPage: pageNumber > 1,
      hasNextPage: pageNumber < 2,
    },
  };
}

describe('UnitProductPicker', () => {
  const invoke =
    vi.fn<
      (
        operation: typeof inputProductsGetPaged,
        params: InputProductsGetPaged$Params,
      ) => Promise<PaginatedListOfInputProductResponse>
    >();
  let fixture: ComponentFixture<UnitProductPicker>;
  let root: HTMLElement;

  beforeEach(() => {
    invoke
      .mockReset()
      .mockImplementation((_, params) => Promise.resolve(page(params.PageNumber ?? 1)));
    TestBed.configureTestingModule({
      imports: [UnitProductPicker],
      providers: [provideTranslateService(), { provide: Api, useValue: { invoke } }],
    });
    fixture = TestBed.createComponent(UnitProductPicker);
    fixture.componentRef.setInput('inputId', 'unit-products');
    root = fixture.nativeElement;
  });

  /**
   * Click a visible action by its translated English label.
   * @param label - Expected button text.
   * @param container - Component or mounted overlay holding the action.
   */
  function click(label: string, container: ParentNode = root): void {
    const button = Array.from(container.querySelectorAll('button')).find(
      (item) => item.textContent?.trim() === label,
    );
    if (!button) throw new Error('Missing button ' + label);
    button.click();
  }

  /**
   * Submit the real search field with Enter.
   * @param term - Draft search text.
   * @param container - Component or mounted overlay holding the input.
   */
  function search(term: string, container: ParentNode = root): void {
    const field = container.querySelector('input[type="search"]');
    if (!(field instanceof HTMLInputElement)) throw new Error('Missing search field');
    field.value = term;
    field.dispatchEvent(new Event('input'));
    const event = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
    field.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
  }

  it('keeps saved and cross-page selections by ID and allows removal down to zero', async () => {
    const saved = { id: 'retired', name: 'Saved' };
    fixture.componentRef.setInput('selected', [saved]);
    await fixture.whenStable();
    expect(invoke).toHaveBeenCalledWith(inputProductsGetPaged, {
      PageNumber: 1,
      PageSize: 12,
      Status: 'Active',
    });
    const multi = fixture.debugElement.query(By.directive(MultiSelect));
    multi.triggerEventHandler('ngModelChange', ['internal-1', 'unknown']);
    await fixture.whenStable();
    click('Next page');
    await fixture.whenStable();
    expect(invoke).toHaveBeenLastCalledWith(inputProductsGetPaged, {
      PageNumber: 2,
      PageSize: 12,
      Status: 'Active',
    });
    multi.triggerEventHandler('ngModelChange', ['internal-2']);
    await fixture.whenStable();
    expect(fixture.componentInstance.selected()).toEqual([
      saved,
      { id: 'internal-1', name: 'Lime' },
      { id: 'internal-2', name: 'Lime' },
    ]);
    expect(root.textContent).not.toMatch(/internal-|hidden-code|retired/);
    multi.triggerEventHandler('ngModelChange', []);
    await fixture.whenStable();
    expect(fixture.componentInstance.selected().map((item) => item.id)).toEqual([
      'retired',
      'internal-1',
    ]);
    for (const button of Array.from(root.querySelectorAll<HTMLButtonElement>('li button')))
      button.click();
    await fixture.whenStable();
    expect(fixture.componentInstance.selected()).toEqual([]);
    expect(invoke).toHaveBeenCalledTimes(2);
  });

  it('searches once per trimmed term and ignores late results', async () => {
    let resolveFirst: (result: PaginatedListOfInputProductResponse) => void = () => {
      throw new Error('Missing request');
    };
    invoke
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveFirst = resolve;
          }),
      )
      .mockResolvedValueOnce(page(2));
    await fixture.whenStable();
    search('  Lime ');
    await fixture.whenStable();
    click('Search');
    await fixture.whenStable();
    expect(invoke).toHaveBeenCalledTimes(2);
    expect(invoke).toHaveBeenLastCalledWith(inputProductsGetPaged, {
      SearchTerm: 'Lime',
      Status: 'Active',
      PageNumber: 1,
      PageSize: 12,
    });
    resolveFirst(page(1));
    await Promise.resolve();
    await fixture.whenStable();
    expect(
      fixture.debugElement.query(By.directive(MultiSelect)).injector.get(MultiSelect).options,
    ).toEqual([{ id: 'internal-2', name: 'Lime' }]);
  });

  it('supports one historical filter, retains its name during empty searches and clears it', async () => {
    fixture.componentRef.setInput('mode', 'filter');
    invoke.mockResolvedValueOnce(page(1, 'Inactive')).mockResolvedValueOnce({
      items: [],
      metadata: { ...page(1).metadata, totalCount: 0, totalPages: 0, hasNextPage: false },
    });
    await fixture.whenStable();
    expect(invoke).toHaveBeenCalledWith(inputProductsGetPaged, { PageNumber: 1, PageSize: 12 });
    const select = fixture.debugElement.query(By.directive(Select));
    select.triggerEventHandler('ngModelChange', 'internal-1');
    await fixture.whenStable();
    select.injector.get(Select).show();
    await fixture.whenStable();
    search('missing', root.ownerDocument.body);
    await fixture.whenStable();
    expect(root.ownerDocument.body.textContent).toContain('No matching input products');
    expect(select.injector.get(Select).options).toEqual([]);
    expect(select.injector.get(Select).placeholder()).toBe('Lime');
    expect(select.nativeElement.textContent).toContain('Lime');
    expect(fixture.componentInstance.filterProduct()).toEqual({ id: 'internal-1', name: 'Lime' });
    click('Clear filter', root.ownerDocument.body);
    await fixture.whenStable();
    expect(fixture.componentInstance.filterProduct()).toBeNull();
    expect(invoke).toHaveBeenCalledTimes(2);
  });

  it('keeps selections on error and retries the failed page without leaking server text', async () => {
    const saved = { id: 'saved', name: 'Seed' };
    fixture.componentRef.setInput('selected', [saved]);
    await fixture.whenStable();
    invoke.mockRejectedValueOnce(new Error('hidden-error'));
    click('Next page');
    await fixture.whenStable();
    expect(root.textContent).not.toContain('hidden-error');
    expect(root.textContent).toContain('Seed');
    click('Retry');
    await fixture.whenStable();
    expect(invoke).toHaveBeenLastCalledWith(inputProductsGetPaged, {
      PageNumber: 2,
      PageSize: 12,
      Status: 'Active',
    });
    expect(root.querySelector('p-message')).toBeNull();
    expect(fixture.componentInstance.selected()).toEqual([saved]);
  });
});
