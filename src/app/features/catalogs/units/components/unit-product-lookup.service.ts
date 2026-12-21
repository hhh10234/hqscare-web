import { inject, Injectable } from '@angular/core';
import { Api } from '@api/api';
import {
  inputProductsGetPaged,
  InputProductsGetPaged$Params,
} from '@api/fn/input-products/input-products-get-paged';
import { inputProductsGetById } from '@api/fn/input-products/input-products-get-by-id';
import { InputProductResponse, PaginatedListOfInputProductResponse } from '@api/models';

@Injectable({ providedIn: 'root' })
export class UnitProductLookupService {
  private readonly api = inject(Api);

  /**
   * Resolve a deep-linked selection independently of picker pagination.
   * @param id - Input product identifier.
   * @returns {Promise<InputProductResponse>} Product detail for the filter.
   */
  detail(id: string): Promise<InputProductResponse> {
    return this.api.invoke(inputProductsGetById, { id });
  }

  /**
   * Reads an isolated page without updating the product catalogue.
   * @param params - Generated search and pagination parameters.
   * @returns {Promise<PaginatedListOfInputProductResponse>} The matching product page.
   */
  list(params: InputProductsGetPaged$Params): Promise<PaginatedListOfInputProductResponse> {
    return this.api.invoke(inputProductsGetPaged, params);
  }
}
