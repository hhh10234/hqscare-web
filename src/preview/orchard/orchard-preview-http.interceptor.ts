import {
  HttpErrorResponse,
  HttpInterceptorFn,
  HttpRequest,
  HttpResponse,
} from '@angular/common/http';
import { ConfigureBoundaryRequest } from '@api/models/configure-boundary-request';
import { CreateZoneRequest } from '@api/models/create-zone-request';
import { OrchardMapDto } from '@api/models/orchard-map-dto';
import { UpdateZoneRequest } from '@api/models/update-zone-request';
import { UserProfileDto } from '@api/models/user-profile-dto';
import { isRecord } from '@shared/utils/type-guards.util';
import { of, throwError, timer } from 'rxjs';
import { map, switchMap } from 'rxjs/operators';
import {
  createZoneFixture,
  deleteZoneFixture,
  getActiveScenario,
  getBoundaryFixture,
  getZoneDetailFixture,
  getZonesFixture,
  SYNTHETIC_ORCHARD_A,
  SYNTHETIC_ORCHARD_B,
  updateBoundaryFixture,
  updateZoneFixture,
} from './orchard-preview.fixtures';

/**
 * Whitelisted loopback origins for synthetic preview host.
 */
const ALLOWED_ORIGINS = new Set(['http://127.0.0.1:4241', 'http://localhost:4241']);

/**
 * Whitelisted static translation asset paths (GET only).
 */
const WHITELISTED_ASSET_PATHS = new Set(['/i18n/vi.json', '/i18n/en.json']);

/**
 * Checks whether an orchard ID is recognized by synthetic fixtures.
 *
 * @param {string} orchardId - Target orchard UUID.
 * @returns {boolean} True if orchardId matches synthetic fixtures.
 */
function isKnownOrchardId(orchardId: string): boolean {
  return orchardId === SYNTHETIC_ORCHARD_A || orchardId === SYNTHETIC_ORCHARD_B;
}

/**
 * Creates an HttpErrorResponse formatted with RFC 9457 ProblemDetails structure.
 *
 * @param {HttpRequest<unknown>} req - Outgoing request.
 * @param {number} status - HTTP status code.
 * @param {string} statusText - HTTP status text.
 * @param {string} errorCode - Machine-readable error code.
 * @param {string} title - Human-readable error title.
 * @param {string} detail - Detailed error description.
 * @param {string} traceId - Diagnostic trace ID.
 * @param {Array<{ code: string }>} validationErrors - Optional validation errors array.
 * @returns {HttpErrorResponse} The configured HttpErrorResponse.
 */
function createProblemResponse(
  req: HttpRequest<unknown>,
  status: number,
  statusText: string,
  errorCode: string,
  title: string,
  detail: string,
  traceId: string,
  validationErrors?: { code: string }[],
): HttpErrorResponse {
  return new HttpErrorResponse({
    status,
    statusText,
    url: req.url,
    error: {
      type: `https://tools.ietf.org/html/rfc9110#section-${status === 400 ? '15.5.1' : status === 409 ? '15.5.10' : status === 405 ? '15.5.6' : '15.5.5'}`,
      title,
      status,
      detail,
      errorCode,
      traceId,
      validationErrors: validationErrors || [{ code: errorCode }],
    },
  });
}

/**
 * Checks whether an unknown value conforms to ConfigureBoundaryRequest.
 *
 * @param {unknown} val - Value to inspect.
 * @returns {boolean} True if val is ConfigureBoundaryRequest.
 */
function isConfigureBoundaryRequest(val: unknown): val is ConfigureBoundaryRequest {
  return isRecord(val);
}

/**
 * Checks whether an unknown value conforms to CreateZoneRequest.
 *
 * @param {unknown} val - Value to inspect.
 * @returns {boolean} True if val is CreateZoneRequest.
 */
function isCreateZoneRequest(val: unknown): val is CreateZoneRequest {
  return (
    isRecord(val) && typeof val['zoneCode'] === 'string' && typeof val['zoneName'] === 'string'
  );
}

/**
 * Checks whether an unknown value conforms to UpdateZoneRequest.
 *
 * @param {unknown} val - Value to inspect.
 * @returns {boolean} True if val is UpdateZoneRequest.
 */
function isUpdateZoneRequest(val: unknown): val is UpdateZoneRequest {
  return isRecord(val) && typeof val['zoneName'] === 'string';
}

/**
 * Synthetic HTTP Interceptor implementing a strict fail-closed backend policy.
 * Intercepts all feature API requests and responds using in-memory fixtures.
 * Never delegates unknown, external, or unmocked endpoints to the real network.
 *
 * @param {HttpRequest<unknown>} req - The outgoing HTTP request.
 * @param {HttpHandlerFn} next - Downstream handler function.
 * @returns {Observable<HttpEvent<unknown>>} Stream of HTTP events.
 */
export const orchardPreviewHttpInterceptor: HttpInterceptorFn = (req, next) => {
  // 1. Block protocol-relative URLs immediately
  if (req.url.startsWith('//')) {
    const err = createProblemResponse(
      req,
      404,
      'Not Found',
      'SyntheticPreview.BlockedProtocolRelative',
      'Blocked URL',
      'Protocol-relative URLs are disallowed.',
      'TRC-FAILCLOSED',
    );
    return throwError(() => err);
  }

  // 2. Parse URL safely against local loopback base
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(req.url, 'http://127.0.0.1:4241');
  } catch {
    const err = createProblemResponse(
      req,
      400,
      'Bad Request',
      'SyntheticPreview.MalformedUrl',
      'Malformed URL',
      'The request URL could not be parsed.',
      'TRC-FAILCLOSED',
    );
    return throwError(() => err);
  }

  // 3. Strict origin check: must be local loopback
  if (!ALLOWED_ORIGINS.has(parsedUrl.origin)) {
    const err = createProblemResponse(
      req,
      404,
      'Not Found',
      'SyntheticPreview.ExternalOriginDisallowed',
      'Blocked External Origin',
      'Synthetic preview strictly blocks requests to external hosts.',
      'TRC-FAILCLOSED',
    );
    return throwError(() => err);
  }

  const method = req.method.toUpperCase();

  // 4. Exact translation asset whitelist: GET only for /i18n/vi.json and /i18n/en.json
  if (WHITELISTED_ASSET_PATHS.has(parsedUrl.pathname)) {
    if (method === 'GET') {
      return next(req);
    }
    const err = createProblemResponse(
      req,
      405,
      'Method Not Allowed',
      'SyntheticPreview.MethodNotAllowed',
      'Method Not Allowed',
      `Method ${method} is not permitted for translation assets.`,
      'TRC-FAILCLOSED',
    );
    return throwError(() => err);
  }

  const pathname = parsedUrl.pathname;
  const scenario = getActiveScenario();

  // 5. Account profile mock: /api/account/me
  if (pathname === '/api/account/me') {
    if (method === 'GET') {
      const syntheticProfile: UserProfileDto = {
        id: '00000000-0000-4000-8000-000000000001',
        username: 'synthetic.owner',
        email: 'owner@example.invalid',
        fullName: 'Synthetic Orchard Owner',
        phoneNumber: null,
        role: 'OrchardOwner',
      };
      return of(new HttpResponse({ status: 200, body: syntheticProfile }));
    }
  }

  // 5.5 Orchard Map endpoint: /api/orchardmap (for owner bootstrap)
  if (pathname === '/api/orchardmap') {
    if (method === 'GET') {
      const boundaryFixture = getBoundaryFixture(SYNTHETIC_ORCHARD_A);
      const mapDto: OrchardMapDto = {
        orchardId: SYNTHETIC_ORCHARD_A,
        orchardCode: 'SYN-01',
        orchardName: 'Synthetic Orchard A',
        hasBoundary: Boolean(boundaryFixture.boundary),
        boundary: boundaryFixture.boundary ?? null,
        positions: [],
        rows: [],
        status: 'Active',
        truncatedLayers: [],
        zones: [],
      };
      return of(new HttpResponse({ status: 200, body: mapDto }));
    }
  }

  // 6. Check Boundary endpoint: /api/orchards/:orchardId/boundary
  const boundaryMatch = pathname.match(/^\/api\/orchards\/([^/]+)\/boundary$/);
  if (boundaryMatch) {
    const orchardId = boundaryMatch[1];
    if (!isKnownOrchardId(orchardId)) {
      const err = createProblemResponse(
        req,
        404,
        'Not Found',
        'MemberOrchard.NotFound',
        'Orchard Not Found',
        `Orchard ${orchardId} not found in synthetic fixtures.`,
        'TRC-PREVIEW-404',
      );
      return throwError(() => err);
    }

    if (method === 'GET') {
      const dto = getBoundaryFixture(orchardId);
      return of(new HttpResponse({ status: 200, body: dto }));
    }

    if (method === 'POST') {
      if (scenario === 'ERROR_400') {
        const err = createProblemResponse(
          req,
          400,
          'Bad Request',
          'MemberOrchard.ZoneOutsideBoundary',
          'Validation Failed',
          'The updated boundary excludes existing zones.',
          'TRC-PREVIEW-400',
        );
        return throwError(() => err);
      }

      if (scenario === 'ERROR_409') {
        const err = createProblemResponse(
          req,
          409,
          'Conflict',
          'Common.ConcurrencyConflict',
          'Concurrency Conflict',
          'The orchard boundary was updated by another session.',
          'TRC-PREVIEW-409',
        );
        return throwError(() => err);
      }

      if (scenario === 'ERROR_500_UNKNOWN') {
        const err = new HttpErrorResponse({
          status: 500,
          statusText: 'Internal Server Error',
          url: req.url,
          error: { title: 'Unknown synthetic server failure' },
        });
        return throwError(() => err);
      }

      if (!isConfigureBoundaryRequest(req.body)) {
        const err = createProblemResponse(
          req,
          400,
          'Bad Request',
          'Common.InvalidPayload',
          'Invalid Request',
          'Malformed ConfigureBoundaryRequest body.',
          'TRC-PREVIEW-400',
        );
        return throwError(() => err);
      }

      const updated = updateBoundaryFixture(orchardId, req.body);

      if (scenario === 'PENDING_SAVE') {
        return timer(4000).pipe(
          map(() => new HttpResponse<unknown>({ status: 200, body: updated })),
        );
      }

      return of(new HttpResponse({ status: 200, body: updated }));
    }
  }

  // 7. Check Zones collection: /api/orchards/:orchardId/zones
  const zonesMatch = pathname.match(/^\/api\/orchards\/([^/]+)\/zones$/);
  if (zonesMatch) {
    const orchardId = zonesMatch[1];
    if (!isKnownOrchardId(orchardId)) {
      const err = createProblemResponse(
        req,
        404,
        'Not Found',
        'MemberOrchard.NotFound',
        'Orchard Not Found',
        `Orchard ${orchardId} not found in synthetic fixtures.`,
        'TRC-PREVIEW-404',
      );
      return throwError(() => err);
    }

    if (method === 'GET') {
      const pageNumberParam = req.params?.get('pageNumber');
      const pageSizeParam = req.params?.get('pageSize');
      const pageNumber = Number(pageNumberParam ?? parsedUrl.searchParams.get('pageNumber')) || 1;
      const pageSize = Number(pageSizeParam ?? parsedUrl.searchParams.get('pageSize')) || 12;
      const paginated = getZonesFixture(orchardId, pageNumber, pageSize);
      return of(new HttpResponse({ status: 200, body: paginated }));
    }

    if (method === 'POST') {
      if (scenario === 'ERROR_400') {
        const err = createProblemResponse(
          req,
          400,
          'Bad Request',
          'MemberOrchard.ZoneOutsideBoundary',
          'Validation Failed',
          'The zone polygon extends outside the configured boundary.',
          'TRC-PREVIEW-400',
        );
        return throwError(() => err);
      }

      if (scenario === 'ERROR_409') {
        const err = createProblemResponse(
          req,
          409,
          'Conflict',
          'Common.ConcurrencyConflict',
          'Concurrency Conflict',
          'The zone list was updated by another session.',
          'TRC-PREVIEW-409',
        );
        return throwError(() => err);
      }

      if (scenario === 'ERROR_500_UNKNOWN') {
        const err = new HttpErrorResponse({
          status: 500,
          statusText: 'Internal Server Error',
          url: req.url,
          error: { title: 'Unknown synthetic server failure' },
        });
        return throwError(() => err);
      }

      if (!isCreateZoneRequest(req.body)) {
        const err = createProblemResponse(
          req,
          400,
          'Bad Request',
          'Common.InvalidPayload',
          'Invalid Request',
          'Malformed CreateZoneRequest body.',
          'TRC-PREVIEW-400',
        );
        return throwError(() => err);
      }

      const created = createZoneFixture(orchardId, req.body);

      if (scenario === 'PENDING_SAVE') {
        return timer(4000).pipe(
          map(() => new HttpResponse<unknown>({ status: 200, body: created })),
        );
      }

      return of(new HttpResponse({ status: 200, body: created }));
    }
  }

  // 8. Check Zone item: /api/orchards/:orchardId/zones/:zoneId
  const zoneItemMatch = pathname.match(/^\/api\/orchards\/([^/]+)\/zones\/([^/]+)$/);
  if (zoneItemMatch) {
    const orchardId = zoneItemMatch[1];
    const zoneId = zoneItemMatch[2];
    if (!isKnownOrchardId(orchardId)) {
      const err = createProblemResponse(
        req,
        404,
        'Not Found',
        'MemberOrchard.NotFound',
        'Orchard Not Found',
        `Orchard ${orchardId} not found in synthetic fixtures.`,
        'TRC-PREVIEW-404',
      );
      return throwError(() => err);
    }

    if (method === 'GET') {
      const found = getZoneDetailFixture(orchardId, zoneId);
      if (!found) {
        const err = createProblemResponse(
          req,
          404,
          'Not Found',
          'MemberOrchard.ZoneNotFound',
          'Zone Not Found',
          `Zone ${zoneId} not found in synthetic fixtures.`,
          'TRC-PREVIEW-404',
        );
        return throwError(() => err);
      }
      return of(new HttpResponse({ status: 200, body: found }));
    }

    if (method === 'PUT') {
      if (scenario === 'ERROR_400') {
        const err = createProblemResponse(
          req,
          400,
          'Bad Request',
          'MemberOrchard.ZoneOutsideBoundary',
          'Validation Failed',
          'Zone coordinates must lie strictly within boundary.',
          'TRC-PREVIEW-400',
        );
        return throwError(() => err);
      }

      if (scenario === 'ERROR_409') {
        const err = createProblemResponse(
          req,
          409,
          'Conflict',
          'Common.ConcurrencyConflict',
          'Concurrency Conflict',
          'The zone was updated concurrently by another user.',
          'TRC-PREVIEW-409',
        );
        return throwError(() => err);
      }

      if (scenario === 'ERROR_500_UNKNOWN') {
        const err = new HttpErrorResponse({
          status: 500,
          statusText: 'Internal Server Error',
          url: req.url,
          error: { title: 'Unknown synthetic server failure' },
        });
        return throwError(() => err);
      }

      if (!isUpdateZoneRequest(req.body)) {
        const err = createProblemResponse(
          req,
          400,
          'Bad Request',
          'Common.InvalidPayload',
          'Invalid Request',
          'Malformed UpdateZoneRequest body.',
          'TRC-PREVIEW-400',
        );
        return throwError(() => err);
      }

      const updated = updateZoneFixture(orchardId, zoneId, req.body);

      if (scenario === 'PENDING_SAVE') {
        return timer(4000).pipe(
          map(() => new HttpResponse<unknown>({ status: 200, body: updated })),
        );
      }

      return of(new HttpResponse({ status: 200, body: updated }));
    }

    if (method === 'DELETE') {
      if (scenario === 'ERROR_409') {
        const err = createProblemResponse(
          req,
          409,
          'Conflict',
          'Common.ConcurrencyConflict',
          'Concurrency Conflict',
          'The zone was updated concurrently.',
          'TRC-PREVIEW-409',
        );
        return throwError(() => err);
      }

      if (scenario === 'ERROR_500_UNKNOWN') {
        const err = new HttpErrorResponse({
          status: 500,
          statusText: 'Internal Server Error',
          url: req.url,
          error: { title: 'Unknown synthetic server failure' },
        });
        return throwError(() => err);
      }

      deleteZoneFixture(orchardId, zoneId);

      if (scenario === 'PENDING_SAVE') {
        return timer(4000).pipe(
          switchMap(() => of(new HttpResponse<unknown>({ status: 200, body: null }))),
        );
      }

      // Pinned OpenAPI schema defines HTTP 200 with empty body for zone deletion
      return of(new HttpResponse({ status: 200, body: null }));
    }
  }

  // 9. FAIL-CLOSED: Any unknown endpoint, invalid method, or unmocked path is strictly blocked
  const blockedError = createProblemResponse(
    req,
    404,
    'Not Found',
    'SyntheticPreview.FailClosed',
    'Blocked by synthetic preview fail-closed policy',
    'Synthetic preview disallows unmocked endpoints, external hosts, and pass-through network calls.',
    'TRC-FAILCLOSED',
  );

  return throwError(() => blockedError);
};
