import { LanguageService } from '@core/i18n/language.service';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { MessageService } from 'primeng/api';
import { of } from 'rxjs';
import { Api } from '@api/api';
import { AuthService } from '@core/auth/auth.service';
import { PolygonCoordinates } from '../models/orchard-geo.model';
import { OrchardBoundaryService } from '../services/orchard-boundary.service';
import { OrchardContextService } from '@core/orchard-context/services/orchard-context.service';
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
