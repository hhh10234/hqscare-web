import { HttpContext } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Api } from '@api/api';
import { deliveryHoldsGet } from '@api/fn/delivery-holds/delivery-holds-get';
import { deliveryHoldsDecide } from '@api/fn/delivery-holds/delivery-holds-decide';
import { DeliveryHoldRequest as HoldRequest } from '@api/models/delivery-hold-request';
import { memberOrchardsGetPaged } from '@api/fn/member-orchards/member-orchards-get-paged';
import {
  reportsGetProtocolCompliance,
  ReportsGetProtocolCompliance$Params,
} from '@api/fn/reports/reports-get-protocol-compliance';
import {
  reportsGetOrchardProtocolComplianceDetail,
  ReportsGetOrchardProtocolComplianceDetail$Params,
} from '@api/fn/reports/reports-get-orchard-protocol-compliance-detail';
import { varietiesGetPaged } from '@api/fn/varieties/varieties-get-paged';
import { ProtocolComplianceReportResponse as ProtocolComplianceReportDto } from '@api/models/protocol-compliance-report-response';
import { OrchardProtocolComplianceDetailResponse as OrchardProtocolComplianceDetailDto } from '@api/models/orchard-protocol-compliance-detail-response';
import {
  FEATURE_FORM_ERRORS,
  FEATURE_REQUEST_OWNERSHIP,
} from '@core/constants/http-context.constants';

interface LookupOption {
  readonly id: string;
  readonly label: string;
}

@Injectable({ providedIn: 'root' })
export class ProtocolComplianceService {
  private readonly api = inject(Api);

  holds(cropSeasonId: string, owns: () => boolean) {
    return this.api.invoke(deliveryHoldsGet, { cropSeasonId }, this.context(owns));
  }

  decideHold(cropSeasonId: string, body: HoldRequest, owns: () => boolean) {
    return this.api.invoke(deliveryHoldsDecide, { cropSeasonId, body }, this.context(owns));
  }

  /**
   * Reads cooperative report data using server-side filters.
   * @param params - Cooperative report filters.
   * @param owns - Current report request ownership predicate.
   * @returns {Promise<ProtocolComplianceReportDto>} Cooperative technical compliance report.
   */
  report(
    params: ReportsGetProtocolCompliance$Params,
    owns: () => boolean,
  ): Promise<ProtocolComplianceReportDto> {
    return this.api.invoke(reportsGetProtocolCompliance, params, this.context(owns));
  }

  /**
   * Reads the technical compliance report for an orchard within the cooperative.
   * @param params - Orchard identifier and report filters.
   * @param owns - Current report request ownership predicate.
   * @returns {Promise<OrchardProtocolComplianceDetailDto>} Orchard compliance detail.
   */
  orchard(
    params: ReportsGetOrchardProtocolComplianceDetail$Params,
    owns: () => boolean,
  ): Promise<OrchardProtocolComplianceDetailDto> {
    return this.api.invoke(reportsGetOrchardProtocolComplianceDetail, params, this.context(owns));
  }

  /**
   * Reads all available cooperative filter options without exposing unrelated fields.
   * @param owns - Current report context ownership predicate.
   * @returns {Promise<{ varieties: LookupOption[]; orchards: LookupOption[] }>} Filter options.
   */
  async filters(
    owns: () => boolean,
  ): Promise<{ varieties: LookupOption[]; orchards: LookupOption[] }> {
    const context = this.context(owns);
    const [varieties, orchards] = await Promise.all([
      this.collectOptions(async (page) => {
        const response = await this.api.invoke(
          varietiesGetPaged,
          { PageNumber: page, PageSize: 100 },
          context,
        );
        return {
          items: response.items.map((item) => ({ id: item.id, label: item.name })),
          total: response.metadata.totalCount,
        };
      }, owns),
      this.collectOptions(async (page) => {
        const response = await this.api.invoke(
          memberOrchardsGetPaged,
          { PageNumber: page, PageSize: 100 },
          context,
        );
        return {
          items: response.items.map((item) => ({ id: item.id, label: item.orchardName })),
          total: response.metadata.totalCount,
        };
      }, owns),
    ]);
    return { varieties, orchards };
  }

  /**
   * Walks a paginated lookup while the mounted context remains current.
   * @param fetch - Reads the requested lookup page.
   * @param owns - Current report context ownership predicate.
   * @returns {Promise<LookupOption[]>} Available options.
   */
  private async collectOptions(
    fetch: (page: number) => Promise<{ items: LookupOption[]; total: number }>,
    owns: () => boolean,
  ): Promise<LookupOption[]> {
    const options: LookupOption[] = [];
    for (let page = 1; owns(); page++) {
      const { items, total } = await fetch(page);
      options.push(...items);
      if (!items.length || options.length >= total) break;
    }
    return owns() ? options : [];
  }

  /**
   * Enables inline errors for report transactions.
   * @param owns - Current report request ownership predicate.
   * @returns {HttpContext} Context for the generated API request.
   */
  private context(owns: () => boolean): HttpContext {
    return new HttpContext().set(FEATURE_FORM_ERRORS, true).set(FEATURE_REQUEST_OWNERSHIP, owns);
  }
}
