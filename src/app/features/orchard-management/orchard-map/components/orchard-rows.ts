import { AppFilterComponent } from '@shared/components/app-filter/app-filter';
import {
  AfterRenderRef,
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  HostListener,
  inject,
  Injector,
  linkedSignal,
  OnDestroy,
  OnInit,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { ConfirmationService, MessageService } from 'primeng/api';
import { ButtonDirective, ButtonIcon } from 'primeng/button';
import { ConfirmDialog } from 'primeng/confirmdialog';
import { Message } from 'primeng/message';
import { Paginator, PaginatorState } from 'primeng/paginator';
import { Select } from 'primeng/select';
import { Tag } from 'primeng/tag';
import { Tooltip } from 'primeng/tooltip';
import { PlantingRowResponse as PlantingRowDto } from '@api/models/planting-row-response';
import { ZoneResponse as ZoneDto } from '@api/models/zone-response';
import { AuthService } from '@core/auth/auth.service';
import { HandledHttpError } from '@core/http/utils/http-error.util';
import { LanguageService } from '@core/i18n/language.service';
import { HasUnsavedChanges } from '@core/routing/dirty-navigation.guard';
import { AppFormLabelComponent } from '@shared/components/app-form-label/app-form-label';
import { AppInputTextComponent } from '@shared/components/app-input-text/app-input-text';
import { AppTableComponent } from '@shared/components/app-table/app-table';
import { AppTableTextComponent } from '@shared/components/app-table/app-table-text';
import { AppTableCellDirective } from '@shared/components/app-table/directives/table-cell.directive';
import { AppTableColumn, RowKeyFn } from '@shared/components/app-table/models/table.model';
import { ModalFocus } from '@shared/directives/modal-focus/modal-focus';
import { MapEditorComponent } from './map-editor';
import {
  CanonicalVertex,
  isLineStringCoordinates,
  isPolygonCoordinates,
  LineStringCoordinates,
  PolygonCoordinates,
  RowItemModel,
  RowMapInteractionMode,
} from '../models/orchard-geo.model';
import { SelectedOrchardContextService as OrchardContextService } from '@core/orchard-context/services/selected-orchard-context.service';
import { OrchardRowService } from '../services/orchard-row.service';
import {
  formatOrchardToastError,
  ORCHARD_VALIDATION_ERROR_MESSAGES,
  parseOrchardError,
} from '@core/orchard-context/utils/orchard-error.util';
import {
  calculateLineStringLengthMeters,
  deepCloneLineString,
  isStructurallyValidLineString,
  validatePlantingRowGeometry,
} from '../utils/orchard-geo.util';
import { PlantingRowCanonicalUtil } from '../utils/planting-row-canonical.util';

/**
 * Panel mode representing the contextual side panel lifecycle state.
 */
export type RowPanelMode = 'closed' | 'detail' | 'create' | 'edit';

/**
 * Captured context identity used to guard deferred confirmation callbacks and post-await continuations.
 */
interface CapturedRowCallbackContext {
  /** Active auth session epoch at callback creation. */
  epoch: number;
  /** Active orchard UUID at callback creation. */
  orchardId: string | null;
  /** Active selected zone UUID at callback creation. */
  zoneId: string | null;
  /** Optional target row UUID at callback creation. */
  rowId?: string | null;
  /** Service context generation at callback creation. */
  contextGen: number;
  /** Optional component panel/selection intent generation at callback creation. */
  intentGen?: number;
  /** Optional confirmation dialog generation at callback creation. */
  dialogGen?: number;
}

/**
 * Orchard Planting Rows management component (UC-035).
 * Coordinates OpenLayers polyline drawing/modifying, independent Zone paging selector,
 * desktop contextual side panel, mobile document layout, FarPositions warnings,
 * and concurrency conflict resolution.
 */
@Component({
  selector: 'app-orchard-rows',
  standalone: true,
  imports: [
    ButtonIcon,
    Tooltip,
    AppFilterComponent,
    FormsModule,
    TranslatePipe,
    ButtonDirective,
    ConfirmDialog,
    ModalFocus,
    Message,
    Paginator,
    Select,
    Tag,
    AppTableComponent,
    AppTableTextComponent,
    AppTableCellDirective,
    AppFormLabelComponent,
    AppInputTextComponent,
    MapEditorComponent,
  ],
  providers: [ConfirmationService],
  templateUrl: './orchard-rows.html',
  styleUrl: './orchard-rows.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'block h-full min-h-0 flex-1 flex flex-col w-full',
  },
})
export class OrchardRowsComponent implements OnInit, OnDestroy, HasUnsavedChanges {
  readonly rowService = inject(OrchardRowService);
  readonly contextService = inject(OrchardContextService);
  private readonly translate = inject(TranslateService);
  private readonly confirmationService = inject(ConfirmationService);
  private readonly messageService = inject(MessageService, { optional: true });
  private readonly authService = inject(AuthService);
  private readonly languageService = inject(LanguageService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);

  readonly mapEditor = viewChild<MapEditorComponent>('mapEditor');
  readonly addRowBtn = viewChild<ElementRef<HTMLButtonElement>>('addRowBtn');
  readonly panelCloseBtn = viewChild<ElementRef<HTMLButtonElement>>('panelCloseBtn');
  private readonly panelShell = viewChild<ElementRef<HTMLElement>>('panelShell');

  /**
   * Reference to PrimeNG Select component for programmatic selection rollback.
   */
  readonly zoneSelect = viewChild<Select>('zoneSelect');

  /**
   * Synchronized zone ID displayed in the dropdown selector.
   * Tracks committed zone ID while allowing guarded rollback on rejected changes.
   */
  protected readonly displayedZoneId = linkedSignal(() => this.rowService.selectedZoneId());

  /**
   * PrimeNG PassThrough configuration ensuring Zone Select and its sub-elements exceed 49px touch target.
   */
  readonly zoneSelectPt = {
    root: {
      style: {
        'min-height': '49px',
        display: 'flex',
        'align-items': 'center',
      },
    },
    label: {
      style: {
        'min-height': '49px',
        display: 'flex',
        'align-items': 'center',
      },
    },
    dropdown: {
      style: {
        'min-width': '49px',
        'min-height': '49px',
        width: '49px',
        height: '49px',
        display: 'flex',
        'align-items': 'center',
        'justify-content': 'center',
      },
    },
    option: {
      style: {
        'min-height': '49px',
        display: 'flex',
        'align-items': 'center',
      },
    },
  };

  /**
   * PrimeNG PassThrough configuration ensuring Paginator buttons exceed 49px touch target.
   */
  readonly paginatorPt = {
    first: {
      style: {
        'min-width': '49px',
        'min-height': '49px',
        height: '49px',
        width: '49px',
        display: 'flex',
        'align-items': 'center',
        'justify-content': 'center',
      },
    },
    prev: {
      style: {
        'min-width': '49px',
        'min-height': '49px',
        height: '49px',
        width: '49px',
        display: 'flex',
        'align-items': 'center',
        'justify-content': 'center',
      },
    },
    next: {
      style: {
        'min-width': '49px',
        'min-height': '49px',
        height: '49px',
        width: '49px',
        display: 'flex',
        'align-items': 'center',
        'justify-content': 'center',
      },
    },
    last: {
      style: {
        'min-width': '49px',
        'min-height': '49px',
        height: '49px',
        width: '49px',
        display: 'flex',
        'align-items': 'center',
        'justify-content': 'center',
      },
    },
    page: {
      style: {
        'min-width': '49px',
        'min-height': '49px',
        height: '49px',
        width: '49px',
        display: 'flex',
        'align-items': 'center',
        'justify-content': 'center',
      },
    },
  };

  /**
   * PrimeNG PassThrough configuration ensuring ConfirmDialog action buttons exceed 49px touch target.
   */
  readonly confirmDialogPt = {
    pcAcceptButton: {
      root: {
        style: {
          'min-height': '49px',
          'min-width': '49px',
          'padding-left': '1rem',
          'padding-right': '1rem',
        },
      },
    },
    pcRejectButton: {
      root: {
        style: {
          'min-height': '49px',
          'min-width': '49px',
          'padding-left': '1rem',
          'padding-right': '1rem',
        },
      },
    },
    pcCloseButton: {
      root: {
        style: {
          'min-width': '49px',
          'min-height': '49px',
          width: '49px',
          height: '49px',
          display: 'flex',
          'align-items': 'center',
          'justify-content': 'center',
          padding: '0',
        },
      },
    },
  };

  // UI state signals
  readonly panelMode = signal<RowPanelMode>('closed');
  readonly retainedPanelMode = signal<Exclude<RowPanelMode, 'closed'>>('detail');
  readonly retainedSelectedRow = signal<PlantingRowDto | null>(null);
  private readonly retainedScope = signal<{
    epoch: number;
    orchardId: string | null;
    zoneId: string | null;
  } | null>(null);
  readonly isPanelOpen = computed<boolean>(() => this.panelMode() !== 'closed');
  readonly isPanelCollapsed = signal<boolean>(true);
  readonly isConfirmDialogOpen = signal<boolean>(false);
  readonly isDrawing = signal<boolean>(false);
  readonly actionLoadingRowId = signal<string | null>(null);

  /**
   * Synchronously validates that retained panel presentation state belongs to the active
   * authenticated OrchardOwner session, ready orchard context, and selected zone.
   */
  readonly hasValidRetainedScope = computed<boolean>(() => {
    const scope = this.retainedScope();
    if (!scope) {
      return false;
    }
    return (
      this.authService.sessionState() === 'authenticated' &&
      this.authService.currentRole() === 'OrchardOwner' &&
      this.authService.sessionEpoch() === scope.epoch &&
      this.contextService.isReady() &&
      this.contextService.orchardId() !== null &&
      this.contextService.orchardId() === scope.orchardId &&
      this.rowService.selectedZoneId() !== null &&
      this.rowService.selectedZoneId() === scope.zoneId
    );
  });

  /**
   * Effective panel mode retained during leave transitions so the closing panel does not blank out.
   */
  readonly effectivePanelMode = computed<Exclude<RowPanelMode, 'closed'>>(() => {
    const mode = this.panelMode();
    return mode === 'closed' ? this.retainedPanelMode() : mode;
  });

  /**
   * Effective selected row retained during leave transitions for detail view fade-out,
   * synchronously masked when session, role, orchard context, or selected zone changes.
   */
  readonly effectiveSelectedRow = computed<PlantingRowDto | null>(() => {
    if (!this.hasValidRetainedScope()) {
      return null;
    }
    const row = this.rowService.selectedRow() ?? this.retainedSelectedRow();
    if (!row || (row.zoneId && row.zoneId !== this.rowService.selectedZoneId())) {
      return null;
    }
    return row;
  });

  // Authoritative concurrency snapshot for the active edit draft
  readonly editingRowId = signal<string | null>(null);
  readonly editingRowVersion = signal<string | null>(null);

  // Form input signals
  readonly formRowName = signal<string>('');
  private readonly _createObservation = signal<{
    context: CapturedRowCallbackContext;
    candidates: readonly PlantingRowDto[];
    detail?: PlantingRowDto;
    isTruncated?: boolean;
  } | null>(null);
  readonly isObservingCreate = signal(false);
  readonly createObservation = computed(() => {
    const observation = this._createObservation();
    return observation &&
      this.isCallbackContextValid(observation.context) &&
      this.effectivePanelMode() === 'create' &&
      this.rowService.saveState() === 'UNKNOWN_OUTCOME_LOCKED'
      ? observation
      : null;
  });

  // Polyline geometry draft signals
  readonly draftCoords = signal<LineStringCoordinates>([]);
  readonly draftCanonical = signal<CanonicalVertex[]>([]);
  readonly selectedVertexIndex = signal<number | null>(null);
  readonly undoStack = signal<CanonicalVertex[][]>([]);
  readonly originalSavedBaseline = signal<LineStringCoordinates | null>(null);

  // Active session epoch tracking and lifecycle state
  private activeEpoch = this.authService.sessionEpoch();
  private isDestroyed = false;
  private panelIntentGeneration = 0;
  private confirmDialogGeneration = 0;
  private detailOperationCounter = 0;
  private activeDetailOperationId = 0;
  private lastTriggerElement: HTMLElement | null = null;
  private pendingOpenFocusRef: AfterRenderRef | null = null;
  private unknownDelete: CapturedRowCallbackContext | null = null;
  private pendingCloseFocusRef: AfterRenderRef | null = null;
  private pendingDiscardResolver: ((value: boolean) => void) | null = null;

  /**
   * Data readiness state indicating map editor can perform authoritative fit.
   */
  readonly isDataReady = computed<boolean>(() => {
    return (
      !this.rowService.isLoading() &&
      !this.rowService.loadError() &&
      this.contextService.isReady() &&
      this.backgroundZoneCoordinates() !== null
    );
  });

  /**
   * Context epoch counter incremented on zone switch and session invalidation
   * so MapEditorComponent re-fits the viewport to the active zone boundary.
   */
  readonly contextEpoch = signal<number>(1);

  /**
   * Determines whether row mutation is currently locked (in-flight save or unknown outcome).
   */
  readonly isSaveLocked = computed<boolean>(() => {
    const saveState = this.rowService.saveState();
    return saveState === 'SAVING_LOCKED' || saveState === 'UNKNOWN_OUTCOME_LOCKED';
  });

  /**
   * Table column definition for desktop AppTableComponent dynamically translated on language changes.
   */
  readonly columns = computed<readonly AppTableColumn<PlantingRowDto>[]>(() => {
    this.languageService.currentLang();
    return [
      {
        kind: 'data',
        field: 'rowName',
        name: this.translate.instant('Row Name') || 'Row Name',
      },
      {
        kind: 'custom',
        key: 'geometry',
        name: this.translate.instant('Points') || 'Points',
      },
      {
        kind: 'custom',
        key: 'actions',
        name: this.translate.instant('Actions') || 'Actions',
        align: 'end',
      },
    ];
  });

  /**
   * Unique row identity key extractor for AppTableComponent.
   */
  readonly getRowKey: RowKeyFn<PlantingRowDto> = (row) => row.id || '';

  /**
   * Computed list of rows mapped into RowItemModel for MapEditorComponent layer.
   */
  readonly pageRowItems = computed<readonly RowItemModel[]>(() => {
    return this.rowService.rows().map((r) => {
      const coords = r.rowLineGeometry?.coordinates;
      return {
        id: r.id || '',
        zoneId: r.zoneId || '',
        rowName: r.rowName || '',
        coordinates: isLineStringCoordinates(coords) ? coords : [],
        rowVersion: r.rowVersion || '',
      };
    });
  });

  /**
   * Computed selected zone DTO from independent zone options list.
   */
  readonly selectedZoneOption = computed<ZoneDto | null>(() => {
    const selectedId = this.rowService.selectedZoneId();
    if (!selectedId) {
      return null;
    }
    return this.rowService.zoneOptions().find((z) => z.id === selectedId) || null;
  });

  /**
   * Computed background polygon coordinates from the currently selected zone.
   */
  readonly backgroundZoneCoordinates = computed<PolygonCoordinates | null>(() => {
    const zone = this.selectedZoneOption();
    const coords = zone?.zonePolygon?.coordinates;
    if (isPolygonCoordinates(coords)) {
      return coords;
    }
    return null;
  });

  /**
   * Active polyline coordinates to display or edit in MapEditorComponent.
   */
  readonly activeLineCoordinates = computed<LineStringCoordinates | null>(() => {
    const mode = this.panelMode();
    if (mode === 'create' || mode === 'edit') {
      return this.draftCoords();
    }
    const selected = this.rowService.selectedRow();
    const coords = selected?.rowLineGeometry?.coordinates;
    if (isLineStringCoordinates(coords)) {
      return coords;
    }
    return null;
  });

  /**
   * Map interaction mode dispatched to MapEditorComponent and PlantingRowLineController.
   * Locked to 'view' when save state is locked (SAVING_LOCKED or UNKNOWN_OUTCOME_LOCKED).
   */
  readonly rowInteractionMode = computed<RowMapInteractionMode>(() => {
    const saveState = this.rowService.saveState();
    if (saveState === 'UNKNOWN_OUTCOME_LOCKED' || saveState === 'SAVING_LOCKED') {
      return 'view';
    }
    const mode = this.panelMode();
    if (mode === 'create') {
      return this.isDrawing() ? 'draw-line' : 'modify';
    }
    if (mode === 'edit') {
      return 'modify';
    }
    return 'view';
  });

  /**
   * Calculated length in meters of the currently displayed or retained closing panel line.
   */
  readonly activeLineLengthMeters = computed<number>(() => {
    if (
      !this.hasValidRetainedScope() ||
      (this.panelMode() === 'closed' && this.isPanelCollapsed())
    ) {
      return 0;
    }
    const mode = this.effectivePanelMode();
    const coords =
      mode === 'create' || mode === 'edit'
        ? this.draftCoords()
        : this.effectiveSelectedRow()?.rowLineGeometry?.coordinates;
    if (!isLineStringCoordinates(coords) || coords.length < 2) {
      return 0;
    }
    return calculateLineStringLengthMeters(coords);
  });

  /**
   * Formatted length in meters (two decimal places) of the currently displayed or edited line.
   */
  readonly activeLineLengthFormatted = computed<string>(() => {
    return this.activeLineLengthMeters().toFixed(2);
  });

  /**
   * Form validation state: determines whether Save button is disabled.
   * Blocks resubmitting stale rowVersion while saveState is CONFLICT_409 until reloadAfterConflict runs.
   */
  readonly isSaveDisabled = computed<boolean>(() => {
    const mode = this.panelMode();
    const saveState = this.rowService.saveState();

    if (
      saveState === 'SAVING_LOCKED' ||
      saveState === 'UNKNOWN_OUTCOME_LOCKED' ||
      saveState === 'CONFLICT_409'
    ) {
      return true;
    }
    if (this.actionLoadingRowId() !== null) {
      return true;
    }

    const name = this.formRowName().trim();
    const excludeId = mode === 'edit' ? this.rowService.selectedRowId() : null;
    const validGeom =
      isStructurallyValidLineString(this.draftCoords()) &&
      validatePlantingRowGeometry(this.draftCoords(), this.pageRowItems(), excludeId).isValid;

    if (mode === 'create') {
      return !name || !validGeom;
    }

    if (mode === 'edit') {
      return !name || !validGeom;
    }

    return true;
  });

  /**
   * Determines whether the user has uncommitted draft modifications.
   */
  readonly isDirty = computed<boolean>(() => {
    const mode = this.panelMode();
    if (mode !== 'create' && mode !== 'edit') {
      return false;
    }

    if (mode === 'create') {
      return !!this.formRowName().trim() || this.draftCoords().length > 0;
    }

    // Edit mode
    const selected = this.rowService.selectedRow();
    const nameChanged = this.formRowName().trim() !== (selected?.rowName || '').trim();
    const baseline = this.originalSavedBaseline();
    const currentCoords = this.draftCoords();

    let coordsChanged = false;
    if (baseline && currentCoords) {
      if (baseline.length !== currentCoords.length) {
        coordsChanged = true;
      } else {
        coordsChanged = baseline.some(
          (pt, i) => pt[0] !== currentCoords[i][0] || pt[1] !== currentCoords[i][1],
        );
      }
    }

    return nameChanged || coordsChanged;
  });

  constructor() {
    effect(() => {
      const state = this.authService.sessionState();
      const role = this.authService.currentRole();
      const epoch = this.authService.sessionEpoch();
      const contextReady = this.contextService.isReady();
      const orchardId = this.contextService.orchardId();
      const zoneId = this.rowService.selectedZoneId();
      const scope = untracked(() => this.retainedScope());

      const sessionChanged =
        state !== 'authenticated' || role !== 'OrchardOwner' || epoch !== this.activeEpoch;
      const scopeInvalidated =
        scope !== null &&
        (!contextReady || orchardId !== scope.orchardId || zoneId !== scope.zoneId);

      if (sessionChanged || scopeInvalidated) {
        this.activeEpoch = epoch;
        untracked(() => {
          this.contextEpoch.update((v) => v + 1);
          this.activeDetailOperationId = ++this.detailOperationCounter;
          this.actionLoadingRowId.set(null);
          this.closePanelSilently(false, true);
        });
      }
    });
  }

  async ngOnInit(): Promise<void> {
    const epoch = this.authService.sessionEpoch();
    await this.contextService.ensureInitialized();
    if (this.isDestroyed || this.authService.sessionEpoch() !== epoch) {
      return;
    }
    const orchardId = this.contextService.orchardId();
    if (orchardId) {
      try {
        await this.rowService.loadInitialZoneOptions(orchardId);
      } catch (err: unknown) {
        this.showErrorToast(err);
      }
    }
  }

  ngOnDestroy(): void {
    this.isDestroyed = true;
    this.settleDiscardResolver(false);
    this.pendingOpenFocusRef?.destroy();
    this.pendingOpenFocusRef = null;
    this.pendingCloseFocusRef?.destroy();
    this.pendingCloseFocusRef = null;
    this.activeDetailOperationId = ++this.detailOperationCounter;
    this.closePanelSilently(false, true);
  }

  /**
   * Prevents accidental browser navigation when user has unsaved modifications.
   */
  @HostListener('window:beforeunload', ['$event'])
  handleBeforeUnload(event: BeforeUnloadEvent): void {
    if (this.hasUnsavedChanges()) {
      event.preventDefault();
    }
  }

  /**
   * Handles Escape key to close the contextual panel when not locked or in confirmation dialog.
   *
   * @param {Event} event - Keyboard event.
   */
  @HostListener('keydown.escape', ['$event'])
  handleEscapeKey(event: Event): void {
    if (this.isPanelOpen() && !this.isSaveLocked() && !this.isConfirmDialogOpen()) {
      event.preventDefault();
      event.stopPropagation();
      this.closePanel();
    }
  }

  /**
   * Interface implementation for DirtyNavigationGuard.
   *
   * @returns {boolean} True if form or geometry has uncommitted changes.
   */
  hasUnsavedChanges(): boolean {
    return this.isDirty();
  }

  /**
   * Prompts user with PrimeNG ConfirmDialog before discarding dirty row changes when navigating away.
   * Replaces native window.confirm with accessible i18n ConfirmDialog per SPEC FE-ROW-034.
   *
   * @returns {Promise<boolean>} True if navigation is permitted; otherwise false.
   */
  confirmDiscardChanges(): Promise<boolean> {
    if (this.isSaveLocked() || this.actionLoadingRowId() !== null) {
      return Promise.resolve(false);
    }

    if (!this.hasUnsavedChanges()) {
      return Promise.resolve(true);
    }

    return new Promise<boolean>((resolve) => {
      this.settleDiscardResolver(false);
      this.confirmDialogGeneration++;
      const captured = this.captureCallbackContext();
      this.pendingDiscardResolver = resolve;
      this.isConfirmDialogOpen.set(true);

      this.confirmationService.confirm({
        header: this.translate.instant('Confirm Discard Changes'),
        message: this.translate.instant(
          'You have unsaved changes on the planting row. Are you sure you want to discard them and leave?',
        ),
        icon: 'pi pi-exclamation-triangle',
        acceptLabel: this.translate.instant('Discard'),
        rejectLabel: this.translate.instant('Cancel'),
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
          if (this.pendingDiscardResolver !== resolve) {
            return;
          }
          if (!this.isCallbackContextValid(captured)) {
            if (this.confirmDialogGeneration === captured.dialogGen) {
              this.isConfirmDialogOpen.set(false);
            }
            this.settleDiscardResolver(false);
            return;
          }
          if (this.confirmDialogGeneration === captured.dialogGen) {
            this.isConfirmDialogOpen.set(false);
          }
          this.settleDiscardResolver(true);
        },
        reject: () => {
          if (this.confirmDialogGeneration === captured.dialogGen) {
            this.isConfirmDialogOpen.set(false);
          }
          if (this.pendingDiscardResolver === resolve) {
            this.settleDiscardResolver(false);
          }
        },
      });
    });
  }

  /**
   * Resolves an error code or i18n message key through ORCHARD_VALIDATION_ERROR_MESSAGES
   * so templates can pipe the returned key through `| translate`.
   *
   * @param {string | null | undefined} error - Raw error code or i18n message key.
   * @returns {string} Resolved i18n message key or fallback string.
   */
  resolveRowErrorKey(error: string | null | undefined): string {
    if (!error) {
      return '';
    }
    return ORCHARD_VALIDATION_ERROR_MESSAGES[error] ?? error;
  }

  /**
   * Handles CSS transition end on the contextual panel column.
   * Collapses the panel after leave transition and refreshes map viewport dimensions.
   *
   * @param {TransitionEvent} event - DOM transitionend event.
   */
  onPanelTransitionEnd(event: TransitionEvent): void {
    if (event.target !== event.currentTarget) {
      return;
    }
    const prop = event.propertyName;
    if (prop === 'width' || prop === 'opacity' || prop === 'max-height') {
      if (!this.isPanelOpen()) {
        this.finalizePanelClose();
      }
      this.mapEditor()?.refreshMapSize();
    }
  }

  private prefersReducedMotion(): boolean {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return false;
    }
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  /**
   * Settles any in-flight navigation discard confirmation promise with specified value
   * and clears the pending resolver reference.
   *
   * @param {boolean} value - Outcome of the discard confirmation (true to proceed, false to block).
   */
  private settleDiscardResolver(value: boolean): void {
    if (this.pendingDiscardResolver) {
      const resolver = this.pendingDiscardResolver;
      this.pendingDiscardResolver = null;
      resolver(value);
    }
  }

  private dismissActiveConfirmDialogs(): void {
    this.confirmDialogGeneration++;
    this.settleDiscardResolver(false);
    if (this.isConfirmDialogOpen()) {
      this.isConfirmDialogOpen.set(false);
    }
    this.confirmationService.close();
  }

  private captureCallbackContext(rowId?: string | null): CapturedRowCallbackContext {
    return {
      epoch: this.authService.sessionEpoch(),
      orchardId: this.contextService.orchardId(),
      zoneId: this.rowService.selectedZoneId(),
      rowId,
      contextGen: this.rowService.getContextGeneration(),
      intentGen: this.panelIntentGeneration,
      dialogGen: this.confirmDialogGeneration,
    };
  }

  private isCallbackContextValid(
    captured: CapturedRowCallbackContext,
    requireSelectedRowMatch = false,
  ): boolean {
    if (this.isDestroyed) {
      return false;
    }
    if (
      this.authService.sessionState() !== 'authenticated' ||
      this.authService.currentRole() !== 'OrchardOwner' ||
      this.authService.sessionEpoch() !== captured.epoch ||
      this.activeEpoch !== captured.epoch
    ) {
      return false;
    }
    if (
      this.contextService.orchardId() !== captured.orchardId ||
      this.rowService.selectedZoneId() !== captured.zoneId ||
      this.rowService.getContextGeneration() !== captured.contextGen
    ) {
      return false;
    }
    if (captured.intentGen !== undefined && this.panelIntentGeneration !== captured.intentGen) {
      return false;
    }
    if (captured.dialogGen !== undefined && this.confirmDialogGeneration !== captured.dialogGen) {
      return false;
    }
    if (requireSelectedRowMatch && captured.rowId !== undefined) {
      if (this.rowService.selectedRowId() !== captured.rowId) {
        return false;
      }
    }
    return true;
  }

  private openGuardedConfirmation(options: {
    message: string;
    header: string;
    rowId?: string | null;
    requireSelectedRowMatch?: boolean;
    onAccept: (captured: CapturedRowCallbackContext) => void | Promise<void>;
    onReject?: (captured: CapturedRowCallbackContext) => void;
  }): void {
    this.settleDiscardResolver(false);
    this.confirmDialogGeneration++;
    const captured = this.captureCallbackContext(options.rowId);
    this.isConfirmDialogOpen.set(true);
    this.confirmationService.confirm({
      message: options.message,
      header: options.header,
      icon: 'pi pi-exclamation-triangle',
      accept: () => {
        if (!this.isCallbackContextValid(captured, options.requireSelectedRowMatch)) {
          return;
        }
        if (this.confirmDialogGeneration === captured.dialogGen) {
          this.isConfirmDialogOpen.set(false);
        }
        void options.onAccept(captured);
      },
      reject: () => {
        if (this.confirmDialogGeneration === captured.dialogGen) {
          this.isConfirmDialogOpen.set(false);
        }
        if (
          options.onReject &&
          this.isCallbackContextValid(captured, options.requireSelectedRowMatch)
        ) {
          options.onReject(captured);
        }
      },
    });
  }

  /**
   * Handles selection change in Zone dropdown selector.
   * Prompts confirmation if current form has unsaved modifications.
   *
   * @param {string | null} zoneId - Selected zone UUID.
   */
  onZoneSelectChange(zoneId: string | null): void {
    if (this.isSaveLocked()) {
      this.rollbackZoneSelection();
      return;
    }

    if (this.rowService.selectedZoneId() === zoneId) {
      this.displayedZoneId.set(zoneId);
      return;
    }

    if (this.hasUnsavedChanges()) {
      this.displayedZoneId.set(zoneId);
      this.openGuardedConfirmation({
        message: this.translate.instant(
          'You have unsaved changes on the planting row. Discard them to switch zones?',
        ),
        header: this.translate.instant('Unsaved Changes'),
        onAccept: () => {
          this.displayedZoneId.set(zoneId);
          void this.executeZoneSelectChange(zoneId);
        },
        onReject: () => {
          this.rollbackZoneSelection();
          this.scheduleOpenFocus();
        },
      });
      return;
    }

    this.displayedZoneId.set(zoneId);
    void this.executeZoneSelectChange(zoneId);
  }

  /**
   * Rollbacks visible Zone dropdown selection back to the committed zone ID.
   * Used when switching zones is rejected, cancelled, or closed while dirty edits exist.
   */
  private rollbackZoneSelection(): void {
    const committed = this.rowService.selectedZoneId();
    this.displayedZoneId.set(committed);
    this.zoneSelect()?.writeValue(committed);
  }

  private async executeZoneSelectChange(zoneId: string | null): Promise<void> {
    const epoch = this.authService.sessionEpoch();
    this.activeDetailOperationId = ++this.detailOperationCounter;
    this.actionLoadingRowId.set(null);
    this.closePanelSilently(false, true);
    this.contextEpoch.update((v) => v + 1);
    this.rowService.setSelectedZoneId(zoneId);
    const orchardId = this.contextService.orchardId();
    if (orchardId && zoneId) {
      try {
        await this.rowService.loadRows(orchardId, zoneId, 0, this.rowService.pageSize(), epoch);
      } catch (err: unknown) {
        this.showErrorToast(err);
      }
    }
  }

  /**
   * Loads next page of zone options in the dropdown selector.
   */
  async onLoadMoreZones(): Promise<void> {
    const orchardId = this.contextService.orchardId();
    if (orchardId) {
      try {
        await this.rowService.loadMoreZoneOptions(orchardId);
      } catch (err: unknown) {
        this.showErrorToast(err);
      }
    }
  }

  /**
   * Handles table pagination change.
   * Prompts confirmation if current form has unsaved modifications.
   *
   * @param {PaginatorState} event - Paginator event with first and rows.
   */
  onPageChange(event: PaginatorState): void {
    if (this.isSaveLocked()) {
      return;
    }
    const newPageIndex = Math.floor((event.first || 0) / (event.rows || 20));
    if (newPageIndex === this.rowService.pageIndex()) {
      return;
    }

    if (this.hasUnsavedChanges()) {
      this.openGuardedConfirmation({
        message: this.translate.instant(
          'You have unsaved changes on the planting row. Discard them to change pages?',
        ),
        header: this.translate.instant('Unsaved Changes'),
        onAccept: () => {
          this.closePanelSilently(false);
          void this.executePageChange(newPageIndex);
        },
        onReject: () => {
          this.scheduleOpenFocus();
        },
      });
      return;
    }

    this.closePanelSilently(false);
    void this.executePageChange(newPageIndex);
  }

  private async executePageChange(pageIndex: number): Promise<void> {
    const epoch = this.authService.sessionEpoch();
    const orchardId = this.contextService.orchardId();
    const zoneId = this.rowService.selectedZoneId();
    if (orchardId && zoneId) {
      try {
        await this.rowService.loadRows(
          orchardId,
          zoneId,
          pageIndex,
          this.rowService.pageSize(),
          epoch,
        );
      } catch (err: unknown) {
        this.showErrorToast(err);
      }
    }
  }

  /**
   * Handles row selection from MapEditorComponent line click.
   *
   * @param {string} rowId - Hit row UUID.
   */
  onRowSelectFromMap(rowId: string): void {
    if (this.isSaveLocked() || this.isDrawing()) {
      return;
    }
    const match = this.rowService.rows().find((r) => r.id === rowId);
    if (match) {
      this.openDetailPanel(match);
    }
  }

  /**
   * Opens the read-only contextual inspection side panel.
   *
   * @param {PlantingRowDto} row - Target planting row.
   */
  openDetailPanel(row: PlantingRowDto): void {
    if (this.isSaveLocked()) {
      return;
    }
    if (this.hasUnsavedChanges()) {
      this.openGuardedConfirmation({
        message: this.translate.instant(
          'You have unsaved changes. Discard them to inspect another row?',
        ),
        header: this.translate.instant('Unsaved Changes'),
        onAccept: () => {
          this.executeOpenDetail(row);
        },
        onReject: () => {
          this.scheduleOpenFocus();
        },
      });
      return;
    }
    this.executeOpenDetail(row);
  }

  /**
   * Queues panel focus on open or restores the close control after a rejected confirmation.
   * @param restoreCloseControl - Whether this is a confirmation rejection.
   */
  private scheduleOpenFocus(restoreCloseControl = true): void {
    this.pendingOpenFocusRef?.destroy();
    this.pendingCloseFocusRef?.destroy();
    this.pendingCloseFocusRef = null;

    const epoch = this.authService.sessionEpoch();
    const orchardId = this.contextService.orchardId();
    const zoneId = this.rowService.selectedZoneId();
    const intentGen = this.panelIntentGeneration;
    const activeAtOpen = this.panelShell()?.nativeElement.ownerDocument.activeElement;

    this.pendingOpenFocusRef = afterNextRender(
      () => {
        this.pendingOpenFocusRef = null;
        if (
          this.isDestroyed ||
          !this.isPanelOpen() ||
          this.isConfirmDialogOpen() ||
          this.panelIntentGeneration !== intentGen ||
          this.authService.sessionEpoch() !== epoch ||
          this.contextService.orchardId() !== orchardId ||
          this.rowService.selectedZoneId() !== zoneId
        ) {
          return;
        }
        const shell = this.panelShell()?.nativeElement;
        if (restoreCloseControl) {
          this.panelCloseBtn()?.nativeElement.focus();
        } else if (
          shell?.isConnected &&
          (shell.ownerDocument.activeElement === activeAtOpen ||
            (!activeAtOpen?.isConnected &&
              shell.ownerDocument.activeElement === shell.ownerDocument.body))
        ) {
          shell.focus({ preventScroll: true });
        }
      },
      { injector: this.injector },
    );
  }

  private scheduleFocusRestoration(): void {
    this.pendingOpenFocusRef?.destroy();
    this.pendingOpenFocusRef = null;
    this.pendingCloseFocusRef?.destroy();

    const epoch = this.authService.sessionEpoch();
    const orchardId = this.contextService.orchardId();
    const zoneId = this.rowService.selectedZoneId();
    const intentGen = this.panelIntentGeneration;

    this.pendingCloseFocusRef = afterNextRender(
      () => {
        this.pendingCloseFocusRef = null;
        if (
          this.isDestroyed ||
          this.isPanelOpen() ||
          this.isConfirmDialogOpen() ||
          this.panelIntentGeneration !== intentGen ||
          this.authService.sessionEpoch() !== epoch ||
          this.contextService.orchardId() !== orchardId ||
          this.rowService.selectedZoneId() !== zoneId
        ) {
          return;
        }

        const trigger = this.lastTriggerElement;
        if (trigger && trigger.isConnected && typeof trigger.focus === 'function') {
          trigger.focus();
        } else {
          const addBtn = this.addRowBtn()?.nativeElement;
          if (addBtn && typeof addBtn.focus === 'function') {
            addBtn.focus();
          }
        }
      },
      { injector: this.injector },
    );
  }

  private transitionPanelToOpen(mode: Exclude<RowPanelMode, 'closed'>): void {
    const wasOpen = this.isPanelOpen();
    if (
      !wasOpen &&
      typeof document !== 'undefined' &&
      document.activeElement instanceof HTMLElement
    ) {
      this.lastTriggerElement = document.activeElement;
    }
    this.retainedScope.set({
      epoch: this.authService.sessionEpoch(),
      orchardId: this.contextService.orchardId(),
      zoneId: this.rowService.selectedZoneId(),
    });
    this.retainedPanelMode.set(mode);
    this.isPanelCollapsed.set(false);
    this.panelMode.set(mode);
    if (this.prefersReducedMotion()) {
      this.mapEditor()?.refreshMapSize();
    }
    if (!wasOpen) {
      this.scheduleOpenFocus(false);
    }
  }

  private executeOpenDetail(row: PlantingRowDto, preserveFarPositions = false): void {
    this.panelIntentGeneration++;
    this.dismissActiveConfirmDialogs();
    this.activeDetailOperationId = ++this.detailOperationCounter;
    this.actionLoadingRowId.set(null);
    this.retainedSelectedRow.set(row);
    this.rowService.setSelectedRow(row, preserveFarPositions);
    this.editingRowId.set(null);
    this.editingRowVersion.set(null);
    this.formRowName.set('');
    this.draftCoords.set([]);
    this.draftCanonical.set([]);
    this.undoStack.set([]);
    this.originalSavedBaseline.set(null);
    this.selectedVertexIndex.set(null);
    this.isDrawing.set(false);
    this.transitionPanelToOpen('detail');
  }

  /**
   * Opens the Edit Planting Row panel directly from a table or card row action.
   * Prompts confirmation if current form has unsaved modifications, then fetches fresh row detail.
   *
   * @param {PlantingRowDto} row - Target planting row.
   */
  openEditPanel(row: PlantingRowDto): void {
    if (this.isSaveLocked()) {
      return;
    }
    if (this.hasUnsavedChanges()) {
      this.openGuardedConfirmation({
        message: this.translate.instant(
          'You have unsaved changes. Discard them to edit another row?',
        ),
        header: this.translate.instant('Unsaved Changes'),
        onAccept: () => {
          this.executeOpenDetail(row, false);
          void this.startEdit();
        },
        onReject: () => {
          this.scheduleOpenFocus();
        },
      });
      return;
    }
    this.executeOpenDetail(row, false);
    void this.startEdit();
  }

  /**
   * Opens the Create Planting Row panel.
   */
  openCreatePanel(): void {
    if (this.isSaveLocked()) {
      return;
    }
    if (this.hasUnsavedChanges()) {
      this.openGuardedConfirmation({
        message: this.translate.instant(
          'You have unsaved changes. Discard them to create a new row?',
        ),
        header: this.translate.instant('Unsaved Changes'),
        onAccept: () => {
          this.executeOpenCreate();
        },
        onReject: () => {
          this.scheduleOpenFocus();
        },
      });
      return;
    }
    this.executeOpenCreate();
  }

  private executeOpenCreate(): void {
    this.panelIntentGeneration++;
    this.dismissActiveConfirmDialogs();
    this.activeDetailOperationId = ++this.detailOperationCounter;
    this.actionLoadingRowId.set(null);
    this.retainedSelectedRow.set(null);
    this.rowService.setSelectedRow(null);
    this.editingRowId.set(null);
    this.editingRowVersion.set(null);
    this.formRowName.set('');
    this.draftCoords.set([]);
    this.draftCanonical.set([]);
    this.undoStack.set([]);
    this.originalSavedBaseline.set(null);
    this.selectedVertexIndex.set(null);
    this.isDrawing.set(true); // Default to draw mode for new row
    this.transitionPanelToOpen('create');
  }

  /**
   * Switches contextual side panel from Detail to Edit mode.
   * Fetches fresh row detail to ensure authoritative token and geometry before editing.
   */
  async startEdit(): Promise<void> {
    if (this.isSaveLocked()) {
      return;
    }
    const selected = this.rowService.selectedRow();
    const orchardId = this.contextService.orchardId();
    const zoneId = this.rowService.selectedZoneId();
    if (!selected || !selected.id || !orchardId || !zoneId) {
      return;
    }

    const rowId = selected.id;
    this.panelIntentGeneration++;
    this.dismissActiveConfirmDialogs();
    const captured = this.captureCallbackContext(rowId);
    const opId = ++this.detailOperationCounter;
    this.activeDetailOperationId = opId;
    this.actionLoadingRowId.set(rowId);

    try {
      const freshDto = await this.rowService.loadRowDetail(orchardId, zoneId, rowId, {
        applySelection: false,
        expectedEpoch: captured.epoch,
      });
      if (
        this.activeDetailOperationId !== opId ||
        this.panelMode() === 'closed' ||
        !this.isCallbackContextValid(captured, true)
      ) {
        return;
      }

      this.retainedSelectedRow.set(freshDto);
      this.rowService.setSelectedRow(freshDto, false);
      const coords = freshDto.rowLineGeometry?.coordinates;
      const initialCoords = deepCloneLineString(isLineStringCoordinates(coords) ? coords : []);
      const initialCanonical = PlantingRowCanonicalUtil.createCanonicalVertices(initialCoords);

      this.editingRowId.set(freshDto.id || rowId);
      this.editingRowVersion.set(freshDto.rowVersion || null);
      this.formRowName.set(freshDto.rowName || '');
      this.draftCoords.set(initialCoords);
      this.draftCanonical.set(initialCanonical);
      this.originalSavedBaseline.set(deepCloneLineString(initialCoords));
      this.undoStack.set([initialCanonical]);
      this.selectedVertexIndex.set(null);
      this.isDrawing.set(false); // Edit mode uses modify interaction
      this.transitionPanelToOpen('edit');
    } catch (err: unknown) {
      if (this.activeDetailOperationId === opId && this.isCallbackContextValid(captured)) {
        this.showErrorToast(err);
      }
    } finally {
      if (!this.isDestroyed && this.activeDetailOperationId === opId) {
        this.actionLoadingRowId.set(null);
      }
    }
  }

  /**
   * Closes the contextual side panel with confirmation if dirty.
   */
  closePanel(): void {
    if (this.isSaveLocked()) {
      return;
    }
    if (this.hasUnsavedChanges()) {
      this.openGuardedConfirmation({
        message: this.translate.instant(
          'You have unsaved changes. Are you sure you want to close?',
        ),
        header: this.translate.instant('Discard Changes'),
        onAccept: () => {
          this.closePanelSilently(true);
        },
        onReject: () => {
          this.scheduleOpenFocus();
        },
      });
      return;
    }
    this.closePanelSilently(true);
  }

  private finalizePanelClose(): void {
    this.isPanelCollapsed.set(true);
    this.retainedScope.set(null);
    this.retainedSelectedRow.set(null);
    this.isDrawing.set(false);
    this.formRowName.set('');
    this.draftCoords.set([]);
    this.draftCanonical.set([]);
  }

  private closePanelSilently(restoreFocus = false, immediateCollapse = false): void {
    this.pendingOpenFocusRef?.destroy();
    this.pendingOpenFocusRef = null;
    this.panelIntentGeneration++;
    this.dismissActiveConfirmDialogs();
    this.activeDetailOperationId = ++this.detailOperationCounter;
    this.actionLoadingRowId.set(null);
    this.rowService.cancelPendingDetailLoad();

    const wasOpen = this.isPanelOpen();
    const currentSelected = this.rowService.selectedRow();
    if (currentSelected && this.hasValidRetainedScope()) {
      this.retainedSelectedRow.set(currentSelected);
    }

    this.rowService.setSelectedRow(null);
    this.editingRowId.set(null);
    this.editingRowVersion.set(null);
    this.undoStack.set([]);
    this.originalSavedBaseline.set(null);
    this.selectedVertexIndex.set(null);
    this.panelMode.set('closed');

    if (
      immediateCollapse ||
      this.prefersReducedMotion() ||
      !wasOpen ||
      !this.hasValidRetainedScope()
    ) {
      this.finalizePanelClose();
      this.mapEditor()?.refreshMapSize();
    } else {
      this.isPanelCollapsed.set(false);
    }

    if (restoreFocus && wasOpen && !this.isDestroyed) {
      this.scheduleFocusRestoration();
    }
  }

  /**
   * Handles polyline draft coordinate changes from map interaction.
   * Synchronizes both projected coordinates and canonical vertices.
   *
   * @param {LineStringCoordinates} coords - Updated line coordinates.
   */
  onRowDraftChange(coords: LineStringCoordinates): void {
    if (this.isSaveLocked()) {
      return;
    }
    this.draftCoords.set(coords);
    const canonical = PlantingRowCanonicalUtil.createCanonicalVertices(coords);
    this.draftCanonical.set(canonical);
  }

  /**
   * Handles canonical vertex synchronization from map controller.
   *
   * @param {CanonicalVertex[]} vertices - Updated canonical vertices.
   */
  onCanonicalUpdate(vertices: CanonicalVertex[]): void {
    if (this.isSaveLocked()) {
      return;
    }
    this.pushUndoSnapshot(this.draftCanonical());
    this.draftCanonical.set(vertices);
    this.draftCoords.set(PlantingRowCanonicalUtil.toLineStringCoordinates(vertices));
  }

  /**
   * Selects or deselects a vertex from the draft vertex list or map click.
   *
   * @param {number | null} index - Vertex index or null.
   */
  selectVertex(index: number | null): void {
    if (this.isSaveLocked()) {
      return;
    }
    this.selectedVertexIndex.set(index);
  }

  /**
   * Deletes the selected vertex with guard requiring >= 2 points remaining.
   *
   * @param {number} index - Target vertex index.
   */
  deleteVertex(index: number): void {
    if (this.isSaveLocked() || this.draftCanonical().length <= 2) {
      return;
    }
    this.pushUndoSnapshot(this.draftCanonical());
    const updated = PlantingRowCanonicalUtil.deleteVertex(this.draftCanonical(), index);
    if (updated) {
      this.draftCanonical.set(updated);
      this.draftCoords.set(PlantingRowCanonicalUtil.toLineStringCoordinates(updated));
    }
    if (this.selectedVertexIndex() === index) {
      this.selectedVertexIndex.set(null);
    }
  }

  /**
   * Finishes interactive map drawing, committing in-progress OpenLayers sketch and switching to modify mode.
   */
  finishDrawing(): void {
    if (this.isSaveLocked()) {
      return;
    }
    this.mapEditor()?.finishActiveDraw();
    this.isDrawing.set(false);
  }

  /**
   * Clears draft row geometry during creation so user can redraw the polyline on the map.
   */
  redrawRow(): void {
    if (this.effectivePanelMode() !== 'create' || this.isSaveLocked()) {
      return;
    }
    if (this.draftCanonical().length > 0) {
      this.pushUndoSnapshot(this.draftCanonical());
    }
    this.draftCanonical.set([]);
    this.draftCoords.set([]);
    this.selectedVertexIndex.set(null);
    this.isDrawing.set(true);
  }

  /**
   * Restores geometry to previous snapshot from the undo stack.
   */
  undo(): void {
    if (this.isSaveLocked()) {
      return;
    }
    const stack = this.undoStack();
    if (stack.length === 0) {
      return;
    }
    const previous = stack[stack.length - 1];
    this.undoStack.set(stack.slice(0, stack.length - 1));
    this.draftCanonical.set(previous);
    this.draftCoords.set(PlantingRowCanonicalUtil.toLineStringCoordinates(previous));
  }

  private pushUndoSnapshot(snapshot: CanonicalVertex[]): void {
    this.undoStack.set([...this.undoStack(), snapshot]);
  }

  /**
   * Saves planting row creation or update.
   */
  async saveRow(): Promise<void> {
    if (this.isSaveDisabled()) {
      return;
    }

    const orchardId = this.contextService.orchardId();
    const zoneId = this.rowService.selectedZoneId();
    if (!orchardId || !zoneId) {
      return;
    }

    const mode = this.panelMode();
    if (mode === 'create') {
      const captured = this.captureCallbackContext(null);
      try {
        const created = await this.rowService.createRow(
          orchardId,
          zoneId,
          {
            rowName: this.formRowName(),
            coordinates: this.draftCoords(),
          },
          captured.epoch,
        );

        if (
          this.panelMode() !== 'create' ||
          !this.isCallbackContextValid({
            epoch: captured.epoch,
            orchardId: captured.orchardId,
            zoneId: captured.zoneId,
            contextGen: captured.contextGen,
            intentGen: captured.intentGen,
          })
        ) {
          return;
        }

        this.messageService?.add({
          severity: 'success',
          summary: this.translate.instant('Success'),
          detail: this.translate.instant('Planting row created successfully.'),
        });
        this.executeOpenDetail(created, false);
      } catch (err: unknown) {
        if (
          this.isCallbackContextValid({
            epoch: captured.epoch,
            orchardId: captured.orchardId,
            zoneId: captured.zoneId,
            contextGen: captured.contextGen,
            intentGen: captured.intentGen,
          })
        ) {
          this.showErrorToast(err);
        }
      }
    } else if (mode === 'edit') {
      const rowId = this.editingRowId() || this.rowService.selectedRow()?.id;
      const rowVersion = this.editingRowVersion() || this.rowService.selectedRow()?.rowVersion;
      if (!rowId || !rowVersion) {
        return;
      }

      const captured = this.captureCallbackContext(rowId);
      try {
        const submissionCoords = PlantingRowCanonicalUtil.resolveSubmissionCoordinates(
          this.draftCanonical(),
          this.originalSavedBaseline() || undefined,
        );

        const updated = await this.rowService.updateRow(
          orchardId,
          zoneId,
          rowId,
          {
            rowName: this.formRowName(),
            coordinates: submissionCoords,
            rowVersion,
          },
          captured.epoch,
        );

        if (
          this.panelMode() !== 'edit' ||
          this.editingRowId() !== rowId ||
          !this.isCallbackContextValid(
            {
              epoch: captured.epoch,
              orchardId: captured.orchardId,
              zoneId: captured.zoneId,
              rowId,
              contextGen: captured.contextGen,
              intentGen: captured.intentGen,
            },
            true,
          )
        ) {
          return;
        }

        this.messageService?.add({
          severity: 'success',
          summary: this.translate.instant('Success'),
          detail: this.translate.instant('Planting row updated successfully.'),
        });

        this.executeOpenDetail(
          {
            id: updated.id,
            zoneId: updated.zoneId,
            rowName: updated.rowName,
            rowLineGeometry: updated.rowLineGeometry,
            rowVersion: updated.rowVersion,
          },
          true,
        );
      } catch (err: unknown) {
        if (
          this.isCallbackContextValid({
            epoch: captured.epoch,
            orchardId: captured.orchardId,
            zoneId: captured.zoneId,
            rowId,
            contextGen: captured.contextGen,
            intentGen: captured.intentGen,
          })
        ) {
          this.showErrorToast(err);
        }
      }
    }
  }

  /**
   * Fetches fresh row detail and opens confirmation dialog to delete a planting row.
   *
   * @param {PlantingRowDto} row - Row to delete.
   */
  async confirmDeleteRow(row: PlantingRowDto): Promise<void> {
    if (this.isSaveLocked() || !row.id) {
      return;
    }

    const orchardId = this.contextService.orchardId();
    const zoneId = this.rowService.selectedZoneId();
    const rowId = row.id;
    if (!orchardId || !zoneId) {
      return;
    }

    this.panelIntentGeneration++;
    this.dismissActiveConfirmDialogs();
    this.rowService.cancelPendingDetailLoad();
    const preCapture = this.captureCallbackContext(rowId);
    const opId = ++this.detailOperationCounter;
    this.activeDetailOperationId = opId;
    this.actionLoadingRowId.set(rowId);

    let freshRow: PlantingRowDto;
    try {
      freshRow = await this.rowService.loadRowDetail(orchardId, zoneId, rowId, {
        applySelection: false,
        expectedEpoch: preCapture.epoch,
      });
    } catch (err: unknown) {
      if (!this.isDestroyed && this.activeDetailOperationId === opId) {
        this.actionLoadingRowId.set(null);
        if (this.isCallbackContextValid(preCapture)) {
          this.showErrorToast(err);
        }
      }
      return;
    }

    if (this.activeDetailOperationId === opId) {
      this.actionLoadingRowId.set(null);
    }
    if (this.activeDetailOperationId !== opId || !this.isCallbackContextValid(preCapture)) {
      return;
    }

    this.openGuardedConfirmation({
      message: this.translate.instant('Are you sure you want to delete planting row {{rowName}}?', {
        rowName: freshRow.rowName || row.rowName || this.translate.instant('Not available'),
      }),
      header: this.translate.instant('Confirm Delete'),
      rowId,
      onAccept: async (acceptCapture) => {
        const deleteOpId = ++this.detailOperationCounter;
        this.activeDetailOperationId = deleteOpId;
        this.actionLoadingRowId.set(rowId);
        try {
          await this.rowService.deleteRow(
            orchardId,
            zoneId,
            rowId,
            freshRow.rowVersion,
            acceptCapture.epoch,
          );
          if (
            this.activeDetailOperationId !== deleteOpId ||
            !this.isCallbackContextValid({
              epoch: acceptCapture.epoch,
              orchardId: acceptCapture.orchardId,
              zoneId: acceptCapture.zoneId,
              rowId,
              contextGen: acceptCapture.contextGen,
              intentGen: acceptCapture.intentGen,
            })
          ) {
            return;
          }
          this.messageService?.add({
            severity: 'success',
            summary: this.translate.instant('Success'),
            detail: this.translate.instant('Planting row deleted successfully.'),
          });
          if (this.rowService.selectedRowId() === null) {
            this.closePanelSilently(true);
          }
        } catch (err: unknown) {
          if (
            this.activeDetailOperationId === deleteOpId &&
            this.isCallbackContextValid({
              epoch: acceptCapture.epoch,
              orchardId: acceptCapture.orchardId,
              zoneId: acceptCapture.zoneId,
              rowId,
              contextGen: acceptCapture.contextGen,
              intentGen: acceptCapture.intentGen,
            })
          ) {
            if (this.rowService.saveState() === 'UNKNOWN_OUTCOME_LOCKED') {
              this.unknownDelete = { ...acceptCapture, dialogGen: undefined };
            }
            this.showErrorToast(err);
          }
        } finally {
          if (!this.isDestroyed && this.activeDetailOperationId === deleteOpId) {
            this.actionLoadingRowId.set(null);
          }
        }
      },
    });
  }

  /**
   * Reloads latest row data after a 409 concurrency conflict.
   */
  async reloadAfterConflict(): Promise<void> {
    await this.executeReconcile();
  }

  /**
   * Prompts explicit owner confirmation before discarding a locked unknown-outcome draft
   * and reconciling from the server.
   */
  retryReconcile(): void {
    const observeOnly = this.effectivePanelMode() === 'create';
    const targetRowId = this.getReconcileTarget();
    this.openGuardedConfirmation({
      message: this.translate.instant(
        observeOnly
          ? 'Read server records without discarding the local draft?'
          : 'Reconciling with the server will reload the latest planting rows and discard your locked local draft. Continue?',
      ),
      header: this.translate.instant('Confirm Reconcile'),
      rowId: targetRowId,
      onAccept: () => {
        void this.executeReconcile();
      },
    });
  }

  /**
   * Executes reconciliation with the server, updating or closing the active panel.
   */
  async executeReconcile(): Promise<void> {
    const orchardId = this.contextService.orchardId();
    const zoneId = this.rowService.selectedZoneId();
    if (!orchardId || !zoneId) {
      return;
    }

    const targetRowId = this.getReconcileTarget();
    const captured = { ...this.captureCallbackContext(targetRowId), dialogGen: undefined };
    if (
      this.effectivePanelMode() === 'create' &&
      this.rowService.saveState() === 'UNKNOWN_OUTCOME_LOCKED'
    ) {
      await this.observeCreate(orchardId, zoneId, captured);
      return;
    }
    if (!targetRowId || !this.isCallbackContextValid(captured)) return;

    const isDeleteRecovery =
      this.unknownDelete?.rowId === targetRowId && this.isCallbackContextValid(this.unknownDelete);
    try {
      let detail: PlantingRowDto | null;
      try {
        detail = await this.rowService.loadRowDetail(orchardId, zoneId, targetRowId, {
          applySelection: false,
          expectedEpoch: captured.epoch,
        });
      } catch (err: unknown) {
        const parsed = parseOrchardError(err);
        if (parsed.status !== 404 || parsed.errorCode !== 'PlantingRow.NotFound') throw err;
        detail = null;
      }
      if (!this.isCallbackContextValid(captured)) return;

      await this.rowService.reconcileUnknown(orchardId, zoneId, captured.epoch);
      if (!this.isCallbackContextValid(captured)) return;

      if (isDeleteRecovery) this.unknownDelete = null;
      if (detail && !isDeleteRecovery) {
        this.executeOpenDetail(detail, false);
      } else if (!isDeleteRecovery || this.rowService.selectedRowId() === targetRowId) {
        this.closePanelSilently(false);
      }
    } catch (err: unknown) {
      if (this.isCallbackContextValid(captured)) this.showErrorToast(err);
    }
  }

  /**
   * Finds the exact mutation target, preferring a captured delete over the open panel.
   * @returns The known target ID, or null if no target is available.
   */
  private getReconcileTarget(): string | null {
    const deletion = this.unknownDelete;
    if (deletion?.rowId && this.isCallbackContextValid(deletion)) return deletion.rowId;
    return this.editingRowId() || this.rowService.selectedRowId();
  }

  /**
   * Lists row records for a locked CREATE without adopting a candidate.
   * @param orchardId - Owning orchard ID.
   * @param zoneId - Owning zone ID.
   * @param captured - Context captured before starting the observation.
   * @returns Resolves after the read settles.
   */
  private async observeCreate(
    orchardId: string,
    zoneId: string,
    captured: CapturedRowCallbackContext,
  ): Promise<void> {
    if (this.isObservingCreate()) return;
    const context = { ...captured, dialogGen: undefined };
    this.isObservingCreate.set(true);
    this._createObservation.set(null);
    try {
      const result = await this.rowService.loadRows(orchardId, zoneId, 0, 50, context.epoch, true);
      if (this.isCallbackContextValid(context)) {
        this._createObservation.set({
          context,
          candidates: result.items ?? [],
          isTruncated: !!result.metadata?.hasNextPage,
        });
      }
    } catch (err: unknown) {
      if (this.isCallbackContextValid(context)) this.showErrorToast(err);
    } finally {
      this.isObservingCreate.set(false);
    }
  }

  /**
   * Reads detail for the row the owner selected from the observation list.
   * @param rowId - Observed row identifier.
   * @returns Resolves after the read settles.
   */
  async observeCandidate(rowId: string): Promise<void> {
    const observation = this.createObservation();
    const orchardId = observation?.context.orchardId;
    const zoneId = observation?.context.zoneId;
    if (
      !observation ||
      !orchardId ||
      !zoneId ||
      this.isObservingCreate() ||
      !observation.candidates.some((row) => row.id === rowId)
    )
      return;
    const { context } = observation;
    this.isObservingCreate.set(true);
    this._createObservation.set({ ...observation, detail: undefined });
    try {
      const detail = await this.rowService.loadRowDetail(orchardId, zoneId, rowId, {
        applySelection: false,
        expectedEpoch: context.epoch,
      });
      if (this.isCallbackContextValid(context) && detail.id === rowId && detail.zoneId === zoneId) {
        this._createObservation.set({ ...observation, detail });
      }
    } catch (err: unknown) {
      if (this.isCallbackContextValid(context)) this.showErrorToast(err);
    } finally {
      this.isObservingCreate.set(false);
    }
  }

  private showErrorToast(err: unknown): void {
    if (this.isDestroyed) {
      return;
    }
    if (err instanceof Error && err.message === 'STALE_REQUEST') {
      return;
    }
    if (err instanceof HandledHttpError) {
      return;
    }
    const formatted = formatOrchardToastError(err, this.translate, 'Error');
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
