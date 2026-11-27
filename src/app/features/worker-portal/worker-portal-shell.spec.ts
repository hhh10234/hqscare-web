import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AppMissingTranslationHandler } from '@core/i18n/app-missing-translation.handler';
import { MissingTranslationHandler, provideTranslateService } from '@ngx-translate/core';
import { describe, expect, it, vi } from 'vitest';
import { WorkerPortalPhase } from './models/worker-portal.model';
import { WorkerPortalFacadeService } from './services/worker-portal-facade.service';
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
});
