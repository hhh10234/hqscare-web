import { computed, effect, inject, Injectable, OnDestroy, signal, untracked } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { MessageService } from 'primeng/api';
import { PositionCoordinates as PositionCoordinatesDto } from '@api/models/position-coordinates';
import { RelocateOrchardResponse as RelocateOrchardResponseDto } from '@api/models/relocate-orchard-response';
import { AuthService } from '@core/auth/auth.service';
import { TRACE_ID_SUFFIX_TEMPLATE } from '@core/http/constants/http-error.constants';
import { HandledHttpError } from '@core/http/utils/http-error.util';
import {
  GeometryValidationResult,
  PolygonCoordinates,
  SafeSaveState,
} from './models/orchard-geo.model';
import { OrchardBoundaryService } from './services/orchard-boundary.service';
import { OrchardContextService } from '@core/orchard-context/services/orchard-context.service';
import {
  formatOrchardToastError,
  ParsedOrchardError,
  parseOrchardError,
} from '@core/orchard-context/utils/orchard-error.util';
import {
  areCoordinatesEqual,
  deepCloneCoordinates,
  validatePolygonCoordinates,
} from './utils/orchard-geo.util';

@Injectable()
export class OrchardBoundaryCoordinator implements OnDestroy {
  private readonly boundaryService = inject(OrchardBoundaryService);
  private readonly authService = inject(AuthService);
  private readonly contextService = inject(OrchardContextService);
  private readonly translate = inject(TranslateService);
  private readonly messageService = inject(MessageService, { optional: true });

  private readonly _isDestroyed = signal<boolean>(false);
  private loadGeneration = 0;
  private saveGeneration = 0;
  private readonly _activeEpoch = signal<number>(this.authService.sessionEpoch());

  private readonly _currentOrchardId = signal<string | null>(null);
  private readonly _canonicalCoordinates = signal<PolygonCoordinates>([]);
  private readonly _draftCoordinates = signal<PolygonCoordinates>([]);
  private readonly _isConfigured = signal<boolean>(false);
  private readonly _rowVersion = signal<string | undefined>(undefined);
  private readonly _isEditing = signal<boolean>(false);
  private readonly _isValid = signal<boolean>(true);
  private readonly _isLoading = signal<boolean>(false);
  private readonly _loadError = signal<boolean>(false);
  private readonly _isReconciling = signal<boolean>(false);

  readonly isContextValid = computed<boolean>(() => {
    if (this._isDestroyed()) {
      return false;
    }
    const state = this.authService.sessionState();
    const role = this.authService.currentRole();
    const epoch = this.authService.sessionEpoch();
    const contextOrchardId = this.contextService.orchardId();
    const localOrchardId = this._currentOrchardId();

    return (
      state === 'authenticated' &&
      role === 'OrchardOwner' &&
      epoch === this._activeEpoch() &&
      contextOrchardId !== null &&
      localOrchardId !== null &&
      contextOrchardId === localOrchardId
    );
  });

  readonly currentOrchardId = computed<string | null>(() =>
    this.isContextValid() ? this._currentOrchardId() : null,
  );

  readonly canonicalCoordinates = computed<PolygonCoordinates>(() =>
    this.isContextValid() ? this._canonicalCoordinates() : [],
  );

  readonly draftCoordinates = computed<PolygonCoordinates>(() =>
    this.isContextValid() ? this._draftCoordinates() : [],
  );

  readonly displayCoordinates = computed<PolygonCoordinates>(() => {
    if (!this.isContextValid()) {
      return [];
    }
    return this._isEditing() ? this._draftCoordinates() : this._canonicalCoordinates();
  });

  readonly isConfigured = computed<boolean>(() =>
    this.isContextValid() ? this._isConfigured() : false,
  );

  readonly rowVersion = computed<string | undefined>(() =>
    this.isContextValid() ? this._rowVersion() : undefined,
  );

  readonly isEditing = computed<boolean>(() => (this.isContextValid() ? this._isEditing() : false));

  readonly isValid = computed<boolean>(() => (this.isContextValid() ? this._isValid() : false));

  readonly isLoading = computed<boolean>(() => (this.isContextValid() ? this._isLoading() : false));

  readonly loadError = computed<boolean>(() => (this.isContextValid() ? this._loadError() : false));

  readonly isReconciling = computed<boolean>(() =>
    this.isContextValid() ? this._isReconciling() : false,
  );

  readonly saveState = computed<SafeSaveState>(() =>
    this.isContextValid() ? this.boundaryService.saveState() : 'IDLE_PRISTINE',
  );

  readonly saveError = computed<string | null>(() =>
    this.isContextValid() ? this.boundaryService.saveError() : null,
  );

  readonly fieldErrors = computed<Record<string, string[]>>(() =>
    this.isContextValid() ? this.boundaryService.fieldErrors() : {},
  );

  readonly unmappedErrors = computed<string[]>(() =>
    this.isContextValid() ? this.boundaryService.unmappedErrors() : [],
  );

  readonly traceId = computed<string | null>(() =>
    this.isContextValid() ? this.boundaryService.traceId() : null,
  );

  readonly isSaveLocked = computed<boolean>(() => {
    const s = this.saveState();
    return s === 'SAVING_LOCKED' || s === 'UNKNOWN_OUTCOME_LOCKED';
  });

  readonly isDirty = computed<boolean>(() => {
    if (!this.isContextValid() || !this._isEditing()) {
      return false;
    }
    return !areCoordinatesEqual(this._draftCoordinates(), this._canonicalCoordinates());
  });

  readonly canSave = computed<boolean>(() => {
    return (
      this.isContextValid() &&
      this.isEditing() &&
      this.isDirty() &&
      this.isValid() &&
      !this.isSaveLocked() &&
      !this.isLoading() &&
      !this.isReconciling()
    );
  });

  readonly needsReconcileConfirm = computed<boolean>(() => {
    return this.isContextValid() && this.saveState() === 'UNKNOWN_OUTCOME_LOCKED';
  });

  constructor() {
    effect(() => {
      const state = this.authService.sessionState();
      const role = this.authService.currentRole();
      const epoch = this.authService.sessionEpoch();
      const contextOrchardId = this.contextService.orchardId();

      if (state !== 'authenticated' || role !== 'OrchardOwner') {
        if (this._currentOrchardId() !== null) {
          untracked(() => this.resetContext());
        }
      } else if (epoch !== this._activeEpoch()) {
        this._activeEpoch.set(epoch);
        if (this._currentOrchardId() !== null) {
          untracked(() => this.resetContext());
        }
      } else if (contextOrchardId !== this._currentOrchardId()) {
        if (this._currentOrchardId() !== null) {
          untracked(() => this.resetContext());
        }
      }
    });
  }

  ngOnDestroy(): void {
    this._isDestroyed.set(true);
    ++this.loadGeneration;
    ++this.saveGeneration;
    this._isReconciling.set(false);
    this._isLoading.set(false);
    this._currentOrchardId.set(null);
    this._canonicalCoordinates.set([]);
    this._draftCoordinates.set([]);
    this._isConfigured.set(false);
    this._rowVersion.set(undefined);
    this._isEditing.set(false);
  }

  async setContext(orchardId: string): Promise<void> {
    if (this._isDestroyed()) {
      return;
    }
    if (!orchardId) {
      this.resetContext();
      return;
    }

    const currentEpoch = this.authService.sessionEpoch();
    const currentState = this.authService.sessionState();
    const currentRole = this.authService.currentRole();
    const currentContextOrchardId = this.contextService.orchardId();

    if (
      currentState !== 'authenticated' ||
      currentRole !== 'OrchardOwner' ||
      currentContextOrchardId !== orchardId
    ) {
      this.resetContext();
      return;
    }

    const isSameOwnerContext =
      this._currentOrchardId() === orchardId && this._activeEpoch() === currentEpoch;

    if (isSameOwnerContext) {
      if (this.isSaveLocked() || this.isDirty() || this._isLoading()) {
        return;
      }
    }

    this._activeEpoch.set(currentEpoch);
    const gen = ++this.loadGeneration;
    ++this.saveGeneration;
    this._currentOrchardId.set(orchardId);
    this._canonicalCoordinates.set([]);
    this._draftCoordinates.set([]);
    this._isConfigured.set(false);
    this._rowVersion.set(undefined);
    this._isEditing.set(false);
    this._isValid.set(true);
    this._isLoading.set(true);
    this._loadError.set(false);
    this._isReconciling.set(false);
    this.boundaryService.resetState(orchardId);

    try {
      const draft = await this.boundaryService.loadBoundary(orchardId);

      if (
        this._isDestroyed() ||
        gen !== this.loadGeneration ||
        this._currentOrchardId() !== orchardId ||
        this.authService.sessionEpoch() !== currentEpoch ||
        this.authService.sessionState() !== 'authenticated' ||
        this.authService.currentRole() !== 'OrchardOwner' ||
        this.contextService.orchardId() !== orchardId
      ) {
        return;
      }

      this._isLoading.set(false);
      this._loadError.set(false);
      this._canonicalCoordinates.set(deepCloneCoordinates(draft.coordinates));
      this._draftCoordinates.set(deepCloneCoordinates(draft.coordinates));
      this._isConfigured.set(draft.isConfigured);
      this._rowVersion.set(draft.rowVersion);
      this._isEditing.set(false);
      const validation = validatePolygonCoordinates(draft.coordinates);
      this._isValid.set(validation.isValid);
    } catch {
      if (
        this._isDestroyed() ||
        gen !== this.loadGeneration ||
        this._currentOrchardId() !== orchardId ||
        this.authService.sessionEpoch() !== currentEpoch ||
        this.authService.sessionState() !== 'authenticated' ||
        this.authService.currentRole() !== 'OrchardOwner' ||
        this.contextService.orchardId() !== orchardId
      ) {
        return;
      }
      this._isLoading.set(false);
      this._loadError.set(true);
      this._canonicalCoordinates.set([]);
      this._draftCoordinates.set([]);
      this._isConfigured.set(false);
      this._rowVersion.set(undefined);
      this._isEditing.set(false);
      this._isValid.set(false);
    }
  }

  resetContext(): void {
    ++this.loadGeneration;
    ++this.saveGeneration;
    this._currentOrchardId.set(null);
    this._canonicalCoordinates.set([]);
    this._draftCoordinates.set([]);
    this._isConfigured.set(false);
    this._rowVersion.set(undefined);
    this._isEditing.set(false);
    this._isValid.set(true);
    this._isLoading.set(false);
    this._loadError.set(false);
    this._isReconciling.set(false);
    this.boundaryService.resetState(null);
  }

  startEditing(): boolean {
    if (
      this._isDestroyed() ||
      !this.isContextValid() ||
      this.isSaveLocked() ||
      this.isLoading() ||
      this.isReconciling() ||
      this._loadError()
    ) {
      return false;
    }

    if (this._isEditing()) {
      return true;
    }

    this._draftCoordinates.set(deepCloneCoordinates(this._canonicalCoordinates()));
    this._isEditing.set(true);
    const validation = validatePolygonCoordinates(this._draftCoordinates());
    this._isValid.set(validation.isValid);

    if (this.saveState() === 'IDLE_PRISTINE' || this.saveState() === 'SAVE_SUCCESS') {
      this.boundaryService.setSaveState('IDLE_PRISTINE');
    }
    return true;
  }

  cancelEditing(): void {
    if (
      this._isDestroyed() ||
      !this.isContextValid() ||
      !this._isEditing() ||
      this.isSaveLocked()
    ) {
      return;
    }
    this._draftCoordinates.set(deepCloneCoordinates(this._canonicalCoordinates()));
    this._isEditing.set(false);
    const validation = validatePolygonCoordinates(this._canonicalCoordinates());
    this._isValid.set(validation.isValid);

    if (this.saveState() === 'EDITING_DIRTY') {
      this.boundaryService.setSaveState('IDLE_PRISTINE');
    }
  }

  revertDraft(): void {
    if (
      this._isDestroyed() ||
      !this.isContextValid() ||
      !this._isEditing() ||
      this.isSaveLocked()
    ) {
      return;
    }
    this._draftCoordinates.set(deepCloneCoordinates(this._canonicalCoordinates()));
    const validation = validatePolygonCoordinates(this._canonicalCoordinates());
    this._isValid.set(validation.isValid);

    if (this.saveState() === 'EDITING_DIRTY') {
      this.boundaryService.setSaveState('IDLE_PRISTINE');
    }
  }

  updateCoordinates(coords: PolygonCoordinates): void {
    if (
      this._isDestroyed() ||
      !this.isContextValid() ||
      !this._isEditing() ||
      this.isSaveLocked()
    ) {
      return;
    }
    this._draftCoordinates.set(coords);
    const validation = validatePolygonCoordinates(coords);
    this._isValid.set(validation.isValid);

    if (this.saveState() === 'IDLE_PRISTINE' || this.saveState() === 'SAVE_SUCCESS') {
      this.boundaryService.setSaveState('EDITING_DIRTY');
    }
  }

  updateValidation(result: GeometryValidationResult): void {
    if (!this._isDestroyed() && this.isContextValid()) {
      this._isValid.set(result.isValid);
    }
  }

  async save(): Promise<boolean> {
    if (this._isDestroyed() || !this.canSave()) {
      return false;
    }

    const orchardId = this._currentOrchardId();
    if (!orchardId) {
      return false;
    }

    const ver = this._rowVersion() || '';
    const gen = ++this.saveGeneration;
    const epochAtStart = this.authService.sessionEpoch();
    const coordsToSave = this._draftCoordinates();

    try {
      const updated = await this.boundaryService.saveBoundary(orchardId, coordsToSave, ver);

      if (
        this._isDestroyed() ||
        gen !== this.saveGeneration ||
        this._currentOrchardId() !== orchardId ||
        this.authService.sessionEpoch() !== epochAtStart ||
        this.authService.sessionState() !== 'authenticated' ||
        this.authService.currentRole() !== 'OrchardOwner' ||
        this.contextService.orchardId() !== orchardId
      ) {
        return false;
      }

      this._rowVersion.set(updated.rowVersion);
      this._isConfigured.set(true);

      const serverCoords = deepCloneCoordinates(updated.boundary?.coordinates ?? coordsToSave);
      this._canonicalCoordinates.set(serverCoords);
      this._draftCoordinates.set(deepCloneCoordinates(serverCoords));
      this._isEditing.set(false);
      this._isValid.set(true);
      return true;
    } catch (err: unknown) {
      if (
        this._isDestroyed() ||
        gen !== this.saveGeneration ||
        this._currentOrchardId() !== orchardId ||
        this.authService.sessionEpoch() !== epochAtStart ||
        this.authService.sessionState() !== 'authenticated' ||
        this.authService.currentRole() !== 'OrchardOwner' ||
        this.contextService.orchardId() !== orchardId
      ) {
        return false;
      }

      if (err instanceof HandledHttpError) {
        return false;
      }

      const formatted = formatOrchardToastError(err, this.translate, 'Validation Error');
      if (formatted && this.messageService) {
        this.messageService.add({
          severity: 'error',
          summary: formatted.summary,
          detail: formatted.detail,
        });
      }

      return false;
    }
  }

  /**
   * Relocates the configured orchard boundary and all child entities to a new target center.
   * Updates canonical boundary state upon success or returns parsed RFC 9457 error metadata.
   *
   * @param {PositionCoordinatesDto} targetCenter - New WGS84 center coordinates.
   * @returns {Promise<{ ok: true; response: RelocateOrchardResponseDto } | { ok: false; error: ParsedOrchardError }>}
   */
  async relocate(
    targetCenter: PositionCoordinatesDto,
  ): Promise<
    { ok: true; response: RelocateOrchardResponseDto } | { ok: false; error: ParsedOrchardError }
  > {
    if (
      this._isDestroyed() ||
      !this.isContextValid() ||
      !this._isConfigured() ||
      this._isEditing() ||
      this.isSaveLocked() ||
      this.isLoading() ||
      this.isReconciling()
    ) {
      return {
        ok: false,
        error: {
          status: 400,
          detail: 'Orchard boundary is not ready for relocation.',
        },
      };
    }

    const orchardId = this._currentOrchardId();
    const rowVersion = this._rowVersion();
    if (!orchardId || !rowVersion) {
      return {
        ok: false,
        error: {
          status: 409,
          errorCode: 'MemberOrchard.BoundaryRequiredForRelocation',
        },
      };
    }

    const gen = ++this.saveGeneration;
    const epochAtStart = this.authService.sessionEpoch();

    try {
      const response = await this.boundaryService.relocateOrchard(
        orchardId,
        targetCenter,
        rowVersion,
      );

      if (
        this._isDestroyed() ||
        gen !== this.saveGeneration ||
        this._currentOrchardId() !== orchardId ||
        this.authService.sessionEpoch() !== epochAtStart ||
        this.authService.sessionState() !== 'authenticated' ||
        this.authService.currentRole() !== 'OrchardOwner' ||
        this.contextService.orchardId() !== orchardId
      ) {
        return {
          ok: false,
          error: {
            status: -1,
            errorCode: 'Auth.SessionDiscarded',
            isSessionDiscarded: true,
          },
        };
      }

      const serverCoords = deepCloneCoordinates(response.boundary?.coordinates ?? []);
      this._rowVersion.set(response.boundaryRowVersion);
      this._isConfigured.set(serverCoords.length > 0);
      this._canonicalCoordinates.set(serverCoords);
      this._draftCoordinates.set(deepCloneCoordinates(serverCoords));
      this._isEditing.set(false);
      this._isValid.set(validatePolygonCoordinates(serverCoords).isValid);
      return { ok: true, response };
    } catch (err: unknown) {
      return { ok: false, error: parseOrchardError(err) };
    }
  }

  async reconcile(): Promise<boolean> {
    if (
      this._isDestroyed() ||
      this._isReconciling() ||
      !this.isContextValid() ||
      !this.needsReconcileConfirm()
    ) {
      return false;
    }

    const orchardId = this._currentOrchardId();
    if (!orchardId) {
      return false;
    }

    this._isReconciling.set(true);
    const gen = ++this.loadGeneration;
    const epochAtStart = this.authService.sessionEpoch();

    try {
      const draft = await this.boundaryService.reconcileBoundary(orchardId);

      if (
        this._isDestroyed() ||
        gen !== this.loadGeneration ||
        this._currentOrchardId() !== orchardId ||
        this.authService.sessionEpoch() !== epochAtStart ||
        this.authService.sessionState() !== 'authenticated' ||
        this.authService.currentRole() !== 'OrchardOwner' ||
        this.contextService.orchardId() !== orchardId
      ) {
        return false;
      }

      this._canonicalCoordinates.set(deepCloneCoordinates(draft.coordinates));
      this._draftCoordinates.set(deepCloneCoordinates(draft.coordinates));
      this._isConfigured.set(draft.isConfigured);
      this._rowVersion.set(draft.rowVersion);
      this._isEditing.set(false);
      this._isValid.set(validatePolygonCoordinates(draft.coordinates).isValid);
      return true;
    } catch (err: unknown) {
      if (
        this._isDestroyed() ||
        gen !== this.loadGeneration ||
        this._currentOrchardId() !== orchardId ||
        this.authService.sessionEpoch() !== epochAtStart ||
        this.authService.sessionState() !== 'authenticated' ||
        this.authService.currentRole() !== 'OrchardOwner' ||
        this.contextService.orchardId() !== orchardId
      ) {
        return false;
      }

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
      return false;
    } finally {
      if (
        !this._isDestroyed() &&
        gen === this.loadGeneration &&
        this._currentOrchardId() === orchardId &&
        this.authService.sessionEpoch() === epochAtStart &&
        this.authService.sessionState() === 'authenticated' &&
        this.authService.currentRole() === 'OrchardOwner' &&
        this.contextService.orchardId() === orchardId
      ) {
        this._isReconciling.set(false);
      }
    }
  }
}
