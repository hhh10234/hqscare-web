import { inject, Injectable } from '@angular/core';
import { HttpContext } from '@angular/common/http';
import {
  FEATURE_FORM_ERRORS,
  FEATURE_REQUEST_OWNERSHIP,
} from '@core/constants/http-context.constants';
import { Api } from '@api/api';
import { InputProductResponse as InputProductDto } from '@api/models/input-product-response';
import { PaginatedListOfInputProductResponse as PaginatedListOfInputProductDto } from '@api/models/paginated-list-of-input-product-response';
import {
  inputProductsGetPaged,
  InputProductsGetPaged$Params,
} from '@api/fn/input-products/input-products-get-paged';
import { inputProductsGetById } from '@api/fn/input-products/input-products-get-by-id';

@Injectable({
  providedIn: 'root',
})
export class InputProductsService {
  private readonly api = inject(Api);

  /**
   * Fetches one server-paginated page of the shared input product catalog.
   * @param params - Generated list parameters with empty optional filters omitted.
   * @param owns - Optional request presentation ownership callback.
   * @returns {Promise<PaginatedListOfInputProductDto>} Server items and pagination metadata.
   */
  list(
    params: InputProductsGetPaged$Params,
    owns?: () => boolean,
  ): Promise<PaginatedListOfInputProductDto> {
    if (!owns) return this.api.invoke(inputProductsGetPaged, params);
    return this.api.invoke(
      inputProductsGetPaged,
      params,
      new HttpContext().set(FEATURE_FORM_ERRORS, true).set(FEATURE_REQUEST_OWNERSHIP, owns),
    );
  }

  /**
   * Retrieves fresh read-only product details for the selected record.
   * @param id - Validated product identifier.
   * @param owns - Optional request presentation ownership callback.
   * @returns {Promise<InputProductDto>} Current product details from the backend.
   */
  detail(id: string, owns?: () => boolean): Promise<InputProductDto> {
    if (!owns) return this.api.invoke(inputProductsGetById, { id });
    return this.api.invoke(
      inputProductsGetById,
      { id },
      new HttpContext().set(FEATURE_FORM_ERRORS, true).set(FEATURE_REQUEST_OWNERSHIP, owns),
    );
  }
}
