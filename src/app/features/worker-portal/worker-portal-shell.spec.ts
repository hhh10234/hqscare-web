import { APP_BASE_HREF, BrowserPlatformLocation, PlatformLocation } from '@angular/common';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { AppMissingTranslationHandler } from '@core/i18n/app-missing-translation.handler';
import { MissingTranslationHandler, provideTranslateService } from '@ngx-translate/core';
import { describe, expect, it, vi } from 'vitest';
import { WorkerPortalPhase } from './models/worker-portal.model';
import { WorkerPortalFacadeService } from './services/worker-portal-facade.service';
import { extractAndScrubWorkerPortalToken } from './utils/worker-portal-jwt.util';
import { WorkerPortalShell } from './worker-portal-shell';

/**
 * Safely narrows Angular fixture nativeElement without type assertions.
 *
 * @param {ComponentFixture<T>} fixture - Component fixture under test.
 * @returns {HTMLElement} Verified HTML root element.
 */
function getRootElement<T>(fixture: ComponentFixture<T>): HTMLElement {
  const el: unknown = fixture.nativeElement;
  if (!(el instanceof HTMLElement)) {
    throw new Error('Expected HTMLElement root element.');
  }
  return el;
}

describe('WorkerPortalShell', () => {
  it('initializes from window URL immediately, shows countdown & Leave session when active, and renders outside AppLayout', async () => {
    const phaseSig = signal<WorkerPortalPhase>('entry');
    const remainingSig = signal<number | null>(null);
    const locationStatusSig = signal<'present' | 'missing' | 'malformed' | null>(null);
    const terminalSig = signal<'Denied' | 'Expired' | null>(null);
    const initializeSpy = vi.fn().mockResolvedValue(undefined);
    const exitSpy = vi.fn();

    await TestBed.configureTestingModule({
      imports: [WorkerPortalShell],
      providers: [
        provideTranslateService({
          missingTranslationHandler: {
            provide: MissingTranslationHandler,
            useClass: AppMissingTranslationHandler,
          },
        }),
        {
          provide: WorkerPortalFacadeService,
          useValue: {
            session: {
              phase: phaseSig,
              remainingSeconds: remainingSig,
              joinPrincipal: signal(null),
              recoveryPrincipal: signal(null),
              taskPrincipal: signal(null),
            },
            locationTokenStatus: locationStatusSig,
            globalError: signal(null),
            recoveryTerminalStatus: terminalSig,
            admissionReceiptId: signal<string | null>(null),
            joinSubmitting: signal(false),
            joinError: signal(null),
            requiresExplicitRejoin: signal(false),
            joinSidBlocked: signal(false),
            joinCommitUnknown: signal(null),
            initializeFromWindow: initializeSpy,
            exitPortal: exitSpy,
          },
        },
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(WorkerPortalShell);
    fixture.detectChanges();
    const root = getRootElement(fixture);

    expect(initializeSpy).toHaveBeenCalledTimes(1);
    expect(root.querySelector('app-layout')).toBeNull();
    expect(root.textContent).toContain('Open a valid worker invitation link');
    expect(root.querySelectorAll('.p-skeleton').length).toBe(0);

    phaseSig.set('bootstrapping');
    fixture.detectChanges();
    expect(root.querySelectorAll('.p-skeleton').length).toBeGreaterThan(0);

    phaseSig.set('invalid');
    locationStatusSig.set('malformed');
    fixture.detectChanges();
    expect(root.textContent).toContain('Invalid invitation link format');

    phaseSig.set('expired');
    terminalSig.set(null);
    fixture.detectChanges();
    expect(root.textContent).toContain('Worker session has expired');

    // Simulate active countdown display + Leave session trigger
    phaseSig.set('join');
    remainingSig.set(3665);
    fixture.detectChanges();
    expect(root.textContent).toContain('01:01:05');

    const leaveButton = Array.from(root.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Leave session'),
    );
    expect(leaveButton).toBeTruthy();
    leaveButton?.click();
    expect(exitSpy).toHaveBeenCalledTimes(1);
  });

  it('re-initializes on same-route hashchange while mounted and stops listening after destroy', async () => {
    const initializeSpy = vi.fn().mockResolvedValue(undefined);
    await TestBed.configureTestingModule({
      imports: [WorkerPortalShell],
      providers: [
        provideTranslateService({
          missingTranslationHandler: {
            provide: MissingTranslationHandler,
            useClass: AppMissingTranslationHandler,
          },
        }),
        {
          provide: WorkerPortalFacadeService,
          useValue: {
            session: {
              phase: signal<WorkerPortalPhase>('entry'),
              remainingSeconds: signal<number | null>(null),
              joinPrincipal: signal(null),
              recoveryPrincipal: signal(null),
              taskPrincipal: signal(null),
            },
            locationTokenStatus: signal<'present' | 'missing' | 'malformed' | null>(null),
            globalError: signal(null),
            recoveryTerminalStatus: signal<'Denied' | 'Expired' | null>(null),
            admissionReceiptId: signal<string | null>(null),
            joinSubmitting: signal(false),
            joinError: signal(null),
            requiresExplicitRejoin: signal(false),
            joinSidBlocked: signal(false),
            joinCommitUnknown: signal(null),
            initializeFromWindow: initializeSpy,
            exitPortal: vi.fn(),
          },
        },
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(WorkerPortalShell);
    fixture.detectChanges();
    expect(initializeSpy).toHaveBeenCalledTimes(1);

    try {
      window.location.hash = '#token=AbCdEfGhIjKlMnOpQrStUvWxYz0123456789_-AbCdE';
      window.dispatchEvent(new HashChangeEvent('hashchange'));
      expect(initializeSpy).toHaveBeenCalledTimes(2);

      fixture.destroy();
      window.dispatchEvent(new HashChangeEvent('hashchange'));
      expect(initializeSpy).toHaveBeenCalledTimes(2);
    } finally {
      window.history.replaceState(null, '', '/');
    }
  });

  it('re-scrubs Router-restored same hash without duplicate initializeFromWindow and handles new programmatic router #token navigation', async () => {
    const tokenA = 'AbCdEfGhIjKlMnOpQrStUvWxYz0123456789_-AbCdA';
    const tokenB = 'AbCdEfGhIjKlMnOpQrStUvWxYz0123456789_-AbCdB';
    const initializeSpy = vi.fn().mockImplementation(async () => {
      extractAndScrubWorkerPortalToken(window);
    });

    await TestBed.configureTestingModule({
      imports: [WorkerPortalShell],
      providers: [
        provideRouter([{ path: 'worker-portal', component: WorkerPortalShell }]),
        { provide: PlatformLocation, useClass: BrowserPlatformLocation },
        { provide: APP_BASE_HREF, useValue: '/' },
        provideTranslateService({
          missingTranslationHandler: {
            provide: MissingTranslationHandler,
            useClass: AppMissingTranslationHandler,
          },
        }),
        {
          provide: WorkerPortalFacadeService,
          useValue: {
            session: {
              phase: signal<WorkerPortalPhase>('entry'),
              remainingSeconds: signal<number | null>(null),
              joinPrincipal: signal(null),
              recoveryPrincipal: signal(null),
              taskPrincipal: signal(null),
            },
            locationTokenStatus: signal<'present' | 'missing' | 'malformed' | null>(null),
            globalError: signal(null),
            recoveryTerminalStatus: signal<'Denied' | 'Expired' | null>(null),
            admissionReceiptId: signal<string | null>(null),
            joinSubmitting: signal(false),
            joinError: signal(null),
            requiresExplicitRejoin: signal(false),
            joinSidBlocked: signal(false),
            joinCommitUnknown: signal(null),
            initializeFromWindow: initializeSpy,
            exitPortal: vi.fn(),
          },
        },
      ],
    }).compileComponents();

    const router = TestBed.inject(Router);
    await router.navigateByUrl('/worker-portal');
    const fixture = TestBed.createComponent(WorkerPortalShell);
    fixture.detectChanges();
    expect(initializeSpy).toHaveBeenCalledTimes(1);

    try {
      // 1) Same-route hashchange initializes once & scrubs URL
      window.location.hash = `#token=${tokenA}`;
      window.dispatchEvent(new HashChangeEvent('hashchange'));
      expect(initializeSpy).toHaveBeenCalledTimes(2);
      expect(window.location.hash).toBe('');

      // 2) Router finishing NavigationEnd with the same hash scrubs it again WITHOUT re-calling initializeFromWindow
      const nav2 = await router.navigateByUrl(`/worker-portal#token=${tokenA}`);
      expect(nav2).toBe(true);
      expect(window.location.hash).toBe('');
      expect(initializeSpy).toHaveBeenCalledTimes(2);

      // 3) Programmatic router navigation to a NEW #token= triggers initializeFromWindow once & scrubs URL
      const nav3 = await router.navigateByUrl(`/worker-portal#token=${tokenB}`);
      expect(nav3).toBe(true);
      expect(window.location.hash).toBe('');
      expect(initializeSpy).toHaveBeenCalledTimes(3);
    } finally {
      fixture.destroy();
      window.history.replaceState(null, '', '/');
    }
  });
});
