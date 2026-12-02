import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { ActivatedRoute, convertToParamMap, ParamMap, provideRouter } from '@angular/router';
import { CareTaskDetailDto } from '@api/models/care-task-detail-dto';
import { CropSeasonDetailDto } from '@api/models/crop-season-detail-dto';
import { AppMissingTranslationHandler } from '@core/i18n/app-missing-translation.handler';
import { MissingTranslationHandler, provideTranslateService } from '@ngx-translate/core';
import { BehaviorSubject } from 'rxjs';
import {
  CareTaskOrchardState,
  CareTaskResult,
  CropSeasonLookupOption,
} from '../models/care-task.model';
import { ZoneLookupOption } from '../models/crop-season.model';
import {
  InventoryItemLookupOption,
  LookupCollectionState,
} from '../models/variety-lifecycle.model';
import { CareTaskPlannedResourcesEditor } from '../care-task-planned-resources-editor/care-task-planned-resources-editor';
import { CareTaskService } from '../services/care-task.service';
import { CareTaskDetail } from './care-task-detail';

const TASK_ID = '11111111-1111-4111-8111-111111111111';
const ZONE_ID = '22222222-2222-4222-8222-222222222222';
const SEASON_ID = '33333333-3333-4333-8333-333333333333';
const STAGE_ID = '44444444-4444-4444-8444-444444444444';
const EXP_ID = '55555555-5555-4555-8555-555555555555';
const ITEM_ID = '66666666-6666-4666-8666-666666666666';

/**
 * Builds a complete `CareTaskDetailDto` fixture for detail workflow tests.
 *
 * @param overrides - Partial field overrides applied on top of defaults.
 * @returns {CareTaskDetailDto} Care task detail DTO.
 */
function makeDetail(overrides: Partial<CareTaskDetailDto> = {}): CareTaskDetailDto {
  return {
    id: TASK_ID,
    memberOrchardId: '00000000-0000-4000-8000-000000000001',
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

  let ensureOrchardReadySpy: ReturnType<typeof vi.fn>;
  let getByIdSpy: ReturnType<typeof vi.fn>;
  let getCropSeasonByIdSpy: ReturnType<typeof vi.fn>;
  let updateDetailsSpy: ReturnType<typeof vi.fn>;
  let updateNotesSpy: ReturnType<typeof vi.fn>;
  let rescheduleSpy: ReturnType<typeof vi.fn>;
  let cancelSpy: ReturnType<typeof vi.fn>;

  /**
   * Configures TestBed and mounts `CareTaskDetail` with initial route `:id`.
   *
   * @param initialId - Route `:id` string under test.
   * @param initialTask - Care task payload returned by `getById`.
   * @returns {Promise<void>} Resolves once initial data settles.
   */
  async function mountDetail(
    initialId: string = TASK_ID,
    initialTask: CareTaskDetailDto = makeDetail(),
  ): Promise<void> {
    paramMapSubject = new BehaviorSubject<ParamMap>(convertToParamMap({ id: initialId }));
    orchardState = signal<CareTaskOrchardState>('ready');
    saving = signal(false);
    uploadingPhotos = signal(false);
    zones = signal<LookupCollectionState<ZoneLookupOption>>({
      options: [{ id: ZONE_ID, code: 'Z01', name: 'Zone Alpha', label: 'Z01 · Zone Alpha' }],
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

    await TestBed.configureTestingModule({
      imports: [CareTaskDetail],
      providers: [
        provideRouter([]),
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
          provide: CareTaskService,
          useValue: {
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
            startTask: vi.fn().mockResolvedValue({
              ok: true,
              value: { id: TASK_ID, status: 'InProgress', rowVersion: 'rv-2' },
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
            getWorkerInvitation: vi.fn().mockResolvedValue({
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
            }),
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
    expect(comp.actionBannerErrorKey()).toBe(
      'Task details can no longer be edited once execution has started.',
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
    expect(comp.actionBannerErrorKey()).toBe(
      'This status change is not allowed for the current care task.',
    );
    expect(getByIdSpy).toHaveBeenCalledTimes(3);
    expect(comp.detail()?.status).toBe('InProgress');
  });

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
    await mountDetail(TASK_ID, makeDetail({ status: 'Scheduled', executionMethod: 'Worker' }));
    expect(
      fixture.nativeElement.querySelector('app-care-task-worker-invitation-panel'),
    ).toBeTruthy();

    // Dirty reservation form inside child panel propagates to CareTaskDetail.hasUnsavedChanges()
    const receiptInput = fixture.nativeElement.querySelector('#care-task-rejoin-receipt-id');
    expect(receiptInput instanceof HTMLInputElement).toBe(true);
    if (receiptInput instanceof HTMLInputElement) {
      receiptInput.value = 'rcpt-draft';
      receiptInput.dispatchEvent(new Event('input'));
      fixture.detectChanges();
      expect(fixture.componentInstance.hasUnsavedChanges()).toBe(true);
    }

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
