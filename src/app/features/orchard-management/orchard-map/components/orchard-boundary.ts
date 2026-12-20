import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  HostListener,
  inject,
  OnDestroy,
  OnInit,
  signal,
  untracked,
} from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { ConfirmationService, MessageService } from 'primeng/api';
import { ButtonDirective } from 'primeng/button';
import { ConfirmDialog } from 'primeng/confirmdialog';
import { Message } from 'primeng/message';
import { Tag } from 'primeng/tag';
import { AuthService } from '@core/auth/auth.service';
import { TRACE_ID_SUFFIX_TEMPLATE } from '@core/http/constants/http-error.constants';
import { HandledHttpError } from '@core/http/utils/http-error.util';
import { HasUnsavedChanges } from '@core/routing/dirty-navigation.guard';
import { MapEditorComponent } from './map-editor';
import {
  GeometryValidationResult,
  MapInteractionMode,
  PolygonCoordinates,
} from '../models/orchard-geo.model';
import { OrchardBoundaryService } from '../services/orchard-boundary.service';
import { OrchardContextService } from '@core/orchard-context/services/orchard-context.service';
import { formatOrchardToastError } from '@core/orchard-context/utils/orchard-error.util';
import { areCoordinatesEqual, deepCloneCoordinates } from '../utils/orchard-geo.util';

/**
 * Orchard Boundary management component (UC-033).
 * Enables viewing, configuring, and adjusting orchard boundary polygon and exclusion holes
 * with concurrency control and safe-save state machine handling.
 */
@Component({
  selector: 'app-orchard-boundary',
  standalone: true,
  imports: [TranslatePipe, ButtonDirective, Message, Tag, MapEditorComponent, ConfirmDialog],
  providers: [ConfirmationService],
  templateUrl: './orchard-boundary.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'block h-full min-h-0 flex-1 flex flex-col w-full',
  },
})
export class OrchardBoundaryComponent implements OnInit, OnDestroy, HasUnsavedChanges {
  readonly boundaryService = inject(OrchardBoundaryService);
  readonly contextService = inject(OrchardContextService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly translate = inject(TranslateService);
  private readonly confirmationService = inject(ConfirmationService);
  private readonly messageService = inject(MessageService, { optional: true });
  private readonly destroyRef = inject(DestroyRef);
  private readonly authService = inject(AuthService);
  private activeEpoch = this.authService.sessionEpoch();

  // State signals
  readonly orchardId = signal<string>('');
  readonly draftCoordinates = signal<PolygonCoordinates>([]);
  readonly isValid = signal<boolean>(false);
  readonly isConfigured = signal<boolean>(false);
  readonly loadError = signal<boolean>(false);
  readonly rowVersion = signal<string | undefined>(undefined);
  readonly mapMode = signal<MapInteractionMode>('view');
  readonly isReconcileConfirmOpen = signal<boolean>(false);
  readonly isReconciling = signal<boolean>(false);
  readonly isPanelOpen = signal<boolean>(false);
  readonly contextEpoch = signal<number>(0);

  readonly canonicalCoordinates = computed(() => this.boundaryService.canonicalCoordinates());
  readonly isDataReady = computed(
    () => !this.isLoading() && !this.loadError() && this.contextService.isReady(),
  );

  private pendingDiscardResolver: ((result: boolean) => void) | null = null;

  readonly vertexCount = computed<number>(() => {
    const coords = this.draftCoordinates();
    if (!coords || coords.length === 0 || !coords[0]) {
      return 0;
    }
    let total = 0;
    for (const ring of coords) {
      if (ring) {
        total += ring.length > 1 ? ring.length - 1 : ring.length;
      }
    }
    return total;
  });

  readonly holeCount = computed<number>(() => {
    const coords = this.draftCoordinates();
    return coords && coords.length > 1 ? coords.length - 1 : 0;
  });

  readonly isUnderMinVertices = computed<boolean>(() => {
    const coords = this.draftCoordinates();
    if (!coords || coords.length === 0 || !coords[0]) {
      return false;
    }
    return coords[0].length > 0 && coords[0].length <= 3;
  });

  // Generation tokens to prevent out-of-order stale response application
  private loadGeneration = 0;
  private saveGeneration = 0;

  // Computed state
  readonly isLoading = this.boundaryService.isLoading;
  readonly saveState = this.boundaryService.saveState;
  readonly saveError = this.boundaryService.saveError;
  readonly fieldErrors = this.boundaryService.fieldErrors;
  readonly unmappedErrors = this.boundaryService.unmappedErrors;
  readonly traceId = this.boundaryService.traceId;

  readonly hasValidationErrors = computed<boolean>(() => {
    return (
      Boolean(this.saveError()) ||
      this.unmappedErrors().length > 0 ||
      Object.keys(this.fieldErrors()).length > 0
    );
  });

  readonly allBannerErrors = computed<string[]>(() => {
    const list: string[] = [];
    const seen = new Set<string>();

    for (const u of this.unmappedErrors()) {
      if (!seen.has(u)) {
        seen.add(u);
        list.push(u);
      }
    }

    for (const [field, errs] of Object.entries(this.fieldErrors())) {
      for (const e of errs) {
        const item = field ? `${field}: ${e}` : e;
        if (!seen.has(item) && !seen.has(e)) {
          seen.add(item);
          list.push(item);
        }
      }
    }

    return list;
  });

  readonly isDirty = computed<boolean>(() => {
    return !areCoordinatesEqual(
      this.draftCoordinates(),
      this.boundaryService.canonicalCoordinates(),
    );
  });

  readonly isSaveLocked = computed<boolean>(() => {
    const s = this.saveState();
    return s === 'SAVING_LOCKED' || s === 'UNKNOWN_OUTCOME_LOCKED';
  });

  private lastBootstrappedEpoch: number | null = null;
  private lastBootstrappedRole: string | null = null;
  private lastLoadedOrchardId: string | null = null;

  constructor() {
    effect(() => {
      const state = this.authService.sessionState();
      const role = this.authService.currentRole();
      const epoch = this.authService.sessionEpoch();
      const orchardId = this.contextService.orchardId();

      if (state !== 'authenticated' || role !== 'OrchardOwner') {
        untracked(() => {
          this.activeEpoch = epoch;
          this.lastBootstrappedEpoch = null;
          this.lastBootstrappedRole = null;
          this.lastLoadedOrchardId = null;
          this.invalidateComponentContext();
        });
        return;
      }

      if (epoch !== this.activeEpoch) {
        untracked(() => {
          this.activeEpoch = epoch;
          this.lastBootstrappedEpoch = null;
          this.lastBootstrappedRole = null;
          this.lastLoadedOrchardId = null;
          this.invalidateComponentContext();
        });
      }

      if (this.lastBootstrappedEpoch !== epoch || this.lastBootstrappedRole !== role) {
        this.lastBootstrappedEpoch = epoch;
        this.lastBootstrappedRole = role;
        untracked(() => {
          void this.initializeContextAndBoundary();
        });
        return;
      }

      if (orchardId && this.lastLoadedOrchardId !== orchardId && this.contextService.isReady()) {
        this.lastLoadedOrchardId = orchardId;
        untracked(() => {
          this.orchardId.set(orchardId);
          void this.loadBoundaryData(orchardId);
        });
      }
    });
  }

  /**
   * Immediately invalidates and masks component state, drafts, generations, and mode
   * upon session loss, role change, or session epoch transition.
   */
  invalidateComponentContext(): void {
    ++this.loadGeneration;
    ++this.saveGeneration;
    this.contextEpoch.update((e) => e + 1);
    this.isReconciling.set(false);
    this.isReconcileConfirmOpen.set(false);
    this.cancelPendingDiscard();
    this.loadError.set(false);
    this.orchardId.set('');
    this.lastLoadedOrchardId = null;
    this.draftCoordinates.set([]);
    this.isConfigured.set(false);
    this.rowVersion.set(undefined);
    this.mapMode.set('view');
    this.isPanelOpen.set(false);
  }

  ngOnInit(): void {
    if (
      this.authService.sessionState() === 'authenticated' &&
      this.authService.currentRole() === 'OrchardOwner' &&
      this.lastBootstrappedEpoch !== this.authService.sessionEpoch()
    ) {
      this.lastBootstrappedEpoch = this.authService.sessionEpoch();
      this.lastBootstrappedRole = this.authService.currentRole();
      void this.initializeContextAndBoundary();
    }
  }

  /**
   * Initializes owner orchard context and loads authoritative boundary data if an assigned orchard exists.
   */
  async initializeContextAndBoundary(): Promise<void> {
    const gen = ++this.loadGeneration;
    const epochAtStart = this.authService.sessionEpoch();
    this.loadError.set(false);
    this.orchardId.set('');
    this.draftCoordinates.set([]);
    this.isConfigured.set(false);
    this.rowVersion.set(undefined);

    try {
      const context = await this.contextService.ensureInitialized();
      if (
        gen !== this.loadGeneration ||
        this.authService.sessionEpoch() !== epochAtStart ||
        this.authService.sessionState() !== 'authenticated' ||
        this.authService.currentRole() !== 'OrchardOwner'
      ) {
        return;
      }

      if (context?.orchardId) {
        this.lastLoadedOrchardId = context.orchardId;
        this.orchardId.set(context.orchardId);
        await this.loadBoundaryData(context.orchardId);
      }
    } catch {
      // contextService captures ERROR state
    }
  }

  /**
   * Retries owner orchard context bootstrap and loads authoritative boundary data upon success.
   */
  async retryContextAndBoundary(): Promise<void> {
    const gen = ++this.loadGeneration;
    const epochAtStart = this.authService.sessionEpoch();
    this.loadError.set(false);
    try {
      const context = await this.contextService.retry();
      if (
        gen !== this.loadGeneration ||
        this.authService.sessionEpoch() !== epochAtStart ||
        this.authService.sessionState() !== 'authenticated' ||
        this.authService.currentRole() !== 'OrchardOwner'
      ) {
        return;
      }
      if (context?.orchardId) {
        this.lastLoadedOrchardId = context.orchardId;
        this.orchardId.set(context.orchardId);
        await this.loadBoundaryData(context.orchardId);
      }
    } catch {
      // contextService captures ERROR state
    }
  }

  ngOnDestroy(): void {
    ++this.loadGeneration;
    ++this.saveGeneration;
    this.isReconciling.set(false);
    this.isReconcileConfirmOpen.set(false);
    this.cancelPendingDiscard();
  }

  private cancelPendingDiscard(): void {
    if (this.pendingDiscardResolver) {
      this.pendingDiscardResolver(false);
      this.pendingDiscardResolver = null;
      this.confirmationService.close();
    }
  }

  @HostListener('window:beforeunload', ['$event'])
  onBeforeUnload(event: BeforeUnloadEvent): void {
    if (this.hasUnsavedChanges()) {
      event.preventDefault();
    }
  }

  /**
   * HasUnsavedChanges guard callback to prevent accidental navigation loss.
   *
   * @returns {boolean} True if local draft has unsaved modifications.
   */
  hasUnsavedChanges(): boolean {
    return this.isDirty();
  }

  /**
   * Prompt user for confirmation before discarding dirty boundary changes.
   * Replaces native window.confirm with PrimeNG ConfirmDialog via ConfirmationService.
   *
   * @returns {Promise<boolean>} True if user confirms discarding changes; false on reject, cancel, or dismiss.
   */
  confirmDiscardChanges(): Promise<boolean> {
    return new Promise<boolean>((resolve) => {
      if (this.pendingDiscardResolver) {
        this.pendingDiscardResolver(false);
        this.pendingDiscardResolver = null;
      }
      this.pendingDiscardResolver = resolve;
      this.confirmationService.confirm({
        header: this.translate.instant('Confirm Discard Changes') || 'Xác nhận hủy thay đổi',
        message:
          this.translate.instant(
            'You have unsaved boundary changes. Are you sure you want to discard them and leave?',
          ) ||
          'Bạn có thay đổi ranh giới chưa lưu. Bạn có chắc muốn rời đi và hủy bỏ các thay đổi này?',
        icon: 'pi pi-exclamation-triangle',
        acceptLabel: this.translate.instant('Agree') || 'Đồng ý',
        rejectLabel: this.translate.instant('Cancel') || 'Hủy',
        acceptButtonProps: {
          severity: 'danger',
          styleClass: 'min-h-14',
        },
        rejectButtonProps: {
          severity: 'secondary',
          outlined: true,
          styleClass: 'min-h-14',
        },
        accept: () => {
          if (this.pendingDiscardResolver === resolve) {
            this.pendingDiscardResolver = null;
            resolve(true);
          }
        },
        reject: () => {
          if (this.pendingDiscardResolver === resolve) {
            this.pendingDiscardResolver = null;
            resolve(false);
          }
        },
      });
    });
  }

  /**
   * Callback when coordinates change from either the map canvas or coordinate table.
   *
   * @param {PolygonCoordinates} coords - Updated WGS84 polygon coordinates.
   */
  onCoordinatesChange(coords: PolygonCoordinates): void {
    if (this.isSaveLocked()) {
      return;
    }
    this.draftCoordinates.set(coords);
    if (this.saveState() === 'IDLE_PRISTINE' || this.saveState() === 'SAVE_SUCCESS') {
      this.boundaryService.setSaveState('EDITING_DIRTY');
    }
  }

  /**
   * Callback when geometry validation status updates.
   *
   * @param {GeometryValidationResult} result - Geometry structural validation report.
   */
  onValidationChange(result: GeometryValidationResult): void {
    this.isValid.set(result.isValid);
  }

  /**
   * Reverts current draft coordinates back to server canonical coordinates after confirmation.
   */
  async revertChanges(): Promise<void> {
    if (this.isSaveLocked()) {
      return;
    }
    const orchardId = this.orchardId();
    const epochAtStart = this.authService.sessionEpoch();
    const genAtStart = this.loadGeneration;
    if (this.isDirty()) {
      const confirmed = await this.confirmDiscardChanges();
      if (
        !confirmed ||
        this.orchardId() !== orchardId ||
        this.authService.sessionEpoch() !== epochAtStart ||
        this.loadGeneration !== genAtStart
      ) {
        return;
      }
    }
    this.draftCoordinates.set(deepCloneCoordinates(this.boundaryService.canonicalCoordinates()));
    this.boundaryService.setSaveState('IDLE_PRISTINE');
  }

  /**
   * Reloads boundary state from server, discarding any local unsaved changes after confirmation.
   * Prevents reloading during SAVING_LOCKED to protect in-flight mutations.
   * Requires explicit user confirmation to reconcile UNKNOWN_OUTCOME_LOCKED state.
   */
  async reloadBoundary(): Promise<void> {
    if (this.saveState() === 'SAVING_LOCKED' || this.isReconciling()) {
      return;
    }
    if (this.saveState() === 'UNKNOWN_OUTCOME_LOCKED') {
      this.isReconcileConfirmOpen.set(true);
      this.confirmationService.confirm({
        key: 'reconcile',
        header: this.translate.instant('Confirm Reconcile') || 'Confirm Reconcile',
        message:
          this.translate.instant(
            'Saving outcome was unknown due to connection interruption. Discard local draft and fetch latest server state?',
          ) ||
          'Saving outcome was unknown due to connection interruption. Discard local draft and fetch latest server state?',
      });
      return;
    }
    const orchardId = this.orchardId();
    const epochAtStart = this.authService.sessionEpoch();
    const genAtStart = this.loadGeneration;
    if (this.isDirty()) {
      const confirmed = await this.confirmDiscardChanges();
      if (
        !confirmed ||
        this.orchardId() !== orchardId ||
        this.authService.sessionEpoch() !== epochAtStart ||
        this.loadGeneration !== genAtStart
      ) {
        return;
      }
    }
    const id = this.orchardId();
    if (id) {
      await this.loadBoundaryData(id);
    }
  }

  /**
   * Executes reconciliation with backend when user explicitly accepts in reconcile dialog.
   * Displays loading on confirm button, disables buttons to prevent double-submit,
   * and reports error toast upon connection/reconcile failure while keeping safety lock.
   */
  async executeReconcile(): Promise<void> {
    if (this.isReconciling()) {
      return;
    }
    const id = this.orchardId();
    if (!id) {
      return;
    }
    const epochAtStart = this.authService.sessionEpoch();
    this.isReconciling.set(true);
    const gen = ++this.loadGeneration;
    try {
      const draft = await this.boundaryService.reconcileBoundary(id);
      if (
        gen === this.loadGeneration &&
        this.orchardId() === id &&
        this.authService.sessionEpoch() === epochAtStart &&
        this.authService.sessionState() === 'authenticated' &&
        this.authService.currentRole() === 'OrchardOwner'
      ) {
        this.draftCoordinates.set(draft.coordinates);
        this.isConfigured.set(draft.isConfigured);
        this.rowVersion.set(draft.rowVersion);
        this.isReconcileConfirmOpen.set(false);
        this.confirmationService.close();
      }
    } catch (err) {
      if (
        gen === this.loadGeneration &&
        this.orchardId() === id &&
        this.authService.sessionEpoch() === epochAtStart &&
        this.authService.sessionState() === 'authenticated' &&
        this.authService.currentRole() === 'OrchardOwner'
      ) {
        if (!(err instanceof HandledHttpError)) {
          const traceId =
            err && typeof err === 'object' && 'traceId' in err && typeof err.traceId === 'string'
              ? err.traceId
              : undefined;
          const baseMsg =
            this.translate.instant('Cannot reconcile boundary with server state.') ||
            'Cannot reconcile boundary with server state.';
          const traceSuffix = traceId
            ? this.translate.instant(TRACE_ID_SUFFIX_TEMPLATE, { traceId })
            : '';
          const detail = `${baseMsg}${traceSuffix}`;
          this.messageService?.add({
            severity: 'error',
            summary: this.translate.instant('Failed to reconcile') || 'Failed to reconcile',
            detail,
          });
        }
      }
    } finally {
      if (
        gen === this.loadGeneration &&
        this.orchardId() === id &&
        this.authService.sessionEpoch() === epochAtStart
      ) {
        this.isReconciling.set(false);
      }
    }
  }

  /**
   * Closes the reconcile confirmation dialog without modifying safety lock state.
   */
  closeReconcileConfirm(): void {
    if (this.isReconciling() || !this.isReconcileConfirmOpen()) {
      return;
    }
    this.isReconcileConfirmOpen.set(false);
    this.confirmationService.close();
  }

  /**
   * Saves the current draft coordinates to the backend and synchronizes component draft with server response.
   * Applies request generation guarding to prevent stale responses from overwriting active state.
   */
  async saveBoundary(): Promise<void> {
    if (!this.isDirty() || !this.isValid() || this.isSaveLocked()) {
      return;
    }

    const id = this.orchardId();
    const ver = this.rowVersion() || '';
    const gen = ++this.saveGeneration;
    const epochAtStart = this.authService.sessionEpoch();

    try {
      const updated = await this.boundaryService.saveBoundary(id, this.draftCoordinates(), ver);
      if (
        gen !== this.saveGeneration ||
        this.orchardId() !== id ||
        this.authService.sessionEpoch() !== epochAtStart ||
        this.authService.sessionState() !== 'authenticated' ||
        this.authService.currentRole() !== 'OrchardOwner'
      ) {
        return;
      }

      this.rowVersion.set(updated.rowVersion);
      this.isConfigured.set(true);

      // Synchronize component draft with canonical geometry returned from backend
      const serverCoords = deepCloneCoordinates(
        updated.boundary?.coordinates ?? this.draftCoordinates(),
      );
      this.draftCoordinates.set(serverCoords);
    } catch (err: unknown) {
      if (
        gen !== this.saveGeneration ||
        this.orchardId() !== id ||
        this.authService.sessionEpoch() !== epochAtStart ||
        this.authService.sessionState() !== 'authenticated' ||
        this.authService.currentRole() !== 'OrchardOwner'
      ) {
        return;
      }
      if (err instanceof HandledHttpError) {
        return;
      }
      const formatted = formatOrchardToastError(err, this.translate, 'Validation Error');
      if (!formatted) {
        return;
      }
      this.messageService?.add({
        severity: 'error',
        summary: formatted.summary,
        detail: formatted.detail,
      });
    }
  }

  /**
   * Formats unmapped or indexed validation errors destined for the form banner.
   *
   * @param {string} error - Error string possibly prefixed with field name.
   * @returns {string} Localized error string.
   */
  formatUnmappedError(error: string): string {
    if (!error) {
      return (
        this.translate.instant('Validation failed. Please review your boundary input.') ||
        'Validation failed. Please review your boundary input.'
      );
    }
    const colonIndex = error.indexOf(': ');
    if (colonIndex > 0) {
      const field = error.substring(0, colonIndex);
      const text = error.substring(colonIndex + 2);
      const translatedText = this.translate.instant(text);
      return `${field}: ${translatedText || text}`;
    }
    const translated = this.translate.instant(error);
    if (translated && translated !== error) {
      return translated;
    }
    return error;
  }

  /**
   * Formats business error codes into user-friendly localized messages.
   *
   * @param {string | null} error - Error code or message.
   * @returns {string} Human-readable error message.
   */
  formatBusinessError(error: string | null): string {
    if (!error) {
      return (
        this.translate.instant('An error occurred while processing the boundary.') ||
        'An error occurred while processing the boundary.'
      );
    }

    if (error === 'MemberOrchard.ZonesOutsideCorrectedBoundary') {
      return (
        this.translate.instant(
          'Boundary adjustment rejected: some existing zones fall outside the new boundary.',
        ) || 'Boundary adjustment rejected: some existing zones fall outside the new boundary.'
      );
    }

    const translated = this.translate.instant(error);
    if (translated && translated !== error) {
      return translated;
    }

    return (
      this.translate.instant('An error occurred while processing the boundary.') ||
      'An error occurred while processing the boundary.'
    );
  }

  private async loadBoundaryData(orchardId: string): Promise<void> {
    const gen = ++this.loadGeneration;
    const epochAtStart = this.authService.sessionEpoch();
    this.loadError.set(false);
    try {
      const draft = await this.boundaryService.loadBoundary(orchardId);
      if (
        gen !== this.loadGeneration ||
        this.orchardId() !== orchardId ||
        this.authService.sessionEpoch() !== epochAtStart ||
        this.authService.sessionState() !== 'authenticated' ||
        this.authService.currentRole() !== 'OrchardOwner'
      ) {
        return;
      }
      this.loadError.set(false);
      this.draftCoordinates.set(draft.coordinates);
      this.isConfigured.set(draft.isConfigured);
      this.rowVersion.set(draft.rowVersion);
    } catch {
      if (
        gen === this.loadGeneration &&
        this.orchardId() === orchardId &&
        this.authService.sessionEpoch() === epochAtStart
      ) {
        this.loadError.set(true);
      }
    }
  }
}
