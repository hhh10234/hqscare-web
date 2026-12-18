import { convertToParamMap } from '@angular/router';
import {
  defaultProductQuery,
  productRequest,
  productUrlQuery,
  readProductQuery,
  validProductQuery,
} from './input-product-query.util';

describe('Input product query', () => {
  it('defaults to page 1 and shared page size 25, omitting all optional filters', () => {
    const state = readProductQuery(convertToParamMap({}));
    expect(state).toEqual(defaultProductQuery());
    expect(productRequest(defaultProductQuery())).toEqual({ PageNumber: 1, PageSize: 25 });
  });
  it('restores and trims filters without inventing a category or sort option', () => {
    const state = readProductQuery(
      convertToParamMap({
        PageNumber: '3',
        PageSize: '50',
        SearchTerm: ' NPK ',
        Category: ' Fertilizer ',
        Status: 'Inactive',
      }),
    );
    expect(state).not.toBeNull();
    if (!state) throw new Error('Expected valid query');
    expect(productRequest(state)).toEqual({
      PageNumber: 3,
      PageSize: 50,
      SearchTerm: 'NPK',
      Category: 'Fertilizer',
      Status: 'Inactive',
    });
    expect(readProductQuery(convertToParamMap(productUrlQuery(state)))).toEqual(state);
    expect(productRequest({ ...state, searchTerm: '', category: '', status: '' })).toEqual({
      PageNumber: 3,
      PageSize: 50,
    });
  });
  it.each([
    { PageNumber: '0' },
    { PageNumber: '-1' },
    { PageNumber: '1.5' },
    { PageNumber: 'NaN' },
    { PageNumber: '1e2' },
    { PageNumber: '' },
    { PageNumber: '9007199254740992' },
    { PageNumber: '85899347', PageSize: '25' },
    { PageSize: '20' },
    { PageSize: '101' },
    { PageSize: '' },
    { Status: 'Retired' },
    { SearchTerm: 'x'.repeat(101) },
    { Category: 'x'.repeat(51) },
    { PageNumber: ['1', '2'] },
  ])('rejects malformed or overflowing URL parameters %j without clamping', (params) => {
    expect(readProductQuery(convertToParamMap(params))).toBeNull();
  });
  it('accepts maximum filter lengths, supported page sizes and the last valid integer offset', () => {
    for (const pageSize of [12, 25, 50]) {
      const state = readProductQuery(
        convertToParamMap({
          PageSize: String(pageSize),
          SearchTerm: 'x'.repeat(100),
          Category: 'x'.repeat(50),
          Status: 'Active',
        }),
      );
      expect(state?.pageSize).toBe(pageSize);
    }
    expect(validProductQuery({ ...defaultProductQuery(), pageNumber: 85899346 })).toBe(true);
    expect(validProductQuery({ ...defaultProductQuery(), pageNumber: Infinity })).toBe(false);
  });
});
