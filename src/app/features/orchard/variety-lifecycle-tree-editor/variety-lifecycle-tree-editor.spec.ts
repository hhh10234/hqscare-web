import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormArray, FormBuilder } from '@angular/forms';
import { InputProductDto } from '@api/models/input-product-dto';
import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import { firstValueFrom } from 'rxjs';
import { onTestFinished } from 'vitest';
import {
  buildGrowthStagesFormArray,
  createCareActionFormGroup,
  GrowthStageFormGroup,
} from '../utils/variety-lifecycle.util';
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
                  defaultInputProductId: null,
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

  it('selects and clears a material on one action while preserving another action’s historical material', async () => {
    if (!Element.prototype.scrollIntoView) {
      Element.prototype.scrollIntoView = vi.fn();
      onTestFinished(() => {
        Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
      });
    }

    const actions = stagesArray.at(0).controls.seasonalStages.at(0).controls.careActions;
    const historicalAction = createCareActionFormGroup(new FormBuilder().nonNullable, 'action-2', {
      defaultInputProductId: 'historical',
      existingProductName: 'Historical material',
      existingProductStatus: 'Prohibited',
    });
    actions.push(historicalAction);
    const product = {
      activeIngredient: null,
      brand: null,
      category: 'Fertilizer',
      manufacturer: null,
      purchasePackage: 'Bag',
      rowVersion: 'version',
      status: 'Active',
    } satisfies Partial<InputProductDto>;
    fixture.componentRef.setInput('products', [
      {
        ...product,
        id: 'restricted',
        productName: 'Restricted material',
        registrationCode: 'REG-01',
        vietGapPermittedStatus: 'Restricted',
        preHarvestIntervalDays: 7,
        usageRestrictionNote: 'Apply once',
      },
      {
        ...product,
        id: 'prohibited',
        productName: 'Catalog prohibited material',
        vietGapPermittedStatus: 'Prohibited',
      },
    ] satisfies InputProductDto[]);
    const translate = TestBed.inject(TranslateService);
    await firstValueFrom(translate.use('en'));
    await fixture.whenStable();

    const root: HTMLElement = fixture.nativeElement;
    const first = root.querySelector<HTMLElement>('#action-action-1-material[role="combobox"]');
    const second = root.querySelector<HTMLElement>('#action-action-2-material[role="combobox"]');
    const control = actions.at(0).controls.defaultInputProductId;
    expect(first?.getAttribute('aria-labelledby')).toBe('action-action-1-material-label');
    expect(root.querySelector('#action-action-1-material-label')?.textContent?.trim()).toBe(
      'Default material',
    );
    expect(first?.textContent?.trim()).toBe('No default material');
    expect(second?.textContent?.trim()).toBe('Historical material Prohibited');

    first?.click();
    await fixture.whenStable();
    const prohibited = root.querySelector<HTMLElement>(
      '[role="option"][aria-label="Catalog prohibited material Prohibited"]',
    );
    expect(prohibited?.getAttribute('aria-disabled')).toBe('true');
    prohibited?.click();
    expect(control.value).toBeNull();
    expect(root.querySelector('[role="option"][aria-label^="Historical material"]')).toBeNull();
    const restricted = root.querySelector<HTMLElement>(
      '[role="option"][aria-label="Restricted material REG-01 Restricted use"]',
    );
    expect(restricted).toBeTruthy();
    restricted?.click();
    await fixture.whenStable();
    expect(control.value).toBe('restricted');
    expect(root.querySelector('[data-care-action-uid="action-1"]')?.textContent).toContain(
      'Pre-harvest interval (days) 7',
    );
    expect(root.querySelector('[data-care-action-uid="action-1"]')?.textContent).toContain(
      'Apply once',
    );
    expect(historicalAction.controls.defaultInputProductId.value).toBe('historical');

    translate.setTranslation('vi', {
      'No default material': 'Không chọn vật tư mặc định',
      'Restricted use': 'Hạn chế có điều kiện',
      Prohibited: 'Cấm sử dụng',
    });
    await firstValueFrom(translate.use('vi'));
    await fixture.whenStable();
    expect(first?.textContent?.trim()).toBe('Restricted material REG-01 Hạn chế có điều kiện');
    expect(second?.textContent?.trim()).toBe('Historical material Cấm sử dụng');

    first?.click();
    await fixture.whenStable();
    const clear = root.querySelector<HTMLElement>(
      '[role="option"][aria-label="Không chọn vật tư mặc định"]',
    );
    expect(clear).toBeTruthy();
    clear?.click();
    await fixture.whenStable();
    expect(control.value).toBeNull();
    expect(first?.textContent?.trim()).toBe('Không chọn vật tư mặc định');
    expect(root.querySelector('[data-care-action-uid="action-1"]')?.textContent).not.toContain(
      'Apply once',
    );
    expect(historicalAction.controls.defaultInputProductId.value).toBe('historical');
  });

  it('selects an enforcement enum value and updates its accessible label when the language changes', async () => {
    if (!Element.prototype.scrollIntoView) {
      Element.prototype.scrollIntoView = vi.fn();
      onTestFinished(() => {
        Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
      });
    }
    const translate = TestBed.inject(TranslateService);
    await firstValueFrom(translate.use('en'));
    await fixture.whenStable();

    const root: HTMLElement = fixture.nativeElement;
    const enforcement = root.querySelector<HTMLElement>(
      '#action-action-1-enforcement[role="combobox"]',
    );
    if (!enforcement) throw new Error('Enforcement level combobox is missing');
    expect(enforcement.getAttribute('aria-labelledby')).toBe('action-action-1-enforcement-label');
    enforcement.click();
    await fixture.whenStable();
    root.querySelector<HTMLElement>('[role="option"][aria-label="Advisory"]')?.click();
    await fixture.whenStable();

    const action = stagesArray.at(0).controls.seasonalStages.at(0).controls.careActions.at(0);
    expect(action.controls.enforcementLevel.value).toBe('Advisory');
    expect(enforcement.textContent?.trim()).toBe('Advisory');
    translate.setTranslation('vi', { Advisory: 'Tham khảo' });
    await firstValueFrom(translate.use('vi'));
    await fixture.whenStable();
    expect(enforcement.textContent?.trim()).toBe('Tham khảo');
    expect(action.controls.enforcementLevel.value).toBe('Advisory');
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

  it('renders node-scoped server errors and emits nodeFieldEdited events', async () => {
    const editedEvents: { uid: string; field: string }[] = [];
    fixture.componentInstance.nodeFieldEdited.subscribe((ev) => editedEvents.push(ev));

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

    expect(fixture.nativeElement.textContent).toContain(
      'At least one growth stage must contain at least one seasonal stage.',
    );

    const nameInput: HTMLInputElement | null =
      fixture.nativeElement.querySelector('#stage-stage-1-name');
    nameInput?.dispatchEvent(new Event('input'));
    expect(editedEvents).toContainEqual({ uid: 'stage-1', field: 'stageName' });
  });
});
