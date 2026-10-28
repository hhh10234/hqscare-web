import { Buffer } from 'node:buffer';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { resolve, dirname, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const REPO_ROOT = resolve(__dirname, '..');

/**
 * Custom error thrown when the OpenAPI x-error-catalog metadata is missing, malformed, or invalid.
 */
export class CatalogValidationError extends Error {
  /**
   * Initializes a new instance of CatalogValidationError.
   *
   * @param {string} message - The diagnostic error description.
   */
  constructor(message) {
    super(message);
    this.name = 'CatalogValidationError';
  }
}

/**
 * Converts a dot-delimited error code string into a valid JavaScript identifier.
 * Replaces all '.' characters with '_'.
 *
 * @param {string} code - The dot-delimited error code from the catalog (e.g., 'Auth.InvalidRefreshToken').
 * @returns {string} The transformed identifier (e.g., 'Auth_InvalidRefreshToken').
 */
export function codeToIdentifier(code) {
  if (typeof code !== 'string') {
    return '';
  }
  return code.replace(/\./g, '_');
}

/**
 * Normalizes all newline sequences (CRLF, bare CR, LF) to single LF.
 *
 * @param {string} text - The input text to normalize.
 * @returns {string} Text with all newlines normalized to LF.
 */
function normalizeNewlines(text) {
  if (typeof text !== 'string') {
    return '';
  }
  return text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
}

/**
 * Escapes characters that would break JSDoc comment blocks, specifically replacing '*\/' with '* /'
 * and normalizing newlines to LF.
 *
 * @param {string} text - The raw text to escape.
 * @returns {string} The sanitized text safe for inclusion in JSDoc blocks.
 */
function escapeJsDoc(text) {
  if (typeof text !== 'string') {
    return '';
  }
  return normalizeNewlines(text).replace(/\*\//g, '* /');
}

/**
 * Formats an object property key to preserve own-property semantics and prevent
 * prototype mutation when identifier is '__proto__'.
 *
 * @param {string} identifier - Valid JavaScript identifier.
 * @returns {string} Unquoted identifier or computed property syntax "['__proto__']".
 */
function formatPropertyKey(identifier) {
  if (identifier === '__proto__') {
    return "['__proto__']";
  }
  return identifier;
}

/**
 * Validates whether an unknown value is a non-null, non-array object.
 *
 * @param {unknown} value - The value to check.
 * @returns {boolean} True if value is a non-null object record, otherwise false.
 */
function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Parses and strictly validates the OpenAPI specification to extract error catalog metadata.
 * Validates catalog existence, non-emptiness, individual entry schemas, and checks for identifier collisions.
 *
 * @param {string | Buffer | Record<string, unknown>} schemaInput - Raw JSON string, Buffer, or parsed OpenAPI object.
 * @returns {Array<{
 *   code: string;
 *   identifier: string;
 *   defaultLocation: 'errorCode' | 'validationErrorItem' | 'both';
 *   defaultHttpStatus?: number;
 *   description?: string;
 *   conditions?: string;
 *   distinctions?: string;
 *   layer?: string;
 * }>} Validated error code entries ready for code generation.
 * @throws {CatalogValidationError} If schema, catalog, code entries, or identifiers are invalid or collided.
 */
export function parseAndValidateCatalog(schemaInput) {
  let schemaObj;
  if (Buffer.isBuffer(schemaInput)) {
    try {
      schemaObj = JSON.parse(schemaInput.toString('utf8'));
    } catch (err) {
      throw new CatalogValidationError(`OpenAPI input is not valid JSON: ${err.message}`);
    }
  } else if (typeof schemaInput === 'string') {
    try {
      schemaObj = JSON.parse(schemaInput);
    } catch (err) {
      throw new CatalogValidationError(`OpenAPI input is not valid JSON: ${err.message}`);
    }
  } else if (isRecord(schemaInput)) {
    schemaObj = schemaInput;
  } else {
    throw new CatalogValidationError('OpenAPI specification must be a non-null object');
  }

  if (!isRecord(schemaObj)) {
    throw new CatalogValidationError('OpenAPI specification must be a non-null object');
  }

  const catalog = schemaObj['x-error-catalog'];
  if (!isRecord(catalog)) {
    throw new CatalogValidationError(
      'Missing or invalid x-error-catalog extension in OpenAPI specification',
    );
  }

  const codes = catalog['codes'];
  if (!isRecord(codes)) {
    throw new CatalogValidationError(
      'Missing or invalid x-error-catalog.codes in OpenAPI specification',
    );
  }

  const codeKeys = Object.keys(codes);
  if (codeKeys.length === 0) {
    throw new CatalogValidationError('x-error-catalog.codes must not be empty');
  }

  const VALID_LOCATIONS = new Set(['errorCode', 'validationErrorItem', 'both']);
  const IDENTIFIER_PATTERN = /^[a-zA-Z_$][a-zA-Z0-9_$]*$/;

  const collisionMap = new Map();
  const validatedEntries = [];

  for (const [codeKey, rawEntry] of Object.entries(codes)) {
    if (typeof codeKey !== 'string' || codeKey.trim().length === 0) {
      throw new CatalogValidationError('Error code key in catalog must be a non-empty string');
    }

    if (!isRecord(rawEntry)) {
      throw new CatalogValidationError(
        `Invalid metadata for error code "${codeKey}": metadata must be a non-null object`,
      );
    }

    if (typeof rawEntry['code'] !== 'string' || rawEntry['code'].trim().length === 0) {
      throw new CatalogValidationError(
        `Invalid or missing code property for error code "${codeKey}"`,
      );
    }

    if (rawEntry['code'] !== codeKey) {
      throw new CatalogValidationError(
        `Mismatched error code key "${codeKey}" and entry code "${rawEntry['code']}"`,
      );
    }

    const defaultLocation = rawEntry['defaultLocation'];
    if (typeof defaultLocation !== 'string' || !VALID_LOCATIONS.has(defaultLocation)) {
      throw new CatalogValidationError(
        `Invalid defaultLocation "${defaultLocation}" for error code "${codeKey}". Expected one of: errorCode, validationErrorItem, both`,
      );
    }

    if (
      rawEntry['description'] !== undefined &&
      rawEntry['description'] !== null &&
      typeof rawEntry['description'] !== 'string'
    ) {
      throw new CatalogValidationError(
        `Invalid description type for error code "${codeKey}": expected string`,
      );
    }

    if (
      rawEntry['defaultHttpStatus'] !== undefined &&
      rawEntry['defaultHttpStatus'] !== null &&
      typeof rawEntry['defaultHttpStatus'] !== 'number'
    ) {
      throw new CatalogValidationError(
        `Invalid defaultHttpStatus type for error code "${codeKey}": expected number`,
      );
    }

    if (
      rawEntry['conditions'] !== undefined &&
      rawEntry['conditions'] !== null &&
      typeof rawEntry['conditions'] !== 'string'
    ) {
      throw new CatalogValidationError(
        `Invalid conditions type for error code "${codeKey}": expected string`,
      );
    }

    if (
      rawEntry['distinctions'] !== undefined &&
      rawEntry['distinctions'] !== null &&
      typeof rawEntry['distinctions'] !== 'string'
    ) {
      throw new CatalogValidationError(
        `Invalid distinctions type for error code "${codeKey}": expected string`,
      );
    }

    if (
      rawEntry['layer'] !== undefined &&
      rawEntry['layer'] !== null &&
      typeof rawEntry['layer'] !== 'string'
    ) {
      throw new CatalogValidationError(
        `Invalid layer type for error code "${codeKey}": expected string`,
      );
    }

    const identifier = codeToIdentifier(rawEntry['code']);
    if (!IDENTIFIER_PATTERN.test(identifier)) {
      throw new CatalogValidationError(
        `Invalid JavaScript identifier generated for code "${rawEntry['code']}": "${identifier}"`,
      );
    }

    if (collisionMap.has(identifier)) {
      const prevCode = collisionMap.get(identifier);
      throw new CatalogValidationError(
        `Identifier collision detected: "${identifier}" generated from both "${prevCode}" and "${rawEntry['code']}"`,
      );
    }
    collisionMap.set(identifier, rawEntry['code']);

    validatedEntries.push({
      code: rawEntry['code'],
      identifier,
      defaultLocation,
      defaultHttpStatus: rawEntry['defaultHttpStatus'],
      description: rawEntry['description'],
      conditions: rawEntry['conditions'],
      distinctions: rawEntry['distinctions'],
      layer: rawEntry['layer'],
    });
  }

  return validatedEntries;
}

/**
 * Formats a JSDoc block for a single error code entry in the API_ERROR_CODES dictionary.
 *
 * @param {{
 *   code: string;
 *   description?: string;
 *   defaultHttpStatus?: number;
 *   defaultLocation: string;
 *   conditions?: string;
 * }} entry - The error code metadata entry.
 * @param {string} indent - Indentation string prepended to each line (default '  ').
 * @returns {string} The formatted JSDoc comment string, ending with a newline.
 */
function renderEntryJsDoc(entry, indent = '  ') {
  const lines = [];

  if (entry.description) {
    const escapedDesc = escapeJsDoc(entry.description);
    for (const rawLine of escapedDesc.split('\n')) {
      const trimmed = rawLine.trim();
      if (trimmed) {
        lines.push(`${indent} * ${trimmed}`);
      }
    }
  }

  const details = [];
  if (typeof entry.defaultHttpStatus === 'number') {
    details.push(`HTTP ${entry.defaultHttpStatus}`);
  }
  if (entry.defaultLocation) {
    details.push(`Default location hint: ${entry.defaultLocation}`);
  }
  if (details.length > 0) {
    lines.push(`${indent} * ${details.join(' | ')}`);
  }

  if (entry.conditions) {
    const escapedCond = escapeJsDoc(entry.conditions);
    for (const rawLine of escapedCond.split('\n')) {
      const trimmed = rawLine.trim();
      if (trimmed) {
        lines.push(`${indent} * Conditions: ${trimmed}`);
      }
    }
  }

  if (lines.length === 0) {
    return '';
  }

  return `${indent}/**\n${lines.join('\n')}\n${indent} */\n`;
}

function formatEntryProperty(identifier, code) {
  const escapedVal = code.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
  const singleLine = `  ${formatPropertyKey(identifier)}: '${escapedVal}',`;
  if (singleLine.length > 100) {
    return `  ${formatPropertyKey(identifier)}:\n    '${escapedVal}',`;
  }
  return singleLine;
}

/**
 * Renders the TypeScript source code containing as const objects and type definitions for catalog error codes.
 * Ensures deterministic output by sorting error codes by Unicode code-point and strictly adhering to Prettier rules.
 *
 * @param {Array<{
 *   code: string;
 *   identifier: string;
 *   defaultLocation: 'errorCode' | 'validationErrorItem' | 'both';
 *   defaultHttpStatus?: number;
 *   description?: string;
 *   conditions?: string;
 *   distinctions?: string;
 *   layer?: string;
 * }>} validatedEntries - List of validated catalog entries.
 * @returns {string} Formatted TypeScript source code string ending with LF.
 */
export function renderTypeScriptSource(validatedEntries) {
  const sorted = [...validatedEntries].sort((a, b) =>
    a.code < b.code ? -1 : a.code > b.code ? 1 : 0,
  );

  const rootEntries = sorted.filter(
    (e) => e.defaultLocation === 'errorCode' || e.defaultLocation === 'both',
  );
  const validationEntries = sorted.filter(
    (e) => e.defaultLocation === 'validationErrorItem' || e.defaultLocation === 'both',
  );

  const parts = [];

  parts.push(`/**
 * AUTO-GENERATED FILE - DO NOT EDIT MANUALLY.
 * Generated by: scripts/generate-error-codes.mjs
 * Source: openapi/openapi.json (x-error-catalog)
 */

/**
 * All known backend error codes from x-error-catalog.
 */
export const API_ERROR_CODES = {`);

  for (const entry of sorted) {
    const jsDoc = renderEntryJsDoc(entry, '  ');
    if (jsDoc) {
      parts.push(jsDoc.trimEnd());
    }
    parts.push(formatEntryProperty(entry.identifier, entry.code));
  }

  parts.push(`} as const;

/**
 * Error codes with default location hint at root ProblemDetails.errorCode (defaultLocation: 'errorCode' | 'both').
 * NOTE: Location is a catalog hint, not a runtime allowlist. Actual response contract governs.
 */
export const ROOT_ERROR_CODES = {`);

  for (const entry of rootEntries) {
    parts.push(formatEntryProperty(entry.identifier, entry.code));
  }

  parts.push(`} as const;

/**
 * Error codes with default location hint in validationErrors[].code (defaultLocation: 'validationErrorItem' | 'both').
 * NOTE: Location is a catalog hint, not a runtime allowlist. Actual response contract governs.
 */
export const VALIDATION_ERROR_CODES = {`);

  for (const entry of validationEntries) {
    parts.push(formatEntryProperty(entry.identifier, entry.code));
  }

  parts.push(`} as const;

export type ApiErrorCode = (typeof API_ERROR_CODES)[keyof typeof API_ERROR_CODES];
export type RootErrorCode = (typeof ROOT_ERROR_CODES)[keyof typeof ROOT_ERROR_CODES];
export type ValidationErrorCode =
  (typeof VALIDATION_ERROR_CODES)[keyof typeof VALIDATION_ERROR_CODES];
`);

  return normalizeNewlines(parts.join('\n'));
}

/**
 * Convenience helper that parses, validates, and renders TypeScript source code directly from raw OpenAPI input.
 *
 * @param {string | Buffer | Record<string, unknown>} schemaInput - Raw JSON string, Buffer, or parsed OpenAPI object.
 * @returns {string} Formatted TypeScript source code string.
 */
export function generateErrorCodesSource(schemaInput) {
  const validatedEntries = parseAndValidateCatalog(schemaInput);
  return renderTypeScriptSource(validatedEntries);
}

/**
 * Checks whether the current module is being executed directly from the command line.
 *
 * @returns {boolean} True if invoked directly, false if imported as a module.
 */
function isDirectExecution() {
  if (!process.argv[1]) {
    return false;
  }
  try {
    const currentFile = fileURLToPath(import.meta.url);
    const executedFile = resolve(process.argv[1]);
    return normalize(currentFile).toLowerCase() === normalize(executedFile).toLowerCase();
  } catch {
    return false;
  }
}

/**
 * CLI execution entrypoint. Reads input OpenAPI file, validates catalog, renders TypeScript source,
 * and writes to output destination. Resolves relative arguments relative to the repository root.
 */
export async function runCli() {
  const inputPath = process.argv[2]
    ? resolve(REPO_ROOT, process.argv[2])
    : resolve(REPO_ROOT, 'openapi/openapi.json');
  const outputPath = process.argv[3]
    ? resolve(REPO_ROOT, process.argv[3])
    : resolve(REPO_ROOT, 'src/app/core/http/api-error-codes.ts');

  console.log(`[generate-error-codes] Reading OpenAPI catalog from: ${inputPath}`);

  let rawBuffer;
  try {
    rawBuffer = readFileSync(inputPath);
  } catch (err) {
    console.error(
      `[generate-error-codes] ERROR: Cannot read input file at ${inputPath}: ${err.message}`,
    );
    process.exitCode = 1;
    return;
  }

  let tsSource;
  try {
    tsSource = generateErrorCodesSource(rawBuffer);
  } catch (err) {
    console.error(`[generate-error-codes] ERROR: ${err.message}`);
    process.exitCode = 1;
    return;
  }

  try {
    mkdirSync(dirname(outputPath), { recursive: true });
    writeFileSync(outputPath, tsSource, 'utf8');
    console.log(
      `[generate-error-codes] Successfully generated TypeScript error codes at: ${outputPath}`,
    );
  } catch (err) {
    console.error(
      `[generate-error-codes] ERROR: Failed writing output to ${outputPath}: ${err.message}`,
    );
    process.exitCode = 1;
  }
}

if (isDirectExecution()) {
  runCli().catch((err) => {
    console.error(`[generate-error-codes] Unexpected CLI error: ${err.message}`);
    process.exitCode = 1;
  });
}
