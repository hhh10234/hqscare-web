import { OrchardOperationalDashboardResponse as OrchardOperationalDashboardDto } from '@api/models/orchard-operational-dashboard-response';
import { PaginatedListOfOrchardIndicatorItemResponse as PaginatedListOfOrchardIndicatorItemDto } from '@api/models/paginated-list-of-orchard-indicator-item-response';
import { CooperativeCoordinationDashboardResponse as CooperativeCoordinationDashboardDto } from '@api/models/cooperative-coordination-dashboard-response';
import { PaginatedListOfCooperativeIndicatorItemResponse as PaginatedListOfCooperativeIndicatorItemDto } from '@api/models/paginated-list-of-cooperative-indicator-item-response';
import { NotificationResponse as NotificationDto } from '@api/models/notification-response';
import { PaginatedListOfNotificationResponse as PaginatedListOfNotificationDto } from '@api/models/paginated-list-of-notification-response';
import { CropSeasonComparisonResponse as CropSeasonComparisonDto } from '@api/models/crop-season-comparison-response';
import {
  CropSeasonComparisonItemDto,
  ZoneOption,
  SeasonOption,
} from '../models/season-compare.model';
import { NormalizedProductionSummary } from '../models/production-summary.model';
import { ValidatedCareTaskDetail } from '../models/owner-indicator.model';
import { ValidatedCooperativeRecordDetail } from '../models/cooperative-dashboard.model';

/**
 * DEV-ONLY synthetic mock data for UC-083 to UC-087 Monitoring & Reporting screens.
 * Strictly used when Sample Mode is toggled by the user in development environments.
 * No external API mutations are executed against these identifiers.
 */

/* -------------------------------------------------------------------------- */
/* 1. Production Summary Synthetic Fixtures                                    */
/* -------------------------------------------------------------------------- */

export const SYNTHETIC_PRODUCTION_SUMMARY_DRAFT: NormalizedProductionSummary = {
  cropSeasonId: 'dev-season-2026-draft',
  seasonName: 'Mùa Xoài Cát Hòa Lộc 2026 (Xuân Hè)',
  orchardId: 'dev-orchard-01',
  orchardName: 'Vườn Xoài Đồng Tháp Mười',
  zoneId: 'dev-zone-01',
  zoneName: 'Khu A - Lô Cổ Thụ',
  totalYield: 34500,
  isPublished: false,
  publicationDate: null,
  publishedAt: null,
  harvestRecordsCount: 24,
  grades: [
    {
      harvestGradeId: 'grade-export-1',
      gradeName: 'Loại 1 - Xuất khẩu (Hàn Quốc, Nhật)',
      quantity: 17250,
      percentage: 50,
      color: '#2a78d6',
    },
    {
      harvestGradeId: 'grade-premium-2',
      gradeName: 'Loại 2 - Siêu thị nội địa cao cấp',
      quantity: 10350,
      percentage: 30,
      color: '#eb6834',
    },
    {
      harvestGradeId: 'grade-standard-3',
      gradeName: 'Loại 3 - Chợ truyền thống & chế biến',
      quantity: 6900,
      percentage: 20,
      color: '#1baf7a',
    },
  ],
};

export const SYNTHETIC_PRODUCTION_SUMMARY_PUBLISHED: NormalizedProductionSummary = {
  ...SYNTHETIC_PRODUCTION_SUMMARY_DRAFT,
  cropSeasonId: 'dev-season-2025-published',
  seasonName: 'Mùa Xoài Cát Hòa Lộc 2025 (Chính vụ)',
  isPublished: true,
  publicationDate: '2025-11-20',
  publishedAt: '2025-11-20T08:30:00Z',
};

export interface SeasonOptionItem {
  id: string;
  name: string;
}

export const SYNTHETIC_SUMMARY_AVAILABLE_SEASONS: readonly SeasonOptionItem[] = [
  { id: 'dev-season-2026-draft', name: 'Mùa Xoài Cát Hòa Lộc 2026 (Xuân Hè)' },
  { id: 'dev-season-2025-published', name: 'Mùa Xoài Cát Hòa Lộc 2025 (Chính vụ)' },
  { id: 'dev-season-2024-completed', name: 'Mùa Xoài Cát Hòa Lộc 2024 (Đã thu hoạch)' },
];

/* -------------------------------------------------------------------------- */
/* 2. Season Compare Synthetic Fixtures                                       */
/* -------------------------------------------------------------------------- */

export const SYNTHETIC_COMPARE_ZONES: readonly ZoneOption[] = [
  { id: 'dev-zone-01', name: 'Khu A - Lô Cổ Thụ' },
  { id: 'dev-zone-02', name: 'Khu B - Vườn Ghép Mới' },
  { id: 'dev-zone-03', name: 'Khu C - Trồng Xen Canh' },
];

export const SYNTHETIC_COMPARE_SEASONS: readonly SeasonOption[] = [
  {
    id: 'season-2024',
    name: 'Vụ Mùa 2024 (Chính vụ)',
    status: 'Completed',
    startDate: '2024-01-10',
    endDate: '2024-06-20',
    variety: 'Xoài Cát Hòa Lộc',
  },
  {
    id: 'season-2025',
    name: 'Vụ Mùa 2025 (Chính vụ)',
    status: 'Completed',
    startDate: '2025-01-15',
    endDate: '2025-06-25',
    variety: 'Xoài Cát Hòa Lộc',
  },
  {
    id: 'season-2026',
    name: 'Vụ Mùa 2026 (Xuân Hè)',
    status: 'Completed',
    startDate: '2026-01-12',
    endDate: '2026-06-18',
    variety: 'Xoài Cát Hòa Lộc',
  },
];

export const SYNTHETIC_SEASON_COMPARE_ITEMS: readonly CropSeasonComparisonItemDto[] = [
  {
    cropSeasonId: 'season-2024',
    seasonName: 'Vụ Mùa 2024',
    startDate: '2024-01-10',
    endDate: '2024-06-20',
    status: 'Completed',
    variety: 'Xoài Cát Hòa Lộc',
    yieldMetrics: {
      totalActualYieldKg: 28000,
      gradeDistributions: [
        { gradeId: 'g-1', gradeName: 'Loại 1', totalKg: 14000, percentage: 50 },
        { gradeId: 'g-2', gradeName: 'Loại 2', totalKg: 8400, percentage: 30 },
        { gradeId: 'g-3', gradeName: 'Loại 3', totalKg: 4200, percentage: 15 },
        { gradeId: 'g-4', gradeName: 'Dạt', totalKg: 1400, percentage: 5 },
      ],
    },
    financialMetrics: {
      totalRecordedRevenue: 280000000,
      totalVerifiedConsumableCost: 65000000,
      totalRecordedLaborCost: 55000000,
      totalDirectExpenses: 25000000,
      estimatedOperationalCost: 145000000,
      estimatedMargin: 135000000,
      hasUnknownCost: false,
      hasUnrecordedLaborCost: false,
      unrecordedLaborTasksCount: 0,
    },
  },
  {
    cropSeasonId: 'season-2025',
    seasonName: 'Vụ Mùa 2025',
    startDate: '2025-01-15',
    endDate: '2025-06-25',
    status: 'Completed',
    variety: 'Xoài Cát Hòa Lộc',
    yieldMetrics: {
      totalActualYieldKg: 32500,
      gradeDistributions: [
        { gradeId: 'g-1', gradeName: 'Loại 1', totalKg: 17875, percentage: 55 },
        { gradeId: 'g-2', gradeName: 'Loại 2', totalKg: 9750, percentage: 30 },
        { gradeId: 'g-3', gradeName: 'Loại 3', totalKg: 3250, percentage: 10 },
        { gradeId: 'g-4', gradeName: 'Dạt', totalKg: 1625, percentage: 5 },
      ],
    },
    financialMetrics: {
      totalRecordedRevenue: 357500000,
      totalVerifiedConsumableCost: 75000000,
      totalRecordedLaborCost: 63000000,
      totalDirectExpenses: 30000000,
      estimatedOperationalCost: 168000000,
      estimatedMargin: 189500000,
      hasUnknownCost: false,
      hasUnrecordedLaborCost: false,
      unrecordedLaborTasksCount: 0,
    },
  },
  {
    cropSeasonId: 'season-2026',
    seasonName: 'Vụ Mùa 2026',
    startDate: '2026-01-12',
    endDate: '2026-06-18',
    status: 'Completed',
    variety: 'Xoài Cát Hòa Lộc',
    yieldMetrics: {
      totalActualYieldKg: 38200,
      gradeDistributions: [
        { gradeId: 'g-1', gradeName: 'Loại 1', totalKg: 22920, percentage: 60 },
        { gradeId: 'g-2', gradeName: 'Loại 2', totalKg: 9550, percentage: 25 },
        { gradeId: 'g-3', gradeName: 'Loại 3', totalKg: 3820, percentage: 10 },
        { gradeId: 'g-4', gradeName: 'Dạt', totalKg: 1910, percentage: 5 },
      ],
    },
    financialMetrics: {
      totalRecordedRevenue: 439300000,
      totalVerifiedConsumableCost: 85000000,
      totalRecordedLaborCost: 75000000,
      totalDirectExpenses: 35000000,
      estimatedOperationalCost: 195000000,
      estimatedMargin: 244300000,
      hasUnknownCost: false,
      hasUnrecordedLaborCost: false,
      unrecordedLaborTasksCount: 0,
    },
  },
];

export const SYNTHETIC_CROP_SEASON_COMPARISON: CropSeasonComparisonDto = {
  orchardId: 'dev-orchard-01',
  orchardName: 'Vườn Xoài Đồng Tháp Mười (Mẫu DEV)',
  zoneId: 'dev-zone-01',
  zoneName: 'Khu A - Lô Cổ Thụ',
  seasons: Array.from(SYNTHETIC_SEASON_COMPARE_ITEMS),
};

/* -------------------------------------------------------------------------- */
/* 3. Owner Dashboard Synthetic Fixtures                                      */
/* -------------------------------------------------------------------------- */

export const SYNTHETIC_OWNER_DASHBOARD: OrchardOperationalDashboardDto = {
  orchardId: 'dev-orchard-01',
  orchardName: 'Vườn Xoài Đồng Tháp Mười (Mẫu DEV)',
  asOfDate: '2026-11-25T08:00:00Z',
  activeStages: [
    {
      stageId: 'stage-01',
      stageName: 'Giai đoạn Ra hoa & Đậu trái',
      cropSeasonId: 'dev-season-2026-draft',
      seasonName: 'Mùa Xoài Cát Hòa Lộc 2026 (Xuân Hè)',
      zoneId: 'dev-zone-01',
      zoneName: 'Khu A - Lô Cổ Thụ',
      startDate: '2026-01-12',
      expectedEndDate: '2026-03-15',
    },
    {
      stageId: 'stage-02',
      stageName: 'Giai đoạn Nuôi trái non',
      cropSeasonId: 'dev-season-2026-02',
      seasonName: 'Mùa Xoài Cát Chu 2026',
      zoneId: 'dev-zone-02',
      zoneName: 'Khu B - Vườn Ghép Mới',
      startDate: '2026-02-01',
      expectedEndDate: '2026-04-20',
    },
    {
      stageId: 'stage-03',
      stageName: 'Giai đoạn Chuẩn bị thu hoạch',
      cropSeasonId: 'dev-season-2026-03',
      seasonName: 'Mùa Xoài Tượng 2026',
      zoneId: 'dev-zone-03',
      zoneName: 'Khu C - Trồng Xen Canh',
      startDate: '2026-02-15',
      expectedEndDate: '2026-05-10',
    },
  ],
  currentSeasons: {
    totalCount: 3,
    items: [
      {
        cropSeasonId: 'dev-season-2026-draft',
        seasonName: 'Mùa Xoài Cát Hòa Lộc 2026 (Xuân Hè)',
        zoneId: 'dev-zone-01',
        zoneName: 'Khu A - Lô Cổ Thụ',
        status: 'Active',
        startDate: '2026-01-12',
        endDate: '2026-06-18',
        currentStageName: 'Giai đoạn Ra hoa & Đậu trái',
        costAttributionStatus: 'Complete',
        estimatedMargin: 244300000,
        estimatedOperationalCost: 195000000,
        hasUnknownCost: false,
        hasUnrecordedLaborCost: false,
        totalActualYieldKg: 38200,
        totalDirectExpenses: 35000000,
        totalRecordedLaborCost: 75000000,
        totalRecordedRevenue: 439300000,
        totalVerifiedConsumableCost: 85000000,
        unrecordedLaborTasksCount: 0,
      },
      {
        cropSeasonId: 'dev-season-2026-02',
        seasonName: 'Mùa Xoài Cát Chu 2026',
        zoneId: 'dev-zone-02',
        zoneName: 'Khu B - Vườn Ghép Mới',
        status: 'Active',
        startDate: '2026-02-01',
        endDate: '2026-07-15',
        currentStageName: 'Giai đoạn Nuôi trái non',
        costAttributionStatus: 'Complete',
        estimatedMargin: 180000000,
        estimatedOperationalCost: 140000000,
        hasUnknownCost: false,
        hasUnrecordedLaborCost: false,
        totalActualYieldKg: 25000,
        totalDirectExpenses: 25000000,
        totalRecordedLaborCost: 55000000,
        totalRecordedRevenue: 320000000,
        totalVerifiedConsumableCost: 60000000,
        unrecordedLaborTasksCount: 0,
      },
      {
        cropSeasonId: 'dev-season-2026-03',
        seasonName: 'Mùa Xoài Tượng 2026',
        zoneId: 'dev-zone-03',
        zoneName: 'Khu C - Trồng Xen Canh',
        status: 'Active',
        startDate: '2026-02-15',
        endDate: '2026-08-01',
        currentStageName: 'Giai đoạn Chuẩn bị thu hoạch',
        costAttributionStatus: 'Complete',
        estimatedMargin: 150000000,
        estimatedOperationalCost: 110000000,
        hasUnknownCost: false,
        hasUnrecordedLaborCost: false,
        totalActualYieldKg: 20000,
        totalDirectExpenses: 20000000,
        totalRecordedLaborCost: 45000000,
        totalRecordedRevenue: 260000000,
        totalVerifiedConsumableCost: 45000000,
        unrecordedLaborTasksCount: 0,
      },
    ],
  },
  todayWork: {
    totalCount: 2,
    items: [
      {
        id: 'task-today-01',
        taskName: 'Tưới nước và bón phân hữu cơ đợt 2',
        status: 'InProgress',
        priority: 'Normal',
        cropSeasonId: 'dev-season-2026-draft',
        zoneId: 'dev-zone-01',
        zoneName: 'Khu A',
        executionDate: '2026-11-25',
      },
      {
        id: 'task-today-02',
        taskName: 'Bao trái non chống sâu đục cuống',
        status: 'Pending',
        priority: 'High',
        cropSeasonId: 'dev-season-2026-02',
        zoneId: 'dev-zone-02',
        zoneName: 'Khu B',
        executionDate: '2026-11-25',
      },
    ],
  },
  upcomingWork: {
    totalCount: 3,
    items: [
      {
        id: 'task-upcoming-01',
        taskName: 'Kiểm tra bẫy ruồi đục quả',
        status: 'Scheduled',
        priority: 'Normal',
        cropSeasonId: 'dev-season-2026-draft',
        zoneId: 'dev-zone-01',
        zoneName: 'Khu A',
        executionDate: '2026-11-28',
      },
    ],
  },
  overdueWork: {
    totalCount: 1,
    items: [
      {
        id: 'task-overdue-01',
        taskName: 'Cắt tỉa cành thông thoáng sau đợt gió',
        status: 'Overdue',
        priority: 'High',
        cropSeasonId: 'dev-season-2026-draft',
        zoneId: 'dev-zone-01',
        zoneName: 'Khu A',
        executionDate: '2026-11-20',
      },
    ],
  },
  dueCare: {
    totalCount: 2,
    items: [
      {
        id: 'care-due-01',
        careType: 'Phun chế phẩm sinh học phòng nấm phấn trắng',
        expectedDate: '2026-11-25',
        cropSeasonId: 'dev-season-2026-draft',
        seasonName: 'Mùa Xoài Cát Hòa Lộc 2026',
        stageName: 'Ra hoa & Đậu trái',
      },
    ],
  },
  overdueCare: {
    totalCount: 0,
    items: [],
  },
  pendingVerification: {
    totalCount: 1,
    items: [
      {
        id: 'task-verify-01',
        taskName: 'Xác nhận khối lượng phân bón nhập kho đợt 3',
        status: 'PendingVerification',
        priority: 'Normal',
        cropSeasonId: 'dev-season-2026-draft',
        zoneId: 'dev-zone-01',
        zoneName: 'Khu A',
        executionDate: '2026-11-24',
      },
    ],
  },
  unresolvedFindings: {
    totalCount: 1,
    items: [
      {
        id: 'finding-01',
        description: 'Phát hiện vết bọ trĩ nhẹ trên lá non khu A',
        status: 'Open',
        observationDate: '2026-11-23',
        affectedScope: 'Khu A',
        zoneId: 'dev-zone-01',
      },
    ],
  },
  inventoryShortages: {
    totalCount: 1,
    items: [
      {
        id: 'inv-shortage-01',
        itemName: 'Bao bì trái cây chuyên dụng 15x20cm',
        itemType: 'Packaging',
        onHandQuantity: 500,
        reservedQuantity: 0,
        availableQuantity: 500,
        hasNegativeOnHand: false,
        unitName: 'Cái',
      },
    ],
  },
  financialKpis: {
    totalRecordedRevenue: 439300000,
    totalVerifiedConsumableCost: 85000000,
    totalRecordedLaborCost: 75000000,
    totalDirectExpenses: 35000000,
    estimatedOperationalCost: 195000000,
    estimatedMargin: 244300000,
    hasUnknownCost: false,
    hasUnrecordedLaborCost: false,
    unrecordedLaborTasksCount: 0,
    orchardToolPurchaseSpending: 12500000,
  },
};

export const SYNTHETIC_OWNER_INDICATOR_PAGE: PaginatedListOfOrchardIndicatorItemDto = {
  items: [
    {
      id: 'task-today-01',
      title: 'Tưới nước và bón phân hữu cơ đợt 2',
      status: 'InProgress',
      subtitle: 'Khu A - Lô Cổ Thụ',
      date: '2026-11-25T17:00:00Z',
      indicator: 'TodayWork',
      additionalInfo: 'Mùa Xoài Cát Hòa Lộc 2026',
    },
    {
      id: 'task-today-02',
      title: 'Bao trái non chống sâu đục cuống',
      status: 'Pending',
      subtitle: 'Khu B - Vườn Ghép Mới',
      date: '2026-11-25T16:00:00Z',
      indicator: 'TodayWork',
      additionalInfo: 'Mùa Xoài Cát Chu 2026',
    },
  ],
  metadata: {
    pageNumber: 1,
    pageSize: 10,
    totalCount: 2,
    totalPages: 1,
    hasPreviousPage: false,
    hasNextPage: false,
  },
};

export const SYNTHETIC_OWNER_RECORD_DETAIL: ValidatedCareTaskDetail = {
  recordType: 'CareTask',
  recordId: 'care-task-01',
  status: 'InProgress',
  title: 'Tưới nước và bón phân hữu cơ đợt 2 (Mẫu DEV)',
  careTask: {
    id: 'care-task-01',
    taskName: 'Tưới nước và bón phân hữu cơ đợt 2',
    status: 'InProgress',
    executionDate: '2026-11-25',
    materialsCount: 2,
    priority: 'Normal',
    totalLaborCost: 250000,
    targetScope: 'WholeOrchard',
    targetZoneId: null,
    targetRowId: null,
    targetPlantId: null,
    targetPlantIds: [],
    targetPlantsCount: 0,
    workInstructions: 'Tưới đều quanh gốc vào sáng sớm, bón lót phân vi sinh 2kg/gốc',
    detailCollectionLimit: 100,
    materials: [
      {
        id: 'mat-01',
        inventoryItemId: 'inv-item-01',
        itemName: 'Phân vi sinh HQS-Bio',
        plannedQuantity: 200,
        reservedQuantity: 200,
        actualQuantityUsed: 200,
        damagedQuantity: 0,
        lostQuantity: 0,
        returnedQuantity: 0,
      },
      {
        id: 'mat-02',
        inventoryItemId: 'inv-item-02',
        itemName: 'Chế phẩm Trichoderma',
        plannedQuantity: 10,
        reservedQuantity: 10,
        actualQuantityUsed: 10,
        damagedQuantity: 0,
        lostQuantity: 0,
        returnedQuantity: 0,
      },
    ],
  },
};

/* -------------------------------------------------------------------------- */
/* 4. Cooperative Dashboard Synthetic Fixtures                                 */
/* -------------------------------------------------------------------------- */

export const SYNTHETIC_COOPERATIVE_OVERVIEW: CooperativeCoordinationDashboardDto = {
  asOfDate: '2026-11-25T08:00:00Z',
  activeCampaigns: {
    totalCount: 2,
    items: [
      {
        id: 'camp-01',
        campaignName: 'Chiến dịch thu mua Xoài Cát Hòa Lộc xuất khẩu Nhật Bản',
        status: 'Active',
        registrationStartDate: '2026-10-01',
        registrationEndDate: '2026-12-31',
        totalDemandsCount: 15,
      },
      {
        id: 'camp-02',
        campaignName: 'Chiến dịch cung ứng phân bón hữu cơ sinh học vụ Đông Xuân',
        status: 'Active',
        registrationStartDate: '2026-11-01',
        registrationEndDate: '2026-12-15',
        totalDemandsCount: 8,
      },
    ],
  },
  outputContracts: {
    totalCount: 3,
    items: [
      {
        id: 'contract-01',
        contractNumber: 'HD-XK-2026-08',
        buyerName: 'Công ty TNHH Nông sản Quốc tế VinaExport',
        contractDate: '2026-08-15',
        deliveryDeadline: '2026-12-20',
        totalContractedQuantity: 100000,
        totalAcceptedQuantity: 65000,
        status: 'InExecution',
      },
    ],
  },
  openSupplementaryRequests: {
    totalCount: 2,
    items: [
      {
        id: 'supp-req-01',
        contractItemId: 'item-01',
        requestedQuantity: 5000,
        approvedQuantity: 0,
        status: 'PendingReview',
        createdAt: '2026-11-24',
        reason: 'Bổ sung bao bì trái cây chuyên dụng 15x20cm',
      },
    ],
  },
  publishedSummaries: {
    totalCount: 4,
    items: [
      {
        summaryId: 'summary-01',
        cropSeasonId: 'dev-season-2025-published',
        seasonName: 'Mùa Xoài Cát Hòa Lộc 2025 (Chính vụ)',
        orchardName: 'Vườn Xoài Đồng Tháp Mười',
        totalYieldKg: 34500,
        publicationDate: '2025-11-20',
        publishedAt: '2025-11-20T08:30:00Z',
      },
    ],
  },
  unpublishedOrchards: {
    totalCount: 2,
    items: [
      {
        orchardId: 'unpub-01',
        orchardName: 'Vườn Xoài Tân Thuận Đông',
      },
    ],
  },
  inputDemandSummary: {
    totalCampaignsCount: 2,
    totalItemsCount: 5,
    totalParticipatingOrchardsCount: 18,
    itemDemands: [
      {
        campaignItemId: 'demand-item-01',
        campaignId: 'camp-01',
        campaignName: 'Chiến dịch thu mua Xoài Cát Hòa Lộc xuất khẩu Nhật Bản',
        productName: 'Phân hữu cơ vi sinh Đầu Trâu',
        unitName: 'Bao 50kg',
        totalRequestedQuantity: 450,
        totalPurchasedQuantity: 300,
        totalReceivedQuantity: 300,
        totalAllocatedQuantity: 300,
      },
      {
        campaignItemId: 'demand-item-02',
        campaignId: 'camp-02',
        campaignName: 'Chiến dịch cung ứng phân bón hữu cơ sinh học vụ Đông Xuân',
        productName: 'Chế phẩm sinh học phòng bọ trĩ',
        unitName: 'Chai 500ml',
        totalRequestedQuantity: 120,
        totalPurchasedQuantity: 100,
        totalReceivedQuantity: 100,
        totalAllocatedQuantity: 100,
      },
    ],
  },
};

export const SYNTHETIC_COOPERATIVE_INDICATOR_PAGE: PaginatedListOfCooperativeIndicatorItemDto = {
  items: [
    {
      id: 'camp-01',
      title: 'Chiến dịch thu mua Xoài Cát Hòa Lộc xuất khẩu Nhật Bản',
      status: 'Active',
      indicator: 'ActiveCampaigns',
      subtitle: 'Xuất khẩu Nhật Bản',
      date: '2026-10-01',
      additionalInfo: 'Đạt 95.000 / 150.000 kg (63%)',
    },
    {
      id: 'camp-02',
      title: 'Chiến dịch cung ứng phân bón hữu cơ sinh học vụ Đông Xuân',
      status: 'Active',
      indicator: 'ActiveCampaigns',
      subtitle: 'Vụ Đông Xuân 2026',
      date: '2026-11-01',
      additionalInfo: 'Đạt 38.000 / 50.000 kg (76%)',
    },
  ],
  metadata: {
    pageNumber: 1,
    pageSize: 10,
    totalCount: 2,
    totalPages: 1,
    hasPreviousPage: false,
    hasNextPage: false,
  },
};

export const SYNTHETIC_COOPERATIVE_RECORD_DETAIL: ValidatedCooperativeRecordDetail = {
  recordType: 'InputCampaign',
  recordId: 'camp-01',
  status: 'Active',
  title: 'Chiến dịch thu mua Xoài Cát Hòa Lộc xuất khẩu Nhật Bản (Mẫu DEV)',
  inputCampaign: {
    id: 'camp-01',
    campaignName: 'Chiến dịch thu mua Xoài Cát Hòa Lộc xuất khẩu Nhật Bản',
    status: 'Active',
    startDate: '2026-10-01',
    endDate: '2026-12-31',
    itemsCount: 2,
    items: [],
  },
};

/* -------------------------------------------------------------------------- */
/* 5. Notifications Synthetic Fixtures                                        */
/* -------------------------------------------------------------------------- */

export const SYNTHETIC_NOTIFICATION_ITEMS: readonly NotificationDto[] = [
  {
    id: 'dev-notif-01',
    content: 'Kế hoạch chăm sóc đợt 2 cho Khu A đã đến hạn thực hiện.',
    createdAt: '2026-11-25T07:30:00Z',
    eventType: 'CareTaskDue',
    isRead: false,
    referenceRecordId: 'care-task-01',
    referenceRecordType: 'CareTask',
  },
  {
    id: 'dev-notif-02',
    content: 'Hợp tác xã đã công bố Chiến dịch thu mua Xoài Cát Hòa Lộc xuất khẩu mới.',
    createdAt: '2026-11-24T14:15:00Z',
    eventType: 'CampaignPublished',
    isRead: false,
    referenceRecordId: 'camp-01',
    referenceRecordType: 'InputCampaign',
  },
  {
    id: 'dev-notif-03',
    content: 'Báo cáo tổng kết sản lượng vụ Mùa 2025 đã được phê duyệt và lưu trữ.',
    createdAt: '2026-11-20T09:00:00Z',
    eventType: 'SummaryPublished',
    isRead: true,
    referenceRecordId: 'dev-season-2025-published',
    referenceRecordType: 'CropSeason',
  },
];

export const SYNTHETIC_NOTIFICATIONS_PAGE: PaginatedListOfNotificationDto = {
  items: Array.from(SYNTHETIC_NOTIFICATION_ITEMS),
  metadata: {
    pageNumber: 1,
    pageSize: 10,
    totalCount: 3,
    totalPages: 1,
    hasPreviousPage: false,
    hasNextPage: false,
  },
};
