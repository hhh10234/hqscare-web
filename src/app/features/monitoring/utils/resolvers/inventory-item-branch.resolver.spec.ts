import { describe, expect, it } from 'vitest';
import { createDetailEnvelope } from '../testing/notification-safe-envelope.test-support';
import { createInventoryItemBranch } from '../testing/notification-inventory-item.test-support';
import { resolveInventoryItemBranch } from './inventory-item-branch.resolver';

describe('inventory-item-branch.resolver', () => {
  it('resolves valid InventoryItem branch for OrchardOwner with exact payload and identity', () => {
    const branch = createInventoryItemBranch('item-100');
    const detail = createDetailEnvelope('InventoryItem', 'item-100', 'Active', 'Item Title', {
      inventoryItem: branch,
    });
    const result = resolveInventoryItemBranch(
      'Available',
      detail,
      'OrchardOwner',
      'InventoryItem',
      'item-100',
    );

    expect(result).not.toBeNull();
    if (result?.recordType === 'InventoryItem') {
      expect(result.recordType).toBe('InventoryItem');
      expect(result.recordId).toBe('item-100');
      expect(result.status).toBe('Active');
      expect(result.title).toBe('Item Title');
      expect(result.payload).toEqual(branch);
    } else {
      throw new Error('Unexpected branch variant in test assertion');
    }
  });

  it('denies valid InventoryItem branch for CooperativeRepresentative (fail closed)', () => {
    const branch = createInventoryItemBranch('item-100');
    const detail = createDetailEnvelope('InventoryItem', 'item-100', 'Active', 'Item Title', {
      inventoryItem: branch,
    });
    expect(
      resolveInventoryItemBranch(
        'Available',
        detail,
        'CooperativeRepresentative',
        'InventoryItem',
        'item-100',
      ),
    ).toBeNull();
  });

  it('returns null when inventoryItem branch is absent from detail envelope', () => {
    const detail = createDetailEnvelope('InventoryItem', 'item-100', 'Active', 'Item Title', {
      inventoryItem: undefined,
    });
    expect(
      resolveInventoryItemBranch('Available', detail, 'OrchardOwner', 'InventoryItem', 'item-100'),
    ).toBeNull();
  });

  it('returns null when inventoryItem branch is explicitly null on detail envelope', () => {
    const detail = createDetailEnvelope('InventoryItem', 'item-100', 'Active', 'Item Title', {
      inventoryItem: null,
    });
    expect(
      resolveInventoryItemBranch('Available', detail, 'OrchardOwner', 'InventoryItem', 'item-100'),
    ).toBeNull();
  });

  it('returns null when inventoryItem inner ID mismatches expectedReferenceId', () => {
    const branch = createInventoryItemBranch('item-different');
    const detail = createDetailEnvelope('InventoryItem', 'item-100', 'Active', 'Item Title', {
      inventoryItem: branch,
    });
    expect(
      resolveInventoryItemBranch('Available', detail, 'OrchardOwner', 'InventoryItem', 'item-100'),
    ).toBeNull();
  });

  it('returns null when inventoryItem outer recordId mismatches expectedReferenceId', () => {
    const branch = createInventoryItemBranch('item-100');
    const detail = createDetailEnvelope('InventoryItem', 'item-other', 'Active', 'Item Title', {
      inventoryItem: branch,
    });
    expect(
      resolveInventoryItemBranch('Available', detail, 'OrchardOwner', 'InventoryItem', 'item-100'),
    ).toBeNull();
  });

  describe('null field and numeric zero preservation on InventoryItem DTO', () => {
    it('preserves all three numeric zeros and null unitName on InventoryItem DTO with deep equality', () => {
      const branch = createInventoryItemBranch('item-100', {
        availableQuantity: 0,
        onHandQuantity: 0,
        reservedQuantity: 0,
        unitName: null,
      });
      const detail = createDetailEnvelope('InventoryItem', 'item-100', 'Active', 'Title', {
        inventoryItem: branch,
      });
      const result = resolveInventoryItemBranch(
        'Available',
        detail,
        'OrchardOwner',
        'InventoryItem',
        'item-100',
      );

      expect(result).not.toBeNull();
      if (result?.recordType === 'InventoryItem') {
        expect(result.payload.availableQuantity).toBe(0);
        expect(result.payload.onHandQuantity).toBe(0);
        expect(result.payload.reservedQuantity).toBe(0);
        expect(result.payload.unitName).toBeNull();
        expect(result.payload).toEqual(branch);
      } else {
        throw new Error('Unexpected branch variant in test assertion');
      }
    });
  });
});
