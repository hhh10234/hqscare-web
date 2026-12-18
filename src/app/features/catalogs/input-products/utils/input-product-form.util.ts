import { InputProductsGetPaged$Params } from '@api/fn/input-products/input-products-get-paged';
import { CreateInputProductRequest as CreateInputProductCommand } from '@api/models/create-input-product-request';
import { InputProductResponse as InputProductDto } from '@api/models/input-product-response';
import { UpdateInputProductRequest } from '@api/models/update-input-product-request';
import { InputProductFilter, InputProductFormValue } from '../models/input-product.model';

/**
 * Normalizes an optional text value for the API.
 * @param value - Untrimmed form value.
 * @returns {string | null} Trimmed text or null for blank input.
 */
export function trimToNull(value: string): string | null {
  return value.trim() || null;
}

/**
 * Converts form text into the generated create command.
 * @param value - Current form values.
 * @returns {CreateInputProductCommand} Trimmed required fields and nullable optional fields.
 */
export function toCreateInputProductCommand(
  value: InputProductFormValue,
): CreateInputProductCommand {
  return {
    productName: value.productName.trim(),
    category: value.category.trim(),
    purchasePackage: value.purchasePackage.trim(),
    brand: trimToNull(value.brand),
    manufacturer: trimToNull(value.manufacturer),
    activeIngredient: trimToNull(value.activeIngredient),
    ...(value.registrationCode == null
      ? {}
      : { registrationCode: trimToNull(value.registrationCode) }),
    ...(value.vietGapPermittedStatus == null
      ? {}
      : { vietGapPermittedStatus: value.vietGapPermittedStatus }),
    ...(value.preHarvestIntervalDays == null
      ? {}
      : { preHarvestIntervalDays: value.preHarvestIntervalDays }),
    ...(value.reEntryIntervalHours == null
      ? {}
      : { reEntryIntervalHours: value.reEntryIntervalHours }),
    ...(value.usageRestrictionNote == null
      ? {}
      : { usageRestrictionNote: trimToNull(value.usageRestrictionNote) }),
  };
}

/**
 * Converts an edit draft while preserving the exact concurrency version.
 * @param value - Current form values.
 * @param rowVersion - Version read with the edited product.
 * @returns {UpdateInputProductRequest} Normalized update request.
 */
export function toUpdateInputProductRequest(
  value: InputProductFormValue,
  rowVersion: string,
): UpdateInputProductRequest {
  return { ...toCreateInputProductCommand(value), rowVersion };
}

/**
 * Populates non-nullable form controls from a product response.
 * @param dto - Product returned by the API.
 * @returns {InputProductFormValue} Editable text values.
 */
export function toInputProductFormValue(dto: InputProductDto): InputProductFormValue {
  return {
    productName: dto.productName,
    category: dto.category,
    purchasePackage: dto.purchasePackage,
    brand: dto.brand ?? '',
    manufacturer: dto.manufacturer ?? '',
    activeIngredient: dto.activeIngredient ?? '',
    ...(dto.registrationCode === undefined ? {} : { registrationCode: dto.registrationCode ?? '' }),
    ...(dto.vietGapPermittedStatus === undefined
      ? {}
      : { vietGapPermittedStatus: dto.vietGapPermittedStatus }),
    ...(dto.preHarvestIntervalDays === undefined
      ? {}
      : { preHarvestIntervalDays: dto.preHarvestIntervalDays }),
    ...(dto.reEntryIntervalHours === undefined
      ? {}
      : { reEntryIntervalHours: dto.reEntryIntervalHours }),
    ...(dto.usageRestrictionNote === undefined
      ? {}
      : { usageRestrictionNote: dto.usageRestrictionNote ?? '' }),
  };
}

/**
 * Builds API pagination and omits empty optional filters.
 * @param filter - Current catalogue filters.
 * @param pageIndex - Zero-based UI page index.
 * @param pageSize - Requested number of products.
 * @returns {InputProductsGetPaged$Params} Generated query parameters.
 */
export function buildInputProductsQuery(
  filter: InputProductFilter,
  pageIndex: number,
  pageSize: number,
): InputProductsGetPaged$Params {
  const query: InputProductsGetPaged$Params = { PageNumber: pageIndex + 1, PageSize: pageSize };
  const searchTerm = filter.searchTerm.trim();
  const category = filter.category.trim();
  if (searchTerm) query.SearchTerm = searchTerm;
  if (category) query.Category = category;
  if (filter.status !== null) query.Status = filter.status;
  return query;
}
