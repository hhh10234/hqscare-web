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
import { vi } from 'vitest';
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
      (openHistory)="coordinator.openHistory($event)"
      (startCorrectCoordinates)="coordinator.openCorrectCoordinates($event)"
      (openRegister)="coordinator.openRegister($event)"
      (closeReplaceForm)="closeReplaceCalls.set(closeReplaceCalls() + 1)"
      (cancelWorkflow)="cancelled.set(cancelled() + 1)"
      (positionsMutated)="mutatedCount.set(mutatedCount() + 1)"
      (returnToRow)="returnToRowCalls.set(returnToRowCalls() + 1)"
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
  readonly returnToRowCalls = signal<number>(0);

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

  it('renders empty selection fallback without intermediate overview and switches into configure with scope summary', async () => {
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

    expect(fixture.nativeElement.querySelector('[data-testid="positions-status-tag"]')).toBeNull();
    expect(
      fixture.nativeElement.querySelector('[data-testid="positions-empty-selection"]'),
    ).toBeTruthy();
    expect(fixture.nativeElement.querySelector('[data-testid="positions-zone-select"]')).toBeNull();
    expect(fixture.nativeElement.querySelector('[data-testid="positions-row-select"]')).toBeNull();
    expect(fixture.nativeElement.querySelector('[data-testid="positions-total-count"]')).toBeNull();
    expect(
      fixture.nativeElement.querySelector('[data-testid="positions-open-configure-btn"]'),
    ).toBeNull();
    expect(
      fixture.nativeElement.querySelector('[data-testid="positions-open-register-btn"]'),
    ).toBeNull();
    expect(fixture.nativeElement.querySelector('[data-testid="positions-list"]')).toBeNull();
    expect(
      fixture.nativeElement.querySelector('[data-testid="positions-quick-jump-select"]'),
    ).toBeNull();
    expect(
      fixture.nativeElement.querySelector('[data-testid="positions-clear-row-btn"]'),
    ).toBeNull();
    expect(
      fixture.nativeElement.querySelector('[data-testid="positions-map-guidance"]'),
    ).toBeNull();

    host.coordinator.openConfigure();
    fixture.detectChanges();

    const scopeSummary = fixture.nativeElement.querySelector(
      '[data-testid="positions-scope-summary"]',
    );
    expect(scopeSummary?.textContent).toContain('Zone One');
    expect(scopeSummary?.textContent).toContain('Row One');
    expect(
      fixture.nativeElement.querySelector('[data-testid="positions-back-to-list-btn"]'),
    ).toBeNull();
    expect(
      fixture.nativeElement.querySelector('[data-testid="positions-history-target-select"]'),
    ).toBeNull();
    expect(
      fixture.nativeElement.querySelector('[data-testid="positions-configure-mode-select"]'),
    ).toBeTruthy();
    expect(
      fixture.nativeElement.querySelector('[data-testid="positions-configure-count-input"]'),
    ).toBeTruthy();
  });

  it('associates p-select controls via span + aria-labelledby instead of label[for] across register and replace sub-views', async () => {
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

    host.coordinator.openRegister();
    for (const req of httpMock.match((r) => r.url.includes('/api/varieties'))) {
      req.flush({
        items: [],
        metadata: { pageNumber: 1, pageSize: 100, totalCount: 0, totalPages: 0 },
      });
    }
    fixture.detectChanges();
    expect(root.querySelector('[data-testid="positions-scope-summary"]')?.textContent).toContain(
      'Zone One',
    );
    expect(root.querySelector('[data-testid="positions-scope-summary"]')?.textContent).toContain(
      'Row One',
    );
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

  it('emits closeReplaceForm from inline close button and renders location card rows + panelStyle containment', () => {
    const root: unknown = fixture.nativeElement;
    expect(root instanceof HTMLElement).toBe(true);
    if (!(root instanceof HTMLElement)) {
      return;
    }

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

    expect(root.querySelector('[data-testid="positions-history-location-card"]')).toBeTruthy();
    expect(root.querySelector('[data-testid="positions-history-code"]')?.textContent?.trim()).toBe(
      '#1',
    );
    expect(
      root.querySelector('[data-testid="positions-history-zone-name"]')?.textContent?.trim(),
    ).toBe('Zone One');
    expect(
      root.querySelector('[data-testid="positions-history-row-name"]')?.textContent?.trim(),
    ).toBe('Row One');
    expect(root.textContent).not.toContain('Total records:');

    const replaceVarietySelect = fixture.debugElement
      .queryAll(By.directive(Select))
      .find((de) => de.attributes['data-testid'] === 'positions-replace-variety-select');
    expect(replaceVarietySelect?.injector.get(Select).panelStyle).toEqual({
      maxWidth: 'min(388px, 92vw)',
    });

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

    // 1. List fallback renders empty selection while hiding overview CTAs, cancel, and clear-row
    expect(root.querySelector('[data-testid="positions-open-configure-btn"]')).toBeNull();
    expect(root.querySelector('[data-testid="positions-open-register-btn"]')).toBeNull();
    expect(root.querySelector('[data-testid="positions-cancel-btn"]')).toBeNull();
    expect(root.querySelector('[data-testid="positions-clear-row-btn"]')).toBeNull();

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

    // Post-submit register result hides cancel button and shows Back to Planting Row CTA
    host.coordinator.registrationResult.set({
      registeredCount: 1,
      registeredPlantIds: ['plant-1'],
      registeredPositionIds: ['pos-1'],
      skippedOccupiedCount: 0,
      skippedOccupiedPositionIds: [],
    });
    fixture.detectChanges();
    expect(root.querySelector('[data-testid="positions-cancel-btn"]')).toBeNull();
    const returnToRowBtn = root.querySelector('[data-testid="positions-return-to-row-btn"]');
    expect(returnToRowBtn instanceof HTMLButtonElement).toBe(true);
    if (returnToRowBtn instanceof HTMLButtonElement) {
      returnToRowBtn.click();
    }
    expect(host.returnToRowCalls()).toBe(1);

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

    expect(root.querySelector('[data-testid="positions-coord-target-select"]')).toBeNull();
    expect(root.querySelector('[data-testid="positions-back-to-list-btn"]')).toBeNull();
    expect(root.querySelector('[data-testid="positions-scope-summary"]')?.textContent).toContain(
      '#1',
    );
    expect(root.querySelector('[data-testid="positions-along-row-card"]')).toBeTruthy();
    expect(root.querySelector('[data-testid="positions-coord-lon-input"]')).toBeNull();
    expect(root.querySelector('[data-testid="positions-coord-lat-input"]')).toBeNull();
    expect(root.querySelector('[data-testid="positions-coord-far-warning"]')).toBeNull();

    // Slide 10m along the row
    presenter.onAlongRowDistanceInput(10);
    fixture.detectChanges();
    expect(host.coordinator.draftLongitude() ?? 0).toBeGreaterThan(106.1);
    expect(host.coordinator.draftLatitude()).toBeCloseTo(10.1, 6);

    // Re-opening coordinate editor for off-line pos-2 exposes snap-now & far warning (> 2.0m)
    host.coordinator.openCorrectCoordinates('pos-2');
    fixture.detectChanges();
    expect(host.coordinator.selectedPositionId()).toBe('pos-2');
    expect(root.querySelector('[data-testid="positions-scope-summary"]')?.textContent).toContain(
      '#2',
    );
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
    assertLoadingButtonKeepsLabel('positions-save-coords-btn', 'Save Position');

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
    expect(readTag().text).toBeUndefined();
    httpMock.expectOne('/api/orchards/orchard-1/zones/zone-1/rows/row-1/positions').flush({
      rowId: 'row-1',
      rowCount: 0,
      positions: [],
    });
    await loadPromise;
    fixture.detectChanges();
    expect(readTag().text).toBeUndefined();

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

    expect(
      fixture.nativeElement.querySelector('[data-testid="positions-clear-row-btn"]'),
    ).toBeNull();
    expect(
      fixture.nativeElement.querySelector('[data-testid="positions-quick-jump-select"]'),
    ).toBeNull();
    expect(
      fixture.nativeElement.querySelector('[data-testid="positions-map-guidance"]'),
    ).toBeNull();

    // Empty position detail hides back/dropdown chrome, renders location rows, and opens deletion modal cleanly
    host.coordinator.selectedPositionId.set('pos-1');
    host.coordinator.history.set({
      isPositionDeleted: false,
      plantCount: 0,
      location: {
        location: { type: 'Point', coordinates: [106.1, 10.1] },
        positionCode: 1,
        positionId: 'pos-1',
        rowId: 'row-1',
        rowName: 'Row One',
        zoneId: 'zone-1',
        zoneName: 'Zone One',
      },
      plants: [],
    });
    host.coordinator.subView.set('history');
    fixture.detectChanges();

    expect(
      fixture.nativeElement.querySelector('[data-testid="positions-back-to-list-btn"]'),
    ).toBeNull();
    expect(
      fixture.nativeElement.querySelector('[data-testid="positions-history-target-select"]'),
    ).toBeNull();
    expect(
      fixture.nativeElement.querySelector('[data-testid="positions-history-location-card"]'),
    ).toBeTruthy();
    expect(
      fixture.nativeElement
        .querySelector('[data-testid="positions-history-code"]')
        ?.textContent?.trim(),
    ).toBe('#1');
    expect(
      fixture.nativeElement
        .querySelector('[data-testid="positions-history-zone-name"]')
        ?.textContent?.trim(),
    ).toBe('Zone One');
    expect(
      fixture.nativeElement
        .querySelector('[data-testid="positions-history-row-name"]')
        ?.textContent?.trim(),
    ).toBe('Row One');
    const delEmptyBtn: HTMLButtonElement | null = fixture.nativeElement.querySelector(
      '[data-testid="positions-history-delete-btn"]',
    );
    expect(delEmptyBtn).toBeTruthy();
    expect(delEmptyBtn?.disabled).toBe(false);
    delEmptyBtn?.click();
    fixture.detectChanges();
    expect(host.coordinator.deletePositionDialogVisible()).toBe(true);
    expect(host.coordinator.pendingDeletePosition()?.id).toBe('pos-1');
    host.coordinator.cancelDeletePosition();

    // Active occupied position detail hides Delete Position button
    host.coordinator.selectedPositionId.set('pos-2');
    host.coordinator.history.set({
      isPositionDeleted: false,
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
          plantId: 'plant-active-2',
          varietyId: 'var-1',
          varietyName: 'Variety One',
          lifecycleStatus: 'Active',
          plantingDate: '2025-01-01',
          statusEffectiveDate: '2025-01-01',
          statusReason: null,
          replacesPlantId: null,
        },
      ],
    });
    fixture.detectChanges();
    expect(
      fixture.nativeElement.querySelector('[data-testid="positions-history-delete-btn"]'),
    ).toBeNull();

    // Deleted position history shows Deleted badge + hides Delete, Replace & Relocate buttons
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
    expect(
      fixture.nativeElement.querySelector('[data-testid="positions-history-delete-btn"]'),
    ).toBeNull();
  });

  it('hides raw coordinate inputs and renders localized Save Position button label in relocate mode', async () => {
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('vi', { 'Save Position': 'Lưu vị trí' }, true);
    translate.use('vi');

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

    host.coordinator.openCorrectCoordinates('pos-1');
    fixture.detectChanges();

    expect(
      fixture.nativeElement.querySelector('[data-testid="positions-along-row-card"]'),
    ).toBeTruthy();
    expect(
      fixture.nativeElement.querySelector('[data-testid="positions-coord-lon-input"]'),
    ).toBeNull();
    expect(
      fixture.nativeElement.querySelector('[data-testid="positions-coord-lat-input"]'),
    ).toBeNull();
    const saveBtn: Element | null = fixture.nativeElement.querySelector(
      '[data-testid="positions-save-coords-btn"]',
    );
    expect(saveBtn?.textContent?.trim()).toBe('Lưu vị trí');
    expect(saveBtn?.getAttribute('aria-label')).toBe('Lưu vị trí');
  });

  it('emits positionsMutated + returnToRow after confirmConfigure and confirmDeletePosition, and emits positionsMutated + openHistory after saveCoordinates', async () => {
    const presenter = fixture.debugElement
      .query(By.directive(PositionsPanelPresenter))
      .injector.get(PositionsPanelPresenter);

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

    host.coordinator.openConfigure();
    host.coordinator.previewResponse.set({
      mode: 'Generate',
      count: 1,
      layoutSnapshotToken: 'snap-1',
      surplusCount: 0,
      surplusPositionIds: [],
      cannotRegenerateDueToPlants: false,
      cannotReduceDueToHistory: false,
      boundingBox: null,
      positions: [],
    });
    const confirmPromise = presenter.onConfirmConfigure();
    httpMock
      .expectOne('/api/orchards/orchard-1/zones/zone-1/rows/row-1/positions')
      .flush({ rowId: 'row-1', rowCount: 1, positions: [] });
    await vi.waitFor(() => {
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
    });
    await confirmPromise;
    expect(host.mutatedCount()).toBe(1);
    expect(host.returnToRowCalls()).toBe(1);

    const openHistorySpy = vi.spyOn(presenter.openHistory, 'emit');
    host.coordinator.openCorrectCoordinates('pos-1');
    const saveCoordsPromise = presenter.onSaveCoordinates();
    httpMock.expectOne('/api/orchards/orchard-1/zones/zone-1/rows/row-1/positions/pos-1').flush({});
    await vi.waitFor(() => {
      httpMock.expectOne('/api/orchards/orchard-1/zones/zone-1/rows/row-1/positions').flush({
        rowId: 'row-1',
        rowCount: 1,
        positions: [
          {
            id: 'pos-1',
            positionCode: 1,
            hasPlant: false,
            coordinates: { longitude: 106.1, latitude: 10.1 },
            rowVersion: 'rv-2',
          },
        ],
      });
    });
    await saveCoordsPromise;
    for (const vr of httpMock.match((r) => r.url.includes('/api/varieties'))) {
      vr.flush({
        items: [],
        metadata: { pageNumber: 1, pageSize: 100, totalCount: 0, totalPages: 0 },
      });
    }
    const histReq = httpMock.match('/api/plants/positions/pos-1/history');
    for (const r of histReq) {
      r.flush({
        plantCount: 0,
        location: {
          location: { type: 'Point', coordinates: [106.1, 10.1] },
          positionCode: 1,
          positionId: 'pos-1',
          rowId: 'row-1',
          rowName: 'Row One',
          zoneId: 'zone-1',
          zoneName: 'Zone One',
        },
        plants: [],
      });
    }
    expect(host.mutatedCount()).toBe(2);
    expect(openHistorySpy).toHaveBeenCalledWith('pos-1');

    host.coordinator.requestDeletePosition('pos-1');
    const deletePromise = presenter.onConfirmDeletePosition();
    httpMock
      .expectOne(
        (r) =>
          r.method === 'DELETE' &&
          r.url === '/api/orchards/orchard-1/zones/zone-1/rows/row-1/positions/pos-1',
      )
      .flush({ outcome: 'HardDeleted', newRowVersion: null });
    await vi.waitFor(() => {
      httpMock
        .expectOne('/api/orchards/orchard-1/zones/zone-1/rows/row-1/positions')
        .flush({ rowId: 'row-1', rowCount: 0, positions: [] });
    });
    await deletePromise;
    expect(host.mutatedCount()).toBe(3);
    expect(host.returnToRowCalls()).toBe(2);
  });

  it('collapses registration dependencies and links touched errors to the real status controls', async () => {
    const loaded = host.coordinator.setContext('orchard-1', 'zone-1', 'row-1');
    httpMock
      .expectOne('/api/orchards/orchard-1/zones/zone-1/rows/row-1/positions')
      .flush({ rowId: 'row-1', rowCount: 1, positions: [] });
    await loaded;
    host.coordinator.openRegister();
    httpMock
      .expectOne((req) => req.url.includes('/api/varieties'))
      .flush({
        items: [],
        metadata: { pageNumber: 1, pageSize: 200, totalCount: 0, totalPages: 0 },
      });
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    expect(root.querySelector('#positions-register-selection-fields')?.hasAttribute('inert')).toBe(
      true,
    );
    expect(root.querySelector('#positions-register-status-fields')?.hasAttribute('inert')).toBe(
      true,
    );
    host.coordinator.onRegisterInitialStatusChange('Dead');
    await fixture.whenStable();
    expect(root.querySelector('#positions-register-status-fields')?.hasAttribute('inert')).toBe(
      false,
    );
    expect(root.querySelector('#positions-reg-status-reason-error')).toBeNull();
    await host.coordinator.submitRegister();
    await fixture.whenStable();
    const reason = root.querySelector<HTMLTextAreaElement>('#positions-reg-status-reason');
    const date = root.querySelector<HTMLInputElement>('#positions-reg-effective-date');
    expect(reason?.getAttribute('aria-describedby')).toBe('positions-reg-status-reason-error');
    expect(reason?.getAttribute('aria-invalid')).toBe('true');
    expect(date?.getAttribute('aria-describedby')).toBe('positions-reg-effective-date-error');
    expect(root.querySelector('#positions-reg-effective-date-error')).not.toBeNull();
    host.coordinator.onRegisterInitialStatusChange('Active');
    await fixture.whenStable();
    expect(root.querySelector('#positions-register-status-fields')?.hasAttribute('inert')).toBe(
      true,
    );
    expect(reason?.getAttribute('aria-describedby')).toBeNull();
    expect(reason?.getAttribute('aria-invalid')).toBeNull();
    expect(root.querySelector('#positions-reg-status-reason-error')).toBeNull();
    expect(root.querySelector('#positions-reg-effective-date-error')).toBeNull();
    host.coordinator.onRegisterModeChange('SelectedPositions');
    await host.coordinator.submitRegister();
    await fixture.whenStable();
    expect(
      root.querySelector('[aria-describedby="positions-register-selection-error"]'),
    ).not.toBeNull();
    expect(root.querySelector('#positions-register-selection-error')).not.toBeNull();
    host.coordinator.onRegisterModeChange('AllEmptyInRow');
    await fixture.whenStable();
    expect(root.querySelector('#positions-register-selection-fields')?.hasAttribute('inert')).toBe(
      true,
    );
    expect(root.querySelector('#positions-register-selection-error')).toBeNull();
    httpMock.expectNone((req) => req.method === 'POST');
  });
});
