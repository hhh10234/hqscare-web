import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, ParamMap, provideRouter } from '@angular/router';
import { InspectionDetailDto } from '@api/models/inspection-detail-dto';
import { AppMissingTranslationHandler } from '@core/i18n/app-missing-translation.handler';
import { MissingTranslationHandler, provideTranslateService } from '@ngx-translate/core';
import { BehaviorSubject } from 'rxjs';
import {
  InspectionFindingOrchardState,
  InspectionFindingResult,
} from '../models/inspection-finding.model';
import { InspectionService } from '../services/inspection.service';
import { InspectionDetail } from './inspection-detail';

describe('InspectionDetail', () => {
  const inspectionId = '11111111-1111-4111-8111-111111111111';
  const rowId = '22222222-2222-4222-8222-222222222222';

  let fixture: ComponentFixture<InspectionDetail>;
  let paramMapSubject: BehaviorSubject<ParamMap>;
  let orchardState: ReturnType<typeof signal<InspectionFindingOrchardState>>;
  let getByIdSpy: ReturnType<typeof vi.fn>;

  async function mountDetail(
    id: string,
    dto: InspectionDetailDto = {
      id: inspectionId,
      inspectionDate: '2026-11-26',
      createdAt: '2026-11-26T04:00:00Z',
      scope: 'Row',
      targetRowId: rowId,
      ancestorZoneName: 'Zone Alpha',
      ancestorRowName: 'Row 1',
      result: 'AbnormalityFound',
      notes: 'Leaf yellowing on 3 trees',
    },
  ): Promise<void> {
    paramMapSubject = new BehaviorSubject<ParamMap>(convertToParamMap({ id }));
    orchardState = signal<InspectionFindingOrchardState>('ready');
    getByIdSpy = vi.fn().mockResolvedValue({
      ok: true,
      value: dto,
    } satisfies InspectionFindingResult<InspectionDetailDto>);

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [InspectionDetail],
      providers: [
        provideRouter([]),
        provideTranslateService({
          fallbackLang: 'en',
          missingTranslationHandler: {
            provide: MissingTranslationHandler,
            useClass: AppMissingTranslationHandler,
          },
        }),
        {
          provide: ActivatedRoute,
          useValue: { paramMap: paramMapSubject.asObservable() },
        },
        {
          provide: InspectionService,
          useValue: {
            orchardState,
            ensureOrchardReady: vi.fn().mockResolvedValue('orchard-1'),
            getById: getByIdSpy,
          },
        },
      ],
    });

    fixture = TestBed.createComponent(InspectionDetail);
    fixture.detectChanges();
    for (let i = 0; i < 6; i++) {
      await Promise.resolve();
    }
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  afterEach(() => {
    try {
      fixture?.destroy();
    } finally {
      TestBed.resetTestingModule();
      vi.restoreAllMocks();
    }
  });

  it('displays inspection details and renders FindingCreate CTA only when AbnormalityFound', async () => {
    await mountDetail(inspectionId);
    const el = fixture.debugElement.nativeElement;
    if (!(el instanceof HTMLElement)) {
      throw new Error('Expected HTMLElement host');
    }

    expect(el.textContent).toContain('26/11/2026');
    expect(el.textContent).toContain('Zone Alpha · Row 1');
    expect(el.textContent).toContain('Leaf yellowing on 3 trees');

    const ctaLink = el.querySelector<HTMLAnchorElement>('a[href*="/orchard/findings/create"]');
    expect(ctaLink).not.toBeNull();
    const href = ctaLink?.getAttribute('href') ?? '';
    expect(href).toContain(`inspectionResultId=${inspectionId}`);
    expect(href).toContain('scope=Row');
    expect(href).toContain(`rowId=${rowId}`);

    // Re-mount with NoAbnormality -> CTA hidden
    await mountDetail(inspectionId, {
      id: inspectionId,
      inspectionDate: '2026-11-26',
      scope: 'Zone',
      ancestorZoneName: 'Zone Alpha',
      result: 'NoAbnormality',
    });
    const hostAfter = fixture.debugElement.nativeElement;
    if (!(hostAfter instanceof HTMLElement)) {
      throw new Error('Expected HTMLElement host');
    }
    expect(hostAfter.querySelector('a[href*="/orchard/findings/create"]')).toBeNull();
  });

  it('renders invalidId state without querying backend for non-UUID route parameter', async () => {
    await mountDetail('not-a-uuid');
    expect(getByIdSpy).not.toHaveBeenCalled();
    expect(fixture.componentInstance.viewState()).toBe('invalidId');
  });
});
