import { convertToParamMap } from '@angular/router';
import {
  cropCatalogFilterKey,
  legacyCropCatalogParams,
  readCropCatalogQuery,
} from './crop-catalog-query.util';

describe('crop catalog query', () => {
  const parent = 'a1111111-1111-4111-8111-111111111111';

  it('uses parent page one and twelve rows by default', () => {
    expect(readCropCatalogQuery(convertToParamMap({}))).toEqual({
      searchTerm: '',
      status: '',
      fruitTypeId: '',
      filterScope: null,
      pageNumber: 1,
      pageSize: 12,
    });
  });

  it('keeps the old parent page and supported filters while dropping child or unknown parameters', () => {
    const query = convertToParamMap({
      SearchTerm: '  Bưởi  ',
      Status: 'Active',
      FruitTypeId: parent,
      PageNumber: '2',
      PageSize: '25',
      cursor: 'server cursor',
      extra: 'value',
    });
    expect(legacyCropCatalogParams(query, 'fruit-types')).toEqual({
      SearchTerm: 'Bưởi',
      Status: 'Active',
      FilterScope: 'FruitType',
      PageNumber: 2,
      PageSize: 25,
    });
    expect(legacyCropCatalogParams(query, 'varieties')).toEqual({
      SearchTerm: 'Bưởi',
      Status: 'Active',
      FilterScope: 'Variety',
      FruitTypeId: parent,
    });
  });

  it('rejects ambiguous and invalid values from legacy and direct links', () => {
    const query = convertToParamMap({
      SearchTerm: ['first', 'second'],
      Status: 'active',
      FilterScope: ['FruitType', 'Variety'],
      FruitTypeId: '/wrong',
      PageNumber: '2147483647',
      PageSize: '100',
    });
    expect(legacyCropCatalogParams(query, 'fruit-types')).toEqual({});
    expect(legacyCropCatalogParams(query, 'varieties')).toEqual({});
    expect(readCropCatalogQuery(query).filterScope).toBeNull();
    expect(
      readCropCatalogQuery(convertToParamMap({ SearchTerm: 'a'.repeat(101) })).searchTerm,
    ).toBe('');
  });

  it('preserves explicit parent defaults on the old parent link only', () => {
    const query = convertToParamMap({ PageNumber: '1', PageSize: '12' });
    expect(legacyCropCatalogParams(query, 'fruit-types')).toEqual({ PageNumber: 1, PageSize: 12 });
    expect(legacyCropCatalogParams(query, 'varieties')).toEqual({});
  });

  it('isolates normalized filters and keeps the same child cache on parent pagination', () => {
    const original = readCropCatalogQuery(
      convertToParamMap({
        SearchTerm: ' trái ',
        FruitTypeId: parent.toUpperCase(),
        PageNumber: '2',
      }),
    );
    const paged = readCropCatalogQuery(
      convertToParamMap({ SearchTerm: 'trái', FruitTypeId: parent, PageSize: '50' }),
    );
    expect(cropCatalogFilterKey(original)).toBe(cropCatalogFilterKey(paged));
    const byVariety = readCropCatalogQuery(
      convertToParamMap({ SearchTerm: 'trái', FruitTypeId: parent, FilterScope: 'Variety' }),
    );
    expect(byVariety.filterScope).toBe('Variety');
    expect(cropCatalogFilterKey(byVariety)).not.toBe(cropCatalogFilterKey(original));
    expect(cropCatalogFilterKey({ ...paged, status: 'Inactive' })).not.toBe(
      cropCatalogFilterKey(original),
    );
  });
});
