import { describe, expect, it } from 'vitest';
import { AppPreset } from './constants/app-preset.constants';

interface FsModule {
  readFileSync: (path: string, encoding: string) => string;
}

interface PathModule {
  resolve: (...paths: string[]) => string;
}

interface NodeRequire {
  (id: 'fs'): FsModule;
  (id: 'path'): PathModule;
}

declare const require: NodeRequire;
declare const process: { cwd: () => string };

const fs = require('fs');
const path = require('path');

/**
 * Type guard to check if an unknown value is a record object.

 *
 * @param value The value to inspect.
 * @returns True if value is a non-null, non-array object.
 */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Safely extracts a record object from an unknown value after runtime verification.
 *
 * @param value The value to inspect.
 * @returns The verified record object, or an empty record.
 */
function toRecord(value: unknown): Record<string, unknown> {
  if (isRecord(value)) {
    return value;
  }
  return {};
}

describe('AppPreset (Design Tokens)', () => {
  const preset = toRecord(AppPreset);
  const semantic = toRecord(preset['semantic']);
  const colorScheme = toRecord(semantic['colorScheme']);
  const light = toRecord(colorScheme['light']);
  const dark = toRecord(colorScheme['dark']);
  const components = toRecord(preset['components']);

  it('should define explicit object scale for primary palette', () => {
    const primary = toRecord(semantic['primary']);
    expect(primary['50']).toBe('{green.50}');
    expect(primary['100']).toBe('{green.100}');
    expect(primary['200']).toBe('{green.200}');
    expect(primary['300']).toBe('{green.300}');
    expect(primary['400']).toBe('{green.400}');
    expect(primary['500']).toBe('{green.500}');
    expect(primary['600']).toBe('{green.600}');
    expect(primary['700']).toBe('{green.700}');
    expect(primary['800']).toBe('{green.800}');
    expect(primary['900']).toBe('{green.900}');
    expect(primary['950']).toBe('{green.950}');
  });

  it('should define explicit object scale for surface palette with white 0', () => {
    const lightSurface = toRecord(light['surface']);
    expect(lightSurface['0']).toBe('#ffffff');
    expect(lightSurface['50']).toBe('{slate.50}');
    expect(lightSurface['100']).toBe('{slate.100}');
    expect(lightSurface['950']).toBe('{slate.950}');

    const darkSurface = toRecord(dark['surface']);
    expect(darkSurface['0']).toBe('#ffffff');
    expect(darkSurface['50']).toBe('{slate.50}');
    expect(darkSurface['950']).toBe('{slate.950}');
  });

  it('should configure 2px solid global focus ring and border-hugging box-shadow for form fields', () => {
    const focusRing = toRecord(semantic['focusRing']);
    expect(focusRing['width']).toBe('2px');
    expect(focusRing['style']).toBe('solid');
    expect(focusRing['color']).toBe('{primary.color}');
    expect(focusRing['offset']).toBe('2px');

    const formField = toRecord(semantic['formField']);
    const formFieldFocusRing = toRecord(formField['focusRing']);
    expect(formFieldFocusRing['width']).toBe('0');
    expect(formFieldFocusRing['style']).toBe('none');
    expect(formFieldFocusRing['color']).toBe('transparent');
    expect(formFieldFocusRing['offset']).toBe('0');
    expect(formFieldFocusRing['shadow']).toBe(
      '0 0 0 3px color-mix(in srgb, {primary.color}, transparent 75%)',
    );
    expect(typeof formFieldFocusRing['shadow']).toBe('string');
    expect(formFieldFocusRing['shadow']).toContain('3px');
    expect(formFieldFocusRing['shadow']).toContain('transparent 75%');
  });

  it('should configure WCAG AA compliant semantic colors for light mode', () => {
    const lightPrimary = toRecord(light['primary']);
    expect(lightPrimary['color']).toBe('{primary.800}');
    expect(lightPrimary['contrastColor']).toBe('#ffffff');
    expect(lightPrimary['hoverColor']).toBe('{primary.900}');
    expect(lightPrimary['activeColor']).toBe('{primary.950}');

    const lightText = toRecord(light['text']);
    expect(lightText['color']).toBe('{surface.800}');
    expect(lightText['mutedColor']).toBe('{surface.600}');

    const lightFormField = toRecord(light['formField']);
    expect(lightFormField['borderColor']).toBe('{surface.500}');
    expect(lightFormField['hoverBorderColor']).toBe('{surface.600}');
    expect(lightFormField['focusBorderColor']).toBe('{primary.color}');
    expect(lightFormField['invalidBorderColor']).toBe('{red.600}');
    expect(lightFormField['disabledBackground']).toBe('{surface.200}');
    expect(lightFormField['disabledColor']).toBe('{surface.500}');
  });

  it('should configure WCAG AA compliant semantic colors for dark mode', () => {
    const darkPrimary = toRecord(dark['primary']);
    expect(darkPrimary['color']).toBe('{primary.400}');
    expect(darkPrimary['contrastColor']).toBe('{slate.950}');
    expect(darkPrimary['hoverColor']).toBe('{primary.300}');
    expect(darkPrimary['activeColor']).toBe('{primary.200}');

    const darkText = toRecord(dark['text']);
    expect(darkText['color']).toBe('{surface.100}');
    expect(darkText['mutedColor']).toBe('{surface.400}');

    const darkFormField = toRecord(dark['formField']);
    expect(darkFormField['borderColor']).toBe('{surface.400}');
    expect(darkFormField['hoverBorderColor']).toBe('{surface.300}');
    expect(darkFormField['focusBorderColor']).toBe('{primary.color}');
    expect(darkFormField['invalidBorderColor']).toBe('{red.400}');
    expect(darkFormField['disabledBackground']).toBe('{surface.800}');
    expect(darkFormField['disabledColor']).toBe('{surface.400}');
  });

  it('should configure component tokens for Dialog, Card, Button, and DataTable', () => {
    const dialog = toRecord(components['dialog']);
    const dialogRoot = toRecord(dialog['root']);
    expect(dialogRoot['borderRadius']).toBe('12px');

    const card = toRecord(components['card']);
    const cardRoot = toRecord(card['root']);
    expect(cardRoot['borderRadius']).toBe('8px');
    expect(cardRoot['shadow']).toBe('none');

    const button = toRecord(components['button']);
    const buttonRoot = toRecord(button['root']);
    expect(buttonRoot['borderRadius']).toBe('6px');

    const datatable = toRecord(components['datatable']);
    const datatableColorScheme = toRecord(datatable['colorScheme']);
    const datatableLight = toRecord(datatableColorScheme['light']);
    const datatableLightHeaderCell = toRecord(datatableLight['headerCell']);
    expect(datatableLightHeaderCell['background']).toBe('{surface.100}');

    const datatableDark = toRecord(datatableColorScheme['dark']);
    const datatableDarkHeaderCell = toRecord(datatableDark['headerCell']);
    expect(datatableDarkHeaderCell['background']).toBe('{surface.800}');
  });

  it('should configure button danger filled tokens with full state overrides in dark mode', () => {
    const button = toRecord(components['button']);
    const buttonColorScheme = toRecord(button['colorScheme']);
    const buttonLight = toRecord(buttonColorScheme['light']);
    const buttonLightRoot = toRecord(buttonLight['root']);
    const lightDanger = toRecord(buttonLightRoot['danger']);
    expect(lightDanger['background']).toBe('{red.700}');
    expect(lightDanger['hoverBackground']).toBe('{red.800}');
    expect(lightDanger['activeBackground']).toBe('{red.900}');
    expect(lightDanger['color']).toBe('#ffffff');

    const buttonDark = toRecord(buttonColorScheme['dark']);
    const buttonDarkRoot = toRecord(buttonDark['root']);
    const darkDanger = toRecord(buttonDarkRoot['danger']);
    expect(darkDanger['background']).toBe('{red.600}');
    expect(darkDanger['hoverBackground']).toBe('{red.700}');
    expect(darkDanger['activeBackground']).toBe('{red.800}');
    expect(darkDanger['borderColor']).toBe('{red.600}');
    expect(darkDanger['hoverBorderColor']).toBe('{red.700}');
    expect(darkDanger['activeBorderColor']).toBe('{red.800}');
    expect(darkDanger['color']).toBe('#ffffff');
    expect(darkDanger['hoverColor']).toBe('#ffffff');
    expect(darkDanger['activeColor']).toBe('#ffffff');
  });

  it('should configure message and tag status tokens for alert/badge presentation', () => {
    const message = toRecord(components['message']);
    const messageColorScheme = toRecord(message['colorScheme']);
    const lightMsg = toRecord(messageColorScheme['light']);
    const lightMsgSuccess = toRecord(lightMsg['success']);
    expect(lightMsgSuccess['color']).toBe('{green.800}');
    const lightMsgWarn = toRecord(lightMsg['warn']);
    expect(lightMsgWarn['color']).toBe('{amber.900}');
    const lightMsgError = toRecord(lightMsg['error']);
    expect(lightMsgError['color']).toBe('{red.800}');
    const lightMsgInfo = toRecord(lightMsg['info']);
    expect(lightMsgInfo['color']).toBe('{blue.800}');

    const darkMsg = toRecord(messageColorScheme['dark']);
    const darkMsgSuccess = toRecord(darkMsg['success']);
    expect(darkMsgSuccess['color']).toBe('{green.400}');
    const darkMsgWarn = toRecord(darkMsg['warn']);
    expect(darkMsgWarn['color']).toBe('{amber.400}');
    const darkMsgError = toRecord(darkMsg['error']);
    expect(darkMsgError['color']).toBe('{red.400}');
    const darkMsgInfo = toRecord(darkMsg['info']);
    expect(darkMsgInfo['color']).toBe('{blue.400}');

    const tag = toRecord(components['tag']);
    const tagColorScheme = toRecord(tag['colorScheme']);
    const lightTag = toRecord(tagColorScheme['light']);
    const lightTagSuccess = toRecord(lightTag['success']);
    expect(lightTagSuccess['color']).toBe('{green.800}');
    const lightTagDanger = toRecord(lightTag['danger']);
    expect(lightTagDanger['color']).toBe('{red.800}');

    const darkTag = toRecord(tagColorScheme['dark']);
    const darkTagSuccess = toRecord(darkTag['success']);
    expect(darkTagSuccess['color']).toBe('{green.400}');
    const darkTagDanger = toRecord(darkTag['danger']);
    expect(darkTagDanger['color']).toBe('{red.400}');
  });

  it('should include unlayered forced-colors fallback and no invalid-focus red border override in styles.scss', () => {
    const stylesPath = path.resolve(process.cwd(), 'src/styles.scss');
    const content = fs.readFileSync(stylesPath, 'utf-8');

    // Forced-colors fallback
    expect(content).toContain('@media (forced-colors: active)');
    expect(content).toContain('.p-inputtext:enabled:focus');
    expect(content).toContain('.p-textarea:enabled:focus');
    expect(content).toContain('.p-select:not(.p-disabled).p-focus');
    expect(content).toContain('outline: 2px solid Highlight;');
    expect(content).toContain('outline-offset: 1px;');

    // Regression: invalid focus border color override must not be present
    expect(content).not.toContain('.p-inputtext.p-invalid:enabled:focus');
    expect(content).not.toContain('.p-textarea.p-invalid:enabled:focus');
    expect(content).not.toContain('.p-select.p-invalid:not(.p-disabled).p-focus');
    expect(content).not.toContain('var(--p-form-field-invalid-border-color)');
  });
});
