import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  forwardRef,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { COMPOSITION_BUFFER_MODE, ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import { InputText } from 'primeng/inputtext';

/**
 * Supported HTML input types for text-like data entry.
 */
export type InputTextType = 'text' | 'email' | 'tel' | 'url' | 'search';

let nextInputTextId = 0;

/**
 * Standardized single-line text input control wrapping PrimeNG pInputText.
 * Implements Angular Reactive Forms ControlValueAccessor (CVA), supports an optional
 * clear button with focus retention and accessibility labels, forwards attributes to the
 * native input element, and unifies invalid focus styling via Tailwind utilities without global overrides.
 */
@Component({
  selector: 'app-input-text',
  templateUrl: './app-input-text.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [InputText, TranslatePipe],
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => AppInputTextComponent),
      multi: true,
    },
  ],
  host: {
    class: 'block w-full',
  },
})
export class AppInputTextComponent implements ControlValueAccessor {
  /**
   * ElementRef reference to the native HTMLInputElement.
   */
  protected readonly nativeInputRef = viewChild<ElementRef<HTMLInputElement>>('nativeInput');

  /**
   * Target input ID assigned exclusively to the native input element.
   * If omitted, a unique fallback ID is generated.
   */
  readonly inputId = input<string>('');

  /**
   * HTML name attribute forwarded to the native input element.
   */
  readonly name = input<string | null>(null);

  /**
   * HTML input type for text-like input fields.
   */
  readonly type = input<InputTextType>('text');

  /**
   * Placeholder text displayed when the input is empty.
   */
  readonly placeholder = input<string>('');

  /**
   * HTML autocomplete attribute for browser autofill.
   */
  readonly autocomplete = input<string | null>(null);

  /**
   * Specifies whether the input is required.
   */
  readonly required = input(false, { transform: booleanAttribute });

  /**
   * Specifies whether the input is read-only.
   */
  readonly readonly = input(false, { transform: booleanAttribute });

  /**
   * Specifies whether the input is disabled via property binding.
   */
  readonly disabled = input(false, { transform: booleanAttribute });

  /**
   * Indicates whether the field is in an invalid state.
   */
  readonly invalid = input(false, { transform: booleanAttribute });

  /**
   * When true, displays a clear button when the input is non-empty and interactive.
   */
  readonly showClear = input(false, { transform: booleanAttribute });

  /**
   * Maximum length of characters allowed in the native input.
   */
  readonly maxlength = input<number | null>(null);

  /**
   * Minimum length of characters required in the native input.
   */
  readonly minlength = input<number | null>(null);

  /**
   * Native inputmode attribute providing mobile keyboard hints.
   */
  readonly inputmode = input<string | null>(null);

  /**
   * ARIA label forwarded to the native input element.
   */
  readonly ariaLabel = input<string | null>(null, { alias: 'aria-label' });

  /**
   * ARIA labelledby reference ID forwarded to the native input element.
   */
  readonly ariaLabelledby = input<string | null>(null, { alias: 'aria-labelledby' });

  /**
   * ARIA describedby reference ID forwarded to the native input element.
   */
  readonly ariaDescribedby = input<string | null>(null, { alias: 'aria-describedby' });

  /**
   * Explicit aria-invalid state forwarded to the native input element.
   */
  readonly ariaInvalid = input<boolean | string | null>(null, { alias: 'aria-invalid' });

  /**
   * Explicit aria-required state forwarded to the native input element.
   */
  readonly ariaRequired = input<boolean | string | null>(null, { alias: 'aria-required' });

  /**
   * Emitted when the native input receives focus.
   */
  readonly inputFocus = output<FocusEvent>();

  /**
   * Emitted when the native input loses focus.
   */
  readonly inputBlur = output<FocusEvent>();

  /**
   * Internal signal tracking the current string value of the input.
   */
  protected readonly value = signal<string>('');

  /**
   * Internal signal tracking the disabled state set via ControlValueAccessor.
   */
  protected readonly cvaDisabled = signal<boolean>(false);

  /**
   * Effective disabled state combining component input and CVA disabled states via OR logic.
   */
  protected readonly effectiveDisabled = computed(() => this.disabled() || this.cvaDisabled());

  /**
   * Stable fallback identifier generated once per component instance.
   */
  private readonly fallbackId = `app-input-text-${++nextInputTextId}`;

  /**
   * Resolved identifier assigned strictly to the native input element.
   */
  protected readonly resolvedInputId = computed(() => this.inputId() || this.fallbackId);

  /**
   * Optional composition buffer mode injected token.
   */
  private readonly compositionBufferMode = inject(COMPOSITION_BUFFER_MODE, {
    optional: true,
  });

  /**
   * Determines whether IME composition should buffer input until compositionend.
   * Defaults to true on non-Android platforms, matching Angular DefaultValueAccessor.
   */
  private readonly compositionMode =
    this.compositionBufferMode ??
    (typeof navigator !== 'undefined' ? !/android (\d+)/i.test(navigator.userAgent) : true);

  /**
   * Flag tracking active IME composition session.
   */
  private isComposing = false;

  /**
   * Computed class string applying native layout and clear button padding.
   */
  protected readonly inputClasses = computed(() => {
    const base =
      'w-full rounded-lg box-border forced-colors:border-[ButtonText] forced-colors:focus:outline-[Highlight]';
    const padding = this.showClear() ? ' pr-9' : '';
    return base + padding;
  });

  /**
   * Internal CVA change callback.
   */
  private onChange: (value: string) => void = () => undefined;

  /**
   * Internal CVA touched callback.
   */
  private onTouched: () => void = () => undefined;

  /**
   * Focuses the underlying native input element imperatively.
   */
  focus(): void {
    this.nativeInputRef()?.nativeElement.focus();
  }

  /**
   * Writes a new value to the input element from the form model.
   * Only accepts strings or null/undefined (converted to empty string).
   * Values of unsupported types (e.g. number, boolean, object) are ignored without modifying
   * the internal value, native input DOM value, or triggering reverse callbacks.
   * Synchronizes the native input DOM element directly to preserve model normalization.
   * Does not trigger onChange or onTouched callbacks.
   * @param value - New value from the model.
   */
  writeValue(value: unknown): void {
    if (value !== null && value !== undefined && typeof value !== 'string') {
      return;
    }
    const normalized = typeof value === 'string' ? value : '';
    this.value.set(normalized);
    const nativeEl = this.nativeInputRef()?.nativeElement;
    if (nativeEl && nativeEl.value !== normalized) {
      nativeEl.value = normalized;
    }
  }

  /**
   * Registers a callback function that is called when the control's value changes in the UI.
   * @param fn - The callback function.
   */
  registerOnChange(fn: (value: string) => void): void {
    this.onChange = fn;
  }

  /**
   * Registers a callback function that is called when the control receives a touch/blur event.
   * @param fn - The callback function.
   */
  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  /**
   * Sets the disabled state of the control from the form model.
   * @param isDisabled - The disabled state.
   */
  setDisabledState(isDisabled: boolean): void {
    this.cvaDisabled.set(isDisabled);
  }

  /**
   * Handles native input events from the input element.
   * Updates internal value and invokes the CVA onChange callback if not buffering IME composition.
   * @param event - The native DOM input event.
   */
  protected onInput(event: Event): void {
    if (this.effectiveDisabled() || this.readonly()) {
      return;
    }
    const target = event.target;
    if (!(target instanceof HTMLInputElement)) {
      return;
    }
    const newValue = target.value;
    this.value.set(newValue);
    if (!this.compositionMode || !this.isComposing) {
      this.onChange(newValue);
    }
  }

  /**
   * Handles native compositionstart events from the input element.
   * Marks internal composing flag to buffer intermediate IME composition inputs.
   */
  protected onCompositionStart(): void {
    this.isComposing = true;
  }

  /**
   * Handles native compositionend events from the input element.
   * Commits the final composed value and triggers CVA onChange callback.
   * @param event - The native DOM composition event.
   */
  protected onCompositionEnd(event: Event): void {
    this.isComposing = false;
    if (this.effectiveDisabled() || this.readonly()) {
      return;
    }
    const target = event.target;
    if (!(target instanceof HTMLInputElement)) {
      return;
    }
    const newValue = target.value;
    this.value.set(newValue);
    if (this.compositionMode) {
      this.onChange(newValue);
    }
  }

  /**
   * Handles native blur events from the input element.
   * Invokes the CVA onTouched callback and emits the blur output.
   * @param event - The native DOM focus event.
   */
  protected onBlur(event: FocusEvent): void {
    this.onTouched();
    this.inputBlur.emit(event);
  }

  /**
   * Handles native focus events from the input element.
   * Emits the focus output.
   * @param event - The native DOM focus event.
   */
  protected onFocus(event: FocusEvent): void {
    this.inputFocus.emit(event);
  }

  /**
   * Handles click/activation events on the clear button.
   * Clears the input value, invokes CVA onChange and onTouched callbacks,
   * and retains focus on the native input element.
   * @param event - The activation event.
   */
  protected onClear(event: Event): void {
    event.preventDefault();
    if (this.effectiveDisabled() || this.readonly()) {
      return;
    }
    this.isComposing = false;
    this.value.set('');
    this.onChange('');
    this.onTouched();
    this.focus();
  }
}
