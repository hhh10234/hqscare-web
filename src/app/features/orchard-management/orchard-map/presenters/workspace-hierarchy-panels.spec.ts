import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, signal, viewChild } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideMissingTranslationHandler, provideTranslateService } from '@ngx-translate/core';
import { ZoneResponse as ZoneDto } from '@api/models/zone-response';
import { AppMissingTranslationHandler } from '@core/i18n/app-missing-translation.handler';
import { BoundaryZoneListItem, ZoneRowListItem } from '../workspace-hierarchy.model';
import { BoundaryPanelPresenter } from './boundary-panel.presenter';
import { ZonePanelPresenter } from './zone-panel.presenter';

@Component({
  standalone: true,
  imports: [NgTemplateOutlet, BoundaryPanelPresenter],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-boundary-panel
      #panel
      [isConfigured]="isConfigured()"
      [isEditing]="isEditing()"
      [hasNoZones]="hasNoZones()"
      [zoneItems]="zoneItems()"
      [hasActivePlants]="hasActivePlants()"
      [isBulkDeletingZones]="isBulkDeletingZones()"
      (selectZone)="selectedZoneEvents.push($event)"
      (deleteAllZones)="deleteAllZonesEmitted = true"
    />
    <ng-container *ngTemplateOutlet="panel.actionsTemplate()" />
  `,
})
class BoundaryHierarchyTestHostComponent {
  public readonly isConfigured = signal(true);
  public readonly isEditing = signal(false);
  public readonly hasNoZones = signal<boolean>(false);
  public readonly zoneItems = signal<readonly BoundaryZoneListItem[]>([]);
  public readonly hasActivePlants = signal<boolean>(false);
  public readonly isBulkDeletingZones = signal<boolean>(false);

  public readonly selectedZoneEvents: string[] = [];
  public deleteAllZonesEmitted = false;
  public readonly panel = viewChild.required(BoundaryPanelPresenter);
}

@Component({
  standalone: true,
  imports: [NgTemplateOutlet, ZonePanelPresenter],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-zone-panel
      #panel
      [allZones]="allZones"
      [selectedZone]="selectedZone()"
      [isEditing]="isEditing()"
      [isCreateMode]="isCreateMode()"
      [zoneRows]="zoneRows()"
      [hasActivePlantsInZone]="hasActivePlantsInZone()"
      [isBulkDeletingRows]="isBulkDeletingRows()"
      (selectRow)="selectedRowEvents.push($event)"
      (deleteAllRows)="deleteAllRowsEmitted = true"
    />
    <ng-container *ngTemplateOutlet="panel.actionsTemplate()" />
  `,
})
class ZoneHierarchyTestHostComponent {
  public readonly isEditing = signal(false);
  public readonly isCreateMode = signal(false);
  public readonly allZones: ZoneDto[] = [{ id: 'zone-1', zoneName: 'Trồng cam', rowVersion: 'rv' }];
  public readonly selectedZone = signal<ZoneDto | null>(this.allZones[0]);
  public readonly zoneRows = signal<readonly ZoneRowListItem[]>([]);
  public readonly hasActivePlantsInZone = signal<boolean>(false);
  public readonly isBulkDeletingRows = signal<boolean>(false);

  public readonly selectedRowEvents: string[] = [];
  public deleteAllRowsEmitted = false;
  public readonly panel = viewChild.required(ZonePanelPresenter);
}

describe('Spatial Hierarchy Child Lists (Boundary -> Zone -> Row)', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [BoundaryHierarchyTestHostComponent, ZoneHierarchyTestHostComponent],
      providers: [
        provideTranslateService({
          missingTranslationHandler: provideMissingTranslationHandler(AppMissingTranslationHandler),
        }),
      ],
    }).compileComponents();
  });

  it('shows a plus for the first boundary save and a check for an existing boundary', async () => {
    const fixture = TestBed.createComponent(BoundaryHierarchyTestHostComponent);
    fixture.componentInstance.isEditing.set(true);
    fixture.componentInstance.isConfigured.set(false);
    await fixture.whenStable();

    const root: HTMLElement = fixture.nativeElement;
    const save = root.querySelector<HTMLButtonElement>('[data-testid="boundary-save-btn"]');
    expect(save?.disabled).toBe(true);
    expect(save?.querySelectorAll('.pi')).toHaveLength(1);
    expect(save?.querySelector('.pi-plus')?.getAttribute('aria-hidden')).toBe('true');

    fixture.componentInstance.isConfigured.set(true);
    await fixture.whenStable();

    expect(save?.querySelectorAll('.pi')).toHaveLength(1);
    expect(save?.querySelector('.pi-check')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('shows a plus only while saving a new zone', async () => {
    const fixture = TestBed.createComponent(ZoneHierarchyTestHostComponent);
    fixture.componentInstance.isEditing.set(true);
    fixture.componentInstance.isCreateMode.set(true);
    await fixture.whenStable();

    const root: HTMLElement = fixture.nativeElement;
    const save = root.querySelector<HTMLButtonElement>('[data-testid="zone-save-btn"]');
    expect(save?.disabled).toBe(true);
    expect(save?.querySelectorAll('.pi')).toHaveLength(1);
    expect(save?.querySelector('.pi-plus')?.getAttribute('aria-hidden')).toBe('true');

    fixture.componentInstance.isCreateMode.set(false);
    await fixture.whenStable();

    expect(save?.querySelectorAll('.pi')).toHaveLength(1);
    expect(save?.querySelector('.pi-check')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('renders zone drill-down list in BoundaryPanelPresenter, emits selectZone, and guards Delete All Zones against active plants', () => {
    const fixture: ComponentFixture<BoundaryHierarchyTestHostComponent> = TestBed.createComponent(
      BoundaryHierarchyTestHostComponent,
    );
    const host = fixture.componentInstance;

    host.zoneItems.set([
      { id: 'z1', zoneName: 'Trồng cam', rowCount: 3, plantedCount: 1 },
      { id: 'z2', zoneName: 'Trồng bưởi', rowCount: 2, plantedCount: 0 },
    ]);
    host.hasActivePlants.set(true);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.text-base.font-semibold')).toBeNull();
    const listItems = fixture.nativeElement.querySelectorAll(
      '[data-testid="boundary-zones-list"] > li',
    );
    expect(listItems.length).toBe(2);

    const deleteAllBtn: Element | null = fixture.nativeElement.querySelector(
      '[data-testid="boundary-delete-all-zones-btn"]',
    );
    expect(deleteAllBtn instanceof HTMLButtonElement).toBe(true);
    if (deleteAllBtn instanceof HTMLButtonElement) {
      expect(deleteAllBtn.disabled).toBe(true);
      deleteAllBtn.click();
    }
    expect(host.deleteAllZonesEmitted).toBe(false);

    const firstZoneBtn: Element | null = fixture.nativeElement.querySelector(
      '[data-testid="boundary-zone-item-z1"]',
    );
    expect(firstZoneBtn instanceof HTMLButtonElement).toBe(true);
    if (firstZoneBtn instanceof HTMLButtonElement) {
      firstZoneBtn.click();
    }
    expect(host.selectedZoneEvents).toEqual(['z1']);

    host.hasActivePlants.set(false);
    fixture.detectChanges();
    if (deleteAllBtn instanceof HTMLButtonElement) {
      expect(deleteAllBtn.disabled).toBe(false);
      deleteAllBtn.click();
    }
    expect(host.deleteAllZonesEmitted).toBe(true);
  });

  it('renders planting row drill-down list in ZonePanelPresenter, emits selectRow, and guards Delete All Rows against active plants', () => {
    const fixture: ComponentFixture<ZoneHierarchyTestHostComponent> = TestBed.createComponent(
      ZoneHierarchyTestHostComponent,
    );
    const host = fixture.componentInstance;

    host.zoneRows.set([
      { id: 'r1', rowName: 'Hàng 1', positionCount: 8, plantedCount: 2 },
      { id: 'r2', rowName: 'Hàng 2', positionCount: 5, plantedCount: 0 },
    ]);
    host.hasActivePlantsInZone.set(true);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.text-base.font-semibold')).toBeNull();
    const listItems = fixture.nativeElement.querySelectorAll('[data-testid="zone-rows-list"] > li');
    expect(listItems.length).toBe(2);

    const deleteAllBtn: Element | null = fixture.nativeElement.querySelector(
      '[data-testid="zone-delete-all-rows-btn"]',
    );
    expect(deleteAllBtn instanceof HTMLButtonElement).toBe(true);
    if (deleteAllBtn instanceof HTMLButtonElement) {
      expect(deleteAllBtn.disabled).toBe(true);
      deleteAllBtn.click();
    }
    expect(host.deleteAllRowsEmitted).toBe(false);

    const firstRowBtn: Element | null = fixture.nativeElement.querySelector(
      '[data-testid="zone-row-item-r2"]',
    );
    expect(firstRowBtn instanceof HTMLButtonElement).toBe(true);
    if (firstRowBtn instanceof HTMLButtonElement) {
      firstRowBtn.click();
    }
    expect(host.selectedRowEvents).toEqual(['r2']);

    host.hasActivePlantsInZone.set(false);
    fixture.detectChanges();
    if (deleteAllBtn instanceof HTMLButtonElement) {
      expect(deleteAllBtn.disabled).toBe(false);
      deleteAllBtn.click();
    }
    expect(host.deleteAllRowsEmitted).toBe(true);
  });
});
