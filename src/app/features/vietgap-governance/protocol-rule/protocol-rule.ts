import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { formatCalendarDateDisplay } from '@core/variety-lifecycles/utils/variety-lifecycle.util';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { AppTableTextComponent } from '@shared/components/app-table/app-table-text';
import { isValidCalendarDateString } from '@shared/utils/calendar-date.util';
import { isRecord } from '@shared/utils/type-guards.util';

/** Shows the cooperative rule separately from the last orchard adjustment. */
@Component({
  selector: 'app-protocol-rule',
  imports: [AppTableTextComponent, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col items-start gap-1 min-w-44' },
  template: `
    @if (rule().schedule) {
      <app-table-text [value]="rule().schedule" />
    }
    @if (rule().conditions) {
      <app-table-text class="text-muted-color" [value]="rule().conditions" />
    }
    @if (prior()) {
      <div class="flex flex-col gap-1 text-muted-color">
        <span>{{ 'Before adjustment' | translate }}</span>
        <app-table-text [value]="prior()" />
      </div>
    } @else if (!rule().schedule && !rule().conditions) {
      <span>—</span>
    }
  `,
})
export class ProtocolRule {
  public readonly snapshot = input.required<string | null | undefined>();
  public readonly previous = input<string | null>();
  public readonly showPrevious = input(false);
  private readonly translate = inject(TranslateService);

  protected readonly rule = computed(() => {
    const raw = this.snapshot()?.trim() ?? '';
    if (!raw.startsWith('{')) return { schedule: this.legacyRule(raw), conditions: '' };

    // The API stores a JSON string for audit, while older records contain prose.
    let data: unknown;
    try {
      data = JSON.parse(raw);
    } catch {
      return { schedule: '', conditions: '' };
    }
    if (!isRecord(data)) return { schedule: '', conditions: '' };
    return { schedule: this.schedule(data), conditions: this.conditions(data) };
  });

  protected readonly prior = computed(() => {
    const { schedule, conditions } = this.rule();
    if (!this.showPrevious() && (schedule || conditions)) return '';
    const text = this.legacyRule(this.previous());
    return text === schedule ? '' : text;
  });

  /**
   * Localizes the two generated legacy schedules while retaining free-form instructions.
   * @param value - Stored rule from before or after an adjustment.
   * @returns Display text with the server's timing phrase translated when recognizable.
   */
  private legacyRule(value: string | null | undefined): string {
    const text = readableText(value);
    const recurring = /^(.+): every ([1-9]\d*) day\(s\)( \(.*\))?$/s.exec(text);
    if (recurring) {
      const interval = this.translate.instant('Every {{days}} days', { days: recurring[2] });
      return `${recurring[1]}: ${interval}${recurring[3] ?? ''}`;
    }
    return text.replace(
      /: one-time (?=\(.*\)(?: - .*)?$)/s,
      () => ': ' + this.translate.instant('One-time') + ' ',
    );
  }

  /**
   * Summarizes the baseline timing without converting calendar dates to instants.
   * @param data - Parsed audit object.
   * @returns The recurrence, expected date and milestone, when available.
   */
  private schedule(data: Record<string, unknown>): string {
    const parts = [];
    const interval = data['baselineCycleIntervalDays'];
    if (data['recurrence'] === 'Recurring') {
      parts.push(
        isDayCount(interval) && interval > 0
          ? this.translate.instant('Every {{days}} days', { days: interval })
          : this.translate.instant('Recurring'),
      );
    } else if (data['recurrence'] === 'OneTime') {
      parts.push(this.translate.instant('One-time'));
    }
    const expected = data['expectedDate'];
    if (isValidCalendarDateString(expected)) {
      parts.push(
        this.translate.instant('Expected on {{date}}', {
          date: formatCalendarDateDisplay(expected),
        }),
      );
    }
    const milestone = readableText(data['baselineMilestone']);
    if (milestone) parts.push(milestone);
    return parts.join(' · ');
  }

  /**
   * Includes only recognized constraints and omits a window identical to the expected day.
   * @param data - Parsed audit object.
   * @returns Human-readable conditions for the rule.
   */
  private conditions(data: Record<string, unknown>): string {
    const parts = [];
    const level = data['enforcementLevel'];
    if (level === 'Mandatory' || level === 'Recommended' || level === 'Advisory') {
      parts.push(this.translate.instant(level));
    }
    const tolerance = data['allowedToleranceDays'];
    if (isDayCount(tolerance)) {
      parts.push(this.translate.instant('Tolerance: {{days}} days', { days: tolerance }));
    }
    const start = data['dueWindowStart'];
    const end = data['dueWindowEnd'];
    if (
      isValidCalendarDateString(start) &&
      isValidCalendarDateString(end) &&
      start <= end &&
      (start !== end || start !== data['expectedDate'])
    ) {
      const range =
        start === end
          ? formatCalendarDateDisplay(start)
          : [formatCalendarDateDisplay(start), formatCalendarDateDisplay(end)].join(' – ');
      parts.push(this.translate.instant('Due window: {{range}}', { range }));
    }
    const code = readableText(data['vietGapCriterionCode']);
    if (code) parts.push(this.translate.instant('VietGAP criterion {{code}}', { code }));
    const cutoff = data['preHarvestCutoffDays'];
    if (isDayCount(cutoff)) {
      parts.push(this.translate.instant('Cutoff: {{days}} days before harvest', { days: cutoff }));
    }
    return parts.join(' · ');
  }
}

/**
 * Keeps human-entered prose but never uses a serialized object or identifier as a label.
 * @param value - Untrusted rule text or snapshot field.
 * @returns The display text, or an empty string when unsuitable for display.
 */
function readableText(value: unknown): string {
  const text = typeof value === 'string' ? value.trim() : '';
  if (
    /^"?\s*\{|^"?\s*\[.*\]"?$/s.test(text) ||
    /^(null|undefined)$|\\u[\da-f]{4}|\b[\da-f]{8}(?:-?[\da-f]{4}){3}-?[\da-f]{12}\b/i.test(text)
  ) {
    return '';
  }
  return text;
}

/**
 * Checks day counts without coercing null to zero.
 * @param value - Candidate day count.
 * @returns Whether the count is a nonnegative integer.
 */
function isDayCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}
