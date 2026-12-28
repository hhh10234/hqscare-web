import { LanguageService } from '@core/i18n/language.service';
import { MessageService } from 'primeng/api';
import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormGroupDirective } from '@angular/forms';
import { By } from '@angular/platform-browser';
import { ActivatedRoute, convertToParamMap, ParamMap, provideRouter } from '@angular/router';
import { CareTaskDetailResponse as CareTaskDetailDto } from '@api/models/care-task-detail-response';
import { CareTaskTargetScope } from '@api/models/care-task-target-scope';
import { CreateCareTaskResponse as CreateCareTaskResponseDto } from '@api/models/create-care-task-response';
import { CropSeasonDetailResponse as CropSeasonDetailDto } from '@api/models/crop-season-detail-response';
import { AuthService } from '@core/auth/auth.service';
import { AppMissingTranslationHandler } from '@core/i18n/app-missing-translation.handler';
import {
  MissingTranslationHandler,
  provideTranslateService,
  TranslateService,
} from '@ngx-translate/core';
import { formatLocalDate } from '@shared/utils/calendar-date.util';
import { of, BehaviorSubject, firstValueFrom } from 'rxjs';
import {
  CareTaskOrchardState,
  CareTaskResult,
  CropSeasonLookupOption,
} from '@core/care-tasks/models/care-task.model';
import { ZoneLookupOption } from '@core/crop-seasons/models/crop-season.model';
import {
  InventoryItemLookupOption,
  LookupCollectionState,
} from '@core/variety-lifecycles/models/variety-lifecycle.model';
import { CareTaskPlannedResourcesEditor } from '@app/composition/care-tasks/care-task-planned-resources-editor';
import { CareTaskService } from '../services/care-task.service';
import { parseCareTaskError } from '../utils/care-task-error.util';
import { CareTaskDetail } from './care-task-detail';

const TASK_ID = '11111111-1111-4111-8111-111111111111';
const ZONE_ID = '22222222-2222-4222-8222-222222222222';
const SEASON_ID = '33333333-3333-4333-8333-333333333333';
const STAGE_ID = '44444444-4444-4444-8444-444444444444';
const EXP_ID = '55555555-5555-4555-8555-555555555555';
const ITEM_ID = '66666666-6666-4666-8666-666666666666';
const ORCHARD_ID = '00000000-0000-4000-8000-000000000001';
const ROW_ID = '77777777-7777-4777-8777-777777777777';
const PLANT_ID = '88888888-8888-4888-8888-888888888888';

/**
 * Builds a complete `CareTaskDetailDto` fixture for detail workflow tests.
 *
 * @param overrides - Partial field overrides applied on top of defaults.
 * @returns {CareTaskDetailDto} Care task detail DTO.
 */
function makeDetail(overrides: Partial<CareTaskDetailDto> = {}): CareTaskDetailDto {
  return {
    id: TASK_ID,
    memberOrchardId: ORCHARD_ID,
    taskType: 'RoutineCare',
    status: 'Scheduled',
    targetScope: 'Zone',
    targetZoneId: ZONE_ID,
    targetRowId: null,
    targetPlantId: null,
    specificPlantIds: [],
    executionDate: '2026-12-10',
    executionMethod: 'Worker',
    workInstructions: 'Spray evenly',
    notes: 'Initial note',
    cropSeasonId: SEASON_ID,
    cropSeasonStageId: STAGE_ID,
    expectedCareId: EXP_ID,
    dueWindowStart: '2000-01-01',
    dueWindowEnd: '2100-12-31',
    findingId: null,
    chosenTreatment: null,
    cycleIntervalDays: null,
    isOverdue: false,
    resources: [
      {
        inventoryItemId: ITEM_ID,
        inventoryItemName: 'NPK 16-16-8',
        itemType: 'ConsumableMaterial',
        plannedQuantity: 10,
        reservedQuantity: 8,
        shortageQuantity: 2,
        isShortage: true,
        unitName: 'kg',
      },
    ],
    rowVersion: 'rv-1',
    ...overrides,
  };
}

/**
 * Builds a pending care task with distinct expected date and due date.
 *
 * @param canSchedule - Permission returned by the backend.
 * @returns {CareTaskDetailDto} Pending care task.
 */
function makePending(canSchedule = true): CareTaskDetailDto {
  return makeDetail({
    status: 'PendingScheduling',
    canSchedule,
    executionDate: null,
    executionMethod: null,
    targetScope: null,
    targetZoneId: null,
    expectedDate: '2001-12-01',
    resources: [],
  });
}

/**
 * Returns a local `Date` strictly in the future relative to Vietnam timezone (`UTC+7`).
 *
 * @returns {Date} Future local Date instance.
 */
function futureDate(): Date {
  const tomorrow = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000);
  return new Date(tomorrow.getFullYear(), tomorrow.getMonth(), tomorrow.getDate());
}

describe('CareTaskDetail', () => {
  let fixture: ComponentFixture<CareTaskDetail>;
  let paramMapSubject: BehaviorSubject<ParamMap>;
  let orchardState: ReturnType<typeof signal<CareTaskOrchardState>>;
  let saving: ReturnType<typeof signal<boolean>>;
  let uploadingPhotos: ReturnType<typeof signal<boolean>>;
  let zones: ReturnType<typeof signal<LookupCollectionState<ZoneLookupOption>>>;
  let allCropSeasons: ReturnType<typeof signal<LookupCollectionState<CropSeasonLookupOption>>>;
  let inventoryItems: ReturnType<typeof signal<LookupCollectionState<InventoryItemLookupOption>>>;
  let orchardId: ReturnType<typeof signal<string>>;
  let currentRole: ReturnType<typeof signal<string>>;

  let ensureOrchardReadySpy: ReturnType<typeof vi.fn>;
  let getByIdSpy: ReturnType<typeof vi.fn>;
  let getCropSeasonByIdSpy: ReturnType<typeof vi.fn>;
  let updateDetailsSpy: ReturnType<typeof vi.fn>;
  let updateNotesSpy: ReturnType<typeof vi.fn>;
  let rescheduleSpy: ReturnType<typeof vi.fn>;
  let cancelSpy: ReturnType<typeof vi.fn>;
  let scheduleSpy: ReturnType<typeof vi.fn>;
  let loadRowsSpy: ReturnType<typeof vi.fn>;
  let searchPlantsSpy: ReturnType<typeof vi.fn>;

  /**
   * Configures TestBed and mounts `CareTaskDetail` with initial route `:id`.
   *
   * @param initialId - Route `:id` string under test.
   * @param initialTask - Care task payload returned by `getById`.
   * @param activeInvitation - Whether the initial task has an active invitation.
   * @returns {Promise<void>} Resolves once initial data settles.
   */
  async function mountDetail(
    initialId: string = TASK_ID,
    initialTask: CareTaskDetailDto = makeDetail(),
    activeInvitation = false,
  ): Promise<void> {
    paramMapSubject = new BehaviorSubject<ParamMap>(convertToParamMap({ id: initialId }));
    orchardState = signal<CareTaskOrchardState>('ready');
    saving = signal(false);
    uploadingPhotos = signal(false);
    orchardId = signal(ORCHARD_ID);
    currentRole = signal('OrchardOwner');
    zones = signal<LookupCollectionState<ZoneLookupOption>>({
      options: [{ id: ZONE_ID, name: 'Zone Alpha', label: 'Zone Alpha' }],
      loading: false,
      failed: false,
      truncated: false,
      loaded: true,
    });
    allCropSeasons = signal<LookupCollectionState<CropSeasonLookupOption>>({
      options: [
        {
          id: SEASON_ID,
          name: 'Winter-Spring 2026',
          zoneName: 'Zone Alpha',
          status: 'Active',
          label: 'Winter-Spring 2026 · Zone Alpha',
        },
      ],
      loading: false,
      failed: false,
      truncated: false,
      loaded: true,
    });
    inventoryItems = signal<LookupCollectionState<InventoryItemLookupOption>>({
      options: [
        {
          id: ITEM_ID,
          name: 'NPK 16-16-8',
          stockUnitName: 'kg',
          label: 'NPK 16-16-8 (kg)',
        },
      ],
      loading: false,
      failed: false,
      truncated: false,
      loaded: true,
    });

    ensureOrchardReadySpy = vi.fn().mockResolvedValue('orchard-1');
    getByIdSpy = vi.fn().mockResolvedValue({
      ok: true,
      value: initialTask,
    } satisfies CareTaskResult<CareTaskDetailDto>);
    getCropSeasonByIdSpy = vi.fn().mockResolvedValue({
      ok: true,
      value: {
        id: SEASON_ID,
        memberOrchardId: '00000000-0000-4000-8000-000000000001',
        seasonName: 'Winter-Spring 2026',
        zoneId: ZONE_ID,
        zoneName: 'Zone Alpha',
        varietyId: 'v-1',
        varietyName: 'Ri6 Durian',
        status: 'Active',
        startDate: '2026-10-01',
        endDate: '2027-03-31',
        hasCarePlan: true,
        stages: [
          {
            stageId: STAGE_ID,
            stageName: 'Flowering',
            stageOrder: 1,
            status: 'Active',
            startDate: '2026-11-01',
            expectedReviewDate: '2026-12-31',
            expectedCares: [
              {
                expectedCareId: EXP_ID,
                careType: 'Foliar spray',
                recurrence: 'OneTime',
                expectedDate: '2026-12-01',
              },
            ],
          },
        ],
      } satisfies CropSeasonDetailDto,
    });
    updateDetailsSpy = vi.fn().mockResolvedValue({
      ok: true,
      value: { id: TASK_ID, rowVersion: 'rv-2', shortageWarnings: [] },
    });
    updateNotesSpy = vi.fn().mockResolvedValue({
      ok: true,
      value: { id: TASK_ID, notes: 'Updated notes', rowVersion: 'rv-2' },
    });
    rescheduleSpy = vi.fn().mockResolvedValue({
      ok: true,
      value: { id: TASK_ID, executionDate: '2026-12-20', rowVersion: 'rv-2' },
    });
    cancelSpy = vi.fn().mockResolvedValue({
      ok: true,
      value: {
        id: TASK_ID,
        status: 'Cancelled',
        cancellationReason: 'Rainstorm',
        rowVersion: 'rv-2',
      },
    });
    scheduleSpy = vi.fn().mockResolvedValue({
      ok: true,
      value: { id: TASK_ID, status: 'Scheduled', rowVersion: 'rv-2', shortageWarnings: [] },
    } satisfies CareTaskResult<CreateCareTaskResponseDto>);
    loadRowsSpy = vi.fn().mockResolvedValue({
      ok: true,
      value: { options: [{ id: ROW_ID, label: 'Row 1' }], truncated: false },
    });
    searchPlantsSpy = vi.fn().mockResolvedValue({
      ok: true,
      value: { options: [{ id: PLANT_ID, label: 'Plant 1', zoneId: ZONE_ID }], truncated: false },
    });

    await TestBed.configureTestingModule({
      imports: [CareTaskDetail],
      providers: [
        provideRouter([]),
        MessageService,
        {
          provide: LanguageService,
          useValue: {
            waitForSettlement: () => of({ status: 'target-success', lang: 'en', requestId: 1 }),
          },
        },
        provideTranslateService({
          missingTranslationHandler: {
            provide: MissingTranslationHandler,
            useClass: AppMissingTranslationHandler,
          },
        }),
        {
          provide: ActivatedRoute,
          useValue: {
            paramMap: paramMapSubject.asObservable(),
          },
        },
        {
          provide: AuthService,
          useValue: {
            currentRole,
            sessionState: signal('authenticated'),
            sessionEpoch: signal(1),
          },
        },
        {
          provide: CareTaskService,
          useValue: {
            orchardId,
            orchardState,
            saving,
            uploadingPhotos,
            zones,
            allCropSeasons,
            inventoryItems,
            ensureOrchardReady: ensureOrchardReadySpy,
            ensureZones: vi.fn().mockResolvedValue(undefined),
            ensureAllCropSeasons: vi.fn().mockResolvedValue(undefined),
            ensureInventoryItems: vi.fn().mockResolvedValue(undefined),
            reloadInventoryItems: vi.fn().mockResolvedValue(undefined),
            getById: getByIdSpy,
            getCropSeasonById: getCropSeasonByIdSpy,
            updateDetails: updateDetailsSpy,
            updateNotes: updateNotesSpy,
            reschedule: rescheduleSpy,
            cancel: cancelSpy,
            schedule: scheduleSpy,
            loadPlantingRows: loadRowsSpy,
            searchActivePlants: searchPlantsSpy,
            startTask: vi.fn().mockResolvedValue({
              ok: true,
              value: { id: TASK_ID, status: 'InProgress', rowVersion: 'rv-2' },
            }),
            getProgressUpdates: vi.fn().mockResolvedValue({
              ok: false,
              error: { kind: 'error' },
            }),
            uploadPhoto: vi.fn().mockResolvedValue({
              ok: false,
              error: {
                kind: 'discarded',
                messageKey: '',
                fieldErrors: {},
                resourceErrors: {},
                unmappedErrors: [],
                uncertain: false,
              },
            }),
            getPhotoBlob: vi.fn().mockResolvedValue({
              ok: true,
              value: new Blob([], { type: 'image/jpeg' }),
            }),
            completeTask: vi.fn().mockResolvedValue({
              ok: true,
              value: { id: TASK_ID, status: 'Completed', rowVersion: 'rv-2' },
            }),
            reworkTask: vi.fn().mockResolvedValue({
              ok: true,
              value: { id: TASK_ID, status: 'InProgress', rowVersion: 'rv-2' },
            }),
            verifyTask: vi.fn().mockResolvedValue({
              ok: true,
              value: { id: TASK_ID, status: 'Verified', rowVersion: 'rv-2' },
            }),
            getWorkerInvitation: vi.fn().mockResolvedValue(
              activeInvitation
                ? {
                    ok: true,
                    value: {
                      taskId: initialTask.id,
                      invitationUrl: 'https://portal.hqscare.local/inv',
                      generation: 1,
                      invitationActive: true,
                      rowVersion: initialTask.rowVersion,
                    },
                  }
                : {
                    ok: false,
                    error: {
                      kind: 'invitationNotFound',
                      messageKey: 'No active worker invitation exists for this care task.',
                      errorCode: 'WorkerPortal.InvitationNotFound',
                      fieldErrors: {},
                      resourceErrors: {},
                      unmappedErrors: [],
                      uncertain: false,
                    },
                  },
            ),
            createOrReturnWorkerInvitation: vi.fn().mockResolvedValue({
              ok: true,
              value: {
                taskId: TASK_ID,
                invitationUrl: 'https://portal.hqscare.local/inv',
                generation: 1,
                invitationActive: true,
                rowVersion: 'rv-2',
              },
            }),
            revokeWorkerInvitation: vi.fn().mockResolvedValue({
              ok: true,
              value: { taskId: TASK_ID, invitationActive: false, rowVersion: 'rv-2' },
            }),
            getWorkerRejoinRequests: vi.fn().mockResolvedValue({
              ok: true,
              value: {
                page: {
                  items: [],
                  metadata: {
                    pageNumber: 1,
                    pageSize: 10,
                    totalCount: 0,
                    totalPages: 0,
                    hasPreviousPage: false,
                    hasNextPage: false,
                  },
                },
                taskRowVersion: 'rv-1',
              },
            }),
            reserveWorkerRejoinAdmission: vi.fn().mockResolvedValue({
              ok: true,
              value: {
                reservationId: 'res-1',
                taskId: TASK_ID,
                admissionReceiptId: 'rcpt-1',
                status: 'Active',
                expiresAt: '2099-01-01T00:00:00Z',
                taskRowVersion: 'rv-2',
              },
            }),
            approveWorkerRejoinRequest: vi.fn().mockResolvedValue({
              ok: true,
              value: {
                requestId: 'req-1',
                status: 'Approved',
                requestRowVersion: 'rrv-2',
                taskRowVersion: 'rv-2',
              },
            }),
            denyWorkerRejoinRequest: vi.fn().mockResolvedValue({
              ok: true,
              value: {
                requestId: 'req-1',
                status: 'Denied',
                requestRowVersion: 'rrv-2',
                taskRowVersion: 'rv-2',
              },
            }),
            getLaborCost: vi.fn().mockResolvedValue({
              ok: true,
              value: {
                taskId: TASK_ID,
                taskType: 'RoutineCare',
                status: 'Scheduled',
                executionMethod: 'Worker',
                executionDate: '2026-12-10',
                startedAt: null,
                completedAt: null,
                verifiedAt: null,
                totalLaborCost: null,
                laborCostNote: null,
                rowVersion: 'rv-1',
                workers: [],
              },
            }),
          },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(CareTaskDetail);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  it('localizes the stage status and recurrence without translating a custom action name', async () => {
    await mountDetail();
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('vi', {
      Active: 'Đang thực hiện',
      'One-time': 'Một lần',
      'Foliar spray': 'Unwanted name translation',
      '{{name}} ({{status}})': '{{name}} ({{status}})',
      '{{name}} ({{details}})': '{{name}} ({{details}})',
    });
    await firstValueFrom(translate.use('vi'));
    await fixture.whenStable();

    const host: HTMLElement = fixture.nativeElement;
    expect(host.textContent).toContain('1. Flowering (Đang thực hiện)');
    expect(host.textContent).toContain('Foliar spray (01/12/2026 · Một lần)');
    expect(host.textContent).not.toContain('Unwanted name translation');
  });

  /**
   * Gets the form directive from the mounted schedule editor.
   *
   * @returns {FormGroupDirective} Schedule form directive.
   */
  function scheduleForm(): FormGroupDirective {
    return fixture.debugElement
      .query(By.css('app-care-task-schedule-panel form'))
      .injector.get(FormGroupDirective);
  }

  /**
   * Fills the editable fields for a valid schedule.
   *
   * @param scope - Target scope under test.
   * @param date - Date selected by the owner.
   * @returns {void}
   */
  function fillSchedule(scope: CareTaskTargetScope, date: Date): void {
    const form = scheduleForm().form;
    form.get('executionDate')?.setValue(date);
    form.get('executionMethod')?.setValue(scope === 'Row' ? 'Worker' : 'Personal');
    form.get('targetScope')?.setValue(scope);
    form.get('targetZoneId')?.setValue(ZONE_ID);
    if (scope === 'Row') form.get('targetRowId')?.setValue(ROW_ID);
    if (scope === 'Plant') form.get('targetPlantId')?.setValue(PLANT_ID);
    if (scope === 'SpecificPlants') form.get('specificPlantIds')?.setValue([PLANT_ID]);
  }

  /**
   * Dispatches a submit event through the mounted Angular form.
   *
   * @returns {void}
   */
  function submitSchedule(): void {
    const el: HTMLElement = fixture.debugElement.query(
      By.css('app-care-task-schedule-panel form'),
    ).nativeElement;
    el.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  }

  it('shows the linked name and window before and after a save on the last permitted day', async () => {
    const metadata = {
      careActionName: 'Watering',
      expectedDate: '2099-04-15',
      dueWindowStart: '2099-04-14',
      dueWindowEnd: '2099-04-16',
    };
    await mountDetail(TASK_ID, { ...makePending(), ...metadata });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('vi', { Watering: 'Unwanted translation' });
    await firstValueFrom(translate.use('vi'));
    await fixture.whenStable();
    const host: HTMLElement = fixture.nativeElement;
    expect(host.textContent).toContain('Watering');
    expect(host.textContent).toContain('15/04/2099');
    expect(host.textContent?.replace(/\s+/g, ' ')).toContain('14/04/2099 – 16/04/2099');
    expect(scheduleForm().form.get('executionDate')?.value).toEqual(new Date(2099, 3, 15));
    expect(scheduleSpy).not.toHaveBeenCalled();

    fillSchedule('Zone', new Date(2099, 3, 16));
    getByIdSpy.mockResolvedValueOnce({
      ok: true,
      value: makeDetail({ ...metadata, executionDate: '2099-04-16', rowVersion: 'rv-2' }),
    });
    submitSchedule();
    await fixture.whenStable();
    expect(scheduleSpy).toHaveBeenCalledExactlyOnceWith(
      TASK_ID,
      expect.objectContaining({ executionDate: '2099-04-16' }),
      [],
      expect.any(Function),
    );
    expect(host.querySelector('app-care-task-schedule-panel')).toBeNull();
    expect(host.textContent).toContain('Watering');
    expect(host.textContent).toContain('16/04/2099');
    expect(host.textContent).toContain('15/04/2099');
    expect(host.textContent?.replace(/\s+/g, ' ')).toContain('14/04/2099 – 16/04/2099');
  });

  it('pairs each due label with exactly the available dates', async () => {
    const task = makePending(false);
    await mountDetail(TASK_ID, task);
    const host: HTMLElement = fixture.nativeElement;
    const start = '2026-12-21';
    const end = '2026-12-23';
    for (const { dueWindowStart, dueWindowEnd, expected } of [
      {
        dueWindowStart: start,
        dueWindowEnd: end,
        expected: [['Due window', '21/12/2026 – 23/12/2026']],
      },
      { dueWindowStart: start, dueWindowEnd: null, expected: [['From date', '21/12/2026']] },
      { dueWindowStart: null, dueWindowEnd: end, expected: [['Due date', '23/12/2026']] },
      { dueWindowStart: null, dueWindowEnd: null, expected: [] },
    ]) {
      fixture.componentInstance.detail.set({ ...task, dueWindowStart, dueWindowEnd });
      await fixture.whenStable();
      const dates = Array.from(host.querySelectorAll('dl dt'))
        .filter((term) => ['Due window', 'From date', 'Due date'].includes(term.textContent.trim()))
        .map((term) => [
          term.textContent.trim(),
          term.nextElementSibling?.textContent.trim().replace(/\s+/g, ' '),
        ]);
      expect(dates).toEqual(expected);
    }
  });

  it('shows a lone start date and respects the scheduling flag even when overdue', async () => {
    const task = {
      ...makePending(false),
      isOverdue: true,
      dueWindowStart: '2001-11-29',
      dueWindowEnd: null,
      careActionName: '   ',
    } satisfies CareTaskDetailDto;
    await mountDetail(TASK_ID, task);
    const host: HTMLElement = fixture.nativeElement;
    expect(host.textContent).toContain('29/11/2001');
    await vi.waitFor(() => expect(host.textContent).toContain('Foliar spray'));
    expect(host.querySelector('app-care-task-schedule-panel')).toBeNull();
    fixture.componentInstance.detail.set({ ...task, canSchedule: true });
    await fixture.whenStable();
    expect(host.querySelector('app-care-task-schedule-panel')).not.toBeNull();
    expect(scheduleForm().form.get('executionDate')?.value).toBeNull();
  });

  it('shows empty scheduling fields only for a permitted owner and keeps the lifecycle hidden', async () => {
    await mountDetail(TASK_ID, makePending());
    const host: HTMLElement = fixture.nativeElement;
    expect(host.textContent).toContain('Expected date');
    expect(host.textContent).toContain('Due window');
    expect(host.textContent).toContain('31/12/2100');
    expect(host.querySelector('app-care-task-progress-panel')).toBeNull();
    expect(host.querySelector('app-care-task-execution-panel')).toBeNull();
    expect(host.querySelector('app-care-task-verification-panel')).toBeNull();
    expect(host.querySelector('app-care-task-worker-invitation-panel')).toBeNull();
    expect(scheduleForm().form.value).toEqual(
      expect.objectContaining({
        executionDate: null,
        targetScope: null,
        executionMethod: null,
      }),
    );
    submitSchedule();
    fixture.detectChanges();
    expect(scheduleSpy).not.toHaveBeenCalled();
    expect(host.querySelector('#care-task-schedule-date-error')?.textContent).toContain(
      'Please select an execution date.',
    );

    currentRole.set('CooperativeRepresentative');
    fixture.detectChanges();
    expect(host.querySelector('app-care-task-schedule-panel')).toBeNull();

    currentRole.set('OrchardOwner');
    fixture.componentInstance.detail.set(makePending(false));
    fixture.detectChanges();
    expect(host.querySelector('app-care-task-schedule-panel')).toBeNull();
  });

  /**
   * Enters text through the DatePicker's native input and Angular value accessor.
   *
   * @param input - DatePicker input.
   * @param value - Date text to enter, or an empty value to clear it.
   */
  function enterScheduleDate(input: HTMLInputElement, value: string): void {
    input.dispatchEvent(
      new KeyboardEvent('keydown', { key: value ? '0' : 'Backspace', bubbles: true }),
    );
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }

  it('shows a required scheduling date error when a date is cleared before blur', async () => {
    await mountDetail(TASK_ID, makePending());
    const host: HTMLElement = fixture.nativeElement;
    const input = host.querySelector<HTMLInputElement>('#care-task-schedule-date');
    if (!input) throw new Error('Expected the arrangement date input to be rendered.');

    const dateControl = scheduleForm().form.get('executionDate');
    const errorId = 'care-task-schedule-date-error';
    const validDate = futureDate().toLocaleDateString('en-GB', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });

    expect(dateControl?.hasError('required')).toBe(true);
    expect(dateControl?.pristine).toBe(true);
    expect(dateControl?.untouched).toBe(true);
    expect(host.querySelector('#care-task-schedule-date-error')).toBeNull();
    expect(input.getAttribute('aria-describedby')).toBeNull();
    expect(input.classList.contains('p-invalid')).toBe(false);

    input.focus();
    enterScheduleDate(input, validDate);
    await fixture.whenStable();
    expect(dateControl?.valid).toBe(true);

    enterScheduleDate(input, '');
    await fixture.whenStable();
    expect(document.activeElement).toBe(input);
    expect(dateControl?.dirty).toBe(true);
    expect(dateControl?.untouched).toBe(true);
    expect(dateControl?.hasError('required')).toBe(true);
    expect(host.querySelector('p-message#care-task-schedule-date-error')?.textContent?.trim()).toBe(
      'Please select an execution date.',
    );
    expect(input.classList.contains('p-invalid')).toBe(true);
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(input.getAttribute('aria-describedby')).toBe(errorId);

    fixture.componentInstance.detail.set({ ...makePending(), expectedDate: '2099-03-01' });
    await fixture.whenStable();
    expect(dateControl?.value).toBeNull();
    expect(input.value).toBe('');

    enterScheduleDate(input, validDate);
    await fixture.whenStable();
    expect(dateControl?.valid).toBe(true);
    expect(host.querySelector('#care-task-schedule-date-error')).toBeNull();
    expect(input.classList.contains('p-invalid')).toBe(false);
    expect(input.getAttribute('aria-invalid')).toBe('false');
    expect(input.getAttribute('aria-describedby')).toBeNull();
    expect(scheduleSpy).not.toHaveBeenCalled();
  });

  it.each<{
    scope: CareTaskTargetScope;
    ids: Readonly<Record<string, string | string[]>>;
  }>([
    { scope: 'Zone', ids: { targetZoneId: ZONE_ID } },
    { scope: 'Row', ids: { targetRowId: ROW_ID } },
    { scope: 'Plant', ids: { targetPlantId: PLANT_ID } },
    { scope: 'SpecificPlants', ids: { targetZoneId: ZONE_ID, specificPlantIds: [PLANT_ID] } },
  ])(
    'sends only the applicable IDs for $scope and refreshes the same task',
    async ({ scope, ids }) => {
      await mountDetail(TASK_ID, makePending());
      const date = futureDate();
      fillSchedule(scope, date);
      const form = scheduleForm().form;
      const explicitEmpty = scope === 'SpecificPlants';
      form.get('customizeResources')?.setValue(explicitEmpty);
      getByIdSpy.mockResolvedValueOnce({
        ok: true,
        value: makeDetail({
          rowVersion: 'rv-2',
          targetScope: scope,
          executionMethod: scope === 'Row' ? 'Worker' : 'Personal',
        }),
      });

      submitSchedule();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(scheduleSpy).toHaveBeenCalledExactlyOnceWith(
        TASK_ID,
        {
          rowVersion: 'rv-1',
          executionDate: formatLocalDate(date),
          executionMethod: scope === 'Row' ? 'Worker' : 'Personal',
          targetScope: scope,
          workInstructions: undefined,
          notes: undefined,
          ...ids,
          ...(explicitEmpty ? { plannedResources: [] } : {}),
        },
        [],
        expect.any(Function),
      );
      if (scope === 'Row')
        expect(loadRowsSpy).toHaveBeenCalledWith(ZONE_ID, expect.any(Function), 1);
      if (scope === 'Plant' || scope === 'SpecificPlants') {
        expect(searchPlantsSpy).toHaveBeenCalledWith(
          { zoneId: ZONE_ID, searchTerm: '' },
          expect.any(Function),
        );
      }
      expect(getByIdSpy).toHaveBeenLastCalledWith(TASK_ID, expect.any(Function));
      expect(fixture.componentInstance.detail()?.rowVersion).toBe('rv-2');
      expect(fixture.componentInstance.detail()?.status).toBe('Scheduled');
      expect(fixture.debugElement.query(By.css('app-care-task-schedule-panel'))).toBeNull();
    },
  );

  it('keeps the draft after stale token and requires the owner to reload and submit again', async () => {
    await mountDetail(TASK_ID, makePending());
    const chosen = futureDate();
    fillSchedule('Zone', chosen);
    scheduleForm().form.get('executionDate')?.markAsDirty();
    scheduleForm().form.get('notes')?.setValue('Keep this draft');
    scheduleSpy.mockResolvedValueOnce({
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
    getByIdSpy
      .mockResolvedValueOnce({
        ok: true,
        value: { ...makePending(), expectedDate: '2099-05-10', rowVersion: 'rv-fresh' },
      })
      .mockResolvedValueOnce({ ok: true, value: makeDetail({ rowVersion: 'rv-2' }) });

    submitSchedule();
    await fixture.whenStable();
    fixture.detectChanges();
    submitSchedule();
    expect(scheduleSpy).toHaveBeenCalledTimes(1);

    const host: HTMLElement = fixture.nativeElement;
    const reload = Array.from(host.querySelectorAll('app-care-task-schedule-panel button')).find(
      (button) => button.textContent?.includes('Reload latest'),
    );
    expect(reload).toBeInstanceOf(HTMLButtonElement);
    if (!(reload instanceof HTMLButtonElement)) return;
    reload.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(scheduleForm().form.get('notes')?.value).toBe('Keep this draft');
    expect(scheduleSpy).toHaveBeenCalledTimes(1);

    submitSchedule();
    await fixture.whenStable();
    expect(scheduleSpy).toHaveBeenLastCalledWith(
      TASK_ID,
      expect.objectContaining({
        rowVersion: 'rv-fresh',
        executionDate: formatLocalDate(chosen),
        notes: 'Keep this draft',
      }),
      [],
      expect.any(Function),
    );
  });

  it('preserves shortage warnings after refreshing the arranged task', async () => {
    await mountDetail(TASK_ID, makePending());
    fillSchedule('Zone', futureDate());
    const shortageWarnings = [{ inventoryItemId: ITEM_ID, shortageQuantity: 2 }];
    scheduleSpy.mockResolvedValueOnce({
      ok: true,
      value: { id: TASK_ID, status: 'Scheduled', rowVersion: 'rv-2', shortageWarnings },
    } satisfies CareTaskResult<CreateCareTaskResponseDto>);
    getByIdSpy.mockResolvedValueOnce({
      ok: true,
      value: makeDetail({ status: 'Scheduled', rowVersion: 'rv-2', resources: [] }),
    });

    submitSchedule();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(fixture.componentInstance.shortageWarnings()).toEqual(shortageWarnings);
    expect(fixture.nativeElement.textContent).toContain('Inventory shortage warning');
    expect(fixture.nativeElement.textContent).toContain('Care task scheduled.');
  });

  it('requires a reload if the server returns a successful response for another ID', async () => {
    await mountDetail(TASK_ID, makePending());
    fillSchedule('Zone', futureDate());
    scheduleSpy.mockResolvedValueOnce({
      ok: true,
      value: { id: ROW_ID, status: 'Scheduled', rowVersion: 'rv-2' },
    } satisfies CareTaskResult<CreateCareTaskResponseDto>);

    submitSchedule();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(fixture.componentInstance.detail()?.status).toBe('PendingScheduling');
    expect(fixture.componentInstance.actionBannerSuccessKey()).toBeNull();
    expect(fixture.nativeElement.textContent).toContain("Couldn't confirm the schedule status.");
    submitSchedule();
    expect(scheduleSpy).toHaveBeenCalledTimes(1);
  });

  it('ignores duplicate submit and an in-flight success after the active orchard changes', async () => {
    await mountDetail(TASK_ID, makePending());
    fillSchedule('Zone', futureDate());
    /**
     * Holds a no-op until the test captures the pending schedule response resolver.
     * @param value - Schedule result supplied when the test settles the response.
     */
    let resolveSchedule: (value: CareTaskResult<CreateCareTaskResponseDto>) => void = () =>
      undefined;
    const response = new Promise<CareTaskResult<CreateCareTaskResponseDto>>((resolve) => {
      resolveSchedule = resolve;
    });
    scheduleSpy.mockReturnValueOnce(response);
    submitSchedule();
    submitSchedule();
    expect(scheduleSpy).toHaveBeenCalledTimes(1);
    orchardId.set(ZONE_ID);

    resolveSchedule({
      ok: true,
      value: {
        id: TASK_ID,
        status: 'Scheduled',
        rowVersion: 'unexpected-success',
        shortageWarnings: [{ inventoryItemId: ITEM_ID, shortageQuantity: 2 }],
      },
    });
    await fixture.whenStable();
    fixture.detectChanges();
    expect(fixture.componentInstance.actionBannerSuccessKey()).toBeNull();
    expect(fixture.componentInstance.shortageWarnings()).toEqual([]);
    expect(fixture.componentInstance.detail()).toBeNull();
  });

  it('rejects malformed :id without invoking getById and renders invalidId state', async () => {
    await mountDetail('invalid-task-id');
    expect(fixture.componentInstance.viewState()).toBe('invalidId');
    expect(getByIdSpy).not.toHaveBeenCalled();
    expect(fixture.nativeElement.textContent).toContain('Invalid care task link');
  });

  it('renders 404 CareTask.NotFound state and shortage warning metadata', async () => {
    await mountDetail(TASK_ID, makeDetail());
    const text = fixture.nativeElement.textContent;
    expect(text).toContain('Inventory shortage warning');
    expect(text).toContain('NPK 16-16-8');
    expect(text).toContain('Winter-Spring 2026');

    getByIdSpy.mockResolvedValueOnce({
      ok: false,
      error: {
        kind: 'notFound',
        messageKey: 'Care task not found.',
        fieldErrors: {},
        resourceErrors: {},
        unmappedErrors: [],
        uncertain: false,
      },
    });
    await fixture.componentInstance.onRetry();
    fixture.detectChanges();
    expect(fixture.componentInstance.viewState()).toBe('notFound');
  });

  it('keeps worker reports and verification independent of a failed progress request', async () => {
    const task = makeDetail({
      executionMethod: 'Worker',
      status: 'Completed',
      currentCompletion: {
        completedAt: '2026-12-20T18:00:00Z',
        completionNotes: 'Watered all rows',
        photos: [],
      },
    });
    await mountDetail(TASK_ID, task);
    const host: HTMLElement = fixture.nativeElement;
    await vi.waitFor(() => expect(host.textContent).toContain('Could not load progress updates.'));
    expect(host.textContent).toContain('Awaiting verification');
    const panel = host.querySelector('app-care-task-verification-panel');
    expect(panel?.textContent).toContain('Watered all rows');
    expect(panel?.textContent).toContain('Verify task');
    expect(panel?.textContent).toContain('Request rework');

    fixture.componentInstance.detail.set({ ...task, status: 'Verified', rowVersion: 'rv-2' });
    fixture.detectChanges();
    const verified = host.querySelector('app-care-task-verification-panel');
    expect(verified?.textContent).toContain('Watered all rows');
    expect(verified?.textContent).not.toContain('Verify task');
    expect(verified?.textContent).not.toContain('Request rework');

    fixture.componentInstance.detail.set(makeDetail({ executionMethod: 'Personal' }));
    fixture.detectChanges();
    expect(host.querySelector('app-care-task-progress-panel')).toBeNull();
  });

  it('enforces strict status permissions across Scheduled, InProgress, Completed, Verified, and Cancelled', async () => {
    await mountDetail(TASK_ID, makeDetail({ status: 'Scheduled' }));
    const comp = fixture.componentInstance;

    expect(comp.canEditDetails()).toBe(true);
    expect(comp.canReschedule()).toBe(true);
    expect(comp.canCancel()).toBe(true);
    expect(comp.canUpdateNotes()).toBe(true);

    comp.detail.set(makeDetail({ status: 'InProgress' }));
    fixture.detectChanges();
    expect(comp.canEditDetails()).toBe(false);
    expect(comp.canReschedule()).toBe(false);
    expect(comp.canCancel()).toBe(true);
    expect(comp.canUpdateNotes()).toBe(true);

    comp.detail.set(makeDetail({ status: 'Completed' }));
    fixture.detectChanges();
    expect(comp.canEditDetails()).toBe(false);
    expect(comp.canReschedule()).toBe(false);
    expect(comp.canCancel()).toBe(false);
    expect(comp.canUpdateNotes()).toBe(true);

    comp.detail.set(makeDetail({ status: 'Verified' }));
    fixture.detectChanges();
    expect(comp.canEditDetails()).toBe(false);
    expect(comp.canReschedule()).toBe(false);
    expect(comp.canCancel()).toBe(false);
    expect(comp.canUpdateNotes()).toBe(false);

    comp.detail.set(makeDetail({ status: 'Cancelled' }));
    fixture.detectChanges();
    expect(comp.canEditDetails()).toBe(false);
    expect(comp.canReschedule()).toBe(false);
    expect(comp.canCancel()).toBe(false);
    expect(comp.canUpdateNotes()).toBe(false);
  });

  it('handles 409 CareTask.DetailsLockedAfterStart and 409 CareTask.InvalidStatusTransition in submitReschedule by closing dialog, showing error, and reloading getById', async () => {
    await mountDetail(TASK_ID, makeDetail({ status: 'Scheduled' }));
    const comp = fixture.componentInstance;

    const add = vi.spyOn(TestBed.inject(MessageService), 'add');

    // 1) 409 CareTask.DetailsLockedAfterStart
    rescheduleSpy.mockResolvedValueOnce({
      ok: false,
      error: {
        kind: 'detailsLocked',
        errorCode: 'CareTask.DetailsLockedAfterStart',
        messageKey: 'Task details can no longer be edited once execution has started.',
        fieldErrors: {},
        resourceErrors: {},
        unmappedErrors: [],
        uncertain: false,
      },
    });
    getByIdSpy.mockResolvedValueOnce({
      ok: true,
      value: makeDetail({ status: 'InProgress', rowVersion: 'rv-2' }),
    });

    comp.openRescheduleDialog();
    comp.rescheduleForm.controls.newExecutionDate.setValue(futureDate());
    comp.rescheduleForm.controls.newExecutionDate.markAsDirty();
    await comp.submitReschedule();
    fixture.detectChanges();

    expect(comp.rescheduleDialogVisible()).toBe(false);
    expect(comp.hasUnsavedChanges()).toBe(false);
    expect(comp.actionBannerErrorKey()).toBeNull();
    expect(add).toHaveBeenLastCalledWith(
      expect.objectContaining({
        severity: 'error',
        summary: 'Task details can no longer be edited once execution has started.',
      }),
    );
    expect(getByIdSpy).toHaveBeenCalledTimes(2);
    expect(comp.detail()?.status).toBe('InProgress');
    expect(comp.canReschedule()).toBe(false);

    // 2) Reset back to Scheduled and verify 409 CareTask.InvalidStatusTransition
    comp.detail.set(makeDetail({ status: 'Scheduled', rowVersion: 'rv-3' }));
    rescheduleSpy.mockResolvedValueOnce({
      ok: false,
      error: {
        kind: 'invalidTransition',
        errorCode: 'CareTask.InvalidStatusTransition',
        messageKey: 'This status change is not allowed for the current care task.',
        fieldErrors: {},
        resourceErrors: {},
        unmappedErrors: [],
        uncertain: false,
      },
    });
    getByIdSpy.mockResolvedValueOnce({
      ok: true,
      value: makeDetail({ status: 'InProgress', rowVersion: 'rv-4' }),
    });

    comp.openRescheduleDialog();
    comp.rescheduleForm.controls.newExecutionDate.setValue(futureDate());
    await comp.submitReschedule();
    fixture.detectChanges();

    expect(comp.rescheduleDialogVisible()).toBe(false);
    expect(comp.actionBannerErrorKey()).toBeNull();
    expect(add).toHaveBeenLastCalledWith(
      expect.objectContaining({
        severity: 'error',
        summary: 'This status change is not allowed for the current care task.',
      }),
    );
    expect(getByIdSpy).toHaveBeenCalledTimes(3);
    expect(comp.detail()?.status).toBe('InProgress');
  });

  it.each([
    [
      'CarePlanAdjustment.PhiEvidenceInsufficient',
      'PHI evidence is insufficient for this care plan adjustment.',
      undefined,
    ],
    [
      'CarePlanAdjustment.PhiShorteningForbidden',
      'PHI cannot be shortened by a care plan adjustment.',
      'trace-reschedule-phi',
    ],
  ])(
    'keeps the reschedule draft when %s blocks a date change',
    async (errorCode, message, traceId) => {
      await mountDetail(TASK_ID, makeDetail({ executionDate: '2020-01-01' }));
      const comp = fixture.componentInstance;
      const translate = TestBed.inject(TranslateService);
      translate.setTranslation('en', { 'Trace ID: {{traceId}}': 'Trace ID: {{traceId}}' });
      await firstValueFrom(translate.use('en'));
      const date = futureDate();
      const oldDate = comp.detail()?.executionDate;
      expect(formatLocalDate(date)).not.toBe(oldDate);

      rescheduleSpy.mockResolvedValueOnce({
        ok: false,
        error: parseCareTaskError(
          new HttpErrorResponse({
            status: 409,
            error: { status: 409, errorCode, traceId, detail: 'Raw server detail' },
          }),
          { dateFieldName: 'newExecutionDate' },
        ),
      });
      comp.openRescheduleDialog();
      comp.rescheduleForm.setValue({ newExecutionDate: date, reason: 'Change the work date' });
      await comp.submitReschedule();
      await fixture.whenStable();

      expect(rescheduleSpy).toHaveBeenCalledWith(
        TASK_ID,
        {
          newExecutionDate: formatLocalDate(date),
          reason: 'Change the work date',
          rowVersion: 'rv-1',
        },
        expect.any(Function),
      );
      expect(comp.rescheduleForm.controls.newExecutionDate.value).toEqual(date);
      expect(comp.detail()).toMatchObject({
        status: 'Scheduled',
        executionDate: oldDate,
        rowVersion: 'rv-1',
      });
      expect(comp.rescheduleDialogVisible()).toBe(true);
      expect(comp.concurrencyConflictSource()).toBeNull();
      expect(comp.actionBannerSuccessKey()).toBeNull();
      expect(getByIdSpy).toHaveBeenCalledTimes(1);
      const view: HTMLElement = fixture.nativeElement;
      expect(view.textContent).toContain(message);
      expect(view.textContent).not.toContain('Raw server detail');
      if (traceId) {
        expect(view.outerHTML).not.toContain(traceId);
      } else {
        expect(view.textContent).not.toContain('Trace ID');
      }
    },
  );

  it('preserves user draft on 409 Common.ConcurrencyConflict and reloads when user clicks Reload latest', async () => {
    await mountDetail(TASK_ID, makeDetail({ status: 'InProgress' }));
    const comp = fixture.componentInstance;

    comp.openEditNotes();
    comp.notesForm.controls.notes.setValue('My concurrent note');
    comp.notesForm.controls.notes.markAsDirty();
    expect(comp.hasUnsavedChanges()).toBe(true);

    updateNotesSpy.mockResolvedValueOnce({
      ok: false,
      error: {
        kind: 'conflict',
        messageKey:
          'This care task was updated by another session. Reload the latest data before saving.',
        fieldErrors: {},
        resourceErrors: {},
        unmappedErrors: [],
        uncertain: false,
      },
    });

    await comp.submitUpdateNotes();
    fixture.detectChanges();

    expect(comp.activeInlineMode()).toBe('notes');
    expect(comp.notesForm.controls.notes.value).toBe('My concurrent note');
    expect(comp.concurrencyConflictSource()).toBe('notes');
    expect(fixture.nativeElement.textContent).toContain('Reload latest');

    getByIdSpy.mockResolvedValueOnce({
      ok: true,
      value: makeDetail({ status: 'InProgress', notes: 'Fresh server note', rowVersion: 'rv-9' }),
    });

    await comp.reloadLatestAfterConflict();
    expect(comp.activeInlineMode()).toBe('none');
    expect(comp.detail()?.notes).toBe('Fresh server note');
    expect(comp.hasUnsavedChanges()).toBe(false);
  });

  it.each([
    { linked: true, inputType: 'insertFromPaste' },
    { linked: true, inputType: 'insertText' },
    { linked: false, inputType: 'insertFromPaste' },
    { linked: false, inputType: 'insertText' },
  ])(
    'blocks an invalid reschedule ($inputType, linked=$linked) and clears only its error',
    async ({ linked, inputType }) => {
      await mountDetail(TASK_ID, makeDetail({ expectedCareId: linked ? EXP_ID : null }));
      const translate = TestBed.inject(TranslateService);
      translate.setTranslation('vi', {
        'Enter a valid date in dd/mm/yyyy format.': 'Nhập ngày hợp lệ theo định dạng dd/mm/yyyy.',
      });
      await firstValueFrom(translate.use('vi'));
      const comp = fixture.componentInstance;
      comp.openRescheduleDialog();
      await fixture.whenStable();
      comp.rescheduleForm.controls.newExecutionDate.setValue(futureDate());
      comp.rescheduleServerFieldErrors.set({ newExecutionDate: 'Old date', reason: 'Keep reason' });
      await fixture.whenStable();
      const input = document.querySelector<HTMLInputElement>('#care-task-reschedule-date');
      if (!input) throw new Error('Missing reschedule date');
      input.focus();
      input.value = '29/02/2099';
      input.dispatchEvent(new InputEvent('input', { bubbles: true, inputType }));
      input.dispatchEvent(new FocusEvent('blur'));
      await fixture.whenStable();
      expect(input.value).toBe('29/02/2099');
      expect(input.getAttribute('aria-describedby')).toBe('care-task-reschedule-date-error');
      expect(document.getElementById('care-task-reschedule-date-error')?.textContent).toContain(
        'Nhập ngày hợp lệ theo định dạng dd/mm/yyyy.',
      );
      expect(comp.rescheduleServerFieldErrors()).toEqual({ reason: 'Keep reason' });
      expect(comp.rescheduleForm.controls.newExecutionDate.value).toBe('29/02/2099');
      await comp.submitReschedule();
      expect(rescheduleSpy).not.toHaveBeenCalled();
      input.value = '01/03/2099';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new FocusEvent('blur'));
      await fixture.whenStable();
      expect(comp.rescheduleForm.controls.newExecutionDate.value).toEqual(new Date(2099, 2, 1));
      expect(input.getAttribute('aria-describedby')).toBeNull();
      comp.rescheduleForm.controls.reason.setValue('Change the work date');
      await comp.submitReschedule();
      expect(rescheduleSpy).toHaveBeenCalledTimes(1);
      expect(rescheduleSpy).toHaveBeenCalledWith(
        TASK_ID,
        { newExecutionDate: '2099-03-01', reason: 'Change the work date', rowVersion: 'rv-1' },
        expect.any(Function),
      );
    },
  );

  it('retains a reschedule draft and rechecks the refreshed occurrence after 409', async () => {
    await mountDetail(TASK_ID, makeDetail());
    const comp = fixture.componentInstance;
    comp.openRescheduleDialog();
    const date = new Date(2099, 3, 17);
    comp.rescheduleForm.setValue({ newExecutionDate: date, reason: 'Keep this reason' });
    comp.rescheduleForm.markAsDirty();
    rescheduleSpy.mockResolvedValueOnce({
      ok: false,
      error: parseCareTaskError(new HttpErrorResponse({ status: 409 })),
    });
    await comp.submitReschedule();
    getByIdSpy.mockResolvedValueOnce({
      ok: true,
      value: makeDetail({ dueWindowEnd: '2099-04-16', rowVersion: 'rv-new' }),
    });
    await comp.reloadLatestAfterConflict();
    expect(comp.rescheduleDialogVisible()).toBe(true);
    expect(comp.rescheduleForm.getRawValue()).toEqual({
      newExecutionDate: date,
      reason: 'Keep this reason',
    });
    expect(comp.getRescheduleFieldError('newExecutionDate')).toContain('window');
    await comp.submitReschedule();
    expect(rescheduleSpy).toHaveBeenCalledTimes(1);
  });

  it('blocks a linked reschedule without both dates and frees an unlinked task', async () => {
    await mountDetail(TASK_ID, makeDetail({ dueWindowEnd: null }));
    const comp = fixture.componentInstance;
    comp.openRescheduleDialog();
    await fixture.whenStable();
    const control = comp.rescheduleForm.controls.newExecutionDate;
    expect(control.disabled).toBe(true);
    control.setValue(futureDate());
    await comp.submitReschedule();
    expect(rescheduleSpy).not.toHaveBeenCalled();
    comp.detail.set(makeDetail({ expectedCareId: null, dueWindowEnd: null }));
    await fixture.whenStable();
    expect(control.valid).toBe(true);
  });

  it('submits Edit Details and Cancel workflows cleanly with validation checks', async () => {
    await mountDetail(TASK_ID, makeDetail({ status: 'Scheduled' }));
    const comp = fixture.componentInstance;

    comp.openEditDetails();
    comp.detailsForm.controls.workInstructions.setValue('Updated instructions');
    comp.detailsForm.controls.workInstructions.markAsDirty();
    expect(comp.hasUnsavedChanges()).toBe(true);

    await comp.submitUpdateDetails();
    expect(updateDetailsSpy).toHaveBeenCalledTimes(1);
    expect(comp.activeInlineMode()).toBe('none');
    expect(comp.actionBannerSuccessKey()).toBe('Care task details updated.');

    // Cancel requires non-blank reason
    comp.openCancelDialog();
    comp.cancelForm.controls.cancellationReason.setValue('   ');
    await comp.submitCancel();
    expect(cancelSpy).not.toHaveBeenCalled();
    expect(comp.getCancelReasonError()).toBe('Cancellation reason is required.');

    getByIdSpy.mockResolvedValueOnce({
      ok: true,
      value: makeDetail({ status: 'Cancelled', rowVersion: 'rv-2' }),
    });
    comp.cancelForm.controls.cancellationReason.setValue('Heavy rainstorm');
    await comp.submitCancel();
    expect(cancelSpy).toHaveBeenCalledWith(
      TASK_ID,
      { cancellationReason: 'Heavy rainstorm', rowVersion: 'rv-1' },
      expect.any(Function),
    );
    expect(comp.cancelDialogVisible()).toBe(false);
    expect(comp.detail()?.status).toBe('Cancelled');
  });

  it('passes the reserved quantities of the current task to the resources editor', async () => {
    await mountDetail(TASK_ID, makeDetail({ status: 'Scheduled' }));
    const comp = fixture.componentInstance;
    comp.openEditDetails();
    fixture.detectChanges();
    await fixture.whenStable();
    const editorDebug = fixture.debugElement.query(By.directive(CareTaskPlannedResourcesEditor));
    expect(editorDebug).not.toBeNull();
    const editor = editorDebug.injector.get(CareTaskPlannedResourcesEditor);
    expect(editor.reservedQuantityByItem().get(ITEM_ID)).toBe(8);
  });

  it('embeds worker invitation panel only for Worker executionMethod, delegates hasUnsavedChanges to child panels, and reloads quietly on child mutation', async () => {
    await mountDetail(
      TASK_ID,
      makeDetail({ status: 'Scheduled', executionMethod: 'Worker' }),
      true,
    );
    expect(
      fixture.nativeElement.querySelector('app-care-task-worker-invitation-panel'),
    ).toBeTruthy();

    const root: HTMLElement = fixture.nativeElement;
    const toggle = await vi.waitFor(() => {
      const button = root.querySelector<HTMLButtonElement>(
        'button[aria-controls="care-task-rejoin-reservation"]',
      );
      if (!button) throw new Error('Missing worker rejoin support button');
      expect(button.getAttribute('aria-expanded')).toBe('false');
      return button;
    });
    toggle?.click();
    await fixture.whenStable();
    const receiptInput = root.querySelector<HTMLInputElement>('#care-task-rejoin-receipt-id');
    expect(receiptInput instanceof HTMLInputElement).toBe(true);
    if (receiptInput instanceof HTMLInputElement) {
      receiptInput.value = 'rcpt-draft';
      receiptInput.dispatchEvent(new Event('input'));
    }
    await fixture.whenStable();
    toggle?.click();
    await fixture.whenStable();
    expect(root.querySelector('#care-task-rejoin-receipt-id')).toBeNull();
    expect(fixture.componentInstance.hasUnsavedChanges()).toBe(true);

    // Child panel mutation banner + silent reload updates task status
    getByIdSpy.mockResolvedValueOnce({
      ok: true,
      value: makeDetail({ status: 'InProgress', executionMethod: 'Personal', rowVersion: 'rv-5' }),
    });
    await fixture.componentInstance.onChildPanelMutated(
      'Care task started and is now in progress.',
    );
    await fixture.whenStable();
    fixture.detectChanges();

    expect(fixture.componentInstance.actionBannerSuccessKey()).toBe(
      'Care task started and is now in progress.',
    );
    expect(fixture.componentInstance.detail()?.status).toBe('InProgress');
    expect(fixture.nativeElement.querySelector('app-care-task-worker-invitation-panel')).toBeNull();
  });
});
