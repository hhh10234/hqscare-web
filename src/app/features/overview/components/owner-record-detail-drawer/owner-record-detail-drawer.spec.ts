import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import {
  MissingTranslationHandler,
  MissingTranslationHandlerParams,
  provideTranslateService,
  TranslateService,
} from '@ngx-translate/core';
import { describe, expect, it } from 'vitest';
import {
  OwnerDetailError,
  ValidatedRecordDetail,
} from '@core/monitoring/models/owner-indicator.model';
import {
  createCareTaskBranch,
  createExpectedCareBranch,
} from '@app/testing/notification-safe-fixtures.test-support';
import { ROUTE_LINKS } from '@core/routing/constants/routes.constants';
import { LanguageService } from '@core/i18n/language.service';
import { OwnerRecordDetailDrawer } from './owner-record-detail-drawer';

interface FsModule {
  readFileSync: (path: string, encoding: string) => string;
}

interface PathModule {
  resolve: (...paths: string[]) => string;
}

interface NodeRequire {
  (id: 'fs'): FsModule;
  (id: 'path'): PathModule;
}

declare const require: NodeRequire;
declare const process: { cwd: () => string };

const fs = require('fs');
const path = require('path');

/**
 * Loads the actual Vietnamese translation catalog from public/i18n/vi.json.
 *
 * @returns {Record<string, string>} Key-value map of string translation entries.
 */
function loadActualViCatalog(): Record<string, string> {
  const fullPath = path.resolve(process.cwd(), 'public/i18n/vi.json');
  const raw = fs.readFileSync(fullPath, 'utf8');
  const parsed: unknown = JSON.parse(raw);
  const result: Record<string, string> = {};
  if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) {
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === 'string') {
        result[k] = v;
      }
    }
  }
  return result;
}

class TestMissingTranslationHandler implements MissingTranslationHandler {
  handle(params: MissingTranslationHandlerParams): string {
    return params.key;
  }
}

@Component({
  standalone: true,
  imports: [OwnerRecordDetailDrawer],
  template: `
    <button id="test-trigger-button" type="button">Trigger</button>
    <div id="owner-dashboard-container" tabindex="-1">Container</div>
    <app-owner-record-detail-drawer
      [detail]="detail()"
      [loading]="loading()"
      [visible]="visible()"
      [error]="error()"
      (drawerClose)="onClose()"
    />
  `,
})
class TestHostComponent {
  readonly detail = signal<ValidatedRecordDetail | null>(null);
  readonly loading = signal<boolean>(false);
  readonly visible = signal<boolean>(false);
  readonly error = signal<OwnerDetailError | null>(null);

  closeEmitted = false;

  onClose(): void {
    this.closeEmitted = true;
    this.visible.set(false);
  }
}

describe('OwnerRecordDetailDrawer', () => {
  let fixture: ComponentFixture<TestHostComponent>;
  let host: TestHostComponent;
  let langService: LanguageService;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [TestHostComponent],
      providers: [
        provideRouter([]),
        provideTranslateService({
          missingTranslationHandler: {
            provide: MissingTranslationHandler,
            useClass: TestMissingTranslationHandler,
          },
        }),
      ],
    }).compileComponents();

    langService = TestBed.inject(LanguageService);
    langService.currentLang.set('vi');

    fixture = TestBed.createComponent(TestHostComponent);
    host = fixture.componentInstance;
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture.nativeElement.remove();
    // Clean up any stray containers or masks appended to body in tests
    const extraElements = document.body.querySelectorAll(
      '.app-owner-record-detail-container, [style*="--app-owner-detail-mask-id"]',
    );
    extraElements.forEach((el) => el.remove());
  });

  it('renders Vietnamese task metadata without translating user instructions or task names', async () => {
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('vi', loadActualViCatalog());
    translate.use('vi');
    host.detail.set({
      recordType: 'CareTask',
      recordId: 'task-vi',
      title: 'RoutineCare',
      status: 'InProgress',
      careTask: createCareTaskBranch('task-vi', {
        taskName: 'RoutineCare',
        executionDate: '2026-12-22',
        status: 'InProgress',
        priority: 'High',
        targetScope: 'SpecificPlants',
        workInstructions: 'Keep English instructions',
      }),
    });
    host.visible.set(true);
    await fixture.whenStable();
    expect(document.body.textContent).toContain('Công việc chăm sóc định kỳ');
    expect(document.body.textContent).toContain('Các cây được chọn');
    expect(document.body.textContent).toContain('Cao');
    expect(document.body.textContent).toContain('22/12/2026');
    expect(document.body.textContent).toContain('Keep English instructions');
    expect(document.body.textContent).not.toMatch(/RoutineCare|InProgress|SpecificPlants/);
    host.detail.set({
      recordType: 'CareTask',
      recordId: 'task-vi',
      title: 'High',
      status: 'UnknownWire',
      careTask: createCareTaskBranch('task-vi', { taskName: 'High', targetScope: 'UnknownScope' }),
    });
    await fixture.whenStable();
    expect(document.body.textContent).toContain('High');
    expect(document.body.textContent).toContain('Chưa xác định');
    expect(document.body.textContent).not.toMatch(/UnknownWire|UnknownScope/);
  });

  it('renders Vietnamese finding, inventory and season metadata while preserving user content and units', async () => {
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('vi', loadActualViCatalog());
    translate.use('vi');
    host.visible.set(true);
    host.detail.set({
      recordType: 'Finding',
      recordId: 'finding-vi',
      title: 'English observation',
      status: 'UnderTreatment',
      finding: {
        id: 'finding-vi',
        description: 'English observation',
        notes: 'Keep English notes',
        affectedScope: 'Row',
        observationDate: '2026-12-22',
        status: 'UnderTreatment',
      },
    });
    await fixture.whenStable();
    expect(document.body.textContent).toContain('Đang xử lý');
    expect(document.body.textContent).toContain('Luống cây');
    expect(document.body.textContent).toContain('22/12/2026');
    expect(document.body.textContent).toContain('Keep English notes');
    expect(document.body.textContent).not.toContain('UnderTreatment');
    host.detail.set({
      recordType: 'InventoryItem',
      recordId: 'stock-vi',
      title: 'High',
      status: 'ReusableTool',
      inventoryItem: {
        id: 'stock-vi',
        itemName: 'High',
        itemType: 'ReusableTool',
        unitName: 'English unit',
        onHandQuantity: 0,
        reservedQuantity: 2,
        availableQuantity: -2,
      },
    });
    await fixture.whenStable();
    expect(document.body.textContent).toContain('High');
    expect(document.body.textContent).toContain('Dụng cụ dùng nhiều lần');
    expect(document.body.textContent).toContain('0 English unit');
    expect(document.body.textContent).toContain('-2 English unit');
    expect(document.body.textContent).not.toContain('ReusableTool');
    host.detail.set({
      recordType: 'CropSeason',
      recordId: 'season-vi',
      title: 'English season',
      status: 'Active',
      cropSeason: {
        id: 'season-vi',
        seasonName: 'English season',
        zoneId: 'zone-vi',
        zoneName: 'English zone',
        startDate: '2026-12-22',
        endDate: null,
        status: 'Active',
        costAttributionStatus: 'UnknownConsumableCost',
      },
    });
    await fixture.whenStable();
    expect(document.body.textContent).toContain('English season');
    expect(document.body.textContent).toContain('zone-vi');
    expect(document.body.textContent).toContain('Chưa xác định đủ chi phí vật tư');
    expect(document.body.textContent).not.toContain('UnknownConsumableCost');
  });

  it('renders noSelection state when detail is null and not loading and no error', () => {
    host.visible.set(true);
    fixture.detectChanges();

    const noSel = document.querySelector('.data-no-selection');
    expect(noSel).toBeTruthy();
    expect(document.body.textContent).toContain(
      'Select a record from the indicator list to view details.',
    );
  });

  it('renders loading indicator when loading is true', () => {
    host.visible.set(true);
    host.loading.set(true);
    fixture.detectChanges();

    const text = document.body.textContent;
    expect(text).toContain('Loading details...');
  });

  it('renders 404 error state cleanly without leaking raw message', () => {
    host.visible.set(true);
    host.error.set({ kind: 'http', status: 404, errorCode: 'Dashboard.RecordNotFound' });
    fixture.detectChanges();

    const errBox = document.querySelector('.data-detail-error');
    expect(errBox).toBeTruthy();
    expect(document.body.textContent).toContain('Record not found or no longer available.');
    expect(document.body.textContent).not.toContain('Dashboard.RecordNotFound');
    expect(document.querySelector('.data-no-selection')).toBeFalsy();
  });

  it('renders generic 500 error state cleanly without leaking raw server message', () => {
    host.visible.set(true);
    host.error.set({ kind: 'http', status: 500, errorCode: 'Internal.DatabaseError' });
    fixture.detectChanges();

    const errBox = document.querySelector('.data-detail-error');
    expect(errBox).toBeTruthy();
    expect(document.body.textContent).toContain('Unable to load record details. Please try again.');
    expect(document.body.textContent).not.toContain('Internal.DatabaseError');
    expect(document.querySelector('.data-no-selection')).toBeFalsy();
  });

  it('renders CareTask detail branch with formatted number and em-dash when priority is missing', () => {
    host.detail.set({
      recordType: 'CareTask',
      recordId: 'task-1',
      status: 'Scheduled',
      title: 'Pruning Apple Trees',
      careTask: createCareTaskBranch('task-1', {
        taskName: 'Pruning Apple Trees',
        executionDate: '2026-11-08',
        priority: null,
        status: 'Scheduled',
        materialsCount: 2,
        totalLaborCost: 500000,
      }),
    });
    host.visible.set(true);
    fixture.detectChanges();

    const branch = document.querySelector('.data-detail-care-task');
    expect(branch).toBeTruthy();
    expect(document.body.textContent).toContain('Pruning Apple Trees');
    expect(document.body.textContent).toContain('500.000');
    // Priority should display em-dash '—' and NOT inferred 'Normal'
    expect(document.body.textContent).toContain('—');
    expect(document.body.textContent).not.toContain('Normal');
  });

  it('renders CareTask detail branch with explicit priority when provided', () => {
    host.detail.set({
      recordType: 'CareTask',
      recordId: 'task-1',
      status: 'Scheduled',
      title: 'Pruning Apple Trees',
      careTask: createCareTaskBranch('task-1', {
        taskName: 'Pruning Apple Trees',
        executionDate: '2026-11-08',
        priority: 'High',
        status: 'Scheduled',
        materialsCount: 2,
        totalLaborCost: 500000,
      }),
    });
    host.visible.set(true);
    fixture.detectChanges();

    expect(document.body.textContent).toContain('High');
  });

  it('renders target scope, target plants, bounded notices, work instructions, and materials table (UC-083/086 Delta 2)', () => {
    host.detail.set({
      recordType: 'CareTask',
      recordId: 'task-2',
      status: 'InProgress',
      title: 'Fertilizing Block A',
      careTask: createCareTaskBranch('task-2', {
        taskName: 'Fertilizing Block A',
        targetScope: 'Row',
        targetZoneId: 'zone-01',
        targetRowId: 'row-03',
        targetPlantId: null,
        targetPlantsCount: 120,
        targetPlantIds: ['p-1', 'p-2'],
        workInstructions: 'Apply organic compost 5kg per tree',
        materialsCount: 3,
        materials: [
          {
            id: 'm-1',
            inventoryItemId: 'inv-1',
            itemName: 'Organic Compost HQS',
            plannedQuantity: 500,
            reservedQuantity: 500,
            actualQuantityUsed: 480,
            returnedQuantity: 20,
            damagedQuantity: 0,
            lostQuantity: 0,
          },
        ],
      }),
    });
    host.visible.set(true);
    fixture.detectChanges();

    expect(document.body.textContent).toContain('Row');
    expect(document.body.textContent).toContain('zone-01');
    expect(document.body.textContent).toContain('row-03');
    expect(document.body.textContent).toContain('120');

    // Plant bounded notice
    const plantNotice = document.querySelector('.data-target-plants-bounded-notice');
    expect(plantNotice).toBeTruthy();
    expect(plantNotice?.textContent).toContain('2 / 120');

    // Rendered target plant ID tokens (at least two distinct IDs asserted in DOM per §7.12)
    const plantContainer = document.querySelector('.data-target-plant-ids');
    expect(plantContainer).toBeTruthy();
    expect(plantContainer?.textContent).toContain('p-1');
    expect(plantContainer?.textContent).toContain('p-2');

    // Work instructions
    const workInst = document.querySelector('.data-work-instructions');
    expect(workInst).toBeTruthy();
    expect(workInst?.textContent).toContain('Apply organic compost 5kg per tree');

    // Materials table and bounded notice
    const matNotice = document.querySelector('.data-materials-bounded-notice');
    expect(matNotice).toBeTruthy();
    expect(matNotice?.textContent).toContain('1 / 3');

    const matTable = document.querySelector('app-table.data-materials-table table');
    expect(matTable).toBeTruthy();
    expect(matTable?.textContent).toContain('Organic Compost HQS');
    expect(matTable?.textContent).toContain('480');
    expect(matTable?.textContent).toContain('20');
  });

  it('renders ExpectedCare detail branch with English keys', () => {
    host.detail.set({
      recordType: 'ExpectedCare',
      recordId: 'care-1',
      status: 'Due',
      title: 'Seasonal Fertilization',
      expectedCare: {
        complianceStatus: 'Planned',
        dueWindowStart: '2026-11-09',
        dueWindowEnd: '2026-11-11',
        enforcementLevel: 'Mandatory',
        occurrenceNumber: 1,
        linkedCareTaskId: null,
        linkedCareTaskStatus: null,
        id: 'care-1',
        careType: 'Fertilization',
        stageName: 'Vegetative',
        expectedDate: '2026-11-10',
        cropSeasonId: 'season-1',
      },
    });
    host.visible.set(true);
    fixture.detectChanges();

    const branch = document.querySelector('.data-detail-expected-care');
    expect(branch).toBeTruthy();
    expect(document.body.textContent).toContain('Fertilization');
    expect(document.body.textContent).toContain('Vegetative');
  });

  it('shows the complete obligation window and same-ID pending-task link without season UUID', () => {
    const taskId = '22222222-2222-4222-8222-222222222222';
    host.detail.set({
      recordType: 'ExpectedCare',
      recordId: 'care-window',
      status: 'UnknownWireStatus',
      title: 'Care',
      expectedCare: createExpectedCareBranch('care-window', {
        dueWindowStart: '2026-12-20',
        dueWindowEnd: '2026-12-22',
        occurrenceNumber: 3,
        complianceStatus: 'ExceptionApproved',
        linkedCareTaskId: taskId,
        linkedCareTaskStatus: 'PendingScheduling',
      }),
    });
    host.visible.set(true);
    fixture.detectChanges();
    const branch = document.querySelector('.data-detail-expected-care');
    expect(branch?.textContent).toContain('20/12/2026 – 22/12/2026');
    expect(branch?.textContent).toContain('3');
    expect(branch?.textContent).not.toContain('season-101');
    expect(document.body.textContent).toContain('Care exception approved, not verified');
    expect(document.body.textContent).not.toContain('UnknownWireStatus');
    expect(branch?.textContent).toContain(
      'This task has no execution date. Arrange the existing task.',
    );
    const link = branch?.querySelector<HTMLAnchorElement>('a.data-obligation-task-link');
    expect(link?.getAttribute('href')).toBe(
      ROUTE_LINKS.orchardCareTaskDetail.router.replace(':id', taskId),
    );
    expect(link?.tabIndex).toBe(0);
    expect(link?.textContent).toContain('Arrange existing care task');
    expect(
      [...(branch?.querySelectorAll<HTMLElement>('a, button, [tabindex]') ?? [])].filter(
        (el) => el.tabIndex >= 0,
      ),
    ).toHaveLength(1);
  });

  it('renders Finding detail branch with English labels', () => {
    host.detail.set({
      recordType: 'Finding',
      recordId: 'finding-1',
      status: 'Open',
      title: 'Stem Borer Observation',
      finding: {
        id: 'finding-1',
        affectedScope: 'Row 3',
        description: 'Stem borer larvae detected on bark',
        observationDate: '2026-11-08',
        status: 'Open',
        notes: 'Apply biological control',
      },
    });
    host.visible.set(true);
    fixture.detectChanges();

    const branch = document.querySelector('.data-detail-finding');
    expect(branch).toBeTruthy();
    expect(document.body.textContent).toContain('Stem borer larvae detected on bark');
  });

  it('renders InventoryItem detail branch with formatted number and unit', () => {
    host.detail.set({
      recordType: 'InventoryItem',
      recordId: 'inv-1',
      status: 'InStock',
      title: 'NPK Fertilizer 20-20-15',
      inventoryItem: {
        id: 'inv-1',
        itemName: 'NPK Fertilizer 20-20-15',
        itemType: 'Consumable',
        unitName: 'kg',
        onHandQuantity: 1000,
        availableQuantity: 800,
        reservedQuantity: 200,
      },
    });
    host.visible.set(true);
    fixture.detectChanges();

    const branch = document.querySelector('.data-detail-inventory-item');
    expect(branch).toBeTruthy();
    expect(document.body.textContent).toContain('NPK Fertilizer 20-20-15');
    expect(document.body.textContent).toContain('1.000 kg');
  });

  it('renders CropSeason detail branch with cost attribution tag', () => {
    host.detail.set({
      recordType: 'CropSeason',
      recordId: 'season-1',
      status: 'Active',
      title: 'Durian Season 2026',
      cropSeason: {
        id: 'season-1',
        seasonName: 'Durian Season 2026',
        zoneId: 'zone-1',
        zoneName: 'Zone Alpha',
        startDate: '2026-05-01',
        endDate: '2026-11-30',
        status: 'Active',
        costAttributionStatus: 'Attributed',
      },
    });
    host.visible.set(true);
    fixture.detectChanges();

    const branch = document.querySelector('.data-detail-crop-season');
    expect(branch).toBeTruthy();
    expect(branch?.querySelector('.data-production-summary-link')?.getAttribute('href')).toBe(
      '/monitoring/production-summary?cropSeasonId=season-1',
    );
    expect(document.body.textContent).toContain('Durian Season 2026');
    expect(document.body.textContent).toContain('Season costs attributed');
  });

  it('does NOT emit drawerClose on initial false / never-opened state', () => {
    expect(host.closeEmitted).toBe(false);
  });

  it('formats numbers reactively across locales in record detail', () => {
    const langService = TestBed.inject(LanguageService);
    langService.currentLang.set('vi');

    host.detail.set({
      recordType: 'CropSeason',
      recordId: 'season-1',
      status: 'Active',
      title: 'Durian Season 2026',
      cropSeason: {
        id: 'season-1',
        seasonName: 'Durian Season 2026',
        zoneId: 'zone-1',
        zoneName: 'Zone Alpha',
        startDate: '2026-05-01',
        endDate: '2026-11-30',
        status: 'Active',
        costAttributionStatus: 'Attributed',
      },
    });
    host.visible.set(true);
    fixture.detectChanges();

    const drawerDebug = fixture.debugElement.query(By.directive(OwnerRecordDetailDrawer));
    expect(drawerDebug?.componentInstance instanceof OwnerRecordDetailDrawer).toBe(true);
    if (!(drawerDebug?.componentInstance instanceof OwnerRecordDetailDrawer)) {
      return;
    }
    const drawer = drawerDebug.componentInstance;

    expect(drawer.formatNumber(100000000)).toBe('100.000.000');
    expect(drawer.formatNumber(0)).toBe('0');
    expect(drawer.formatNumber(-500000)).toBe('-500.000');

    // Reactively change to 'en'
    langService.currentLang.set('en');
    fixture.detectChanges();

    expect(drawer.formatNumber(100000000)).toBe('100,000,000');
    expect(drawer.formatNumber(0)).toBe('0');
    expect(drawer.formatNumber(-500000)).toBe('-500,000');
  });

  it('M6: captures exact 2 owned references on onDrawerShow and restores focus after detachment', async () => {
    const trigger = fixture.nativeElement.querySelector('#test-trigger-button');
    if (trigger instanceof HTMLElement) {
      trigger.focus();
    }
    expect(document.activeElement).toBe(trigger);

    host.visible.set(true);
    fixture.detectChanges();

    const drawerDebug = fixture.debugElement.query(By.directive(OwnerRecordDetailDrawer));
    expect(drawerDebug?.componentInstance instanceof OwnerRecordDetailDrawer).toBe(true);
    if (!(drawerDebug?.componentInstance instanceof OwnerRecordDetailDrawer)) {
      return;
    }
    const drawer = drawerDebug.componentInstance;

    // Call onDrawerShow to capture the exact 2 references
    drawer.onDrawerShow();
    expect(drawer.hasValidOwnedRefs).toBe(true);

    // Shift active element away from trigger while drawer is open
    const activeTarget = document.createElement('button');
    document.body.appendChild(activeTarget);
    activeTarget.focus();
    expect(document.activeElement).toBe(activeTarget);

    // Trigger close
    drawer.beginClose();
    expect(host.closeEmitted).toBe(true);

    // Detach both owned references from the DOM
    drawer.cachedContainerRef?.remove();
    drawer.cachedMaskRef?.remove();

    // Wait for microtask / mutation observer dispatch
    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(document.activeElement).toBe(trigger);
    activeTarget.remove();
  });

  it('M6: does not restore focus prematurely when only container is detached, restores once mask also detaches', async () => {
    const trigger = fixture.nativeElement.querySelector('#test-trigger-button');
    if (trigger instanceof HTMLElement) {
      trigger.focus();
    }
    expect(document.activeElement).toBe(trigger);

    host.visible.set(true);
    fixture.detectChanges();

    const drawerDebug = fixture.debugElement.query(By.directive(OwnerRecordDetailDrawer));
    expect(drawerDebug?.componentInstance instanceof OwnerRecordDetailDrawer).toBe(true);
    if (!(drawerDebug?.componentInstance instanceof OwnerRecordDetailDrawer)) {
      return;
    }
    const drawer = drawerDebug.componentInstance;

    drawer.onDrawerShow();
    expect(drawer.hasValidOwnedRefs).toBe(true);

    // Shift active element away from trigger while drawer is open
    const activeTarget = document.createElement('button');
    document.body.appendChild(activeTarget);
    activeTarget.focus();
    expect(document.activeElement).toBe(activeTarget);

    drawer.beginClose();
    expect(host.closeEmitted).toBe(true);

    // Step 1: Detach ONLY the container. Mask is STILL connected in the DOM.
    drawer.cachedContainerRef?.remove();

    await new Promise((resolve) => setTimeout(resolve, 10));

    // Focus MUST NOT be restored yet because mask is still connected
    expect(document.activeElement).not.toBe(trigger);

    // Step 2: Now detach the mask. Both are now detached.
    drawer.cachedMaskRef?.remove();

    await new Promise((resolve) => setTimeout(resolve, 50));

    // NOW focus MUST be restored to trigger
    expect(document.activeElement).toBe(trigger);
    activeTarget.remove();
  });

  it('M6: does not restore focus prematurely when only mask is detached, restores once container also detaches', async () => {
    const trigger = fixture.nativeElement.querySelector('#test-trigger-button');
    if (trigger instanceof HTMLElement) {
      trigger.focus();
    }
    expect(document.activeElement).toBe(trigger);

    host.visible.set(true);
    fixture.detectChanges();

    const drawerDebug = fixture.debugElement.query(By.directive(OwnerRecordDetailDrawer));
    expect(drawerDebug?.componentInstance instanceof OwnerRecordDetailDrawer).toBe(true);
    if (!(drawerDebug?.componentInstance instanceof OwnerRecordDetailDrawer)) {
      return;
    }
    const drawer = drawerDebug.componentInstance;

    drawer.onDrawerShow();
    expect(drawer.hasValidOwnedRefs).toBe(true);

    // Shift active element away from trigger while drawer is open
    const activeTarget = document.createElement('button');
    document.body.appendChild(activeTarget);
    activeTarget.focus();
    expect(document.activeElement).toBe(activeTarget);

    drawer.beginClose(false);

    // Step 1: Detach ONLY the mask. Move container to body first so it remains connected.
    if (drawer.cachedContainerRef) {
      document.body.appendChild(drawer.cachedContainerRef);
    }

    drawer.cachedMaskRef?.remove();

    await new Promise((resolve) => setTimeout(resolve, 10));

    // Focus MUST NOT be restored yet because container is still connected
    expect(document.activeElement).not.toBe(trigger);

    // Step 2: Now detach the container. Both are now detached.
    drawer.cachedContainerRef?.remove();

    await new Promise((resolve) => setTimeout(resolve, 50));

    // NOW focus MUST be restored to trigger
    expect(document.activeElement).toBe(trigger);
    activeTarget.remove();
  });

  it('M6: does not restore focus if drawer is reopened before detachment finishes', async () => {
    const trigger = fixture.nativeElement.querySelector('#test-trigger-button');
    if (trigger instanceof HTMLElement) {
      trigger.focus();
    }
    expect(document.activeElement).toBe(trigger);

    host.visible.set(true);
    fixture.detectChanges();

    const drawerDebug = fixture.debugElement.query(By.directive(OwnerRecordDetailDrawer));
    expect(drawerDebug?.componentInstance instanceof OwnerRecordDetailDrawer).toBe(true);
    if (!(drawerDebug?.componentInstance instanceof OwnerRecordDetailDrawer)) {
      return;
    }
    const drawer = drawerDebug.componentInstance;

    drawer.onDrawerShow();
    expect(drawer.hasValidOwnedRefs).toBe(true);

    const oldContainer = drawer.cachedContainerRef;
    const oldMask = drawer.cachedMaskRef;

    // Shift active element away from trigger while drawer is open
    const activeTarget = document.createElement('button');
    document.body.appendChild(activeTarget);
    activeTarget.focus();
    expect(document.activeElement).toBe(activeTarget);

    drawer.beginClose();
    fixture.detectChanges();

    // Reopen drawer before detachment completes
    host.visible.set(true);
    fixture.detectChanges();

    // Detach old nodes
    oldContainer?.remove();
    oldMask?.remove();

    await new Promise((resolve) => setTimeout(resolve, 50));

    // Focus must NOT restore to trigger because drawer is currently visible
    expect(document.activeElement).not.toBe(trigger);
    activeTarget.remove();
  });

  it('M6: does not restore focus if drawer is destroyed before detachment finishes', async () => {
    const trigger = fixture.nativeElement.querySelector('#test-trigger-button');
    if (trigger instanceof HTMLElement) {
      trigger.focus();
    }
    expect(document.activeElement).toBe(trigger);

    host.visible.set(true);
    fixture.detectChanges();

    const drawerDebug = fixture.debugElement.query(By.directive(OwnerRecordDetailDrawer));
    expect(drawerDebug?.componentInstance instanceof OwnerRecordDetailDrawer).toBe(true);
    if (!(drawerDebug?.componentInstance instanceof OwnerRecordDetailDrawer)) {
      return;
    }
    const drawer = drawerDebug.componentInstance;

    drawer.onDrawerShow();

    // Shift active element away from trigger while drawer is open
    const activeTarget = document.createElement('button');
    document.body.appendChild(activeTarget);
    activeTarget.focus();
    expect(document.activeElement).toBe(activeTarget);

    drawer.beginClose();

    const oldContainer = drawer.cachedContainerRef;
    const oldMask = drawer.cachedMaskRef;

    // Destroy fixture
    fixture.destroy();

    // Now detach nodes
    oldContainer?.remove();
    oldMask?.remove();

    await new Promise((resolve) => setTimeout(resolve, 50));

    // Focus must NOT be restored to trigger
    expect(document.activeElement).not.toBe(trigger);
    activeTarget.remove();
  });

  it('M6: safely aborts focus restore without throwing when capture was missing', async () => {
    const trigger = fixture.nativeElement.querySelector('#test-trigger-button');
    if (trigger instanceof HTMLElement) {
      trigger.focus();
    }

    host.visible.set(true);
    fixture.detectChanges();

    const drawerDebug = fixture.debugElement.query(By.directive(OwnerRecordDetailDrawer));
    expect(drawerDebug?.componentInstance instanceof OwnerRecordDetailDrawer).toBe(true);
    if (!(drawerDebug?.componentInstance instanceof OwnerRecordDetailDrawer)) {
      return;
    }
    const drawer = drawerDebug.componentInstance;

    // Simulate missing capture by removing the container from DOM before onDrawerShow
    const container = document.body.querySelector(`.${drawer.containerClass}`);
    container?.remove();

    drawer.onDrawerShow();
    expect(drawer.hasValidOwnedRefs).toBe(false);

    // Shift active element away from trigger
    const activeTarget = document.createElement('button');
    document.body.appendChild(activeTarget);
    activeTarget.focus();
    expect(document.activeElement).toBe(activeTarget);

    drawer.beginClose();
    await new Promise((resolve) => setTimeout(resolve, 50));

    // Safely aborts, no error thrown
    expect(document.activeElement).not.toBe(trigger);
    activeTarget.remove();
  });

  it('M6: falls back to dashboard container if trigger is disconnected', async () => {
    const fallback = fixture.nativeElement.querySelector('#owner-dashboard-container');
    const dynamicTrigger = document.createElement('button');
    document.body.appendChild(dynamicTrigger);
    dynamicTrigger.focus();
    expect(document.activeElement).toBe(dynamicTrigger);

    host.visible.set(true);
    fixture.detectChanges();

    const drawerDebug = fixture.debugElement.query(By.directive(OwnerRecordDetailDrawer));
    expect(drawerDebug?.componentInstance instanceof OwnerRecordDetailDrawer).toBe(true);
    if (!(drawerDebug?.componentInstance instanceof OwnerRecordDetailDrawer)) {
      return;
    }
    const drawer = drawerDebug.componentInstance;

    drawer.onDrawerShow();
    expect(drawer.hasValidOwnedRefs).toBe(true);

    // Disconnect the trigger before close
    dynamicTrigger.remove();

    drawer.beginClose();

    // Detach both real PrimeNG owned nodes
    drawer.cachedContainerRef?.remove();
    drawer.cachedMaskRef?.remove();

    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(document.activeElement).toBe(fallback);
  });

  it('M6: fails closed when owned references are ambiguous (multiple masks)', () => {
    const trigger = fixture.nativeElement.querySelector('#test-trigger-button');
    if (trigger instanceof HTMLElement) {
      trigger.focus();
    }

    host.visible.set(true);
    fixture.detectChanges();

    const drawerDebug = fixture.debugElement.query(By.directive(OwnerRecordDetailDrawer));
    expect(drawerDebug?.componentInstance instanceof OwnerRecordDetailDrawer).toBe(true);
    if (!(drawerDebug?.componentInstance instanceof OwnerRecordDetailDrawer)) {
      return;
    }
    const drawer = drawerDebug.componentInstance;

    // Add an extra duplicate mask with the same instanceId to simulate ambiguity
    const duplicateMask = document.createElement('div');
    duplicateMask.style.setProperty('--app-owner-detail-mask-id', drawer.instanceId);
    document.body.appendChild(duplicateMask);

    drawer.onDrawerShow();
    expect(drawer.hasValidOwnedRefs).toBe(false);

    drawer.beginClose();
    expect(host.closeEmitted).toBe(true);

    duplicateMask.remove();
  });

  it('M6: handles programmatic visible false input change via effect', () => {
    const trigger = fixture.nativeElement.querySelector('#test-trigger-button');
    if (trigger instanceof HTMLElement) {
      trigger.focus();
    }

    host.visible.set(true);
    fixture.detectChanges();

    // Close programmatically by updating input
    host.visible.set(false);
    fixture.detectChanges();

    // Note: drawerClose is NOT re-emitted on programmatic false since parent initiated the close
    expect(host.closeEmitted).toBe(false);
  });

  it('renders distinct target plant IDs into the DOM directly from payload (Delta 2 / §7.12)', () => {
    host.detail.set({
      recordType: 'CareTask',
      recordId: 'task-3',
      status: 'InProgress',
      title: 'Targeted Tree Inspection',
      careTask: createCareTaskBranch('task-3', {
        taskName: 'Targeted Tree Inspection',
        targetPlantsCount: 2,
        targetPlantIds: ['plant-x-101', 'plant-y-102'],
      }),
    });
    host.visible.set(true);
    fixture.detectChanges();

    const plantContainer = document.querySelector('.data-target-plant-ids');
    expect(plantContainer).toBeTruthy();
    expect(plantContainer?.textContent).toContain('plant-x-101');
    expect(plantContainer?.textContent).toContain('plant-y-102');
  });

  it('renders responsive header container with shrink-0 and wrap classes', () => {
    host.detail.set({
      recordType: 'CareTask',
      recordId: 'task-hdr',
      status: 'Scheduled',
      title: 'Header Test Task',
      careTask: createCareTaskBranch('task-hdr', {
        taskName: 'Header Test Task',
      }),
    });
    host.visible.set(true);
    fixture.detectChanges();

    const headerTitle = document.body.querySelector('h3');
    expect(headerTitle).toBeTruthy();
    expect(headerTitle?.classList.contains('shrink-0')).toBe(true);

    const headerContainer = headerTitle?.parentElement;
    expect(headerContainer).toBeTruthy();
    expect(headerContainer?.classList.contains('flex-wrap')).toBe(true);
    expect(headerContainer?.classList.contains('min-w-0')).toBe(true);
    expect(headerContainer?.classList.contains('pr-6')).toBe(true);
  });

  it('translates record type and contextual status with a safe Vietnamese fallback for unknown values', () => {
    const translateService = TestBed.inject(TranslateService);
    const langService = TestBed.inject(LanguageService);

    const actualViCatalog = loadActualViCatalog();
    translateService.setTranslation('vi', actualViCatalog);
    translateService.use('vi');
    langService.currentLang.set('vi');

    // 1. CareTask with Scheduled status
    host.detail.set({
      recordType: 'CareTask',
      recordId: 'task-vi-1',
      status: 'Scheduled',
      title: 'Tỉa cành',
      careTask: createCareTaskBranch('task-vi-1', {
        taskName: 'Tỉa cành',
      }),
    });
    host.visible.set(true);
    fixture.detectChanges();

    expect(document.body.textContent).toContain('Chi tiết bản ghi');
    expect(document.body.textContent).toContain('Công việc chăm sóc');
    expect(document.body.textContent).toContain('Đã lên lịch');

    // 2. CareTask with InProgress status (mapped to 'In Progress' translation key)
    host.detail.set({
      recordType: 'CareTask',
      recordId: 'task-vi-2',
      status: 'InProgress',
      title: 'Bón phân',
      careTask: createCareTaskBranch('task-vi-2', {
        taskName: 'Bón phân',
      }),
    });
    fixture.detectChanges();

    expect(document.body.textContent).toContain('Đang thực hiện');

    // 3. CareTask with fixture alias 'In Progress' (unmapped wire status) -> preserves raw fallback
    host.detail.set({
      recordType: 'CareTask',
      recordId: 'task-vi-alias',
      status: 'In Progress',
      title: 'Tưới nước',
      careTask: createCareTaskBranch('task-vi-alias', {
        taskName: 'Tưới nước',
      }),
    });
    fixture.detectChanges();

    expect(document.body.textContent).toContain('Chưa xác định');
    expect(document.body.textContent).not.toContain('In Progress');

    // 4. Finding with unmapped status 'Open' -> preserves 'Open' as raw fallback
    host.detail.set({
      recordType: 'Finding',
      recordId: 'finding-vi-1',
      status: 'Open',
      title: 'Ghi nhận sâu bệnh',
      finding: {
        id: 'finding-vi-1',
        affectedScope: 'Khu A',
        description: 'Sâu đục thân',
        observationDate: '2026-11-08',
        status: 'Open',
        notes: null,
      },
    });
    fixture.detectChanges();

    expect(document.body.textContent).toContain('Ghi nhận');
    expect(document.body.textContent).toContain('Chưa xác định');
    expect(document.body.textContent).not.toContain('Open');

    // 5. Finding with unmapped status 'Pending' (which exists in vi.json as 'Chờ nghiệm thu')
    // MUST NOT translate to 'Chờ nghiệm thu'
    host.detail.set({
      recordType: 'Finding',
      recordId: 'finding-vi-2',
      status: 'Pending',
      title: 'Ghi nhận đất',
      finding: {
        id: 'finding-vi-2',
        affectedScope: 'Khu B',
        description: 'Độ ẩm thấp',
        observationDate: '2026-11-09',
        status: 'Pending',
        notes: null,
      },
    });
    fixture.detectChanges();

    expect(document.body.textContent).toContain('Chưa xác định');
    expect(document.body.textContent).not.toContain('Pending');
    expect(document.body.textContent).not.toContain('Chờ nghiệm thu');

    // 6. Finding with unmapped status 'Active' (exists in vi.json as 'Đang theo dõi')
    // MUST NOT translate to 'Đang theo dõi'
    host.detail.set({
      recordType: 'Finding',
      recordId: 'finding-vi-3',
      status: 'Active',
      title: 'Ghi nhận lá',
      finding: {
        id: 'finding-vi-3',
        affectedScope: 'Khu C',
        description: 'Vàng lá',
        observationDate: '2026-11-10',
        status: 'Active',
        notes: null,
      },
    });
    fixture.detectChanges();

    expect(document.body.textContent).toContain('Chưa xác định');
    expect(document.body.textContent).not.toContain('Active');
    expect(document.body.textContent).not.toContain('Đang theo dõi');

    // 7. Switch to en and verify English labels and no Vietnamese
    translateService.setTranslation('en', {});
    translateService.use('en');
    langService.currentLang.set('en');

    host.detail.set({
      recordType: 'CareTask',
      recordId: 'task-en-1',
      status: 'Scheduled',
      title: 'Pruning',
      careTask: createCareTaskBranch('task-en-1', {
        taskName: 'Pruning',
      }),
    });
    fixture.detectChanges();

    expect(document.body.textContent).toContain('Record Detail');
    expect(document.body.textContent).toContain('Care Task');
    expect(document.body.textContent).toContain('Scheduled');
    expect(document.body.textContent).not.toContain('Chi tiết bản ghi');
    expect(document.body.textContent).not.toContain('Công việc chăm sóc');
    expect(document.body.textContent).not.toContain('Đã lên lịch');
  });
});
