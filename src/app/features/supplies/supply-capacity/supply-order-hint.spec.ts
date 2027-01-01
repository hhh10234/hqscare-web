import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { OutputContractsService } from '../output-contracts/services/output-contracts.service';
import { SupplyOrderHint } from './supply-order-hint';

const planned = {
  fruitTypeId: 'pomelo',
  varietyId: null,
  quantityKg: 5000,
  deliverBy: '2099-01-20',
};

describe('SupplyOrderHint', () => {
  const service = { supplyCapacity: vi.fn<OutputContractsService['supplyCapacity']>() };

  beforeEach(() => {
    vi.resetAllMocks();
    service.supplyCapacity.mockResolvedValue({
      overdueKg: 0,
      hasUnconvertible: false,
      months: [],
      orchards: [],
      orchardsWithoutEstimate: [],
      byDeadline: { deliverBy: '2099-01-20', availableLowKg: 3000, availableHighKg: 26000 },
    });
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService({ lang: 'en' }),
        { provide: OutputContractsService, useValue: service },
      ],
    });
  });

  /**
   * Renders the hint.
   * @param item - Item being written.
   * @returns {ComponentFixture<SupplyOrderHint>} Fixture.
   */
  function render(item: Record<keyof typeof planned, unknown>): ComponentFixture<SupplyOrderHint> {
    const fixture = TestBed.createComponent(SupplyOrderHint);
    for (const [name, value] of Object.entries(item)) fixture.componentRef.setInput(name, value);
    return fixture;
  }

  it('advises on a complete item and asks only once when just the quantity changes', async () => {
    const fixture = render(planned);
    await vi.waitFor(() => expect(fixture.nativeElement.textContent).toContain('Think it over'));
    expect(service.supplyCapacity).toHaveBeenCalledExactlyOnceWith({
      fruitTypeId: 'pomelo',
      varietyId: undefined,
      deliverBy: '2099-01-20',
    });
    fixture.componentRef.setInput('quantityKg', 1000);
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain('You can take it');
    expect(service.supplyCapacity).toHaveBeenCalledTimes(1);
  });

  it('stays silent while the item is incomplete or the server does not answer', async () => {
    const incomplete = render({ ...planned, quantityKg: null });
    await incomplete.whenStable();
    expect(service.supplyCapacity).not.toHaveBeenCalled();
    service.supplyCapacity.mockRejectedValue(new Error('offline'));
    const failed = render(planned);
    await vi.waitFor(() => expect(service.supplyCapacity).toHaveBeenCalled());
    await failed.whenStable();
    expect(failed.nativeElement.textContent.trim()).toBe('');
  });
});
