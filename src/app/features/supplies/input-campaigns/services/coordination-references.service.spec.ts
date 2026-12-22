import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ApiConfiguration } from '@api/api-configuration';
import { CoordinationReferencesService } from './coordination-references.service';

describe('CoordinationReferencesService wire contract', () => {
  let service: CoordinationReferencesService, http: HttpTestingController;
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ApiConfiguration, useValue: { rootUrl: '' } },
      ],
    });
    service = TestBed.inject(CoordinationReferencesService);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());
  it('uses active units and server pagination', async () => {
    const pending = service.units(
      { PageNumber: 2, PageSize: 25, Status: 'Inactive', SearchTerm: 'kg' },
      () => true,
    );
    const request = http.expectOne((r) => r.url === '/api/units');
    expect(request.request.params.get('Status')).toBe('Active');
    expect(request.request.params.get('PageNumber')).toBe('2');
    request.flush({ items: [] });
    await pending;
  });
  it('requests owner metadata using JWT scope and minimal layers, even without a boundary', async () => {
    const pending = service.owner(() => true);
    const request = http.expectOne((r) => r.url === '/api/orchardmap');
    expect(request.request.params.keys()).toEqual(['Layers']);
    expect(request.request.params.getAll('Layers')).toEqual(['Boundary']);
    const response = {
      orchardId: 'owner-orchard',
      hasBoundary: false,
      boundary: null,
      status: 'Active',
    };
    request.flush(response);
    expect(await pending).toEqual(response);
  });
});
