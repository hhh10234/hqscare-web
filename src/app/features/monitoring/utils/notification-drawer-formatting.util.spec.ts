import { describe, expect, it } from 'vitest';
import type { NotificationError } from '../models/notification-error.model';
import {
  formatDrawerDateOnly,
  formatDrawerDateTime,
  formatDrawerNumber,
  formatDrawerPercentage,
  formatDrawerRecordType,
  formatDrawerStatus,
  getDrawerErrorMessage,
  isDrawerRecordTypeMapped,
  isDrawerRetryableError,
  isDrawerStatusMapped,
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
      expect(formatDrawerDateTime('2026-11-05T17:30:00Z')).toBe('00:30 06/11/2026');
    });
  });

  describe('formatDrawerPercentage', () => {
    it('formats percentages reactively preserving numeric 0 and distinguishing null/undefined', () => {
      expect(formatDrawerPercentage(null, 'vi')).toBe('—');
      expect(formatDrawerPercentage(undefined, 'vi')).toBe('—');
      expect(formatDrawerPercentage(0, 'vi')).toBe('0%');
      expect(formatDrawerPercentage(66.67, 'vi')).toBe('66,67%');
      expect(formatDrawerPercentage(100, 'vi')).toBe('100%');

      expect(formatDrawerPercentage(null, 'en')).toBe('—');
      expect(formatDrawerPercentage(undefined, 'en')).toBe('—');
      expect(formatDrawerPercentage(0, 'en')).toBe('0%');
      expect(formatDrawerPercentage(66.67, 'en')).toBe('66.67%');
      expect(formatDrawerPercentage(100, 'en')).toBe('100%');
    });
  });

  describe('formatDrawerRecordType and isDrawerRecordTypeMapped', () => {
    it('maps authoritative wire discriminants to English translation keys and preserves raw fallback', () => {
      expect(formatDrawerRecordType(null)).toBe('—');
      expect(formatDrawerRecordType(undefined)).toBe('—');
      expect(formatDrawerRecordType('')).toBe('—');
      expect(formatDrawerRecordType('InputCampaign')).toBe('Input Campaign');
      expect(formatDrawerRecordType('OutputContract')).toBe('Output Contract');
      expect(formatDrawerRecordType('SupplementaryRequest')).toBe('Supplementary Request');
      expect(formatDrawerRecordType('SeasonProductionSummary')).toBe('Season Production Summary');
      expect(formatDrawerRecordType('CareTask')).toBe('Care Task');
      expect(formatDrawerRecordType('ExpectedCare')).toBe('Expected Care');
      expect(formatDrawerRecordType('Finding')).toBe('Finding');
      expect(formatDrawerRecordType('InventoryItem')).toBe('Inventory Item');
      expect(formatDrawerRecordType('CropSeason')).toBe('Crop Season');
      expect(formatDrawerRecordType('CustomWireRecordType')).toBe('CustomWireRecordType');
    });

    it('identifies mapped record types and excludes unknown wire types even if they match catalog words', () => {
      expect(isDrawerRecordTypeMapped('InputCampaign')).toBe(true);
      expect(isDrawerRecordTypeMapped('OutputContract')).toBe(true);
      expect(isDrawerRecordTypeMapped('SupplementaryRequest')).toBe(true);
      expect(isDrawerRecordTypeMapped('SeasonProductionSummary')).toBe(true);
      expect(isDrawerRecordTypeMapped('CareTask')).toBe(true);
      expect(isDrawerRecordTypeMapped('ExpectedCare')).toBe(true);
      expect(isDrawerRecordTypeMapped('Finding')).toBe(true);
      expect(isDrawerRecordTypeMapped('InventoryItem')).toBe(true);
      expect(isDrawerRecordTypeMapped('CropSeason')).toBe(true);

      // Unmapped / unknown types
      expect(isDrawerRecordTypeMapped(null)).toBe(false);
      expect(isDrawerRecordTypeMapped(undefined)).toBe(false);
      expect(isDrawerRecordTypeMapped('')).toBe(false);
      expect(isDrawerRecordTypeMapped('UnknownType')).toBe(false);
      // Even if string exists in catalog, unmapped wire types return false
      expect(isDrawerRecordTypeMapped('Pending')).toBe(false);
      expect(isDrawerRecordTypeMapped('Active')).toBe(false);
      expect(isDrawerRecordTypeMapped('General')).toBe(false);
    });
  });

  describe('formatDrawerStatus and isDrawerStatusMapped', () => {
    it('maps strictly bounded contextual statuses and retains raw fallback for unmapped', () => {
      expect(formatDrawerStatus(null)).toBe('—');
      expect(formatDrawerStatus(undefined)).toBe('—');
      expect(formatDrawerStatus('')).toBe('—');

      // SeasonProductionSummary
      expect(formatDrawerStatus('Published', 'SeasonProductionSummary')).toBe('Already published');
      expect(formatDrawerStatus('Draft', 'SeasonProductionSummary')).toBe('Draft');

      // CareTask (InProgress wire maps to English key 'In Progress')
      expect(formatDrawerStatus('Scheduled', 'CareTask')).toBe('Scheduled');
      expect(formatDrawerStatus('InProgress', 'CareTask')).toBe('In Progress');
      expect(formatDrawerStatus('Completed', 'CareTask')).toBe('Completed');
      expect(formatDrawerStatus('Verified', 'CareTask')).toBe('Verified');
      expect(formatDrawerStatus('Cancelled', 'CareTask')).toBe('Cancelled');
      expect(formatDrawerStatus('Archived', 'CareTask')).toBe('Archived');
      // Fixture-only alias 'In Progress' is unmapped wire status, retains raw fallback 'In Progress'
      expect(formatDrawerStatus('In Progress', 'CareTask')).toBe('In Progress');

      // Other record types must not falsely map generic statuses
      expect(formatDrawerStatus('Pending', 'InputCampaign')).toBe('Pending');
      expect(formatDrawerStatus('Active', 'CropSeason')).toBe('Active');
      expect(formatDrawerStatus('Rejected', 'SupplementaryRequest')).toBe('Rejected');
    });

    it('identifies mapped contextual statuses strictly avoiding cross-entity contamination', () => {
      // SeasonProductionSummary
      expect(isDrawerStatusMapped('Published', 'SeasonProductionSummary')).toBe(true);
      expect(isDrawerStatusMapped('Draft', 'SeasonProductionSummary')).toBe(false);
      expect(isDrawerStatusMapped('Pending', 'SeasonProductionSummary')).toBe(false);

      // CareTask authoritative statuses
      expect(isDrawerStatusMapped('Scheduled', 'CareTask')).toBe(true);
      expect(isDrawerStatusMapped('InProgress', 'CareTask')).toBe(true);
      expect(isDrawerStatusMapped('Completed', 'CareTask')).toBe(true);
      expect(isDrawerStatusMapped('Verified', 'CareTask')).toBe(true);
      expect(isDrawerStatusMapped('Cancelled', 'CareTask')).toBe(true);

      // CareTask unmapped statuses (including fixture-only alias and generic statuses)
      expect(isDrawerStatusMapped('In Progress', 'CareTask')).toBe(false);
      expect(isDrawerStatusMapped('Pending', 'CareTask')).toBe(false);
      expect(isDrawerStatusMapped('Archived', 'CareTask')).toBe(false);

      // Generic statuses on other record types must return false
      expect(isDrawerStatusMapped('Pending', 'SupplementaryRequest')).toBe(false);
      expect(isDrawerStatusMapped('Rejected', 'OutputContract')).toBe(false);
      expect(isDrawerStatusMapped('Active', 'CropSeason')).toBe(false);
      expect(isDrawerStatusMapped('Open', 'Finding')).toBe(false);
      expect(isDrawerStatusMapped(null, 'CareTask')).toBe(false);
      expect(isDrawerStatusMapped(undefined, null)).toBe(false);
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
