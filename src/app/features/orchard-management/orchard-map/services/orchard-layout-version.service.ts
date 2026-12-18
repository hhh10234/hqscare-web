import { HttpClient, HttpContext } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Api } from '@api/api';
import { cropSeasonsGetPaged } from '@api/fn/crop-seasons/crop-seasons-get-paged';
import { orchardsCreateLayoutVersion } from '@api/fn/orchards/orchards-create-layout-version';
import { orchardsDeleteLayoutVersion } from '@api/fn/orchards/orchards-delete-layout-version';
import { orchardsGetLayoutVersionById } from '@api/fn/orchards/orchards-get-layout-version-by-id';
import {
  orchardsGetLayoutVersions,
  OrchardsGetLayoutVersions$Params,
} from '@api/fn/orchards/orchards-get-layout-versions';
import { orchardsUpdateLayoutVersion } from '@api/fn/orchards/orchards-update-layout-version';
import { CreateOrchardLayoutVersionRequest } from '@api/models/create-orchard-layout-version-request';
import { CropSeasonSummaryResponse as CropSeasonSummaryDto } from '@api/models/crop-season-summary-response';
import { OrchardLayoutVersionDetailResponse as OrchardLayoutVersionDetailDto } from '@api/models/orchard-layout-version-detail-response';
import { OrchardLayoutVersionSummaryResponse as OrchardLayoutVersionSummaryDto } from '@api/models/orchard-layout-version-summary-response';
import { PaginatedListOfOrchardLayoutVersionSummaryResponse as PaginatedListOfOrchardLayoutVersionSummaryDto } from '@api/models/paginated-list-of-orchard-layout-version-summary-response';
import { UpdateOrchardLayoutVersionRequest } from '@api/models/update-orchard-layout-version-request';
import { FEATURE_FORM_ERRORS } from '@core/constants/http-context.constants';
import { firstValueFrom } from 'rxjs';
import { LayoutVersionSourceType } from '../models/orchard-layout-version.model';

export interface OrchardLayoutVersionQueryParams {
  readonly pageNumber: number;
  readonly pageSize: number;
  readonly sourceType?: LayoutVersionSourceType | null;
  readonly cropSeasonId?: string | null;
}

/**
 * Service wrapping Orchard Layout Version CRUD, paginated listing, full snapshot inspection,
 * and orchard crop season dropdown lookups.
 */
@Injectable({
  providedIn: 'root',
})
export class OrchardLayoutVersionService {
  private readonly http = inject(HttpClient);
  private readonly api = inject(Api);

  /**
   * Lists saved orchard layout versions with optional source type and crop season filtering.
   *
   * @param {string} orchardId - Target orchard UUID.
   * @param {OrchardLayoutVersionQueryParams} params - 1-based pagination and filter parameters.
   * @returns {Promise<PaginatedListOfOrchardLayoutVersionSummaryDto>} Paged version summaries.
   */
  public async getVersions(
    orchardId: string,
    params: OrchardLayoutVersionQueryParams,
  ): Promise<PaginatedListOfOrchardLayoutVersionSummaryDto> {
    const requestParams: OrchardsGetLayoutVersions$Params = {
      orchardId,
      pageNumber: params.pageNumber,
      pageSize: params.pageSize,
      ...(params.sourceType ? { sourceType: params.sourceType } : {}),
      ...(params.cropSeasonId ? { cropSeasonId: params.cropSeasonId } : {}),
    };
    const response = await firstValueFrom(
      orchardsGetLayoutVersions(this.http, this.api.rootUrl, requestParams),
    );
    return response.body;
  }

  /**
   * Retrieves the complete spatial and botanical snapshot of a saved layout version.
   *
   * @param {string} orchardId - Target orchard UUID.
   * @param {string} versionId - Target version UUID.
   * @returns {Promise<OrchardLayoutVersionDetailDto>} Full hierarchical layout version snapshot.
   */
  public async getVersionById(
    orchardId: string,
    versionId: string,
  ): Promise<OrchardLayoutVersionDetailDto> {
    const response = await firstValueFrom(
      orchardsGetLayoutVersionById(this.http, this.api.rootUrl, { orchardId, versionId }),
    );
    return response.body;
  }

  /**
   * Captures a manual layout version snapshot of the current orchard state.
   *
   * @param {string} orchardId - Target orchard UUID.
   * @param {CreateOrchardLayoutVersionRequest} body - Version name, optional season link, and notes.
   * @returns {Promise<OrchardLayoutVersionSummaryDto>} Newly created layout version summary.
   */
  public async createVersion(
    orchardId: string,
    body: CreateOrchardLayoutVersionRequest,
  ): Promise<OrchardLayoutVersionSummaryDto> {
    const response = await firstValueFrom(
      orchardsCreateLayoutVersion(
        this.http,
        this.api.rootUrl,
        { orchardId, body },
        new HttpContext().set(FEATURE_FORM_ERRORS, true),
      ),
    );
    return response.body;
  }

  /**
   * Updates metadata (name and notes) on an existing orchard layout version.
   *
   * @param {string} orchardId - Target orchard UUID.
   * @param {string} versionId - Target version UUID.
   * @param {UpdateOrchardLayoutVersionRequest} body - Updated name and notes payload.
   * @returns {Promise<OrchardLayoutVersionSummaryDto>} Updated layout version summary.
   */
  public async updateVersion(
    orchardId: string,
    versionId: string,
    body: UpdateOrchardLayoutVersionRequest,
  ): Promise<OrchardLayoutVersionSummaryDto> {
    const response = await firstValueFrom(
      orchardsUpdateLayoutVersion(
        this.http,
        this.api.rootUrl,
        { orchardId, versionId, body },
        new HttpContext().set(FEATURE_FORM_ERRORS, true),
      ),
    );
    return response.body;
  }

  /**
   * Deletes a manual orchard layout version snapshot.
   *
   * @param {string} orchardId - Target orchard UUID.
   * @param {string} versionId - Target version UUID.
   * @returns {Promise<void>} Resolves when deletion succeeds.
   */
  public async deleteVersion(orchardId: string, versionId: string): Promise<void> {
    await firstValueFrom(
      orchardsDeleteLayoutVersion(
        this.http,
        this.api.rootUrl,
        { orchardId, versionId },
        new HttpContext().set(FEATURE_FORM_ERRORS, true),
      ),
    );
  }

  /**
   * Loads up to 100 crop seasons for the given orchard to populate version filter and create dropdowns.
   * Fails gracefully with an empty array so optional season linking never blocks version history.
   *
   * @param {string} orchardId - Target orchard UUID.
   * @returns {Promise<CropSeasonSummaryDto[]>} Available crop season options.
   */
  public async loadCropSeasons(orchardId: string): Promise<CropSeasonSummaryDto[]> {
    try {
      const response = await firstValueFrom(
        cropSeasonsGetPaged(this.http, this.api.rootUrl, {
          memberOrchardId: orchardId,
          pageNumber: 1,
          pageSize: 100,
        }),
      );
      return response.body?.items ?? [];
    } catch {
      return [];
    }
  }
}
