import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ApiConfiguration } from '@api/api-configuration';
import {
  FEATURE_FORM_ERRORS,
  FEATURE_REQUEST_OWNERSHIP,
} from '@core/constants/http-context.constants';
import { ProtocolComplianceService } from '@app/features/vietgap-governance/protocol-compliance/services/protocol-compliance.service';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

describe('generated exact deviation GET boundary', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    TestBed.inject(ApiConfiguration).rootUrl = '';
  });
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('uses one generated GET path and inline/ownership context without report filters or writes', async () => {
    const service = TestBed.inject(ProtocolComplianceService);
    let active = true;
    /** Returns current page ownership at the actual HTTP boundary. */
    const owns = (): boolean => active;
    const promise = service.deviation(ID, owns);
    const request = TestBed.inject(HttpTestingController).expectOne(
      '/api/reports/protocol-compliance/deviations/' + ID,
    );
    expect(request.request.method).toBe('GET');
    expect(request.request.body).toBeNull();
    expect(request.request.params.keys()).toEqual([]);
    expect(request.request.context.get(FEATURE_FORM_ERRORS)).toBe(true);
    expect(request.request.context.get(FEATURE_REQUEST_OWNERSHIP)).toBe(owns);
    active = false;
    expect(request.request.context.get(FEATURE_REQUEST_OWNERSHIP)?.()).toBe(false);
    request.flush({ adjustmentId: ID });
    expect(await promise).toEqual({ adjustmentId: ID });
  });
});
