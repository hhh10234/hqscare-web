import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { NoOrchardError, OutputSupplyService } from '../services/output-supply.service';
import { MyContributions } from './my-contributions';

describe('MyContributions recovery', () => {
  const orchardId = '10000000-0000-4000-8000-000000000001';
  const service = {
    orchardId: vi.fn<OutputSupplyService['orchardId']>(),
    contributions: vi.fn<OutputSupplyService['contributions']>(),
    publishedRequests: vi.fn<OutputSupplyService['publishedRequests']>(),
    supplementaryRequests: vi.fn<OutputSupplyService['supplementaryRequests']>(),
    units: vi.fn<OutputSupplyService['units']>(),
  };
  beforeEach(() => {
    vi.resetAllMocks();
    service.orchardId.mockResolvedValue(orchardId);
    service.contributions.mockResolvedValue([]);
    service.publishedRequests.mockResolvedValue([]);
    service.supplementaryRequests.mockResolvedValue([]);
    service.units.mockResolvedValue([]);
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService({ lang: 'en' }),
        { provide: OutputSupplyService, useValue: service },
      ],
    });
  });

  it('retries contributions for the current orchard and distinguishes a successful empty list', async () => {
    service.contributions.mockRejectedValueOnce(new HttpErrorResponse({ status: 503 }));
    const fixture = TestBed.createComponent(MyContributions);
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    expect(root.textContent).not.toContain('No supply activity');
    const retry = Array.from(root.querySelectorAll('button')).find(
      (button) => button.textContent?.trim() === 'Retry',
    );
    retry?.click();
    await fixture.whenStable();
    expect(service.contributions).toHaveBeenCalledTimes(2);
    expect(service.contributions).toHaveBeenLastCalledWith(orchardId);
    expect(root.textContent).toContain('No supply activity for your orchard yet.');
    expect(
      root.querySelector(
        'button .pi-refresh, button.pi-refresh, [aria-label*="Refresh" i], [title*="Refresh" i], [aria-label="Reload record"], [title="Reload record"]',
      ),
    ).toBeNull();
    expect(
      Array.from(root.querySelectorAll('button'), (button) => button.textContent?.trim()),
    ).not.toContainEqual(expect.stringMatching(/^(?:Refresh|Reload record|Retry)$/i));
  });

  it('keeps the unlinked account notice separate from read errors', async () => {
    service.orchardId.mockRejectedValueOnce(new NoOrchardError());
    const fixture = TestBed.createComponent(MyContributions);
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    expect(root.textContent).toContain('Your account is not linked to an orchard yet.');
    expect(service.contributions).not.toHaveBeenCalled();
    expect(root.textContent).not.toContain('Retry');
  });
});
