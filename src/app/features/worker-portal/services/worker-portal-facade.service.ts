import { HttpErrorResponse } from '@angular/common/http';
import { WorkerListRegion } from '../utils/worker-page-query.util';
import { DestroyRef, inject, Injectable, signal } from '@angular/core';
import { PaginatedListOfWorkerProgressUpdateItemResponse as PaginatedListOfWorkerProgressUpdateItemDto } from '@api/models/paginated-list-of-worker-progress-update-item-response';
import { PaginatedListOfWorkerResourceItemResponse as PaginatedListOfWorkerResourceItemDto } from '@api/models/paginated-list-of-worker-resource-item-response';
import { PaginatedListOfWorkerTargetPlantItemResponse as PaginatedListOfWorkerTargetPlantItemDto } from '@api/models/paginated-list-of-worker-target-plant-item-response';
import { WorkerCompletionHistoryItemResponse as WorkerCompletionHistoryItemDto } from '@api/models/worker-completion-history-item-response';
import { WorkerCompletionTextDescriptorResponse as WorkerCompletionTextDescriptorDto } from '@api/models/worker-completion-text-descriptor-response';
import { WorkerJoinSessionResponse as WorkerJoinSessionDto } from '@api/models/worker-join-session-response';
import { WorkerPortalPaginatedListOfWorkerCompletionPhotoItemResponse as WorkerPortalPaginatedListOfWorkerCompletionPhotoItemDto } from '@api/models/worker-portal-paginated-list-of-worker-completion-photo-item-response';
import { WorkerProgressUpdateItemResponse as WorkerProgressUpdateItemDto } from '@api/models/worker-progress-update-item-response';
import { WorkerRecoveryReceiptResponse as WorkerRecoveryReceiptDto } from '@api/models/worker-recovery-receipt-response';
import { WorkerResourceItemResponse as WorkerResourceItemDto } from '@api/models/worker-resource-item-response';
import { WorkerTargetPlantItemResponse as WorkerTargetPlantItemDto } from '@api/models/worker-target-plant-item-response';
import { WorkerTaskDetailResponse as WorkerTaskDetailDto } from '@api/models/worker-task-detail-response';
import {
  WORKER_PORTAL_COMPLETION_CHUNKS_PAGE_SIZE,
  WORKER_PORTAL_COMPLETION_NOTES_MAX_LENGTH,
  WORKER_PORTAL_DEFAULT_PAGE_SIZE,
  WORKER_PORTAL_MAX_COMPLETION_PHOTOS,
  WORKER_PORTAL_PAGING_MAX_OFFSET,
  WORKER_PORTAL_POLL_INTERVAL_MS,
  WORKER_PORTAL_POLL_RESUME_DEBOUNCE_MS,
  WorkerIssueFlagValue,
} from '../constants/worker-portal.constants';
import {
  WorkerCommitUnknownInfo,
  WorkerCurrentCompletionView,
  WorkerHistoryDetailView,
  WorkerPhotoQueueItem,
  WorkerPortalParsedError,
  WorkerProtectedPhotoView,
} from '../models/worker-portal.model';
import {
  parseWorkerPortalError,
  parseWorkerPortalErrorAsync,
} from '../utils/worker-portal-error.util';
import {
  extractAndScrubWorkerPortalToken,
  parseWorkerJoinJwtClaims,
} from '../utils/worker-portal-jwt.util';
import { WorkerPortalApiService, WorkerProjectionSafetyError } from './worker-portal-api.service';
import { WorkerPortalMediaService, WorkerStaleMediaError } from './worker-portal-media.service';
import { WorkerPortalSessionService } from './worker-portal-session.service';

export interface PaginationSummary {
  pageNumber: number;
  pageSize: number;
  totalCount: number;
  totalPages: number;
}

const DEFAULT_PAGINATION: PaginationSummary = {
  pageNumber: 1,
  pageSize: WORKER_PORTAL_DEFAULT_PAGE_SIZE,
  totalCount: 0,
  totalPages: 0,
};

/**
 * Central state orchestrator for the Worker Portal feature across all 4 phases (`Entry/Bootstrap`,
 * `Join/ExplicitRejoin`, `Recovery`, and `TaskWorkspace`) (`FE-WP-001`..`FE-WP-016`).
 */
@Injectable({ providedIn: 'root' })
export class WorkerPortalFacadeService {
  private readonly api = inject(WorkerPortalApiService);
  private readonly media = inject(WorkerPortalMediaService);
  readonly session = inject(WorkerPortalSessionService);
  private readonly destroyRef = inject(DestroyRef);

  // Entry / Bootstrap signals
  readonly locationTokenStatus = signal<'present' | 'missing' | 'malformed' | null>(null);
  readonly globalError = signal<WorkerPortalParsedError | null>(null);
  readonly isBootstrapping = signal<boolean>(false);
  readonly admissionReceiptId = signal<string | null>(null);

  // Join / Rejoin signals
  readonly joinSubmitting = signal<boolean>(false);
  readonly joinError = signal<WorkerPortalParsedError | null>(null);
  readonly requiresExplicitRejoin = signal<boolean>(false);
  readonly joinSidBlocked = signal<boolean>(false);
  readonly joinCommitUnknown = signal<WorkerCommitUnknownInfo | null>(null);
  private inMemoryPendingJoinCredentials: { name: string; phoneNumber: string } | null = null;

  // Recovery signals
  readonly recoveryError = signal<WorkerPortalParsedError | null>(null);
  readonly recoveryPollingPausedReason = signal<'hidden' | 'offline' | null>(null);
  readonly recoveryCooldownSeconds = signal<number>(0);
  readonly recoveryRedeemInFlight = signal<boolean>(false);
  readonly recoveryCommitUnknown = signal<WorkerCommitUnknownInfo | null>(null);
  readonly recoveryTerminalStatus = signal<'Denied' | 'Expired' | null>(null);

  private readonly workspacePages: Record<WorkerListRegion, number> = {
    Resource: 1,
    Plant: 1,
    Progress: 1,
    CurrentPhoto: 1,
    History: 1,
  };
  private readonly workspaceReadSequence = { Task: 0, Resource: 0, Plant: 0, Progress: 0 };
  private readonly crossedReads = new WeakSet<WorkerPortalParsedError>();
  private currentCompletionReadPage = 1;
  private currentVersion: string | null = null;
  private detailFailed = false;
  private detailRecoveryPending = false;
  private readonly retryTimers = signal(
    new Map<WorkerPortalParsedError, ReturnType<typeof setTimeout>>(),
  );
  private historyReadPage = 1;

  // Task Workspace signals (`UC-059`)
  readonly taskDetail = signal<WorkerTaskDetailDto | null>(null);
  readonly taskRowVersion = signal<string | null>(null);
  readonly taskLoading = signal<boolean>(false);
  readonly taskError = signal<WorkerPortalParsedError | null>(null);

  readonly resources = signal<WorkerResourceItemDto[]>([]);
  readonly resourcesMeta = signal<PaginationSummary>(DEFAULT_PAGINATION);
  readonly resourcesLoading = signal<boolean>(false);
  readonly resourcesError = signal<WorkerPortalParsedError | null>(null);

  readonly targetPlants = signal<WorkerTargetPlantItemDto[]>([]);
  readonly targetPlantsMeta = signal<PaginationSummary>(DEFAULT_PAGINATION);
  readonly targetPlantsLoading = signal<boolean>(false);
  readonly targetPlantsError = signal<WorkerPortalParsedError | null>(null);

  // Progress Updates (`UC-060`)
  readonly progressItems = signal<WorkerProgressUpdateItemDto[]>([]);
  readonly progressMeta = signal<PaginationSummary>(DEFAULT_PAGINATION);
  readonly progressLoading = signal<boolean>(false);
  readonly progressSubmitting = signal<boolean>(false);
  readonly progressError = signal<WorkerPortalParsedError | null>(null);
  readonly progressCommitUnknown = signal<WorkerCommitUnknownInfo | null>(null);
  readonly progressConflictKey = signal<string | null>(null);

  // Photo Upload & Completion (`UC-061`)
  readonly photoQueue = signal<WorkerPhotoQueueItem[]>([]);
  readonly photoSelectionMessageKey = signal<string | null>(null);
  readonly completeSubmitting = signal<boolean>(false);
  readonly completeError = signal<WorkerPortalParsedError | null>(null);
  readonly completeCommitUnknown = signal<WorkerCommitUnknownInfo | null>(null);
  readonly completeConflictKey = signal<string | null>(null);

  // Current Completion & History (`UC-062`)
  readonly currentCompletion = signal<WorkerCurrentCompletionView | null>(null);
  readonly currentCompletionLoading = signal<boolean>(false);
  readonly currentCompletionError = signal<WorkerPortalParsedError | null>(null);
  readonly currentCompletionAbsent = signal<boolean>(false);

  readonly historyItems = signal<WorkerCompletionHistoryItemDto[]>([]);
  readonly historyMeta = signal<PaginationSummary>(DEFAULT_PAGINATION);
  readonly historyRowVersion = signal<string | null>(null);
  readonly historyLoading = signal<boolean>(false);
  readonly historyError = signal<WorkerPortalParsedError | null>(null);
  readonly selectedHistoryDetail = signal<WorkerHistoryDetailView | null>(null);

  private pollIntervalId: ReturnType<typeof setInterval> | null = null;
  private pollDebounceTimerId: ReturnType<typeof setTimeout> | null = null;
  private cooldownTimerId: ReturnType<typeof setInterval> | null = null;
  private visibilityListener: (() => void) | null = null;
  private onlineListener: (() => void) | null = null;
  private offlineListener: (() => void) | null = null;
  private photoQueueClientCounter = 0;
  private readonly uc062Lanes: Record<'current' | 'historyList' | 'historyDetail', number> = {
    current: 0,
    historyList: 0,
    historyDetail: 0,
  };
  private isDestroyed = false;

  constructor() {
    this.session.registerCleanupCallback(() => {
      this.inMemoryPendingJoinCredentials = null;
      this.joinSubmitting.set(false);
      this.recoveryRedeemInFlight.set(false);
      this.stopRecoveryPolling();
      this.stopCooldownTimer();
      this.clearWorkspaceDataSignals();
    });
    this.destroyRef.onDestroy(() => {
      this.isDestroyed = true;
      this.clearReadTimers();
      this.stopRecoveryPolling();
      this.stopCooldownTimer();
      this.media.revokeAllUrls();
    });
  }

  /**
   * Initializes the Worker Portal on route activation: extracts & scrubs `#token=` FIRST before any
   * HTTP call or state transition (`FE-WP-002`), then bootstraps `WorkerJoin` or restores `WorkerRecovery`.
   *
   * @param {Window | undefined} [windowRef] - Optional Window reference (defaults to global `window`).
   * @returns {Promise<void>} Completes when initial phase is settled.
   */
  async initializeFromWindow(
    windowRef: Window | undefined = typeof window !== 'undefined' ? window : undefined,
  ): Promise<void> {
    this.resetErrors();
    this.recoveryTerminalStatus.set(null);

    const tokenResult = extractAndScrubWorkerPortalToken(windowRef);
    this.locationTokenStatus.set(tokenResult.status);

    if (tokenResult.status === 'present' && tokenResult.rawToken) {
      await this.bootstrapInvitation(tokenResult.rawToken);
      return;
    }

    if (tokenResult.status === 'missing') {
      const restored = this.session.restoreRecoveryFromStorage();
      if (restored) {
        this.admissionReceiptId.set(restored.admissionReceiptId);
        this.startRecoveryPolling(windowRef);
        await this.pollRecoveryOnce(false);
        return;
      }
    }

    this.session.setPhase('invalid');
  }

  /**
   * Calls `POST /api/worker-portal/bootstrap` with zero Authorization headers, validates JWT metadata,
   * and activates the `WorkerJoin` (`5m`) principal (`FE-WP-003`).
   *
   * @param {string} rawToken - Canonical 43-character invitation token.
   * @returns {Promise<void>}
   */
  async bootstrapInvitation(rawToken: string): Promise<void> {
    this.stopRecoveryPolling();
    this.isBootstrapping.set(true);
    this.session.setPhase('bootstrapping');
    const capturedGen = this.session.sessionGeneration();

    try {
      const response = await this.api.bootstrap(rawToken);
      if (!this.session.owns(capturedGen)) {
        return;
      }

      if (response.tokenType !== 'Bearer') {
        this.globalError.set({
          kind: 'invitationRejected',
          messageKey: 'This worker invitation link is invalid, revoked, or no longer active.',
          retryAfterSeconds: null,
          fieldErrors: {},
          status: null,
        });
        this.session.setPhase('invalid');
        return;
      }

      const claims = parseWorkerJoinJwtClaims(response.accessToken);
      if (!claims) {
        this.globalError.set({
          kind: 'invitationRejected',
          messageKey: 'This worker invitation link is invalid, revoked, or no longer active.',
          retryAfterSeconds: null,
          fieldErrors: {},
          status: null,
        });
        this.session.setPhase('invalid');
        return;
      }

      const accepted = this.session.setWorkerJoinPrincipal({
        scheme: 'WorkerJoin',
        accessToken: response.accessToken,
        expiresAtMs: claims.exp * 1000,
        taskId: claims.taskId,
        sid: claims.sid,
        generation: claims.generation,
        admissionReceiptId: response.admissionReceiptId,
      });

      if (!accepted) {
        this.globalError.set({
          kind: 'invitationRejected',
          messageKey: 'This worker invitation link is invalid, revoked, or no longer active.',
          retryAfterSeconds: null,
          fieldErrors: {},
          status: null,
        });
        return;
      }

      this.admissionReceiptId.set(response.admissionReceiptId);
    } catch (err: unknown) {
      if (!this.session.owns(capturedGen)) {
        return;
      }
      const parsed = await parseWorkerPortalErrorAsync(err);
      if (!this.session.owns(capturedGen)) {
        return;
      }
      this.globalError.set(parsed);
      this.session.setPhase('invalid');
    } finally {
      this.isBootstrapping.set(false);
    }
  }

  /**
   * Submits `JoinTask` or `CreateRejoinRequest` (`UC-056` Worker) using in-memory trimmed credentials.
   *
   * @param {string} rawName - Worker name entered in the form.
   * @param {string} rawPhone - Worker phone number entered in the form.
   * @param {boolean} [explicitRejoin=false] - True when submitting `POST .../rejoin-requests` after `409`.
   * @returns {Promise<void>}
   */
  async submitJoin(rawName: string, rawPhone: string, explicitRejoin = false): Promise<void> {
    const joinPrincipal = this.session.joinPrincipal();
    if (
      !joinPrincipal ||
      this.joinSubmitting() ||
      this.joinCommitUnknown() ||
      this.joinSidBlocked()
    ) {
      return;
    }

    const name = rawName.trim();
    const phoneNumber = rawPhone.trim();
    this.inMemoryPendingJoinCredentials = { name, phoneNumber };
    this.joinError.set(null);
    this.joinSubmitting.set(true);

    const capturedGen = this.session.sessionGeneration();
    const taskId = joinPrincipal.taskId;

    try {
      if (explicitRejoin || this.requiresExplicitRejoin()) {
        const receipt = await this.api.createRejoinRequest(taskId, name, phoneNumber);
        if (!this.session.owns(capturedGen, taskId)) {
          return;
        }
        this.inMemoryPendingJoinCredentials = null;
        this.requiresExplicitRejoin.set(false);
        this.activateRecoverySession(receipt, taskId, joinPrincipal.admissionReceiptId);
        return;
      }

      const outcome = await this.api.joinTask(taskId, name, phoneNumber);
      if (!this.session.owns(capturedGen, taskId)) {
        return;
      }

      this.inMemoryPendingJoinCredentials = null;
      if (outcome.kind === 'session' && outcome.session) {
        await this.activateTaskSession(outcome.session);
      } else if (outcome.kind === 'recovery' && outcome.recovery) {
        this.activateRecoverySession(outcome.recovery, taskId, joinPrincipal.admissionReceiptId);
      }
    } catch (err: unknown) {
      if (!this.session.owns(capturedGen, taskId)) {
        return;
      }
      const parsed = await parseWorkerPortalErrorAsync(err);
      if (!this.session.owns(capturedGen, taskId)) {
        return;
      }

      if (parsed.kind === 'credentialRejected') {
        this.globalError.set(parsed);
        this.session.clearSession('expired');
        return;
      }

      if (parsed.kind === 'commitUnknown') {
        this.joinCommitUnknown.set({
          mutation: explicitRejoin || this.requiresExplicitRejoin() ? 'createRejoin' : 'join',
          messageKey: parsed.messageKey,
          traceId: parsed.traceId,
        });
        this.joinError.set(parsed);
        return;
      }

      if (parsed.kind === 'explicitRejoinRequired') {
        this.requiresExplicitRejoin.set(true);
        this.joinError.set(parsed);
        return;
      }

      if (parsed.kind === 'taskAlreadyAssigned') {
        this.inMemoryPendingJoinCredentials = null;
        this.joinError.set(parsed);
        return;
      }
      if (parsed.kind === 'joinIntentMismatch') {
        this.requiresExplicitRejoin.set(false);
        this.joinSidBlocked.set(true);
        this.inMemoryPendingJoinCredentials = null;
        this.joinError.set(parsed);
        return;
      }

      this.joinError.set(parsed);
    } finally {
      if (this.session.owns(capturedGen, taskId)) this.joinSubmitting.set(false);
    }
  }

  /**
   * Explicitly retries an ambiguous `JoinTask` or `CreateRejoinRequest` (`CommitUnknown`) upon worker confirmation,
   * preserving `(sid, trimmedName, trimmedPhone)` idempotency on the same `WorkerJoin` token (`FE-WP-009` #2).
   *
   * @returns {Promise<void>}
   */
  async retryJoinAfterCommitUnknown(): Promise<void> {
    const commitState = this.joinCommitUnknown();
    const pending = this.inMemoryPendingJoinCredentials;
    if (!commitState || !pending) {
      return;
    }
    this.joinCommitUnknown.set(null);
    await this.submitJoin(
      pending.name,
      pending.phoneNumber,
      commitState.mutation === 'createRejoin',
    );
  }

  /**
   * Manually polls rejoin approval status (`UC-056`) while respecting active `429` cooldown (`Q4`).
   * Also used as the verification action after an ambiguous `RedeemRejoinRequest` (`CommitUnknown`).
   *
   * @returns {Promise<void>}
   */
  async manualCheckRecoveryStatus(): Promise<void> {
    if (this.recoveryCooldownSeconds() > 0 || this.recoveryRedeemInFlight()) {
      return;
    }
    this.recoveryCommitUnknown.set(null);
    await this.pollRecoveryOnce(true);
  }

  /**
   * Restores one validated page from route history.
   * @param region - Workspace list whose page changed.
   * @param page - One-based page number.
   * @param canRead - Whether this navigation is free of invitation credentials.
   */
  restoreWorkspacePage(region: WorkerListRegion, page: number, canRead: boolean): void {
    if (this.workspacePages[region] === page) return;
    this.workspacePages[region] = page;
    if (
      !canRead ||
      this.completeSubmitting() ||
      this.session.phase() !== 'task' ||
      !this.session.taskPrincipal()
    )
      return;
    switch (region) {
      case 'Resource':
        void this.loadResourcesPage(page);
        break;
      case 'Plant':
        void this.loadTargetPlantsPage(page);
        break;
      case 'Progress':
        void this.loadProgressUpdatesPage(page);
        break;
      case 'CurrentPhoto':
        if (this.currentCompletionLoading()) void this.loadCurrentCompletion(page);
        else if (this.currentCompletion()) void this.loadCurrentCompletionPhotosPage(page);
        break;
      case 'History':
        void this.loadCompletionHistoryPage(page);
        break;
    }
  }

  /**
   * Loads `UC-059`, `UC-060`, and `UC-062` data for the active `WorkerTask` session.
   *
   * @returns {Promise<void>}
   */
  async loadWorkspace(): Promise<void> {
    const generation = this.session.sessionGeneration();
    await this.refreshTaskDetail();
    const principal = this.session.taskPrincipal();
    if (
      !principal ||
      this.completeSubmitting() ||
      !this.session.owns(generation, principal.taskId)
    ) {
      return;
    }
    await Promise.all([
      this.loadResourcesPage(this.workspacePages.Resource),
      this.loadTargetPlantsPage(this.workspacePages.Plant),
      this.loadProgressUpdatesPage(this.workspacePages.Progress),
      this.loadCurrentCompletion(this.workspacePages.CurrentPhoto),
      this.loadCompletionHistoryPage(this.workspacePages.History),
    ]);
  }

  /**
   * Offers retries for recoverable reads in an active task session.
   * @param error - Previous read failure.
   * @returns {boolean} Whether the failed read can be repeated.
   */
  canRetryWorkspaceRead(error: WorkerPortalParsedError): boolean {
    return (
      this.session.phase() === 'task' &&
      !this.workspaceWriteInFlight() &&
      !this.retryTimers().has(error) &&
      (error.kind === 'unavailable' ||
        (error.kind === 'rateLimited' &&
          (error === this.currentCompletionError() || error === this.historyError())) ||
        error.kind === 'projectionUnavailable' ||
        error.kind === 'concurrencyConflict' ||
        error.kind === 'unknown')
    );
  }

  /**
   * Repeats the task detail read while leaving mutation recovery in the worker's control.
   * @returns {Promise<void>} Resolves after the read settles.
   */
  async retryTaskRead(): Promise<void> {
    const error = this.taskError();
    if (error && this.canRetryWorkspaceRead(error) && !this.taskLoading()) {
      await this.refreshTaskDetail(true);
    }
  }

  /**
   * Retries the current read or refreshes both sources after version drift.
   * @returns {Promise<void>} Resolves after the read settles.
   */
  async retryCurrentCompletionRead(): Promise<void> {
    const error = this.currentCompletionError();
    if (error && this.canRetryWorkspaceRead(error) && !this.currentCompletionLoading()) {
      if (this.crossedReads.has(error)) {
        if (!this.readDelayed(this.historyError()))
          await Promise.all([this.loadCurrentCompletion(1), this.loadCompletionHistoryPage(1)]);
        return;
      }
      await this.loadCurrentCompletion(this.currentCompletionReadPage);
    }
  }

  /**
   * Retries failed history data or refreshes both sources after version drift.
   * @returns {Promise<void>} Resolves after the read settles.
   */
  async retryHistoryRead(): Promise<void> {
    const error = this.historyError();
    if (error && this.canRetryWorkspaceRead(error) && !this.historyLoading()) {
      if (this.crossedReads.has(error)) {
        if (!this.readDelayed(this.currentCompletionError()))
          await Promise.all([this.loadCurrentCompletion(1), this.loadCompletionHistoryPage(1)]);
        return;
      }
      const detail = this.selectedHistoryDetail();
      if (this.detailFailed && detail)
        await this.openHistoryDetail(detail.item, detail.photoPageNumber);
      else await this.loadCompletionHistoryPage(this.historyReadPage);
    }
  }

  /**
   * Reads the task on browser return without dismissing unresolved write outcomes.
   * @param showHistory - Whether the worker is looking at completion reports.
   * @returns {Promise<void>} Resolves after the active workspace reads settle.
   */
  async readTaskOnReturn(showHistory: boolean): Promise<void> {
    if (this.session.phase() !== 'task' || this.taskLoading() || !this.canReadWorkspaceOnReturn()) {
      return;
    }
    await Promise.all([
      showHistory ? this.readVisibleHistory() : undefined,
      this.refreshTaskDetail(true),
    ]);
  }

  /**
   * Updates the history regions when opened or revisited, retaining the requested pages.
   * @returns {Promise<void>} Resolves when the visible history reads settle.
   */
  async readVisibleHistory(): Promise<void> {
    if (this.session.phase() !== 'task' || this.taskLoading() || !this.canReadWorkspaceOnReturn()) {
      return;
    }
    await Promise.all([
      this.currentCompletionLoading() ||
      this.currentCompletion()?.loadingDetails ||
      this.readDelayed(this.currentCompletionError())
        ? undefined
        : this.loadCurrentCompletion(this.currentCompletionReadPage),
      this.historyLoading() || this.readDelayed(this.historyError())
        ? undefined
        : this.loadCompletionHistoryPage(this.historyReadPage),
    ]);
  }

  /** Checks whether a report read is still subject to Retry-After.
   * @param error - Active read error.
   * @returns {boolean} Whether the server requested a delay.
   */
  private readDelayed(error: WorkerPortalParsedError | null): boolean {
    return !!error && this.retryTimers().has(error);
  }
  /**
   * Checks whether reading while the task is changing could replace evidence needed for recovery.
   * @returns {boolean} Whether a workspace write is in flight.
   */
  private workspaceWriteInFlight(): boolean {
    return (
      this.progressSubmitting() ||
      this.completeSubmitting() ||
      this.photoQueue().some((item) => item.status === 'uploading')
    );
  }

  /**
   * Defers background reads while the worker needs to reconcile a write outcome.
   * @returns {boolean} Whether automatic reads may proceed.
   */
  private canReadWorkspaceOnReturn(): boolean {
    const error = this.taskError();
    return (
      !this.workspaceWriteInFlight() &&
      !this.progressConflictKey() &&
      !this.completeConflictKey() &&
      !this.progressCommitUnknown() &&
      !this.completeCommitUnknown() &&
      !this.photoQueue().some((item) => item.status === 'commitUnknown') &&
      (!error || this.canRetryWorkspaceRead(error))
    );
  }

  /**
   * Fetches the task detail and synchronizes its version for the current session.
   * @param preserveConflicts - Whether to leave explicit write-recovery state intact.
   * @returns {Promise<void>} Resolves after the newest read settles.
   */
  async refreshTaskDetail(preserveConflicts = false): Promise<void> {
    const principal = this.session.taskPrincipal();
    if (!principal || this.completeSubmitting()) {
      return;
    }
    const capturedGen = this.session.sessionGeneration();
    const request = ++this.workspaceReadSequence.Task;
    const taskRowVersion = this.taskRowVersion();
    const owns = (): boolean =>
      !this.isDestroyed &&
      request === this.workspaceReadSequence.Task &&
      this.session.owns(capturedGen, principal.taskId);
    this.taskLoading.set(true);
    this.taskError.set(null);

    try {
      const result = await this.api.getTaskDetail(principal.taskId);
      if (
        !owns() ||
        this.completeSubmitting() ||
        (preserveConflicts &&
          (this.workspaceWriteInFlight() || this.taskRowVersion() !== taskRowVersion))
      ) {
        return;
      }
      this.taskDetail.set(result.body);
      this.taskRowVersion.set(result.taskRowVersion);
      if (!preserveConflicts) {
        this.progressConflictKey.set(null);
        this.completeConflictKey.set(null);
      }
    } catch (err: unknown) {
      if (owns()) {
        await this.handleTaskApiError(err, capturedGen, principal.taskId, (parsed) => {
          if (owns()) this.taskError.set(parsed);
        });
      }
    } finally {
      if (owns()) this.taskLoading.set(false);
    }
  }

  /**
   * Loads paginated planned resources (`UC-059`).
   *
   * @param {number} pageNumber - Requested 1-based page number.
   * @returns {Promise<void>}
   */
  async loadResourcesPage(pageNumber: number): Promise<void> {
    const principal = this.session.taskPrincipal();
    if (!principal || !this.isOffsetWithinWindow(pageNumber, WORKER_PORTAL_DEFAULT_PAGE_SIZE)) {
      if (!this.isOffsetWithinWindow(pageNumber, WORKER_PORTAL_DEFAULT_PAGE_SIZE)) {
        this.resourcesError.set({
          kind: 'validation',
          messageKey: 'Requested page offset exceeds the maximum pagination window.',
          retryAfterSeconds: null,
          fieldErrors: {},
          status: 400,
        });
      }
      return;
    }
    const capturedGen = this.session.sessionGeneration();
    const request = ++this.workspaceReadSequence.Resource;
    this.resourcesLoading.set(true);
    this.resourcesError.set(null);

    try {
      const res: PaginatedListOfWorkerResourceItemDto = await this.api.getResources(
        principal.taskId,
        pageNumber,
        WORKER_PORTAL_DEFAULT_PAGE_SIZE,
      );
      if (
        request !== this.workspaceReadSequence.Resource ||
        !this.session.owns(capturedGen, principal.taskId)
      ) {
        return;
      }
      this.resources.set(res.items);
      this.resourcesMeta.set({
        pageNumber: res.metadata.pageNumber,
        pageSize: res.metadata.pageSize,
        totalCount: res.metadata.totalCount,
        totalPages: res.metadata.totalPages,
      });
    } catch (err: unknown) {
      if (request !== this.workspaceReadSequence.Resource) return;
      await this.handleTaskApiError(err, capturedGen, principal.taskId, (parsed) =>
        this.resourcesError.set(parsed),
      );
    } finally {
      if (
        request === this.workspaceReadSequence.Resource &&
        this.session.owns(capturedGen, principal.taskId)
      )
        this.resourcesLoading.set(false);
    }
  }

  /**
   * Loads paginated target plants (`UC-059`).
   *
   * @param {number} pageNumber - Requested 1-based page number.
   * @returns {Promise<void>}
   */
  async loadTargetPlantsPage(pageNumber: number): Promise<void> {
    const principal = this.session.taskPrincipal();
    if (!principal || !this.isOffsetWithinWindow(pageNumber, WORKER_PORTAL_DEFAULT_PAGE_SIZE)) {
      if (!this.isOffsetWithinWindow(pageNumber, WORKER_PORTAL_DEFAULT_PAGE_SIZE)) {
        this.targetPlantsError.set({
          kind: 'validation',
          messageKey: 'Requested page offset exceeds the maximum pagination window.',
          retryAfterSeconds: null,
          fieldErrors: {},
          status: 400,
        });
      }
      return;
    }
    const capturedGen = this.session.sessionGeneration();
    const request = ++this.workspaceReadSequence.Plant;
    this.targetPlantsLoading.set(true);
    this.targetPlantsError.set(null);

    try {
      const res: PaginatedListOfWorkerTargetPlantItemDto = await this.api.getTargetPlants(
        principal.taskId,
        pageNumber,
        WORKER_PORTAL_DEFAULT_PAGE_SIZE,
      );
      if (
        request !== this.workspaceReadSequence.Plant ||
        !this.session.owns(capturedGen, principal.taskId)
      ) {
        return;
      }
      this.targetPlants.set(res.items);
      this.targetPlantsMeta.set({
        pageNumber: res.metadata.pageNumber,
        pageSize: res.metadata.pageSize,
        totalCount: res.metadata.totalCount,
        totalPages: res.metadata.totalPages,
      });
    } catch (err: unknown) {
      if (request !== this.workspaceReadSequence.Plant) return;
      await this.handleTaskApiError(err, capturedGen, principal.taskId, (parsed) =>
        this.targetPlantsError.set(parsed),
      );
    } finally {
      if (
        request === this.workspaceReadSequence.Plant &&
        this.session.owns(capturedGen, principal.taskId)
      )
        this.targetPlantsLoading.set(false);
    }
  }

  /**
   * Loads paginated worker progress updates (`UC-060`).
   *
   * @param {number} pageNumber - Requested 1-based page number.
   * @returns {Promise<void>}
   */
  async loadProgressUpdatesPage(pageNumber: number): Promise<void> {
    const principal = this.session.taskPrincipal();
    if (!principal || !this.isOffsetWithinWindow(pageNumber, WORKER_PORTAL_DEFAULT_PAGE_SIZE)) {
      return;
    }
    const capturedGen = this.session.sessionGeneration();
    const request = ++this.workspaceReadSequence.Progress;
    this.progressLoading.set(true);
    this.progressError.set(null);

    try {
      const res: PaginatedListOfWorkerProgressUpdateItemDto = await this.api.getProgressUpdates(
        principal.taskId,
        pageNumber,
        WORKER_PORTAL_DEFAULT_PAGE_SIZE,
      );
      if (
        request !== this.workspaceReadSequence.Progress ||
        !this.session.owns(capturedGen, principal.taskId)
      ) {
        return;
      }
      this.progressItems.set(res.items);
      this.progressMeta.set({
        pageNumber: res.metadata.pageNumber,
        pageSize: res.metadata.pageSize,
        totalCount: res.metadata.totalCount,
        totalPages: res.metadata.totalPages,
      });
    } catch (err: unknown) {
      if (request !== this.workspaceReadSequence.Progress) return;
      await this.handleTaskApiError(err, capturedGen, principal.taskId, (parsed) =>
        this.progressError.set(parsed),
      );
    } finally {
      if (
        request === this.workspaceReadSequence.Progress &&
        this.session.owns(capturedGen, principal.taskId)
      )
        this.progressLoading.set(false);
    }
  }

  /**
   * Submits a worker progress update (`UC-060`); preserves caller draft on `409 ConcurrencyConflict` or `CommitUnknown`.
   *
   * @param {string} rawNote - Progress note entered by the worker.
   * @param {WorkerIssueFlagValue} issueFlag - Selected issue flag (`None | MaterialShortage | ToolIssue`).
   * @returns {Promise<boolean>} True only when `201` succeeded and the form may reset cleanly.
   */
  async submitProgressUpdate(rawNote: string, issueFlag: WorkerIssueFlagValue): Promise<boolean> {
    const principal = this.session.taskPrincipal();
    const detail = this.taskDetail();
    const rowVersion = this.taskRowVersion();
    if (
      !principal ||
      !detail ||
      detail.status !== 'InProgress' ||
      !rowVersion ||
      this.progressSubmitting() ||
      this.completeSubmitting() ||
      this.progressCommitUnknown() !== null
    ) {
      return false;
    }

    const capturedGen = this.session.sessionGeneration();
    this.progressSubmitting.set(true);
    this.progressError.set(null);
    this.progressConflictKey.set(null);

    try {
      const res = await this.api.createProgressUpdate(principal.taskId, {
        note: rawNote.trim(),
        issueFlag,
        rowVersion,
      });
      if (!this.session.owns(capturedGen, principal.taskId)) {
        return false;
      }
      if (res.taskRowVersion) {
        this.taskRowVersion.set(res.taskRowVersion);
      }
      if (!this.completeSubmitting()) {
        await this.loadProgressUpdatesPage(this.workspacePages.Progress);
      }
      return this.session.owns(capturedGen, principal.taskId);
    } catch (err: unknown) {
      await this.handleTaskApiError(err, capturedGen, principal.taskId, (parsed) => {
        if (parsed.kind === 'commitUnknown') {
          this.progressCommitUnknown.set({
            mutation: 'createProgress',
            messageKey: parsed.messageKey,
            traceId: parsed.traceId,
          });
        } else if (parsed.kind === 'concurrencyConflict') {
          this.progressConflictKey.set(parsed.messageKey);
        } else {
          this.progressError.set(parsed);
        }
      });
      return false;
    } finally {
      if (this.session.owns(capturedGen, principal.taskId)) this.progressSubmitting.set(false);
    }
  }

  /**
   * Verifies server state (`GetTaskDetail` + `GetProgressUpdates`) after a progress update `CommitUnknown` (`FE-WP-009` #4).
   *
   * @returns {Promise<void>}
   */
  async verifyAfterProgressCommitUnknown(): Promise<void> {
    const generation = this.session.sessionGeneration();
    await this.refreshTaskDetail();
    if (!this.session.owns(generation) || this.completeSubmitting()) return;
    await this.loadProgressUpdatesPage(this.workspacePages.Progress);
    if (!this.session.owns(generation)) return;
    this.progressCommitUnknown.set(null);
  }

  /**
   * Validates selected image files on the client (`0` HTTP call for rejected files) and initiates upload (`UC-061`).
   *
   * @param {readonly File[]} files - Files picked by the worker.
   * @returns {Promise<void>}
   */
  async addAndUploadPhotos(files: readonly File[]): Promise<void> {
    const principal = this.session.taskPrincipal();
    if (!principal || this.completeSubmitting() || this.taskDetail()?.status !== 'InProgress') {
      return;
    }

    this.photoSelectionMessageKey.set(null);
    const remainingSlots = WORKER_PORTAL_MAX_COMPLETION_PHOTOS - this.photoQueue().length;
    if (remainingSlots <= 0) {
      this.photoSelectionMessageKey.set('You can attach at most 10 completion photos.');
      return;
    }

    const acceptedFiles = files.slice(0, remainingSlots);
    if (files.length > remainingSlots) {
      this.photoSelectionMessageKey.set(
        'Some selected photos were skipped because a task completion report allows at most 10 photos.',
      );
    }

    const createdItems: WorkerPhotoQueueItem[] = [];
    for (const file of acceptedFiles) {
      const validation = this.media.validatePhotoFile(file);
      if (!validation.valid) {
        this.photoSelectionMessageKey.set(validation.messageKey);
        continue;
      }

      this.photoQueueClientCounter += 1;
      const clientId = `wp-photo-${this.photoQueueClientCounter}`;
      const previewUrl = this.media.createTrackedObjectUrl(file);
      createdItems.push({
        clientId,
        file,
        fileName: file.name,
        fileSize: file.size,
        contentType: validation.contentType,
        idempotencyKey: this.api.generateIdempotencyKey(),
        status: 'uploading',
        attachment: null,
        previewUrl,
        error: null,
      });
    }

    if (createdItems.length === 0) {
      return;
    }

    this.photoQueue.update((current) => [...current, ...createdItems]);
    await Promise.all(createdItems.map((item) => this.executePhotoUpload(item.clientId)));
  }

  /**
   * Manually retries uploading a failed or `CommitUnknown` photo item (`FE-WP-009` #5).
   * Preserves the existing `Idempotency-Key` on `CommitUnknown`, having already rotated on `410`/`422`.
   *
   * @param {string} clientId - Client queue item identifier.
   * @returns {Promise<void>}
   */
  async retryPhotoUpload(clientId: string): Promise<void> {
    const item = this.photoQueue().find((q) => q.clientId === clientId);
    if (!item || item.status === 'uploading' || item.status === 'uploaded') {
      return;
    }
    await this.executePhotoUpload(clientId);
  }

  /**
   * Removes a photo item from the completion staging queue and immediately revokes its `blob:` preview URL.
   *
   * @param {string} clientId - Client queue item identifier.
   * @returns {void}
   */
  removeQueuedPhoto(clientId: string): void {
    if (this.completeSubmitting()) return;
    const target = this.photoQueue().find((item) => item.clientId === clientId);
    if (target?.previewUrl) {
      this.media.revokeObjectUrl(target.previewUrl);
    }
    this.photoQueue.update((items) => items.filter((item) => item.clientId !== clientId));
  }

  /**
   * Submits final task completion (`1..10` unique attachment IDs + optional notes) (`UC-061`).
   * Preserves staged photos and draft notes on `409 ConcurrencyConflict` or `CommitUnknown`.
   *
   * @param {string} rawNotes - Optional completion notes (`<= 500` chars).
   * @returns {Promise<boolean>} True only when task transitioned cleanly and temporary queue cleared.
   */
  async submitCompleteTask(rawNotes: string): Promise<boolean> {
    const principal = this.session.taskPrincipal();
    const detail = this.taskDetail();
    const rowVersion = this.taskRowVersion();
    const queue = this.photoQueue();

    if (
      !principal ||
      !detail ||
      detail.status !== 'InProgress' ||
      !rowVersion ||
      this.completeSubmitting() ||
      this.completeCommitUnknown() !== null
    ) {
      return false;
    }

    if (queue.some((item) => item.status === 'uploading')) {
      this.completeError.set({
        kind: 'validation',
        messageKey: 'Wait for all photo uploads to finish before completing the task.',
        retryAfterSeconds: null,
        fieldErrors: {},
        status: null,
      });
      return false;
    }

    const attachmentIds = Array.from(
      new Set(
        queue
          .map((item) => item.attachment?.id)
          .filter((id): id is string => typeof id === 'string' && id.trim().length > 0),
      ),
    );
    if (attachmentIds.length === 0) {
      this.completeError.set({
        kind: 'validation',
        messageKey: 'Upload at least one completion photo (maximum 10).',
        retryAfterSeconds: null,
        fieldErrors: { photoAttachmentIds: 'Upload at least one completion photo (maximum 10).' },
        status: null,
      });
      return false;
    }
    if (attachmentIds.length > WORKER_PORTAL_MAX_COMPLETION_PHOTOS) {
      this.completeError.set({
        kind: 'validation',
        messageKey: 'You can attach at most 10 completion photos.',
        retryAfterSeconds: null,
        fieldErrors: { photoAttachmentIds: 'You can attach at most 10 completion photos.' },
        status: null,
      });
      return false;
    }

    const trimmedNotes = rawNotes.trim();
    if (trimmedNotes.length > WORKER_PORTAL_COMPLETION_NOTES_MAX_LENGTH) {
      this.completeError.set({
        kind: 'validation',
        messageKey: 'Completion notes must not exceed 500 characters.',
        retryAfterSeconds: null,
        fieldErrors: { completionNotes: 'Completion notes must not exceed 500 characters.' },
        status: null,
      });
      return false;
    }

    const capturedGen = this.session.sessionGeneration();
    this.completeSubmitting.set(true);
    this.completeError.set(null);
    this.completeConflictKey.set(null);

    try {
      const res = await this.api.completeTask(principal.taskId, {
        photoAttachmentIds: attachmentIds,
        completionNotes: trimmedNotes.length > 0 ? trimmedNotes : null,
        rowVersion,
      });
      if (!this.session.owns(capturedGen, principal.taskId)) {
        return false;
      }

      if (res.body.id !== principal.taskId || res.body.status !== 'Completed') {
        throw new WorkerProjectionSafetyError('Unexpected completion response.');
      }
      this.resetErrors();
      this.admissionReceiptId.set(null);
      this.session.clearSession('submitted');
      return true;
    } catch (err: unknown) {
      await this.handleTaskApiError(
        err,
        capturedGen,
        principal.taskId,
        (parsed) => {
          if (parsed.kind === 'commitUnknown') {
            this.completeCommitUnknown.set({
              mutation: 'completeTask',
              messageKey: parsed.messageKey,
              traceId: parsed.traceId,
            });
          } else if (parsed.kind === 'concurrencyConflict') {
            this.completeConflictKey.set(parsed.messageKey);
          } else {
            this.completeError.set(parsed);
          }
        },
        true,
      );
      return false;
    } finally {
      if (this.session.owns(capturedGen, principal.taskId)) this.completeSubmitting.set(false);
    }
  }

  /**
   * Verifies server completion status (`GetTaskDetail` + `GetCurrentCompletion`) after `CompleteTask` `CommitUnknown` (`FE-WP-009` #4).
   *
   * @returns {Promise<void>}
   */
  async verifyAfterCompleteCommitUnknown(): Promise<void> {
    const generation = this.session.sessionGeneration();
    await this.refreshTaskDetail();
    if (!this.session.owns(generation) || this.completeSubmitting()) return;
    await this.loadCurrentCompletion();
    if (!this.session.owns(generation)) return;
    this.completeCommitUnknown.set(null);
    if (this.taskDetail()?.status === 'Completed' || this.taskDetail()?.status === 'Verified') {
      this.clearPhotoQueue();
    }
  }

  /**
   * Loads the current completion summary, its sequential chunk texts, and page 1 of protected photos (`UC-062`).
   * Auto-invalidates and reloads from page 1 when receiving `409 Common.ConcurrencyConflict` (`FE-WP-013`).
   *
   * @param photoPageNumber - Requested page of current completion photos.
   * @returns {Promise<void>}
   */
  loadCurrentCompletion(photoPageNumber = this.workspacePages.CurrentPhoto): Promise<void> {
    return this.readCurrentSnapshot(photoPageNumber, true, false);
  }

  /**
   * Loads the current completion summary, its sequential chunk texts, and page 1 of protected photos (`UC-062`).
   * Auto-invalidates and reloads from page 1 when receiving `409 Common.ConcurrencyConflict` (`FE-WP-013`).
   *
   * @param photoPageNumber - Requested page of current completion photos.
   * @param allowReload - Permit one conflict recovery.
   * @param conflictReload - Allow a timeline reload on conflict.
   * @returns {Promise<void>}
   */
  private async readCurrentSnapshot(
    photoPageNumber: number,
    allowReload = true,
    conflictReload = false,
  ): Promise<void> {
    const principal = this.session.taskPrincipal();
    if (
      !principal ||
      this.completeSubmitting() ||
      (!conflictReload && this.workspaceWriteInFlight())
    ) {
      return;
    }
    const capturedGen = this.session.sessionGeneration();
    const requestToken = ++this.uc062Lanes.current;
    this.revokeCurrentCompletionPhotoUrls();
    this.currentCompletion.set(null);
    this.currentVersion = null;
    this.currentCompletionReadPage = photoPageNumber;
    this.currentCompletionLoading.set(true);
    this.currentCompletionError.set(null);
    this.currentCompletionAbsent.set(false);
    let crossed = false;
    try {
      const res = await this.api.getCurrentCompletion(principal.taskId);
      if (!this.ownsUc062Request('current', capturedGen, principal.taskId, requestToken)) {
        return;
      }

      const historyRv = res.historyRowVersion;
      crossed = !!historyRv && !!this.historyRowVersion() && this.historyRowVersion() !== historyRv;
      if (!historyRv || crossed)
        throw new WorkerProjectionSafetyError('Inconsistent current snapshot.');
      this.currentVersion = historyRv;
      if (res.body === null) {
        this.currentCompletionAbsent.set(true);
        return;
      }
      const { notesText, reworkText, photoPage, failure } = await this.readCompletionParts(
        this.loadDescriptorText(
          'current',
          principal.taskId,
          res.body.completionNotes,
          'completionNotes',
          historyRv,
          capturedGen,
          requestToken,
        ),
        this.loadDescriptorText(
          'current',
          principal.taskId,
          res.body.reworkReason,
          'reworkReason',
          historyRv,
          capturedGen,
          requestToken,
        ),
        res.body.photoCount > 0
          ? this.api.getCurrentCompletionPhotos(
              principal.taskId,
              photoPageNumber,
              WORKER_PORTAL_DEFAULT_PAGE_SIZE,
              historyRv,
            )
          : Promise.resolve(null),
      );

      if (!this.ownsUc062Request('current', capturedGen, principal.taskId, requestToken)) {
        return;
      }

      if (photoPage && photoPage.historyRowVersion !== historyRv)
        throw new WorkerProjectionSafetyError('Inconsistent photo snapshot.');
      const view: WorkerCurrentCompletionView = {
        dto: res.body,
        historyRowVersion: photoPage?.historyRowVersion ?? res.historyRowVersion,
        completionNotesText: notesText,
        reworkReasonText: reworkText,
        photos: [],
        photoPageNumber,
        photoTotalCount: photoPage?.body.metadata.totalCount ?? res.body.photoCount,
        photoTotalPages: photoPage?.body.metadata.totalPages ?? 0,
        loadingDetails: false,
      };
      this.currentCompletion.set(view);

      if (photoPage) {
        await this.hydrateCurrentCompletionPhotos(
          principal.taskId,
          photoPage.body,
          capturedGen,
          requestToken,
        );
      }
      if (failure) throw failure;
    } catch (err: unknown) {
      if (!this.ownsUc062Request('current', capturedGen, principal.taskId, requestToken)) {
        return;
      }
      await this.handleUc062Error(
        err,
        'current',
        requestToken,
        capturedGen,
        principal.taskId,
        allowReload ? () => this.reloadTimeline('current') : null,
        (parsed) => {
          if (crossed) this.crossedReads.add(parsed);
          if (!this.currentCompletion()) this.currentVersion = null;
          this.currentCompletionError.set(parsed);
        },
      );
    } finally {
      if (this.ownsUc062Request('current', capturedGen, principal.taskId, requestToken))
        this.currentCompletionLoading.set(false);
    }
  }

  /**
   * Loads a specific photo page for the current completion using its `X-History-RowVersion` continuity token.
   * On `409 Common.ConcurrencyConflict`, aborts pending views and reloads `loadCurrentCompletion()` from page 1.
   *
   * @param {number} pageNumber - 1-based page number.
   * @returns {Promise<void>}
   */
  async loadCurrentCompletionPhotosPage(pageNumber: number): Promise<void> {
    const principal = this.session.taskPrincipal();
    const current = this.currentCompletion();
    if (!principal || !current?.historyRowVersion || this.workspaceWriteInFlight()) {
      return;
    }
    const capturedGen = this.session.sessionGeneration();
    const requestToken = ++this.uc062Lanes.current;
    this.currentCompletionReadPage = pageNumber;
    this.currentCompletionError.set(null);
    this.revokeCurrentCompletionPhotoUrls();
    this.currentCompletionLoading.set(false);
    this.currentCompletion.update((v) => (v ? { ...v, photos: [], loadingDetails: true } : v));

    try {
      const page = await this.api.getCurrentCompletionPhotos(
        principal.taskId,
        pageNumber,
        WORKER_PORTAL_DEFAULT_PAGE_SIZE,
        current.historyRowVersion ?? undefined,
      );
      if (!this.ownsUc062Request('current', capturedGen, principal.taskId, requestToken)) {
        return;
      }
      if (page.historyRowVersion !== current.historyRowVersion)
        throw new WorkerProjectionSafetyError('Inconsistent photo snapshot.');
      await this.hydrateCurrentCompletionPhotos(
        principal.taskId,
        page.body,
        capturedGen,
        requestToken,
        page.historyRowVersion,
      );
    } catch (err: unknown) {
      if (!this.ownsUc062Request('current', capturedGen, principal.taskId, requestToken)) {
        return;
      }
      await this.handleUc062Error(
        err,
        'current',
        requestToken,
        capturedGen,
        principal.taskId,
        () => this.reloadTimeline('current'),
        (parsed) => this.currentCompletionError.set(parsed),
      );
    } finally {
      if (this.ownsUc062Request('current', capturedGen, principal.taskId, requestToken)) {
        this.currentCompletion.update((v) => (v ? { ...v, loadingDetails: false } : v));
      }
    }
  }

  /**
   * Loads paginated completion history (`UC-062`) preserving `X-History-RowVersion` across pages (`page > 1`).
   * On `409 Common.ConcurrencyConflict`, clears stale snapshot cache and restarts cleanly from page 1.
   *
   * @param {number} pageNumber - 1-based history page number.
   * @returns {Promise<void>}
   */
  loadCompletionHistoryPage(pageNumber: number): Promise<void> {
    return this.readHistorySnapshot(pageNumber, true, false);
  }

  /**
   * Loads paginated completion history (`UC-062`) preserving `X-History-RowVersion` across pages (`page > 1`).
   * On `409 Common.ConcurrencyConflict`, clears stale snapshot cache and restarts cleanly from page 1.
   *
   * @param {number} pageNumber - 1-based history page number.
   * @param allowReload - Permit one conflict recovery.
   * @param conflictReload - Allow a timeline reload on conflict.
   * @returns {Promise<void>}
   */
  private async readHistorySnapshot(
    pageNumber: number,
    allowReload = true,
    conflictReload = false,
  ): Promise<void> {
    const principal = this.session.taskPrincipal();
    if (
      !principal ||
      this.completeSubmitting() ||
      (!conflictReload && this.workspaceWriteInFlight())
    ) {
      return;
    }
    const capturedGen = this.session.sessionGeneration();
    const requestToken = ++this.uc062Lanes.historyList;
    this.closeHistoryDetail();
    this.historyItems.set([]);
    this.historyMeta.set({ ...DEFAULT_PAGINATION, pageNumber });
    if (pageNumber === 1) this.historyRowVersion.set(null);
    this.detailRecoveryPending = !allowReload;
    this.historyReadPage = pageNumber;
    this.historyLoading.set(true);
    this.historyError.set(null);

    let crossed = false;
    let token = pageNumber > 1 ? (this.historyRowVersion() ?? undefined) : undefined;
    try {
      if (pageNumber > 1 && !token) {
        const first = await this.api.getCompletionHistory(
          principal.taskId,
          1,
          WORKER_PORTAL_DEFAULT_PAGE_SIZE,
        );
        if (!this.ownsUc062Request('historyList', capturedGen, principal.taskId, requestToken))
          return;
        if (!first.historyRowVersion)
          throw new WorkerProjectionSafetyError('Missing history snapshot.');
        token = first.historyRowVersion;
      }
      const res = await this.api.getCompletionHistory(
        principal.taskId,
        pageNumber,
        WORKER_PORTAL_DEFAULT_PAGE_SIZE,
        token,
      );
      if (!this.ownsUc062Request('historyList', capturedGen, principal.taskId, requestToken)) {
        return;
      }
      crossed =
        !!res.historyRowVersion &&
        !!this.currentVersion &&
        this.currentVersion !== res.historyRowVersion;
      if (!res.historyRowVersion || (token && token !== res.historyRowVersion) || crossed)
        throw new WorkerProjectionSafetyError('Inconsistent history snapshot.');
      this.historyItems.set(res.body.items);
      this.historyRowVersion.set(res.historyRowVersion);
      this.historyMeta.set({
        pageNumber: res.body.metadata.pageNumber,
        pageSize: res.body.metadata.pageSize,
        totalCount: res.body.metadata.totalCount,
        totalPages: res.body.metadata.totalPages,
      });
    } catch (err: unknown) {
      if (!this.ownsUc062Request('historyList', capturedGen, principal.taskId, requestToken)) {
        return;
      }
      await this.handleUc062Error(
        err,
        'historyList',
        requestToken,
        capturedGen,
        principal.taskId,
        allowReload ? () => this.reloadTimeline('historyList') : null,
        (parsed) => {
          if (crossed) this.crossedReads.add(parsed);
          this.historyError.set(parsed);
        },
      );
    } finally {
      if (this.ownsUc062Request('historyList', capturedGen, principal.taskId, requestToken)) {
        this.historyLoading.set(false);
      }
    }
  }

  /**
   * Opens a historical completion ordinal (`UC-062`) to load its chunked notes/reworkReason and protected photos.
   *
   * @param {WorkerCompletionHistoryItemDto} item - Selected history record from list.
   * @param {number} [photoPageNumber=1] - Photo page to display.
   * @returns {Promise<void>}
   */
  async openHistoryDetail(
    item: WorkerCompletionHistoryItemDto,
    photoPageNumber = 1,
  ): Promise<void> {
    const principal = this.session.taskPrincipal();
    if (
      !principal ||
      this.workspaceWriteInFlight() ||
      this.historyLoading() ||
      this.readDelayed(this.historyError()) ||
      !this.historyRowVersion() ||
      !this.historyItems().includes(item)
    ) {
      return;
    }
    const capturedGen = this.session.sessionGeneration();
    const requestToken = ++this.uc062Lanes.historyDetail;
    this.revokeHistoryDetailPhotoUrls();
    this.detailFailed = false;
    this.historyError.set(null);

    this.selectedHistoryDetail.set({
      item,
      completionNotesText: null,
      reworkReasonText: null,
      photos: [],
      photoPageNumber,
      photoTotalCount: item.photoCount,
      photoTotalPages: 0,
      loading: true,
    });

    const historyRv = this.historyRowVersion() ?? undefined;

    try {
      const { notesText, reworkText, photoPage, failure } = await this.readCompletionParts(
        this.loadDescriptorText(
          'historyDetail',
          principal.taskId,
          item.completionNotes,
          'completionNotes',
          historyRv,
          capturedGen,
          requestToken,
          item.historyOrdinal,
        ),
        this.loadDescriptorText(
          'historyDetail',
          principal.taskId,
          item.reworkReason,
          'reworkReason',
          historyRv,
          capturedGen,
          requestToken,
          item.historyOrdinal,
        ),
        item.photoCount > 0
          ? this.api.getHistoryCompletionPhotos(
              principal.taskId,
              item.historyOrdinal,
              photoPageNumber,
              WORKER_PORTAL_DEFAULT_PAGE_SIZE,
              historyRv,
            )
          : Promise.resolve(null),
      );

      if (!this.ownsUc062Request('historyDetail', capturedGen, principal.taskId, requestToken)) {
        return;
      }

      if (photoPage && photoPage.historyRowVersion !== historyRv)
        throw new WorkerProjectionSafetyError('Inconsistent photo snapshot.');

      const photoViews: WorkerProtectedPhotoView[] = (photoPage?.body.items ?? []).map((p) => ({
        item: p,
        blobUrl: null,
        loading: true,
        error: null,
      }));

      this.selectedHistoryDetail.set({
        item,
        completionNotesText: notesText,
        reworkReasonText: reworkText,
        photos: photoViews,
        photoPageNumber: photoPage?.body.metadata.pageNumber ?? photoPageNumber,
        photoTotalCount: photoPage?.body.metadata.totalCount ?? item.photoCount,
        photoTotalPages: photoPage?.body.metadata.totalPages ?? 0,
        loading: false,
      });

      this.detailRecoveryPending = false;
      await this.loadProtectedPhotoViews(
        'historyDetail',
        principal.taskId,
        photoViews,
        capturedGen,
        requestToken,
        (updated) => {
          this.selectedHistoryDetail.update((d) => (d ? { ...d, photos: updated } : d));
        },
      );
      if (failure) throw failure;
    } catch (err: unknown) {
      if (!this.ownsUc062Request('historyDetail', capturedGen, principal.taskId, requestToken)) {
        return;
      }
      await this.handleUc062Error(
        err,
        'historyDetail',
        requestToken,
        capturedGen,
        principal.taskId,
        this.detailRecoveryPending ? null : () => this.reloadTimeline('historyList'),
        (parsed) => {
          this.detailRecoveryPending = false;
          this.detailFailed = true;
          this.historyError.set(parsed);
          this.selectedHistoryDetail.update((d) => (d ? { ...d, loading: false } : d));
        },
      );
    }
  }

  /**
   * Closes the open historical completion detail dialog/panel and revokes its `blob:` URLs.
   *
   * @returns {void}
   */
  closeHistoryDetail(): void {
    if (this.detailFailed) this.historyError.set(null);
    this.detailFailed = false;
    this.uc062Lanes.historyDetail += 1;
    this.revokeHistoryDetailPhotoUrls();
    this.selectedHistoryDetail.set(null);
  }

  /**
   * Leaves the active Worker Portal session safely: stops polling, revokes all `blob:` URLs,
   * clears memory & `hqscare_wp_recovery_v1` without touching User `AuthService`.
   *
   * @returns {void}
   */
  exitPortal(): void {
    this.inMemoryPendingJoinCredentials = null;
    this.stopRecoveryPolling();
    this.stopCooldownTimer();
    this.clearWorkspaceDataSignals();
    this.resetErrors();
    this.session.clearSession('entry');
  }

  /**
   * Uploads one staged photo item and updates its status inside `photoQueue`.
   *
   * @param {string} clientId - Target queue item client ID.
   * @returns {Promise<void>}
   */
  private async executePhotoUpload(clientId: string): Promise<void> {
    const principal = this.session.taskPrincipal();
    const target = this.photoQueue().find((q) => q.clientId === clientId);
    if (!principal || !target || this.completeSubmitting()) {
      return;
    }

    const capturedGen = this.session.sessionGeneration();
    this.updatePhotoQueueItem(clientId, (item) => ({
      ...item,
      status: 'uploading',
      error: null,
    }));

    try {
      const attachment = await this.api.uploadPhoto(
        principal.taskId,
        target.file,
        target.idempotencyKey,
      );
      if (!this.session.owns(capturedGen, principal.taskId)) {
        return;
      }
      this.updatePhotoQueueItem(clientId, (item) => ({
        ...item,
        status: 'uploaded',
        attachment,
        error: null,
      }));
    } catch (err: unknown) {
      await this.handleTaskApiError(err, capturedGen, principal.taskId, (parsed) => {
        if (parsed.kind === 'commitUnknown') {
          this.updatePhotoQueueItem(clientId, (item) => ({
            ...item,
            status: 'commitUnknown',
            error: parsed,
          }));
          return;
        }
        if (parsed.kind === 'leaseExpired' || parsed.kind === 'idempotencyMismatch') {
          this.updatePhotoQueueItem(clientId, (item) => ({
            ...item,
            status: 'error',
            idempotencyKey: this.api.generateIdempotencyKey(),
            error: parsed,
          }));
          return;
        }
        this.updatePhotoQueueItem(clientId, (item) => ({
          ...item,
          status: 'error',
          error: parsed,
        }));
      });
    }
  }

  /**
   * Transitions facade & session into `WorkerTask` (`8h`) and triggers workspace initial load.
   *
   * @param {WorkerJoinSessionDto} dto - Session DTO returned from `JoinTask` or `Redeem`.
   * @returns {Promise<void>}
   */
  private async activateTaskSession(dto: WorkerJoinSessionDto): Promise<void> {
    this.stopRecoveryPolling();
    this.stopCooldownTimer();
    const expiresAtMs = Date.parse(dto.expiresAt);
    const activated = this.session.setWorkerTaskPrincipal({
      scheme: 'WorkerTask',
      accessToken: dto.accessToken,
      expiresAtMs: Number.isFinite(expiresAtMs) ? expiresAtMs : 0,
      taskId: dto.taskId,
      workerId: dto.workerId,
      participantId: dto.participantId,
    });
    if (!activated) {
      this.globalError.set({
        kind: 'credentialRejected',
        messageKey:
          'Your worker session is invalid or has expired. Open the invitation link again.',
        retryAfterSeconds: null,
        fieldErrors: {},
        status: null,
      });
      return;
    }
    await this.loadWorkspace();
  }

  /**
   * Transitions facade & session into `WorkerRecovery` (`15m`) and begins controlled polling.
   *
   * @param {WorkerRecoveryReceiptDto} receipt - Recovery receipt DTO.
   * @param {string} taskId - Associated care task UUID.
   * @param {string} admissionReceiptId - Admission receipt display ID.
   * @returns {void}
   */
  private activateRecoverySession(
    receipt: WorkerRecoveryReceiptDto,
    taskId: string,
    admissionReceiptId: string,
  ): void {
    this.recoveryError.set(null);
    this.recoveryCommitUnknown.set(null);
    this.recoveryTerminalStatus.set(null);
    const expiresAtMs = Date.parse(receipt.expiresAt);
    const ok = this.session.setWorkerRecoveryPrincipal({
      scheme: 'WorkerRecovery',
      accessToken: receipt.accessToken,
      expiresAtMs: Number.isFinite(expiresAtMs) ? expiresAtMs : 0,
      expiresAtIso: receipt.expiresAt,
      taskId,
      requestId: receipt.requestId,
      admissionReceiptId,
      status: receipt.status,
    });
    if (ok) {
      this.startRecoveryPolling();
    }
  }

  /**
   * Starts `5000ms` recovery status polling with visibility and online/offline auto-pause (`Q4`).
   *
   * @param {Window | undefined} [windowRef] - Browser window reference.
   * @returns {void}
   */
  private startRecoveryPolling(
    windowRef: Window | undefined = typeof window !== 'undefined' ? window : undefined,
  ): void {
    this.stopRecoveryPolling();
    this.updatePausedReason(windowRef);

    this.pollIntervalId = setInterval(() => {
      if (this.canPollRecoveryNow(windowRef)) {
        void this.pollRecoveryOnce(false);
      }
    }, WORKER_PORTAL_POLL_INTERVAL_MS);

    if (typeof document !== 'undefined') {
      this.visibilityListener = () => {
        this.updatePausedReason(windowRef);
        if (document.visibilityState === 'visible') {
          this.scheduleDebouncedPoll(windowRef);
        }
      };
      document.addEventListener('visibilitychange', this.visibilityListener);
    }

    if (windowRef) {
      this.onlineListener = () => {
        this.updatePausedReason(windowRef);
        this.scheduleDebouncedPoll(windowRef);
      };
      this.offlineListener = () => {
        this.updatePausedReason(windowRef);
      };
      windowRef.addEventListener('online', this.onlineListener);
      windowRef.addEventListener('offline', this.offlineListener);
    }
  }

  /**
   * Stops active recovery polling interval, debounce timers, and DOM visibility/network listeners.
   *
   * @returns {void}
   */
  private stopRecoveryPolling(): void {
    if (this.pollIntervalId !== null) {
      clearInterval(this.pollIntervalId);
      this.pollIntervalId = null;
    }
    if (this.pollDebounceTimerId !== null) {
      clearTimeout(this.pollDebounceTimerId);
      this.pollDebounceTimerId = null;
    }
    if (typeof document !== 'undefined' && this.visibilityListener) {
      document.removeEventListener('visibilitychange', this.visibilityListener);
      this.visibilityListener = null;
    }
    if (typeof window !== 'undefined') {
      if (this.onlineListener) {
        window.removeEventListener('online', this.onlineListener);
        this.onlineListener = null;
      }
      if (this.offlineListener) {
        window.removeEventListener('offline', this.offlineListener);
        this.offlineListener = null;
      }
    }
  }

  /**
   * Executes one `WorkerPortal_GetRejoinRequestStatus` check and handles terminal states or single-flight `Redeem`.
   *
   * @param {boolean} isManual - True when invoked explicitly by worker button click.
   * @returns {Promise<void>}
   */
  private async pollRecoveryOnce(isManual: boolean): Promise<void> {
    const principal = this.session.recoveryPrincipal();
    if (!principal || this.recoveryRedeemInFlight()) {
      return;
    }
    if (principal.expiresAtMs <= Date.now()) {
      this.terminateRecoveryWithTerminalStatus('Expired');
      return;
    }

    const capturedGen = this.session.sessionGeneration();
    if (isManual) {
      this.recoveryError.set(null);
    }

    try {
      const statusDto = await this.api.getRejoinRequestStatus(
        principal.taskId,
        principal.requestId,
      );
      if (!this.session.owns(capturedGen, principal.taskId)) {
        return;
      }
      this.session.updateRecoveryStatus(statusDto.status);

      if (statusDto.status === 'Approved') {
        this.stopRecoveryPolling();
        await this.attemptSingleFlightRedeem(capturedGen, principal.taskId, principal.requestId);
        return;
      }

      if (statusDto.status === 'Denied') {
        this.terminateRecoveryWithTerminalStatus('Denied');
        return;
      }

      if (statusDto.status === 'Expired') {
        this.terminateRecoveryWithTerminalStatus('Expired');
      }
    } catch (err: unknown) {
      if (!this.session.owns(capturedGen, principal.taskId)) {
        return;
      }
      const parsed = await parseWorkerPortalErrorAsync(err);
      if (!this.session.owns(capturedGen, principal.taskId)) {
        return;
      }
      if (parsed.kind === 'credentialRejected') {
        this.stopRecoveryPolling();
        this.globalError.set(parsed);
        this.session.clearSession('expired');
        return;
      }
      if (parsed.kind === 'rejoinDenied') {
        this.terminateRecoveryWithTerminalStatus('Denied', parsed);
        return;
      }
      if (parsed.kind === 'requestExpired' || parsed.kind === 'requestNotFound') {
        this.terminateRecoveryWithTerminalStatus('Expired', parsed);
        return;
      }
      if (parsed.kind === 'rateLimited') {
        this.recoveryError.set(parsed);
        if (parsed.retryAfterSeconds !== null) {
          this.startCooldownTimer(parsed.retryAfterSeconds);
        }
        return;
      }
      this.recoveryError.set(parsed);
    }
  }

  /**
   * Executes single-flight `WorkerPortal_RedeemRejoinRequest` (`POST` with no body) (`FE-WP-008`).
   *
   * @param {number} capturedGen - Captured session generation before async execution.
   * @param {string} taskId - Care task UUID.
   * @param {string} requestId - Rejoin request UUID.
   * @returns {Promise<void>}
   */
  private async attemptSingleFlightRedeem(
    capturedGen: number,
    taskId: string,
    requestId: string,
  ): Promise<void> {
    if (this.recoveryRedeemInFlight()) {
      return;
    }
    this.recoveryRedeemInFlight.set(true);
    try {
      const sessionDto = await this.api.redeemRejoinRequest(taskId, requestId);
      if (!this.session.owns(capturedGen, taskId)) {
        return;
      }
      await this.activateTaskSession(sessionDto);
    } catch (err: unknown) {
      if (!this.session.owns(capturedGen, taskId)) {
        return;
      }
      const parsed = await parseWorkerPortalErrorAsync(err);
      if (!this.session.owns(capturedGen, taskId)) {
        return;
      }
      if (parsed.kind === 'taskAlreadyAssigned') {
        this.globalError.set(parsed);
        this.session.clearSession('invalid');
        return;
      }
      if (parsed.kind === 'commitUnknown') {
        this.recoveryCommitUnknown.set({
          mutation: 'redeem',
          messageKey: parsed.messageKey,
          traceId: parsed.traceId,
        });
        this.recoveryError.set(parsed);
        return;
      }
      if (parsed.kind === 'rejoinNotReady') {
        this.session.updateRecoveryStatus('Pending');
        this.recoveryError.set(parsed);
        this.startRecoveryPolling();
        return;
      }
      if (parsed.kind === 'rejoinDenied') {
        this.terminateRecoveryWithTerminalStatus('Denied', parsed);
        return;
      }
      if (parsed.kind === 'requestExpired' || parsed.kind === 'requestNotFound') {
        this.terminateRecoveryWithTerminalStatus('Expired', parsed);
        return;
      }
      if (parsed.kind === 'credentialRejected') {
        this.globalError.set(parsed);
        this.session.clearSession('expired');
        return;
      }
      this.recoveryError.set(parsed);
    } finally {
      if (this.session.owns(capturedGen, taskId)) this.recoveryRedeemInFlight.set(false);
    }
  }

  /**
   * Stops polling, purges `WorkerRecovery` credentials & storage permanently, and surfaces terminal UI state (`FE-WP-008`).
   *
   * @param {'Denied' | 'Expired'} terminalStatus - Terminal recovery status.
   * @param {WorkerPortalParsedError | null} [error] - Optional parsed error details.
   * @returns {void}
   */
  private terminateRecoveryWithTerminalStatus(
    terminalStatus: 'Denied' | 'Expired',
    error: WorkerPortalParsedError | null = null,
  ): void {
    this.stopRecoveryPolling();
    this.stopCooldownTimer();
    this.recoveryError.set(error);
    this.recoveryTerminalStatus.set(terminalStatus);
    this.session.clearSession(terminalStatus === 'Denied' ? 'invalid' : 'expired');
  }

  /**
   * Keeps complete sibling results while letting security and snapshot failures abort the read.
   * @param notes - All pages of completion notes.
   * @param reason - All pages of the rework reason.
   * @param photos - Requested photo page, if any.
   * @returns {Promise<{notesText: string | null, reworkText: string | null, photoPage: T | null, failure: HttpErrorResponse | undefined}>} Matching parts and the failure governing retry.
   */
  private async readCompletionParts<T>(
    notes: Promise<string | null>,
    reason: Promise<string | null>,
    photos: Promise<T | null>,
  ) {
    let failure: HttpErrorResponse | undefined;
    let delay = -1;
    const strict: unknown[] = [];
    let conflict: HttpErrorResponse | undefined;
    /**
     * Keep the longest retry delay when multiple resources fail.
     * @param error - Rejected detail request.
     * @returns {null} Placeholder paired with the retained HTTP failure.
     */
    function capture(error: unknown): null {
      const parsed = parseWorkerPortalError(error);
      if (parsed.kind === 'credentialRejected') throw error;
      if (
        !(error instanceof HttpErrorResponse) ||
        error.status === 403 ||
        (error.status >= 200 && error.status < 300)
      ) {
        strict.push(error);
        return null;
      }
      if (parsed.kind === 'concurrencyConflict') {
        conflict = error;
        return null;
      }
      if (error.status === 409 || error.status === 401) throw error;
      const seconds = parsed.retryAfterSeconds ?? 0;
      if (seconds > delay || (seconds === delay && error.status === 429)) {
        failure = error;
        delay = seconds;
      }
      return null;
    }
    const [notesText, reworkText, photoPage] = await Promise.all([
      notes.catch(capture),
      reason.catch(capture),
      photos.catch(capture),
    ]);

    if (conflict) throw conflict;
    if (strict.length) throw strict[0];
    return { notesText, reworkText, photoPage, failure };
  }

  /**
   * Fetches and concatenates sequential `text-chunks` pages when descriptor has `isNull === false && chunkCount > 0` (`FE-WP-013`).
   *
   * @param {'current' | 'historyDetail'} lane - UC-062 snapshot lane token counter.
   * @param {string} taskId - Care task UUID.
   * @param {WorkerCompletionTextDescriptorDto} descriptor - Text chunk metadata descriptor.
   * @param {'completionNotes' | 'reworkReason'} field - Target text field.
   * @param {string | undefined} historyRowVersion - Snapshot continuity token.
   * @param {number} capturedGen - Captured session generation.
   * @param {number} requestToken - Captured `UC-062` request token.
   * @param {number | undefined} historyOrdinal - Present when reading a historical completion record.
   * @returns {Promise<string | null>} Assembled text or `null` when empty/null descriptor.
   */
  private async loadDescriptorText(
    lane: 'current' | 'historyDetail',
    taskId: string,
    descriptor: WorkerCompletionTextDescriptorDto,
    field: 'completionNotes' | 'reworkReason',
    historyRowVersion: string | undefined,
    capturedGen: number,
    requestToken: number,
    historyOrdinal?: number,
  ): Promise<string | null> {
    if (descriptor.isNull || descriptor.chunkCount <= 0) {
      return null;
    }

    const collected: { chunkOrdinal: number; text: string }[] = [];
    let currentPage = 1;
    let totalPages: number;
    const continuityRv = historyRowVersion;

    do {
      const pageRes =
        historyOrdinal !== undefined
          ? await this.api.getHistoryCompletionTextChunks(
              taskId,
              historyOrdinal,
              field,
              currentPage,
              WORKER_PORTAL_COMPLETION_CHUNKS_PAGE_SIZE,
              continuityRv,
            )
          : await this.api.getCurrentCompletionTextChunks(
              taskId,
              field,
              currentPage,
              WORKER_PORTAL_COMPLETION_CHUNKS_PAGE_SIZE,
              continuityRv,
            );

      if (!this.ownsUc062Request(lane, capturedGen, taskId, requestToken)) {
        return null;
      }

      if (
        !continuityRv ||
        pageRes.historyRowVersion !== continuityRv ||
        pageRes.body.metadata.totalCount !== descriptor.chunkCount ||
        !pageRes.body.items.length ||
        currentPage > descriptor.chunkCount
      )
        throw new WorkerProjectionSafetyError('Invalid text page.');
      for (const chunk of pageRes.body.items) {
        collected.push({ chunkOrdinal: chunk.chunkOrdinal, text: chunk.text });
      }
      totalPages = pageRes.body.metadata.totalPages;
      currentPage += 1;
    } while (currentPage <= totalPages);

    collected.sort((a, b) => a.chunkOrdinal - b.chunkOrdinal);
    if (
      collected.length !== descriptor.chunkCount ||
      collected.some((c, index) => c.chunkOrdinal !== index)
    )
      throw new WorkerProjectionSafetyError('Incomplete text.');
    return collected.map((c) => c.text).join('');
  }

  /**
   * Populates `currentCompletion.photos` and downloads each protected photo blob sequentially/concurrently.
   *
   * @param {string} taskId - Care task UUID.
   * @param {WorkerPortalPaginatedListOfWorkerCompletionPhotoItemDto} pageBody - Validated photo page metadata/items.
   * @param {number} capturedGen - Session generation guard.
   * @param {number} requestToken - UC-062 snapshot guard.
   * @param {string | null} [updatedRowVersion] - Updated `X-History-RowVersion` if returned.
   * @returns {Promise<void>}
   */
  private async hydrateCurrentCompletionPhotos(
    taskId: string,
    pageBody: WorkerPortalPaginatedListOfWorkerCompletionPhotoItemDto,
    capturedGen: number,
    requestToken: number,
    updatedRowVersion?: string | null,
  ): Promise<void> {
    const initialViews: WorkerProtectedPhotoView[] = pageBody.items.map((item) => ({
      item,
      blobUrl: null,
      loading: true,
      error: null,
    }));

    this.currentCompletion.update((view) => {
      if (!view) {
        return view;
      }
      return {
        ...view,
        historyRowVersion: updatedRowVersion ?? view.historyRowVersion,
        photos: initialViews,
        photoPageNumber: pageBody.metadata.pageNumber,
        photoTotalCount: pageBody.metadata.totalCount,
        photoTotalPages: pageBody.metadata.totalPages,
      };
    });

    await this.loadProtectedPhotoViews(
      'current',
      taskId,
      initialViews,
      capturedGen,
      requestToken,
      (updated) => {
        this.currentCompletion.update((view) => (view ? { ...view, photos: updated } : view));
      },
    );
  }

  /**
   * Loads protected binary blobs into tracked `blob:` URLs for a list of photo items,
   * revoking immediately if `ownsUc062Request` fails after `await`.
   *
   * @param {'current' | 'historyDetail'} lane - UC-062 snapshot lane token counter.
   * @param {string} taskId - Care task UUID.
   * @param {WorkerProtectedPhotoView[]} views - Target photo view placeholders.
   * @param {number} capturedGen - Session generation guard.
   * @param {number} requestToken - Snapshot cancellation guard.
   * @param {(updated: WorkerProtectedPhotoView[]) => void} applyUpdate - Signal setter callback.
   * @returns {Promise<void>}
   */
  private async loadProtectedPhotoViews(
    lane: 'current' | 'historyDetail',
    taskId: string,
    views: WorkerProtectedPhotoView[],
    capturedGen: number,
    requestToken: number,
    applyUpdate: (updated: WorkerProtectedPhotoView[]) => void,
  ): Promise<void> {
    const mutableViews = views.map((v) => ({ ...v }));

    await Promise.all(
      mutableViews.map(async (entry, idx) => {
        try {
          const url = await this.media.loadProtectedPhotoUrl(
            taskId,
            entry.item.id,
            entry.item.contentType,
          );
          if (!this.ownsUc062Request(lane, capturedGen, taskId, requestToken)) {
            this.media.revokeObjectUrl(url);
            return;
          }
          mutableViews[idx] = { ...mutableViews[idx], blobUrl: url, loading: false, error: null };
          applyUpdate([...mutableViews]);
        } catch (err: unknown) {
          if (
            err instanceof WorkerStaleMediaError ||
            !this.ownsUc062Request(lane, capturedGen, taskId, requestToken)
          ) {
            return;
          }
          const parsed = await parseWorkerPortalErrorAsync(err);
          if (!this.ownsUc062Request(lane, capturedGen, taskId, requestToken)) {
            return;
          }
          mutableViews[idx] = {
            ...mutableViews[idx],
            blobUrl: null,
            loading: false,
            error: parsed,
          };
          applyUpdate([...mutableViews]);
        }
      }),
    );
  }

  /** Restarts the conflicted snapshot and its visible counterpart once.
   * @param lane - Source that received a conflict.
   * @returns {Promise<void>} Resolves after replacement reads settle.
   */
  private async reloadTimeline(lane: 'current' | 'historyList'): Promise<void> {
    const current =
      lane === 'current' || this.currentVersion !== null || this.currentCompletionLoading();
    const history =
      lane === 'historyList' || this.historyRowVersion() !== null || this.historyLoading();
    await Promise.all([
      current ? this.readCurrentSnapshot(1, false, true) : undefined,
      history ? this.readHistorySnapshot(1, false, true) : undefined,
    ]);
  }
  /**
   * Handles errors across `UC-062` snapshot reads (`401` session end, `Int64` projection safety, and `409` auto-refresh).
   *
   * @param {unknown} err - Caught error.
   * @param lane - Owning read lane.
   * @param requestToken - Sequence before parsing.
   * @param {number} capturedGen - Captured session generation.
   * @param {string} taskId - Care task UUID.
   * @param onConflictReload - Callback clearing cache & reloading page 1.
   * @param {(parsed: WorkerPortalParsedError) => void} onOtherError - Error handler for UI banner.
   * @returns {Promise<void>}
   */
  private async handleUc062Error(
    err: unknown,
    lane: 'current' | 'historyList' | 'historyDetail',
    requestToken: number,
    capturedGen: number,
    taskId: string,
    onConflictReload: (() => Promise<void>) | null,
    onOtherError: (parsed: WorkerPortalParsedError) => void,
  ): Promise<void> {
    if (!this.ownsUc062Request(lane, capturedGen, taskId, requestToken)) return;
    if (err instanceof WorkerProjectionSafetyError) {
      onOtherError({
        kind: 'projectionUnavailable',
        messageKey: 'Completion history data is temporarily unavailable. Try again shortly.',
        retryAfterSeconds: null,
        fieldErrors: {},
        errorCode: err.errorCode,
        status: null,
      });
      return;
    }

    const parsed = await parseWorkerPortalErrorAsync(err);
    if (!this.ownsUc062Request(lane, capturedGen, taskId, requestToken)) {
      return;
    }

    if (parsed.kind === 'credentialRejected') {
      if (this.completeSubmitting()) return;
      this.globalError.set(parsed);
      this.session.clearSession('expired');
      return;
    }

    if (parsed.kind === 'concurrencyConflict' && onConflictReload) {
      await onConflictReload();
      return;
    }

    const readError: WorkerPortalParsedError =
      parsed.kind === 'commitUnknown' ? { ...parsed, kind: 'unavailable' } : parsed;
    if (parsed.retryAfterSeconds && parsed.retryAfterSeconds > 0) {
      const timer = setTimeout(() => {
        this.retryTimers.update((active) => {
          const next = new Map(active);
          next.delete(readError);
          return next;
        });
      }, parsed.retryAfterSeconds * 1000);
      this.retryTimers.update((active) => new Map(active).set(readError, timer));
    }
    onOtherError(readError);
  }

  /**
   * Handles `WorkerTask`-phase HTTP/runtime errors, clearing session on `401 CredentialRejected` without touching User auth.
   *
   * @param {unknown} err - Caught error.
   * @param {number} capturedGen - Captured session generation.
   * @param {string} taskId - Care task UUID.
   * @param {(parsed: WorkerPortalParsedError) => void} applyError - Consumer callback for non-terminal errors.
   * @param {boolean} fromCompletion - Whether this error belongs to the closing POST.
   * @returns {Promise<void>}
   */
  private async handleTaskApiError(
    err: unknown,
    capturedGen: number,
    taskId: string,
    applyError: (parsed: WorkerPortalParsedError) => void,
    fromCompletion = false,
  ): Promise<void> {
    if (!this.session.owns(capturedGen, taskId)) {
      return;
    }
    if (err instanceof WorkerProjectionSafetyError) {
      applyError({
        kind: 'projectionUnavailable',
        messageKey: 'Completion history data is temporarily unavailable. Try again shortly.',
        retryAfterSeconds: null,
        fieldErrors: {},
        errorCode: err.errorCode,
        status: null,
      });
      return;
    }
    const parsed = await parseWorkerPortalErrorAsync(err);
    if (!this.session.owns(capturedGen, taskId)) {
      return;
    }
    if (parsed.kind === 'credentialRejected') {
      // Concurrent requests can lose access before the closing POST returns.
      if (!fromCompletion && this.completeSubmitting()) return;
      this.globalError.set(parsed);
      this.session.clearSession('expired');
      return;
    }
    applyError(parsed);
  }

  /**
   * Verifies both session generation ownership (`owns`) and `UC-062` snapshot continuity token (`FE-WP-013`, `FE-WP-014`).
   *
   * @param {'current' | 'historyList' | 'historyDetail'} lane - UC-062 snapshot lane identifier.
   * @param {number} capturedGen - Captured session generation.
   * @param {string} taskId - Care task UUID.
   * @param {number} requestToken - Snapshot generation token captured at request start.
   * @returns {boolean} True when response remains valid for current view.
   */
  private ownsUc062Request(
    lane: 'current' | 'historyList' | 'historyDetail',
    capturedGen: number,
    taskId: string,
    requestToken: number,
  ): boolean {
    return (
      !this.isDestroyed &&
      this.uc062Lanes[lane] === requestToken &&
      this.session.owns(capturedGen, taskId)
    );
  }

  /**
   * Updates `recoveryPollingPausedReason` based on `document.visibilityState` and `navigator.onLine`.
   *
   * @param {Window | undefined} windowRef - Optional browser window.
   * @returns {void}
   */
  private updatePausedReason(windowRef: Window | undefined): void {
    const nav = windowRef?.navigator ?? (typeof navigator !== 'undefined' ? navigator : undefined);
    if (nav && nav.onLine === false) {
      this.recoveryPollingPausedReason.set('offline');
      return;
    }
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
      this.recoveryPollingPausedReason.set('hidden');
      return;
    }
    this.recoveryPollingPausedReason.set(null);
  }

  /**
   * Checks whether automatic recovery polling is allowed in the current tick (`Q4`).
   *
   * @param {Window | undefined} windowRef - Optional browser window.
   * @returns {boolean} True when visible, online, not on cooldown, and not in `Redeem` / `CommitUnknown`.
   */
  private canPollRecoveryNow(windowRef: Window | undefined): boolean {
    this.updatePausedReason(windowRef);
    return (
      this.session.phase() === 'recovery' &&
      this.recoveryPollingPausedReason() === null &&
      this.recoveryCooldownSeconds() <= 0 &&
      !this.recoveryRedeemInFlight() &&
      this.recoveryCommitUnknown() === null
    );
  }

  /**
   * Schedules a single debounced status check after tab visibility or network connectivity recovers.
   *
   * @param {Window | undefined} windowRef - Optional browser window.
   * @returns {void}
   */
  private scheduleDebouncedPoll(windowRef: Window | undefined): void {
    if (this.pollDebounceTimerId !== null) {
      clearTimeout(this.pollDebounceTimerId);
    }
    this.pollDebounceTimerId = setTimeout(() => {
      this.pollDebounceTimerId = null;
      if (this.canPollRecoveryNow(windowRef)) {
        void this.pollRecoveryOnce(false);
      }
    }, WORKER_PORTAL_POLL_RESUME_DEBOUNCE_MS);
  }

  /**
   * Starts a local 1-second cooldown countdown strictly from a valid `429 Retry-After` header (`Q3`).
   *
   * @param {number} seconds - Clamped seconds (`0..300`).
   * @returns {void}
   */
  private startCooldownTimer(seconds: number): void {
    this.stopCooldownTimer();
    if (seconds <= 0) {
      this.recoveryCooldownSeconds.set(0);
      return;
    }
    this.recoveryCooldownSeconds.set(seconds);
    this.cooldownTimerId = setInterval(() => {
      const next = this.recoveryCooldownSeconds() - 1;
      if (next <= 0) {
        this.stopCooldownTimer();
      } else {
        this.recoveryCooldownSeconds.set(next);
      }
    }, 1000);
  }

  /**
   * Stops any active HTTP 429 cooldown countdown timer.
   *
   * @returns {void}
   */
  private stopCooldownTimer(): void {
    if (this.cooldownTimerId !== null) {
      clearInterval(this.cooldownTimerId);
      this.cooldownTimerId = null;
    }
    this.recoveryCooldownSeconds.set(0);
  }

  /**
   * Checks whether `pageNumber` & `pageSize` stay inside the backend's `10_000` offset pagination window.
   *
   * @param {number} pageNumber - 1-based page number.
   * @param {number} pageSize - Rows per page.
   * @returns {boolean} True when `(pageNumber - 1) * pageSize <= 10_000`.
   */
  private isOffsetWithinWindow(pageNumber: number, pageSize: number): boolean {
    return pageNumber >= 1 && (pageNumber - 1) * pageSize <= WORKER_PORTAL_PAGING_MAX_OFFSET;
  }

  /**
   * Updates one entry inside `photoQueue` immutably.
   *
   * @param {string} clientId - Target queue item ID.
   * @param {(item: WorkerPhotoQueueItem) => WorkerPhotoQueueItem} updater - Transform function.
   * @returns {void}
   */
  private updatePhotoQueueItem(
    clientId: string,
    updater: (item: WorkerPhotoQueueItem) => WorkerPhotoQueueItem,
  ): void {
    this.photoQueue.update((items) =>
      items.map((item) => (item.clientId === clientId ? updater(item) : item)),
    );
  }

  /**
   * Revokes all queued local `blob:` preview URLs and clears `photoQueue`.
   *
   * @returns {void}
   */
  private clearPhotoQueue(): void {
    for (const item of this.photoQueue()) {
      this.media.revokeObjectUrl(item.previewUrl);
    }
    this.photoQueue.set([]);
  }

  /**
   * Revokes tracked `blob:` URLs held by the current completion snapshot.
   *
   * @returns {void}
   */
  private revokeCurrentCompletionPhotoUrls(): void {
    const view = this.currentCompletion();
    if (!view) {
      return;
    }
    for (const photo of view.photos) {
      this.media.revokeObjectUrl(photo.blobUrl);
    }
  }

  /**
   * Revokes tracked `blob:` URLs held by the selected historical completion detail.
   *
   * @returns {void}
   */
  private revokeHistoryDetailPhotoUrls(): void {
    const detail = this.selectedHistoryDetail();
    if (!detail) {
      return;
    }
    for (const photo of detail.photos) {
      this.media.revokeObjectUrl(photo.blobUrl);
    }
  }

  /** Releases pending Retry-After notifications on session teardown. */
  private clearReadTimers(): void {
    for (const timer of this.retryTimers().values()) clearTimeout(timer);
    this.retryTimers.set(new Map());
  }
  /**
   * Clears workspace task/completion/history signals and revokes held `blob:` URLs.
   *
   * @returns {void}
   */
  private clearWorkspaceDataSignals(): void {
    this.clearReadTimers();
    this.completeSubmitting.set(false);
    this.progressSubmitting.set(false);
    this.resourcesLoading.set(false);
    this.targetPlantsLoading.set(false);
    this.progressLoading.set(false);
    this.uc062Lanes.current += 1;
    this.uc062Lanes.historyList += 1;
    this.uc062Lanes.historyDetail += 1;
    this.workspaceReadSequence.Task += 1;
    this.currentVersion = null;
    this.detailRecoveryPending = false;
    this.detailFailed = false;
    this.currentCompletionError.set(null);
    this.historyError.set(null);
    this.currentCompletionReadPage = 1;
    this.historyReadPage = 1;
    this.taskLoading.set(false);
    this.currentCompletionLoading.set(false);
    this.historyLoading.set(false);
    this.clearPhotoQueue();
    this.revokeCurrentCompletionPhotoUrls();
    this.revokeHistoryDetailPhotoUrls();
    this.taskDetail.set(null);
    this.taskRowVersion.set(null);
    this.resources.set([]);
    this.resourcesMeta.set(DEFAULT_PAGINATION);
    this.targetPlants.set([]);
    this.targetPlantsMeta.set(DEFAULT_PAGINATION);
    this.progressItems.set([]);
    this.progressMeta.set(DEFAULT_PAGINATION);
    this.currentCompletion.set(null);
    this.currentCompletionAbsent.set(false);
    this.historyItems.set([]);
    this.historyMeta.set(DEFAULT_PAGINATION);
    this.historyRowVersion.set(null);
    this.selectedHistoryDetail.set(null);
  }

  /**
   * Resets transient error/conflict/CommitUnknown banners across phases.
   *
   * @returns {void}
   */
  private resetErrors(): void {
    this.globalError.set(null);
    this.joinError.set(null);
    this.requiresExplicitRejoin.set(false);
    this.joinSidBlocked.set(false);
    this.joinCommitUnknown.set(null);
    this.recoveryError.set(null);
    this.recoveryCommitUnknown.set(null);
    this.taskError.set(null);
    this.resourcesError.set(null);
    this.targetPlantsError.set(null);
    this.progressError.set(null);
    this.progressCommitUnknown.set(null);
    this.progressConflictKey.set(null);
    this.photoSelectionMessageKey.set(null);
    this.completeError.set(null);
    this.completeCommitUnknown.set(null);
    this.completeConflictKey.set(null);
    this.currentCompletionError.set(null);
    this.historyError.set(null);
  }
}
