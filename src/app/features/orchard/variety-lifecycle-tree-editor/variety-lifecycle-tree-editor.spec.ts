import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormArray, FormBuilder } from '@angular/forms';
import { provideTranslateService } from '@ngx-translate/core';
import { buildGrowthStagesFormArray, GrowthStageFormGroup } from '../utils/variety-lifecycle.util';
import { VarietyLifecycleTreeEditor } from './variety-lifecycle-tree-editor';

describe('VarietyLifecycleTreeEditor', () => {
  let fixture: ComponentFixture<VarietyLifecycleTreeEditor>;
  let stagesArray: FormArray<GrowthStageFormGroup>;
  let uidCounter = 0;

  /**
   * Deterministic client node UID factory for tree editor tests.
   *
   * @returns {string} Unique UID string.
   */
  const nextUid = (): string => `node-${++uidCounter}`;

  beforeEach(async () => {
    uidCounter = 0;
    const fb = new FormBuilder().nonNullable;
    stagesArray = buildGrowthStagesFormArray(
      fb,
      [
        {
          uid: 'stage-1',
          stageOrder: 1,
          stageName: 'Vegetative',
          technicalGuidance: '',
          seasonalStages: [
            {
              uid: 'seasonal-1',
              stageOrder: 1,
              stageName: 'Early shoot',
              careActions: [
                {
                  uid: 'action-1',
                  careType: 'Fertilize',
                  recurrence: 'Recurring',
                  cycleIntervalDays: 10,
                  milestone: '',
                  defaultInventoryItemId: null,
                  defaultQuantity: 2.5,
                  instructions: '',
                },
              ],
            },
          ],
        },
      ],
      nextUid,
    );

    await TestBed.configureTestingModule({
      imports: [VarietyLifecycleTreeEditor],
      providers: [provideTranslateService()],
    }).compileComponents();

    fixture = TestBed.createComponent(VarietyLifecycleTreeEditor);
    fixture.componentRef.setInput('stagesArray', stagesArray);
    fixture.componentRef.setInput('createUid', nextUid);
    fixture.componentRef.setInput('inventoryOptions', [
      { id: 'item-1', name: 'NPK', stockUnitName: 'kg', label: 'NPK (kg)' },
      {
        id: 'item-ret',
        name: 'Legacy Spray',
        stockUnitName: 'L',
        label: 'Legacy Spray (L)',
        retired: true,
      },
    ]);
  });

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('adds and removes growth stages, seasonal stages, and care actions while preserving non-contiguous orders', async () => {
    await fixture.whenStable();
    expect(fixture.nativeElement.querySelectorAll('[data-growth-stage-uid]').length).toBe(1);

    const addStageBtn: HTMLButtonElement | null =
      Array.from<HTMLButtonElement>(fixture.nativeElement.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Add growth stage'),
      ) ?? null;
    expect(addStageBtn).toBeTruthy();
    addStageBtn?.click();
    await fixture.whenStable();

    expect(stagesArray.length).toBe(2);
    expect(fixture.nativeElement.querySelectorAll('[data-growth-stage-uid]').length).toBe(2);
    expect(stagesArray.at(1).controls.stageOrder.value).toBe(2);

    stagesArray.at(1).controls.stageOrder.setValue(7);
    stagesArray.controls.forEach((c) => c.controls.stageOrder.updateValueAndValidity());
    expect(stagesArray.at(1).controls.stageOrder.valid).toBe(true);

    const addCareBtn: HTMLButtonElement | null =
      Array.from<HTMLButtonElement>(fixture.nativeElement.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Add care action'),
      ) ?? null;
    addCareBtn?.click();
    await fixture.whenStable();
    expect(stagesArray.at(0).controls.seasonalStages.at(0).controls.careActions.length).toBe(2);

    const removeButtons = Array.from<HTMLButtonElement>(
      fixture.nativeElement.querySelectorAll('button[aria-label="Remove care action"]'),
    );
    expect(removeButtons.length).toBe(2);
    removeButtons[1]?.click();
    await fixture.whenStable();
    expect(stagesArray.at(0).controls.seasonalStages.at(0).controls.careActions.length).toBe(1);
  });

  it('switches Recurring <-> OneTime via SelectButton, clearing opposing control and toggling DOM field', async () => {
    await fixture.whenStable();

    const actionCtrl = stagesArray.at(0).controls.seasonalStages.at(0).controls.careActions.at(0);
    expect(fixture.nativeElement.querySelector('#action-action-1-cycle')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('#action-action-1-milestone')).toBeNull();
    expect(actionCtrl.controls.cycleIntervalDays.value).toBe(10);

    const oneTimeBtn = Array.from<HTMLElement>(
      fixture.nativeElement.querySelectorAll(
        '[data-care-action-uid="action-1"] p-selectbutton [role="button"]',
      ),
    ).find((btn) => btn.textContent?.includes('One-time'));
    expect(oneTimeBtn).toBeTruthy();
    oneTimeBtn?.click();
    await fixture.whenStable();

    expect(actionCtrl.controls.recurrence.value).toBe('OneTime');
    expect(actionCtrl.controls.cycleIntervalDays.value).toBeNull();
    expect(actionCtrl.controls.cycleIntervalDays.disabled).toBe(true);
    expect(fixture.nativeElement.querySelector('#action-action-1-cycle')).toBeNull();
    expect(fixture.nativeElement.querySelector('#action-action-1-milestone')).toBeTruthy();

    actionCtrl.controls.milestone.setValue('Blossom open');
    const recurringBtn = Array.from<HTMLElement>(
      fixture.nativeElement.querySelectorAll(
        '[data-care-action-uid="action-1"] p-selectbutton [role="button"]',
      ),
    ).find((btn) => btn.textContent?.includes('Recurring'));
    recurringBtn?.click();
    await fixture.whenStable();

    expect(actionCtrl.controls.recurrence.value).toBe('Recurring');
    expect(actionCtrl.controls.milestone.value).toBe('');
    expect(actionCtrl.controls.milestone.disabled).toBe(true);
    expect(fixture.nativeElement.querySelector('#action-action-1-cycle')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('#action-action-1-milestone')).toBeNull();
  });

  it('does not show validation errors when untouched/pristine and displays p-message with ARIA links when touched or submitted', async () => {
    await fixture.whenStable();

    const nameInput: HTMLInputElement | null =
      fixture.nativeElement.querySelector('#stage-stage-1-name');
    expect(nameInput).toBeTruthy();
    stagesArray.at(0).controls.stageName.setValue('   ');
    await fixture.whenStable();

    expect(fixture.nativeElement.querySelector('#stage-stage-1-name-error')).toBeNull();

    fixture.componentRef.setInput('submitted', true);
    await fixture.whenStable();

    const errorEl: HTMLElement | null = fixture.nativeElement.querySelector(
      '#stage-stage-1-name-error',
    );
    expect(errorEl).toBeTruthy();
    expect(errorEl?.textContent).toContain('Growth stage name is required.');
    expect(nameInput?.getAttribute('aria-invalid')).toBe('true');
    expect(nameInput?.getAttribute('aria-describedby')).toBe('stage-stage-1-name-error');
  });

  it('renders node-scoped server errors and emits retryInventory and nodeFieldEdited events', async () => {
    const editedEvents: { uid: string; field: string }[] = [];
    const retryEvents: boolean[] = [];
    fixture.componentInstance.nodeFieldEdited.subscribe((ev) => editedEvents.push(ev));
    fixture.componentInstance.retryInventory.subscribe(() => retryEvents.push(true));

    fixture.componentRef.setInput('inventoryFailed', true);
    fixture.componentRef.setInput('nodeErrors', {
      'action-1': {
        milestone:
          'One-time care actions require a milestone (up to 150 characters) and must not set a cycle interval.',
      },
      'stage-1': {
        seasonalStages: 'At least one growth stage must contain at least one seasonal stage.',
      },
    });
    await fixture.whenStable();

    expect(fixture.nativeElement.textContent).toContain("Couldn't load default inventory items.");
    expect(fixture.nativeElement.textContent).toContain(
      'At least one growth stage must contain at least one seasonal stage.',
    );

    const retryBtn = Array.from<HTMLButtonElement>(
      fixture.nativeElement.querySelectorAll('button'),
    ).find((b) => b.textContent?.includes('Try again'));
    retryBtn?.click();
    expect(retryEvents).toEqual([true]);

    const nameInput: HTMLInputElement | null =
      fixture.nativeElement.querySelector('#stage-stage-1-name');
    nameInput?.dispatchEvent(new Event('input'));
    expect(editedEvents).toContainEqual({ uid: 'stage-1', field: 'stageName' });
  });
});
