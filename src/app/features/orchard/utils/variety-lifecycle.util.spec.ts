import { FormBuilder } from '@angular/forms';
import { FruitTypeDto } from '@api/models/fruit-type-dto';
import { InventoryItemDto } from '@api/models/inventory-item-dto';
import { LifecycleStageDto } from '@api/models/lifecycle-stage-dto';
import { VarietyDto } from '@api/models/variety-dto';
import {
  buildGrowthStagesFormArray,
  buildVarietyLifecyclesPagedQuery,
  compareLifecycleVersions,
  createCareActionFormGroup,
  createGrowthStageFormGroup,
  createSeasonalStageFormGroup,
  detailStagesToDrafts,
  extractLifecycleDraftAndSnapshot,
  findDuplicateStageOrders,
  formatCalendarDateDisplay,
  isEffectiveDateOnOrAfter,
  isPositiveInt32,
  isValidDefaultQuantity,
  mapGrowthStagesToInput,
  mergeInventoryItemOptions,
  parseCalendarDateInput,
  syncCareActionRecurrenceControls,
  toCreateVarietyLifecycleCommand,
  toFruitTypeLookupOptions,
  toInventoryItemLookupOptions,
  toUpdateVarietyLifecycleRequest,
  toVarietyLookupOptions,
  validateLifecycleStagePresence,
} from './variety-lifecycle.util';

describe('variety-lifecycle.util', () => {
  describe('buildVarietyLifecyclesPagedQuery', () => {
    it('omits null or blank varietyId and converts 0-based pageIndex to 1-based pageNumber', () => {
      expect(buildVarietyLifecyclesPagedQuery(null, 0, 12)).toEqual({
        pageNumber: 1,
        pageSize: 12,
      });
      expect(buildVarietyLifecyclesPagedQuery('   ', 2, 25)).toEqual({
        pageNumber: 3,
        pageSize: 25,
      });
      expect(
        buildVarietyLifecyclesPagedQuery('11111111-1111-4111-8111-111111111111', 1, 50),
      ).toEqual({
        varietyId: '11111111-1111-4111-8111-111111111111',
        pageNumber: 2,
        pageSize: 50,
      });
    });
  });

  describe('calendar date helpers', () => {
    it('formats YYYY-MM-DD calendar strings without timezone shifts and rejects invalid dates', () => {
      expect(formatCalendarDateDisplay('2026-03-15')).toBe('15/03/2026');
      expect(formatCalendarDateDisplay('2026-02-30')).toBe('—');
      expect(formatCalendarDateDisplay(null)).toBe('—');
      expect(formatCalendarDateDisplay(undefined)).toBe('—');
    });

    it('parses valid calendar date strings at local midnight', () => {
      const parsed = parseCalendarDateInput('2026-11-26');
      expect(parsed).toBeInstanceOf(Date);
      expect(parsed?.getFullYear()).toBe(2026);
      expect(parsed?.getMonth()).toBe(10);
      expect(parsed?.getDate()).toBe(26);
      expect(parseCalendarDateInput('2026-02-29')).toBeNull();
    });

    it('validates effective date on or after baseline version effectiveDate', () => {
      expect(isEffectiveDateOnOrAfter(new Date(2026, 10, 25), '2026-11-26')).toBe(false);
      expect(isEffectiveDateOnOrAfter(new Date(2026, 10, 26), '2026-11-26')).toBe(true);
      expect(isEffectiveDateOnOrAfter(new Date(2026, 10, 27), '2026-11-26')).toBe(true);
      expect(isEffectiveDateOnOrAfter(null, '2026-11-26')).toBe(true);
    });
  });

  describe('numeric and stage order validations', () => {
    it('validates positive Int32 stageOrder and cycleIntervalDays', () => {
      expect(isPositiveInt32(1)).toBe(true);
      expect(isPositiveInt32(25)).toBe(true);
      expect(isPositiveInt32(0)).toBe(false);
      expect(isPositiveInt32(-3)).toBe(false);
      expect(isPositiveInt32(1.5)).toBe(false);
      expect(isPositiveInt32(2_147_483_648)).toBe(false);
      expect(isPositiveInt32('1')).toBe(false);
    });

    it('allows non-contiguous positive stage orders and detects duplicates', () => {
      expect(Array.from(findDuplicateStageOrders([1, 3, 10, 42]))).toEqual([]);
      expect(Array.from(findDuplicateStageOrders([2, 5, 2, null, 5]))).toEqual([2, 5]);
    });

    it('validates optional defaultQuantity (> 0, < 1e14, max 4 decimals)', () => {
      expect(isValidDefaultQuantity(null)).toBe(true);
      expect(isValidDefaultQuantity(undefined)).toBe(true);
      expect(isValidDefaultQuantity(0.0001)).toBe(true);
      expect(isValidDefaultQuantity(12.3456)).toBe(true);
      expect(isValidDefaultQuantity(0)).toBe(false);
      expect(isValidDefaultQuantity(-2)).toBe(false);
      expect(isValidDefaultQuantity(1.12345)).toBe(false);
      expect(isValidDefaultQuantity(100_000_000_000_000)).toBe(false);
      expect(isValidDefaultQuantity(Number.NaN)).toBe(false);
    });

    it('requires at least one growth stage and at least one seasonal stage overall', () => {
      expect(validateLifecycleStagePresence([])).toBe('At least one growth stage is required.');
      expect(validateLifecycleStagePresence([{ seasonalStages: [] }])).toBe(
        'At least one growth stage must contain at least one seasonal stage.',
      );
      expect(
        validateLifecycleStagePresence([{ seasonalStages: [] }, { seasonalStages: [{}] }]),
      ).toBeNull();
    });
  });

  describe('reactive form tree and conditional recurrence rules', () => {
    const fb = new FormBuilder().nonNullable;

    it('toggles Recurring and OneTime conditional controls while resetting opposing values', () => {
      const actionForm = createCareActionFormGroup(fb, 'act-1', {
        careType: 'Watering',
        recurrence: 'Recurring',
        cycleIntervalDays: 7,
      });

      expect(actionForm.controls.cycleIntervalDays.enabled).toBe(true);
      expect(actionForm.controls.milestone.disabled).toBe(true);
      expect(actionForm.valid).toBe(true);

      actionForm.controls.recurrence.setValue('OneTime');
      syncCareActionRecurrenceControls(actionForm, 'OneTime');

      expect(actionForm.controls.cycleIntervalDays.value).toBeNull();
      expect(actionForm.controls.cycleIntervalDays.disabled).toBe(true);
      expect(actionForm.controls.milestone.enabled).toBe(true);
      expect(actionForm.controls.milestone.invalid).toBe(true);

      actionForm.controls.milestone.setValue('Flowering day 10');
      expect(actionForm.valid).toBe(true);

      actionForm.controls.recurrence.setValue('Recurring');
      syncCareActionRecurrenceControls(actionForm, 'Recurring');

      expect(actionForm.controls.milestone.value).toBe('');
      expect(actionForm.controls.milestone.disabled).toBe(true);
      expect(actionForm.controls.cycleIntervalDays.enabled).toBe(true);
      expect(actionForm.controls.cycleIntervalDays.invalid).toBe(true);

      actionForm.controls.cycleIntervalDays.setValue(14);
      expect(actionForm.valid).toBe(true);
    });

    it('rejects duplicate seasonal orders within one growth stage while permitting identical orders across distinct growth stages', () => {
      const growthStages = buildGrowthStagesFormArray(
        fb,
        [
          {
            uid: 'g1',
            stageOrder: 1,
            stageName: 'Vegetative',
            technicalGuidance: '',
            seasonalStages: [
              { uid: 's1', stageOrder: 1, stageName: 'Early', careActions: [] },
              { uid: 's2', stageOrder: 1, stageName: 'Late', careActions: [] },
            ],
          },
          {
            uid: 'g2',
            stageOrder: 3,
            stageName: 'Fruiting',
            technicalGuidance: '',
            seasonalStages: [{ uid: 's3', stageOrder: 1, stageName: 'Harvest', careActions: [] }],
          },
        ],
        () => 'uid',
      );

      const g1Seasonal = growthStages.at(0).controls.seasonalStages;
      expect(g1Seasonal.at(0).controls.stageOrder.hasError('duplicateStageOrder')).toBe(true);
      expect(g1Seasonal.at(1).controls.stageOrder.hasError('duplicateStageOrder')).toBe(true);

      const g2Seasonal = growthStages.at(1).controls.seasonalStages;
      expect(g2Seasonal.at(0).controls.stageOrder.valid).toBe(true);
    });

    it('validates duplicate growth stage orders without rejecting non-contiguous positive orders', () => {
      let counter = 0;
      /**
       * Creates deterministic UIDs for test rows.
       *
       * @returns {string} Unique node key.
       */
      const nextUid = (): string => `n-${++counter}`;

      const orders = [2, 5];
      const stageA = createGrowthStageFormGroup(fb, 'g1', () => orders, nextUid, {
        stageOrder: 2,
        stageName: 'Stage 2',
      });
      const stageB = createGrowthStageFormGroup(fb, 'g2', () => orders, nextUid, {
        stageOrder: 5,
        stageName: 'Stage 5',
      });
      expect(stageA.controls.stageOrder.valid).toBe(true);
      expect(stageB.controls.stageOrder.valid).toBe(true);

      orders[1] = 2;
      stageB.controls.stageOrder.setValue(2);
      stageA.controls.stageOrder.updateValueAndValidity();
      expect(stageA.controls.stageOrder.hasError('duplicateStageOrder')).toBe(true);
      expect(stageB.controls.stageOrder.hasError('duplicateStageOrder')).toBe(true);
    });

    it('serializes Create and Update commands preserving arrays, CalendarDate, and null conditional fields', () => {
      const stagesArray = fb.array([
        createGrowthStageFormGroup(
          fb,
          'g1',
          () => [2],
          () => 'x',
          {
            stageOrder: 2,
            stageName: '  Vegetative  ',
            technicalGuidance: '   ',
            seasonalStages: [
              {
                uid: 's1',
                stageOrder: 1,
                stageName: '  Spring  ',
                careActions: [
                  {
                    uid: 'a1',
                    careType: '  Prune  ',
                    recurrence: 'OneTime',
                    cycleIntervalDays: 99,
                    milestone: '  First bud  ',
                    defaultInventoryItemId: null,
                    defaultQuantity: null,
                    instructions: '   ',
                  },
                ],
              },
            ],
          },
        ),
      ]);

      const { drafts, snapshot } = extractLifecycleDraftAndSnapshot(stagesArray);
      expect(snapshot.stages).toEqual([
        { uid: 'g1', seasonalStages: [{ uid: 's1', careActions: [{ uid: 'a1' }] }] },
      ]);

      const createPayload = toCreateVarietyLifecycleCommand(
        '22222222-2222-4222-8222-222222222222',
        new Date(2026, 10, 26),
        drafts,
      );
      expect(createPayload).toEqual({
        varietyId: '22222222-2222-4222-8222-222222222222',
        effectiveDate: '2026-11-26',
        stages: [
          {
            stageOrder: 2,
            stageName: 'Vegetative',
            technicalGuidance: null,
            seasonalStages: [
              {
                stageOrder: 1,
                stageName: 'Spring',
                careActions: [
                  {
                    careType: 'Prune',
                    recurrence: 'OneTime',
                    cycleIntervalDays: null,
                    milestone: 'First bud',
                    defaultInventoryItemId: null,
                    defaultQuantity: null,
                    instructions: null,
                  },
                ],
              },
            ],
          },
        ],
      });

      const updatePayload = toUpdateVarietyLifecycleRequest(
        new Date(2026, 11, 1),
        '  Updated pruning cycle  ',
        'AAAAAAAABBB=',
        drafts,
      );
      expect(updatePayload.effectiveDate).toBe('2026-12-01');
      expect(updatePayload.reason).toBe('Updated pruning cycle');
      expect(updatePayload.rowVersion).toBe('AAAAAAAABBB=');
      expect(updatePayload.stages).toEqual(mapGrowthStagesToInput(drafts));
    });

    it('hydrates DTO stages into sorted client drafts', () => {
      let idx = 0;
      /**
       * Generates deterministic UIDs for hydrated nodes.
       *
       * @returns {string} Sequential UID string.
       */
      const nextUid = (): string => `u-${++idx}`;

      const dtoStages: LifecycleStageDto[] = [
        {
          id: 'gs-2',
          stageOrder: 5,
          stageName: 'Second',
          technicalGuidance: null,
          seasonalStages: [],
        },
        {
          id: 'gs-1',
          stageOrder: 2,
          stageName: 'First',
          technicalGuidance: 'Keep soil moist',
          seasonalStages: [
            {
              id: 'ss-1',
              stageOrder: 1,
              stageName: 'Budding',
              careActions: [
                {
                  id: 'ca-1',
                  careType: 'Water',
                  recurrence: 'Recurring',
                  cycleIntervalDays: 3,
                  milestone: 'Should strip',
                  defaultInventoryItemId: null,
                  defaultQuantity: null,
                  instructions: null,
                },
              ],
            },
          ],
        },
      ];

      const drafts = detailStagesToDrafts(dtoStages, nextUid);
      expect(drafts.map((s) => s.stageOrder)).toEqual([2, 5]);
      expect(drafts[0]?.seasonalStages[0]?.careActions[0]?.milestone).toBe('');
      expect(drafts[0]?.seasonalStages[0]?.careActions[0]?.cycleIntervalDays).toBe(3);
    });
  });

  describe('lookup options and version sorting', () => {
    it('maps variety and active inventory options and merges retired fallback items', () => {
      const varieties: VarietyDto[] = [
        {
          id: 'v1',
          name: 'Xoài Cát Lộc',
          description: null,
          fruitTypeId: 'ft1',
          fruitTypeName: 'Xoài',
          rowVersion: 'rv1',
          status: 'Active',
        },
      ];
      const fruitTypes: FruitTypeDto[] = [
        {
          id: 'ft1',
          name: 'Xoài',
          description: null,
          rowVersion: 'rv-ft1',
          status: 'Active',
        },
      ];
      expect(toFruitTypeLookupOptions(fruitTypes)).toEqual([
        {
          id: 'ft1',
          name: 'Xoài',
          label: 'Xoài',
        },
      ]);

      expect(toVarietyLookupOptions(varieties)).toEqual([
        {
          id: 'v1',
          name: 'Xoài Cát Lộc',
          fruitTypeId: 'ft1',
          fruitTypeName: 'Xoài',
          label: 'Xoài Cát Lộc',
        },
      ]);

      const items: InventoryItemDto[] = [
        {
          id: 'item-active',
          orchardId: 'o1',
          inputProductId: null,
          inputProductName: null,
          itemName: 'NPK 20-20-15',
          itemType: 'ConsumableMaterial',
          stockUnitId: 'u1',
          stockUnitName: 'kg',
          conversionFactor: 1,
          conversionFactorLocked: false,
          purchasePackage: null,
          purchasePackageUnitId: null,
          purchasePackageUnitName: null,
          availableQuantity: 10,
          onHandQuantity: 10,
          reservedQuantity: 0,
          damagedQuantity: 0,
          lostQuantity: 0,
          retiredQuantity: 0,
          weightedAverageCost: null,
          status: 'Active',
          rowVersion: 'rv1',
        },
      ];
      const activeOptions = toInventoryItemLookupOptions(items);
      expect(activeOptions).toHaveLength(1);

      const stages: LifecycleStageDto[] = [
        {
          stageOrder: 1,
          stageName: 'Stage 1',
          seasonalStages: [
            {
              stageOrder: 1,
              stageName: 'Season 1',
              careActions: [
                {
                  careType: 'Spray',
                  recurrence: 'Recurring',
                  cycleIntervalDays: 7,
                  defaultInventoryItemId: 'item-retired',
                  defaultItemName: 'Old Pesticide',
                  unitName: 'L',
                },
                {
                  careType: 'Fertilize',
                  recurrence: 'Recurring',
                  cycleIntervalDays: 14,
                  defaultInventoryItemId: 'item-active',
                },
              ],
            },
          ],
        },
      ];

      const merged = mergeInventoryItemOptions(activeOptions, stages);
      expect(merged).toEqual([
        {
          id: 'item-active',
          name: 'NPK 20-20-15',
          stockUnitName: 'kg',
          label: 'NPK 20-20-15 (kg)',
          availableQuantity: 10,
        },
        {
          id: 'item-retired',
          name: 'Old Pesticide',
          stockUnitName: 'L',
          label: 'Old Pesticide (L)',
          retired: true,
        },
      ]);
    });

    it('carries availableQuantity into inventory lookup options', () => {
      const dto: InventoryItemDto = {
        id: 'item-active',
        orchardId: 'o1',
        inputProductId: null,
        inputProductName: null,
        itemName: 'NPK 20-20-15',
        itemType: 'ConsumableMaterial',
        stockUnitId: 'u1',
        stockUnitName: 'kg',
        conversionFactor: 1,
        conversionFactorLocked: false,
        purchasePackage: null,
        purchasePackageUnitId: null,
        purchasePackageUnitName: null,
        availableQuantity: 7.5,
        onHandQuantity: 10,
        reservedQuantity: 2.5,
        damagedQuantity: 0,
        lostQuantity: 0,
        retiredQuantity: 0,
        weightedAverageCost: null,
        status: 'Active',
        rowVersion: 'rv1',
      };

      const options = toInventoryItemLookupOptions([dto]);
      expect(options[0]?.availableQuantity).toBe(7.5);
    });

    it('leaves availableQuantity undefined for retired fallback options', () => {
      const stages: LifecycleStageDto[] = [
        {
          stageOrder: 1,
          stageName: 'Stage 1',
          seasonalStages: [
            {
              stageOrder: 1,
              stageName: 'Season 1',
              careActions: [
                {
                  careType: 'Spray',
                  recurrence: 'Recurring',
                  cycleIntervalDays: 7,
                  defaultInventoryItemId: 'item-retired',
                  defaultItemName: 'Old Pesticide',
                  unitName: 'L',
                },
              ],
            },
          ],
        },
      ];

      const merged = mergeInventoryItemOptions([], stages);
      const retired = merged.find((option) => option.id === 'item-retired');
      expect(retired?.retired).toBe(true);
      expect(retired?.availableQuantity).toBeUndefined();
    });

    it('sorts lifecycle versions placing current version first then descending versions', () => {
      const sorted = [
        { id: 'v1', version: 1, isCurrent: false },
        { id: 'v3', version: 3, isCurrent: false },
        { id: 'v2', version: 2, isCurrent: true },
      ].sort(compareLifecycleVersions);
      expect(sorted.map((v) => v.id)).toEqual(['v2', 'v3', 'v1']);
    });

    it('creates seasonal stage form groups cleanly with unique sibling order callbacks', () => {
      const fb = new FormBuilder().nonNullable;
      const group = createSeasonalStageFormGroup(
        fb,
        's1',
        () => [2, 4],
        () => 'act-1',
        { stageOrder: 2, stageName: 'Flowering' },
      );
      expect(group.controls.stageOrder.valid).toBe(true);
      expect(group.controls.careActions.length).toBe(0);
    });
  });
});
