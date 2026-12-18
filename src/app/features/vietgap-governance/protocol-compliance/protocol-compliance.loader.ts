import { Type } from '@angular/core';

/**
 * Loads the protocol compliance page for both registered routes.
 * @returns {Promise<Type<unknown>>} The shared protocol compliance page.
 */
export function loadProtocolCompliance(): Promise<Type<unknown>> {
  return import('./protocol-compliance').then((m) => m.ProtocolCompliance);
}
