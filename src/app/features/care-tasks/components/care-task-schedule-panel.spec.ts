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
  });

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
