import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Api } from '@api/api';
import { OrchardLayoutVersionDetailResponse as OrchardLayoutVersionDetailDto } from '@api/models/orchard-layout-version-detail-response';
import { OrchardLayoutVersionSummaryResponse as OrchardLayoutVersionSummaryDto } from '@api/models/orchard-layout-version-summary-response';
import { ZoneResponse as ZoneDto } from '@api/models/zone-response';
import { AuthService } from '@core/auth/auth.service';
import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OrchardLayoutVersionService } from '../services/orchard-layout-version.service';
import { OrchardRowService } from '../services/orchard-row.service';
import { ZoneAutoLayoutDialog } from './zone-auto-layout-dialog';

describe('ZoneAutoLayoutDialog', () => {
  let fixture: ComponentFixture<ZoneAutoLayoutDialog>;
  let component: ZoneAutoLayoutDialog;
  let httpMock: HttpTestingController;

  const orchardId = '11111111-1111-1111-1111-111111111111';
  const targetZoneId = '22222222-2222-2222-2222-222222222222';
  const versionId = '33333333-3333-3333-3333-333333333333';
  const sourceZoneId = '44444444-4444-4444-4444-444444444444';

  const mockTargetZone: ZoneDto = {
    id: targetZoneId,
    orchardId,
    zoneName: 'Khu Trống A',
    rowVersion: 'ZV_INIT',
    zonePolygon: {
      type: 'Polygon',
      coordinates: [
        [
          [106.68, 10.77],
          [106.682, 10.77],
          [106.682, 10.772],
          [106.68, 10.772],
          [106.68, 10.77],
        ],
      ],
    },
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ZoneAutoLayoutDialog],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTranslateService(),
        Api,
        OrchardRowService,
        OrchardLayoutVersionService,
        {
          provide: AuthService,
          useValue: {
            sessionState: signal('authenticated'),
            sessionEpoch: signal(1),
            currentRole: signal('OrchardOwner'),
          },
        },
      ],
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(ZoneAutoLayoutDialog);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('orchardId', orchardId);
    fixture.componentRef.setInput('targetZone', mockTargetZone);
    fixture.componentRef.setInput('emptyZones', [mockTargetZone]);
    fixture.detectChanges();
  });

  afterEach(() => {
    try {
      httpMock.verify();
    } finally {
      TestBed.resetTestingModule();
    }
  });

  it('validates parameters, runs non-mutating preview, and applies auto-generated layout', async () => {
    const appliedSpy = vi.fn();
    component.layoutApplied.subscribe(appliedSpy);

    component.visible.set(true);
    fixture.detectChanges();

    component.updateDraft({ directionMode: 'CustomBearing', bearingDegrees: 420 });
    await component.runPreview();
    expect(component.validationMessages()).toContain(
      'Enter a bearing angle from 0 to under 360 degrees.',
    );

    component.updateDraft({ directionMode: 'LongestZoneEdge', rowSpacingMeters: 6 });
    const previewPromise = component.runPreview();
    const previewReq = httpMock.expectOne(
      (r) =>
        r.method === 'POST' &&
        r.url.endsWith(
          `/api/orchards/${orchardId}/zones/${targetZoneId}/rows/auto-generate/preview`,
        ),
    );
    previewReq.flush({
      effectiveBearingDegrees: 90,
      rows: [],
      totalRowCount: 4,
      totalPositionCount: 32,
      zoneRowVersion: 'ZV_PREVIEW',
    });
    await previewPromise;

    expect(component.previewResult()?.totalRowCount).toBe(4);
    expect(component.previewResult()?.totalPositionCount).toBe(32);

    const applyPromise = component.applyAutoLayout();
    const applyReq = httpMock.expectOne(
      (r) =>
        r.method === 'POST' &&
        r.url.endsWith(`/api/orchards/${orchardId}/zones/${targetZoneId}/rows/auto-generate`),
    );
    expect(applyReq.request.body.zoneRowVersion).toBe('ZV_PREVIEW');
    applyReq.flush({
      zoneId: targetZoneId,
      zoneRowVersion: 'ZV_APPLIED',
      totalRowCount: 4,
      totalPositionCount: 32,
      rows: [],
    });
    await applyPromise;

    expect(appliedSpy).toHaveBeenCalledWith({
      zoneId: targetZoneId,
      response: expect.objectContaining({
        zoneId: targetZoneId,
        totalRowCount: 4,
        totalPositionCount: 32,
      }),
    });
    expect(component.visible()).toBe(false);
  });

  it('loads versions and copies zone layout from saved version in copy mode', async () => {
    const appliedSpy = vi.fn();
    component.layoutApplied.subscribe(appliedSpy);

    component.visible.set(true);
    fixture.detectChanges();

    component.switchMode('copy');
    const versionsReq = httpMock.expectOne(
      (r) => r.method === 'GET' && r.url.endsWith(`/api/orchards/${orchardId}/versions`),
    );
    const versionSummary: OrchardLayoutVersionSummaryDto = {
      id: versionId,
      orchardId,
      versionNumber: 2,
      versionName: 'Bố trí vụ 2025',
      sourceType: 'Manual',
      cropSeasonId: null,
      cropSeasonName: null,
      notes: null,
      zoneCount: 1,
      rowCount: 3,
      positionCount: 24,
      activePlantCount: 20,
      capturedAt: '2025-12-01T00:00:00Z',
    };
    versionsReq.flush({
      items: [versionSummary],
      metadata: {
        pageNumber: 1,
        pageSize: 50,
        totalCount: 1,
        totalPages: 1,
        hasPreviousPage: false,
        hasNextPage: false,
      },
    });
    await Promise.resolve();
    await Promise.resolve();

    const detailReq = httpMock.expectOne(
      (r) =>
        r.method === 'GET' && r.url.endsWith(`/api/orchards/${orchardId}/versions/${versionId}`),
    );
    const detailMock: OrchardLayoutVersionDetailDto = {
      ...versionSummary,
      boundary: null,
      boundaryAreaSquareMeters: 4000,
      zones: [
        {
          originalZoneId: sourceZoneId,
          zoneName: 'Khu Mẫu 2025',
          areaSquareMeters: 1500,
          zonePolygon: {
            type: 'Polygon',
            coordinates: [
              [
                [106.68, 10.77],
                [106.681, 10.77],
                [106.681, 10.771],
                [106.68, 10.771],
                [106.68, 10.77],
              ],
            ],
          },
          rowCount: 3,
          positionCount: 24,
          activePlantCount: 20,
          rows: [],
          seasonSummaries: [],
        },
      ],
    };
    detailReq.flush(detailMock);
    await Promise.resolve();
    await Promise.resolve();

    expect(component.selectedSourceZoneId()).toBe(sourceZoneId);

    const copyPromise = component.applyCopyLayout();
    const copyReq = httpMock.expectOne(
      (r) =>
        r.method === 'POST' &&
        r.url.endsWith(`/api/orchards/${orchardId}/zones/${targetZoneId}/rows/copy-from-version`),
    );
    expect(copyReq.request.body).toEqual({
      versionId,
      sourceZoneId,
      includePositions: true,
      zoneRowVersion: 'ZV_INIT',
    });
    copyReq.flush({
      zoneId: targetZoneId,
      zoneRowVersion: 'ZV_COPIED',
      totalRowCount: 3,
      totalPositionCount: 24,
      rows: [],
    });
    await copyPromise;

    expect(appliedSpy).toHaveBeenCalledWith({
      zoneId: targetZoneId,
      response: expect.objectContaining({ totalRowCount: 3 }),
    });
    expect(component.visible()).toBe(false);
  });

  it('excludes a non-empty targetZone absent from emptyZones and falls back cleanly', () => {
    const emptyZoneTwo: ZoneDto = {
      ...mockTargetZone,
      id: '55555555-5555-5555-5555-555555555555',
      zoneName: 'Khu Trống B',
    };

    fixture.componentRef.setInput('targetZone', mockTargetZone);
    fixture.componentRef.setInput('emptyZones', [emptyZoneTwo]);
    fixture.detectChanges();

    component.visible.set(true);
    fixture.detectChanges();

    expect(component.availableTargetZones().map((z) => z.id)).toEqual([emptyZoneTwo.id]);
    expect(component.selectedTargetZoneId()).toBe(emptyZoneTwo.id);

    component.visible.set(false);
    fixture.detectChanges();
    fixture.componentRef.setInput('emptyZones', []);
    fixture.detectChanges();

    component.visible.set(true);
    fixture.detectChanges();

    expect(component.availableTargetZones()).toEqual([]);
    expect(component.selectedTargetZoneId()).toBeNull();
  });

  it('suppresses traceId for mapped business/validation errors while preserving it for unmapped 500 errors', async () => {
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation(
      'vi',
      {
        'This zone already contains planting rows. Clear or use a zone without existing rows.':
          'Phân vùng này đã có sẵn luống cây. Vui lòng xóa luống cũ hoặc chọn phân vùng trống khác.',
        ' (Trace ID: {{traceId}})': ' (Mã vết: {{traceId}})',
      },
      true,
    );
    translate.use('vi');

    component.visible.set(true);
    fixture.detectChanges();

    // 1. Mapped business conflict: Zone.AlreadyHasPlantingRows (409)
    const conflictPromise = component.runPreview();
    const conflictReq = httpMock.expectOne(
      (r) =>
        r.method === 'POST' &&
        r.url.endsWith(
          `/api/orchards/${orchardId}/zones/${targetZoneId}/rows/auto-generate/preview`,
        ),
    );
    conflictReq.flush(
      {
        status: 409,
        errorCode: 'Zone.AlreadyHasPlantingRows',
        detail: 'Cannot generate or copy planting rows into a zone that already has planting rows.',
        traceId: '55df54fb6820e9d9406437bff86a1f96',
      },
      { status: 409, statusText: 'Conflict' },
    );
    await conflictPromise;
    fixture.detectChanges();

    expect(component.errorKey()).toBe(
      'This zone already contains planting rows. Clear or use a zone without existing rows.',
    );
    expect(component.traceId()).toBeNull();
    const conflictBanner = document.body.querySelector('[data-testid="zone-auto-layout-error"]');
    expect(conflictBanner).not.toBeNull();
    expect(conflictBanner?.textContent).toContain('Phân vùng này đã có sẵn luống cây.');
    expect(conflictBanner?.textContent).not.toContain('Mã vết');
    expect(conflictBanner?.textContent).not.toContain('55df54fb6820e9d9406437bff86a1f96');

    // 2. Mapped validation error (400)
    const valPromise = component.runPreview();
    const valReq = httpMock.expectOne(
      (r) =>
        r.method === 'POST' &&
        r.url.endsWith(
          `/api/orchards/${orchardId}/zones/${targetZoneId}/rows/auto-generate/preview`,
        ),
    );
    valReq.flush(
      {
        status: 400,
        traceId: 'val-trace-123',
        validationErrors: [
          {
            field: 'rowCount',
            code: 'PlantingRow.RowCount.OutOfRange',
            message: 'Row count must be between 1 and 500.',
          },
        ],
      },
      { status: 400, statusText: 'Bad Request' },
    );
    await valPromise;
    fixture.detectChanges();

    expect(component.errorKey()).toBe('Row count must be between 1 and 500.');
    expect(component.traceId()).toBeNull();
    const valBanner = document.body.querySelector('[data-testid="zone-auto-layout-error"]');
    expect(valBanner).not.toBeNull();
    expect(valBanner?.textContent).not.toContain('Mã vết');
    expect(valBanner?.textContent).not.toContain('val-trace-123');

    // 3. Unmapped 500 server error keeps traceId
    const serverPromise = component.runPreview();
    const serverReq = httpMock.expectOne(
      (r) =>
        r.method === 'POST' &&
        r.url.endsWith(
          `/api/orchards/${orchardId}/zones/${targetZoneId}/rows/auto-generate/preview`,
        ),
    );
    serverReq.flush(
      {
        status: 500,
        detail: 'Unexpected server failure',
        traceId: 'srv-trace-999',
      },
      { status: 500, statusText: 'Internal Server Error' },
    );
    await serverPromise;
    fixture.detectChanges();

    expect(component.errorKey()).toBe('Failed to preview zone auto-layout.');
    expect(component.traceId()).toBe('srv-trace-999');
    const serverBanner = document.body.querySelector('[data-testid="zone-auto-layout-error"]');
    expect(serverBanner).not.toBeNull();
    expect(serverBanner?.outerHTML).not.toContain('srv-trace-999');
    expect(serverBanner?.outerHTML).not.toContain('Unexpected server failure');

    component.visible.set(false);
    fixture.detectChanges();
  });

  it('reveals only the active direction and density branches while keeping boundary margin independent', async () => {
    component.visible.set(true);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(
      document.body.querySelector('#auto-layout-direction-fields')?.hasAttribute('inert'),
    ).toBe(true);
    component.updateDraft({
      directionMode: 'CustomBearing',
      bearingDegrees: 361,
      rowSizingMode: 'ByCount',
      positionSizingMode: 'ByCountPerRow',
    });
    await fixture.whenStable();
    expect(
      document.body.querySelector('#auto-layout-direction-fields')?.hasAttribute('inert'),
    ).toBe(false);
    expect(
      document.body.querySelector('#auto-layout-direction-first-fields')?.hasAttribute('inert'),
    ).toBe(true);
    expect(
      document.body.querySelector('#auto-layout-direction-second-fields')?.hasAttribute('inert'),
    ).toBe(false);
    expect(
      document.body.querySelector('#auto-layout-row-density-first-fields')?.hasAttribute('inert'),
    ).toBe(true);
    expect(
      document.body
        .querySelector('#auto-layout-position-density-first-fields')
        ?.hasAttribute('inert'),
    ).toBe(true);
    await component.runPreview();
    expect(component.validationMessages()).toContain(
      'Enter a bearing angle from 0 to under 360 degrees.',
    );
    httpMock.expectNone((r) => r.method === 'POST');
    component.updateDraft({ directionMode: 'LongestZoneEdge' });
    await fixture.whenStable();
    expect(component.validationMessages()).toEqual([]);
    expect(
      document.body.querySelector('#auto-layout-direction-fields')?.hasAttribute('inert'),
    ).toBe(true);
    const margin = document.body.querySelector<HTMLInputElement>('#auto-layout-margin');
    expect(margin?.disabled).toBe(false);
  });

  it('clears the source branch and rejects a late version error after its parent is cleared', async () => {
    const service = TestBed.inject(OrchardLayoutVersionService);
    let rejectDetail: (reason: unknown) => void = () => undefined;
    vi.spyOn(service, 'getVersionById').mockReturnValueOnce(
      new Promise<OrchardLayoutVersionDetailDto>((_, reject) => {
        rejectDetail = reject;
      }),
    );
    component.visible.set(true);
    fixture.detectChanges();
    component.switchMode('copy');
    httpMock
      .expectOne((r) => r.url.endsWith('/versions'))
      .flush({
        items: [],
        metadata: {
          pageNumber: 1,
          pageSize: 50,
          totalCount: 0,
          totalPages: 0,
          hasPreviousPage: false,
          hasNextPage: false,
        },
      });
    await fixture.whenStable();
    expect(
      document.body.querySelector('#auto-layout-copy-zone-fields')?.hasAttribute('inert'),
    ).toBe(true);
    component.onVersionSelectionChange(versionId);
    await fixture.whenStable();
    expect(component.versionDetailLoading()).toBe(true);
    expect(
      document.body.querySelector('#auto-layout-copy-zone-fields')?.hasAttribute('inert'),
    ).toBe(false);
    component.onVersionSelectionChange(null);
    rejectDetail(new Error('Stale fixture error'));
    await fixture.whenStable();
    expect(component.selectedVersionId()).toBeNull();
    expect(component.selectedSourceZoneId()).toBeNull();
    expect(component.versionDetail()).toBeNull();
    expect(component.versionDetailLoading()).toBe(false);
    expect(component.errorKey()).toBeNull();
    expect(
      document.body.querySelector('#auto-layout-copy-zone-fields')?.hasAttribute('inert'),
    ).toBe(true);
    await component.applyCopyLayout();
    httpMock.expectNone((r) => r.method === 'POST');
  });
});
