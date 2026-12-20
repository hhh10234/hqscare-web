import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ApiConfiguration } from '@api/api-configuration';
import { CoordinationDocumentResponse as CoordinationDocumentDto } from '@api/models/coordination-document-response';
import { AuthService } from '@core/auth/auth.service';
import {
  FEATURE_FORM_ERRORS,
  FEATURE_REQUEST_OWNERSHIP,
} from '@core/constants/http-context.constants';
import { CoordinationDocumentsService } from './coordination-documents.service';

const targetId = '11111111-1111-4111-8111-111111111111';
const metadata: CoordinationDocumentDto = {
  id: '22222222-2222-4222-8222-222222222222',
  targetId,
  targetType: 'InputCampaign',
  fileName: 'proof.pdf',
  fileSize: 4,
  contentType: 'application/pdf',
};
describe('coordination document generated wire transport', () => {
  let service: CoordinationDocumentsService;
  let http: HttpTestingController;
  const role = signal<string | null>('CooperativeRepresentative');
  const state = signal('authenticated');
  beforeEach(() => {
    role.set('CooperativeRepresentative');
    state.set('authenticated');
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ApiConfiguration, useValue: { rootUrl: '' } },
        { provide: AuthService, useValue: { role, sessionState: state } },
      ],
    });
    service = TestBed.inject(CoordinationDocumentsService);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());
  it('uses camelCase metadata pagination and JSON base64 upload', async () => {
    /** @returns {boolean} Whether the synthetic metadata target is owned. */
    const owns = () => true;
    const pending = service.list('InputCampaign', targetId, 2, 25, owns);
    const request = http.expectOne(
      (r) => r.url === `/api/input-documents/InputCampaign/${targetId}`,
    );
    expect(request.request.params.get('pageNumber')).toBe('2');
    expect(request.request.params.get('pageSize')).toBe('25');
    expect(request.request.context.get(FEATURE_FORM_ERRORS)).toBe(true);
    expect(request.request.context.get(FEATURE_REQUEST_OWNERSHIP)).toBe(owns);
    request.flush({
      items: [],
      metadata: {
        pageNumber: 2,
        pageSize: 25,
        totalCount: 0,
        totalPages: 0,
        hasNextPage: false,
        hasPreviousPage: true,
      },
    });
    await pending;
    const body = { fileName: 'proof.pdf', content: 'JVBERg==' };
    const upload = service.upload('InputCampaign', targetId, body, owns);
    const post = http.expectOne(`/api/input-documents/InputCampaign/${targetId}`);
    expect(post.request.method).toBe('POST');
    expect(post.request.headers.get('Content-Type')).toBe('application/json');
    expect(post.request.body).toEqual(body);
    expect(post.request.body instanceof FormData).toBe(false);
    post.flush(metadata, { status: 201, statusText: 'Created' });
    expect(await upload).toEqual(metadata);
  });
  it.each(['application/pdf', 'image/png', 'image/jpeg'])(
    'downloads %s as Blob through generated HTTP',
    async (contentType) => {
      const document = { ...metadata, contentType };
      const pending = service.download(document, () => true);
      const request = http.expectOne(
        `/api/input-documents/InputCampaign/${targetId}/${metadata.id}`,
      );
      expect(request.request.responseType).toBe('blob');
      expect(request.request.headers.get('Accept')).toBe(contentType);
      expect(request.request.params.keys()).toEqual([]);
      const blob = new Blob(['file'], { type: contentType });
      request.flush(blob, {
        headers: {
          'Content-Type': contentType,
          'Content-Disposition': 'attachment; filename=proof.pdf',
        },
      });
      const response = await pending;
      expect(response.body).toBe(blob);
      expect(response.headers.get('Content-Disposition')).toContain('proof.pdf');
    },
  );
  it('allows only owner handover reads and rejects every owner upload before HTTP', async () => {
    role.set('OrchardOwner');
    expect(() => service.list('InputCampaign', targetId, 1, 25, () => true)).toThrow();
    expect(() => service.list('SupplierDelivery', targetId, 1, 25, () => true)).toThrow();
    expect(() =>
      service.upload(
        'InputHandover',
        targetId,
        { fileName: 'proof.pdf', content: 'x' },
        () => true,
      ),
    ).toThrow();
    const pending = service.list('InputHandover', targetId, 1, 25, () => true);
    http
      .expectOne((r) => r.url === `/api/input-documents/InputHandover/${targetId}`)
      .flush({ items: [], metadata: {} });
    await pending;
  });
  it('rejects unknown targets, invalid IDs/pages, anonymous or discarded callers and unsupported MIME', () => {
    expect(() => service.list('Unknown', targetId, 1, 25, () => true)).toThrow();
    expect(() => service.list('InputCampaign', 'invalid', 1, 25, () => true)).toThrow();
    expect(() => service.list('InputCampaign', targetId, 0, 25, () => true)).toThrow();
    expect(() => service.list('InputCampaign', targetId, 1, 101, () => true)).toThrow();
    expect(() => service.download({ ...metadata, id: 'bad' }, () => true)).toThrow();
    expect(() => service.download({ ...metadata, contentType: 'text/html' }, () => true)).toThrow();
    expect(() => service.list('InputCampaign', targetId, 1, 25, () => false)).toThrow();
    state.set('anonymous');
    expect(() => service.list('InputCampaign', targetId, 1, 25, () => true)).toThrow();
  });
});
