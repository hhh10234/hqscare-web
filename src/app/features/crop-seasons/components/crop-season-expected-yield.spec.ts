import { registerLocaleData } from '@angular/common';
import localeVi from '@angular/common/locales/vi';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { CropSeasonDetailResponse as CropSeasonDetailDto } from '@api/models/crop-season-detail-response';
import { YieldHistoryResponse } from '@api/models/yield-history-response';
import { ModalActionToastService } from '@core/notifications/modal-action-toast.service';
import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import { CropSeasonService } from '../services/crop-season.service';
import { CropSeasonExpectedYield } from './crop-season-expected-yield';

const season: CropSeasonDetailDto = {
  id: 'season',
  status: 'Active',
  startDate: '2026-08-01',
  rowVersion: 'RV',
};
const history: YieldHistoryResponse = {
  seasons: [
    {
      cropSeasonId: 'last',
      seasonName: 'Season 2025',
      harvestedKg: 3200,
      harvestFrom: '2025-12-10',
      harvestTo: '2026-01-20',
    },
  ],
  averageKg: 3200,
  suggestedHarvestFrom: '2026-12-10',
  suggestedHarvestTo: '2027-01-20',
  marginPercent: 25,
};
const noHistory: YieldHistoryResponse = {
  seasons: [],
  averageKg: null,
  suggestedHarvestFrom: null,
  suggestedHarvestTo: null,
  marginPercent: 25,
};

registerLocaleData(localeVi, 'vi');

describe('CropSeasonExpectedYield', () => {
  const service = {
    setExpectedYield: vi.fn<CropSeasonService['setExpectedYield']>(),
    getYieldHistory: vi.fn<CropSeasonService['getYieldHistory']>(),
  };

  beforeEach(() => {
    vi.resetAllMocks();
    service.setExpectedYield.mockResolvedValue({ ok: true, value: undefined });
    service.getYieldHistory.mockResolvedValue({ ok: true, value: history });
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService({ lang: 'en' }),
        { provide: CropSeasonService, useValue: service },
        { provide: ModalActionToastService, useValue: { show: vi.fn() } },
      ],
    });
    const keys = [
      'about {{low}} – {{high}} kg',
      'The previous season of this zone gave {{kg}} kg.',
      'The last {{count}} seasons of this zone gave {{kg}} kg on average.',
    ];
    TestBed.inject(TranslateService).setTranslation(
      'en',
      Object.fromEntries(keys.map((key) => [key, key])),
    );
  });

  /**
   * Renders the block for one season.
   * @param value - Season shown.
   * @param editable - Whether the owner may change it.
   * @returns {Promise<ComponentFixture<CropSeasonExpectedYield>>} Stable fixture.
   */
  async function render(
    value: CropSeasonDetailDto,
    editable = true,
  ): Promise<ComponentFixture<CropSeasonExpectedYield>> {
    const fixture = TestBed.createComponent(CropSeasonExpectedYield);
    fixture.componentRef.setInput('season', value);
    fixture.componentRef.setInput('editable', editable);
    await fixture.whenStable();
    return fixture;
  }

  it('starts from the previous season, shows the range and sends the answer', async () => {
    const fixture = await render(season);
    const block = fixture.componentInstance;
    const saved = vi.fn();
    block.saved.subscribe(saved);
    await block['open']();
    await fixture.whenStable();
    expect(document.body.textContent).toContain('The previous season of this zone gave 3.200 kg.');
    expect(document.querySelector('#previous-yield')).toBeNull();
    expect(document.body.textContent).toContain('about 2.400 – 4.000 kg');
    block['form'].controls.outlook.setValue('More');
    await fixture.whenStable();
    expect(document.body.textContent).toContain('about 3.000 – 5.000 kg');
    await block['save']();
    expect(service.setExpectedYield).toHaveBeenCalledWith(
      'season',
      {
        outlook: 'More',
        previousYieldKg: 3200,
        harvestFrom: '2026-12-10',
        harvestTo: '2027-01-20',
        rowVersion: 'RV',
      },
      expect.any(Function),
    );
    expect(saved).toHaveBeenCalledTimes(1);
    expect(block['visible']()).toBe(false);
  });

  it('asks for the remembered figure when the system has no earlier season', async () => {
    service.getYieldHistory.mockResolvedValue({ ok: true, value: noHistory });
    const fixture = await render(season);
    const block = fixture.componentInstance;
    await block['open']();
    await fixture.whenStable();
    expect(document.querySelector('#previous-yield')).not.toBeNull();
    expect(block['preview']()).toBeNull();
    block['form'].patchValue({
      harvestFrom: new Date(2027, 0, 5),
      harvestTo: new Date(2027, 1, 20),
    });
    await block['save']();
    expect(service.setExpectedYield).not.toHaveBeenCalled();
    block['form'].controls.previousYieldKg.setValue('900');
    expect(block['preview']()).toEqual({ lowKg: 680, highKg: 1130 });
    await block['save']();
    expect(service.setExpectedYield).toHaveBeenCalledTimes(1);
  });

  it('does not send a harvest that ends before it starts', async () => {
    const block = (await render(season)).componentInstance;
    await block['open']();
    block['form'].patchValue({
      harvestFrom: new Date(2027, 1, 20),
      harvestTo: new Date(2027, 0, 5),
    });
    await block['save']();
    expect(service.setExpectedYield).not.toHaveBeenCalled();
  });

  it('keeps the dialog open with the reason when the server refuses', async () => {
    service.setExpectedYield.mockResolvedValue({
      ok: false,
      error: {
        kind: 'validation',
        messageKey: 'Refused',
        fieldErrors: {},
        oneTimeDateErrors: {},
        expectedReviewDateErrors: {},
        unmappedErrors: [],
        uncertain: false,
      },
    });
    const fixture = await render({
      ...season,
      yieldOutlook: 'Less',
      previousYieldKg: 1200,
      expectedYieldLowKg: 680,
      expectedYieldHighKg: 1130,
      expectedHarvestFrom: '2026-12-01',
      expectedHarvestTo: '2026-12-31',
    });
    const block = fixture.componentInstance;
    expect(fixture.nativeElement.textContent).toContain('about 680 – 1.130 kg');
    await block['open']();
    expect(block['form'].controls.outlook.value).toBe('Less');
    expect(block['form'].controls.harvestFrom.value).toEqual(new Date(2026, 11, 1));
    await block['clear']();
    expect(service.setExpectedYield.mock.lastCall?.[1]).toEqual({
      outlook: null,
      previousYieldKg: null,
      harvestFrom: null,
      harvestTo: null,
      rowVersion: 'RV',
    });
    expect(block['error']()).toBe('Refused');
    expect(block['visible']()).toBe(true);
  });

  it('only lets the owner of an active season edit it', async () => {
    expect((await render(season)).nativeElement.textContent).toContain('Estimate the yield');
    expect((await render(season, false)).nativeElement.querySelector('button')).toBeNull();
    expect(
      (await render({ ...season, status: 'Closed' })).nativeElement.querySelector('button'),
    ).toBeNull();
  });
});
