import { describe, expect, it } from 'vitest';
import type { NotificationError } from '../models/notification-error.model';
import {
  formatDrawerDateOnly,
  formatDrawerDateTime,
  formatDrawerNumber,
  getDrawerErrorMessage,
  isDrawerRetryableError,
} from './notification-drawer-formatting.util';

describe('notification-drawer-formatting.util', () => {
  describe('formatDrawerNumber', () => {
    it('formats numbers reactively preserving numeric 0', () => {
      expect(formatDrawerNumber(1500000, 'vi')).toBe('1.500.000');
      expect(formatDrawerNumber(0, 'vi')).toBe('0');
      expect(formatDrawerNumber(null, 'vi')).toBe('—');
      expect(formatDrawerNumber(undefined, 'vi')).toBe('—');

      expect(formatDrawerNumber(1500000, 'en')).toBe('1,500,000');
      expect(formatDrawerNumber(0, 'en')).toBe('0');
      expect(formatDrawerNumber(null, 'en')).toBe('—');
      expect(formatDrawerNumber(undefined, 'en')).toBe('—');
    });
  });

  describe('formatDrawerDateOnly', () => {
    it('formats DateOnly wire days without timezone shifts', () => {
      expect(formatDrawerDateOnly(null)).toBe('—');
      expect(formatDrawerDateOnly(undefined)).toBe('—');
      expect(formatDrawerDateOnly('')).toBe('—');
      expect(formatDrawerDateOnly('2026-11-09')).toBe('09/11/2026');
      expect(formatDrawerDateOnly('2026-12-31')).toBe('31/12/2026');
      expect(formatDrawerDateOnly('2026-01-01T23:59:59+07:00')).toBe('01/01/2026');
      expect(formatDrawerDateOnly('invalid-wire-date')).toBe('invalid-wire-date');
    });
  });

  describe('formatDrawerDateTime', () => {
    it('formats ISO DateTime timestamps to +07:00 localized display', () => {
      expect(formatDrawerDateTime(null)).toBe('—');
      expect(formatDrawerDateTime(undefined)).toBe('—');
      expect(formatDrawerDateTime('')).toBe('—');
      expect(formatDrawerDateTime('invalid-date')).toBe('invalid-date');
      const formatted = formatDrawerDateTime('2026-11-09T10:30:00Z');
      expect(formatted).toContain('/2026');
      expect(formatDrawerDateTime('2026-11-01T20:30:00Z')).toBe('03:30 02/11/2026');
    });
  });

  describe('getDrawerErrorMessage and isDrawerRetryableError', () => {
    it('maps getDrawerErrorMessage with "Failed to load details" fallback and tests retryability', () => {
      expect(getDrawerErrorMessage(null)).toBe('Failed to load details');
      expect(isDrawerRetryableError(null)).toBe(true);

      const timeoutErr: NotificationError = { kind: 'timeout' };
      expect(getDrawerErrorMessage(timeoutErr)).toBe('Request timed out');
      expect(isDrawerRetryableError(timeoutErr)).toBe(true);

      const valErr: NotificationError = {
        kind: 'validation',
        errorCode: '400',
        traceId: 'tr-1',
        validationErrors: [],
      };
      expect(getDrawerErrorMessage(valErr)).toBe('Notification data is invalid');
      expect(isDrawerRetryableError(valErr)).toBe(true);

      const handled429: NotificationError = {
        kind: 'handled',
        status: 429,
        retryAfter: 30,
        errorCode: '429',
        traceId: 'tr-2',
      };
      expect(getDrawerErrorMessage(handled429)).toBe('Too many requests, please try again later');
      expect(isDrawerRetryableError(handled429)).toBe(true);

      const http401: NotificationError = {
        kind: 'http',
        status: 401,
        errorCode: '401',
        traceId: 'tr-3',
      };
      expect(getDrawerErrorMessage(http401)).toBe(
        'You do not have permission to view this notification',
      );
      expect(isDrawerRetryableError(http401)).toBe(false);

      const http403: NotificationError = {
        kind: 'http',
        status: 403,
        errorCode: '403',
        traceId: 'tr-3b',
      };
      expect(getDrawerErrorMessage(http403)).toBe(
        'You do not have permission to view this notification',
      );
      expect(isDrawerRetryableError(http403)).toBe(false);

      const http404: NotificationError = {
        kind: 'http',
        status: 404,
        errorCode: '404',
        traceId: 'tr-4',
      };
      expect(getDrawerErrorMessage(http404)).toBe('Notification not found');
      expect(isDrawerRetryableError(http404)).toBe(false);

      const http500: NotificationError = {
        kind: 'http',
        status: 500,
        errorCode: '500',
        traceId: 'tr-5',
      };
      expect(getDrawerErrorMessage(http500)).toBe('Failed to load details');
      expect(isDrawerRetryableError(http500)).toBe(true);

      const discardedErr: NotificationError = { kind: 'discarded' };
      expect(getDrawerErrorMessage(discardedErr)).toBe('Failed to load details');
      expect(isDrawerRetryableError(discardedErr)).toBe(false);
    });
  });
});
