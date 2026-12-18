import {
  CropSeasonForm,
  FeatureLoader,
  PhiEvidencePanel,
  LOAD_CROP_SEASON_CREATE,
  LOAD_PHI_EVIDENCE,
  LOAD_VARIETY_LIFECYCLE_DETAIL,
} from '@core/crop-seasons/embedded/season-feature-loaders';
import { loadVarietyLifecycleDetail } from '@features/catalogs/variety-lifecycles/variety-lifecycle-detail.loader';

/**
 * Loads the season form for the protocol detail dialog.
 * @returns {Promise<Type<CropSeasonForm>>} The shared crop season form.
 */
const loadCropSeasonCreate: FeatureLoader<CropSeasonForm> = () =>
  import('@features/crop-seasons/components/crop-season-create').then((m) => m.CropSeasonCreate);

/**
 * Loads the evidence panel for its embedded dialog callers.
 * @returns {Promise<Type<PhiEvidencePanel>>} The shared PHI evidence component.
 */
const loadPhiEvidence: FeatureLoader<PhiEvidencePanel> = () =>
  import('@features/crop-seasons/detail/phi-evidence/phi-evidence').then((m) => m.PhiEvidence);

/** Connects the embedded hosts to the same standalone pages as the feature routes. */
export const SEASON_FEATURE_PROVIDERS = [
  { provide: LOAD_CROP_SEASON_CREATE, useValue: loadCropSeasonCreate },
  { provide: LOAD_PHI_EVIDENCE, useValue: loadPhiEvidence },
  { provide: LOAD_VARIETY_LIFECYCLE_DETAIL, useValue: loadVarietyLifecycleDetail },
];
