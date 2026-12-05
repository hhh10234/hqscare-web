import { ChangeDetectionStrategy, Component, signal, viewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import { BoundaryPanelPresenter } from './boundary-panel.presenter';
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
  imports: [CommonModule, BoundaryPanelPresenter],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-boundary-panel
      #panel
      [isConfigured]="isConfigured()"
      [isEditing]="isEditing()"
      [isDirty]="isDirty()"
      [canSave]="canSave()"
      [isSaving]="isSaving()"
      [isSaveLocked]="isSaveLocked()"
      [isAdmissionLocked]="isAdmissionLocked()"
      [saveState]="saveState()"
      [saveError]="saveError()"
      [validation]="validation()"
      [fieldErrors]="fieldErrors()"
      [vertexCount]="vertexCount()"
      [holeCount]="holeCount()"
      [hasNoZones]="hasNoZones()"
      [totalZonesCount]="totalZonesCount()"
      (createZone)="createZoneEmitted = true"
      (startEdit)="startEditEmitted = true"
      (relocate)="relocateEmitted = true"
      (save)="saveEmitted = true"
      (cancelEdit)="cancelEditEmitted = true"
      (reload)="reloadEmitted = true"
    />
    <div class="actions-slot" data-testid="actions-slot">
      <ng-container *ngTemplateOutlet="panel.actionsTemplate()" />
    </div>
  `,
})
class TestHostComponent {
  public readonly isConfigured = signal<boolean>(false);
  public readonly isEditing = signal<boolean>(false);
  public readonly isDirty = signal<boolean>(false);
  public readonly canSave = signal<boolean>(false);
  public readonly isSaving = signal<boolean>(false);
  public readonly isSaveLocked = signal<boolean>(false);
  public readonly isAdmissionLocked = signal<boolean>(false);
  public readonly saveState = signal<string>('IDLE');
  public readonly saveError = signal<string | null>(null);
  public readonly validation = signal<GeometryValidationResult | null>(null);
  public readonly fieldErrors = signal<Record<string, string[]>>({});
  public readonly vertexCount = signal<number>(0);
  public readonly holeCount = signal<number>(0);
  public readonly hasNoZones = signal<boolean>(false);
  public readonly totalZonesCount = signal<number>(0);

  public createZoneEmitted = false;
  public startEditEmitted = false;
  public relocateEmitted = false;
  public saveEmitted = false;
  public cancelEditEmitted = false;
  public reloadEmitted = false;

  public readonly panel = viewChild.required(BoundaryPanelPresenter);
}

describe('BoundaryPanelPresenter with Projected Actions', () => {
  let hostFixture: ComponentFixture<TestHostComponent>;
  let hostComponent: TestHostComponent;
  let component: BoundaryPanelPresenter;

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
      imports: [TestHostComponent, BoundaryPanelPresenter],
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

  it('should display vertex and hole metrics', () => {
    hostComponent.vertexCount.set(12);
    hostComponent.holeCount.set(2);
    hostFixture.detectChanges();

    const vertexEl = hostFixture.nativeElement.querySelector(
      '[data-testid="boundary-vertex-count"]',
    );
    const holeEl = hostFixture.nativeElement.querySelector('[data-testid="boundary-hole-count"]');

    expect(vertexEl?.textContent?.trim()).toBe('12');
    expect(holeEl?.textContent?.trim()).toBe('2');
  });

  it('should show ONLY Create Boundary button when not configured and not editing (Ready setup state)', () => {
    hostComponent.isConfigured.set(false);
    hostComponent.isEditing.set(false);
    hostComponent.isSaveLocked.set(false);
    hostComponent.isAdmissionLocked.set(false);
    hostFixture.detectChanges();

    const createBoundaryBtn = hostFixture.nativeElement.querySelector(
      '[data-testid="boundary-create-boundary-btn"]',
    );
    const editBtn = hostFixture.nativeElement.querySelector(
      '[data-testid="boundary-start-edit-btn"]',
    );
    const createZoneBtn = hostFixture.nativeElement.querySelector(
      '[data-testid="boundary-create-zone-btn"]',
    );
    const addZoneBtn = hostFixture.nativeElement.querySelector(
      '[data-testid="boundary-add-zone-btn"]',
    );

    expect(createBoundaryBtn).toBeTruthy();
    expect(createBoundaryBtn.classList.contains('min-h-[49px]')).toBe(false);
    expect(createBoundaryBtn.classList.contains('min-w-[49px]')).toBe(false);
    expect(createBoundaryBtn.textContent?.trim()).toContain('Tạo ranh giới');

    expect(editBtn).toBeNull();
    expect(createZoneBtn).toBeNull();
    expect(addZoneBtn).toBeNull();

    createBoundaryBtn.click();
    hostFixture.detectChanges();
    expect(hostComponent.startEditEmitted).toBe(true);
  });

  it('should show Edit Boundary button (and hide Create Boundary) when configured in view mode', () => {
    hostComponent.isConfigured.set(true);
    hostComponent.isEditing.set(false);
    hostComponent.isSaveLocked.set(false);
    hostComponent.isAdmissionLocked.set(false);
    hostFixture.detectChanges();

    const createBoundaryBtn = hostFixture.nativeElement.querySelector(
      '[data-testid="boundary-create-boundary-btn"]',
    );
    const editBtn = hostFixture.nativeElement.querySelector(
      '[data-testid="boundary-start-edit-btn"]',
    );

    expect(createBoundaryBtn).toBeNull();
    expect(editBtn).toBeTruthy();
    expect(editBtn.classList.contains('min-h-[49px]')).toBe(false);
    expect(editBtn.classList.contains('min-w-[49px]')).toBe(false);
    expect(editBtn.textContent?.trim()).toContain('Chỉnh sửa ranh giới');

    editBtn.click();
    hostFixture.detectChanges();
    expect(hostComponent.startEditEmitted).toBe(true);
  });

  it('should emit cancel when Cancel button is clicked in edit mode', () => {
    hostComponent.isEditing.set(true);
    hostComponent.isSaving.set(false);
    hostFixture.detectChanges();

    const cancelBtn = hostFixture.nativeElement.querySelector(
      '[data-testid="boundary-cancel-btn"]',
    );
    expect(cancelBtn).toBeTruthy();

    cancelBtn.click();
    hostFixture.detectChanges();
    expect(hostComponent.cancelEditEmitted).toBe(true);
  });

  it('should emit save when Save button is clicked and canSave is true', () => {
    hostComponent.isEditing.set(true);
    hostComponent.canSave.set(true);
    hostComponent.isSaving.set(false);
    hostComponent.isSaveLocked.set(false);
    hostFixture.detectChanges();

    const saveBtn = hostFixture.nativeElement.querySelector('[data-testid="boundary-save-btn"]');
    expect(saveBtn).toBeTruthy();
    expect(saveBtn.disabled).toBe(false);

    saveBtn.click();
    hostFixture.detectChanges();
    expect(hostComponent.saveEmitted).toBe(true);
  });

  it('should not emit save when canSave is false or isSaveLocked is true', () => {
    hostComponent.isEditing.set(true);
    hostComponent.canSave.set(false);
    hostComponent.isSaving.set(false);
    hostComponent.isSaveLocked.set(false);
    hostFixture.detectChanges();

    const saveBtn = hostFixture.nativeElement.querySelector('[data-testid="boundary-save-btn"]');
    expect(saveBtn.disabled).toBe(true);

    component.onSave();
    expect(hostComponent.saveEmitted).toBe(false);

    hostComponent.canSave.set(true);
    hostComponent.isSaveLocked.set(true);
    hostFixture.detectChanges();

    expect(saveBtn.disabled).toBe(true);
    component.onSave();
    expect(hostComponent.saveEmitted).toBe(false);
  });

  it('should display conflict notice and emit reload when reload button is clicked', () => {
    hostComponent.saveState.set('CONFLICT_409');
    hostFixture.detectChanges();

    const reloadBtn = hostFixture.nativeElement.querySelector('p-message[severity="warn"] button');
    expect(reloadBtn).toBeTruthy();

    reloadBtn.click();
    hostFixture.detectChanges();
    expect(hostComponent.reloadEmitted).toBe(true);
  });

  it('should reactively transition create boundary button disabled state across locked -> ready -> locked', () => {
    hostComponent.isConfigured.set(false);
    hostComponent.isEditing.set(false);
    hostComponent.isAdmissionLocked.set(true);
    hostFixture.detectChanges();

    const createBtn = hostFixture.nativeElement.querySelector(
      '[data-testid="boundary-create-boundary-btn"]',
    );
    expect(createBtn instanceof HTMLButtonElement).toBe(true);
    if (createBtn instanceof HTMLButtonElement) {
      expect(createBtn.disabled).toBe(true);
      createBtn.click();
      hostFixture.detectChanges();
    }
    expect(hostComponent.startEditEmitted).toBe(false);

    hostComponent.isAdmissionLocked.set(false);
    hostFixture.detectChanges();
    expect(createBtn.disabled).toBe(false);

    createBtn.click();
    hostFixture.detectChanges();
    expect(hostComponent.startEditEmitted).toBe(true);

    hostComponent.startEditEmitted = false;
    hostComponent.isAdmissionLocked.set(true);
    hostFixture.detectChanges();
    expect(createBtn.disabled).toBe(true);
    component.onStartEdit();
    expect(hostComponent.startEditEmitted).toBe(false);
  });

  it('should reactively transition edit button disabled state and guard onStartEdit across locked -> ready -> locked', () => {
    hostComponent.isConfigured.set(true);
    hostComponent.isEditing.set(false);
    hostComponent.isSaveLocked.set(false);
    hostComponent.isAdmissionLocked.set(true);
    hostFixture.detectChanges();

    const editBtn = hostFixture.nativeElement.querySelector(
      '[data-testid="boundary-start-edit-btn"]',
    );
    expect(editBtn instanceof HTMLButtonElement).toBe(true);
    if (editBtn instanceof HTMLButtonElement) {
      expect(editBtn.disabled).toBe(true);
      editBtn.click();
      hostFixture.detectChanges();
    }
    expect(hostComponent.startEditEmitted).toBe(false);

    hostComponent.isAdmissionLocked.set(false);
    hostFixture.detectChanges();

    expect(editBtn.disabled).toBe(false);
    editBtn.click();
    hostFixture.detectChanges();
    expect(hostComponent.startEditEmitted).toBe(true);

    hostComponent.startEditEmitted = false;
    hostComponent.isAdmissionLocked.set(true);
    hostFixture.detectChanges();

    expect(editBtn.disabled).toBe(true);
    component.onStartEdit();
    expect(hostComponent.startEditEmitted).toBe(false);
  });

  it('R41: should format parameterized geometry validation error into friendly Vietnamese message in DOM', () => {
    hostComponent.isEditing.set(true);
    hostComponent.validation.set({
      isValid: false,
      errors: [
        'Hole #1: Hole ring must contain at least 4 positions (at least 3 distinct vertices plus closing vertex).',
      ],
      warnings: [],
    });
    hostFixture.detectChanges();

    const errorEl = hostFixture.nativeElement.querySelector(
      '[data-testid="boundary-validation-error"]',
    );
    expect(errorEl).toBeTruthy();
    expect(errorEl?.textContent?.trim()).toBe(
      'Vùng loại trừ #1 cần ít nhất 3 đỉnh khác nhau và phải khép kín.',
    );
  });

  it('Issue #64 compact presenter sizing: should omit 49px touch-target overrides from panel action buttons across view, edit, and recovery states', () => {
    // 1. View mode - unconfigured: create boundary button
    hostComponent.isConfigured.set(false);
    hostComponent.isEditing.set(false);
    hostFixture.detectChanges();

    const createBoundaryBtn = hostFixture.nativeElement.querySelector(
      '[data-testid="boundary-create-boundary-btn"]',
    );
    expect(createBoundaryBtn).toBeTruthy();
    expect(createBoundaryBtn.classList.contains('min-h-[49px]')).toBe(false);
    expect(createBoundaryBtn.classList.contains('min-w-[49px]')).toBe(false);

    // 2. View mode - configured: edit button
    hostComponent.isConfigured.set(true);
    hostComponent.isEditing.set(false);
    hostFixture.detectChanges();

    const editBtn = hostFixture.nativeElement.querySelector(
      '[data-testid="boundary-start-edit-btn"]',
    );
    expect(editBtn).toBeTruthy();
    expect(editBtn.classList.contains('min-h-[49px]')).toBe(false);
    expect(editBtn.classList.contains('min-w-[49px]')).toBe(false);

    // 3. Edit mode: cancel and save buttons
    hostComponent.isEditing.set(true);
    hostComponent.canSave.set(true);
    hostFixture.detectChanges();

    const cancelBtn = hostFixture.nativeElement.querySelector(
      '[data-testid="boundary-cancel-btn"]',
    );
    const saveBtn = hostFixture.nativeElement.querySelector('[data-testid="boundary-save-btn"]');
    expect(cancelBtn).toBeTruthy();
    expect(cancelBtn.classList.contains('min-h-[49px]')).toBe(false);
    expect(cancelBtn.classList.contains('min-w-[49px]')).toBe(false);
    expect(saveBtn).toBeTruthy();
    expect(saveBtn.classList.contains('min-h-[49px]')).toBe(false);
    expect(saveBtn.classList.contains('min-w-[49px]')).toBe(false);

    // 4. Conflict state reload button
    hostComponent.saveState.set('CONFLICT_409');
    hostFixture.detectChanges();

    const conflictReloadBtn = hostFixture.nativeElement.querySelector(
      'p-message[severity="warn"] button',
    );
    expect(conflictReloadBtn).toBeTruthy();
    expect(conflictReloadBtn.classList.contains('min-h-[49px]')).toBe(false);
    expect(conflictReloadBtn.classList.contains('min-w-[49px]')).toBe(false);

    // 5. Unknown outcome state reload button
    hostComponent.saveState.set('UNKNOWN_OUTCOME_LOCKED');
    hostFixture.detectChanges();

    const unknownReloadBtn = hostFixture.nativeElement.querySelector(
      'p-message[severity="error"] button',
    );
    expect(unknownReloadBtn).toBeTruthy();
    expect(unknownReloadBtn.classList.contains('min-h-[49px]')).toBe(false);
    expect(unknownReloadBtn.classList.contains('min-w-[49px]')).toBe(false);
  });

  it('should display Create Zone button when configured, hasNoZones is true, and emit createZone', () => {
    hostComponent.isConfigured.set(true);
    hostComponent.isEditing.set(false);
    hostComponent.hasNoZones.set(true);
    hostComponent.isAdmissionLocked.set(false);
    hostComponent.isSaveLocked.set(false);
    hostFixture.detectChanges();

    const createBtn = hostFixture.nativeElement.querySelector(
      '[data-testid="boundary-create-zone-btn"]',
    );
    expect(createBtn).toBeTruthy();
    expect(createBtn.classList.contains('min-h-[49px]')).toBe(false);
    expect(createBtn.classList.contains('min-w-[49px]')).toBe(false);

    createBtn.click();
    hostFixture.detectChanges();
    expect(hostComponent.createZoneEmitted).toBe(true);
  });

  it('should display Add Zone button when configured, hasNoZones is false, totalZonesCount > 0', () => {
    hostComponent.isConfigured.set(true);
    hostComponent.isEditing.set(false);
    hostComponent.hasNoZones.set(false);
    hostComponent.totalZonesCount.set(3);
    hostComponent.isAdmissionLocked.set(false);
    hostComponent.isSaveLocked.set(false);
    hostFixture.detectChanges();

    const addBtn = hostFixture.nativeElement.querySelector('[data-testid="boundary-add-zone-btn"]');
    expect(addBtn).toBeTruthy();
    expect(addBtn.classList.contains('min-h-[49px]')).toBe(false);
    expect(addBtn.classList.contains('min-w-[49px]')).toBe(false);

    addBtn.click();
    hostFixture.detectChanges();
    expect(hostComponent.createZoneEmitted).toBe(true);
  });

  it('should not render repeated Boundary Metrics title header in presenter body', () => {
    hostComponent.isConfigured.set(false);
    hostFixture.detectChanges();

    const titleEl = hostFixture.nativeElement.querySelector('.text-base.font-semibold');
    expect(titleEl).toBeNull();
  });

  it('should show map drawing instructions without a geometry error on a pristine unconfigured orchard', () => {
    hostComponent.isConfigured.set(false);
    hostComponent.isEditing.set(false);
    hostComponent.isDirty.set(false);
    hostComponent.validation.set({
      isValid: false,
      errors: ['Polygon coordinates must contain at least one exterior linear ring.'],
      warnings: [],
    });
    hostFixture.detectChanges();

    const errorEl = hostFixture.nativeElement.querySelector(
      '[data-testid="boundary-validation-error"]',
    );
    expect(errorEl).toBeNull();

    const noticeEl = hostFixture.nativeElement.querySelector('p-message[severity="info"]');
    expect(noticeEl).toBeTruthy();
    expect(noticeEl.textContent).toContain(
      'Trong chế độ vẽ, nhấp hoặc chạm vào bản đồ để đặt ít nhất ba đỉnh, rồi chọn lại đỉnh đầu tiên để khép kín ranh giới.',
    );
  });

  it('should display geometry validation error box during active editing with invalid geometry', () => {
    hostComponent.isConfigured.set(false);
    hostComponent.isEditing.set(true);
    hostComponent.isDirty.set(false);
    hostComponent.validation.set({
      isValid: false,
      errors: ['Polygon coordinates must contain at least one exterior linear ring.'],
      warnings: [],
    });
    hostFixture.detectChanges();

    const errorEl = hostFixture.nativeElement.querySelector(
      '[data-testid="boundary-validation-error"]',
    );
    expect(errorEl).toBeTruthy();
    expect(errorEl?.textContent?.trim()).toContain('ít nhất một vòng biên ngoài');
  });

  it('should display geometry validation error box when draft is dirty with invalid geometry', () => {
    hostComponent.isConfigured.set(false);
    hostComponent.isEditing.set(false);
    hostComponent.isDirty.set(true);
    hostComponent.validation.set({
      isValid: false,
      errors: ['Polygon coordinates must contain at least one exterior linear ring.'],
      warnings: [],
    });
    hostFixture.detectChanges();

    const errorEl = hostFixture.nativeElement.querySelector(
      '[data-testid="boundary-validation-error"]',
    );
    expect(errorEl).toBeTruthy();
  });

  it('should display geometry validation error box when boundary is configured with invalid geometry', () => {
    hostComponent.isConfigured.set(true);
    hostComponent.isEditing.set(false);
    hostComponent.isDirty.set(false);
    hostComponent.validation.set({
      isValid: false,
      errors: ['Polygon coordinates must contain at least one exterior linear ring.'],
      warnings: [],
    });
    hostFixture.detectChanges();

    const errorEl = hostFixture.nativeElement.querySelector(
      '[data-testid="boundary-validation-error"]',
    );
    expect(errorEl).toBeTruthy();
  });

  it('retains full label without collapsing to p-button-icon-only while saving', () => {
    hostComponent.isEditing.set(true);
    hostComponent.canSave.set(true);
    hostComponent.isSaving.set(true);
    hostFixture.detectChanges();

    const saveBtn = hostFixture.nativeElement.querySelector('[data-testid="boundary-save-btn"]');
    expect(saveBtn instanceof HTMLButtonElement).toBe(true);
    expect(saveBtn?.classList.contains('p-button-loading')).toBe(true);
    expect(saveBtn?.classList.contains('p-button-icon-only')).toBe(false);
    const labelEl = saveBtn?.querySelector('.p-button-label');
    expect(labelEl?.textContent?.trim()).toBe(viCatalog['Save Boundary']);
  });

  it('r14: updates statusBadge in real time across create, edit, dirty, invalid geometry, saving, conflict, unknown outcome, and configured states', () => {
    const readTag = () => {
      const tag = hostFixture.nativeElement.querySelector('[data-testid="boundary-status-tag"]');
      return {
        text: tag?.textContent?.trim(),
        classes: tag?.classList,
      };
    };

    hostComponent.isConfigured.set(false);
    hostComponent.isEditing.set(false);
    hostFixture.detectChanges();
    expect(readTag().text).toBe(viCatalog['Not Configured']);
    expect(readTag().classes?.contains('p-tag-warn')).toBe(true);

    hostComponent.isEditing.set(true);
    hostFixture.detectChanges();
    expect(readTag().text).toBe(viCatalog['Creating']);
    expect(readTag().classes?.contains('p-tag-info')).toBe(true);

    hostComponent.isDirty.set(true);
    hostFixture.detectChanges();
    expect(readTag().text).toBe(viCatalog['Unsaved changes']);
    expect(readTag().classes?.contains('p-tag-warn')).toBe(true);

    hostComponent.validation.set({
      isValid: false,
      errors: ['Polygon coordinates must contain at least one exterior linear ring.'],
      warnings: [],
    });
    hostFixture.detectChanges();
    expect(readTag().text).toBe(viCatalog['Invalid geometry']);
    expect(readTag().classes?.contains('p-tag-danger')).toBe(true);

    hostComponent.validation.set({ isValid: true, errors: [], warnings: [] });
    hostComponent.isSaving.set(true);
    hostFixture.detectChanges();
    expect(readTag().text).toBe(viCatalog['Saving...']);
    expect(readTag().classes?.contains('p-tag-info')).toBe(true);

    hostComponent.isSaving.set(false);
    hostComponent.saveState.set('CONFLICT_409');
    hostFixture.detectChanges();
    expect(readTag().text).toBe(viCatalog['Data Version Conflict']);
    expect(readTag().classes?.contains('p-tag-warn')).toBe(true);

    hostComponent.saveState.set('UNKNOWN_OUTCOME_LOCKED');
    hostFixture.detectChanges();
    expect(readTag().text).toBe(viCatalog['Server Connection Lost']);
    expect(readTag().classes?.contains('p-tag-danger')).toBe(true);

    hostComponent.saveState.set('IDLE');
    hostComponent.isDirty.set(false);
    hostComponent.isConfigured.set(true);
    hostComponent.isEditing.set(true);
    hostFixture.detectChanges();
    expect(readTag().text).toBe(viCatalog['Editing']);

    hostComponent.isEditing.set(false);
    hostFixture.detectChanges();
    expect(readTag().text).toBe(viCatalog['Configured']);
    expect(readTag().classes?.contains('p-tag-success')).toBe(true);
  });

  it('shows Relocate Orchard button when configured in view mode and emits relocate on click', () => {
    hostComponent.isConfigured.set(false);
    hostComponent.isEditing.set(false);
    hostFixture.detectChanges();
    expect(
      hostFixture.nativeElement.querySelector('[data-testid="boundary-relocate-btn"]'),
    ).toBeNull();

    hostComponent.isConfigured.set(true);
    hostFixture.detectChanges();
    const relocateBtn: HTMLButtonElement | null = hostFixture.nativeElement.querySelector(
      '[data-testid="boundary-relocate-btn"]',
    );
    expect(relocateBtn).toBeTruthy();
    relocateBtn?.click();
    hostFixture.detectChanges();
    expect(hostComponent.relocateEmitted).toBe(true);
  });
});
