import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { Api } from '@api/api';
import { provideApiConfiguration } from '@api/api-configuration';
import { OrchardOperationalDashboardResponse as OrchardOperationalDashboardDto } from '@api/models/orchard-operational-dashboard-response';
import { AuthService } from '@core/auth/auth.service';
import { SelectedOrchardContextService as OrchardContextService } from '@core/orchard-context/services/selected-orchard-context.service';
import { SessionState } from '@core/auth/models/auth.model';
import { TokenStorageService } from '@core/auth/token-storage.service';
import { bearerInterceptor } from '@core/http/bearer.interceptor';
import { errorInterceptor } from '@core/http/error.interceptor';
import { refreshInterceptor } from '@core/http/refresh.interceptor';
import { LanguageService } from '@core/i18n/language.service';
import { SYSTEM_ROLES } from '@core/routing/constants/roles.constants';
import { environment } from '@env/environment';
import { TranslateService } from '@ngx-translate/core';
import { MessageService } from 'primeng/api';

/** Base endpoint URL for the orchard operational dashboard API. */
export const OVERVIEW_ENDPOINT = `${environment.apiBaseUrl}/api/dashboards/orchard-operational`;

/** Complete overview URL with default query parameter boundedLimit=5. */
export const OVERVIEW_URL = `${OVERVIEW_ENDPOINT}?boundedLimit=5&orchardId=11111111-1111-1111-1111-111111111111`;

/** Standard DTO fixture populated with active stages, seasons, and 8 bounded indicator sections. */
export const mockDashboardDto: OrchardOperationalDashboardDto = {
  orchardId: '11111111-1111-1111-1111-111111111111',
  orchardName: 'Vườn Sầu Riêng Bảy Núi',
  asOfDate: '2026-11-07T08:00:00Z',
  activeStages: [
    {
      cropSeasonId: 'season-1',
      expectedEndDate: null,
      seasonName: 'Vụ Thu Đông 2026',
      stageId: 'stage-1',
      stageName: 'Giai đoạn ra hoa',
      startDate: '2026-10-01T00:00:00Z',
      zoneId: 'zone-1',
      zoneName: 'Khu A',
    },
  ],
  currentSeasons: {
    items: [
      {
        costAttributionStatus: 'Finalized',
        cropSeasonId: 'season-1',
        currentStageName: 'Giai đoạn ra hoa',
        endDate: null,
        estimatedMargin: null,
        estimatedOperationalCost: null,
        hasUnknownCost: false,
        hasUnrecordedLaborCost: false,
        seasonName: 'Vụ Thu Đông 2026',
        startDate: '2026-10-01T00:00:00Z',
        status: 'Active',
        totalActualYieldKg: 0,
        totalDirectExpenses: 1000000,
        totalRecordedLaborCost: 500000,
        totalRecordedRevenue: 0,
        totalVerifiedConsumableCost: 500000,
        unrecordedLaborTasksCount: 0,
        zoneId: 'zone-1',
        zoneName: 'Khu A',
      },
    ],
    totalCount: 3, // AC2: totalCount > items.length
  },
  dueCare: { items: [], totalCount: 0 },
  overdueCare: { items: [], totalCount: 0 },
  todayWork: { items: [], totalCount: 0 },
  upcomingWork: { items: [], totalCount: 0 },
  overdueWork: { items: [], totalCount: 0 },
  pendingVerification: { items: [], totalCount: 0 },
  unresolvedFindings: { items: [], totalCount: 0 },
  inventoryShortages: { items: [], totalCount: 0 },
  financialKpis: {
    totalDirectExpenses: 15000000,
    totalRecordedLaborCost: 5000000,
    totalVerifiedConsumableCost: 10000000,
    totalRecordedRevenue: 0,
    unrecordedLaborTasksCount: 2,
    hasUnrecordedLaborCost: true,
    hasUnknownCost: true,
    estimatedOperationalCost: null, // AC2 & M6: preserve explicit null
    estimatedMargin: null,
    orchardToolPurchaseSpending: null,
    hasUnknownToolPurchaseSpending: true,
  },
};

/** DTO fixture containing explicit numeric zeros and positive values to distinguish from null. */
export const fixtureNumericKpis: OrchardOperationalDashboardDto = {
  ...mockDashboardDto,
  orchardName: 'Vườn Thử Nghiệm Numeric',
  currentSeasons: {
    items: [
      {
        ...mockDashboardDto.currentSeasons.items[0],
        costAttributionStatus: 'Direct',
        estimatedOperationalCost: 0, // AC2: explicit 0 distinguished from null
        estimatedMargin: 0,
      },
    ],
    totalCount: 1,
  },
  financialKpis: {
    totalDirectExpenses: 500000,
    totalRecordedLaborCost: 200000,
    totalVerifiedConsumableCost: 300000,
    totalRecordedRevenue: 1000000,
    unrecordedLaborTasksCount: 0,
    hasUnrecordedLaborCost: false,
    hasUnknownCost: false,
    estimatedOperationalCost: 0, // AC2: numeric zero distinct from null
    estimatedMargin: 0,
    orchardToolPurchaseSpending: 1500000, // AC2: numeric spending
    hasUnknownToolPurchaseSpending: false,
  },
};

/** Empty DTO fixture representing an orchard with no active stages, tasks, or seasonal data. */
export const fixtureEmptyDashboardDto: OrchardOperationalDashboardDto = {
  orchardId: '22222222-2222-2222-2222-222222222222',
  orchardName: 'Vườn Trống Mới Tạo',
  asOfDate: '2026-11-07T09:00:00Z',
  activeStages: [],
  currentSeasons: { items: [], totalCount: 0 },
  dueCare: { items: [], totalCount: 0 },
  overdueCare: { items: [], totalCount: 0 },
  todayWork: { items: [], totalCount: 0 },
  upcomingWork: { items: [], totalCount: 0 },
  overdueWork: { items: [], totalCount: 0 },
  pendingVerification: { items: [], totalCount: 0 },
  unresolvedFindings: { items: [], totalCount: 0 },
  inventoryShortages: { items: [], totalCount: 0 },
  financialKpis: {
    totalDirectExpenses: 0,
    totalRecordedLaborCost: 0,
    totalVerifiedConsumableCost: 0,
    totalRecordedRevenue: 0,
    unrecordedLaborTasksCount: 0,
    hasUnrecordedLaborCost: false,
    hasUnknownCost: false,
    estimatedOperationalCost: null,
    estimatedMargin: null,
    orchardToolPurchaseSpending: null,
  },
};

/**
 * Sets up the TestBed providers with mocked dependencies and returns fresh test doubles.
 * Does not inject OwnerOperationalDataService or HttpTestingController, preserving provider registration order.
 *
 * @returns A fresh test context holding writable signals, mocked services, and URL endpoints.
 */
export function setupOwnerOperationalTestBed() {
  const sessionStateSignal = signal<SessionState>('authenticated');
  const sessionRoleSignal = signal<string | null>(SYSTEM_ROLES[1]); // 'OrchardOwner'
  const sessionEpochSignal = signal<number>(1);
  const tokenSignal = signal<string | null>('valid-owner-token');
  const orchardIdSignal = signal<string | null>('11111111-1111-1111-1111-111111111111');
  const orchardRevisionSignal = signal(0);
  const mockOrchardContext = {
    orchardId: orchardIdSignal,
    selectionRevision: orchardRevisionSignal,
    data: () => {
      const orchardId = orchardIdSignal();
      return orchardId ? { orchardId, orchardName: 'Selected orchard', hasBoundary: true } : null;
    },
    ensureInitialized: vi.fn(async () => mockOrchardContext.data()),
  };

  const mockAuthService = {
    sessionState: sessionStateSignal.asReadonly(),
    role: sessionRoleSignal.asReadonly(),
    sessionEpoch: sessionEpochSignal.asReadonly(),
    get currentEpoch(): number {
      return sessionEpochSignal();
    },
    refreshToken: vi
      .fn<(failedToken: string | null) => Promise<string>>()
      .mockResolvedValue('valid-owner-token'),
    logout: vi.fn<(explicitTargetEpoch?: number) => Promise<void>>().mockResolvedValue(undefined),
  };

  const mockTokenStorageService = {
    accessToken: tokenSignal.asReadonly(),
    setAccessToken: (t: string | null) => tokenSignal.set(t),
    isRevoked: vi.fn<() => boolean>().mockReturnValue(false),
    getSharedEpoch: vi.fn<() => number>().mockImplementation(() => sessionEpochSignal()),
    getTombstone: vi.fn<() => string | null>().mockReturnValue(null),
    getRevokedEpoch: vi.fn<() => number | null>().mockReturnValue(null),
    safeGetSharedEpoch: vi.fn<() => number | null>().mockImplementation(() => sessionEpochSignal()),
  };

  const mockTranslateService = {
    instant: vi
      .fn<(key: string, interpolateParams?: Record<string, unknown>) => string>()
      .mockImplementation((key) => key),
  };

  const mockMessageService = {
    add: vi.fn<(message: unknown) => void>(),
    clear: vi.fn<() => void>(),
  };

  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(
        withInterceptors([errorInterceptor, refreshInterceptor, bearerInterceptor]),
      ),
      provideHttpClientTesting(),
      provideApiConfiguration(environment.apiBaseUrl),
      Api,
      { provide: AuthService, useValue: mockAuthService },
      { provide: OrchardContextService, useValue: mockOrchardContext },
      { provide: TokenStorageService, useValue: mockTokenStorageService },
      { provide: LanguageService, useValue: null },
      { provide: TranslateService, useValue: mockTranslateService },
      { provide: MessageService, useValue: mockMessageService },
    ],
  });

  return {
    sessionStateSignal,
    sessionRoleSignal,
    sessionEpochSignal,
    tokenSignal,
    orchardIdSignal,
    orchardRevisionSignal,
    mockOrchardContext,
    mockAuthService,
    mockTokenStorageService,
    mockTranslateService,
    mockMessageService,
    OVERVIEW_ENDPOINT,
    OVERVIEW_URL,
  };
}

/** Inferred test context type returned by setupOwnerOperationalTestBed. */
export type OwnerOperationalTestContext = ReturnType<typeof setupOwnerOperationalTestBed>;

/**
 * Verifies that no outstanding HTTP requests remain and resets the testing module.
 *
 * @param httpTesting - The HttpTestingController instance used during the test.
 */
export function tearDownOwnerOperationalTestBed(httpTesting: HttpTestingController): void {
  try {
    httpTesting.verify();
  } finally {
    TestBed.resetTestingModule();
  }
}
