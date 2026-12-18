import { isRecord } from '@shared/utils/type-guards.util';
import { AuthBroadcastMessage } from '../models/tab-sync.model';

/**
 * Safely parses and validates incoming cross-tab BroadcastChannel payload against known message schemas.
 *
 * @param data - The raw unknown payload received from BroadcastChannel.
 * @returns The validated typed broadcast message, or null if unparseable or invalid.
 */
export function parseAuthBroadcastMessage(data: unknown): AuthBroadcastMessage | null {
  if (!isRecord(data)) {
    return null;
  }
  const type = data['type'];
  if (typeof type !== 'string') {
    return null;
  }

  if (type === 'REFRESH_SUCCESS') {
    const { accessToken, expiresAt, role, epoch, tokenVersion } = data;
    if (
      typeof accessToken === 'string' &&
      typeof expiresAt === 'number' &&
      typeof role === 'string' &&
      typeof epoch === 'number' &&
      typeof tokenVersion === 'number'
    ) {
      return { type, accessToken, expiresAt, role, epoch, tokenVersion };
    }
    return null;
  }

  if (type === 'TOKEN_QUERY') {
    const { queryId, epoch, tokenVersion, timestamp } = data;
    if (
      typeof queryId === 'string' &&
      typeof epoch === 'number' &&
      typeof tokenVersion === 'number' &&
      typeof timestamp === 'number'
    ) {
      return { type, queryId, epoch, tokenVersion, timestamp };
    }
    return null;
  }

  if (type === 'TOKEN_ANSWER') {
    const { queryId, epoch, tokenVersion, accessToken, expiresAt, role } = data;
    if (
      typeof queryId === 'string' &&
      typeof epoch === 'number' &&
      typeof tokenVersion === 'number' &&
      typeof accessToken === 'string' &&
      typeof expiresAt === 'number' &&
      typeof role === 'string'
    ) {
      return { type, queryId, epoch, tokenVersion, accessToken, expiresAt, role };
    }
    return null;
  }

  if (type === 'LOGOUT_INTENT') {
    const targetEpoch = data['targetEpoch'];
    if (typeof targetEpoch === 'number') {
      return { type, targetEpoch };
    }
    return null;
  }

  if (type === 'LOGOUT_COMMITTED') {
    const newEpoch = data['newEpoch'];
    if (typeof newEpoch === 'number') {
      return { type, newEpoch };
    }
    return null;
  }

  if (type === 'SESSION_TERMINATED') {
    const reason = data['reason'];
    const epoch = data['epoch'];
    if (typeof reason === 'string' && (epoch === undefined || typeof epoch === 'number')) {
      return { type, reason, epoch };
    }
    return null;
  }

  if (type === 'LOGIN_SUCCESS') {
    const epoch = data['epoch'];
    if (typeof epoch === 'number') {
      return { type, epoch };
    }
    return null;
  }

  return null;
}
