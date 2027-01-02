import { OrchardIndicatorItemResponse } from '@api/models/orchard-indicator-item-response';
import { describe, expect, it } from 'vitest';
import {
  ownerIndicatorContext,
  ownerShortageQuantities,
  ownerSystemLabel,
  ownerTaskName,
} from './owner-presentation.util';

describe('Owner presentation', () => {
  it('maps contextual system values without exposing unknown wire values', () => {
    const domains = {
      CareTask: [
        'Scheduled',
        'InProgress',
        'Completed',
        'Verified',
        'Cancelled',
        'PendingScheduling',
      ],
      Finding: ['OpenMonitoring', 'UnderTreatment', 'Resolved'],
      InventoryItem: ['ConsumableMaterial', 'ReusableTool'],
      CropSeason: ['Active', 'Closed'],
      scope: ['Zone', 'Row', 'Plant', 'SpecificPlants'],
      priority: ['High', 'Medium', 'Low'],
      attribution: ['Attributed', 'UnknownConsumableCost', 'InconsistentAttribution'],
    };
    for (const [context, values] of Object.entries(domains)) {
      for (const value of values)
        expect(ownerSystemLabel(value, context)).not.toBe('System value not recognized');
      expect(ownerSystemLabel('UnknownWireValue', context)).toBe('System value not recognized');
    }
    expect(ownerSystemLabel(null, 'scope')).toBe('—');
    expect(ownerSystemLabel(undefined, 'scope')).toBe('—');
    expect(ownerSystemLabel('', 'scope')).toBe('—');
    expect(ownerSystemLabel('Active', 'Finding')).toBe('System value not recognized');
    expect(ownerSystemLabel('Active', 'missing')).toBe('System value not recognized');
    expect(ownerSystemLabel('PendingScheduling', 'CareTask')).toBe('Awaiting scheduling');
    expect(ownerSystemLabel('SpecificPlants', 'scope')).toBe('Selected plants');
    expect(ownerSystemLabel('ConsumableMaterial', 'InventoryItem')).toBe('Consumable material');
    for (const value of ['constructor', 'toString', '__proto__']) {
      expect(ownerSystemLabel(value, 'scope')).toBe('System value not recognized');
      expect(ownerSystemLabel('Active', value)).toBe('System value not recognized');
      expect(ownerTaskName(value)).toBeNull();
    }
  });

  it('translates task enums but leaves user names outside translation', () => {
    expect(ownerTaskName('RoutineCare')).toBe('Routine care task');
    expect(ownerTaskName('Corrective')).toBe('Corrective care task');
    expect(ownerTaskName('High')).toBeNull();
    expect(ownerTaskName('Pruning Apple Trees')).toBeNull();
  });

  it('chooses record-specific indicator status domains', () => {
    expect(ownerIndicatorContext('UnresolvedFindings')).toBe('Finding');
    expect(ownerIndicatorContext('InventoryShortages')).toBe('InventoryItem');
    expect(ownerIndicatorContext('ActiveSeasons')).toBe('CropSeason');
    expect(ownerIndicatorContext('TodayWork')).toBe('CareTask');
  });

  it('preserves exact inventory numbers without guessing units or recomputing availability', () => {
    const item: OrchardIndicatorItemResponse = {
      id: 'stock',
      indicator: 'InventoryShortages',
      title: 'English item',
      status: 'ReusableTool',
      subtitle: 'OnHand: 0, Reserved: 2.50',
      additionalInfo: 'Available: -2.50',
      date: null,
    };
    expect(ownerShortageQuantities(item)).toEqual({
      onHand: '0',
      reserved: '2.50',
      available: '-2.50',
    });
    expect(
      ownerShortageQuantities({
        ...item,
        subtitle: 'OnHand: 1,25, Reserved: 2,50',
        additionalInfo: 'Available: -1,25',
      }),
    ).toEqual({ onHand: '1,25', reserved: '2,50', available: '-1,25' });
    for (const subtitle of [
      null,
      '',
      'OnHand: unknown, Reserved: 2',
      'OnHand: 2 kg, Reserved: 3',
      '<script>',
    ]) {
      expect(ownerShortageQuantities({ ...item, subtitle })).toBeNull();
    }
    for (const additionalInfo of [null, '', 'Available: nope', 'Available: -2 kg']) {
      expect(ownerShortageQuantities({ ...item, additionalInfo })).toBeNull();
    }
  });
});
