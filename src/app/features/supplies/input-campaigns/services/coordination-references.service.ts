import { HttpContext } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Api } from '@api/api';
import { unitsGetPaged, UnitsGetPaged$Params } from '@api/fn/units/units-get-paged';
import { orchardMapGetMap } from '@api/fn/orchard-map/orchard-map-get-map';
import { OrchardMapResponse as OrchardMapDto } from '@api/models/orchard-map-response';
import { PaginatedListOfUnitResponse as PaginatedListOfUnitDto } from '@api/models/paginated-list-of-unit-response';
import {
  FEATURE_FORM_ERRORS,
  FEATURE_REQUEST_OWNERSHIP,
} from '@core/constants/http-context.constants';

@Injectable({ providedIn: 'root' })
export class CoordinationReferencesService {
  private readonly api = inject(Api);

  /**
   * Lists active campaign units from the shared catalog.
   * @param params - Server pagination and search parameters.
   * @param owns - Current caller ownership.
   * @returns {Promise<PaginatedListOfUnitDto>} Active unit page.
   */
  units(params: UnitsGetPaged$Params, owns: () => boolean): Promise<PaginatedListOfUnitDto> {
    return this.api.invoke(
      unitsGetPaged,
      { ...params, Status: 'Active' },
      new HttpContext().set(FEATURE_FORM_ERRORS, true).set(FEATURE_REQUEST_OWNERSHIP, owns),
    );
  }

  /**
   * Reads the caller's orchard metadata without mounting a map or requesting bounds.
   * @param owns - Current caller ownership.
   * @returns {Promise<OrchardMapDto>} JWT-scoped orchard, including orchards without boundaries.
   */
  owner(owns: () => boolean): Promise<OrchardMapDto> {
    return this.api.invoke(
      orchardMapGetMap,
      { Layers: ['Boundary'] },
      new HttpContext().set(FEATURE_FORM_ERRORS, true).set(FEATURE_REQUEST_OWNERSHIP, owns),
    );
  }
}
