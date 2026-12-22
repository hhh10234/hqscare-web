import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { CareTaskDetailResponse as CareTaskDetailDto } from '@api/models/care-task-detail-response';
import { CreateCareTaskResponse as CreateCareTaskResponseDto } from '@api/models/create-care-task-response';
import { AuthService } from '@core/auth/auth.service';
import { provideTranslateService } from '@ngx-translate/core';
import { CareTaskPlannedResourcesEditor } from '@app/composition/care-tasks/care-task-planned-resources-editor';
import { CareTaskResult, PlantingRowLookupOption } from '@core/care-tasks/models/care-task.model';
import { CareTaskService } from '../services/care-task.service';
import { CareTaskSchedulePanel } from './care-task-schedule-panel';

const TASK_ID = '11111111-1111-4111-8111-111111111111';
const ZONE_ID = '22222222-2222-4222-8222-222222222222';
const ROW_ID = '33333333-3333-4333-8333-333333333333';
const OTHER_ZONE_ID = '44444444-4444-4444-8444-444444444444';

const TASK: CareTaskDetailDto = {
  id: TASK_ID,
  memberOrchardId: 'orchard-fixture',
  taskType: 'RoutineCare',
  status: 'PendingScheduling',
  canSchedule: true,
  executionDate: null,
  dueWindowStart: '2026-12-21',
  dueWindowEnd: '2100-12-31',
  executionMethod: null,
  targetScope: null,
  isOverdue: false,
  resources: [],
  specificPlantIds: [],
  rowVersion: 'rv-1',
};

describe('CareTaskSchedulePanel dependent fields', () => {
  let fixture: ComponentFixture<CareTaskSchedulePanel>;
  let schedule: ReturnType<typeof vi.fn>;
  let loadRows: ReturnType<typeof vi.fn>;
  let currentRole: ReturnType<typeof signal<string>>;

  beforeEach(async () => {
    vi.setSystemTime(new Date('2026-12-20T17:01:00Z'));
    currentRole = signal('OrchardOwner');
    schedule = vi.fn().mockResolvedValue({
      ok: true,
      value: { id: TASK_ID, status: 'Scheduled', rowVersion: 'rv-2', shortageWarnings: [] },
    } satisfies CareTaskResult<CreateCareTaskResponseDto>);
    loadRows = vi.fn().mockResolvedValue({
      ok: true,
      value: {
        options: [{ id: ROW_ID, zoneId: ZONE_ID, name: 'Row A', label: 'Row A' }],
        truncated: false,
      },
    } satisfies CareTaskResult<{ options: PlantingRowLookupOption[]; truncated: boolean }>);
    await TestBed.configureTestingModule({
      imports: [CareTaskSchedulePanel],
      providers: [
        provideTranslateService(),
        {
          provide: AuthService,
          useValue: {
            sessionState: signal('authenticated'),
            sessionEpoch: signal(1),
            currentRole,
          },
        },
        {
          provide: CareTaskService,
          useValue: {
            orchardId: signal('orchard-fixture'),
            saving: signal(false),
            zones: signal({
              options: [{ id: ZONE_ID, name: 'Zone A', label: 'Zone A' }],
              loaded: true,
              loading: false,
              failed: false,
              truncated: false,
            }),
            inventoryItems: signal({
              options: [],
              loaded: true,
              loading: false,
              failed: false,
              truncated: false,
            }),
            loadPlantingRows: loadRows,
            searchActivePlants: vi.fn().mockResolvedValue({
              ok: true,
              value: { options: [], truncated: false },
            }),
            reloadZones: vi.fn(),
            reloadInventoryItems: vi.fn(),
            getById: vi.fn(),
            schedule,
          },
        },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(CareTaskSchedulePanel);
    fixture.componentRef.setInput('detail', TASK);
    await fixture.whenStable();
  });

  afterEach(() => {
    fixture.destroy();
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  describe('execution date edits', () => {
    let input: HTMLInputElement;
    const formatError = 'Enter a valid date in dd/mm/yyyy format.';

    beforeEach(async () => {
      fixture.componentRef.setInput('detail', {
        ...TASK,
        expectedDate: '2026-12-31',
        dueWindowStart: '2026-12-28',
        dueWindowEnd: '2027-01-02',
      });
      const controls = fixture.componentInstance['form'].controls;
      controls.executionMethod.setValue('Personal');
      controls.targetScope.setValue('Zone');
      controls.targetZoneId.setValue(ZONE_ID);
      await fixture.whenStable();
      const host: HTMLElement = fixture.nativeElement;
      const field = host.querySelector<HTMLInputElement>('#care-task-schedule-date');
      if (!field) throw new Error('Missing execution date input');
      input = field;
      expect(input.value).toBe('31/12/2026');
    });

    /**
     * Replaces the selected date without a preceding keyboard event.
     * @param text - New contents of the date field.
     * @param inputType - Browser edit operation.
     */
    function replaceDate(text: string, inputType = 'insertFromPaste'): void {
      input.select();
      if (inputType === 'insertFromPaste') {
        input.dispatchEvent(new Event('paste', { bubbles: true }));
      }
      input.value = text;
      input.dispatchEvent(new InputEvent('input', { bubbles: true, inputType }));
    }

    it('reveals a clipped date only on submit and leaves a visible error in place', async () => {
      const group = input.closest('p-datepicker')?.parentElement;
      if (!group) throw new Error('Missing date group');
      const scroll = vi.fn();
      Object.defineProperty(group, 'scrollIntoView', { value: scroll });
      const bounds = vi.spyOn(input, 'getBoundingClientRect');
      bounds.mockReturnValue(new DOMRect(0, -20, 150, 40));
      replaceDate('05/01/2027');
      await fixture.whenStable();
      expect(scroll).not.toHaveBeenCalled();
      await fixture.componentInstance['submit']();
      await fixture.whenStable();
      expect(scroll).toHaveBeenCalledTimes(1);
      bounds.mockReturnValue(new DOMRect(0, 100, 150, 40));
      await fixture.componentInstance['submit']();
      await fixture.whenStable();
      expect(scroll).toHaveBeenCalledTimes(1);
    });

    it('shows a date rejection once and keeps additional server feedback', async () => {
      const host: HTMLElement = fixture.nativeElement;
      const group = input.closest('p-datepicker')?.parentElement;
      if (!group) throw new Error('Missing date group');
      const scroll = vi.fn();
      Object.defineProperty(group, 'scrollIntoView', { value: scroll });
      vi.spyOn(input, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, -80, 150, 40));
      const date = 'Execution date must be within the scheduling window.';
      const error = {
        kind: 'validation',
        messageKey: date,
        fieldErrors: { executionDate: date },
        resourceErrors: {},
        unmappedErrors: [],
        uncertain: false,
      } as const;
      schedule.mockResolvedValueOnce({ ok: false, error });
      await fixture.componentInstance['submit']();
      await fixture.whenStable();
      expect(input.getAttribute('aria-describedby')).toBe('care-task-schedule-date-error');
      expect(host.querySelector('#care-task-schedule-date-error')?.textContent).toContain(date);
      expect(host.querySelector('form > p-message')).toBeNull();
      expect(scroll).toHaveBeenCalledTimes(1);

      schedule.mockResolvedValueOnce({
        ok: false,
        error: { ...error, unmappedErrors: ['Additional feedback'] },
      });
      await fixture.componentInstance['submit']();
      await fixture.whenStable();
      expect(host.querySelector('form > p-message')?.textContent).toContain('Additional feedback');
    });

    it('keeps an out-of-window paste after Tab and rejects submission', async () => {
      replaceDate('05/01/2027');
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
      input.dispatchEvent(new FocusEvent('blur'));
      await fixture.whenStable();
      expect(input.value).toBe('05/01/2027');
      expect(fixture.componentInstance.hasUnsavedChanges()).toBe(true);
      await fixture.componentInstance['submit']();
      expect(schedule).not.toHaveBeenCalled();
      expect(input.getAttribute('aria-invalid')).toBe('true');
    });

    it.each([
      [null, '2027-01-02'],
      ['2026-12-28', null],
      ['2026-12-28', '2027-02-29'],
      ['2026-12-28T00:00:00Z', '2027-01-02'],
      ['2027-01-03', '2027-01-02'],
    ])('blocks invalid bounds %s to %s on reload', async (dueWindowStart, dueWindowEnd) => {
      replaceDate('31/12/2026');
      fixture.componentRef.setInput('detail', { ...TASK, dueWindowStart, dueWindowEnd });
      await fixture.whenStable();
      expect(input.disabled).toBe(true);
      expect(input.value).toBe('31/12/2026');
      expect(fixture.componentInstance['errorFor']('executionDate')).toContain('Reload');
      await fixture.componentInstance['submit']();
      expect(schedule).not.toHaveBeenCalled();
    });

    it('preserves an edited day and rejects it after a narrower window arrives', async () => {
      replaceDate('31/12/2026');
      fixture.componentRef.setInput('detail', {
        ...TASK,
        dueWindowEnd: '2026-12-30',
        expectedDate: '2026-12-29',
        rowVersion: 'rv-narrow',
      });
      await fixture.whenStable();
      expect(input.value).toBe('31/12/2026');
      expect(input.getAttribute('aria-invalid')).toBe('true');
      await fixture.componentInstance['submit']();
      expect(schedule).not.toHaveBeenCalled();
    });

    it('checks Vietnam midnight again before sending a one-day arrangement', async () => {
      fixture.componentRef.setInput('detail', {
        ...TASK,
        dueWindowEnd: '2026-12-21',
        expectedDate: '2026-12-21',
      });
      await fixture.whenStable();
      expect(input.value).toBe('21/12/2026');
      vi.setSystemTime(new Date('2026-12-21T17:00:00Z'));
      await fixture.componentInstance['submit']();
      expect(schedule).not.toHaveBeenCalled();
      expect(fixture.componentInstance['errorFor']('executionDate')).toContain('adjust');
    });

    it.each(['28/12/2026', '02/01/2027'])('accepts the inclusive boundary %s', async (date) => {
      replaceDate(date);
      await fixture.componentInstance['submit']();
      expect(schedule.mock.calls[0]?.[1]).toMatchObject({
        executionDate: date.split('/').reverse().join('-'),
      });
    });

    it('submits a leap day immediately after insertText without keydown', async () => {
      fixture.componentRef.setInput('detail', { ...TASK, dueWindowEnd: '2028-02-29' });
      await fixture.whenStable();
      replaceDate('29/02/2028', 'insertText');
      await fixture.componentInstance['submit']();
      expect(schedule.mock.calls[0]?.[1]).toMatchObject({ executionDate: '2028-02-29' });
    });

    it.each([
      ['20/12/2026', 'Execution date cannot be in the past.'],
      ['29/02/2027', formatError],
      ['29/02/2100', formatError],
      ['31/04/2027', formatError],
      ['5/01/2027', formatError],
      ['05/01/27', formatError],
      ['2027-01-05', formatError],
      ['01/01/2101', formatError],
      ['', 'Please select an execution date.'],
    ])('blocks "%s" immediately and after blur', async (text, message) => {
      replaceDate(text, text ? 'insertFromPaste' : 'deleteContentBackward');
      await fixture.componentInstance['submit']();
      expect(schedule).not.toHaveBeenCalled();
      input.dispatchEvent(new FocusEvent('blur'));
      await fixture.whenStable();
      expect(input.value).toBe(text);
      expect(input.getAttribute('aria-describedby')).toBe('care-task-schedule-date-error');
      const error = document.getElementById('care-task-schedule-date-error');
      expect(error?.textContent).toContain(message);
      await fixture.componentInstance['submit']();
      expect(schedule).not.toHaveBeenCalled();
    });

    it('allows typing today in Vietnam one character at a time', async () => {
      fixture.componentRef.setInput('detail', TASK);
      await fixture.whenStable();
      input.value = '';
      for (const key of '21/12/2026') {
        input.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
        input.value += key;
        input.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText' }));
        await fixture.whenStable();
      }
      await fixture.componentInstance['submit']();
      expect(schedule.mock.calls[0]?.[1]).toMatchObject({ executionDate: '2026-12-21' });
    });

    it('accepts a calendar selection after invalid input and honors the clear icon', async () => {
      replaceDate('31/02/2027');
      input.dispatchEvent(new FocusEvent('focus'));
      await fixture.whenStable();
      // PrimeNG uses zero-based months in calendar cell keys.
      document.querySelector<HTMLElement>('[data-date="2026-11-30"]')?.click();
      await fixture.whenStable();
      expect(input.value).toBe('30/12/2026');
      const date = fixture.componentInstance['form'].controls.executionDate;
      expect(date.valid).toBe(true);
      const clear = input.closest('p-datepicker')?.querySelector('[data-p-icon="times"]');
      clear?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      expect(date.hasError('required')).toBe(true);
      await fixture.componentInstance['submit']();
      expect(schedule).not.toHaveBeenCalled();
    });

    it.each(['05/01/2027', ''])('keeps "%s" through a conflict reload', async (text) => {
      fixture.componentRef.setInput('detail', TASK);
      await fixture.whenStable();
      const comp = fixture.componentInstance;
      schedule.mockResolvedValueOnce({
        ok: false,
        error: {
          kind: 'conflict',
          messageKey: 'Conflict',
          fieldErrors: {},
          resourceErrors: {},
          unmappedErrors: [],
          uncertain: false,
        },
      } satisfies CareTaskResult<CreateCareTaskResponseDto>);
      const latest = { ...TASK, rowVersion: 'rv-new', expectedDate: '2027-01-09' };
      const getById = vi.mocked(TestBed.inject(CareTaskService).getById);
      getById.mockResolvedValue({ ok: true, value: latest });
      comp.refreshed.subscribe((detail) => fixture.componentRef.setInput('detail', detail));
      replaceDate('05/01/2027');
      await comp['submit']();
      expect(comp['reloadNeeded']()).toBe(true);
      if (!text) replaceDate('', 'deleteContentBackward');
      await comp['reloadLatest']();
      await fixture.whenStable();
      expect(comp.detail().rowVersion).toBe('rv-new');
      expect(input.value).toBe(text);
      await comp['submit']();
      if (text) {
        expect(schedule.mock.calls[1]?.[1]).toMatchObject({
          executionDate: '2027-01-05',
          rowVersion: 'rv-new',
        });
      } else {
        expect(schedule).toHaveBeenCalledTimes(1);
      }
    });
  });

  it('updates a pristine date independently of other edits and respects clearing', async () => {
    const comp = fixture.componentInstance;
    const controls = comp['form'].controls;
    fixture.componentRef.setInput('detail', { ...TASK, expectedDate: '2099-03-01' });
    await fixture.whenStable();
    expect(controls.executionDate.value).toEqual(new Date(2099, 2, 1));
    expect(comp.hasUnsavedChanges()).toBe(false);
    controls.notes.setValue('Draft');
    controls.notes.markAsDirty();
    fixture.componentRef.setInput('detail', { ...TASK, expectedDate: '2099-03-02' });
    await fixture.whenStable();
    expect(controls.executionDate.value).toEqual(new Date(2099, 2, 2));
    expect(controls.notes.value).toBe('Draft');

    controls.executionDate.markAsDirty();
    controls.executionDate.setValue(null);
    fixture.componentRef.setInput('detail', { ...TASK, expectedDate: '2099-03-03' });
    await fixture.whenStable();
    expect(controls.executionDate.value).toBeNull();
    expect(controls.executionDate.hasError('required')).toBe(true);
    expect(schedule).not.toHaveBeenCalled();
  });

  it.each(['2001-01-01', '2099-02-29', '2099-03-01T00:00:00Z', null])(
    'removes an obsolete suggestion when the latest expected date is %s',
    async (expectedDate) => {
      fixture.componentRef.setInput('detail', { ...TASK, expectedDate: '2099-03-01' });
      await fixture.whenStable();
      fixture.componentRef.setInput('detail', { ...TASK, expectedDate });
      await fixture.whenStable();
      expect(fixture.componentInstance['form'].controls.executionDate.value).toBeNull();
    },
  );

  it('requires scope then zone before showing row or plant inputs and preserves independent entries', async () => {
    const comp = fixture.componentInstance;
    const host: HTMLElement = fixture.nativeElement;
    const form = comp['form'];
    const date = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000);
    form.controls.executionDate.setValue(date);
    form.controls.executionMethod.setValue('Personal');
    expect(host.querySelector('#care-task-schedule-zone-fields')?.hasAttribute('inert')).toBe(true);
    expect(host.querySelector('#care-task-schedule-row-fields')?.hasAttribute('inert')).toBe(true);
    expect(host.querySelector('#care-task-schedule-plant-fields')?.hasAttribute('inert')).toBe(
      true,
    );
    expect(host.querySelector('#care-task-schedule-date')?.closest('[inert]')).toBeNull();
    form.controls.targetScope.setValue('Row');
    await fixture.whenStable();
    expect(host.querySelector('#care-task-schedule-zone-fields')?.hasAttribute('inert')).toBe(
      false,
    );
    await comp['submit']();
    await fixture.whenStable();
    expect(schedule).not.toHaveBeenCalled();
    expect(comp['errorFor']('targetZoneId')).not.toBeNull();
    expect(comp['errorFor']('targetRowId')).toBeNull();
    expect(host.querySelector('#care-task-schedule-row-fields')?.hasAttribute('inert')).toBe(true);
    expect(host.querySelector('#care-task-schedule-row-error')).toBeNull();
    form.controls.targetZoneId.setValue(ZONE_ID);
    await fixture.whenStable();
    expect(host.querySelector('#care-task-schedule-row-fields')?.hasAttribute('inert')).toBe(false);
    expect(comp['errorFor']('targetRowId')).toBeNull();
    await comp['submit']();
    await fixture.whenStable();
    expect(schedule).not.toHaveBeenCalled();
    expect(host.querySelector('#care-task-schedule-row')?.getAttribute('aria-describedby')).toBe(
      'care-task-schedule-row-error',
    );
    expect(host.querySelector('#care-task-schedule-row-error')).not.toBeNull();
    form.controls.targetRowId.setValue(ROW_ID);
    form.controls.targetZoneId.setValue(null);
    await fixture.whenStable();
    expect(form.controls.targetRowId.value).toBeNull();
    expect(form.controls.targetRowId.touched).toBe(false);
    expect(comp['errorFor']('targetRowId')).toBeNull();
    expect(host.querySelector('#care-task-schedule-row-fields')?.hasAttribute('inert')).toBe(true);
    expect(host.querySelector('#care-task-schedule-row-error')).toBeNull();
    form.controls.targetScope.setValue('Plant');
    await fixture.whenStable();
    expect(host.querySelector('#care-task-schedule-plant-fields')?.hasAttribute('inert')).toBe(
      true,
    );
    form.controls.targetZoneId.setValue(ZONE_ID);
    await fixture.whenStable();
    expect(host.querySelector('#care-task-schedule-plant-fields')?.hasAttribute('inert')).toBe(
      false,
    );
    expect(form.controls.executionDate.value).toBe(date);
    expect(form.controls.executionMethod.value).toBe('Personal');
  });

  it('ignores stale target lookup results after the zone changes and clears', async () => {
    const comp = fixture.componentInstance;
    const deferred: {
      resolve?: (
        result: CareTaskResult<{ options: PlantingRowLookupOption[]; truncated: boolean }>,
      ) => void;
    } = {};
    loadRows.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          deferred.resolve = resolve;
        }),
    );
    comp['form'].controls.targetScope.setValue('Row');
    comp['form'].controls.targetZoneId.setValue(ZONE_ID);
    comp['form'].controls.targetZoneId.setValue(OTHER_ZONE_ID);
    await fixture.whenStable();
    comp['form'].controls.targetZoneId.setValue(null);
    deferred.resolve?.({
      ok: true,
      value: {
        options: [{ id: ROW_ID, zoneId: ZONE_ID, name: 'Old row', label: 'Old row' }],
        truncated: true,
      },
    });
    await fixture.whenStable();
    expect(comp['rows']()).toEqual([]);
    expect(comp['lookupBusy']()).toBe(false);
    expect(comp['lookupMore']()).toBe(false);
    expect(comp['lookupError']()).toBeNull();
    expect(comp['form'].controls.targetRowId.value).toBeNull();
  });

  it('saves the same task with active scope fields only and keeps the owner permission guard', async () => {
    const comp = fixture.componentInstance;
    const form = comp['form'];
    form.controls.executionDate.setValue(new Date(Date.now() + 2 * 24 * 60 * 60 * 1000));
    form.controls.executionMethod.setValue('Personal');
    form.controls.targetScope.setValue('Row');
    form.controls.targetZoneId.setValue(ZONE_ID);
    await fixture.whenStable();
    form.controls.targetRowId.setValue(ROW_ID);
    currentRole.set('CooperativeManager');
    await comp['submit']();
    expect(schedule).not.toHaveBeenCalled();
    currentRole.set('OrchardOwner');
    await comp['submit']();
    expect(schedule).toHaveBeenCalledTimes(1);
    expect(schedule).toHaveBeenCalledWith(
      TASK_ID,
      expect.objectContaining({
        rowVersion: 'rv-1',
        targetScope: 'Row',
        targetRowId: ROW_ID,
        executionMethod: 'Personal',
      }),
      [],
      expect.any(Function),
    );
    expect(schedule.mock.calls[0]?.[1]).not.toHaveProperty('targetPlantId');
    expect(schedule.mock.calls[0]?.[1]).not.toHaveProperty('specificPlantIds');
    expect(schedule.mock.calls[0]?.[1]).not.toHaveProperty('plannedResources');
  });

  it('opens resource customization separately and clears its submission feedback on collapse', async () => {
    const comp = fixture.componentInstance;
    const host: HTMLElement = fixture.nativeElement;
    const group = host.querySelector('#care-task-schedule-resource-fields');
    expect(group).not.toBeNull();
    expect(group?.hasAttribute('inert')).toBe(true);
    comp['form'].controls.customizeResources.setValue(true);
    await fixture.whenStable();
    expect(group?.hasAttribute('inert')).toBe(false);
    expect(group?.classList.contains('duration-200')).toBe(true);
    expect(group?.classList.contains('motion-reduce:transition-none')).toBe(true);
    const editor = fixture.debugElement
      .query(By.directive(CareTaskPlannedResourcesEditor))
      .injector.get(CareTaskPlannedResourcesEditor);
    editor.addResourceRow();
    comp['form'].controls.executionDate.setValue(new Date(Date.now() + 2 * 24 * 60 * 60 * 1000));
    comp['form'].controls.executionMethod.setValue('Personal');
    comp['form'].controls.targetScope.setValue('Zone');
    comp['form'].controls.targetZoneId.setValue(ZONE_ID);
    await comp['submit']();
    await fixture.whenStable();
    expect(schedule).not.toHaveBeenCalled();
    expect(comp['resourcesSubmitted']()).toBe(true);
    expect(group?.querySelector('[aria-invalid="true"]')).not.toBeNull();
    comp['form'].controls.customizeResources.setValue(false);
    await fixture.whenStable();
    expect(group?.hasAttribute('inert')).toBe(true);
    expect(comp['resourcesSubmitted']()).toBe(false);
    expect(host.querySelector('app-care-task-planned-resources-editor')).toBeNull();
    expect(comp['resources'].length).toBe(1);
    expect(comp['resources'].touched).toBe(false);
    await comp['submit']();
    expect(schedule).toHaveBeenCalledTimes(1);
    expect(schedule.mock.calls[0]?.[1]).not.toHaveProperty('plannedResources');
    comp['form'].controls.customizeResources.setValue(true);
    await fixture.whenStable();
    expect(comp['resources'].length).toBe(1);
    expect(group?.querySelector('[aria-invalid="true"]')).toBeNull();
  });
});
