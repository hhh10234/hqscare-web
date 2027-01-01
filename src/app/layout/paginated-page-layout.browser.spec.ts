import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { providePrimeNG } from 'primeng/config';
import { page } from 'vitest/browser';
import { AppPreset } from '@core/theme/constants/app-preset.constants';
import { AppTableComponent } from '@shared/components/app-table/app-table';
import { AppPaginationComponent } from '@shared/components/app-pagination/app-pagination';

@Component({
  imports: [AppTableComponent, AppPaginationComponent],
  template: `
    <header class="sticky top-0 z-20 h-20"></header>
    <main class="layout-content flex-1 overflow-y-auto">
      <section class="app-paginated-page flex flex-col gap-6">
        <div class="app-paginated-region flex min-w-0 flex-col gap-4">
          <h2>Contracts</h2>
          <app-table
            [data]="rows"
            [columns]="[{ kind: 'data', field: 'name', name: 'Name' }]"
            rowKey="id"
            cardsBelow="md"
            [loading]="loading()"
            loadingMode="overlay"
            ariaLabel="Contracts"
          />
          <footer class="app-pagination-footer">
            <app-pagination [pageSize]="50" [totalRecords]="120" listName="Contracts" />
          </footer>
        </div>
      </section>
    </main>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class PaginatedPage {
  readonly rows = Array.from({ length: 50 }, (_, id) => ({ id, name: `Contract ${id}` }));
  readonly loading = signal(false);
}

describe('Paginated page layout', () => {
  let fixture: ComponentFixture<PaginatedPage>;
  let root: HTMLElement;

  beforeEach(async () => {
    await page.viewport(1280, 800);
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService({ lang: 'en' }),
        providePrimeNG({ theme: { preset: AppPreset } }),
      ],
    });
    fixture = TestBed.createComponent(PaginatedPage);
    await fixture.whenStable();
    root = fixture.nativeElement;
  });

  afterEach(() => window.scrollTo(0, 0));

  /**
   * Finds a rendered element.
   * @param selector - CSS selector.
   * @returns {HTMLElement} The first match.
   */
  function part(selector: string): HTMLElement {
    const element = root.querySelector<HTMLElement>(selector);
    if (!element) throw new Error(`Missing ${selector}`);
    return element;
  }

  it('shows every row of the page without a scroll area of its own', () => {
    const viewport = part('.app-table-viewport');
    expect(viewport.scrollHeight).toBeLessThanOrEqual(viewport.clientHeight);
    expect(part('tbody tr:last-child').getBoundingClientRect().bottom).toBeLessThanOrEqual(
      viewport.getBoundingClientRect().bottom,
    );
  });

  it('joins the page controls to the bottom edge of the table', () => {
    const table = part('.app-table-viewport').getBoundingClientRect();
    const footer = part('.app-pagination-footer').getBoundingClientRect();
    expect(Math.abs(footer.top - table.bottom)).toBeLessThanOrEqual(1);
    expect(Math.round(footer.left)).toBe(Math.round(table.left));
    expect(Math.round(footer.right)).toBe(Math.round(table.right));
  });

  it('keeps the column names below the top bar while the page scrolls', async () => {
    window.scrollTo(0, 900);
    const topBar = part('header').getBoundingClientRect();
    expect(topBar.top).toBe(0);
    await expect
      .poll(() => part('thead th').getBoundingClientRect().top)
      .toBeCloseTo(topBar.bottom, 0);
    // Buttons in the rows are positioned elements; they have to slide under the names as well.
    for (const cell of root.querySelectorAll<HTMLElement>('tbody td'))
      cell.style.position = 'relative';
    const names = part('thead th').getBoundingClientRect();
    for (const y of [names.top + 1, names.top + names.height / 2, names.bottom - 2])
      expect(document.elementFromPoint(names.left + 5, y)?.closest('thead')).not.toBeNull();
  });

  it('keeps its height while a page reloads', async () => {
    const height = part('.app-table-viewport').getBoundingClientRect().height;
    fixture.componentInstance.loading.set(true);
    await fixture.whenStable();
    expect(part('.app-table-viewport').getBoundingClientRect().height).toBe(height);
  });
});

it('keeps the height of a short table outside a paginated page while it reloads', async () => {
  @Component({
    imports: [AppTableComponent],
    template: `<app-table
      [data]="[{ id: 1, name: 'One' }]"
      [columns]="[{ kind: 'data', field: 'name', name: 'Name' }]"
      rowKey="id"
      [loading]="loading()"
      loadingMode="overlay"
      ariaLabel="Lots"
    />`,
    changeDetection: ChangeDetectionStrategy.OnPush,
  })
  class Panel {
    readonly loading = signal(false);
  }
  await page.viewport(1280, 800);
  TestBed.configureTestingModule({
    providers: [
      provideTranslateService({ lang: 'en' }),
      providePrimeNG({ theme: { preset: AppPreset } }),
    ],
  });
  const fixture = TestBed.createComponent(Panel);
  await fixture.whenStable();
  const viewport = fixture.nativeElement.querySelector('.app-table-viewport');
  const height = viewport.getBoundingClientRect().height;
  fixture.componentInstance.loading.set(true);
  await fixture.whenStable();
  expect(viewport.getBoundingClientRect().height).toBe(height);
});
