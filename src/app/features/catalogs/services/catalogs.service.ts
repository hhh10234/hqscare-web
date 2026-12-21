import { Injectable, inject } from '@angular/core';
import { HttpContext } from '@angular/common/http';
import { Api } from '@api/api';
import { FEATURE_FORM_ERRORS } from '@core/constants/http-context.constants';
import {
  CropCatalogVarietyPageResponse,
  PaginatedListOfCropCatalogFruitTypeResponse,
  PaginatedListOfUnitNameOptionResponse,
  FruitTypeResponse as FruitTypeDto,
  VarietyResponse as VarietyDto,
  UnitResponse as UnitDto,
  PaginatedListOfFruitTypeResponse as PaginatedListOfFruitTypeDto,
  PaginatedListOfVarietyResponse as PaginatedListOfVarietyDto,
  PaginatedListOfUnitResponse as PaginatedListOfUnitDto,
  CreateFruitTypeResponse as CreateFruitTypeResponseDto,
  CreateVarietyResponse as CreateVarietyResponseDto,
  CreateUnitResponse as CreateUnitResponseDto,
} from '@api/models';
import {
  cropCatalogGetFruitTypes,
  CropCatalogGetFruitTypes$Params,
} from '@api/fn/crop-catalog/crop-catalog-get-fruit-types';
import {
  cropCatalogGetVarieties,
  CropCatalogGetVarieties$Params,
} from '@api/fn/crop-catalog/crop-catalog-get-varieties';
import {
  fruitTypesGetPaged,
  FruitTypesGetPaged$Params,
} from '@api/fn/fruit-types/fruit-types-get-paged';
import {
  fruitTypesGetById,
  FruitTypesGetById$Params,
} from '@api/fn/fruit-types/fruit-types-get-by-id';
import { fruitTypesCreate, FruitTypesCreate$Params } from '@api/fn/fruit-types/fruit-types-create';
import { fruitTypesUpdate, FruitTypesUpdate$Params } from '@api/fn/fruit-types/fruit-types-update';
import {
  fruitTypesUpdateStatus,
  FruitTypesUpdateStatus$Params,
} from '@api/fn/fruit-types/fruit-types-update-status';
import { varietiesGetPaged, VarietiesGetPaged$Params } from '@api/fn/varieties/varieties-get-paged';
import { varietiesGetById, VarietiesGetById$Params } from '@api/fn/varieties/varieties-get-by-id';
import { varietiesCreate, VarietiesCreate$Params } from '@api/fn/varieties/varieties-create';
import { varietiesUpdate, VarietiesUpdate$Params } from '@api/fn/varieties/varieties-update';
import {
  varietiesUpdateStatus,
  VarietiesUpdateStatus$Params,
} from '@api/fn/varieties/varieties-update-status';
import {
  unitsGetNameOptions,
  UnitsGetNameOptions$Params,
} from '@api/fn/units/units-get-name-options';
import { unitsGetPaged, UnitsGetPaged$Params } from '@api/fn/units/units-get-paged';
import { unitsGetById, UnitsGetById$Params } from '@api/fn/units/units-get-by-id';
import { unitsCreate, UnitsCreate$Params } from '@api/fn/units/units-create';
import { unitsCreateByName, UnitsCreateByName$Params } from '@api/fn/units/units-create-by-name';
import { unitsUpdate, UnitsUpdate$Params } from '@api/fn/units/units-update';
import { unitsUpdateStatus, UnitsUpdateStatus$Params } from '@api/fn/units/units-update-status';

@Injectable({ providedIn: 'root' })
export class CatalogsService {
  private readonly api = inject(Api);

  /**
   * Retrieves one numbered page of crop types with the server's variety counts.
   * @param params - Generated parent catalog query parameters.
   * @returns {Promise<PaginatedListOfCropCatalogFruitTypeResponse>} The requested parent page.
   */
  cropCatalogGetFruitTypes(
    params: CropCatalogGetFruitTypes$Params,
  ): Promise<PaginatedListOfCropCatalogFruitTypeResponse> {
    return this.api.invoke(
      cropCatalogGetFruitTypes,
      params,
      new HttpContext().set(FEATURE_FORM_ERRORS, true),
    );
  }

  /**
   * Retrieves one batch of varieties for a single crop type.
   * @param params - Generated group query, including the optional opaque continuation.
   * @returns {Promise<CropCatalogVarietyPageResponse>} The group batch with continuation metadata.
   */
  cropCatalogGetVarieties(
    params: CropCatalogGetVarieties$Params,
  ): Promise<CropCatalogVarietyPageResponse> {
    return this.api.invoke(
      cropCatalogGetVarieties,
      params,
      new HttpContext().set(FEATURE_FORM_ERRORS, true),
    );
  }

  /**
   * Executes the generated fruitTypesGetPaged operation with feature-owned business errors.
   * @param params - Generated operation parameters.
   * @returns {Promise<PaginatedListOfFruitTypeDto>} The typed backend response.
   */
  fruitTypesGetPaged(params: FruitTypesGetPaged$Params): Promise<PaginatedListOfFruitTypeDto> {
    return this.api.invoke(
      fruitTypesGetPaged,
      params,
      new HttpContext().set(FEATURE_FORM_ERRORS, true),
    );
  }
  /**
   * Executes the generated fruitTypesGetById operation with feature-owned business errors.
   * @param params - Generated operation parameters.
   * @returns {Promise<FruitTypeDto>} The typed backend response.
   */
  fruitTypesGetById(params: FruitTypesGetById$Params): Promise<FruitTypeDto> {
    return this.api.invoke(
      fruitTypesGetById,
      params,
      new HttpContext().set(FEATURE_FORM_ERRORS, true),
    );
  }
  /**
   * Executes the generated fruitTypesCreate operation with feature-owned business errors.
   * @param params - Generated operation parameters.
   * @returns {Promise<CreateFruitTypeResponseDto>} The typed backend response.
   */
  fruitTypesCreate(params: FruitTypesCreate$Params): Promise<CreateFruitTypeResponseDto> {
    return this.api.invoke(
      fruitTypesCreate,
      params,
      new HttpContext().set(FEATURE_FORM_ERRORS, true),
    );
  }
  /**
   * Executes the generated fruitTypesUpdate operation with feature-owned business errors.
   * @param params - Generated operation parameters.
   * @returns {Promise<void>} The typed backend response.
   */
  fruitTypesUpdate(params: FruitTypesUpdate$Params): Promise<void> {
    return this.api.invoke(
      fruitTypesUpdate,
      params,
      new HttpContext().set(FEATURE_FORM_ERRORS, true),
    );
  }
  /**
   * Executes the generated fruitTypesUpdateStatus operation with feature-owned business errors.
   * @param params - Generated operation parameters.
   * @returns {Promise<void>} The typed backend response.
   */
  fruitTypesUpdateStatus(params: FruitTypesUpdateStatus$Params): Promise<void> {
    return this.api.invoke(
      fruitTypesUpdateStatus,
      params,
      new HttpContext().set(FEATURE_FORM_ERRORS, true),
    );
  }
  /**
   * Executes the generated varietiesGetPaged operation with feature-owned business errors.
   * @param params - Generated operation parameters.
   * @returns {Promise<PaginatedListOfVarietyDto>} The typed backend response.
   */
  varietiesGetPaged(params: VarietiesGetPaged$Params): Promise<PaginatedListOfVarietyDto> {
    return this.api.invoke(
      varietiesGetPaged,
      params,
      new HttpContext().set(FEATURE_FORM_ERRORS, true),
    );
  }
  /**
   * Executes the generated varietiesGetById operation with feature-owned business errors.
   * @param params - Generated operation parameters.
   * @returns {Promise<VarietyDto>} The typed backend response.
   */
  varietiesGetById(params: VarietiesGetById$Params): Promise<VarietyDto> {
    return this.api.invoke(
      varietiesGetById,
      params,
      new HttpContext().set(FEATURE_FORM_ERRORS, true),
    );
  }
  /**
   * Executes the generated varietiesCreate operation with feature-owned business errors.
   * @param params - Generated operation parameters.
   * @returns {Promise<CreateVarietyResponseDto>} The typed backend response.
   */
  varietiesCreate(params: VarietiesCreate$Params): Promise<CreateVarietyResponseDto> {
    return this.api.invoke(
      varietiesCreate,
      params,
      new HttpContext().set(FEATURE_FORM_ERRORS, true),
    );
  }
  /**
   * Executes the generated varietiesUpdate operation with feature-owned business errors.
   * @param params - Generated operation parameters.
   * @returns {Promise<void>} The typed backend response.
   */
  varietiesUpdate(params: VarietiesUpdate$Params): Promise<void> {
    return this.api.invoke(
      varietiesUpdate,
      params,
      new HttpContext().set(FEATURE_FORM_ERRORS, true),
    );
  }
  /**
   * Executes the generated varietiesUpdateStatus operation with feature-owned business errors.
   * @param params - Generated operation parameters.
   * @returns {Promise<void>} The typed backend response.
   */
  varietiesUpdateStatus(params: VarietiesUpdateStatus$Params): Promise<void> {
    return this.api.invoke(
      varietiesUpdateStatus,
      params,
      new HttpContext().set(FEATURE_FORM_ERRORS, true),
    );
  }
  /**
   * Retrieves a page of units filtered by name and status.
   * @param params - Pagination and optional search criteria.
   * @returns {Promise<PaginatedListOfUnitNameOptionResponse>} Unit names and page metadata.
   */
  unitsGetNameOptions(
    params: UnitsGetNameOptions$Params,
  ): Promise<PaginatedListOfUnitNameOptionResponse> {
    return this.api.invoke(
      unitsGetNameOptions,
      params,
      new HttpContext().set(FEATURE_FORM_ERRORS, true),
    );
  }

  /**
   * Executes the generated unitsGetPaged operation with feature-owned business errors.
   * @param params - Generated operation parameters.
   * @returns {Promise<PaginatedListOfUnitDto>} The typed backend response.
   */
  unitsGetPaged(params: UnitsGetPaged$Params): Promise<PaginatedListOfUnitDto> {
    return this.api.invoke(unitsGetPaged, params, new HttpContext().set(FEATURE_FORM_ERRORS, true));
  }
  /**
   * Executes the generated unitsGetById operation with feature-owned business errors.
   * @param params - Generated operation parameters.
   * @returns {Promise<UnitDto>} The typed backend response.
   */
  unitsGetById(params: UnitsGetById$Params): Promise<UnitDto> {
    return this.api.invoke(unitsGetById, params, new HttpContext().set(FEATURE_FORM_ERRORS, true));
  }
  /**
   * Executes the generated unitsCreate operation with feature-owned business errors.
   * @param params - Generated operation parameters.
   * @returns {Promise<CreateUnitResponseDto>} The typed backend response.
   */
  unitsCreate(params: UnitsCreate$Params): Promise<CreateUnitResponseDto> {
    return this.api.invoke(unitsCreate, params, new HttpContext().set(FEATURE_FORM_ERRORS, true));
  }
  /**
   * Executes the generated unitsCreateByName operation with feature-owned business errors.
   * @param params - Generated operation parameters.
   * @returns {Promise<CreateUnitResponseDto>} The typed backend response.
   */
  unitsCreateByName(params: UnitsCreateByName$Params): Promise<CreateUnitResponseDto> {
    return this.api.invoke(
      unitsCreateByName,
      params,
      new HttpContext().set(FEATURE_FORM_ERRORS, true),
    );
  }
  /**
   * Executes the generated unitsUpdate operation with feature-owned business errors.
   * @param params - Generated operation parameters.
   * @returns {Promise<void>} The typed backend response.
   */
  unitsUpdate(params: UnitsUpdate$Params): Promise<void> {
    return this.api.invoke(unitsUpdate, params, new HttpContext().set(FEATURE_FORM_ERRORS, true));
  }
  /**
   * Executes the generated unitsUpdateStatus operation with feature-owned business errors.
   * @param params - Generated operation parameters.
   * @returns {Promise<void>} The typed backend response.
   */
  unitsUpdateStatus(params: UnitsUpdateStatus$Params): Promise<void> {
    return this.api.invoke(
      unitsUpdateStatus,
      params,
      new HttpContext().set(FEATURE_FORM_ERRORS, true),
    );
  }
}
