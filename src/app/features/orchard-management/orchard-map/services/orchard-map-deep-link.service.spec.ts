import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AuthService } from '@core/auth/auth.service';
import { OrchardContextService } from '@core/orchard-context/services/orchard-context.service';
import { OrchardMapDeepLinkService } from './orchard-map-deep-link.service';

describe('OrchardMapDeepLinkService', () => {
  let service: OrchardMapDeepLinkService;
  let sessionEpoch: ReturnType<typeof signal<number>>;
  let orchardId: ReturnType<typeof signal<string | null>>;

  beforeEach(() => {
    sessionEpoch = signal(1);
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
