import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { VarietyLifecycleDetailResponse as VarietyLifecycleDetailDto } from '@api/models/variety-lifecycle-detail-response';
import { AuthService } from '@core/auth/auth.service';
import { MessageService } from 'primeng/api';
import { providePrimeNG } from 'primeng/config';
import { AppPreset } from '@core/theme/constants/app-preset.constants';
import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import { Subject } from 'rxjs';
import { LanguageService } from '@core/i18n/language.service';
import { SettlementState } from '@core/i18n/models/language.model';
import { parseCropSeasonError } from '../utils/crop-season-error.util';
import { HttpErrorResponse } from '@angular/common/http';
import {
  CropSeasonOrchardState,
  ZoneLookupOption,
} from '@core/crop-seasons/models/crop-season.model';
import {
  LookupCollectionState,
  VarietyLookupOption,
} from '@core/variety-lifecycles/models/variety-lifecycle.model';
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
  canSelectForNewSeason: true,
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

/**
 * Dispatches a native date edit, including pastes that have no preceding keydown.
 *
 * @param input - The date picker's native text box.
 * @param value - Visible date text after the edit.
 * @param inputType - Browser input operation.
 */
function enterDate(input: HTMLInputElement, value: string, inputType = 'insertFromPaste'): void {
  input.value = value;
  input.dispatchEvent(new InputEvent('input', { bubbles: true, inputType }));
}

/**
 * Asserts that the current error is linked from the native input and styled by PrimeNG.
 *
 * @param input - The date picker's native text box.
 * @param message - Expected error text, or null for a valid or pristine field.
 */
function expectDateError(input: HTMLInputElement, message: string | null): void {
  const errorId = `${input.id}-error`;
  const error = input.closest('p-datepicker')?.parentElement?.querySelector(`#${errorId}`);
  expect(error?.textContent?.trim() ?? null).toBe(message);
  expect(input.getAttribute('aria-invalid')).toBe(message ? 'true' : null);
  expect(input.getAttribute('aria-describedby')).toBe(message ? errorId : null);
  expect(input.classList.contains('p-invalid')).toBe(message !== null);
}

describe('CropSeasonCreate', () => {
  let fixture: ComponentFixture<CropSeasonCreate>;
  let activeOrchardId: ReturnType<typeof signal<string>>;
  let sessionEpoch: ReturnType<typeof signal<number>>;
  let orchardState: ReturnType<typeof signal<CropSeasonOrchardState>>;
  let zones: ReturnType<typeof signal<LookupCollectionState<ZoneLookupOption>>>;
  let varieties: ReturnType<typeof signal<LookupCollectionState<VarietyLookupOption>>>;
  let getCurrentLifecycleByVarietySpy: ReturnType<typeof vi.fn>;
  let getLifecycleByIdSpy: ReturnType<typeof vi.fn>;
  let createSpy: ReturnType<typeof vi.fn>;
  let messageAddSpy: ReturnType<typeof vi.fn>;
  let settlement: Subject<SettlementState>;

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

    activeOrchardId = signal(ORCHARD_ID);
    sessionEpoch = signal(1);
    getCurrentLifecycleByVarietySpy = vi.fn();
    getLifecycleByIdSpy = vi.fn();
    createSpy = vi.fn();
    messageAddSpy = vi.fn();
    settlement = new Subject<SettlementState>();

    await TestBed.configureTestingModule({
      imports: [CropSeasonCreate],
      providers: [
        providePrimeNG({
          theme: {
            preset: AppPreset,
            options: {
              darkModeSelector: '.app-dark',
              cssLayer: { name: 'primeng', order: 'theme, base, primeng' },
            },
          },
        }),
        provideRouter([]),
        provideTranslateService(),
        { provide: LanguageService, useValue: { waitForSettlement: () => settlement } },
        {
          provide: AuthService,
          useValue: {
            sessionEpoch,
            sessionState: signal('authenticated'),
            currentRole: signal('CooperativeRepresentative'),
          },
        },
        { provide: MessageService, useValue: { add: messageAddSpy } },
        {
          provide: CropSeasonService,
          useValue: {
            technical: signal(true),
            choices: signal({
              today: '2026-11-15',
              orchards: [],
              plants: [{ varietyId: VARIETY_ID, zoneId: ZONE_ID }],
            }),
            recipient: signal(null),
            orchardState,
            orchardId: activeOrchardId,
            zones,
            varieties,
            ensureOrchardReady: vi.fn().mockResolvedValue(ORCHARD_ID),
            ensureZones: vi.fn().mockResolvedValue(undefined),
            ensureVarieties: vi.fn().mockResolvedValue(undefined),
            reloadZones: vi.fn().mockResolvedValue(undefined),
            reloadVarieties: vi.fn().mockResolvedValue(undefined),
            getCurrentLifecycleByVariety: getCurrentLifecycleByVarietySpy,
            getLifecycleById: getLifecycleByIdSpy,
            saving: signal(false),
            create: createSpy,
          },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(CropSeasonCreate);
    fixture.componentRef.setInput('embeddedModal', true);
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
  });

  it.each([true, false])(
    'renders one plus on the create submit in embedded mode %s',
    async (embedded) => {
      fixture.componentRef.setInput('embeddedModal', embedded);
      await fixture.whenStable();

      const host: HTMLElement = fixture.nativeElement;
      const submit = host.querySelector<HTMLButtonElement>('form button[type="submit"]');
      expect(submit?.textContent?.trim()).toBe('Create crop season');
      expect(submit?.querySelectorAll('.pi')).toHaveLength(1);
      expect(submit?.querySelector('.pi-plus')).toBeInstanceOf(HTMLElement);
      expect(submit?.disabled).toBe(false);

      fixture.componentInstance['saving'].set(true);
      await fixture.whenStable();

      expect(submit?.disabled).toBe(true);
      expect(submit?.querySelector('[data-p-icon="spinner"]')).not.toBeNull();
      expect(submit?.querySelectorAll('.pi-plus')).toHaveLength(0);
    },
  );

  it.each([true, false])(
    'groups the basic fields with the appropriate legend and card styling (embedded: %s)',
    async (embedded) => {
      fixture.componentRef.setInput('embeddedModal', embedded);
      await fixture.whenStable();

      const host: HTMLElement = fixture.nativeElement;
      const body = host.querySelector('form > .app-dialog-body');
      const group = body?.querySelector(':scope > fieldset');
      const legend = group?.firstElementChild;
      expect(group).toBeInstanceOf(HTMLFieldSetElement);
      expect(legend).toBeInstanceOf(HTMLLegendElement);
      expect(legend?.textContent?.trim()).toBe('Season information');
      expect(legend?.closest('[hidden], [aria-hidden="true"]')).toBeNull();
      expect(legend?.classList.contains('sr-only')).toBe(false);
      expect(group?.querySelectorAll('legend, h2')).toHaveLength(1);
      expect(group?.classList.contains('p-0')).toBe(embedded);
      expect(group?.classList.contains('border')).toBe(!embedded);
      expect(group?.classList.contains('p-5')).toBe(!embedded);
      expect(group?.classList.contains('rounded-xl')).toBe(!embedded);

      expect(body?.querySelector('.opening-note')?.textContent).toContain('15/11/2026');
      expect(group?.querySelector('label select.season-control')).toBeInstanceOf(HTMLSelectElement);

      const name = group?.querySelector('#create-seasonName');
      const nameLabel = group?.querySelector('label[for="create-seasonName"]');
      const nameLabelRow = nameLabel?.closest('app-form-label')?.parentElement;
      expect(nameLabelRow?.textContent?.trim()).toContain('0/150');
      expect(nameLabelRow?.nextElementSibling).toBe(name);
      expect(name?.nextElementSibling).toBeNull();
      const grid = name?.closest('.season-fields');
      expect(legend?.nextElementSibling).toBe(grid);
      expect(grid?.classList.contains('border')).toBe(false);
      expect(grid?.classList.contains('p-5')).toBe(false);
      expect(
        Array.from(grid?.querySelectorAll('[formcontrolname]') ?? [], (field) =>
          field.getAttribute('formcontrolname'),
        ),
      ).toEqual(['seasonName', 'zoneId', 'varietyId', 'startDate', 'endDate']);
    },
  );

  it('keeps schedule and harvest fields in the scrolling body with visible labels', async () => {
    await fixture.whenStable();
    const lifecycle = structuredClone(BASELINE_LIFECYCLE);
    const stage = lifecycle.stages?.[0]?.seasonalStages?.[0];
    if (!stage) throw new Error('Missing seasonal stage in lifecycle fixture');
    stage.careActions = [{ id: GS_1, careType: 'Watering', recurrence: 'OneTime' }];
    getCurrentLifecycleByVarietySpy.mockResolvedValueOnce({ ok: true, value: lifecycle });
    const comp = fixture.componentInstance;
    comp['form'].controls.varietyId.setValue(VARIETY_ID);
    comp['onVarietyChanged'](VARIETY_ID);
    await fixture.whenStable();
    comp['form'].controls.currentLifecycleStageId.setValue(GS_1);
    comp['onGrowthStageChanged'](GS_1);
    comp['form'].controls.initialSeasonalStageId.setValue(SS_1A);
    await fixture.whenStable();
    const host: HTMLElement = fixture.nativeElement;
    const body = host.querySelector<HTMLElement>('form > .season-body');
    if (!body) throw new Error('Missing scrollable form body');
    expect(body.nextElementSibling?.classList.contains('app-dialog-footer')).toBe(true);
    const inputs = Array.from(
      body.querySelectorAll<HTMLInputElement>('section input.season-control'),
    );
    expect(inputs.map((field) => field.type)).toEqual(['date', 'date', 'number', 'date', 'date']);
    for (const field of inputs) {
      expect(field.labels?.[0]?.textContent?.trim()).toBeTruthy();
      expect(field.classList.contains('p-inputtext')).toBe(true);
    }
    if (body.clientWidth) {
      for (const width of [320, 820]) {
        body.style.width = width + 'px';
        expect(body.scrollWidth).toBeLessThanOrEqual(body.clientWidth + 1);
        for (const field of inputs) {
          expect(field.offsetHeight).toBeGreaterThanOrEqual(44);
          expect(getComputedStyle(field).borderTopStyle).toBe('solid');
        }
        expect(inputs[2].offsetTop === inputs[3].offsetTop).toBe(width === 820);
      }
    }
    inputs[2].value = '420.5';
    inputs[2].dispatchEvent(new Event('input'));
    inputs[3].value = '2026-12-10';
    inputs[3].dispatchEvent(new Event('change'));
    expect(comp['estimate']()).toEqual({ kg: 420.5, from: '2026-12-10', to: '' });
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
      'No VietGAP protocol is available to select.',
    );
    const link: HTMLAnchorElement | null = fixture.nativeElement.querySelector(
      'a[href*="/variety-lifecycles/create"]',
    );
    expect(link).toBeNull();
  });

  it('excludes a published protocol when the API forbids selecting it for a new season', async () => {
    await fixture.whenStable();
    getCurrentLifecycleByVarietySpy.mockResolvedValueOnce({
      ok: true,
      value: { ...BASELINE_LIFECYCLE, status: 'Published', canSelectForNewSeason: false },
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

  it('blocks submission for typed date errors and sends the corrected dates inclusive of the same day', async () => {
    const completed = vi.fn();
    fixture.componentInstance.completed.subscribe(completed);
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
    const host: HTMLElement = fixture.nativeElement;
    const start = host.querySelector<HTMLInputElement>('#create-startDate');
    const end = host.querySelector<HTMLInputElement>('#create-endDate');
    if (!start || !end) throw new Error('Season date inputs are missing');

    enterDate(start, '15/11/2026');
    enterDate(end, '10/11/2026');
    end.dispatchEvent(new FocusEvent('blur'));
    await comp['submit']();
    await fixture.whenStable();
    expect(createSpy).not.toHaveBeenCalled();
    expect(end.value).toBe('10/11/2026');
    expectDateError(end, 'Season end date must be on or after the start date.');

    enterDate(end, '15/11/2026');
    await fixture.whenStable();
    expectDateError(end, null);

    enterDate(start, '16/11/2026');
    await fixture.whenStable();
    expect(end.value).toBe('15/11/2026');
    expectDateError(start, 'Open today in Vietnam and assign the plan immediately');
    expectDateError(end, null);

    enterDate(start, '31/02/2026');
    start.dispatchEvent(new FocusEvent('blur'));
    await comp['submit']();
    await fixture.whenStable();
    expect(createSpy).not.toHaveBeenCalled();
    expect(start.value).toBe('31/02/2026');
    expectDateError(start, 'Enter a valid date in dd/mm/yyyy format.');
    expectDateError(end, null);

    enterDate(start, '15/11/2026');
    enterDate(end, '31/12/2101');
    end.dispatchEvent(new FocusEvent('blur'));
    await comp['submit']();
    await fixture.whenStable();
    expect(createSpy).not.toHaveBeenCalled();
    expect(end.value).toBe('31/12/2101');
    expectDateError(start, null);
    expectDateError(end, 'The end date must be between 01/01/2000 and 31/12/2100.');

    enterDate(end, '15/11/2026');
    createSpy.mockResolvedValueOnce({
      ok: true,
      value: { id: CREATED_SEASON_ID },
    });

    await comp['submit']();
    await fixture.whenStable();

    expect(createSpy).toHaveBeenCalledTimes(1);
    expect(createSpy.mock.calls[0]?.[0]).toMatchObject({
      requestId: expect.any(String),
      oneTimeDates: {},
      expectedYieldKg: null,
      memberOrchardId: ORCHARD_ID,
      zoneId: ZONE_ID,
      varietyId: VARIETY_ID,
      baselineLifecycleId: LIFECYCLE_ID,
      currentLifecycleStageId: GS_2,
      initialSeasonalStageId: SS_2A,
      seasonName: 'Winter-Spring 2026',
      startDate: '2026-11-15',
      endDate: '2026-11-15',
    });
    expect(messageAddSpy).toHaveBeenCalledTimes(1);
    expect(comp.hasUnsavedChanges()).toBe(false);
    expect(completed).toHaveBeenCalledExactlyOnceWith({ id: CREATED_SEASON_ID });
  });

  /**
   * Populates a complete draft with the published lifecycle and its available stage.
   * @returns The mounted create form with an editable draft.
   */
  async function fillDraft(): Promise<CropSeasonCreate> {
    await fixture.whenStable();
    getCurrentLifecycleByVarietySpy.mockResolvedValueOnce({ ok: true, value: BASELINE_LIFECYCLE });
    const comp = fixture.componentInstance;
    comp['form'].controls.varietyId.setValue(VARIETY_ID);
    comp['onVarietyChanged'](VARIETY_ID);
    await fixture.whenStable();
    comp['onGrowthStageChanged'](GS_2);
    comp['form'].patchValue({
      seasonName: 'Winter-Spring 2026',
      zoneId: ZONE_ID,
      currentLifecycleStageId: GS_2,
      initialSeasonalStageId: SS_2A,
      startDate: new Date(2026, 10, 15),
    });
    return comp;
  }

  it('retries orchard context and prefills a selectable variety after lookups settle', async () => {
    const service = TestBed.inject(CropSeasonService);
    vi.mocked(service.ensureOrchardReady).mockResolvedValueOnce(null);
    fixture.componentRef.setInput('prefillVarietyId', VARIETY_ID);
    await fixture.whenStable();
    const comp = fixture.componentInstance;
    expect(service.ensureZones).not.toHaveBeenCalled();
    expect(getCurrentLifecycleByVarietySpy).not.toHaveBeenCalled();

    getCurrentLifecycleByVarietySpy.mockResolvedValueOnce({ ok: true, value: BASELINE_LIFECYCLE });
    await comp['retryContextAndLookups']();
    comp['form'].controls.zoneId.setValue(ZONE_ID);
    comp['zoneChanged']();
    await vi.waitFor(() => expect(comp['baselineLifecycle']()?.id).toBe(LIFECYCLE_ID));
    expect(service.ensureOrchardReady).toHaveBeenLastCalledWith(true);
    expect(service.ensureZones).toHaveBeenCalledOnce();
    expect(service.ensureVarieties).toHaveBeenCalledOnce();
    expect(comp['form'].controls.varietyId.value).toBe(VARIETY_ID);
    expect(comp['form'].controls.varietyId.pristine).toBe(true);
    expect(comp['baselineLifecycle']()?.id).toBe(LIFECYCLE_ID);
  });

  it('retries independent lookups and then recovers from a server error loading the protocol', async () => {
    const options = varieties();
    varieties.set({ ...options, options: [], failed: true });
    fixture.componentRef.setInput('prefillVarietyId', VARIETY_ID);
    await fixture.whenStable();
    const comp = fixture.componentInstance;
    const service = TestBed.inject(CropSeasonService);
    vi.mocked(service.reloadVarieties).mockImplementationOnce(async () => varieties.set(options));
    comp['onRetryZones']();
    expect(service.reloadZones).toHaveBeenCalledOnce();

    getCurrentLifecycleByVarietySpy.mockResolvedValueOnce({
      ok: false,
      error: parseCropSeasonError(new HttpErrorResponse({ status: 503 })),
    });
    comp['form'].controls.zoneId.setValue(ZONE_ID);
    comp['onRetryVarieties']();
    await fixture.whenStable();
    expect(comp['lifecycleError']()).not.toBeNull();
    expect(comp['baselineLifecycle']()).toBeNull();
    expect(comp['form'].controls.varietyId.value).toBe(VARIETY_ID);

    getCurrentLifecycleByVarietySpy.mockResolvedValueOnce({ ok: true, value: BASELINE_LIFECYCLE });
    comp['onRetryBaselineLifecycle']();
    await fixture.whenStable();
    expect(comp['lifecycleError']()).toBeNull();
    expect(comp['baselineLifecycle']()?.id).toBe(LIFECYCLE_ID);
    expect(createSpy).not.toHaveBeenCalled();
  });

  it('keeps the dirty modal open when discard is cancelled and closes only after confirmation', async () => {
    const comp = await fillDraft();
    const cancelled = vi.fn();
    comp.cancelled.subscribe(cancelled);
    comp['form'].controls.seasonName.markAsDirty();
    const keep = comp.onCancelClick();
    expect(comp['discardVisible']()).toBe(true);
    comp['resolveDiscard'](false);
    await keep;
    expect(cancelled).not.toHaveBeenCalled();
    expect(comp.hasUnsavedChanges()).toBe(true);

    const discard = comp.onCancelClick();
    comp['resolveDiscard'](true);
    await discard;
    expect(cancelled).toHaveBeenCalledOnce();
    expect(comp.hasUnsavedChanges()).toBe(false);
  });

  it('keeps submit and discard disabled while the embedded request is pending', async () => {
    const comp = await fillDraft();
    const cancelled = vi.fn();
    comp.cancelled.subscribe(cancelled);
    let complete: (() => void) | undefined;
    createSpy.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          complete = () => resolve({ ok: true, value: { id: CREATED_SEASON_ID } });
        }),
    );
    const pending = comp['submit']();
    await comp['submit']();
    await comp.onCancelClick();
    expect(await comp.confirmDiscardChanges()).toBe(false);
    expect(createSpy).toHaveBeenCalledOnce();
    expect(cancelled).not.toHaveBeenCalled();
    complete?.();
    await pending;
  });

  it('requires fresh stages when explicitly changing from the pinned protocol and emits one update', async () => {
    const newId = '00000000-0000-4000-8000-000000000099';
    const service = TestBed.inject(CropSeasonService);
    const update = vi.fn().mockResolvedValue({ ok: true, value: undefined });
    Object.assign(service, { update });
    getLifecycleByIdSpy.mockResolvedValue({ ok: true, value: BASELINE_LIFECYCLE });
    getCurrentLifecycleByVarietySpy.mockResolvedValue({
      ok: true,
      value: { ...BASELINE_LIFECYCLE, id: newId, stages: BASELINE_LIFECYCLE.stages?.slice(0, 1) },
    });
    fixture.componentRef.setInput('editSeason', {
      id: CREATED_SEASON_ID,
      memberOrchardId: ORCHARD_ID,
      zoneId: ZONE_ID,
      varietyId: VARIETY_ID,
      baselineLifecycleId: LIFECYCLE_ID,
      currentLifecycleStageId: GS_2,
      initialSeasonalStageId: SS_2A,
      seasonName: 'Existing season',
      startDate: '2026-11-15',
      rowVersion: 'AQIDBAUGBwg=',
      canEditSetup: true,
      status: 'Active',
    });
    await fixture.whenStable();
    const comp = fixture.componentInstance;
    const updated = vi.fn();
    comp.updated.subscribe(updated);
    comp['useCurrentProtocol']();
    await fixture.whenStable();
    expect(comp['form'].controls.currentLifecycleStageId.value).toBeNull();
    expect(comp.hasUnsavedChanges()).toBe(true);
    await comp['submit']();
    expect(update).not.toHaveBeenCalled();

    comp['onGrowthStageChanged'](GS_1);
    comp['form'].patchValue({ currentLifecycleStageId: GS_1, initialSeasonalStageId: SS_1A });
    await comp['submit']();
    await comp['submit']();
    expect(update).toHaveBeenCalledExactlyOnceWith(
      CREATED_SEASON_ID,
      expect.objectContaining({
        baselineLifecycleId: newId,
        currentLifecycleStageId: GS_1,
        initialSeasonalStageId: SS_1A,
        rowVersion: 'AQIDBAUGBwg=',
      }),
      expect.any(Function),
    );
    expect(updated).toHaveBeenCalledOnce();
    expect(createSpy).not.toHaveBeenCalled();
  });

  it('marks a zone chosen on the map as edited and warns before unloading the draft', async () => {
    const comp = await fillDraft();
    const clean = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(clean);
    expect(clean.defaultPrevented).toBe(false);

    const nextZoneId = '22222222-2222-4222-8222-222222222223';
    comp['onZonePickedFromMap'](nextZoneId);
    expect(comp['form'].controls.zoneId.value).toBe(nextZoneId);
    expect(comp['form'].controls.zoneId.touched).toBe(true);
    expect(comp.hasUnsavedChanges()).toBe(true);
    const dirty = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(dirty);
    expect(dirty.defaultPrevented).toBe(true);

    comp['onZonePickedFromMap'](null);
    expect(comp['form'].controls.zoneId.hasError('required')).toBe(true);
    await comp['submit']();
    expect(createSpy).not.toHaveBeenCalled();
  });

  it('treats a discarded lookup as silent and accepts a later successful retry', async () => {
    getCurrentLifecycleByVarietySpy.mockResolvedValueOnce({
      ok: false,
      error: { kind: 'discarded' },
    });
    await fixture.whenStable();
    const comp = fixture.componentInstance;
    comp['form'].controls.varietyId.setValue(VARIETY_ID);
    comp['onVarietyChanged'](VARIETY_ID);
    await fixture.whenStable();
    expect(comp['lifecycleError']()).toBeNull();
    expect(comp['baselineLifecycle']()).toBeNull();
    expect(comp['lifecycleLoading']()).toBe(false);

    getCurrentLifecycleByVarietySpy.mockResolvedValueOnce({ ok: true, value: BASELINE_LIFECYCLE });
    comp['onRetryBaselineLifecycle']();
    await fixture.whenStable();
    expect(comp['baselineLifecycle']()?.id).toBe(LIFECYCLE_ID);
  });

  it('keeps the draft and reloads only the protocol after an effectiveness conflict', async () => {
    const comp = await fillDraft();
    const draft = comp['form'].getRawValue();
    createSpy.mockResolvedValueOnce({
      ok: false,
      error: parseCropSeasonError(
        new HttpErrorResponse({
          status: 409,
          error: { errorCode: 'CropSeason.ProtocolNotEffective' },
        }),
      ),
    });

    await comp['submit']();
    expect(comp['failure']()?.messageKey).toContain('not effective');
    expect(comp['form'].getRawValue()).toEqual(draft);
    await comp['submit']();
    expect(createSpy).toHaveBeenCalledTimes(1);

    getCurrentLifecycleByVarietySpy.mockResolvedValueOnce({ ok: true, value: BASELINE_LIFECYCLE });
    comp['onRetryBaselineLifecycle']();
    await fixture.whenStable();
    expect(comp['failure']()).toBeNull();
    expect(comp['form'].getRawValue()).toEqual(draft);
    expect(createSpy).toHaveBeenCalledTimes(1);
  });

  it('masks a rejected protocol selection and keeps the draft until a fresh read', async () => {
    const comp = await fillDraft();
    const draft = comp['form'].getRawValue();
    createSpy.mockResolvedValueOnce({
      ok: false,
      error: parseCropSeasonError(
        new HttpErrorResponse({
          status: 404,
          error: { errorCode: 'VarietyLifecycle.NotFound', title: 'Hidden protocol is a draft' },
        }),
      ),
    });

    await comp['submit']();
    expect(comp['failure']()?.kind).toBe('notFound');
    expect(comp['failure']()?.messageKey).not.toContain('draft');
    expect(comp['baselineLifecycle']()).toBeNull();
    createSpy.mockResolvedValueOnce({ ok: true, value: { id: CREATED_SEASON_ID } });
    await comp['submit']();
    expect(createSpy).toHaveBeenCalledTimes(1);

    getCurrentLifecycleByVarietySpy.mockResolvedValueOnce({ ok: true, value: BASELINE_LIFECYCLE });
    comp['onRetryBaselineLifecycle']();
    await fixture.whenStable();
    expect(comp['failure']()).toBeNull();
    expect(comp['form'].getRawValue()).toEqual(draft);
    expect(createSpy).toHaveBeenCalledTimes(1);
  });
  it('keeps the edit draft and reloads its pinned protocol when the row version changes', async () => {
    const season = {
      id: CREATED_SEASON_ID,
      memberOrchardId: ORCHARD_ID,
      zoneId: ZONE_ID,
      varietyId: VARIETY_ID,
      baselineLifecycleId: LIFECYCLE_ID,
      currentLifecycleStageId: GS_2,
      initialSeasonalStageId: SS_2A,
      seasonName: 'Existing season',
      startDate: '2026-11-15',
      rowVersion: 'AQIDBAUGBwg=',
      canEditSetup: true,
      status: 'Active',
    };
    getLifecycleByIdSpy.mockResolvedValue({
      ok: true,
      value: { ...BASELINE_LIFECYCLE, canSelectForNewSeason: false },
    });
    fixture.componentRef.setInput('editSeason', season);
    await fixture.whenStable();
    const comp = fixture.componentInstance;
    comp['form'].controls.seasonName.setValue('My unsaved name');

    fixture.componentRef.setInput('editSeason', { ...season, rowVersion: 'AgIDBAUGBwg=' });
    await fixture.whenStable();

    expect(comp['form'].controls.seasonName.value).toBe('My unsaved name');
    expect(comp['form'].controls.initialSeasonalStageId.value).toBe(SS_2A);
    expect(getLifecycleByIdSpy).toHaveBeenCalledTimes(2);
    expect(getLifecycleByIdSpy).toHaveBeenLastCalledWith(LIFECYCLE_ID, expect.any(Function));
    expect(getCurrentLifecycleByVarietySpy).not.toHaveBeenCalled();
    const nextId = '00000000-0000-4000-8000-000000000099';
    getLifecycleByIdSpy.mockResolvedValueOnce({
      ok: true,
      value: { ...BASELINE_LIFECYCLE, id: nextId, canSelectForNewSeason: false },
    });
    fixture.componentRef.setInput('editSeason', {
      ...season,
      baselineLifecycleId: nextId,
      rowVersion: 'AwIDBAUGBwg=',
    });
    await fixture.whenStable();

    expect(comp['form'].controls.seasonName.value).toBe('My unsaved name');
    expect(comp['form'].controls.currentLifecycleStageId.value).toBeNull();
    expect(comp['form'].controls.initialSeasonalStageId.value).toBeNull();
    expect(getLifecycleByIdSpy).toHaveBeenLastCalledWith(nextId, expect.any(Function));
    expect(getCurrentLifecycleByVarietySpy).not.toHaveBeenCalled();
  });

  it.each([
    {
      lang: 'vi',
      traceId: 'fixture-409',
      summary: 'Đã tồn tại mùa vụ đang diễn ra cho phân vùng và giống cây này.',
    },
    {
      lang: 'en',
      traceId: undefined,
      summary: 'An active crop season already exists for this zone and variety.',
    },
  ] satisfies (Pick<SettlementState, 'lang'> & {
    traceId?: string;
    summary: string;
  })[])(
    'shows one duplicate-season toast in $lang and keeps the draft',
    async ({ lang, traceId, summary }) => {
      const comp = await fillDraft();
      const failure = parseCropSeasonError(
        new HttpErrorResponse({
          status: 409,
          error: {
            errorCode: 'CropSeason.ActiveSeasonAlreadyExists',
            traceId,
            title: 'Raw fixture',
          },
        }),
      );
      expect(failure.kind).toBe('activeAlreadyExists');
      createSpy.mockResolvedValueOnce({ ok: false, error: failure });
      const originalDraft = comp['form'].getRawValue();

      await comp['submit']();
      expect(messageAddSpy).not.toHaveBeenCalled();
      const translate = TestBed.inject(TranslateService);
      translate.setTranslation(
        lang,
        lang === 'vi'
          ? {
              'An active crop season already exists for this zone and variety.':
                'Đã tồn tại mùa vụ đang diễn ra cho phân vùng và giống cây này.',
            }
          : {},
      );
      translate.use(lang).subscribe();
      settlement.next({ status: 'target-success', lang, requestId: 1 });
      await fixture.whenStable();

      const host: HTMLElement = fixture.nativeElement;
      expect(host.textContent).not.toContain(summary);
      expect(host.innerHTML).not.toMatch(/Raw fixture|fixture-409/);
      expect(failure.traceId).toBe(traceId);
      expect(comp['form'].getRawValue()).toEqual(originalDraft);
      expect(messageAddSpy).toHaveBeenCalledExactlyOnceWith({ severity: 'error', summary });
    },
  );

  it.each(['submit blur', 'intentional field focus'])(
    'restores submit focus after a delayed duplicate-season toast only on uninterrupted blur (%s)',
    async (focusChange) => {
      const comp = await fillDraft();
      const originalDraft = comp['form'].getRawValue();
      const host: HTMLElement = fixture.nativeElement;
      host.setAttribute('role', 'dialog');
      host.setAttribute('aria-modal', 'true');
      const error = parseCropSeasonError(
        new HttpErrorResponse({
          status: 409,
          error: { errorCode: 'CropSeason.ActiveSeasonAlreadyExists' },
        }),
      );
      let resolveRequest: ((result: { ok: false; error: typeof error }) => void) | undefined;
      const request = new Promise<{ ok: false; error: typeof error }>((resolve) => {
        resolveRequest = resolve;
      });
      createSpy.mockReturnValueOnce(request);

      await fixture.whenStable();
      const button = host.querySelector<HTMLButtonElement>('button[type="submit"]');
      const field = host.querySelector<HTMLInputElement>('#create-seasonName');
      if (!button || !field) throw new Error('Crop season submit or name input missing');
      button.focus();
      expect(document.activeElement).toBe(button);
      button.click();
      await fixture.whenStable();

      expect(createSpy).toHaveBeenCalledTimes(1);
      expect(button.disabled).toBe(true);
      // jsdom requires the element to be enabled to simulate the browser blur.
      button.disabled = false;
      button.blur();
      button.disabled = true;
      if (focusChange === 'intentional field focus') {
        field.focus();
        expect(document.activeElement).toBe(field);
        field.blur();
      }
      expect(document.activeElement).toBe(document.body);
      expect(messageAddSpy).not.toHaveBeenCalled();

      resolveRequest?.({ ok: false, error });
      await request;
      TestBed.inject(TranslateService).use('en').subscribe();
      settlement.next({ status: 'target-success', lang: 'en', requestId: 1 });
      await fixture.whenStable();

      const summary = 'An active crop season already exists for this zone and variety.';
      expect(messageAddSpy).toHaveBeenCalledExactlyOnceWith({
        severity: 'error',
        summary,
      });
      expect(host.textContent).not.toContain(summary);
      expect(comp['form'].getRawValue()).toEqual(originalDraft);
      expect(button.disabled).toBe(false);
      expect(document.activeElement).toBe(focusChange === 'submit blur' ? button : document.body);
    },
  );

  it('keeps field-only failures inline and suppresses globally handled errors', async () => {
    const comp = await fillDraft();
    const generic = parseCropSeasonError(new HttpErrorResponse({ status: 400 }));
    createSpy.mockResolvedValueOnce({
      ok: false,
      error: {
        ...generic,
        fieldErrors: { seasonName: 'Season name is required.' },
        unmappedErrors: [],
      },
    });
    await comp['submit']();
    settlement.next({ status: 'target-success', lang: 'en', requestId: 1 });
    await fixture.whenStable();
    const host: HTMLElement = fixture.nativeElement;
    expect(host.querySelector('#create-seasonName-error')?.textContent).toContain(
      'Season name is required.',
    );
    expect(messageAddSpy).not.toHaveBeenCalled();

    createSpy.mockResolvedValueOnce({ ok: false, error: generic, handledGlobally: true });
    await comp['submit']();
    settlement.next({ status: 'target-success', lang: 'en', requestId: 2 });
    expect(messageAddSpy).not.toHaveBeenCalled();
  });

  it('drops a pending localized result when the modal is destroyed', async () => {
    const comp = await fillDraft();
    createSpy.mockResolvedValueOnce({
      ok: false,
      error: parseCropSeasonError(new HttpErrorResponse({ status: 400 })),
    });
    await comp['submit']();
    fixture.destroy();
    settlement.next({ status: 'target-success', lang: 'en', requestId: 1 });
    expect(messageAddSpy).not.toHaveBeenCalled();
  });

  it('defaults to the Vietnamese opening day and rejects incomplete input', async () => {
    await fixture.whenStable();
    const host: HTMLElement = fixture.nativeElement;
    const start = host.querySelector<HTMLInputElement>('#create-startDate');
    if (!start) throw new Error('The start date input is missing');

    expect(start.getAttribute('aria-required')).toBe('true');
    expectDateError(start, null);
    expect(start.value).toBe('15/11/2026');
    enterDate(start, '', 'deleteContentBackward');
    start.dispatchEvent(new FocusEvent('blur'));
    await fixture.whenStable();
    expectDateError(start, 'Start date is required.');

    start.dispatchEvent(new KeyboardEvent('keydown', { key: '1', bubbles: true }));
    enterDate(start, '1/01/2000', 'insertText');
    start.dispatchEvent(new FocusEvent('blur'));
    await fixture.whenStable();
    expect(start.value).toBe('1/01/2000');
    expectDateError(start, 'Enter a valid date in dd/mm/yyyy format.');

    enterDate(start, '31/12/1999');
    start.dispatchEvent(new FocusEvent('blur'));
    await fixture.whenStable();
    expect(start.value).toBe('31/12/1999');
    expectDateError(start, 'The start date must be between 01/01/2000 and 31/12/2100.');

    enterDate(start, '16/11/2026');
    await fixture.whenStable();
    expectDateError(start, 'Open today in Vietnam and assign the plan immediately');
    enterDate(start, '15/11/2026');
    await fixture.whenStable();
    expectDateError(start, null);
    enterDate(start, '', 'deleteContentBackward');
    await fixture.whenStable();
    expectDateError(start, 'Start date is required.');
  });

  it('replaces malformed end input by selecting a calendar day and clears the optional field with the icon', async () => {
    await fixture.whenStable();
    const host: HTMLElement = fixture.nativeElement;
    const start = host.querySelector<HTMLInputElement>('#create-startDate');
    const end = host.querySelector<HTMLInputElement>('#create-endDate');
    if (!start || !end) throw new Error('Season date inputs are missing');

    enterDate(start, '15/11/2026');
    start.dispatchEvent(new FocusEvent('blur'));
    await fixture.whenStable();

    enterDate(end, '17/11/2026');
    end.dispatchEvent(new FocusEvent('blur'));
    await fixture.whenStable();

    enterDate(end, '31/11/2026');
    end.dispatchEvent(new FocusEvent('blur'));
    await fixture.whenStable();
    expect(end.value).toBe('31/11/2026');
    expectDateError(end, 'Enter a valid date in dd/mm/yyyy format.');

    end.dispatchEvent(new FocusEvent('focus'));
    await fixture.whenStable();
    const disabled = document.querySelector<HTMLElement>('[data-date="2026-10-14"]');
    const selectable = document.querySelector<HTMLElement>('[data-date="2026-10-15"]');
    if (!disabled || !selectable) throw new Error('The calendar days are missing');
    expect(disabled.classList.contains('p-disabled')).toBe(true);
    selectable.click();
    await fixture.whenStable();
    expect(end.value).toBe('15/11/2026');
    expectDateError(end, null);

    enterDate(end, 'invalid');
    await fixture.whenStable();
    expectDateError(end, 'Enter a valid date in dd/mm/yyyy format.');
    const clearIcon = end.closest('p-datepicker')?.querySelector('[data-p-icon="times"]');
    if (!clearIcon) throw new Error('The end date clear icon is missing');
    clearIcon.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await fixture.whenStable();
    expect(end.value).toBe('');
    expectDateError(end, null);
    expect(fixture.componentInstance['form'].controls.endDate.value).toBeNull();
  });

  it('reveals lifecycle loading, growth, and seasonal inputs in parent order without stale errors', async () => {
    await fixture.whenStable();
    const comp = fixture.componentInstance;
    const host: HTMLElement = fixture.nativeElement;
    const lifecycle = host.querySelector('#create-lifecycle-fields');
    const growth = host.querySelector('#create-growth-stage-fields');
    const seasonal = host.querySelector('#create-seasonal-stage-fields');
    expect(lifecycle).not.toBeNull();
    expect(lifecycle?.hasAttribute('inert')).toBe(true);
    expect(growth?.hasAttribute('inert')).toBe(true);
    expect(seasonal?.hasAttribute('inert')).toBe(true);
    const deferred: { resolve?: (result: { ok: true; value: VarietyLifecycleDetailDto }) => void } =
      {};
    const pendingLifecycle = new Promise<{ ok: true; value: VarietyLifecycleDetailDto }>(
      (resolve) => {
        deferred.resolve = resolve;
      },
    );
    getCurrentLifecycleByVarietySpy.mockReturnValueOnce(pendingLifecycle);
    comp['form'].controls.varietyId.setValue(VARIETY_ID);
    comp['onVarietyChanged'](VARIETY_ID);
    await fixture.whenStable();
    expect(lifecycle?.hasAttribute('inert')).toBe(false);
    expect(comp['lifecycleLoading']()).toBe(true);
    expect(growth?.hasAttribute('inert')).toBe(true);
    deferred.resolve?.({ ok: true, value: BASELINE_LIFECYCLE });
    await pendingLifecycle;
    await fixture.whenStable();
    expect(growth?.hasAttribute('inert')).toBe(false);
    expect(seasonal?.hasAttribute('inert')).toBe(true);
    comp['form'].controls.currentLifecycleStageId.setValue(GS_1);
    comp['onGrowthStageChanged'](GS_1);
    await fixture.whenStable();
    expect(seasonal?.hasAttribute('inert')).toBe(false);
    expect(comp['getFieldError']('initialSeasonalStageId')).toBeNull();
    comp['form'].controls.initialSeasonalStageId.markAsTouched();
    await fixture.whenStable();
    expect(comp['getFieldError']('initialSeasonalStageId')).toBe(
      'Initial seasonal stage is required.',
    );
    comp['onGrowthStageChanged'](null);
    await fixture.whenStable();
    expect(seasonal?.hasAttribute('inert')).toBe(true);
    expect(comp['getFieldError']('initialSeasonalStageId')).toBeNull();
    comp['onGrowthStageChanged'](GS_2);
    await fixture.whenStable();
    expect(seasonal?.hasAttribute('inert')).toBe(false);
    expect(comp['getFieldError']('initialSeasonalStageId')).toBeNull();
    comp['onVarietyChanged'](null);
    await fixture.whenStable();
    expect(lifecycle?.hasAttribute('inert')).toBe(true);
    expect(growth?.hasAttribute('inert')).toBe(true);
    expect(seasonal?.hasAttribute('inert')).toBe(true);
    expect(comp['form'].controls.currentLifecycleStageId.value).toBeNull();
    expect(comp['form'].controls.initialSeasonalStageId.value).toBeNull();
    expect(createSpy).not.toHaveBeenCalled();
  });

  it.each(['orchard', 'account'] as const)(
    'ignores a protocol lookup that completes after the %s changes',
    async (context) => {
      await fixture.whenStable();
      const comp = fixture.componentInstance;
      let resolveLookup!: (result: { ok: true; value: VarietyLifecycleDetailDto }) => void;
      const pending = new Promise<{ ok: true; value: VarietyLifecycleDetailDto }>((resolve) => {
        resolveLookup = resolve;
      });
      getCurrentLifecycleByVarietySpy.mockReturnValueOnce(pending);
      comp['onVarietyChanged'](VARIETY_ID);

      if (context === 'orchard') {
        activeOrchardId.set('00000000-0000-4000-8000-000000000099');
      } else {
        sessionEpoch.set(2);
      }
      resolveLookup({ ok: true, value: BASELINE_LIFECYCLE });
      await pending;
      await fixture.whenStable();

      expect(comp['baselineLifecycle']()).toBeNull();
      expect(comp['showGrowthStage']()).toBe(false);
      expect(createSpy).not.toHaveBeenCalled();
    },
  );

  it('ignores an older variety lookup after the current variety is cleared', async () => {
    await fixture.whenStable();
    const comp = fixture.componentInstance;
    const deferred: { resolve?: (result: { ok: true; value: VarietyLifecycleDetailDto }) => void } =
      {};
    const pendingLifecycle = new Promise<{ ok: true; value: VarietyLifecycleDetailDto }>(
      (resolve) => {
        deferred.resolve = resolve;
      },
    );
    getCurrentLifecycleByVarietySpy.mockReturnValueOnce(pendingLifecycle);
    comp['onVarietyChanged'](VARIETY_ID);
    comp['onVarietyChanged'](null);
    deferred.resolve?.({ ok: true, value: BASELINE_LIFECYCLE });
    await pendingLifecycle;
    await fixture.whenStable();
    const host: HTMLElement = fixture.nativeElement;
    expect(comp['baselineLifecycle']()).toBeNull();
    expect(comp['lifecycleLoading']()).toBe(false);
    expect(host.querySelector('#create-growth-stage-fields')?.hasAttribute('inert')).toBe(true);
    expect(host.querySelector('#create-seasonal-stage-fields')?.hasAttribute('inert')).toBe(true);
  });
});
