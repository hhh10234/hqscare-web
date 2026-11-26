import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import {
  MissingTranslationHandler,
  MissingTranslationHandlerParams,
  provideTranslateService,
} from '@ngx-translate/core';
import { describe, expect, it } from 'vitest';
import {
  OwnerDetailError,
  ValidatedRecordDetail,
} from '@app/features/monitoring/models/owner-indicator.model';
import { createCareTaskBranch } from '@app/features/monitoring/utils/testing/notification-safe-fixtures.test-support';
import { LanguageService } from '@core/i18n/language.service';
import { OwnerRecordDetailDrawer } from './owner-record-detail-drawer';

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
        targetScope: 'SpecificRow',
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

    expect(document.body.textContent).toContain('SpecificRow');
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

    const matTable = document.querySelector('.data-materials-table');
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
    expect(document.body.textContent).toContain('Durian Season 2026');
    expect(document.body.textContent).toContain('Attributed');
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
});
