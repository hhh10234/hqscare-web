import { Type } from '@angular/core';

/**
 * Loads the lifecycle detail for both roles and the season form dialog.
 * @returns {Promise<Type<unknown>>} The shared detail component.
 */
export function loadVarietyLifecycleDetail(): Promise<Type<unknown>> {
  return import('./detail/variety-lifecycle-detail').then((m) => m.VarietyLifecycleDetail);
}
