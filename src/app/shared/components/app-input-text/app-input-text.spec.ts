import { Component, signal, viewChild } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  COMPOSITION_BUFFER_MODE,
  FormControl,
  FormGroup,
  ReactiveFormsModule,
} from '@angular/forms';
import {
  MissingTranslationHandler,
  MissingTranslationHandlerParams,
  provideTranslateService,
  TranslateService,
} from '@ngx-translate/core';
import { describe, expect, it } from 'vitest';
import { AppInputTextComponent, InputTextType } from './app-input-text';

/**
 * Missing translation handler for unit test verification.
 */
class TestMissingTranslationHandler implements MissingTranslationHandler {
  /**
   * Handle missing translation keys by returning the key itself.
   * @param params - Missing translation parameter context.
   * @returns {string} The translation key as fallback.
   */
  handle(params: MissingTranslationHandlerParams): string {
    return params.key;
  }
}

/**
 * Helper to query native input and assert its HTMLInputElement type.
 * @param root - Container with querySelector method.
 * @param selector - CSS selector string.
 * @returns {HTMLInputElement} Narrowed HTMLInputElement.
 */
function getNativeInput(
  root: { querySelector(selectors: string): Element | null },
  selector = 'input',
): HTMLInputElement {
  const el = root.querySelector(selector);
  expect(el instanceof HTMLInputElement).toBe(true);
  if (!(el instanceof HTMLInputElement)) {
    throw new Error(`Expected HTMLInputElement at selector "${selector}"`);
  }
  return el;
}

/**
 * Helper to query native button and assert its HTMLButtonElement type.
 * @param root - Container with querySelector method.
 * @param selector - CSS selector string.
 * @returns {HTMLButtonElement} Narrowed HTMLButtonElement.
 */
function getButton(
  root: { querySelector(selectors: string): Element | null },
  selector = 'button[type="button"]',
): HTMLButtonElement {
  const el = root.querySelector(selector);
  expect(el instanceof HTMLButtonElement).toBe(true);
  if (!(el instanceof HTMLButtonElement)) {
    throw new Error(`Expected HTMLButtonElement at selector "${selector}"`);
  }
  return el;
}

/**
 * Helper to query host element and assert its HTMLElement type.
 * @param root - Container with querySelector method.
 * @param selector - CSS selector string.
 * @returns {HTMLElement} Narrowed HTMLElement.
 */
function getHostElement(
  root: { querySelector(selectors: string): Element | null },
  selector = 'app-input-text',
): HTMLElement {
  const el = root.querySelector(selector);
  expect(el instanceof HTMLElement).toBe(true);
  if (!(el instanceof HTMLElement)) {
    throw new Error(`Expected HTMLElement at selector "${selector}"`);
  }
  return el;
}

/**
 * Helper to query label element and assert its HTMLLabelElement type.
 * @param root - Container with querySelector method.
 * @param selector - CSS selector string.
 * @returns {HTMLLabelElement} Narrowed HTMLLabelElement.
 */
function getLabelElement(
  root: { querySelector(selectors: string): Element | null },
  selector = '#test-label',
): HTMLLabelElement {
  const el = root.querySelector(selector);
  expect(el instanceof HTMLLabelElement).toBe(true);
  if (!(el instanceof HTMLLabelElement)) {
    throw new Error(`Expected HTMLLabelElement at selector "${selector}"`);
  }
  return el;
}

@Component({
  imports: [AppInputTextComponent, ReactiveFormsModule],
  template: `
    <form [formGroup]="form">
      <label [htmlFor]="resolvedId()" id="test-label">Username Label</label>
      <app-input-text
        #inputComponent
        [inputId]="inputId()"
        formControlName="username"
        [type]="type()"
        [placeholder]="placeholder()"
        [autocomplete]="autocomplete()"
        [required]="required()"
        [readonly]="readonly()"
        [invalid]="invalid()"
        [showClear]="showClear()"
        [maxlength]="maxlength()"
        [minlength]="minlength()"
        [inputmode]="inputmode()"
        [aria-label]="ariaLabel()"
        [aria-labelledby]="ariaLabelledby()"
        [aria-describedby]="ariaDescribedby()"
        [aria-invalid]="ariaInvalid()"
        [aria-required]="ariaRequired()"
        (inputFocus)="onFocusEvent()"
        (inputBlur)="onBlurEvent()"
      />
    </form>
  `,
})
class TestHostComponent {
  readonly inputComponent = viewChild.required(AppInputTextComponent);

  readonly form = new FormGroup({
    username: new FormControl<string>(''),
  });

  readonly inputId = signal<string>('custom-username-id');
  readonly type = signal<InputTextType>('text');
  readonly placeholder = signal<string>('Enter username');
  readonly autocomplete = signal<string | null>('username');
  readonly required = signal<boolean>(false);
  readonly readonly = signal<boolean>(false);
  readonly invalid = signal<boolean>(false);
  readonly showClear = signal<boolean>(false);
  readonly maxlength = signal<number | null>(null);
  readonly minlength = signal<number | null>(null);
  readonly inputmode = signal<string | null>(null);

  readonly ariaLabel = signal<string | null>(null);
  readonly ariaLabelledby = signal<string | null>(null);
  readonly ariaDescribedby = signal<string | null>(null);
  readonly ariaInvalid = signal<boolean | string | null>(null);
  readonly ariaRequired = signal<boolean | string | null>(null);

  focusCount = 0;
  blurCount = 0;

  get resolvedId(): () => string {
    return () => this.inputId() || 'custom-username-id';
  }

  /**
   * Focus event listener.
   */
  onFocusEvent(): void {
    this.focusCount++;
  }

  /**
   * Blur event listener.
   */
  onBlurEvent(): void {
    this.blurCount++;
  }
}

@Component({
  imports: [AppInputTextComponent],
  template: ` <app-input-text #standaloneInput [disabled]="isDisabled()" /> `,
})
class StandaloneDisabledHostComponent {
  readonly isDisabled = signal<boolean>(false);
  readonly standaloneInput = viewChild.required(AppInputTextComponent);
}

@Component({
  imports: [AppInputTextComponent, ReactiveFormsModule],
  template: `
    <app-input-text #input1 [showClear]="true" />
    <app-input-text #input2 [showClear]="true" />
  `,
})
class DualInstanceHostComponent {
  readonly input1 = viewChild.required<AppInputTextComponent>('input1');
  readonly input2 = viewChild.required<AppInputTextComponent>('input2');
}

@Component({
  imports: [AppInputTextComponent, ReactiveFormsModule],
  template: ` <app-input-text [formControl]="blurControl" [showClear]="true" /> `,
})
class BlurUpdateHostComponent {
  readonly blurControl = new FormControl<string>('initial', {
    updateOn: 'blur',
  });
}

describe('AppInputTextComponent', () => {
  /**
   * Helper setting up TestBed with TranslateService.
   * @returns {Promise<ComponentFixture<TestHostComponent>>} Fixture for the test host.
   */
  async function createHostFixture(): Promise<ComponentFixture<TestHostComponent>> {
    await TestBed.configureTestingModule({
      imports: [TestHostComponent],
      providers: [
        provideTranslateService({
          missingTranslationHandler: {
            provide: MissingTranslationHandler,
            useClass: TestMissingTranslationHandler,
          },
        }),
      ],
    }).compileComponents();

    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('vi', {
      'Clear input': 'Xóa nội dung nhập',
    });
    translate.use('vi');

    const fixture = TestBed.createComponent(TestHostComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    return fixture;
  }

  it('should integrate with Reactive Forms CVA for model-to-view binding without reverse callback', async () => {
    const fixture = await createHostFixture();
    const host = fixture.componentInstance;
    const inputEl = getNativeInput(fixture.nativeElement);

    let valueChangesEmissions = 0;
    host.form.controls.username.valueChanges.subscribe(() => {
      valueChangesEmissions++;
    });

    // 1. Initial empty model
    expect(inputEl.value).toBe('');
    expect(valueChangesEmissions).toBe(0);

    // 2. Set model value -> view updates, emits exactly 1 valueChange from Forms
    host.form.controls.username.setValue('admin');
    fixture.detectChanges();
    await fixture.whenStable();

    expect(inputEl.value).toBe('admin');
    expect(valueChangesEmissions).toBe(1);

    // 3. Set model value with emitEvent: false -> view updates, 0 emission
    host.form.controls.username.setValue('silent-user', { emitEvent: false });
    fixture.detectChanges();
    await fixture.whenStable();

    expect(inputEl.value).toBe('silent-user');
    expect(valueChangesEmissions).toBe(1);

    // 4. Null value safely resets to empty string
    host.form.controls.username.setValue(null);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(inputEl.value).toBe('');
  });

  it('should integrate with Reactive Forms CVA for view-to-model binding emitting exactly one value change', async () => {
    const fixture = await createHostFixture();
    const host = fixture.componentInstance;
    const inputEl = getNativeInput(fixture.nativeElement);

    let emissions = 0;
    host.form.controls.username.valueChanges.subscribe(() => {
      emissions++;
    });

    inputEl.value = 'john_doe';
    inputEl.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    await fixture.whenStable();

    expect(host.form.controls.username.value).toBe('john_doe');
    expect(emissions).toBe(1);
    expect(host.form.controls.username.dirty).toBe(true);
  });

  it('should reset form control cleanly to empty string without leaving dirty or touched state', async () => {
    const fixture = await createHostFixture();
    const host = fixture.componentInstance;
    const inputEl = getNativeInput(fixture.nativeElement);

    host.form.controls.username.setValue('dirty_user');
    host.form.controls.username.markAsDirty();
    host.form.controls.username.markAsTouched();
    fixture.detectChanges();
    await fixture.whenStable();

    expect(host.form.controls.username.dirty).toBe(true);
    expect(host.form.controls.username.touched).toBe(true);

    host.form.controls.username.reset();
    fixture.detectChanges();
    await fixture.whenStable();

    expect(inputEl.value).toBe('');
    expect(host.form.controls.username.pristine).toBe(true);
    expect(host.form.controls.username.untouched).toBe(true);
  });

  it('should handle CVA disabled state and OR disabled logic properly', async () => {
    const fixture = await createHostFixture();
    const host = fixture.componentInstance;
    const inputEl = getNativeInput(fixture.nativeElement);

    // 1. CVA control disable
    host.form.controls.username.disable();
    fixture.detectChanges();
    await fixture.whenStable();

    expect(inputEl.disabled).toBe(true);

    // Try typing while disabled: should be ignored
    inputEl.value = 'should_not_mutate';
    inputEl.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    await fixture.whenStable();

    expect(host.form.controls.username.value).toBe('');

    // Re-enable via CVA
    host.form.controls.username.enable();
    fixture.detectChanges();
    await fixture.whenStable();

    expect(inputEl.disabled).toBe(false);

    // 2. Disabled via property binding on standalone component
    const standaloneFixture = TestBed.createComponent(StandaloneDisabledHostComponent);
    standaloneFixture.detectChanges();
    await standaloneFixture.whenStable();

    const standaloneInputEl = getNativeInput(standaloneFixture.nativeElement);
    expect(standaloneInputEl.disabled).toBe(false);

    standaloneFixture.componentInstance.isDisabled.set(true);
    standaloneFixture.detectChanges();
    await standaloneFixture.whenStable();

    expect(standaloneInputEl.disabled).toBe(true);

    // 3. Clear button must be hidden when disabled even if value is non-empty and showClear is true
    host.showClear.set(true);
    host.form.controls.username.setValue('has_text');
    host.form.controls.username.disable();
    fixture.detectChanges();
    await fixture.whenStable();

    expect(fixture.nativeElement.querySelector('button[type="button"]')).toBeNull();
  });

  it('should handle readonly state and prevent modification', async () => {
    const fixture = await createHostFixture();
    const host = fixture.componentInstance;
    const inputEl = getNativeInput(fixture.nativeElement);

    host.form.controls.username.setValue('readonly_val');
    host.readonly.set(true);
    host.showClear.set(true);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(inputEl.readOnly).toBe(true);

    // Clear button must be hidden when readonly
    const clearBtn = fixture.nativeElement.querySelector('button[type="button"]');
    expect(clearBtn).toBeNull();

    // Typing should not mutate value
    inputEl.value = 'modified';
    inputEl.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    await fixture.whenStable();

    expect(host.form.controls.username.value).toBe('readonly_val');
  });

  it('should preserve cleared value when updateOn is blur', async () => {
    await TestBed.configureTestingModule({
      imports: [BlurUpdateHostComponent],
      providers: [provideTranslateService()],
    }).compileComponents();

    const fixture = TestBed.createComponent(BlurUpdateHostComponent);
    fixture.detectChanges();
    await fixture.whenStable();

    const host = fixture.componentInstance;
    const inputEl = getNativeInput(fixture.nativeElement);

    expect(inputEl.value).toBe('initial');
    expect(host.blurControl.value).toBe('initial');

    const clearBtn = getButton(fixture.nativeElement);
    expect(clearBtn).not.toBeNull();

    clearBtn.click();
    fixture.detectChanges();
    await fixture.whenStable();

    expect(inputEl.value).toBe('');
    expect(host.blurControl.value).toBe('');
    expect(host.blurControl.dirty).toBe(true);
    expect(host.blurControl.touched).toBe(true);

    // Blur input
    inputEl.dispatchEvent(new FocusEvent('blur'));
    fixture.detectChanges();
    await fixture.whenStable();

    expect(host.blurControl.value).toBe('');
  });

  it('should generate unique and stable fallback IDs across instances', async () => {
    await TestBed.configureTestingModule({
      imports: [DualInstanceHostComponent],
      providers: [provideTranslateService()],
    }).compileComponents();

    const fixture = TestBed.createComponent(DualInstanceHostComponent);
    fixture.detectChanges();
    await fixture.whenStable();

    const inputNodes = fixture.nativeElement.querySelectorAll('input');
    const inputs: HTMLInputElement[] = [];
    for (const node of inputNodes) {
      if (node instanceof HTMLInputElement) {
        inputs.push(node);
      }
    }
    expect(inputs.length).toBe(2);

    const firstInput = inputs[0];
    const secondInput = inputs[1];
    expect(firstInput).toBeDefined();
    expect(secondInput).toBeDefined();

    if (!firstInput || !secondInput) {
      return;
    }

    const id1 = firstInput.id;
    const id2 = secondInput.id;

    expect(id1).toBeTruthy();
    expect(id2).toBeTruthy();
    expect(id1).not.toBe(id2);
    expect(id1.startsWith('app-input-text-')).toBe(true);
    expect(id2.startsWith('app-input-text-')).toBe(true);

    // Rerender host
    fixture.detectChanges();
    await fixture.whenStable();

    expect(firstInput.id).toBe(id1);
    expect(secondInput.id).toBe(id2);
  });

  it('should forward inputId and native attributes strictly to native input, keeping host free of ID', async () => {
    const fixture = await createHostFixture();
    const host = fixture.componentInstance;
    const hostEl = getHostElement(fixture.nativeElement);
    const inputEl = getNativeInput(fixture.nativeElement);

    host.inputId.set('test-user-id');
    host.type.set('email');
    host.placeholder.set('Enter email address');
    host.autocomplete.set('email');
    host.required.set(true);
    host.maxlength.set(40);
    host.minlength.set(5);
    host.inputmode.set('email');
    fixture.detectChanges();
    await fixture.whenStable();

    // Host element MUST NOT have an id attribute
    expect(hostEl.getAttribute('id')).toBeNull();

    // Native input has exact id
    expect(inputEl.id).toBe('test-user-id');
    expect(inputEl.type).toBe('email');
    expect(inputEl.placeholder).toBe('Enter email address');
    expect(inputEl.autocomplete).toBe('email');
    expect(inputEl.required).toBe(true);
    expect(inputEl.getAttribute('maxlength')).toBe('40');
    expect(inputEl.getAttribute('minlength')).toBe('5');
    expect(inputEl.getAttribute('inputmode')).toBe('email');
  });

  it('should associate with external label via htmlFor and label.control', async () => {
    const fixture = await createHostFixture();
    const labelEl = getLabelElement(fixture.nativeElement);
    const inputEl = getNativeInput(fixture.nativeElement);

    expect(labelEl).not.toBeNull();
    expect(inputEl).not.toBeNull();
    expect(labelEl.htmlFor).toBe(inputEl.id);
    expect(labelEl.control).toBe(inputEl);
  });

  it('should forward ARIA attributes and handle multi-to-single-to-null describedby transitions', async () => {
    const fixture = await createHostFixture();
    const host = fixture.componentInstance;
    const inputEl = getNativeInput(fixture.nativeElement);

    // 1. Initial null describedBy
    expect(inputEl.getAttribute('aria-describedby')).toBeNull();

    // 2. Multiple error IDs
    host.ariaDescribedby.set('username-required-error username-server-error');
    host.ariaLabel.set('Username Field');
    host.ariaLabelledby.set('custom-label');
    fixture.detectChanges();
    await fixture.whenStable();

    expect(inputEl.getAttribute('aria-describedby')).toBe(
      'username-required-error username-server-error',
    );
    expect(inputEl.getAttribute('aria-label')).toBe('Username Field');
    expect(inputEl.getAttribute('aria-labelledby')).toBe('custom-label');

    // 3. Transition to single error ID
    host.ariaDescribedby.set('username-required-error');
    fixture.detectChanges();
    await fixture.whenStable();

    expect(inputEl.getAttribute('aria-describedby')).toBe('username-required-error');

    // 4. Transition to null
    host.ariaDescribedby.set(null);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(inputEl.getAttribute('aria-describedby')).toBeNull();

    // 5. Automatic aria-invalid from invalid input
    host.invalid.set(true);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(inputEl.getAttribute('aria-invalid')).toBe('true');

    // 6. Explicit aria-invalid overrides
    host.ariaInvalid.set('grammar');
    fixture.detectChanges();
    await fixture.whenStable();

    expect(inputEl.getAttribute('aria-invalid')).toBe('grammar');

    // 7. Automatic aria-required from required input
    host.required.set(true);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(inputEl.getAttribute('aria-required')).toBe('true');

    // 8. Explicit aria-required overrides
    host.ariaRequired.set(false);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(inputEl.getAttribute('aria-required')).toBe('false');
  });

  it('should handle clear button visibility, accessibility, keyboard, and focus retention', async () => {
    const fixture = await createHostFixture();
    const host = fixture.componentInstance;
    const inputEl = getNativeInput(fixture.nativeElement);

    // By default showClear is false -> no clear button
    host.form.controls.username.setValue('active_user');
    fixture.detectChanges();
    await fixture.whenStable();

    expect(fixture.nativeElement.querySelector('button[type="button"]')).toBeNull();

    // Enable showClear
    host.showClear.set(true);
    fixture.detectChanges();
    await fixture.whenStable();

    const clearBtn = getButton(fixture.nativeElement);
    expect(clearBtn).not.toBeNull();
    expect(clearBtn.getAttribute('type')).toBe('button');
    expect(clearBtn.getAttribute('aria-label')).toBe('Xóa nội dung nhập');
    expect(clearBtn.classList.contains('min-w-[24px]')).toBe(true);
    expect(clearBtn.classList.contains('min-h-[24px]')).toBe(true);
    expect(clearBtn.classList.contains('focus-visible:outline-solid')).toBe(true);

    const icon = clearBtn.querySelector('i');
    expect(icon?.getAttribute('aria-hidden')).toBe('true');
    expect(icon?.classList.contains('pi-times')).toBe(true);
    expect(icon?.classList.contains('text-base')).toBe(true);
    expect(icon?.classList.contains('leading-none')).toBe(true);

    // High-contrast text colors ensuring >= 3:1 contrast in light and dark modes
    expect(clearBtn.classList.contains('text-surface-600')).toBe(true);
    expect(clearBtn.classList.contains('dark:text-surface-400')).toBe(true);

    // Padding on input
    expect(inputEl.classList.contains('pr-9')).toBe(true);

    // Clear action
    clearBtn.focus();
    clearBtn.click();
    fixture.detectChanges();
    await fixture.whenStable();

    expect(inputEl.value).toBe('');
    expect(host.form.controls.username.value).toBe('');
    expect(host.form.controls.username.dirty).toBe(true);
    expect(host.form.controls.username.touched).toBe(true);
    expect(document.activeElement).toBe(inputEl);

    // Once cleared, clear button disappears
    expect(fixture.nativeElement.querySelector('button[type="button"]')).toBeNull();
  });

  it('should emit focus and blur outputs and support imperative focus() method', async () => {
    const fixture = await createHostFixture();
    const host = fixture.componentInstance;
    const inputEl = getNativeInput(fixture.nativeElement);

    expect(host.focusCount).toBe(0);
    expect(host.blurCount).toBe(0);

    // Imperative focus() focuses native input and emits focus event
    host.inputComponent().focus();
    expect(document.activeElement).toBe(inputEl);
    expect(host.focusCount).toBe(1);

    inputEl.dispatchEvent(new FocusEvent('blur'));
    fixture.detectChanges();
    await fixture.whenStable();

    expect(host.blurCount).toBe(1);
    expect(host.form.controls.username.touched).toBe(true);
  });

  it('should not override focus border with invalid color, preserving primary focus border in all states', async () => {
    const fixture = await createHostFixture();
    const host = fixture.componentInstance;
    const inputEl = getNativeInput(fixture.nativeElement);

    // 1. Valid state: no forced invalid focus border
    expect(
      inputEl.classList.contains('focus:border-[var(--p-form-field-invalid-border-color)]'),
    ).toBe(false);

    // 2. Invalid state: still no forced invalid focus border, preserving primary green focus border
    host.invalid.set(true);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(
      inputEl.classList.contains('focus:border-[var(--p-form-field-invalid-border-color)]'),
    ).toBe(false);
  });

  it('should synchronize native input DOM value in writeValue when model normalization returns to prior value (R1 regression)', async () => {
    const fixture = await createHostFixture();
    const host = fixture.componentInstance;
    const inputEl = getNativeInput(fixture.nativeElement);

    // Initial value is 'user'
    host.form.controls.username.setValue('user');
    fixture.detectChanges();
    await fixture.whenStable();
    expect(inputEl.value).toBe('user');

    // Simulate user typing whitespace at the end
    inputEl.value = 'user ';
    // A form subscriber or external service trims/normalizes the value back to 'user'
    host.form.controls.username.setValue('user', { emitEvent: false });
    fixture.detectChanges();
    await fixture.whenStable();

    // Native DOM input value must be synchronized back to normalized 'user'
    expect(inputEl.value).toBe('user');
  });

  it('should buffer intermediate input events during IME composition and commit on compositionend without double emission (R2 regression)', async () => {
    const fixture = await createHostFixture();
    const host = fixture.componentInstance;
    const inputEl = getNativeInput(fixture.nativeElement);

    const emittedValues: (string | null)[] = [];
    host.form.controls.username.valueChanges.subscribe((val) => {
      emittedValues.push(val);
    });

    // 1. IME composition start
    inputEl.dispatchEvent(new CompositionEvent('compositionstart'));
    fixture.detectChanges();

    // 2. Intermediate input events during composition
    inputEl.value = 'a';
    inputEl.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    inputEl.value = 'as';
    inputEl.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    // Intermediate inputs must be buffered: no valueChanges emitted yet
    expect(emittedValues).toEqual([]);
    expect(host.form.controls.username.value).toBe('');

    // 3. IME composition end with final committed character 'á'
    inputEl.value = 'á';
    inputEl.dispatchEvent(new CompositionEvent('compositionend'));
    fixture.detectChanges();
    await fixture.whenStable();

    // Final value committed cleanly on compositionend with exactly 1 emission
    expect(emittedValues).toEqual(['á']);
    expect(host.form.controls.username.value).toBe('á');
  });

  it('should ignore writeValue calls with unsupported types without mutating DOM, signal, model, clear button, or triggering callbacks (R2-CVA regression)', async () => {
    const fixture = await createHostFixture();
    const host = fixture.componentInstance;
    const inputComponent = host.inputComponent();
    const inputEl = getNativeInput(fixture.nativeElement);

    host.showClear.set(true);
    host.form.controls.username.setValue('keep');
    fixture.detectChanges();
    await fixture.whenStable();

    expect(inputEl.value).toBe('keep');
    expect(host.form.controls.username.value).toBe('keep');
    expect(getButton(fixture.nativeElement)).not.toBeNull();

    let valueChangesEmissions = 0;
    host.form.controls.username.valueChanges.subscribe(() => {
      valueChangesEmissions++;
    });

    // 1. Pass number 42: must be ignored completely
    inputComponent.writeValue(42);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(inputEl.value).toBe('keep');
    expect(host.form.controls.username.value).toBe('keep');
    expect(getButton(fixture.nativeElement)).not.toBeNull();
    expect(valueChangesEmissions).toBe(0);
    expect(host.form.controls.username.dirty).toBe(false);
    expect(host.form.controls.username.touched).toBe(false);

    // 2. Pass boolean true: must be ignored completely
    inputComponent.writeValue(true);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(inputEl.value).toBe('keep');
    expect(host.form.controls.username.value).toBe('keep');
    expect(getButton(fixture.nativeElement)).not.toBeNull();
    expect(valueChangesEmissions).toBe(0);

    // 3. Pass object {}: must be ignored completely
    inputComponent.writeValue({});
    fixture.detectChanges();
    await fixture.whenStable();

    expect(inputEl.value).toBe('keep');
    expect(host.form.controls.username.value).toBe('keep');
    expect(getButton(fixture.nativeElement)).not.toBeNull();
    expect(valueChangesEmissions).toBe(0);
  });

  it('should maintain DOM and model sync with exactly one emission when form subscriber normalizes value synchronously', async () => {
    const fixture = await createHostFixture();
    const host = fixture.componentInstance;
    const inputEl = getNativeInput(fixture.nativeElement);
    const control = host.form.controls.username;

    const emittedValues: (string | null)[] = [];
    control.valueChanges.subscribe((val) => {
      emittedValues.push(val);
      if (typeof val === 'string') {
        const trimmed = val.trim();
        if (trimmed !== val) {
          control.setValue(trimmed, { emitEvent: false });
        }
      }
    });

    // User types 'abc   ' into the native input
    inputEl.value = 'abc   ';
    inputEl.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    await fixture.whenStable();

    // Both model and native DOM input are synchronized to 'abc'
    expect(control.value).toBe('abc');
    expect(inputEl.value).toBe('abc');
    // Exactly one emission occurred from the input dispatch (subscriber used emitEvent: false)
    expect(emittedValues).toEqual(['abc   ']);
  });

  it('should stream input events immediately and avoid duplicate emission on compositionend when COMPOSITION_BUFFER_MODE is false', async () => {
    await TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [TestHostComponent],
      providers: [
        provideTranslateService({
          missingTranslationHandler: {
            provide: MissingTranslationHandler,
            useClass: TestMissingTranslationHandler,
          },
        }),
        { provide: COMPOSITION_BUFFER_MODE, useValue: false },
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(TestHostComponent);
    fixture.detectChanges();
    await fixture.whenStable();

    const host = fixture.componentInstance;
    const inputEl = getNativeInput(fixture.nativeElement);

    const emittedValues: (string | null)[] = [];
    host.form.controls.username.valueChanges.subscribe((val) => {
      emittedValues.push(val);
    });

    // 1. IME composition start
    inputEl.dispatchEvent(new CompositionEvent('compositionstart'));
    fixture.detectChanges();

    // 2. Intermediate input events stream immediately because compositionMode is false
    inputEl.value = 'a';
    inputEl.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    inputEl.value = 'as';
    inputEl.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    expect(emittedValues).toEqual(['a', 'as']);
    expect(host.form.controls.username.value).toBe('as');

    // 3. IME composition end: should NOT emit duplicate because compositionMode is false
    inputEl.dispatchEvent(new CompositionEvent('compositionend'));
    fixture.detectChanges();
    await fixture.whenStable();

    expect(emittedValues).toEqual(['a', 'as']);
    expect(host.form.controls.username.value).toBe('as');
  });
});
