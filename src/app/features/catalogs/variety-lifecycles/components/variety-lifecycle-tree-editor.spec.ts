import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormArray, FormBuilder } from '@angular/forms';
import { InputProductResponse as InputProductDto } from '@api/models/input-product-response';
import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import { firstValueFrom } from 'rxjs';
import { onTestFinished } from 'vitest';
import {
  buildGrowthStagesFormArray,
  createCareActionFormGroup,
  GrowthStageFormGroup,
} from '@core/variety-lifecycles/utils/variety-lifecycle.util';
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

  it('links the shared seasonal labels and field error to the inputs of the correct row', async () => {
    fixture.componentRef.setInput('nodeErrors', {
      'seasonal-1': { expectedDurationDays: 'Invalid duration' },
    });
    await fixture.whenStable();

    const root: HTMLElement = fixture.nativeElement;
    const addSeasonalStage = Array.from(root.querySelectorAll('button')).find((button) =>
      button.textContent?.includes('Add seasonal stage'),
    );
    if (!addSeasonalStage) throw new Error('The seasonal stage button is missing');
    addSeasonalStage.click();
    await fixture.whenStable();

    const rows = root.querySelectorAll<HTMLElement>('[data-seasonal-stage-uid]');
    expect(rows).toHaveLength(2);
    for (const row of rows) {
      const uid = row.dataset['seasonalStageUid'];
      for (const field of ['vietgap-clause', 'duration']) {
        const id = `seasonal-${uid}-${field}`;
        const label = row.querySelector<HTMLLabelElement>(`app-form-label label[for="${id}"]`);
        const input = row.querySelector<HTMLInputElement>(`input[id="${id}"]`);
        expect(label).toBeTruthy();
        expect(input).toBeTruthy();
        expect(label?.control).toBe(input);
        expect(label?.querySelector('[aria-hidden="true"]')).toBeNull();
      }
    }
    const duration = root.querySelector('#seasonal-seasonal-1-duration');
    const errorId = duration?.getAttribute('aria-describedby');
    expect(errorId).toBe('seasonal-seasonal-1-duration-error');
    expect(root.querySelector(`[id="${errorId}"]`)?.textContent?.trim()).toBe('Invalid duration');
  });

  it('adds and removes growth stages, seasonal stages, and care actions while preserving non-contiguous orders', async () => {
    const historicalStage = stagesArray.at(0);
    const historicalSeason = historicalStage.controls.seasonalStages.at(0);
    historicalStage.controls.stageOrder.setValue(4);
    historicalSeason.controls.stageOrder.setValue(9);
    await fixture.whenStable();
    expect(fixture.nativeElement.querySelectorAll('[data-growth-stage-uid]').length).toBe(1);
    const root: HTMLElement = fixture.nativeElement;
    expect(root.querySelector<HTMLInputElement>('#stage-stage-1-order')?.value).toBe('4');
    expect(root.querySelector<HTMLInputElement>('#seasonal-seasonal-1-order')?.value).toBe('9');

    const addStageBtn: HTMLButtonElement | null =
      Array.from<HTMLButtonElement>(fixture.nativeElement.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Add growth stage'),
      ) ?? null;
    expect(addStageBtn).toBeTruthy();
    addStageBtn?.click();
    await fixture.whenStable();

    expect(stagesArray.length).toBe(2);
    expect(fixture.nativeElement.querySelectorAll('[data-growth-stage-uid]').length).toBe(2);
    expect(stagesArray.at(1).controls.stageOrder.value).toBe(5);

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

    const removeStage = root.querySelector<HTMLButtonElement>(
      'button[aria-label="Remove growth stage"]',
    );
    if (!removeStage) throw new Error('The historical growth stage removal is missing');
    removeStage.click();
    await fixture.whenStable();
    expect(stagesArray.length).toBe(1);
    expect(stagesArray.at(0).controls.stageOrder.value).toBe(7);
  });

  it('places the sole primary outlined growth-stage button after the growth stages', async () => {
    const root: HTMLElement = fixture.nativeElement;
    stagesArray.clear();
    await fixture.whenStable();

    const growthButtons = Array.from(root.querySelectorAll('button')).filter(
      (button) => button.textContent?.trim() === 'Add growth stage',
    );
    expect(growthButtons).toHaveLength(1);
    const [addGrowth] = growthButtons;
    if (!addGrowth) throw new Error('The growth stage button is missing');
    expect(addGrowth.type).toBe('button');
    expect(addGrowth.tabIndex).toBe(0);
    expect(addGrowth.getAttribute('data-p-severity')).toBeNull();
    expect(addGrowth.classList.contains('p-button-outlined')).toBe(true);
    expect(addGrowth.querySelector('.pi-plus')).toBeTruthy();

    addGrowth.click();
    await fixture.whenStable();
    expect(stagesArray.at(0).controls.stageOrder.value).toBe(1);
    stagesArray.at(0).controls.stageName.setValue('Edited growth stage');
    addGrowth.click();
    await fixture.whenStable();

    const growthStages = root.querySelectorAll('[data-growth-stage-uid]');
    expect(growthStages).toHaveLength(2);
    expect(stagesArray.at(0).controls.stageName.value).toBe('Edited growth stage');
    expect(stagesArray.at(1).controls.stageOrder.value).toBe(2);
    expect(
      Array.from(root.querySelectorAll('button')).filter(
        (button) => button.textContent?.trim() === 'Add growth stage',
      ),
    ).toEqual([addGrowth]);
    for (const stage of growthStages) {
      expect(stage.compareDocumentPosition(addGrowth)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    }

    fixture.componentRef.setInput('disabled', true);
    await fixture.whenStable();
    expect(addGrowth.disabled).toBe(true);
    addGrowth.click();
    expect(stagesArray.length).toBe(2);
  });

  it('places each outlined info button after its own seasonal stages and adds to that parent', async () => {
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    const addGrowth = Array.from(root.querySelectorAll('button')).find(
      (button) => button.textContent?.trim() === 'Add growth stage',
    );
    if (!addGrowth) throw new Error('The growth stage button is missing');
    addGrowth.click();
    await fixture.whenStable();

    const [populated, empty] = root.querySelectorAll('[data-growth-stage-uid]');
    if (!populated || !empty) throw new Error('Both growth stages are required');
    const originalSeason = stagesArray.at(0).controls.seasonalStages.at(0);
    originalSeason.controls.stageName.setValue('Edited seasonal stage');

    const removeStarterSeason = empty.querySelector<HTMLButtonElement>(
      'button[aria-label="Remove seasonal stage"]',
    );
    if (!removeStarterSeason) throw new Error('The starter seasonal stage removal is missing');
    removeStarterSeason.click();
    await fixture.whenStable();

    expect(empty.querySelectorAll('[data-seasonal-stage-uid]')).toHaveLength(0);
    for (const parent of [populated, empty]) {
      const seasonalButtons = Array.from(parent.querySelectorAll('button')).filter(
        (button) => button.textContent?.trim() === 'Add seasonal stage',
      );
      expect(seasonalButtons).toHaveLength(1);
      const [addSeasonal] = seasonalButtons;
      if (!addSeasonal) throw new Error('The seasonal stage button is missing');
      expect(addSeasonal.type).toBe('button');
      expect(addSeasonal.tabIndex).toBe(0);
      expect(addSeasonal.classList.contains('p-button-outlined')).toBe(true);
      expect(addSeasonal.querySelector('.pi-plus')).toBeTruthy();
      addSeasonal.click();
      await fixture.whenStable();
      for (const stage of parent.querySelectorAll('[data-seasonal-stage-uid]')) {
        expect
          .soft(stage.compareDocumentPosition(addSeasonal))
          .toBe(Node.DOCUMENT_POSITION_FOLLOWING);
      }
      expect.soft(addSeasonal.getAttribute('data-p-severity')).toBe('info');
    }

    expect(stagesArray.at(0).controls.seasonalStages.length).toBe(2);
    expect(stagesArray.at(1).controls.seasonalStages.length).toBe(1);
    expect(stagesArray.at(1).controls.seasonalStages.at(0).controls.stageOrder.value).toBe(1);
    expect(stagesArray.at(0).controls.seasonalStages.at(0)).toBe(originalSeason);
    expect(originalSeason.controls.stageName.value).toBe('Edited seasonal stage');

    fixture.componentRef.setInput('disabled', true);
    await fixture.whenStable();
    const seasonalButtons = Array.from(root.querySelectorAll('button')).filter(
      (button) => button.textContent?.trim() === 'Add seasonal stage',
    );
    expect(seasonalButtons).toHaveLength(2);
    for (const button of seasonalButtons) {
      expect(button.disabled).toBe(true);
      button.click();
    }
    expect(stagesArray.at(0).controls.seasonalStages.length).toBe(2);
    expect(stagesArray.at(1).controls.seasonalStages.length).toBe(1);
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
    expect(
      root
        .querySelector('app-form-label#action-action-1-material-label label')
        ?.textContent?.trim(),
    ).toBe('Default material');
    expect(second?.getAttribute('aria-labelledby')).toBe('action-action-2-material-label');
    expect(first?.textContent?.trim()).toBe('No default material');
    expect(second?.textContent?.trim()).toBe('Historical material');
    const warning = root.querySelector('[data-care-action-uid="action-2"] p-message');
    expect(warning?.textContent?.trim()).toBe(
      'This material is not in the active catalog. Prohibited',
    );

    first?.click();
    await fixture.whenStable();
    const filter = root.querySelector<HTMLInputElement>('[role="searchbox"]');
    if (!filter) throw new Error('The material search box is missing');
    // PrimeNG ignores a close that comes before the panel has finished opening, and the panel then stays.
    await vi.waitFor(() => expect(filter.closest<HTMLElement>('p-motion')?.style.display).toBe(''));
    expect(filter.getAttribute('aria-label')).toBe('Search by name');
    expect(root.querySelector('[role="option"][aria-label^="Historical material"]')).toBeNull();
    for (const term of ['REG-01', 'Restricted use', 'Catalog']) {
      filter.value = term;
      filter.dispatchEvent(new Event('input', { bubbles: true }));
      await fixture.whenStable();
      // PrimeNG also assigns role="option" to its empty-results message.
      expect(root.querySelectorAll('[role="option"][aria-label]')).toHaveLength(
        term === 'Catalog' ? 1 : 0,
      );
    }
    const prohibited = root.querySelector<HTMLElement>(
      '[role="option"][aria-label="Catalog prohibited material Prohibited"]',
    );
    expect(prohibited?.getAttribute('aria-disabled')).toBe('true');
    prohibited?.click();
    expect(control.value).toBeNull();
    filter.value = 'Restricted';
    filter.dispatchEvent(new Event('input', { bubbles: true }));
    await fixture.whenStable();
    expect(root.querySelectorAll('[role="option"]')).toHaveLength(1);
    const restricted = root.querySelector<HTMLElement>(
      '[role="option"][aria-label="Restricted material REG-01 Restricted use"]',
    );
    expect(restricted).toBeTruthy();
    expect(restricted?.querySelector('small')?.textContent?.trim()).toBe('REG-01');
    expect(restricted?.querySelector('p-tag')?.textContent?.trim()).toBe('Restricted use');
    restricted?.click();
    await fixture.whenStable();
    expect(control.value).toBe('restricted');
    expect(first?.textContent?.trim()).toBe('Restricted material');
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
      'This material is not in the active catalog.':
        'Vật tư này không nằm trong danh mục đang sử dụng.',
    });
    await firstValueFrom(translate.use('vi'));
    await fixture.whenStable();
    expect(first?.textContent?.trim()).toBe('Restricted material');
    expect(second?.textContent?.trim()).toBe('Historical material');
    expect(root.querySelector('[data-care-action-uid="action-1"]')?.textContent).toContain(
      'Pre-harvest interval (days) 7 · Hạn chế có điều kiện',
    );
    expect(warning?.textContent?.trim()).toBe(
      'Vật tư này không nằm trong danh mục đang sử dụng. Cấm sử dụng',
    );

    await vi.waitFor(() => expect(root.querySelector('[role="searchbox"]')).toBeNull());
    const materialPicker = root.querySelector<HTMLElement>(
      '#action-action-1-material[role="combobox"]',
    );
    expect(materialPicker).not.toBeNull();
    materialPicker?.click();
    await vi.waitFor(() => {
      expect(root.querySelector<HTMLInputElement>('[role="searchbox"]')?.value).toBe('');
    });
    expect(
      root.querySelector(
        '[role="option"][aria-label="Restricted material REG-01 Hạn chế có điều kiện"]',
      ),
    ).toBeTruthy();
    const clear = root.querySelector<HTMLElement>(
      '[role="option"][aria-label="Không chọn vật tư mặc định"]',
    );
    expect(clear).toBeTruthy();
    clear?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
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
    expect(
      fixture.nativeElement.querySelector('#action-action-1-cycle-fields')?.hasAttribute('inert'),
    ).toBe(false);
    expect(
      fixture.nativeElement
        .querySelector('#action-action-1-milestone-fields')
        ?.hasAttribute('inert'),
    ).toBe(true);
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
    expect(
      fixture.nativeElement.querySelector('#action-action-1-cycle-fields')?.hasAttribute('inert'),
    ).toBe(true);
    expect(
      fixture.nativeElement
        .querySelector('#action-action-1-milestone-fields')
        ?.hasAttribute('inert'),
    ).toBe(false);

    actionCtrl.controls.milestone.setValue('Blossom open');
    actionCtrl.controls.milestone.markAsTouched();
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
    expect(
      fixture.nativeElement.querySelector('#action-action-1-cycle-fields')?.hasAttribute('inert'),
    ).toBe(false);
    expect(
      fixture.nativeElement
        .querySelector('#action-action-1-milestone-fields')
        ?.hasAttribute('inert'),
    ).toBe(true);
  });

  it('keeps recurrence visibility and server error links scoped to the current row and branch', async () => {
    const actions = stagesArray.at(0).controls.seasonalStages.at(0).controls.careActions;
    actions.push(
      createCareActionFormGroup(new FormBuilder().nonNullable, 'action-2', {
        careType: 'Fertilize',
        recurrence: 'OneTime',
        milestone: 'Blossom',
      }),
    );
    fixture.componentRef.setInput('nodeErrors', {
      'action-1': { cycleIntervalDays: 'Invalid cycle', milestone: 'Inactive milestone' },
      'action-2': { cycleIntervalDays: 'Inactive cycle', milestone: 'Invalid milestone' },
    });
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    expect(root.querySelector('#action-action-1-cycle-fields')?.hasAttribute('inert')).toBe(false);
    expect(root.querySelector('#action-action-1-milestone-fields')?.hasAttribute('inert')).toBe(
      true,
    );
    expect(root.querySelector('#action-action-2-cycle-fields')?.hasAttribute('inert')).toBe(true);
    expect(root.querySelector('#action-action-2-milestone-fields')?.hasAttribute('inert')).toBe(
      false,
    );
    expect(root.querySelector('#action-action-1-cycle')?.getAttribute('aria-describedby')).toBe(
      'action-action-1-cycle-error',
    );
    expect(root.querySelector('#action-action-2-milestone')?.getAttribute('aria-describedby')).toBe(
      'action-action-2-milestone-error',
    );
    expect(root.querySelector('#action-action-1-milestone-error')).toBeNull();
    expect(root.querySelector('#action-action-2-cycle-error')).toBeNull();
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
