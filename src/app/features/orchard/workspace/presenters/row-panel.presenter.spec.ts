import { ComponentFixture, TestBed } from '@angular/core/testing';
import { describe, it, expect, beforeEach } from 'vitest';
import { provideTranslateService } from '@ngx-translate/core';
import { RowPanelPresenter } from './row-panel.presenter';
import { PlantingRowDto } from '@api/models/planting-row-dto';

describe('RowPanelPresenter', () => {
  let component: RowPanelPresenter;
  let fixture: ComponentFixture<RowPanelPresenter>;

  const mockRow: PlantingRowDto = {
    id: 'row-1',
    zoneId: 'zone-1',
    rowCode: 'ROW-01',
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

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [RowPanelPresenter],
      providers: [provideTranslateService()],
    }).compileComponents();

    fixture = TestBed.createComponent(RowPanelPresenter);
    component = fixture.componentInstance;
    fixture.detectChanges();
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

  it('should show editable code in create mode and emit rowCodeChange and rowNameChange', () => {
    let changedCode = '';
    let changedName = '';

    component.rowCodeChange.subscribe((code) => {
      changedCode = code;
    });
    component.rowNameChange.subscribe((name) => {
      changedName = name;
    });

    fixture.componentRef.setInput('isEditing', true);
    fixture.componentRef.setInput('isCreateMode', true);
    fixture.componentRef.setInput('draftRowCode', 'ROW-02');
    fixture.componentRef.setInput('draftRowName', 'Block B');
    fixture.detectChanges();

    const codeInput = fixture.nativeElement.querySelector('[data-testid="row-code-input"]');
    expect(codeInput).toBeTruthy();

    component.onCodeChange('ROW-03');
    expect(changedCode).toBe('ROW-03');

    component.onNameChange('Block C');
    expect(changedName).toBe('Block C');
  });

  it('should show read-only code in edit mode', () => {
    fixture.componentRef.setInput('isEditing', true);
    fixture.componentRef.setInput('isCreateMode', false);
    fixture.componentRef.setInput('selectedRow', mockRow);
    fixture.detectChanges();

    const readonlyInput = fixture.nativeElement.querySelector(
      '[data-testid="row-code-readonly-input"]',
    );
    expect(readonlyInput).toBeTruthy();
    expect(readonlyInput.value).toBe('ROW-01');
  });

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

  it('should display generic unmapped error banner with RFC 9457 trace ID', () => {
    fixture.componentRef.setInput('saveError', 'An unexpected error occurred.');
    fixture.componentRef.setInput(
      'traceId',
      '00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01',
    );
    fixture.detectChanges();

    const banner = fixture.nativeElement.querySelector('[data-testid="row-generic-error-banner"]');
    expect(banner).toBeTruthy();
    expect(banner.textContent).toContain('00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01');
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
      latestDetail: { ...mockRow, rowCode: 'ROW-01-SRV', rowVersion: 'AAAAAAAACCC=' },
      isAbsent: false,
    });
    fixture.detectChanges();

    const notice = fixture.nativeElement.querySelector('[data-testid="row-conflict-notice"]');
    expect(notice).toBeTruthy();

    const detailEl = fixture.nativeElement.querySelector(
      '[data-testid="row-conflict-observed-detail"]',
    );
    expect(detailEl).toBeTruthy();
    expect(detailEl.textContent).toContain('ROW-01-SRV');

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
      targetRowCode: 'ROW-01',
      targetRowName: 'North Line A',
      observedAtEpoch: 1,
      candidateRow: {
        id: 'row-1',
        zoneId: 'zone-1',
        rowCode: 'ROW-01-CANDIDATE',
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
    expect(candidateEl.textContent).toContain('ROW-01-CANDIDATE');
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
      targetRowCode: 'ROW-01',
      targetRowName: 'North Line A',
      observedAtEpoch: 1,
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

  it('should render finish drawing button in create mode and emit finishDraw', () => {
    let finishCalled = false;
    component.finishDraw.subscribe(() => {
      finishCalled = true;
    });

    fixture.componentRef.setInput('isEditing', true);
    fixture.componentRef.setInput('isCreateMode', true);
    fixture.componentRef.setInput('canonicalVertices', [
      { id: 'v1', lon: 106.0, lat: 10.0 },
      { id: 'v2', lon: 106.1, lat: 10.1 },
    ]);
    fixture.detectChanges();

    const finishBtn = fixture.nativeElement.querySelector('[data-testid="row-finish-draw-btn"]');
    expect(finishBtn).toBeTruthy();

    component.onFinishDraw();
    expect(finishCalled).toBe(true);
  });

  it('should render vertex selector chips, select vertices, and synchronize manual coordinates', () => {
    let selectedIdx: number | null = -1;
    component.selectVertex.subscribe((idx) => {
      selectedIdx = idx;
    });

    fixture.componentRef.setInput('isEditing', true);
    fixture.componentRef.setInput('canonicalVertices', [
      { id: 'v1', lon: 106.0, lat: 10.0 },
      { id: 'v2', lon: 106.1, lat: 10.1 },
    ]);
    fixture.componentRef.setInput('selectedVertexIndex', null);
    fixture.detectChanges();

    const chipsBar = fixture.nativeElement.querySelector('[data-testid="row-vertex-chips"]');
    expect(chipsBar).toBeTruthy();

    // Select vertex #1 (index 0)
    component.onSelectVertex(0);
    expect(selectedIdx).toBe(0);
    expect(component.manualLon()).toBe(106.0);
    expect(component.manualLat()).toBe(10.0);

    // Select new vertex (null)
    component.onSelectVertex(null);
    expect(selectedIdx).toBeNull();
    expect(component.manualLon()).toBeNull();
    expect(component.manualLat()).toBeNull();
  });

  it('should allow manual coordinate entry and vertex deletion', () => {
    let appliedCoord: { index: number; coordinate: [number, number] } | null = null;
    let deletedIndex: number | null = null;

    component.applyManualCoordinate.subscribe((evt) => {
      appliedCoord = evt;
    });
    component.deleteManualVertex.subscribe((idx) => {
      deletedIndex = idx;
    });

    fixture.componentRef.setInput('isEditing', true);
    fixture.componentRef.setInput('canonicalVertices', [
      { id: 'v1', lon: 106.0, lat: 10.0 },
      { id: 'v2', lon: 106.1, lat: 10.1 },
      { id: 'v3', lon: 106.2, lat: 10.2 },
    ]);
    fixture.componentRef.setInput('selectedVertexIndex', 1);
    fixture.detectChanges();

    component.manualLon.set(106.15);
    component.manualLat.set(10.15);
    component.onApplyManualCoordinate();

    expect(appliedCoord).toEqual({
      index: 1,
      coordinate: [106.15, 10.15],
    });

    component.onDeleteSelectedVertex();
    expect(deletedIndex).toBe(1);
  });

  it('should preserve manual coordinate buffer when sibling vertices in canonicalVertices change', () => {
    fixture.componentRef.setInput('isEditing', true);
    fixture.componentRef.setInput('canonicalVertices', [
      { id: 'v1', lon: 106.0, lat: 10.0 },
      { id: 'v2', lon: 106.1, lat: 10.1 },
    ]);
    fixture.componentRef.setInput('selectedVertexIndex', 0);
    fixture.detectChanges();

    // Initial load into buffer from selected vertex 0
    expect(component.manualLon()).toBe(106.0);
    expect(component.manualLat()).toBe(10.0);

    // User types new coordinate into the manual inputs for vertex 0
    component.manualLon.set(107.0);
    component.manualLat.set(11.0);
    expect(component.manualLon()).toBe(107.0);
    expect(component.manualLat()).toBe(11.0);

    // Sibling vertex (index 1) changes coordinates, emitting a new canonicalVertices array
    fixture.componentRef.setInput('canonicalVertices', [
      { id: 'v1', lon: 106.0, lat: 10.0 },
      { id: 'v2', lon: 106.5, lat: 10.5 },
    ]);
    fixture.detectChanges();

    // User input in buffer must NOT be wiped
    expect(component.manualLon()).toBe(107.0);
    expect(component.manualLat()).toBe(11.0);

    // When vertex 0 itself changes in canonicalVertices (e.g., from map drag or external sync)
    fixture.componentRef.setInput('canonicalVertices', [
      { id: 'v1', lon: 106.2, lat: 10.2 },
      { id: 'v2', lon: 106.5, lat: 10.5 },
    ]);
    fixture.detectChanges();

    // Buffer updates to the new canonical coordinate of vertex 0
    expect(component.manualLon()).toBe(106.2);
    expect(component.manualLat()).toBe(10.2);

    // When switching selection to vertex 1
    component.onSelectVertex(1);
    expect(component.manualLon()).toBe(106.5);
    expect(component.manualLat()).toBe(10.5);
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

  it('AC-W07 touch target regression: should apply min-h-[49px] min-w-[49px] to all presenter interactive buttons across view, edit, manual coords, and recovery states', () => {
    // 1. View mode: create button
    fixture.componentRef.setInput('isEditing', false);
    fixture.componentRef.setInput('selectedRow', null);
    fixture.componentRef.setInput('isAdmissionLocked', false);
    fixture.detectChanges();

    const startCreateBtn = fixture.nativeElement.querySelector(
      '[data-testid="row-start-create-btn"]',
    );
    expect(startCreateBtn).toBeTruthy();
    expect(startCreateBtn.classList.contains('min-h-[49px]')).toBe(true);
    expect(startCreateBtn.classList.contains('min-w-[49px]')).toBe(true);

    // View mode: row selected (edit and delete buttons)
    fixture.componentRef.setInput('selectedRow', mockRow);
    fixture.detectChanges();

    const editBtn = fixture.nativeElement.querySelector('[data-testid="row-edit-btn"]');
    const deleteBtn = fixture.nativeElement.querySelector('[data-testid="row-delete-btn"]');
    expect(editBtn).toBeTruthy();
    expect(editBtn.classList.contains('min-h-[49px]')).toBe(true);
    expect(editBtn.classList.contains('min-w-[49px]')).toBe(true);
    expect(deleteBtn).toBeTruthy();
    expect(deleteBtn.classList.contains('min-h-[49px]')).toBe(true);
    expect(deleteBtn.classList.contains('min-w-[49px]')).toBe(true);

    // 2. Edit mode: cancel, save, undo, finish draw, vertex chips, manual coordinate buttons
    fixture.componentRef.setInput('isEditing', true);
    fixture.componentRef.setInput('isCreateMode', true);
    fixture.componentRef.setInput('canSave', true);
    fixture.componentRef.setInput('canUndo', true);
    fixture.componentRef.setInput('canonicalVertices', [
      { id: 'v1', lon: 106.0, lat: 10.0 },
      { id: 'v2', lon: 106.1, lat: 10.1 },
      { id: 'v3', lon: 106.2, lat: 10.2 },
    ]);
    fixture.componentRef.setInput('selectedVertexIndex', 1);
    fixture.detectChanges();

    const cancelBtn = fixture.nativeElement.querySelector('[data-testid="row-cancel-btn"]');
    const saveBtn = fixture.nativeElement.querySelector('[data-testid="row-save-btn"]');
    const undoBtn = fixture.nativeElement.querySelector('[data-testid="row-undo-btn"]');
    const finishDrawBtn = fixture.nativeElement.querySelector(
      '[data-testid="row-finish-draw-btn"]',
    );
    const newVertexBtn = fixture.nativeElement.querySelector(
      '[data-testid="row-select-vertex-new-btn"]',
    );
    const vertex0Btn = fixture.nativeElement.querySelector(
      '[data-testid="row-select-vertex-0-btn"]',
    );
    const deleteVertexBtn = fixture.nativeElement.querySelector(
      '[data-testid="row-delete-vertex-btn"]',
    );
    const applyCoordBtn = fixture.nativeElement.querySelector(
      '[data-testid="row-apply-coordinate-btn"]',
    );

    expect(cancelBtn).toBeTruthy();
    expect(cancelBtn.classList.contains('min-h-[49px]')).toBe(true);
    expect(cancelBtn.classList.contains('min-w-[49px]')).toBe(true);

    expect(saveBtn).toBeTruthy();
    expect(saveBtn.classList.contains('min-h-[49px]')).toBe(true);
    expect(saveBtn.classList.contains('min-w-[49px]')).toBe(true);

    expect(undoBtn).toBeTruthy();
    expect(undoBtn.classList.contains('min-h-[49px]')).toBe(true);
    expect(undoBtn.classList.contains('min-w-[49px]')).toBe(true);

    expect(finishDrawBtn).toBeTruthy();
    expect(finishDrawBtn.classList.contains('min-h-[49px]')).toBe(true);
    expect(finishDrawBtn.classList.contains('min-w-[49px]')).toBe(true);

    expect(newVertexBtn).toBeTruthy();
    expect(newVertexBtn.classList.contains('min-h-[49px]')).toBe(true);
    expect(newVertexBtn.classList.contains('min-w-[49px]')).toBe(true);

    expect(vertex0Btn).toBeTruthy();
    expect(vertex0Btn.classList.contains('min-h-[49px]')).toBe(true);
    expect(vertex0Btn.classList.contains('min-w-[49px]')).toBe(true);

    expect(deleteVertexBtn).toBeTruthy();
    expect(deleteVertexBtn.classList.contains('min-h-[49px]')).toBe(true);
    expect(deleteVertexBtn.classList.contains('min-w-[49px]')).toBe(true);

    expect(applyCoordBtn).toBeTruthy();
    expect(applyCoordBtn.classList.contains('min-h-[49px]')).toBe(true);
    expect(applyCoordBtn.classList.contains('min-w-[49px]')).toBe(true);

    // 3. Conflict state buttons (Update context: isEditing=true, isCreateMode=false, isSaving=false)
    fixture.componentRef.setInput('isEditing', true);
    fixture.componentRef.setInput('isCreateMode', false);
    fixture.componentRef.setInput('isSaving', false);
    fixture.componentRef.setInput('saveState', 'CONFLICT_409');
    fixture.componentRef.setInput('conflictObservation', {
      observationId: 'obs-conflict-test',
      rowId: 'row-1',
      latestDetail: { ...mockRow, rowCode: 'ROW-01-SRV', rowVersion: 'AAAAAAAACCC=' },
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
    expect(conflictReloadBtn.classList.contains('min-h-[49px]')).toBe(true);
    expect(conflictReloadBtn.classList.contains('min-w-[49px]')).toBe(true);

    expect(confirmConflictDraftBtn).toBeTruthy();
    expect(confirmConflictDraftBtn.classList.contains('min-h-[49px]')).toBe(true);
    expect(confirmConflictDraftBtn.classList.contains('min-w-[49px]')).toBe(true);

    expect(acceptConflictBtn).toBeTruthy();
    expect(acceptConflictBtn.classList.contains('min-h-[49px]')).toBe(true);
    expect(acceptConflictBtn.classList.contains('min-w-[49px]')).toBe(true);

    // 4. Unknown outcome state buttons
    fixture.componentRef.setInput('saveState', 'UNKNOWN_OUTCOME_LOCKED');
    fixture.componentRef.setInput('unknownObservation', {
      observationId: 'obs-unknown-test',
      rowId: 'row-1',
      targetRowCode: 'ROW-01',
      targetRowName: 'North Line A',
      observedAtEpoch: 1,
      candidateRow: {
        id: 'row-1',
        zoneId: 'zone-1',
        rowCode: 'ROW-01-CANDIDATE',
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
    expect(unknownReloadBtn.classList.contains('min-h-[49px]')).toBe(true);
    expect(unknownReloadBtn.classList.contains('min-w-[49px]')).toBe(true);

    expect(acceptObservedStateBtn).toBeTruthy();
    expect(acceptObservedStateBtn.classList.contains('min-h-[49px]')).toBe(true);
    expect(acceptObservedStateBtn.classList.contains('min-w-[49px]')).toBe(true);

    expect(discardLocalDraftBtn).toBeTruthy();
    expect(discardLocalDraftBtn.classList.contains('min-h-[49px]')).toBe(true);
    expect(discardLocalDraftBtn.classList.contains('min-w-[49px]')).toBe(true);
  });
});
