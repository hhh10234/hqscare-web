import { describe, expect, it } from 'vitest';
import type { NotificationError } from '@core/monitoring/models/notification-error.model';
import {
  formatNotificationPageDateTime,
  getNotificationEventTypeName,
  getNotificationPageErrorMessage,
  isNotificationEventTypeMapped,
  isNotificationPageRetryableError,
  NOTIFICATION_EVENT_TYPE_MAP,
} from './notification-page-presentation.util';

describe('notification-page-presentation.util', () => {
  describe('isNotificationEventTypeMapped', () => {
    it('returns true for all 6 standard event mappings and 3 catalog-supported aliases', () => {
      // 6 standard event mappings
      expect(isNotificationEventTypeMapped('SystemAlert')).toBe(true);
      expect(isNotificationEventTypeMapped('CareTaskAssigned')).toBe(true);
      expect(isNotificationEventTypeMapped('CareTaskUpdated')).toBe(true);
      expect(isNotificationEventTypeMapped('CampaignPublished')).toBe(true);
      expect(isNotificationEventTypeMapped('FindingReported')).toBe(true);
      expect(isNotificationEventTypeMapped('ContractUpdated')).toBe(true);

      // 3 catalog-supported aliases
      expect(isNotificationEventTypeMapped('CareTaskOverdue')).toBe(true);
      expect(isNotificationEventTypeMapped('CareTaskDue')).toBe(true);
      expect(isNotificationEventTypeMapped('SummaryPublished')).toBe(true);
    });

    it('returns false for falsy values, prototype properties, unknown strings, and collision candidates', () => {
      expect(isNotificationEventTypeMapped(null)).toBe(false);
      expect(isNotificationEventTypeMapped(undefined)).toBe(false);
      expect(isNotificationEventTypeMapped('')).toBe(false);

      // Prototype names must not evaluate to true
      expect(isNotificationEventTypeMapped('toString')).toBe(false);
      expect(isNotificationEventTypeMapped('constructor')).toBe(false);
      expect(isNotificationEventTypeMapped('valueOf')).toBe(false);

      // Unmapped and custom types
      expect(isNotificationEventTypeMapped('CropSeasonStatusChanged')).toBe(false);
      expect(isNotificationEventTypeMapped('UnknownCustomType')).toBe(false);

      // Dictionary collision candidates must evaluate to false
      expect(isNotificationEventTypeMapped('Pending')).toBe(false);
      expect(isNotificationEventTypeMapped('Revenue')).toBe(false);
      expect(isNotificationEventTypeMapped('Active')).toBe(false);
    });
  });

  describe('getNotificationEventTypeName', () => {
    it('safely maps event types including prototype property names and unknown strings', () => {
      expect(getNotificationEventTypeName(null)).toBe('');
      expect(getNotificationEventTypeName(undefined)).toBe('');
      expect(getNotificationEventTypeName('')).toBe('');
      expect(getNotificationEventTypeName('SystemAlert')).toBe('System Alert');
      expect(getNotificationEventTypeName('CareTaskAssigned')).toBe('Care Task Assigned');
      expect(getNotificationEventTypeName('CareTaskUpdated')).toBe('Care Task Updated');
      expect(getNotificationEventTypeName('CampaignPublished')).toBe('Campaign Published');
      expect(getNotificationEventTypeName('FindingReported')).toBe('Finding Reported');
      expect(getNotificationEventTypeName('ContractUpdated')).toBe('Contract Updated');

      // Preserved catalog aliases
      expect(getNotificationEventTypeName('CareTaskOverdue')).toBe('CareTaskOverdue');
      expect(getNotificationEventTypeName('CareTaskDue')).toBe('CareTaskDue');
      expect(getNotificationEventTypeName('SummaryPublished')).toBe('SummaryPublished');

      // Prototype names must not crash or resolve prototype methods
      expect(getNotificationEventTypeName('toString')).toBe('toString');
      expect(getNotificationEventTypeName('constructor')).toBe('constructor');
      expect(getNotificationEventTypeName('UnknownCustomType')).toBe('UnknownCustomType');
    });

    it('contains all required standard event mappings in map', () => {
      expect(NOTIFICATION_EVENT_TYPE_MAP.get('SystemAlert')).toBe('System Alert');
      expect(NOTIFICATION_EVENT_TYPE_MAP.get('CareTaskAssigned')).toBe('Care Task Assigned');
      expect(NOTIFICATION_EVENT_TYPE_MAP.get('CareTaskUpdated')).toBe('Care Task Updated');
      expect(NOTIFICATION_EVENT_TYPE_MAP.get('CampaignPublished')).toBe('Campaign Published');
      expect(NOTIFICATION_EVENT_TYPE_MAP.get('FindingReported')).toBe('Finding Reported');
      expect(NOTIFICATION_EVENT_TYPE_MAP.get('ContractUpdated')).toBe('Contract Updated');
      expect(NOTIFICATION_EVENT_TYPE_MAP.get('CareTaskOverdue')).toBe('CareTaskOverdue');
      expect(NOTIFICATION_EVENT_TYPE_MAP.get('CareTaskDue')).toBe('CareTaskDue');
      expect(NOTIFICATION_EVENT_TYPE_MAP.get('SummaryPublished')).toBe('SummaryPublished');
    });
  });

  describe('formatNotificationPageDateTime', () => {
    it('formats date time with fallback for empty and invalid values', () => {
      expect(formatNotificationPageDateTime(null)).toBe('—');
      expect(formatNotificationPageDateTime(undefined)).toBe('—');
      expect(formatNotificationPageDateTime('')).toBe('—');
      expect(formatNotificationPageDateTime('invalid-iso-date')).toBe('invalid-iso-date');
      const formatted = formatNotificationPageDateTime('2026-11-09T08:00:00Z');
      expect(formatted).toContain('2026');
      expect(formatNotificationPageDateTime('2026-11-01T20:30:00Z')).toBe('03:30 02/11/2026');
    });
  });

  describe('getNotificationPageErrorMessage and isNotificationPageRetryableError', () => {
    it('maps getNotificationPageErrorMessage and isNotificationPageRetryableError for all variants', () => {
      expect(getNotificationPageErrorMessage(null)).toBe('Failed to load notifications');
      expect(isNotificationPageRetryableError(null)).toBe(true);

      const timeoutErr: NotificationError = { kind: 'timeout' };
      expect(getNotificationPageErrorMessage(timeoutErr)).toBe('Request timed out');
      expect(isNotificationPageRetryableError(timeoutErr)).toBe(true);

      const valErr: NotificationError = {
        kind: 'validation',
        errorCode: '400',
        traceId: null,
        validationErrors: [],
      };
      expect(getNotificationPageErrorMessage(valErr)).toBe('Notification data is invalid');
      expect(isNotificationPageRetryableError(valErr)).toBe(true);

      const handled429: NotificationError = {
        kind: 'handled',
        status: 429,
        retryAfter: 3,
        errorCode: '429',
        traceId: null,
      };
      expect(getNotificationPageErrorMessage(handled429)).toBe(
        'Too many requests, please try again later',
      );
      expect(isNotificationPageRetryableError(handled429)).toBe(true);

      const handled500: NotificationError = {
        kind: 'handled',
        status: 500,
        retryAfter: null,
        errorCode: '500',
        traceId: null,
      };
      expect(getNotificationPageErrorMessage(handled500)).toBe('Failed to load notifications');
      expect(isNotificationPageRetryableError(handled500)).toBe(true);

      const http401: NotificationError = {
        kind: 'http',
        status: 401,
        errorCode: '401',
        traceId: null,
      };
      expect(getNotificationPageErrorMessage(http401)).toBe(
        'You do not have permission to view this notification',
      );
      expect(isNotificationPageRetryableError(http401)).toBe(false);

      const http403: NotificationError = {
        kind: 'http',
        status: 403,
        errorCode: '403',
        traceId: null,
      };
      expect(getNotificationPageErrorMessage(http403)).toBe(
        'You do not have permission to view this notification',
      );
      expect(isNotificationPageRetryableError(http403)).toBe(false);

      const http404: NotificationError = {
        kind: 'http',
        status: 404,
        errorCode: '404',
        traceId: null,
      };
      expect(getNotificationPageErrorMessage(http404)).toBe('Notification not found');
      expect(isNotificationPageRetryableError(http404)).toBe(false);

      const http500: NotificationError = {
        kind: 'http',
        status: 500,
        errorCode: '500',
        traceId: null,
      };
      expect(getNotificationPageErrorMessage(http500)).toBe('Failed to load notifications');
      expect(isNotificationPageRetryableError(http500)).toBe(true);

      const discErr: NotificationError = { kind: 'discarded' };
      expect(getNotificationPageErrorMessage(discErr)).toBe('Failed to load notifications');
      expect(isNotificationPageRetryableError(discErr)).toBe(false);

      const unkErr: NotificationError = { kind: 'unknown' };
      expect(getNotificationPageErrorMessage(unkErr)).toBe('Failed to load notifications');
      expect(isNotificationPageRetryableError(unkErr)).toBe(true);
    });
  });
});
