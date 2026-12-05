import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Api } from '@api/api';
import { OrchardLayoutVersionDetailDto } from '@api/models/orchard-layout-version-detail-dto';
import { OrchardLayoutVersionSummaryDto } from '@api/models/orchard-layout-version-summary-dto';
import { ZoneDto } from '@api/models/zone-dto';
import { AuthService } from '@core/auth/auth.service';
import { provideTranslateService } from '@ngx-translate/core';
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
});
