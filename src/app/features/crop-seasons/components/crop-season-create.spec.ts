import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { VarietyLifecycleDetailResponse as VarietyLifecycleDetailDto } from '@api/models/variety-lifecycle-detail-response';
import { AuthService } from '@core/auth/auth.service';
import { MessageService } from 'primeng/api';
import { provideTranslateService } from '@ngx-translate/core';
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

  it('renders the description and basic fields directly in the modal body without a section card', async () => {
    await fixture.whenStable();

    const host: HTMLElement = fixture.nativeElement;
    expect(host.textContent).toContain(
      'Start a new crop season for a zone and variety using its active lifecycle template.',
    );
    expect(host.textContent).not.toContain('Season information');
    const name = host.querySelector('#create-seasonName');
    const nameLabel = host.querySelector('label[for="create-seasonName"]');
    const nameLabelRow = nameLabel?.closest('app-form-label')?.parentElement;
    expect(nameLabelRow?.textContent?.trim()).toContain('0/150');
    expect(nameLabelRow?.nextElementSibling).toBe(name);
    expect(name?.nextElementSibling).toBeNull();
    const grid = name?.closest('.grid');
    expect(grid?.parentElement).toBe(host.querySelector('form > .app-dialog-body'));
    expect(grid?.classList.contains('border')).toBe(false);
    expect(grid?.classList.contains('p-5')).toBe(false);
    expect(
      Array.from(grid?.querySelectorAll('[formcontrolname]') ?? [], (field) =>
        field.getAttribute('formcontrolname'),
      ),
    ).toEqual(['seasonName', 'zoneId', 'varietyId', 'startDate', 'endDate']);
  });

  it('keeps the season information heading and card styling outside the modal', async () => {
    fixture.componentRef.setInput('embeddedModal', false);
    await fixture.whenStable();

    const host: HTMLElement = fixture.nativeElement;
    const heading = host.querySelector('form h2');
    expect(heading?.textContent?.trim()).toBe('Season information');
    expect(heading?.parentElement?.classList.contains('border')).toBe(true);
    expect(heading?.parentElement?.classList.contains('p-5')).toBe(true);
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
      'a[href*="/variety-lifecycles/create"]',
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
    expectDateError(end, 'Season end date must be on or after the start date.');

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
    expect(createSpy.mock.calls[0]?.[0]).toEqual({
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

  it('shows a required start on blur, rejects short input and accepts the lower calendar bound', async () => {
    await fixture.whenStable();
    const host: HTMLElement = fixture.nativeElement;
    const start = host.querySelector<HTMLInputElement>('#create-startDate');
    if (!start) throw new Error('The start date input is missing');

    expect(start.getAttribute('aria-required')).toBe('true');
    expectDateError(start, null);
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

    enterDate(start, '01/01/2000');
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
