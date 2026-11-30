import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { CareTaskDetailDto } from '@api/models/care-task-detail-dto';
import { RevokeWorkerInvitationResponseDto } from '@api/models/revoke-worker-invitation-response-dto';
import { TaskLaborCostDto } from '@api/models/task-labor-cost-dto';
import { WorkerInvitationResponseDto } from '@api/models/worker-invitation-response-dto';
import { WorkerRejoinAdmissionReservationDto } from '@api/models/worker-rejoin-admission-reservation-dto';
import { WorkerRejoinDecisionResponseDto } from '@api/models/worker-rejoin-decision-response-dto';
import { AppMissingTranslationHandler } from '@core/i18n/app-missing-translation.handler';
import { MissingTranslationHandler, provideTranslateService } from '@ngx-translate/core';
import { MessageService } from 'primeng/api';
import { CareTaskResult, WorkerRejoinRequestsPageResult } from '../models/care-task.model';
import { CareTaskService } from '../services/care-task.service';
import { CareTaskWorkerInvitationPanel } from './care-task-worker-invitation-panel';

const TASK_ID = '11111111-1111-4111-8111-111111111111';
const REQ_ID_1 = '22222222-2222-4222-8222-222222222221';
const REQ_ID_2 = '22222222-2222-4222-8222-222222222222';
const WORKER_ID = '33333333-3333-4333-8333-333333333331';

/**
 * Builds a `CareTaskDetailDto` fixture for worker invitation & rejoin tests.
 *
 * @param overrides - Partial property overrides.
 * @returns {CareTaskDetailDto} Care task detail DTO.
 */
function makeWorkerTask(overrides: Partial<CareTaskDetailDto> = {}): CareTaskDetailDto {
  return {
    id: TASK_ID,
    memberOrchardId: '00000000-0000-4000-8000-000000000001',
    taskType: 'RoutineCare',
    status: 'InProgress',
    targetScope: 'Zone',
    targetZoneId: '44444444-4444-4444-8444-444444444444',
    targetRowId: null,
    targetPlantId: null,
    specificPlantIds: [],
    executionDate: '2026-11-27',
    executionMethod: 'Worker',
    workInstructions: 'Coordinate harvest team',
    notes: null,
    cropSeasonId: null,
    cropSeasonStageId: null,
    expectedCareId: null,
    findingId: null,
    chosenTreatment: null,
    cycleIntervalDays: null,
    isOverdue: false,
    resources: [],
    rowVersion: 'rv-detail-1',
    ...overrides,
  };
}

describe('CareTaskWorkerInvitationPanel', () => {
  let fixture: ComponentFixture<CareTaskWorkerInvitationPanel>;
  let savingSig: ReturnType<typeof signal<boolean>>;
  let getWorkerInvitationSpy: ReturnType<typeof vi.fn>;
  let createOrReturnWorkerInvitationSpy: ReturnType<typeof vi.fn>;
  let revokeWorkerInvitationSpy: ReturnType<typeof vi.fn>;
  let getWorkerRejoinRequestsSpy: ReturnType<typeof vi.fn>;
  let reserveWorkerRejoinAdmissionSpy: ReturnType<typeof vi.fn>;
  let approveWorkerRejoinRequestSpy: ReturnType<typeof vi.fn>;
  let denyWorkerRejoinRequestSpy: ReturnType<typeof vi.fn>;
  let getLaborCostSpy: ReturnType<typeof vi.fn>;

  /**
   * Configures TestBed and mounts `CareTaskWorkerInvitationPanel`.
   *
   * @param task - Care task fixture passed via `detail` input.
   * @param [rejoinTaskRowVersion='rv-hdr-from-rejoin'] - Optional header `X-Task-RowVersion` from initial rejoin queue load.
   * @returns {Promise<void>} Resolves once initial invitation, rejoin queue, and labor loads settle.
   */
  async function mountPanel(
    task: CareTaskDetailDto = makeWorkerTask(),
    rejoinTaskRowVersion: string | null = 'rv-hdr-from-rejoin',
  ): Promise<void> {
    savingSig = signal(false);
    getWorkerInvitationSpy = vi.fn().mockResolvedValue({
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
    } satisfies CareTaskResult<WorkerInvitationResponseDto>);

    createOrReturnWorkerInvitationSpy = vi.fn().mockResolvedValue({
      ok: true,
      value: {
        taskId: TASK_ID,
        invitationUrl: 'https://portal.hqscare.local/worker/inv-99',
        generation: 1,
        invitationActive: true,
        rowVersion: 'rv-inv-2',
      },
    } satisfies CareTaskResult<WorkerInvitationResponseDto>);

    revokeWorkerInvitationSpy = vi.fn().mockResolvedValue({
      ok: true,
      value: {
        taskId: TASK_ID,
        invitationActive: false,
        rowVersion: 'rv-inv-3',
      },
    } satisfies CareTaskResult<RevokeWorkerInvitationResponseDto>);

    getWorkerRejoinRequestsSpy = vi.fn().mockResolvedValue({
      ok: true,
      value: {
        page: {
          items: [
            {
              requestId: REQ_ID_1,
              requestedName: 'Tran Minh',
              requestedPhone: '0901112233',
              status: 'Pending',
              seatClass: 'OwnerReserved',
              createdAt: '2026-11-27T01:00:00Z',
              expiresAt: '2099-01-01T00:00:00Z',
              requestRowVersion: 'rrv-req-1',
              taskRowVersion: 'rv-item-1',
            },
            {
              requestId: REQ_ID_2,
              requestedName: 'Le Hoa',
              requestedPhone: '0904445566',
              status: 'Pending',
              seatClass: 'Standard',
              createdAt: '2026-11-27T01:02:00Z',
              expiresAt: '2099-01-01T00:00:00Z',
              requestRowVersion: 'rrv-req-2',
              taskRowVersion: 'rv-item-1',
            },
          ],
          metadata: {
            pageNumber: 1,
            pageSize: 10,
            totalCount: 2,
            totalPages: 1,
            hasPreviousPage: false,
            hasNextPage: false,
          },
        },
        taskRowVersion: rejoinTaskRowVersion,
      },
    } satisfies CareTaskResult<WorkerRejoinRequestsPageResult>);

    reserveWorkerRejoinAdmissionSpy = vi.fn().mockResolvedValue({
      ok: true,
      value: {
        reservationId: 'resv-1',
        taskId: TASK_ID,
        admissionReceiptId: 'rcpt-001',
        status: 'Active',
        expiresAt: '2099-01-01T00:00:00Z',
        taskRowVersion: 'rv-after-reserve',
      },
    } satisfies CareTaskResult<WorkerRejoinAdmissionReservationDto>);

    approveWorkerRejoinRequestSpy = vi.fn().mockResolvedValue({
      ok: true,
      value: {
        requestId: REQ_ID_1,
        status: 'Approved',
        requestRowVersion: 'rrv-req-1-next',
        taskRowVersion: 'rv-after-approve',
      },
    } satisfies CareTaskResult<WorkerRejoinDecisionResponseDto>);

    denyWorkerRejoinRequestSpy = vi.fn().mockResolvedValue({
      ok: true,
      value: {
        requestId: REQ_ID_2,
        status: 'Denied',
        requestRowVersion: 'rrv-req-2-next',
        taskRowVersion: 'rv-after-deny',
      },
    } satisfies CareTaskResult<WorkerRejoinDecisionResponseDto>);

    getLaborCostSpy = vi.fn().mockResolvedValue({
      ok: true,
      value: {
        taskId: TASK_ID,
        taskType: 'RoutineCare',
        status: 'InProgress',
        executionMethod: 'Worker',
        executionDate: '2026-11-27',
        startedAt: '2026-11-27T00:30:00Z',
        completedAt: null,
        verifiedAt: null,
        totalLaborCost: null,
        laborCostNote: null,
        rowVersion: 'rv-detail-1',
        workers: [
          {
            workerId: WORKER_ID,
            name: 'Tran Minh',
            joinedAt: '2026-11-27T00:35:00Z',
            completedAt: null,
          },
        ],
      },
    } satisfies CareTaskResult<TaskLaborCostDto>);

    await TestBed.configureTestingModule({
      imports: [CareTaskWorkerInvitationPanel],
      providers: [
        MessageService,
        provideTranslateService({
          missingTranslationHandler: {
            provide: MissingTranslationHandler,
            useClass: AppMissingTranslationHandler,
          },
        }),
        {
          provide: CareTaskService,
          useValue: {
            saving: savingSig,
            getWorkerInvitation: getWorkerInvitationSpy,
            createOrReturnWorkerInvitation: createOrReturnWorkerInvitationSpy,
            revokeWorkerInvitation: revokeWorkerInvitationSpy,
            getWorkerRejoinRequests: getWorkerRejoinRequestsSpy,
            reserveWorkerRejoinAdmission: reserveWorkerRejoinAdmissionSpy,
            approveWorkerRejoinRequest: approveWorkerRejoinRequestSpy,
            denyWorkerRejoinRequest: denyWorkerRejoinRequestSpy,
            getLaborCost: getLaborCostSpy,
          },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(CareTaskWorkerInvitationPanel);
    fixture.componentRef.setInput('detail', task);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  afterEach(() => {
    vi.restoreAllMocks();
    TestBed.resetTestingModule();
  });

  it('treats 404 WorkerPortal.InvitationNotFound as a normal empty state with CTA and no error banner', async () => {
    await mountPanel(makeWorkerTask());

    expect(getWorkerInvitationSpy).toHaveBeenCalledWith(TASK_ID, expect.any(Function));
    expect(fixture.nativeElement.textContent).toContain(
      'No active worker invitation exists for this care task yet.',
    );
    expect(fixture.nativeElement.textContent).toContain('Create worker invitation');
    expect(fixture.nativeElement.querySelectorAll('.p-message-error').length).toBe(0);

    await fixture.componentInstance.createOrReturnInvitation();
    fixture.detectChanges();
    expect(createOrReturnWorkerInvitationSpy).toHaveBeenCalledWith(
      TASK_ID,
      'rv-hdr-from-rejoin',
      expect.any(Function),
    );
    expect(fixture.nativeElement.textContent).toContain(
      'https://portal.hqscare.local/worker/inv-99',
    );
  });

  it('uses X-Task-RowVersion header when reserving admission seats and sends dual rowVersions for approve/deny', async () => {
    await mountPanel(makeWorkerTask());

    // 1) Reserve seat uses header taskRowVersion from X-Task-RowVersion
    fixture.componentInstance.reservationForm.controls.admissionReceiptId.setValue('rcpt-001');
    fixture.componentInstance.reservationForm.controls.admissionReceiptId.markAsDirty();
    expect(fixture.componentInstance.hasUnsavedChanges()).toBe(true);

    await fixture.componentInstance.submitReservation();
    expect(reserveWorkerRejoinAdmissionSpy).toHaveBeenCalledWith(
      TASK_ID,
      {
        admissionReceiptId: 'rcpt-001',
        taskRowVersion: 'rv-hdr-from-rejoin',
      },
      expect.any(Function),
    );
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Active reservation');

    // Update subsequent rejoin queue responses to reflect server-rotated X-Task-RowVersion
    getWorkerRejoinRequestsSpy.mockResolvedValueOnce({
      ok: true,
      value: {
        page: {
          items: [
            {
              requestId: REQ_ID_2,
              requestedName: 'Le Hoa',
              requestedPhone: '0904445566',
              status: 'Pending',
              seatClass: 'Standard',
              createdAt: '2026-11-27T01:02:00Z',
              expiresAt: '2099-01-01T00:00:00Z',
              requestRowVersion: 'rrv-req-2',
              taskRowVersion: 'rv-after-approve',
            },
          ],
          metadata: {
            pageNumber: 1,
            pageSize: 10,
            totalCount: 1,
            totalPages: 1,
            hasPreviousPage: false,
            hasNextPage: false,
          },
        },
        taskRowVersion: 'rv-after-approve',
      },
    });

    // 2) Approve first request using candidate from TaskLaborCostDto.workers[] + X-Task-RowVersion
    const firstItem = fixture.componentInstance['rejoinItems']()[0];
    fixture.componentInstance.openApproveDialog(firstItem);
    fixture.detectChanges();
    fixture.componentInstance.approveSelectedForm.controls.selectedWorkerId.setValue(WORKER_ID);

    await fixture.componentInstance.confirmApproveRejoin();
    expect(approveWorkerRejoinRequestSpy).toHaveBeenCalledWith(
      TASK_ID,
      REQ_ID_1,
      {
        selectedWorkerId: WORKER_ID,
        requestRowVersion: 'rrv-req-1',
        taskRowVersion: 'rv-hdr-from-rejoin',
      },
      expect.any(Function),
    );

    // 3) Deny second request using latest server-rotated X-Task-RowVersion
    const secondItem = fixture.componentInstance['rejoinItems']()[0];
    fixture.componentInstance.openDenyDialog(secondItem);
    await fixture.componentInstance.confirmDenyRejoin();
    expect(denyWorkerRejoinRequestSpy).toHaveBeenCalledWith(
      TASK_ID,
      REQ_ID_2,
      {
        requestRowVersion: 'rrv-req-2',
        taskRowVersion: 'rv-after-approve',
      },
      expect.any(Function),
    );
  });

  it('copies invitation link safely and revokes invitation after confirmation', async () => {
    const writeTextSpy = vi.fn().mockResolvedValue(undefined);
    const originalDescriptor = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      writable: true,
      value: { writeText: writeTextSpy },
    });

    try {
      await mountPanel(makeWorkerTask());
      await fixture.componentInstance.createOrReturnInvitation();
      fixture.detectChanges();

      await fixture.componentInstance.copyInvitationUrl();
      expect(writeTextSpy).toHaveBeenCalledWith('https://portal.hqscare.local/worker/inv-99');

      fixture.componentInstance.openRevokeDialog();
      await fixture.componentInstance.confirmRevokeInvitation();
      expect(revokeWorkerInvitationSpy).toHaveBeenCalledWith(
        TASK_ID,
        'rv-inv-2',
        expect.any(Function),
      );
      fixture.detectChanges();
      expect(fixture.nativeElement.textContent).toContain('Create worker invitation');
    } finally {
      if (originalDescriptor) {
        Object.defineProperty(navigator, 'clipboard', originalDescriptor);
      } else {
        Reflect.deleteProperty(navigator, 'clipboard');
      }
    }
  });

  it('syncs latestTaskRowVersion when parent detail.rowVersion rotates without clobbering newer panel mutation rowVersion', async () => {
    await mountPanel(makeWorkerTask({ status: 'Scheduled', rowVersion: 'RV1' }), null);

    createOrReturnWorkerInvitationSpy.mockResolvedValue({
      ok: true,
      value: {
        taskId: TASK_ID,
        invitationUrl: 'https://portal.hqscare.local/worker#token=abc',
        generation: 1,
        invitationActive: true,
        rowVersion: 'RV3',
      },
    } satisfies CareTaskResult<WorkerInvitationResponseDto>);

    // Parent transitions Scheduled (RV1) -> InProgress (RV2)
    fixture.componentRef.setInput(
      'detail',
      makeWorkerTask({ status: 'InProgress', rowVersion: 'RV2' }),
    );
    fixture.detectChanges();

    const createBtn = Array.from<Element>(fixture.nativeElement.querySelectorAll('button')).find(
      (b): b is HTMLButtonElement =>
        b instanceof HTMLButtonElement &&
        (b.textContent ?? '').includes('Create worker invitation'),
    );
    expect(createBtn).toBeTruthy();
    createBtn?.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(createOrReturnWorkerInvitationSpy).toHaveBeenNthCalledWith(
      1,
      TASK_ID,
      'RV2',
      expect.any(Function),
    );

    // Panel mutation set latestTaskRowVersion = 'RV3'; unchanged parent detail.rowVersion = 'RV2' must NOT overwrite 'RV3'
    fixture.componentRef.setInput(
      'detail',
      makeWorkerTask({ status: 'InProgress', rowVersion: 'RV2', isOverdue: true }),
    );
    fixture.detectChanges();

    const getActiveBtn = Array.from<Element>(fixture.nativeElement.querySelectorAll('button')).find(
      (b): b is HTMLButtonElement =>
        b instanceof HTMLButtonElement && (b.textContent ?? '').includes('Get active link'),
    );
    expect(getActiveBtn).toBeTruthy();
    getActiveBtn?.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(createOrReturnWorkerInvitationSpy).toHaveBeenNthCalledWith(
      2,
      TASK_ID,
      'RV3',
      expect.any(Function),
    );
  });
});
