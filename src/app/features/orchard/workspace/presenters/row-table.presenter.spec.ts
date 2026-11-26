import { ComponentFixture, TestBed } from '@angular/core/testing';
import { describe, it, expect, beforeEach } from 'vitest';
import { provideTranslateService } from '@ngx-translate/core';
import { RowTablePresenter } from './row-table.presenter';
import { PlantingRowDto } from '@api/models/planting-row-dto';
import { ZoneDto } from '@api/models/zone-dto';

describe('RowTablePresenter', () => {
  let component: RowTablePresenter;
  let fixture: ComponentFixture<RowTablePresenter>;

  const mockZones: ZoneDto[] = [
    { id: 'zone-1', orchardId: 'orchard-1', zoneCode: 'Z-01', zoneName: 'Zone Alpha' },
    { id: 'zone-2', orchardId: 'orchard-1', zoneCode: 'Z-02', zoneName: 'Zone Beta' },
  ];

  const mockRows: PlantingRowDto[] = [
    {
      id: 'row-1',
      zoneId: 'zone-1',
      rowCode: 'ROW-01',
      rowName: 'Line 1',
      rowLineGeometry: {
        type: 'LineString',
        coordinates: [
          [106.0, 10.0],
          [106.1, 10.1],
        ],
      },
    },
    {
      id: 'row-2',
      zoneId: 'zone-1',
      rowCode: 'ROW-02',
      rowName: 'Line 2',
      rowLineGeometry: {
        type: 'LineString',
        coordinates: [
          [106.0, 10.2],
          [106.1, 10.3],
        ],
      },
    },
  ];

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [RowTablePresenter],
      providers: [provideTranslateService()],
    }).compileComponents();

    fixture = TestBed.createComponent(RowTablePresenter);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create the presenter', () => {
    expect(component).toBeTruthy();
  });

  it('should emit selectZone when zone dropdown value changes', () => {
    let selectedZoneId = '';
    component.selectZone.subscribe((id) => {
      selectedZoneId = id;
    });

    fixture.componentRef.setInput('allZones', mockZones);
    fixture.componentRef.setInput('isAllZonesComplete', true);
    fixture.detectChanges();

    component.onZoneChange('zone-2');
    expect(selectedZoneId).toBe('zone-2');
  });

  it('should emit selectRow when row is clicked', () => {
    let clickedRow: PlantingRowDto | null = null;
    component.selectRow.subscribe((row) => {
      clickedRow = row;
    });

    fixture.componentRef.setInput('rows', mockRows);
    fixture.detectChanges();

    component.onRowSelect(mockRows[0]);
    expect(clickedRow).toEqual(mockRows[0]);
  });

  it('should emit startCreate when Create Row button is clicked', () => {
    let createCalled = false;
    component.startCreate.subscribe(() => {
      createCalled = true;
    });

    fixture.componentRef.setInput('selectedZoneId', 'zone-1');
    fixture.componentRef.setInput('isAllZonesComplete', true);
    fixture.componentRef.setInput('disabled', false);
    fixture.detectChanges();

    const createBtn = fixture.nativeElement.querySelector(
      '[data-testid="row-table-start-create-btn"]',
    );
    expect(createBtn).toBeTruthy();

    component.onStartCreate();
    expect(createCalled).toBe(true);
  });

  it('should emit startEdit and deleteRow from row actions', () => {
    let editRow: PlantingRowDto | null = null;
    let deleteRow: PlantingRowDto | null = null;

    component.startEdit.subscribe((row) => {
      editRow = row;
    });
    component.deleteRow.subscribe((row) => {
      deleteRow = row;
    });

    fixture.componentRef.setInput('rows', mockRows);
    fixture.componentRef.setInput('disabled', false);
    fixture.detectChanges();

    component.onStartEdit(mockRows[1]);
    expect(editRow).toEqual(mockRows[1]);

    component.onDeleteRow(mockRows[1]);
    expect(deleteRow).toEqual(mockRows[1]);
  });

  it('should emit pageChange when onPage is called', () => {
    let pageEvent: { pageIndex: number; pageSize: number } | null = null;
    component.pageChange.subscribe((event) => {
      pageEvent = event;
    });

    component.onPage({ first: 40, rows: 20 });
    expect(pageEvent).toEqual({ pageIndex: 2, pageSize: 20 });
  });

  it('should show retry button and emit retryLoadZones when isAllZonesComplete is false', () => {
    let retryCalled = false;
    component.retryLoadZones.subscribe(() => {
      retryCalled = true;
    });

    fixture.componentRef.setInput('isAllZonesComplete', false);
    fixture.detectChanges();

    const retryBtn = fixture.nativeElement.querySelector(
      '[data-testid="row-table-retry-zones-btn"]',
    );
    expect(retryBtn).toBeTruthy();

    component.onRetryLoadZones();
    expect(retryCalled).toBe(true);
  });

  it('should calculate polyline length correctly via getRowLengthMeters', () => {
    const length = component.getRowLengthMeters(mockRows[0]);
    expect(length).toBeGreaterThan(0);
  });

  it('should render rowsError and emit retryLoadRows on retry button click', () => {
    let retryCalled = false;
    component.retryLoadRows.subscribe(() => {
      retryCalled = true;
    });

    fixture.componentRef.setInput('rowsError', 'Failed to fetch rows');
    fixture.detectChanges();

    const errorContainer = fixture.nativeElement.querySelector(
      '[data-testid="row-table-rows-error"]',
    );
    expect(errorContainer).toBeTruthy();

    const retryBtn = fixture.nativeElement.querySelector(
      '[data-testid="row-table-retry-rows-btn"]',
    );
    expect(retryBtn).toBeTruthy();

    retryBtn.click();
    expect(retryCalled).toBe(true);
  });

  it('should render detailError and emit retryLoadDetail on retry button click', () => {
    let retryCalled = false;
    component.retryLoadDetail.subscribe(() => {
      retryCalled = true;
    });

    fixture.componentRef.setInput('detailError', 'Failed to fetch row detail');
    fixture.detectChanges();

    const errorContainer = fixture.nativeElement.querySelector(
      '[data-testid="row-table-detail-error"]',
    );
    expect(errorContainer).toBeTruthy();

    const retryBtn = fixture.nativeElement.querySelector(
      '[data-testid="row-table-retry-detail-btn"]',
    );
    expect(retryBtn).toBeTruthy();

    retryBtn.click();
    expect(retryCalled).toBe(true);
  });

  it('AC-W07 touch target regression: should configure tablePt paginator and selectPt combobox with >=49px PassThrough and apply touch target classes to action buttons', () => {
    // 1. Verify tablePt PassThrough configuration for Paginator controls
    expect(component.tablePt.pcPaginator.first.class).toContain('min-h-[49px]');
    expect(component.tablePt.pcPaginator.first.class).toContain('min-w-[49px]');
    expect(component.tablePt.pcPaginator.prev.class).toContain('min-h-[49px]');
    expect(component.tablePt.pcPaginator.prev.class).toContain('min-w-[49px]');
    expect(component.tablePt.pcPaginator.page.class).toContain('min-h-[49px]');
    expect(component.tablePt.pcPaginator.page.class).toContain('min-w-[49px]');
    expect(component.tablePt.pcPaginator.next.class).toContain('min-h-[49px]');
    expect(component.tablePt.pcPaginator.next.class).toContain('min-w-[49px]');
    expect(component.tablePt.pcPaginator.last.class).toContain('min-h-[49px]');
    expect(component.tablePt.pcPaginator.last.class).toContain('min-w-[49px]');

    // 2. Verify selectPt PassThrough configuration for zone selector combobox
    expect(component.selectPt.root.class).toContain('min-h-[49px]');
    expect(component.selectPt.root.class).toContain('flex items-center');

    // 3. Rendered action buttons touch target classes & actual zone select combobox & paginator
    fixture.componentRef.setInput('allZones', mockZones);
    fixture.componentRef.setInput('selectedZoneId', 'zone-1');
    fixture.componentRef.setInput('isAllZonesComplete', true);
    fixture.componentRef.setInput('disabled', false);
    fixture.componentRef.setInput('rows', mockRows);
    fixture.componentRef.setInput('totalCount', 50);
    fixture.componentRef.setInput('pageSize', 10);
    fixture.detectChanges();

    // Verify rendered zone select (full combobox container hit target)
    const zoneSelectEl = fixture.nativeElement.querySelector(
      '[data-testid="row-table-zone-select"]',
    );
    expect(zoneSelectEl).toBeTruthy();
    expect(zoneSelectEl.classList.contains('min-h-[49px]')).toBe(true);
    expect(zoneSelectEl.classList.contains('flex')).toBe(true);
    expect(zoneSelectEl.classList.contains('items-center')).toBe(true);

    // Verify rendered native paginator buttons
    const paginatorFirstBtn = fixture.nativeElement.querySelector('.p-paginator-first');
    const paginatorPrevBtn = fixture.nativeElement.querySelector('.p-paginator-prev');
    const paginatorNextBtn = fixture.nativeElement.querySelector('.p-paginator-next');
    const paginatorLastBtn = fixture.nativeElement.querySelector('.p-paginator-last');
    const paginatorPageBtns = fixture.nativeElement.querySelectorAll('.p-paginator-page');

    expect(paginatorFirstBtn).toBeTruthy();
    expect(paginatorFirstBtn.classList.contains('min-h-[49px]')).toBe(true);
    expect(paginatorFirstBtn.classList.contains('min-w-[49px]')).toBe(true);

    expect(paginatorPrevBtn).toBeTruthy();
    expect(paginatorPrevBtn.classList.contains('min-h-[49px]')).toBe(true);
    expect(paginatorPrevBtn.classList.contains('min-w-[49px]')).toBe(true);

    expect(paginatorNextBtn).toBeTruthy();
    expect(paginatorNextBtn.classList.contains('min-h-[49px]')).toBe(true);
    expect(paginatorNextBtn.classList.contains('min-w-[49px]')).toBe(true);

    expect(paginatorLastBtn).toBeTruthy();
    expect(paginatorLastBtn.classList.contains('min-h-[49px]')).toBe(true);
    expect(paginatorLastBtn.classList.contains('min-w-[49px]')).toBe(true);

    expect(paginatorPageBtns.length).toBeGreaterThan(0);
    paginatorPageBtns.forEach((btn: Element) => {
      expect(btn.classList.contains('min-h-[49px]')).toBe(true);
      expect(btn.classList.contains('min-w-[49px]')).toBe(true);
    });

    const createBtn = fixture.nativeElement.querySelector(
      '[data-testid="row-table-start-create-btn"]',
    );
    expect(createBtn).toBeTruthy();
    expect(createBtn.classList.contains('min-h-[49px]')).toBe(true);
    expect(createBtn.classList.contains('min-w-[49px]')).toBe(true);

    const editBtn = fixture.nativeElement.querySelector('[data-testid="row-table-edit-btn"]');
    expect(editBtn).toBeTruthy();
    expect(editBtn.classList.contains('min-h-[49px]')).toBe(true);
    expect(editBtn.classList.contains('min-w-[49px]')).toBe(true);

    const deleteBtn = fixture.nativeElement.querySelector('[data-testid="row-table-delete-btn"]');
    expect(deleteBtn).toBeTruthy();
    expect(deleteBtn.classList.contains('min-h-[49px]')).toBe(true);
    expect(deleteBtn.classList.contains('min-w-[49px]')).toBe(true);

    // 4. Retry buttons touch target classes
    fixture.componentRef.setInput('isAllZonesComplete', false);
    fixture.componentRef.setInput('rowsError', 'Error loading rows');
    fixture.componentRef.setInput('detailError', 'Error loading detail');
    fixture.detectChanges();

    const retryZonesBtn = fixture.nativeElement.querySelector(
      '[data-testid="row-table-retry-zones-btn"]',
    );
    expect(retryZonesBtn).toBeTruthy();
    expect(retryZonesBtn.classList.contains('min-h-[49px]')).toBe(true);
    expect(retryZonesBtn.classList.contains('min-w-[49px]')).toBe(true);

    const retryRowsBtn = fixture.nativeElement.querySelector(
      '[data-testid="row-table-retry-rows-btn"]',
    );
    expect(retryRowsBtn).toBeTruthy();
    expect(retryRowsBtn.classList.contains('min-h-[49px]')).toBe(true);
    expect(retryRowsBtn.classList.contains('min-w-[49px]')).toBe(true);

    const retryDetailBtn = fixture.nativeElement.querySelector(
      '[data-testid="row-table-retry-detail-btn"]',
    );
    expect(retryDetailBtn).toBeTruthy();
    expect(retryDetailBtn.classList.contains('min-h-[49px]')).toBe(true);
    expect(retryDetailBtn.classList.contains('min-w-[49px]')).toBe(true);
  });
});
