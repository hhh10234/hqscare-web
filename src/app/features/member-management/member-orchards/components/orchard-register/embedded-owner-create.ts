import { InjectionToken, InputSignal, OutputRef, Type } from '@angular/core';
import { CreateOrchardOwnerResponse } from '@api/models';
import { HasUnsavedChanges } from '@core/routing/dirty-navigation.guard';

/** Account form controls used by the orchard registration dialog. */
export interface EmbeddedOwnerCreate extends HasUnsavedChanges {
  readonly embeddedModal: InputSignal<boolean>;
  readonly completed: OutputRef<CreateOrchardOwnerResponse>;
  readonly cancelled: OutputRef<void>;
  readonly discardOpen: () => boolean;

  /** Reports whether a save or a discard prompt blocks closing the dialog. */
  closeBlocked(): boolean;

  /** Asks for permission to discard changes and resolves to false while saving. */
  confirmDiscardChanges(): Promise<boolean>;
}

export const ORCHARD_REGISTER_OWNER_CREATE = new InjectionToken<Type<EmbeddedOwnerCreate>>(
  'Orchard registration owner account form',
);
