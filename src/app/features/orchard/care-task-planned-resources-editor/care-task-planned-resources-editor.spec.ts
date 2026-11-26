import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormArray, NonNullableFormBuilder } from '@angular/forms';
import { AppMissingTranslationHandler } from '@core/i18n/app-missing-translation.handler';
import { MissingTranslationHandler, provideTranslateService } from '@ngx-translate/core';
import { PlannedResourceRowErrors } from '../models/care-task.model';
import {
  InventoryItemLookupOption,
  LookupCollectionState,
} from '../models/variety-lifecycle.model';
import { buildPlannedResourcesFormArray, PlannedResourceFormGroup } from '../utils/care-task.util';
import { CareTaskPlannedResourcesEditor } from './care-task-planned-resources-editor';

const ITEM_1: InventoryItemLookupOption = {
  id: '11111111-1111-1111-1111-111111111111',
  name: 'NPK 16-16-8',
  stockUnitName: 'kg',
  label: 'NPK 16-16-8 (kg)',
};

const ITEM_2: InventoryItemLookupOption = {
  id: '22222222-2222-2222-2222-222222222222',
  name: 'Bio Fungicide',
  stockUnitName: 'L',
  label: 'Bio Fungicide (L)',
};

const ITEM_RETIRED: InventoryItemLookupOption = {
  id: '33333333-3333-3333-3333-333333333333',
  name: 'Legacy Fertilizer',
  stockUnitName: 'kg',
  label: 'Legacy Fertilizer (kg)',
  retired: true,
};

@Component({
  standalone: true,
  imports: [CareTaskPlannedResourcesEditor],
  template: `
    <app-care-task-planned-resources-editor
      [resourcesArray]="resourcesArray()"
      [inventoryLookup]="inventoryLookup()"
      [serverErrors]="serverErrors()"
      [submitted]="submitted()"
      [disabled]="disabled()"
      (retryInventory)="retryCount.set(retryCount() + 1)"
      (changed)="changeCount.set(changeCount() + 1)"
    />
  `,
})
class TestHostComponent {
  readonly resourcesArray = signal<FormArray<PlannedResourceFormGroup>>(
    new FormArray<PlannedResourceFormGroup>([]),
  );
  readonly inventoryLookup = signal<LookupCollectionState<InventoryItemLookupOption>>({
    options: [ITEM_1, ITEM_2],
    loading: false,
    failed: false,
    truncated: false,
    loaded: true,
  });
  readonly serverErrors = signal<PlannedResourceRowErrors>({});
  readonly submitted = signal(false);
  readonly disabled = signal(false);
  readonly retryCount = signal(0);
  readonly changeCount = signal(0);
}

describe('CareTaskPlannedResourcesEditor', () => {
  let fixture: ComponentFixture<TestHostComponent>;
  let host: TestHostComponent;
  let fb: NonNullableFormBuilder;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [TestHostComponent],
      providers: [
        provideTranslateService({
          missingTranslationHandler: {
            provide: MissingTranslationHandler,
            useClass: AppMissingTranslationHandler,
          },
        }),
      ],
    }).compileComponents();

    fb = TestBed.inject(NonNullableFormBuilder);
    fixture = TestBed.createComponent(TestHostComponent);
    host = fixture.componentInstance;
    host.resourcesArray.set(buildPlannedResourcesFormArray(fb, [], () => 'uid-init'));
    fixture.detectChanges();
  });

  /**
   * Returns the nested `CareTaskPlannedResourcesEditor` component instance for assertions.
   *
   * @returns {CareTaskPlannedResourcesEditor} Child editor instance.
   */
  function getEditor(): CareTaskPlannedResourcesEditor {
    const instance: unknown = fixture.debugElement.children[0].componentInstance;
    if (!(instance instanceof CareTaskPlannedResourcesEditor)) {
      throw new Error('Expected CareTaskPlannedResourcesEditor child component.');
    }
    return instance;
  }

  it('adds and removes rows while updating signals and emitting change notifications', () => {
    expect(fixture.nativeElement.textContent).toContain('No planned resources added.');

    const editor = getEditor();
    editor.addResourceRow();
    fixture.detectChanges();

    expect(host.resourcesArray().length).toBe(1);
    expect(editor.rows()).toHaveLength(1);
    expect(host.changeCount()).toBe(1);
    expect(fixture.nativeElement.textContent).not.toContain('No planned resources added.');

    editor.removeResourceRow(0);
    fixture.detectChanges();

    expect(host.resourcesArray().length).toBe(0);
    expect(host.changeCount()).toBe(2);
    expect(fixture.nativeElement.textContent).toContain('No planned resources added.');
  });

  it('validates duplicate inventory items across sibling rows and clears sibling error on removal', () => {
    const arr = buildPlannedResourcesFormArray(
      fb,
      [
        { uid: 'r-1', inventoryItemId: ITEM_1.id, plannedQuantity: 2 },
        { uid: 'r-2', inventoryItemId: ITEM_2.id, plannedQuantity: 1 },
      ],
      () => 'r-auto',
    );
    host.resourcesArray.set(arr);
    host.submitted.set(true);
    fixture.detectChanges();

    const row1 = arr.at(0);
    const row2 = arr.at(1);
    expect(row1.controls.inventoryItemId.errors).toBeNull();
    expect(row2.controls.inventoryItemId.errors).toBeNull();

    row2.controls.inventoryItemId.setValue(ITEM_1.id);
    fixture.detectChanges();

    expect(row1.controls.inventoryItemId.hasError('duplicateInventoryItem')).toBe(true);
    expect(row2.controls.inventoryItemId.hasError('duplicateInventoryItem')).toBe(true);
    expect(fixture.nativeElement.textContent).toContain(
      'Each planned resource can only be listed once.',
    );

    const editor = getEditor();
    editor.removeResourceRow(1);
    fixture.detectChanges();

    expect(row1.controls.inventoryItemId.hasError('duplicateInventoryItem')).toBe(false);
    expect(fixture.nativeElement.textContent).not.toContain(
      'Each planned resource can only be listed once.',
    );
  });

  it('displays required and decimal/positive quantity validation errors when submitted', () => {
    const arr = buildPlannedResourcesFormArray(
      fb,
      [{ uid: 'r-qty', inventoryItemId: ITEM_1.id, plannedQuantity: 0 }],
      () => 'r-auto',
    );
    host.resourcesArray.set(arr);
    host.submitted.set(true);
    fixture.detectChanges();

    expect(arr.at(0).controls.plannedQuantity.hasError('invalidQuantity')).toBe(true);
    expect(fixture.nativeElement.textContent).toContain(
      'Planned quantity must be greater than 0 and have at most 4 decimal places.',
    );
    expect(fixture.nativeElement.textContent).toContain('kg');

    arr.at(0).controls.plannedQuantity.setValue(1.12345);
    fixture.detectChanges();
    expect(arr.at(0).controls.plannedQuantity.hasError('invalidQuantity')).toBe(true);

    arr.at(0).controls.plannedQuantity.setValue(1.25);
    fixture.detectChanges();
    expect(arr.at(0).controls.plannedQuantity.errors).toBeNull();
  });

  it('renders server errors mapped by stable row uid and supports retired option metadata', () => {
    host.inventoryLookup.set({
      options: [ITEM_1, ITEM_RETIRED],
      loading: false,
      failed: false,
      truncated: true,
      loaded: true,
    });
    const arr = buildPlannedResourcesFormArray(
      fb,
      [{ uid: 'r-srv', inventoryItemId: ITEM_RETIRED.id, plannedQuantity: 3 }],
      () => 'r-auto',
    );
    host.resourcesArray.set(arr);
    host.serverErrors.set({
      'r-srv': {
        _row: 'Insufficient stock.',
        inventoryItemId: 'Invalid inventory item.',
        plannedQuantity: 'Quantity exceeds maximum.',
      },
    });
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent;
    expect(text).toContain('Insufficient stock.');
    expect(text).toContain('Invalid inventory item.');
    expect(text).toContain('Quantity exceeds maximum.');
    expect(text).toContain(
      'The inventory item list exceeded the maximum page size and may be incomplete.',
    );
    expect(getEditor().selectedUnit(arr.at(0))).toBe('kg');
  });

  it('emits retryInventory on failed lookup and locks rows when disabled', () => {
    host.inventoryLookup.set({
      options: [],
      loading: false,
      failed: true,
      truncated: false,
      loaded: false,
    });
    const arr = buildPlannedResourcesFormArray(
      fb,
      [{ uid: 'r-dis', inventoryItemId: ITEM_1.id, plannedQuantity: 2 }],
      () => 'r-auto',
    );
    host.resourcesArray.set(arr);
    fixture.detectChanges();

    const editor = getEditor();
    editor.onRetryInventory();
    expect(host.retryCount()).toBe(1);

    host.disabled.set(true);
    fixture.detectChanges();

    expect(arr.disabled).toBe(true);
    editor.addResourceRow();
    editor.removeResourceRow(0);
    expect(host.resourcesArray().length).toBe(1);
  });
});
