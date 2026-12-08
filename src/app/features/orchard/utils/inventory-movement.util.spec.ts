import { InventoryItemDto } from '@api/models/inventory-item-dto';
import { InventoryMovementDto } from '@api/models/inventory-movement-dto';
import { MOVEMENT_SOURCE_LABELS } from '../constants/inventory-movement.constants';
import { STOCK_ADJUSTMENT_REASON_LABELS } from '../constants/stock-movement.constants';
import { MOVEMENT_HISTORY_ERROR_MESSAGES } from './inventory-movement-error.util';
import {
  buildMovementsQuery,
  movementDirection,
  stockWarning,
  toDateParam,
  toMovementRow,
  validateDateRange,
} from './inventory-movement.util';

/**
 * Creates a valid InventoryMovementDto fixture with complete required fields.
 * @param overrides - Partial fields to override fixture defaults.
 * @returns {InventoryMovementDto} Movement DTO instance.
 */
function makeMovement(overrides: Partial<InventoryMovementDto> = {}): InventoryMovementDto {
  return {
    amount: null,
    fromToolStatus: null,
    id: 'mov-1',
    movementDate: '2026-05-01T08:00:00Z',
    movementType: 'Receipt',
    note: null,
    packageQuantity: null,
    packageUnitId: null,
    packageUnitName: null,
    quantityPerPackage: null,
    quantity: 10,
    reason: null,
    sourceReferenceId: null,
    sourceType: 'PrivatePurchase',
    toToolStatus: null,
    unitPrice: null,
    ...overrides,
  };
}

/**
 * Creates a valid InventoryItemDto fixture with complete required fields.
 * @param overrides - Partial fields to override fixture defaults.
 * @returns {InventoryItemDto} Inventory item DTO instance.
 */
function makeItem(overrides: Partial<InventoryItemDto> = {}): InventoryItemDto {
  return {
    availableQuantity: 10,
    conversionFactor: 1,
    conversionFactorLocked: false,
    damagedQuantity: 0,
    id: 'item-1',
    inputProductId: null,
    inputProductName: null,
    itemName: 'Fertilizer',
    itemType: 'ConsumableMaterial',
    lostQuantity: 0,
    onHandQuantity: 10,
    orchardId: 'orchard-1',
    purchasePackage: null,
    purchasePackageUnitId: null,
    purchasePackageUnitName: null,
    reservedQuantity: 0,
    retiredQuantity: 0,
    rowVersion: 'AAAA',
    status: 'Active',
    stockUnitId: 'unit-1',
    stockUnitName: 'kg',
    weightedAverageCost: null,
    ...overrides,
  };
}

describe('inventory-movement.util', () => {
  it('movementDirection treats Adjustment sign', () => {
    expect(movementDirection('Adjustment', 5)).toBe('in');
    expect(movementDirection('Adjustment', -5)).toBe('out');
    expect(movementDirection('Adjustment', 0)).toBe('neutral');
  });

  it('marks Consumption as out and Receipt/ToolPurchase/Return as in', () => {
    expect(movementDirection('Consumption', 5)).toBe('out');
    expect(movementDirection('Receipt', 10)).toBe('in');
    expect(movementDirection('ToolPurchase', 2)).toBe('in');
    expect(movementDirection('Return', 3)).toBe('in');
  });

  it('Reservation, Release, ToolStatusChange are neutral', () => {
    expect(movementDirection('Reservation', 10)).toBe('neutral');
    expect(movementDirection('Release', 10)).toBe('neutral');
    expect(movementDirection('ToolStatusChange', 1)).toBe('neutral');
  });

  it('toMovementRow keeps absolute quantity and pool change for ToolStatusChange', () => {
    const adj = toMovementRow(
      makeMovement({
        movementType: 'Adjustment',
        quantity: -3,
      }),
    );
    expect(adj.quantity).toBe(3);
    expect(adj.direction).toBe('out');

    const statusChange = toMovementRow(
      makeMovement({
        movementType: 'ToolStatusChange',
        fromToolStatus: 'Available',
        toToolStatus: 'Damaged',
        quantity: 1,
      }),
    );
    expect(statusChange.poolChange).toEqual({
      from: 'Available',
      to: 'Damaged',
    });

    const partialFrom = toMovementRow(
      makeMovement({
        fromToolStatus: 'Available',
        toToolStatus: null,
      }),
    );
    expect(partialFrom.poolChange).toBeNull();

    const partialTo = toMovementRow(
      makeMovement({
        fromToolStatus: null,
        toToolStatus: 'Damaged',
      }),
    );
    expect(partialTo.poolChange).toBeNull();

    const neither = toMovementRow(
      makeMovement({
        fromToolStatus: null,
        toToolStatus: null,
      }),
    );
    expect(neither.poolChange).toBeNull();
  });

  it('maps known adjustment reason to label key and keeps unknown reason raw', () => {
    const known = toMovementRow(makeMovement({ reason: 'Spoilage' }));
    expect(known.reason).toBe(STOCK_ADJUSTMENT_REASON_LABELS.Spoilage);
    expect(known.reasonIsKey).toBe(true);

    const unknown = toMovementRow(makeMovement({ reason: 'free text' }));
    expect(unknown.reason).toBe('free text');
    expect(unknown.reasonIsKey).toBe(false);

    const prototypeKey = toMovementRow(makeMovement({ reason: 'toString' }));
    expect(prototypeKey.reason).toBe('toString');
    expect(prototypeKey.reasonIsKey).toBe(false);

    const noReason = toMovementRow(makeMovement({ reason: null }));
    expect(noReason.reason).toBeNull();
    expect(noReason.reasonIsKey).toBe(false);
  });

  it('maps source type to its label key', () => {
    expect(toMovementRow(makeMovement({ sourceType: 'PrivatePurchase' })).sourceLabel).toBe(
      MOVEMENT_SOURCE_LABELS.PrivatePurchase,
    );
    expect(toMovementRow(makeMovement({ sourceType: 'CooperativeHandover' })).sourceLabel).toBe(
      MOVEMENT_SOURCE_LABELS.CooperativeHandover,
    );
    expect(toMovementRow(makeMovement({ sourceType: 'TaskUsage' })).sourceLabel).toBe(
      MOVEMENT_SOURCE_LABELS.TaskUsage,
    );
    expect(toMovementRow(makeMovement({ sourceType: 'StockCorrection' })).sourceLabel).toBe(
      MOVEMENT_SOURCE_LABELS.StockCorrection,
    );
  });

  it('toMovementRow maps the receipt package unit and size', () => {
    const structured = toMovementRow(
      makeMovement({
        packageQuantity: 4,
        packageUnitId: 'unit-bag',
        packageUnitName: 'Bao',
        quantityPerPackage: 25,
      }),
    );
    expect(structured).toMatchObject({
      packageQuantity: 4,
      packageUnitName: 'Bao',
      quantityPerPackage: 25,
    });

    const empty = toMovementRow(makeMovement());
    expect(empty).toMatchObject({
      packageUnitName: null,
      quantityPerPackage: null,
    });
  });

  it('toDateParam uses local date parts', () => {
    expect(toDateParam(new Date(2026, 0, 5, 0, 30))).toBe('2026-01-05');
    expect(toDateParam(new Date(2026, 11, 31, 23, 59))).toBe('2026-12-31');
  });

  it('validateDateRange rejects toDate before fromDate and accepts equal dates', () => {
    const invalid = validateDateRange({
      fromDate: new Date(2026, 4, 10),
      toDate: new Date(2026, 4, 9),
    });
    expect(invalid).toEqual({
      field: 'toDate',
      message: MOVEMENT_HISTORY_ERROR_MESSAGES['InventoryItem.ToDate.BeforeFromDate'],
    });

    const equalDifferentHours = validateDateRange({
      fromDate: new Date(2026, 4, 10, 8, 0),
      toDate: new Date(2026, 4, 10, 18, 0),
    });
    expect(equalDifferentHours).toBeNull();

    const equalExact = validateDateRange({
      fromDate: new Date(2026, 4, 10),
      toDate: new Date(2026, 4, 10),
    });
    expect(equalExact).toBeNull();
  });

  it('rejects dates outside 2000-01-01..2100-12-31', () => {
    const tooEarly = validateDateRange({
      fromDate: new Date(1999, 11, 31),
      toDate: new Date(2026, 4, 10),
    });
    expect(tooEarly).toEqual({
      field: 'fromDate',
      message: MOVEMENT_HISTORY_ERROR_MESSAGES['InventoryItem.FromDate.OutOfRange'],
    });

    const tooLate = validateDateRange({
      fromDate: new Date(2026, 4, 10),
      toDate: new Date(2101, 0, 1),
    });
    expect(tooLate).toEqual({
      field: 'toDate',
      message: MOVEMENT_HISTORY_ERROR_MESSAGES['InventoryItem.ToDate.OutOfRange'],
    });

    const boundary = validateDateRange({
      fromDate: new Date(2000, 0, 1),
      toDate: new Date(2100, 11, 31),
    });
    expect(boundary).toBeNull();
  });

  it('validateDateRange accepts open ranges', () => {
    expect(validateDateRange({ fromDate: null, toDate: null })).toBeNull();
    expect(validateDateRange({ fromDate: new Date(2026, 4, 10), toDate: null })).toBeNull();
    expect(validateDateRange({ fromDate: null, toDate: new Date(2026, 4, 10) })).toBeNull();
  });

  it('buildMovementsQuery omits empty dates and sends pageSize 20', () => {
    const result = buildMovementsQuery('orchard-1', 'item-1', { fromDate: null, toDate: null }, 2);
    expect('fromDate' in result).toBe(false);
    expect('toDate' in result).toBe(false);
    expect(result.pageNumber).toBe(3);
    expect(result.pageSize).toBe(20);
    expect(result.orchardId).toBe('orchard-1');
    expect(result.itemId).toBe('item-1');
  });

  it('buildMovementsQuery formats both dates', () => {
    const result = buildMovementsQuery(
      'orchard-1',
      'item-1',
      {
        fromDate: new Date(2026, 0, 5),
        toDate: new Date(2026, 0, 10),
      },
      0,
    );
    expect(result.fromDate).toBe('2026-01-05');
    expect(result.toDate).toBe('2026-01-10');
    expect(result.pageNumber).toBe(1);
    expect(result.pageSize).toBe(20);
  });

  it('stockWarning flags negative on-hand and shortage separately', () => {
    const bothDeficits = stockWarning(
      makeItem({
        onHandQuantity: -2,
        availableQuantity: -5,
      }),
    );
    expect(bothDeficits).toEqual({
      negativeOnHand: true,
      shortage: true,
      onHandDeficit: 2,
      availableDeficit: 5,
    });

    const onlyShortage = stockWarning(
      makeItem({
        onHandQuantity: 10,
        availableQuantity: -3,
      }),
    );
    expect(onlyShortage).toEqual({
      negativeOnHand: false,
      shortage: true,
      onHandDeficit: 0,
      availableDeficit: 3,
    });

    const sufficient = stockWarning(
      makeItem({
        onHandQuantity: 10,
        availableQuantity: 5,
      }),
    );
    expect(sufficient).toEqual({
      negativeOnHand: false,
      shortage: false,
      onHandDeficit: 0,
      availableDeficit: 0,
    });
  });
});
