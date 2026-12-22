import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { EMPTY_LOOKUPS } from '../output-contracts/models/contract-lookups.model';
import { OutputContractsService } from '../output-contracts/services/output-contracts.service';
import { SupplyCapacity } from './supply-capacity';

describe('SupplyCapacity', () => {
  const service = {
    lookups: vi.fn<OutputContractsService['lookups']>(),
    supplyCapacity: vi.fn<OutputContractsService['supplyCapacity']>(),
  };

  beforeEach(() => {
    vi.resetAllMocks();
    service.lookups.mockResolvedValue({
      ...EMPTY_LOOKUPS,
      fruitTypes: [
        { id: 'old', label: 'Old fruit', active: false },
        { id: 'mango', label: 'Mango', active: true },
      ],
      varieties: [
        { id: 'cat-chu', label: 'Cat Chu', active: true, parentId: 'mango' },
        { id: 'other', label: 'Other', active: true, parentId: 'pomelo' },
      ],
    });
    service.supplyCapacity.mockResolvedValue({
      hasExpectedYield: true,
      hasUnconvertible: false,
      months: [
        {
          month: '2027-01-01',
          expectedKg: 1000,
          committedKg: 900,
          deliveredKg: 300,
          availableKg: -200,
          orchards: [
            {
              memberOrchardId: 'orchard',
              orchardName: 'Orchard A',
              expectedKg: 1000,
              committedKg: 900,
              deliveredKg: 300,
              availableKg: -200,
            },
          ],
        },
      ],
    });
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService({ lang: 'en' }),
        { provide: OutputContractsService, useValue: service },
      ],
    });
  });

  /**
   * Renders the page and waits for its first load.
   * @returns {Promise<ComponentFixture<SupplyCapacity>>} Stable fixture.
   */
  async function render(): Promise<ComponentFixture<SupplyCapacity>> {
    const fixture = TestBed.createComponent(SupplyCapacity);
    await fixture.whenStable();
    return fixture;
  }

  it('loads six months of the first active fruit type and flags months promised too much', async () => {
    const fixture = await render();
    const now = new Date();
    const query = service.supplyCapacity.mock.lastCall?.[0];
    expect(query?.fruitTypeId).toBe('mango');
    expect(query?.from).toMatch(/^\d{4}-\d{2}-01$/);
    expect(new Date(query?.to ?? '').getMonth()).toBe((now.getMonth() + 5) % 12);
    expect(fixture.nativeElement.textContent).toContain('Promised too much');
    expect(fixture.nativeElement.textContent).not.toContain('Orchard A');
    fixture.componentInstance['toggle']('2027-01-01');
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain('Orchard A');
  });

  it('offers varieties of the chosen fruit only and clears the variety when the fruit changes', async () => {
    const page = (await render()).componentInstance;
    expect(page['varieties']().map((v) => v.id)).toEqual(['cat-chu']);
    page['form'].controls.varietyId.setValue('cat-chu');
    page['form'].controls.fruitTypeId.setValue('old');
    expect(page['form'].controls.varietyId.value).toBeNull();
  });

  it.each([
    [new Date(2027, 5, 1), new Date(2027, 4, 1)],
    [new Date(2027, 0, 1), new Date(2029, 0, 1)],
  ])('does not ask the server for a period it refuses (%s to %s)', async (from, to) => {
    const page = (await render()).componentInstance;
    page['form'].patchValue({ from, to });
    await page['load']();
    expect(page['periodInvalid']()).toBe(true);
    expect(service.supplyCapacity).toHaveBeenCalledTimes(1);
  });

  it('explains an empty plan when no orchard entered an expected yield', async () => {
    service.supplyCapacity.mockResolvedValue({
      hasExpectedYield: false,
      hasUnconvertible: true,
      months: [],
    });
    const fixture = await render();
    expect(fixture.nativeElement.textContent).toContain('No orchard has entered an expected yield');
    expect(fixture.nativeElement.textContent).toContain('cannot be converted to kilograms');
  });
});
