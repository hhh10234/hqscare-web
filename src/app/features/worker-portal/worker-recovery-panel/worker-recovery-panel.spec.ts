import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AppMissingTranslationHandler } from '@core/i18n/app-missing-translation.handler';
import { MissingTranslationHandler, provideTranslateService } from '@ngx-translate/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { WorkerCommitUnknownInfo, WorkerRecoveryPrincipal } from '../models/worker-portal.model';
import { WorkerPortalFacadeService } from '../services/worker-portal-facade.service';
import { WorkerRecoveryPanel } from './worker-recovery-panel';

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

describe('WorkerRecoveryPanel', () => {
  beforeEach(() => {
    TestBed.resetTestingModule();
  });

  it('renders semantic WorkerPortal.RejoinStatus.* key, paused banners, and 429 cooldown without colliding with Pending', async () => {
    const manualSpy = vi.fn().mockResolvedValue(undefined);
    const principalSig = signal<WorkerRecoveryPrincipal | null>({
      scheme: 'WorkerRecovery',
      accessToken: 'rec-jwt',
      expiresAtMs: Date.now() + 900_000,
      expiresAtIso: '2026-11-28T00:00:00Z',
      taskId: 'task-1',
      requestId: 'req-123',
      admissionReceiptId: 'rec-999',
      status: 'Pending',
    });
    const pausedSig = signal<'hidden' | 'offline' | null>(null);
    const cooldownSig = signal<number>(0);
    const commitUnknownSig = signal<WorkerCommitUnknownInfo | null>(null);

    await TestBed.configureTestingModule({
      imports: [WorkerRecoveryPanel],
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
            session: { recoveryPrincipal: principalSig },
            recoveryPollingPausedReason: pausedSig,
            recoveryCooldownSeconds: cooldownSig,
            recoveryRedeemInFlight: signal(false),
            recoveryCommitUnknown: commitUnknownSig,
            recoveryError: signal(null),
            manualCheckRecoveryStatus: manualSpy,
          },
        },
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(WorkerRecoveryPanel);
    fixture.detectChanges();
    const root = getRootElement(fixture);

    expect(root.textContent).toContain('rec-999');
    expect(root.textContent).toContain('req-123');
    expect(root.textContent).toContain('WorkerPortal.RejoinStatus.Pending');

    pausedSig.set('offline');
    fixture.detectChanges();
    expect(root.textContent).toContain('Network connection lost');

    cooldownSig.set(12);
    fixture.detectChanges();
    const buttons = Array.from(root.querySelectorAll('button'));
    const checkBtn = buttons.find((button) => button.textContent?.trim() === 'Retry in 12s');
    expect(checkBtn).toBeDefined();
    expect(checkBtn?.disabled).toBe(true);
    const copyBtn = buttons.find(
      (button) => button.textContent?.trim() === 'Copy admission receipt',
    );
    expect(copyBtn).toBeDefined();
    expect(copyBtn?.disabled).toBe(false);

    cooldownSig.set(0);
    commitUnknownSig.set({
      mutation: 'redeem',
      messageKey:
        'The server action outcome could not be confirmed. Refresh status before retrying.',
    });
    fixture.detectChanges();
    const verifyBtn = Array.from(root.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Verify approval status'),
    );
    expect(verifyBtn).toBeTruthy();
    verifyBtn?.click();
    expect(manualSpy).toHaveBeenCalledTimes(1);
  });
});
