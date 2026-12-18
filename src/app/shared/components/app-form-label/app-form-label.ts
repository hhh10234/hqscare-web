import { booleanAttribute, ChangeDetectionStrategy, Component, input } from '@angular/core';

/**
 * Reusable form field label component rendering a native HTML label element.
 * Projects custom label text via ng-content and optionally displays a required asterisk indicator
 * that is hidden from assistive technologies (aria-hidden) to prevent duplicate screen reader announcements.
 */
@Component({
  selector: 'app-form-label',
  templateUrl: './app-form-label.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'inline-block',
  },
})
export class AppFormLabelComponent {
  /**
   * Target input ID or PrimeNG inputId that this label associates with via the HTML for attribute.
   */
  readonly for = input<string>('');

  /**
   * Indicates whether the associated form control is required.
   * When true, renders an asterisk indicator styled with the danger token and marked with aria-hidden="true".
   */
  readonly required = input(false, { transform: booleanAttribute });
}
