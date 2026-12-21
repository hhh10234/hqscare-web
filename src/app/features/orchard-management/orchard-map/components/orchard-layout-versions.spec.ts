import { LanguageService } from '@core/i18n/language.service';
import { MessageService } from 'primeng/api';
import { of } from 'rxjs';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Api } from '@api/api';
import { OrchardLayoutVersionDetailResponse as OrchardLayoutVersionDetailDto } from '@api/models/orchard-layout-version-detail-response';
import { OrchardLayoutVersionSummaryResponse as OrchardLayoutVersionSummaryDto } from '@api/models/orchard-layout-version-summary-response';
import { provideTranslateService } from '@ngx-translate/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OrchardLayoutVersionService } from '../services/orchard-layout-version.service';
import { OrchardLayoutVersionsComponent } from './orchard-layout-versions';

describe('OrchardLayoutVersionsComponent', () => {
  let fixture: ComponentFixture<OrchardLayoutVersionsComponent>;
  let component: OrchardLayoutVersionsComponent;
  let httpMock: HttpTestingController;

  const orchardId = '11111111-1111-1111-1111-111111111111';
  const v1Id = '22222222-2222-2222-2222-222222222222';
  const v2Id = '33333333-3333-3333-3333-333333333333';
  const seasonId = '44444444-4444-4444-4444-444444444444';
  const zoneId = '55555555-5555-5555-5555-555555555555';
  const rowId = '66666666-6666-6666-6666-666666666666';
  const posId = '77777777-7777-7777-7777-777777777777';
  const plantId = '88888888-8888-8888-8888-888888888888';

  const manualVersion: OrchardLayoutVersionSummaryDto = {
    id: v1Id,
    orchardId,
    versionNumber: 2,
    versionName: 'Vụ Đông Xuân 2026',
    sourceType: 'Manual',
    cropSeasonId: seasonId,
    cropSeasonName: 'Đông Xuân 2026',
    notes: 'Mùa đầu',
    zoneCount: 1,
    rowCount: 1,
    positionCount: 1,
    activePlantCount: 1,
    capturedAt: '2026-01-15T00:00:00Z',
  };

  const systemVersion: OrchardLayoutVersionSummaryDto = {
    ...manualVersion,
    id: v2Id,
    versionNumber: 1,
    versionName: 'Pre-relocate backup',
    sourceType: 'AutoBeforeRelocate',
    cropSeasonId: null,
    cropSeasonName: null,
  };

  const detailV1: OrchardLayoutVersionDetailDto = {
    ...manualVersion,
    boundary: null,
    boundaryAreaSquareMeters: 3000,
    zones: [
      {
        originalZoneId: zoneId,
        zoneName: 'Khu A',
        areaSquareMeters: 1200,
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
        rowCount: 1,
        positionCount: 1,
        activePlantCount: 1,
        seasonSummaries: [],
        rows: [
          {
            originalRowId: rowId,
            rowName: 'Hàng 1',
            lengthMeters: 50,
            positionCount: 1,
            activePlantCount: 1,
            rowLineGeometry: {
              type: 'LineString',
              coordinates: [
                [106.6801, 10.7701],
                [106.6809, 10.7701],
              ],
            },
            positions: [
              {
                originalPositionId: posId,
                positionCode: 1,
                coordinates: { longitude: 106.6805, latitude: 10.7701 },
                historicalPlantCount: 2,
                plantAtCapture: {
                  plantId,
                  varietyId: 'v-1',
                  varietyName: 'Sầu riêng Ri6',
                  lifecycleStatus: 'Removed',
                  plantingDate: '2024-02-01',
                  statusEffectiveDate: '2025-11-10',
                  statusReason: 'Nhổ bỏ cây yếu',
                  notes: null,
                },
              },
            ],
          },
        ],
      },
    ],
  };

  async function openAndFlushInitialLoad(): Promise<void> {
    component.visible.set(true);
    fixture.detectChanges();

    const seasonsReq = httpMock.expectOne(
      (r) => r.method === 'GET' && r.url.endsWith('/api/crop-seasons'),
    );
    seasonsReq.flush({
      items: [{ id: seasonId, seasonName: 'Đông Xuân 2026', zoneName: 'Khu A' }],
      metadata: {
        pageNumber: 1,
        pageSize: 100,
        totalCount: 1,
        totalPages: 1,
        hasPreviousPage: false,
        hasNextPage: false,
      },
    });

    const versionsReq = httpMock.expectOne(
      (r) => r.method === 'GET' && r.url.endsWith(`/api/orchards/${orchardId}/versions`),
    );
    versionsReq.flush({
      items: [manualVersion, systemVersion],
      metadata: {
        pageNumber: 1,
        pageSize: 8,
        totalCount: 2,
        totalPages: 1,
        hasPreviousPage: false,
        hasNextPage: false,
      },
    });

    await Promise.resolve();
    await Promise.resolve();

    const detailReq = httpMock.expectOne(
      (r) => r.method === 'GET' && r.url.endsWith(`/api/orchards/${orchardId}/versions/${v1Id}`),
    );
    detailReq.flush(detailV1);
    await Promise.resolve();
    fixture.detectChanges();
  }

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [OrchardLayoutVersionsComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        provideTranslateService(),
        MessageService,
        {
          provide: LanguageService,
          useValue: {
            waitForSettlement: () => of({ status: 'target-success', lang: 'en', requestId: 1 }),
          },
        },
        Api,
        OrchardLayoutVersionService,
      ],
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(OrchardLayoutVersionsComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('orchardId', orchardId);
    fixture.componentRef.setInput('isOwner', true);
    fixture.componentRef.setInput('hasEmptyLiveZones', true);
    fixture.detectChanges();
  });

  afterEach(() => {
    try {
      httpMock.verify();
    } finally {
      TestBed.resetTestingModule();
    }
  });

  it('retries the failed layout page with both filters and keeps the previous list while offline', async () => {
    await openAndFlushInitialLoad();
    const root = document.body;
    expect(root.querySelector('[data-testid="version-open-create-btn"]')).not.toBeNull();
    expect(root.querySelector('[data-testid="version-refresh-btn"]')).toBeNull();
    expect(
      root.querySelector(
        'button .pi-refresh, button.pi-refresh, [aria-label*="Refresh" i], [title*="Refresh" i], [aria-label="Reload record"], [title="Reload record"]',
      ),
    ).toBeNull();
    expect(
      Array.from(root.querySelectorAll('button'), (button) => button.textContent?.trim()),
    ).not.toContainEqual(expect.stringMatching(/^(?:Refresh|Reload record|Retry)$/i));
    component.sourceFilter.set('Manual');
    component.cropSeasonFilterId.set(seasonId);
    const request = component.loadVersions(2);
    const first = httpMock.expectOne((r) => r.method === 'GET' && r.url.endsWith('/versions'));
    first.flush({ traceId: 'version-trace' }, { status: 503, statusText: 'Unavailable' });
    await request;
    await fixture.whenStable();
    expect(component.pageNumber()).toBe(1);
    expect(component.versions()).toHaveLength(2);
    const retry = Array.from(root.querySelectorAll('button')).find(
      (button) => button.textContent?.trim() === 'Retry',
    );
    expect(retry).toBeDefined();
    retry?.click();
    const next = httpMock.expectOne((r) => r.method === 'GET' && r.url.endsWith('/versions'));
    expect(next.request.urlWithParams).toBe(first.request.urlWithParams);
    expect(next.request.params.get('pageNumber')).toBe('2');
    expect(next.request.params.get('sourceType')).toBe('Manual');
    expect(next.request.params.get('cropSeasonId')).toBe(seasonId);
    next.flush({
      items: [],
      metadata: {
        pageNumber: 2,
        pageSize: 8,
        totalCount: 0,
        totalPages: 0,
        hasPreviousPage: true,
        hasNextPage: false,
      },
    });
    await vi.waitFor(() => expect(component.pageNumber()).toBe(2));
    await fixture.whenStable();
    expect(component.listError()).toBeNull();
    expect(root.textContent).toContain('No saved layout versions match the selected filters.');
    expect(
      Array.from(root.querySelectorAll('button')).find(
        (button) => button.textContent?.trim() === 'Retry',
      ),
    ).toBeUndefined();
  });

  it('loads versions, inspects zone/row/position plantAtCapture, and emits copy and history events', async () => {
    const copySpy = vi.fn();
    const historySpy = vi.fn();
    component.copyZoneLayout.subscribe(copySpy);
    component.viewLivePositionHistory.subscribe(historySpy);

    await openAndFlushInitialLoad();

    expect(component.selectedZoneId()).toBe(zoneId);
    expect(component.selectedRowId()).toBe(rowId);

    component.selectPosition(zoneId, rowId, posId);
    fixture.detectChanges();

    expect(component.selectedPosition()?.plantAtCapture?.varietyName).toBe('Sầu riêng Ri6');
    expect(component.selectedPositionTheme().statusLabelKey).toBe('Removed');

    const firstZone = detailV1.zones[0];
    const firstPos = firstZone?.rows[0]?.positions[0];
    expect(firstZone).toBeDefined();
    expect(firstPos).toBeDefined();
    if (firstZone && firstPos) {
      component.onCopyZoneLayoutClick(firstZone);
      expect(copySpy).toHaveBeenCalledWith({
        versionId: v1Id,
        versionName: 'Vụ Đông Xuân 2026',
        sourceZoneId: zoneId,
        sourceZoneName: 'Khu A',
      });

      component.onViewPositionHistoryClick(firstPos);
      expect(historySpy).toHaveBeenCalledWith(posId);
    }
  });

  it('shows a version creation failure once while keeping the pending version draft', async () => {
    await openAndFlushInitialLoad();
    const add = vi.spyOn(fixture.debugElement.injector.get(MessageService), 'add');
    component.openCreateForm();
    component.createVersionName.set('Draft layout');
    component.createNotes.set('Pending notes');
    const creation = component.submitCreateVersion();
    httpMock
      .expectOne((r) => r.method === 'POST' && r.url.endsWith('/versions'))
      .flush(
        { traceId: 'fixture-layout', detail: 'Untrusted backend detail' },
        { status: 409, statusText: 'Conflict' },
      );
    await creation;
    fixture.detectChanges();

    expect(component.isCreateFormOpen()).toBe(true);
    expect(component.createVersionName()).toBe('Draft layout');
    expect(component.createNotes()).toBe('Pending notes');
    expect(
      document.body.querySelector('[data-testid="version-create-form"]')?.textContent,
    ).not.toContain('fixture-layout');
    expect(add).toHaveBeenCalledExactlyOnceWith({
      severity: 'error',
      summary: 'Failed to save layout version.',
    });
  });

  it('supports manual version creation, metadata update, and guards system version deletion', async () => {
    await openAndFlushInitialLoad();

    // Create manual snapshot via dedicated modal dialog
    component.openCreateForm();
    fixture.detectChanges();
    expect(document.body.querySelector('[data-testid="version-create-dialog"]')).not.toBeNull();
    expect(document.body.querySelector('[data-testid="version-create-form"]')).not.toBeNull();
    const seasonLabel = document.getElementById('version-create-season-label')?.textContent?.trim();
    expect(seasonLabel).toBe('Linked Crop Season');
    expect(seasonLabel).not.toContain('(optional)');
    const createNameInput = document.body.querySelector<HTMLInputElement>(
      '[data-testid="version-create-name-input"]',
    );
    createNameInput?.dispatchEvent(new Event('blur'));
    fixture.detectChanges();
    const createNameErr = document.body.querySelector(
      'p-message[data-testid="version-create-name-error"]',
    );
    expect(createNameErr).not.toBeNull();
    component.onCreateDialogVisibleChange(false);
    fixture.detectChanges();
    expect(component.isCreateFormOpen()).toBe(false);
    expect(document.body.querySelector('[data-testid="version-create-form"]')).toBeNull();

    component.openCreateForm();
    fixture.detectChanges();
    component.createVersionName.set('Bản chụp mới');
    component.createCropSeasonId.set(seasonId);
    component.createNotes.set('Chuẩn bị mùa sau');

    const createPromise = component.submitCreateVersion();
    const postReq = httpMock.expectOne(
      (r) => r.method === 'POST' && r.url.endsWith(`/api/orchards/${orchardId}/versions`),
    );
    expect(postReq.request.body).toEqual({
      versionName: 'Bản chụp mới',
      cropSeasonId: seasonId,
      notes: 'Chuẩn bị mùa sau',
    });
    postReq.flush({
      ...manualVersion,
      id: '99999999-9999-9999-9999-999999999999',
      versionName: 'Bản chụp mới',
    });

    await Promise.resolve();
    await Promise.resolve();

    const refreshListReq = httpMock.expectOne(
      (r) => r.method === 'GET' && r.url.endsWith(`/api/orchards/${orchardId}/versions`),
    );
    refreshListReq.flush({
      items: [manualVersion, systemVersion],
      metadata: {
        pageNumber: 1,
        pageSize: 8,
        totalCount: 2,
        totalPages: 1,
        hasPreviousPage: false,
        hasNextPage: false,
      },
    });
    await Promise.resolve();
    await Promise.resolve();
    const reloadDetailReq = httpMock.expectOne(
      (r) => r.method === 'GET' && r.url.endsWith(`/api/orchards/${orchardId}/versions/${v1Id}`),
    );
    reloadDetailReq.flush(detailV1);
    await createPromise;
    fixture.detectChanges();
    expect(document.body.querySelector('[data-testid="version-create-form"]')).toBeNull();

    // Update version metadata
    component.startEditVersion(manualVersion);
    fixture.detectChanges();
    const editLabels = Array.from(
      document.body.querySelectorAll('[data-testid="version-edit-form"] label'),
    ).map((el) => el.getAttribute('for'));
    expect(editLabels).toEqual([`version-edit-name-${v1Id}`, `version-edit-notes-${v1Id}`]);
    expect(document.getElementById(`version-edit-name-${v1Id}`)).not.toBeNull();
    expect(document.getElementById(`version-edit-notes-${v1Id}`)).not.toBeNull();

    component.editVersionName.set('Tên mới');
    const editPromise = component.submitEditVersion();
    const patchReq = httpMock.expectOne(
      (r) => r.method === 'PATCH' && r.url.endsWith(`/api/orchards/${orchardId}/versions/${v1Id}`),
    );
    patchReq.flush({ ...manualVersion, versionName: 'Tên mới' });
    await editPromise;
    expect(component.versions().find((v) => v.id === v1Id)?.versionName).toBe('Tên mới');

    // System version cannot be deleted
    component.requestDeleteVersion(systemVersion);
    expect(component.pendingDeleteVersion()).toBeNull();
    fixture.detectChanges();
    expect(document.body.querySelector('[data-testid="version-delete-confirm"]')).toBeNull();

    // Manual version delete opens centered modal confirmation dialog and cancels cleanly
    component.requestDeleteVersion(manualVersion);
    expect(component.pendingDeleteVersion()?.id).toBe(v1Id);
    fixture.detectChanges();
    expect(document.body.querySelector('[data-testid="version-delete-dialog"]')).not.toBeNull();
    expect(document.body.querySelector('[data-testid="version-delete-confirm"]')).not.toBeNull();
    expect(document.body.querySelector('[data-testid="version-delete-cancel-btn"]')).not.toBeNull();
    component.cancelDeleteVersion();
    expect(component.pendingDeleteVersion()).toBeNull();
    fixture.detectChanges();
    expect(document.body.querySelector('[data-testid="version-delete-confirm"]')).toBeNull();

    // Manual version delete succeeds when confirmed
    component.requestDeleteVersion(manualVersion);
    fixture.detectChanges();
    const deletePromise = component.confirmDeleteVersion();
    const delReq = httpMock.expectOne(
      (r) => r.method === 'DELETE' && r.url.endsWith(`/api/orchards/${orchardId}/versions/${v1Id}`),
    );
    delReq.flush(null);
    await Promise.resolve();
    await Promise.resolve();

    const postDelListReq = httpMock.expectOne(
      (r) => r.method === 'GET' && r.url.endsWith(`/api/orchards/${orchardId}/versions`),
    );
    postDelListReq.flush({
      items: [systemVersion],
      metadata: {
        pageNumber: 1,
        pageSize: 8,
        totalCount: 1,
        totalPages: 1,
        hasPreviousPage: false,
        hasNextPage: false,
      },
    });
    await Promise.resolve();
    await Promise.resolve();
    const postDelDetailReq = httpMock.expectOne(
      (r) => r.method === 'GET' && r.url.endsWith(`/api/orchards/${orchardId}/versions/${v2Id}`),
    );
    postDelDetailReq.flush({ ...detailV1, id: v2Id, sourceType: 'AutoBeforeRelocate' });
    await deletePromise;

    expect(component.versions()).toHaveLength(1);
    expect(component.versions()[0]?.id).toBe(v2Id);
  });
});
