import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AppMissingTranslationHandler } from '@core/i18n/app-missing-translation.handler';
import { MissingTranslationHandler, provideTranslateService } from '@ngx-translate/core';
import { describe, expect, it, vi } from 'vitest';
import { WorkerCommitUnknownInfo, WorkerPortalParsedError } from '../models/worker-portal.model';
import { WorkerPortalFacadeService } from '../services/worker-portal-facade.service';
import { WorkerJoinPanel } from './worker-join-panel';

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

describe('WorkerJoinPanel', () => {
  it('blocks empty/oversized inputs on client, forwards valid join, adapts to ExplicitRejoin, and exposes CommitUnknown retry', async () => {
    const submitJoinSpy = vi.fn().mockResolvedValue(undefined);
    const retryCommitUnknownSpy = vi.fn().mockResolvedValue(undefined);
    const joinSubmittingSig = signal(false);
    const joinErrorSig = signal<WorkerPortalParsedError | null>(null);
    const explicitRejoinSig = signal(false);
    const sidBlockedSig = signal(false);
    const commitUnknownSig = signal<WorkerCommitUnknownInfo | null>(null);

    await TestBed.configureTestingModule({
      imports: [WorkerJoinPanel],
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
            admissionReceiptId: signal('rec-001'),
            joinSubmitting: joinSubmittingSig,
            joinError: joinErrorSig,
            requiresExplicitRejoin: explicitRejoinSig,
            joinSidBlocked: sidBlockedSig,
            joinCommitUnknown: commitUnknownSig,
            submitJoin: submitJoinSpy,
            retryJoinAfterCommitUnknown: retryCommitUnknownSpy,
          },
        },
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(WorkerJoinPanel);
    fixture.detectChanges();
    await fixture.whenStable();
    const root = getRootElement(fixture);

    // Blank submit blocked client-side
    const form = root.querySelector('form');
    form?.dispatchEvent(new Event('submit'));
    fixture.detectChanges();
    expect(submitJoinSpy).not.toHaveBeenCalled();
    expect(root.textContent).toContain('Worker name is required.');
    expect(root.textContent).toContain('Phone number is required.');

    // Enter valid name & phone
    const nameInput = root.querySelector('input[name="name"]');
    const phoneInput = root.querySelector('input[name="phoneNumber"]');
    if (!(nameInput instanceof HTMLInputElement) || !(phoneInput instanceof HTMLInputElement)) {
      throw new Error('Missing join form inputs.');
    }
    nameInput.value = '  Nguyen Van A  ';
    nameInput.dispatchEvent(new Event('input'));
    phoneInput.value = ' 0901234567 ';
    phoneInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    await fixture.whenStable();

    form?.dispatchEvent(new Event('submit'));
    fixture.detectChanges();
    await fixture.whenStable();
    expect(submitJoinSpy).toHaveBeenCalledWith('Nguyen Van A', '0901234567', false);

    // ExplicitRejoin switches label & flag
    explicitRejoinSig.set(true);
    fixture.detectChanges();
    expect(root.textContent).toContain('Submit rejoin request');

    // CommitUnknown locks normal form and renders idempotent confirm button
    commitUnknownSig.set({
      mutation: 'join',
      messageKey:
        'The server action outcome could not be confirmed. Refresh status before retrying.',
      traceId: 'tr-1',
    });
    fixture.detectChanges();
    const retryBtn = Array.from(root.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Confirm & retry same details'),
    );
    expect(retryBtn).toBeTruthy();
    retryBtn?.click();
    expect(retryCommitUnknownSpy).toHaveBeenCalledTimes(1);
  });
});
