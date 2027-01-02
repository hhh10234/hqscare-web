import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AuthService } from '@core/auth/auth.service';
import {
  ORCHARD_MAP_CONTEXT as OrchardContextService,
  ORCHARD_MAP_SOURCE_CONTEXT,
} from '@core/orchard-context/orchard-map-context';
import { OrchardMapDeepLinkService } from './orchard-map-deep-link.service';

describe('OrchardMapDeepLinkService', () => {
  let service: OrchardMapDeepLinkService;
  let sessionEpoch: ReturnType<typeof signal<number>>;
  let orchardId: ReturnType<typeof signal<string | null>>;
  let selectionRevision: ReturnType<typeof signal<number>>;

  beforeEach(() => {
    sessionEpoch = signal(1);
    selectionRevision = signal(0);
    orchardId = signal<string | null>('orchard-1');

    TestBed.configureTestingModule({
      providers: [
        OrchardMapDeepLinkService,
        {
          provide: AuthService,
          useValue: {
            sessionEpoch: sessionEpoch.asReadonly(),
          },
        },
        {
          provide: OrchardContextService,
          useValue: {
            orchardId: orchardId.asReadonly(),
            selectionRevision: selectionRevision.asReadonly(),
          },
        },
      ],
    });

    service = TestBed.inject(OrchardMapDeepLinkService);
  });

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('stores intent with current sessionEpoch and orchardId and consumes once', () => {
    service.setIntent({
      subView: 'register',
      zoneId: ' zone-1 ',
      rowId: 'row-1',
    });

    expect(service.hasPendingIntent()).toBe(true);

    const consumed = service.consumeIntent();
    expect(consumed).toEqual({
      subView: 'register',
      zoneId: 'zone-1',
      rowId: 'row-1',
      positionId: null,
      sessionEpoch: 1,
      orchardId: 'orchard-1',
    });
    expect(service.hasPendingIntent()).toBe(false);
    expect(service.consumeIntent()).toBeNull();
  });

  it('discards intent automatically when sessionEpoch changes', () => {
    service.setIntent({
      subView: 'history',
      positionId: 'pos-1',
    });
    expect(service.hasPendingIntent()).toBe(true);

    sessionEpoch.set(2);
    TestBed.flushEffects();

    expect(service.hasPendingIntent()).toBe(false);
    expect(service.consumeIntent()).toBeNull();
  });

  it('rejects consumption synchronously if sessionEpoch drifted before effects flushed', () => {
    service.setIntent({
      subView: 'register',
      rowId: 'row-1',
    });

    sessionEpoch.set(99);
    expect(service.consumeIntent()).toBeNull();
    expect(service.hasPendingIntent()).toBe(false);
  });

  it('preserves guard intent staged while orchardId is null and settles when orchard loads', () => {
    orchardId.set(null);
    TestBed.flushEffects();

    service.setIntent({
      subView: 'register',
      zoneId: 'zone-1',
      rowId: 'row-1',
      orchardId: null,
    });
    expect(service.hasPendingIntent()).toBe(true);

    orchardId.set('orchard-1');
    TestBed.flushEffects();
    expect(service.hasPendingIntent()).toBe(true);

    // Switching to another orchard invalidates the settled intent
    orchardId.set('orchard-2');
    TestBed.flushEffects();
    expect(service.hasPendingIntent()).toBe(false);
    expect(service.consumeIntent()).toBeNull();
  });

  it.each([false, true])('discards an intent after A-B-A (flush effects=%s)', (flush) => {
    service.setIntent({ subView: 'history', positionId: 'pos-a' });
    orchardId.set('orchard-2');
    selectionRevision.set(1);
    orchardId.set('orchard-1');
    selectionRevision.set(2);
    if (flush) {
      TestBed.tick();
      expect(service.hasPendingIntent()).toBe(false);
    }
    expect(service.consumeIntent()).toBeNull();
  });

  it('preserves the invalid-position marker for a matching explicit orchard', () => {
    service.setIntent({ subView: 'history', orchardId: 'orchard-1', invalidPositionId: true });
    expect(service.consumeIntent()).toMatchObject({
      orchardId: 'orchard-1',
      invalidPositionId: true,
    });
  });

  it('rejects a mismatching explicit orchard before effects flush', () => {
    service.setIntent({ subView: 'history', orchardId: 'orchard-2' });
    expect(service.consumeIntent()).toBeNull();
    expect(service.hasPendingIntent()).toBe(false);
  });

  it.each([true, false])(
    'aligns legacy A instead of opening selected B (accepted=%s)',
    async (accepted) => {
      TestBed.resetTestingModule();
      orchardId.set('orchard-2');
      const selectOrchard = vi.fn(async (target: string) => {
        if (accepted) {
          selectionRevision.update((value) => value + 1);
          orchardId.set(target);
          TestBed.tick();
        }
        return accepted;
      });
      TestBed.configureTestingModule({
        providers: [
          { provide: AuthService, useValue: { sessionEpoch } },
          { provide: ORCHARD_MAP_SOURCE_CONTEXT, useValue: { orchardId: () => 'orchard-1' } },
          {
            provide: OrchardContextService,
            useValue: { orchardId, selectionRevision, selectOrchard },
          },
        ],
      });
      service = TestBed.inject(OrchardMapDeepLinkService);
      service.setIntent({ subView: 'history', positionId: 'position-a' });
      TestBed.tick();
      expect(service.hasPendingIntent()).toBe(true);
      expect(await service.alignPendingOrchard()).toBe(accepted);
      expect(selectOrchard).toHaveBeenCalledExactlyOnceWith('orchard-1');
      if (accepted) {
        expect(service.consumeIntent()).toMatchObject({
          orchardId: 'orchard-1',
          positionId: 'position-a',
        });
      } else {
        expect(orchardId()).toBe('orchard-2');
        expect(service.consumeIntent()).toBeNull();
      }
    },
  );

  it('clears intent when orchardId switches while already bound', () => {
    service.setIntent({
      subView: 'configure',
      zoneId: 'zone-1',
      rowId: 'row-1',
    });

    orchardId.set('orchard-2');
    TestBed.flushEffects();

    expect(service.hasPendingIntent()).toBe(false);
    expect(service.consumeIntent()).toBeNull();
  });
});
