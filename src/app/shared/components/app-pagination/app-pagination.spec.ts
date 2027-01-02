import { Component, signal, viewChild } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  MissingTranslationHandler,
  MissingTranslationHandlerParams,
  provideTranslateService,
  TranslateService,
} from '@ngx-translate/core';
import { PrimeNG } from 'primeng/config';
import { en as primeEn } from 'primelocale/js/en.js';
import { vi as primeVi } from 'primelocale/js/vi.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppPaginationComponent } from './app-pagination';
import { PageChangeEvent, PageSize } from './models/pagination.model';
import { isValidPageSize } from './utils/pagination.util';

class SharedTestMissingTranslationHandler implements MissingTranslationHandler {
  handle(params: MissingTranslationHandlerParams): string {
    let res = params.key;
    if (params.interpolateParams) {
      for (const [k, v] of Object.entries(params.interpolateParams)) {
        res = res.replace(new RegExp(`{{\\s*${k}\\s*}}`, 'g'), String(v));
      }
    }
    return res;
  }
}

@Component({
  standalone: true,
  imports: [AppPaginationComponent],
  template: `
    <app-pagination
      [pageIndex]="pageIndex()"
      [pageSize]="pageSize()"
      [totalRecords]="totalRecords()"
      [listName]="listName()"
      [pageLinkSize]="pageLinkSize()"
      (pageChange)="onPageChange($event)"
    />
  `,
})
class TestHostComponent {
  public readonly pageIndex = signal<number>(0);
  public readonly pageSize = signal<PageSize>(12);
  public readonly totalRecords = signal<number>(120);
  public readonly listName = signal<string>('products');
  public readonly pageLinkSize = signal<number | undefined>(undefined);
  public readonly paginationComponent = viewChild(AppPaginationComponent);

  public readonly emittedEvents: PageChangeEvent[] = [];
  public autoApplyUpdates = false;

  /**
   * Records emitted pageChange event payload and optionally synchronizes host signals.
   * @param event - Emitted PageChangeEvent payload.
   */
  public onPageChange(event: PageChangeEvent): void {
    this.emittedEvents.push(event);
    if (this.autoApplyUpdates) {
      this.pageIndex.set(event.pageIndex);
      if (isValidPageSize(event.pageSize)) {
        this.pageSize.set(event.pageSize);
      }
    }
  }
}

@Component({
  standalone: true,
  imports: [AppPaginationComponent],
  template: `
    <app-pagination
      [pageIndex]="pageIndex1()"
      [pageSize]="pageSize1()"
      [totalRecords]="100"
      listName="items"
      (pageChange)="onPageChange1($event)"
    />
    <app-pagination
      [pageIndex]="pageIndex2()"
      [pageSize]="pageSize2()"
      [totalRecords]="200"
      listName="products"
      (pageChange)="onPageChange2($event)"
    />
  `,
})
class DualPaginationHostComponent {
  public readonly pageIndex1 = signal<number>(0);
  public readonly pageSize1 = signal<PageSize>(12);
  public readonly events1: PageChangeEvent[] = [];

  public readonly pageIndex2 = signal<number>(0);
  public readonly pageSize2 = signal<PageSize>(25);
  public readonly events2: PageChangeEvent[] = [];

  /**
   * Records pageChange events emitted by the first pagination instance.
   * @param event - Emitted PageChangeEvent payload.
   */
  public onPageChange1(event: PageChangeEvent): void {
    this.events1.push(event);
  }

  /**
   * Records pageChange events emitted by the second pagination instance.
   * @param event - Emitted PageChangeEvent payload.
   */
  public onPageChange2(event: PageChangeEvent): void {
    this.events2.push(event);
  }
}

describe('AppPaginationComponent', () => {
  let fixture: ComponentFixture<TestHostComponent>;
  let host: TestHostComponent;
  let translate: TranslateService;
  let element: HTMLElement;

  beforeEach(async () => {
    if (typeof window !== 'undefined' && !window.matchMedia) {
      Object.defineProperty(window, 'matchMedia', {
        writable: true,
        value: vi.fn().mockImplementation((query: string) => ({
          matches: false,
          media: query,
          onchange: null,
          addListener: vi.fn(),
          removeListener: vi.fn(),
          addEventListener: vi.fn(),
          removeEventListener: vi.fn(),
          dispatchEvent: vi.fn(),
        })),
      });
    }

    if (typeof Element !== 'undefined' && !Element.prototype.scrollIntoView) {
      Element.prototype.scrollIntoView = vi.fn();
    }

    await TestBed.configureTestingModule({
      imports: [AppPaginationComponent, TestHostComponent, DualPaginationHostComponent],
      providers: [
        provideTranslateService({
          missingTranslationHandler: {
            provide: MissingTranslationHandler,
            useClass: SharedTestMissingTranslationHandler,
          },
        }),
      ],
    }).compileComponents();

    translate = TestBed.inject(TranslateService);
    const primeNg = TestBed.inject(PrimeNG);
    primeNg.setTranslation(primeEn);
    translate.setTranslation('en', {});
    translate.setTranslation('vi', {
      '{{from}}–{{to}} of {{total}} {{listName}}': '{{from}}–{{to}} trong {{total}} {{listName}}',
      'Rows per page': 'Số hàng mỗi trang',
    });
    translate.use('en');

    fixture = TestBed.createComponent(TestHostComponent);
    host = fixture.componentInstance;
    await fixture.whenStable();
    element = fixture.nativeElement;
  });

  afterEach(() => {
    document.querySelectorAll('.p-select-overlay, .p-select-panel').forEach((el) => el.remove());
  });

  /**
   * Drives PrimeNG Select using genuine native DOM events (ArrowDown, click combobox, click option).
   * @param size - Page size option to select (12, 25, or 50).
   * @param container - Root DOM element containing the component under test.
   * @returns Promise resolving when DOM updates and change detection settle.
   */
  const chooseSizeViaDom = async (
    size: number | string,
    container: HTMLElement = element,
  ): Promise<void> => {
    const combobox =
      container.querySelector<HTMLElement>('[role="combobox"]') ??
      container.querySelector<HTMLElement>('p-select');
    if (combobox) {
      combobox.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
      combobox.click();
    }
    fixture.changeDetectorRef.markForCheck();
    await fixture.whenStable();

    const str = String(size);
    const options = Array.from(
      document.querySelectorAll<HTMLElement>('.p-select-option, [role="option"]'),
    );
    const targetOption = options.find((opt) => opt.textContent?.trim() === str);
    if (targetOption) {
      targetOption.click();
    }
    fixture.changeDetectorRef.markForCheck();
    await fixture.whenStable();
  };

  describe('1. Controlled inputs & initial render', () => {
    it('should render paginator, select, and stats text without emitting any events', () => {
      const paginator = element.querySelector('p-paginator');
      const select = element.querySelector('p-select');
      const stats = element.querySelector('.app-pagination-stats');

      expect(paginator).not.toBeNull();
      expect(select).not.toBeNull();
      expect(stats).not.toBeNull();
      expect(stats?.textContent?.trim()).toBe('1–12 of 120 products');
      expect(host.emittedEvents.length).toBe(0);
    });

    it('should not emit events when parent updates inputs', async () => {
      host.pageIndex.set(1);
      host.listName.set('items');
      fixture.changeDetectorRef.markForCheck();
      await fixture.whenStable();

      expect(host.emittedEvents.length).toBe(0);
      const stats = element.querySelector('.app-pagination-stats');
      expect(stats?.textContent?.trim()).toBe('13–24 of 120 items');
    });
  });

  describe('2. Page navigation event emission & boundary behavior', () => {
    it('should emit strictly one event with correct payload when Next button is clicked', async () => {
      const nextBtn = element.querySelector<HTMLButtonElement>(
        '.p-paginator-next, button[aria-label="Next Page"]',
      );
      expect(nextBtn).not.toBeNull();

      nextBtn?.click();
      await fixture.whenStable();

      expect(host.emittedEvents.length).toBe(1);
      expect(host.emittedEvents[0]).toEqual({
        pageIndex: 1,
        pageSize: 12,
        first: 12,
      });
    });

    it('should emit strictly one event with separate payload when Prev button is clicked', async () => {
      host.pageIndex.set(1);
      fixture.changeDetectorRef.markForCheck();
      await fixture.whenStable();
      expect(host.emittedEvents.length).toBe(0);

      const prevBtn = element.querySelector<HTMLButtonElement>(
        '.p-paginator-prev, button[aria-label="Previous Page"]',
      );
      expect(prevBtn).not.toBeNull();

      prevBtn?.click();
      await fixture.whenStable();

      expect(host.emittedEvents.length).toBe(1);
      expect(host.emittedEvents[0]).toEqual({
        pageIndex: 0,
        pageSize: 12,
        first: 0,
      });
    });

    it('should emit strictly one event when a page number button is clicked', async () => {
      const pageButtons = element.querySelectorAll('.p-paginator-page');
      expect(pageButtons.length).toBeGreaterThan(1);

      const page3Btn = pageButtons[2];
      if (page3Btn instanceof HTMLElement) {
        page3Btn.click();
      }
      await fixture.whenStable();

      expect(host.emittedEvents.length).toBe(1);
      expect(host.emittedEvents[0]).toEqual({
        pageIndex: 2,
        pageSize: 12,
        first: 24,
      });
    });

    it('should offer the first and last page buttons only when there are more than five pages', async () => {
      const jumps = (): number =>
        element.querySelectorAll('.p-paginator-first, .p-paginator-last').length;
      expect(jumps()).toBe(2);
      host.totalRecords.set(60);
      fixture.changeDetectorRef.markForCheck();
      await fixture.whenStable();
      expect(jumps()).toBe(0);
      expect(element.querySelectorAll('.p-paginator-prev, .p-paginator-next').length).toBe(2);
    });

    it('should put the total first and name the page size before the page buttons', () => {
      const select = element.querySelector<HTMLInputElement>('p-select [role="combobox"]');
      const label = element.querySelector<HTMLLabelElement>('label');
      expect(label?.htmlFor).toBe(select?.id);
      expect(label?.textContent?.trim()).toBe('Rows per page');
      const order = [
        element.querySelector('.app-pagination-stats'),
        label,
        element.querySelector('p-select'),
        element.querySelector('p-paginator'),
      ];
      for (const [index, part] of order.entries()) {
        const next = order[index + 1];
        if (next)
          expect(part?.compareDocumentPosition(next)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
      }
    });

    it('should have First and Prev natively disabled on the first page', () => {
      const firstBtn = element.querySelector<HTMLButtonElement>(
        '.p-paginator-first, button[aria-label="First Page"]',
      );
      const prevBtn = element.querySelector<HTMLButtonElement>(
        '.p-paginator-prev, button[aria-label="Previous Page"]',
      );

      expect(firstBtn?.disabled).toBe(true);
      expect(firstBtn?.hasAttribute('disabled')).toBe(true);
      expect(prevBtn?.disabled).toBe(true);
      expect(prevBtn?.hasAttribute('disabled')).toBe(true);
    });

    it('should enable First and Prev natively when pageIndex > 0', async () => {
      host.pageIndex.set(1);
      fixture.changeDetectorRef.markForCheck();
      await fixture.whenStable();

      const firstBtn = element.querySelector<HTMLButtonElement>(
        '.p-paginator-first, button[aria-label="First Page"]',
      );
      const prevBtn = element.querySelector<HTMLButtonElement>(
        '.p-paginator-prev, button[aria-label="Previous Page"]',
      );

      expect(firstBtn?.disabled).toBe(false);
      expect(firstBtn?.hasAttribute('disabled')).toBe(false);
      expect(prevBtn?.disabled).toBe(false);
      expect(prevBtn?.hasAttribute('disabled')).toBe(false);
    });

    it('should have Next and Last disabled on the last page', async () => {
      host.pageIndex.set(9);
      fixture.changeDetectorRef.markForCheck();
      await fixture.whenStable();

      const nextBtn = element.querySelector<HTMLButtonElement>(
        '.p-paginator-next, button[aria-label="Next Page"]',
      );
      const lastBtn = element.querySelector<HTMLButtonElement>(
        '.p-paginator-last, button[aria-label="Last Page"]',
      );

      expect(nextBtn?.disabled || nextBtn?.classList.contains('p-disabled')).toBe(true);
      expect(lastBtn?.disabled || lastBtn?.classList.contains('p-disabled')).toBe(true);
    });

    it('should not emit events when clicking disabled First button on page 0', async () => {
      const firstBtn = element.querySelector<HTMLButtonElement>(
        '.p-paginator-first, button[aria-label="First Page"]',
      );
      firstBtn?.click();
      await fixture.whenStable();

      expect(host.emittedEvents.length).toBe(0);
    });
  });

  describe('3. Page size change event emission & parent reconciliation', () => {
    it('should emit strictly one event resetting pageIndex to 0 when starting from pageIndex > 0', async () => {
      host.pageIndex.set(2);
      fixture.changeDetectorRef.markForCheck();
      await fixture.whenStable();
      expect(host.emittedEvents.length).toBe(0);

      await chooseSizeViaDom(25);

      expect(host.emittedEvents.length).toBe(1);
      expect(host.emittedEvents[0]).toEqual({
        pageIndex: 0,
        pageSize: 25,
        first: 0,
      });
    });

    it('should not emit any event when selecting the currently active page size', async () => {
      await chooseSizeViaDom(12);

      expect(host.emittedEvents.length).toBe(0);
    });

    it('should update Select and stats consistently when parent accepts page size change', async () => {
      host.autoApplyUpdates = true;
      host.pageIndex.set(1);
      fixture.changeDetectorRef.markForCheck();
      await fixture.whenStable();

      await chooseSizeViaDom(25);

      expect(host.emittedEvents.length).toBe(1);
      expect(host.pageSize()).toBe(25);
      expect(host.pageIndex()).toBe(0);

      const stats = element.querySelector('.app-pagination-stats');
      expect(stats?.textContent?.trim()).toBe('1–25 of 120 products');
      expect(element.querySelector('[role="combobox"]')?.textContent?.trim()).toBe('25');
    });

    it('should support full 12 -> 25 -> 50 -> 12 cycle with parent accepted updates', async () => {
      host.autoApplyUpdates = true;

      // Navigate to page 3 (index 2) first
      host.pageIndex.set(2);
      fixture.changeDetectorRef.markForCheck();
      await fixture.whenStable();
      expect(host.emittedEvents.length).toBe(0);

      // Step 1: 12 -> 25
      await chooseSizeViaDom(25);
      expect(host.emittedEvents.length).toBe(1);
      expect(host.emittedEvents[0]).toEqual({ pageIndex: 0, pageSize: 25, first: 0 });
      expect(host.pageSize()).toBe(25);
      expect(host.pageIndex()).toBe(0);
      expect(element.querySelector('[role="combobox"]')?.textContent?.trim()).toBe('25');
      let stats = element.querySelector('.app-pagination-stats');
      expect(stats?.textContent?.trim()).toBe('1–25 of 120 products');
      let prevBtn = element.querySelector<HTMLButtonElement>(
        '.p-paginator-prev, button[aria-label="Previous Page"]',
      );
      expect(prevBtn?.hasAttribute('disabled')).toBe(true);

      // Step 2: 25 -> 50
      await chooseSizeViaDom(50);
      expect(host.emittedEvents.length).toBe(2);
      expect(host.emittedEvents[1]).toEqual({ pageIndex: 0, pageSize: 50, first: 0 });
      expect(host.pageSize()).toBe(50);
      expect(host.pageIndex()).toBe(0);
      expect(element.querySelector('[role="combobox"]')?.textContent?.trim()).toBe('50');
      stats = element.querySelector('.app-pagination-stats');
      expect(stats?.textContent?.trim()).toBe('1–50 of 120 products');
      prevBtn = element.querySelector<HTMLButtonElement>(
        '.p-paginator-prev, button[aria-label="Previous Page"]',
      );
      expect(prevBtn?.hasAttribute('disabled')).toBe(true);

      // Step 3: 50 -> 12
      await chooseSizeViaDom(12);
      expect(host.emittedEvents.length).toBe(3);
      expect(host.emittedEvents[2]).toEqual({ pageIndex: 0, pageSize: 12, first: 0 });
      expect(host.pageSize()).toBe(12);
      expect(host.pageIndex()).toBe(0);
      expect(element.querySelector('[role="combobox"]')?.textContent?.trim()).toBe('12');
      stats = element.querySelector('.app-pagination-stats');
      expect(stats?.textContent?.trim()).toBe('1–12 of 120 products');
      prevBtn = element.querySelector<HTMLButtonElement>(
        '.p-paginator-prev, button[aria-label="Previous Page"]',
      );
      expect(prevBtn?.hasAttribute('disabled')).toBe(true);
    });

    it('should reconcile Select value back to parent input when parent rejects consecutive updates', async () => {
      // autoApplyUpdates is false -> host keeps pageSize at 12
      await chooseSizeViaDom(25);

      expect(host.emittedEvents.length).toBe(1);
      expect(host.pageSize()).toBe(12);

      const stats = element.querySelector('.app-pagination-stats');
      expect(stats?.textContent?.trim()).toBe('1–12 of 120 products');
      expect(element.querySelector('[role="combobox"]')?.textContent?.trim()).toBe('12');

      // Consecutive rejected attempt: selecting 25 again without parent accepting
      await chooseSizeViaDom(25);
      expect(host.emittedEvents.length).toBe(2);
      expect(host.emittedEvents[1]).toEqual({ pageIndex: 0, pageSize: 25, first: 0 });
      expect(host.pageSize()).toBe(12);
      expect(element.querySelector('[role="combobox"]')?.textContent?.trim()).toBe('12');
    });

    it('should synchronize Select when parent delays update then accepts', async () => {
      // Host does not apply update immediately
      await chooseSizeViaDom(25);

      expect(host.emittedEvents.length).toBe(1);
      expect(host.pageSize()).toBe(12);
      expect(element.querySelector('[role="combobox"]')?.textContent?.trim()).toBe('12');

      // Host accepts update later
      host.pageSize.set(25);
      host.pageIndex.set(0);
      fixture.changeDetectorRef.markForCheck();
      await fixture.whenStable();

      const stats = element.querySelector('.app-pagination-stats');
      expect(stats?.textContent?.trim()).toBe('1–25 of 120 products');
      expect(element.querySelector('[role="combobox"]')?.textContent?.trim()).toBe('25');
      expect(host.emittedEvents.length).toBe(1);
    });
  });

  describe('4. Safe clamping, simultaneous inputs & out-of-bounds handling', () => {
    it('should safely calculate range and clamp pageIndex without emitting events when totalRecords decreases', async () => {
      host.pageIndex.set(4);
      fixture.changeDetectorRef.markForCheck();
      await fixture.whenStable();
      expect(host.emittedEvents.length).toBe(0);

      host.totalRecords.set(25);
      fixture.changeDetectorRef.markForCheck();
      await fixture.whenStable();

      expect(host.emittedEvents.length).toBe(0);
      const stats = element.querySelector('.app-pagination-stats');
      expect(stats?.textContent?.trim()).toBe('25–25 of 25 products');
    });

    it('should handle simultaneous parent updates to totalRecords, pageIndex, and pageSize', async () => {
      host.totalRecords.set(200);
      host.pageSize.set(50);
      host.pageIndex.set(3);
      fixture.changeDetectorRef.markForCheck();
      await fixture.whenStable();

      expect(host.emittedEvents.length).toBe(0);
      const stats = element.querySelector('.app-pagination-stats');
      expect(stats?.textContent?.trim()).toBe('151–200 of 200 products');
    });

    it('should transition totalRecords cleanly through 120 -> 25 -> 0 -> 120', async () => {
      // 120 records
      expect(element.querySelector('.app-pagination-stats')?.textContent?.trim()).toBe(
        '1–12 of 120 products',
      );

      // Transition to 25
      host.totalRecords.set(25);
      fixture.changeDetectorRef.markForCheck();
      await fixture.whenStable();
      expect(element.querySelector('.app-pagination-stats')?.textContent?.trim()).toBe(
        '1–12 of 25 products',
      );

      // Transition to 0
      host.totalRecords.set(0);
      fixture.changeDetectorRef.markForCheck();
      await fixture.whenStable();
      const hostEl = element.querySelector<HTMLElement>('app-pagination');
      expect(hostEl?.hidden).toBe(true);

      // Transition back to 120
      host.totalRecords.set(120);
      fixture.changeDetectorRef.markForCheck();
      await fixture.whenStable();
      expect(hostEl?.hidden).toBe(false);
      expect(element.querySelector('.app-pagination-stats')?.textContent?.trim()).toBe(
        '1–12 of 120 products',
      );
      expect(host.emittedEvents.length).toBe(0);
    });
  });

  describe('5. Zero records hiding, zero footprint & overlay cleanup', () => {
    it('should completely hide host and render no controls when totalRecords is 0', async () => {
      host.totalRecords.set(0);
      fixture.changeDetectorRef.markForCheck();
      await fixture.whenStable();

      const hostEl = element.querySelector<HTMLElement>('app-pagination');
      expect(hostEl?.hidden).toBe(true);
      expect(hostEl?.style.display).toBe('none');

      expect(element.querySelector('p-paginator')).toBeNull();
      expect(element.querySelector('p-select')).toBeNull();
      expect(element.querySelector('.app-pagination-stats')).toBeNull();

      const focusable = element.querySelectorAll('button, [tabindex="0"], select, input');
      expect(focusable.length).toBe(0);
      expect(host.emittedEvents.length).toBe(0);
    });

    it('should transition between 0 and positive totalRecords without emitting events', async () => {
      host.totalRecords.set(0);
      fixture.changeDetectorRef.markForCheck();
      await fixture.whenStable();
      expect(host.emittedEvents.length).toBe(0);

      host.totalRecords.set(50);
      fixture.changeDetectorRef.markForCheck();
      await fixture.whenStable();
      expect(host.emittedEvents.length).toBe(0);

      const hostEl = element.querySelector<HTMLElement>('app-pagination');
      expect(hostEl?.hidden).toBe(false);
      expect(element.querySelector('p-paginator')).not.toBeNull();
    });

    it('should close open Select overlay and clean up cleanly when totalRecords drops to 0', async () => {
      const combobox =
        element.querySelector<HTMLElement>('[role="combobox"]') ??
        element.querySelector<HTMLElement>('p-select');
      combobox?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
      combobox?.click();
      fixture.changeDetectorRef.markForCheck();
      await fixture.whenStable();

      // Transition totalRecords to 0
      host.totalRecords.set(0);
      fixture.changeDetectorRef.markForCheck();
      await fixture.whenStable();

      const hostEl = element.querySelector<HTMLElement>('app-pagination');
      expect(hostEl?.hidden).toBe(true);

      const overlay = document.querySelector('.p-select-overlay, .p-select-panel');
      const isOverlayHidden =
        !overlay ||
        overlay.classList.contains('p-overlay-hidden') ||
        (overlay instanceof HTMLElement && overlay.style.display === 'none') ||
        getComputedStyle(overlay).display === 'none' ||
        !document.body.contains(overlay);
      expect(isOverlayHidden).toBe(true);
    });
  });

  describe('6. Numeric policy, configuration errors & malformed event rejection', () => {
    it('should throw an explicit error when totalRecords is negative or a float, across all paths', () => {
      host.totalRecords.set(-5);
      expect(() => fixture.detectChanges()).toThrow(
        '[AppPagination] totalRecords must be a non-negative safe integer.',
      );

      host.totalRecords.set(120.5);
      expect(() => fixture.detectChanges()).toThrow(
        '[AppPagination] totalRecords must be a non-negative safe integer.',
      );
    });

    it('should throw an explicit error when pageIndex is fractional, across both hidden and visible paths', () => {
      host.totalRecords.set(0);
      host.pageIndex.set(0.5);
      expect(() => fixture.detectChanges()).toThrow(/pageIndex/);

      host.totalRecords.set(100);
      host.pageIndex.set(1.5);
      expect(() => fixture.detectChanges()).toThrow(/pageIndex/);
    });

    it('should throw an explicit error when pageSize is not 12, 25, or 50, across both hidden and visible paths', () => {
      const hiddenFixture = TestBed.createComponent(AppPaginationComponent);
      hiddenFixture.componentRef.setInput('totalRecords', 0);
      hiddenFixture.componentRef.setInput('listName', 'items');
      hiddenFixture.componentRef.setInput('pageSize', 10);
      expect(() => hiddenFixture.detectChanges()).toThrow(/pageSize/);

      const visibleFixture = TestBed.createComponent(AppPaginationComponent);
      visibleFixture.componentRef.setInput('totalRecords', 100);
      visibleFixture.componentRef.setInput('listName', 'items');
      visibleFixture.componentRef.setInput('pageSize', 30);
      expect(() => visibleFixture.detectChanges()).toThrow(/pageSize/);
    });

    it('should throw an explicit error when pageLinkSize is not a positive safe integer, across all paths', () => {
      host.totalRecords.set(0);
      host.pageLinkSize.set(0);
      expect(() => fixture.detectChanges()).toThrow(
        '[AppPagination] pageLinkSize must be a positive safe integer.',
      );

      host.totalRecords.set(120);
      host.pageLinkSize.set(-2);
      expect(() => fixture.detectChanges()).toThrow(
        '[AppPagination] pageLinkSize must be a positive safe integer.',
      );

      host.pageLinkSize.set(2.5);
      expect(() => fixture.detectChanges()).toThrow(
        '[AppPagination] pageLinkSize must be a positive safe integer.',
      );
    });

    it('should reject malformed or fractional event.page without emitting', async () => {
      host.paginationComponent()?.onPaginatorChange({ page: 0.5 });
      await fixture.whenStable();
      expect(host.emittedEvents.length).toBe(0);
    });

    it('should reject malformed or fractional event.first without emitting', async () => {
      host.paginationComponent()?.onPaginatorChange({ first: 0.5 });
      await fixture.whenStable();
      expect(host.emittedEvents.length).toBe(0);

      host.paginationComponent()?.onPaginatorChange({ first: -12 });
      await fixture.whenStable();
      expect(host.emittedEvents.length).toBe(0);
    });

    it('should reject out-of-bounds page transitions without emitting', async () => {
      host.paginationComponent()?.onPaginatorChange({ page: 99 });
      await fixture.whenStable();
      expect(host.emittedEvents.length).toBe(0);

      host.paginationComponent()?.onPaginatorChange({ page: -1 });
      await fixture.whenStable();
      expect(host.emittedEvents.length).toBe(0);
    });
  });

  describe('7. i18n & text interpolation', () => {
    it('should display correct range on first page and last page', async () => {
      let stats = element.querySelector('.app-pagination-stats');
      expect(stats?.textContent?.trim()).toBe('1–12 of 120 products');

      host.pageSize.set(25);
      host.pageIndex.set(4);
      fixture.changeDetectorRef.markForCheck();
      await fixture.whenStable();

      stats = element.querySelector('.app-pagination-stats');
      expect(stats?.textContent?.trim()).toBe('101–120 of 120 products');
    });

    it('should update text when listName changes and when language changes to VI', async () => {
      host.listName.set('Sản phẩm');
      fixture.changeDetectorRef.markForCheck();
      await fixture.whenStable();

      let stats = element.querySelector('.app-pagination-stats');
      expect(stats?.textContent?.trim()).toBe('1–12 of 120 sản phẩm');

      translate.use('vi');
      fixture.changeDetectorRef.markForCheck();
      await fixture.whenStable();

      stats = element.querySelector('.app-pagination-stats');
      expect(stats?.textContent?.trim()).toBe('1–12 trong 120 sản phẩm');

      expect(host.emittedEvents.length).toBe(0);
    });
  });

  describe('8. Instance isolation & unique DOM IDs', () => {
    it('should have distinct host ID and inputId within a single pagination instance', () => {
      const select = element.querySelector('p-select');
      expect(select).not.toBeNull();

      const hostId = select?.getAttribute('id');
      const inputEl = select?.querySelector('[id$="-select-input"]');
      const inputId = inputEl?.getAttribute('id');

      expect(hostId).toBeTruthy();
      expect(inputId).toBeTruthy();
      expect(hostId).not.toBe(inputId);

      // Verify no duplicate IDs within the component DOM tree
      const allIdElements = element.querySelectorAll('[id]');
      const ids: string[] = [];
      allIdElements.forEach((el) => {
        const id = el.getAttribute('id');
        if (id) {
          ids.push(id);
        }
      });
      const uniqueIds = new Set(ids);
      expect(ids.length).toBe(uniqueIds.size);
    });

    it('should assign unique select IDs to multiple pagination instances without collision', async () => {
      const dualFixture = TestBed.createComponent(DualPaginationHostComponent);
      dualFixture.changeDetectorRef.markForCheck();
      await dualFixture.whenStable();

      const selects = dualFixture.nativeElement.querySelectorAll('p-select');
      expect(selects.length).toBe(2);

      const id1 = selects[0].getAttribute('id');
      const id2 = selects[1].getAttribute('id');

      expect(id1).toBeTruthy();
      expect(id2).toBeTruthy();
      expect(id1).not.toBe(id2);

      // Verify all IDs across both instances are completely unique
      const allIdElements = dualFixture.nativeElement.querySelectorAll('[id]');
      const ids: string[] = [];
      allIdElements.forEach((el: Element) => {
        const id = el.getAttribute('id');
        if (id) {
          ids.push(id);
        }
      });
      const uniqueIds = new Set(ids);
      expect(ids.length).toBe(uniqueIds.size);
    });

    it('should isolate state and events between multiple independent pagination instances', async () => {
      const dualFixture = TestBed.createComponent(DualPaginationHostComponent);
      dualFixture.changeDetectorRef.markForCheck();
      await dualFixture.whenStable();

      const dualHost = dualFixture.componentInstance;
      const paginationElements = dualFixture.nativeElement.querySelectorAll('app-pagination');
      expect(paginationElements.length).toBe(2);

      // Trigger navigation on instance 1 (Next button)
      const nextBtn1 = paginationElements[0].querySelector(
        '.p-paginator-next, button[aria-label="Next Page"]',
      );
      if (nextBtn1 instanceof HTMLElement) {
        nextBtn1.click();
      }
      dualFixture.changeDetectorRef.markForCheck();
      await dualFixture.whenStable();

      // Instance 1 emitted event
      expect(dualHost.events1.length).toBe(1);
      expect(dualHost.events1[0]).toEqual({ pageIndex: 1, pageSize: 12, first: 12 });

      // Instance 2 emitted 0 events and was completely unaffected
      expect(dualHost.events2.length).toBe(0);
    });
  });

  describe('9. Mounted pagination locale notification & aria-label updates', () => {
    it('should update mounted Paginator accessible names without remounting on locale switch VI -> EN -> VI', async () => {
      const primeNg = TestBed.inject(PrimeNG);

      // Start in VI locale
      primeNg.setTranslation(primeVi);
      translate.use('vi');
      fixture.changeDetectorRef.markForCheck();
      await fixture.whenStable();

      // Check mounted button aria-labels in VI
      const firstBtn = element.querySelector<HTMLButtonElement>('.p-paginator-first');
      const prevBtn = element.querySelector<HTMLButtonElement>('.p-paginator-prev');
      const nextBtn = element.querySelector<HTMLButtonElement>('.p-paginator-next');
      const lastBtn = element.querySelector<HTMLButtonElement>('.p-paginator-last');
      const pageBtn = element.querySelector<HTMLButtonElement>('.p-paginator-page');

      expect(firstBtn?.getAttribute('aria-label')).toBe('Trang đầu');
      expect(prevBtn?.getAttribute('aria-label')).toBe('Trang trước');
      expect(nextBtn?.getAttribute('aria-label')).toBe('Trang sau');
      expect(lastBtn?.getAttribute('aria-label')).toBe('Trang cuối');
      expect(pageBtn?.getAttribute('aria-label')).toBe('Trang 1');

      // Clear any prior events
      host.emittedEvents.length = 0;

      // Switch to EN while mounted
      primeNg.setTranslation(primeEn);
      translate.use('en');
      fixture.changeDetectorRef.markForCheck();
      await fixture.whenStable();

      // Assert DOM aria-labels updated to EN without remounting
      expect(firstBtn?.getAttribute('aria-label')).toBe('First Page');
      expect(prevBtn?.getAttribute('aria-label')).toBe('Previous Page');
      expect(nextBtn?.getAttribute('aria-label')).toBe('Next Page');
      expect(lastBtn?.getAttribute('aria-label')).toBe('Last Page');
      expect(pageBtn?.getAttribute('aria-label')).toBe('Page 1');

      // Assert zero false pageChange events emitted
      expect(host.emittedEvents.length).toBe(0);
      expect(host.pageIndex()).toBe(0);
      expect(host.pageSize()).toBe(12);

      // Switch back to VI while mounted
      primeNg.setTranslation(primeVi);
      translate.use('vi');
      fixture.changeDetectorRef.markForCheck();
      await fixture.whenStable();

      // Assert DOM aria-labels updated back to VI
      expect(firstBtn?.getAttribute('aria-label')).toBe('Trang đầu');
      expect(prevBtn?.getAttribute('aria-label')).toBe('Trang trước');
      expect(nextBtn?.getAttribute('aria-label')).toBe('Trang sau');
      expect(lastBtn?.getAttribute('aria-label')).toBe('Trang cuối');
      expect(pageBtn?.getAttribute('aria-label')).toBe('Trang 1');

      // Assert zero false pageChange events emitted
      expect(host.emittedEvents.length).toBe(0);
      expect(host.pageIndex()).toBe(0);
      expect(host.pageSize()).toBe(12);
    });
  });
});
