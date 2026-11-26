import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  MissingTranslationHandler,
  MissingTranslationHandlerParams,
  provideTranslateService,
} from '@ngx-translate/core';
import { describe, expect, it } from 'vitest';
import { CanonicalIndicator } from '@app/features/monitoring/models/owner-indicator.model';
import { OwnerIndicatorCard } from './owner-indicator-card';

class TestMissingTranslationHandler implements MissingTranslationHandler {
  handle(params: MissingTranslationHandlerParams): string {
    return params.key;
  }
}

@Component({
  standalone: true,
  imports: [OwnerIndicatorCard],
  template: `
    <app-owner-indicator-card
      [indicatorType]="indicatorType()"
      [count]="count()"
      [loading]="loading()"
      [selected]="selected()"
      (selectCard)="onSelected()"
    />
  `,
})
class TestHostComponent {
  readonly indicatorType = signal<CanonicalIndicator>('TodayWork');
  readonly count = signal<number | null>(15);
  readonly loading = signal<boolean>(false);
  readonly selected = signal<boolean>(false);

  selectedEmitted = false;

  onSelected(): void {
    this.selectedEmitted = true;
  }
}

describe('OwnerIndicatorCard', () => {
  let fixture: ComponentFixture<TestHostComponent>;
  let host: TestHostComponent;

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
    fixture.detectChanges();
  });

  it('renders indicator card with natural English title key and count', () => {
    const el: HTMLElement = fixture.nativeElement;
    const button = el.querySelector('button');
    expect(button).toBeTruthy();
    expect(button?.getAttribute('data-indicator')).toBe('TodayWork');
    expect(button?.getAttribute('aria-pressed')).toBe('false');

    const titleH3 = el.querySelector('h3');
    expect(titleH3?.textContent?.trim()).toBe("Today's Work");

    const countSpan = el.querySelector('.data-count');
    expect(countSpan?.textContent?.trim()).toBe('15');
  });

  it('maps canonical indicator to matching English title phrases', () => {
    host.indicatorType.set('InventoryShortages');
    fixture.detectChanges();

    const titleH3 = fixture.nativeElement.querySelector('h3');
    expect(titleH3?.textContent?.trim()).toBe('Inventory Shortages');
  });

  it('renders 0 when count is null and not loading', () => {
    host.count.set(null);
    fixture.detectChanges();

    const countSpan = fixture.nativeElement.querySelector('.data-count');
    expect(countSpan?.textContent?.trim()).toBe('0');
  });

  it('renders skeleton instead of count when loading is true', () => {
    host.loading.set(true);
    fixture.detectChanges();

    const skeleton = fixture.nativeElement.querySelector('p-skeleton');
    expect(skeleton).toBeTruthy();

    const countSpan = fixture.nativeElement.querySelector('.data-count');
    expect(countSpan).toBeNull();
  });

  it('applies selected border, ring, and aria-pressed="true" when selected is true', () => {
    host.selected.set(true);
    fixture.detectChanges();

    const button = fixture.nativeElement.querySelector('button');
    expect(button?.getAttribute('aria-pressed')).toBe('true');
    expect(button?.classList.contains('border-primary')).toBe(true);
    expect(button?.classList.contains('ring-primary')).toBe(true);
  });

  it('emits select output when user clicks button', () => {
    const button = fixture.nativeElement.querySelector('button');
    button.click();
    expect(host.selectedEmitted).toBe(true);
  });
});
