import { InjectionToken, InputSignal, OutputRef, Type } from '@angular/core';
import { CreateCropSeasonResponse } from '@api/models/create-crop-season-response';

export interface CropSeasonForm {
  readonly embeddedModal: InputSignal<boolean>;
  readonly prefillVarietyId: InputSignal<string | null>;
  readonly prefillLifecycleId: InputSignal<string | null>;
  readonly completed: OutputRef<CreateCropSeasonResponse>;
  readonly cancelled: OutputRef<void>;
  hasUnsavedChanges(): boolean;
  confirmDiscardChanges(): boolean | Promise<boolean>;
}

export interface PhiEvidencePanel {
  readonly embeddedModal: InputSignal<boolean>;
  readonly seasonIdInput: InputSignal<string | null>;
  readonly closed: OutputRef<void>;
}

export type FeatureLoader<T> = () => Promise<Type<T>>;

export const LOAD_CROP_SEASON_CREATE = new InjectionToken<FeatureLoader<CropSeasonForm>>(
  'Load crop season create',
);
export const LOAD_PHI_EVIDENCE = new InjectionToken<FeatureLoader<PhiEvidencePanel>>(
  'Load PHI evidence',
);
export const LOAD_VARIETY_LIFECYCLE_DETAIL = new InjectionToken<FeatureLoader<unknown>>(
  'Load variety lifecycle detail',
);
