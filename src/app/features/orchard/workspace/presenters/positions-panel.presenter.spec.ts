import { NgTemplateOutlet } from '@angular/common';
import { provideHttpClient, withInterceptorsFromDi } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component, inject, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import { MessageService } from 'primeng/api';
import { Select } from 'primeng/select';
import { Tooltip } from 'primeng/tooltip';
import { AuthService } from '@core/auth/auth.service';
import {
  type LineStringCoordinates,
  OrchardPositionCoordinator,
} from '../orchard-position.coordinator';
import { PositionsPanelPresenter } from './positions-panel.presenter';

@Component({
  standalone: true,
  imports: [NgTemplateOutlet, PositionsPanelPresenter],
  providers: [OrchardPositionCoordinator],
  template: `
    <app-positions-panel
      #panel
      [coordinator]="coordinator"
      [allZones]="zones"
      [availableRows]="rows"
      [selectedZoneId]="selectedZoneId()"
      [selectedRowId]="selectedRowId()"
      [activeRowCoordinates]="activeRowCoordinates()"
      [activeRowVersion]="activeRowVersion()"
      (openConfigure)="coordinator.openConfigure()"
      (openRegister)="coordinator.openRegister($event)"
      (startCorrectCoordinates)="coordinator.openCorrectCoordinates($event)"
      (closeReplaceForm)="closeReplaceCalls.set(closeReplaceCalls() + 1)"
      (cancelWorkflow)="cancelled.set(cancelled() + 1)"
      (positionsMutated)="mutatedCount.set(mutatedCount() + 1)"
    />
    <div data-testid="test-host-footer">
      <ng-container *ngTemplateOutlet="panel.actionsTemplate()" />
    </div>
  `,
})
class TestHostComponent {
  readonly zones = [
    {
      id: 'zone-1',
      orchardId: 'orchard-1',
      zoneName: 'Zone One',
      rowVersion: 'rv',
    },
  ];
  readonly rows = [
    {
      id: 'row-1',
      zoneId: 'zone-1',
      rowName: 'Row One',
      rowVersion: 'rv',
    },
  ];
  readonly selectedZoneId = signal<string | null>('zone-1');
  readonly selectedRowId = signal<string | null>('row-1');
  readonly activeRowCoordinates = signal<LineStringCoordinates | null>([
    [106.1, 10.1],
    [106.1003, 10.1],
  ]);
  readonly closeReplaceCalls = signal<number>(0);
  readonly cancelled = signal<number>(0);
  readonly activeRowVersion = signal<string | null>('row-rv-1');
  readonly mutatedCount = signal<number>(0);

  public readonly coordinator = inject(OrchardPositionCoordinator);
}

describe('PositionsPanelPresenter', () => {
  let fixture: ComponentFixture<TestHostComponent>;
  let host: TestHostComponent;
  let httpMock: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [TestHostComponent],
      providers: [
        provideTranslateService(),
        provideRouter([]),
        provideHttpClient(withInterceptorsFromDi()),
        provideHttpClientTesting(),
        MessageService,
        {
          provide: AuthService,
          useValue: {
            sessionEpoch: () => 1,
            sessionState: () => 'authenticated',
            currentRole: () => 'OrchardOwner',
            role: () => 'OrchardOwner',
          },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(TestHostComponent);
    host = fixture.componentInstance;
    httpMock = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
  });

  afterEach(() => {
    try {
      httpMock.verify();
    } finally {
      TestBed.resetTestingModule();
    }
  });

  it('renders loaded positions list and switches cleanly into configure sub-view', async () => {
    const loadPromise = host.coordinator.setContext('orchard-1', 'zone-1', 'row-1');
    httpMock.expectOne('/api/orchards/orchard-1/zones/zone-1/rows/row-1/positions').flush({
      rowId: 'row-1',
      rowCount: 2,
      positions: [
        {
          id: 'pos-1',
          positionCode: 1,
          hasPlant: false,
          coordinates: { longitude: 106.1, latitude: 10.1 },
          rowVersion: 'rv-1',
        },
        {
          id: 'pos-2',
          positionCode: 2,
          hasPlant: true,
          coordinates: { longitude: 106.2, latitude: 10.2 },
          rowVersion: 'rv-2',
        },
      ],
    });
    await loadPromise;
    fixture.detectChanges();

    expect(
      fixture.nativeElement
        .querySelector('[data-testid="positions-total-count"]')
        ?.textContent?.trim(),
    ).toBe('2');
    expect(
      fixture.nativeElement
        .querySelector('[data-testid="positions-empty-count"]')
        ?.textContent?.trim(),
    ).toBe('1');
    expect(
      fixture.nativeElement
        .querySelector('[data-testid="positions-planted-count"]')
        ?.textContent?.trim(),
    ).toBe('1');

    host.coordinator.openConfigure();
    fixture.detectChanges();

    expect(
      fixture.nativeElement.querySelector('[data-testid="positions-configure-mode-select"]'),
    ).toBeTruthy();
    expect(
      fixture.nativeElement.querySelector('[data-testid="positions-configure-count-input"]'),
    ).toBeTruthy();
  });

  it('associates p-select controls via span + aria-labelledby instead of label[for] across list, register, and replace sub-views', async () => {
    const root: unknown = fixture.nativeElement;
    expect(root instanceof HTMLElement).toBe(true);
    if (!(root instanceof HTMLElement)) {
      return;
    }

    const loadPromise = host.coordinator.setContext('orchard-1', 'zone-1', 'row-1');
    httpMock.expectOne('/api/orchards/orchard-1/zones/zone-1/rows/row-1/positions').flush({
      rowId: 'row-1',
      rowCount: 1,
      positions: [
        {
          id: 'pos-1',
          positionCode: 1,
          hasPlant: false,
          coordinates: { longitude: 106.1, latitude: 10.1 },
          rowVersion: 'rv-1',
        },
      ],
    });
    await loadPromise;
    fixture.detectChanges();

    expect(root.querySelector('label[for="positions-zone-select"]')).toBeNull();
    expect(root.querySelector('label[for="positions-row-select"]')).toBeNull();
    expect(root.querySelector('#positions-zone-select-label')).toBeTruthy();
    expect(root.querySelector('#positions-row-select-label')).toBeTruthy();
    expect(
      root
        .querySelector('[data-testid="positions-zone-select"] [role="combobox"]')
        ?.getAttribute('aria-labelledby'),
    ).toBe('positions-zone-select-label');
    expect(
      root
        .querySelector('[data-testid="positions-row-select"] [role="combobox"]')
        ?.getAttribute('aria-labelledby'),
    ).toBe('positions-row-select-label');

    host.coordinator.openRegister();
    for (const req of httpMock.match((r) => r.url.includes('/api/varieties'))) {
      req.flush({
        items: [],
        metadata: { pageNumber: 1, pageSize: 100, totalCount: 0, totalPages: 0 },
      });
    }
    fixture.detectChanges();
    expect(root.querySelector('label[for="positions-reg-variety"]')).toBeNull();
    expect(root.querySelector('label[for="positions-reg-initial-status"]')).toBeNull();
    expect(root.querySelector('#positions-reg-variety-label')?.textContent).toContain('*');
    expect(root.querySelector('#positions-reg-initial-status-label')?.textContent).toContain('*');
    expect(
      root
        .querySelector('[data-testid="positions-register-variety-select"] [role="combobox"]')
        ?.getAttribute('aria-labelledby'),
    ).toBe('positions-reg-variety-label');
    expect(
      root
        .querySelector('[data-testid="positions-register-initial-status"] [role="combobox"]')
        ?.getAttribute('aria-labelledby'),
    ).toBe('positions-reg-initial-status-label');

    host.coordinator.selectedPositionId.set('pos-1');
    host.coordinator.history.set({
      plantCount: 1,
      location: {
        location: { type: 'Point', coordinates: [106.1, 10.1] },
        positionCode: 1,
        positionId: 'pos-1',
        rowId: 'row-1',
        rowName: 'Row One',
        zoneId: 'zone-1',
        zoneName: 'Zone One',
      },
      plants: [
        {
          plantId: 'plant-dead-1',
          varietyId: 'var-1',
          varietyName: 'Variety One',
          lifecycleStatus: 'Dead',
          plantingDate: '2025-01-01',
          statusEffectiveDate: '2025-06-01',
          statusReason: 'Drought',
          replacesPlantId: null,
        },
      ],
    });
    host.coordinator.subView.set('history');
    host.coordinator.openReplaceForm();
    for (const req of httpMock.match((r) => r.url.includes('/api/varieties'))) {
      req.flush({
        items: [],
        metadata: { pageNumber: 1, pageSize: 100, totalCount: 0, totalPages: 0 },
      });
    }
    fixture.detectChanges();
    expect(root.querySelector('label[for="positions-replace-variety"]')).toBeNull();
    expect(root.querySelector('#positions-replace-variety-label')?.textContent).toContain('*');
    expect(
      root
        .querySelector('[data-testid="positions-replace-variety-select"] [role="combobox"]')
        ?.getAttribute('aria-labelledby'),
    ).toBe('positions-replace-variety-label');
  });

  it('binds optionValue="id" with filtering and body append on both variety selects and updates form controls with UUID', async () => {
    const loadPromise = host.coordinator.setContext('orchard-1', 'zone-1', 'row-1');
    httpMock.expectOne('/api/orchards/orchard-1/zones/zone-1/rows/row-1/positions').flush({
      rowId: 'row-1',
      rowCount: 1,
      positions: [
        {
          id: 'pos-1',
          positionCode: 1,
          hasPlant: false,
          coordinates: { longitude: 106.1, latitude: 10.1 },
          rowVersion: 'rv-1',
        },
      ],
    });
    await loadPromise;

    host.coordinator.openRegister();
    for (const req of httpMock.match((r) => r.url.includes('/api/varieties'))) {
      req.flush({
        items: [
          {
            id: 'var-uuid-1',
            code: 'CAM',
            name: 'Cam Sành',
            description: null,
            fruitTypeId: 'ft-1',
            fruitTypeName: 'Cam',
            rowVersion: 'rv-v1',
            status: 'Active',
          },
          {
            id: 'var-uuid-2',
            code: 'BUOI',
            name: 'Bưởi Da Xanh',
            description: null,
            fruitTypeId: 'ft-2',
            fruitTypeName: 'Bưởi',
            rowVersion: 'rv-v2',
            status: 'Active',
          },
        ],
        metadata: { pageNumber: 1, pageSize: 100, totalCount: 2, totalPages: 1 },
      });
    }
    await fixture.whenStable();
    fixture.detectChanges();

    const regDebug = fixture.debugElement
      .queryAll(By.directive(Select))
      .find((de) => de.attributes['data-testid'] === 'positions-register-variety-select');
    expect(regDebug).toBeDefined();
    const regSelect = regDebug?.injector.get(Select);
    expect(regSelect?.optionValue).toBe('id');
    expect(regSelect?.filter).toBe(true);
    expect(regSelect?.filterBy).toBe('label');
    expect(regSelect?.appendTo()).toBe('body');

    const firstVariety = host.coordinator.varietiesState().options[0];
    expect(firstVariety?.id).toBe('var-uuid-1');
    regSelect?.onOptionSelect(new Event('click'), firstVariety, true);
    fixture.detectChanges();
    expect(host.coordinator.registerForm.controls.varietyId.value).toBe('var-uuid-1');

    host.coordinator.selectedPositionId.set('pos-1');
    host.coordinator.history.set({
      plantCount: 1,
      location: {
        location: { type: 'Point', coordinates: [106.1, 10.1] },
        positionCode: 1,
        positionId: 'pos-1',
        rowId: 'row-1',
        rowName: 'Row One',
        zoneId: 'zone-1',
        zoneName: 'Zone One',
      },
      plants: [
        {
          plantId: 'plant-dead-1',
          varietyId: 'var-uuid-1',
          varietyName: 'Cam Sành',
          lifecycleStatus: 'Dead',
          plantingDate: '2025-01-01',
          statusEffectiveDate: '2025-06-01',
          statusReason: 'Drought',
          replacesPlantId: null,
        },
      ],
    });
    host.coordinator.subView.set('history');
    host.coordinator.openReplaceForm();
    for (const req of httpMock.match((r) => r.url.includes('/api/varieties'))) {
      req.flush({
        items: [],
        metadata: { pageNumber: 1, pageSize: 100, totalCount: 0, totalPages: 0 },
      });
    }
    fixture.detectChanges();

    const replaceDebug = fixture.debugElement
      .queryAll(By.directive(Select))
      .find((de) => de.attributes['data-testid'] === 'positions-replace-variety-select');
    expect(replaceDebug).toBeDefined();
    const replaceSelect = replaceDebug?.injector.get(Select);
    expect(replaceSelect?.optionValue).toBe('id');
    expect(replaceSelect?.filter).toBe(true);
    expect(replaceSelect?.filterBy).toBe('label');
    expect(replaceSelect?.appendTo()).toBe('body');

    const secondVariety = host.coordinator.varietiesState().options[1];
    expect(secondVariety?.id).toBe('var-uuid-2');
    replaceSelect?.onOptionSelect(new Event('click'), secondVariety, true);
    fixture.detectChanges();
    expect(host.coordinator.replaceForm.controls.varietyId.value).toBe('var-uuid-2');
  });

  it('translates preview summary mode labels from Generate and Append to localized strings', () => {
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('vi', {
      'Generate New': 'Sinh mới toàn bộ',
      'Append Positions': 'Thêm nối tiếp',
      'Mode: {{mode}} · Requested: {{count}} · Resulting markers: {{total}}':
        'Chế độ: {{mode}} · Yêu cầu: {{count}} · Tổng vị trí dự kiến: {{total}}',
    });
    translate.use('vi');

    host.coordinator.subView.set('configure');
    host.coordinator.previewResponse.set({
      mode: 'Generate',
      count: 3,
      layoutSnapshotToken: 'snap-1',
      surplusCount: 0,
      surplusPositionIds: [],
      cannotReduceDueToHistory: false,
      cannotRegenerateDueToPlants: false,
      boundingBox: null,
      positions: [],
    });
    fixture.detectChanges();

    const summaryEl = fixture.nativeElement.querySelector(
      '[data-testid="positions-preview-summary"]',
    );
    expect(summaryEl?.textContent).toContain('Sinh mới toàn bộ');
    expect(summaryEl?.textContent).not.toContain('Generate');

    host.coordinator.previewResponse.set({
      mode: 'Append',
      count: 2,
      layoutSnapshotToken: 'snap-2',
      surplusCount: 0,
      surplusPositionIds: [],
      cannotReduceDueToHistory: false,
      cannotRegenerateDueToPlants: false,
      boundingBox: null,
      positions: [],
    });
    fixture.detectChanges();

    expect(summaryEl?.textContent).toContain('Thêm nối tiếp');
    expect(summaryEl?.textContent).not.toContain('Append');
  });

  it('renders configureError for RowLengthExhausted in Vietnamese without raw English fallback', () => {
    const rowLengthKey = 'Planting row length cannot accommodate more positions.';
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation(
      'vi',
      {
        [rowLengthKey]: 'Chiều dài luống cây không đủ để thêm vị trí mới.',
      },
      true,
    );
    translate.use('vi');

    host.coordinator.subView.set('configure');
    host.coordinator.configureError.set(rowLengthKey);
    fixture.detectChanges();

    const alertEl = fixture.nativeElement.querySelector('[role="alert"]');
    expect(alertEl?.textContent).toContain('Chiều dài luống cây không đủ để thêm vị trí mới.');
    expect(alertEl?.textContent).not.toContain(rowLengthKey);
  });

  it('emits closeReplaceForm from inline close button and renders Total Positions + panelStyle containment', () => {
    const root: unknown = fixture.nativeElement;
    expect(root instanceof HTMLElement).toBe(true);
    if (!(root instanceof HTMLElement)) {
      return;
    }

    expect(root.textContent).toContain('Total Positions');
    const zoneDebug = fixture.debugElement
      .queryAll(By.directive(Select))
      .find((de) => de.attributes['data-testid'] === 'positions-zone-select');
    expect(zoneDebug?.injector.get(Select).panelStyle).toEqual({ maxWidth: 'min(388px, 92vw)' });

    host.coordinator.selectedPositionId.set('pos-1');
    host.coordinator.history.set({
      plantCount: 1,
      location: {
        location: { type: 'Point', coordinates: [106.1, 10.1] },
        positionCode: 1,
        positionId: 'pos-1',
        rowId: 'row-1',
        rowName: 'Row One',
        zoneId: 'zone-1',
        zoneName: 'Zone One',
      },
      plants: [
        {
          plantId: 'plant-dead-1',
          varietyId: 'var-1',
          varietyName: 'Variety One',
          lifecycleStatus: 'Dead',
          plantingDate: '2025-01-01',
          statusEffectiveDate: '2025-06-01',
          statusReason: 'Drought',
          replacesPlantId: null,
        },
      ],
    });
    host.coordinator.subView.set('history');
    host.coordinator.openReplaceForm();
    for (const req of httpMock.match((r) => r.url.includes('/api/varieties'))) {
      req.flush({
        items: [],
        metadata: { pageNumber: 1, pageSize: 100, totalCount: 0, totalPages: 0 },
      });
    }
    fixture.detectChanges();

    const closeBtn = root.querySelector('[data-testid="positions-close-replace-btn"]');
    expect(closeBtn).toBeTruthy();
    if (closeBtn instanceof HTMLButtonElement) {
      closeBtn.click();
    }
    expect(host.closeReplaceCalls()).toBe(1);
    expect(host.cancelled()).toBe(0);
  });

  it('shows footer cancel button only in active operating sub-views and binds top/body tooltips', async () => {
    const root: unknown = fixture.nativeElement;
    if (!(root instanceof HTMLElement)) {
      throw new Error('Expected HTMLElement root');
    }

    const loadPromise = host.coordinator.setContext('orchard-1', 'zone-1', 'row-1');
    httpMock.expectOne('/api/orchards/orchard-1/zones/zone-1/rows/row-1/positions').flush({
      rowId: 'row-1',
      rowCount: 2,
      positions: [
        {
          id: 'pos-1',
          positionCode: 1,
          hasPlant: false,
          coordinates: { longitude: 106.1, latitude: 10.1 },
          rowVersion: 'rv-1',
        },
        {
          id: 'pos-2',
          positionCode: 2,
          hasPlant: true,
          coordinates: { longitude: 106.1002, latitude: 10.1 },
          rowVersion: 'rv-2',
        },
      ],
    });
    await loadPromise;
    fixture.detectChanges();

    // 1. Read-only list state renders configure footer CTA while hiding cancel button, and uses top/body tooltips
    expect(root.querySelector('[data-testid="positions-open-configure-btn"]')).toBeTruthy();
    expect(root.querySelector('[data-testid="positions-cancel-btn"]')).toBeNull();
    const listTooltipTargets = [
      'position-register-btn-pos-1',
      'position-coords-btn-pos-1',
      'position-history-btn-pos-1',
    ];
    for (const tid of listTooltipTargets) {
      const btnDe = fixture.debugElement
        .queryAll(By.directive(Tooltip))
        .find((de) => de.attributes['data-testid'] === tid);
      expect(btnDe).toBeDefined();
      const tooltipDir = btnDe?.injector.get(Tooltip);
      expect(tooltipDir?.tooltipPosition).toBe('top');
      expect(tooltipDir?.appendTo()).toBe('body');
    }

    // 2. Active operating states (configure, correctCoordinates, register before submit, history with replaceExpanded) show cancel button
    host.coordinator.openConfigure();
    fixture.detectChanges();
    expect(root.querySelector('[data-testid="positions-cancel-btn"]')).toBeTruthy();

    host.coordinator.openCorrectCoordinates('pos-1');
    fixture.detectChanges();
    expect(root.querySelector('[data-testid="positions-cancel-btn"]')).toBeTruthy();

    host.coordinator.openRegister();
    for (const req of httpMock.match((r) => r.url.includes('/api/varieties'))) {
      req.flush({
        items: [],
        metadata: { pageNumber: 1, pageSize: 100, totalCount: 0, totalPages: 0 },
      });
    }
    fixture.detectChanges();
    expect(root.querySelector('[data-testid="positions-cancel-btn"]')).toBeTruthy();

    // Post-submit register result returns to read-only completion state -> cancel button hidden
    host.coordinator.registrationResult.set({
      registeredCount: 1,
      registeredPlantIds: ['plant-1'],
      registeredPositionIds: ['pos-1'],
      skippedOccupiedCount: 0,
      skippedOccupiedPositionIds: [],
    });
    fixture.detectChanges();
    expect(root.querySelector('[data-testid="positions-cancel-btn"]')).toBeNull();

    // History view hides cancel unless replace form is expanded
    host.coordinator.selectedPositionId.set('pos-2');
    host.coordinator.history.set({
      plantCount: 1,
      location: {
        location: { type: 'Point', coordinates: [106.1002, 10.1] },
        positionCode: 2,
        positionId: 'pos-2',
        rowId: 'row-1',
        rowName: 'Row One',
        zoneId: 'zone-1',
        zoneName: 'Zone One',
      },
      plants: [
        {
          plantId: 'plant-dead-2',
          varietyId: 'var-1',
          varietyName: 'Variety One',
          lifecycleStatus: 'Dead',
          plantingDate: '2025-01-01',
          statusEffectiveDate: '2025-06-01',
          statusReason: 'Drought',
          replacesPlantId: null,
        },
      ],
    });
    host.coordinator.subView.set('history');
    fixture.detectChanges();
    expect(root.querySelector('[data-testid="positions-cancel-btn"]')).toBeNull();
    const moveBtn = root.querySelector('[data-testid="positions-history-move-btn"]');
    expect(moveBtn).toBeTruthy();

    host.coordinator.openReplaceForm();
    for (const req of httpMock.match((r) => r.url.includes('/api/varieties'))) {
      req.flush({
        items: [],
        metadata: { pageNumber: 1, pageSize: 100, totalCount: 0, totalPages: 0 },
      });
    }
    fixture.detectChanges();
    expect(root.querySelector('[data-testid="positions-cancel-btn"]')).toBeTruthy();
    const closeReplaceDe = fixture.debugElement
      .queryAll(By.directive(Tooltip))
      .find((de) => de.attributes['data-testid'] === 'positions-close-replace-btn');
    expect(closeReplaceDe?.injector.get(Tooltip).tooltipPosition).toBe('top');
    expect(closeReplaceDe?.injector.get(Tooltip).appendTo()).toBe('body');
  });

  it('supports along-row slider interpolation, target position switching, snap toggle, and >2.0m warning', async () => {
    const root: unknown = fixture.nativeElement;
    if (!(root instanceof HTMLElement)) {
      throw new Error('Expected HTMLElement root');
    }

    const loadPromise = host.coordinator.setContext('orchard-1', 'zone-1', 'row-1');
    httpMock.expectOne('/api/orchards/orchard-1/zones/zone-1/rows/row-1/positions').flush({
      rowId: 'row-1',
      rowCount: 2,
      positions: [
        {
          id: 'pos-1',
          positionCode: 1,
          hasPlant: false,
          coordinates: { longitude: 106.1, latitude: 10.1 },
          rowVersion: 'rv-1',
        },
        {
          id: 'pos-2',
          positionCode: 2,
          hasPlant: false,
          coordinates: { longitude: 106.1003, latitude: 10.10005 },
          rowVersion: 'rv-2',
        },
      ],
    });
    await loadPromise;
    host.coordinator.openCorrectCoordinates('pos-1');
    fixture.detectChanges();

    const presenter = fixture.debugElement
      .query(By.directive(PositionsPanelPresenter))
      .injector.get(PositionsPanelPresenter);

    expect(root.querySelector('[data-testid="positions-along-row-card"]')).toBeTruthy();
    expect(root.querySelector('[data-testid="positions-coord-far-warning"]')).toBeNull();

    // Slide 10m along the row
    presenter.onAlongRowDistanceInput(10);
    fixture.detectChanges();
    expect(host.coordinator.draftLongitude() ?? 0).toBeGreaterThan(106.1);
    expect(host.coordinator.draftLatitude()).toBeCloseTo(10.1, 6);

    // Switch target to off-line pos-2 via header selector helper -> exposes snap-now & far warning (> 2.0m)
    presenter.onSwitchCoordinateTarget('pos-2');
    fixture.detectChanges();
    expect(host.coordinator.selectedPositionId()).toBe('pos-2');
    expect(root.querySelector('[data-testid="positions-snap-now-btn"]')).toBeTruthy();
    expect(root.querySelector('[data-testid="positions-coord-far-warning"]')).toBeTruthy();

    // Turning snapToRow false -> true snaps off-line coordinates onto the row line cleanly
    presenter.onSnapToRowChange(false);
    expect(host.coordinator.snapToRow()).toBe(false);
    presenter.onSnapToRowChange(true);
    fixture.detectChanges();
    expect(host.coordinator.snapToRow()).toBe(true);
    expect(host.coordinator.draftLatitude()).toBeCloseTo(10.1, 6);
    expect(root.querySelector('[data-testid="positions-coord-far-warning"]')).toBeNull();
  });

  it('retains full labels without collapsing to p-button-icon-only while loading or saving across all footer actions', async () => {
    const root: unknown = fixture.nativeElement;
    if (!(root instanceof HTMLElement)) {
      throw new Error('Expected HTMLElement root');
    }

    const assertLoadingButtonKeepsLabel = (testId: string, expectedLabel: string): void => {
      const btn = root.querySelector(`[data-testid="${testId}"]`);
      expect(btn instanceof HTMLButtonElement).toBe(true);
      expect(btn?.classList.contains('p-button-loading')).toBe(true);
      expect(btn?.classList.contains('p-button-icon-only')).toBe(false);
      expect(btn?.querySelector('.p-button-label')?.textContent?.trim()).toBe(expectedLabel);
    };

    const loadPromise = host.coordinator.setContext('orchard-1', 'zone-1', 'row-1');
    httpMock.expectOne('/api/orchards/orchard-1/zones/zone-1/rows/row-1/positions').flush({
      rowId: 'row-1',
      rowCount: 2,
      positions: [
        {
          id: 'pos-1',
          positionCode: 1,
          hasPlant: false,
          coordinates: { longitude: 106.1, latitude: 10.1 },
          rowVersion: 'rv-1',
        },
        {
          id: 'pos-2',
          positionCode: 2,
          hasPlant: false,
          coordinates: { longitude: 106.2, latitude: 10.2 },
          rowVersion: 'rv-2',
        },
      ],
    });
    await loadPromise;
    fixture.detectChanges();

    // 1. configure -> positions-preview-btn (isPreviewLoading) & positions-confirm-configure-btn (isSaving)
    host.coordinator.openConfigure();
    fixture.detectChanges();

    const previewPromise = host.coordinator.runPreview();
    fixture.detectChanges();
    assertLoadingButtonKeepsLabel('positions-preview-btn', 'Preview Layout');
    httpMock.expectOne('/api/orchards/orchard-1/zones/zone-1/rows/row-1/positions/preview').flush({
      mode: 'Generate',
      count: 10,
      layoutSnapshotToken: 'snap-tok-1',
      surplusCount: 0,
      surplusPositionIds: [],
      cannotRegenerateDueToPlants: false,
      cannotReduceDueToHistory: false,
      boundingBox: null,
      positions: [],
    });
    await previewPromise;
    fixture.detectChanges();

    const confirmPromise = host.coordinator.confirmConfigure();
    fixture.detectChanges();
    assertLoadingButtonKeepsLabel('positions-confirm-configure-btn', 'Confirm Configuration');
    httpMock
      .expectOne('/api/orchards/orchard-1/zones/zone-1/rows/row-1/positions')
      .flush({}, { status: 400, statusText: 'Bad Request' });
    await confirmPromise;
    fixture.detectChanges();

    // 2. While PATCH coordinates keeps actionCoord.isSaving() === true, verify correctCoordinates, register, and history replace buttons
    host.coordinator.openCorrectCoordinates('pos-1');
    fixture.detectChanges();
    const saveCoordsPromise = host.coordinator.saveCoordinates();
    fixture.detectChanges();
    assertLoadingButtonKeepsLabel('positions-save-coords-btn', 'Save Coordinates');

    host.coordinator.registrationResult.set(null);
    host.coordinator.subView.set('register');
    fixture.detectChanges();
    assertLoadingButtonKeepsLabel('positions-submit-register-btn', 'Register Plants');

    host.coordinator.selectedPositionId.set('pos-2');
    host.coordinator.history.set({
      plantCount: 1,
      location: {
        location: { type: 'Point', coordinates: [106.2, 10.2] },
        positionCode: 2,
        positionId: 'pos-2',
        rowId: 'row-1',
        rowName: 'Row One',
        zoneId: 'zone-1',
        zoneName: 'Zone One',
      },
      plants: [
        {
          plantId: 'plant-dead-2',
          varietyId: 'var-1',
          varietyName: 'Variety One',
          lifecycleStatus: 'Dead',
          plantingDate: '2025-01-01',
          statusEffectiveDate: '2025-06-01',
          statusReason: 'Drought',
          replacesPlantId: null,
        },
      ],
    });
    host.coordinator.replaceExpanded.set(true);
    host.coordinator.subView.set('history');
    fixture.detectChanges();
    assertLoadingButtonKeepsLabel('positions-submit-replace-btn', 'Replace plant');

    httpMock
      .expectOne('/api/orchards/orchard-1/zones/zone-1/rows/row-1/positions/pos-1')
      .flush({}, { status: 400, statusText: 'Bad Request' });
    await saveCoordsPromise;
    fixture.detectChanges();
  });

  it('r14: updates positions-status-tag in real time across list, configure preview, coordinate relocation, register, and history workflows', async () => {
    const readTag = () => {
      const tag = fixture.nativeElement.querySelector('[data-testid="positions-status-tag"]');
      return {
        text: tag?.textContent?.trim(),
        classes: tag?.classList,
      };
    };

    const loadPromise = host.coordinator.setContext('orchard-1', 'zone-1', 'row-1');
    fixture.detectChanges();
    expect(readTag().text).toBe('Loading...');
    httpMock.expectOne('/api/orchards/orchard-1/zones/zone-1/rows/row-1/positions').flush({
      rowId: 'row-1',
      rowCount: 0,
      positions: [],
    });
    await loadPromise;
    fixture.detectChanges();
    expect(readTag().text).toBe('Not Configured');
    expect(readTag().classes?.contains('p-tag-warn')).toBe(true);

    host.coordinator.openConfigure();
    fixture.detectChanges();
    expect(readTag().text).toBe('Configure Positions');

    const previewPromise = host.coordinator.runPreview();
    fixture.detectChanges();
    expect(readTag().text).toBe('Previewing...');
    httpMock.expectOne('/api/orchards/orchard-1/zones/zone-1/rows/row-1/positions/preview').flush({
      mode: 'Generate',
      count: 2,
      layoutSnapshotToken: 'tok-r14',
      surplusCount: 0,
      surplusPositionIds: [],
      cannotRegenerateDueToPlants: false,
      cannotReduceDueToHistory: false,
      boundingBox: null,
      positions: [
        {
          positionId: 'p1',
          positionCode: 1,
          coordinates: { longitude: 106.1, latitude: 10.1 },
          hasPlant: false,
        },
      ],
    });
    await previewPromise;
    fixture.detectChanges();
    expect(readTag().text).toBe('Preview Ready');
    expect(readTag().classes?.contains('p-tag-success')).toBe(true);

    host.coordinator.positions.set([
      {
        id: 'pos-1',
        positionCode: 1,
        hasPlant: false,
        coordinates: { longitude: 106.1, latitude: 10.1 },
        rowVersion: 'rv-1',
      },
    ]);
    host.coordinator.openCorrectCoordinates('pos-1');
    fixture.detectChanges();
    expect(readTag().text).toBe('Editing');
    expect(readTag().classes?.contains('p-tag-info')).toBe(true);

    host.coordinator.updateDraftLongitude(106.1002);
    fixture.detectChanges();
    expect(readTag().text).toBe('Unsaved changes');
    expect(readTag().classes?.contains('p-tag-warn')).toBe(true);

    const savePromise = host.coordinator.saveCoordinates();
    fixture.detectChanges();
    expect(readTag().text).toBe('Saving...');
    httpMock
      .expectOne('/api/orchards/orchard-1/zones/zone-1/rows/row-1/positions/pos-1')
      .flush({}, { status: 400, statusText: 'Bad Request' });
    await savePromise;
    fixture.detectChanges();
    expect(readTag().text).toBe('Invalid geometry');
    expect(readTag().classes?.contains('p-tag-danger')).toBe(true);
  });

  it('shows per-position delete and clear-row buttons and renders deleted-position history warning without mutation actions', async () => {
    const loadPromise = host.coordinator.setContext('orchard-1', 'zone-1', 'row-1');
    httpMock.expectOne('/api/orchards/orchard-1/zones/zone-1/rows/row-1/positions').flush({
      rowId: 'row-1',
      rowCount: 2,
      positions: [
        {
          id: 'pos-1',
          positionCode: 1,
          hasPlant: false,
          coordinates: { longitude: 106.1, latitude: 10.1 },
          rowVersion: 'rv-1',
        },
        {
          id: 'pos-2',
          positionCode: 2,
          hasPlant: true,
          coordinates: { longitude: 106.2, latitude: 10.2 },
          rowVersion: 'rv-2',
        },
      ],
    });
    await loadPromise;
    fixture.detectChanges();

    const delEmptyBtn: HTMLButtonElement | null = fixture.nativeElement.querySelector(
      '[data-testid="position-delete-btn-pos-1"]',
    );
    const delPlantedBtn: HTMLButtonElement | null = fixture.nativeElement.querySelector(
      '[data-testid="position-delete-btn-pos-2"]',
    );
    const clearRowBtn: HTMLButtonElement | null = fixture.nativeElement.querySelector(
      '[data-testid="positions-clear-row-btn"]',
    );

    expect(delEmptyBtn?.disabled).toBe(false);
    expect(delPlantedBtn?.disabled).toBe(true);
    expect(clearRowBtn?.disabled).toBe(true);

    // Deleted position history shows Deleted badge + hides Replace & Relocate buttons
    host.coordinator.selectedPositionId.set('pos-1');
    host.coordinator.history.set({
      isPositionDeleted: true,
      plantCount: 1,
      location: {
        location: { type: 'Point', coordinates: [106.1, 10.1] },
        positionCode: 1,
        positionId: 'pos-1',
        rowId: 'row-1',
        rowName: 'Row One',
        zoneId: 'zone-1',
        zoneName: 'Zone One',
      },
      plants: [
        {
          plantId: 'plant-dead-1',
          varietyId: 'var-1',
          varietyName: 'Variety One',
          lifecycleStatus: 'Dead',
          plantingDate: '2025-01-01',
          statusEffectiveDate: '2025-06-01',
          statusReason: 'Drought',
          replacesPlantId: null,
        },
      ],
    });
    host.coordinator.subView.set('history');
    fixture.detectChanges();

    expect(
      fixture.nativeElement.querySelector('[data-testid="positions-history-deleted-tag"]'),
    ).toBeTruthy();
    expect(
      fixture.nativeElement.querySelector('[data-testid="positions-history-deleted-banner"]'),
    ).toBeTruthy();
    expect(
      fixture.nativeElement.querySelector('[data-testid="positions-open-replace-btn"]'),
    ).toBeNull();
    expect(
      fixture.nativeElement.querySelector('[data-testid="positions-history-move-btn"]'),
    ).toBeNull();
  });
});
