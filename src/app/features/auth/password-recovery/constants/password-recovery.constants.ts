/**
 * Default duration in seconds for resend cooldown timer UX (FE-011).
 */
export const DEFAULT_COOLDOWN_SECONDS = 60;

/**
 * Regular expression validating an exactly 6-digit numeric reset code.
 */
export const OTP_REGEX = /^[0-9]{6}$/;

/**
 * Maximum character length allowed for email inputs according to backend API specifications.
 */
export const MAX_EMAIL_LENGTH = 256;

/**
 * Minimum character length allowed for password inputs.
 */
export const MIN_PASSWORD_LENGTH = 8;

/**
 * Maximum time in milliseconds a SuccessNoticeTicket remains eligible for display at Login (FE-007).
 */
export const NOTICE_TICKET_TTL_MS = 5000;
