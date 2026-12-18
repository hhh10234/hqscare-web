import { HttpContext } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Api } from '@api/api';
import { deliveryLotsGetById } from '@api/fn/delivery-lots/delivery-lots-get-by-id';
import { deliveryLotsGetPaged } from '@api/fn/delivery-lots/delivery-lots-get-paged';
import { inputProductsGetPaged } from '@api/fn/input-products/input-products-get-paged';
import {
  phiEvidenceCorrect,
  phiEvidenceGetById,
  phiEvidenceGetList,
  phiEvidenceReview,
  phiEvidenceSubmit,
} from '@api/functions';
import {
  CorrectPhiEvidenceRequest,
  DeliveryLotDetailResponse as DeliveryLotDetailDto,
  InputProductResponse as InputProductDto,
  PaginatedListOfPhiEvidenceItemResponse as PaginatedListOfPhiEvidenceItemDto,
  PhiEvidenceDetailResponse as PhiEvidenceDetailDto,
  PhiEvidenceItemResponse as PhiEvidenceItemDto,
  PhiEvidenceMutationResponse as PhiEvidenceMutationDto,
  ReviewPhiEvidenceRequest,
  SubmitPhiEvidenceRequest,
} from '@api/models';
import {
  FEATURE_FORM_ERRORS,
  FEATURE_REQUEST_OWNERSHIP,
} from '@core/constants/http-context.constants';

export interface PhiEvidenceProductOption {
  readonly id: string;
  readonly productName: string;
  readonly registrationCode: string | null;
  readonly preHarvestIntervalDays: number | null;
}

export interface PhiEvidenceLotOption {
  readonly id: string;
  readonly lotCode: string;
  readonly deliveryDate: string;
}

export interface PhiEvidenceLabelRevisionOption {
  readonly id: string;
  readonly inputProductId: string | null;
  readonly version: number;
  readonly registrationCode: string | null;
  readonly registrationVersion: string | null;
  readonly preHarvestIntervalDays: number | null;
  readonly status: string;
}

export interface PhiEvidenceTaskResourceOption {
  readonly id: string;
  readonly inputProductId: string | null;
  readonly actualApplicationDate: string | null;
  readonly sourceReference: string | null;
}

export interface PhiEvidenceLookupSet {
  readonly products: readonly PhiEvidenceProductOption[];
  readonly lots: readonly PhiEvidenceLotOption[];
  readonly labelRevisions: readonly PhiEvidenceLabelRevisionOption[];
  readonly taskResources: readonly PhiEvidenceTaskResourceOption[];
}

@Injectable({ providedIn: 'root' })
export class PhiEvidenceService {
  private readonly api = inject(Api);

  /**
   * Reads a season's evidence page within the authenticated scope.
   * @param cropSeasonId - Crop season identifier.
   * @param pageNumber - One-based result page.
   * @param owns - Request ownership predicate.
   * @returns {Promise<PaginatedListOfPhiEvidenceItemDto>} Evidence page.
   */
  list(
    cropSeasonId: string,
    pageNumber: number,
    owns: () => boolean,
  ): Promise<PaginatedListOfPhiEvidenceItemDto> {
    return this.api.invoke(
      phiEvidenceGetList,
      { cropSeasonId, pageNumber, pageSize: 12 },
      this.context(owns),
    );
  }

  /**
   * Reads one evidence record and its revisions.
   * @param cropSeasonId - Crop season identifier.
   * @param evidenceId - Evidence identifier.
   * @param owns - Request ownership predicate.
   * @returns {Promise<PhiEvidenceDetailDto>} Evidence detail.
   */
  detail(
    cropSeasonId: string,
    evidenceId: string,
    owns: () => boolean,
  ): Promise<PhiEvidenceDetailDto> {
    return this.api.invoke(phiEvidenceGetById, { cropSeasonId, evidenceId }, this.context(owns));
  }

  /**
   * Reads the newly evaluated disposition of a delivery lot linked to this evidence.
   * @param id - Linked delivery lot.
   * @param owns - Request ownership predicate.
   * @returns {Promise<DeliveryLotDetailDto>} Current lot.
   */
  lot(id: string, owns: () => boolean): Promise<DeliveryLotDetailDto> {
    return this.api.invoke(deliveryLotsGetById, { id }, this.context(owns));
  }

  /**
   * Submits new evidence as the owning orchard.
   * @param cropSeasonId - Crop season identifier.
   * @param body - Initial evidence and target references.
   * @param owns - Request ownership predicate.
   * @returns {Promise<PhiEvidenceMutationDto>} Created revision identifier and token.
   */
  submit(
    cropSeasonId: string,
    body: SubmitPhiEvidenceRequest,
    owns: () => boolean,
  ): Promise<PhiEvidenceMutationDto> {
    return this.api.invoke(phiEvidenceSubmit, { cropSeasonId, body }, this.context(owns));
  }

  /**
   * Creates a correction using the current evidence token.
   * @param cropSeasonId - Crop season identifier.
   * @param evidenceId - Evidence identifier.
   * @param body - Replacement content and token.
   * @param owns - Request ownership predicate.
   * @returns {Promise<PhiEvidenceMutationDto>} New revision identifier and token.
   */
  correct(
    cropSeasonId: string,
    evidenceId: string,
    body: CorrectPhiEvidenceRequest,
    owns: () => boolean,
  ): Promise<PhiEvidenceMutationDto> {
    return this.api.invoke(
      phiEvidenceCorrect,
      { cropSeasonId, evidenceId, body },
      this.context(owns),
    );
  }

  /**
   * Records the cooperative's decision on the displayed pending version.
   * @param cropSeasonId - Crop season identifier.
   * @param evidenceId - Evidence identifier.
   * @param body - Explicit decision, version, and reason.
   * @param owns - Request ownership predicate.
   * @returns {Promise<PhiEvidenceMutationDto>} Reviewed revision identifier and token.
   */
  review(
    cropSeasonId: string,
    evidenceId: string,
    body: ReviewPhiEvidenceRequest,
    owns: () => boolean,
  ): Promise<PhiEvidenceMutationDto> {
    return this.api.invoke(
      phiEvidenceReview,
      { cropSeasonId, evidenceId, body },
      this.context(owns),
    );
  }

  /**
   * Loads business lookup options (input products, season delivery lots, label revisions,
   * and known task resources) so the PHI evidence form avoids manual UUID entry.
   *
   * @param cropSeasonId - Crop season identifier.
   * @param owns - Request ownership predicate.
   * @returns {Promise<PhiEvidenceLookupSet>} Populated business lookup options with safe fallbacks.
   */
  async lookups(cropSeasonId: string, owns: () => boolean): Promise<PhiEvidenceLookupSet> {
    const context = this.lookupContext(owns);
    const [products, lots, allEvidence] = await Promise.all([
      this.api
        .invoke(inputProductsGetPaged, { PageNumber: 1, PageSize: 100 }, context)
        .then((res): InputProductDto[] => res.items ?? [])
        .catch((): InputProductDto[] => []),
      this.api
        .invoke(deliveryLotsGetPaged, { pageNumber: 1, pageSize: 100 }, context)
        .then((res): DeliveryLotDetailDto[] =>
          (res.items ?? []).filter((lot) => lot.cropSeasonId === cropSeasonId),
        )
        .catch((): DeliveryLotDetailDto[] => []),
      this.api
        .invoke(phiEvidenceGetList, { cropSeasonId, pageNumber: 1, pageSize: 100 }, context)
        .then((res): PhiEvidenceItemDto[] => res.items ?? [])
        .catch((): PhiEvidenceItemDto[] => []),
    ]);

    const labelEvidenceItems = allEvidence
      .filter((item) => item.kind === 'LabelBasis')
      .slice(0, 20);
    const labelDetails = await Promise.all(
      labelEvidenceItems.map((item) =>
        this.api
          .invoke(phiEvidenceGetById, { cropSeasonId, evidenceId: item.id }, context)
          .catch((): PhiEvidenceDetailDto | null => null),
      ),
    );

    const labelRevisions: PhiEvidenceLabelRevisionOption[] = [];
    for (const detail of labelDetails) {
      if (!detail) {
        continue;
      }
      for (const rev of detail.revisions) {
        labelRevisions.push({
          id: rev.id,
          inputProductId: detail.evidence.inputProductId,
          version: rev.version,
          registrationCode: rev.registrationCode,
          registrationVersion: rev.registrationVersion,
          preHarvestIntervalDays: rev.preHarvestIntervalDays,
          status: rev.status,
        });
      }
    }

    const taskResourceMap = new Map<string, PhiEvidenceTaskResourceOption>();
    for (const lot of lots) {
      for (const app of lot.phiAssessment?.applications ?? []) {
        if (app.taskResourceId && !taskResourceMap.has(app.taskResourceId)) {
          taskResourceMap.set(app.taskResourceId, {
            id: app.taskResourceId,
            inputProductId: app.inputProductId,
            actualApplicationDate: app.actualApplicationDate,
            sourceReference: app.sourceReference,
          });
        }
      }
    }
    for (const item of allEvidence) {
      if (item.taskResourceId && !taskResourceMap.has(item.taskResourceId)) {
        taskResourceMap.set(item.taskResourceId, {
          id: item.taskResourceId,
          inputProductId: item.inputProductId,
          actualApplicationDate: null,
          sourceReference: null,
        });
      }
    }

    return {
      products: products.map((product) => ({
        id: product.id,
        productName: product.productName,
        registrationCode: product.registrationCode ?? null,
        preHarvestIntervalDays: product.preHarvestIntervalDays ?? null,
      })),
      lots: lots.map((lot) => ({
        id: lot.id,
        lotCode: lot.lotCode,
        deliveryDate: lot.deliveryDate,
      })),
      labelRevisions,
      taskResources: [...taskResourceMap.values()],
    };
  }

  /**
   * Associates errors with the operative page and session.
   * @param owns - Request ownership predicate.
   * @returns {HttpContext} Feature request context.
   */
  private context(owns: () => boolean): HttpContext {
    return new HttpContext().set(FEATURE_FORM_ERRORS, true).set(FEATURE_REQUEST_OWNERSHIP, owns);
  }

  private lookupContext(owns: () => boolean): HttpContext {
    return new HttpContext().set(FEATURE_REQUEST_OWNERSHIP, owns);
  }
}
