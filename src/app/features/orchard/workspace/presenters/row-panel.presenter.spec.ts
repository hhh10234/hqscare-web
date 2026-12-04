import { ComponentFixture, TestBed } from '@angular/core/testing';
import { describe, it, expect, beforeEach } from 'vitest';
import { provideMissingTranslationHandler, provideTranslateService } from '@ngx-translate/core';
import { AppMissingTranslationHandler } from '@core/i18n/app-missing-translation.handler';
import { RowPanelPresenter } from './row-panel.presenter';
import { PlantingRowDto } from '@api/models/planting-row-dto';

describe('RowPanelPresenter', () => {
  let component: RowPanelPresenter;
  let fixture: ComponentFixture<RowPanelPresenter>;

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

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [RowPanelPresenter],
      providers: [
        provideTranslateService({
          missingTranslationHandler: provideMissingTranslationHandler(AppMissingTranslationHandler),
        }),
      ],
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
    expect(host.querySelector('[data-testid="row-finish-draw-btn"]')).toBeTruthy();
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

  it('AC-W07 touch target regression: should apply min-h-[49px] min-w-[49px] to all presenter interactive buttons across view, edit, vertex controls, and recovery states', () => {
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

    // 2. Edit mode: cancel, save, undo, finish draw, vertex chips and deletion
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
    const vertex0Btn = fixture.nativeElement.querySelector(
      '[data-testid="row-select-vertex-0-btn"]',
    );
    const deleteVertexBtn = fixture.nativeElement.querySelector(
      '[data-testid="row-delete-vertex-btn"]',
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

    expect(vertex0Btn).toBeTruthy();
    expect(vertex0Btn.classList.contains('min-h-[49px]')).toBe(true);
    expect(vertex0Btn.classList.contains('min-w-[49px]')).toBe(true);

    expect(deleteVertexBtn).toBeTruthy();
    expect(deleteVertexBtn.classList.contains('min-h-[49px]')).toBe(true);
    expect(deleteVertexBtn.classList.contains('min-w-[49px]')).toBe(true);

    // 3. Conflict state buttons (Update context: isEditing=true, isCreateMode=false, isSaving=false)
    fixture.componentRef.setInput('isEditing', true);
    fixture.componentRef.setInput('isCreateMode', false);
    fixture.componentRef.setInput('isSaving', false);
    fixture.componentRef.setInput('saveState', 'CONFLICT_409');
    fixture.componentRef.setInput('conflictObservation', {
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
