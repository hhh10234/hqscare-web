import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  MissingTranslationHandler,
  MissingTranslationHandlerParams,
  provideTranslateService,
  TranslatePipe,
  TranslateService,
} from '@ngx-translate/core';
import { describe, expect, it } from 'vitest';
import { AppFormLabelComponent } from './app-form-label';

/**
 * Fallback translation handler for testing i18n label projections.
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

@Component({
  imports: [AppFormLabelComponent],
  template: `
    <app-form-label id="default-label" [for]="targetFor()">
      {{ labelText() }}
    </app-form-label>
    <app-form-label id="bound-label" [for]="targetFor()" [required]="isRequired()">
      {{ labelText() }}
    </app-form-label>
    <input id="test-input-id" type="text" />
  `,
})
class BasicTestHostComponent {
  readonly targetFor = signal<string>('test-input-id');
  readonly isRequired = signal<boolean>(false);
  readonly labelText = signal<string>('Username');
}

@Component({
  imports: [AppFormLabelComponent],
  template: `
    <app-form-label id="label-attr-bare" for="input-1" required>Field 1</app-form-label>
    <app-form-label id="label-attr-empty" for="input-2" required="">Field 2</app-form-label>
    <app-form-label id="label-attr-true" for="input-3" required="true">Field 3</app-form-label>
    <app-form-label id="label-attr-xyz" for="input-4" required="xyz">Field 4</app-form-label>
    <app-form-label id="label-attr-false" for="input-5" required="false">Field 5</app-form-label>
    <app-form-label id="label-bind-false" for="input-6" [required]="false">Field 6</app-form-label>
  `,
})
class AttributeCoercionTestHostComponent {}

@Component({
  imports: [AppFormLabelComponent, TranslatePipe],
  template: `
    <app-form-label for="i18n-input" required>
      {{ 'Username' | translate }}
    </app-form-label>
    <input id="i18n-input" type="text" />
  `,
})
class I18nTestHostComponent {}

describe('AppFormLabelComponent', () => {
  it('should render default state with native label, projected text and no asterisk', async () => {
    await TestBed.configureTestingModule({
      imports: [BasicTestHostComponent],
    }).compileComponents();

    const fixture = TestBed.createComponent(BasicTestHostComponent);
    fixture.detectChanges();
    await fixture.whenStable();

    const compiled = fixture.nativeElement;
    const defaultLabelHost = compiled.querySelector('#default-label');
    const label = defaultLabelHost?.querySelector('label');
    expect(label).not.toBeNull();
    expect(label?.getAttribute('for')).toBe('test-input-id');
    expect(label?.textContent?.trim()).toBe('Username');

    // Default required is false: no asterisk marker
    const asterisk = defaultLabelHost?.querySelector('span[aria-hidden="true"]');
    expect(asterisk).toBeNull();

    // Host has inline-block display styling class
    expect(defaultLabelHost?.classList.contains('inline-block')).toBe(true);
  });

  it('should render asterisk with semantic danger token and aria-hidden when required is true', async () => {
    await TestBed.configureTestingModule({
      imports: [BasicTestHostComponent],
    }).compileComponents();

    const fixture = TestBed.createComponent(BasicTestHostComponent);
    fixture.componentInstance.isRequired.set(true);
    fixture.detectChanges();
    await fixture.whenStable();

    const compiled = fixture.nativeElement;
    const boundLabelHost = compiled.querySelector('#bound-label');
    const asterisk = boundLabelHost?.querySelector('span[aria-hidden="true"]');
    expect(asterisk).not.toBeNull();
    expect(asterisk?.textContent?.trim()).toBe('*');
    expect(asterisk?.getAttribute('aria-hidden')).toBe('true');
    expect(asterisk?.classList.contains('text-[var(--app-danger-text)]')).toBe(true);
    expect(asterisk?.classList.contains('forced-colors:text-[CanvasText]')).toBe(true);
    expect(asterisk?.classList.contains('select-none')).toBe(true);
    expect(asterisk?.classList.contains('ml-1')).toBe(true);
  });

  it('should dynamically toggle asterisk visibility when required signal changes', async () => {
    await TestBed.configureTestingModule({
      imports: [BasicTestHostComponent],
    }).compileComponents();

    const fixture = TestBed.createComponent(BasicTestHostComponent);
    fixture.detectChanges();
    await fixture.whenStable();

    const compiled = fixture.nativeElement;
    const boundLabelHost = compiled.querySelector('#bound-label');
    expect(boundLabelHost?.querySelector('span[aria-hidden="true"]')).toBeNull();

    // Toggle required to true
    fixture.componentInstance.isRequired.set(true);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(boundLabelHost?.querySelector('span[aria-hidden="true"]')).not.toBeNull();

    // Toggle required back to false
    fixture.componentInstance.isRequired.set(false);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(boundLabelHost?.querySelector('span[aria-hidden="true"]')).toBeNull();
  });

  it('should support boolean attribute syntax and string coercion per Angular convention', async () => {
    await TestBed.configureTestingModule({
      imports: [AttributeCoercionTestHostComponent],
    }).compileComponents();

    const fixture = TestBed.createComponent(AttributeCoercionTestHostComponent);
    fixture.detectChanges();
    await fixture.whenStable();

    const compiled = fixture.nativeElement;

    // 1. Bare boolean attribute: required -> true
    const bareLabel = compiled.querySelector('#label-attr-bare');
    expect(bareLabel?.querySelector('span[aria-hidden="true"]')).not.toBeNull();

    // 2. Empty string attribute: required="" -> true
    const emptyLabel = compiled.querySelector('#label-attr-empty');
    expect(emptyLabel?.querySelector('span[aria-hidden="true"]')).not.toBeNull();

    // 3. String "true": required="true" -> true
    const trueLabel = compiled.querySelector('#label-attr-true');
    expect(trueLabel?.querySelector('span[aria-hidden="true"]')).not.toBeNull();

    // 4. Arbitrary non-false string: required="xyz" -> true
    const xyzLabel = compiled.querySelector('#label-attr-xyz');
    expect(xyzLabel?.querySelector('span[aria-hidden="true"]')).not.toBeNull();

    // 5. Explicit string "false": required="false" -> false
    const falseLabel = compiled.querySelector('#label-attr-false');
    expect(falseLabel?.querySelector('span[aria-hidden="true"]')).toBeNull();

    // 6. Bound boolean false: [required]="false" -> false
    const bindFalseLabel = compiled.querySelector('#label-bind-false');
    expect(bindFalseLabel?.querySelector('span[aria-hidden="true"]')).toBeNull();
  });

  it('should project i18n translated content through ng-content', async () => {
    await TestBed.configureTestingModule({
      imports: [I18nTestHostComponent],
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
    translate.setTranslation('en', { Username: 'Username Translated' });
    translate.use('en');

    const fixture = TestBed.createComponent(I18nTestHostComponent);
    fixture.detectChanges();
    await fixture.whenStable();

    const compiled = fixture.nativeElement;
    const label = compiled.querySelector('label');
    expect(label?.textContent).toContain('Username Translated');
    expect(label?.querySelector('span[aria-hidden="true"]')?.textContent?.trim()).toBe('*');
  });

  it('should omit for attribute on native label when for input is empty or null', async () => {
    await TestBed.configureTestingModule({
      imports: [BasicTestHostComponent],
    }).compileComponents();

    const fixture = TestBed.createComponent(BasicTestHostComponent);
    fixture.componentInstance.targetFor.set('');
    fixture.detectChanges();
    await fixture.whenStable();

    const compiled = fixture.nativeElement;
    const label = compiled.querySelector('#default-label label');
    expect(label?.getAttribute('for')).toBeNull();
  });

  it('should associate with associated native input element via htmlFor and label.control', async () => {
    await TestBed.configureTestingModule({
      imports: [BasicTestHostComponent],
    }).compileComponents();

    const fixture = TestBed.createComponent(BasicTestHostComponent);
    fixture.detectChanges();
    await fixture.whenStable();

    const compiled = fixture.nativeElement;
    const labelElement = compiled.querySelector('#default-label label');
    const inputElement = compiled.querySelector('#test-input-id');

    expect(labelElement).not.toBeNull();
    expect(inputElement).not.toBeNull();
    expect(labelElement instanceof HTMLLabelElement).toBe(true);
    expect(inputElement instanceof HTMLInputElement).toBe(true);

    if (labelElement instanceof HTMLLabelElement && inputElement instanceof HTMLInputElement) {
      expect(labelElement.htmlFor).toBe('test-input-id');
      expect(labelElement.control).toBe(inputElement);
      if (inputElement.labels) {
        expect(Array.from(inputElement.labels)).toContain(labelElement);
      }
    }
  });
});
