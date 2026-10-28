import { describe, expect, it } from 'vitest';
import {
  AttemptCancelledError,
  SessionDiscardedError,
  WaiterTimeoutError,
  WebLocksUnsupportedError,
} from './auth-errors.util';

describe('auth-errors.util', () => {
  it('correctly instantiates AttemptCancelledError with default and custom message', () => {
    const err = new AttemptCancelledError();
    expect(err.name).toBe('AttemptCancelledError');
    expect(err.message).toBe('Authentication attempt was superseded or cancelled');
    expect(err).toBeInstanceOf(Error);
    expect(err).toBeInstanceOf(AttemptCancelledError);

    const custom = new AttemptCancelledError('Custom cancel');
    expect(custom.message).toBe('Custom cancel');
  });

  it('correctly instantiates WebLocksUnsupportedError with default and custom message', () => {
    const err = new WebLocksUnsupportedError();
    expect(err.name).toBe('WebLocksUnsupportedError');
    expect(err.message).toBe('Web Locks API is not supported in this environment');
    expect(err).toBeInstanceOf(Error);
    expect(err).toBeInstanceOf(WebLocksUnsupportedError);

    const custom = new WebLocksUnsupportedError('Custom no locks');
    expect(custom.message).toBe('Custom no locks');
  });

  it('correctly instantiates WaiterTimeoutError with default and custom message', () => {
    const err = new WaiterTimeoutError();
    expect(err.name).toBe('WaiterTimeoutError');
    expect(err.message).toBe('Timed out waiting for Web Lock');
    expect(err).toBeInstanceOf(Error);
    expect(err).toBeInstanceOf(WaiterTimeoutError);

    const custom = new WaiterTimeoutError('Custom timeout');
    expect(custom.message).toBe('Custom timeout');
  });

  it('correctly instantiates SessionDiscardedError with default and custom message', () => {
    const err = new SessionDiscardedError();
    expect(err.name).toBe('SessionDiscardedError');
    expect(err.message).toBe('Session state discarded due to epoch mismatch or revocation');
    expect(err).toBeInstanceOf(Error);
    expect(err).toBeInstanceOf(SessionDiscardedError);

    const custom = new SessionDiscardedError('Custom discard');
    expect(custom.message).toBe('Custom discard');
  });
});
