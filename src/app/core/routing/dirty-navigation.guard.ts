import { CanDeactivateFn } from '@angular/router';

/**
 * Interface implemented by components that manage dirty draft state
 * and require user confirmation before allowing router deactivation.
 */
export interface HasUnsavedChanges {
  /**
   * Checks whether the component currently holds unsaved modifications or drafts.
   *
   * @returns {boolean} True if unsaved changes exist; otherwise false.
   */
  hasUnsavedChanges(): boolean;

  /**
   * Optional custom confirmation handler (e.g. custom dialog or modal).
   * If not implemented, the guard falls back to browser standard confirmation.
   *
   * @returns {boolean | Promise<boolean>} True if the user confirmed discarding changes; otherwise false.
   */
  confirmDiscardChanges?(): boolean | Promise<boolean>;
}

/**
 * Type guard checking if an unknown target implements HasUnsavedChanges safely without casting.
 *
 * @param target - Unknown object to check.
 * @returns {boolean} True if target implements HasUnsavedChanges.
 */
function hasUnsavedChangesGuard(target: unknown): target is HasUnsavedChanges {
  return (
    typeof target === 'object' &&
    target !== null &&
    'hasUnsavedChanges' in target &&
    typeof target.hasUnsavedChanges === 'function'
  );
}

/**
 * Router canDeactivate guard preventing unintended data loss when navigating away
 * from a component with unsaved draft changes.
 *
 * @param component - The active component implementing HasUnsavedChanges.
 * @returns {boolean | Promise<boolean>} True if navigation is permitted; otherwise false.
 */
export const dirtyNavigationGuard: CanDeactivateFn<unknown> = (
  component: unknown,
): boolean | Promise<boolean> => {
  if (!hasUnsavedChangesGuard(component)) {
    return true;
  }

  if (!component.hasUnsavedChanges()) {
    return true;
  }

  if (typeof component.confirmDiscardChanges === 'function') {
    return component.confirmDiscardChanges();
  }

  return window.confirm(
    'You have unsaved changes. Are you sure you want to discard them and leave?',
  );
};
