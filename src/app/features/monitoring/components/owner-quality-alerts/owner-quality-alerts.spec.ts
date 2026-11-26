import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  MissingTranslationHandler,
  MissingTranslationHandlerParams,
  provideTranslateService,
  TranslateService,
} from '@ngx-translate/core';
import { describe, expect, it } from 'vitest';
import { OwnerQualityAlerts } from './owner-quality-alerts';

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
 * Type guard verifying whether an unknown value is a non-null object with all string values.
 * @param value - The unknown value to validate.
 * @returns {value is Record<string, string>} True when the value is a dictionary where every value is a string.
 */
function isRecord(value: unknown): value is Record<string, string> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }
  return Object.values(value).every((val) => typeof val === 'string');
}

const viCatalogPath = path.resolve(process.cwd(), 'public/i18n/vi.json');
const parsedCatalog: unknown = JSON.parse(fs.readFileSync(viCatalogPath, 'utf8'));
const viCatalogContent = isRecord(parsedCatalog) ? parsedCatalog : {};
const qualityAlertsExpectedViLabel = viCatalogContent['Quality Alerts'] ?? '';

class TestMissingTranslationHandler implements MissingTranslationHandler {
  /**
   * Resolves missing translations by returning the key with interpolated parameters.
   * @param params - The missing translation parameters containing the key and interpolation values.
   * @returns {string} The interpolated fallback translation string.
   */
  handle(params: MissingTranslationHandlerParams): string {
    let result = params.key;
    if (params.interpolateParams) {
      for (const [k, v] of Object.entries(params.interpolateParams)) {
        result = result.replace(new RegExp(`{{\\s*${k}\\s*}}`, 'g'), String(v));
      }
    }
    return result;
  }
}

@Component({
  standalone: true,
  imports: [OwnerQualityAlerts],
  template: `
    <app-owner-quality-alerts
      [hasUnknownCost]="hasUnknownCost()"
      [hasUnrecordedLaborCost]="hasUnrecordedLaborCost()"
      [unrecordedLaborTasksCount]="unrecordedLaborTasksCount()"
      [costAttributionStatus]="costAttributionStatus()"
      [inventoryShortagesCount]="inventoryShortagesCount()"
    />
  `,
})
class TestHostComponent {
  readonly hasUnknownCost = signal<boolean>(false);
  readonly hasUnrecordedLaborCost = signal<boolean>(false);
  readonly unrecordedLaborTasksCount = signal<number>(0);
  readonly costAttributionStatus = signal<string | null | undefined>(null);
  readonly inventoryShortagesCount = signal<number>(0);
}

describe('OwnerQualityAlerts', () => {
  let fixture: ComponentFixture<TestHostComponent>;
  let host: TestHostComponent;
  let translateService: TranslateService;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [TestHostComponent],
      providers: [
        provideTranslateService({
          missingTranslationHandler: {
            provide: MissingTranslationHandler,
            useClass: TestMissingTranslationHandler,
          },
        }),
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(TestHostComponent);
    host = fixture.componentInstance;
    translateService = TestBed.inject(TranslateService);
    fixture.detectChanges();
  });

  it('renders nothing when no alerts are active', () => {
    const section = fixture.nativeElement.querySelector('section');
    expect(section).toBeNull();
  });

  it('renders unknown cost alert when hasUnknownCost is true', () => {
    host.hasUnknownCost.set(true);
    fixture.detectChanges();

    const alert = fixture.nativeElement.querySelector('.data-alert-unknown-cost');
    expect(alert).toBeTruthy();
    expect(fixture.nativeElement.textContent).toContain(
      'Operational cost contains unrecorded or unknown items.',
    );
  });

  it('renders unrecorded labor alert when hasUnrecordedLaborCost is true', () => {
    host.hasUnrecordedLaborCost.set(true);
    host.unrecordedLaborTasksCount.set(4);
    fixture.detectChanges();

    const alert = fixture.nativeElement.querySelector('.data-alert-unrecorded-labor');
    expect(alert).toBeTruthy();
    expect(fixture.nativeElement.textContent).toContain('Unrecorded labor cost tasks: 4');
  });

  it('renders inconsistent attribution alert only when status exactly matches InconsistentAttribution', () => {
    // 1. Safe other status: Attributed
    host.costAttributionStatus.set('Attributed');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.data-alert-inconsistent-attribution')).toBeNull();

    // 2. Safe string containing substring: NotInconsistent
    host.costAttributionStatus.set('NotInconsistent');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.data-alert-inconsistent-attribution')).toBeNull();

    // 3. Exact published constant
    host.costAttributionStatus.set('InconsistentAttribution');
    fixture.detectChanges();
    const alert = fixture.nativeElement.querySelector('.data-alert-inconsistent-attribution');
    expect(alert).toBeTruthy();
    expect(fixture.nativeElement.textContent).toContain(
      'Cost attribution is inconsistent across records.',
    );
  });

  it('renders inventory shortages alert when inventoryShortagesCount > 0', () => {
    host.inventoryShortagesCount.set(2);
    fixture.detectChanges();

    const alert = fixture.nativeElement.querySelector('.data-alert-inventory-shortages');
    expect(alert).toBeTruthy();
    expect(fixture.nativeElement.textContent).toContain('Inventory shortage items: 2');
  });

  it('translates section aria-label to actual Vietnamese catalog label and reactively updates on language switch to English', async () => {
    expect(qualityAlertsExpectedViLabel).toBe('Cảnh báo chất lượng');

    translateService.setTranslation('vi', viCatalogContent);
    translateService.setTranslation('en', {});
    translateService.use('vi');

    host.hasUnknownCost.set(true);
    fixture.detectChanges();
    await fixture.whenStable();

    const section: HTMLElement | null = fixture.nativeElement.querySelector('section');
    expect(section).toBeTruthy();
    expect(section?.getAttribute('aria-label')).toBe(qualityAlertsExpectedViLabel);

    // Reactive language switch to English
    translateService.use('en');
    fixture.detectChanges();
    await fixture.whenStable();

    expect(section?.getAttribute('aria-label')).toBe('Quality Alerts');

    // Reactive switch back to Vietnamese
    translateService.use('vi');
    fixture.detectChanges();
    await fixture.whenStable();

    expect(section?.getAttribute('aria-label')).toBe(qualityAlertsExpectedViLabel);
  });
});
