import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import {
  PaginatedListOfFruitTypeResponse as PaginatedListOfFruitTypeDto,
  PaginatedListOfMemberOrchardDetailResponse as PaginatedListOfMemberOrchardDetailDto,
  PaginatedListOfUnitResponse as PaginatedListOfUnitDto,
  PaginatedListOfVarietyResponse as PaginatedListOfVarietyDto,
  PaginationMetadata,
} from '@api/models';
import { FEATURE_FORM_ERRORS } from '@core/constants/http-context.constants';
import { OutputContractsService } from './output-contracts.service';

/**
 * Builds pagination metadata for paged lookup test responses.
 *
 * @param pageNumber - Current 1-based page number.
 * @param totalPages - Total available pages.
 * @param totalCount - Total items across pages.
 * @returns {PaginationMetadata} Typed pagination metadata.
 */
function buildMetadata(
  pageNumber: number,
  totalPages: number,
  totalCount: number,
): PaginationMetadata {
  return {
    pageNumber,
    pageSize: 100,
    totalCount,
    totalPages,
    hasPreviousPage: pageNumber > 1,
    hasNextPage: pageNumber < totalPages,
  };
}

describe('OutputContractsService lookups', () => {
  let service: OutputContractsService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(OutputContractsService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('maps orchard/fruit-type/variety labels to names by ID, keeps unit codes, and preserves active/parent state across pages', async () => {
    const lookupsPromise = service.lookups();

    const unitReq = http.expectOne(
      (req) => req.url === '/api/units' && req.params.get('PageNumber') === '1',
    );
    expect(unitReq.request.method).toBe('GET');
    expect(unitReq.request.context.get(FEATURE_FORM_ERRORS)).toBe(true);
    const unitPage1: PaginatedListOfUnitDto = {
      items: [
        {
          id: 'unit-1',
          code: 'KG',
          name: 'Kilogram',
          description: null,
          rowVersion: 'v1',
          status: 'Active',
        },
        {
          id: 'unit-2',
          code: 'BOX',
          name: 'Thùng',
          description: null,
          rowVersion: 'v2',
          status: 'Inactive',
        },
      ],
      metadata: buildMetadata(1, 1, 2),
    };
    unitReq.flush(unitPage1);

    const fruitReq = http.expectOne(
      (req) => req.url === '/api/fruit-types' && req.params.get('PageNumber') === '1',
    );
    expect(fruitReq.request.context.get(FEATURE_FORM_ERRORS)).toBe(true);
    const fruitPage1: PaginatedListOfFruitTypeDto = {
      items: [
        {
          id: 'fruit-1',
          name: 'Sầu riêng',
          description: null,
          rowVersion: 'v1',
          status: 'Active',
        },
        {
          id: 'fruit-2',
          name: 'Xoài',
          description: null,
          rowVersion: 'v2',
          status: 'Inactive',
        },
      ],
      metadata: buildMetadata(1, 1, 2),
    };
    fruitReq.flush(fruitPage1);

    const varietyReq = http.expectOne(
      (req) => req.url === '/api/varieties' && req.params.get('PageNumber') === '1',
    );
    expect(varietyReq.request.context.get(FEATURE_FORM_ERRORS)).toBe(true);
    const varietyPage1: PaginatedListOfVarietyDto = {
      items: [
        {
          id: 'var-1',
          name: 'Ri6',
          fruitTypeId: 'fruit-1',
          fruitTypeName: 'Sầu riêng',
          description: null,
          rowVersion: 'v1',
          status: 'Active',
        },
        {
          id: 'var-2',
          name: 'Cát Hòa Lộc',
          fruitTypeId: 'fruit-2',
          fruitTypeName: 'Xoài',
          description: null,
          rowVersion: 'v2',
          status: 'Inactive',
        },
      ],
      metadata: buildMetadata(1, 1, 2),
    };
    varietyReq.flush(varietyPage1);

    const orchardReq1 = http.expectOne(
      (req) => req.url === '/api/member-orchards' && req.params.get('PageNumber') === '1',
    );
    expect(orchardReq1.request.context.get(FEATURE_FORM_ERRORS)).toBe(true);
    const orchardPage1: PaginatedListOfMemberOrchardDetailDto = {
      items: [
        {
          id: 'orchard-1',
          orchardName: 'Vườn Minh Tâm',
          address: 'Bến Tre',
          approximateArea: 12,
          contactInformation: null,
          rowVersion: 'v1',
          status: 'Active',
        },
      ],
      metadata: buildMetadata(1, 2, 2),
    };
    orchardReq1.flush(orchardPage1);

    for (let i = 0; i < 6; i++) {
      await Promise.resolve();
    }

    const orchardReq2 = http.expectOne(
      (req) => req.url === '/api/member-orchards' && req.params.get('PageNumber') === '2',
    );
    const orchardPage2: PaginatedListOfMemberOrchardDetailDto = {
      items: [
        {
          id: 'orchard-2',
          orchardName: 'Vườn An Phú',
          address: 'Tiền Giang',
          approximateArea: 8,
          contactInformation: null,
          rowVersion: 'v2',
          status: 'Inactive',
        },
      ],
      metadata: buildMetadata(2, 2, 2),
    };
    orchardReq2.flush(orchardPage2);

    const result = await lookupsPromise;

    expect(result.units).toEqual([
      { id: 'unit-1', label: 'Kilogram (KG)', active: true, shortLabel: 'KG' },
      { id: 'unit-2', label: 'Thùng (BOX)', active: false, shortLabel: 'BOX' },
    ]);
    expect(result.fruitTypes).toEqual([
      { id: 'fruit-1', label: 'Sầu riêng', active: true },
      { id: 'fruit-2', label: 'Xoài', active: false },
    ]);
    expect(result.varieties).toEqual([
      { id: 'var-1', label: 'Ri6', active: true, parentId: 'fruit-1' },
      { id: 'var-2', label: 'Cát Hòa Lộc', active: false, parentId: 'fruit-2' },
    ]);
    expect(result.orchards).toEqual([
      { id: 'orchard-1', label: 'Vườn Minh Tâm', active: true },
      { id: 'orchard-2', label: 'Vườn An Phú', active: false },
    ]);
  });
});
