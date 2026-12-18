import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  MissingTranslationHandler,
  MissingTranslationHandlerParams,
  provideTranslateService,
  TranslateService,
} from '@ngx-translate/core';
import { firstValueFrom } from 'rxjs';
import { AppFilterComponent } from './app-filter';

class SharedTestMissingTranslationHandler implements MissingTranslationHandler {
  handle(params: MissingTranslationHandlerParams): string {
    return params.key;
  }
}
import {
  FilterApplyPayload,
  FilterChangePayload,
  FilterField,
  FilterResetPayload,
  FilterSort,
  FilterSortField,
} from './models/filter.model';

@Component({
  standalone: true,
  imports: [AppFilterComponent],
  template: `
    <app-filter
      [fields]="fields()"
      [initialValues]="initialValues()"
      [initialSort]="initialSort()"
      [sortFields]="sortFields()"
      [showSort]="showSort()"
      [showReset]="showReset()"
      [showApply]="showApply()"
      [syncInitialValues]="syncInitialValues()"
      [loading]="loading()"
      [disabled]="disabled()"
      (valuesChange)="onValuesChange($event)"
      (filterApply)="onFilterApply($event)"
      (filterReset)="onFilterReset($event)"
    >
      @if (showProjectedField()) {
        <button appFilterFields type="button" (click)="pickerClicks.update(increment)">
          Choose scope
        </button>
      }
      @if (showProjectedSubmit()) {
        <button appFilterFields type="submit">Search by scope</button>
      }
      @if (showProjectedAction()) {
        <button appFilterActions type="button" (click)="createClicks.update(increment)">
          Create item
        </button>
      }
    </app-filter>
  `,
})
class TestHostComponent {
  readonly fields = signal<readonly FilterField[]>([
    { type: 'text', key: 'keyword', labelKey: 'Keyword', defaultValue: 'defaultKw' },
    { type: 'number', key: 'minYield', labelKey: 'Min Yield', defaultValue: 5, min: 0, max: 100 },
    {
      type: 'select',
      key: 'status',
      labelKey: 'Status',
      defaultValue: 'active',
      options: [
        { labelKey: 'Active', value: 'active' },
        { labelKey: 'Inactive', value: 'inactive' },
      ],
    },
    {
      type: 'multi-select',
      key: 'regions',
      labelKey: 'Regions',
      options: [
        { labelKey: 'North', value: 'north' },
        { labelKey: 'South', value: 'south' },
      ],
    },
    { type: 'date', key: 'createdDate', labelKey: 'Created Date' },
    { type: 'date-range', key: 'harvestRange', labelKey: 'Harvest Range' },
    { type: 'boolean', key: 'certified', labelKey: 'Certified', defaultValue: true },
  ]);

  readonly initialValues = signal<Record<string, unknown> | null | undefined>(null);
  readonly initialSort = signal<FilterSort | null | undefined>(null);
  readonly sortFields = signal<readonly FilterSortField[] | null>(null);
  readonly showSort = signal(true);
  readonly showReset = signal(true);
  readonly showApply = signal(true);
  readonly showProjectedField = signal(false);
  readonly showProjectedSubmit = signal(false);
  readonly showProjectedAction = signal(false);
  readonly pickerClicks = signal(0);
  readonly createClicks = signal(0);

  /**
   * Counts activations of the projected control.
   * @param count - Previous activation count.
   * @returns The updated count.
   */
  readonly increment = (count: number): number => count + 1;
  readonly syncInitialValues = signal(false);
  readonly loading = signal<boolean>(false);
  readonly disabled = signal<boolean>(false);

  readonly valuesChangeEvents: FilterChangePayload[] = [];
  readonly filterApplyEvents: FilterApplyPayload[] = [];
  readonly filterResetEvents: FilterResetPayload[] = [];

  /**
   * Records emitted draft value changes from the Filter component.
   *
   * @param payload - The emitted FilterChangePayload.
   */
  onValuesChange(payload: FilterChangePayload): void {
    this.valuesChangeEvents.push(payload);
  }

  /**
   * Records emitted apply events from the Filter component.
   *
   * @param payload - The emitted FilterApplyPayload.
   */
  onFilterApply(payload: FilterApplyPayload): void {
    this.filterApplyEvents.push(payload);
  }

  /**
   * Records emitted reset events from the Filter component.
   *
   * @param payload - The emitted FilterResetPayload.
   */
  onFilterReset(payload: FilterResetPayload): void {
    this.filterResetEvents.push(payload);
  }
}

@Component({
  standalone: true,
  imports: [AppFilterComponent],
  template: `
    <app-filter [fields]="fields" />
    <app-filter [fields]="fields" />
  `,
})
class DualFilterHostComponent {
  readonly fields: readonly FilterField[] = [
    { type: 'text', key: 'search', labelKey: 'Search' },
    { type: 'select', key: 'status', labelKey: 'Status', options: [] },
  ];
}

describe('AppFilterComponent', () => {
  let fixture: ComponentFixture<TestHostComponent>;
  let host: TestHostComponent;
  let filterDebugElement: HTMLElement | null;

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
      imports: [TestHostComponent, DualFilterHostComponent],
      providers: [
        provideTranslateService({
          missingTranslationHandler: {
            provide: MissingTranslationHandler,
            useClass: SharedTestMissingTranslationHandler,
          },
        }),
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(TestHostComponent);
    host = fixture.componentInstance;
    await fixture.whenStable();
    filterDebugElement = fixture.nativeElement.querySelector('app-filter');
  });

  afterEach(() => {
    document
      .querySelectorAll('.p-popover, .p-select-overlay, .p-overlay')
      .forEach((el) => el.remove());
  });

  it('displays invalid localized text and blocks applying it only when date validation is enabled', async () => {
    const plainDate: FilterField = { type: 'date', key: 'plainDate', labelKey: 'Plain date' };
    const strictDate: FilterField = {
      type: 'date',
      key: 'strictDate',
      labelKey: 'Strict date',
      invalidDateMessageKey: 'Enter a valid report date.',
    };
    host.fields.set([plainDate, strictDate]);
    host.showReset.set(false);
    host.syncInitialValues.set(true);
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    const plain = root.querySelector<HTMLInputElement>('input[id$="-plainDate"]');
    const strict = root.querySelector<HTMLInputElement>('input[id$="-strictDate"]');
    const submit = root.querySelector<HTMLButtonElement>('button[type="submit"]');
    if (!plain || !strict || !submit) throw new Error('Filter controls are missing');
    expect(root.textContent).not.toContain('Reset');
    plain.value = '31/11/2026';
    plain.dispatchEvent(new Event('input', { bubbles: true }));
    submit.click();
    expect(host.filterApplyEvents.at(-1)?.values['plainDate']).toBeNull();
    strict.value = '1/12/2026';
    strict.dispatchEvent(new Event('input', { bubbles: true }));
    strict.dispatchEvent(new Event('blur'));
    submit.click();
    await fixture.whenStable();
    expect(strict.value).toBe('1/12/2026');
    expect(host.filterApplyEvents).toHaveLength(1);
    expect(root.textContent).toContain('Enter a valid report date.');
    host.fields.set([plainDate, { ...strictDate, showClear: false }]);
    await fixture.whenStable();
    expect(strict.value).toBe('1/12/2026');
    host.initialValues.set({ strictDate: '2026-12-02' });
    await fixture.whenStable();
    expect(strict.value).toBe('02/12/2026');
    submit.click();
    expect(host.filterApplyEvents.at(-1)?.values['strictDate']).toBe('2026-12-02');
  });

  it('places the projected action before Sort, Reset and Apply without submitting the form', async () => {
    host.showProjectedAction.set(true);
    await fixture.whenStable();

    const form = filterDebugElement?.querySelector('form');
    const row = form?.querySelector('.app-filter-action-row');
    const buttons = [...(row?.querySelectorAll('button') ?? [])];
    expect(buttons.map((button) => button.textContent?.trim())).toEqual([
      'Create item',
      'Sort',
      'Reset',
      'Apply',
    ]);
    const [create, , , apply] = buttons;
    expect(create?.type).toBe('button');
    create?.click();
    expect(host.createClicks()).toBe(1);
    expect(host.filterApplyEvents).toHaveLength(0);

    const keyword = form?.querySelector('input[type="text"]');
    keyword?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    if (apply) form?.requestSubmit(apply);
    expect(host.filterApplyEvents).toHaveLength(1);
    expect(host.createClicks()).toBe(1);
  });

  it('keeps the projected action operable as the only action and collapses the empty row', async () => {
    host.showSort.set(false);
    host.showReset.set(false);
    host.showApply.set(false);
    host.showProjectedAction.set(true);
    await fixture.whenStable();

    const row = filterDebugElement?.querySelector('.app-filter-action-row');
    const actions = row?.querySelector('.app-filter-actions');
    const create = actions?.querySelector('button');
    expect(row?.querySelectorAll('button')).toHaveLength(1);
    expect(actions?.matches(':empty')).toBe(false);
    create?.click();
    expect(host.createClicks()).toBe(1);
    expect(host.filterApplyEvents).toHaveLength(0);

    host.showProjectedAction.set(false);
    await fixture.whenStable();
    expect(row?.querySelector('button')).toBeNull();
    expect(actions?.matches(':empty')).toBe(true);
    expect(row?.classList.contains('has-[>.app-filter-actions:empty]:hidden')).toBe(true);
  });

  it('keeps a projected picker active with no configured fields or built-in actions', async () => {
    host.fields.set([]);
    host.showSort.set(false);
    host.showReset.set(false);
    host.showApply.set(false);
    host.showProjectedField.set(true);
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    const form = root.querySelector('app-filter form');
    const picker = form?.querySelector<HTMLButtonElement>('button[appFilterFields]');
    if (!form || !picker) throw new Error('Projected picker is missing');
    expect(form.querySelector('button[type="submit"]')).toBeNull();
    expect(picker.disabled).toBe(false);
    picker.click();
    expect(host.pickerClicks()).toBe(1);
    const submit = new Event('submit', { bubbles: true, cancelable: true });
    form.dispatchEvent(submit);
    expect(submit.defaultPrevented).toBe(true);
    expect(host.filterApplyEvents).toEqual([]);

    host.showProjectedSubmit.set(true);
    await fixture.whenStable();
    const projectedSubmit = form.querySelector<HTMLButtonElement>('button[type="submit"]');
    if (!projectedSubmit) throw new Error('Explicit projected submit button is missing');
    projectedSubmit.click();
    expect(host.filterApplyEvents).toEqual([{ values: {}, sort: null }]);
  });

  it('sets native maxlength and still rejects over-limit configured text on submit', async () => {
    host.fields.set([{ type: 'text', key: 'limited', labelKey: 'Keyword', maxLength: 5 }]);
    host.showProjectedField.set(true);
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    const text = root.querySelector<HTMLInputElement>('input[id$="-limited"]');
    const apply = root.querySelector<HTMLButtonElement>('button[type="submit"]');
    if (!text || !apply) throw new Error('Configured filter is missing');
    expect(text.maxLength).toBe(5);
    text.value = 'longer';
    text.dispatchEvent(new Event('input', { bubbles: true }));
    apply.click();
    expect(host.filterApplyEvents).toHaveLength(0);
    text.value = 'short';
    text.dispatchEvent(new Event('input', { bubbles: true }));
    apply.click();
    expect(host.filterApplyEvents.at(-1)?.values['limited']).toBe('short');
  });

  it('searches literal Select labels without translating them and still translates keyed labels', async () => {
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('vi', {
      Draft: 'Bản nháp',
      'All varieties': 'Tất cả giống cây',
    });
    await firstValueFrom(translate.use('vi'));
    host.fields.set([
      {
        type: 'select',
        key: 'variety',
        labelKey: 'Variety',
        allLabelKey: 'All varieties',
        searchable: true,
        options: [
          { label: 'Draft', labelKey: '', value: 'variety-id' },
          { labelKey: 'Draft', value: 'status-id' },
        ],
      },
    ]);
    await fixture.whenStable();

    const combo = filterDebugElement?.querySelector<HTMLElement>('[role="combobox"]');
    if (!combo) throw new Error('Missing Select combobox');
    expect(combo.textContent?.trim()).toBe('Tất cả giống cây');
    combo.click();
    await fixture.whenStable();

    const list = document.getElementById(combo.getAttribute('aria-controls') ?? '');
    const search = document.querySelector<HTMLInputElement>('.p-select-filter');
    if (!list || !search) throw new Error('Missing searchable Select controls');
    expect(
      Array.from(list.querySelectorAll('[role="option"]'), (item) => item.textContent?.trim()),
    ).toEqual(['Tất cả giống cây', 'Draft', 'Bản nháp']);

    search.value = 'Draft';
    search.dispatchEvent(new Event('input', { bubbles: true }));
    await fixture.whenStable();
    const matchingOptions = list.querySelectorAll<HTMLElement>('[role="option"]');
    expect(Array.from(matchingOptions, (item) => item.textContent?.trim())).toEqual(['Draft']);
    expect(host.valuesChangeEvents).toHaveLength(0);
    matchingOptions[0].click();
    await fixture.whenStable();
    expect(host.valuesChangeEvents).toHaveLength(1);
    expect(host.valuesChangeEvents[0].values).toEqual({ variety: 'variety-id' });
    expect(host.filterApplyEvents).toHaveLength(0);
  });

  it('keeps default Select search off and hides sorting only when configured', async () => {
    const combo = filterDebugElement?.querySelector<HTMLElement>(
      '[role="combobox"][id$="-status"]',
    );
    if (!combo) throw new Error('Missing default Select combobox');
    combo.click();
    await fixture.whenStable();
    expect(document.querySelector('.p-select-filter')).toBeNull();

    const sortButton = filterDebugElement?.querySelector<HTMLButtonElement>(
      'button[aria-controls$="-sort-popover"]',
    );
    expect(sortButton).toBeTruthy();
    host.showSort.set(false);
    host.initialSort.set({ sortBy: 'status', sortType: 'ASC' });
    await fixture.whenStable();
    expect(filterDebugElement?.querySelector('button[aria-controls$="-sort-popover"]')).toBeNull();
    expect(filterDebugElement?.querySelector('p-popover')).toBeNull();

    const applyButton =
      filterDebugElement?.querySelector<HTMLButtonElement>('button[type="submit"]');
    if (!applyButton) throw new Error('Missing Apply button');
    applyButton.click();
    await fixture.whenStable();
    expect(host.filterApplyEvents.map(({ sort }) => sort)).toEqual([null]);
  });

  describe('1. Render & Controls', () => {
    it('renders all 7 configured field types and 3 action buttons (Sort, Reset, Apply)', async () => {
      expect(filterDebugElement).not.toBeNull();
      const textInput = filterDebugElement?.querySelector('input[type="text"]');
      const numberInput = filterDebugElement?.querySelector('p-inputnumber');
      const selects = filterDebugElement?.querySelectorAll('p-select');
      const multiSelect = filterDebugElement?.querySelector('p-multiselect');
      const datePickers = filterDebugElement?.querySelectorAll('p-datepicker');
      const pButtons = filterDebugElement?.querySelectorAll('p-button');

      expect(textInput).not.toBeNull();
      expect(numberInput).not.toBeNull();
      expect(selects?.length).toBeGreaterThanOrEqual(2); // select and boolean
      expect(multiSelect).not.toBeNull();
      expect(datePickers?.length).toBe(2); // date and date-range
      expect(pButtons?.length).toBe(3); // sort, reset, apply

      const date = filterDebugElement?.querySelector<HTMLInputElement>('input[id$="-createdDate"]');
      const range = filterDebugElement?.querySelector<HTMLInputElement>(
        'input[id$="-harvestRange"]',
      );
      expect(date?.placeholder).toBe('Select date');
      expect(range?.placeholder).toBe('Select date range');

      host.fields.update((fields) =>
        fields.map((field) => {
          if (field.type === 'date') return { ...field, placeholderKey: 'Select creation date' };
          if (field.type === 'date-range')
            return { ...field, placeholderKey: 'Select harvest period' };
          return field;
        }),
      );
      await fixture.whenStable();
      expect(date?.placeholder).toBe('Select creation date');
      expect(range?.placeholder).toBe('Select harvest period');
    });

    it('standardizes text field base by using PrimeNG default sizing without text-sm utility override', () => {
      expect(filterDebugElement).not.toBeNull();
      const textInput = filterDebugElement?.querySelector('input[id*="-keyword"]');
      expect(textInput).not.toBeNull();
      expect(textInput?.classList.contains('w-full')).toBe(true);
      expect(textInput?.classList.contains('text-sm')).toBe(false);
    });

    it('uses semantic danger token text-[var(--app-danger-text)] for required asterisks and error messages', async () => {
      host.fields.set([{ type: 'text', key: 'requiredName', labelKey: 'Name', required: true }]);
      await fixture.whenStable();

      const asterisk = filterDebugElement?.querySelector('label span');
      expect(asterisk?.className).toContain('text-[var(--app-danger-text)]');
      expect(asterisk?.className).not.toContain('text-red-500');

      const filterComp = fixture.debugElement.children[0].injector.get(AppFilterComponent);
      filterComp.onApply(); // marks touched
      await fixture.whenStable();

      const errorDiv = filterDebugElement?.querySelector('[role="alert"]');
      expect(errorDiv?.className).toContain('text-[var(--app-danger-text)]');
      expect(errorDiv?.className).not.toContain('text-red-500');
    });
  });

  describe('2. Lifecycle & Zero Init Emit', () => {
    it('emits exactly 0 times on component initialization', () => {
      expect(host.valuesChangeEvents.length).toBe(0);
      expect(host.filterApplyEvents.length).toBe(0);
      expect(host.filterResetEvents.length).toBe(0);
    });
  });

  describe('3. Key Presence Semantics', () => {
    it('preserves intentional null/false/0 from initialValues over field.defaultValue', async () => {
      const customFixture = TestBed.createComponent(TestHostComponent);
      const customHost = customFixture.componentInstance;
      customHost.initialValues.set({
        status: null, // explicit All
        certified: false, // explicit false
        minYield: 0, // explicit 0
      });
      await customFixture.whenStable();

      const filterComp = customFixture.debugElement.children[0].injector.get(AppFilterComponent);
      const publicVals = filterComp.getPublicValues();

      expect(publicVals['status']).toBeNull();
      expect(publicVals['certified']).toBe(false);
      expect(publicVals['minYield']).toBe(0);
      // Missing keyword key takes defaultValue
      expect(publicVals['keyword']).toBe('defaultKw');
    });
  });

  describe('4. Draft Changes (valuesChange)', () => {
    it('emits valuesChange when user modifies a control value', async () => {
      const filterComp = fixture.debugElement.children[0].injector.get(AppFilterComponent);
      const kwControl = filterComp.form.get('keyword');
      expect(kwControl).not.toBeNull();

      if (kwControl) {
        kwControl.markAsDirty();
        kwControl.setValue('organic farm');
        await fixture.whenStable();

        expect(host.valuesChangeEvents.length).toBe(1);
        const event = host.valuesChangeEvents[0];
        expect(event.dirty).toBe(true);
        expect(event.valid).toBe(true);
        expect(event.values['keyword']).toBe('organic farm');
        expect(event.sort).toBeNull();
      }
    });
  });

  describe('5. Explicit Apply (filterApply) & Enter Submit Isolation (R1)', () => {
    it('emits filterApply with current normalized values and sort when form is valid', async () => {
      const applyBtn =
        filterDebugElement?.querySelector<HTMLButtonElement>('button[type="submit"]');
      expect(applyBtn).toBeTruthy();

      applyBtn?.click();
      await fixture.whenStable();

      expect(host.filterApplyEvents.length).toBe(1);
      const applied = host.filterApplyEvents[0];
      expect(applied.values['keyword']).toBe('defaultKw');
      expect(applied.values['status']).toBe('active');
      expect(applied.sort).toBeNull();
    });

    it('does not emit filterApply when form is invalid, and marks controls touched', async () => {
      host.fields.set([
        { type: 'text', key: 'requiredField', labelKey: 'Required', required: true },
      ]);
      await fixture.whenStable();

      const applyBtn =
        filterDebugElement?.querySelector<HTMLButtonElement>('button[type="submit"]');
      applyBtn?.click();
      await fixture.whenStable();

      expect(host.filterApplyEvents.length).toBe(0);
      const errorDiv = filterDebugElement?.querySelector('[role="alert"]');
      expect(errorDiv).not.toBeNull();
    });

    it('submits exactly once on form submission (count 0 -> 1) via native submit button click', async () => {
      const submitBtn =
        filterDebugElement?.querySelector<HTMLButtonElement>('button[type="submit"]');
      expect(submitBtn).not.toBeNull();

      submitBtn?.click();
      await fixture.whenStable();

      expect(host.filterApplyEvents.length).toBe(1);
    });

    it('selects options via native keyboard Enter on p-select and sort p-select controls without triggering filterApply (R1/R4)', async () => {
      const filterComp = fixture.debugElement.children[0].injector.get(AppFilterComponent);
      const initialApplyCount = host.filterApplyEvents.length;
      const initialValuesChangeCount = host.valuesChangeEvents.length;

      // 1. Native keyboard option selection on status p-select combobox
      const statusField = host.fields().find((f) => f.key === 'status');
      expect(statusField).toBeDefined();
      const statusCombobox = filterDebugElement?.querySelector<HTMLElement>(
        `#${statusField ? filterComp.getFieldId(statusField) : ''}`,
      );
      expect(statusCombobox).not.toBeNull();
      expect(statusCombobox?.getAttribute('role')).toBe('combobox');

      statusCombobox?.focus();
      // First ArrowDown opens the p-select dropdown overlay
      statusCombobox?.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'ArrowDown',
          code: 'ArrowDown',
          bubbles: true,
          cancelable: true,
        }),
      );
      await fixture.whenStable();

      // Second ArrowDown moves focus from 'active' to 'inactive'
      statusCombobox?.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'ArrowDown',
          code: 'ArrowDown',
          bubbles: true,
          cancelable: true,
        }),
      );
      await fixture.whenStable();

      // Enter selects the focused 'inactive' option and closes the dropdown
      statusCombobox?.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'Enter',
          code: 'Enter',
          bubbles: true,
          cancelable: true,
        }),
      );
      await fixture.whenStable();

      expect(filterComp.form.get('status')?.value).toBe('inactive');
      expect(host.valuesChangeEvents.length).toBe(initialValuesChangeCount + 1);
      expect(host.valuesChangeEvents[host.valuesChangeEvents.length - 1].values['status']).toBe(
        'inactive',
      );
      expect(host.filterApplyEvents.length).toBe(initialApplyCount);

      // 2. Native keyboard option selection on sortFieldSelect and sortDirectionSelect inside Sort Popover
      const sortBtn = filterDebugElement
        ?.querySelector('.pi-sort-alt')
        ?.closest<HTMLButtonElement>('button');
      expect(sortBtn).not.toBeNull();
      const beforeSortFieldCount = host.valuesChangeEvents.length;
      sortBtn?.click();
      await fixture.whenStable();
      expect(filterComp.sortPopover?.overlayVisible).toBe(true);

      const sortFieldCombobox = document.body.querySelector<HTMLElement>(
        `#${filterComp.getSortFieldId()}`,
      );
      expect(sortFieldCombobox).not.toBeNull();
      sortFieldCombobox?.focus();

      // Open sortFieldSelect with ArrowDown (which focuses first option 'keyword'), select with Enter
      sortFieldCombobox?.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'ArrowDown',
          code: 'ArrowDown',
          bubbles: true,
          cancelable: true,
        }),
      );
      await fixture.whenStable();
      expect(filterComp.sortFieldSelect?.overlayVisible).toBe(true);

      sortFieldCombobox?.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'Enter',
          code: 'Enter',
          bubbles: true,
          cancelable: true,
        }),
      );
      await fixture.whenStable();

      expect(filterComp.sortFieldSelect?.overlayVisible).toBe(false);
      expect(filterComp.sortPopover?.overlayVisible).toBe(true);
      expect(filterComp.draftSort()).toEqual({ sortBy: 'keyword', sortType: 'ASC' });
      expect(host.valuesChangeEvents.length).toBe(beforeSortFieldCount + 1);
      expect(host.valuesChangeEvents[host.valuesChangeEvents.length - 1].sort).toEqual({
        sortBy: 'keyword',
        sortType: 'ASC',
      });
      expect(host.filterApplyEvents.length).toBe(initialApplyCount);

      // Select DESC on sortDirectionSelect via native keyboard ArrowDown + Enter
      const sortDirCombobox = document.body.querySelector<HTMLElement>(
        `#${filterComp.getSortDirectionId()}`,
      );
      expect(sortDirCombobox).not.toBeNull();
      sortDirCombobox?.focus();

      const beforeSortDirCount = host.valuesChangeEvents.length;
      sortDirCombobox?.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'ArrowDown',
          code: 'ArrowDown',
          bubbles: true,
          cancelable: true,
        }),
      );
      await fixture.whenStable();
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(filterComp.sortDirectionSelect?.overlayVisible).toBe(true);

      sortDirCombobox?.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'ArrowDown',
          code: 'ArrowDown',
          bubbles: true,
          cancelable: true,
        }),
      );
      await fixture.whenStable();
      await new Promise((resolve) => setTimeout(resolve, 50));

      sortDirCombobox?.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'Enter',
          code: 'Enter',
          bubbles: true,
          cancelable: true,
        }),
      );
      await fixture.whenStable();
      await new Promise((resolve) => setTimeout(resolve, 50));

      expect(filterComp.sortDirectionSelect?.overlayVisible).toBe(false);
      expect(filterComp.draftSort()).toEqual({ sortBy: 'keyword', sortType: 'DESC' });
      expect(host.valuesChangeEvents.length).toBe(beforeSortDirCount + 1);
      expect(host.filterApplyEvents.length).toBe(initialApplyCount);

      // 3. Enter keydown on non-submit action button (Reset button) does not trigger filterApply
      const resetBtn = filterDebugElement
        ?.querySelector('.pi-refresh')
        ?.closest<HTMLButtonElement>('button');
      expect(resetBtn).not.toBeNull();
      resetBtn?.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'Enter',
          code: 'Enter',
          bubbles: true,
          cancelable: true,
        }),
      );
      await fixture.whenStable();
      expect(host.filterApplyEvents.length).toBe(initialApplyCount);
    }, 15000);
  });

  describe('6. Reset Behavior & Independent Clones (R2)', () => {
    it('restores baseline values and sort, resets touched/dirty, and emits reset then valuesChange', async () => {
      const filterComp = fixture.debugElement.children[0].injector.get(AppFilterComponent);
      const kwControl = filterComp.form.get('keyword');
      if (kwControl) {
        kwControl.setValue('changed value');
        kwControl.markAsDirty();
        kwControl.markAsTouched();
      }
      await fixture.whenStable();

      const pButtons = filterDebugElement?.querySelectorAll('p-button');
      // Button 1 is Reset button (Button 0 is Sort)
      const resetBtn =
        pButtons?.[1]?.querySelector<HTMLButtonElement>('button') ??
        pButtons?.[1]?.querySelector<HTMLElement>('*');
      resetBtn?.click();
      await fixture.whenStable();

      expect(filterComp.form.dirty).toBe(false);
      expect(filterComp.form.touched).toBe(false);
      expect(filterComp.form.get('keyword')?.value).toBe('defaultKw');

      expect(host.filterResetEvents.length).toBe(1);
      expect(host.valuesChangeEvents.length).toBe(2); // 1 from setValue, 1 from reset
      const lastValuesChange = host.valuesChangeEvents[host.valuesChangeEvents.length - 1];
      expect(lastValuesChange.dirty).toBe(false);
      expect(lastValuesChange.values['keyword']).toBe('defaultKw');
      expect(lastValuesChange.sort).toBeNull();
      expect(host.filterApplyEvents.length).toBe(0);
    });

    it('emits independent deep clones between filterReset and valuesChange (R2)', async () => {
      const filterComp = fixture.debugElement.children[0].injector.get(AppFilterComponent);
      const regionsControl = filterComp.form.get('regions');
      regionsControl?.setValue(['north']);
      await fixture.whenStable();

      filterComp.onReset();
      await fixture.whenStable();

      const resetPayload = host.filterResetEvents[0];
      const changePayload = host.valuesChangeEvents[host.valuesChangeEvents.length - 1];

      expect(resetPayload.values).not.toBe(changePayload.values);

      // Mutating resetPayload values does not corrupt changePayload
      const resetRegions = resetPayload.values['regions'];
      if (Array.isArray(resetRegions)) {
        Array.prototype.push.call(resetRegions, 'tampered');
      }

      expect(changePayload.values['regions']).toEqual([]);
      expect(filterComp.getPublicValues()['regions']).toEqual([]);
    });

    it('evaluates real validity on reset (does not hardcode valid: true for invalid baseline)', async () => {
      host.fields.set([{ type: 'text', key: 'mustFill', labelKey: 'Must Fill', required: true }]);
      await fixture.whenStable();

      const filterComp = fixture.debugElement.children[0].injector.get(AppFilterComponent);
      filterComp.onReset();
      await fixture.whenStable();

      expect(host.filterResetEvents.length).toBe(1);
      const resetChange = host.valuesChangeEvents[host.valuesChangeEvents.length - 1];
      expect(resetChange.valid).toBe(false);
    });
  });

  describe('7. Validation & Partial Date Range', () => {
    it('validates partial date range when allowPartial is false (default)', async () => {
      host.fields.set([
        { type: 'date-range', key: 'range', labelKey: 'Range', allowPartial: false },
      ]);
      await fixture.whenStable();

      const filterComp = fixture.debugElement.children[0].injector.get(AppFilterComponent);
      const rangeControl = filterComp.form.get('range');
      expect(rangeControl).not.toBeNull();

      if (rangeControl) {
        rangeControl.setValue([new Date(2026, 9, 1), null]);
        await fixture.whenStable();
        expect(rangeControl.hasError('partialDateRange')).toBe(true);

        rangeControl.setValue([new Date(2026, 9, 1), new Date(2026, 9, 15)]);
        await fixture.whenStable();
        expect(rangeControl.valid).toBe(true);
      }
    });

    it('permits single date selection when allowPartial is true', async () => {
      host.fields.set([
        { type: 'date-range', key: 'range', labelKey: 'Range', allowPartial: true },
      ]);
      await fixture.whenStable();

      const filterComp = fixture.debugElement.children[0].injector.get(AppFilterComponent);
      const rangeControl = filterComp.form.get('range');
      if (rangeControl) {
        rangeControl.setValue([new Date(2026, 9, 1), null]);
        await fixture.whenStable();
        expect(rangeControl.valid).toBe(true);
      }
    });

    it('marks range invalid when from > to', async () => {
      host.fields.set([{ type: 'date-range', key: 'range', labelKey: 'Range' }]);
      await fixture.whenStable();

      const filterComp = fixture.debugElement.children[0].injector.get(AppFilterComponent);
      const rangeControl = filterComp.form.get('range');
      if (rangeControl) {
        rangeControl.setValue([new Date(2026, 9, 20), new Date(2026, 9, 10)]);
        await fixture.whenStable();
        expect(rangeControl.hasError('dateRangeOrder')).toBe(true);
      }
    });

    it('validates required boolean: false is a valid presence value', async () => {
      host.fields.set([{ type: 'boolean', key: 'isDone', labelKey: 'Done', required: true }]);
      await fixture.whenStable();

      const filterComp = fixture.debugElement.children[0].injector.get(AppFilterComponent);
      const boolControl = filterComp.form.get('isDone');
      if (boolControl) {
        boolControl.setValue(false);
        await fixture.whenStable();
        expect(boolControl.valid).toBe(true);

        boolControl.setValue(null);
        await fixture.whenStable();
        expect(boolControl.hasError('required')).toBe(true);
      }
    });

    it('validates required number: 0 is a valid presence value', async () => {
      host.fields.set([{ type: 'number', key: 'quantity', labelKey: 'Quantity', required: true }]);
      await fixture.whenStable();

      const filterComp = fixture.debugElement.children[0].injector.get(AppFilterComponent);
      const numControl = filterComp.form.get('quantity');
      if (numControl) {
        numControl.setValue(0);
        await fixture.whenStable();
        expect(numControl.valid).toBe(true);

        numControl.setValue(null);
        await fixture.whenStable();
        expect(numControl.hasError('required')).toBe(true);
      }
    });
  });

  describe('8. Reconciliation & Dynamic Field Type Changes (R2)', () => {
    it('reconciles dynamic field type changes on the same key without fake emissions (R2)', async () => {
      const filterComp = fixture.debugElement.children[0].injector.get(AppFilterComponent);
      const kwControl = filterComp.form.get('keyword');
      kwControl?.setValue('draft');
      kwControl?.markAsDirty();
      await fixture.whenStable();

      const emitCountBefore = host.valuesChangeEvents.length;

      // Reconfigure 'keyword' from type 'text' to type 'number'
      host.fields.set([
        { type: 'number', key: 'keyword', labelKey: 'Keyword Number', min: 0, max: 500 },
      ]);
      await fixture.whenStable();

      // Number control should now have normalized value null (incompatible string 'draft' -> null)
      const updatedControl = filterComp.form.get('keyword');
      expect(updatedControl?.value).toBeNull();
      expect(filterComp.getPublicValues()['keyword']).toBeNull();
      expect(updatedControl?.dirty).toBe(true);

      // Reconfiguration should NOT emit spurious valuesChange events
      expect(host.valuesChangeEvents.length).toBe(emitCountBefore);
    });

    it('preserves form dirty status when a field is dynamically added, and honors initialValues (R2)', async () => {
      const filterComp = fixture.debugElement.children[0].injector.get(AppFilterComponent);
      const kwControl = filterComp.form.get('keyword');
      kwControl?.setValue('draft edit');
      kwControl?.markAsDirty();
      await fixture.whenStable();

      expect(filterComp.form.dirty).toBe(true);

      // Parent also provides initialValues containing the new field
      host.initialValues.set({
        keyword: 'defaultKw',
        newField: 'fromInitValues',
      });

      // Dynamically add newField
      host.fields.set([
        { type: 'text', key: 'keyword', labelKey: 'Keyword' },
        { type: 'text', key: 'newField', labelKey: 'New Field', defaultValue: 'fromDefault' },
      ]);
      await fixture.whenStable();

      const newControl = filterComp.form.get('newField');
      expect(newControl?.value).toBe('fromInitValues'); // honored initialValues over defaultValue!
      expect(filterComp.form.dirty).toBe(true); // form dirty was preserved!
    });

    it('cleans up stale options when options input changes, without emitting', async () => {
      const filterComp = fixture.debugElement.children[0].injector.get(AppFilterComponent);
      const statusControl = filterComp.form.get('status');
      if (statusControl) {
        statusControl.setValue('active');
      }
      await fixture.whenStable();
      const emitCountBefore = host.valuesChangeEvents.length;

      host.fields.set([
        {
          type: 'select',
          key: 'status',
          labelKey: 'Status',
          options: [{ labelKey: 'Inactive', value: 'inactive' }],
        },
      ]);
      await fixture.whenStable();

      expect(filterComp.form.get('status')?.value).toBeNull();
      expect(host.valuesChangeEvents.length).toBe(emitCountBefore);
    });

    it('reconciles initialValues update on pristine controls silently without emitting valuesChange (R4/M7)', async () => {
      const filterComp = fixture.debugElement.children[0].injector.get(AppFilterComponent);
      expect(host.valuesChangeEvents.length).toBe(0);

      host.initialValues.set({
        keyword: 'serverProvidedKeyword',
        status: 'inactive',
      });
      await fixture.whenStable();

      expect(filterComp.form.get('keyword')?.value).toBe('serverProvidedKeyword');
      expect(filterComp.form.get('status')?.value).toBe('inactive');
      expect(filterComp.form.dirty).toBe(false);
      expect(host.valuesChangeEvents.length).toBe(0);
    });

    it('eliminates duplicate validation on pristine initialValues reconciliation without emitting events', async () => {
      const filterComp = fixture.debugElement.children[0].injector.get(AppFilterComponent);
      const kwControl = filterComp.form.get('keyword');
      expect(kwControl).toBeTruthy();
      if (!kwControl) {
        return;
      }

      // Attach public validator spy to form to verify setValue validates without redundant secondary updateValueAndValidity
      const validatorSpy = vi.fn(() => null);
      filterComp.form.addValidators(validatorSpy);
      filterComp.form.updateValueAndValidity({ emitEvent: false });
      await fixture.whenStable();

      // Reset spy call history after initial attachment
      validatorSpy.mockClear();
      expect(host.valuesChangeEvents.length).toBe(0);

      // Trigger external initialValues update on pristine form
      host.initialValues.set({
        keyword: 'serverKeywordNoDup',
      });
      await fixture.whenStable();

      // Verify validation runs: 7 fields validate during reconcileFields (Effect 2)
      // plus 7 fields validate during setValue in reconcileInitialValues (Effect 3).
      // Redundant secondary updateValueAndValidity (which would have added 7 duplicate validation runs to 21) is eliminated.
      expect(validatorSpy).toHaveBeenCalledTimes(14);

      // Verify DOM value, control value, validity and pristine state
      const textInput = fixture.nativeElement.querySelector('input[id*="-keyword"]');
      expect(textInput instanceof HTMLInputElement).toBe(true);
      if (textInput instanceof HTMLInputElement) {
        expect(textInput.value).toBe('serverKeywordNoDup');
      }
      expect(kwControl.value).toBe('serverKeywordNoDup');
      expect(kwControl.valid).toBe(true);
      expect(filterComp.form.valid).toBe(true);
      expect(filterComp.form.dirty).toBe(false);
      expect(host.valuesChangeEvents.length).toBe(0);
    });

    it('does not overwrite dirty user draft when initialValues input updates', async () => {
      const filterComp = fixture.debugElement.children[0].injector.get(AppFilterComponent);
      const kwControl = filterComp.form.get('keyword');
      if (kwControl) {
        kwControl.setValue('user typed draft');
        kwControl.markAsDirty();
      }
      await fixture.whenStable();

      host.initialValues.set({ keyword: 'external update' });
      await fixture.whenStable();

      expect(filterComp.form.get('keyword')?.value).toBe('user typed draft');

      filterComp.onReset();
      await fixture.whenStable();
      expect(filterComp.form.get('keyword')?.value).toBe('external update');
    });

    it('toggles loading and disabled states without spurious event emissions', async () => {
      const emitCountBefore = host.valuesChangeEvents.length;

      host.loading.set(true);
      await fixture.whenStable();
      expect(host.valuesChangeEvents.length).toBe(emitCountBefore);

      host.loading.set(false);
      await fixture.whenStable();
      expect(host.valuesChangeEvents.length).toBe(emitCountBefore);

      host.disabled.set(true);
      await fixture.whenStable();
      expect(host.valuesChangeEvents.length).toBe(emitCountBefore);

      host.disabled.set(false);
      await fixture.whenStable();
      expect(host.valuesChangeEvents.length).toBe(emitCountBefore);
    });

    it('preserves field-level disabled when global loading toggles on and off', async () => {
      host.fields.set([
        { type: 'text', key: 'fixedDisabled', labelKey: 'Locked', disabled: true },
        { type: 'text', key: 'normalField', labelKey: 'Normal' },
      ]);
      await fixture.whenStable();

      const filterComp = fixture.debugElement.children[0].injector.get(AppFilterComponent);
      expect(filterComp.form.get('fixedDisabled')?.disabled).toBe(true);
      expect(filterComp.form.get('normalField')?.enabled).toBe(true);

      host.loading.set(true);
      await fixture.whenStable();
      expect(filterComp.form.get('normalField')?.disabled).toBe(true);

      host.loading.set(false);
      await fixture.whenStable();
      expect(filterComp.form.get('normalField')?.enabled).toBe(true);
      expect(filterComp.form.get('fixedDisabled')?.disabled).toBe(true);
    });

    it('preserves control dirty and touched flags during dynamic field type transition (R1/R4)', async () => {
      host.fields.set([{ type: 'text', key: 'due', labelKey: 'Due Date' }]);
      await fixture.whenStable();

      const filterComp = fixture.debugElement.children[0].injector.get(AppFilterComponent);
      const control = filterComp.form.get('due');
      expect(control).not.toBeNull();
      control?.setValue('2026-10-24');
      control?.markAsDirty();
      control?.markAsTouched();
      await fixture.whenStable();

      expect(control?.dirty).toBe(true);
      expect(control?.touched).toBe(true);

      // Transition to date type
      host.fields.set([{ type: 'date', key: 'due', labelKey: 'Due Date' }]);
      await fixture.whenStable();

      const updatedControl = filterComp.form.get('due');
      expect(updatedControl?.dirty).toBe(true);
      expect(updatedControl?.touched).toBe(true);
      expect(updatedControl?.value instanceof Date).toBe(true);

      // Transition back to text type
      host.fields.set([{ type: 'text', key: 'due', labelKey: 'Due Date' }]);
      await fixture.whenStable();

      const finalControl = filterComp.form.get('due');
      expect(finalControl?.dirty).toBe(true);
      expect(finalControl?.touched).toBe(true);
      expect(finalControl?.value).toBe('2026-10-24');
    });
  });

  describe('9. Accessibility & PassThrough Native ARIA (R3)', () => {
    it('generates distinct element IDs across two filter instances on the same page', async () => {
      const dualFixture = TestBed.createComponent(DualFilterHostComponent);
      await dualFixture.whenStable();

      const nativeEl = dualFixture.nativeElement;
      const filters = nativeEl.querySelectorAll('app-filter');
      expect(filters.length).toBe(2);

      const firstInput = filters[0].querySelector('input');
      const secondInput = filters[1].querySelector('input');

      expect(firstInput).not.toBeNull();
      expect(secondInput).not.toBeNull();
      if (firstInput && secondInput) {
        expect(firstInput.id).not.toBe(secondInput.id);
        expect(firstInput.id).toMatch(/^filter-\d+-search$/);
        expect(secondInput.id).toMatch(/^filter-\d+-search$/);
      }
    });

    it('associates aria-invalid and aria-describedby on native role="combobox" of p-select via PassThrough (R3)', async () => {
      host.fields.set([
        {
          type: 'select',
          key: 'status',
          labelKey: 'Status',
          required: true,
          options: [{ labelKey: 'Active', value: 'active' }],
        },
      ]);
      await fixture.whenStable();

      const filterComp = fixture.debugElement.children[0].injector.get(AppFilterComponent);
      filterComp.onApply(); // marks form touched and triggers validation
      await fixture.whenStable();

      const combobox = fixture.nativeElement.querySelector('p-select [role="combobox"]');
      expect(combobox).not.toBeNull();
      expect(combobox?.getAttribute('aria-invalid')).toBe('true');
      const errorId = filterComp.getErrorId(host.fields()[0]);
      expect(combobox?.getAttribute('aria-describedby')).toBe(errorId);
    });

    it('associates aria-invalid and aria-describedby on native role="combobox" of p-multiselect via PassThrough (R3)', async () => {
      host.fields.set([
        {
          type: 'multi-select',
          key: 'tags',
          labelKey: 'Tags',
          required: true,
          options: [{ labelKey: 'Tag 1', value: 'tag1' }],
        },
      ]);
      await fixture.whenStable();

      const filterComp = fixture.debugElement.children[0].injector.get(AppFilterComponent);
      filterComp.onApply(); // marks form touched and triggers validation
      await fixture.whenStable();

      const combobox = fixture.nativeElement.querySelector('p-multiselect [role="combobox"]');
      expect(combobox).not.toBeNull();
      expect(combobox?.getAttribute('aria-invalid')).toBe('true');
      const errorId = filterComp.getErrorId(host.fields()[0]);
      expect(combobox?.getAttribute('aria-describedby')).toBe(errorId);
    });

    it('associates aria-invalid and aria-describedby on native input of p-inputnumber (R3)', async () => {
      host.fields.set([{ type: 'number', key: 'num', labelKey: 'Number', required: true }]);
      await fixture.whenStable();

      const filterComp = fixture.debugElement.children[0].injector.get(AppFilterComponent);
      filterComp.onApply();
      await fixture.whenStable();

      const nativeInput = fixture.nativeElement.querySelector('p-inputnumber input');
      expect(nativeInput).not.toBeNull();
      expect(nativeInput?.getAttribute('aria-invalid')).toBe('true');
      const errorId = filterComp.getErrorId(host.fields()[0]);
      expect(nativeInput?.getAttribute('aria-describedby')).toBe(errorId);
    });

    it('associates aria-invalid and aria-describedby on native input of p-datepicker (R3)', async () => {
      host.fields.set([{ type: 'date', key: 'due', labelKey: 'Due Date', required: true }]);
      await fixture.whenStable();

      const filterComp = fixture.debugElement.children[0].injector.get(AppFilterComponent);
      filterComp.onApply();
      await fixture.whenStable();

      const nativeInput = fixture.nativeElement.querySelector('p-datepicker input');
      expect(nativeInput).not.toBeNull();
      expect(nativeInput?.getAttribute('aria-invalid')).toBe('true');
      const errorId = filterComp.getErrorId(host.fields()[0]);
      expect(nativeInput?.getAttribute('aria-describedby')).toBe(errorId);
    });

    it('renders required error alert and associates aria-invalid, aria-describedby, and aria-labelledby on boolean p-select combobox when null (R3/R4)', async () => {
      const booleanField: FilterField = {
        type: 'boolean',
        key: 'confirmed',
        labelKey: 'Confirmed',
        required: true,
      };
      host.fields.set([booleanField]);
      await fixture.whenStable();

      const filterComp = fixture.debugElement.children[0].injector.get(AppFilterComponent);
      const applyBtn =
        filterDebugElement?.querySelector<HTMLButtonElement>('button[type="submit"]');
      applyBtn?.click();
      await fixture.whenStable();

      expect(host.filterApplyEvents.length).toBe(0);
      const combobox = filterDebugElement?.querySelector<HTMLElement>('p-select [role="combobox"]');
      expect(combobox).not.toBeNull();
      expect(combobox?.getAttribute('id')).toBe(filterComp.getFieldId(booleanField));
      expect(combobox?.getAttribute('aria-labelledby')).toBe(
        filterComp.getFieldLabelId(booleanField),
      );
      expect(combobox?.getAttribute('aria-invalid')).toBe('true');

      const errorId = filterComp.getErrorId(booleanField);
      expect(combobox?.getAttribute('aria-describedby')).toBe(errorId);

      const errorAlert = filterDebugElement?.querySelector<HTMLElement>(`#${errorId}`);
      expect(errorAlert).not.toBeNull();
      expect(errorAlert?.getAttribute('role')).toBe('alert');
      expect(errorAlert?.textContent?.trim().length).toBeGreaterThan(0);
    });

    it('associates unique IDs and labels for sort field and direction controls and configures popover trigger (R3)', async () => {
      const filterComp = fixture.debugElement.children[0].injector.get(AppFilterComponent);
      const sortBtn = fixture.nativeElement.querySelector('.pi-sort-alt')?.closest('button');
      expect(sortBtn).not.toBeNull();
      expect(sortBtn?.getAttribute('aria-haspopup')).toBe('dialog');
      expect(sortBtn?.getAttribute('aria-expanded')).toBe('false');
      expect(sortBtn?.getAttribute('aria-controls')).toBe(filterComp.getSortPopoverId());

      // Open popover so overlay appends to document.body
      sortBtn?.click();
      await fixture.whenStable();
      expect(sortBtn?.getAttribute('aria-expanded')).toBe('true');

      const fieldLabel = document.body.querySelector<HTMLLabelElement>(
        `label[id="${filterComp.getSortFieldLabelId()}"]`,
      );
      expect(fieldLabel).not.toBeNull();
      expect(fieldLabel?.getAttribute('for')).toBe(filterComp.getSortFieldId());
      expect(fieldLabel?.textContent?.trim().length).toBeGreaterThan(0);

      const fieldCombobox = document.body.querySelector<HTMLElement>(
        `#${filterComp.getSortFieldId()}`,
      );
      expect(fieldCombobox).not.toBeNull();
      expect(fieldCombobox?.getAttribute('role')).toBe('combobox');
      expect(fieldCombobox?.getAttribute('aria-labelledby')).toBe(filterComp.getSortFieldLabelId());

      const directionLabel = document.body.querySelector<HTMLLabelElement>(
        `label[id="${filterComp.getSortDirectionLabelId()}"]`,
      );
      expect(directionLabel).not.toBeNull();
      expect(directionLabel?.getAttribute('for')).toBe(filterComp.getSortDirectionId());
      expect(directionLabel?.textContent?.trim().length).toBeGreaterThan(0);

      const directionCombobox = document.body.querySelector<HTMLElement>(
        `#${filterComp.getSortDirectionId()}`,
      );
      expect(directionCombobox).not.toBeNull();
      expect(directionCombobox?.getAttribute('role')).toBe('combobox');
      expect(directionCombobox?.getAttribute('aria-labelledby')).toBe(
        filterComp.getSortDirectionLabelId(),
      );

      // Close popover
      sortBtn?.click();
      await fixture.whenStable();

      // Check dual instances have distinct sort IDs
      const dualFixture = TestBed.createComponent(DualFilterHostComponent);
      await dualFixture.whenStable();
      const comp1 = dualFixture.debugElement.children[0].injector.get(AppFilterComponent);
      const comp2 = dualFixture.debugElement.children[1].injector.get(AppFilterComponent);
      expect(comp1.getSortFieldLabelId()).not.toBe(comp2.getSortFieldLabelId());
      expect(comp1.getSortDirectionLabelId()).not.toBe(comp2.getSortDirectionLabelId());
      expect(comp1.getSortPopoverId()).not.toBe(comp2.getSortPopoverId());
    });

    it('restores focus to native Sort trigger button when Sort Popover is closed via Escape (R3)', async () => {
      const filterComp = fixture.debugElement.children[0].injector.get(AppFilterComponent);
      const sortBtn = filterDebugElement
        ?.querySelector('.pi-sort-alt')
        ?.closest<HTMLButtonElement>('button');
      expect(sortBtn).not.toBeNull();

      sortBtn?.focus();
      const popoverShow = filterComp.sortPopover
        ? firstValueFrom(filterComp.sortPopover.onShow)
        : null;
      sortBtn?.click();
      await popoverShow;
      await fixture.whenStable();
      expect(filterComp.sortPopover?.overlayVisible).toBe(true);

      const sortFieldCombobox = document.body.querySelector<HTMLElement>(
        `#${filterComp.getSortFieldId()}`,
      );
      expect(sortFieldCombobox).not.toBeNull();
      sortFieldCombobox?.focus();
      expect(document.activeElement).toBe(sortFieldCombobox);

      // Press Escape while Sort Popover is open and no nested Select is open
      const popoverHide = filterComp.sortPopover
        ? firstValueFrom(filterComp.sortPopover.onHide)
        : null;
      sortFieldCombobox?.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'Escape',
          code: 'Escape',
          bubbles: true,
          cancelable: true,
        }),
      );
      await popoverHide;
      await fixture.whenStable();

      expect(filterComp.sortPopover?.overlayVisible).toBe(false);
      expect(document.activeElement).toBe(sortBtn);
    }, 15000);

    it('closes only the open nested Select (Field or Direction) on first Escape while keeping Sort Popover open, then closes Popover and restores trigger focus on second Escape (R3)', async () => {
      const filterComp = fixture.debugElement.children[0].injector.get(AppFilterComponent);
      const sortBtn = filterDebugElement
        ?.querySelector('.pi-sort-alt')
        ?.closest<HTMLButtonElement>('button');
      expect(sortBtn).not.toBeNull();

      sortBtn?.focus();
      const popoverShow = filterComp.sortPopover
        ? firstValueFrom(filterComp.sortPopover.onShow)
        : null;
      sortBtn?.click();
      await popoverShow;
      await fixture.whenStable();
      expect(filterComp.sortPopover?.overlayVisible).toBe(true);

      const sortFieldCombobox = document.body.querySelector<HTMLElement>(
        `#${filterComp.getSortFieldId()}`,
      );
      sortFieldCombobox?.focus();

      // Open nested sortFieldSelect via ArrowDown
      const fieldShow = filterComp.sortFieldSelect
        ? firstValueFrom(filterComp.sortFieldSelect.onShow)
        : null;
      sortFieldCombobox?.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'ArrowDown',
          code: 'ArrowDown',
          bubbles: true,
          cancelable: true,
        }),
      );
      await fieldShow;
      await fixture.whenStable();
      expect(filterComp.sortFieldSelect?.overlayVisible).toBe(true);

      // First Escape closes only sortFieldSelect; sortPopover stays open
      const fieldHide = filterComp.sortFieldSelect
        ? firstValueFrom(filterComp.sortFieldSelect.onHide)
        : null;
      sortFieldCombobox?.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'Escape',
          code: 'Escape',
          bubbles: true,
          cancelable: true,
        }),
      );
      await fieldHide;
      await fixture.whenStable();
      expect(filterComp.sortFieldSelect?.overlayVisible).toBe(false);
      expect(filterComp.sortPopover?.overlayVisible).toBe(true);

      // Select a sort field so sortDirectionSelect becomes enabled, then open sortDirectionSelect
      filterComp.onSortFieldChange('keyword');
      await fixture.whenStable();
      expect(filterComp.sortFieldSelect?.overlayVisible).toBe(false);

      const sortDirCombobox = document.body.querySelector<HTMLElement>(
        `#${filterComp.getSortDirectionId()}`,
      );
      expect(sortDirCombobox).not.toBeNull();
      sortDirCombobox?.focus();
      const dirShow = filterComp.sortDirectionSelect
        ? firstValueFrom(filterComp.sortDirectionSelect.onShow)
        : null;
      sortDirCombobox?.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'ArrowDown',
          code: 'ArrowDown',
          bubbles: true,
          cancelable: true,
        }),
      );
      await dirShow;
      await fixture.whenStable();
      expect(filterComp.sortDirectionSelect?.overlayVisible).toBe(true);

      // Escape while sortDirectionSelect is open closes only sortDirectionSelect; sortPopover stays open
      const dirHide = filterComp.sortDirectionSelect
        ? firstValueFrom(filterComp.sortDirectionSelect.onHide)
        : null;
      sortDirCombobox?.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'Escape',
          code: 'Escape',
          bubbles: true,
          cancelable: true,
        }),
      );
      await dirHide;
      await fixture.whenStable();
      expect(filterComp.sortDirectionSelect?.overlayVisible).toBe(false);
      expect(filterComp.sortPopover?.overlayVisible).toBe(true);
      expect(filterComp.sortFieldSelect?.overlayVisible).toBe(false);

      // Next Escape with both nested Selects closed closes sortPopover and restores focus to sortBtn
      const currentSortFieldCombobox =
        document.body.querySelector<HTMLElement>(`#${filterComp.getSortFieldId()}`) ??
        sortFieldCombobox;
      expect(currentSortFieldCombobox).not.toBeNull();
      currentSortFieldCombobox?.focus();
      const popoverHide = filterComp.sortPopover
        ? firstValueFrom(filterComp.sortPopover.onHide)
        : null;
      currentSortFieldCombobox?.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'Escape',
          code: 'Escape',
          bubbles: true,
          cancelable: true,
        }),
      );
      await popoverHide;
      await fixture.whenStable();
      expect(filterComp.sortPopover?.overlayVisible).toBe(false);
      expect(document.activeElement).toBe(sortBtn);
    }, 15000);

    it('does NOT steal focus back to Sort trigger when Popover is dismissed via outside focus or click, even after a prior nested Escape (R3)', async () => {
      const filterComp = fixture.debugElement.children[0].injector.get(AppFilterComponent);
      const sortBtn = filterDebugElement
        ?.querySelector('.pi-sort-alt')
        ?.closest<HTMLButtonElement>('button');
      const textInput = filterDebugElement?.querySelector<HTMLInputElement>('input[pInputText]');
      expect(sortBtn).not.toBeNull();
      expect(textInput).not.toBeNull();

      const popoverShow = filterComp.sortPopover
        ? firstValueFrom(filterComp.sortPopover.onShow)
        : null;
      sortBtn?.click();
      await popoverShow;
      await fixture.whenStable();
      expect(filterComp.sortPopover?.overlayVisible).toBe(true);

      // Open and Escape nested sortFieldSelect first
      const sortFieldCombobox = document.body.querySelector<HTMLElement>(
        `#${filterComp.getSortFieldId()}`,
      );
      sortFieldCombobox?.focus();
      const fieldShow = filterComp.sortFieldSelect
        ? firstValueFrom(filterComp.sortFieldSelect.onShow)
        : null;
      sortFieldCombobox?.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'ArrowDown',
          code: 'ArrowDown',
          bubbles: true,
          cancelable: true,
        }),
      );
      await fieldShow;
      await fixture.whenStable();
      expect(filterComp.sortFieldSelect?.overlayVisible).toBe(true);

      const fieldHide = filterComp.sortFieldSelect
        ? firstValueFrom(filterComp.sortFieldSelect.onHide)
        : null;
      sortFieldCombobox?.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'Escape',
          code: 'Escape',
          bubbles: true,
          cancelable: true,
        }),
      );
      await fieldHide;
      await fixture.whenStable();
      expect(filterComp.sortFieldSelect?.overlayVisible).toBe(false);
      expect(filterComp.sortPopover?.overlayVisible).toBe(true);

      // User clicks and focuses outside on textInput
      const popoverHide = filterComp.sortPopover
        ? firstValueFrom(filterComp.sortPopover.onHide)
        : null;
      textInput?.focus();
      textInput?.click();
      await popoverHide;
      await fixture.whenStable();

      expect(filterComp.sortPopover?.overlayVisible).toBe(false);
      expect(document.activeElement).toBe(textInput);
    });

    it('restores focus to the correct instance trigger when two Filter instances exist on the same page (R3)', async () => {
      const dualFixture = TestBed.createComponent(DualFilterHostComponent);
      await dualFixture.whenStable();

      const comp1 = dualFixture.debugElement.children[0].injector.get(AppFilterComponent);
      const comp2 = dualFixture.debugElement.children[1].injector.get(AppFilterComponent);
      const dualRoot: unknown = dualFixture.nativeElement;
      expect(dualRoot instanceof HTMLElement).toBe(true);
      if (!(dualRoot instanceof HTMLElement)) {
        return;
      }
      const filterEls = dualRoot.querySelectorAll<HTMLElement>('app-filter');
      const sortBtn1 = filterEls[0]
        ?.querySelector('.pi-sort-alt')
        ?.closest<HTMLButtonElement>('button');
      const sortBtn2 = filterEls[1]
        ?.querySelector('.pi-sort-alt')
        ?.closest<HTMLButtonElement>('button');
      expect(sortBtn1).not.toBeNull();
      expect(sortBtn2).not.toBeNull();

      // Open instance 2 Sort Popover and close with Escape -> focus returns to sortBtn2
      sortBtn2?.focus();
      const popover2Show = comp2.sortPopover ? firstValueFrom(comp2.sortPopover.onShow) : null;
      sortBtn2?.click();
      await popover2Show;
      await dualFixture.whenStable();
      expect(comp2.sortPopover?.overlayVisible).toBe(true);
      expect(comp1.sortPopover?.overlayVisible).toBe(false);

      const fieldCombo2 = document.body.querySelector<HTMLElement>(`#${comp2.getSortFieldId()}`);
      fieldCombo2?.focus();
      const popover2Hide = comp2.sortPopover ? firstValueFrom(comp2.sortPopover.onHide) : null;
      fieldCombo2?.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'Escape',
          code: 'Escape',
          bubbles: true,
          cancelable: true,
        }),
      );
      await popover2Hide;
      await dualFixture.whenStable();

      expect(comp2.sortPopover?.overlayVisible).toBe(false);
      expect(document.activeElement).toBe(sortBtn2);
    });
  });

  describe('10. Optional Sorting via Popover (Navigator r3)', () => {
    it('initializes with sort = null when initialSort is null, direction and clear disabled (R2)', () => {
      const filterComp = fixture.debugElement.children[0].injector.get(AppFilterComponent);
      expect(filterComp.draftSort()).toBeNull();
      expect(filterComp.sortFieldControl.value).toBeNull();
      expect(filterComp.sortFieldControl.enabled).toBe(true);
      expect(filterComp.sortDirectionControl.value).toBe('ASC');
      // Direction control must be disabled when no sort field is selected
      expect(filterComp.sortDirectionControl.disabled).toBe(true);
      expect(filterComp.sortDirty()).toBe(false);
    });

    it('sets draftSort to { sortBy, sortType: "ASC" } on first field selection, enables direction, marks dirty, and emits valuesChange (R2)', async () => {
      const filterComp = fixture.debugElement.children[0].injector.get(AppFilterComponent);

      filterComp.onSortFieldChange('minYield');
      await fixture.whenStable();

      expect(filterComp.draftSort()).toEqual({ sortBy: 'minYield', sortType: 'ASC' });
      expect(filterComp.sortDirty()).toBe(true);
      expect(filterComp.sortFieldControl.value).toBe('minYield');
      expect(filterComp.sortFieldControl.enabled).toBe(true);
      expect(filterComp.sortDirectionControl.value).toBe('ASC');
      expect(filterComp.sortDirectionControl.enabled).toBe(true);

      expect(host.valuesChangeEvents.length).toBe(1);
      const event = host.valuesChangeEvents[0];
      expect(event.dirty).toBe(true);
      expect(event.sort).toEqual({ sortBy: 'minYield', sortType: 'ASC' });
      // Draft sort change does NOT fire apply!
      expect(host.filterApplyEvents.length).toBe(0);
    });

    it('preserves existing direction when changing sort field', async () => {
      const filterComp = fixture.debugElement.children[0].injector.get(AppFilterComponent);

      filterComp.onSortFieldChange('minYield');
      filterComp.onSortDirectionChange('DESC');
      await fixture.whenStable();

      expect(filterComp.draftSort()).toEqual({ sortBy: 'minYield', sortType: 'DESC' });

      // Change field to 'keyword'
      filterComp.onSortFieldChange('keyword');
      await fixture.whenStable();

      expect(filterComp.draftSort()).toEqual({ sortBy: 'keyword', sortType: 'DESC' });
      expect(filterComp.sortDirectionControl.value).toBe('DESC');
      expect(filterComp.sortDirectionControl.enabled).toBe(true);
    });

    it('updates direction when onSortDirectionChange is called, emitting valuesChange', async () => {
      const filterComp = fixture.debugElement.children[0].injector.get(AppFilterComponent);

      filterComp.onSortFieldChange('keyword');
      await fixture.whenStable();
      const countBefore = host.valuesChangeEvents.length;

      filterComp.onSortDirectionChange('DESC');
      await fixture.whenStable();

      expect(filterComp.draftSort()).toEqual({ sortBy: 'keyword', sortType: 'DESC' });
      expect(host.valuesChangeEvents.length).toBe(countBefore + 1);
      expect(host.valuesChangeEvents[host.valuesChangeEvents.length - 1].sort).toEqual({
        sortBy: 'keyword',
        sortType: 'DESC',
      });
    });

    it('clears sort on onClearSort(), reverting to null, disabling direction, and emitting valuesChange (R2)', async () => {
      const filterComp = fixture.debugElement.children[0].injector.get(AppFilterComponent);

      filterComp.onSortFieldChange('keyword');
      await fixture.whenStable();

      filterComp.onClearSort();
      await fixture.whenStable();

      expect(filterComp.draftSort()).toBeNull();
      expect(filterComp.sortFieldControl.value).toBeNull();
      expect(filterComp.sortDirectionControl.value).toBe('ASC');
      expect(filterComp.sortDirectionControl.disabled).toBe(true);
      expect(filterComp.sortDirty()).toBe(true);

      const lastChange = host.valuesChangeEvents[host.valuesChangeEvents.length - 1];
      expect(lastChange.sort).toBeNull();
      expect(lastChange.dirty).toBe(true);
    });

    it('is a no-op when re-selecting the same field, direction, or clearing when already null', async () => {
      const filterComp = fixture.debugElement.children[0].injector.get(AppFilterComponent);

      // Clear when already null
      filterComp.onClearSort();
      await fixture.whenStable();
      expect(host.valuesChangeEvents.length).toBe(0);

      filterComp.onSortFieldChange('keyword');
      await fixture.whenStable();
      const countAfterFirst = host.valuesChangeEvents.length;

      // Select same field again
      filterComp.onSortFieldChange('keyword');
      await fixture.whenStable();
      expect(host.valuesChangeEvents.length).toBe(countAfterFirst);

      // Select same direction
      filterComp.onSortDirectionChange('ASC');
      await fixture.whenStable();
      expect(host.valuesChangeEvents.length).toBe(countAfterFirst);
    });

    it('emits current active sort on filterApply without clearing sortDirty', async () => {
      const filterComp = fixture.debugElement.children[0].injector.get(AppFilterComponent);

      filterComp.onSortFieldChange('minYield');
      filterComp.onSortDirectionChange('DESC');
      await fixture.whenStable();

      filterComp.onApply();
      await fixture.whenStable();

      expect(host.filterApplyEvents.length).toBe(1);
      const applyPayload = host.filterApplyEvents[0];
      expect(applyPayload.sort).toEqual({ sortBy: 'minYield', sortType: 'DESC' });
      expect(filterComp.sortDirty()).toBe(true);
    });

    it('restores initialSort baseline on reset and clears sortDirty', async () => {
      const customFixture = TestBed.createComponent(TestHostComponent);
      const customHost = customFixture.componentInstance;
      customHost.initialSort.set({ sortBy: 'status', sortType: 'ASC' });
      await customFixture.whenStable();

      const filterComp = customFixture.debugElement.children[0].injector.get(AppFilterComponent);
      expect(filterComp.draftSort()).toEqual({ sortBy: 'status', sortType: 'ASC' });

      // User changes sort
      filterComp.onSortFieldChange('keyword');
      filterComp.onSortDirectionChange('DESC');
      await customFixture.whenStable();
      expect(filterComp.sortDirty()).toBe(true);

      // User clicks reset
      filterComp.onReset();
      await customFixture.whenStable();

      expect(filterComp.draftSort()).toEqual({ sortBy: 'status', sortType: 'ASC' });
      expect(filterComp.sortDirty()).toBe(false);
      expect(customHost.filterResetEvents[0].sort).toEqual({ sortBy: 'status', sortType: 'ASC' });
    });

    it('resets draftSort to null if active sorted field is removed from fields() configuration', async () => {
      const filterComp = fixture.debugElement.children[0].injector.get(AppFilterComponent);

      filterComp.onSortFieldChange('status');
      await fixture.whenStable();
      expect(filterComp.draftSort()).toEqual({ sortBy: 'status', sortType: 'ASC' });

      const emitCountBefore = host.valuesChangeEvents.length;

      // Update fields with 'status' field removed
      host.fields.set([{ type: 'text', key: 'keyword', labelKey: 'Keyword' }]);
      await fixture.whenStable();

      expect(filterComp.draftSort()).toBeNull();
      expect(filterComp.sortFieldControl.value).toBeNull();
      expect(filterComp.sortDirectionControl.disabled).toBe(true);
      // No spurious user emissions during programmatic reconciliation
      expect(host.valuesChangeEvents.length).toBe(emitCountBefore);
    });

    it('does NOT resurrect draftSort when a field is removed from fields() and re-added (R1)', async () => {
      const customFixture = TestBed.createComponent(TestHostComponent);
      const customHost = customFixture.componentInstance;
      customHost.initialSort.set({ sortBy: 'status', sortType: 'DESC' });
      await customFixture.whenStable();

      const filterComp = customFixture.debugElement.children[0].injector.get(AppFilterComponent);
      expect(filterComp.draftSort()).toEqual({ sortBy: 'status', sortType: 'DESC' });
      expect(filterComp.sortDirty()).toBe(false);

      const changeEventsBefore = customHost.valuesChangeEvents.length;

      // 1. Parent removes 'status' field from fields
      customHost.fields.set([{ type: 'text', key: 'keyword', labelKey: 'Keyword' }]);
      await customFixture.whenStable();

      expect(filterComp.draftSort()).toBeNull();
      expect(filterComp.sortDirty()).toBe(false);
      // No spurious valuesChange emit during programmatic reconciliation
      expect(customHost.valuesChangeEvents.length).toBe(changeEventsBefore);

      // 2. Parent re-adds 'status' field to fields (without changing initialSort input)
      customHost.fields.set([
        { type: 'text', key: 'keyword', labelKey: 'Keyword' },
        {
          type: 'select',
          key: 'status',
          labelKey: 'Status',
          options: [{ labelKey: 'Active', value: 'active' }],
        },
      ]);
      await customFixture.whenStable();

      // ZERO resurrection: draftSort MUST stay null!
      expect(filterComp.draftSort()).toBeNull();
      expect(filterComp.sortDirty()).toBe(false);
      expect(customHost.valuesChangeEvents.length).toBe(changeEventsBefore);

      // 3. User explicitly clicks Reset: baseline sort is restored
      filterComp.onReset();
      await customFixture.whenStable();

      expect(filterComp.draftSort()).toEqual({ sortBy: 'status', sortType: 'DESC' });
      expect(filterComp.sortDirty()).toBe(false);
      expect(customHost.filterResetEvents.length).toBe(1);
      expect(customHost.filterResetEvents[0].sort).toEqual({ sortBy: 'status', sortType: 'DESC' });
    });

    it('does not overwrite dirty user sort draft when initialSort input updates, but updates baseline for reset (R1)', async () => {
      const customFixture = TestBed.createComponent(TestHostComponent);
      const customHost = customFixture.componentInstance;
      customHost.initialSort.set({ sortBy: 'status', sortType: 'DESC' });
      await customFixture.whenStable();

      const filterComp = customFixture.debugElement.children[0].injector.get(AppFilterComponent);
      expect(filterComp.draftSort()).toEqual({ sortBy: 'status', sortType: 'DESC' });

      // User modifies sort
      filterComp.onSortFieldChange('keyword');
      filterComp.onSortDirectionChange('ASC');
      await customFixture.whenStable();
      expect(filterComp.sortDirty()).toBe(true);
      expect(filterComp.draftSort()).toEqual({ sortBy: 'keyword', sortType: 'ASC' });

      // Parent updates initialSort input to minYield
      customHost.initialSort.set({ sortBy: 'minYield', sortType: 'ASC' });
      await customFixture.whenStable();

      // User draft remains untouched
      expect(filterComp.draftSort()).toEqual({ sortBy: 'keyword', sortType: 'ASC' });
      expect(filterComp.sortDirty()).toBe(true);

      // User applies
      filterComp.onApply();
      await customFixture.whenStable();
      expect(customHost.filterApplyEvents[0].sort).toEqual({ sortBy: 'keyword', sortType: 'ASC' });

      // User resets -> restores updated baseline
      filterComp.onReset();
      await customFixture.whenStable();
      expect(filterComp.draftSort()).toEqual({ sortBy: 'minYield', sortType: 'ASC' });
      expect(filterComp.sortDirty()).toBe(false);
    });

    it('preserves active draftSort when fields() undergoes same-key reference/options update (R1)', async () => {
      const filterComp = fixture.debugElement.children[0].injector.get(AppFilterComponent);
      filterComp.onSortFieldChange('status');
      filterComp.onSortDirectionChange('DESC');
      await fixture.whenStable();

      expect(filterComp.draftSort()).toEqual({ sortBy: 'status', sortType: 'DESC' });

      // Update status field with new options/reference
      host.fields.set([
        { type: 'text', key: 'keyword', labelKey: 'Keyword' },
        {
          type: 'select',
          key: 'status',
          labelKey: 'Status (Updated)',
          options: [
            { labelKey: 'Active', value: 'active' },
            { labelKey: 'Archived', value: 'archived' },
          ],
        },
      ]);
      await fixture.whenStable();

      expect(filterComp.draftSort()).toEqual({ sortBy: 'status', sortType: 'DESC' });
    });

    it('synchronizes sort control enabled/disabled states when loading or disabled toggles, and when fields is empty (R2)', async () => {
      const filterComp = fixture.debugElement.children[0].injector.get(AppFilterComponent);

      // Select a sort field so direction is enabled
      filterComp.onSortFieldChange('keyword');
      await fixture.whenStable();
      expect(filterComp.sortFieldControl.enabled).toBe(true);
      expect(filterComp.sortDirectionControl.enabled).toBe(true);

      // Set global disabled
      host.disabled.set(true);
      await fixture.whenStable();
      expect(filterComp.sortFieldControl.disabled).toBe(true);
      expect(filterComp.sortDirectionControl.disabled).toBe(true);

      // Unlock global disabled -> both re-enable because sort is active
      host.disabled.set(false);
      await fixture.whenStable();
      expect(filterComp.sortFieldControl.enabled).toBe(true);
      expect(filterComp.sortDirectionControl.enabled).toBe(true);

      // Clear sort -> direction disables
      filterComp.onClearSort();
      await fixture.whenStable();
      expect(filterComp.sortFieldControl.enabled).toBe(true);
      expect(filterComp.sortDirectionControl.disabled).toBe(true);

      // Set loading -> both disabled
      host.loading.set(true);
      await fixture.whenStable();
      expect(filterComp.sortFieldControl.disabled).toBe(true);
      expect(filterComp.sortDirectionControl.disabled).toBe(true);

      // Unlock loading -> field re-enables, direction remains disabled because sort is null
      host.loading.set(false);
      await fixture.whenStable();
      expect(filterComp.sortFieldControl.enabled).toBe(true);
      expect(filterComp.sortDirectionControl.disabled).toBe(true);

      // Set fields to empty -> both controls disable
      host.fields.set([]);
      await fixture.whenStable();
      expect(filterComp.sortFieldControl.disabled).toBe(true);
      expect(filterComp.sortDirectionControl.disabled).toBe(true);
    });

    it('supports fields having keys "sortBy" and "sortType" without envelope key collision (R4)', async () => {
      host.fields.set([
        { type: 'text', key: 'sortBy', labelKey: 'Sort By Field' },
        { type: 'text', key: 'sortType', labelKey: 'Sort Type Field' },
      ]);
      await fixture.whenStable();

      const filterComp = fixture.debugElement.children[0].injector.get(AppFilterComponent);
      filterComp.form.get('sortBy')?.setValue('custom-text');
      filterComp.form.get('sortType')?.setValue('another-text');
      filterComp.onSortFieldChange('sortBy');
      filterComp.onSortDirectionChange('DESC');
      await fixture.whenStable();

      filterComp.onApply();
      await fixture.whenStable();

      expect(host.filterApplyEvents.length).toBe(1);
      const applyPayload = host.filterApplyEvents[0];
      expect(applyPayload.values['sortBy']).toBe('custom-text');
      expect(applyPayload.values['sortType']).toBe('another-text');
      expect(applyPayload.sort).toEqual({ sortBy: 'sortBy', sortType: 'DESC' });
    });

    it('deep-clones emitted sort object so external mutation does not affect internal state (R4)', async () => {
      const filterComp = fixture.debugElement.children[0].injector.get(AppFilterComponent);
      filterComp.onSortFieldChange('keyword');
      filterComp.onSortDirectionChange('ASC');
      await fixture.whenStable();

      filterComp.onApply();
      await fixture.whenStable();

      const applyPayload = host.filterApplyEvents[0];
      expect(applyPayload.sort).toEqual({ sortBy: 'keyword', sortType: 'ASC' });

      // Mutate emitted payload externally to test independence
      expect(applyPayload.sort).not.toBe(filterComp.draftSort());
      if (applyPayload.sort) {
        Reflect.set(applyPayload.sort, 'sortBy', 'mutated');
      }

      expect(filterComp.draftSort()).toEqual({ sortBy: 'keyword', sortType: 'ASC' });
    });

    it('closes open Sort Popover and open nested Select overlays when loading, disabled, or empty fields lock occurs without stealing focus (R3/R4)', async () => {
      const filterComp = fixture.debugElement.children[0].injector.get(AppFilterComponent);
      const sortBtn = filterDebugElement
        ?.querySelector('.pi-sort-alt')
        ?.closest<HTMLButtonElement>('button');
      const textInput = filterDebugElement?.querySelector<HTMLInputElement>('input[pInputText]');
      expect(sortBtn).not.toBeNull();

      // 1. Open Sort Popover and nested sortFieldSelect, then trigger loading = true
      sortBtn?.click();
      await fixture.whenStable();
      expect(filterComp.sortPopover?.overlayVisible).toBe(true);

      const sortFieldCombobox = document.body.querySelector<HTMLElement>(
        `#${filterComp.getSortFieldId()}`,
      );
      sortFieldCombobox?.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'ArrowDown',
          code: 'ArrowDown',
          bubbles: true,
          cancelable: true,
        }),
      );
      await fixture.whenStable();
      expect(filterComp.sortFieldSelect?.overlayVisible).toBe(true);

      const countBeforeLock1 = host.valuesChangeEvents.length;
      textInput?.focus();
      host.loading.set(true);
      await fixture.whenStable();

      expect(filterComp.sortFieldSelect?.overlayVisible).toBe(false);
      expect(filterComp.sortPopover?.overlayVisible).toBe(false);
      expect(document.activeElement).not.toBe(sortBtn);
      expect(host.valuesChangeEvents.length).toBe(countBeforeLock1);
      expect(filterComp.draftSort()).toBeNull();

      // 2. Unlock loading, reopen Popover, enable & open sortDirectionSelect, then trigger disabled = true
      host.loading.set(false);
      await fixture.whenStable();

      filterComp.onSortFieldChange('keyword');
      await fixture.whenStable();
      const countAfterFieldChange = host.valuesChangeEvents.length;
      expect(filterComp.draftSort()).toEqual({ sortBy: 'keyword', sortType: 'ASC' });

      sortBtn?.click();
      await fixture.whenStable();
      expect(filterComp.sortPopover?.overlayVisible).toBe(true);

      const sortDirCombobox = document.body.querySelector<HTMLElement>(
        `#${filterComp.getSortDirectionId()}`,
      );
      sortDirCombobox?.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'ArrowDown',
          code: 'ArrowDown',
          bubbles: true,
          cancelable: true,
        }),
      );
      await fixture.whenStable();
      expect(filterComp.sortDirectionSelect?.overlayVisible).toBe(true);

      host.disabled.set(true);
      await fixture.whenStable();

      expect(filterComp.sortDirectionSelect?.overlayVisible).toBe(false);
      expect(filterComp.sortPopover?.overlayVisible).toBe(false);
      expect(document.activeElement).not.toBe(sortBtn);
      // Preserves draftSort and emits no extra valuesChange during lock
      expect(filterComp.draftSort()).toEqual({ sortBy: 'keyword', sortType: 'ASC' });
      expect(host.valuesChangeEvents.length).toBe(countAfterFieldChange);

      // 3. Unlock disabled, reopen, then set empty fields lock
      host.disabled.set(false);
      await fixture.whenStable();
      expect(filterComp.draftSort()).toEqual({ sortBy: 'keyword', sortType: 'ASC' });

      sortBtn?.click();
      await fixture.whenStable();
      expect(filterComp.sortPopover?.overlayVisible).toBe(true);

      const countBeforeEmptyLock = host.valuesChangeEvents.length;
      host.fields.set([]);
      await fixture.whenStable();

      expect(filterComp.sortPopover?.overlayVisible).toBe(false);
      expect(document.activeElement).not.toBe(sortBtn);
      expect(host.valuesChangeEvents.length).toBe(countBeforeEmptyLock);
    });

    it('ignores sort interactions when disabled or loading', async () => {
      const filterComp = fixture.debugElement.children[0].injector.get(AppFilterComponent);

      host.disabled.set(true);
      await fixture.whenStable();

      filterComp.onSortFieldChange('keyword');
      await fixture.whenStable();

      expect(filterComp.draftSort()).toBeNull();
      expect(filterComp.sortDirty()).toBe(false);
      expect(host.valuesChangeEvents.length).toBe(0);

      host.disabled.set(false);
      host.loading.set(true);
      await fixture.whenStable();

      filterComp.onSortFieldChange('keyword');
      await fixture.whenStable();

      expect(filterComp.draftSort()).toBeNull();
      expect(filterComp.sortDirty()).toBe(false);
      expect(host.valuesChangeEvents.length).toBe(0);
    });
  });

  describe('11. Sort Popover Lifecycle & Cancellation Regressions (R4)', () => {
    it('cancels pending Escape focus restoration when an outside pointerdown arrives before the closing render', async () => {
      const component = fixture.debugElement.children[0].injector.get(AppFilterComponent);
      const sortBtn = filterDebugElement
        ?.querySelector('.pi-sort-alt')
        ?.closest<HTMLButtonElement>('button');
      expect(sortBtn).not.toBeNull();
      sortBtn?.click();
      await fixture.whenStable();

      const owner = document.getElementById(component.getSortFieldId());
      expect(owner).not.toBeNull();
      owner?.focus();
      expect(document.activeElement).toBe(owner);

      owner?.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'Escape',
          code: 'Escape',
          bubbles: true,
          cancelable: true,
        }),
      );

      const outside = filterDebugElement?.querySelector('form');
      expect(outside?.isConnected).toBe(true);
      outside?.dispatchEvent(new Event('pointerdown', { bubbles: true }));
      await fixture.whenStable();

      expect(component.sortPopover?.overlayVisible).toBe(false);
      expect(document.activeElement).not.toBe(sortBtn);
      expect(host.filterApplyEvents.length).toBe(0);
    });

    it('cancels pending Escape focus restoration when an outside focusin arrives before the closing render', async () => {
      const component = fixture.debugElement.children[0].injector.get(AppFilterComponent);
      const sortBtn = filterDebugElement
        ?.querySelector('.pi-sort-alt')
        ?.closest<HTMLButtonElement>('button');
      expect(sortBtn).not.toBeNull();
      sortBtn?.click();
      await fixture.whenStable();

      const owner = document.getElementById(component.getSortFieldId());
      expect(owner).not.toBeNull();
      owner?.focus();
      expect(document.activeElement).toBe(owner);

      owner?.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'Escape',
          code: 'Escape',
          bubbles: true,
          cancelable: true,
        }),
      );

      const outsideInput = filterDebugElement?.querySelector<HTMLInputElement>('input[pInputText]');
      expect(outsideInput).not.toBeNull();
      outsideInput?.focus();
      outsideInput?.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
      await fixture.whenStable();

      expect(component.sortPopover?.overlayVisible).toBe(false);
      expect(document.activeElement).not.toBe(sortBtn);
      expect(host.filterApplyEvents.length).toBe(0);
    });

    it('removes owned document capture listeners when Sort Popover is destroyed while open', async () => {
      const addSpy = vi.spyOn(document, 'addEventListener');
      const removeSpy = vi.spyOn(document, 'removeEventListener');
      try {
        const sortBtn = filterDebugElement
          ?.querySelector('.pi-sort-alt')
          ?.closest<HTMLButtonElement>('button');
        sortBtn?.click();
        await fixture.whenStable();

        const owned = addSpy.mock.calls.filter(
          (call) =>
            call[2] === true && ['pointerdown', 'click', 'focusin', 'keydown'].includes(call[0]),
        );
        expect(owned.length).toBe(4);

        fixture.destroy();
        for (const [event, listener] of owned) {
          expect(
            removeSpy.mock.calls.some(
              (call) => call[0] === event && call[1] === listener && call[2] === true,
            ),
          ).toBe(true);
        }
      } finally {
        addSpy.mockRestore();
        removeSpy.mockRestore();
      }
    });

    it('re-registers clean listeners when Sort Popover is closed and reopened without callback leaks', async () => {
      const component = fixture.debugElement.children[0].injector.get(AppFilterComponent);
      const sortBtn = filterDebugElement
        ?.querySelector('.pi-sort-alt')
        ?.closest<HTMLButtonElement>('button');
      expect(sortBtn).not.toBeNull();

      // First open and close
      sortBtn?.click();
      await fixture.whenStable();
      expect(component.sortPopover?.overlayVisible).toBe(true);

      component.sortPopover?.hide();
      await fixture.whenStable();
      expect(component.sortPopover?.overlayVisible).toBe(false);

      // Second open: exactly 4 capture listeners registered, no leaks
      const addSpy = vi.spyOn(document, 'addEventListener');
      try {
        sortBtn?.click();
        await fixture.whenStable();
        expect(component.sortPopover?.overlayVisible).toBe(true);

        const owned = addSpy.mock.calls.filter(
          (call) =>
            call[2] === true && ['pointerdown', 'click', 'focusin', 'keydown'].includes(call[0]),
        );
        expect(owned.length).toBe(4);
      } finally {
        addSpy.mockRestore();
      }
    });

    it('isolates listener cleanup across multiple Filter instances without cross-instance interference', async () => {
      const dualFixture = TestBed.createComponent(DualFilterHostComponent);
      await dualFixture.whenStable();

      const comp1 = dualFixture.debugElement.children[0].injector.get(AppFilterComponent);
      const comp2 = dualFixture.debugElement.children[1].injector.get(AppFilterComponent);
      const dualRoot: unknown = dualFixture.nativeElement;
      expect(dualRoot instanceof HTMLElement).toBe(true);
      if (!(dualRoot instanceof HTMLElement)) {
        return;
      }
      const filterEls = dualRoot.querySelectorAll<HTMLElement>('app-filter');
      const sortBtn1 = filterEls[0]
        ?.querySelector('.pi-sort-alt')
        ?.closest<HTMLButtonElement>('button');
      const sortBtn2 = filterEls[1]
        ?.querySelector('.pi-sort-alt')
        ?.closest<HTMLButtonElement>('button');
      expect(sortBtn1).not.toBeNull();
      expect(sortBtn2).not.toBeNull();

      // Open instance 1, then close instance 1
      sortBtn1?.click();
      await dualFixture.whenStable();
      expect(comp1.sortPopover?.overlayVisible).toBe(true);

      comp1.sortPopover?.hide();
      await dualFixture.whenStable();
      expect(comp1.sortPopover?.overlayVisible).toBe(false);

      // Open instance 2 and verify its Escape returns focus to sortBtn2, completely unaffected by instance 1 cleanup
      sortBtn2?.click();
      await dualFixture.whenStable();
      expect(comp2.sortPopover?.overlayVisible).toBe(true);

      const fieldCombo2 = document.body.querySelector<HTMLElement>(`#${comp2.getSortFieldId()}`);
      fieldCombo2?.focus();
      fieldCombo2?.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'Escape',
          code: 'Escape',
          bubbles: true,
          cancelable: true,
        }),
      );
      await dualFixture.whenStable();
      expect(comp2.sortPopover?.overlayVisible).toBe(false);
      expect(document.activeElement).toBe(sortBtn2);

      dualFixture.destroy();
    });
  });

  describe('12. Optional sortFields input', () => {
    const SORT_COLUMNS: readonly FilterSortField[] = [
      { key: 'OnHandQuantity', labelKey: 'On hand' },
      { key: 'ItemName', labelKey: 'Item name' },
    ];

    it('offers every filter field as sort option when sortFields is not provided', () => {
      const filterComp = fixture.debugElement.children[0].injector.get(AppFilterComponent);
      expect(filterComp.getSortFieldOptions().map((o) => o.value)).toEqual(
        host.fields().map((f) => f.key),
      );
    });

    it('offers only sortFields as sort options when provided', async () => {
      host.sortFields.set(SORT_COLUMNS);
      await fixture.whenStable();

      const filterComp = fixture.debugElement.children[0].injector.get(AppFilterComponent);
      expect(filterComp.getSortFieldOptions()).toEqual([
        { label: 'On hand', value: 'OnHandQuantity' },
        { label: 'Item name', value: 'ItemName' },
      ]);
    });

    it('accepts a sortFields key that is not a filter field and emits it on apply', async () => {
      host.sortFields.set(SORT_COLUMNS);
      await fixture.whenStable();

      const filterComp = fixture.debugElement.children[0].injector.get(AppFilterComponent);
      filterComp.onSortFieldChange('OnHandQuantity');
      filterComp.onSortDirectionChange('DESC');
      filterComp.onApply();
      await fixture.whenStable();

      expect(host.filterApplyEvents.at(-1)?.sort).toEqual({
        sortBy: 'OnHandQuantity',
        sortType: 'DESC',
      });
    });

    it('ignores a filter field key that is not listed in sortFields', async () => {
      host.sortFields.set(SORT_COLUMNS);
      await fixture.whenStable();

      const filterComp = fixture.debugElement.children[0].injector.get(AppFilterComponent);
      filterComp.onSortFieldChange('keyword');

      expect(filterComp.draftSort()).toBeNull();
    });

    it('keeps the active sortFields sort when filter fields change', async () => {
      host.sortFields.set(SORT_COLUMNS);
      await fixture.whenStable();

      const filterComp = fixture.debugElement.children[0].injector.get(AppFilterComponent);
      filterComp.onSortFieldChange('ItemName');
      host.fields.set(host.fields().slice(0, 2));
      await fixture.whenStable();

      expect(filterComp.draftSort()).toEqual({ sortBy: 'ItemName', sortType: 'ASC' });
    });

    it('normalizes initialSort against sortFields', async () => {
      const sortedFixture = TestBed.createComponent(TestHostComponent);
      sortedFixture.componentInstance.sortFields.set(SORT_COLUMNS);
      sortedFixture.componentInstance.initialSort.set({ sortBy: 'ItemName', sortType: 'DESC' });
      await sortedFixture.whenStable();

      const sortedComp = sortedFixture.debugElement.children[0].injector.get(AppFilterComponent);
      expect(sortedComp.draftSort()).toEqual({ sortBy: 'ItemName', sortType: 'DESC' });
    });
  });
});
