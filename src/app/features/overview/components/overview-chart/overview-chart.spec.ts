import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import type ApexCharts from 'apexcharts';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LanguageService } from '@core/i18n/language.service';
import type { AppLang } from '@core/i18n/models/language.model';
import { ThemeService } from '@core/theme/theme.service';
import { OverviewChart } from './overview-chart';
import type { OverviewChartModel } from './overview-chart.model';

const chartMocks = vi.hoisted(() => ({
  create:
    vi.fn<
      (
        element: HTMLElement,
        options: ApexCharts.ApexOptions,
      ) => { render: () => Promise<void>; destroy: () => void }
    >(),
}));

vi.mock('apexcharts/dist/apexcharts.esm.js', () => ({
  default: class {
    readonly render: () => Promise<void>;
    readonly destroy: () => void;

    constructor(element: HTMLElement, options: ApexCharts.ApexOptions) {
      const methods = chartMocks.create(element, options);
      this.render = methods.render;
      this.destroy = methods.destroy;
    }
  },
}));

const financialModel: OverviewChartModel = {
  kind: 'bar',
  title: 'Financial result',
  unit: '₫',
  points: [
    { label: 'Revenue', value: null },
    { label: 'Cost', value: 0 },
    { label: 'Difference', value: -1234.5 },
  ],
};

/**
 * Updates the model through Angular and waits for the local chart import and template work.
 * @param fixture - Mounted chart fixture.
 * @param model - Next chart input.
 * @returns {Promise<void>} Settles once the import and Angular render have finished.
 */
async function renderModel(
  fixture: ComponentFixture<OverviewChart>,
  model: OverviewChartModel,
): Promise<void> {
  fixture.componentRef.setInput('model', model);
  await fixture.whenStable();
  await vi.dynamicImportSettled();
  await fixture.whenStable();
}

describe('OverviewChart', () => {
  const dark = signal(false);
  const language = signal<AppLang>('vi');
  const render = vi.fn<() => Promise<void>>();
  const destroy = vi.fn<() => void>();
  let fixture: ComponentFixture<OverviewChart>;
  let root: HTMLElement;

  beforeEach(() => {
    dark.set(false);
    language.set('vi');
    render.mockReset().mockResolvedValue(undefined);
    destroy.mockReset();
    chartMocks.create.mockReset().mockImplementation(() => ({ render, destroy }));
    TestBed.configureTestingModule({
      imports: [OverviewChart],
      providers: [
        provideTranslateService(),
        { provide: LanguageService, useValue: { currentLang: language } },
        { provide: ThemeService, useValue: { isDark: dark } },
      ],
    });
    fixture = TestBed.createComponent(OverviewChart);
    root = fixture.nativeElement;
  });

  it('keeps missing, zero and negative values distinct in the data and the visible alternative', async () => {
    await renderModel(fixture, financialModel);

    const options = chartMocks.create.mock.calls[0]?.[1];
    expect(options?.series).toEqual([{ data: [null, 0, -1234.5] }]);
    expect(root.querySelector('figcaption')?.textContent).toContain('Financial result');
    const rows = root.querySelectorAll('li');
    expect(rows[0].textContent).toContain('Not available');
    expect(rows[1].textContent).toContain('0 ₫');
    expect(rows[2].textContent).toContain('-1.234,5 ₫');
  });

  it('shows no chart for empty data, all-zero cost or a signed composition', async () => {
    await renderModel(fixture, { ...financialModel, points: [] });
    expect(root.textContent).toContain('No records found.');

    await renderModel(fixture, {
      ...financialModel,
      kind: 'donut',
      points: [
        { label: 'Cost not recorded', value: null },
        { label: 'No expense', value: 0 },
      ],
    });
    expect(root.textContent).toContain('Not available');
    expect(root.textContent).toContain('0 ₫');

    await renderModel(fixture, {
      ...financialModel,
      kind: 'donut',
      points: [
        { label: 'Cost', value: 20 },
        { label: 'Refund', value: -10 },
      ],
    });
    expect(root.textContent).toContain('-10 ₫');
    expect(chartMocks.create).not.toHaveBeenCalled();
  });

  it('mounts only a horizontal sparkline for a known priority, including zero', async () => {
    const model = { kind: 'priorityBar', value: 0, maximum: 12 } satisfies OverviewChartModel;
    await renderModel(fixture, model);

    expect(root.querySelector('[data-priority-plot]')?.getAttribute('aria-hidden')).toBe('true');
    expect(root.querySelector('figure, li, button')).toBeNull();
    expect(chartMocks.create.mock.calls[0]?.[1]).toMatchObject({
      chart: { sparkline: { enabled: true } },
      plotOptions: { bar: { horizontal: true } },
      series: [{ data: [0] }],
      xaxis: { min: 0, max: 12 },
    });

    await renderModel(fixture, { ...model, value: null });
    expect(root.querySelector('[data-priority-plot]')).toBeNull();
    expect(chartMocks.create).toHaveBeenCalledTimes(1);
    expect(destroy).toHaveBeenCalledTimes(1);
  });

  it('emits source indices from native buttons and chart slices when some slices are omitted', async () => {
    const select = vi.fn();
    fixture.componentInstance.pointSelected.subscribe(select);
    await renderModel(fixture, {
      kind: 'donut',
      title: 'Costs',
      unit: '₫',
      interactive: true,
      points: [
        { label: 'Unavailable', value: null },
        { label: 'Materials', value: 7 },
        { label: 'Labour', value: 0 },
        { label: 'Other cost', value: 3 },
      ],
    });

    const button = root.querySelectorAll('button')[1];
    expect(button.tabIndex).toBe(0);
    button.click();
    const options = chartMocks.create.mock.calls[0]?.[1];
    expect(options?.series).toEqual([7, 3]);
    options?.chart?.events?.dataPointSelection?.(new MouseEvent('click'), null, {
      dataPointIndex: 1,
    });
    expect(select.mock.calls).toEqual([[1], [3]]);
  });

  it('renders outside labels and units as text in both the values and the tooltip', async () => {
    const label = '<img src=x onerror="alert(1)">';
    const unit = '</strong><svg onload="alert(1)">';
    await renderModel(fixture, {
      kind: 'horizontal',
      title: 'Priority',
      unit,
      points: [{ label, value: 4, color: 'url(https://example.invalid/paint.svg#color)' }],
    });

    const options = chartMocks.create.mock.calls[0]?.[1];
    expect(options?.plotOptions?.bar?.horizontal).toBe(true);
    expect(options?.colors?.[0]).not.toContain('url(');
    expect(root.querySelector('li')?.textContent).toContain(label);
    expect(root.querySelector('img, svg')).toBeNull();

    const formatter = options?.tooltip?.custom;
    expect(formatter).toBeTypeOf('function');
    if (typeof formatter !== 'function') throw new Error('Missing tooltip callback');
    const markup: unknown = formatter({ seriesIndex: 0, dataPointIndex: 0 });
    expect(markup).toEqual(expect.any(String));
    const parsed = new DOMParser().parseFromString(String(markup), 'text/html');
    expect(parsed.querySelector('img, svg')).toBeNull();
    expect(parsed.body.textContent).toContain(label);
    expect(parsed.body.textContent).toContain(unit);
  });

  it('destroys the previous instance and repaints with the current theme and numerical locale', async () => {
    await renderModel(fixture, financialModel);
    expect(chartMocks.create.mock.calls[0]?.[1].theme?.mode).toBe('light');

    dark.set(true);
    language.set('en');
    await fixture.whenStable();
    await vi.dynamicImportSettled();

    expect(chartMocks.create).toHaveBeenCalledTimes(2);
    expect(chartMocks.create.mock.calls[1]?.[1].theme?.mode).toBe('dark');
    expect(root.textContent).toContain('-1,234.5 ₫');
    expect(destroy).toHaveBeenCalledTimes(1);
    fixture.destroy();
    expect(destroy).toHaveBeenCalledTimes(2);
  });

  it('does not instantiate a chart when navigation destroys the host across the lazy import', async () => {
    fixture.componentRef.setInput('model', financialModel);
    TestBed.tick();
    expect(root.querySelector('figure')).not.toBeNull();
    fixture.destroy();
    await vi.dynamicImportSettled();

    expect(chartMocks.create).not.toHaveBeenCalled();
  });

  it('isolates an in-flight chart render when the model changes', async () => {
    const pending: { resolve?: () => void } = {};
    render.mockReturnValueOnce(
      new Promise<void>((resolve) => {
        pending.resolve = resolve;
      }),
    );
    const select = vi.fn();
    fixture.componentInstance.pointSelected.subscribe(select);
    await renderModel(fixture, { ...financialModel, interactive: true });
    const oldMount = chartMocks.create.mock.calls[0]?.[0];
    const oldEvent = chartMocks.create.mock.calls[0]?.[1].chart?.events?.dataPointSelection;
    expect(oldMount?.isConnected).toBe(true);

    await renderModel(fixture, {
      ...financialModel,
      interactive: true,
      points: [{ label: 'New session', value: 5 }],
    });
    expect(oldMount?.isConnected).toBe(false);
    oldEvent?.(new MouseEvent('click'), null, { dataPointIndex: 2 });
    pending.resolve?.();
    await fixture.whenStable();

    expect(select).not.toHaveBeenCalled();
    expect(destroy).toHaveBeenCalledTimes(1);
    expect(root.querySelector('li')?.textContent).toContain('New session');
    expect(chartMocks.create.mock.calls[1]?.[0].isConnected).toBe(true);
  });

  it('keeps all values visible and detaches the failed canvas when the chart cannot render', async () => {
    render.mockRejectedValueOnce(new Error('Canvas unavailable'));
    await renderModel(fixture, financialModel);

    expect(chartMocks.create.mock.calls[0]?.[0].isConnected).toBe(false);
    expect(destroy).toHaveBeenCalledTimes(1);
    expect(root.textContent).toContain('-1.234,5 ₫');
    expect(root.textContent).toContain('Not available');
  });
});
