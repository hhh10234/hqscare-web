import { registerLocaleData } from '@angular/common';
import localeVi from '@angular/common/locales/vi';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { CropSeasonDetailResponse as CropSeasonDetailDto } from '@api/models/crop-season-detail-response';
import { ModalActionToastService } from '@core/notifications/modal-action-toast.service';
import { provideTranslateService } from '@ngx-translate/core';
import { CropSeasonService } from '../services/crop-season.service';
import { CropSeasonExpectedYield } from './crop-season-expected-yield';

const season: CropSeasonDetailDto = {
  id: 'season',
  status: 'Active',
  startDate: '2026-08-01',
  endDate: '2027-03-31',
  rowVersion: 'RV',
};

registerLocaleData(localeVi, 'vi');

describe('CropSeasonExpectedYield', () => {
  const service = { setExpectedYield: vi.fn<CropSeasonService['setExpectedYield']>() };

  beforeEach(() => {
    vi.resetAllMocks();
    service.setExpectedYield.mockResolvedValue({ ok: true, value: undefined });
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService({ lang: 'en' }),
        { provide: CropSeasonService, useValue: service },
        { provide: ModalActionToastService, useValue: { show: vi.fn() } },
      ],
    });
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

  it('saves the yield with its harvest period and asks the page to reload', async () => {
    const block = (await render(season)).componentInstance;
    const saved = vi.fn();
    block.saved.subscribe(saved);
    block['open']();
    block['form'].setValue({
      expectedYieldKg: '12500',
      harvestFrom: new Date(2027, 0, 5),
      harvestTo: new Date(2027, 1, 20),
    });
    await block['save']();
    expect(service.setExpectedYield).toHaveBeenCalledWith(
      'season',
      {
        expectedYieldKg: 12500,
        harvestFrom: '2027-01-05',
        harvestTo: '2027-02-20',
        rowVersion: 'RV',
      },
      expect.any(Function),
    );
    expect(saved).toHaveBeenCalledTimes(1);
    expect(block['visible']()).toBe(false);
  });

  it('does not send a harvest that ends before it starts', async () => {
    const block = (await render(season)).componentInstance;
    block['open']();
    block['form'].setValue({
      expectedYieldKg: '12500',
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
    const block = (await render({ ...season, expectedYieldKg: 900 })).componentInstance;
    block['open']();
    await block['clear']();
    expect(block['error']()).toBe('Refused');
    expect(block['visible']()).toBe(true);
  });

  it('only lets the owner of an active season edit it', async () => {
    expect((await render(season)).nativeElement.textContent).toContain('Enter expected yield');
    expect((await render(season, false)).nativeElement.querySelector('button')).toBeNull();
    expect(
      (await render({ ...season, status: 'Closed' })).nativeElement.querySelector('button'),
    ).toBeNull();
  });
});
