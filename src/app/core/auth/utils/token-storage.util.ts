import { RefreshInflightMarker } from '../models/token-storage.model';

/**
 * Type guard validating whether an unknown value matches the RefreshInflightMarker interface.
 *
 * @param value - The arbitrary value to validate.
 * @returns True if the value has valid marker fields, otherwise false.
 */
export function isRefreshInflightMarker(value: unknown): value is RefreshInflightMarker {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  if (!('holderId' in value) || !('refreshingTokenVersion' in value) || !('epoch' in value)) {
    return false;
  }
  const { holderId, refreshingTokenVersion, epoch } = value;
  const isBasicValid =
    typeof holderId === 'string' &&
    typeof refreshingTokenVersion === 'number' &&
    typeof epoch === 'number';
  if (!isBasicValid) {
    return false;
  }
  if (
    'timestamp' in value &&
    value.timestamp !== undefined &&
    typeof value.timestamp !== 'number'
  ) {
    return false;
  }
  return true;
}
