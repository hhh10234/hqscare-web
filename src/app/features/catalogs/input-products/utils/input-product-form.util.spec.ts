import { InputProductResponse as InputProductDto } from '@api/models/input-product-response';
import { InputProductFormValue } from '../models/input-product.model';
import {
  buildInputProductsQuery,
  toCreateInputProductCommand,
  toInputProductFormValue,
  toUpdateInputProductRequest,
  trimToNull,
} from './input-product-form.util';

const draft: InputProductFormValue = {
  productName: '  Fertilizer  ',
  category: '  Nutrition  ',
  purchasePackage: '  25 kg  ',
  brand: '  ',
  manufacturer: '\t',
  activeIngredient: '\n',
};

describe('input product form mapping', () => {
  it('keeps explicit zero PHI and REI while omitting an unspecified interval', () => {
    const draft = {
      productName: 'Test input',
      category: 'Category',
      purchasePackage: 'Box',
      brand: '',
      manufacturer: '',
      activeIngredient: '',
      preHarvestIntervalDays: 0,
      reEntryIntervalHours: 0,
    };
    expect(toCreateInputProductCommand(draft)).toMatchObject({
      preHarvestIntervalDays: 0,
      reEntryIntervalHours: 0,
    });
    expect(
      toCreateInputProductCommand({ ...draft, preHarvestIntervalDays: null }),
    ).not.toHaveProperty('preHarvestIntervalDays');
  });

  it('round-trips registered product metadata and clears only user-cleared optional text', () => {
    const dto: InputProductDto = {
      id: 'product-1',
      productName: 'Fertilizer',
      category: 'Nutrition',
      purchasePackage: '25 kg',
      brand: 'Brand',
      manufacturer: 'Supplier',
      activeIngredient: 'Nitrogen',
      rowVersion: 'AQ==',
      status: 'Active',
      registrationCode: 'REG-1',
      usageRestrictionNote: 'Apply to mature trees',
      vietGapPermittedStatus: 'Restricted',
      preHarvestIntervalDays: 0,
      reEntryIntervalHours: 12,
    };
    const form = toInputProductFormValue(dto);
    expect(toUpdateInputProductRequest(form, dto.rowVersion)).toMatchObject({
      registrationCode: 'REG-1',
      usageRestrictionNote: 'Apply to mature trees',
      vietGapPermittedStatus: 'Restricted',
      preHarvestIntervalDays: 0,
      reEntryIntervalHours: 12,
    });
    expect(
      toInputProductFormValue({ ...dto, registrationCode: null, usageRestrictionNote: null }),
    ).toMatchObject({
      registrationCode: '',
      usageRestrictionNote: '',
    });
    expect(
      toCreateInputProductCommand({ ...form, registrationCode: '', usageRestrictionNote: '' }),
    ).toMatchObject({
      registrationCode: null,
      usageRestrictionNote: null,
    });
  });

  it('trims required fields and converts blank optional fields to null', () => {
    expect(toCreateInputProductCommand(draft)).toEqual({
      productName: 'Fertilizer',
      category: 'Nutrition',
      purchasePackage: '25 kg',
      brand: null,
      manufacturer: null,
      activeIngredient: null,
    });
    expect(trimToNull('  Brand  ')).toBe('Brand');
    expect(
      toCreateInputProductCommand({
        ...draft,
        brand: ' B ',
        manufacturer: ' M ',
        activeIngredient: ' N ',
      }),
    ).toMatchObject({ brand: 'B', manufacturer: 'M', activeIngredient: 'N' });
  });

  it('omits blank searchTerm and category from the query', () => {
    const query = buildInputProductsQuery({ searchTerm: ' ', category: '\t', status: null }, 0, 12);
    expect(query).not.toHaveProperty('SearchTerm');
    expect(query).not.toHaveProperty('Category');
    expect(query).not.toHaveProperty('Status');
    expect(
      buildInputProductsQuery(
        { searchTerm: ' tea ', category: ' leaf ', status: 'Inactive' },
        0,
        25,
      ),
    ).toEqual({
      PageNumber: 1,
      PageSize: 25,
      SearchTerm: 'tea',
      Category: 'leaf',
      Status: 'Inactive',
    });
  });

  it('maps zero-based page index to one-based PageNumber', () => {
    expect(buildInputProductsQuery({ searchTerm: '', category: '', status: null }, 2, 50)).toEqual({
      PageNumber: 3,
      PageSize: 50,
    });
  });

  it('maps null DTO fields to empty form strings', () => {
    const dto = {
      id: 'product-1',
      productName: 'Fertilizer',
      category: 'Nutrition',
      purchasePackage: '25 kg',
      brand: null,
      manufacturer: null,
      activeIngredient: null,
      rowVersion: 'AQ==',
      status: 'Active',
    } satisfies InputProductDto;
    expect(toInputProductFormValue(dto)).toEqual({
      productName: 'Fertilizer',
      category: 'Nutrition',
      purchasePackage: '25 kg',
      brand: '',
      manufacturer: '',
      activeIngredient: '',
    });
    expect(
      toInputProductFormValue({ ...dto, brand: 'B', manufacturer: 'M', activeIngredient: 'N' }),
    ).toMatchObject({ brand: 'B', manufacturer: 'M', activeIngredient: 'N' });
  });

  it('preserves rowVersion exactly on normalized updates', () => {
    expect(toUpdateInputProductRequest(draft, '+/AQ==')).toEqual({
      ...toCreateInputProductCommand(draft),
      rowVersion: '+/AQ==',
    });
  });
});
