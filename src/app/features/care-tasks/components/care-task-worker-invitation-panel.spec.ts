import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { CareTaskDetailResponse as CareTaskDetailDto } from '@api/models/care-task-detail-response';
import { RevokeWorkerInvitationResponse as RevokeWorkerInvitationResponseDto } from '@api/models/revoke-worker-invitation-response';
import { TaskLaborCostResponse as TaskLaborCostDto } from '@api/models/task-labor-cost-response';
import { WorkerInvitationResponse as WorkerInvitationResponseDto } from '@api/models/worker-invitation-response';
import { WorkerRejoinAdmissionReservationResponse as WorkerRejoinAdmissionReservationDto } from '@api/models/worker-rejoin-admission-reservation-response';
import { WorkerRejoinDecisionResponse as WorkerRejoinDecisionResponseDto } from '@api/models/worker-rejoin-decision-response';
import { AppMissingTranslationHandler } from '@core/i18n/app-missing-translation.handler';
import {
  MissingTranslationHandler,
  provideTranslateService,
  TranslateService,
} from '@ngx-translate/core';
import { MessageService } from 'primeng/api';
import { firstValueFrom, Subject } from 'rxjs';
import {
  CareTaskResult,
  WorkerRejoinRequestsPageResult,
} from '@core/care-tasks/models/care-task.model';
import { CareTaskService } from '../services/care-task.service';
import { CareTaskWorkerInvitationPanel } from './care-task-worker-invitation-panel';

const TASK_ID = '11111111-1111-4111-8111-111111111111';
const REQ_ID_1 = '22222222-2222-4222-8222-222222222221';
const REQ_ID_2 = '22222222-2222-4222-8222-222222222222';
const WORKER_ID = '33333333-3333-4333-8333-333333333331';
const INVITATION_URL = `${window.location.origin}/worker-portal#token=${'A'.repeat(43)}`;
const WORKER_NOT_JOINED_ID = '33333333-3333-4333-8333-333333333332';

type QrGenerator = typeof import('qrcode-generator');

declare const require: (id: 'fs') => {
  readFileSync(path: string, encoding: 'utf8'): string;
};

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

/**
 * Builds labor-cost data with one confirmed worker and one worker without a join timestamp.
 * @param overrides - Labor-cost fields to replace for a test case.
 * @returns {TaskLaborCostDto} Labor-cost response data for the test task.
 */
function makeLaborCost(overrides: Partial<TaskLaborCostDto> = {}): TaskLaborCostDto {
  return {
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
      {
        workerId: WORKER_NOT_JOINED_ID,
        name: 'Unjoined Worker',
        joinedAt: '',
        completedAt: null,
      },
    ],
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
  let getLaborCostSpy: ReturnType<typeof vi.fn<CareTaskService['getLaborCost']>>;

  /**
   * Finds a native button inside the panel by its accessible name.
   * @param label - Exact accessible name.
   * @returns {HTMLButtonElement | undefined} Matching button when rendered.
   */
  function findButton(label: string): HTMLButtonElement | undefined {
    const root: HTMLElement = fixture.nativeElement;
    return Array.from(root.querySelectorAll('button')).find(
      (button) => (button.getAttribute('aria-label') ?? button.textContent?.trim()) === label,
    );
  }

  const activeInvitation: WorkerInvitationResponseDto = {
    taskId: TASK_ID,
    invitationUrl: INVITATION_URL,
    generation: 1,
    invitationActive: true,
    rowVersion: 'rv-inv-2',
  };

  /**
   * Configures TestBed and mounts `CareTaskWorkerInvitationPanel`.
   *
   * @param task - Care task fixture passed via `detail` input.
   * @param [rejoinTaskRowVersion='rv-hdr-from-rejoin'] - Optional header `X-Task-RowVersion` from initial rejoin queue load.
   * @param invitation - Optional active invitation for flows requiring reservation access.
   * @returns {Promise<void>} Resolves once initial invitation, rejoin queue, and labor loads settle.
   */
  async function mountPanel(
    task: CareTaskDetailDto = makeWorkerTask(),
    rejoinTaskRowVersion: string | null = 'rv-hdr-from-rejoin',
    invitation?: WorkerInvitationResponseDto,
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

    if (invitation) {
      getWorkerInvitationSpy.mockResolvedValue({ ok: true, value: invitation });
    }
    createOrReturnWorkerInvitationSpy = vi.fn().mockResolvedValue({
      ok: true,
      value: {
        taskId: TASK_ID,
        invitationUrl: INVITATION_URL,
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

    getLaborCostSpy = vi.fn<CareTaskService['getLaborCost']>().mockResolvedValue({
      ok: true,
      value: makeLaborCost(),
    });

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

  /**
   * Controls when individual QR generator requests settle.
   * @param results - Deferred module responses in invocation order.
   */
  function deferQrGeneration(...results: Subject<QrGenerator>[]): void {
    const panel = fixture.componentInstance;
    const load = vi.fn(panel['loadQrGenerator'].bind(panel));
    for (const result of results) {
      load.mockReturnValueOnce(firstValueFrom(result));
    }
    panel['loadQrGenerator'] = load;
  }

  afterEach(() => {
    vi.restoreAllMocks();
    TestBed.resetTestingModule();
  });

  it('reloads the invitation after rework and creates a link with the reopened version', async () => {
    await mountPanel(makeWorkerTask({ status: 'Completed', rowVersion: 'old' }), null);
    fixture.componentRef.setInput(
      'detail',
      makeWorkerTask({ status: 'InProgress', rowVersion: 'reopened' }),
    );
    await fixture.whenStable();
    expect(getWorkerInvitationSpy).toHaveBeenCalledTimes(2);
    expect(fixture.nativeElement.textContent).toContain('only to the original worker');
    findButton('Create worker invitation')?.click();
    await fixture.whenStable();
    expect(createOrReturnWorkerInvitationSpy).toHaveBeenCalledWith(
      TASK_ID,
      'reopened',
      expect.any(Function),
    );
    expect(fixture.nativeElement.textContent).toContain('same phone number');
    expect(fixture.nativeElement.textContent).not.toContain(INVITATION_URL);
  });

  it('treats 404 WorkerPortal.InvitationNotFound as a normal empty state with CTA and no error banner', async () => {
    await mountPanel(makeWorkerTask());

    expect(findButton('Worker rejoin support')).toBeUndefined();
    expect(fixture.nativeElement.querySelector('#care-task-rejoin-reservation')).toBeNull();
    await fixture.componentInstance.submitReservation();
    expect(fixture.componentInstance['reservationSubmitted']()).toBe(false);
    expect(reserveWorkerRejoinAdmissionSpy).not.toHaveBeenCalled();
    expect(findButton('Approve')?.disabled).toBe(false);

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
    expect(fixture.nativeElement.textContent).toContain('Invitation active');
    expect(fixture.nativeElement.textContent).not.toContain(INVITATION_URL);
    findButton('Show invitation link')?.click();
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain(INVITATION_URL);
  });

  it('keeps a draft only across confirmed refreshes of the same generation', async () => {
    await mountPanel(undefined, undefined, activeInvitation);
    const panel = fixture.componentInstance;
    findButton('Worker rejoin support')?.click();
    await fixture.whenStable();
    const control = panel.reservationForm.controls.admissionReceiptId;
    control.setValue('draft');
    control.markAsDirty();
    control.markAsTouched();
    const refresh = panel.onRetryInvitation();
    fixture.detectChanges();
    expect(findButton('Worker rejoin support')).toBeUndefined();
    await panel.submitReservation();
    expect(reserveWorkerRejoinAdmissionSpy).not.toHaveBeenCalled();
    await refresh;
    await fixture.whenStable();
    expect(control.value).toBe('draft');
    expect(panel.hasUnsavedChanges()).toBe(true);
    expect(findButton('Worker rejoin support')?.getAttribute('aria-expanded')).toBe('true');

    getWorkerInvitationSpy.mockResolvedValueOnce({
      ok: true,
      value: { ...activeInvitation, generation: 2 },
    });
    await panel.onRetryInvitation();
    await fixture.whenStable();
    expect(control.value).toBe('');
    expect(control.untouched).toBe(true);
    expect(panel.hasUnsavedChanges()).toBe(false);
    expect(findButton('Worker rejoin support')?.getAttribute('aria-expanded')).toBe('false');
  });

  it.each([
    { ...activeInvitation, invitationActive: false },
    { ...activeInvitation, taskId: REQ_ID_1 },
  ])('blocks invalid invitations while retaining the queue and history %#', async (value) => {
    await mountPanel(undefined, undefined, value);
    const panel = fixture.componentInstance;
    expect(findButton('Worker rejoin support')).toBeUndefined();
    panel.reservationForm.controls.admissionReceiptId.setValue('blocked');
    await panel.submitReservation();
    expect(reserveWorkerRejoinAdmissionSpy).not.toHaveBeenCalled();
    expect(findButton('Approve')?.disabled).toBe(false);
    expect(fixture.nativeElement.textContent).toContain('Workers joined: 1');
  });

  it('drops a draft when the owner can no longer manage the invitation', async () => {
    await mountPanel(undefined, undefined, activeInvitation);
    const panel = fixture.componentInstance;
    findButton('Worker rejoin support')?.click();
    await fixture.whenStable();
    const control = panel.reservationForm.controls.admissionReceiptId;
    control.setValue('draft');
    control.markAsDirty();
    fixture.componentRef.setInput('detail', makeWorkerTask({ status: 'Verified' }));
    await fixture.whenStable();
    expect(findButton('Worker rejoin support')).toBeUndefined();
    expect(control.value).toBe('');
    expect(panel.hasUnsavedChanges()).toBe(false);
    await panel.submitReservation();
    expect(reserveWorkerRejoinAdmissionSpy).not.toHaveBeenCalled();
  });

  it('clears the result and draft on revoke and starts collapsed after recreation', async () => {
    await mountPanel(undefined, undefined, activeInvitation);
    const panel = fixture.componentInstance;
    findButton('Worker rejoin support')?.click();
    await fixture.whenStable();
    const control = panel.reservationForm.controls.admissionReceiptId;
    control.setValue('rcpt-001');
    await panel.submitReservation();
    expect(panel['activeReservation']()).not.toBeNull();
    control.setValue('next');
    control.markAsDirty();
    panel.openRevokeDialog();
    await panel.confirmRevokeInvitation();
    await fixture.whenStable();
    expect(findButton('Worker rejoin support')).toBeUndefined();
    expect(panel['activeReservation']()).toBeNull();
    expect(control.value).toBe('');
    expect(panel.hasUnsavedChanges()).toBe(false);
    await panel.createOrReturnInvitation();
    await fixture.whenStable();
    expect(findButton('Worker rejoin support')?.getAttribute('aria-expanded')).toBe('false');
  });

  it('requires confirmation again after an uncertain revoke', async () => {
    await mountPanel(undefined, undefined, activeInvitation);
    const panel = fixture.componentInstance;
    findButton('Worker rejoin support')?.click();
    await fixture.whenStable();
    panel.reservationForm.controls.admissionReceiptId.setValue('old');
    revokeWorkerInvitationSpy.mockResolvedValueOnce({
      ok: false,
      error: { kind: 'error', uncertain: true, messageKey: 'Revoke failed.' },
    });
    panel.openRevokeDialog();
    await panel.confirmRevokeInvitation();
    await fixture.whenStable();
    expect(findButton('Worker rejoin support')).toBeUndefined();
    expect(panel.reservationForm.controls.admissionReceiptId.value).toBe('');
    await panel.submitReservation();
    expect(reserveWorkerRejoinAdmissionSpy).not.toHaveBeenCalled();
    expect(fixture.nativeElement.textContent).toContain('Revoke failed.');
    await panel.onRetryInvitation();
    await fixture.whenStable();
    expect(panel['invitationActionError']()).toBeNull();
    expect(findButton('Worker rejoin support')?.getAttribute('aria-expanded')).toBe('false');
  });

  it('keeps a read failure until retry confirms a missing invitation', async () => {
    await mountPanel(undefined, undefined, activeInvitation);
    const panel = fixture.componentInstance;
    revokeWorkerInvitationSpy.mockResolvedValueOnce({
      ok: false,
      error: { kind: 'error', uncertain: true, messageKey: 'Revoke failed.' },
    });
    panel.openRevokeDialog();
    await panel.confirmRevokeInvitation();
    getWorkerInvitationSpy.mockResolvedValueOnce({
      ok: false,
      error: { kind: 'error', messageKey: 'Read failed.' },
    });
    await panel.onRetryInvitation();
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain('Read failed.');
    getWorkerInvitationSpy.mockResolvedValueOnce({
      ok: false,
      error: { kind: 'invitationNotFound' },
    });
    await panel.onRetryInvitation();
    await fixture.whenStable();
    expect(panel['invitationActionError']()).toBeNull();
    expect(fixture.nativeElement.textContent).toContain(
      'No active worker invitation exists for this care task yet.',
    );
    expect(fixture.nativeElement.querySelector('.p-message-error')).toBeNull();
    expect(findButton('Worker rejoin support')).toBeUndefined();
  });

  it.each(['invalidTransition', 'conflict'])('rechecks the invitation after %s', async (kind) => {
    await mountPanel(undefined, undefined, activeInvitation);
    const panel = fixture.componentInstance;
    findButton('Worker rejoin support')?.click();
    await fixture.whenStable();
    const control = panel.reservationForm.controls.admissionReceiptId;
    control.setValue('first');
    await panel.submitReservation();
    expect(panel['activeReservation']()).not.toBeNull();
    control.setValue('draft');
    control.markAsDirty();
    const read = new Subject<CareTaskResult<WorkerInvitationResponseDto>>();
    getWorkerInvitationSpy.mockReturnValueOnce(firstValueFrom(read));
    reserveWorkerRejoinAdmissionSpy.mockResolvedValueOnce({
      ok: false,
      error: { kind, fieldErrors: {}, messageKey: 'Seat failed.' },
    });
    const submission = panel.submitReservation();
    await fixture.whenStable();
    expect(getWorkerInvitationSpy).toHaveBeenCalledTimes(2);
    expect(findButton('Worker rejoin support')).toBeUndefined();
    await panel.submitReservation();
    read.next({ ok: true, value: { ...activeInvitation, invitationActive: false } });
    await submission;
    await fixture.whenStable();
    await panel.submitReservation();
    expect(reserveWorkerRejoinAdmissionSpy).toHaveBeenCalledTimes(2);
    expect(findButton('Worker rejoin support')).toBeUndefined();
    expect(control.value).toBe('');
    expect(panel.hasUnsavedChanges()).toBe(false);
    expect(panel['reservationError']()).toBeNull();
    expect(panel['activeReservation']()).toBeNull();
    expect(findButton('Approve')?.disabled).toBe(false);
    expect(fixture.nativeElement.textContent).toContain('Workers joined: 1');
  });

  it.each(['invitationNotFound', 'invitationNotAllowed', 'admissionBusy'])(
    'allows receipt correction only for admission errors after %s',
    async (kind) => {
      await mountPanel(undefined, undefined, activeInvitation);
      const panel = fixture.componentInstance;
      findButton('Worker rejoin support')?.click();
      await fixture.whenStable();
      const control = panel.reservationForm.controls.admissionReceiptId;
      control.setValue('draft');
      const failure = { ok: false, error: { kind, fieldErrors: {}, messageKey: 'Failed.' } };
      reserveWorkerRejoinAdmissionSpy.mockResolvedValueOnce(failure);
      await panel.submitReservation();
      await fixture.whenStable();
      expect(getWorkerInvitationSpy).toHaveBeenCalledTimes(1);
      if (kind === 'admissionBusy') {
        expect(control.value).toBe('draft');
        control.setValue('corrected');
        await panel.submitReservation();
        expect(reserveWorkerRejoinAdmissionSpy).toHaveBeenCalledTimes(2);
        return;
      }
      expect(control.value).toBe('');
      expect(findButton('Worker rejoin support')).toBeUndefined();
      await panel.createOrReturnInvitation();
      revokeWorkerInvitationSpy.mockResolvedValueOnce(failure);
      panel.openRevokeDialog();
      await panel.confirmRevokeInvitation();
      await fixture.whenStable();
      expect(findButton('Worker rejoin support')).toBeUndefined();
      expect(panel['invitationForTask']()).toBeNull();
    },
  );

  it('ignores a late reservation after returning to the original task', async () => {
    await mountPanel(undefined, undefined, activeInvitation);
    const panel = fixture.componentInstance;
    const mutated = vi.spyOn(panel.taskMutated, 'emit');
    const pending = new Subject<CareTaskResult<WorkerRejoinAdmissionReservationDto>>();
    reserveWorkerRejoinAdmissionSpy.mockReturnValueOnce(firstValueFrom(pending));
    findButton('Worker rejoin support')?.click();
    await fixture.whenStable();
    panel.reservationForm.controls.admissionReceiptId.setValue('old');
    const submission = panel.submitReservation();
    expect(reserveWorkerRejoinAdmissionSpy).toHaveBeenCalledTimes(1);
    fixture.componentRef.setInput('detail', makeWorkerTask({ id: REQ_ID_1 }));
    await fixture.whenStable();
    fixture.componentRef.setInput('detail', makeWorkerTask());
    await fixture.whenStable();
    getWorkerRejoinRequestsSpy.mockClear();
    pending.next({
      ok: true,
      value: {
        reservationId: 'resv-1',
        taskId: TASK_ID,
        admissionReceiptId: 'rcpt-001',
        status: 'Active',
        expiresAt: '2099-01-01T00:00:00Z',
        taskRowVersion: 'rv-after-reserve',
      },
    });
    await submission;
    expect(mutated).not.toHaveBeenCalled();
    expect(getWorkerRejoinRequestsSpy).not.toHaveBeenCalled();
    expect(panel['activeReservation']()).toBeNull();
    expect(panel['latestTaskRowVersion']()).toBe('rv-hdr-from-rejoin');
    expect(panel.hasUnsavedChanges()).toBe(false);
  });

  it('requires a queue check after an assignment conflict without granting approval', async () => {
    await mountPanel();
    const panel = fixture.componentInstance;
    const mutated = vi.spyOn(panel.taskMutated, 'emit');
    approveWorkerRejoinRequestSpy.mockResolvedValueOnce({
      ok: false,
      error: {
        kind: 'conflict',
        errorCode: 'WorkerPortal.TaskAlreadyAssigned',
        messageKey:
          'This task is already assigned. Check who accepted it before approving a rejoin request.',
        fieldErrors: {},
        resourceErrors: {},
        unmappedErrors: [],
        uncertain: false,
      },
    });
    panel.openApproveDialog(panel['rejoinItems']()[0]);
    await fixture.whenStable();
    panel.approveSelectedForm.controls.selectedWorkerId.setValue(WORKER_ID);
    await panel.confirmApproveRejoin();
    expect(panel['approveError']()?.messageKey).toContain('Check who accepted it');
    await panel.confirmApproveRejoin();
    expect(approveWorkerRejoinRequestSpy).toHaveBeenCalledTimes(1);
    expect(mutated).not.toHaveBeenCalled();
  });

  it('uses X-Task-RowVersion header when reserving admission seats and sends dual rowVersions for approve/deny', async () => {
    await mountPanel(undefined, undefined, activeInvitation);
    findButton('Worker rejoin support')?.click();
    await fixture.whenStable();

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
    findButton('Worker rejoin support')?.click();
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).not.toContain('Active reservation');
    expect(fixture.nativeElement.textContent).not.toContain('rcpt-001');
    findButton('Worker rejoin support')?.click();
    await fixture.whenStable();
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
    await fixture.whenStable();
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
      expect(writeTextSpy).toHaveBeenCalledWith(INVITATION_URL);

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

    createOrReturnWorkerInvitationSpy.mockResolvedValueOnce({
      ok: true,
      value: {
        taskId: TASK_ID,
        invitationUrl: '',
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

    const getActiveBtn = findButton('Get active link');
    expect(getActiveBtn).toBeInstanceOf(HTMLButtonElement);
    expect(getActiveBtn?.disabled).toBe(false);
    getActiveBtn?.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(createOrReturnWorkerInvitationSpy).toHaveBeenNthCalledWith(
      2,
      TASK_ID,
      'RV3',
      expect.any(Function),
    );
    expect(findButton('Copy invitation link')).toBeInstanceOf(HTMLButtonElement);
    expect(findButton('Get active link') !== undefined).toBe(false);
  });

  it('shows only confirmed joined workers and automatically displays pending requests', async () => {
    await mountPanel(undefined, undefined, activeInvitation);
    const root: HTMLElement = fixture.nativeElement;
    expect(root.textContent).toContain('Workers joined: 1');
    const heading = root.querySelector(
      'section[aria-labelledby="care-task-worker-portal-heading"] > div:first-child',
    );
    expect(heading?.querySelector('button, [role="button"]')).toBeNull();
    expect(findButton('Refresh worker queue')).toBeUndefined();
    expect(
      root.querySelector('section[aria-labelledby="care-task-worker-portal-heading"] ul li')
        ?.textContent,
    ).toContain('Tran Minh');
    expect(root.textContent).not.toContain('Unjoined Worker');
    expect(findButton('Approve')).toBeDefined();
    const reservation = findButton('Worker rejoin support');
    expect(reservation?.getAttribute('aria-expanded')).toBe('false');
    reservation?.click();
    await fixture.whenStable();
    expect(reservation?.getAttribute('aria-expanded')).toBe('true');
  });

  it('distinguishes a failed worker load from an empty task and requires an explicit manual choice', async () => {
    await mountPanel();
    getLaborCostSpy.mockResolvedValueOnce({
      ok: true,
      value: makeLaborCost({ taskId: REQ_ID_1 }),
    });
    findButton('Approve')?.click();
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain('Could not load joined workers.');
    expect(fixture.nativeElement.textContent).not.toContain(
      'No workers have joined this task yet.',
    );

    const root: HTMLElement = fixture.nativeElement;
    expect(root.querySelector('#care-task-rejoin-worker-manual')).toBeNull();
    const confirmApproval = root.querySelector<HTMLButtonElement>(
      'button[form="care-task-approve-rejoin-form"][aria-label="Confirm approval"]',
    );
    expect(confirmApproval?.disabled).toBe(true);
    fixture.componentInstance.approveManualForm.controls.manualWorkerId.setValue(WORKER_ID);
    await fixture.componentInstance.confirmApproveRejoin();
    expect(approveWorkerRejoinRequestSpy).not.toHaveBeenCalled();

    getLaborCostSpy.mockResolvedValueOnce({
      ok: true,
      value: makeLaborCost({ workers: [] }),
    });
    const retry = findButton('Retry');
    expect(retry).toBeDefined();
    retry?.click();
    await fixture.whenStable();
    expect(getLaborCostSpy).toHaveBeenCalledTimes(3);
    expect(getWorkerRejoinRequestsSpy).toHaveBeenCalledTimes(1);
    expect(approveWorkerRejoinRequestSpy).not.toHaveBeenCalled();
    expect(root.textContent).toContain('No workers have joined this task yet.');
    expect(root.textContent).toContain('No joined workers were found for this task.');
    expect(findButton('Retry')).toBeUndefined();
    expect(root.textContent).not.toContain('Could not load joined workers.');
    expect(root.querySelector('#care-task-rejoin-worker-manual')).toBeNull();

    const advanced = findButton('Advanced: Enter a verified worker UUID');
    expect(advanced).toBeDefined();
    advanced?.click();
    await fixture.whenStable();
    expect(root.querySelector('#care-task-rejoin-worker-manual')).toBeInstanceOf(HTMLInputElement);
    fixture.componentInstance.approveManualForm.controls.manualWorkerId.setValue('invalid');
    await fixture.componentInstance.confirmApproveRejoin();
    expect(approveWorkerRejoinRequestSpy).not.toHaveBeenCalled();
    fixture.componentInstance.approveManualForm.controls.manualWorkerId.setValue(WORKER_ID);
    await Promise.all([
      fixture.componentInstance.confirmApproveRejoin(),
      fixture.componentInstance.confirmApproveRejoin(),
    ]);
    expect(approveWorkerRejoinRequestSpy).toHaveBeenCalledTimes(1);
  });

  it('reads the owner queue once on browser return while preserving the selected and manual worker drafts', async () => {
    await mountPanel();
    findButton('Approve')?.click();
    await fixture.whenStable();
    expect(getLaborCostSpy).toHaveBeenCalledTimes(2);
    const selected = fixture.componentInstance.approveSelectedForm.controls.selectedWorkerId;
    const manual = fixture.componentInstance.approveManualForm.controls.manualWorkerId;
    selected.setValue(WORKER_ID);
    selected.markAsDirty();
    manual.setValue(WORKER_NOT_JOINED_ID);
    manual.markAsDirty();

    window.dispatchEvent(new Event('blur'));
    window.dispatchEvent(new Event('focus'));
    document.dispatchEvent(new Event('visibilitychange'));
    await fixture.whenStable();

    expect(getWorkerInvitationSpy).toHaveBeenCalledTimes(2);
    expect(getWorkerRejoinRequestsSpy).toHaveBeenCalledTimes(2);
    expect(getWorkerRejoinRequestsSpy).toHaveBeenLastCalledWith(
      TASK_ID,
      1,
      expect.any(Number),
      'rv-detail-1',
      expect.any(Function),
    );
    expect(getLaborCostSpy).toHaveBeenCalledTimes(3);
    expect(selected.value).toBe(WORKER_ID);
    expect(selected.dirty).toBe(true);
    expect(manual.value).toBe(WORKER_NOT_JOINED_ID);
    expect(manual.dirty).toBe(true);
    expect(approveWorkerRejoinRequestSpy).not.toHaveBeenCalled();

    findButton('Advanced: Enter a verified worker UUID')?.click();
    await fixture.whenStable();
    findButton('Choose from task workers')?.click();
    await fixture.whenStable();
    expect(getLaborCostSpy).toHaveBeenCalledTimes(4);
    expect(selected.value).toBe(WORKER_ID);

    fixture.destroy();
    window.dispatchEvent(new Event('blur'));
    window.dispatchEvent(new Event('focus'));
    expect(getWorkerInvitationSpy).toHaveBeenCalledTimes(2);
    expect(getLaborCostSpy).toHaveBeenCalledTimes(4);
  });

  it('keeps approval locked after a 409 until the owner checks the queue, then requires a fresh confirmation', async () => {
    await mountPanel();
    findButton('Approve')?.click();
    await fixture.whenStable();
    const selected = fixture.componentInstance.approveSelectedForm.controls.selectedWorkerId;
    selected.setValue(WORKER_ID);
    approveWorkerRejoinRequestSpy.mockResolvedValueOnce({
      ok: false,
      error: {
        kind: 'conflict',
        messageKey: 'Another owner changed the request.',
        traceId: 'owner-decision-409',
        fieldErrors: {},
        resourceErrors: {},
        unmappedErrors: [],
        uncertain: false,
      },
    });
    findButton('Confirm approval')?.click();
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    expect(root.textContent).toContain('Another owner changed the request.');
    expect(root.outerHTML).not.toContain('owner-decision-409');
    expect(findButton('Confirm approval')?.disabled).toBe(true);
    const pending = fixture.componentInstance['rejoinItems']()[0];
    getWorkerRejoinRequestsSpy.mockResolvedValueOnce({
      ok: true,
      value: {
        page: {
          items: [{ ...pending, requestRowVersion: 'read-after-409' }],
          metadata: {
            pageNumber: 1,
            pageSize: 10,
            totalCount: 1,
            totalPages: 1,
            hasPreviousPage: false,
            hasNextPage: false,
          },
        },
        taskRowVersion: 'task-after-409',
      },
    });

    findButton('Check current task and queue')?.click();
    await fixture.whenStable();
    expect(getWorkerRejoinRequestsSpy).toHaveBeenCalledTimes(2);
    expect(approveWorkerRejoinRequestSpy).toHaveBeenCalledTimes(1);
    expect(selected.value).toBe(WORKER_ID);
    expect(findButton('Confirm approval')?.disabled).toBe(false);

    findButton('Confirm approval')?.click();
    await fixture.whenStable();
    expect(approveWorkerRejoinRequestSpy).toHaveBeenCalledTimes(2);
    expect(approveWorkerRejoinRequestSpy).toHaveBeenLastCalledWith(
      TASK_ID,
      REQ_ID_1,
      {
        selectedWorkerId: WORKER_ID,
        requestRowVersion: 'read-after-409',
        taskRowVersion: 'task-after-409',
      },
      expect.any(Function),
    );
  });

  it.each([false, true])(
    'shows the native share action only when supported (%s)',
    async (supported) => {
      const original = Object.getOwnPropertyDescriptor(navigator, 'share');
      const share = vi.fn().mockResolvedValue(undefined);
      Object.defineProperty(navigator, 'share', {
        configurable: true,
        value: supported ? share : undefined,
      });
      try {
        await mountPanel();
        await fixture.componentInstance.createOrReturnInvitation();
        await fixture.whenStable();
        const copy = findButton('Copy invitation link');
        const shareButton = findButton('Share invitation link');
        const qr = findButton('Show invitation QR');
        const showLink = findButton('Show invitation link');
        expect(findButton('Get active link') !== undefined).toBe(false);
        expect(copy).toBeInstanceOf(HTMLButtonElement);
        expect(findButton('Revoke invitation')).toBeInstanceOf(HTMLButtonElement);
        expect(showLink).toBeInstanceOf(HTMLButtonElement);
        showLink?.click();
        await fixture.whenStable();
        expect(findButton('Hide invitation link')).toBeInstanceOf(HTMLButtonElement);
        expect(copy?.parentElement?.parentElement).toBe(qr?.parentElement);
        expect(qr?.getAttribute('aria-haspopup')).toBe('dialog');
        if (supported) {
          expect(shareButton?.parentElement?.parentElement).toBe(qr?.parentElement);
          expect(shareButton).toBeInstanceOf(HTMLButtonElement);
          shareButton?.click();
          expect(share).toHaveBeenCalledWith({ url: INVITATION_URL });
        } else {
          expect(shareButton).toBeUndefined();
        }
      } finally {
        if (original) {
          Object.defineProperty(navigator, 'share', original);
        } else {
          Reflect.deleteProperty(navigator, 'share');
        }
      }
    },
  );

  it('opens the QR dialog while loading and ignores an obsolete result after close and reopen', async () => {
    await mountPanel();
    expect(findButton('Worker rejoin support')).toBeUndefined();

    const panel = fixture.componentInstance;
    await panel.createOrReturnInvitation();
    await fixture.whenStable();
    const support = findButton('Worker rejoin support');
    expect(support?.getAttribute('aria-expanded')).toBe('false');
    const { default: generator } = await import('qrcode-generator');
    const obsolete = new Subject<QrGenerator>();
    const current = new Subject<QrGenerator>();
    deferQrGeneration(obsolete, current);
    const staleAttempt = panel.showInvitationQr();
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    const dialog = root.querySelector('[role="dialog"]');
    const titleId = dialog?.getAttribute('aria-labelledby');
    expect(titleId && document.getElementById(titleId)?.textContent?.trim()).toBe(
      'Invitation QR code',
    );
    expect(dialog?.querySelector('[role="status"]')?.textContent).toContain('Loading…');
    expect(dialog?.querySelector('img')).toBeNull();
    const close = dialog?.querySelector<HTMLButtonElement>('button[aria-label="Close"]');
    expect(close).toBeInstanceOf(HTMLButtonElement);
    close?.click();
    await fixture.whenStable();
    expect(panel['qrDialogVisible']()).toBe(false);
    expect(root.querySelector('img[alt="Invitation QR code"]')).toBeNull();
    expect(support?.getAttribute('aria-expanded')).toBe('false');

    const activeAttempt = panel.showInvitationQr();
    obsolete.next(generator);
    await staleAttempt;
    await fixture.whenStable();
    expect(root.querySelector('[role="dialog"] [role="status"]')?.textContent).toContain(
      'Loading…',
    );
    expect(root.querySelector('img[alt="Invitation QR code"]')).toBeNull();
    current.next(generator);
    await activeAttempt;
    await fixture.whenStable();
    expect(root.querySelector('[role="dialog"] img[alt="Invitation QR code"]')).toBeInstanceOf(
      HTMLImageElement,
    );
    expect(root.querySelector('[role="dialog"] [role="status"]')).toBeNull();
  });

  it('drops a stale generation failure after the same task receives a different invitation', async () => {
    await mountPanel();
    const panel = fixture.componentInstance;
    await panel.createOrReturnInvitation();
    const obsolete = new Subject<QrGenerator>();
    const current = new Subject<QrGenerator>();
    deferQrGeneration(obsolete, current);
    const staleAttempt = panel.showInvitationQr();
    getWorkerInvitationSpy.mockResolvedValueOnce({
      ok: true,
      value: {
        taskId: TASK_ID,
        invitationUrl: INVITATION_URL.replace(/A{43}$/, 'B'.repeat(43)),
        generation: 2,
        invitationActive: true,
        rowVersion: 'rv-inv-next',
      },
    } satisfies CareTaskResult<WorkerInvitationResponseDto>);
    await panel.onRetryInvitation();
    await fixture.whenStable();
    expect(panel['qrDialogVisible']()).toBe(false);
    const activeAttempt = panel.showInvitationQr();
    obsolete.error(new Error('Obsolete QR generation'));
    await staleAttempt;
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    expect(root.querySelector('[role="dialog"] [role="status"]')).not.toBeNull();
    expect(root.textContent).not.toContain('Could not create invitation QR code.');

    current.error(new Error('Current QR generation'));
    await activeAttempt;
    await fixture.whenStable();
    expect(root.textContent).toContain('Could not create invitation QR code.');
    expect(root.querySelector('[role="dialog"] [role="status"]')).toBeNull();
    root.querySelector<HTMLButtonElement>('[role="dialog"] button[aria-label="Close"]')?.click();
    await fixture.whenStable();
    await panel.showInvitationQr();
    await fixture.whenStable();
    expect(root.textContent).not.toContain('Could not create invitation QR code.');
    expect(root.querySelector('img[alt="Invitation QR code"]')).toBeInstanceOf(HTMLImageElement);
  });

  it.each(['another task', 'revoke', 'destroy'])(
    'discards unfinished QR work after %s',
    async (ending) => {
      await mountPanel();
      const panel = fixture.componentInstance;
      await panel.createOrReturnInvitation();
      const obsolete = new Subject<QrGenerator>();
      deferQrGeneration(obsolete);
      const attempt = panel.showInvitationQr();
      await fixture.whenStable();
      expect(panel['qrDialogVisible']()).toBe(true);

      const { default: generator } = await import('qrcode-generator');
      if (ending === 'another task') {
        fixture.componentRef.setInput('detail', makeWorkerTask({ id: REQ_ID_1 }));
        obsolete.next(generator);
      } else if (ending === 'revoke') {
        panel.openRevokeDialog();
        await panel.confirmRevokeInvitation();
        obsolete.next(generator);
      } else {
        fixture.destroy();
        obsolete.error(new Error('Destroyed QR generation'));
      }
      await attempt;
      if (ending !== 'destroy') {
        await fixture.whenStable();
        const root: HTMLElement = fixture.nativeElement;
        expect(root.querySelector('img[alt="Invitation QR code"]')).toBeNull();
      }
      expect(panel['qrDialogVisible']()).toBe(false);
      expect(panel['qrDataUrl']()).toBeNull();
      expect(panel['qrError']()).toBe(false);
      expect(panel['qrLoading']()).toBe(false);
    },
  );

  it('omits the empty queue and lets the owner reserve a seat with no joined workers', async () => {
    await mountPanel(undefined, undefined, activeInvitation);
    getLaborCostSpy.mockResolvedValueOnce({ ok: true, value: makeLaborCost({ workers: [] }) });
    getWorkerRejoinRequestsSpy.mockResolvedValueOnce({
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
        taskRowVersion: 'rv-empty-queue',
      },
    } satisfies CareTaskResult<WorkerRejoinRequestsPageResult>);
    await Promise.all([
      fixture.componentInstance.reloadWorkerCandidates(),
      fixture.componentInstance['onRetryQueue'](),
    ]);
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    expect(root.textContent).toContain('No workers have joined this task yet.');
    expect(root.querySelector('[aria-labelledby="care-task-rejoin-queue-heading"]')).toBeNull();
    expect(root.querySelector('app-table')).toBeNull();
    const reserveButton = findButton('Worker rejoin support');
    expect(reserveButton).toBeInstanceOf(HTMLButtonElement);
    reserveButton?.click();
    await fixture.whenStable();
    expect(reserveButton?.getAttribute('aria-expanded')).toBe('true');
    expect(root.querySelector<HTMLElement>('#care-task-rejoin-reservation')?.hidden).toBe(false);
    fixture.componentInstance.reservationForm.controls.admissionReceiptId.setValue('rcpt-empty');
    await fixture.componentInstance.submitReservation();
    expect(reserveWorkerRejoinAdmissionSpy).toHaveBeenCalledWith(
      TASK_ID,
      { admissionReceiptId: 'rcpt-empty', taskRowVersion: 'rv-empty-queue' },
      expect.any(Function),
    );
  });

  it('shows the request actions with zero joined workers and returns from an empty late page', async () => {
    await mountPanel(undefined, undefined, activeInvitation);
    getLaborCostSpy.mockResolvedValueOnce({ ok: true, value: makeLaborCost({ workers: [] }) });
    await fixture.componentInstance.reloadWorkerCandidates();
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    const queue = root.querySelector('[aria-labelledby="care-task-rejoin-queue-heading"]');
    expect(findButton('Worker rejoin support')?.getAttribute('aria-expanded')).toBe('false');
    expect(root.textContent).toContain('No workers have joined this task yet.');
    expect(queue?.querySelector('table')).not.toBeNull();
    expect(findButton('Approve')?.disabled).toBe(false);
    expect(findButton('Deny')?.disabled).toBe(false);
    const approve = queue?.querySelector<HTMLButtonElement>('tbody button[aria-label="Approve"]');
    expect(approve?.querySelector('.pi-check')).not.toBeNull();
    expect(approve?.textContent?.trim()).toBe('');
    approve?.dispatchEvent(new FocusEvent('focus'));
    expect(document.body.querySelector('[role="tooltip"]')?.textContent).toBe('Approve');
    approve?.dispatchEvent(new FocusEvent('blur'));

    savingSig.set(true);
    await fixture.whenStable();
    expect(approve?.disabled).toBe(true);
    approve?.click();
    expect(root.querySelector('form#care-task-approve-rejoin-form')).toBeNull();
    savingSig.set(false);
    await fixture.whenStable();

    getWorkerRejoinRequestsSpy.mockResolvedValueOnce({
      ok: true,
      value: {
        page: {
          items: [],
          metadata: {
            pageNumber: 3,
            pageSize: 10,
            totalCount: 1,
            totalPages: 1,
            hasPreviousPage: true,
            hasNextPage: false,
          },
        },
        taskRowVersion: 'rv-late-queue',
      },
    } satisfies CareTaskResult<WorkerRejoinRequestsPageResult>);
    await fixture.componentInstance['onRetryQueue']();
    await fixture.whenStable();
    expect(findButton('Previous')?.disabled).toBe(false);
    findButton('Previous')?.click();
    await fixture.whenStable();
    expect(getWorkerRejoinRequestsSpy).toHaveBeenLastCalledWith(
      TASK_ID,
      1,
      expect.any(Number),
      expect.any(String),
      expect.any(Function),
    );
    expect(findButton('Approve')?.disabled).toBe(false);
  });

  it('uses one localized disclosure and closes it when the task changes', async () => {
    await mountPanel(undefined, undefined, activeInvitation);
    const translate = TestBed.inject(TranslateService);
    await firstValueFrom(translate.use('en'));
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    const toggle = findButton('Worker rejoin support');
    expect(toggle?.type).toBe('button');
    expect(toggle?.getAttribute('aria-expanded')).toBe('false');
    const region = root.querySelector<HTMLElement>('#care-task-rejoin-reservation');
    expect(toggle?.getAttribute('aria-controls')).toBe(region?.id);
    expect(region?.hidden).toBe(true);
    expect(root.querySelector('#care-task-rejoin-receipt-id')).toBeNull();

    const catalog = JSON.parse(require('fs').readFileSync('public/i18n/vi.json', 'utf8'));
    translate.setTranslation('vi', catalog);
    await firstValueFrom(translate.use('vi'));
    await fixture.whenStable();
    expect(findButton('Hỗ trợ nhân công vào lại')).toBe(toggle);
    toggle?.click();
    await fixture.whenStable();
    expect(toggle?.getAttribute('aria-expanded')).toBe('true');
    expect(region?.hidden).toBe(false);
    expect(region?.querySelector('h3')?.textContent?.trim()).toBe('Giữ suất vào lại');
    expect(findButton('Giữ suất')).toBeInstanceOf(HTMLButtonElement);

    getWorkerInvitationSpy.mockResolvedValueOnce({
      ok: true,
      value: { ...activeInvitation, taskId: REQ_ID_1 },
    });
    fixture.componentRef.setInput('detail', makeWorkerTask({ id: REQ_ID_1 }));
    await fixture.whenStable();
    expect(toggle?.isConnected).toBe(false);
    expect(findButton('Hỗ trợ nhân công vào lại')?.getAttribute('aria-expanded')).toBe('false');
    expect(root.querySelector<HTMLElement>('#care-task-rejoin-reservation')?.hidden).toBe(true);
    expect(root.querySelector('#care-task-rejoin-receipt-id')).toBeNull();
  });

  it('hides field and submission errors on close and restores the unsubmitted receipt on reopen', async () => {
    await mountPanel(undefined, undefined, activeInvitation);
    const root: HTMLElement = fixture.nativeElement;
    const toggle = findButton('Worker rejoin support');
    toggle?.click();
    await fixture.whenStable();
    findButton('Reserve admission seat')?.click();
    await fixture.whenStable();
    expect(root.querySelector('#care-task-rejoin-receipt-error')).not.toBeNull();
    toggle?.click();
    await fixture.whenStable();
    expect(root.querySelector('#care-task-rejoin-receipt-error')).toBeNull();

    toggle?.click();
    await fixture.whenStable();
    const input = root.querySelector<HTMLInputElement>('#care-task-rejoin-receipt-id');
    expect(input).toBeInstanceOf(HTMLInputElement);
    if (input) {
      input.value = 'rcpt-draft';
      input.dispatchEvent(new Event('input'));
    }
    reserveWorkerRejoinAdmissionSpy.mockResolvedValueOnce({
      ok: false,
      error: {
        kind: 'conflict',
        messageKey: 'Could not reserve this seat.',
        traceId: 'reservation-conflict',
        fieldErrors: {},
        resourceErrors: {},
        unmappedErrors: [],
        uncertain: false,
      },
    });
    findButton('Reserve admission seat')?.click();
    await fixture.whenStable();
    expect(root.textContent).toContain('Could not reserve this seat.');
    expect(getWorkerInvitationSpy).toHaveBeenCalledTimes(2);
    expect(reserveWorkerRejoinAdmissionSpy).toHaveBeenCalledTimes(1);
    const refreshedToggle = findButton('Worker rejoin support');
    expect(refreshedToggle?.getAttribute('aria-expanded')).toBe('true');
    refreshedToggle?.click();
    await fixture.whenStable();
    expect(root.textContent).not.toContain('Could not reserve this seat.');
    expect(root.querySelector('#care-task-rejoin-receipt-id')).toBeNull();
    expect(fixture.componentInstance.hasUnsavedChanges()).toBe(true);

    refreshedToggle?.click();
    await fixture.whenStable();
    expect(root.querySelector<HTMLInputElement>('#care-task-rejoin-receipt-id')?.value).toBe(
      'rcpt-draft',
    );
    expect(root.textContent).toContain('Could not reserve this seat.');

    getWorkerInvitationSpy.mockResolvedValueOnce({ ok: false, error: { kind: 'discarded' } });
    await fixture.componentInstance.onRetryInvitation();
    await fixture.whenStable();
    expect(findButton('Worker rejoin support')).toBeUndefined();
    expect(fixture.componentInstance['reservationError']()).toBeNull();
    expect(fixture.componentInstance.hasUnsavedChanges()).toBe(false);
  });

  it('rejects foreign, mismatched, and inactive links and clears sharing state when the link changes', async () => {
    await mountPanel();
    await fixture.componentInstance.createOrReturnInvitation();
    fixture.componentInstance.toggleInvitationUrl();
    await fixture.componentInstance.showInvitationQr();
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    expect(root.querySelector('code')?.textContent).toBe(INVITATION_URL);
    expect(root.querySelector('img[alt="Invitation QR code"]')).toBeInstanceOf(HTMLImageElement);

    const replacementUrl = INVITATION_URL.replace(/A{43}$/, 'B'.repeat(43));
    for (const invitation of [
      { taskId: TASK_ID, invitationUrl: replacementUrl, invitationActive: true },
      {
        taskId: TASK_ID,
        invitationUrl: `https://outside.example/worker-portal#token=${'C'.repeat(43)}`,
        invitationActive: true,
      },
      { taskId: REQ_ID_1, invitationUrl: INVITATION_URL, invitationActive: true },
      { taskId: TASK_ID, invitationUrl: INVITATION_URL, invitationActive: false },
    ]) {
      getWorkerInvitationSpy.mockResolvedValueOnce({
        ok: true,
        value: { ...invitation, generation: 1, rowVersion: 'rv-inv-3' },
      } satisfies CareTaskResult<WorkerInvitationResponseDto>);
      await fixture.componentInstance.onRetryInvitation();
      fixture.detectChanges();
      expect(root.querySelector('code')).toBeNull();
      expect(root.querySelector('img[alt="Invitation QR code"]')).toBeNull();
      if (invitation.invitationUrl === replacementUrl) {
        expect(findButton('Copy invitation link')).toBeDefined();
      } else {
        expect(findButton('Copy invitation link')).toBeUndefined();
        expect(findButton('Show invitation QR')).toBeUndefined();
      }
    }
  });
});
