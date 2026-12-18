import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  MissingTranslationHandler,
  MissingTranslationHandlerParams,
  provideTranslateService,
} from '@ngx-translate/core';
import { describe, expect, it } from 'vitest';
import { OwnerCostBreakdownChart } from './owner-cost-breakdown-chart';

class TestMissingTranslationHandler implements MissingTranslationHandler {
  handle(params: MissingTranslationHandlerParams): string {
    return params.key;
  }
}

describe('OwnerCostBreakdownChart', () => {
  let fixture: ComponentFixture<OwnerCostBreakdownChart>;
  let component: OwnerCostBreakdownChart;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [OwnerCostBreakdownChart],
      providers: [
        provideTranslateService({
          missingTranslationHandler: {
            provide: MissingTranslationHandler,
            useClass: TestMissingTranslationHandler,
          },
        }),
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(OwnerCostBreakdownChart);
    component = fixture.componentInstance;
  });

  it('should render pure SVG bar chart and companion table for valid cost streams', () => {
    fixture.componentRef.setInput('consumableCost', 1000000);
    fixture.componentRef.setInput('laborCost', 2000000);
    fixture.componentRef.setInput('directExpenses', 500000);
    fixture.componentRef.setInput('costAttributionStatus', 'Consistent');
    fixture.detectChanges();

    const compiled: HTMLElement = fixture.nativeElement;
    const chartWrapper = compiled.querySelector('.data-cost-chart-wrapper');
    expect(chartWrapper).toBeTruthy();

    const svg = compiled.querySelector('svg');
    expect(svg).toBeTruthy();

    expect(compiled.querySelector('app-table th.app-table-ordinal')?.textContent?.trim()).toBe(
      'No.',
    );
    expect(
      Array.from(compiled.querySelectorAll<HTMLTableRowElement>('app-table tbody tr'), (row) => [
        row.cells[0]?.textContent?.trim(),
        row.cells[1]?.textContent?.trim(),
      ]),
    ).toEqual([
      ['1', 'Verified Consumable Cost'],
      ['2', 'Recorded Labor Cost'],
      ['3', 'Direct Expenses'],
    ]);

    const consumableAmount = compiled.querySelector('.data-consumable-amount');
    expect(consumableAmount?.textContent?.trim()).toContain('1.000.000');

    const laborAmount = compiled.querySelector('.data-labor-amount');
    expect(laborAmount?.textContent?.trim()).toContain('2.000.000');

    const expensesAmount = compiled.querySelector('.data-expenses-amount');
    expect(expensesAmount?.textContent?.trim()).toContain('500.000');

    expect(component.consumableBarWidth()).toBe(50);
    expect(component.laborBarWidth()).toBe(100);
    expect(component.directBarWidth()).toBe(25);
  });

  it('should fail-closed and suppress chart when cost attribution is inconsistent', () => {
    fixture.componentRef.setInput('consumableCost', 1000000);
    fixture.componentRef.setInput('laborCost', 2000000);
    fixture.componentRef.setInput('directExpenses', 500000);
    fixture.componentRef.setInput('costAttributionStatus', 'Inconsistent');
    fixture.detectChanges();

    const compiled = fixture.nativeElement;
    const alert = compiled.querySelector('.data-attribution-inconsistent-alert');
    expect(alert).toBeTruthy();

    const chartWrapper = compiled.querySelector('.data-cost-chart-wrapper');
    expect(chartWrapper).toBeNull();
  });

  it('should display incomplete data warning when hasUnknownCost or hasUnrecordedLaborCost is true', () => {
    fixture.componentRef.setInput('hasUnknownCost', true);
    fixture.componentRef.setInput('hasUnrecordedLaborCost', false);
    fixture.componentRef.setInput('costAttributionStatus', 'Consistent');
    fixture.detectChanges();

    const compiled = fixture.nativeElement;
    const warning = compiled.querySelector('.data-incomplete-warning');
    expect(warning).toBeTruthy();
  });

  it('should format VND currency accurately', () => {
    expect(component.formatVnd(1500000)).toContain('1.500.000');
  });
});
