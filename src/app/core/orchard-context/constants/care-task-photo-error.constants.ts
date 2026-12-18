/**
 * Approved bounded constants for the 14 OpenAPI-documented `CareTask.PhotoAttachment.*`
 * wire codes not yet present in `x-error-catalog` (`API_ERROR_CODES`).
 */
export const CARE_TASK_UNCATALOGED_PHOTO_ERROR_CODES = {
  AnimatedImagesNotAllowed: 'CareTask.PhotoAttachment.AnimatedImagesNotAllowed',
  DecodeFailed: 'CareTask.PhotoAttachment.DecodeFailed',
  DecodeTimeout: 'CareTask.PhotoAttachment.DecodeTimeout',
  DimensionsExceeded: 'CareTask.PhotoAttachment.DimensionsExceeded',
  IdempotencyKeyPayloadMismatch: 'CareTask.PhotoAttachment.IdempotencyKeyPayloadMismatch',
  InvalidAttachment: 'CareTask.PhotoAttachment.InvalidAttachment',
  InvalidBinaryFormat: 'CareTask.PhotoAttachment.InvalidBinaryFormat',
  InvalidImageEnvelope: 'CareTask.PhotoAttachment.InvalidImageEnvelope',
  LeaseExpired: 'CareTask.PhotoAttachment.LeaseExpired',
  LeaseFencedOut: 'CareTask.PhotoAttachment.LeaseFencedOut',
  ReusedHistoricPhoto: 'CareTask.PhotoAttachment.ReusedHistoricPhoto',
  StagingQuotaExceeded: 'CareTask.PhotoAttachment.StagingQuotaExceeded',
  UnexpectedMultipartSection: 'CareTask.PhotoAttachment.UnexpectedMultipartSection',
  UploadInProgress: 'CareTask.PhotoAttachment.UploadInProgress',
} as const;
