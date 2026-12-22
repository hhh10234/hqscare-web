import { ChangeDetectionStrategy, Component, signal, viewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { describe, it, expect, beforeEach } from 'vitest';
import { provideMissingTranslationHandler, provideTranslateService } from '@ngx-translate/core';
import { AppMissingTranslationHandler } from '@core/i18n/app-missing-translation.handler';
import { RowPanelPresenter } from './row-panel.presenter';
import { PlantingRowResponse as PlantingRowDto } from '@api/models/planting-row-response';
import { ZoneResponse as ZoneDto } from '@api/models/zone-response';
import {
  CanonicalVertex,
  FarPlantPosition,
  GeometryValidationResult,
  RowConflictObservation,
  RowUnknownObservation,
} from '../workspace-transition.gate';
import type { RowPositionListItem } from '../workspace-hierarchy.model';

@Component({
  standalone: true,
  imports: [CommonModule, RowPanelPresenter],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-row-panel
      #panel
      [allZones]="allZones()"
      [selectedZoneId]="selectedZoneId()"
      [isZonesLoading]="isZonesLoading()"
      [zonesError]="zonesError()"
      [selectedRow]="selectedRow()"
      [isEditing]="isEditing()"
      [isCreateMode]="isCreateMode()"
      [isDirty]="isDirty()"
      [draftRowName]="draftRowName()"
      [canonicalVertices]="canonicalVertices()"
      [selectedVertexIndex]="selectedVertexIndex()"
      [lengthMeters]="lengthMeters()"
      [canUndo]="canUndo()"
      [canSave]="canSave()"
      [isSaving]="isSaving()"
      [isSaveLocked]="isSaveLocked()"
      [saveState]="saveState()"
      [saveError]="saveError()"
      [traceId]="traceId()"
      [unknownObservation]="unknownObservation()"
      [conflictObservation]="conflictObservation()"
      [fieldErrors]="fieldErrors()"
      [validation]="validation()"
      [hasFarPositions]="hasFarPositions()"
      [farPositions]="farPositions()"
      [isDeleting]="isDeleting()"
      [isAdmissionLocked]="isAdmissionLocked()"
      [selectedZoneHasNoRows]="selectedZoneHasNoRows()"
      [rowPositions]="rowPositions()"
      [hasActivePlantsInRow]="hasActivePlantsInRow()"
      (zoneChange)="zoneChangeEvents.push($event)"
      (retryZones)="retryZonesEmitted = true"
      (rowNameChange)="rowNameChangeEvents.push($event)"
      (startCreate)="startCreateEmitted = true"
      (startEdit)="startEditEmitted = true"
      (save)="saveEmitted = true"
      (cancelEdit)="cancelEditEmitted = true"
      (delete)="deleteEmitted = true"
      (undo)="undoEmitted = true"
      (selectVertex)="selectVertexEvents.push($event)"
      (reload)="reloadEmitted = true"
      (acceptObservedState)="acceptObservedStateEvents.push($event)"
      (discardObservedState)="discardObservedStateEmitted = true"
      (confirmConflictDraft)="confirmConflictDraftEvents.push($event)"
      (acceptConflictObservedState)="acceptConflictObservedStateEvents.push($event)"
      (finishDraw)="finishDrawEmitted = true"
      (deleteVertex)="deleteVertexEvents.push($event)"
      (configurePositions)="configurePositionsEmitted = true"
      (autoLayout)="autoLayoutEmitted = true"
      (selectPosition)="selectPositionEvents.push($event)"
      (clearAllPositions)="clearAllPositionsEmitted = true"
    />
    <div class="actions-slot" data-testid="actions-slot">
      <ng-container *ngTemplateOutlet="panel.actionsTemplate()" />
    </div>
  `,
})
class RowPanelTestHostComponent {
  public readonly allZones = signal<readonly ZoneDto[]>([]);
  public readonly selectedZoneId = signal<string | null>(null);
  public readonly isZonesLoading = signal<boolean>(false);
  public readonly zonesError = signal<string | null>(null);
  public readonly selectedRow = signal<PlantingRowDto | null>(null);
  public readonly isEditing = signal<boolean>(false);
  public readonly isCreateMode = signal<boolean>(false);
  public readonly isDirty = signal<boolean>(false);
  public readonly draftRowName = signal<string>('');
  public readonly canonicalVertices = signal<readonly CanonicalVertex[]>([]);
  public readonly selectedVertexIndex = signal<number | null>(null);
  public readonly lengthMeters = signal<number>(0);
  public readonly canUndo = signal<boolean>(false);
  public readonly canSave = signal<boolean>(false);
  public readonly isSaving = signal<boolean>(false);
  public readonly isSaveLocked = signal<boolean>(false);
  public readonly saveState = signal<string>('IDLE_PRISTINE');
  public readonly saveError = signal<string | null>(null);
  public readonly traceId = signal<string | null>(null);
  public readonly unknownObservation = signal<RowUnknownObservation | null>(null);
  public readonly conflictObservation = signal<RowConflictObservation | null>(null);
  public readonly fieldErrors = signal<Record<string, string[]>>({});
  public readonly validation = signal<GeometryValidationResult | null>(null);
  public readonly hasFarPositions = signal<boolean>(false);
  public readonly farPositions = signal<readonly FarPlantPosition[]>([]);
  public readonly isDeleting = signal<boolean>(false);
  public readonly isAdmissionLocked = signal<boolean>(false);
  public readonly selectedZoneHasNoRows = signal<boolean>(false);
  public readonly rowPositions = signal<readonly RowPositionListItem[]>([]);
  public readonly hasActivePlantsInRow = signal<boolean>(false);

  public zoneChangeEvents: (string | null)[] = [];
  public retryZonesEmitted = false;
  public rowNameChangeEvents: string[] = [];
  public startCreateEmitted = false;
  public startEditEmitted = false;
  public saveEmitted = false;
  public cancelEditEmitted = false;
  public deleteEmitted = false;
  public undoEmitted = false;
  public selectVertexEvents: (number | null)[] = [];
  public reloadEmitted = false;
  public acceptObservedStateEvents: (string | undefined)[] = [];
  public discardObservedStateEmitted = false;
  public confirmConflictDraftEvents: (string | undefined)[] = [];
  public acceptConflictObservedStateEvents: (string | undefined)[] = [];
  public finishDrawEmitted = false;
  public deleteVertexEvents: number[] = [];
  public configurePositionsEmitted = false;
  public autoLayoutEmitted = false;
  public selectPositionEvents: string[] = [];
  public clearAllPositionsEmitted = false;

  public readonly panel = viewChild.required(RowPanelPresenter);
}

describe('RowPanelPresenter', () => {
  let component: RowPanelPresenter;
  let fixture: ComponentFixture<RowPanelTestHostComponent>;
  let host: RowPanelTestHostComponent;

  const mockRow: PlantingRowDto = {
    id: 'row-1',
    zoneId: 'zone-1',
    rowName: 'North Line A',
    rowVersion: 'AAAAAAAACCC=',
    rowLineGeometry: {
      type: 'LineString',
      coordinates: [
        [106.0, 10.0],
        [106.1, 10.1],
      ],
    },
  };

  const isWritableSignal = (v: unknown): v is { set: (val: unknown) => void } =>
    typeof v === 'function' && 'set' in v && typeof Reflect.get(v, 'set') === 'function';

  const applyInput = (name: string, value: unknown): void => {
    const targetSignal: unknown = Reflect.get(host, name);
    if (!isWritableSignal(targetSignal)) {
      throw new Error(`Expected writable signal on host for "${name}"`);
    }
    targetSignal.set(value);
  };
  const setPresenterInput = applyInput;
  const hostInputProxy = {
    setInput: (name: string, value: unknown) => setPresenterInput(name, value),
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [RowPanelTestHostComponent],
      providers: [
        provideTranslateService({
          missingTranslationHandler: provideMissingTranslationHandler(AppMissingTranslationHandler),
        }),
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(RowPanelTestHostComponent);
    host = fixture.componentInstance;
    fixture.detectChanges();
    component = host.panel();
    Object.assign(fixture.componentRef, hostInputProxy);
  });

  it('should create the presenter', () => {
    expect(component).toBeTruthy();
  });

  it('should show Create Row button when no row is selected in view mode', () => {
    let createCalled = false;
    component.startCreate.subscribe(() => {
      createCalled = true;
    });

    fixture.componentRef.setInput('isEditing', false);
    fixture.componentRef.setInput('selectedRow', null);
    fixture.detectChanges();

    const createBtn = fixture.nativeElement.querySelector('[data-testid="row-start-create-btn"]');
    expect(createBtn).toBeTruthy();

    component.onStartCreate();
    expect(createCalled).toBe(true);
  });

  it('should show Edit and Delete buttons when a row is selected in view mode', () => {
    let editCalled = false;
    let deleteCalled = false;

    component.startEdit.subscribe(() => {
      editCalled = true;
    });
    component.delete.subscribe(() => {
      deleteCalled = true;
    });

    fixture.componentRef.setInput('isEditing', false);
    fixture.componentRef.setInput('selectedRow', mockRow);
    fixture.detectChanges();

    const editBtn = fixture.nativeElement.querySelector('[data-testid="row-edit-btn"]');
    const deleteBtn = fixture.nativeElement.querySelector('[data-testid="row-delete-btn"]');
    expect(editBtn).toBeTruthy();
    expect(deleteBtn).toBeTruthy();

    component.onStartEdit();
    expect(editCalled).toBe(true);

    component.onDelete();
    expect(deleteCalled).toBe(true);
  });

  it.each([true, false])(
    'emits the edited name without a code field (create: %s)',
    async (isCreateMode) => {
      const nameChange = vi.fn();
      component.rowNameChange.subscribe(nameChange);
      fixture.componentRef.setInput('isEditing', true);
      fixture.componentRef.setInput('isCreateMode', isCreateMode);
      fixture.componentRef.setInput('draftRowName', 'Block B');
      fixture.detectChanges();
      await fixture.whenStable();

      const host: HTMLElement = fixture.nativeElement;
      const nameInput = host.querySelector<HTMLInputElement>('[data-testid="row-name-input"]');
      expect(nameInput?.value).toBe('Block B');
      expect(host.querySelector('[data-testid="row-code-input"]')).toBeNull();
      expect(host.querySelector('[data-testid="row-code-readonly-input"]')).toBeNull();
      if (!nameInput) throw new Error('Expected the row name input');
      nameInput.value = 'Block C';
      nameInput.dispatchEvent(new Event('input'));
      expect(nameChange).toHaveBeenCalledExactlyOnceWith('Block C');
    },
  );

  it('should emit undo when undo button is clicked and canUndo is true', () => {
    let undoCalled = false;
    component.undo.subscribe(() => {
      undoCalled = true;
    });

    fixture.componentRef.setInput('isEditing', true);
    fixture.componentRef.setInput('canUndo', true);
    fixture.detectChanges();

    component.onUndo();
    expect(undoCalled).toBe(true);
  });

  it('should not emit undo when canUndo is false', () => {
    let undoCalled = false;
    component.undo.subscribe(() => {
      undoCalled = true;
    });

    fixture.componentRef.setInput('isEditing', true);
    fixture.componentRef.setInput('canUndo', false);
    fixture.detectChanges();

    component.onUndo();
    expect(undoCalled).toBe(false);
  });

  it('should emit save when Save button is clicked and canSave is true', () => {
    let saveCalled = false;
    component.save.subscribe(() => {
      saveCalled = true;
    });

    fixture.componentRef.setInput('isEditing', true);
    fixture.componentRef.setInput('canSave', true);
    fixture.componentRef.setInput('isSaving', false);
    fixture.componentRef.setInput('isSaveLocked', false);
    fixture.detectChanges();

    component.onSave();
    expect(saveCalled).toBe(true);
  });

  it('should display far plant positions warning when hasFarPositions is true', () => {
    fixture.componentRef.setInput('selectedRow', mockRow);
    fixture.componentRef.setInput('isEditing', false);
    fixture.componentRef.setInput('hasFarPositions', true);
    fixture.componentRef.setInput('farPositions', [
      {
        positionId: 'pos-1',
        positionCode: 1,
        distanceMeters: 2.5,
        coordinates: [106.0, 10.0],
      },
    ]);
    fixture.detectChanges();

    const warningEl = fixture.nativeElement.querySelector(
      '[data-testid="row-far-positions-warning"]',
    );
    expect(warningEl).toBeTruthy();
  });

  it('should emit reload when Reload Latest Data button is clicked in conflict state', () => {
    let reloadCalled = false;
    component.reload.subscribe(() => {
      reloadCalled = true;
    });

    fixture.componentRef.setInput('saveState', 'CONFLICT_409');
    fixture.detectChanges();

    component.onReload();
    expect(reloadCalled).toBe(true);
  });

  it('renders a generic error banner without exposing RFC 9457 diagnostics', () => {
    fixture.componentRef.setInput('saveError', 'An unexpected error occurred.');
    fixture.componentRef.setInput(
      'traceId',
      '00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01',
    );
    fixture.detectChanges();

    const banner = fixture.nativeElement.querySelector('[data-testid="row-generic-error-banner"]');
    expect(banner).toBeTruthy();
    expect(banner.textContent).toContain('An unexpected error occurred.');
    expect(banner.outerHTML).not.toContain(
      '00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01',
    );
  });

  it('should render interactive buttons for conflict recovery and emit outputs with observationId', () => {
    let confirmObsId: string | undefined = undefined;
    let acceptObsId: string | undefined = undefined;
    component.confirmConflictDraft.subscribe((id) => {
      confirmObsId = id;
    });
    component.acceptConflictObservedState.subscribe((id) => {
      acceptObsId = id;
    });

    fixture.componentRef.setInput('isEditing', true);
    fixture.componentRef.setInput('isCreateMode', false);
    fixture.componentRef.setInput('saveState', 'CONFLICT_409');
    fixture.componentRef.setInput('conflictObservation', {
      observationId: 'obs-conflict-1',
      rowId: 'row-1',
      latestDetail: { ...mockRow, rowName: 'Renamed server row', rowVersion: 'AAAAAAAACCC=' },
      isAbsent: false,
    });
    fixture.detectChanges();

    const notice = fixture.nativeElement.querySelector('[data-testid="row-conflict-notice"]');
    expect(notice).toBeTruthy();

    const detailEl = fixture.nativeElement.querySelector(
      '[data-testid="row-conflict-observed-detail"]',
    );
    expect(detailEl).toBeTruthy();
    expect(detailEl.textContent).toContain('Renamed server row');

    const confirmBtn = fixture.nativeElement.querySelector(
      '[data-testid="row-confirm-conflict-draft-btn"]',
    );
    expect(confirmBtn).toBeTruthy();
    expect(confirmBtn.disabled).toBe(false);

    const acceptBtn = fixture.nativeElement.querySelector(
      '[data-testid="row-accept-conflict-btn"]',
    );
    expect(acceptBtn).toBeTruthy();
    expect(acceptBtn.textContent).toContain('Discard My Draft & Use Server Version');

    component.onConfirmConflictDraft();
    expect(confirmObsId).toBe('obs-conflict-1');

    component.onAcceptConflictObservedState();
    expect(acceptObsId).toBe('obs-conflict-1');
  });

  it('should hide keep-draft button and display Accept Row Deletion when conflict observation isAbsent is true in view mode', () => {
    let acceptObsId: string | undefined = undefined;
    component.acceptConflictObservedState.subscribe((id) => {
      acceptObsId = id;
    });

    fixture.componentRef.setInput('isEditing', false);
    fixture.componentRef.setInput('isCreateMode', false);
    fixture.componentRef.setInput('saveState', 'CONFLICT_409');
    fixture.componentRef.setInput('conflictObservation', {
      observationId: 'obs-conflict-del',
      rowId: 'row-1',
      latestDetail: undefined,
      isAbsent: true,
    });
    fixture.detectChanges();

    expect(component.canKeepConflictDraft()).toBe(false);

    const confirmBtn = fixture.nativeElement.querySelector(
      '[data-testid="row-confirm-conflict-draft-btn"]',
    );
    expect(confirmBtn).toBeNull();

    const acceptBtn = fixture.nativeElement.querySelector(
      '[data-testid="row-accept-conflict-btn"]',
    );
    expect(acceptBtn).toBeTruthy();
    expect(acceptBtn.textContent).toContain('Accept Row Deletion');

    component.onAcceptConflictObservedState();
    expect(acceptObsId).toBe('obs-conflict-del');
  });

  it('should render candidate details, discard local draft button, and emit outputs with observationId for unknown observation', () => {
    let acceptObsId: string | undefined = undefined;
    let discardCalled = false;
    component.acceptObservedState.subscribe((id) => {
      acceptObsId = id;
    });
    component.discardObservedState.subscribe(() => {
      discardCalled = true;
    });

    fixture.componentRef.setInput('saveState', 'UNKNOWN_OUTCOME_LOCKED');
    fixture.componentRef.setInput('unknownObservation', {
      observationId: 'obs-unknown-1',
      rowId: 'row-1',
      targetRowName: 'North Line A',
      observedAtEpoch: 1,
      candidateRow: {
        id: 'row-1',
        zoneId: 'zone-1',
        rowName: 'Candidate Line',
        rowVersion: 'VER-999',
      },
      isAbsent: false,
      isTruncated: false,
    });
    fixture.detectChanges();

    const notice = fixture.nativeElement.querySelector('[data-testid="row-unknown-notice"]');
    expect(notice).toBeTruthy();

    const candidateEl = fixture.nativeElement.querySelector(
      '[data-testid="row-unknown-candidate"]',
    );
    expect(candidateEl).toBeTruthy();
    expect(candidateEl.textContent).toContain('Candidate Line');
    expect(candidateEl.textContent).toContain('VER-999');

    const discardLocalDraftBtn = fixture.nativeElement.querySelector(
      '[data-testid="row-discard-local-draft-btn"]',
    );
    expect(discardLocalDraftBtn).toBeTruthy();

    component.onAcceptObservedState();
    expect(acceptObsId).toBe('obs-unknown-1');

    component.onDiscardObservedState();
    expect(discardCalled).toBe(true);
  });

  it('should render truncated warning and disable accept button when unknown observation isTruncated is true', () => {
    fixture.componentRef.setInput('saveState', 'UNKNOWN_OUTCOME_LOCKED');
    fixture.componentRef.setInput('unknownObservation', {
      observationId: 'obs-unknown-trunc',
      rowId: 'row-1',
      candidateRow: null,
      isAbsent: false,
      isTruncated: true,
    });
    fixture.detectChanges();

    const truncatedWarning = fixture.nativeElement.querySelector(
      '[data-testid="row-unknown-truncated-warning"]',
    );
    expect(truncatedWarning).toBeTruthy();

    const acceptBtn = fixture.nativeElement.querySelector(
      '[data-testid="row-accept-observed-state-btn"]',
    );
    expect(acceptBtn).toBeTruthy();
    expect(acceptBtn.disabled).toBe(true);
  });

  it('emits the clicked candidate ID but blocks accepting a CREATE observation', () => {
    const observe = vi.fn();
    const accept = vi.fn();
    component.observeCandidate.subscribe(observe);
    component.acceptObservedState.subscribe(accept);
    fixture.componentRef.setInput('isCreateMode', true);
    fixture.componentRef.setInput('saveState', 'UNKNOWN_OUTCOME_LOCKED');
    fixture.componentRef.setInput('unknownObservation', {
      observationId: 'obs-create',
      candidates: [{ id: 'row-1', name: 'North Line A' }],
      candidateRow: null,
      isAbsent: false,
      isTruncated: false,
    });
    fixture.detectChanges();

    const host: HTMLElement = fixture.nativeElement;
    const notice = host.querySelector('[data-testid="row-unknown-notice"]');
    const choices = Array.from(notice?.querySelectorAll('button') ?? []);
    const candidate = choices.find((button) => button.textContent.trim() === 'North Line A');
    expect(candidate).toBeDefined();
    expect(observe).not.toHaveBeenCalled();
    candidate?.click();
    expect(observe).toHaveBeenCalledExactlyOnceWith('row-1');

    const acceptButton = host.querySelector<HTMLButtonElement>(
      '[data-testid="row-accept-observed-state-btn"]',
    );
    expect(acceptButton?.disabled).toBe(true);
    component.onAcceptObservedState();
    expect(accept).not.toHaveBeenCalled();
  });

  it('should render finish drawing button in create mode and emit finishDraw', () => {
    let finishCalled = false;
    component.finishDraw.subscribe(() => {
      finishCalled = true;
    });

    fixture.componentRef.setInput('isEditing', true);
    fixture.componentRef.setInput('isCreateMode', true);
    fixture.componentRef.setInput('canonicalVertices', []);
    fixture.detectChanges();

    const finishBtn = fixture.nativeElement.querySelector('[data-testid="row-finish-draw-btn"]');
    expect(finishBtn).toBeTruthy();

    component.onFinishDraw();
    expect(finishCalled).toBe(true);

    fixture.componentRef.setInput('canonicalVertices', [
      { id: 'v1', lon: 106.0, lat: 10.0 },
      { id: 'v2', lon: 106.1, lat: 10.1 },
    ]);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-testid="row-finish-draw-btn"]')).toBeNull();
  });

  it('selects indexed vertices while keeping coordinate values and inputs out of the panel', () => {
    const selected: (number | null)[] = [];
    component.selectVertex.subscribe((index) => selected.push(index));
    const host: HTMLElement = fixture.nativeElement;
    fixture.componentRef.setInput('isEditing', true);
    fixture.componentRef.setInput('isCreateMode', true);
    fixture.componentRef.setInput('canonicalVertices', [
      { id: 'v1', lon: 106.123456, lat: 10.654321 },
      { id: 'v2', lon: 106.234567, lat: 10.765432 },
    ]);
    fixture.detectChanges();
    const chip = host.querySelector<HTMLButtonElement>('[data-testid="row-select-vertex-0-btn"]');
    expect(chip?.getAttribute('aria-label')).toContain('#1');
    chip?.click();
    expect(selected).toEqual([0]);
    fixture.componentRef.setInput('selectedVertexIndex', 0);
    fixture.detectChanges();
    expect(chip?.getAttribute('aria-pressed')).toBe('true');
    expect(host.querySelector('input[type="number"]')).toBeNull();
    expect(host.innerHTML).not.toMatch(/106\.12345|10\.65432/);
    expect(host.querySelector('[data-testid="row-finish-draw-btn"]')).toBeNull();
    expect(host.querySelector('[data-testid="row-delete-vertex-btn"]')).toBeNull();
  });

  it('emits the selected index when deleting a vertex with enough positions remaining', () => {
    const deleted: number[] = [];
    component.deleteVertex.subscribe((index) => deleted.push(index));
    fixture.componentRef.setInput('isEditing', true);
    fixture.componentRef.setInput('canonicalVertices', [
      { id: 'v1', lon: 106.0, lat: 10.0 },
      { id: 'v2', lon: 106.1, lat: 10.1 },
      { id: 'v3', lon: 106.2, lat: 10.2 },
    ]);
    fixture.componentRef.setInput('selectedVertexIndex', 1);
    fixture.detectChanges();
    const host: HTMLElement = fixture.nativeElement;
    host.querySelector<HTMLButtonElement>('[data-testid="row-delete-vertex-btn"]')?.click();
    expect(deleted).toEqual([1]);
  });

  it('should reactively transition start create button disabled state and guard onStartCreate across locked -> ready -> locked', () => {
    let createCount = 0;
    component.startCreate.subscribe(() => {
      createCount++;
    });

    // 1. Initial State: locked (isAdmissionLocked = true)
    fixture.componentRef.setInput('isEditing', false);
    fixture.componentRef.setInput('selectedRow', null);
    fixture.componentRef.setInput('isSaveLocked', false);
    fixture.componentRef.setInput('isAdmissionLocked', true);
    fixture.detectChanges();

    const createBtn = fixture.nativeElement.querySelector('[data-testid="row-start-create-btn"]');
    expect(createBtn instanceof HTMLButtonElement).toBe(true);
    if (createBtn instanceof HTMLButtonElement) {
      expect(createBtn.disabled).toBe(true);
      createBtn.click();
      fixture.detectChanges();
    }

    component.onStartCreate();
    expect(createCount).toBe(0);

    // 2. Transition to Ready: (isAdmissionLocked = false)
    fixture.componentRef.setInput('isAdmissionLocked', false);
    fixture.detectChanges();

    const createBtnReady = fixture.nativeElement.querySelector(
      '[data-testid="row-start-create-btn"]',
    );
    expect(createBtnReady instanceof HTMLButtonElement).toBe(true);
    if (createBtnReady instanceof HTMLButtonElement) {
      expect(createBtnReady.disabled).toBe(false);
      createBtnReady.click();
      fixture.detectChanges();
    }
    expect(createCount).toBe(1);

    // 3. Transition Back to Locked: (isAdmissionLocked = true)
    fixture.componentRef.setInput('isAdmissionLocked', true);
    fixture.detectChanges();

    const createBtnLocked = fixture.nativeElement.querySelector(
      '[data-testid="row-start-create-btn"]',
    );
    expect(createBtnLocked instanceof HTMLButtonElement).toBe(true);
    if (createBtnLocked instanceof HTMLButtonElement) {
      expect(createBtnLocked.disabled).toBe(true);
      createBtnLocked.click();
      fixture.detectChanges();
    }
    component.onStartCreate();
    expect(createCount).toBe(1);
  });

  it('should reactively transition edit and delete buttons disabled state and guard onStartEdit / onDelete across locked -> ready -> locked', () => {
    let editCount = 0;
    let deleteCount = 0;
    component.startEdit.subscribe(() => {
      editCount++;
    });
    component.delete.subscribe(() => {
      deleteCount++;
    });

    // 1. Initial State: locked (isAdmissionLocked = true)
    fixture.componentRef.setInput('isEditing', false);
    fixture.componentRef.setInput('selectedRow', mockRow);
    fixture.componentRef.setInput('isSaveLocked', false);
    fixture.componentRef.setInput('isAdmissionLocked', true);
    fixture.detectChanges();

    const editBtn = fixture.nativeElement.querySelector('[data-testid="row-edit-btn"]');
    const deleteBtn = fixture.nativeElement.querySelector('[data-testid="row-delete-btn"]');
    expect(editBtn instanceof HTMLButtonElement).toBe(true);
    expect(deleteBtn instanceof HTMLButtonElement).toBe(true);
    if (editBtn instanceof HTMLButtonElement && deleteBtn instanceof HTMLButtonElement) {
      expect(editBtn.disabled).toBe(true);
      expect(deleteBtn.disabled).toBe(true);
      editBtn.click();
      deleteBtn.click();
      fixture.detectChanges();
    }

    component.onStartEdit();
    component.onDelete();
    expect(editCount).toBe(0);
    expect(deleteCount).toBe(0);

    // 2. Transition to Ready: (isAdmissionLocked = false)
    fixture.componentRef.setInput('isAdmissionLocked', false);
    fixture.detectChanges();

    const editBtnReady = fixture.nativeElement.querySelector('[data-testid="row-edit-btn"]');
    const deleteBtnReady = fixture.nativeElement.querySelector('[data-testid="row-delete-btn"]');
    expect(editBtnReady instanceof HTMLButtonElement).toBe(true);
    expect(deleteBtnReady instanceof HTMLButtonElement).toBe(true);
    if (editBtnReady instanceof HTMLButtonElement && deleteBtnReady instanceof HTMLButtonElement) {
      expect(editBtnReady.disabled).toBe(false);
      expect(deleteBtnReady.disabled).toBe(false);
      editBtnReady.click();
      deleteBtnReady.click();
      fixture.detectChanges();
    }
    expect(editCount).toBe(1);
    expect(deleteCount).toBe(1);

    // 3. Transition Back to Locked: (isAdmissionLocked = true)
    fixture.componentRef.setInput('isAdmissionLocked', true);
    fixture.detectChanges();

    const editBtnLocked = fixture.nativeElement.querySelector('[data-testid="row-edit-btn"]');
    const deleteBtnLocked = fixture.nativeElement.querySelector('[data-testid="row-delete-btn"]');
    expect(editBtnLocked instanceof HTMLButtonElement).toBe(true);
    expect(deleteBtnLocked instanceof HTMLButtonElement).toBe(true);
    if (
      editBtnLocked instanceof HTMLButtonElement &&
      deleteBtnLocked instanceof HTMLButtonElement
    ) {
      expect(editBtnLocked.disabled).toBe(true);
      expect(deleteBtnLocked.disabled).toBe(true);
      editBtnLocked.click();
      deleteBtnLocked.click();
      fixture.detectChanges();
    }

    component.onStartEdit();
    component.onDelete();
    expect(editCount).toBe(1);
    expect(deleteCount).toBe(1);
  });

  it('Issue #64 compact presenter sizing: should omit 49px touch-target overrides from row panel buttons across view, edit, vertex controls, and recovery states', () => {
    // 1. View mode: create button projected in actionsTemplate
    host.isEditing.set(false);
    host.selectedRow.set(null);
    host.isAdmissionLocked.set(false);
    fixture.detectChanges();

    const startCreateBtn = fixture.nativeElement.querySelector(
      '[data-testid="row-start-create-btn"]',
    );
    expect(startCreateBtn).toBeTruthy();
    expect(startCreateBtn.classList.contains('min-h-[49px]')).toBe(false);
    expect(startCreateBtn.classList.contains('min-w-[49px]')).toBe(false);

    // View mode: row selected (edit and delete buttons projected in actionsTemplate)
    host.selectedRow.set(mockRow);
    fixture.detectChanges();

    const editBtn = fixture.nativeElement.querySelector('[data-testid="row-edit-btn"]');
    const deleteBtn = fixture.nativeElement.querySelector('[data-testid="row-delete-btn"]');
    expect(editBtn).toBeTruthy();
    expect(editBtn.classList.contains('min-h-[49px]')).toBe(false);
    expect(editBtn.classList.contains('min-w-[49px]')).toBe(false);
    expect(deleteBtn).toBeTruthy();
    expect(deleteBtn.classList.contains('min-h-[49px]')).toBe(false);
    expect(deleteBtn.classList.contains('min-w-[49px]')).toBe(false);

    // 2. Edit mode: cancel, save, undo, finish draw (empty draft), then vertex chips and deletion
    host.isEditing.set(true);
    host.isCreateMode.set(true);
    host.canSave.set(true);
    host.canUndo.set(true);
    host.canonicalVertices.set([]);
    fixture.detectChanges();

    const finishDrawBtn = fixture.nativeElement.querySelector(
      '[data-testid="row-finish-draw-btn"]',
    );
    expect(finishDrawBtn).toBeTruthy();
    expect(finishDrawBtn.classList.contains('min-h-[49px]')).toBe(false);
    expect(finishDrawBtn.classList.contains('min-w-[49px]')).toBe(false);

    host.canonicalVertices.set([
      { id: 'v1', lon: 106.0, lat: 10.0 },
      { id: 'v2', lon: 106.1, lat: 10.1 },
      { id: 'v3', lon: 106.2, lat: 10.2 },
    ]);
    host.selectedVertexIndex.set(1);
    fixture.detectChanges();

    const cancelBtn = fixture.nativeElement.querySelector('[data-testid="row-cancel-btn"]');
    const saveBtn = fixture.nativeElement.querySelector('[data-testid="row-save-btn"]');
    const undoBtn = fixture.nativeElement.querySelector('[data-testid="row-undo-btn"]');
    expect(fixture.nativeElement.querySelector('[data-testid="row-finish-draw-btn"]')).toBeNull();
    const vertex0Btn = fixture.nativeElement.querySelector(
      '[data-testid="row-select-vertex-0-btn"]',
    );
    const deleteVertexBtn = fixture.nativeElement.querySelector(
      '[data-testid="row-delete-vertex-btn"]',
    );

    expect(cancelBtn).toBeTruthy();
    expect(cancelBtn.classList.contains('min-h-[49px]')).toBe(false);
    expect(cancelBtn.classList.contains('min-w-[49px]')).toBe(false);

    expect(saveBtn).toBeTruthy();
    expect(saveBtn.classList.contains('min-h-[49px]')).toBe(false);
    expect(saveBtn.classList.contains('min-w-[49px]')).toBe(false);

    expect(undoBtn).toBeTruthy();
    expect(undoBtn.classList.contains('min-h-[49px]')).toBe(false);
    expect(undoBtn.classList.contains('min-w-[49px]')).toBe(false);

    expect(vertex0Btn).toBeTruthy();
    expect(vertex0Btn.classList.contains('min-h-[49px]')).toBe(false);
    expect(vertex0Btn.classList.contains('min-w-[49px]')).toBe(false);

    expect(deleteVertexBtn).toBeTruthy();
    expect(deleteVertexBtn.classList.contains('min-h-[49px]')).toBe(false);
    expect(deleteVertexBtn.classList.contains('min-w-[49px]')).toBe(false);

    // 3. Conflict state buttons (Update context: isEditing=true, isCreateMode=false, isSaving=false)
    host.isEditing.set(true);
    host.isCreateMode.set(false);
    host.isSaving.set(false);
    host.saveState.set('CONFLICT_409');
    host.conflictObservation.set({
      observationId: 'obs-conflict-test',
      rowId: 'row-1',
      latestDetail: { ...mockRow, rowName: 'Renamed server row', rowVersion: 'AAAAAAAACCC=' },
      isAbsent: false,
    });
    fixture.detectChanges();

    expect(component.canKeepConflictDraft()).toBe(true);

    const conflictReloadBtn = fixture.nativeElement.querySelector(
      '[data-testid="row-conflict-reload-btn"]',
    );
    const confirmConflictDraftBtn = fixture.nativeElement.querySelector(
      '[data-testid="row-confirm-conflict-draft-btn"]',
    );
    const acceptConflictBtn = fixture.nativeElement.querySelector(
      '[data-testid="row-accept-conflict-btn"]',
    );

    expect(conflictReloadBtn).toBeTruthy();
    expect(conflictReloadBtn.classList.contains('min-h-[49px]')).toBe(false);
    expect(conflictReloadBtn.classList.contains('min-w-[49px]')).toBe(false);

    expect(confirmConflictDraftBtn).toBeTruthy();
    expect(confirmConflictDraftBtn.classList.contains('min-h-[49px]')).toBe(false);
    expect(confirmConflictDraftBtn.classList.contains('min-w-[49px]')).toBe(false);

    expect(acceptConflictBtn).toBeTruthy();
    expect(acceptConflictBtn.classList.contains('min-h-[49px]')).toBe(false);
    expect(acceptConflictBtn.classList.contains('min-w-[49px]')).toBe(false);

    // 4. Unknown outcome state buttons
    host.saveState.set('UNKNOWN_OUTCOME_LOCKED');
    host.unknownObservation.set({
      observationId: 'obs-unknown-test',
      rowId: 'row-1',
      candidates: [{ id: 'row-1', name: 'North Line A' }],
      candidateRow: {
        id: 'row-1',
        zoneId: 'zone-1',
        rowName: 'Candidate Line',
        rowVersion: 'VER-999',
      },
      isAbsent: false,
      isTruncated: false,
    });
    fixture.detectChanges();

    const unknownReloadBtn = fixture.nativeElement.querySelector(
      '[data-testid="row-unknown-reload-btn"]',
    );
    const acceptObservedStateBtn = fixture.nativeElement.querySelector(
      '[data-testid="row-accept-observed-state-btn"]',
    );
    const discardLocalDraftBtn = fixture.nativeElement.querySelector(
      '[data-testid="row-discard-local-draft-btn"]',
    );

    expect(unknownReloadBtn).toBeTruthy();
    expect(unknownReloadBtn.classList.contains('min-h-[49px]')).toBe(false);
    expect(unknownReloadBtn.classList.contains('min-w-[49px]')).toBe(false);

    expect(acceptObservedStateBtn).toBeTruthy();
    expect(acceptObservedStateBtn.classList.contains('min-h-[49px]')).toBe(false);
    expect(acceptObservedStateBtn.classList.contains('min-w-[49px]')).toBe(false);

    expect(discardLocalDraftBtn).toBeTruthy();
    expect(discardLocalDraftBtn.classList.contains('min-h-[49px]')).toBe(false);
    expect(discardLocalDraftBtn.classList.contains('min-w-[49px]')).toBe(false);
  });

  it('should render Zone p-select inside RowPanelPresenter for empty and create row states and emit zoneChange', () => {
    const zones: ZoneDto[] = [
      { id: 'zone-1', zoneName: 'Zone Alpha', rowVersion: 'V1' },
      { id: 'zone-2', zoneName: 'Zone Beta', rowVersion: 'V2' },
    ];
    host.allZones.set(zones);
    host.selectedZoneId.set('zone-1');
    host.selectedRow.set(null);
    host.isEditing.set(false);
    fixture.detectChanges();

    expect(
      fixture.nativeElement.querySelector('[data-testid="row-panel-zone-select"]'),
    ).toBeTruthy();
    expect(fixture.nativeElement.querySelector('label[for="row-panel-zone-select"]')).toBeNull();
    expect(
      fixture.nativeElement
        .querySelector('[data-testid="row-panel-zone-select"] [role="combobox"]')
        ?.getAttribute('aria-labelledby'),
    ).toBe('row-panel-zone-select-label');

    component.onZoneChange('zone-2');
    expect(host.zoneChangeEvents).toEqual(['zone-2']);

    host.isEditing.set(true);
    host.isCreateMode.set(true);
    fixture.detectChanges();
    expect(
      fixture.nativeElement.querySelector('[data-testid="row-panel-zone-select"]'),
    ).toBeTruthy();
    expect(fixture.nativeElement.querySelector('label[for="row-panel-zone-select"]')).toBeNull();
    expect(
      fixture.nativeElement
        .querySelector('[data-testid="row-panel-zone-select"] [role="combobox"]')
        ?.getAttribute('aria-labelledby'),
    ).toBe('row-panel-zone-select-label');

    host.isCreateMode.set(false);
    host.selectedRow.set(mockRow);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-testid="row-panel-zone-select"]')).toBeNull();
  });

  it('Issue #64 r7: omits repeated .text-base.font-semibold header and renders boundary-style Status + p-tag across create, edit, and selected-row view modes', () => {
    // 1. Empty view mode (no selected row, not editing): no status tag or repeated header
    host.isEditing.set(false);
    host.isCreateMode.set(false);
    host.selectedRow.set(null);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.text-base.font-semibold')).toBeNull();
    expect(fixture.nativeElement.querySelector('app-row-panel p-tag')).toBeNull();

    // 2. Create mode: Status + Creating (info) without repeated header
    host.isEditing.set(true);
    host.isCreateMode.set(true);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.text-base.font-semibold')).toBeNull();
    expect(fixture.nativeElement.querySelector('app-row-panel')?.textContent).toContain('Status');
    const creatingTag = fixture.nativeElement.querySelector('app-row-panel p-tag');
    expect(creatingTag).toBeTruthy();
    expect(creatingTag?.textContent?.trim()).toBe('Creating');
    expect(creatingTag?.classList.contains('p-tag-info')).toBe(true);

    // 3. Edit mode: Status + Editing (info) without repeated header
    host.isCreateMode.set(false);
    host.selectedRow.set(mockRow);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.text-base.font-semibold')).toBeNull();
    expect(fixture.nativeElement.querySelector('app-row-panel')?.textContent).toContain('Status');
    const editingTag = fixture.nativeElement.querySelector('app-row-panel p-tag');
    expect(editingTag).toBeTruthy();
    expect(editingTag?.textContent?.trim()).toBe('Editing');
    expect(editingTag?.classList.contains('p-tag-info')).toBe(true);

    // 4. Selected row view mode: Status + Configured (success) without repeated header
    host.isEditing.set(false);
    host.selectedRow.set(mockRow);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.text-base.font-semibold')).toBeNull();
    expect(fixture.nativeElement.querySelector('app-row-panel')?.textContent).toContain('Status');
    const configuredTag = fixture.nativeElement.querySelector('app-row-panel p-tag');
    expect(configuredTag).toBeTruthy();
    expect(configuredTag?.textContent?.trim()).toBe('Configured');
    expect(configuredTag?.classList.contains('p-tag-success')).toBe(true);
  });

  it('shows parent zone name, renders Configure Positions CTA in view mode, and leaves Register Plants to position details', () => {
    host.isEditing.set(false);
    host.allZones.set([
      {
        id: 'zone-1',
        orchardId: 'orchard-1',
        zoneName: 'Zone Alpha',
        rowVersion: 'rv-z1',
      },
    ]);
    host.selectedRow.set(mockRow);
    host.rowPositions.set([{ id: 'pos-1', positionCode: 1, hasPlant: false }]);
    fixture.detectChanges();

    const zoneNameEl = fixture.nativeElement.querySelector('[data-testid="row-detail-zone-name"]');
    expect(zoneNameEl?.textContent?.trim()).toBe('Zone Alpha');
    expect(
      fixture.nativeElement.querySelector('[data-testid="row-manage-positions-btn"]'),
    ).toBeNull();
    expect(
      fixture.nativeElement.querySelector('[data-testid="row-register-plants-btn"]'),
    ).toBeNull();

    const configureBtn = fixture.nativeElement.querySelector(
      '[data-testid="row-configure-positions-btn"]',
    );
    expect(configureBtn instanceof HTMLButtonElement).toBe(true);
    if (!(configureBtn instanceof HTMLButtonElement)) {
      return;
    }

    expect(configureBtn.disabled).toBe(false);
    configureBtn.click();
    expect(host.configurePositionsEmitted).toBe(true);

    host.isEditing.set(true);
    fixture.detectChanges();
    expect(
      fixture.nativeElement.querySelector('[data-testid="row-configure-positions-btn"]'),
    ).toBeNull();
  });

  it('retains full labels without collapsing to p-button-icon-only while saving or deleting', () => {
    host.isEditing.set(true);
    host.canSave.set(true);
    host.isSaving.set(true);
    fixture.detectChanges();

    const saveBtn = fixture.nativeElement.querySelector('[data-testid="row-save-btn"]');
    expect(saveBtn instanceof HTMLButtonElement).toBe(true);
    expect(saveBtn?.classList.contains('p-button-loading')).toBe(true);
    expect(saveBtn?.classList.contains('p-button-icon-only')).toBe(false);
    expect(saveBtn?.querySelector('.p-button-label')?.textContent?.trim()).toBe('Save Row');

    host.isSaving.set(false);
    host.isEditing.set(false);
    host.selectedRow.set(mockRow);
    host.isDeleting.set(true);
    fixture.detectChanges();

    const deleteBtn = fixture.nativeElement.querySelector('[data-testid="row-delete-btn"]');
    expect(deleteBtn instanceof HTMLButtonElement).toBe(true);
    expect(deleteBtn?.classList.contains('p-button-loading')).toBe(true);
    expect(deleteBtn?.classList.contains('p-button-icon-only')).toBe(false);
    expect(deleteBtn?.querySelector('.p-button-label')?.textContent?.trim()).toBe('Delete Row');
  });

  it('r14: updates row-status-tag in real time across editing, dirty, invalid geometry, saving, deleting, conflict, unknown outcome, and far positions', () => {
    const readTag = () => {
      const tag = fixture.nativeElement.querySelector('[data-testid="row-status-tag"]');
      return {
        text: tag?.textContent?.trim(),
        classes: tag?.classList,
      };
    };

    host.isEditing.set(false);
    host.selectedRow.set(mockRow);
    host.hasFarPositions.set(false);
    host.isDirty.set(false);
    fixture.detectChanges();
    expect(readTag().text).toBe('Configured');
    expect(readTag().classes?.contains('p-tag-success')).toBe(true);

    host.hasFarPositions.set(true);
    fixture.detectChanges();
    expect(readTag().text).toBe('Geometry warnings');
    expect(readTag().classes?.contains('p-tag-warn')).toBe(true);

    host.hasFarPositions.set(false);
    host.isEditing.set(true);
    host.isCreateMode.set(false);
    fixture.detectChanges();
    expect(readTag().text).toBe('Editing');
    expect(readTag().classes?.contains('p-tag-info')).toBe(true);

    host.isDirty.set(true);
    fixture.detectChanges();
    expect(readTag().text).toBe('Unsaved changes');
    expect(readTag().classes?.contains('p-tag-warn')).toBe(true);

    host.validation.set({
      isValid: false,
      errors: ['Line must have at least 2 distinct points'],
      warnings: [],
    });
    fixture.detectChanges();
    expect(readTag().text).toBe('Invalid geometry');
    expect(readTag().classes?.contains('p-tag-danger')).toBe(true);

    host.validation.set(null);
    host.isSaving.set(true);
    fixture.detectChanges();
    expect(readTag().text).toBe('Saving...');
    expect(readTag().classes?.contains('p-tag-info')).toBe(true);

    host.isSaving.set(false);
    host.saveState.set('CONFLICT_409');
    fixture.detectChanges();
    expect(readTag().text).toBe('Data Version Conflict');

    host.saveState.set('UNKNOWN_OUTCOME_LOCKED');
    fixture.detectChanges();
    expect(readTag().text).toBe('Server Connection Lost');

    host.saveState.set('IDLE_PRISTINE');
    host.isEditing.set(false);
    host.isDirty.set(false);
    host.isDeleting.set(true);
    fixture.detectChanges();
    expect(readTag().text).toBe('Deleting...');
    expect(readTag().classes?.contains('p-tag-danger')).toBe(true);
  });

  it('displays Auto Layout button only when selected zone is empty in view mode and emits autoLayout', () => {
    host.isEditing.set(false);
    host.selectedRow.set(null);
    host.selectedZoneId.set('zone-1');
    host.selectedZoneHasNoRows.set(false);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[data-testid="row-auto-layout-btn"]')).toBeNull();

    host.selectedZoneHasNoRows.set(true);
    fixture.detectChanges();

    const btn = fixture.nativeElement.querySelector('[data-testid="row-auto-layout-btn"]');
    expect(btn instanceof HTMLButtonElement).toBe(true);
    if (btn instanceof HTMLButtonElement) {
      btn.click();
      expect(host.autoLayoutEmitted).toBe(true);
    }
  });

  it('renders plant positions drill-down list on selected row, emits selectPosition, and guards Clear All Positions against active plants', () => {
    host.isEditing.set(false);
    host.selectedRow.set(mockRow);
    host.rowPositions.set([
      { id: 'pos-1', positionCode: 1, hasPlant: true, varietyName: 'Cam Sành' },
      { id: 'pos-2', positionCode: 2, hasPlant: false },
    ]);
    host.hasActivePlantsInRow.set(true);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.text-base.font-semibold')).toBeNull();
    const listItems = fixture.nativeElement.querySelectorAll(
      '[data-testid="row-positions-list"] > li',
    );
    expect(listItems.length).toBe(2);

    const clearBtn = fixture.nativeElement.querySelector('[data-testid="row-clear-positions-btn"]');
    expect(clearBtn instanceof HTMLButtonElement).toBe(true);
    if (clearBtn instanceof HTMLButtonElement) {
      expect(clearBtn.disabled).toBe(true);
      clearBtn.click();
    }
    expect(host.clearAllPositionsEmitted).toBe(false);

    const posItemBtn = fixture.nativeElement.querySelector(
      '[data-testid="row-position-item-pos-1"]',
    );
    expect(posItemBtn instanceof HTMLButtonElement).toBe(true);
    if (posItemBtn instanceof HTMLButtonElement) {
      expect(posItemBtn.textContent).toContain('#1');
      expect(posItemBtn.textContent).toContain('Cam Sành');
      posItemBtn.click();
    }
    expect(host.selectPositionEvents).toEqual(['pos-1']);

    host.hasActivePlantsInRow.set(false);
    fixture.detectChanges();
    if (clearBtn instanceof HTMLButtonElement) {
      expect(clearBtn.disabled).toBe(false);
      clearBtn.click();
    }
    expect(host.clearAllPositionsEmitted).toBe(true);
  });
});
