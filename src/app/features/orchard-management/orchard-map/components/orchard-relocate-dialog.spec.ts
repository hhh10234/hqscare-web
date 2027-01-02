import { LanguageService } from '@core/i18n/language.service';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import { MessageService } from 'primeng/api';
import { of } from 'rxjs';
import { Api } from '@api/api';
import { AuthService } from '@core/auth/auth.service';
import { PolygonCoordinates } from '../models/orchard-geo.model';
import { OrchardBoundaryService } from '../services/orchard-boundary.service';
import { SelectedOrchardContextService as OrchardContextService } from '@core/orchard-context/services/selected-orchard-context.service';
import { OrchardBoundaryCoordinator } from '../orchard-boundary.coordinator';
import { OrchardRelocateDialog } from './orchard-relocate-dialog';

describe('OrchardRelocateDialog', () => {
  let fixture: ComponentFixture<OrchardRelocateDialog>;
  let component: OrchardRelocateDialog;
  let coordinator: OrchardBoundaryCoordinator;
  let httpMock: HttpTestingController;

  const orchardId = '11111111-1111-1111-1111-111111111111';
  const sampleBoundary: PolygonCoordinates = [
    [
      [106.1, 10.1],
      [106.2, 10.1],
      [106.2, 10.2],
      [106.1, 10.2],
      [106.1, 10.1],
    ],
  ];

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [OrchardRelocateDialog],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: LanguageService,
          useValue: {
            waitForSettlement: () => of({ status: 'target-success', lang: 'en', requestId: 1 }),
          },
        },
        provideTranslateService(),
        Api,
        MessageService,
        OrchardBoundaryService,
        OrchardBoundaryCoordinator,
        {
          provide: AuthService,
          useValue: {
            sessionState: signal('authenticated'),
            sessionEpoch: signal(1),
            currentRole: signal('OrchardOwner'),
          },
        },
        {
          provide: OrchardContextService,
          useValue: {
            orchardId: signal<string | null>(orchardId),
          },
        },
      ],
    }).compileComponents();

    coordinator = TestBed.inject(OrchardBoundaryCoordinator);
    httpMock = TestBed.inject(HttpTestingController);

    const setPromise = coordinator.setContext(orchardId);
    httpMock.expectOne(`/api/orchards/${orchardId}/boundary`).flush({
      orchardId,
      boundary: { type: 'Polygon', coordinates: sampleBoundary },
      rowVersion: 'rv-1',
    });
    await setPromise;

    fixture = TestBed.createComponent(OrchardRelocateDialog);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('boundaryCoordinates', sampleBoundary);
    fixture.detectChanges();
  });

  afterEach(() => {
    try {
      httpMock.verify();
    } finally {
      TestBed.resetTestingModule();
    }
  });

  it('initializes center coordinates on open and submits relocate payload cleanly', async () => {
    const relocatedSpy = vi.fn();
    component.relocated.subscribe(relocatedSpy);

    component.visible.set(true);
    fixture.detectChanges();

    expect(component.targetLon()).toBeCloseTo(106.15, 5);
    expect(component.targetLat()).toBeCloseTo(10.15, 5);

    component.onLongitudeChange(106.35);
    component.onLatitudeChange(10.25);
    fixture.detectChanges();

    expect(component.shiftDistanceMeters()).toBeGreaterThan(20000);

    const submitPromise = component.submit();
    const req = httpMock.expectOne(`/api/orchards/${orchardId}/relocate`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({
      targetCenter: { longitude: 106.35, latitude: 10.25 },
      boundaryRowVersion: 'rv-1',
    });

    req.flush({
      orchardId,
      boundary: { type: 'Polygon', coordinates: sampleBoundary },
      boundaryRowVersion: 'rv-2',
      relocatedZoneCount: 2,
      relocatedRowCount: 6,
      relocatedPositionCount: 40,
      capturedPreRelocateVersionId: 'ver-pre-1',
    });
    await submitPromise;
    fixture.detectChanges();

    expect(component.visible()).toBe(false);
    expect(coordinator.rowVersion()).toBe('rv-2');
    expect(relocatedSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        boundaryRowVersion: 'rv-2',
        capturedPreRelocateVersionId: 'ver-pre-1',
      }),
    );
  });

  it('translates an overlap rejection into Vietnamese and preserves the relocation draft', async () => {
    const translate = TestBed.inject(TranslateService);
    const catalog: Record<string, string> = {
      'The orchard boundary overlaps another orchard. Adjust the boundary and save again.':
        'Ranh giới vườn chồng lấn với một vườn khác. Vui lòng điều chỉnh và lưu lại.',
    };
    translate.setTranslation('vi', catalog);
    translate.use('vi');
    const add = vi.spyOn(TestBed.inject(MessageService), 'add');
    const relocated = vi.fn();
    component.relocated.subscribe(relocated);
    const canonicalBefore = structuredClone(coordinator.canonicalCoordinates());
    const draftBefore = structuredClone(coordinator.draftCoordinates());
    component.visible.set(true);
    fixture.detectChanges();
    component.onLongitudeChange(106.35);
    component.onLatitudeChange(10.25);
    fixture.detectChanges();
    const previewBefore = component.previewCoordinates();

    const submitPromise = component.submit();
    httpMock.expectOne(`/api/orchards/${orchardId}/relocate`).flush(
      {
        status: 409,
        errorCode: 'MemberOrchard.BoundaryOverlapsAnotherOrchard',
        detail: 'SERVER_DETAIL_MUST_NOT_BE_DISPLAYED',
      },
      { status: 409, statusText: 'Conflict' },
    );
    await submitPromise;
    fixture.detectChanges();

    expect(add).toHaveBeenCalledExactlyOnceWith({
      severity: 'error',
      summary:
        catalog[
          'The orchard boundary overlaps another orchard. Adjust the boundary and save again.'
        ],
    });
    expect(add.mock.calls[0][0].summary).toBe(
      'Ranh giới vườn chồng lấn với một vườn khác. Vui lòng điều chỉnh và lưu lại.',
    );
    expect(component.visible()).toBe(true);
    expect(component.targetLon()).toBe(106.35);
    expect(component.targetLat()).toBe(10.25);
    expect(component.previewCoordinates()).toEqual(previewBefore);
    expect(coordinator.canonicalCoordinates()).toEqual(canonicalBefore);
    expect(coordinator.draftCoordinates()).toEqual(draftBefore);
    expect(coordinator.rowVersion()).toBe('rv-1');
    expect(relocated).not.toHaveBeenCalled();
    httpMock.expectNone(`/api/orchards/${orchardId}/relocate`);
  });

  it('publishes the safe failure once on the local toast while keeping the draft', async () => {
    const add = vi.spyOn(TestBed.inject(MessageService), 'add');
    component.visible.set(true);
    fixture.detectChanges();

    component.onLongitudeChange(106.35);
    component.onLatitudeChange(10.25);
    fixture.detectChanges();

    const submitPromise = component.submit();
    const req = httpMock.expectOne(`/api/orchards/${orchardId}/relocate`);
    req.flush(
      {
        status: 409,
        errorCode: 'MemberOrchard.BoundaryRequiredForRelocation',
        traceId: 'trace-reloc-409',
      },
      { status: 409, statusText: 'Conflict' },
    );
    await submitPromise;
    fixture.detectChanges();

    expect(component.visible()).toBe(true);
    expect(component.errorKey()).toBeNull();
    expect(component.targetLon()).toBe(106.35);
    expect(add).toHaveBeenCalledExactlyOnceWith({
      severity: 'error',
      summary: 'Configure an orchard boundary first before relocating the orchard.',
    });
  });
});
