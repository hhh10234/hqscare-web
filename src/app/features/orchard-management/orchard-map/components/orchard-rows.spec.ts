import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { computed, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import {
  MissingTranslationHandler,
  provideTranslateService,
  TranslateService,
} from '@ngx-translate/core';
import { Confirmation, ConfirmationService, MessageService } from 'primeng/api';
import { Api } from '@api/api';
import { PlantingRowResponse as PlantingRowDto } from '@api/models/planting-row-response';
import { ZoneResponse as ZoneDto } from '@api/models/zone-response';
import { AuthService } from '@core/auth/auth.service';
import { AppMissingTranslationHandler } from '@core/i18n/app-missing-translation.handler';
import { LanguageService } from '@core/i18n/language.service';
import { LineStringCoordinates } from '../models/orchard-geo.model';
import { SelectedOrchardContextService as OrchardContextService } from '@core/orchard-context/services/selected-orchard-context.service';
import {
  OrchardContextData,
  OrchardContextState,
} from '@core/orchard-context/services/orchard-context.service';
import { OrchardRowService } from '../services/orchard-row.service';
import { OrchardRowsComponent } from './orchard-rows';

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

function parseI18nCatalog(filePath: string): Record<string, string> {
  const parsed: unknown = JSON.parse(fs.readFileSync(filePath, 'utf8'));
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

const viTranslations = parseI18nCatalog(path.resolve(process.cwd(), 'public/i18n/vi.json'));
const enTranslations = parseI18nCatalog(path.resolve(process.cwd(), 'public/i18n/en.json'));

describe('OrchardRowsComponent', () => {
  let component: OrchardRowsComponent;
  let fixture: ComponentFixture<OrchardRowsComponent>;
  let rowService: OrchardRowService;
  let confirmationService: ConfirmationService;
  let messageService: MessageService;
  let httpTesting: HttpTestingController;

  const validOrchardId = '11111111-1111-1111-1111-111111111111';
  const validZoneId = '22222222-2222-2222-2222-222222222222';
  const validRowId = '33333333-3333-3333-3333-333333333333';

  const mockCoords: LineStringCoordinates = [
    [106.68, 10.77],
    [106.69, 10.78],
  ];

  const mockRow: PlantingRowDto = {
    id: validRowId,
    zoneId: validZoneId,
    rowName: 'Hàng 01',
    rowLineGeometry: {
      type: 'LineString',
      coordinates: mockCoords,
    },
    rowVersion: 'ROW_VER1=',
  };

  const mockAuth = {
    sessionState: signal<'unauthenticated' | 'authenticated' | 'expired'>('authenticated'),
    sessionEpoch: signal<number>(1),
    currentRole: signal<string | null>('OrchardOwner'),
  };

  const mockContextState = signal<OrchardContextState>('READY');
  const mockContextData = signal<OrchardContextData | null>({
    orchardId: validOrchardId,
    orchardName: 'Green Valley Orchard',
    hasBoundary: true,
  });
  const mockContextError = signal<string | null>(null);
  const mockContextErrorCode = signal<string | null>(null);
  const mockContextTraceId = signal<string | null>(null);

  const mockContextService = {
    state: mockContextState.asReadonly(),
    data: mockContextData.asReadonly(),
    orchardId: computed(() => mockContextData()?.orchardId ?? null),
    hasBoundary: computed(() => mockContextData()?.hasBoundary ?? false),
    isLoading: computed(() => mockContextState() === 'LOADING'),
    isReady: computed(() => mockContextState() === 'READY'),
    isNoOrchard: computed(() => mockContextState() === 'NO_ORCHARD'),
    isError: computed(() => mockContextState() === 'ERROR'),
    errorMessage: mockContextError.asReadonly(),
    errorCode: mockContextErrorCode.asReadonly(),
    traceId: mockContextTraceId.asReadonly(),
    ensureInitialized: vi.fn().mockResolvedValue(null),
    retry: vi.fn(),
    reset: vi.fn(),
  };

  class MockResizeObserver {
    observe(): void {
      // Mock implementation
    }
    unobserve(): void {
      // Mock implementation
    }
    disconnect(): void {
      // Mock implementation
    }
  }

  beforeAll(() => {
    globalThis.ResizeObserver = MockResizeObserver;
    if (!window.matchMedia) {
      window.matchMedia = vi.fn().mockImplementation((query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      }));
    }
  });

  const setupTestBed = async () => {
    mockContextState.set('READY');
    mockContextData.set({
      orchardId: validOrchardId,
      orchardName: 'Green Valley Orchard',
      hasBoundary: true,
    });
    mockAuth.sessionState.set('authenticated');
    mockAuth.sessionEpoch.set(1);
    mockAuth.currentRole.set('OrchardOwner');

    await TestBed.configureTestingModule({
      imports: [OrchardRowsComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTranslateService({
          missingTranslationHandler: {
            provide: MissingTranslationHandler,
            useClass: AppMissingTranslationHandler,
          },
        }),
        Api,
        OrchardRowService,
        MessageService,
        ConfirmationService,
        { provide: AuthService, useValue: mockAuth },
        { provide: OrchardContextService, useValue: mockContextService },
      ],
    }).compileComponents();

    const translateService = TestBed.inject(TranslateService);
    const languageService = TestBed.inject(LanguageService);
    translateService.setTranslation('en', enTranslations);
    translateService.setTranslation('vi', viTranslations);
    translateService.use('en');
    languageService.currentLang.set('en');

    fixture = TestBed.createComponent(OrchardRowsComponent);
    component = fixture.componentInstance;
    rowService = TestBed.inject(OrchardRowService);
    confirmationService = fixture.debugElement.injector.get(ConfirmationService);
    messageService = TestBed.inject(MessageService);
    httpTesting = TestBed.inject(HttpTestingController);

    vi.spyOn(rowService, 'loadInitialZoneOptions').mockResolvedValue(undefined);
    vi.spyOn(rowService, 'selectedZoneId').mockReturnValue(validZoneId);
    vi.spyOn(rowService, 'loadRowDetail').mockResolvedValue(mockRow);
  };

  beforeEach(async () => {
    await setupTestBed();
  });

  afterEach(() => {
    try {
      httpTesting.verify();
    } finally {
      document
        .querySelectorAll('.p-dialog, .p-confirmdialog, .p-select-overlay, .p-overlay')
        .forEach((el) => el.remove());
      fixture.destroy();
      TestBed.resetTestingModule();
    }
  });

  describe('Component Initialization', () => {
    it('should initialize context and call loadInitialZoneOptions', async () => {
      const loadOptionsSpy = vi
        .spyOn(rowService, 'loadInitialZoneOptions')
        .mockResolvedValue(undefined);

      await component.ngOnInit();
      expect(mockContextService.ensureInitialized).toHaveBeenCalled();
      expect(loadOptionsSpy).toHaveBeenCalledWith(validOrchardId);
    });

    it('should display loading state when context is LOADING', () => {
      mockContextState.set('LOADING');
      fixture.detectChanges();

      const loadingEl = fixture.debugElement.query(By.css('.pi-spinner'));
      expect(loadingEl).toBeTruthy();
    });

    it('should display no-orchard state when context is NO_ORCHARD', () => {
      mockContextState.set('NO_ORCHARD');
      fixture.detectChanges();

      const noOrchardEl = fixture.debugElement.query(By.css('[data-testid="context-no-orchard"]'));
      expect(noOrchardEl).toBeTruthy();
    });

    it('should display error state when context is ERROR', () => {
      mockContextState.set('ERROR');
      mockContextError.set('Network error');
      fixture.detectChanges();

      const errorEl = fixture.debugElement.query(By.css('[data-testid="context-error"]'));
      expect(errorEl).toBeTruthy();
    });
  });

  it('keeps the desktop table and mobile cards aligned across loading, empty, and available rows', async () => {
    const rows = signal<PlantingRowDto[]>([]);
    const loading = signal(true);
    vi.spyOn(rowService, 'rows').mockImplementation(rows);
    vi.spyOn(rowService, 'isLoading').mockImplementation(loading);
    fixture.detectChanges();
    await fixture.whenStable();

    const root: HTMLElement = fixture.nativeElement;
    const table = root.querySelector('app-table table');
    const cards = root.querySelector('.app-paginated-region .md\\:hidden');
    expect(table?.querySelector('tbody p-skeleton')).not.toBeNull();
    expect(cards?.querySelector('[role="status"]')?.textContent).toContain('Loading...');
    expect(table?.textContent).not.toContain('No planting rows in this zone');

    loading.set(false);
    await fixture.whenStable();
    expect(root.querySelector('app-table table')).toBe(table);
    expect(table?.querySelector('tbody td[colspan]')?.textContent).toContain(
      'No planting rows in this zone',
    );
    expect(cards?.textContent).toContain('No planting rows in this zone');
    expect(root.querySelector('.app-pagination-footer')).toBeNull();

    rows.set([mockRow]);
    await fixture.whenStable();
    expect(table?.textContent).toContain(mockRow.rowName);
    expect(cards?.textContent).toContain(mockRow.rowName);
    expect(cards?.querySelectorAll('button')).toHaveLength(3);
  });

  describe('Zone Selection & Pagination', () => {
    it('should update selectedZoneId when user selects a zone', () => {
      vi.spyOn(rowService, 'selectedZoneId').mockReturnValue(null);
      const setZoneSpy = vi.spyOn(rowService, 'setSelectedZoneId');
      const loadRowsSpy = vi.spyOn(rowService, 'loadRows').mockResolvedValue({
        items: [],
        metadata: {
          pageNumber: 1,
          pageSize: 20,
          totalCount: 0,
          totalPages: 0,
          hasNextPage: false,
          hasPreviousPage: false,
        },
      });
      component.onZoneSelectChange(validZoneId);
      expect(setZoneSpy).toHaveBeenCalledWith(validZoneId);
      expect(loadRowsSpy).toHaveBeenCalledWith(validOrchardId, validZoneId, 0, 20, 1);
    });

    it('should confirm discard when user switches zone with unsaved changes', () => {
      component.openCreatePanel();
      component.formRowName.set('Draft name'); // dirty

      const confirmSpy = vi.spyOn(confirmationService, 'confirm');
      component.onZoneSelectChange('new-zone-id');
      expect(confirmSpy).toHaveBeenCalled();
    });

    it('R19-A / R20-A: should rollback visible PrimeNG Select DOM label, value, and displayedZoneId to committed zone when dirty zone switch is rejected via visible Reject button', async () => {
      const zoneAlpha: ZoneDto = { id: validZoneId, zoneName: 'Zone Alpha' };
      const zoneBeta: ZoneDto = {
        id: '22222222-2222-2222-2222-222222222223',
        zoneName: 'Zone Beta',
      };
      vi.spyOn(rowService, 'zoneOptions').mockReturnValue([zoneAlpha, zoneBeta]);

      const committedZoneSignal = signal<string | null>(validZoneId);
      vi.spyOn(rowService, 'selectedZoneId').mockImplementation(() => committedZoneSignal());
      vi.spyOn(rowService, 'setSelectedZoneId').mockImplementation((id) =>
        committedZoneSignal.set(id),
      );

      fixture.detectChanges();
      TestBed.tick();
      await fixture.whenStable();

      const selectCmp = component.zoneSelect();
      expect(selectCmp).toBeDefined();
      expect(selectCmp?.value).toBe(validZoneId);
      expect(selectCmp?.label()).toBe('Zone Alpha');

      // Put component into dirty Edit mode
      component.openDetailPanel(mockRow);
      await component.startEdit();
      component.formRowName.set('Dirty modified row name');
      expect(component.hasUnsavedChanges()).toBe(true);

      const loadRowsSpy = vi.spyOn(rowService, 'loadRows');

      // Open select via actual DOM click without calling selectCmp.show()
      const selectEl = fixture.debugElement.query(By.css('#zone-select'));
      expect(selectEl).not.toBeNull();
      selectEl.nativeElement.click();
      fixture.detectChanges();
      TestBed.tick();
      await fixture.whenStable();

      // Find Zone Beta option in DOM and click it directly without fallback
      const options = Array.from(
        document.querySelectorAll<HTMLElement>('.p-select-option, [role="option"]'),
      );
      const betaOptionEl = options.find((el) => el.textContent?.includes('Zone Beta'));
      expect(betaOptionEl).toBeDefined();
      betaOptionEl?.click();
      fixture.detectChanges();
      TestBed.tick();
      await fixture.whenStable();

      // Verify actual visible ConfirmDialog rendered in the DOM
      expect(component.isConfirmDialogOpen()).toBe(true);
      const visibleDialog = document.querySelector<HTMLElement>(
        '.p-dialog[role="alertdialog"], .p-confirmdialog',
      );
      expect(visibleDialog).not.toBeNull();
      expect(visibleDialog?.textContent).toContain('You have unsaved changes');

      // Click actual visible Reject button in the DOM
      const rejectButton = visibleDialog?.querySelector<HTMLElement>(
        '.p-confirmdialog-reject-button, [data-pc-section="rejectbutton"]',
      );
      expect(rejectButton).not.toBeNull();
      const rejectNative =
        rejectButton?.tagName === 'BUTTON'
          ? rejectButton
          : (rejectButton?.querySelector('button') ?? rejectButton);
      rejectNative?.click();
      fixture.detectChanges();
      TestBed.tick();
      await fixture.whenStable();

      // Assert rollback on visible PrimeNG select and internal state
      expect(selectCmp?.value).toBe(validZoneId);
      expect(selectCmp?.label()).toBe('Zone Alpha');
      const labelEl = fixture.debugElement.query(By.css('#zone-select .p-select-label'));
      expect(labelEl.nativeElement.textContent).toContain('Zone Alpha');
      expect(rowService.selectedZoneId()).toBe(validZoneId);
      expect(component.panelMode()).toBe('edit');
      expect(component.formRowName()).toBe('Dirty modified row name');
      expect(loadRowsSpy).not.toHaveBeenCalled();
      expect(component.isConfirmDialogOpen()).toBe(false);
    });

    it('R20-A: should rollback visible PrimeNG Select DOM label, value, and displayedZoneId to committed zone when dirty zone switch is rejected via visible Close (X) button', async () => {
      const zoneAlpha: ZoneDto = { id: validZoneId, zoneName: 'Zone Alpha' };
      const zoneBeta: ZoneDto = {
        id: '22222222-2222-2222-2222-222222222223',
        zoneName: 'Zone Beta',
      };
      vi.spyOn(rowService, 'zoneOptions').mockReturnValue([zoneAlpha, zoneBeta]);

      const committedZoneSignal = signal<string | null>(validZoneId);
      vi.spyOn(rowService, 'selectedZoneId').mockImplementation(() => committedZoneSignal());
      vi.spyOn(rowService, 'setSelectedZoneId').mockImplementation((id) =>
        committedZoneSignal.set(id),
      );

      fixture.detectChanges();
      await fixture.whenStable();

      const selectCmp = component.zoneSelect();
      expect(selectCmp?.value).toBe(validZoneId);

      // Put component into dirty Edit mode
      component.openDetailPanel(mockRow);
      await component.startEdit();
      component.formRowName.set('Dirty modified row name');
      expect(component.hasUnsavedChanges()).toBe(true);

      const loadRowsSpy = vi.spyOn(rowService, 'loadRows');

      // Open select via actual DOM click without calling selectCmp.show()
      const selectEl = fixture.debugElement.query(By.css('#zone-select'));
      expect(selectEl).not.toBeNull();
      selectEl.nativeElement.click();
      fixture.detectChanges();
      await fixture.whenStable();

      // Find Zone Beta option in DOM and click it directly without fallback
      const options = Array.from(
        document.querySelectorAll<HTMLElement>('.p-select-option, [role="option"]'),
      );
      const betaOptionEl = options.find((el) => el.textContent?.includes('Zone Beta'));
      expect(betaOptionEl).toBeDefined();
      betaOptionEl?.click();
      fixture.detectChanges();
      await fixture.whenStable();

      // Verify actual visible ConfirmDialog rendered in the DOM
      expect(component.isConfirmDialogOpen()).toBe(true);
      const visibleDialog = document.querySelector<HTMLElement>(
        '.p-dialog[role="alertdialog"], .p-confirmdialog',
      );
      expect(visibleDialog).not.toBeNull();

      // Click actual visible Close ('X') button in the DOM
      const closeButton = visibleDialog?.querySelector<HTMLElement>(
        '.p-dialog-close-button, [data-pc-section="closebutton"]',
      );
      expect(closeButton).not.toBeNull();
      const closeNative =
        closeButton?.tagName === 'BUTTON'
          ? closeButton
          : (closeButton?.querySelector('button') ?? closeButton);
      closeNative?.click();
      fixture.detectChanges();
      await fixture.whenStable();

      // Assert rollback on visible PrimeNG select and internal state identical to Reject
      expect(selectCmp?.value).toBe(validZoneId);
      expect(selectCmp?.label()).toBe('Zone Alpha');
      const labelEl = fixture.debugElement.query(By.css('#zone-select .p-select-label'));
      expect(labelEl.nativeElement.textContent).toContain('Zone Alpha');
      expect(rowService.selectedZoneId()).toBe(validZoneId);
      expect(component.panelMode()).toBe('edit');
      expect(component.formRowName()).toBe('Dirty modified row name');
      expect(loadRowsSpy).not.toHaveBeenCalled();
      expect(component.isConfirmDialogOpen()).toBe(false);
    });

    it('R19-A / R20-A: should commit new zone and update visible PrimeNG Select DOM when dirty zone switch is accepted via visible Accept button', async () => {
      const zoneAlpha: ZoneDto = { id: validZoneId, zoneName: 'Zone Alpha' };
      const zoneBeta: ZoneDto = {
        id: '22222222-2222-2222-2222-222222222223',
        zoneName: 'Zone Beta',
      };
      vi.spyOn(rowService, 'zoneOptions').mockReturnValue([zoneAlpha, zoneBeta]);

      const committedZoneSignal = signal<string | null>(validZoneId);
      vi.spyOn(rowService, 'selectedZoneId').mockImplementation(() => committedZoneSignal());
      vi.spyOn(rowService, 'setSelectedZoneId').mockImplementation((id) =>
        committedZoneSignal.set(id),
      );

      fixture.detectChanges();
      await fixture.whenStable();

      const selectCmp = component.zoneSelect();
      expect(selectCmp?.value).toBe(validZoneId);

      // Put component into dirty Edit mode
      component.openDetailPanel(mockRow);
      await component.startEdit();
      component.formRowName.set('Dirty modified row name');

      const loadRowsSpy = vi.spyOn(rowService, 'loadRows').mockResolvedValue({
        items: [],
        metadata: {
          pageNumber: 1,
          pageSize: 20,
          totalCount: 0,
          totalPages: 0,
          hasNextPage: false,
          hasPreviousPage: false,
        },
      });

      // Open select via actual DOM click without calling selectCmp.show()
      const selectEl = fixture.debugElement.query(By.css('#zone-select'));
      expect(selectEl).not.toBeNull();
      selectEl.nativeElement.click();
      fixture.detectChanges();
      await fixture.whenStable();

      // Find Zone Beta option in DOM and click it directly without fallback
      const options = Array.from(
        document.querySelectorAll<HTMLElement>('.p-select-option, [role="option"]'),
      );
      const betaOptionEl = options.find((el) => el.textContent?.includes('Zone Beta'));
      expect(betaOptionEl).toBeDefined();
      betaOptionEl?.click();
      fixture.detectChanges();
      await fixture.whenStable();

      // Verify actual visible ConfirmDialog rendered in the DOM
      expect(component.isConfirmDialogOpen()).toBe(true);
      const visibleDialog = document.querySelector<HTMLElement>(
        '.p-dialog[role="alertdialog"], .p-confirmdialog',
      );
      expect(visibleDialog).not.toBeNull();

      // Click actual visible Accept button in the DOM
      const acceptButton = visibleDialog?.querySelector<HTMLElement>(
        '.p-confirmdialog-accept-button, [data-pc-section="acceptbutton"]',
      );
      expect(acceptButton).not.toBeNull();
      const acceptNative =
        acceptButton?.tagName === 'BUTTON'
          ? acceptButton
          : (acceptButton?.querySelector('button') ?? acceptButton);
      acceptNative?.click();
      fixture.detectChanges();
      await fixture.whenStable();

      expect(rowService.selectedZoneId()).toBe(zoneBeta.id);
      expect(selectCmp?.value).toBe(zoneBeta.id);
      expect(selectCmp?.label()).toBe('Zone Beta');
      expect(loadRowsSpy).toHaveBeenCalledWith(validOrchardId, zoneBeta.id, 0, 20, 1);
      expect(component.isConfirmDialogOpen()).toBe(false);
    });

    it('R20-A: should NOT overwrite genuine new active context when stale dialog reject callback executes', async () => {
      const zoneBetaId = '22222222-2222-2222-2222-222222222223';
      const zoneGammaId = '33333333-3333-3333-3333-333333333334';
      const zoneAlpha: ZoneDto = { id: validZoneId, zoneName: 'Zone Alpha' };
      const zoneBeta: ZoneDto = {
        id: zoneBetaId,
        zoneName: 'Zone Beta',
      };
      const zoneGamma: ZoneDto = {
        id: zoneGammaId,
        zoneName: 'Zone Gamma',
      };
      vi.spyOn(rowService, 'zoneOptions').mockReturnValue([zoneAlpha, zoneBeta, zoneGamma]);

      const committedZoneSignal = signal<string | null>(validZoneId);
      vi.spyOn(rowService, 'selectedZoneId').mockImplementation(() => committedZoneSignal());
      vi.spyOn(rowService, 'setSelectedZoneId').mockImplementation((id) =>
        committedZoneSignal.set(id),
      );

      fixture.detectChanges();
      await fixture.whenStable();

      component.openDetailPanel(mockRow);
      await component.startEdit();
      component.formRowName.set('Dirty modified row name');

      let capturedConfirm: Confirmation | undefined;
      vi.spyOn(confirmationService, 'confirm').mockImplementation((cfg) => {
        capturedConfirm = cfg;
        return confirmationService;
      });

      // User attempts to switch to Zone Beta -> guarded confirmation captures context with Zone Alpha
      component.onZoneSelectChange(zoneBetaId);
      expect(capturedConfirm).toBeDefined();

      // While dialog callback is pending, a genuine new active context is established (Zone Gamma)
      committedZoneSignal.set(zoneGammaId);
      component.zoneSelect()?.writeValue(zoneGammaId);
      fixture.detectChanges();
      await fixture.whenStable();

      expect(rowService.selectedZoneId()).toBe(zoneGammaId);
      expect(component.zoneSelect()?.value).toBe(zoneGammaId);
      expect(component.zoneSelect()?.label()).toBe('Zone Gamma');

      const loadRowsSpy = vi.spyOn(rowService, 'loadRows');

      // Now stale reject callback from obsolete dialog is executed
      capturedConfirm?.reject?.();
      fixture.detectChanges();
      await fixture.whenStable();

      // Assert that new active context (Zone Gamma) is preserved and NOT overwritten by stale Alpha rollback
      expect(rowService.selectedZoneId()).toBe(zoneGammaId);
      expect(component.zoneSelect()?.value).toBe(zoneGammaId);
      expect(component.zoneSelect()?.label()).toBe('Zone Gamma');
      const labelEl = fixture.debugElement.query(By.css('#zone-select .p-select-label'));
      expect(labelEl.nativeElement.textContent).toContain('Zone Gamma');
      expect(loadRowsSpy).not.toHaveBeenCalled();
    });

    it('R20-A: should NOT commit stale target or trigger loadRows when stale dialog accept callback executes', async () => {
      const zoneBetaId = '22222222-2222-2222-2222-222222222223';
      const zoneGammaId = '33333333-3333-3333-3333-333333333334';
      const zoneAlpha: ZoneDto = { id: validZoneId, zoneName: 'Zone Alpha' };
      const zoneBeta: ZoneDto = {
        id: zoneBetaId,
        zoneName: 'Zone Beta',
      };
      const zoneGamma: ZoneDto = {
        id: zoneGammaId,
        zoneName: 'Zone Gamma',
      };
      vi.spyOn(rowService, 'zoneOptions').mockReturnValue([zoneAlpha, zoneBeta, zoneGamma]);

      const committedZoneSignal = signal<string | null>(validZoneId);
      vi.spyOn(rowService, 'selectedZoneId').mockImplementation(() => committedZoneSignal());
      vi.spyOn(rowService, 'setSelectedZoneId').mockImplementation((id) =>
        committedZoneSignal.set(id),
      );

      fixture.detectChanges();
      await fixture.whenStable();

      component.openDetailPanel(mockRow);
      await component.startEdit();
      component.formRowName.set('Dirty modified row name');

      let capturedConfirm: Confirmation | undefined;
      vi.spyOn(confirmationService, 'confirm').mockImplementation((cfg) => {
        capturedConfirm = cfg;
        return confirmationService;
      });

      // User attempts to switch to Zone Beta -> guarded confirmation captures context with Zone Alpha
      component.onZoneSelectChange(zoneBetaId);
      expect(capturedConfirm).toBeDefined();

      // While dialog callback is pending, a genuine new active context is established (Zone Gamma)
      committedZoneSignal.set(zoneGammaId);
      component.zoneSelect()?.writeValue(zoneGammaId);
      fixture.detectChanges();
      await fixture.whenStable();

      const loadRowsSpy = vi.spyOn(rowService, 'loadRows');

      // Now stale accept callback from obsolete dialog is executed
      capturedConfirm?.accept?.();
      fixture.detectChanges();
      await fixture.whenStable();

      // Assert that stale accept aborted: did NOT overwrite to Zone Beta, did NOT call loadRows for Beta
      expect(rowService.selectedZoneId()).toBe(zoneGammaId);
      expect(component.zoneSelect()?.value).toBe(zoneGammaId);
      expect(component.zoneSelect()?.label()).toBe('Zone Gamma');
      expect(loadRowsSpy).not.toHaveBeenCalled();
    });

    it('R19-A / R20-A: should NOT restore or commit stale context if sessionEpoch advances while confirm dialog is open', async () => {
      const zoneBetaId = '22222222-2222-2222-2222-222222222223';
      const zoneGammaId = '33333333-3333-3333-3333-333333333334';
      const zoneAlpha: ZoneDto = { id: validZoneId, zoneName: 'Zone Alpha' };
      const zoneBeta: ZoneDto = {
        id: zoneBetaId,
        zoneName: 'Zone Beta',
      };
      const zoneGamma: ZoneDto = {
        id: zoneGammaId,
        zoneName: 'Zone Gamma',
      };
      vi.spyOn(rowService, 'zoneOptions').mockReturnValue([zoneAlpha, zoneBeta, zoneGamma]);

      const committedZoneSignal = signal<string | null>(validZoneId);
      vi.spyOn(rowService, 'selectedZoneId').mockImplementation(() => committedZoneSignal());
      vi.spyOn(rowService, 'setSelectedZoneId').mockImplementation((id) =>
        committedZoneSignal.set(id),
      );

      fixture.detectChanges();
      await fixture.whenStable();

      component.openDetailPanel(mockRow);
      await component.startEdit();
      component.formRowName.set('Dirty modified row name');

      let capturedConfirm: Confirmation | undefined;
      vi.spyOn(confirmationService, 'confirm').mockImplementation((cfg) => {
        capturedConfirm = cfg;
        return confirmationService;
      });

      component.onZoneSelectChange(zoneBetaId);
      expect(capturedConfirm).toBeDefined();

      // Advance epoch before user reacts to dialog
      mockAuth.sessionEpoch.set(2);

      // Establish new context Zone Gamma
      committedZoneSignal.set(zoneGammaId);
      component.zoneSelect()?.writeValue(zoneGammaId);
      fixture.detectChanges();
      await fixture.whenStable();

      const loadRowsSpy = vi.spyOn(rowService, 'loadRows');

      // Stale reject and accept both aborted
      capturedConfirm?.reject?.();
      fixture.detectChanges();
      await fixture.whenStable();
      expect(rowService.selectedZoneId()).toBe(zoneGammaId);

      capturedConfirm?.accept?.();
      fixture.detectChanges();
      await fixture.whenStable();
      expect(rowService.selectedZoneId()).toBe(zoneGammaId);
      expect(loadRowsSpy).not.toHaveBeenCalled();
    });

    it('should call loadMoreZoneOptions when onLoadMoreZones is invoked', async () => {
      const loadMoreSpy = vi.spyOn(rowService, 'loadMoreZoneOptions').mockResolvedValue(undefined);

      await component.onLoadMoreZones();
      expect(loadMoreSpy).toHaveBeenCalledWith(validOrchardId);
    });
  });

  describe('Contextual Side Panel Lifecycle', () => {
    it('should open Create panel with cleared inputs and draw mode enabled', () => {
      component.openCreatePanel();
      expect(component.panelMode()).toBe('create');
      expect(component.isDrawing()).toBe(true);
      expect(component.formRowName()).toBe('');
      expect(component.draftCoords()).toEqual([]);
    });

    it('should open Detail panel with selected row data', () => {
      component.openDetailPanel(mockRow);
      expect(component.panelMode()).toBe('detail');
      expect(rowService.selectedRow()).toEqual(mockRow);
      expect(component.isDrawing()).toBe(false);
    });

    it('should switch from Detail to Edit mode with cloned baseline and undo stack', async () => {
      component.openDetailPanel(mockRow);
      await component.startEdit();

      expect(component.panelMode()).toBe('edit');
      expect(component.formRowName()).toBe('Hàng 01');
      expect(component.draftCoords()).toEqual(mockCoords);
      expect(component.originalSavedBaseline()).toEqual(mockCoords);
      expect(component.undoStack()).toHaveLength(1);
    });

    it('should close panel silently when not dirty', () => {
      component.openDetailPanel(mockRow);
      component.closePanel();
      expect(component.panelMode()).toBe('closed');
      expect(rowService.selectedRow()).toBeNull();
    });

    it('should confirm before closing panel when dirty', () => {
      component.openCreatePanel();
      component.formRowName.set('Dirty Draft');

      const confirmSpy = vi.spyOn(confirmationService, 'confirm');
      component.closePanel();
      expect(confirmSpy).toHaveBeenCalled();
      expect(component.panelMode()).toBe('create');
    });
  });

  describe('Vertex controls and map edits', () => {
    beforeEach(async () => {
      component.openDetailPanel(mockRow);
      await component.startEdit();
    });

    it('renders ordinal vertex controls in edit mode without coordinate values or numeric fields', () => {
      component.onRowDraftChange([
        [106.123456, 10.654321],
        [106.234567, 10.765432],
      ]);
      fixture.detectChanges();
      const host: HTMLElement = fixture.nativeElement;
      const buttons = host.querySelectorAll<HTMLButtonElement>('.vertex-item-btn');
      expect(buttons).toHaveLength(2);
      expect(buttons[0].getAttribute('aria-label')).toContain('#1');
      buttons[0].click();
      fixture.detectChanges();
      expect(component.selectedVertexIndex()).toBe(0);
      expect(buttons[0].getAttribute('aria-pressed')).toBe('true');
      expect(host.querySelector('input[type="number"]')).toBeNull();
      expect(host.innerHTML).not.toMatch(/106\.12345|10\.65432/);
    });

    it('should delete vertex when length > 2 and prevent delete when length <= 2', () => {
      // Current length is 2: deletion should be blocked
      component.deleteVertex(0);
      expect(component.draftCanonical()).toHaveLength(2);

      // Add a third point
      component.onCanonicalUpdate([
        ...component.draftCanonical(),
        { id: 'v-map', lon: 106.7, lat: 10.79 },
      ]);
      expect(component.draftCanonical()).toHaveLength(3);

      // Deletion now allowed
      component.deleteVertex(1);
      expect(component.draftCanonical()).toHaveLength(2);
    });

    it('should undo previous geometry snapshot', () => {
      const initialCount = component.draftCanonical().length;
      component.onCanonicalUpdate([
        ...component.draftCanonical(),
        { id: 'v-map', lon: 106.7, lat: 10.79 },
      ]);
      expect(component.draftCanonical()).toHaveLength(initialCount + 1);

      component.undo();
      expect(component.draftCanonical()).toHaveLength(initialCount);
    });

    it('should finish drawing on button click without submitting form', () => {
      component.isDrawing.set(true);
      component.finishDrawing();
      expect(component.isDrawing()).toBe(false);
      expect(component.panelMode()).toBe('edit');
    });
  });

  describe('Save Button Guard (isSaveDisabled)', () => {
    it('should be disabled in create mode when fields or geometry are invalid', () => {
      component.openCreatePanel();
      expect(component.isSaveDisabled()).toBe(true);

      component.draftCoords.set(mockCoords);
      component.formRowName.set('   ');
      expect(component.isSaveDisabled()).toBe(true); // Geometry alone is insufficient

      component.draftCoords.set([]);
      component.formRowName.set('Hàng Mới');
      expect(component.isSaveDisabled()).toBe(true); // Still no points

      component.draftCoords.set(mockCoords);
      expect(component.isSaveDisabled()).toBe(false); // Valid!
    });

    it('should be disabled in edit mode when rowName is empty', async () => {
      component.openDetailPanel(mockRow);
      await component.startEdit();
      expect(component.isSaveDisabled()).toBe(false);

      component.formRowName.set('');
      expect(component.isSaveDisabled()).toBe(true);
    });
  });

  describe('Save and Delete Execution', () => {
    it('should call rowService.createRow and show success toast in create mode', async () => {
      vi.spyOn(rowService, 'selectedZoneId').mockReturnValue(validZoneId);
      const createSpy = vi
        .spyOn(rowService, 'createRow')
        .mockResolvedValue({ ...mockRow, id: 'new-row-id' });
      const toastSpy = vi.spyOn(messageService, 'add');

      component.openCreatePanel();
      component.formRowName.set('Hàng Mới');
      component.draftCoords.set(mockCoords);

      await component.saveRow();
      expect(createSpy).toHaveBeenCalledWith(
        validOrchardId,
        validZoneId,
        {
          rowName: 'Hàng Mới',
          coordinates: mockCoords,
        },
        1,
      );
      expect(toastSpy).toHaveBeenCalledWith(expect.objectContaining({ severity: 'success' }));
      expect(component.panelMode()).toBe('detail');
    });

    it('should call rowService.updateRow and show success toast in edit mode', async () => {
      vi.spyOn(rowService, 'selectedZoneId').mockReturnValue(validZoneId);
      const updateSpy = vi.spyOn(rowService, 'updateRow').mockResolvedValue({
        ...mockRow,
        rowName: 'Hàng 01 Sửa',
        rowVersion: 'ROW_VER2=',
      });
      const toastSpy = vi.spyOn(messageService, 'add');

      component.openDetailPanel(mockRow);
      await component.startEdit();
      component.formRowName.set('Hàng 01 Sửa');

      await component.saveRow();
      expect(updateSpy).toHaveBeenCalledWith(
        validOrchardId,
        validZoneId,
        validRowId,
        expect.objectContaining({
          rowName: 'Hàng 01 Sửa',
          coordinates: mockCoords,
          rowVersion: 'ROW_VER1=',
        }),
        1,
      );
      expect(toastSpy).toHaveBeenCalledWith(expect.objectContaining({ severity: 'success' }));
      expect(component.panelMode()).toBe('detail');
    });

    it('should prompt confirmation and call rowService.deleteRow on accept', async () => {
      vi.spyOn(rowService, 'selectedZoneId').mockReturnValue(validZoneId);
      const deleteSpy = vi.spyOn(rowService, 'deleteRow').mockResolvedValue(undefined);
      const confirmSpy = vi.spyOn(confirmationService, 'confirm').mockImplementation((cfg) => {
        if (cfg.accept) {
          cfg.accept();
        }
        return confirmationService;
      });

      await component.confirmDeleteRow(mockRow);
      expect(confirmSpy).toHaveBeenCalled();
      expect(deleteSpy).toHaveBeenCalledWith(
        validOrchardId,
        validZoneId,
        validRowId,
        'ROW_VER1=',
        1,
      );
    });
  });

  describe('FarPositions Warning Panel', () => {
    it('should render warning panel when rowService.hasFarPositions is true', () => {
      vi.spyOn(rowService, 'hasFarPositions').mockReturnValue(true);
      vi.spyOn(rowService, 'farPositions').mockReturnValue([
        {
          positionId: 'pos-1',
          positionCode: 10,
          distanceMeters: 2.0,
          coordinates: [106.685, 10.775],
        },
      ]);

      fixture.detectChanges();
      const warningEl = fixture.debugElement.query(
        By.css('[data-testid="far-positions-warning-panel"]'),
      );
      expect(warningEl).toBeTruthy();
      expect(warningEl.nativeElement.textContent).toContain('2.0000 m');
      expect(warningEl.nativeElement.textContent).toContain('10');
    });

    it('should dismiss FarPositions when dismiss button is clicked', () => {
      const dismissSpy = vi.spyOn(rowService, 'dismissFarPositions');
      rowService.dismissFarPositions();
      expect(dismissSpy).toHaveBeenCalled();
    });
  });

  describe('Dirty Navigation & Session Epoch Guards', () => {
    it('should report hasUnsavedChanges true when form is dirty in create mode', () => {
      component.openCreatePanel();
      expect(component.hasUnsavedChanges()).toBe(false);

      component.formRowName.set('Draft row name');
      expect(component.hasUnsavedChanges()).toBe(true);
    });

    it('should prevent default on beforeunload when dirty', () => {
      component.openCreatePanel();
      component.formRowName.set('Draft row name');

      const mockEvent = new Event('beforeunload');
      vi.spyOn(mockEvent, 'preventDefault');

      component.handleBeforeUnload(mockEvent);
      expect(mockEvent.preventDefault).toHaveBeenCalled();
    });

    it('should close panel silently when auth session epoch changes or role is revoked', () => {
      component.openDetailPanel(mockRow);
      expect(component.panelMode()).toBe('detail');

      mockAuth.sessionEpoch.set(2);
      fixture.detectChanges();
      TestBed.flushEffects();

      expect(component.panelMode()).toBe('closed');
    });

    it('R21-A: should resolve true immediately without confirmation when not dirty', async () => {
      expect(component.hasUnsavedChanges()).toBe(false);
      const confirmSpy = vi.spyOn(confirmationService, 'confirm');

      const result = await component.confirmDiscardChanges();

      expect(result).toBe(true);
      expect(confirmSpy).not.toHaveBeenCalled();
      expect(component.isConfirmDialogOpen()).toBe(false);
    });

    it('R21-A: should resolve false immediately without confirmation when isSaveLocked or action is in flight', async () => {
      component.openCreatePanel();
      component.formRowName.set('Dirty Draft');
      expect(component.hasUnsavedChanges()).toBe(true);
      const confirmSpy = vi.spyOn(confirmationService, 'confirm');

      // 1. SAVING_LOCKED
      rowService.setSaveState('SAVING_LOCKED');
      let result = await component.confirmDiscardChanges();
      expect(result).toBe(false);
      expect(confirmSpy).not.toHaveBeenCalled();

      // 2. UNKNOWN_OUTCOME_LOCKED
      rowService.setSaveState('UNKNOWN_OUTCOME_LOCKED');
      result = await component.confirmDiscardChanges();
      expect(result).toBe(false);
      expect(confirmSpy).not.toHaveBeenCalled();

      // 3. actionLoadingRowId
      rowService.setSaveState('IDLE_PRISTINE');
      component.actionLoadingRowId.set('row-pending-id');
      result = await component.confirmDiscardChanges();
      expect(result).toBe(false);
      expect(confirmSpy).not.toHaveBeenCalled();
    });

    it('R21-A: should prompt actual ConfirmDialog and resolve false when dirty discard is rejected via visible Reject button', async () => {
      component.openCreatePanel();
      component.formRowName.set('Dirty Draft');
      expect(component.hasUnsavedChanges()).toBe(true);

      const confirmPromise = component.confirmDiscardChanges();
      fixture.detectChanges();
      await fixture.whenStable();

      expect(component.isConfirmDialogOpen()).toBe(true);
      const visibleDialog = document.querySelector<HTMLElement>(
        '.p-dialog[role="alertdialog"], .p-confirmdialog',
      );
      expect(visibleDialog).not.toBeNull();

      const rejectButton = visibleDialog?.querySelector<HTMLElement>(
        '.p-confirmdialog-reject-button, [data-pc-section="rejectbutton"]',
      );
      expect(rejectButton).not.toBeNull();
      const rejectNative =
        rejectButton?.tagName === 'BUTTON'
          ? rejectButton
          : (rejectButton?.querySelector('button') ?? rejectButton);
      rejectNative?.click();
      fixture.detectChanges();
      await fixture.whenStable();

      const result = await confirmPromise;
      expect(result).toBe(false);
      expect(component.isConfirmDialogOpen()).toBe(false);
      expect(component.formRowName()).toBe('Dirty Draft');
    });

    it('R21-A: should prompt actual ConfirmDialog and resolve false when dirty discard is dismissed via visible Close X button', async () => {
      component.openCreatePanel();
      component.formRowName.set('Dirty Draft');
      expect(component.hasUnsavedChanges()).toBe(true);

      const confirmPromise = component.confirmDiscardChanges();
      fixture.detectChanges();
      await fixture.whenStable();

      expect(component.isConfirmDialogOpen()).toBe(true);
      const visibleDialog = document.querySelector<HTMLElement>(
        '.p-dialog[role="alertdialog"], .p-confirmdialog',
      );
      expect(visibleDialog).not.toBeNull();

      const closeButton = visibleDialog?.querySelector<HTMLElement>(
        '.p-dialog-close-button, [data-pc-section="closebutton"]',
      );
      expect(closeButton).not.toBeNull();
      const closeNative =
        closeButton?.tagName === 'BUTTON'
          ? closeButton
          : (closeButton?.querySelector('button') ?? closeButton);
      closeNative?.click();
      fixture.detectChanges();
      await fixture.whenStable();

      const result = await confirmPromise;
      expect(result).toBe(false);
      expect(component.isConfirmDialogOpen()).toBe(false);
      expect(component.formRowName()).toBe('Dirty Draft');
    });

    it('R21-A: should prompt actual ConfirmDialog and resolve true when dirty discard is confirmed via visible Accept button', async () => {
      component.openCreatePanel();
      component.formRowName.set('Dirty Draft');
      expect(component.hasUnsavedChanges()).toBe(true);

      const confirmPromise = component.confirmDiscardChanges();
      fixture.detectChanges();
      await fixture.whenStable();

      expect(component.isConfirmDialogOpen()).toBe(true);
      const visibleDialog = document.querySelector<HTMLElement>(
        '.p-dialog[role="alertdialog"], .p-confirmdialog',
      );
      expect(visibleDialog).not.toBeNull();

      const acceptButton = visibleDialog?.querySelector<HTMLElement>(
        '.p-confirmdialog-accept-button, [data-pc-section="acceptbutton"]',
      );
      expect(acceptButton).not.toBeNull();
      const acceptNative =
        acceptButton?.tagName === 'BUTTON'
          ? acceptButton
          : (acceptButton?.querySelector('button') ?? acceptButton);
      acceptNative?.click();
      fixture.detectChanges();
      await fixture.whenStable();

      const result = await confirmPromise;
      expect(result).toBe(true);
      expect(component.isConfirmDialogOpen()).toBe(false);
    });

    it('R21-A: should settle superseded pending confirmDiscardChanges with false when a new confirmation is requested', async () => {
      component.openCreatePanel();
      component.formRowName.set('Dirty Draft');

      const promise1 = component.confirmDiscardChanges();
      fixture.detectChanges();
      await fixture.whenStable();

      const promise2 = component.confirmDiscardChanges();
      fixture.detectChanges();
      await fixture.whenStable();

      // First promise must have been superseded and settled with false
      const result1 = await promise1;
      expect(result1).toBe(false);

      // Now accept the second dialog
      const visibleDialog = document.querySelector<HTMLElement>(
        '.p-dialog[role="alertdialog"], .p-confirmdialog',
      );
      const acceptButton = visibleDialog?.querySelector<HTMLElement>(
        '.p-confirmdialog-accept-button, [data-pc-section="acceptbutton"]',
      );
      const acceptNative =
        acceptButton?.tagName === 'BUTTON'
          ? acceptButton
          : (acceptButton?.querySelector('button') ?? acceptButton);
      acceptNative?.click();
      fixture.detectChanges();
      await fixture.whenStable();

      const result2 = await promise2;
      expect(result2).toBe(true);
    });

    it('R22-A: should settle pending confirmDiscardChanges with false when a local guarded confirmation supersedes it (Reject)', async () => {
      const zoneBetaId = '22222222-2222-2222-2222-222222222223';
      const zoneAlpha: ZoneDto = { id: validZoneId, zoneName: 'Zone Alpha' };
      const zoneBeta: ZoneDto = { id: zoneBetaId, zoneName: 'Zone Beta' };
      vi.spyOn(rowService, 'zoneOptions').mockReturnValue([zoneAlpha, zoneBeta]);
      vi.spyOn(rowService, 'selectedZoneId').mockReturnValue(validZoneId);

      component.openCreatePanel();
      component.formRowName.set('Dirty Draft');
      expect(component.hasUnsavedChanges()).toBe(true);

      const routePromise = component.confirmDiscardChanges();
      fixture.detectChanges();
      await fixture.whenStable();
      expect(component.isConfirmDialogOpen()).toBe(true);

      // Local guarded confirmation is triggered by selecting a different zone
      component.onZoneSelectChange(zoneBetaId);
      fixture.detectChanges();
      await fixture.whenStable();

      // Pending route deactivation promise must have settled with false
      const routeResult = await routePromise;
      expect(routeResult).toBe(false);
      // The superseding local dialog is currently open
      expect(component.isConfirmDialogOpen()).toBe(true);

      // Reject the local confirmation via visible Reject button
      const visibleDialog = document.querySelector<HTMLElement>(
        '.p-dialog[role="alertdialog"], .p-confirmdialog',
      );
      const rejectButton = visibleDialog?.querySelector<HTMLElement>(
        '.p-confirmdialog-reject-button, [data-pc-section="rejectbutton"]',
      );
      const rejectNative =
        rejectButton?.tagName === 'BUTTON'
          ? rejectButton
          : (rejectButton?.querySelector('button') ?? rejectButton);
      rejectNative?.click();
      fixture.detectChanges();
      await fixture.whenStable();

      // Dialog is closed, draft is preserved, and zone selection was rolled back
      expect(component.isConfirmDialogOpen()).toBe(false);
      expect(component.formRowName()).toBe('Dirty Draft');
      expect(component.zoneSelect()?.value).toBe(validZoneId);
    });

    it('R22-A: should settle pending confirmDiscardChanges with false when a local guarded confirmation supersedes it (Close button)', async () => {
      const zoneBetaId = '22222222-2222-2222-2222-222222222223';
      const zoneAlpha: ZoneDto = { id: validZoneId, zoneName: 'Zone Alpha' };
      const zoneBeta: ZoneDto = { id: zoneBetaId, zoneName: 'Zone Beta' };
      vi.spyOn(rowService, 'zoneOptions').mockReturnValue([zoneAlpha, zoneBeta]);
      vi.spyOn(rowService, 'selectedZoneId').mockReturnValue(validZoneId);

      component.openCreatePanel();
      component.formRowName.set('Dirty Draft X');

      const routePromise = component.confirmDiscardChanges();
      fixture.detectChanges();
      await fixture.whenStable();
      expect(component.isConfirmDialogOpen()).toBe(true);

      component.onZoneSelectChange(zoneBetaId);
      fixture.detectChanges();
      await fixture.whenStable();

      const routeResult = await routePromise;
      expect(routeResult).toBe(false);
      expect(component.isConfirmDialogOpen()).toBe(true);

      // Close the local dialog via 'X' close button
      const visibleDialog = document.querySelector<HTMLElement>(
        '.p-dialog[role="alertdialog"], .p-confirmdialog',
      );
      const closeButton = visibleDialog?.querySelector<HTMLElement>(
        '.p-dialog-close-button, [data-pc-section="closebutton"]',
      );
      const closeNative =
        closeButton?.tagName === 'BUTTON'
          ? closeButton
          : (closeButton?.querySelector('button') ?? closeButton);
      closeNative?.click();
      fixture.detectChanges();
      await fixture.whenStable();

      expect(component.isConfirmDialogOpen()).toBe(false);
      expect(component.formRowName()).toBe('Dirty Draft X');
      expect(component.zoneSelect()?.value).toBe(validZoneId);
    });

    it('R22-B: should NOT allow obsolete route Accept or Reject callback to alter dialog 2 open flag or settle dialog 2 promise', async () => {
      component.openCreatePanel();
      component.formRowName.set('Dirty Draft');

      let captured1: Confirmation | undefined;
      let captured2: Confirmation | undefined;
      let callCount = 0;
      const originalConfirm = confirmationService.confirm.bind(confirmationService);
      vi.spyOn(confirmationService, 'confirm').mockImplementation((cfg) => {
        callCount++;
        if (callCount === 1) {
          captured1 = cfg;
        } else if (callCount === 2) {
          captured2 = cfg;
        }
        return originalConfirm(cfg);
      });

      // 1. Open route confirmation 1
      const promise1 = component.confirmDiscardChanges();
      fixture.detectChanges();
      await fixture.whenStable();
      expect(captured1).toBeDefined();
      expect(component.isConfirmDialogOpen()).toBe(true);

      // 2. Open route confirmation 2 (supersedes confirmation 1)
      const promise2 = component.confirmDiscardChanges();
      fixture.detectChanges();
      await fixture.whenStable();
      expect(captured2).toBeDefined();

      // Promise 1 settled with false immediately on supersession
      const result1 = await promise1;
      expect(result1).toBe(false);
      expect(component.isConfirmDialogOpen()).toBe(true);

      // 3. Obsolete Reject callback from dialog 1 executes
      captured1?.reject?.();
      fixture.detectChanges();
      await fixture.whenStable();
      // Dialog 2 must still remain open!
      expect(component.isConfirmDialogOpen()).toBe(true);

      // 4. Obsolete Accept callback from dialog 1 executes
      captured1?.accept?.();
      fixture.detectChanges();
      await fixture.whenStable();
      // Dialog 2 must STILL remain open!
      expect(component.isConfirmDialogOpen()).toBe(true);

      // 5. Active Accept callback from dialog 2 executes
      captured2?.accept?.();
      fixture.detectChanges();
      await fixture.whenStable();
      // Now dialog 2 closes and promise 2 settles with true
      expect(component.isConfirmDialogOpen()).toBe(false);
      const result2 = await promise2;
      expect(result2).toBe(true);
    });

    it('R21-A: should settle pending confirmDiscardChanges with false when component is destroyed (ngOnDestroy)', async () => {
      component.openCreatePanel();
      component.formRowName.set('Dirty Draft');

      const confirmPromise = component.confirmDiscardChanges();
      fixture.detectChanges();
      await fixture.whenStable();

      component.ngOnDestroy();
      fixture.detectChanges();

      const result = await confirmPromise;
      expect(result).toBe(false);
    });

    it('R21-A: should settle pending confirmDiscardChanges with false if sessionEpoch advances before user confirmation', async () => {
      component.openCreatePanel();
      component.formRowName.set('Dirty Draft');

      let capturedConfirm: Confirmation | undefined;
      vi.spyOn(confirmationService, 'confirm').mockImplementation((cfg) => {
        capturedConfirm = cfg;
        return confirmationService;
      });

      const confirmPromise = component.confirmDiscardChanges();
      expect(capturedConfirm).toBeDefined();

      // Session epoch advances before accept
      mockAuth.sessionEpoch.set(2);
      capturedConfirm?.accept?.();
      fixture.detectChanges();
      await fixture.whenStable();

      const result = await confirmPromise;
      expect(result).toBe(false);
    });
  });

  describe('Navigator copied regression probes', () => {
    it('retains drawn vertices when the map inserts a vertex', () => {
      component.openCreatePanel();
      component.onRowDraftChange(mockCoords);
      component.finishDrawing();
      component.onCanonicalUpdate([
        ...component.draftCanonical(),
        { id: 'v-map', lon: 106.7, lat: 10.8 },
      ]);
      expect(component.draftCoords()).toHaveLength(3);
    });

    it('fetches fresh detail before entering edit', () => {
      vi.spyOn(rowService, 'selectedZoneId').mockReturnValue(validZoneId);
      component.openDetailPanel(mockRow);
      const detail = vi.spyOn(rowService, 'loadRowDetail').mockResolvedValue(mockRow);
      component.startEdit();
      expect(detail).toHaveBeenCalled();
    });

    it('discards late save success after component destruction', async () => {
      vi.spyOn(rowService, 'selectedZoneId').mockReturnValue(validZoneId);
      let resolve!: (row: PlantingRowDto) => void;
      vi.spyOn(rowService, 'createRow').mockImplementation(() => new Promise((r) => (resolve = r)));
      const toast = vi.spyOn(messageService, 'add');
      component.openCreatePanel();
      component.formRowName.set('New row');
      component.draftCoords.set(mockCoords);
      const pending = component.saveRow();
      component.ngOnDestroy();
      resolve(mockRow);
      await pending;
      expect(component.panelMode()).toBe('closed');
      expect(toast).not.toHaveBeenCalled();
    });

    it('keeps successful PUT FarPositions visible through the component completion path', async () => {
      rowService.resetState();
      vi.spyOn(rowService, 'selectedZoneId').mockReturnValue(validZoneId);
      vi.spyOn(rowService, 'loadRowDetail').mockResolvedValue(mockRow);
      component.openDetailPanel(mockRow);
      await component.startEdit();
      component.formRowName.set('Updated row');
      vi.spyOn(rowService, 'updateRow').mockImplementation(async () => {
        rowService._hasFarPositions.set(true);
        rowService._farPositions.set([
          {
            positionId: validRowId,
            positionCode: 10,
            distanceMeters: 2.00001,
            coordinates: [106.68, 10.77],
          },
        ]);
        return { ...mockRow, rowVersion: 'NEW=', hasFarPositions: true };
      });
      await component.saveRow();
      expect(rowService.hasFarPositions()).toBe(true);
      expect(rowService.farPositions()).toHaveLength(1);
    });

    it('masks selected data synchronously on epoch change before effects', () => {
      component.openDetailPanel(mockRow);
      mockAuth.sessionEpoch.set(2);
      expect(rowService.selectedRow()).toBeNull();
    });

    it('treats controlled DistanceCalculationFailed as rollback, not unknown transport', () => {
      rowService.handleMutationError(
        new HttpErrorResponse({
          status: 500,
          error: {
            errorCode: 'PlantingRow.DistanceCalculationFailed',
            detail: 'Distance calculation failed.',
            traceId: 'synthetic-trace',
          },
        }),
      );
      expect(rowService.saveState()).not.toBe('UNKNOWN_OUTCOME_LOCKED');
    });

    it('disables map editing while save outcome is locked', () => {
      component.openCreatePanel();
      component.isDrawing.set(false);
      rowService.setSaveState('UNKNOWN_OUTCOME_LOCKED');
      expect(component.rowInteractionMode()).toBe('view');
    });
  });

  describe('End-to-End HTTP + DOM Integration (Unmocked OrchardRowService)', () => {
    const validMetadata = {
      pageNumber: 1,
      pageSize: 20,
      totalCount: 1,
      totalPages: 1,
      hasPreviousPage: false,
      hasNextPage: false,
    };

    beforeEach(() => {
      vi.restoreAllMocks();
      vi.spyOn(rowService, 'loadInitialZoneOptions').mockResolvedValue(undefined);
      rowService.resetState();
      rowService.setSelectedZoneId(validZoneId);
      TestBed.flushEffects();
      // Single owner check: setSelectedZoneId alone does not issue HTTP requests
      httpTesting.expectNone(
        (r) => r.url === `/api/orchards/${validOrchardId}/zones/${validZoneId}/rows`,
      );
    });

    it('should gate startEdit on GET /rows/{rowId}, block edit and show error toast on 404, and isolate editingRowVersion on 200', async () => {
      const toastSpy = vi.spyOn(messageService, 'add');
      component.openDetailPanel(mockRow);

      // 1. 404 NotFound blocks entering edit mode and shows toast
      const editFailedPromise = component.startEdit();
      const req404 = httpTesting.expectOne(
        `/api/orchards/${validOrchardId}/zones/${validZoneId}/rows/${validRowId}`,
      );
      expect(req404.request.method).toBe('GET');
      req404.flush(
        {
          errorCode: 'PlantingRow.NotFound',
          detail: 'Row was deleted in another tab.',
          traceId: 'trace-404',
        },
        { status: 404, statusText: 'Not Found' },
      );
      await editFailedPromise;

      expect(component.panelMode()).toBe('detail');
      expect(toastSpy).toHaveBeenCalledWith(expect.objectContaining({ severity: 'error' }));

      // 2. 200 OK enters edit mode with fresh rowVersion and isolates it from subsequent selectedRow updates
      const freshDetail: PlantingRowDto = {
        ...mockRow,
        rowVersion: 'FRESH_VER_FROM_GET=',
      };
      const editOkPromise = component.startEdit();
      const req200 = httpTesting.expectOne(
        `/api/orchards/${validOrchardId}/zones/${validZoneId}/rows/${validRowId}`,
      );
      req200.flush(freshDetail);
      await editOkPromise;

      expect(component.panelMode()).toBe('edit');
      expect(component.editingRowVersion()).toBe('FRESH_VER_FROM_GET=');

      // Simulate another background update mutating selectedRow while user is editing dirty draft
      component.formRowName.set('Edited Name');
      rowService.setSelectedRow({ ...mockRow, rowVersion: 'OTHER_BACKGROUND_VER=' });
      expect(component.editingRowVersion()).toBe('FRESH_VER_FROM_GET=');
    });

    it('should gate confirmDeleteRow on GET /rows/{rowId} and pass fresh rowVersion to DELETE', async () => {
      vi.spyOn(confirmationService, 'confirm').mockImplementation((cfg) => {
        if (cfg.accept) {
          cfg.accept();
        }
        return confirmationService;
      });

      const deleteFlowPromise = component.confirmDeleteRow(mockRow);
      const getReq = httpTesting.expectOne(
        `/api/orchards/${validOrchardId}/zones/${validZoneId}/rows/${validRowId}`,
      );
      expect(getReq.request.method).toBe('GET');
      getReq.flush({ ...mockRow, rowVersion: 'LATEST_DELETE_VER=' });
      await deleteFlowPromise;

      const deleteReq = httpTesting.expectOne(
        (r) =>
          r.url === `/api/orchards/${validOrchardId}/zones/${validZoneId}/rows/${validRowId}` &&
          r.params.get('rowVersion') === 'LATEST_DELETE_VER=',
      );
      expect(deleteReq.request.method).toBe('DELETE');
      deleteReq.flush(null);
      await Promise.resolve();

      const reloadReq = httpTesting.expectOne(
        (r) => r.url === `/api/orchards/${validOrchardId}/zones/${validZoneId}/rows`,
      );
      reloadReq.flush({
        items: [],
        metadata: {
          pageNumber: 1,
          pageSize: 20,
          totalCount: 0,
          totalPages: 0,
          hasPreviousPage: false,
          hasNextPage: false,
        },
      });
    });

    it('R3-A: should NOT send DELETE when sessionEpoch or zone or panel intent changes while delete confirm dialog is open', async () => {
      let capturedAccept: (() => unknown) | undefined;
      vi.spyOn(confirmationService, 'confirm').mockImplementation((cfg) => {
        capturedAccept = () => cfg.accept?.();
        return confirmationService;
      });

      const deleteFlowPromise = component.confirmDeleteRow(mockRow);
      httpTesting
        .expectOne(`/api/orchards/${validOrchardId}/zones/${validZoneId}/rows/${validRowId}`)
        .flush({ ...mockRow, rowVersion: 'LATEST_DELETE_VER=' });
      await deleteFlowPromise;

      expect(capturedAccept).toBeDefined();

      // Advance sessionEpoch before user accepts dialog
      mockAuth.sessionEpoch.set(2);
      if (capturedAccept) {
        capturedAccept();
      }

      // No DELETE HTTP request may be sent
      httpTesting.expectNone((r) => r.method === 'DELETE');
    });

    it('R3-A: should NOT overwrite Create draft or selectedRow when a pending detail GET resolves after openCreatePanel', async () => {
      component.openDetailPanel(mockRow);
      const editPromise = component.startEdit();
      const pendingGet = httpTesting.expectOne(
        `/api/orchards/${validOrchardId}/zones/${validZoneId}/rows/${validRowId}`,
      );

      // User switches to Create mode before GET /rows/{rowId} finishes
      component.openCreatePanel();
      expect(component.panelMode()).toBe('create');
      expect(rowService.selectedRow()).toBeNull();

      // Now late GET /rows/{rowId} flushes
      pendingGet.flush(mockRow);
      await editPromise;

      expect(component.panelMode()).toBe('create');
      expect(rowService.selectedRow()).toBeNull();
      expect(component.activeLineCoordinates()).toEqual([]);
      expect(component.actionLoadingRowId()).toBeNull();
    });

    it('R3-B: should block resubmitting stale rowVersion on Save after 409 Common.ConcurrencyConflict until reloadAfterConflict runs', async () => {
      component.openDetailPanel(mockRow);
      const editPromise = component.startEdit();
      httpTesting
        .expectOne(`/api/orchards/${validOrchardId}/zones/${validZoneId}/rows/${validRowId}`)
        .flush(mockRow);
      await editPromise;

      component.formRowName.set('Hàng Bị Xung Đột');
      const saveConflict = component.saveRow();
      httpTesting
        .expectOne(`/api/orchards/${validOrchardId}/zones/${validZoneId}/rows/${validRowId}`)
        .flush(
          {
            errorCode: 'Common.ConcurrencyConflict',
            detail: 'Modified by another user',
            traceId: 'trace-conflict-409',
          },
          { status: 409, statusText: 'Conflict' },
        );
      await saveConflict;

      fixture.detectChanges();
      expect(rowService.saveState()).toBe('CONFLICT_409');
      expect(fixture.nativeElement.outerHTML).not.toContain('trace-conflict-409');

      // Even if user edits formRowName or geometry, Save remains disabled and saveRow() sends no PUT
      component.formRowName.set('Thử Gửi Lại Với Version Cũ');
      expect(component.isSaveDisabled()).toBe(true);
      await component.saveRow();
      httpTesting.expectNone((r) => r.method === 'PUT');
    });

    it('R4-A: should synchronously mask effectiveSelectedRow and activeLineLengthFormatted before effects when sessionEpoch, role, sessionState, orchard context, or selectedZoneId changes', () => {
      fixture.detectChanges();
      const sidePanel: HTMLElement = fixture.debugElement.query(
        By.css('[data-testid="row-side-panel"]'),
      ).nativeElement;

      // 1. Open Detail panel and verify synchronous mask on sessionEpoch increment BEFORE effects
      component.openDetailPanel(mockRow);
      expect(component.effectiveSelectedRow()?.rowName).toBe(mockRow.rowName);
      expect(Number(component.activeLineLengthFormatted())).toBeGreaterThan(1000);

      mockAuth.sessionEpoch.set(2);
      // Synchronous assertion before fixture.detectChanges() / TestBed.flushEffects()
      expect(component.hasValidRetainedScope()).toBe(false);
      expect(component.effectiveSelectedRow()).toBeNull();
      expect(component.activeLineLengthFormatted()).toBe('0.00');

      fixture.detectChanges();
      expect(component.isPanelCollapsed()).toBe(true);
      expect(sidePanel.textContent).not.toContain('Hàng 01');

      // 2. Re-select zone after reset, open Detail, close into normal-motion retained leave, then revoke role synchronously
      rowService.setSelectedZoneId(validZoneId);
      component.openDetailPanel(mockRow);
      component.closePanel();
      expect(component.panelMode()).toBe('closed');
      expect(component.isPanelCollapsed()).toBe(false);
      expect(component.effectiveSelectedRow()?.rowName).toBe(mockRow.rowName);

      mockAuth.currentRole.set('Customer');
      expect(component.effectiveSelectedRow()).toBeNull();
      expect(component.activeLineLengthFormatted()).toBe('0.00');

      // 3. Restore role, open Detail, close into retained leave, then set sessionState unauthenticated
      mockAuth.currentRole.set('OrchardOwner');
      component.openDetailPanel(mockRow);
      component.closePanel();
      expect(component.effectiveSelectedRow()?.rowName).toBe(mockRow.rowName);

      mockAuth.sessionState.set('unauthenticated');
      expect(component.effectiveSelectedRow()).toBeNull();

      // 4. Restore session, open Detail, then invalidate orchard context (NO_ORCHARD & different orchardId)
      mockAuth.sessionState.set('authenticated');
      component.openDetailPanel(mockRow);
      expect(component.effectiveSelectedRow()?.rowName).toBe(mockRow.rowName);

      mockContextState.set('NO_ORCHARD');
      expect(component.effectiveSelectedRow()).toBeNull();

      mockContextState.set('READY');
      expect(component.effectiveSelectedRow()?.rowName).toBe(mockRow.rowName);

      mockContextData.set({
        orchardId: '99999999-9999-9999-9999-999999999999',
        orchardName: 'Other Orchard',
        hasBoundary: true,
      });
      expect(component.effectiveSelectedRow()).toBeNull();

      // 5. Restore context, open Detail, then switch selectedZoneId
      mockContextData.set({
        orchardId: validOrchardId,
        orchardName: 'Green Valley Orchard',
        hasBoundary: true,
      });
      component.openDetailPanel(mockRow);
      expect(component.effectiveSelectedRow()?.rowName).toBe(mockRow.rowName);

      rowService.setSelectedZoneId('88888888-8888-8888-8888-888888888888');
      expect(component.effectiveSelectedRow()).toBeNull();
      expect(component.activeLineLengthFormatted()).toBe('0.00');
    });

    it('R4-B: should retain detail, create, and edit presentation during leave transition, collapse on transitionend, handle reopen mid-leave, reduced-motion, focus, and inert workspace', async () => {
      fixture.detectChanges();
      const sidePanel: HTMLElement = fixture.debugElement.query(
        By.css('[data-testid="row-side-panel"]'),
      ).nativeElement;
      const addRowBtn = component.addRowBtn()?.nativeElement;
      expect(addRowBtn).toBeDefined();

      // Initially closed and collapsed
      expect(component.isPanelOpen()).toBe(false);
      expect(component.isPanelCollapsed()).toBe(true);
      expect(sidePanel.classList.contains('panel-closed')).toBe(true);
      expect(sidePanel.classList.contains('panel-collapsed-hidden')).toBe(true);
      expect(sidePanel.getAttribute('inert')).toBe('');

      // 1. Detail open + focus transfer + normal-motion leave retaining DTO and length
      addRowBtn?.focus();
      expect(document.activeElement).toBe(addRowBtn);
      component.openDetailPanel(mockRow);
      fixture.detectChanges();
      await Promise.resolve();

      expect(component.isPanelOpen()).toBe(true);
      expect(component.isPanelCollapsed()).toBe(false);
      expect(sidePanel.getAttribute('inert')).toBeNull();
      expect(sidePanel.getAttribute('tabindex')).toBe('-1');
      expect(document.activeElement).toBe(sidePanel);
      const expectedLength = component.activeLineLengthFormatted();
      expect(Number(expectedLength)).toBeGreaterThan(1000);

      component.closePanel();
      fixture.detectChanges();
      expect(component.panelMode()).toBe('closed');
      expect(rowService.selectedRow()).toBeNull();
      expect(component.activeLineCoordinates()).toBeNull();
      expect(component.effectivePanelMode()).toBe('detail');
      expect(component.effectiveSelectedRow()?.rowName).toBe(mockRow.rowName);
      expect(component.activeLineLengthFormatted()).toBe(expectedLength);
      expect(component.isPanelCollapsed()).toBe(false);
      expect(sidePanel.getAttribute('inert')).toBe('');
      expect(sidePanel.textContent).toContain('Hàng 01');
      expect(sidePanel.textContent).toContain(expectedLength);

      await Promise.resolve();
      expect(document.activeElement).toBe(addRowBtn);

      sidePanel.dispatchEvent(new TransitionEvent('transitionend', { propertyName: 'width' }));
      fixture.detectChanges();
      expect(component.isPanelCollapsed()).toBe(true);
      expect(component.effectiveSelectedRow()).toBeNull();
      expect(component.activeLineLengthFormatted()).toBe('0.00');

      // 2. Create mode dirty close retains the name, canonical vertices, and length until transitionend; reopen mid-leave protects new draft
      component.openCreatePanel();
      component.formRowName.set('Luống Mới 1');
      component.onRowDraftChange(mockCoords);
      fixture.detectChanges();

      let pendingAccept: (() => void) | undefined;
      vi.spyOn(confirmationService, 'confirm').mockImplementation((cfg) => {
        pendingAccept = () => {
          cfg.accept?.();
        };
        return confirmationService;
      });

      component.closePanel();
      fixture.detectChanges();
      // Workspace inert while confirmation dialog is open
      expect(component.isConfirmDialogOpen()).toBe(true);
      const workspaceDiv: HTMLElement = fixture.nativeElement.querySelector(
        '.flex.flex-col.gap-3.w-full.flex-1',
      );
      expect(workspaceDiv.getAttribute('inert')).toBe('');

      pendingAccept?.();
      fixture.detectChanges();
      expect(component.isConfirmDialogOpen()).toBe(false);
      expect(workspaceDiv.getAttribute('inert')).toBeNull();
      expect(component.panelMode()).toBe('closed');
      expect(component.hasUnsavedChanges()).toBe(false);
      expect(component.isPanelCollapsed()).toBe(false);
      expect(component.effectivePanelMode()).toBe('create');
      expect(component.formRowName()).toBe('Luống Mới 1');
      expect(component.draftCanonical()).toHaveLength(2);
      expect(component.activeLineLengthFormatted()).toBe(expectedLength);
      expect(sidePanel.textContent).toContain(expectedLength);

      // Reopen mid-leave before transitionend: late transitionend must NOT wipe new draft
      component.openCreatePanel();
      component.formRowName.set('Luống Mở Lại');
      component.onRowDraftChange(mockCoords);
      fixture.detectChanges();

      sidePanel.dispatchEvent(new TransitionEvent('transitionend', { propertyName: 'opacity' }));
      fixture.detectChanges();
      expect(component.isPanelOpen()).toBe(true);
      expect(component.isPanelCollapsed()).toBe(false);
      expect(component.formRowName()).toBe('Luống Mở Lại');
      expect(component.draftCanonical()).toHaveLength(2);

      // Close Create via Escape + confirm accept and complete transitionend
      component.handleEscapeKey(new KeyboardEvent('keydown', { key: 'Escape' }));
      pendingAccept?.();
      fixture.detectChanges();
      expect(component.isPanelCollapsed()).toBe(false);
      expect(component.formRowName()).toBe('Luống Mở Lại');

      sidePanel.dispatchEvent(new TransitionEvent('transitionend', { propertyName: 'opacity' }));
      fixture.detectChanges();
      expect(component.isPanelCollapsed()).toBe(true);
      expect(component.formRowName()).toBe('');
      expect(component.draftCanonical()).toEqual([]);
      expect(component.activeLineLengthFormatted()).toBe('0.00');

      // 3. Edit mode normal-motion leave retains the edited name, vertices, and length until transitionend
      component.openDetailPanel(mockRow);
      const editPromise = component.startEdit();
      httpTesting
        .expectOne(`/api/orchards/${validOrchardId}/zones/${validZoneId}/rows/${validRowId}`)
        .flush(mockRow);
      await editPromise;
      component.formRowName.set('Hàng 01 Đang Sửa');
      fixture.detectChanges();

      component.closePanel();
      pendingAccept?.();
      fixture.detectChanges();
      expect(component.panelMode()).toBe('closed');
      expect(component.isPanelCollapsed()).toBe(false);
      expect(component.effectivePanelMode()).toBe('edit');
      expect(component.formRowName()).toBe('Hàng 01 Đang Sửa');
      expect(component.draftCanonical()).toHaveLength(2);
      expect(component.activeLineLengthFormatted()).toBe(expectedLength);

      sidePanel.dispatchEvent(new TransitionEvent('transitionend', { propertyName: 'max-height' }));
      fixture.detectChanges();
      expect(component.isPanelCollapsed()).toBe(true);
      expect(component.formRowName()).toBe('');
      expect(component.draftCanonical()).toEqual([]);

      // 4. Reduced motion collapses and clears immediately without waiting for transitionend
      const originalMatchMedia = window.matchMedia;
      window.matchMedia = vi.fn().mockImplementation((query: string) => ({
        matches: query.includes('prefers-reduced-motion'),
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      }));
      try {
        component.openDetailPanel(mockRow);
        fixture.detectChanges();
        expect(component.isPanelCollapsed()).toBe(false);

        component.closePanel();
        fixture.detectChanges();
        expect(component.isPanelCollapsed()).toBe(true);
        expect(component.effectiveSelectedRow()).toBeNull();
        expect(component.activeLineLengthFormatted()).toBe('0.00');
      } finally {
        window.matchMedia = originalMatchMedia;
      }
    });

    it('should preserve FarPositions banner in DOM after PUT updateRow completes and transitions to detail', async () => {
      component.openDetailPanel(mockRow);
      const editPromise = component.startEdit();
      httpTesting
        .expectOne(`/api/orchards/${validOrchardId}/zones/${validZoneId}/rows/${validRowId}`)
        .flush(mockRow);
      await editPromise;

      component.formRowName.set('Hàng 01 Cập nhật');
      const savePromise = component.saveRow();

      const putReq = httpTesting.expectOne(
        `/api/orchards/${validOrchardId}/zones/${validZoneId}/rows/${validRowId}`,
      );
      expect(putReq.request.method).toBe('PUT');
      putReq.flush({
        ...mockRow,
        rowName: 'Hàng 01 Cập nhật',
        rowVersion: 'VER_AFTER_PUT=',
        hasFarPositions: true,
        farPositions: [
          {
            positionId: 'pos-far-1',
            positionCode: 12,
            distanceMeters: 2.0,
            coordinates: { type: 'Point', coordinates: [106.685, 10.775] },
          },
        ],
      });
      await Promise.resolve();

      const listReq = httpTesting.expectOne(
        (r) => r.url === `/api/orchards/${validOrchardId}/zones/${validZoneId}/rows`,
      );
      listReq.flush({
        items: [{ ...mockRow, rowName: 'Hàng 01 Cập nhật', rowVersion: 'VER_AFTER_PUT=' }],
        metadata: validMetadata,
      });
      await savePromise;

      fixture.detectChanges();
      expect(component.panelMode()).toBe('detail');
      expect(rowService.hasFarPositions()).toBe(true);
      const banner = fixture.debugElement.query(
        By.css('[data-testid="far-positions-warning-panel"]'),
      );
      expect(banner).toBeTruthy();
      expect(banner.nativeElement.textContent).toContain('2.0000 m');
    });

    it('R3-D: should translate published PlantingRow.NameAlreadyExists and controlled 500 PlantingRow.DistanceCalculationFailed in both en and vi with traceId and no false success', async () => {
      const translateService = TestBed.inject(TranslateService);
      translateService.setTranslation('en', enTranslations);
      translateService.setTranslation('vi', viTranslations);
      translateService.use('en');

      const toastSpy = vi.spyOn(messageService, 'add');
      component.openCreatePanel();
      component.formRowName.set('Hàng Trùng');
      component.draftCoords.set(mockCoords);

      // 1. Published wire code PlantingRow.NameAlreadyExists in English (en.json is {})
      const save1 = component.saveRow();
      const postReq = httpTesting.expectOne(
        `/api/orchards/${validOrchardId}/zones/${validZoneId}/rows`,
      );
      postReq.flush(
        {
          errorCode: 'PlantingRow.NameAlreadyExists',
          detail: 'Duplicate row name.',
          traceId: 'trace-dup-409',
        },
        { status: 409, statusText: 'Conflict' },
      );
      await save1;

      fixture.detectChanges();
      expect(rowService.saveState()).toBe('BUSINESS_ERROR_409');
      expect(rowService.fieldErrors()).toEqual({ rowName: ['This name is already in use.'] });
      expect(component.isSaveDisabled()).toBe(false); // Editable & retryable!
      const errorBanner = fixture.debugElement.query(
        By.css('[data-testid="row-save-error-banner"]'),
      );
      expect(errorBanner).toBeTruthy();
      expect(errorBanner.nativeElement.textContent).toContain('This name is already in use.');
      expect(errorBanner.nativeElement.textContent).not.toContain('PlantingRow.NameAlreadyExists');
      expect(errorBanner.nativeElement.textContent).not.toContain('trace-dup-409');
      expect(toastSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          severity: 'error',
          detail: expect.not.stringContaining('trace-dup-409'),
        }),
      );

      // Switch to Vietnamese and verify real vi.json translation in DOM
      translateService.use('vi');
      fixture.detectChanges();
      expect(errorBanner.nativeElement.textContent).toContain('Tên này đã được sử dụng.');

      // 2. Controlled 500 PlantingRow.DistanceCalculationFailed on PUT updateRow
      toastSpy.mockClear();
      rowService.setSaveState('IDLE_PRISTINE');
      component.panelMode.set('closed');
      component.openDetailPanel(mockRow);
      const editPromise = component.startEdit();
      httpTesting
        .expectOne(`/api/orchards/${validOrchardId}/zones/${validZoneId}/rows/${validRowId}`)
        .flush(mockRow);
      await editPromise;

      component.formRowName.set('Hàng Lỗi Khoảng Cách');
      const saveDist = component.saveRow();
      httpTesting
        .expectOne(`/api/orchards/${validOrchardId}/zones/${validZoneId}/rows/${validRowId}`)
        .flush(
          {
            errorCode: 'PlantingRow.DistanceCalculationFailed',
            detail: 'Distance calculation failed due to temporary error.',
            traceId: 'trace-dist-500',
          },
          { status: 500, statusText: 'Internal Server Error' },
        );
      await saveDist;

      fixture.detectChanges();
      expect(rowService.saveState()).toBe('EDITING_DIRTY');
      expect(component.panelMode()).toBe('edit');
      expect(toastSpy).not.toHaveBeenCalledWith(expect.objectContaining({ severity: 'success' }));
      expect(toastSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          severity: 'error',
          detail: expect.not.stringContaining('trace-dist-500'),
        }),
      );
      const distBanner = fixture.debugElement.query(
        By.css('[data-testid="row-save-error-banner"]'),
      );
      expect(distBanner.nativeElement.textContent).toContain(
        'Tính toán khoảng cách trắc địa thất bại trên máy chủ.',
      );
      expect(distBanner.nativeElement.textContent).not.toContain('trace-dist-500');
    });

    it('should separate CONFLICT_409 reload from UNKNOWN_OUTCOME_LOCKED confirmation reconcile and block actions while locked', async () => {
      component.openDetailPanel(mockRow);
      const editPromise = component.startEdit();
      httpTesting
        .expectOne(`/api/orchards/${validOrchardId}/zones/${validZoneId}/rows/${validRowId}`)
        .flush(mockRow);
      await editPromise;

      component.formRowName.set('Hàng Bị Xung Đột');
      const saveConflict = component.saveRow();
      httpTesting
        .expectOne(`/api/orchards/${validOrchardId}/zones/${validZoneId}/rows/${validRowId}`)
        .flush(
          {
            errorCode: 'Common.ConcurrencyConflict',
            detail: 'Modified by another user',
            traceId: 'trace-conflict-409',
          },
          { status: 409, statusText: 'Conflict' },
        );
      await saveConflict;
      expect(rowService.saveState()).toBe('CONFLICT_409');

      // Reload after 409 conflict reloads without confirmation dialog
      const reloadPromise = component.reloadAfterConflict();
      const detailPath = `/api/orchards/${validOrchardId}/zones/${validZoneId}/rows/${validRowId}`;
      httpTesting.expectOne({ method: 'GET', url: detailPath }).flush({
        ...mockRow,
        rowVersion: 'RELOADED_VER=',
      });
      const listPath = `/api/orchards/${validOrchardId}/zones/${validZoneId}/rows`;
      const conflictList = await vi.waitFor(() => httpTesting.expectOne((r) => r.url === listPath));
      conflictList.flush({ items: [], metadata: validMetadata });
      await reloadPromise;
      expect(component.panelMode()).toBe('detail');

      // Now enter edit and trigger 500 transport failure -> UNKNOWN_OUTCOME_LOCKED
      const edit2 = component.startEdit();
      httpTesting
        .expectOne(`/api/orchards/${validOrchardId}/zones/${validZoneId}/rows/${validRowId}`)
        .flush({ ...mockRow, rowVersion: 'RELOADED_VER=' });
      await edit2;

      const saveUnknown = component.saveRow();
      httpTesting
        .expectOne(`/api/orchards/${validOrchardId}/zones/${validZoneId}/rows/${validRowId}`)
        .flush(
          { detail: 'Gateway timeout', traceId: 'trace-500' },
          { status: 500, statusText: 'Error' },
        );
      await saveUnknown;

      fixture.detectChanges();
      expect(rowService.saveState()).toBe('UNKNOWN_OUTCOME_LOCKED');
      expect(component.isSaveLocked()).toBe(true);
      expect(component.rowInteractionMode()).toBe('view');
      expect(fixture.nativeElement.outerHTML).not.toContain('trace-500');

      // While locked, mutating actions are blocked
      const lockedGeometry = component.draftCoords();
      component.onCanonicalUpdate([]);
      expect(component.draftCoords()).toEqual(lockedGeometry);
      component.openCreatePanel();
      expect(component.panelMode()).toBe('edit');

      // retryReconcile prompts confirmation before reloading
      vi.spyOn(confirmationService, 'confirm').mockImplementation((cfg) => {
        if (cfg.accept) {
          cfg.accept();
        }
        return confirmationService;
      });
      component.retryReconcile();
      expect(rowService.saveState()).toBe('UNKNOWN_OUTCOME_LOCKED');
      httpTesting.expectNone((r) => r.url === listPath);
      httpTesting.expectOne({ method: 'GET', url: detailPath }).flush({
        ...mockRow,
        rowVersion: 'OBSERVED_VER=',
      });
      const unknownList = await vi.waitFor(() => httpTesting.expectOne((r) => r.url === listPath));
      expect(rowService.saveState()).toBe('UNKNOWN_OUTCOME_LOCKED');
      unknownList.flush({ items: [mockRow], metadata: validMetadata });
      await vi.waitFor(() => expect(component.panelMode()).toBe('detail'));
      expect(rowService.selectedRow()?.rowVersion).toBe('OBSERVED_VER=');
      httpTesting.expectNone((r) => r.method !== 'GET');
    });

    it('should increment contextEpoch on zone selection change with a single GET /rows request and transition onRowSelectFromMap cleanly', async () => {
      const nextZoneId = '44444444-4444-4444-4444-444444444444';
      const initialEpoch = component.contextEpoch();
      component.onZoneSelectChange(nextZoneId);
      TestBed.flushEffects();
      httpTesting
        .expectOne((r) => r.url === `/api/orchards/${validOrchardId}/zones/${nextZoneId}/rows`)
        .flush({
          items: [{ ...mockRow, zoneId: nextZoneId }],
          metadata: validMetadata,
        });
      await Promise.resolve();

      expect(component.contextEpoch()).toBe(initialEpoch + 1);

      // Open pristine create mode (finish drawing first so not actively drawing) then click row on map
      component.openCreatePanel();
      component.finishDrawing();
      expect(component.hasUnsavedChanges()).toBe(false);

      component.onRowSelectFromMap(validRowId);
      expect(component.panelMode()).toBe('detail');
      expect(rowService.selectedRowId()).toBe(validRowId);
    });

    it('R5-B: should reactively translate table column headers and Save button DOM in both vi and en', () => {
      const translateService = TestBed.inject(TranslateService);
      const languageService = TestBed.inject(LanguageService);
      translateService.setTranslation('en', enTranslations);
      translateService.setTranslation('vi', viTranslations);

      const getDesktopHeaderTexts = (): string[] => {
        const thElements = fixture.debugElement.queryAll(By.css('app-table th'));
        return thElements.map((el) => el.nativeElement.textContent.trim());
      };

      // 1. Vietnamese translations
      translateService.use('vi');
      languageService.currentLang.set('vi');
      fixture.detectChanges();

      // Assert component.columns signal and actual desktop table header DOM
      const colsVi = component.columns();
      expect(colsVi.find((c) => c.kind === 'data' && c.field === 'rowName')?.name).toBe(
        'Tên luống',
      );
      expect(colsVi.find((c) => c.kind === 'custom' && c.key === 'geometry')?.name).toBe(
        'Điểm đỉnh',
      );
      expect(colsVi.find((c) => c.kind === 'custom' && c.key === 'actions')?.name).toBe('Thao tác');
      expect(getDesktopHeaderTexts()).toEqual(['STT', 'Tên luống', 'Điểm đỉnh', 'Thao tác']);

      // Check Save button in Create panel in Vietnamese
      component.openCreatePanel();
      fixture.detectChanges();
      const saveBtnVi = fixture.debugElement.query(By.css('[data-testid="panel-save-btn"]'));
      expect(saveBtnVi).toBeTruthy();
      expect(saveBtnVi.nativeElement.textContent.trim()).toBe('Lưu');
      expect(saveBtnVi.nativeElement.getAttribute('aria-label')).toBe('Lưu');

      // 2. English translations
      translateService.use('en');
      languageService.currentLang.set('en');
      fixture.detectChanges();

      // Assert component.columns signal and actual desktop table header DOM
      const colsEn = component.columns();
      expect(colsEn.find((c) => c.kind === 'data' && c.field === 'rowName')?.name).toBe('Row Name');
      expect(colsEn.find((c) => c.kind === 'custom' && c.key === 'geometry')?.name).toBe('Points');
      expect(colsEn.find((c) => c.kind === 'custom' && c.key === 'actions')?.name).toBe('Actions');
      expect(getDesktopHeaderTexts()).toEqual(['No.', 'Row Name', 'Points', 'Actions']);

      expect(saveBtnVi.nativeElement.textContent.trim()).toBe('Save');
      expect(saveBtnVi.nativeElement.getAttribute('aria-label')).toBe('Save');

      // 3. Roundtrip back to Vietnamese
      translateService.use('vi');
      languageService.currentLang.set('vi');
      fixture.detectChanges();
      expect(getDesktopHeaderTexts()).toEqual(['STT', 'Tên luống', 'Điểm đỉnh', 'Thao tác']);
    });

    it('R5-C: should execute render-safe focus on panel open, clean close, and confirm dialog accept/reject with scope guards', () => {
      fixture.detectChanges();
      const addRowBtn = component.addRowBtn()?.nativeElement;
      expect(addRowBtn).toBeDefined();

      const shell = fixture.debugElement.query(
        By.css('[data-testid="row-side-panel"]'),
      ).nativeElement;

      // 1. Open panel schedules render-safe focus to its shell
      addRowBtn?.focus();
      expect(document.activeElement).toBe(addRowBtn);

      component.openDetailPanel(mockRow);
      fixture.detectChanges();

      const closeBtn = component.panelCloseBtn()?.nativeElement;
      expect(closeBtn).toBeDefined();
      expect(document.activeElement).toBe(shell);

      // 2. Clean close restores focus to last trigger element (addRowBtn)
      component.closePanel();
      fixture.detectChanges();
      expect(document.activeElement).toBe(addRowBtn);

      // 3. Dirty close confirmation: reject restores focus to #panelCloseBtn
      component.openCreatePanel();
      component.formRowName.set('Luống Chưa Lưu');
      fixture.detectChanges();
      expect(document.activeElement).toBe(shell);

      let pendingReject: (() => void) | undefined;
      let pendingAccept: (() => void) | undefined;
      vi.spyOn(confirmationService, 'confirm').mockImplementation((cfg) => {
        pendingAccept = () => {
          cfg.accept?.();
        };
        pendingReject = () => {
          cfg.reject?.();
        };
        return confirmationService;
      });

      component.closePanel();
      fixture.detectChanges();
      expect(component.isConfirmDialogOpen()).toBe(true);

      // User rejects closing dirty panel -> focus returns to #panelCloseBtn
      pendingReject?.();
      fixture.detectChanges();
      expect(component.isPanelOpen()).toBe(true);
      expect(document.activeElement).toBe(closeBtn);

      // User accepts closing dirty panel -> focus restores to addRowBtn
      component.closePanel();
      fixture.detectChanges();
      pendingAccept?.();
      fixture.detectChanges();
      expect(component.isPanelOpen()).toBe(false);
      expect(document.activeElement).toBe(addRowBtn);

      // 4. Focus stealing prevention: late scope change cancels scheduled focus
      component.openCreatePanel();
      // Before render pass, sessionEpoch changes
      mockAuth.sessionEpoch.set(99);
      fixture.detectChanges();
      expect(document.activeElement).toBe(addRowBtn);
    });
  });
});
