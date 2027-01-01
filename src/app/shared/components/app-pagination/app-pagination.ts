import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { PrimeNG } from 'primeng/config';
import { Paginator, PaginatorState } from 'primeng/paginator';
import { Select } from 'primeng/select';
import {
  DEFAULT_PAGE_LINK_SIZE,
  DEFAULT_PAGE_SIZE,
  PAGE_SIZE_SELECT_OPTIONS,
} from './constants/pagination.constants';
import {
  PageChangeEvent,
  PageSize,
  PageSizeOption,
  PaginationRange,
} from './models/pagination.model';
import {
  calculatePaginationRange,
  calculateTotalPages,
  clampPageIndex,
  isValidPageSize,
} from './utils/pagination.util';

/**
 * Sequential counter to assign unique accessible IDs across multiple pagination instances.
 */
let nextPaginationInstanceId = 0;

/**
 * Reusable presentation pagination component wrapping PrimeNG Paginator and Select.
 * Emits strictly one typed pageChange event on user navigation or page size change.
 * Completely hidden when totalRecords is 0 with zero layout footprint and no focusable controls.
 */
@Component({
  selector: 'app-pagination',
  imports: [FormsModule, TranslatePipe, Paginator, Select],
  templateUrl: './app-pagination.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[hidden]': 'isHidden()',
    '[class.app-pagination-hidden]': 'isHidden()',
    '[style.display]': 'isHidden() ? "none" : "block"',
  },
})
export class AppPaginationComponent {
  private readonly destroyRef = inject(DestroyRef);
  private readonly primeNg = inject(PrimeNG, { optional: true });
  private readonly translate = inject(TranslateService, { optional: true });
  private readonly cdr = inject(ChangeDetectorRef);

  /**
   * Reactive signal incremented upon PrimeNG or ngx-translate locale settlement to re-check child components.
   */
  protected readonly localeVersion = signal<number>(0);

  /**
   * ViewChild reference to PrimeNG Paginator component for state reconciliation.
   */
  protected readonly paginatorRef = viewChild<Paginator>(Paginator);

  /**
   * ViewChild reference to PrimeNG Select component for overlay cleanup and reconciliation.
   */
  protected readonly selectRef = viewChild<Select>(Select);

  /**
   * Unique instance ID preventing DOM ID collisions across multiple pagination instances.
   */
  protected readonly instanceId = `app-pagination-${++nextPaginationInstanceId}`;

  /**
   * Unique DOM ID assigned to the page size select host element.
   */
  protected readonly selectHostId = `${this.instanceId}-select-host`;

  /**
   * Unique DOM ID assigned to the page size select accessible input element.
   */
  protected readonly selectInputId = `${this.instanceId}-select-input`;

  /**
   * Reactive viewport width indicator for responsive page link sizing.
   */
  protected readonly isNarrowViewport = signal<boolean>(false);

  /**
   * Reactive interaction trigger enabling post-render reconciliation of controlled child components.
   */
  private readonly interactionTrigger = signal<number>(0);

  /**
   * Translation key template for localized pagination statistics text.
   */
  protected readonly showingKey = '{{from}}–{{to}} of {{total}} {{listName}}';

  /**
   * Up to this many pages every page has its own button, so jumping to the first or last one adds nothing.
   */
  protected readonly pageLinksWithoutJumps = DEFAULT_PAGE_LINK_SIZE;

  /**
   * Static select options for page size dropdown [12, 25, 50].
   */
  protected readonly pageSizeOptions: PageSizeOption[] = [...PAGE_SIZE_SELECT_OPTIONS];

  /**
   * Zero-based active page index passed from parent.
   */
  public readonly pageIndex = input<number>(0);

  /**
   * Number of items displayed per page (default: 12).
   */
  public readonly pageSize = input<PageSize>(DEFAULT_PAGE_SIZE);

  /**
   * Total number of records in the data set.
   */
  public readonly totalRecords = input.required<number>();

  /**
   * Pre-translated localized name of the item list (e.g. "products" or "sản phẩm").
   */
  public readonly listName = input.required<string>();

  /**
   * Optional override for number of page link buttons displayed.
   */
  public readonly pageLinkSize = input<number | undefined>(undefined);

  /**
   * Output event emitted when user navigates page or changes page size.
   */
  public readonly pageChange = output<PageChangeEvent>();

  /**
   * Validates all configuration inputs according to strict numeric policies.
   * Throws explicit descriptive errors on any contract violation across all execution paths.
   */
  private validateInputs(): void {
    const total = this.totalRecords();
    if (!Number.isSafeInteger(total) || total < 0) {
      throw new Error('[AppPagination] totalRecords must be a non-negative safe integer.');
    }
    const size = this.pageSize();
    if (!isValidPageSize(size)) {
      throw new Error('[AppPagination] pageSize must be 12, 25, or 50.');
    }
    const index = this.pageIndex();
    if (!Number.isSafeInteger(index)) {
      throw new Error('[AppPagination] pageIndex must be a safe integer.');
    }
    const linkSize = this.pageLinkSize();
    if (linkSize !== undefined && (!Number.isSafeInteger(linkSize) || linkSize <= 0)) {
      throw new Error('[AppPagination] pageLinkSize must be a positive safe integer.');
    }
  }

  /**
   * Indicates whether the entire component is hidden (totalRecords === 0).
   * Validates configuration inputs across all paths, including when hidden.
   */
  public readonly isHidden = computed<boolean>(() => {
    this.validateInputs();
    return this.totalRecords() === 0;
  });

  /**
   * List name as it reads inside a sentence: list titles start with a capital, the text after a number does not.
   */
  protected readonly sentenceName = computed<string>(() => {
    const name = this.listName();
    return name.charAt(0).toLocaleLowerCase() + name.slice(1);
  });

  /**
   * Number of pages for the current page size.
   */
  protected readonly totalPages = computed<number>(() =>
    calculateTotalPages(this.totalRecords(), this.pageSize()),
  );

  /**
   * Safely clamped zero-based page index guaranteed within valid bounds.
   */
  public readonly safePageIndex = computed<number>(() => {
    this.validateInputs();
    if (this.isHidden()) {
      return 0;
    }
    return clampPageIndex(this.pageIndex(), this.pageSize(), this.totalRecords());
  });

  /**
   * Clamped zero-based offset of the first record (safePageIndex * pageSize).
   */
  public readonly safeFirst = computed<number>(() => {
    return this.safePageIndex() * this.pageSize();
  });

  /**
   * Calculated display range (1-based from, to) and safe indices.
   */
  public readonly range = computed<PaginationRange>(() => {
    this.validateInputs();
    if (this.isHidden()) {
      return { from: 0, to: 0, safePageIndex: 0, safeFirst: 0 };
    }
    return calculatePaginationRange(this.pageIndex(), this.pageSize(), this.totalRecords());
  });

  /**
   * Responsive page link count adapting to viewport width.
   * Throws an explicit error if custom pageLinkSize is not a positive safe integer.
   */
  public readonly effectivePageLinkSize = computed<number>(() => {
    this.validateInputs();
    const custom = this.pageLinkSize();
    if (custom !== undefined) {
      return custom;
    }
    return this.isNarrowViewport() ? 3 : DEFAULT_PAGE_LINK_SIZE;
  });

  /**
   * PassThrough (PT) configuration enforcing native disabled attribute on First button on page 0.
   * Tracks localeVersion reactively to ensure mounted Paginator change detection runs on language switch.
   */
  public readonly paginatorPt = computed(() => {
    this.localeVersion();
    const isFirstDisabled = this.safePageIndex() === 0;
    return {
      first: {
        disabled: isFirstDisabled ? true : undefined,
      },
    };
  });

  /**
   * Initializes responsive viewport listeners, hides overlays on zero records,
   * synchronizes controlled Paginator and Select state without microtask race conditions,
   * and listens to PrimeNG and ngx-translate locale notifications to re-check mounted child components.
   */
  constructor() {
    if (this.primeNg?.translationObserver) {
      const sub = this.primeNg.translationObserver.subscribe(() => {
        this.localeVersion.update((v) => v + 1);
        this.cdr.markForCheck();
        const paginator = this.paginatorRef();
        if (paginator) {
          paginator.cd.markForCheck();
        }
      });
      this.destroyRef.onDestroy(() => {
        sub.unsubscribe();
      });
    }

    if (this.translate?.onLangChange) {
      const sub = this.translate.onLangChange.subscribe(() => {
        this.localeVersion.update((v) => v + 1);
        this.cdr.markForCheck();
        const paginator = this.paginatorRef();
        if (paginator) {
          paginator.cd.markForCheck();
        }
      });
      this.destroyRef.onDestroy(() => {
        sub.unsubscribe();
      });
    }

    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      try {
        const mediaQuery = window.matchMedia('(max-width: 640px)');
        this.isNarrowViewport.set(mediaQuery.matches);
        const listener = (event: MediaQueryListEvent): void => {
          this.isNarrowViewport.set(event.matches);
        };
        mediaQuery.addEventListener('change', listener);
        this.destroyRef.onDestroy(() => {
          mediaQuery.removeEventListener('change', listener);
        });
      } catch {
        // Fallback for test runners without full MediaQueryList support
      }
    }

    effect(() => {
      if (this.isHidden()) {
        this.selectRef()?.hide();
      }
    });

    effect(() => {
      this.localeVersion();
      const paginator = this.paginatorRef();
      if (paginator) {
        paginator.cd.markForCheck();
      }
      this.cdr.markForCheck();
    });

    effect(() => {
      this.interactionTrigger();
      const expectedSize = this.pageSize();
      const expectedFirst = this.safeFirst();

      const select = this.selectRef();
      if (select && select.value !== expectedSize) {
        select.writeValue(expectedSize);
      }

      const paginator = this.paginatorRef();
      if (paginator && paginator.first !== expectedFirst) {
        paginator.first = expectedFirst;
        paginator.updatePageLinks();
        paginator.updatePaginatorState();
      }
    });
  }

  /**
   * Handles page change events emitted by PrimeNG Paginator.
   * Emits pageChange only for valid user page navigation transitions.
   * @param event - Event state emitted from PrimeNG Paginator.
   */
  public onPaginatorChange(event: PaginatorState): void {
    if (this.isHidden()) {
      return;
    }

    const currentSafeIndex = this.safePageIndex();
    const currentSize = this.pageSize();
    const totalPages = calculateTotalPages(this.totalRecords(), currentSize);
    if (totalPages <= 0) {
      return;
    }

    let targetPageIndex: number | undefined;
    if (event.page !== undefined) {
      if (!Number.isSafeInteger(event.page)) {
        return;
      }
      targetPageIndex = event.page;
    } else if (event.first !== undefined) {
      if (!Number.isSafeInteger(event.first) || event.first < 0) {
        return;
      }
      targetPageIndex = Math.floor(event.first / currentSize);
    }

    if (targetPageIndex === undefined || !Number.isSafeInteger(targetPageIndex)) {
      return;
    }

    // Guard against out-of-bounds transitions
    if (targetPageIndex < 0 || targetPageIndex >= totalPages) {
      this.interactionTrigger.update((n) => n + 1);
      return;
    }

    // No-op if target page matches current safe page
    if (targetPageIndex === currentSafeIndex) {
      return;
    }

    const firstOffset = targetPageIndex * currentSize;
    this.pageChange.emit({
      pageIndex: targetPageIndex,
      pageSize: currentSize,
      first: firstOffset,
    });

    this.interactionTrigger.update((n) => n + 1);
  }

  /**
   * Handles page size change selection from PrimeNG Select.
   * Emits pageChange with pageIndex reset to 0.
   * @param newSize - Newly selected PageSize or candidate value.
   */
  public onPageSizeChange(newSize: unknown): void {
    if (this.isHidden()) {
      return;
    }
    if (typeof newSize !== 'number' || !isValidPageSize(newSize)) {
      return;
    }
    if (newSize === this.pageSize()) {
      return;
    }

    this.pageChange.emit({
      pageIndex: 0,
      pageSize: newSize,
      first: 0,
    });

    this.interactionTrigger.update((n) => n + 1);
  }
}
