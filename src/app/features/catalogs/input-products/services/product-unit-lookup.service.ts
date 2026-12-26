import { inject, Injectable } from '@angular/core';
import { PaginatedListOfUnitNameOptionResponse } from '@api/models/paginated-list-of-unit-name-option-response';
import { CatalogsService } from '@app/features/catalogs/services/catalogs.service';

@Injectable({ providedIn: 'root' })
export class ProductUnitLookupService {
  private readonly catalogs = inject(CatalogsService);

  /**
   * Request active unit names for the current product editor.
   * @param term - Name filter entered by the user.
   * @param page - One-based result page.
   * @returns {Promise<PaginatedListOfUnitNameOptionResponse>} Matching options and paging metadata.
   */
  search(term: string, page: number): Promise<PaginatedListOfUnitNameOptionResponse> {
    return this.catalogs.unitsGetNameOptions({
      Status: 'Active',
      PageNumber: page,
      PageSize: 10,
      SearchTerm: term.trim() || undefined,
    });
  }
}
