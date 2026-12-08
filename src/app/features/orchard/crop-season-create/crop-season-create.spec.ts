import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { VarietyLifecycleDetailDto } from '@api/models/variety-lifecycle-detail-dto';
import { AuthService } from '@core/auth/auth.service';
import { MessageService } from 'primeng/api';
import { provideTranslateService } from '@ngx-translate/core';
import { CropSeasonOrchardState, ZoneLookupOption } from '../models/crop-season.model';
import { LookupCollectionState, VarietyLookupOption } from '../models/variety-lifecycle.model';
import { CropSeasonService } from '../services/crop-season.service';
import { CropSeasonCreate } from './crop-season-create';

const ORCHARD_ID = '11111111-1111-4111-8111-111111111111';
const ZONE_ID = '22222222-2222-4222-8222-222222222222';
const VARIETY_ID = '33333333-3333-4333-8333-333333333333';
const LIFECYCLE_ID = '44444444-4444-4444-8444-444444444444';
const GS_1 = '55555555-5555-4555-8555-555555555555';
const GS_2 = '66666666-6666-4666-8666-666666666666';
const SS_1A = '77777777-7777-4777-8777-777777777777';
const SS_2A = '88888888-8888-4888-8888-888888888888';
const CREATED_SEASON_ID = '99999999-9999-4999-8999-999999999999';

const BASELINE_LIFECYCLE: VarietyLifecycleDetailDto = {
  id: LIFECYCLE_ID,
  varietyId: VARIETY_ID,
  version: 2,
  isCurrent: true,
  status: 'Published',
  stages: [
    {
      id: GS_1,
      stageOrder: 1,
      stageName: 'Flowering',
      seasonalStages: [{ id: SS_1A, stageOrder: 1, stageName: 'Pre-bloom' }],
    },
    {
      id: GS_2,
      stageOrder: 2,
      stageName: 'Fruiting',
      seasonalStages: [{ id: SS_2A, stageOrder: 1, stageName: 'Fruit Set' }],
    },
  ],
};

describe('CropSeasonCreate', () => {
  let fixture: ComponentFixture<CropSeasonCreate>;
  let router: Router;
  let orchardState: ReturnType<typeof signal<CropSeasonOrchardState>>;
  let zones: ReturnType<typeof signal<LookupCollectionState<ZoneLookupOption>>>;
  let varieties: ReturnType<typeof signal<LookupCollectionState<VarietyLookupOption>>>;
  let getCurrentLifecycleByVarietySpy: ReturnType<typeof vi.fn>;
  let createSpy: ReturnType<typeof vi.fn>;
  let messageAddSpy: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    orchardState = signal<CropSeasonOrchardState>('ready');
    zones = signal<LookupCollectionState<ZoneLookupOption>>({
      options: [{ id: ZONE_ID, name: 'Zone Alpha', label: 'Zone Alpha' }],
      loading: false,
      failed: false,
      truncated: false,
      loaded: true,
    });
    varieties = signal<LookupCollectionState<VarietyLookupOption>>({
      options: [
        {
          id: VARIETY_ID,
          name: 'Ri6 Durian',
          fruitTypeName: 'Durian',
          label: 'Ri6 Durian (Durian)',
        },
      ],
      loading: false,
      failed: false,
      truncated: false,
      loaded: true,
    });

    getCurrentLifecycleByVarietySpy = vi.fn();
    createSpy = vi.fn();
    messageAddSpy = vi.fn();

    await TestBed.configureTestingModule({
      imports: [CropSeasonCreate],
      providers: [
        provideRouter([]),
        provideTranslateService(),
        {
          provide: AuthService,
          useValue: {
            sessionEpoch: signal(1),
            sessionState: signal('authenticated'),
            currentRole: signal('OrchardOwner'),
          },
        },
        { provide: MessageService, useValue: { add: messageAddSpy } },
        {
          provide: CropSeasonService,
          useValue: {
            orchardState,
            orchardId: signal(ORCHARD_ID),
            zones,
            varieties,
            ensureOrchardReady: vi.fn().mockResolvedValue(ORCHARD_ID),
            ensureZones: vi.fn().mockResolvedValue(undefined),
            ensureVarieties: vi.fn().mockResolvedValue(undefined),
            reloadZones: vi.fn().mockResolvedValue(undefined),
            reloadVarieties: vi.fn().mockResolvedValue(undefined),
            getCurrentLifecycleByVariety: getCurrentLifecycleByVarietySpy,
            create: createSpy,
          },
        },
      ],
    }).compileComponents();

    router = TestBed.inject(Router);
    fixture = TestBed.createComponent(CropSeasonCreate);
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
  });

  it('shows guidance without a create link when the orchard has no published protocol', async () => {
    await fixture.whenStable();

    getCurrentLifecycleByVarietySpy.mockResolvedValueOnce({
      ok: false,
      error: {
        kind: 'notFound',
        messageKey: 'Variety lifecycle template was not found.',
        fieldErrors: {},
        oneTimeDateErrors: {},
        expectedReviewDateErrors: {},
        unmappedErrors: [],
        uncertain: false,
      },
    });

    const comp = fixture.componentInstance;
    comp['form'].controls.varietyId.setValue(VARIETY_ID);
    comp['onVarietyChanged'](VARIETY_ID);
    await fixture.whenStable();

    expect(fixture.nativeElement.textContent).toContain(
      'This variety does not have an active lifecycle template yet.',
    );
    const link: HTMLAnchorElement | null = fixture.nativeElement.querySelector(
      `a[href*="/orchard/variety-lifecycles/create"]`,
    );
    expect(link).toBeNull();
  });

  it('excludes a draft even when the current endpoint returns it for the selected variety', async () => {
    await fixture.whenStable();
    getCurrentLifecycleByVarietySpy.mockResolvedValueOnce({
      ok: true,
      value: { ...BASELINE_LIFECYCLE, status: 'Draft' },
    });
    const component = fixture.componentInstance;
    component['form'].controls.varietyId.setValue(VARIETY_ID);
    component['onVarietyChanged'](VARIETY_ID);
    await fixture.whenStable();
    expect(component['baselineLifecycleId']()).toBeNull();
    expect(component['growthStageOptions']()).toEqual([]);
  });

  it('cascades growth stage -> seasonal stage options strictly and resets initialSeasonalStageId on growth stage switch', async () => {
    await fixture.whenStable();
    getCurrentLifecycleByVarietySpy.mockResolvedValueOnce({
      ok: true,
      value: BASELINE_LIFECYCLE,
    });

    const comp = fixture.componentInstance;
    comp['form'].controls.varietyId.setValue(VARIETY_ID);
    comp['onVarietyChanged'](VARIETY_ID);
    await fixture.whenStable();

    expect(comp['baselineLifecycleId']()).toBe(LIFECYCLE_ID);
    expect(comp['growthStageOptions']().map((g) => g.id)).toEqual([GS_1, GS_2]);

    comp['form'].controls.currentLifecycleStageId.setValue(GS_1);
    comp['onGrowthStageChanged'](GS_1);
    expect(comp['seasonalStageOptions']().map((s) => s.id)).toEqual([SS_1A]);

    comp['form'].controls.initialSeasonalStageId.setValue(SS_1A);

    comp['form'].controls.currentLifecycleStageId.setValue(GS_2);
    comp['onGrowthStageChanged'](GS_2);
    expect(comp['form'].controls.initialSeasonalStageId.value).toBeNull();
    expect(comp['seasonalStageOptions']().map((s) => s.id)).toEqual([SS_2A]);
    expect(comp['seasonalStageOptions']().some((s) => s.id === SS_1A)).toBe(false);
  });

  it('blocks submit when endDate precedes startDate and submits valid CreateCropSeasonCommand navigating to detail', async () => {
    const navSpy = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    await fixture.whenStable();

    getCurrentLifecycleByVarietySpy.mockResolvedValueOnce({
      ok: true,
      value: BASELINE_LIFECYCLE,
    });

    const comp = fixture.componentInstance;
    comp['form'].controls.varietyId.setValue(VARIETY_ID);
    comp['onVarietyChanged'](VARIETY_ID);
    await fixture.whenStable();

    comp['form'].controls.seasonName.setValue('Winter-Spring 2026');
    comp['form'].controls.zoneId.setValue(ZONE_ID);
    comp['form'].controls.currentLifecycleStageId.setValue(GS_2);
    comp['onGrowthStageChanged'](GS_2);
    comp['form'].controls.initialSeasonalStageId.setValue(SS_2A);
    comp['form'].controls.startDate.setValue(new Date(2026, 10, 15));
    comp['onStartDateChanged']();
    comp['form'].controls.endDate.setValue(new Date(2026, 10, 10));
    comp['form'].markAsDirty();

    await comp['submit']();
    await fixture.whenStable();

    expect(createSpy).not.toHaveBeenCalled();
    expect(fixture.nativeElement.querySelector('#create-endDate-error')).toBeTruthy();

    comp['form'].controls.endDate.setValue(new Date(2026, 11, 20));
    createSpy.mockResolvedValueOnce({
      ok: true,
      value: { id: CREATED_SEASON_ID },
    });

    await comp['submit']();
    await fixture.whenStable();

    expect(createSpy).toHaveBeenCalledTimes(1);
    expect(createSpy.mock.calls[0]?.[0]).toEqual({
      memberOrchardId: ORCHARD_ID,
      zoneId: ZONE_ID,
      varietyId: VARIETY_ID,
      baselineLifecycleId: LIFECYCLE_ID,
      currentLifecycleStageId: GS_2,
      initialSeasonalStageId: SS_2A,
      seasonName: 'Winter-Spring 2026',
      startDate: '2026-11-15',
      endDate: '2026-12-20',
    });
    expect(messageAddSpy).toHaveBeenCalledTimes(1);
    expect(comp.hasUnsavedChanges()).toBe(false);
    expect(navSpy).toHaveBeenCalledWith(`/orchard/crop-seasons/${CREATED_SEASON_ID}`);
  });
});
