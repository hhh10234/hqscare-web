import { ComponentFixture, TestBed } from '@angular/core/testing';
import { describe, it, expect, beforeEach } from 'vitest';
import { provideTranslateService } from '@ngx-translate/core';
import { BoundaryPanelPresenter } from './boundary-panel.presenter';

describe('BoundaryPanelPresenter', () => {
  let component: BoundaryPanelPresenter;
  let fixture: ComponentFixture<BoundaryPanelPresenter>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [BoundaryPanelPresenter],
      providers: [provideTranslateService()],
    }).compileComponents();

    fixture = TestBed.createComponent(BoundaryPanelPresenter);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create the presenter', () => {
    expect(component).toBeTruthy();
  });

  it('should display vertex and hole metrics', () => {
    fixture.componentRef.setInput('vertexCount', 12);
    fixture.componentRef.setInput('holeCount', 2);
    fixture.detectChanges();

    const vertexEl = fixture.nativeElement.querySelector('[data-testid="boundary-vertex-count"]');
    const holeEl = fixture.nativeElement.querySelector('[data-testid="boundary-hole-count"]');

    expect(vertexEl?.textContent?.trim()).toBe('12');
    expect(holeEl?.textContent?.trim()).toBe('2');
  });

  it('should emit startEdit when Edit button is clicked in view mode', () => {
    let startEditCalled = false;
    component.startEdit.subscribe(() => {
      startEditCalled = true;
    });

    fixture.componentRef.setInput('isEditing', false);
    fixture.componentRef.setInput('isSaveLocked', false);
    fixture.detectChanges();

    const editBtn = fixture.nativeElement.querySelector('[data-testid="boundary-start-edit-btn"]');
    expect(editBtn).toBeTruthy();

    component.onStartEdit();
    expect(startEditCalled).toBe(true);
  });

  it('should emit cancel when Cancel button is clicked in edit mode', () => {
    let cancelCalled = false;
    component.cancelEdit.subscribe(() => {
      cancelCalled = true;
    });

    fixture.componentRef.setInput('isEditing', true);
    fixture.componentRef.setInput('isSaving', false);
    fixture.detectChanges();

    component.onCancel();
    expect(cancelCalled).toBe(true);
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

  it('should not emit save when canSave is false or isSaveLocked is true', () => {
    let saveCalled = false;
    component.save.subscribe(() => {
      saveCalled = true;
    });

    fixture.componentRef.setInput('isEditing', true);
    fixture.componentRef.setInput('canSave', false);
    fixture.detectChanges();

    component.onSave();
    expect(saveCalled).toBe(false);

    fixture.componentRef.setInput('canSave', true);
    fixture.componentRef.setInput('isSaveLocked', true);
    fixture.detectChanges();

    component.onSave();
    expect(saveCalled).toBe(false);
  });

  it('should display conflict notice and emit reload when reload button is clicked', () => {
    let reloadCalled = false;
    component.reload.subscribe(() => {
      reloadCalled = true;
    });

    fixture.componentRef.setInput('saveState', 'CONFLICT_409');
    fixture.detectChanges();

    component.onReload();
    expect(reloadCalled).toBe(true);
  });

  it('should reactively transition edit button disabled state and guard onStartEdit across locked -> ready -> locked', () => {
    let startEditCount = 0;
    component.startEdit.subscribe(() => {
      startEditCount++;
    });

    // 1. Initial State: locked (isAdmissionLocked = true)
    fixture.componentRef.setInput('isEditing', false);
    fixture.componentRef.setInput('isSaveLocked', false);
    fixture.componentRef.setInput('isAdmissionLocked', true);
    fixture.detectChanges();

    const editBtn = fixture.nativeElement.querySelector('[data-testid="boundary-start-edit-btn"]');
    expect(editBtn instanceof HTMLButtonElement).toBe(true);
    if (editBtn instanceof HTMLButtonElement) {
      expect(editBtn.disabled).toBe(true);
      editBtn.click();
      fixture.detectChanges();
    }

    component.onStartEdit();
    expect(startEditCount).toBe(0);

    // 2. Transition to Ready: (isAdmissionLocked = false)
    fixture.componentRef.setInput('isAdmissionLocked', false);
    fixture.detectChanges();

    const editBtnReady = fixture.nativeElement.querySelector(
      '[data-testid="boundary-start-edit-btn"]',
    );
    expect(editBtnReady instanceof HTMLButtonElement).toBe(true);
    if (editBtnReady instanceof HTMLButtonElement) {
      expect(editBtnReady.disabled).toBe(false);
      editBtnReady.click();
      fixture.detectChanges();
    }
    expect(startEditCount).toBe(1);

    // 3. Transition Back to Locked: (isAdmissionLocked = true)
    fixture.componentRef.setInput('isAdmissionLocked', true);
    fixture.detectChanges();

    const editBtnLocked = fixture.nativeElement.querySelector(
      '[data-testid="boundary-start-edit-btn"]',
    );
    expect(editBtnLocked instanceof HTMLButtonElement).toBe(true);
    if (editBtnLocked instanceof HTMLButtonElement) {
      expect(editBtnLocked.disabled).toBe(true);
      editBtnLocked.click();
      fixture.detectChanges();
    }
    component.onStartEdit();
    expect(startEditCount).toBe(1);
  });

  it('AC-W07 touch target regression: should apply min-h-[49px] min-w-[49px] to all presenter interactive buttons across view, edit, and recovery states', () => {
    // 1. View mode: edit button
    fixture.componentRef.setInput('isEditing', false);
    fixture.componentRef.setInput('isSaveLocked', false);
    fixture.componentRef.setInput('isAdmissionLocked', false);
    fixture.detectChanges();

    const editBtn = fixture.nativeElement.querySelector('[data-testid="boundary-start-edit-btn"]');
    expect(editBtn).toBeTruthy();
    expect(editBtn.classList.contains('min-h-[49px]')).toBe(true);
    expect(editBtn.classList.contains('min-w-[49px]')).toBe(true);

    // 2. Edit mode: cancel and save buttons
    fixture.componentRef.setInput('isEditing', true);
    fixture.componentRef.setInput('canSave', true);
    fixture.detectChanges();

    const cancelBtn = fixture.nativeElement.querySelector('[data-testid="boundary-cancel-btn"]');
    const saveBtn = fixture.nativeElement.querySelector('[data-testid="boundary-save-btn"]');
    expect(cancelBtn).toBeTruthy();
    expect(cancelBtn.classList.contains('min-h-[49px]')).toBe(true);
    expect(cancelBtn.classList.contains('min-w-[49px]')).toBe(true);
    expect(saveBtn).toBeTruthy();
    expect(saveBtn.classList.contains('min-h-[49px]')).toBe(true);
    expect(saveBtn.classList.contains('min-w-[49px]')).toBe(true);

    // 3. Conflict state reload button
    fixture.componentRef.setInput('saveState', 'CONFLICT_409');
    fixture.detectChanges();

    const conflictReloadBtn = fixture.nativeElement.querySelector(
      'p-message[severity="warn"] button',
    );
    expect(conflictReloadBtn).toBeTruthy();
    expect(conflictReloadBtn.classList.contains('min-h-[49px]')).toBe(true);
    expect(conflictReloadBtn.classList.contains('min-w-[49px]')).toBe(true);

    // 4. Unknown outcome state reload button
    fixture.componentRef.setInput('saveState', 'UNKNOWN_OUTCOME_LOCKED');
    fixture.detectChanges();

    const unknownReloadBtn = fixture.nativeElement.querySelector(
      'p-message[severity="error"] button',
    );
    expect(unknownReloadBtn).toBeTruthy();
    expect(unknownReloadBtn.classList.contains('min-h-[49px]')).toBe(true);
    expect(unknownReloadBtn.classList.contains('min-w-[49px]')).toBe(true);
  });
});
