import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, ParamMap, provideRouter } from '@angular/router';
import { FindingDetailResponse as FindingDetailDto } from '@api/models/finding-detail-response';
import { FindingObservationResponse as FindingObservationDto } from '@api/models/finding-observation-response';
import { API_ERROR_CODES } from '@core/http/api-error-codes';
import { AppMissingTranslationHandler } from '@core/i18n/app-missing-translation.handler';
import { MissingTranslationHandler, provideTranslateService } from '@ngx-translate/core';
import { MessageService } from 'primeng/api';
import { BehaviorSubject } from 'rxjs';
import {
  InspectionFindingOrchardState,
  InspectionFindingResult,
} from '@app/features/orchard-management/models/inspection-finding.model';
import {
  InventoryItemLookupOption,
  LookupCollectionState,
} from '@core/variety-lifecycles/models/variety-lifecycle.model';
import { FindingService } from '../services/finding.service';
import { FindingDetail } from './finding-detail';

describe('FindingDetail', () => {
  const findingId = '11111111-1111-4111-8111-111111111111';
  const inspectionId = '22222222-2222-4222-8222-222222222222';
  const itemId = '33333333-3333-4333-8333-333333333333';

  const orchardId = '44444444-4444-4444-8444-444444444444';

  let fixture: ComponentFixture<FindingDetail>;
  let paramMapSubject: BehaviorSubject<ParamMap>;
  let getByIdSpy: ReturnType<typeof vi.fn>;
  let addObservationSpy: ReturnType<typeof vi.fn>;
  let resolveSpy: ReturnType<typeof vi.fn>;

  function makeDetail(overrides: Partial<FindingDetailDto> = {}): FindingDetailDto {
    return {
      id: findingId,
      memberOrchardId: orchardId,
      recordedDate: '2026-11-25',
      resolvedDate: null,
      affectedScope: 'Zone',
      ancestorZoneName: 'Zone Alpha',
      inspectionResultId: inspectionId,
      description: 'Severe yellowing across east block',
      notes: 'Monitor moisture closely',
      status: 'OpenMonitoring',
      rowVersion: 'rv-1',
      photos: [],
      observations: [
        {
          id: 'obs-1',
          observationDate: '2026-11-26',
          observation: 'Spreading slowly',
        },
      ],
      isObservationListTruncated: true,
      totalObservationCount: 12,
      linkedCorrectiveTasks: [],
      isCorrectiveTaskListTruncated: true,
      totalCorrectiveTaskCount: 8,
      ...overrides,
    };
  }

  async function mountDetail(dto: FindingDetailDto = makeDetail()): Promise<void> {
    paramMapSubject = new BehaviorSubject<ParamMap>(convertToParamMap({ id: findingId }));
    const orchardState = signal<InspectionFindingOrchardState>('ready');
    const saving = signal(false);
    const inventoryItems = signal<LookupCollectionState<InventoryItemLookupOption>>({
      options: [
        {
          id: itemId,
          name: 'Copper Hydroxide',
          stockUnitName: 'kg',
          label: 'Copper Hydroxide (kg)',
          retired: false,
        },
      ],
      loading: false,
      failed: false,
      truncated: false,
      loaded: true,
    });

    getByIdSpy = vi.fn().mockResolvedValue({
      ok: true,
      value: dto,
    } satisfies InspectionFindingResult<FindingDetailDto>);

    addObservationSpy = vi.fn().mockResolvedValue({
      ok: true,
      value: {
        id: 'obs-2',
        findingId,
        observationDate: '2026-11-27',
        observation: 'Applied initial monitoring tag',
        updatedFindingRowVersion: 'rv-2',
      } satisfies FindingObservationDto,
    });

    resolveSpy = vi.fn().mockResolvedValue({
      ok: true,
      value: makeDetail({
        status: 'Resolved',
        resolvedDate: '2026-11-27',
        rowVersion: 'rv-3',
      }),
    });

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [FindingDetail],
      providers: [
        provideRouter([]),
        MessageService,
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
          provide: FindingService,
          useValue: {
            orchardState,
            orchardId: signal(orchardId),
            ownerEpoch: signal(1),
            saving,
            inventoryItems,
            ensureOrchardReady: vi.fn().mockResolvedValue(orchardId),
            ensureInventoryItems: vi.fn().mockResolvedValue(undefined),
            reloadInventoryItems: vi.fn().mockResolvedValue(undefined),
            getById: getByIdSpy,
            getPhotoBlob: vi.fn().mockResolvedValue({
              ok: true,
              value: new Blob([], { type: 'image/jpeg' }),
            }),
            uploadPhoto: vi.fn(),
            addObservation: addObservationSpy,
            resolve: resolveSpy,
            createCorrectiveTask: vi.fn(),
          },
        },
      ],
    });

    fixture = TestBed.createComponent(FindingDetail);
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
      vi.useRealTimers();
      TestBed.resetTestingModule();
      vi.restoreAllMocks();
    }
  });

  it('displays truncation alerts, adds observation with OCC rowVersion propagation, and blocks future Vietnam UTC+7 dates', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-26T17:30:00.000Z')); // 2026-11-27 VN

    await mountDetail();
    const el = fixture.debugElement.nativeElement;
    if (!(el instanceof HTMLElement)) {
      throw new Error('Expected HTMLElement host');
    }
    const comp = fixture.componentInstance;

    expect(el.textContent).toContain('Showing 1 of 12 observations.');
    expect(el.textContent).toContain('Showing 0 of 8 corrective care tasks');
    expect(
      Array.from(el.querySelectorAll('button')).some((b) =>
        b.textContent?.includes('View source inspection'),
      ),
    ).toBe(true);

    // Future date blocked client-side
    comp.observationForm.patchValue({
      observationDate: new Date(2026, 10, 28),
      observation: 'Future check',
    });
    await comp.submitObservation();
    expect(addObservationSpy).not.toHaveBeenCalled();
    expect(comp.getObservationErrorKey('observationDate')).toBe(
      'Observation date cannot be in the future.',
    );

    // Valid date sends rowVersion rv-1 and propagates updatedFindingRowVersion rv-2
    getByIdSpy.mockResolvedValueOnce({
      ok: true,
      value: makeDetail({
        rowVersion: 'rv-2',
        observations: [
          { id: 'obs-1', observationDate: '2026-11-26', observation: 'Spreading slowly' },
          { id: 'obs-2', observationDate: '2026-11-27', observation: 'Leaf recovery started' },
        ],
      }),
    });

    comp.observationForm.patchValue({
      observationDate: new Date(2026, 10, 27),
      observation: '  Leaf recovery started  ',
    });
    comp.observationForm.markAsDirty();
    expect(comp.hasUnsavedChanges()).toBe(true);

    await comp.submitObservation();
    for (let i = 0; i < 4; i++) {
      await Promise.resolve();
    }
    fixture.detectChanges();

    expect(addObservationSpy).toHaveBeenCalledWith(
      findingId,
      {
        observationDate: '2026-11-27',
        observation: 'Leaf recovery started',
        rowVersion: 'rv-1',
      },
      expect.any(Function),
    );
    expect(comp.detail()?.rowVersion).toBe('rv-2');
    expect(comp.hasUnsavedChanges()).toBe(false);
  });

  it('resolves finding with resolvedDate + concludingObservation, syncs rowVersion on corrective task, and locks UI on Resolved', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-27T01:00:00.000Z'));

    await mountDetail();
    const comp = fixture.componentInstance;

    comp.onCorrectiveTaskCreated('rv-after-task');
    expect(comp.detail()?.rowVersion).toBe('rv-after-task');

    comp.openResolveDialog();
    fixture.detectChanges();
    comp.resolveForm.patchValue({
      resolvedDate: new Date(2026, 10, 27),
      concludingObservation: '  Fully recovered after spray  ',
    });
    comp.resolveForm.markAsDirty();
    expect(comp.hasUnsavedChanges()).toBe(true);

    await comp.submitResolve();
    fixture.detectChanges();

    expect(resolveSpy).toHaveBeenCalledWith(
      findingId,
      {
        resolvedDate: '2026-11-27',
        concludingObservation: 'Fully recovered after spray',
        rowVersion: 'rv-after-task',
      },
      expect.any(Function),
    );
    expect(comp.detail()?.status).toBe('Resolved');
    expect(comp.canModify()).toBe(false);
    expect(comp.hasUnsavedChanges()).toBe(false);

    // Concurrency conflict handling leaves error banner with traceId
    await mountDetail();
    fixture.componentInstance.openResolveDialog();
    resolveSpy.mockResolvedValueOnce({
      ok: false,
      error: {
        kind: 'conflict',
        messageKey:
          'This record was updated by another session. Reload the latest data before saving.',
        errorCode: API_ERROR_CODES.Common_ConcurrencyConflict,
        traceId: 'cc-trace',
        fieldErrors: {},
        resourceErrors: {},
        unmappedErrors: [],
        uncertain: false,
      },
    });
    fixture.componentInstance.resolveForm.patchValue({
      resolvedDate: new Date(2026, 10, 27),
      concludingObservation: '',
    });
    await fixture.componentInstance.submitResolve();
    expect(fixture.componentInstance.resolveError()?.kind).toBe('conflict');
    expect(fixture.componentInstance.resolveError()?.traceId).toBe('cc-trace');
  });
});
