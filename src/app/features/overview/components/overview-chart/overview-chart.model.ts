interface OverviewChartFigureModel {
  readonly kind: 'bar' | 'horizontal' | 'donut';
  readonly title: string;
  readonly unit: string;
  readonly points: readonly {
    readonly label: string;
    readonly value: number | null;
    readonly color?: string;
  }[];
  readonly interactive?: boolean;
}

interface OverviewPriorityBarModel {
  readonly kind: 'priorityBar';
  readonly value: number | null;
  readonly maximum: number;
  readonly color?: string;
}

export type OverviewChartModel = OverviewChartFigureModel | OverviewPriorityBarModel;

/**
 * Gives the bars in one priority list a common zero-based scale.
 * @param rows - Priority rows with their authoritative counts and optional chart colors.
 * @returns The rows with the presentation model for each bar.
 */
export function withOverviewPriorityBars<T extends { count: number | null; color?: string }>(
  rows: readonly T[],
): (T & { bar: OverviewPriorityBarModel })[] {
  const maximum = Math.max(1, ...rows.map(({ count }) => count ?? 0));
  return rows.map((row) => ({
    ...row,
    bar: { kind: 'priorityBar', value: row.count, maximum, color: row.color },
  }));
}
