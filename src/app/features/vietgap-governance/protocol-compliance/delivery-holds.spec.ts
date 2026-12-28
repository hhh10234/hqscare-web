import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AuthService } from '@core/auth/auth.service';
import { provideTranslateService } from '@ngx-translate/core';
import { DeliveryHolds } from './delivery-holds';
import { ProtocolComplianceService } from './services/protocol-compliance.service';

describe('DeliveryHolds', () => {
  const season = '11111111-1111-4111-8111-111111111111';
  const verifier = '22222222-2222-4222-8222-222222222222';
  const epoch = signal(1);
  const holds = vi.fn();
  const decideHold = vi.fn();
  const item = {
    requestId: season,
    reason: 'Trace',
    heldAt: '2026-12-23T00:00:00Z',
    releasedAt: null,
    canRelease: true,
  };

  beforeEach(() => {
    epoch.set(1);
    holds.mockReset().mockResolvedValue([item]);
    decideHold.mockReset();
    TestBed.configureTestingModule({
      imports: [DeliveryHolds],
      providers: [
        provideTranslateService(),
        {
          provide: AuthService,
          useValue: { sessionEpoch: epoch, currentRole: signal('CooperativeRepresentative') },
        },
        { provide: ProtocolComplianceService, useValue: { holds, decideHold } },
      ],
    });
  });

  it('preserves the placement request ID across an uncertain outcome and clears only after success', async () => {
    const fixture = TestBed.createComponent(DeliveryHolds);
    fixture.componentRef.setInput('seasonId', season);
    fixture.detectChanges();
    await fixture.whenStable();
    const panel = fixture.componentInstance;
    await panel['decide']();
    expect(decideHold).not.toHaveBeenCalled();
    panel['reason'].setValue(' Trace ');
    panel['verifier'].setValue(verifier);
    decideHold.mockRejectedValueOnce(new Error('Transport')).mockResolvedValueOnce(item);
    await panel['decide']();
    expect(panel['reason'].value).toBe(' Trace ');
    await panel['decide']();
    expect(decideHold.mock.calls[0]?.[1]).toEqual(decideHold.mock.calls[1]?.[1]);
    expect(decideHold.mock.calls[0]?.[1]).toMatchObject({
      assignedVerifierId: verifier,
      reason: 'Trace',
      releaseReference: null,
    });
    expect(panel['reason'].value).toBe('');
  });

  it('requires assignment and evidence and discards the result after a session change', async () => {
    const fixture = TestBed.createComponent(DeliveryHolds);
    fixture.componentRef.setInput('seasonId', season);
    fixture.detectChanges();
    await fixture.whenStable();
    const panel = fixture.componentInstance;
    await panel['decide'](item, ' ');
    await panel['decide']({ ...item, canRelease: false }, 'trace');
    expect(decideHold).not.toHaveBeenCalled();
    decideHold.mockImplementationOnce(async () => {
      epoch.set(2);
      return { ...item, canRelease: false };
    });
    await panel['decide'](item, ' trace ');
    expect(decideHold.mock.calls[0]?.[1]).toEqual({
      requestId: season,
      assignedVerifierId: null,
      reason: null,
      releaseReference: 'trace',
    });
    expect(panel['rows']()[0]?.canRelease).toBe(true);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).not.toContain('Trace');
  });
});
