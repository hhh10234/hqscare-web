import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, ParamMap, provideRouter } from '@angular/router';
import { ProtocolDeviationSummaryItemResponse } from '@api/models/protocol-deviation-summary-item-response';
import { AuthService } from '@core/auth/auth.service';
import { AppMissingTranslationHandler } from '@core/i18n/app-missing-translation.handler';
import { ProtocolDeviationDetail } from '@app/features/vietgap-governance/protocol-compliance/deviations/deviation-detail';
import { PROTOCOL_COMPLIANCE_ROUTES } from '@app/features/vietgap-governance/protocol-compliance/protocol-compliance.routes';
import { authGuard } from '@core/routing/auth.guard';
import { ProtocolComplianceService } from '@app/features/vietgap-governance/protocol-compliance/services/protocol-compliance.service';
import {
  MissingTranslationHandler,
  provideTranslateService,
  TranslateService,
} from '@ngx-translate/core';
import { BehaviorSubject } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
declare const require: (id: 'fs') => { readFileSync(path: string, encoding: string): string };
declare const process: { cwd(): string };
const viCatalog: Record<string, string> = JSON.parse(
  require('fs').readFileSync(`${process.cwd()}/public/i18n/vi.json`, 'utf8'),
);

const ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const OTHER = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const SEASON = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const ORCHARD = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const row: ProtocolDeviationSummaryItemResponse = {
  adjustmentId: ID,
  cropSeasonId: SEASON,
  memberOrchardId: ORCHARD,
  seasonName: 'Vụ đông',
  orchardName: 'Vườn cam',
  ownerFullName: 'OWNER_NOT_DISPLAYED',
  careActionId: OTHER,
  careType: 'Tỉa cành',
  enforcementLevel: 'Mandatory',
  baselineRuleSnapshot: 'Chuẩn đã lưu',
  originalRule: 'Lịch gốc',
  adjustedRule: 'Lịch đề xuất',
  reason: '<img src=x onerror=alert(1)>',
  effectiveDate: '2026-12-20',
  deviationClassification: 'MinorDeviation',
  approvalStatus: 'ApprovedException',
  adjustmentStatus: 'Pending',
  reviewedAt: null,
  reviewerCredentialRef: null,
  appliedAt: null,
};

/** Creates a promise whose settlement can be ordered independently from navigation. */
function deferred<T>() {
  let resolve: (value: T) => void = () => {
    throw new Error('Deferred promise not initialized');
  };
  let reject: (error: unknown) => void = () => {
    throw new Error('Deferred promise not initialized');
  };
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

describe('exact read-only report adjustment detail', () => {
  const params = new BehaviorSubject<ParamMap>(convertToParamMap({ adjustmentId: ID }));
  const query = new BehaviorSubject<ParamMap>(convertToParamMap({}));
  const epoch = signal(1);
  const role = signal('CooperativeRepresentative');
  const api = { deviation: vi.fn() };

  beforeEach(async () => {
    epoch.set(1);
    role.set('CooperativeRepresentative');
    params.next(convertToParamMap({ adjustmentId: ID }));
    query.next(convertToParamMap({}));
    api.deviation.mockReset().mockResolvedValue(row);
    await TestBed.configureTestingModule({
      imports: [ProtocolDeviationDetail],
      providers: [
        provideRouter([]),
        provideTranslateService({
          missingTranslationHandler: {
            provide: MissingTranslationHandler,
            useClass: AppMissingTranslationHandler,
          },
        }),
        { provide: ActivatedRoute, useValue: { paramMap: params, queryParamMap: query } },
        { provide: AuthService, useValue: { sessionEpoch: epoch, currentRole: role } },
        { provide: ProtocolComplianceService, useValue: api },
      ],
    }).compileComponents();
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('vi', viCatalog);
    translate.setTranslation('en', {});
    await translate.use('vi');
  });

  /** Renders the actual lazy page and waits for its current promise and template. */
  async function mount(): Promise<ComponentFixture<ProtocolDeviationDetail>> {
    const fixture = TestBed.createComponent(ProtocolDeviationDetail);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture;
  }

  it('mounts the exact lazy detail under the hidden cooperative guarded report route', async () => {
    const prefix = PROTOCOL_COMPLIANCE_ROUTES[0].children?.find(
      (route) => route.path === 'deviations',
    );
    expect(prefix).toBeDefined();
    const detail = prefix?.children?.find((route) => route.path === ':adjustmentId');
    expect(detail?.canActivate).toEqual([authGuard]);
    expect(detail?.data?.['roles']).toEqual(['CooperativeRepresentative']);
    expect(detail?.data?.['routeItem'].displayInNav).toBe(false);
    const loader = detail?.loadComponent;
    expect(loader).toBeTypeOf('function');
    if (!loader) throw new Error('Missing lazy deviation detail loader');
    expect(await TestBed.runInInjectionContext(() => loader())).toBe(ProtocolDeviationDetail);
  });

  it.each(['MinorDeviation', 'MajorExceptionRequired'] as const)(
    'reads exact %s with escaped, localized, missing and calendar facts but no workflow actions',
    async (classification) => {
      api.deviation.mockResolvedValue({ ...row, deviationClassification: classification });
      const fixture = await mount();
      expect(api.deviation).toHaveBeenCalledTimes(1);
      expect(api.deviation).toHaveBeenCalledWith(ID, expect.any(Function));
      const root: HTMLElement = fixture.nativeElement;
      expect(root.querySelectorAll('dt')).toHaveLength(15);
      expect(root.textContent).toContain(
        classification === 'MinorDeviation' ? 'Lệch nhẹ' : 'Cần xem xét ngoại lệ',
      );
      for (const fact of [
        'Vườn cam',
        'Vụ đông',
        'Tỉa cành',
        'Chuẩn đã lưu',
        'Lịch gốc',
        'Lịch đề xuất',
        '20/12/2026',
        'Đã duyệt ngoại lệ, chưa phải đã xác minh',
        'Chưa có thông tin',
      ])
        expect(root.textContent).toContain(fact);
      expect(root.textContent).toContain(row.reason);
      expect(root.querySelector('img')).toBeNull();
      expect(root.querySelector('button')).toBeNull();
      for (const secret of [
        ID,
        SEASON,
        ORCHARD,
        OTHER,
        'OWNER_NOT_DISPLAYED',
        'ApprovedException',
        'MinorDeviation',
        'MajorExceptionRequired',
      ])
        expect(root.textContent).not.toContain(secret);
      const translate = TestBed.inject(TranslateService);
      await translate.use('en');
      fixture.detectChanges();
      expect(root.textContent).toContain('Adjustment details');
      expect(root.textContent).toContain('Exception approved, not verified');
      expect(root.textContent).toContain('Technical detail not recorded');
    },
  );

  it('localizes standard care names and keeps unknown statuses and UUID names neutral', async () => {
    api.deviation.mockResolvedValue({
      ...row,
      orchardName: ORCHARD,
      seasonName: ` ${SEASON} `,
      careType: 'Pruning',
      enforcementLevel: 'FutureLevel',
      approvalStatus: 'FutureDecision',
      adjustmentStatus: 'FutureStatus',
      reviewedAt: '2026-12-20T00:00:00Z',
      reviewerCredentialRef: 'Reviewer certificate',
      appliedAt: '2026-12-20T01:00:00Z',
    });
    const fixture = await mount();
    const root: HTMLElement = fixture.nativeElement;
    const values = Array.from(root.querySelectorAll('dd'), (element) =>
      element.textContent?.trim(),
    );
    expect(values[0]).toBe(viCatalog['Technical detail not recorded']);
    expect(values[1]).toBe(viCatalog['Technical detail not recorded']);
    expect(values[2]).toBe(viCatalog['Pruning']);
    expect(values[3]).toBe(viCatalog['Care requirement level unavailable']);
    expect(values[10]).toBe(viCatalog['Technical status unavailable']);
    expect(values[11]).toBe(viCatalog['Technical status unavailable']);
    expect(values[12]).toContain('20/12/2026');
    expect(values[13]).toBe('Reviewer certificate');
    expect(values[14]).toContain('20/12/2026');
    for (const hidden of [ORCHARD, SEASON, 'FutureLevel', 'FutureDecision', 'FutureStatus'])
      expect(root.textContent).not.toContain(hidden);
    await TestBed.inject(TranslateService).use('en');
    fixture.detectChanges();
    expect(root.querySelectorAll('dd')[2].textContent?.trim()).toBe('Pruning');
  });

  it('keeps whitelisted report filters and source orchard through a reloaded direct URL', async () => {
    query.next(
      convertToParamMap({
        sourceOrchardId: ORCHARD,
        expectedSeasonId: SEASON,
        expectedOrchardId: ORCHARD,
        varietyId: OTHER,
        varietyLifecycleId: SEASON,
        memberOrchardId: ORCHARD,
        seasonStatus: 'Closed',
        lookaheadDays: '14',
        periodStart: '2026-11-01',
        periodEnd: '2026-11-30',
        returnUrl: 'https://invalid.example/elsewhere',
      }),
    );
    const fixture = await mount();
    const link: HTMLAnchorElement | null = fixture.nativeElement.querySelector('a');
    expect(link?.getAttribute('href')).toContain(`/orchards/${ORCHARD}?`);
    expect(link?.tabIndex).toBe(0);
    const root: HTMLElement = fixture.nativeElement;
    const stops = Array.from(root.querySelectorAll<HTMLElement>('a, button, [tabindex]')).filter(
      (element) => element.tabIndex >= 0,
    );
    expect(stops).toEqual([link]);
    const url = new URL(link?.href ?? '', 'http://localhost');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      varietyId: OTHER,
      varietyLifecycleId: SEASON,
      memberOrchardId: ORCHARD,
      seasonStatus: 'Closed',
      lookaheadDays: '14',
      periodStart: '2026-11-01',
      periodEnd: '2026-11-30',
    });
    expect(api.deviation).toHaveBeenCalledWith(ID, expect.any(Function));
    fixture.destroy();
    const reloaded = await mount();
    expect(reloaded.nativeElement.querySelector('a')?.getAttribute('href')).toBe(
      link?.getAttribute('href'),
    );
    expect(reloaded.nativeElement.querySelectorAll('dt')).toHaveLength(15);
  });

  it('opens without report context and returns to the aggregate report, not history or a supplied URL', async () => {
    query.next(convertToParamMap({ returnUrl: '/vietgap-governance/exceptions' }));
    const fixture = await mount();
    expect(fixture.nativeElement.querySelector('a')?.getAttribute('href')).toBe(
      '/vietgap-governance/protocol-compliance',
    );
    expect(fixture.nativeElement.querySelectorAll('dt')).toHaveLength(15);
  });

  it.each([null, '', 'bad', ` ${ID}`, '00000000-0000-0000-0000-000000000000'])(
    'rejects invalid adjustment identity %s without GET',
    async (id) => {
      params.next(convertToParamMap(id === null ? {} : { adjustmentId: id }));
      const fixture = await mount();
      expect(api.deviation).not.toHaveBeenCalled();
      expect(fixture.nativeElement.textContent).toContain('Không thể xem điều chỉnh này.');
      expect(fixture.nativeElement.querySelector('dl')).toBeNull();
    },
  );

  it.each([
    { expectedSeasonId: SEASON },
    { expectedOrchardId: ORCHARD },
    { expectedSeasonId: 'bad', expectedOrchardId: ORCHARD },
    { sourceOrchardId: 'bad' },
    { sourceOrchardId: '' },
    { sourceOrchardId: OTHER, expectedSeasonId: SEASON, expectedOrchardId: ORCHARD },
  ])('rejects invalid supplied report context %j before GET', async (context) => {
    query.next(convertToParamMap(context));
    const fixture = await mount();
    expect(api.deviation).not.toHaveBeenCalled();
    expect(fixture.nativeElement.querySelector('dl')).toBeNull();
  });

  it.each([
    { adjustmentId: OTHER },
    { cropSeasonId: 'bad' },
    { memberOrchardId: 'bad' },
    { deviationClassification: 'WithinTolerance' as const },
  ])('does not render mismatched or unsupported payload %j', async (patch) => {
    api.deviation.mockResolvedValue({ ...row, ...patch });
    const fixture = await mount();
    expect(fixture.nativeElement.querySelector('dl')).toBeNull();
    expect(fixture.nativeElement.textContent).toContain('Không thể xem điều chỉnh này.');
  });

  it.each([
    { expectedSeasonId: OTHER, expectedOrchardId: ORCHARD },
    { expectedSeasonId: SEASON, expectedOrchardId: OTHER },
    { sourceOrchardId: OTHER },
  ])('does not render a valid adjustment from a different selected context %j', async (context) => {
    query.next(convertToParamMap(context));
    const fixture = await mount();
    expect(api.deviation).toHaveBeenCalledTimes(1);
    expect(fixture.nativeElement.querySelector('dl')).toBeNull();
  });

  it('accepts UUID hexadecimal casing without changing the exact request identity', async () => {
    params.next(convertToParamMap({ adjustmentId: ID.toUpperCase() }));
    query.next(
      convertToParamMap({
        expectedSeasonId: SEASON.toUpperCase(),
        expectedOrchardId: ORCHARD.toUpperCase(),
      }),
    );
    const fixture = await mount();
    expect(api.deviation).toHaveBeenCalledWith(ID.toUpperCase(), expect.any(Function));
    expect(fixture.nativeElement.querySelectorAll('dt')).toHaveLength(15);
  });

  it('discards an older success and failure after navigation and preserves current loading', async () => {
    const old = deferred<ProtocolDeviationSummaryItemResponse>();
    const current = deferred<ProtocolDeviationSummaryItemResponse>();
    api.deviation.mockReturnValueOnce(old.promise).mockReturnValueOnce(current.promise);
    const fixture = TestBed.createComponent(ProtocolDeviationDetail);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role=status]')).not.toBeNull();
    params.next(convertToParamMap({ adjustmentId: OTHER }));
    old.resolve(row);
    await Promise.resolve();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('dl')).toBeNull();
    expect(fixture.nativeElement.querySelector('[role=status]')).not.toBeNull();
    current.resolve({ ...row, adjustmentId: OTHER, reason: 'CURRENT_DETAIL' });
    await fixture.whenStable();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('CURRENT_DETAIL');
    const late = deferred<ProtocolDeviationSummaryItemResponse>();
    api.deviation
      .mockReturnValueOnce(late.promise)
      .mockResolvedValueOnce({ ...row, adjustmentId: OTHER });
    params.next(convertToParamMap({ adjustmentId: ID }));
    params.next(convertToParamMap({ adjustmentId: OTHER }));
    late.reject(new Error('SENSITIVE_LATE_ERROR'));
    await fixture.whenStable();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('p-message')).toBeNull();
    expect(fixture.nativeElement.querySelectorAll('dt')).toHaveLength(15);
  });

  it('masks prior data and rejects late responses after role or session changes', async () => {
    const fixture = await mount();
    role.set('OrchardOwner');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('dl')).toBeNull();
    const late = deferred<ProtocolDeviationSummaryItemResponse>();
    api.deviation.mockReturnValueOnce(late.promise);
    role.set('CooperativeRepresentative');
    fixture.detectChanges();
    epoch.update((value) => value + 1);
    fixture.detectChanges();
    late.resolve({ ...row, reason: 'STALE_EPOCH_DETAIL' });
    await fixture.whenStable();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).not.toContain('STALE_EPOCH_DETAIL');
    expect(fixture.nativeElement.querySelectorAll('dt')).toHaveLength(15);
  });

  it('does not request for another role and revokes request ownership on destroy', async () => {
    role.set('OrchardOwner');
    const denied = await mount();
    expect(api.deviation).not.toHaveBeenCalled();
    denied.destroy();
    role.set('CooperativeRepresentative');
    const pending = deferred<ProtocolDeviationSummaryItemResponse>();
    api.deviation.mockReturnValueOnce(pending.promise);
    const fixture = TestBed.createComponent(ProtocolDeviationDetail);
    fixture.detectChanges();
    const owns: () => boolean = api.deviation.mock.calls[0][1];
    expect(owns()).toBe(true);
    fixture.destroy();
    expect(owns()).toBe(false);
    pending.resolve(row);
    await Promise.resolve();
  });

  it('keeps HTTP errors inline without rendering raw message and retries the exact GET', async () => {
    api.deviation
      .mockRejectedValueOnce(new Error('PRIVATE_SERVER_DETAIL'))
      .mockResolvedValueOnce(row);
    const fixture = await mount();
    expect(fixture.nativeElement.textContent).toContain(
      'Không thực hiện được yêu cầu. Vui lòng thử lại.',
    );
    expect(fixture.nativeElement.textContent).not.toContain('PRIVATE_SERVER_DETAIL');
    const retry: HTMLButtonElement | null = fixture.nativeElement.querySelector('button');
    retry?.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(api.deviation).toHaveBeenCalledTimes(2);
    expect(fixture.nativeElement.querySelectorAll('dt')).toHaveLength(15);
  });
});
