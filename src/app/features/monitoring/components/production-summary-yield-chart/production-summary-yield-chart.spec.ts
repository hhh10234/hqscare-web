import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  MissingTranslationHandler,
  MissingTranslationHandlerParams,
  provideTranslateService,
} from '@ngx-translate/core';
import { describe, expect, it } from 'vitest';
import { NormalizedProductionSummary } from '@app/features/monitoring/models/production-summary.model';
import { ProductionSummaryYieldChart } from './production-summary-yield-chart';

class TestMissingTranslationHandler implements MissingTranslationHandler {
  handle(params: MissingTranslationHandlerParams): string {
    return params.key;
  }
}

describe('ProductionSummaryYieldChart', () => {
  let fixture: ComponentFixture<ProductionSummaryYieldChart>;
  let component: ProductionSummaryYieldChart;

  const mockSummary: NormalizedProductionSummary = {
    cropSeasonId: 'season-1',
    seasonName: 'Spring 2026',
    orchardId: 'orchard-1',
    orchardName: 'Grand Orchard',
    zoneId: 'zone-1',
    zoneName: 'Zone Alpha',
    totalYield: 30000,
    isPublished: true,
    publicationDate: '2026-11-20',
    publishedAt: '2026-11-20T08:00:00Z',
    harvestRecordsCount: 12,
    grades: [
      {
        harvestGradeId: 'g-1',
        gradeName: 'Grade 1 (Premium)',
        quantity: 18000,
        percentage: 60,
        color: '#10b981',
      },
      {
        harvestGradeId: 'g-2',
        gradeName: 'Grade 2 (Standard)',
        quantity: 12000,
        percentage: 40,
        color: '#3b82f6',
      },
    ],
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ProductionSummaryYieldChart],
      providers: [
        provideTranslateService({
          missingTranslationHandler: {
            provide: MissingTranslationHandler,
            useClass: TestMissingTranslationHandler,
          },
        }),
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(ProductionSummaryYieldChart);
    component = fixture.componentInstance;
  });

  it('renders empty message when summary is null', () => {
    fixture.componentRef.setInput('summary', null);
    fixture.detectChanges();

    const compiled = fixture.nativeElement;
    expect(compiled.querySelector('.data-empty-yield-chart')).toBeTruthy();
    expect(compiled.textContent).toContain('No harvest grade records available for this summary.');
  });

  it('computes SVG slices with proportional dash lengths', () => {
    fixture.componentRef.setInput('summary', mockSummary);
    fixture.detectChanges();

    expect(component.slices().length).toBe(2);
    expect(component.slices()[0].percentage).toBe(60);
    expect(component.slices()[1].percentage).toBe(40);

    const circles = fixture.nativeElement.querySelectorAll('circle');
    // 1 base circle + 2 slice circles = 3 circles
    expect(circles.length).toBe(3);
  });

  it('renders centered total yield formatted with kg', () => {
    fixture.componentRef.setInput('summary', mockSummary);
    fixture.detectChanges();

    const compiled = fixture.nativeElement;
    expect(compiled.textContent).toContain('30.000 kg');
  });

  it('renders accessible legend items with names, weights, and percentages', () => {
    fixture.componentRef.setInput('summary', mockSummary);
    fixture.detectChanges();

    const compiled = fixture.nativeElement;
    expect(compiled.textContent).toContain('Grade 1 (Premium)');
    expect(compiled.textContent).toContain('18.000 kg');
    expect(compiled.textContent).toContain('60%');

    expect(compiled.textContent).toContain('Grade 2 (Standard)');
    expect(compiled.textContent).toContain('12.000 kg');
    expect(compiled.textContent).toContain('40%');
  });

  it('formats null or undefined kilograms with dash', () => {
    expect(component.formatKg(null)).toBe('—');
    expect(component.formatKg(undefined)).toBe('—');
  });

  it('shows and hides interactive tooltip on hover or keyboard focus events (R4)', () => {
    fixture.componentRef.setInput('summary', mockSummary);
    fixture.detectChanges();

    expect(component.activeTooltip()).toBeNull();

    const sliceCircles = fixture.nativeElement.querySelectorAll('circle[role="graphics-symbol"]');
    expect(sliceCircles.length).toBeGreaterThanOrEqual(1);

    const centerLabel = fixture.nativeElement.querySelector('.data-center-label');
    expect(centerLabel).toBeTruthy();
    expect(centerLabel?.classList.contains('opacity-0')).toBe(false);

    const firstSlice = sliceCircles[0];
    expect(firstSlice instanceof SVGElement && firstSlice.localName === 'circle').toBe(true);
    if (!(firstSlice instanceof SVGElement && firstSlice.localName === 'circle')) {
      return;
    }

    // Test focus event dispatch
    firstSlice.dispatchEvent(new Event('focus'));
    fixture.detectChanges();

    expect(component.activeTooltip()).toEqual({
      gradeName: 'Grade 1 (Premium)',
      quantityText: '18.000 kg',
      formattedPercentage: '60%',
    });

    const tooltipOverlay = fixture.nativeElement.querySelector('.data-donut-tooltip');
    expect(tooltipOverlay).toBeTruthy();
    expect(tooltipOverlay.textContent).toContain('Grade 1 (Premium)');
    expect(tooltipOverlay.textContent).toContain('18.000 kg');
    expect(tooltipOverlay.textContent).toContain('(60%)');
    expect(centerLabel?.classList.contains('opacity-0')).toBe(true);

    // Test blur event dispatch
    firstSlice.dispatchEvent(new Event('blur'));
    fixture.detectChanges();

    expect(component.activeTooltip()).toBeNull();
    expect(fixture.nativeElement.querySelector('.data-donut-tooltip')).toBeFalsy();
    expect(centerLabel?.classList.contains('opacity-0')).toBe(false);

    // Test mouseenter event dispatch
    firstSlice.dispatchEvent(new MouseEvent('mouseenter'));
    fixture.detectChanges();

    expect(component.activeTooltip()).not.toBeNull();
    expect(fixture.nativeElement.querySelector('.data-donut-tooltip')).toBeTruthy();
    expect(centerLabel?.classList.contains('opacity-0')).toBe(true);

    // Test mouseleave event dispatch
    firstSlice.dispatchEvent(new MouseEvent('mouseleave'));
    fixture.detectChanges();

    expect(component.activeTooltip()).toBeNull();
    expect(fixture.nativeElement.querySelector('.data-donut-tooltip')).toBeFalsy();
    expect(centerLabel?.classList.contains('opacity-0')).toBe(false);
  });
});
