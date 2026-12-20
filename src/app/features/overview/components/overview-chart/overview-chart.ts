import { DOCUMENT, NgTemplateOutlet } from '@angular/common';
import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import type ApexCharts from 'apexcharts';
import { LanguageService } from '@core/i18n/language.service';
import { ThemeService } from '@core/theme/theme.service';
import { getMonitoringLocale } from '@core/monitoring/utils/monitoring-locale.util';
import type { OverviewChartModel } from './overview-chart.model';

interface ChartRow {
  readonly index: number;
  readonly key: string;
  readonly label: string;
  readonly value: number | null;
  readonly color: string;
}

interface ChartView {
  readonly key: symbol;
  readonly model: OverviewChartModel;
  readonly dark: boolean;
  readonly rows: readonly ChartRow[];
  readonly plot: readonly ChartRow[];
  readonly hasPlot: boolean;
  readonly formatValue: Intl.NumberFormat;
  readonly formatAxis: Intl.NumberFormat;
}

const ACCENT_NAMES = ['sky', 'amber', 'violet', 'rose'] as const;
const CSS_TOKEN = /^var\((--p-[\w-]+)\)$/;

@Component({
  selector: 'app-overview-chart',
  imports: [NgTemplateOutlet, TranslatePipe],
  templateUrl: './overview-chart.html',
  styleUrl: './overview-chart.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block min-w-0' },
})
export class OverviewChart {
  readonly model = input.required<OverviewChartModel>();
  readonly pointSelected = output<number>();

  private readonly document = inject(DOCUMENT);
  private readonly theme = inject(ThemeService);
  private readonly language = inject(LanguageService);
  private readonly chartHost = viewChild<ElementRef<HTMLElement>>('chartHost');
  protected readonly failedViewKey = signal<symbol | null>(null);

  protected readonly chartView = computed<ChartView>(() => {
    const model = this.model();
    const dark = this.theme.isDark();
    const locale = getMonitoringLocale(this.language.currentLang());
    const colorStyle = this.document.createElement('span').style;
    const points =
      model.kind === 'priorityBar'
        ? [{ label: '', value: model.value, color: model.color }]
        : model.points;
    const rows = points.map((point, index) => ({
      index,
      key: `${index}:${point.label}`,
      label: point.label,
      value: Number.isFinite(point.value) ? point.value : null,
      color: this.pointColor(colorStyle, point.color, index, dark),
    }));
    const donut = model.kind === 'donut';
    const plot = donut ? rows.filter((row) => row.value !== null && row.value > 0) : rows;

    return {
      key: Symbol(),
      model,
      dark,
      rows,
      plot,
      hasPlot: donut
        ? plot.length > 0 && rows.every((row) => row.value === null || row.value >= 0)
        : plot.some((row) => row.value !== null),
      formatValue: new Intl.NumberFormat(locale, { maximumSignificantDigits: 15 }),
      formatAxis: new Intl.NumberFormat(locale, { notation: 'compact', maximumFractionDigits: 1 }),
    };
  });

  constructor() {
    afterRenderEffect((onCleanup) => {
      const host = this.chartHost()?.nativeElement;
      const view = this.chartView();
      if (!host || !view.hasPlot) return;

      const controller = new AbortController();
      onCleanup(() => controller.abort());
      void this.mountChart(host, view, controller.signal);
    });
  }

  /**
   * Validates optional colors as CSS colors or single PrimeNG tokens before handing them to SVG.
   * @param style - Detached element style used to normalize color inputs.
   * @param supplied - Optional presentation color from the model.
   * @param index - Position used to select a default color.
   * @param dark - Effective theme mode.
   * @returns {string} A validated CSS color or theme token.
   */
  private pointColor(
    style: CSSStyleDeclaration,
    supplied: string | undefined,
    index: number,
    dark: boolean,
  ): string {
    if (supplied !== undefined) {
      if (CSS_TOKEN.test(supplied)) return supplied;
      style.color = '';
      style.color = supplied;
      if (style.color && !style.color.startsWith('var(')) return style.color;
    }

    const accent = index % (ACCENT_NAMES.length + 1);
    return accent === 0
      ? 'var(--p-primary-color)'
      : `var(--p-${ACCENT_NAMES[accent - 1]}-${dark ? 400 : 600})`;
  }

  /**
   * Loads the chart locally and attaches only the render for the current view.
   * @param host - Angular-owned slot for the graphical representation.
   * @param view - Data, locale and theme captured for this render.
   * @param signal - Cancellation signal for a superseded view or component teardown.
   * @returns {Promise<void>} Settles after rendering or releasing a failed or obsolete instance.
   */
  private async mountChart(host: HTMLElement, view: ChartView, signal: AbortSignal): Promise<void> {
    let stage: HTMLDivElement | undefined;
    let chart: ApexCharts | undefined;
    let keepChart = false;
    /** @returns {boolean} Whether this render may still publish chart output. */
    const isCurrent = (): boolean =>
      !signal.aborted && host.isConnected && this.chartView() === view;

    try {
      const { default: LocalChart } = await import('apexcharts/dist/apexcharts.esm.js');
      if (!isCurrent()) return;

      // Keep the canvas parent available to ApexCharts while hiding obsolete rendering immediately.
      stage = this.document.createElement('div');
      const canvas = this.document.createElement('div');
      stage.append(canvas);
      host.append(stage);
      const detach = stage.remove.bind(stage);
      signal.addEventListener('abort', detach, { once: true });

      const options = this.chartOptions(host, view, (dataPointIndex) => {
        const row = view.plot[dataPointIndex];
        if (row && isCurrent()) this.pointSelected.emit(row.index);
      });
      const instance = new LocalChart(canvas, options);
      chart = instance;
      await instance.render();
      if (!isCurrent()) return;

      keepChart = true;
      signal.addEventListener('abort', () => this.destroyChart(instance), { once: true });
    } catch {
      if (isCurrent()) this.failedViewKey.set(view.key);
    } finally {
      if (!keepChart) {
        stage?.remove();
        if (chart) this.destroyChart(chart);
      }
    }
  }

  /**
   * Tears down the chart even when its first render only initialized part of the SVG.
   * @param chart - Instance that no longer owns the current render slot.
   */
  private destroyChart(chart: ApexCharts): void {
    try {
      chart.destroy();
    } catch {
      // ApexCharts can fail to clear an incomplete SVG. The canvas has already been detached.
    }
  }

  /**
   * Builds options for the vendor chart using the active app theme and locale.
   * @param host - Chart slot from which the inherited design tokens are read.
   * @param view - Current data and formatters.
   * @param selectPoint - Selection handler that validates the render before emitting.
   * @returns {ApexCharts.ApexOptions} Options for a single chart instance.
   */
  private chartOptions(
    host: HTMLElement,
    view: ChartView,
    selectPoint: (dataPointIndex: number) => void,
  ): ApexCharts.ApexOptions {
    const { model, dark, plot } = view;
    const donut = model.kind === 'donut';
    const horizontal = model.kind === 'horizontal';
    const style = getComputedStyle(host);
    const palette = plot.map(({ color }) => {
      const token = CSS_TOKEN.exec(color)?.[1];
      return token ? style.getPropertyValue(token).trim() || style.color : color;
    });
    const text = style.getPropertyValue('--p-text-muted-color').trim() || style.color;
    const gridLine = style.getPropertyValue('--app-divider').trim() || text;

    if (model.kind === 'priorityBar') {
      const track = style.getPropertyValue('--p-content-border-color').trim() || gridLine;
      return {
        chart: {
          type: 'bar',
          width: '100%',
          height: 16,
          background: 'transparent',
          parentHeightOffset: 0,
          sparkline: { enabled: true },
          animations: { enabled: false },
        },
        series: [{ data: [model.value] }],
        colors: palette,
        theme: { mode: dark ? 'dark' : 'light' },
        plotOptions: {
          bar: {
            horizontal: true,
            barHeight: '62%',
            borderRadius: 2,
            colors: { backgroundBarColors: [track], backgroundBarRadius: 2 },
          },
        },
        xaxis: { min: 0, max: model.maximum },
        dataLabels: { enabled: false },
        tooltip: { enabled: false },
      };
    }

    const common: ApexCharts.ApexOptions = {
      chart: {
        type: donut ? 'donut' : 'bar',
        height: horizontal ? Math.max(150, plot.length * 34 + 38) : donut ? 184 : 212,
        width: '100%',
        background: 'transparent',
        fontFamily: style.fontFamily,
        foreColor: text,
        parentHeightOffset: 0,
        toolbar: { show: false },
        animations: { enabled: false },
        zoom: { enabled: false },
        events: model.interactive
          ? {
              dataPointSelection: (_event, _chart, options: { dataPointIndex: number }) =>
                selectPoint(options.dataPointIndex),
            }
          : {},
      },
      colors: palette,
      theme: { mode: dark ? 'dark' : 'light' },
      fill: { opacity: 1 },
      stroke: { width: 0 },
      dataLabels: { enabled: false },
      legend: { show: false },
      states: { active: { filter: { type: 'none' } } },
      tooltip: {
        shared: false,
        intersect: true,
        x: { show: false },
        theme: dark ? 'dark' : 'light',
        custom: ({
          seriesIndex,
          dataPointIndex,
        }: {
          seriesIndex: number;
          dataPointIndex: number;
        }) => this.tooltipText(view, donut ? seriesIndex : dataPointIndex),
      },
    };

    if (donut) {
      return {
        ...common,
        series: plot.flatMap(({ value }) => (value === null ? [] : [value])),
        plotOptions: { pie: { expandOnClick: false, donut: { size: '72%' } } },
      };
    }

    return {
      ...common,
      series: [{ data: plot.map(({ value }) => value) }],
      plotOptions: {
        bar: {
          horizontal,
          distributed: true,
          borderRadius: 4,
          columnWidth: '48%',
          barHeight: '46%',
        },
      },
      xaxis: {
        type: 'category',
        categories: plot.map(({ label }) => label),
        axisBorder: { show: false },
        axisTicks: { show: false },
        labels: {
          trim: !horizontal,
          formatter: horizontal ? (value) => view.formatAxis.format(Number(value)) : undefined,
        },
        tooltip: { enabled: false },
      },
      yaxis: {
        labels: horizontal
          ? { maxWidth: 112 }
          : { formatter: (value) => view.formatAxis.format(value) },
        tooltip: { enabled: false },
      },
      grid: { borderColor: gridLine, strokeDashArray: 4 },
    };
  }

  /**
   * Serializes tooltip content constructed from text nodes for ApexCharts' HTML-only callback.
   * @param view - Data and formatter for the active chart.
   * @param index - Index in the plotted data as reported by ApexCharts.
   * @returns {string} Markup containing escaped labels and values.
   */
  private tooltipText(view: ChartView, index: number): string {
    const row = view.plot[index];
    if (!row || row.value === null || view.model.kind === 'priorityBar') return '';

    const tooltip = this.document.createElement('div');
    tooltip.className = 'grid max-w-56 gap-1 px-3 py-2 whitespace-normal wrap-anywhere';
    const label = this.document.createElement('span');
    label.textContent = row.label;
    const value = this.document.createElement('strong');
    value.textContent = `${view.formatValue.format(row.value)} ${view.model.unit}`.trim();
    tooltip.append(label, value);
    return tooltip.outerHTML;
  }
}
