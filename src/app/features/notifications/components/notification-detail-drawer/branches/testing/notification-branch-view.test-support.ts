import { Type } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  MissingTranslationHandler,
  MissingTranslationHandlerParams,
  provideTranslateService,
  TranslateService,
} from '@ngx-translate/core';
import { expect } from 'vitest';

export interface FsModule {
  readFileSync: (path: string, encoding: string) => string;
}

export interface PathModule {
  resolve: (...paths: string[]) => string;
}

export interface NodeRequire {
  (id: 'fs'): FsModule;
  (id: 'path'): PathModule;
}

declare const require: NodeRequire;
declare const process: { cwd: () => string };

const fs = require('fs');
const path = require('path');

/**
 * Parses a JSON translation catalog from a repository-relative path into key-value pairs.
 *
 * @param relPath - Relative file path to the JSON catalog.
 * @returns Flattened key-value translation map.
 */
export function parseI18nCatalog(relPath: string): Record<string, string> {
  const fullPath = path.resolve(process.cwd(), relPath);
  const content = fs.readFileSync(fullPath, 'utf8');
  const parsed: unknown = JSON.parse(content);
  const result: Record<string, string> = {};
  if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) {
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === 'string') {
        result[k] = v;
      }
    }
  }
  return result;
}

export const viCatalog = parseI18nCatalog('public/i18n/vi.json');
export const enCatalog = parseI18nCatalog('public/i18n/en.json');

/**
 * Handles missing translation keys with parameter interpolation for branch view unit tests.
 */
export class BranchTestMissingTranslationHandler implements MissingTranslationHandler {
  /**
   * Handles missing translation keys by interpolating parameters or returning the key verbatim.
   *
   * @param params - Missing translation context parameters.
   * @returns {string} The interpolated or verbatim translation string.
   */
  handle(params: MissingTranslationHandlerParams): string {
    let result = params.key;
    if (params.interpolateParams) {
      for (const [k, v] of Object.entries(params.interpolateParams)) {
        result = result.replace(new RegExp(`{{\\s*${k}\\s*}}`, 'g'), String(v));
      }
    }
    return result;
  }
}

/**
 * Configures the TestBed environment with real translation providers and catalog registrations.
 *
 * @param componentType - The standalone branch view component class under test.
 * @returns {Promise<void>} Resolves when module compilation completes.
 */
export async function setupBranchTestModule(componentType: Type<unknown>): Promise<void> {
  await TestBed.configureTestingModule({
    imports: [componentType],
    providers: [
      provideTranslateService({
        missingTranslationHandler: {
          provide: MissingTranslationHandler,
          useClass: BranchTestMissingTranslationHandler,
        },
      }),
    ],
  }).compileComponents();

  const translateService = TestBed.inject(TranslateService);
  translateService.setTranslation('vi', viCatalog, true);
  translateService.setTranslation('en', enCatalog, true);
  translateService.use('en');
}

/**
 * Destroys the active component fixture and resets the TestBed state cleanly.
 *
 * @param fixture - The ComponentFixture to teardown, or null if uninitialized.
 */
export function teardownBranchTestBed<T>(fixture: ComponentFixture<T> | null): void {
  if (fixture) {
    fixture.destroy();
  }
  TestBed.resetTestingModule();
}

/**
 * Retrieves the formatted quantity value for a specific label within an item card.
 * Compares exact normalized label text against direct text nodes of quantity containers,
 * asserting exactly one matching container and exactly one associated value span.
 *
 * @param card - The HTMLElement or Element representing a single item card container.
 * @param labelText - The exact quantity label without trailing colon (e.g. 'Requested', 'Allocated').
 * @returns {string} The trimmed string value of the quantity span.
 */
export function getItemCardQuantityValue(
  card: Element | null | undefined,
  labelText: string,
): string {
  expect(card, 'Item card should be present in DOM').toBeTruthy();
  if (!card) {
    throw new Error('Item card container is null or undefined');
  }
  const expectedLabel = `${labelText}:`;
  const quantityDivs = Array.from(card.querySelectorAll('.grid > div'));
  const matchingDivs = quantityDivs.filter((div) => {
    let directText = '';
    for (const node of Array.from(div.childNodes)) {
      if (node.nodeType === 3) {
        directText += node.textContent ?? '';
      }
    }
    return directText.replace(/\s+/g, ' ').trim() === expectedLabel;
  });

  if (matchingDivs.length === 0) {
    throw new Error(`Quantity label "${labelText}" not found within item card`);
  }
  if (matchingDivs.length > 1) {
    throw new Error(
      `Ambiguous quantity label "${labelText}": found ${matchingDivs.length} matching elements within item card`,
    );
  }

  const matchingDiv = matchingDivs[0];
  const valueSpans = Array.from(matchingDiv.querySelectorAll('span.font-medium'));
  if (valueSpans.length === 0) {
    throw new Error(`Value span not found for quantity label "${labelText}"`);
  }
  if (valueSpans.length > 1) {
    throw new Error(
      `Ambiguous value spans for quantity label "${labelText}": found ${valueSpans.length} spans`,
    );
  }

  return (valueSpans[0].textContent ?? '').trim();
}

/**
 * Queries a field row element by searching for an exact label text within the fixture's root element.
 *
 * @param root - The native root HTMLElement of the component under test.
 * @param labelText - The expected label string without trailing colon (e.g. 'Priority', 'Stage').
 * @returns {HTMLElement | null} The container HTMLElement of the field row if located, or null if absent.
 */
export function queryFieldRow(root: HTMLElement, labelText: string): HTMLElement | null {
  const spans = Array.from(root.querySelectorAll<HTMLSpanElement>('span.font-medium'));
  for (const span of spans) {
    const text = (span.textContent ?? '').trim();
    if (text === `${labelText}:` || text === labelText) {
      return span.closest('div');
    }
  }
  return null;
}

/**
 * Asserts the presence of a field row and returns its associated value text.
 * Throws an explicit error if the row or value element cannot be found.
 *
 * @param root - The native root HTMLElement of the component under test.
 * @param labelText - The expected label string without trailing colon.
 * @returns {string} The trimmed string value of the field row.
 */
export function getFieldRowValue(root: HTMLElement, labelText: string): string {
  const row = queryFieldRow(root, labelText);
  expect(row, `Field row with label "${labelText}" should be present`).not.toBeNull();
  if (!row) {
    throw new Error(`Field row "${labelText}" not found in fixture root`);
  }
  const valueSpan = row.querySelector<HTMLElement>('span.ml-2');
  if (valueSpan) {
    return (valueSpan.textContent ?? '').trim();
  }
  const allSpans = Array.from(row.querySelectorAll('span'));
  if (allSpans.length >= 2) {
    return (allSpans[1].textContent ?? '').trim();
  }
  return (row.textContent ?? '').replace(`${labelText}:`, '').replace(labelText, '').trim();
}

/**
 * Queries a section heading element (h4) matching the specified heading text.
 *
 * @param root - The native root HTMLElement of the component under test.
 * @param headingText - The exact section heading text (e.g. 'Items Breakdown', 'Grades Summary').
 * @returns {HTMLElement | null} The heading HTMLElement if located, or null if absent.
 */
export function querySectionHeading(root: HTMLElement, headingText: string): HTMLElement | null {
  const headings = Array.from(root.querySelectorAll<HTMLHeadingElement>('h4'));
  for (const h of headings) {
    if ((h.textContent ?? '').trim() === headingText) {
      return h;
    }
  }
  return null;
}

/**
 * Queries the Financial Warning container element within the component root.
 *
 * @param root - The native root HTMLElement of the component under test.
 * @returns {HTMLElement | null} The warning container HTMLElement if present, or null if absent.
 */
export function queryFinancialWarningContainer(root: HTMLElement): HTMLElement | null {
  const warningSpans = Array.from(root.querySelectorAll<HTMLElement>('div.font-semibold span'));
  for (const span of warningSpans) {
    if ((span.textContent ?? '').trim() === 'Financial Warning') {
      return span.closest('div.p-3');
    }
  }
  return null;
}
