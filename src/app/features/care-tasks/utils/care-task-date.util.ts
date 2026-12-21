import { FormControl, ValidationErrors } from '@angular/forms';
import { CareTaskDetailResponse } from '@api/models/care-task-detail-response';
import { CARE_TASK_DATE_BOUNDS } from '@core/care-tasks/constants/care-task.constants';
import {
  isCalendarDateNotInPastVietnam,
  todayVietnamMinDate,
} from '@core/care-tasks/utils/care-task.util';
import { parseLocalDate } from '@shared/utils/calendar-date.util';
import { Observable, timer } from 'rxjs';

const DAY = 86_400_000;
const RELOAD = 'The scheduling window is invalid. Reload the latest data.';
const EXPIRED = 'The scheduling window has closed. Please adjust the care plan.';

interface CareDateWindow {
  readonly linked: boolean;
  readonly today: Date;
  readonly min: Date;
  readonly max: Date;
  readonly blocked: string | null;
}

/**
 * Emits at midnight in Vietnam independently of the browser time zone.
 * @returns {Observable<number>} Daily ticks until the view unsubscribes.
 */
export function vietnamMidnights(): Observable<number> {
  return timer(DAY - ((Date.now() + 7 * 3_600_000) % DAY), DAY);
}

/**
 * Intersects the occurrence with the supported calendar and Vietnam today.
 * @param source - Detail or occurrence. Null means unlinked, undefined means missing.
 * @param today - Vietnam calendar day represented at local midnight.
 * @returns {CareDateWindow} Inclusive limits and any blocking message.
 */
export function careDateWindow(
  source: Pick<CareTaskDetailResponse, 'dueWindowStart' | 'dueWindowEnd'> | null | undefined,
  today = todayVietnamMinDate(),
): CareDateWindow {
  const bounds = CARE_TASK_DATE_BOUNDS;
  const min = today > bounds.min ? today : bounds.min;
  const base = { min, max: bounds.max, today, blocked: null, linked: source !== null };
  if (source === null) return base;

  const start = parseLocalDate(source?.dueWindowStart);
  const end = parseLocalDate(source?.dueWindowEnd);
  if (!start || !end || start > end) return { ...base, blocked: RELOAD };

  const first = start > min ? start : min;
  const last = end < bounds.max ? end : bounds.max;
  if (first > last) return { ...base, blocked: end < today ? EXPIRED : RELOAD };
  return { ...base, min: first, max: last };
}

/**
 * Compares calendar days without excluding times on the final day.
 * @param value - DatePicker model including incomplete text.
 * @param window - Active bounds.
 * @returns {ValidationErrors | null} Field errors, leaving empty values to required validation.
 */
export function careDateErrors(value: unknown, window: CareDateWindow): ValidationErrors | null {
  if (window.blocked) return { careDate: window.blocked };
  if (value == null || value === '') return null;
  if (!window.linked && value instanceof Date) {
    return isCalendarDateNotInPastVietnam(value) ? null : { pastDate: true };
  }
  if (!(value instanceof Date) || !Number.isFinite(value.getTime())) {
    return { careDate: 'Enter a valid date in dd/mm/yyyy format.' };
  }
  const day = new Date(value.getTime());
  day.setHours(0, 0, 0, 0);
  if (day < window.today) return { pastDate: true };
  if (day > CARE_TASK_DATE_BOUNDS.max) {
    return { careDate: 'Enter a valid date in dd/mm/yyyy format.' };
  }
  return day < window.min || day > window.max
    ? { careDate: 'Execution date must be within the scheduling window.' }
    : null;
}

/**
 * Captures native edits even when PrimeNG skips paste without keydown.
 * @param event - Bubbling input event.
 * @param control - Date control whose previous value must never survive invalid input.
 */
export function captureCareDate(event: Event, control: FormControl<Date | string | null>): void {
  if (!(event.target instanceof HTMLInputElement) || control.disabled) return;
  const text = event.target.value;
  const date = /^\d{2}\/\d{2}\/\d{4}$/.test(text)
    ? parseLocalDate(text.split('/').reverse().join('-'))
    : null;
  control.markAsDirty();
  control.setValue(date ?? (text || null), { emitModelToViewChange: !!date || !text });
}

/**
 * Applies blocking state without losing draft text or reporting a user edit.
 * @param control - Execution date control.
 * @param window - Current picker bounds.
 */
export function refreshCareDate(
  control: FormControl<Date | string | null>,
  window: CareDateWindow,
): void {
  const options = { emitEvent: false };
  if (window.blocked) control.disable(options);
  else if (control.disabled) control.enable(options);
  else control.updateValueAndValidity(options);
}
