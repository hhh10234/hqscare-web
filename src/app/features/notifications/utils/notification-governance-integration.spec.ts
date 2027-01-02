import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  MissingTranslationHandler,
  provideTranslateService,
  TranslateService,
} from '@ngx-translate/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  SafeRecordDetailResponse,
  SafeProtocolDetailResponse,
  SafeProtocolExceptionDetailResponse,
  SafeProtocolCareObligationDetailResponse,
} from '@api/models';
import { AuthService } from '@core/auth/auth.service';
import { AppMissingTranslationHandler } from '@core/i18n/app-missing-translation.handler';
import { NotificationDetailDrawer } from '../components/notification-detail-drawer/notification-detail-drawer';
import {
  enCatalog,
  viCatalog,
} from '../components/notification-detail-drawer/testing/notification-drawer.test-support';
import { NotificationsOpenStore } from '../services/notifications-open.store';
import { createDeferred } from '../services/testing/notifications-open-store.test-support';
import { resolveSafeRecordBranch } from './notification-safe-branch.util';
import { resolveProtocolGovernanceBranch } from './resolvers/protocol-governance-branch.resolver';
import {
  governanceDetailFields,
  notificationDetailStatus,
} from './notification-governance-presentation.util';

const id = '13333333-3333-4333-8333-333333333333';
const protocol: SafeProtocolDetailResponse = {
  id,
  varietyId: 'variety-secret',
  protocolCode: 'QT-01',
  protocolName: 'Chăm sóc bưởi',
  version: 3,
  status: 'Published',
  effectiveDate: '2026-12-20',
  standardCode: 'TCVN',
  standardVersion: '2026',
  technicalReference: null,
  changeSummary: 'Cập nhật kỹ thuật',
};
const exception: SafeProtocolExceptionDetailResponse = {
  id,
  cropSeasonId: 'season-secret',
  memberOrchardId: 'orchard-secret',
  careActionId: 'action-secret',
  orchardName: 'Vườn cam',
  seasonName: 'Vụ đông',
  careType: 'Tỉa cành',
  baselineRuleSnapshot: 'Chuẩn đã lưu',
  originalRule: 'Lịch gốc',
  adjustedRule: 'Lịch đề xuất',
  reason: '<img src=x onerror=alert(1)>',
  effectiveDate: '2026-12-20',
  approvalStatus: 'ApprovedException',
  adjustmentStatus: 'Pending',
  reviewedAt: null,
  reviewDecisionNote: null,
  reviewerCredentialRef: null,
};
const obligation: SafeProtocolCareObligationDetailResponse = {
  id,
  cropSeasonId: 'season-secret',
  memberOrchardId: 'orchard-secret',
  varietyLifecycleId: null,
  orchardName: 'Vườn cam',
  seasonName: 'Vụ đông',
  careType: 'Tưới cây',
  stageName: 'Nuôi quả',
  occurrenceNumber: 2,
  dueWindowStart: '2026-12-20',
  dueWindowEnd: '2026-12-23',
  enforcementLevel: 'Mandatory',
  complianceStatus: 'ExceptionApproved',
  vietGapCriterionCode: null,
};
const cases: readonly SafeRecordDetailResponse[] = [
  {
    recordId: id,
    recordType: 'VarietyLifecycle',
    title: 'Thông tin quy trình',
    status: 'RAW_OUTER',
    varietyLifecycle: protocol,
  },
  {
    recordId: id,
    recordType: 'ProtocolException',
    title: 'Thông tin ngoại lệ',
    status: 'RAW_OUTER',
    protocolException: exception,
  },
  {
    recordId: id,
    recordType: 'ProtocolCareObligation',
    title: 'Nghĩa vụ kỹ thuật',
    status: 'RAW_OUTER',
    protocolCareObligation: obligation,
  },
];

/**
 * Creates a notification descriptor using the exact selected resource identity.
 * @param detail - Published safe envelope fixture.
 * @returns {object} Open-store input with a notification ID distinct from resource ID.
 */
function targetFor(detail: SafeRecordDetailResponse) {
  return {
    id: `notification-${detail.recordType}`,
    isRead: false,
    referenceRecordId: id,
    referenceRecordType: detail.recordType,
  };
}

/**
 * Creates the actual open endpoint response envelope consumed by the production store.
 * @param detail - Safe resource projection.
 * @param availability - Server availability semantics, independent from read acknowledgement.
 * @returns {object} Response with canonical notification identity and read confirmation.
 */
function responseFor(detail: SafeRecordDetailResponse, availability = 'Available') {
  return {
    id: targetFor(detail).id,
    isRead: true,
    targetAvailability: availability,
    target: detail,
  };
}

describe('three technical notification projections through the real open store and drawer', () => {
  const role = signal<string | null>('OrchardOwner');
  const epoch = signal(1);
  const session = signal('authenticated');

  beforeEach(() => {
    role.set('OrchardOwner');
    epoch.set(1);
    session.set('authenticated');
    TestBed.configureTestingModule({
      imports: [NotificationDetailDrawer],
      providers: [
        NotificationsOpenStore,
        { provide: AuthService, useValue: { role, sessionEpoch: epoch, sessionState: session } },
        provideTranslateService({
          missingTranslationHandler: {
            provide: MissingTranslationHandler,
            useClass: AppMissingTranslationHandler,
          },
        }),
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('vi', viCatalog);
    translate.setTranslation('en', enCatalog);
    translate.use('en');
  });
  afterEach(() => {
    TestBed.resetTestingModule();
    document.body.replaceChildren();
  });

  for (const detail of cases) {
    for (const actor of ['OrchardOwner', 'CooperativeRepresentative']) {
      it(`opens and renders ${detail.recordType} read-only for ${actor} in vi/en`, async () => {
        role.set(actor);
        const store = TestBed.inject(NotificationsOpenStore);
        const confirmed = vi.fn();
        const outcome = await store.open(
          targetFor(detail),
          1,
          vi.fn().mockResolvedValue(responseFor(detail)),
          confirmed,
          vi.fn(),
        );
        expect(outcome.kind).toBe('success');
        expect(confirmed).toHaveBeenCalledExactlyOnceWith(targetFor(detail).id, true);
        expect(store.detailState()).toBe('available');
        expect(store.safeDetail()?.recordType).toBe(detail.recordType);
        const fixture = TestBed.createComponent(NotificationDetailDrawer);
        document.body.appendChild(fixture.nativeElement);
        fixture.componentRef.setInput('selectedId', store.selectedId());
        fixture.componentRef.setInput('detailState', store.detailState());
        fixture.componentRef.setInput('safeDetail', store.safeDetail());
        await fixture.whenStable();
        for (const lang of ['en', 'vi']) {
          TestBed.inject(TranslateService).use(lang);
          await fixture.whenStable();
          const section = document.querySelector('[data-governance-detail]');
          expect(section).not.toBeNull();
          const branch = store.safeDetail();
          expect(branch).not.toBeNull();
          if (!branch) throw new Error('Expected validated projection');
          const translate = TestBed.inject(TranslateService);
          for (const field of governanceDetailFields(branch)) {
            expect(section?.textContent).toContain(translate.instant(field.label));
            expect(section?.textContent).toContain(
              field.translateValue ? translate.instant(field.value) : field.value,
            );
            if (lang === 'vi') {
              expect(viCatalog[field.label]).toBeDefined();
              if (field.translateValue) expect(viCatalog[field.value]).toBeDefined();
            }
          }
          expect(document.body.textContent).toContain(
            translate.instant(notificationDetailStatus(branch)),
          );
          expect(section?.querySelector('a,button,input,form,img')).toBeNull();
          const expectedFacts =
            detail.recordType === 'VarietyLifecycle'
              ? ['QT-01', 'Chăm sóc bưởi', '3', '20/12/2026', 'TCVN', '2026', 'Cập nhật kỹ thuật']
              : detail.recordType === 'ProtocolException'
                ? [
                    'Vườn cam',
                    'Vụ đông',
                    'Tỉa cành',
                    'Chuẩn đã lưu',
                    'Lịch gốc',
                    'Lịch đề xuất',
                    exception.reason,
                    '20/12/2026',
                  ]
                : ['Vườn cam', 'Vụ đông', 'Nuôi quả', 'Tưới cây', '2', '20/12/2026', '23/12/2026'];
          for (const value of expectedFacts) expect(section?.textContent).toContain(value);
          expect(section?.querySelectorAll('dt').length).toBe(
            detail.recordType === 'VarietyLifecycle'
              ? 8
              : detail.recordType === 'ProtocolException'
                ? 13
                : 10,
          );
          const expectedStatus =
            detail.recordType === 'VarietyLifecycle'
              ? 'Protocol published'
              : detail.recordType === 'ProtocolException'
                ? 'Exception approved, not verified'
                : 'Care exception approved, not verified';
          expect(document.body.textContent).toContain(translate.instant(expectedStatus));
          expect(section?.textContent).toContain(
            translate.instant('Technical detail not recorded'),
          );
          if (detail.recordType === 'ProtocolException')
            expect(section?.textContent).toContain(translate.instant('Adjustment pending'));
          for (const secret of [
            id,
            'season-secret',
            'orchard-secret',
            'variety-secret',
            'action-secret',
            'RAW_OUTER',
            'ExceptionApproved',
            'ApprovedException',
          ])
            expect(document.body.textContent).not.toContain(secret);
          if (detail.recordType === 'ProtocolCareObligation') {
            expect(section?.textContent).toContain('20/12/2026');
            expect(section?.textContent).toContain('23/12/2026');
            expect(document.body.textContent).toContain(
              translate.instant('Care exception approved, not verified'),
            );
            expect(document.body.textContent).not.toContain(
              translate.instant('Care obligation verified'),
            );
          }
        }
        fixture.destroy();
      });
    }

    it(`fails closed on identity, role, payload and availability for ${detail.recordType}`, () => {
      for (const actor of ['Worker', 'Admin', null, ''])
        expect(
          resolveSafeRecordBranch('Available', detail, actor, detail.recordType, id),
        ).toBeNull();
      for (const availability of ['Unavailable', 'UnsupportedType', 'available', null])
        expect(
          resolveSafeRecordBranch(availability, detail, 'OrchardOwner', detail.recordType, id),
        ).toBeNull();
      expect(
        resolveSafeRecordBranch(
          'Available',
          { ...detail, recordId: 'other' },
          'OrchardOwner',
          detail.recordType,
          id,
        ),
      ).toBeNull();
      expect(
        resolveSafeRecordBranch('Available', detail, 'OrchardOwner', 'CareTask', id),
      ).toBeNull();
      expect(
        resolveSafeRecordBranch(
          'Available',
          {
            ...detail,
            varietyLifecycle: null,
            protocolException: null,
            protocolCareObligation: null,
          },
          'OrchardOwner',
          detail.recordType,
          id,
        ),
      ).toBeNull();
      const wrongInner: SafeRecordDetailResponse = {
        ...detail,
        varietyLifecycle: { ...protocol, id: 'other' },
        protocolException: { ...exception, id: 'other' },
        protocolCareObligation: { ...obligation, id: 'other' },
      };
      expect(
        resolveSafeRecordBranch('Available', wrongInner, 'OrchardOwner', detail.recordType, id),
      ).toBeNull();
      expect(
        resolveSafeRecordBranch(
          'Available',
          { ...detail, recordId: ' ' },
          'OrchardOwner',
          detail.recordType,
          ' ',
        ),
      ).toBeNull();
    });

    it(`shares repeated ${detail.recordType} opens and acknowledges unavailable targets`, async () => {
      const store = TestBed.inject(NotificationsOpenStore);
      const pending = createDeferred<unknown>();
      const transport = vi.fn().mockReturnValue(pending.promise);
      const confirmed = vi.fn();
      const target = targetFor(detail);
      const first = store.open(target, 1, transport, confirmed, vi.fn());
      const second = store.open(target, 1, transport, confirmed, vi.fn());
      expect(first).toBe(second);
      expect(transport).toHaveBeenCalledTimes(1);
      pending.resolve(responseFor(detail));
      await first;
      expect(store.safeDetail()?.recordType).toBe(detail.recordType);
      expect(confirmed).toHaveBeenCalledTimes(1);
      for (const availability of ['Unavailable', 'UnsupportedType']) {
        confirmed.mockClear();
        await store.open(
          target,
          1,
          vi.fn().mockResolvedValue(responseFor(detail, availability)),
          confirmed,
          vi.fn(),
        );
        expect(store.detailState()).toBe('unavailable');
        expect(store.safeDetail()).toBeNull();
        expect(confirmed).toHaveBeenCalledExactlyOnceWith(target.id, true);
      }
    });

    for (const change of ['role', 'epoch', 'selection']) {
      it(`discards late ${detail.recordType} after ${change} changes`, async () => {
        const store = TestBed.inject(NotificationsOpenStore);
        const pending = createDeferred<unknown>();
        const confirmed = vi.fn();
        const request = store.open(targetFor(detail), 1, () => pending.promise, confirmed, vi.fn());
        if (change === 'role') role.set('CooperativeRepresentative');
        if (change === 'epoch') epoch.set(2);
        if (change === 'selection') store.clearSelection();
        pending.resolve(responseFor(detail));
        expect((await request).kind).toBe('discarded');
        expect(store.safeDetail()).toBeNull();
        if (change !== 'selection') expect(confirmed).not.toHaveBeenCalled();
      });
    }
  }

  it('rejects invalid direct resolver calls and leaves unrelated projections untouched', () => {
    expect(
      resolveProtocolGovernanceBranch(
        'Unavailable',
        cases[0],
        'OrchardOwner',
        'VarietyLifecycle',
        id,
      ),
    ).toBeNull();
    const unrelated: SafeRecordDetailResponse = {
      recordId: id,
      recordType: 'CareTask',
      title: 'Care task',
      status: 'Pending',
      varietyLifecycle: protocol,
    };
    expect(
      resolveProtocolGovernanceBranch('Available', unrelated, 'OrchardOwner', 'CareTask', id),
    ).toBeNull();
    expect(
      resolveSafeRecordBranch(
        'Available',
        { ...unrelated, recordType: 'Unknown' },
        'OrchardOwner',
        'Unknown',
        id,
      ),
    ).toBeNull();
    expect(governanceDetailFields(null)).toEqual([]);
  });

  it('uses neutral unknown enum labels and preserves missing values without success inference', () => {
    for (const detail of [
      { ...cases[0], varietyLifecycle: { ...protocol, status: 'FUTURE_STATUS' } },
      {
        ...cases[1],
        protocolException: {
          ...exception,
          approvalStatus: 'FUTURE_STATUS',
          adjustmentStatus: 'FUTURE_STATUS',
        },
      },
      {
        ...cases[2],
        protocolCareObligation: {
          ...obligation,
          complianceStatus: 'FUTURE_STATUS',
          enforcementLevel: 'FUTURE_STATUS',
        },
      },
    ]) {
      const branch = resolveSafeRecordBranch(
        'Available',
        detail,
        'OrchardOwner',
        detail.recordType,
        id,
      );
      expect(branch).not.toBeNull();
      if (!branch) throw new Error('Expected fixture');
      expect(notificationDetailStatus(branch)).not.toContain('FUTURE_STATUS');
      expect(
        governanceDetailFields(branch).some((field) => field.value.includes('FUTURE_STATUS')),
      ).toBe(false);
      expect(
        governanceDetailFields(branch).some(
          (field) => field.value === 'Technical detail not recorded',
        ),
      ).toBe(true);
    }
  });
});
