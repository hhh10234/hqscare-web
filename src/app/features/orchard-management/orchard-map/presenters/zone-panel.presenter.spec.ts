import { ChangeDetectionStrategy, Component, signal, viewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import { ZonePanelPresenter } from './zone-panel.presenter';
import { ZoneResponse as ZoneDto } from '@api/models/zone-response';
import { GeometryValidationResult } from '../workspace-transition.gate';

function isStringRecord(val: unknown): val is Record<string, string> {
  if (typeof val !== 'object' || val === null || Array.isArray(val)) {
    return false;
  }
  for (const [k, v] of Object.entries(val)) {
    if (typeof k !== 'string' || typeof v !== 'string') {
      return false;
    }
  }
  return true;
}

let viCatalog: Record<string, string> = {};

@Component({
  standalone: true,
  imports: [CommonModule, ZonePanelPresenter],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-zone-panel
      #panel
      [allZones]="allZones()"
      [selectedZone]="selectedZone()"
      [isEditing]="isEditing()"
      [isCreateMode]="isCreateMode()"
      [draftZoneName]="draftZoneName()"
      [isDirty]="isDirty()"
      [canSave]="canSave()"
      [isSaving]="isSaving()"
      [isSaveLocked]="isSaveLocked()"
      [saveState]="saveState()"
      [saveError]="saveError()"
      [fieldErrors]="fieldErrors()"
      [validation]="validation()"
      [vertexCount]="vertexCount()"
      [holeCount]="holeCount()"
      [isDeleting]="isDeleting()"
      [isAdmissionLocked]="isAdmissionLocked()"
      [hasNoRows]="hasNoRows()"
      [isRowsLoading]="isRowsLoading()"
      [rowsError]="rowsError()"
      [totalRowsCount]="totalRowsCount()"
      (zoneNameChange)="zoneNameChangeEvents.push($event)"
      (startCreate)="startCreateEmitted = true"
      (startEdit)="startEditEmitted = true"
      (save)="saveEmitted = true"
      (cancelEdit)="cancelEditEmitted = true"
      (delete)="deleteEmitted = true"
      (reload)="reloadEmitted = true"
      (createRow)="createRowEmitted = true"
      (autoLayout)="autoLayoutEmitted = true"
      (retryRows)="retryRowsEmitted = true"
    />
    <div class="actions-slot" data-testid="actions-slot">
      <ng-container *ngTemplateOutlet="panel.actionsTemplate()" />
    </div>
  `,
})
class TestHostComponent {
  public readonly allZones = signal<readonly ZoneDto[]>([]);
  public readonly selectedZone = signal<ZoneDto | null>(null);
  public readonly isEditing = signal<boolean>(false);
  public readonly isCreateMode = signal<boolean>(false);
  public readonly draftZoneName = signal<string>('');
  public readonly isDirty = signal<boolean>(false);
  public readonly canSave = signal<boolean>(false);
  public readonly isSaving = signal<boolean>(false);
  public readonly isSaveLocked = signal<boolean>(false);
  public readonly saveState = signal<string>('IDLE');
  public readonly saveError = signal<string | null>(null);
  public readonly fieldErrors = signal<Record<string, string[]>>({});
  public readonly validation = signal<GeometryValidationResult | null>(null);
  public readonly vertexCount = signal<number>(0);
  public readonly holeCount = signal<number>(0);
  public readonly isDeleting = signal<boolean>(false);
  public readonly isAdmissionLocked = signal<boolean>(false);
  public readonly hasNoRows = signal<boolean>(false);
  public readonly isRowsLoading = signal<boolean>(false);
  public readonly rowsError = signal<string | null>(null);
  public readonly totalRowsCount = signal<number>(0);

  public zoneNameChangeEvents: string[] = [];
  public startCreateEmitted = false;
  public startEditEmitted = false;
  public saveEmitted = false;
  public cancelEditEmitted = false;
  public deleteEmitted = false;
  public reloadEmitted = false;
  public createRowEmitted = false;
  public autoLayoutEmitted = false;
  public retryRowsEmitted = false;

  public readonly panel = viewChild.required(ZonePanelPresenter);
}

describe('ZonePanelPresenter with Projected Actions', () => {
  let hostFixture: ComponentFixture<TestHostComponent>;
  let hostComponent: TestHostComponent;
  let component: ZonePanelPresenter;

  const mockZone: ZoneDto = {
    id: 'zone-1',
    orchardId: 'orchard-1',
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

  beforeAll(async () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const res = await fetch('/i18n/vi.json', { signal: controller.signal });
      if (!res.ok) {
        throw new Error(`Failed to load /i18n/vi.json: status ${res.status}`);
      }
      const data: unknown = await res.json();
      if (!isStringRecord(data)) {
        throw new Error('Parsed /i18n/vi.json is not a valid Record<string, string>');
      }
      viCatalog = data;
    } finally {
      clearTimeout(timer);
    }
  });

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [TestHostComponent, ZonePanelPresenter],
      providers: [provideTranslateService()],
    }).compileComponents();

    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('vi', viCatalog, true);
    translate.use('vi');

    hostFixture = TestBed.createComponent(TestHostComponent);
    hostComponent = hostFixture.componentInstance;
    hostFixture.detectChanges();
    component = hostComponent.panel();
  });

  it('should create the presenter and expose actionsTemplate', () => {
    expect(component).toBeTruthy();
    expect(component.actionsTemplate()).toBeTruthy();
  });

  it('should show Create Zone button when no zone is selected in view mode', () => {
    hostComponent.isEditing.set(false);
    hostComponent.selectedZone.set(null);
    hostFixture.detectChanges();

    const createBtn = hostFixture.nativeElement.querySelector(
      '[data-testid="zone-start-create-btn"]',
    );
    expect(createBtn).toBeTruthy();

    createBtn.click();
    hostFixture.detectChanges();
    expect(hostComponent.startCreateEmitted).toBe(true);
  });

  it('should show Edit and Delete buttons when a zone is selected in view mode', () => {
    hostComponent.isEditing.set(false);
    hostComponent.selectedZone.set(mockZone);
    hostFixture.detectChanges();

    const editBtn = hostFixture.nativeElement.querySelector('[data-testid="zone-edit-btn"]');
    const deleteBtn = hostFixture.nativeElement.querySelector('[data-testid="zone-delete-btn"]');
    expect(editBtn).toBeTruthy();
    expect(deleteBtn).toBeTruthy();

    editBtn.click();
    hostFixture.detectChanges();
    expect(hostComponent.startEditEmitted).toBe(true);

    deleteBtn.click();
    hostFixture.detectChanges();
    expect(hostComponent.deleteEmitted).toBe(true);
  });

  it('should omit zone-code-auto-note in create mode and emit zoneNameChange on input', () => {
    hostComponent.isEditing.set(true);
    hostComponent.isCreateMode.set(true);
    hostComponent.draftZoneName.set('Block A');
    hostFixture.detectChanges();

    const autoNote = hostFixture.nativeElement.querySelector('[data-testid="zone-code-auto-note"]');
    expect(autoNote).toBeNull();

    component.onNameChange('Block B');
    expect(hostComponent.zoneNameChangeEvents).toContain('Block B');
  });

  it('should emit save when Save button is clicked and canSave is true', () => {
    hostComponent.isEditing.set(true);
    hostComponent.canSave.set(true);
    hostComponent.isSaving.set(false);
    hostComponent.isSaveLocked.set(false);
    hostFixture.detectChanges();

    const saveBtn = hostFixture.nativeElement.querySelector('[data-testid="zone-save-btn"]');
    expect(saveBtn).toBeTruthy();
    expect(saveBtn.disabled).toBe(false);

    saveBtn.click();
    hostFixture.detectChanges();
    expect(hostComponent.saveEmitted).toBe(true);
  });

  it('should not emit save when canSave is false', () => {
    hostComponent.isEditing.set(true);
    hostComponent.canSave.set(false);
    hostComponent.isSaving.set(false);
    hostComponent.isSaveLocked.set(false);
    hostFixture.detectChanges();

    const saveBtn = hostFixture.nativeElement.querySelector('[data-testid="zone-save-btn"]');
    expect(saveBtn.disabled).toBe(true);

    component.onSave();
    expect(hostComponent.saveEmitted).toBe(false);
  });

  it('should emit cancel when Cancel button is clicked', () => {
    hostComponent.isEditing.set(true);
    hostComponent.isSaving.set(false);
    hostFixture.detectChanges();

    const cancelBtn = hostFixture.nativeElement.querySelector('[data-testid="zone-cancel-btn"]');
    expect(cancelBtn).toBeTruthy();

    cancelBtn.click();
    hostFixture.detectChanges();
    expect(hostComponent.cancelEditEmitted).toBe(true);
  });

  it('should reactively transition start create button disabled state and guard onStartCreate across locked -> ready -> locked', () => {
    // 1. Initial State: locked (isAdmissionLocked = true)
    hostComponent.isEditing.set(false);
    hostComponent.selectedZone.set(null);
    hostComponent.isSaveLocked.set(false);
    hostComponent.isAdmissionLocked.set(true);
    hostFixture.detectChanges();

    const createBtn = hostFixture.nativeElement.querySelector(
      '[data-testid="zone-start-create-btn"]',
    );
    expect(createBtn instanceof HTMLButtonElement).toBe(true);
    if (createBtn instanceof HTMLButtonElement) {
      expect(createBtn.disabled).toBe(true);
      createBtn.click();
      hostFixture.detectChanges();
    }

    component.onStartCreate();
    expect(hostComponent.startCreateEmitted).toBe(false);

    // 2. Transition to Ready: (isAdmissionLocked = false)
    hostComponent.isAdmissionLocked.set(false);
    hostFixture.detectChanges();

    expect(createBtn.disabled).toBe(false);
    createBtn.click();
    hostFixture.detectChanges();
    expect(hostComponent.startCreateEmitted).toBe(true);

    // 3. Transition Back to Locked: (isAdmissionLocked = true)
    hostComponent.startCreateEmitted = false;
    hostComponent.isAdmissionLocked.set(true);
    hostFixture.detectChanges();

    expect(createBtn.disabled).toBe(true);
    component.onStartCreate();
    expect(hostComponent.startCreateEmitted).toBe(false);
  });

  it('should reactively transition edit and delete buttons disabled state and guard onStartEdit / onDelete across locked -> ready -> locked', () => {
    // 1. Initial State: locked (isAdmissionLocked = true)
    hostComponent.isEditing.set(false);
    hostComponent.selectedZone.set(mockZone);
    hostComponent.isSaveLocked.set(false);
    hostComponent.isAdmissionLocked.set(true);
    hostFixture.detectChanges();

    const editBtn = hostFixture.nativeElement.querySelector('[data-testid="zone-edit-btn"]');
    const deleteBtn = hostFixture.nativeElement.querySelector('[data-testid="zone-delete-btn"]');
    expect(editBtn instanceof HTMLButtonElement).toBe(true);
    expect(deleteBtn instanceof HTMLButtonElement).toBe(true);
    if (editBtn instanceof HTMLButtonElement && deleteBtn instanceof HTMLButtonElement) {
      expect(editBtn.disabled).toBe(true);
      expect(deleteBtn.disabled).toBe(true);
      editBtn.click();
      deleteBtn.click();
      hostFixture.detectChanges();
    }

    component.onStartEdit();
    component.onDelete();
    expect(hostComponent.startEditEmitted).toBe(false);
    expect(hostComponent.deleteEmitted).toBe(false);

    // 2. Transition to Ready: (isAdmissionLocked = false)
    hostComponent.isAdmissionLocked.set(false);
    hostFixture.detectChanges();

    expect(editBtn.disabled).toBe(false);
    expect(deleteBtn.disabled).toBe(false);
    editBtn.click();
    hostFixture.detectChanges();
    expect(hostComponent.startEditEmitted).toBe(true);
    deleteBtn.click();
    hostFixture.detectChanges();
    expect(hostComponent.deleteEmitted).toBe(true);

    // 3. Transition Back to Locked: (isAdmissionLocked = true)
    hostComponent.startEditEmitted = false;
    hostComponent.deleteEmitted = false;
    hostComponent.isAdmissionLocked.set(true);
    hostFixture.detectChanges();

    expect(editBtn.disabled).toBe(true);
    expect(deleteBtn.disabled).toBe(true);
    component.onStartEdit();
    component.onDelete();
    expect(hostComponent.startEditEmitted).toBe(false);
    expect(hostComponent.deleteEmitted).toBe(false);
  });

  it('R41: should format parameterized geometry validation error into friendly Vietnamese message in DOM', () => {
    hostComponent.isEditing.set(true);
    hostComponent.validation.set({
      isValid: false,
      errors: ['Hole #2: Hole ring must be closed (first and last coordinates must be equal).'],
      warnings: [],
    });
    hostFixture.detectChanges();

    const errorEl = hostFixture.nativeElement.querySelector(
      '[data-testid="zone-validation-error"]',
    );
    expect(errorEl).toBeTruthy();
    expect(errorEl?.textContent?.trim()).toBe(
      'Vùng loại trừ #2 phải khép kín (tọa độ đầu và cuối phải trùng nhau).',
    );
  });

  it('Issue #64 compact presenter sizing: should omit 49px touch-target overrides from zone panel action buttons across view, edit, and recovery states', () => {
    // 1. View mode: create button
    hostComponent.isEditing.set(false);
    hostComponent.selectedZone.set(null);
    hostComponent.isAdmissionLocked.set(false);
    hostFixture.detectChanges();

    const createBtn = hostFixture.nativeElement.querySelector(
      '[data-testid="zone-start-create-btn"]',
    );
    expect(createBtn).toBeTruthy();
    expect(createBtn.classList.contains('min-h-[49px]')).toBe(false);
    expect(createBtn.classList.contains('min-w-[49px]')).toBe(false);

    // View mode: zone selected (edit and delete buttons)
    hostComponent.selectedZone.set(mockZone);
    hostFixture.detectChanges();

    const editBtn = hostFixture.nativeElement.querySelector('[data-testid="zone-edit-btn"]');
    const deleteBtn = hostFixture.nativeElement.querySelector('[data-testid="zone-delete-btn"]');
    expect(editBtn).toBeTruthy();
    expect(editBtn.classList.contains('min-h-[49px]')).toBe(false);
    expect(editBtn.classList.contains('min-w-[49px]')).toBe(false);
    expect(deleteBtn).toBeTruthy();
    expect(deleteBtn.classList.contains('min-h-[49px]')).toBe(false);
    expect(deleteBtn.classList.contains('min-w-[49px]')).toBe(false);

    // 2. Edit mode: cancel and save buttons
    hostComponent.isEditing.set(true);
    hostComponent.canSave.set(true);
    hostFixture.detectChanges();

    const cancelBtn = hostFixture.nativeElement.querySelector('[data-testid="zone-cancel-btn"]');
    const saveBtn = hostFixture.nativeElement.querySelector('[data-testid="zone-save-btn"]');
    expect(cancelBtn).toBeTruthy();
    expect(cancelBtn.classList.contains('min-h-[49px]')).toBe(false);
    expect(cancelBtn.classList.contains('min-w-[49px]')).toBe(false);
    expect(saveBtn).toBeTruthy();
    expect(saveBtn.classList.contains('min-h-[49px]')).toBe(false);
    expect(saveBtn.classList.contains('min-w-[49px]')).toBe(false);

    // 3. Conflict state reload button
    hostComponent.saveState.set('CONFLICT_409');
    hostFixture.detectChanges();

    const conflictReloadBtn = hostFixture.nativeElement.querySelector(
      'p-message[severity="warn"] button',
    );
    expect(conflictReloadBtn).toBeTruthy();
    expect(conflictReloadBtn.classList.contains('min-h-[49px]')).toBe(false);
    expect(conflictReloadBtn.classList.contains('min-w-[49px]')).toBe(false);

    // 4. Unknown outcome state reload button
    hostComponent.saveState.set('UNKNOWN_OUTCOME_LOCKED');
    hostFixture.detectChanges();

    const unknownReloadBtn = hostFixture.nativeElement.querySelector(
      'p-message[severity="error"] button',
    );
    expect(unknownReloadBtn).toBeTruthy();
    expect(unknownReloadBtn.classList.contains('min-h-[49px]')).toBe(false);
    expect(unknownReloadBtn.classList.contains('min-w-[49px]')).toBe(false);
  });

  it('should display Create Row button when hasNoRows is true and emit createRow', () => {
    hostComponent.isEditing.set(false);
    hostComponent.selectedZone.set(mockZone);
    hostComponent.hasNoRows.set(true);
    hostComponent.isAdmissionLocked.set(false);
    hostComponent.isSaveLocked.set(false);
    hostFixture.detectChanges();

    const createBtn = hostFixture.nativeElement.querySelector(
      '[data-testid="zone-create-row-btn"]',
    );
    expect(createBtn).toBeTruthy();
    expect(createBtn.classList.contains('min-h-[49px]')).toBe(false);
    expect(createBtn.classList.contains('min-w-[49px]')).toBe(false);

    createBtn.click();
    hostFixture.detectChanges();
    expect(hostComponent.createRowEmitted).toBe(true);
  });

  it('should display Add Row button when hasNoRows is false and totalRowsCount > 0', () => {
    hostComponent.isEditing.set(false);
    hostComponent.selectedZone.set(mockZone);
    hostComponent.hasNoRows.set(false);
    hostComponent.totalRowsCount.set(4);
    hostComponent.isAdmissionLocked.set(false);
    hostComponent.isSaveLocked.set(false);
    hostFixture.detectChanges();

    const addBtn = hostFixture.nativeElement.querySelector('[data-testid="zone-add-row-btn"]');
    expect(addBtn).toBeTruthy();
    expect(addBtn.classList.contains('min-h-[49px]')).toBe(false);
    expect(addBtn.classList.contains('min-w-[49px]')).toBe(false);

    addBtn.click();
    hostFixture.detectChanges();
    expect(hostComponent.createRowEmitted).toBe(true);
  });

  it('Issue #64 r7: omits zone-view-rows-btn and renders Status + Configured p-tag when a zone is selected', () => {
    hostComponent.isEditing.set(false);
    hostComponent.selectedZone.set(mockZone);
    hostComponent.isAdmissionLocked.set(false);
    hostComponent.isSaveLocked.set(false);
    hostComponent.hasNoRows.set(false);
    hostFixture.detectChanges();

    expect(
      hostFixture.nativeElement.querySelector('[data-testid="zone-view-rows-btn"]'),
    ).toBeNull();
    expect(hostFixture.nativeElement.textContent).toContain(viCatalog['Status']);
    const tag = hostFixture.nativeElement.querySelector('p-tag');
    expect(tag).toBeTruthy();
    expect(tag?.textContent?.trim()).toBe(viCatalog['Configured']);
    expect(tag?.classList.contains('p-tag-success')).toBe(true);

    hostComponent.hasNoRows.set(true);
    hostFixture.detectChanges();
    expect(
      hostFixture.nativeElement.querySelector('[data-testid="zone-view-rows-btn"]'),
    ).toBeNull();
  });

  it('should display retry button on rowsError and emit retryRows', () => {
    hostComponent.isEditing.set(false);
    hostComponent.selectedZone.set(mockZone);
    hostComponent.rowsError.set('Network error');
    hostFixture.detectChanges();

    const retryBtn = hostFixture.nativeElement.querySelector('[data-testid="zone-retry-rows-btn"]');
    expect(retryBtn).toBeTruthy();
    expect(retryBtn.classList.contains('min-h-[49px]')).toBe(false);
    expect(retryBtn.classList.contains('min-w-[49px]')).toBe(false);

    retryBtn.click();
    hostFixture.detectChanges();
    expect(hostComponent.retryRowsEmitted).toBe(true);
  });

  it('should not render repeated Create Zone / Edit Zone / Zones Overview title header in presenter body', () => {
    hostComponent.isEditing.set(true);
    hostComponent.isCreateMode.set(true);
    hostFixture.detectChanges();

    const titleEl = hostFixture.nativeElement.querySelector('.text-base.font-semibold');
    expect(titleEl).toBeNull();
  });

  it('keeps zone-edit-btn and zone-start-create-btn enabled and interactive when hasNoRows is true while omitting zone-view-rows-btn', () => {
    hostComponent.isEditing.set(false);
    hostComponent.isSaveLocked.set(false);
    hostComponent.isAdmissionLocked.set(false);
    hostComponent.hasNoRows.set(true);

    // Selected zone view state: view rows button omitted, edit remains enabled and emits startEdit
    hostComponent.selectedZone.set(mockZone);
    hostFixture.detectChanges();

    const viewBtn = hostFixture.nativeElement.querySelector('[data-testid="zone-view-rows-btn"]');
    const editBtn = hostFixture.nativeElement.querySelector('[data-testid="zone-edit-btn"]');
    expect(viewBtn).toBeNull();
    expect(editBtn instanceof HTMLButtonElement).toBe(true);
    if (editBtn instanceof HTMLButtonElement) {
      expect(editBtn.disabled).toBe(false);
      editBtn.click();
      expect(hostComponent.startEditEmitted).toBe(true);
    }

    // No selected zone state: start create remains enabled and emits startCreate
    hostComponent.selectedZone.set(null);
    hostFixture.detectChanges();

    const createBtn = hostFixture.nativeElement.querySelector(
      '[data-testid="zone-start-create-btn"]',
    );
    expect(createBtn instanceof HTMLButtonElement).toBe(true);
    if (createBtn instanceof HTMLButtonElement) {
      expect(createBtn.disabled).toBe(false);
      createBtn.click();
      expect(hostComponent.startCreateEmitted).toBe(true);
    }
  });

  it('retains full labels without collapsing to p-button-icon-only while saving or deleting', () => {
    hostComponent.isEditing.set(true);
    hostComponent.canSave.set(true);
    hostComponent.isSaving.set(true);
    hostFixture.detectChanges();

    const saveBtn = hostFixture.nativeElement.querySelector('[data-testid="zone-save-btn"]');
    expect(saveBtn instanceof HTMLButtonElement).toBe(true);
    expect(saveBtn?.classList.contains('p-button-loading')).toBe(true);
    expect(saveBtn?.classList.contains('p-button-icon-only')).toBe(false);
    expect(saveBtn?.querySelector('.p-button-label')?.textContent?.trim()).toBe(
      viCatalog['Save Zone'],
    );

    hostComponent.isSaving.set(false);
    hostComponent.isEditing.set(false);
    hostComponent.selectedZone.set(mockZone);
    hostComponent.isDeleting.set(true);
    hostFixture.detectChanges();

    const deleteBtn = hostFixture.nativeElement.querySelector('[data-testid="zone-delete-btn"]');
    expect(deleteBtn instanceof HTMLButtonElement).toBe(true);
    expect(deleteBtn?.classList.contains('p-button-loading')).toBe(true);
    expect(deleteBtn?.classList.contains('p-button-icon-only')).toBe(false);
    expect(deleteBtn?.querySelector('.p-button-label')?.textContent?.trim()).toBe(
      viCatalog['Delete Zone'],
    );
  });

  it('r14: updates statusBadge in real time across create, edit, dirty, invalid geometry, saving, deleting, conflict, and configured states', () => {
    const readTag = () => {
      const tag = hostFixture.nativeElement.querySelector('[data-testid="zone-status-tag"]');
      return {
        text: tag?.textContent?.trim(),
        classes: tag?.classList,
      };
    };

    hostComponent.isEditing.set(false);
    hostComponent.selectedZone.set(null);
    hostFixture.detectChanges();
    expect(hostFixture.nativeElement.querySelector('[data-testid="zone-status-tag"]')).toBeNull();

    hostComponent.isEditing.set(true);
    hostComponent.isCreateMode.set(true);
    hostFixture.detectChanges();
    expect(readTag().text).toBe(viCatalog['Creating']);
    expect(readTag().classes?.contains('p-tag-info')).toBe(true);

    hostComponent.isDirty.set(true);
    hostFixture.detectChanges();
    expect(readTag().text).toBe(viCatalog['Unsaved changes']);
    expect(readTag().classes?.contains('p-tag-warn')).toBe(true);

    hostComponent.validation.set({
      isValid: false,
      errors: ['Zone polygon invalid'],
      warnings: [],
    });
    hostFixture.detectChanges();
    expect(readTag().text).toBe(viCatalog['Invalid geometry']);
    expect(readTag().classes?.contains('p-tag-danger')).toBe(true);

    hostComponent.validation.set(null);
    hostComponent.isSaving.set(true);
    hostFixture.detectChanges();
    expect(readTag().text).toBe(viCatalog['Saving...']);

    hostComponent.isSaving.set(false);
    hostComponent.isEditing.set(false);
    hostComponent.isDirty.set(false);
    hostComponent.isCreateMode.set(false);
    hostComponent.selectedZone.set(mockZone);
    hostFixture.detectChanges();
    expect(readTag().text).toBe(viCatalog['Configured']);
    expect(readTag().classes?.contains('p-tag-success')).toBe(true);

    hostComponent.isDeleting.set(true);
    hostFixture.detectChanges();
    expect(readTag().text).toBe(viCatalog['Deleting...']);
    expect(readTag().classes?.contains('p-tag-danger')).toBe(true);

    hostComponent.isDeleting.set(false);
    hostComponent.saveState.set('CONFLICT_409');
    hostFixture.detectChanges();
    expect(readTag().text).toBe(viCatalog['Data Version Conflict']);

    hostComponent.saveState.set('UNKNOWN_OUTCOME_LOCKED');
    hostFixture.detectChanges();
    expect(readTag().text).toBe(viCatalog['Server Connection Lost']);
  });

  it('displays Auto Layout button only when selected empty zone has hasNoRows and emits autoLayout', () => {
    hostComponent.isEditing.set(false);
    hostComponent.isSaveLocked.set(false);
    hostComponent.isAdmissionLocked.set(false);
    hostComponent.selectedZone.set(mockZone);
    hostComponent.hasNoRows.set(false);
    hostFixture.detectChanges();

    expect(
      hostFixture.nativeElement.querySelector('[data-testid="zone-auto-layout-btn"]'),
    ).toBeNull();

    hostComponent.hasNoRows.set(true);
    hostFixture.detectChanges();

    const btn = hostFixture.nativeElement.querySelector('[data-testid="zone-auto-layout-btn"]');
    expect(btn instanceof HTMLButtonElement).toBe(true);
    if (btn instanceof HTMLButtonElement) {
      btn.click();
      expect(hostComponent.autoLayoutEmitted).toBe(true);
    }
  });
});
