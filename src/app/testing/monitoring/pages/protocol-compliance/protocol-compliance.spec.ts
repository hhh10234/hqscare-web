import { SEASON_FEATURE_PROVIDERS } from '@app/season-feature.composition';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { ActivatedRoute, convertToParamMap, provideRouter, Router } from '@angular/router';
import { AuthService } from '@core/auth/auth.service';
import { ProtocolComplianceService } from '@features/vietgap-governance/protocol-compliance/services/protocol-compliance.service';
import { PhiEvidenceService } from '@features/crop-seasons/services/phi-evidence.service';
import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import { providePrimeNG } from 'primeng/config';
import { Tooltip } from 'primeng/tooltip';
import { BehaviorSubject, firstValueFrom } from 'rxjs';
import { ProtocolCompliance } from '@features/vietgap-governance/protocol-compliance/protocol-compliance';

const ORCHARD_ID = '11111111-1111-4111-8111-111111111111';

/**
 * Selects an item through the rendered PrimeNG combobox and checks its label association.
 * @param fixture - Rendered test fixture.
 * @param id - Combobox input ID.
 * @param label - Localized option label.
 * @returns {Promise<void>} Resolves after the selection renders and the listbox closes.
 */
async function chooseOption(
  fixture: ComponentFixture<unknown>,
  id: string,
  label: string,
): Promise<void> {
  const root: HTMLElement = fixture.nativeElement;
  const combobox = root.querySelector<HTMLElement>('[role="combobox"]#' + id);
  const fieldLabel = root.querySelector<HTMLLabelElement>('label[for="' + id + '"]');
  expect(combobox).toBeTruthy();
  expect(fieldLabel?.id).toBe(id + '-label');
  expect(combobox?.getAttribute('aria-labelledby')).toBe(fieldLabel?.id);
  if (combobox?.getAttribute('aria-expanded') !== 'true') {
    combobox?.click();
    await fixture.whenStable();
  }
  const { listbox, option } = await vi.waitFor(() => {
    const listboxId = combobox?.getAttribute('aria-controls');
    const listbox = listboxId ? document.getElementById(listboxId) : null;
    const option = listbox?.querySelector<HTMLElement>(
      '[role="option"][aria-label="' + label + '"]',
    );
    expect(listbox).toBeTruthy();
    expect(option, 'Filter option is missing: ' + label).toBeTruthy();
    if (!listbox || !option) throw new Error('Filter option is missing: ' + label);
    return { listbox, option };
  });
  option.click();
  await fixture.whenStable();
  expect(combobox?.textContent?.trim()).toBe(label);
  await vi.waitFor(() => expect(listbox.isConnected).toBe(false));
}

describe('VietGAP compliance report', () => {
  beforeEach(() => {
    if (!Element.prototype.scrollIntoView) {
      Element.prototype.scrollIntoView = vi.fn();
      onTestFinished(() => {
        Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
      });
    }
  });
  const report = {
    asOfDate: '2026-12-05',
    periodStart: '2026-11-06',
    periodEnd: '2026-12-05',
    overview: {
      overallMandatoryComplianceRatePercent: 80,
      occurrenceHistoryComplete: true,
      dueMandatoryOccurrencesCount: 10,
      verifiedMandatoryOccurrencesCount: 8,
      approvedMandatoryOccurrenceExceptionsCount: 1,
    },
    orchardSummaries: [{ memberOrchardId: ORCHARD_ID, orchardName: 'Member orchard' }],
    upcomingMandatoryCareItems: [
      {
        expectedCareId: 'care-a',
        careType: 'Irrigation',
        complianceStatus: 'Planned',
        isOverdue: true,
      },
    ],
    adoptions: [],
    deviations: [],
    phiWarnings: [],
    revenue: 'Private household data',
  };

  const overview = vi.fn();
  const orchard = vi.fn();
  const filters = vi.fn();
  const lifecycleOptions = vi.fn();
  const listEvidence = vi.fn();
  const params = new BehaviorSubject(convertToParamMap({}));
  const query = new BehaviorSubject(convertToParamMap({}));
  const epoch = signal(1);

  beforeEach(async () => {
    params.next(convertToParamMap({}));
    query.next(convertToParamMap({}));
    epoch.set(1);
    overview.mockReset();
    orchard.mockReset();
    overview.mockResolvedValue(report);
    filters.mockReset().mockResolvedValue({ varieties: [], orchards: [] });
    lifecycleOptions.mockReset().mockResolvedValue([]);
    listEvidence.mockReset().mockResolvedValue({
      items: [],
      metadata: { totalCount: 0, hasNextPage: false },
    });
    await TestBed.configureTestingModule({
      imports: [ProtocolCompliance],
      providers: [
        ...SEASON_FEATURE_PROVIDERS,
        provideRouter([]),
        provideTranslateService(),
        providePrimeNG({ overlayOptions: { motionOptions: { disabled: true } } }),
        { provide: PhiEvidenceService, useValue: { list: listEvidence } },
        { provide: ActivatedRoute, useValue: { paramMap: params, queryParamMap: query } },
        {
          provide: AuthService,
          useValue: { sessionEpoch: epoch, currentRole: signal('CooperativeRepresentative') },
        },
        {
          provide: ProtocolComplianceService,
          useValue: {
            report: overview,
            orchard,
            filters,
            lifecycleOptions,
          },
        },
      ],
    }).compileComponents();
  });

  it('uses seven days by default and exposes only technical details with an overdue label', async () => {
    const translate = TestBed.inject(TranslateService);
    const verified = 'Verified {{verified}} of {{due}} known due occurrences';
    translate.setTranslation('en', { [verified]: verified });
    await firstValueFrom(translate.use('en'));
    const fixture = TestBed.createComponent(ProtocolCompliance);
    await fixture.whenStable();

    expect(overview).toHaveBeenCalledWith(
      {
        lookaheadDays: 7,
        periodStart: undefined,
        periodEnd: undefined,
        seasonStatus: undefined,
        varietyId: undefined,
        varietyLifecycleId: undefined,
        memberOrchardId: undefined,
      },
      expect.any(Function),
    );
    expect(fixture.nativeElement.textContent).toContain('Irrigation');
    expect(fixture.nativeElement.querySelector('dd > span').textContent).toBe('80%');
    expect(fixture.nativeElement.textContent).toContain('Verified 8 of 10 known due occurrences');
    expect(fixture.nativeElement.querySelector('p-tag').textContent).toContain('Overdue');
    expect(fixture.nativeElement.textContent).not.toContain('Private household data');
    expect(fixture.nativeElement.querySelector('a[href*="' + ORCHARD_ID + '"]')).not.toBeNull();
    const overviewLink = fixture.nativeElement.querySelector('a[href="/overview"]');
    expect(overviewLink?.textContent.trim()).toBe('Back to Overview');
  });

  it('links Minor and Major adjustments by exact ID and carries row identity and stable report dates', async () => {
    const adjustmentId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const seasonId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
    overview.mockResolvedValue({
      ...report,
      deviations: [
        {
          adjustmentId,
          cropSeasonId: seasonId,
          memberOrchardId: ORCHARD_ID,
          careType: 'Pruning',
          seasonName: 'Winter',
          deviationClassification: 'MinorDeviation',
        },
        {
          adjustmentId: seasonId,
          cropSeasonId: seasonId,
          memberOrchardId: ORCHARD_ID,
          careType: 'Pruning',
          seasonName: 'Winter',
          deviationClassification: 'MajorExceptionRequired',
        },
        {
          adjustmentId: 'invalid',
          cropSeasonId: seasonId,
          memberOrchardId: ORCHARD_ID,
          deviationClassification: 'MinorDeviation',
        },
        {
          adjustmentId,
          cropSeasonId: seasonId,
          memberOrchardId: ORCHARD_ID,
          deviationClassification: 'WithinTolerance',
        },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    await firstValueFrom(translate.use('en'));
    const fixture = TestBed.createComponent(ProtocolCompliance);
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    const links = root.querySelectorAll<HTMLAnchorElement>('a[href*="/deviations/"]');
    expect(links).toHaveLength(2);
    for (const link of links) {
      expect(link.tabIndex).toBe(0);
      const stops = Array.from(
        link.parentElement?.querySelectorAll<HTMLElement>('a, button, [tabindex]') ?? [],
      ).filter((element) => element.tabIndex >= 0);
      expect(stops).toEqual([link]);
    }
    const url = new URL(links[0].href, 'http://localhost');
    expect(url.pathname).toBe('/vietgap-governance/protocol-compliance/deviations/' + adjustmentId);
    expect(url.searchParams.get('expectedSeasonId')).toBe(seasonId);
    expect(url.searchParams.get('expectedOrchardId')).toBe(ORCHARD_ID);
    expect(url.searchParams.get('periodStart')).toBe(report.periodStart);
    expect(url.searchParams.get('periodEnd')).toBe(report.periodEnd);
    expect(url.searchParams.has('sourceOrchardId')).toBe(false);
    expect(links[0].textContent).toContain('View adjustment details');
    orchard.mockResolvedValue({
      ...report,
      summary: report.orchardSummaries[0],
      mandatoryCareItems: [],
      dueMandatoryOccurrences: [],
      deviations: [
        {
          adjustmentId,
          cropSeasonId: seasonId,
          memberOrchardId: ORCHARD_ID,
          deviationClassification: 'MinorDeviation',
        },
      ],
    });
    params.next(convertToParamMap({ orchardId: ORCHARD_ID }));
    await fixture.whenStable();
    const orchardLink = root.querySelector<HTMLAnchorElement>('a[href*="/deviations/"]');
    expect(
      new URL(orchardLink?.href ?? '', 'http://localhost').searchParams.get('sourceOrchardId'),
    ).toBe(ORCHARD_ID);
    const orchardUrl = new URL(orchardLink?.href ?? '', 'http://localhost');
    expect(orchardUrl.searchParams.get('periodStart')).toBe(report.periodStart);
    expect(orchardUrl.searchParams.get('periodEnd')).toBe(report.periodEnd);
  });

  it('preserves lifecycle UUID and variety through an empty detail and its back link', async () => {
    const varietyId = '22222222-2222-4222-8222-222222222222';
    const lifecycleId = '33333333-3333-4333-8333-333333333333';
    query.next(
      convertToParamMap({
        varietyId,
        varietyLifecycleId: lifecycleId,
        memberOrchardId: ORCHARD_ID,
        seasonStatus: 'Closed',
        lookaheadDays: '14',
        periodStart: '2026-11-01',
        periodEnd: '2026-11-30',
      }),
    );
    lifecycleOptions.mockResolvedValue([{ id: lifecycleId, label: 'Durian · Standard care · v2' }]);
    const fixture = TestBed.createComponent(ProtocolCompliance);
    await fixture.whenStable();
    expect(overview).toHaveBeenLastCalledWith(
      expect.objectContaining({ varietyId, varietyLifecycleId: lifecycleId }),
      expect.any(Function),
    );
    const root: HTMLElement = fixture.nativeElement;
    expect(root.querySelector('#compliance-lifecycle')?.textContent).toContain(
      'Standard care · v2',
    );
    const link = root.querySelector<HTMLAnchorElement>('a[href*="' + ORCHARD_ID + '"]');
    expect(link?.getAttribute('href')).toContain('varietyLifecycleId=' + lifecycleId);
    orchard.mockResolvedValue({
      ...report,
      orchardName: 'Member orchard',
      summary: report.orchardSummaries[0],
      mandatoryCareItems: [],
      dueMandatoryOccurrences: [],
      phiWarnings: [],
    });
    params.next(convertToParamMap({ orchardId: ORCHARD_ID }));
    await fixture.whenStable();
    expect(orchard).toHaveBeenLastCalledWith(
      {
        orchardId: ORCHARD_ID,
        varietyId,
        varietyLifecycleId: lifecycleId,
        seasonStatus: 'Closed',
        lookaheadDays: 14,
        periodStart: '2026-11-01',
        periodEnd: '2026-11-30',
      },
      expect.any(Function),
    );
    const back = root.querySelector<HTMLAnchorElement>('a');
    expect(back?.getAttribute('href')).toContain('varietyLifecycleId=' + lifecycleId);
    expect(back?.getAttribute('href')).toContain('varietyId=' + varietyId);
    expect(root.textContent).not.toContain('Irrigation');
    expect(overview).toHaveBeenCalledTimes(1);
  });

  it('recovers a failed version lookup from orchard detail', async () => {
    const lifecycleId = '33333333-3333-4333-8333-333333333333';
    params.next(convertToParamMap({ orchardId: ORCHARD_ID }));
    orchard.mockResolvedValue({
      ...report,
      orchardName: 'Member orchard',
      summary: report.orchardSummaries[0],
      mandatoryCareItems: [],
      dueMandatoryOccurrences: [],
      phiWarnings: [],
    });
    lifecycleOptions.mockRejectedValueOnce(new Error('Lookup unavailable'));
    const fixture = TestBed.createComponent(ProtocolCompliance);
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    expect(root.textContent).toContain("Couldn't load filters.");
    expect(root.textContent).toContain('Member orchard');
    const retry = [...root.querySelectorAll<HTMLButtonElement>('button')].find(
      (button) => button.textContent?.trim() === 'Try again',
    );
    expect(retry).toBeDefined();
    lifecycleOptions.mockResolvedValue([{ id: lifecycleId, label: 'Durian · Standard care · v2' }]);
    retry?.click();
    await fixture.whenStable();
    expect(lifecycleOptions).toHaveBeenCalledTimes(2);
    expect(root.textContent).not.toContain("Couldn't load filters.");
    await chooseOption(fixture, 'compliance-lifecycle', 'Durian · Standard care · v2');
    expect(orchard).toHaveBeenCalledTimes(1);
    expect(overview).not.toHaveBeenCalled();
  });

  it('keeps variety and orchard choices when version lookup fails', async () => {
    filters.mockResolvedValue({
      varieties: [{ id: '22222222-2222-4222-8222-222222222222', label: 'Local variety' }],
      orchards: [{ id: ORCHARD_ID, label: 'Member orchard' }],
    });
    lifecycleOptions.mockRejectedValue(new Error('Version lookup unavailable'));
    const fixture = TestBed.createComponent(ProtocolCompliance);
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain("Couldn't load filters.");
    await chooseOption(fixture, 'compliance-variety', 'Local variety');
    await chooseOption(fixture, 'compliance-orchard', 'Member orchard');
  });

  it('keeps version choices when variety and orchard lookup fails', async () => {
    filters.mockRejectedValue(new Error('Filter lookup unavailable'));
    lifecycleOptions.mockResolvedValue([
      { id: '33333333-3333-4333-8333-333333333333', label: 'Durian · Standard care · v2' },
    ]);
    const fixture = TestBed.createComponent(ProtocolCompliance);
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain("Couldn't load filters.");
    await chooseOption(fixture, 'compliance-lifecycle', 'Durian · Standard care · v2');
  });

  it('renders successful filter choices before version lookup settles', async () => {
    /** Resolves the deferred version request after the independent filter assertion. */
    let resolveVersions: (value: { id: string; label: string }[]) => void = () => undefined;
    lifecycleOptions.mockReturnValue(
      new Promise<{ id: string; label: string }[]>((resolve) => {
        resolveVersions = resolve;
      }),
    );
    filters.mockResolvedValue({
      varieties: [{ id: '22222222-2222-4222-8222-222222222222', label: 'Local variety' }],
      orchards: [],
    });
    const fixture = TestBed.createComponent(ProtocolCompliance);
    await fixture.whenStable();
    try {
      await chooseOption(fixture, 'compliance-variety', 'Local variety');
    } finally {
      resolveVersions([]);
      await fixture.whenStable();
    }
  });

  it('shows and clears the committed variety scope on orchard detail', async () => {
    const varietyId = '22222222-2222-4222-8222-222222222222';
    params.next(convertToParamMap({ orchardId: ORCHARD_ID }));
    query.next(convertToParamMap({ varietyId, seasonStatus: 'Closed', lookaheadDays: '14' }));
    filters.mockResolvedValue({
      varieties: [{ id: varietyId, label: 'Local variety' }],
      orchards: [],
    });
    orchard.mockResolvedValue({
      ...report,
      orchardName: 'Member orchard',
      summary: report.orchardSummaries[0],
      mandatoryCareItems: [],
      dueMandatoryOccurrences: [],
      phiWarnings: [],
    });
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(ProtocolCompliance);
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    expect(root.querySelector('#compliance-variety')?.textContent?.trim()).toBe('Local variety');
    expect(orchard).toHaveBeenLastCalledWith(
      expect.objectContaining({ varietyId }),
      expect.any(Function),
    );
    expect(root.querySelector('a')?.getAttribute('href')).toContain('varietyId=' + varietyId);
    await chooseOption(fixture, 'compliance-variety', 'All varieties');
    root.querySelector<HTMLButtonElement>('form button[type="submit"]')?.click();
    expect(navigate).toHaveBeenLastCalledWith(
      [],
      expect.objectContaining({
        queryParams: expect.objectContaining({
          varietyId: null,
          seasonStatus: 'Closed',
          lookaheadDays: 14,
        }),
      }),
    );
    expect(orchard).toHaveBeenCalledTimes(1);
  });

  it('rejects a numeric version query without requesting all report data', async () => {
    query.next(convertToParamMap({ varietyLifecycleId: '2' }));
    const fixture = TestBed.createComponent(ProtocolCompliance);
    await fixture.whenStable();
    expect(overview).not.toHaveBeenCalled();
    expect(orchard).not.toHaveBeenCalled();
    expect(fixture.nativeElement.textContent).toContain('Enter a valid record ID.');
  });

  it('renders typed warning facts without parsing dates from explanatory text', async () => {
    overview.mockResolvedValue({
      ...report,
      phiWarnings: [
        {
          harvestRecordId: 'warning-a',
          phiStatus: 'Violation',
          reasonCodes: ['HarvestBeforeSafeDate'],
          earliestSafeHarvestDate: '2026-12-25',
          phiWarningDetails: 'earliest safe harvest date 2099-01-01',
        },
        {
          harvestRecordId: 'warning-b',
          phiStatus: 'InsufficientEvidence',
          reasonCodes: ['FutureReason'],
          earliestSafeHarvestDate: null,
        },
      ],
    });
    const fixture = TestBed.createComponent(ProtocolCompliance);
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    expect(root.textContent).toContain('Pre-harvest interval violation');
    expect(root.textContent).toContain('Insufficient pre-harvest interval evidence');
    expect(root.textContent).toContain('Harvest occurred before the safe date');
    expect(root.textContent).toContain('Further evidence review is required');
    expect(root.textContent).toContain('25/12/2026');
    expect(root.textContent).toContain('Not yet determined');
    expect(root.textContent).not.toContain('01/01/2099');
    expect(root.textContent).not.toContain('FutureReason');
    expect(root.textContent).toContain(
      'This assessment does not authorize harvesting or dispatch.',
    );
  });

  describe('report filter selections', () => {
    const varietyId = '22222222-2222-4222-8222-222222222222';

    beforeEach(async () => {
      filters.mockResolvedValue({
        varieties: [{ id: varietyId, label: 'Local variety' }],
        orchards: [{ id: ORCHARD_ID, label: 'Member orchard' }],
      });
      const translate = TestBed.inject(TranslateService);
      translate.setTranslation('vi', {
        Active: 'Đang hoạt động',
        Closed: 'Đã đóng',
        'All statuses': 'Tất cả trạng thái',
      });
      await firstValueFrom(translate.use('vi'));
    });

    it('restores variety and status filters and submits a selected orchard', async () => {
      query.next(convertToParamMap({ varietyId, seasonStatus: 'Active' }));
      const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
      const fixture = TestBed.createComponent(ProtocolCompliance);
      await fixture.whenStable();
      const root: HTMLElement = fixture.nativeElement;
      expect(root.querySelector('#compliance-variety')?.textContent?.trim()).toBe('Local variety');
      expect(root.querySelector('#compliance-season-status')?.textContent?.trim()).toBe(
        'Đang hoạt động',
      );

      await chooseOption(fixture, 'compliance-variety', 'All varieties');
      await chooseOption(fixture, 'compliance-orchard', 'Member orchard');
      await chooseOption(fixture, 'compliance-season-status', 'Đã đóng');
      root.querySelector<HTMLButtonElement>('form button[type="submit"]')?.click();
      expect(navigate).toHaveBeenLastCalledWith(
        [],
        expect.objectContaining({
          queryParams: {
            varietyId: null,
            varietyLifecycleId: null,
            memberOrchardId: ORCHARD_ID,
            seasonStatus: 'Closed',
            lookaheadDays: 7,
            periodStart: null,
            periodEnd: null,
          },
        }),
      );
    });

    it('clears committed orchard and status filters and submits a selected variety', async () => {
      query.next(
        convertToParamMap({
          memberOrchardId: ORCHARD_ID,
          seasonStatus: 'Closed',
          lookaheadDays: '7',
        }),
      );
      const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
      const fixture = TestBed.createComponent(ProtocolCompliance);
      await fixture.whenStable();
      const root: HTMLElement = fixture.nativeElement;
      expect(root.querySelector('#compliance-orchard')?.textContent?.trim()).toBe('Member orchard');
      expect(root.querySelector('#compliance-season-status')?.textContent?.trim()).toBe('Đã đóng');

      await chooseOption(fixture, 'compliance-variety', 'Local variety');
      await chooseOption(fixture, 'compliance-orchard', 'All orchards');
      await chooseOption(fixture, 'compliance-season-status', 'Tất cả trạng thái');
      root.querySelector<HTMLButtonElement>('form button[type="submit"]')?.click();
      expect(navigate).toHaveBeenLastCalledWith(
        [],
        expect.objectContaining({
          queryParams: {
            varietyId,
            varietyLifecycleId: null,
            memberOrchardId: null,
            seasonStatus: null,
            lookaheadDays: 7,
            periodStart: null,
            periodEnd: null,
          },
        }),
      );
    });
  });

  it('keeps the full long orchard name on the keyboard-focusable drill-down link', async () => {
    const orchardName = 'DemonstrationOrchard'.repeat(8);
    overview.mockResolvedValueOnce({
      ...report,
      orchardSummaries: [{ memberOrchardId: ORCHARD_ID, orchardName }],
    });
    const fixture = TestBed.createComponent(ProtocolCompliance);
    await fixture.whenStable();
    expect(fixture.nativeElement.querySelectorAll('app-table')).toHaveLength(5);
    const drilldown = fixture.nativeElement.querySelector('a[href*="' + ORCHARD_ID + '"]');
    expect(drilldown?.getAttribute('href')).toContain('periodStart=2026-11-06');
    expect(drilldown?.getAttribute('href')).toContain('periodEnd=2026-12-05');
    expect(drilldown?.tabIndex).toBe(0);
    expect(drilldown?.textContent?.trim()).toBe(orchardName);
    expect(drilldown?.classList.contains('truncate')).toBe(true);
    expect(drilldown?.querySelector('[tabindex], app-table-text')).toBeNull();
    const trigger = fixture.debugElement
      .queryAll(By.directive(Tooltip))
      .find((element) => element.nativeElement === drilldown);
    const tooltip = trigger?.injector.get(Tooltip);
    expect(tooltip?.content).toBe(orchardName);
    expect(tooltip?.tooltipEvent).toBe('both');
    expect(tooltip?.showOnEllipsis).toBe(true);
  });

  it('applies the correct orchard ID, season filters and lookahead for a drill-down link', async () => {
    params.next(convertToParamMap({ orchardId: ORCHARD_ID }));
    query.next(
      convertToParamMap({
        seasonStatus: 'Closed',
        lookaheadDays: '14',
        periodStart: '2026-11-23',
        periodEnd: '2026-12-03',
        memberOrchardId: ORCHARD_ID,
      }),
    );
    orchard.mockResolvedValue({
      asOfDate: '2026-12-05',
      orchardName: 'Member orchard',
      periodStart: '2026-11-23',
      periodEnd: '2026-12-03',
      summary: {
        complianceRatePercent: null,
        occurrenceHistoryComplete: false,
        totalMandatoryItemsCount: 5,
        completedMandatoryItemsCount: 2,
        exceptionApprovedCount: 1,
      },
      dueMandatoryOccurrences: [],
      mandatoryCareItems: [],
      adoptions: [],
      deviations: [],
      phiWarnings: [],
    });
    const fixture = TestBed.createComponent(ProtocolCompliance);
    await fixture.whenStable();

    expect(fixture.nativeElement.querySelector('#compliance-variety')?.textContent.trim()).toBe(
      'All varieties',
    );
    expect(fixture.nativeElement.querySelector('#compliance-orchard')).toBeNull();
    expect(
      fixture.nativeElement.querySelector('#compliance-season-status')?.textContent.trim(),
    ).toBe('Closed');
    expect(fixture.nativeElement.querySelectorAll('app-table')).toHaveLength(5);
    expect(overview).not.toHaveBeenCalled();
    expect(orchard).toHaveBeenCalledWith(
      {
        orchardId: ORCHARD_ID,
        varietyId: undefined,
        varietyLifecycleId: undefined,
        seasonStatus: 'Closed',
        lookaheadDays: 14,
        periodStart: '2026-11-23',
        periodEnd: '2026-12-03',
      },
      expect.any(Function),
    );
    expect(fixture.nativeElement.textContent).toContain('Member orchard');
    expect(fixture.nativeElement.querySelector('a[href*="lookaheadDays=14"]')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('a[href*="periodStart=2026-11-23"]')).not.toBeNull();
    expect(fixture.nativeElement.textContent).toContain('Rate unavailable');
    expect(fixture.nativeElement.textContent).toContain('Occurrence history is incomplete.');
    expect(fixture.nativeElement.textContent).not.toContain('0%');
    orchard.mockReturnValueOnce(new Promise(() => undefined));
    epoch.set(2);
    await fixture.whenStable();
    expect(orchard).toHaveBeenCalledTimes(2);
    expect(fixture.nativeElement.textContent).not.toContain('Member orchard');
  });
  it('surfaces report errors and clears them after a successful retry', async () => {
    overview.mockRejectedValueOnce(new Error('Private failure detail'));
    const fixture = TestBed.createComponent(ProtocolCompliance);
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain('The request could not be completed.');
    expect(fixture.nativeElement.textContent).not.toContain('Private failure detail');
    expect(fixture.nativeElement.textContent).not.toContain('Irrigation');

    await fixture.componentInstance['load']();
    await fixture.whenStable();

    expect(fixture.nativeElement.textContent).toContain('Irrigation');
    expect(fixture.nativeElement.textContent).not.toContain('The request could not be completed.');
  });

  it('opens evidence for the first applied season in the overview and preserves the report on Escape', async () => {
    const appliedId = '22222222-2222-4222-8222-222222222222';
    query.next(convertToParamMap({ lookaheadDays: '0' }));
    overview.mockResolvedValueOnce({
      ...report,
      upcomingMandatoryCareItems: [],
      overview: {
        ...report.overview,
        dueMandatoryOccurrencesCount: 0,
        overallMandatoryComplianceRatePercent: 100,
      },
      adoptions: [
        {
          adoptionId: 'applied',
          protocolName: 'Applied protocol',
          firstAppliedCropSeasonId: appliedId,
        },
        {
          adoptionId: 'unapplied',
          protocolName: 'Unapplied protocol',
          firstAppliedCropSeasonId: null,
        },
      ],
    });
    const router = TestBed.inject(Router);
    const navigate = vi.spyOn(router, 'navigate');
    const fixture = TestBed.createComponent(ProtocolCompliance);
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    const buttons = root.querySelectorAll<HTMLButtonElement>(
      'app-table button[aria-haspopup="dialog"][aria-label="View crop season PHI evidence"]',
    );
    expect(buttons).toHaveLength(1);
    const trigger = buttons[0];
    expect(trigger.textContent?.trim()).toBe('');
    expect(trigger.querySelector('.pi-file')).not.toBeNull();
    expect(trigger.tabIndex).toBe(0);
    expect(listEvidence).not.toHaveBeenCalled();
    expect(root.textContent).toContain('No mandatory care due in this period');

    const url = router.url;
    trigger.click();
    await fixture.whenStable();
    expect(listEvidence).toHaveBeenCalledExactlyOnceWith(appliedId, 1, expect.any(Function));
    await vi.waitFor(() => {
      const dialog = root.querySelector('[role="dialog"]');
      expect(dialog).not.toBeNull();
      expect(root.ownerDocument.activeElement).toBe(dialog);
    });
    expect(root.querySelector('app-phi-evidence')?.textContent).toContain(
      'This crop season has no PHI evidence',
    );
    expect(root.querySelector('app-phi-evidence nav')).toBeNull();
    root.ownerDocument.activeElement?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
    );
    await vi.waitFor(() => {
      expect(root.querySelector('[role="dialog"]')).toBeNull();
      expect(root.ownerDocument.activeElement).toBe(trigger);
    });
    expect(router.url).toBe(url);
    expect(navigate).not.toHaveBeenCalled();
    expect(overview).toHaveBeenCalledTimes(1);
    expect(overview.mock.calls[0]?.[0]).toMatchObject({ lookaheadDays: 0 });
  });

  it('opens the selected season from each orchard detail table and closes with the dialog button', async () => {
    const occurrenceSeasonId = '22222222-2222-4222-8222-222222222222';
    const obligationSeasonId = '33333333-3333-4333-8333-333333333333';
    const adoptionSeasonId = '44444444-4444-4444-8444-444444444444';
    params.next(convertToParamMap({ orchardId: ORCHARD_ID }));
    orchard.mockResolvedValueOnce({
      ...report,
      summary: report.orchardSummaries[0],
      dueMandatoryOccurrences: [
        { expectedCareId: 'occurrence', occurrenceNumber: 1, cropSeasonId: occurrenceSeasonId },
        { expectedCareId: 'invalid', occurrenceNumber: 1, cropSeasonId: 'invalid-id' },
      ],
      mandatoryCareItems: [{ expectedCareId: 'obligation', cropSeasonId: obligationSeasonId }],
      adoptions: [{ adoptionId: 'adopted', firstAppliedCropSeasonId: adoptionSeasonId }],
    });
    const router = TestBed.inject(Router);
    const navigate = vi.spyOn(router, 'navigate');
    const fixture = TestBed.createComponent(ProtocolCompliance);
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    const buttons = root.querySelectorAll<HTMLButtonElement>(
      'app-table button[aria-haspopup="dialog"]',
    );
    expect(buttons).toHaveLength(3);
    const url = router.url;

    for (const [index, seasonId] of [
      occurrenceSeasonId,
      obligationSeasonId,
      adoptionSeasonId,
    ].entries()) {
      const trigger = buttons[index];
      trigger.click();
      await fixture.whenStable();
      expect(listEvidence).toHaveBeenNthCalledWith(index + 1, seasonId, 1, expect.any(Function));
      const close = await vi.waitFor(() => {
        const dialog = root.querySelector('[role="dialog"]');
        expect(dialog).not.toBeNull();
        expect(root.ownerDocument.activeElement).toBe(dialog);
        const button = root.querySelector<HTMLButtonElement>(
          '[role="dialog"] .p-dialog-close-button',
        );
        if (!button) throw new Error('Evidence dialog close button is missing');
        return button;
      });
      close.click();
      await vi.waitFor(() => {
        expect(root.querySelector('[role="dialog"]')).toBeNull();
        expect(root.ownerDocument.activeElement).toBe(trigger);
      });
    }

    expect(listEvidence).toHaveBeenCalledTimes(3);
    expect(router.url).toBe(url);
    expect(navigate).not.toHaveBeenCalled();
    expect(orchard).toHaveBeenCalledTimes(1);
  });

  it('suppresses zero-denominator rates and 0-of-0 counts in the overview, rows and orchard detail', async () => {
    const summary = {
      ...report.orchardSummaries[0],
      occurrenceHistoryComplete: true,
      totalMandatoryItemsCount: 0,
      completedMandatoryItemsCount: 0,
      exceptionApprovedCount: 0,
      complianceRatePercent: 100,
    };
    overview.mockResolvedValueOnce({
      ...report,
      overview: {
        ...report.overview,
        overallMandatoryComplianceRatePercent: 100,
        dueMandatoryOccurrencesCount: 0,
        verifiedMandatoryOccurrencesCount: 0,
        approvedMandatoryOccurrenceExceptionsCount: 0,
      },
      orchardSummaries: [summary],
    });
    orchard.mockResolvedValue({
      ...report,
      orchardName: 'Member orchard',
      summary,
      dueMandatoryOccurrences: [],
      mandatoryCareItems: [],
    });
    const translate = TestBed.inject(TranslateService);
    const verified = 'Verified {{verified}} of {{due}} known due occurrences';
    translate.setTranslation('en', { [verified]: verified });
    await firstValueFrom(translate.use('en'));
    const fixture = TestBed.createComponent(ProtocolCompliance);
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    const emptyRate = 'No mandatory care due in this period';
    expect(root.querySelector('dd > span')?.textContent).toBe(emptyRate);
    expect(root.querySelector('table tbody td:nth-child(4) > span')?.textContent).toBe(emptyRate);
    expect(root.textContent).not.toMatch(/100%|Verified 0 of 0/);

    params.next(convertToParamMap({ orchardId: ORCHARD_ID }));
    await fixture.whenStable();
    expect(root.querySelector('dd > span')?.textContent).toBe(emptyRate);
    expect(root.textContent).not.toMatch(/100%|Verified 0 of 0/);
  });

  it('distinguishes incomplete occurrence history from known zero and complete positive rates', async () => {
    overview.mockResolvedValueOnce({
      ...report,
      overview: {
        ...report.overview,
        occurrenceHistoryComplete: false,
        dueMandatoryOccurrencesCount: 0,
        verifiedMandatoryOccurrencesCount: 0,
        approvedMandatoryOccurrenceExceptionsCount: 0,
        overallMandatoryComplianceRatePercent: null,
      },
      orchardSummaries: [
        {
          ...report.orchardSummaries[0],
          occurrenceHistoryComplete: true,
          totalMandatoryItemsCount: 2,
          completedMandatoryItemsCount: 0,
          exceptionApprovedCount: 1,
          complianceRatePercent: 0,
        },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    const verified = 'Verified {{verified}} of {{due}} known due occurrences';
    const exceptions = 'Approved occurrence exceptions: {{exceptions}}';
    translate.setTranslation('en', { [verified]: verified, [exceptions]: exceptions });
    await firstValueFrom(translate.use('en'));
    const fixture = TestBed.createComponent(ProtocolCompliance);
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    expect(root.querySelector('dd > span')?.textContent).toBe('Rate unavailable');
    expect(root.querySelector('dd > small')?.textContent).toContain(
      'Occurrence history is incomplete.',
    );
    expect(root.textContent).not.toMatch(/No mandatory care due in this period|Verified 0 of 0/);
    const rowRate = root.querySelector('table tbody td:nth-child(4)');
    expect(rowRate?.querySelector('span')?.textContent).toBe('0%');
    expect(rowRate?.textContent).toContain('Verified 0 of 2 known due occurrences');
    expect(rowRate?.textContent).toContain('Approved occurrence exceptions: 1');
  });

  it('localizes report dates, recognized actions and display names in both views', async () => {
    const ownerId = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
    const reportWithDetails = {
      ...report,
      upcomingMandatoryCareItems: [
        {
          expectedCareId: 'watering',
          careType: 'Watering',
          assignedOwnerFullName: 'Nguyễn Văn An',
          dueWindowStart: '2026-11-13',
          dueWindowEnd: '2026-11-14',
        },
        {
          expectedCareId: 'custom',
          careType: 'Save',
          assignedOwnerFullName: ` ${ownerId} `,
        },
        {
          expectedCareId: 'fertilizing',
          careType: 'Fertilizing',
          assignedOwnerFullName: '   ',
          assignedOwnerUserId: ownerId,
        },
      ],
      adoptions: [
        {
          adoptionId: 'adopted',
          assignedAt: '2026-11-15T18:00:00Z',
          acknowledgedAt: '2026-11-17T12:00:00Z',
        },
      ],
      deviations: [
        {
          adjustmentId: 'deviation',
          careType: 'Pruning',
          baselineRuleSnapshot: JSON.stringify({
            careActionId: ownerId,
            expectedDate: '2026-11-25',
            recurrence: 'OneTime',
          }),
          originalRule: 'Previous adjustment',
          adjustedRule: 'Move to next week',
        },
      ],
      phiWarnings: [{ harvestRecordId: 'harvest', harvestDate: '2026-11-18' }],
    };
    overview.mockResolvedValueOnce(reportWithDetails);
    orchard.mockResolvedValue({
      ...reportWithDetails,
      ownerFullName: ownerId,
      orchardName: 'Member orchard',
      summary: report.orchardSummaries[0],
      mandatoryCareItems: reportWithDetails.upcomingMandatoryCareItems,
      dueMandatoryOccurrences: [
        {
          expectedCareId: 'watering',
          occurrenceNumber: 1,
          expectedDate: '2026-11-19',
          dueDate: '2026-11-20',
          verifiedAt: '2026-11-20T18:30:00Z',
        },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('vi', {
      Watering: 'Tưới nước',
      Fertilizing: 'Bón phân',
      Pruning: 'Tỉa cành',
      'One-time': 'Một lần',
      'Expected on {{date}}': 'Dự kiến {{date}}',
      'Name unavailable': 'Chưa có tên hiển thị',
      Save: 'Lưu',
    });
    await firstValueFrom(translate.use('vi'));
    const fixture = TestBed.createComponent(ProtocolCompliance);
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    for (const expected of [
      'Tưới nước',
      'Bón phân',
      'Tỉa cành',
      'Nguyễn Văn An',
      'Save',
      'Chưa có tên hiển thị',
      '06/11/2026',
      '05/12/2026',
      '13/11/2026',
      '14/11/2026',
      '16/11/2026',
      '17/11/2026',
      '18/11/2026',
    ]) {
      expect(root.textContent).toContain(expected);
    }
    expect(root.textContent).not.toMatch(/\bLưu\b|Watering|Fertilizing|Pruning|2026-11-/);
    expect(root.querySelector('app-protocol-rule')?.textContent).toContain(
      'Một lần · Dự kiến 25/11/2026',
    );
    expect(root.textContent).not.toMatch(/careActionId|Previous adjustment/);
    expect(root.textContent).toContain('Move to next week');
    expect(root.textContent).not.toContain(ownerId);

    params.next(convertToParamMap({ orchardId: ORCHARD_ID }));
    await fixture.whenStable();
    expect(root.textContent).toContain('06/11/2026');
    expect(root.textContent).toContain('19/11/2026');
    expect(root.textContent).toContain('20/11/2026');
    expect(root.textContent).toContain('21/11/2026 01:30');
    expect(root.querySelector('app-protocol-rule')?.textContent).toContain(
      'Một lần · Dự kiến 25/11/2026',
    );
    expect(root.textContent).not.toMatch(/careActionId|Previous adjustment/);
    expect(root.textContent).not.toContain(ownerId);
  });

  it('restores ISO filters into day/month/year controls and validates edited dates before navigation', async () => {
    query.next(convertToParamMap({ periodStart: '2026-11-23', periodEnd: '2026-12-13' }));
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(ProtocolCompliance);
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    const start = root.querySelector<HTMLInputElement>('#compliance-period-start');
    const end = root.querySelector<HTMLInputElement>('#compliance-period-end');
    const submit = root.querySelector<HTMLButtonElement>('button[type="submit"]');
    expect(start?.type).toBe('text');
    expect(start?.placeholder).toBe('Select start date');
    expect(end?.placeholder).toBe('Select end date');
    expect(start?.value).toBe('23/11/2026');
    expect(end?.value).toBe('13/12/2026');

    /** @param text - User input delivered through the actual date text field. */
    const editEnd = (text: string): void => {
      if (!end) throw new Error('Report end date input is missing');
      end.value = text;
      end.dispatchEvent(new Event('input', { bubbles: true }));
      submit?.click();
    };

    editEnd('31/11/2026');
    await fixture.whenStable();
    expect(root.textContent).toContain('Enter a valid report date.');
    expect(end?.value).toBe('31/11/2026');
    const dateError = end?.getAttribute('aria-describedby');
    expect(dateError && root.querySelector('#' + dateError)?.textContent).toContain(
      'Enter a valid report date.',
    );
    expect(end?.getAttribute('aria-invalid')).toBe('true');
    expect(navigate).not.toHaveBeenCalled();

    editEnd('22/11/2026');
    await fixture.whenStable();
    expect(root.textContent).toContain('Report end date must be on or after the start date.');
    expect(end?.getAttribute('aria-describedby')).toBe('compliance-period-error');
    expect(navigate).not.toHaveBeenCalled();

    editEnd('14/12/2026');
    await fixture.whenStable();
    expect(navigate).toHaveBeenLastCalledWith(
      [],
      expect.objectContaining({
        queryParams: expect.objectContaining({
          periodStart: '2026-11-23',
          periodEnd: '2026-12-14',
        }),
      }),
    );
    expect(end?.getAttribute('aria-describedby')).toBeNull();
    expect(end?.getAttribute('aria-invalid')).toBeNull();

    editEnd('');
    expect(navigate).toHaveBeenLastCalledWith(
      [],
      expect.objectContaining({
        queryParams: expect.objectContaining({ periodStart: '2026-11-23', periodEnd: null }),
      }),
    );
  });

  it('restores committed route values after pending edits and keeps zero in requests', async () => {
    query.next(convertToParamMap({ lookaheadDays: '0', periodEnd: '2026-12-08' }));
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(ProtocolCompliance);
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    const days = root.querySelector<HTMLInputElement>('#compliance-lookahead');
    const end = root.querySelector<HTMLInputElement>('#compliance-period-end');
    if (!days || !end) throw new Error('Report fields are missing');
    expect(days.value).toBe('0');
    expect(overview).toHaveBeenLastCalledWith(
      expect.objectContaining({ lookaheadDays: 0, periodEnd: '2026-12-08' }),
      expect.any(Function),
    );
    days.value = '1.5';
    days.dispatchEvent(new Event('input', { bubbles: true }));
    root.querySelector<HTMLButtonElement>('button[type="submit"]')?.click();
    expect(navigate).not.toHaveBeenCalled();
    end.value = '31/11/2026';
    end.dispatchEvent(new Event('input', { bubbles: true }));
    query.next(convertToParamMap({ lookaheadDays: '10', periodStart: '2026-11-08' }));
    await fixture.whenStable();
    expect(days.value).toBe('10');
    expect(end.value).toBe('');
    expect(root.textContent).not.toContain('Enter a valid report date.');
    query.next(convertToParamMap({ lookaheadDays: '0', periodEnd: '2026-12-08' }));
    await fixture.whenStable();
    expect(days.value).toBe('0');
    expect(end.value).toBe('08/12/2026');
    root.querySelector<HTMLButtonElement>('button[type="submit"]')?.click();
    expect(navigate).toHaveBeenLastCalledWith(
      [],
      expect.objectContaining({
        queryParamsHandling: 'merge',
        preserveFragment: true,
        queryParams: expect.objectContaining({
          lookaheadDays: 0,
          periodStart: null,
          periodEnd: '2026-12-08',
        }),
      }),
    );
  });

  it('retains a linked orchard filter when the lookup is still pending', async () => {
    let finishLookup: (value: {
      varieties: never[];
      orchards: { id: string; label: string }[];
    }) => void = () => undefined;
    filters.mockReturnValueOnce(
      new Promise((resolve) => {
        finishLookup = resolve;
      }),
    );
    query.next(convertToParamMap({ memberOrchardId: ORCHARD_ID }));
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(ProtocolCompliance);
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    const orchardOption = root.querySelector<HTMLElement>('#compliance-orchard');
    expect(orchardOption?.textContent?.trim()).toBe('Name unavailable');
    root.querySelector<HTMLButtonElement>('button[type="submit"]')?.click();
    expect(navigate).toHaveBeenLastCalledWith(
      [],
      expect.objectContaining({
        queryParams: expect.objectContaining({ memberOrchardId: ORCHARD_ID }),
      }),
    );
    finishLookup({ varieties: [], orchards: [{ id: ORCHARD_ID, label: 'Member orchard' }] });
    await fixture.whenStable();
    expect(orchardOption?.textContent?.trim()).toBe('Member orchard');
  });

  it('rejects a localized boundary in the URL before requesting a report', async () => {
    query.next(convertToParamMap({ periodStart: '23/11/2026' }));
    const fixture = TestBed.createComponent(ProtocolCompliance);
    await fixture.whenStable();
    expect(overview).not.toHaveBeenCalled();
    expect(fixture.nativeElement.textContent).toContain('Enter a valid report date.');
  });

  it('rejects reversed boundaries before requesting a report', async () => {
    query.next(convertToParamMap({ periodStart: '2026-12-05', periodEnd: '2026-12-04' }));
    const fixture = TestBed.createComponent(ProtocolCompliance);
    await fixture.whenStable();
    expect(overview).not.toHaveBeenCalled();
    expect(fixture.nativeElement.textContent).toContain(
      'Report end date must be on or after the start date.',
    );
  });

  it('rejects an invalid orchard link without sending either report request', async () => {
    params.next(convertToParamMap({ orchardId: 'invalid-identifier' }));
    const fixture = TestBed.createComponent(ProtocolCompliance);
    await fixture.whenStable();
    expect(orchard).not.toHaveBeenCalled();
    expect(overview).not.toHaveBeenCalled();
    expect(fixture.nativeElement.textContent).toContain('Enter a valid record ID.');
  });
});
