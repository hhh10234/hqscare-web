import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import {
  FEATURE_FORM_ERRORS,
  FEATURE_REQUEST_OWNERSHIP,
} from '@core/constants/http-context.constants';
import { ProtocolComplianceService } from './protocol-compliance.service';

const ORCHARD_ID = '11111111-1111-4111-8111-111111111111';

describe('ProtocolComplianceService', () => {
  it('collects historical version UUIDs from every lifecycle page and stops after ownership loss', async () => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    const service = TestBed.inject(ProtocolComplianceService);
    const http = TestBed.inject(HttpTestingController);
    const lifecycleId = '22222222-2222-4222-8222-222222222222';
    const historicalId = '33333333-3333-4333-8333-333333333333';
    let active = true;
    const result = service.lifecycleOptions(() => active);
    const first = http.expectOne((request) => request.url.endsWith('/api/variety-lifecycles'));
    expect(first.request.params.get('pageNumber')).toBe('1');
    first.flush({
      items: [
        {
          id: lifecycleId,
          varietyName: 'Durian',
          protocolName: 'Standard care',
          currentVersion: 9,
        },
      ],
      metadata: { totalCount: 2 },
    });
    const versions = await vi.waitFor(() =>
      http.expectOne((request) => request.url.endsWith('/' + lifecycleId + '/versions')),
    );
    versions.flush([
      { id: historicalId, protocolCode: 'HISTORICAL-CARE', version: 2, isCurrent: false },
      { id: lifecycleId, version: 9, isCurrent: true },
      { id: '44444444-4444-4444-8444-444444444444', version: 1, isCurrent: false },
    ]);
    const second = await vi.waitFor(() =>
      http.expectOne((request) => request.url.endsWith('/api/variety-lifecycles')),
    );
    expect(second.request.params.get('pageNumber')).toBe('2');
    second.flush({
      items: [{ id: ORCHARD_ID, varietyName: 'Mango', protocolName: 'Other care' }],
      metadata: { totalCount: 2 },
    });
    const otherVersions = await vi.waitFor(() =>
      http.expectOne((request) => request.url.endsWith('/' + ORCHARD_ID + '/versions')),
    );
    otherVersions.flush([]);
    await expect(result).resolves.toEqual([
      { id: historicalId, label: 'Durian · HISTORICAL-CARE · v2' },
      { id: lifecycleId, label: 'Durian · Standard care · v9' },
      { id: '44444444-4444-4444-8444-444444444444', label: 'Durian · — · v1' },
    ]);
    const stale = service.lifecycleOptions(() => active);
    const pending = http.expectOne((request) => request.url.endsWith('/api/variety-lifecycles'));
    active = false;
    pending.flush({ items: [{ id: lifecycleId }], metadata: { totalCount: 1 } });
    await expect(stale).resolves.toEqual([]);
    http.verify();
  });
  it('passes the technical filter parameters and request ownership to both generated operations', async () => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    const service = TestBed.inject(ProtocolComplianceService);
    const http = TestBed.inject(HttpTestingController);
    /** @returns {boolean} Whether the mock requests may update the report. */
    const owns = (): boolean => true;

    const overview = service.report(
      { memberOrchardId: ORCHARD_ID, seasonStatus: 'Active', lookaheadDays: 7 },
      owns,
    );
    const overviewRequest = http.expectOne((request) =>
      request.url.endsWith('/api/reports/protocol-compliance'),
    );
    expect(overviewRequest.request.params.get('memberOrchardId')).toBe(ORCHARD_ID);
    expect(overviewRequest.request.params.get('seasonStatus')).toBe('Active');
    expect(overviewRequest.request.params.get('lookaheadDays')).toBe('7');
    expect(overviewRequest.request.context.get(FEATURE_REQUEST_OWNERSHIP)).toBe(owns);
    overviewRequest.flush({});
    await overview;

    const orchard = service.orchard({ orchardId: ORCHARD_ID, lookaheadDays: 14 }, owns);
    const orchardRequest = http.expectOne((request) =>
      request.url.endsWith('/api/reports/protocol-compliance/orchards/' + ORCHARD_ID),
    );
    expect(orchardRequest.request.params.get('lookaheadDays')).toBe('14');
    expect(orchardRequest.request.context.get(FEATURE_FORM_ERRORS)).toBe(true);
    orchardRequest.flush({});
    await orchard;
    http.verify();
  });
  it('collects every page of lookup choices and projects only IDs and labels', async () => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    const service = TestBed.inject(ProtocolComplianceService);
    const http = TestBed.inject(HttpTestingController);
    const filters = service.filters(() => true);

    const variety = http.expectOne((request) => request.url.endsWith('/api/varieties'));
    const orchard = http.expectOne((request) => request.url.endsWith('/api/member-orchards'));
    expect(variety.request.params.get('PageNumber')).toBe('1');
    variety.flush({ items: [{ id: 'variety-1', name: 'Durian' }], metadata: { totalCount: 2 } });
    orchard.flush({
      items: [{ id: ORCHARD_ID, orchardName: 'Member orchard', approximateArea: 5 }],
      metadata: { totalCount: 1 },
    });
    const next = await vi.waitFor(() =>
      http.expectOne((request) => request.url.endsWith('/api/varieties')),
    );
    expect(next.request.params.get('PageNumber')).toBe('2');
    next.flush({ items: [{ id: 'variety-2', name: 'Mango' }], metadata: { totalCount: 2 } });

    await expect(filters).resolves.toEqual({
      varieties: [
        { id: 'variety-1', label: 'Durian' },
        { id: 'variety-2', label: 'Mango' },
      ],
      orchards: [{ id: ORCHARD_ID, label: 'Member orchard' }],
    });
    http.verify();
  });
});
