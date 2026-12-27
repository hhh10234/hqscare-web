import { HttpContext } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Api } from '@api/api';
import {
  supplierDeliveriesGetPaged,
  type SupplierDeliveriesGetPaged$Params,
  supplierDeliveriesGetById,
  type SupplierDeliveriesGetById$Params,
  supplierDeliveriesGetLinesPaged,
  type SupplierDeliveriesGetLinesPaged$Params,
  supplierDeliveriesCreate,
  type SupplierDeliveriesCreate$Params,
  inputHandoversGetPaged,
  type InputHandoversGetPaged$Params,
  inputHandoversGetById,
  type InputHandoversGetById$Params,
  inputHandoversGetLinesPaged,
  type InputHandoversGetLinesPaged$Params,
  inputHandoversCreate,
  type InputHandoversCreate$Params,
  inputHandoversConfirm,
  type InputHandoversConfirm$Params,
  inputCampaignsGetDemandSummaryPaged,
  type InputCampaignsGetDemandSummaryPaged$Params,
  inputDemandsGetAllocationsPaged,
  type InputDemandsGetAllocationsPaged$Params,
  inventoryItemsGetItems,
  type InventoryItemsGetItems$Params,
} from '@api/functions';
import { PaginationMetadata } from '@api/models';
import {
  FEATURE_FORM_ERRORS,
  FEATURE_REQUEST_OWNERSHIP,
} from '@core/constants/http-context.constants';

@Injectable({ providedIn: 'root' })
export class CampaignFulfillmentService {
  private readonly api = inject(Api);

  /**
   * Invokes supplierDeliveriesGetPaged with feature-owned validation.
   * @param params - Generated operation parameters.
   * @param owns - Current session and view ownership.
   * @returns {Promise<PaginatedListOfSupplierDeliveryResponse>} Generated operation result.
   */
  supplierDeliveriesGetPaged(params: SupplierDeliveriesGetPaged$Params, owns: () => boolean) {
    return this.api.invoke(
      supplierDeliveriesGetPaged,
      params,
      new HttpContext().set(FEATURE_FORM_ERRORS, true).set(FEATURE_REQUEST_OWNERSHIP, owns),
    );
  }

  /**
   * Invokes supplierDeliveriesGetById with feature-owned validation.
   * @param params - Generated operation parameters.
   * @param owns - Current session and view ownership.
   * @returns {Promise<SupplierDeliveryResponse>} Generated operation result.
   */
  supplierDeliveriesGetById(params: SupplierDeliveriesGetById$Params, owns: () => boolean) {
    return this.api.invoke(
      supplierDeliveriesGetById,
      params,
      new HttpContext().set(FEATURE_FORM_ERRORS, true).set(FEATURE_REQUEST_OWNERSHIP, owns),
    );
  }

  /**
   * Invokes supplierDeliveriesGetLinesPaged with feature-owned validation.
   * @param params - Generated operation parameters.
   * @param owns - Current session and view ownership.
   * @returns {Promise<PaginatedListOfSupplierDeliveryLineResponse>} Generated operation result.
   */
  supplierDeliveriesGetLinesPaged(
    params: SupplierDeliveriesGetLinesPaged$Params,
    owns: () => boolean,
  ) {
    return this.api.invoke(
      supplierDeliveriesGetLinesPaged,
      params,
      new HttpContext().set(FEATURE_FORM_ERRORS, true).set(FEATURE_REQUEST_OWNERSHIP, owns),
    );
  }

  /**
   * Invokes supplierDeliveriesCreate with feature-owned validation.
   * @param params - Generated operation parameters.
   * @param owns - Current session and view ownership.
   * @returns {Promise<CoordinationResourceResponse>} Generated operation result.
   */
  supplierDeliveriesCreate(params: SupplierDeliveriesCreate$Params, owns: () => boolean) {
    return this.api.invoke(
      supplierDeliveriesCreate,
      params,
      new HttpContext().set(FEATURE_FORM_ERRORS, true).set(FEATURE_REQUEST_OWNERSHIP, owns),
    );
  }

  /**
   * Invokes inputHandoversGetPaged with feature-owned validation.
   * @param params - Generated operation parameters.
   * @param owns - Current session and view ownership.
   * @returns {Promise<PaginatedListOfInputHandoverResponse>} Generated operation result.
   */
  inputHandoversGetPaged(params: InputHandoversGetPaged$Params, owns: () => boolean) {
    return this.api.invoke(
      inputHandoversGetPaged,
      params,
      new HttpContext().set(FEATURE_FORM_ERRORS, true).set(FEATURE_REQUEST_OWNERSHIP, owns),
    );
  }

  /**
   * Invokes inputHandoversGetById with feature-owned validation.
   * @param params - Generated operation parameters.
   * @param owns - Current session and view ownership.
   * @returns {Promise<InputHandoverResponse>} Generated operation result.
   */
  inputHandoversGetById(params: InputHandoversGetById$Params, owns: () => boolean) {
    return this.api.invoke(
      inputHandoversGetById,
      params,
      new HttpContext().set(FEATURE_FORM_ERRORS, true).set(FEATURE_REQUEST_OWNERSHIP, owns),
    );
  }

  /**
   * Invokes inputHandoversGetLinesPaged with feature-owned validation.
   * @param params - Generated operation parameters.
   * @param owns - Current session and view ownership.
   * @returns {Promise<PaginatedListOfInputHandoverLineResponse>} Generated operation result.
   */
  inputHandoversGetLinesPaged(params: InputHandoversGetLinesPaged$Params, owns: () => boolean) {
    return this.api.invoke(
      inputHandoversGetLinesPaged,
      params,
      new HttpContext().set(FEATURE_FORM_ERRORS, true).set(FEATURE_REQUEST_OWNERSHIP, owns),
    );
  }

  /**
   * Invokes inputHandoversCreate with feature-owned validation.
   * @param params - Generated operation parameters.
   * @param owns - Current session and view ownership.
   * @returns {Promise<CoordinationResourceResponse>} Generated operation result.
   */
  inputHandoversCreate(params: InputHandoversCreate$Params, owns: () => boolean) {
    return this.api.invoke(
      inputHandoversCreate,
      params,
      new HttpContext().set(FEATURE_FORM_ERRORS, true).set(FEATURE_REQUEST_OWNERSHIP, owns),
    );
  }

  /**
   * Invokes inputHandoversConfirm with feature-owned validation.
   * @param params - Generated operation parameters.
   * @param owns - Current session and view ownership.
   * @returns {Promise<void>} Generated operation result.
   */
  inputHandoversConfirm(params: InputHandoversConfirm$Params, owns: () => boolean) {
    return this.api.invoke(
      inputHandoversConfirm,
      params,
      new HttpContext().set(FEATURE_FORM_ERRORS, true).set(FEATURE_REQUEST_OWNERSHIP, owns),
    );
  }

  /**
   * Invokes inputCampaignsGetDemandSummaryPaged with feature-owned validation.
   * @param params - Generated operation parameters.
   * @param owns - Current session and view ownership.
   * @returns {Promise<PaginatedListOfCampaignItemBalanceResponse>} Generated operation result.
   */
  inputCampaignsGetDemandSummaryPaged(
    params: InputCampaignsGetDemandSummaryPaged$Params,
    owns: () => boolean,
  ) {
    return this.api.invoke(
      inputCampaignsGetDemandSummaryPaged,
      params,
      new HttpContext().set(FEATURE_FORM_ERRORS, true).set(FEATURE_REQUEST_OWNERSHIP, owns),
    );
  }

  /**
   * Invokes inputDemandsGetAllocationsPaged with feature-owned validation.
   * @param params - Generated operation parameters.
   * @param owns - Current session and view ownership.
   * @returns {Promise<PaginatedListOfInputDemandResponse>} Generated operation result.
   */
  inputDemandsGetAllocationsPaged(
    params: InputDemandsGetAllocationsPaged$Params,
    owns: () => boolean,
  ) {
    return this.api.invoke(
      inputDemandsGetAllocationsPaged,
      params,
      new HttpContext().set(FEATURE_FORM_ERRORS, true).set(FEATURE_REQUEST_OWNERSHIP, owns),
    );
  }

  /**
   * Invokes inventoryItemsGetItems with feature-owned validation.
   * @param params - Generated operation parameters.
   * @param owns - Current session and view ownership.
   * @returns {Promise<PaginatedListOfInventoryItemResponse>} Generated operation result.
   */
  inventoryItemsGetItems(params: InventoryItemsGetItems$Params, owns: () => boolean) {
    return this.api.invoke(
      inventoryItemsGetItems,
      params,
      new HttpContext().set(FEATURE_FORM_ERRORS, true).set(FEATURE_REQUEST_OWNERSHIP, owns),
    );
  }

  /**
   * Collects a stable set of unique rows from server pages for cross-page validation.
   * @param read - Fetch one page of 25 records.
   * @param owns - Current operation ownership.
   * @returns {Promise<T[]>} Complete records in server order.
   */
  async collect<T extends { id: string }>(
    read: (pageNumber: number) => Promise<{ items: T[]; metadata: PaginationMetadata }>,
    owns: () => boolean,
  ): Promise<T[]> {
    const rows = new Map<string, T>();
    let total: number | undefined;
    for (let page = 1; owns(); page++) {
      const { items, metadata: m } = await read(page);
      total ??= m.totalCount;
      if (
        !owns() ||
        !Number.isSafeInteger(total) ||
        total < 0 ||
        total !== m.totalCount ||
        m.pageNumber !== page ||
        m.pageSize !== 25 ||
        m.totalPages !== Math.ceil(total / 25) ||
        m.hasNextPage !== page < m.totalPages ||
        items.length !== Math.min(25, total - rows.size)
      )
        throw new Error('Inconsistent fulfillment page');
      for (const row of items) {
        if (!row.id || rows.has(row.id)) throw new Error('Invalid fulfillment row');
        rows.set(row.id, row);
      }
      if (!m.hasNextPage && rows.size === total) return [...rows.values()];
    }
    throw new Error('View changed');
  }
}
