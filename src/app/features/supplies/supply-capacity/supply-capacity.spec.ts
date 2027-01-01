import { ComponentFixture, TestBed } from '@angular/core/testing';
import { SupplyCapacityResponse } from '@api/models';
import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import { EMPTY_LOOKUPS } from '../output-contracts/models/contract-lookups.model';
import { OutputContractsService } from '../output-contracts/services/output-contracts.service';
import { SupplyCapacity } from './supply-capacity';

const outlook: SupplyCapacityResponse = {
  overdueKg: 1500,
  hasUnconvertible: false,
  months: [
    {
      month: '2027-01-01',
      supplyLowKg: 34000,
      supplyHighKg: 57000,
      promisedKg: 31000,
      availableLowKg: 3000,
      availableHighKg: 26000,
    },
  ],
  byDeadline: null,
  orchards: [
    {
      memberOrchardId: 'a',
      orchardName: 'Orchard A',
      harvestFrom: '2026-12-10',
      harvestTo: '2027-01-20',
      supplyLowKg: 2400,
      supplyHighKg: 4000,
      acceptedKg: 3000,
      freeLowKg: -600,
      freeHighKg: 1000,
    },
  ],
  orchardsWithoutEstimate: [{ memberOrchardId: 'b', orchardName: 'Orchard B' }],
};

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
    service.supplyCapacity.mockResolvedValue(outlook);
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService({ lang: 'en' }),
        { provide: OutputContractsService, useValue: service },
      ],
    });
    const keys = [
      'about {{low}} – {{high}} tonnes',
      '{{qty}} tonnes of the promised goods are already past their delivery deadline.',
      'Not estimated yet, so not counted: {{names}}.',
      'Not estimated yet, so not counted: {{names}} and {{others}} other orchards.',
      'A poor season would leave you about {{qty}} tonnes short. Ask the orchards again before signing.',
      'Even a good season would leave you about {{qty}} tonnes short.',
    ];
    TestBed.inject(TranslateService).setTranslation(
      'en',
      Object.fromEntries(keys.map((key) => [key, key])),
    );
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

  it('shows ranges for the first active fruit and names the orchards without an estimate', async () => {
    const fixture = await render();
    expect(service.supplyCapacity).toHaveBeenCalledWith({
      fruitTypeId: 'mango',
      varietyId: undefined,
      deliverBy: undefined,
    });
    const text = fixture.nativeElement.textContent;
    expect(text).toContain('about 3 – 26 tonnes');
    expect(text).toContain('1.5 tonnes of the promised goods');
    expect(text).toContain('Not estimated yet, so not counted: Orchard B.');
    // An orchard that agreed to more than its poor season has nothing sure left, not a negative quantity.
    expect(text.replace(/\s+/g, ' ')).toContain('0 – 1,000');
    expect(fixture.nativeElement.querySelector('app-supply-order-advice')).toBeNull();
  });

  it('says that nothing is left instead of a range of zeros', async () => {
    const done = { supplyLowKg: 0, supplyHighKg: 0, freeLowKg: -350, freeHighKg: -350 };
    service.supplyCapacity.mockResolvedValue({
      ...outlook,
      orchards: [{ ...outlook.orchards[0], ...done }],
    });
    const fixture = await render();
    const row: HTMLElement = fixture.nativeElement.querySelector('tbody tr');
    expect(row.textContent).not.toContain('0 –');
    expect(row.textContent?.match(/Nothing left/g)).toHaveLength(2);
  });

  it('names five orchards without an estimate and counts the rest', async () => {
    service.supplyCapacity.mockResolvedValue({
      ...outlook,
      orchardsWithoutEstimate: Array.from({ length: 12 }, (_, index) => ({
        memberOrchardId: `${index}`,
        orchardName: `V${index}`,
      })),
    });
    expect((await render()).nativeElement.textContent).toContain(
      'not counted: V0, V1, V2, V3, V4 and 7 other orchards.',
    );
  });

  it.each([
    ['3', 'You can take it', 'covers this order'],
    ['10', 'Think it over', 'about 7 tonnes short'],
    ['30', 'Better not', 'about 4 tonnes short'],
  ])('answers an order of %s tonnes with "%s"', async (tonnes, title, text) => {
    const fixture = await render();
    service.supplyCapacity.mockResolvedValue({
      ...outlook,
      byDeadline: { deliverBy: '2099-02-28', availableLowKg: 3000, availableHighKg: 26000 },
    });
    fixture.componentInstance['form'].patchValue({ tonnes, month: new Date(2099, 1, 1) });
    await fixture.componentInstance['load']();
    await fixture.whenStable();
    // The order may be delivered until the last day of the month.
    expect(service.supplyCapacity.mock.lastCall?.[0]?.deliverBy).toBe('2099-02-28');
    const advice = fixture.nativeElement.querySelector('app-supply-order-advice').textContent;
    expect(advice).toContain(title);
    expect(advice).toContain(text);
  });

  it('waits for both the quantity and the month of an order', async () => {
    const page = (await render()).componentInstance;
    page['form'].controls.tonnes.setValue('10');
    await page['load']();
    expect(page['orderIncomplete']()).toBe(true);
    expect(service.supplyCapacity).toHaveBeenCalledTimes(1);
  });

  it('offers varieties of the chosen fruit only and clears the variety when the fruit changes', async () => {
    const page = (await render()).componentInstance;
    expect(page['varieties']().map((v) => v.id)).toEqual(['cat-chu']);
    page['form'].controls.varietyId.setValue('cat-chu');
    page['form'].controls.fruitTypeId.setValue('old');
    expect(page['form'].controls.varietyId.value).toBeNull();
  });

  it('explains an empty outlook when no orchard has estimated the fruit', async () => {
    service.supplyCapacity.mockResolvedValue({
      ...outlook,
      overdueKg: 0,
      hasUnconvertible: true,
      months: [],
      orchards: [],
    });
    const text = (await render()).nativeElement.textContent;
    expect(text).toContain('No orchard has estimated this fruit yet');
    expect(text).toContain('cannot be converted to kilograms');
  });
});
