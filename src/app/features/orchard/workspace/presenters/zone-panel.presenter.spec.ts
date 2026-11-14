import { ComponentFixture, TestBed } from '@angular/core/testing';
import { describe, it, expect, beforeEach } from 'vitest';
import { provideTranslateService } from '@ngx-translate/core';
import { ZonePanelPresenter } from './zone-panel.presenter';
import { ZoneDto } from '@api/models/zone-dto';

describe('ZonePanelPresenter', () => {
  let component: ZonePanelPresenter;
  let fixture: ComponentFixture<ZonePanelPresenter>;

  const mockZone: ZoneDto = {
    id: 'zone-1',
    orchardId: 'orchard-1',
    zoneCode: 'Z-01',
    zoneName: 'North Block',
    rowVersion: 'AAAAAAAABBB=',
    zonePolygon: {
      type: 'Polygon',
      coordinates: [
        [
          [106.0, 10.0],
          [106.1, 10.0],
          [106.1, 10.1],
          [106.0, 10.1],
          [106.0, 10.0],
        ],
      ],
    },
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ZonePanelPresenter],
      providers: [provideTranslateService()],
    }).compileComponents();

    fixture = TestBed.createComponent(ZonePanelPresenter);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create the presenter', () => {
    expect(component).toBeTruthy();
  });

  it('should show Create Zone button when no zone is selected in view mode', () => {
    let createCalled = false;
    component.startCreate.subscribe(() => {
      createCalled = true;
    });

    fixture.componentRef.setInput('isEditing', false);
    fixture.componentRef.setInput('selectedZone', null);
    fixture.detectChanges();

    const createBtn = fixture.nativeElement.querySelector('[data-testid="zone-start-create-btn"]');
    expect(createBtn).toBeTruthy();

    component.onStartCreate();
    expect(createCalled).toBe(true);
  });

  it('should show Edit and Delete buttons when a zone is selected in view mode', () => {
    let editCalled = false;
    let deleteCalled = false;

    component.startEdit.subscribe(() => {
      editCalled = true;
    });
    component.delete.subscribe(() => {
      deleteCalled = true;
    });

    fixture.componentRef.setInput('isEditing', false);
    fixture.componentRef.setInput('selectedZone', mockZone);
    fixture.detectChanges();

    const editBtn = fixture.nativeElement.querySelector('[data-testid="zone-edit-btn"]');
    const deleteBtn = fixture.nativeElement.querySelector('[data-testid="zone-delete-btn"]');
    expect(editBtn).toBeTruthy();
    expect(deleteBtn).toBeTruthy();

    component.onStartEdit();
    expect(editCalled).toBe(true);

    component.onDelete();
    expect(deleteCalled).toBe(true);
  });

  it('should show auto-generated code notice in create mode and emit zoneNameChange on input', () => {
    let changedName = '';
    component.zoneNameChange.subscribe((name) => {
      changedName = name;
    });

    fixture.componentRef.setInput('isEditing', true);
    fixture.componentRef.setInput('isCreateMode', true);
    fixture.componentRef.setInput('draftZoneName', 'Block A');
    fixture.detectChanges();

    const autoNote = fixture.nativeElement.querySelector('[data-testid="zone-code-auto-note"]');
    expect(autoNote).toBeTruthy();

    component.onNameChange('Block B');
    expect(changedName).toBe('Block B');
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

  it('should not emit save when canSave is false', () => {
    let saveCalled = false;
    component.save.subscribe(() => {
      saveCalled = true;
    });

    fixture.componentRef.setInput('isEditing', true);
    fixture.componentRef.setInput('canSave', false);
    fixture.detectChanges();

    component.onSave();
    expect(saveCalled).toBe(false);
  });

  it('should emit cancel when Cancel button is clicked', () => {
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

  it('should reactively transition start create button disabled state and guard onStartCreate across locked -> ready -> locked', () => {
    let createCount = 0;
    component.startCreate.subscribe(() => {
      createCount++;
    });

    // 1. Initial State: locked (isAdmissionLocked = true)
    fixture.componentRef.setInput('isEditing', false);
    fixture.componentRef.setInput('selectedZone', null);
    fixture.componentRef.setInput('isSaveLocked', false);
    fixture.componentRef.setInput('isAdmissionLocked', true);
    fixture.detectChanges();

    const createBtn = fixture.nativeElement.querySelector('[data-testid="zone-start-create-btn"]');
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
      '[data-testid="zone-start-create-btn"]',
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
      '[data-testid="zone-start-create-btn"]',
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
    fixture.componentRef.setInput('selectedZone', mockZone);
    fixture.componentRef.setInput('isSaveLocked', false);
    fixture.componentRef.setInput('isAdmissionLocked', true);
    fixture.detectChanges();

    const editBtn = fixture.nativeElement.querySelector('[data-testid="zone-edit-btn"]');
    const deleteBtn = fixture.nativeElement.querySelector('[data-testid="zone-delete-btn"]');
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

    const editBtnReady = fixture.nativeElement.querySelector('[data-testid="zone-edit-btn"]');
    const deleteBtnReady = fixture.nativeElement.querySelector('[data-testid="zone-delete-btn"]');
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

    const editBtnLocked = fixture.nativeElement.querySelector('[data-testid="zone-edit-btn"]');
    const deleteBtnLocked = fixture.nativeElement.querySelector('[data-testid="zone-delete-btn"]');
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

  it('AC-W07 touch target regression: should apply min-h-[49px] min-w-[49px] to all presenter interactive buttons across view, edit, and recovery states', () => {
    // 1. View mode: create button
    fixture.componentRef.setInput('isEditing', false);
    fixture.componentRef.setInput('selectedZone', null);
    fixture.componentRef.setInput('isAdmissionLocked', false);
    fixture.detectChanges();

    const createBtn = fixture.nativeElement.querySelector('[data-testid="zone-start-create-btn"]');
    expect(createBtn).toBeTruthy();
    expect(createBtn.classList.contains('min-h-[49px]')).toBe(true);
    expect(createBtn.classList.contains('min-w-[49px]')).toBe(true);

    // View mode: zone selected (edit and delete buttons)
    fixture.componentRef.setInput('selectedZone', mockZone);
    fixture.detectChanges();

    const editBtn = fixture.nativeElement.querySelector('[data-testid="zone-edit-btn"]');
    const deleteBtn = fixture.nativeElement.querySelector('[data-testid="zone-delete-btn"]');
    expect(editBtn).toBeTruthy();
    expect(editBtn.classList.contains('min-h-[49px]')).toBe(true);
    expect(editBtn.classList.contains('min-w-[49px]')).toBe(true);
    expect(deleteBtn).toBeTruthy();
    expect(deleteBtn.classList.contains('min-h-[49px]')).toBe(true);
    expect(deleteBtn.classList.contains('min-w-[49px]')).toBe(true);

    // 2. Edit mode: cancel and save buttons
    fixture.componentRef.setInput('isEditing', true);
    fixture.componentRef.setInput('canSave', true);
    fixture.detectChanges();

    const cancelBtn = fixture.nativeElement.querySelector('[data-testid="zone-cancel-btn"]');
    const saveBtn = fixture.nativeElement.querySelector('[data-testid="zone-save-btn"]');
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
