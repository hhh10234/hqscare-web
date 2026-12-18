import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { Buffer } from 'node:buffer';
import { spawnSync } from 'node:child_process';
import {
  readFileSync,
  writeFileSync,
  mkdirSync,
  rmSync,
  existsSync,
  cpSync,
  readdirSync,
} from 'node:fs';
import { resolve, dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import {
  CatalogValidationError,
  codeToIdentifier,
  parseAndValidateCatalog,
  renderTypeScriptSource,
  generateErrorCodesSource,
} from './generate-error-codes.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const REPO_ROOT = resolve(__dirname, '..');
const TMP_TEST_DIR = resolve(REPO_ROOT, 'node_modules/.tmp-test-error-codes');

/**
 * Recursively lists all relative file paths inside a directory.
 *
 * @param {string} dir - Directory to inspect.
 * @param {string} baseDir - Base directory for relative paths.
 * @returns {string[]} Sorted array of relative file paths.
 */
function getRelativeFileList(dir, baseDir = dir) {
  if (!existsSync(dir)) return [];
  const entries = readdirSync(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const fullPath = join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...getRelativeFileList(fullPath, baseDir));
    } else if (entry.isFile()) {
      files.push(relative(baseDir, fullPath).replace(/\\/g, '/'));
    }
  }
  return files.sort();
}

/**
 * Compares two directories to verify they have identical relative file path sets and byte-identical contents.
 *
 * @param {string} dirA - First directory.
 * @param {string} dirB - Second directory.
 * @returns {boolean} True if both directories have identical files and contents.
 */
function areDirectoriesEqual(dirA, dirB) {
  if (!existsSync(dirA) || !existsSync(dirB)) return false;
  const filesA = getRelativeFileList(dirA);
  const filesB = getRelativeFileList(dirB);
  if (filesA.length !== filesB.length) return false;
  for (let i = 0; i < filesA.length; i++) {
    if (filesA[i] !== filesB[i]) return false;
    const bufA = readFileSync(join(dirA, filesA[i]));
    const bufB = readFileSync(join(dirB, filesB[i]));
    if (!bufA.equals(bufB)) return false;
  }
  return true;
}

/**
 * Creates a minimal valid OpenAPI specification object containing x-error-catalog.
 *
 * @param {Record<string, unknown>} customCodes - Custom codes dictionary to embed.
 * @returns {Record<string, unknown>} Valid OpenAPI schema object.
 */
function createMinimalSchema(customCodes = {}) {
  return {
    openapi: '3.0.1',
    info: { title: 'Test API', version: '1.0.0' },
    paths: {},
    'x-error-catalog': {
      version: '1.0.0',
      codes: {
        'Auth.InvalidCredentials': {
          code: 'Auth.InvalidCredentials',
          layer: 'Application',
          defaultHttpStatus: 401,
          defaultLocation: 'errorCode',
          description: 'Login failed due to bad username or password.',
          conditions: 'User provides incorrect credentials.',
          distinctions: 'Distinct from locked account.',
        },
        'User.Email.Required': {
          code: 'User.Email.Required',
          layer: 'Domain',
          defaultHttpStatus: 400,
          defaultLocation: 'validationErrorItem',
          description: 'Email field is empty.',
          conditions: 'Registration request misses email.',
        },
        'User.CannotDeleteSelf': {
          code: 'User.CannotDeleteSelf',
          layer: 'Domain',
          defaultHttpStatus: 400,
          defaultLocation: 'both',
          description: 'Admin cannot delete their own account.',
        },
        ...customCodes,
      },
    },
  };
}

describe('generate-error-codes pure unit tests', () => {
  describe('codeToIdentifier', () => {
    it('should replace all dots with underscores', () => {
      assert.equal(codeToIdentifier('Auth.InvalidRefreshToken'), 'Auth_InvalidRefreshToken');
      assert.equal(codeToIdentifier('User.Email.Required'), 'User_Email_Required');
      assert.equal(codeToIdentifier('SimpleCode'), 'SimpleCode');
    });

    it('should return empty string for non-string input', () => {
      assert.equal(codeToIdentifier(null), '');
      assert.equal(codeToIdentifier(undefined), '');
      assert.equal(codeToIdentifier(123), '');
    });
  });

  describe('parseAndValidateCatalog', () => {
    it('should successfully parse valid catalog schema object and Buffer', () => {
      const schema = createMinimalSchema();
      const entriesFromObj = parseAndValidateCatalog(schema);
      assert.equal(entriesFromObj.length, 3);
      assert.equal(entriesFromObj[0].identifier, 'Auth_InvalidCredentials');

      const buffer = Buffer.from(JSON.stringify(schema), 'utf8');
      const entriesFromBuf = parseAndValidateCatalog(buffer);
      assert.equal(entriesFromBuf.length, 3);
    });

    it('should throw CatalogValidationError when schema input is not valid JSON or object', () => {
      assert.throws(() => parseAndValidateCatalog('invalid json{'), CatalogValidationError);
      assert.throws(() => parseAndValidateCatalog(null), CatalogValidationError);
      assert.throws(() => parseAndValidateCatalog([]), CatalogValidationError);
    });

    it('should throw CatalogValidationError when x-error-catalog is missing or invalid', () => {
      assert.throws(() => parseAndValidateCatalog({}), CatalogValidationError);
      assert.throws(
        () => parseAndValidateCatalog({ 'x-error-catalog': null }),
        CatalogValidationError,
      );
      assert.throws(
        () => parseAndValidateCatalog({ 'x-error-catalog': { codes: {} } }),
        CatalogValidationError,
      );
    });

    it('should throw CatalogValidationError when code metadata is invalid or missing code', () => {
      const missingCodeProp = {
        'x-error-catalog': {
          codes: {
            'Auth.Invalid': { defaultLocation: 'errorCode' },
          },
        },
      };
      assert.throws(() => parseAndValidateCatalog(missingCodeProp), CatalogValidationError);

      const mismatchedKey = {
        'x-error-catalog': {
          codes: {
            'Auth.Invalid': { code: 'Auth.Different', defaultLocation: 'errorCode' },
          },
        },
      };
      assert.throws(() => parseAndValidateCatalog(mismatchedKey), CatalogValidationError);
    });

    it('should throw CatalogValidationError for invalid defaultLocation', () => {
      const invalidLocation = {
        'x-error-catalog': {
          codes: {
            'Auth.Invalid': { code: 'Auth.Invalid', defaultLocation: 'invalid_location' },
          },
        },
      };
      assert.throws(() => parseAndValidateCatalog(invalidLocation), CatalogValidationError);
    });

    it('should throw CatalogValidationError for invalid field types', () => {
      const invalidHttpStatus = createMinimalSchema({
        'Test.Code': {
          code: 'Test.Code',
          defaultLocation: 'errorCode',
          defaultHttpStatus: 'not_a_number',
        },
      });
      assert.throws(() => parseAndValidateCatalog(invalidHttpStatus), CatalogValidationError);

      const invalidDesc = createMinimalSchema({
        'Test.Code2': {
          code: 'Test.Code2',
          defaultLocation: 'errorCode',
          description: 12345,
        },
      });
      assert.throws(() => parseAndValidateCatalog(invalidDesc), CatalogValidationError);
    });

    it('should throw error on identifier collision', () => {
      const collidingSchema = createMinimalSchema({
        'User.Email_Required': {
          code: 'User.Email_Required',
          defaultLocation: 'validationErrorItem',
        },
      });
      // User.Email.Required and User.Email_Required both resolve to User_Email_Required
      assert.throws(
        () => parseAndValidateCatalog(collidingSchema),
        (err) => {
          assert(err instanceof CatalogValidationError);
          assert(err.message.includes('Identifier collision detected'));
          return true;
        },
      );
    });
  });

  describe('renderTypeScriptSource', () => {
    it('should produce deterministic output regardless of key order', () => {
      const entriesOriginal = [
        { code: 'B.Code', identifier: 'B_Code', defaultLocation: 'errorCode' },
        { code: 'A.Code', identifier: 'A_Code', defaultLocation: 'errorCode' },
        { code: 'C.Code', identifier: 'C_Code', defaultLocation: 'errorCode' },
      ];

      const entriesReversed = [
        { code: 'C.Code', identifier: 'C_Code', defaultLocation: 'errorCode' },
        { code: 'B.Code', identifier: 'B_Code', defaultLocation: 'errorCode' },
        { code: 'A.Code', identifier: 'A_Code', defaultLocation: 'errorCode' },
      ];

      const rendered1 = renderTypeScriptSource(entriesOriginal);
      const rendered2 = renderTypeScriptSource(entriesReversed);
      assert.equal(rendered1, rendered2);

      // Verify A appears before B and C in API_ERROR_CODES
      const idxA = rendered1.indexOf('A_Code');
      const idxB = rendered1.indexOf('B_Code');
      const idxC = rendered1.indexOf('C_Code');
      assert(idxA < idxB && idxB < idxC);
    });

    it('should escape */ in JSDoc comments to prevent breaking block comments', () => {
      const entriesWithJsDoc = [
        {
          code: 'Auth.MaliciousComment',
          identifier: 'Auth_MaliciousComment',
          defaultLocation: 'errorCode',
          description: 'This is a comment with */ block terminator.',
          conditions: 'Conditions also contain */ dangerous token.',
        },
      ];

      const rendered = renderTypeScriptSource(entriesWithJsDoc);
      assert(!rendered.includes('*/ block terminator'));
      assert(rendered.includes('* / block terminator'));
      assert(rendered.includes('Conditions: Conditions also contain * / dangerous token.'));

      // Validate syntactic correctness with TypeScript parser
      const sourceFile = ts.createSourceFile(
        'test-output.ts',
        rendered,
        ts.ScriptTarget.Latest,
        true,
      );
      assert.equal(sourceFile.parseDiagnostics.length, 0);
    });

    it('should correctly format __proto__ as computed property and preserve own-property semantics', async () => {
      const schema = createMinimalSchema({
        ['__proto__']: {
          code: '__proto__',
          layer: 'Domain',
          defaultHttpStatus: 400,
          defaultLocation: 'both',
          description: 'Special prototype identifier test.',
        },
      });
      const entries = parseAndValidateCatalog(schema);
      const protoEntry = entries.find((e) => e.code === '__proto__');
      assert(protoEntry);
      assert.equal(protoEntry.identifier, '__proto__');

      const rendered = renderTypeScriptSource(entries);
      assert(rendered.includes("['__proto__']: '__proto__',"));

      // Verify syntactically valid TS
      const sourceFile = ts.createSourceFile(
        'proto-test.ts',
        rendered,
        ts.ScriptTarget.Latest,
        true,
      );
      assert.equal(sourceFile.parseDiagnostics.length, 0);

      // Verify real ESM module execution and own-property semantics without eval
      mkdirSync(TMP_TEST_DIR, { recursive: true });
      const testFilePath = resolve(TMP_TEST_DIR, 'proto-test.mjs');
      const transpileResult = ts.transpileModule(rendered, {
        compilerOptions: {
          module: ts.ModuleKind.ESNext,
          target: ts.ScriptTarget.ES2022,
        },
      });
      writeFileSync(testFilePath, transpileResult.outputText, 'utf8');
      const imported = await import(`file://${testFilePath.replace(/\\/g, '/')}?t=${Date.now()}`);
      const apiErrorCodes = imported.API_ERROR_CODES;

      assert.equal(Object.prototype.hasOwnProperty.call(apiErrorCodes, '__proto__'), true);
      assert.equal(apiErrorCodes['__proto__'], '__proto__');
      assert(Object.keys(apiErrorCodes).includes('__proto__'));
      assert.equal(Object.getPrototypeOf(apiErrorCodes), Object.prototype);
      rmSync(testFilePath, { force: true });
    });

    it('should normalize bare CR and CRLF in description and conditions to LF without leaking CR', () => {
      const schema = createMinimalSchema({
        'Test.CRLF': {
          code: 'Test.CRLF',
          defaultLocation: 'errorCode',
          description: 'Line1\r\nLine2\rLine3\nLine4',
          conditions: 'Cond1\rCond2\r\nCond3',
        },
      });
      const rendered = generateErrorCodesSource(schema);
      assert(
        !rendered.includes('\r'),
        'Generated output must not contain any carriage returns (\\r)',
      );
      assert(rendered.includes(' * Line1'));
      assert(rendered.includes(' * Line2'));
      assert(rendered.includes(' * Line3'));
      assert(rendered.includes(' * Line4'));
      assert(rendered.includes(' * Conditions: Cond1'));
      assert(rendered.includes(' * Conditions: Cond2'));
      assert(rendered.includes(' * Conditions: Cond3'));

      const sourceFile = ts.createSourceFile(
        'crlf-test.ts',
        rendered,
        ts.ScriptTarget.Latest,
        true,
      );
      assert.equal(sourceFile.parseDiagnostics.length, 0);
    });

    it('should generate syntactically valid TypeScript for actual repo catalog', () => {
      const schemaPath = resolve(REPO_ROOT, 'openapi/openapi.json');
      const rawSchema = readFileSync(schemaPath);
      const generated = generateErrorCodesSource(rawSchema);

      assert(generated.includes('export const API_ERROR_CODES = {'));
      assert(generated.includes('export const ROOT_ERROR_CODES = {'));
      assert(generated.includes('export const VALIDATION_ERROR_CODES = {'));
      assert(generated.includes('export type ApiErrorCode ='));
      assert(generated.includes('export type RootErrorCode ='));
      assert(generated.includes('export type ValidationErrorCode ='));

      const sourceFile = ts.createSourceFile(
        'api-error-codes.ts',
        generated,
        ts.ScriptTarget.Latest,
        true,
      );
      assert.equal(sourceFile.parseDiagnostics.length, 0);
    });
  });
});

describe('generate-error-codes CLI path resolution and behavior', () => {
  it('should resolve relative input/output arguments relative to REPO_ROOT from any caller CWD', () => {
    const foreignCwd = TMP_TEST_DIR;
    mkdirSync(foreignCwd, { recursive: true });

    const testOutputRel = 'node_modules/.tmp-test-error-codes/cli-output.ts';
    const testOutputAbs = resolve(REPO_ROOT, testOutputRel);
    rmSync(testOutputAbs, { force: true });

    // Invoke CLI from foreignCwd with relative paths
    const cliRes = spawnSync(
      process.execPath,
      [
        resolve(REPO_ROOT, 'scripts/generate-error-codes.mjs'),
        'openapi/openapi.json',
        testOutputRel,
      ],
      {
        cwd: foreignCwd,
        encoding: 'utf8',
      },
    );

    assert.equal(cliRes.status, 0, `CLI failed:\n${cliRes.stdout}\n${cliRes.stderr}`);
    assert(existsSync(testOutputAbs), 'Output file must be written to REPO_ROOT relative path');
    assert(cliRes.stdout.includes('Successfully generated TypeScript error codes'));
    rmSync(testOutputAbs, { force: true });
  });

  it('should handle absolute paths provided as arguments', () => {
    const foreignCwd = TMP_TEST_DIR;
    mkdirSync(foreignCwd, { recursive: true });

    const testInputAbs = resolve(REPO_ROOT, 'openapi/openapi.json');
    const testOutputAbs = resolve(TMP_TEST_DIR, 'cli-output-abs.ts');
    rmSync(testOutputAbs, { force: true });

    const cliRes = spawnSync(
      process.execPath,
      [resolve(REPO_ROOT, 'scripts/generate-error-codes.mjs'), testInputAbs, testOutputAbs],
      {
        cwd: foreignCwd,
        encoding: 'utf8',
      },
    );

    assert.equal(cliRes.status, 0, `CLI failed:\n${cliRes.stdout}\n${cliRes.stderr}`);
    assert(existsSync(testOutputAbs));
    rmSync(testOutputAbs, { force: true });
  });

  it('should exit with status 1 and leave output untouched when input validation fails', () => {
    const foreignCwd = TMP_TEST_DIR;
    mkdirSync(foreignCwd, { recursive: true });

    const badInputAbs = resolve(TMP_TEST_DIR, 'bad-catalog.json');
    writeFileSync(
      badInputAbs,
      JSON.stringify({ openapi: '3.0.1', 'x-error-catalog': { codes: {} } }),
    );

    const existingOutputAbs = resolve(TMP_TEST_DIR, 'untouched-output.ts');
    const sentinel = '// DO NOT OVERWRITE SENTINEL';
    writeFileSync(existingOutputAbs, sentinel, 'utf8');

    const cliRes = spawnSync(
      process.execPath,
      [resolve(REPO_ROOT, 'scripts/generate-error-codes.mjs'), badInputAbs, existingOutputAbs],
      {
        cwd: foreignCwd,
        encoding: 'utf8',
      },
    );

    assert.equal(cliRes.status, 1);
    assert(cliRes.stderr.includes('x-error-catalog.codes must not be empty'));
    assert.equal(readFileSync(existingOutputAbs, 'utf8'), sentinel);
    rmSync(badInputAbs, { force: true });
    rmSync(existingOutputAbs, { force: true });
  });
});

describe('generate-error-codes pipeline and 4-target rollback integration harness', () => {
  before(() => {
    rmSync(TMP_TEST_DIR, { recursive: true, force: true });
    mkdirSync(TMP_TEST_DIR, { recursive: true });
  });

  after(() => {
    rmSync(TMP_TEST_DIR, { recursive: true, force: true });
  });

  /**
   * Helper setting up a complete isolated fixture workspace.
   *
   * @param {string} fixtureName - Name for the fixture subdirectory.
   * @param {object} [options={}] - Configuration options for the fixture.
   * @param {boolean} [options.includeInitialErrorCodes=true] - Whether api-error-codes.ts exists initially.
   * @param {boolean} [options.includeInitialSidecar=true] - Whether openapi.json.sha256 exists initially.
   * @param {boolean} [options.distinctInitialState=false] - Whether to seed distinct older initial state for all 4 targets.
   * @returns {{
   *   fixtureDir: string;
   *   sourceOpenApiPath: string;
   *   targetSchema: string;
   *   targetSidecar: string;
   *   targetApiDir: string;
   *   targetErrorCodes: string;
   * }} Paths to fixture files.
   */
  function setupFixtureWorkspace(fixtureName, options = {}) {
    const {
      includeInitialErrorCodes = true,
      includeInitialSidecar = true,
      distinctInitialState = false,
    } = options;
    const fixtureDir = join(TMP_TEST_DIR, fixtureName);
    rmSync(fixtureDir, { recursive: true, force: true });
    mkdirSync(fixtureDir, { recursive: true });

    // Setup directory structure
    mkdirSync(join(fixtureDir, 'scripts'), { recursive: true });
    mkdirSync(join(fixtureDir, 'openapi'), { recursive: true });
    mkdirSync(join(fixtureDir, 'src/app/core/api'), { recursive: true });
    mkdirSync(join(fixtureDir, 'src/app/core/http'), { recursive: true });
    mkdirSync(join(fixtureDir, 'node_modules'), { recursive: true });

    // Copy scripts
    cpSync(resolve(REPO_ROOT, 'scripts/api-sync.mjs'), join(fixtureDir, 'scripts/api-sync.mjs'));
    cpSync(resolve(REPO_ROOT, 'scripts/api-check.mjs'), join(fixtureDir, 'scripts/api-check.mjs'));
    cpSync(
      resolve(REPO_ROOT, 'scripts/generate-error-codes.mjs'),
      join(fixtureDir, 'scripts/generate-error-codes.mjs'),
    );

    // Copy config and ng-openapi-gen dependency
    cpSync(resolve(REPO_ROOT, 'ng-openapi-gen.json'), join(fixtureDir, 'ng-openapi-gen.json'));
    cpSync(
      resolve(REPO_ROOT, 'node_modules/ng-openapi-gen'),
      join(fixtureDir, 'node_modules/ng-openapi-gen'),
      { recursive: true },
    );

    // Setup source and targets
    const sourceOpenApiPath = join(fixtureDir, 'source-openapi.json');
    cpSync(resolve(REPO_ROOT, 'openapi/openapi.json'), sourceOpenApiPath);

    const targetSchema = join(fixtureDir, 'openapi/openapi.json');
    const targetSidecar = join(fixtureDir, 'openapi/openapi.json.sha256');
    const targetApiDir = join(fixtureDir, 'src/app/core/api');
    const targetErrorCodes = join(fixtureDir, 'src/app/core/http/api-error-codes.ts');

    if (distinctInitialState) {
      // Seed distinct initial state across all 4 targets so replacement alters bytes
      const initialSchemaObj = JSON.parse(readFileSync(sourceOpenApiPath, 'utf8'));
      initialSchemaObj.info.title = 'Previous Old API';
      writeFileSync(targetSchema, JSON.stringify(initialSchemaObj, null, 2), 'utf8');
      if (includeInitialSidecar) {
        writeFileSync(
          targetSidecar,
          '0000000000000000000000000000000000000000000000000000000000000000\n',
          'utf8',
        );
      }

      // Create distinct initial client directory with multiple files and nested directories
      mkdirSync(join(targetApiDir, 'models'), { recursive: true });
      writeFileSync(
        join(targetApiDir, 'initial-marker.ts'),
        'export const INITIAL_CLIENT_MARKER = true;\n',
        'utf8',
      );
      writeFileSync(
        join(targetApiDir, 'models/initial-model.ts'),
        'export interface InitialModel { id: string; }\n',
        'utf8',
      );

      if (includeInitialErrorCodes) {
        writeFileSync(targetErrorCodes, '// initial distinct error codes content\n', 'utf8');
      }
    } else {
      cpSync(resolve(REPO_ROOT, 'openapi/openapi.json'), targetSchema);
      if (includeInitialSidecar) {
        cpSync(resolve(REPO_ROOT, 'openapi/openapi.json.sha256'), targetSidecar);
      }
      cpSync(resolve(REPO_ROOT, 'src/app/core/api'), targetApiDir, { recursive: true });

      if (includeInitialErrorCodes) {
        if (existsSync(resolve(REPO_ROOT, 'src/app/core/http/api-error-codes.ts'))) {
          cpSync(resolve(REPO_ROOT, 'src/app/core/http/api-error-codes.ts'), targetErrorCodes);
        } else {
          writeFileSync(targetErrorCodes, '// initial error codes', 'utf8');
        }
      }
    }

    return {
      fixtureDir,
      sourceOpenApiPath,
      targetSchema,
      targetSidecar,
      targetApiDir,
      targetErrorCodes,
    };
  }

  /**
   * Captures an independent snapshot of all 4 targets (existence, path sets, exact file buffers).
   *
   * @param {{
   *   targetSchema: string;
   *   targetSidecar: string;
   *   targetErrorCodes: string;
   *   targetApiDir: string;
   * }} targets - Target paths to capture.
   * @returns {{
   *   schema: Buffer | null;
   *   sidecar: Buffer | null;
   *   errorCodes: Buffer | null;
   *   coreApi: { files: string[]; fileMap: Record<string, Buffer> } | null;
   * }} Captured snapshot.
   */
  function captureTargetState({ targetSchema, targetSidecar, targetErrorCodes, targetApiDir }) {
    const state = {
      schema: existsSync(targetSchema) ? readFileSync(targetSchema) : null,
      sidecar: existsSync(targetSidecar) ? readFileSync(targetSidecar) : null,
      errorCodes: existsSync(targetErrorCodes) ? readFileSync(targetErrorCodes) : null,
      coreApi: null,
    };
    if (existsSync(targetApiDir)) {
      const files = getRelativeFileList(targetApiDir);
      const fileMap = {};
      for (const f of files) {
        fileMap[f] = readFileSync(join(targetApiDir, f));
      }
      state.coreApi = {
        files,
        fileMap,
      };
    }
    return state;
  }

  /**
   * Asserts that the current filesystem state of all 4 targets strictly matches an independently captured snapshot.
   * Verifies existence (or absence), exact sorted path sets, and byte-identical contents for every file.
   *
   * @param {{
   *   targetSchema: string;
   *   targetSidecar: string;
   *   targetErrorCodes: string;
   *   targetApiDir: string;
   * }} targets - Target paths to verify.
   * @param {ReturnType<typeof captureTargetState>} initialState - The reference snapshot.
   */
  function assertTargetStateMatches(
    { targetSchema, targetSidecar, targetErrorCodes, targetApiDir },
    initialState,
  ) {
    // 1. Schema
    if (initialState.schema !== null) {
      assert(existsSync(targetSchema), 'targetSchema should exist');
      assert(
        readFileSync(targetSchema).equals(initialState.schema),
        'targetSchema bytes should match initial',
      );
    } else {
      assert(!existsSync(targetSchema), 'targetSchema should be absent');
    }

    // 2. Sidecar
    if (initialState.sidecar !== null) {
      assert(existsSync(targetSidecar), 'targetSidecar should exist');
      assert(
        readFileSync(targetSidecar).equals(initialState.sidecar),
        'targetSidecar bytes should match initial',
      );
    } else {
      assert(!existsSync(targetSidecar), 'targetSidecar should be absent');
    }

    // 3. ErrorCodes
    if (initialState.errorCodes !== null) {
      assert(existsSync(targetErrorCodes), 'targetErrorCodes should exist');
      assert(
        readFileSync(targetErrorCodes).equals(initialState.errorCodes),
        'targetErrorCodes bytes should match initial',
      );
    } else {
      assert(!existsSync(targetErrorCodes), 'targetErrorCodes should be absent');
    }

    // 4. CoreApi
    if (initialState.coreApi !== null) {
      assert(existsSync(targetApiDir), 'targetApiDir should exist');
      const currentFiles = getRelativeFileList(targetApiDir);
      assert.deepEqual(
        currentFiles,
        initialState.coreApi.files,
        'targetApiDir relative path set should match initial exactly',
      );
      for (const f of currentFiles) {
        const curBuf = readFileSync(join(targetApiDir, f));
        const initBuf = initialState.coreApi.fileMap[f];
        assert(curBuf.equals(initBuf), `Byte mismatch in restored client file: ${f}`);
      }
    } else {
      assert(!existsSync(targetApiDir), 'targetApiDir should be absent');
    }
  }

  /**
   * Captures an independent snapshot of all relative files and buffers inside the rescue backup directory.
   *
   * @param {string} backupDir - Path to rescue backup directory.
   * @returns {{ files: string[]; fileMap: Record<string, Buffer> } | null} Captured rescue snapshot or null if absent.
   */
  function captureRescueDirState(backupDir) {
    if (!existsSync(backupDir)) return null;
    const files = getRelativeFileList(backupDir);
    const fileMap = {};
    for (const f of files) {
      fileMap[f] = readFileSync(join(backupDir, f));
    }
    return { files, fileMap };
  }

  /**
   * Asserts that the rescue backup directory exists and retains exact relative file paths and byte contents.
   *
   * @param {string} backupDir - Path to rescue backup directory.
   * @param {{ files: string[]; fileMap: Record<string, Buffer> }} savedRescueState - Saved reference rescue snapshot.
   */
  function assertRescueDirStateMatches(backupDir, savedRescueState) {
    assert(existsSync(backupDir), 'Rescue backup directory must exist');
    const currentFiles = getRelativeFileList(backupDir);
    assert.deepEqual(
      currentFiles,
      savedRescueState.files,
      'Rescue directory relative paths must match exactly',
    );
    for (const f of currentFiles) {
      const curBuf = readFileSync(join(backupDir, f));
      const savedBuf = savedRescueState.fileMap[f];
      assert(curBuf.equals(savedBuf), `Byte mismatch in rescue file after reentry: ${f}`);
    }
  }

  it('should successfully run api-sync and api-check happy path in isolated fixture', () => {
    const { fixtureDir, sourceOpenApiPath, targetErrorCodes } = setupFixtureWorkspace('happy-path');

    // Run api:sync
    const syncRes = spawnSync(process.execPath, ['scripts/api-sync.mjs'], {
      cwd: fixtureDir,
      env: { ...process.env, OPENAPI_SOURCE: sourceOpenApiPath },
      encoding: 'utf8',
    });

    assert.equal(
      syncRes.status,
      0,
      `api:sync failed with output:\n${syncRes.stdout}\n${syncRes.stderr}`,
    );
    assert(existsSync(targetErrorCodes));
    assert(syncRes.stdout.includes('Generated TypeScript error codes at:'));

    // Run api:check
    const checkRes = spawnSync(process.execPath, ['scripts/api-check.mjs'], {
      cwd: fixtureDir,
      env: { ...process.env, OPENAPI_SOURCE: sourceOpenApiPath },
      encoding: 'utf8',
    });

    assert.equal(
      checkRes.status,
      0,
      `api:check failed with output:\n${checkRes.stdout}\n${checkRes.stderr}`,
    );
    assert(checkRes.stdout.includes('CHECK COMPLETE: GREEN (0 DRIFT)'));
  });

  it('should abort cleanly without modifying any targets when staging error occurs', () => {
    const fixture = setupFixtureWorkspace('staging-error', {
      includeInitialErrorCodes: true,
      distinctInitialState: true,
    });
    const { fixtureDir, sourceOpenApiPath } = fixture;

    const initialState = captureTargetState(fixture);

    const syncRes = spawnSync(process.execPath, ['scripts/api-sync.mjs'], {
      cwd: fixtureDir,
      env: {
        ...process.env,
        OPENAPI_SOURCE: sourceOpenApiPath,
        __TEST_INJECT_STAGING_ERROR__: 'const_generation',
      },
      encoding: 'utf8',
    });

    assert.equal(syncRes.status, 1);
    assert(syncRes.stderr.includes('Error generating TypeScript error codes in staging'));

    // Targets must be untouched
    assertTargetStateMatches(fixture, initialState);

    // Backup dir must not even exist
    assert(!existsSync(join(fixtureDir, 'node_modules/.tmp-api-sync/backup')));
  });

  it('should rollback all 4 targets when swap fails before replacement starts', () => {
    const fixture = setupFixtureWorkspace('rollback-before-replacement', {
      includeInitialErrorCodes: true,
      distinctInitialState: true,
    });
    const { fixtureDir, sourceOpenApiPath } = fixture;

    const initialState = captureTargetState(fixture);

    const syncRes = spawnSync(process.execPath, ['scripts/api-sync.mjs'], {
      cwd: fixtureDir,
      env: {
        ...process.env,
        OPENAPI_SOURCE: sourceOpenApiPath,
        __TEST_INJECT_SWAP_ERROR__: 'before_replacement',
      },
      encoding: 'utf8',
    });

    assert.equal(syncRes.status, 1);
    assert(syncRes.stderr.includes('Rollback verified: All target paths successfully restored'));

    assertTargetStateMatches(fixture, initialState);
    assert(!existsSync(join(fixtureDir, 'node_modules/.tmp-api-sync/backup')));
  });

  it('should rollback coreApi when swap fails after writing coreApi', () => {
    const fixture = setupFixtureWorkspace('rollback-after-core-api', {
      includeInitialErrorCodes: true,
      distinctInitialState: true,
    });
    const { fixtureDir, sourceOpenApiPath } = fixture;

    const initialState = captureTargetState(fixture);

    const syncRes = spawnSync(process.execPath, ['scripts/api-sync.mjs'], {
      cwd: fixtureDir,
      env: {
        ...process.env,
        OPENAPI_SOURCE: sourceOpenApiPath,
        __TEST_INJECT_SWAP_ERROR__: 'after_core_api',
      },
      encoding: 'utf8',
    });

    assert.equal(syncRes.status, 1);
    assert(syncRes.stderr.includes('Rollback verified: All target paths successfully restored'));

    assertTargetStateMatches(fixture, initialState);
    assert(!existsSync(join(fixtureDir, 'node_modules/.tmp-api-sync/backup')));
  });

  it('should rollback all 4 targets when swap fails after errorCodes written (target 4 initially existed)', () => {
    const fixture = setupFixtureWorkspace('rollback-existed', {
      includeInitialErrorCodes: true,
      distinctInitialState: true,
    });
    const { fixtureDir, sourceOpenApiPath } = fixture;

    const initialState = captureTargetState(fixture);

    // Run api:sync with injected swap error
    const syncRes = spawnSync(process.execPath, ['scripts/api-sync.mjs'], {
      cwd: fixtureDir,
      env: {
        ...process.env,
        OPENAPI_SOURCE: sourceOpenApiPath,
        __TEST_INJECT_SWAP_ERROR__: 'after_error_codes',
      },
      encoding: 'utf8',
    });

    assert.equal(syncRes.status, 1);
    assert(syncRes.stderr.includes('Rollback verified: All target paths successfully restored'));

    // Verify all targets match independent initial buffers/path-set exactly (no self-comparison)
    assertTargetStateMatches(fixture, initialState);

    // Verify backup dir cleaned up
    assert(!existsSync(join(fixtureDir, 'node_modules/.tmp-api-sync/backup')));
  });

  it('should rollback all targets when swap fails after schema written (before sidecar)', () => {
    const fixture = setupFixtureWorkspace('rollback-after-schema', {
      includeInitialErrorCodes: true,
      distinctInitialState: true,
    });
    const { fixtureDir, sourceOpenApiPath } = fixture;

    const initialState = captureTargetState(fixture);

    const syncRes = spawnSync(process.execPath, ['scripts/api-sync.mjs'], {
      cwd: fixtureDir,
      env: {
        ...process.env,
        OPENAPI_SOURCE: sourceOpenApiPath,
        __TEST_INJECT_SWAP_ERROR__: 'after_schema',
      },
      encoding: 'utf8',
    });

    assert.equal(syncRes.status, 1);
    assert(syncRes.stderr.includes('Rollback verified: All target paths successfully restored'));

    assertTargetStateMatches(fixture, initialState);
    assert(!existsSync(join(fixtureDir, 'node_modules/.tmp-api-sync/backup')));
  });

  it('should cleanly remove target 4 (absent initially) on rollback when swap fails', () => {
    const fixture = setupFixtureWorkspace('rollback-absent', {
      includeInitialErrorCodes: false,
      distinctInitialState: true,
    });
    const { fixtureDir, sourceOpenApiPath, targetErrorCodes } = fixture;

    const initialState = captureTargetState(fixture);
    assert(!existsSync(targetErrorCodes));
    assert(initialState.errorCodes === null);

    // Run api:sync with injected swap error
    const syncRes = spawnSync(process.execPath, ['scripts/api-sync.mjs'], {
      cwd: fixtureDir,
      env: {
        ...process.env,
        OPENAPI_SOURCE: sourceOpenApiPath,
        __TEST_INJECT_SWAP_ERROR__: 'after_error_codes',
      },
      encoding: 'utf8',
    });

    assert.equal(syncRes.status, 1);
    assert(syncRes.stderr.includes('Rollback verified: All target paths successfully restored'));

    // Target 4 MUST remain absent and other targets match initial
    assert(
      !existsSync(targetErrorCodes),
      'Target 4 (api-error-codes.ts) must be removed after rollback if initially absent',
    );
    assertTargetStateMatches(fixture, initialState);

    // Verify backup dir cleaned up
    assert(!existsSync(join(fixtureDir, 'node_modules/.tmp-api-sync/backup')));
  });

  it('should rollback all 4 targets when swap fails during writing sidecar (sidecar modified, initially existed)', () => {
    const fixture = setupFixtureWorkspace('rollback-during-sidecar-existed', {
      includeInitialErrorCodes: true,
      includeInitialSidecar: true,
      distinctInitialState: true,
    });
    const { fixtureDir, sourceOpenApiPath } = fixture;

    const initialState = captureTargetState(fixture);
    assert(initialState.sidecar !== null);

    const syncRes = spawnSync(process.execPath, ['scripts/api-sync.mjs'], {
      cwd: fixtureDir,
      env: {
        ...process.env,
        OPENAPI_SOURCE: sourceOpenApiPath,
        __TEST_INJECT_SWAP_ERROR__: 'during_sidecar',
      },
      encoding: 'utf8',
    });

    assert.equal(syncRes.status, 1);
    assert(syncRes.stderr.includes('Rollback verified: All target paths successfully restored'));

    assertTargetStateMatches(fixture, initialState);
    assert(!existsSync(join(fixtureDir, 'node_modules/.tmp-api-sync/backup')));
  });

  it('should cleanly remove sidecar on rollback when swap fails during writing sidecar (sidecar initially absent)', () => {
    const fixture = setupFixtureWorkspace('rollback-during-sidecar-absent', {
      includeInitialErrorCodes: true,
      includeInitialSidecar: false,
      distinctInitialState: true,
    });
    const { fixtureDir, sourceOpenApiPath, targetSidecar } = fixture;

    const initialState = captureTargetState(fixture);
    assert(!existsSync(targetSidecar));
    assert(initialState.sidecar === null);

    const syncRes = spawnSync(process.execPath, ['scripts/api-sync.mjs'], {
      cwd: fixtureDir,
      env: {
        ...process.env,
        OPENAPI_SOURCE: sourceOpenApiPath,
        __TEST_INJECT_SWAP_ERROR__: 'during_sidecar',
      },
      encoding: 'utf8',
    });

    assert.equal(syncRes.status, 1);
    assert(syncRes.stderr.includes('Rollback verified: All target paths successfully restored'));

    assert(
      !existsSync(targetSidecar),
      'Target sidecar must be removed after rollback if initially absent',
    );
    assertTargetStateMatches(fixture, initialState);
    assert(!existsSync(join(fixtureDir, 'node_modules/.tmp-api-sync/backup')));
  });

  it('should retain rescue backup and block subsequent runs when target restoration fails', () => {
    const fixture = setupFixtureWorkspace('rescue-backup', {
      includeInitialErrorCodes: true,
      distinctInitialState: true,
    });
    const {
      fixtureDir,
      sourceOpenApiPath,
      targetSchema,
      targetSidecar,
      targetApiDir,
      targetErrorCodes,
    } = fixture;

    const initialState = captureTargetState(fixture);

    // Run api:sync with injected restore error on error_codes
    const syncRes = spawnSync(process.execPath, ['scripts/api-sync.mjs'], {
      cwd: fixtureDir,
      env: {
        ...process.env,
        OPENAPI_SOURCE: sourceOpenApiPath,
        __TEST_INJECT_SWAP_ERROR__: 'after_error_codes',
        __TEST_INJECT_RESTORE_ERROR__: 'error_codes',
      },
      encoding: 'utf8',
    });

    assert.equal(syncRes.status, 1);
    assert(syncRes.stderr.includes('Rollback INCOMPLETE'));
    assert(syncRes.stderr.includes('Rescue backup directory retained at:'));

    // Targets that did not error must be restored independently
    assert(readFileSync(targetSchema).equals(initialState.schema));
    assert(readFileSync(targetSidecar).equals(initialState.sidecar));
    const currentApiFiles = getRelativeFileList(targetApiDir);
    assert.deepEqual(currentApiFiles, initialState.coreApi.files);
    for (const f of currentApiFiles) {
      assert(readFileSync(join(targetApiDir, f)).equals(initialState.coreApi.fileMap[f]));
    }

    const backupDir = join(fixtureDir, 'node_modules/.tmp-api-sync/backup');
    assert(existsSync(backupDir));

    // Verify targetErrorCodes was NOT restored due to injected error, while rescue backup retained initial bytes
    assert(!readFileSync(targetErrorCodes).equals(initialState.errorCodes));
    const rescueErrorCodesPath = join(backupDir, 'api-error-codes.ts');
    assert(existsSync(rescueErrorCodesPath));
    assert(readFileSync(rescueErrorCodesPath).equals(initialState.errorCodes));

    // Capture state of all targets and entire rescue directory before reentry call
    const stateBeforeReentry = captureTargetState(fixture);
    const rescueBeforeReentry = captureRescueDirState(backupDir);

    // Subsequent run must be blocked due to unresolved rescue backup
    const blockedRes = spawnSync(process.execPath, ['scripts/api-sync.mjs'], {
      cwd: fixtureDir,
      env: { ...process.env, OPENAPI_SOURCE: sourceOpenApiPath },
      encoding: 'utf8',
    });

    assert.equal(blockedRes.status, 1);
    assert(blockedRes.stderr.includes('Unresolved rescue backup directory exists'));

    // Reentry block must preserve targets and all rescue files intact byte-for-byte
    assertTargetStateMatches(fixture, stateBeforeReentry);
    assertRescueDirStateMatches(backupDir, rescueBeforeReentry);
  });

  it('should retain rescue backup, restore remaining targets, and preserve all targets and rescue on reentry when schema restoration fails', () => {
    const fixture = setupFixtureWorkspace('rescue-backup-schema', {
      includeInitialErrorCodes: true,
      includeInitialSidecar: true,
      distinctInitialState: true,
    });
    const {
      fixtureDir,
      sourceOpenApiPath,
      targetSchema,
      targetSidecar,
      targetApiDir,
      targetErrorCodes,
    } = fixture;

    const initialState = captureTargetState(fixture);

    // Run api:sync with injected restore error on schema
    const syncRes = spawnSync(process.execPath, ['scripts/api-sync.mjs'], {
      cwd: fixtureDir,
      env: {
        ...process.env,
        OPENAPI_SOURCE: sourceOpenApiPath,
        __TEST_INJECT_SWAP_ERROR__: 'during_sidecar',
        __TEST_INJECT_RESTORE_ERROR__: 'schema',
      },
      encoding: 'utf8',
    });

    assert.equal(syncRes.status, 1);
    assert(syncRes.stderr.includes('Rollback INCOMPLETE'));
    assert(syncRes.stderr.includes('Rescue backup directory retained at:'));
    assert(syncRes.stderr.includes(targetSchema));

    // Verify targetSchema was NOT restored due to injected error
    assert(!readFileSync(targetSchema).equals(initialState.schema));

    // Targets that did not error must be restored independently
    assert(readFileSync(targetSidecar).equals(initialState.sidecar));
    assert(readFileSync(targetErrorCodes).equals(initialState.errorCodes));
    const currentApiFiles = getRelativeFileList(targetApiDir);
    assert.deepEqual(currentApiFiles, initialState.coreApi.files);
    for (const f of currentApiFiles) {
      assert(readFileSync(join(targetApiDir, f)).equals(initialState.coreApi.fileMap[f]));
    }

    const backupDir = join(fixtureDir, 'node_modules/.tmp-api-sync/backup');
    assert(existsSync(backupDir));
    const rescueSchemaPath = join(backupDir, 'openapi.json');
    assert(existsSync(rescueSchemaPath));
    assert(readFileSync(rescueSchemaPath).equals(initialState.schema));

    // Capture state of all targets and entire rescue directory before reentry call
    const stateBeforeReentry = captureTargetState(fixture);
    const rescueBeforeReentry = captureRescueDirState(backupDir);

    // Subsequent run must be blocked due to unresolved rescue backup
    const blockedRes = spawnSync(process.execPath, ['scripts/api-sync.mjs'], {
      cwd: fixtureDir,
      env: { ...process.env, OPENAPI_SOURCE: sourceOpenApiPath },
      encoding: 'utf8',
    });

    assert.equal(blockedRes.status, 1);
    assert(blockedRes.stderr.includes('Unresolved rescue backup directory exists'));

    // Reentry block must preserve targets and all rescue files intact byte-for-byte
    assertTargetStateMatches(fixture, stateBeforeReentry);
    assertRescueDirStateMatches(backupDir, rescueBeforeReentry);
  });

  it('should retain rescue backup, restore remaining targets, and preserve all targets and rescue on reentry when sidecar restoration fails', () => {
    const fixture = setupFixtureWorkspace('rescue-backup-sidecar', {
      includeInitialErrorCodes: true,
      includeInitialSidecar: true,
      distinctInitialState: true,
    });
    const {
      fixtureDir,
      sourceOpenApiPath,
      targetSchema,
      targetSidecar,
      targetApiDir,
      targetErrorCodes,
    } = fixture;

    const initialState = captureTargetState(fixture);

    // Run api:sync with injected restore error on sidecar
    const syncRes = spawnSync(process.execPath, ['scripts/api-sync.mjs'], {
      cwd: fixtureDir,
      env: {
        ...process.env,
        OPENAPI_SOURCE: sourceOpenApiPath,
        __TEST_INJECT_SWAP_ERROR__: 'during_sidecar',
        __TEST_INJECT_RESTORE_ERROR__: 'sidecar',
      },
      encoding: 'utf8',
    });

    assert.equal(syncRes.status, 1);
    assert(syncRes.stderr.includes('Rollback INCOMPLETE'));
    assert(syncRes.stderr.includes('Rescue backup directory retained at:'));
    assert(syncRes.stderr.includes(targetSidecar));

    // Verify targetSidecar was NOT restored due to injected error
    assert(!readFileSync(targetSidecar).equals(initialState.sidecar));

    // Targets that did not error must be restored independently
    assert(readFileSync(targetSchema).equals(initialState.schema));
    assert(readFileSync(targetErrorCodes).equals(initialState.errorCodes));
    const currentApiFiles = getRelativeFileList(targetApiDir);
    assert.deepEqual(currentApiFiles, initialState.coreApi.files);
    for (const f of currentApiFiles) {
      assert(readFileSync(join(targetApiDir, f)).equals(initialState.coreApi.fileMap[f]));
    }

    const backupDir = join(fixtureDir, 'node_modules/.tmp-api-sync/backup');
    assert(existsSync(backupDir));
    const rescueSidecarPath = join(backupDir, 'openapi.json.sha256');
    assert(existsSync(rescueSidecarPath));
    assert(readFileSync(rescueSidecarPath).equals(initialState.sidecar));

    // Capture state of all targets and entire rescue directory before reentry call
    const stateBeforeReentry = captureTargetState(fixture);
    const rescueBeforeReentry = captureRescueDirState(backupDir);

    // Subsequent run must be blocked due to unresolved rescue backup
    const blockedRes = spawnSync(process.execPath, ['scripts/api-sync.mjs'], {
      cwd: fixtureDir,
      env: { ...process.env, OPENAPI_SOURCE: sourceOpenApiPath },
      encoding: 'utf8',
    });

    assert.equal(blockedRes.status, 1);
    assert(blockedRes.stderr.includes('Unresolved rescue backup directory exists'));

    // Reentry block must preserve targets and all rescue files intact byte-for-byte
    assertTargetStateMatches(fixture, stateBeforeReentry);
    assertRescueDirStateMatches(backupDir, rescueBeforeReentry);
  });

  it('should detect empty directory client restore mutation, retain rescue backup, and fail rollback', () => {
    const fixture = setupFixtureWorkspace('client-restore-empty-dir', {
      includeInitialErrorCodes: true,
      distinctInitialState: true,
    });
    const {
      fixtureDir,
      sourceOpenApiPath,
      targetSchema,
      targetSidecar,
      targetApiDir,
      targetErrorCodes,
    } = fixture;

    const initialState = captureTargetState(fixture);

    // Run api:sync with injected restore mutation where client restore creates an empty dir
    const syncRes = spawnSync(process.execPath, ['scripts/api-sync.mjs'], {
      cwd: fixtureDir,
      env: {
        ...process.env,
        OPENAPI_SOURCE: sourceOpenApiPath,
        __TEST_INJECT_SWAP_ERROR__: 'after_error_codes',
        __TEST_INJECT_RESTORE_MUTATION__: 'core_api_empty_dir',
      },
      encoding: 'utf8',
    });

    assert.equal(syncRes.status, 1);
    assert(syncRes.stderr.includes('Rollback INCOMPLETE'));
    assert(syncRes.stderr.includes('Target:'));
    assert(syncRes.stderr.includes('Rescue backup directory retained at:'));

    const backupDir = join(fixtureDir, 'node_modules/.tmp-api-sync/backup');
    assert(existsSync(backupDir));
    const rescueCoreApiPath = join(backupDir, 'core-api');
    assert(existsSync(rescueCoreApiPath));

    // Verify rescue backup core-api contains initial files byte-for-byte
    const rescueFiles = getRelativeFileList(rescueCoreApiPath);
    assert.deepEqual(rescueFiles, initialState.coreApi.files);
    for (const f of rescueFiles) {
      assert(readFileSync(join(rescueCoreApiPath, f)).equals(initialState.coreApi.fileMap[f]));
    }
    assert(!areDirectoriesEqual(targetApiDir, rescueCoreApiPath));

    // Other targets must be restored to initial state
    assert(readFileSync(targetSchema).equals(initialState.schema));
    assert(readFileSync(targetSidecar).equals(initialState.sidecar));
    assert(readFileSync(targetErrorCodes).equals(initialState.errorCodes));

    // Capture state of all targets and entire rescue directory before reentry call
    const stateBeforeReentry = captureTargetState(fixture);
    const rescueBeforeReentry = captureRescueDirState(backupDir);

    // Subsequent run must be blocked
    const blockedRes = spawnSync(process.execPath, ['scripts/api-sync.mjs'], {
      cwd: fixtureDir,
      env: { ...process.env, OPENAPI_SOURCE: sourceOpenApiPath },
      encoding: 'utf8',
    });
    assert.equal(blockedRes.status, 1);
    assert(blockedRes.stderr.includes('Unresolved rescue backup directory exists'));

    // Reentry block must preserve targets and all rescue files intact byte-for-byte
    assertTargetStateMatches(fixture, stateBeforeReentry);
    assertRescueDirStateMatches(backupDir, rescueBeforeReentry);
  });

  it('should detect corrupted bytes client restore mutation, retain rescue backup, and fail rollback', () => {
    const fixture = setupFixtureWorkspace('client-restore-corrupted-bytes', {
      includeInitialErrorCodes: true,
      distinctInitialState: true,
    });
    const {
      fixtureDir,
      sourceOpenApiPath,
      targetSchema,
      targetSidecar,
      targetApiDir,
      targetErrorCodes,
    } = fixture;

    const initialState = captureTargetState(fixture);

    // Run api:sync with injected restore mutation where client file bytes are corrupted while path set is kept
    const syncRes = spawnSync(process.execPath, ['scripts/api-sync.mjs'], {
      cwd: fixtureDir,
      env: {
        ...process.env,
        OPENAPI_SOURCE: sourceOpenApiPath,
        __TEST_INJECT_SWAP_ERROR__: 'after_error_codes',
        __TEST_INJECT_RESTORE_MUTATION__: 'core_api_corrupted_bytes',
      },
      encoding: 'utf8',
    });

    assert.equal(syncRes.status, 1);
    assert(syncRes.stderr.includes('Rollback INCOMPLETE'));
    assert(syncRes.stderr.includes('Target:'));
    assert(syncRes.stderr.includes('Rescue backup directory retained at:'));

    const backupDir = join(fixtureDir, 'node_modules/.tmp-api-sync/backup');
    assert(existsSync(backupDir));
    const rescueCoreApiPath = join(backupDir, 'core-api');
    assert(existsSync(rescueCoreApiPath));

    // Verify rescue backup core-api contains initial files byte-for-byte
    const rescueFiles = getRelativeFileList(rescueCoreApiPath);
    assert.deepEqual(rescueFiles, initialState.coreApi.files);
    for (const f of rescueFiles) {
      assert(readFileSync(join(rescueCoreApiPath, f)).equals(initialState.coreApi.fileMap[f]));
    }

    // Target api directory path set matches initial, but first file's bytes are corrupted
    assert.deepEqual(getRelativeFileList(targetApiDir), initialState.coreApi.files);
    assert(
      !readFileSync(join(targetApiDir, rescueFiles[0])).equals(
        initialState.coreApi.fileMap[rescueFiles[0]],
      ),
    );
    assert(!areDirectoriesEqual(targetApiDir, rescueCoreApiPath));

    // Other targets must be restored to initial state
    assert(readFileSync(targetSchema).equals(initialState.schema));
    assert(readFileSync(targetSidecar).equals(initialState.sidecar));
    assert(readFileSync(targetErrorCodes).equals(initialState.errorCodes));

    // Capture state of all targets and entire rescue directory before reentry call
    const stateBeforeReentry = captureTargetState(fixture);
    const rescueBeforeReentry = captureRescueDirState(backupDir);

    // Subsequent run must be blocked
    const blockedRes = spawnSync(process.execPath, ['scripts/api-sync.mjs'], {
      cwd: fixtureDir,
      env: { ...process.env, OPENAPI_SOURCE: sourceOpenApiPath },
      encoding: 'utf8',
    });
    assert.equal(blockedRes.status, 1);
    assert(blockedRes.stderr.includes('Unresolved rescue backup directory exists'));

    // Reentry block must preserve targets and all rescue files intact byte-for-byte
    assertTargetStateMatches(fixture, stateBeforeReentry);
    assertRescueDirStateMatches(backupDir, rescueBeforeReentry);
  });

  describe('api:check drift detection and read-only invariants', () => {
    it('should verify happy path api:check exits 0, reports GREEN, and leaves all 4 targets strictly read-only', () => {
      const fixture = setupFixtureWorkspace('check-happy-path');
      spawnSync(process.execPath, ['scripts/api-sync.mjs'], {
        cwd: fixture.fixtureDir,
        env: { ...process.env, OPENAPI_SOURCE: fixture.sourceOpenApiPath },
      });
      const initialState = captureTargetState(fixture);
      const checkRes = spawnSync(process.execPath, ['scripts/api-check.mjs'], {
        cwd: fixture.fixtureDir,
        env: { ...process.env, OPENAPI_SOURCE: fixture.sourceOpenApiPath },
        encoding: 'utf8',
      });
      assert.equal(checkRes.status, 0);
      assert(checkRes.stdout.includes('CHECK COMPLETE: GREEN (0 DRIFT)'));
      assertTargetStateMatches(fixture, initialState);
    });

    it('should detect drift when api-error-codes.ts is missing and preserve read-only state for all targets (including absent)', () => {
      const fixture = setupFixtureWorkspace('drift-missing-error-codes', {
        includeInitialErrorCodes: false,
      });

      const initialState = captureTargetState(fixture);
      assert(initialState.errorCodes === null);

      const checkRes = spawnSync(process.execPath, ['scripts/api-check.mjs'], {
        cwd: fixture.fixtureDir,
        env: { ...process.env, OPENAPI_SOURCE: fixture.sourceOpenApiPath },
        encoding: 'utf8',
      });

      assert.equal(checkRes.status, 1);
      assert(
        checkRes.stderr.includes('DRIFT - Missing file: src/app/core/http/api-error-codes.ts'),
      );

      // Verify read-only across all 4 targets (including absent targetErrorCodes and client directory)
      assertTargetStateMatches(fixture, initialState);
    });

    it('should detect drift by byte-level comparison when api-error-codes.ts content is modified and preserve read-only state', () => {
      const fixture = setupFixtureWorkspace('drift-modified-error-codes', {
        includeInitialErrorCodes: true,
      });

      // Sync first to get canonical state
      spawnSync(process.execPath, ['scripts/api-sync.mjs'], {
        cwd: fixture.fixtureDir,
        env: { ...process.env, OPENAPI_SOURCE: fixture.sourceOpenApiPath },
      });

      // Modify api-error-codes.ts by appending a byte/comment
      const currentContent = readFileSync(fixture.targetErrorCodes, 'utf8');
      writeFileSync(fixture.targetErrorCodes, `${currentContent} `, 'utf8');

      const initialState = captureTargetState(fixture);

      const checkRes = spawnSync(process.execPath, ['scripts/api-check.mjs'], {
        cwd: fixture.fixtureDir,
        env: { ...process.env, OPENAPI_SOURCE: fixture.sourceOpenApiPath },
        encoding: 'utf8',
      });

      assert.equal(checkRes.status, 1);
      assert(
        checkRes.stderr.includes('DRIFT - Modified file: src/app/core/http/api-error-codes.ts'),
      );

      // Verify read-only across all 4 targets
      assertTargetStateMatches(fixture, initialState);
    });

    it('should fail and enforce read-only invariant when openapi.json is invalid JSON', () => {
      const fixture = setupFixtureWorkspace('drift-invalid-json', {
        includeInitialErrorCodes: true,
      });

      writeFileSync(fixture.targetSchema, 'invalid { json', 'utf8');
      const initialState = captureTargetState(fixture);

      const checkRes = spawnSync(process.execPath, ['scripts/api-check.mjs'], {
        cwd: fixture.fixtureDir,
        env: { ...process.env, OPENAPI_SOURCE: fixture.sourceOpenApiPath },
        encoding: 'utf8',
      });

      assert.equal(checkRes.status, 1);
      assert(checkRes.stderr.includes('FAIL: openapi/openapi.json is not valid JSON'));

      assertTargetStateMatches(fixture, initialState);
    });

    it('should fail and enforce read-only invariant when openapi.json is a non-object (e.g. array)', () => {
      const fixture = setupFixtureWorkspace('drift-non-object-json', {
        includeInitialErrorCodes: true,
      });

      writeFileSync(fixture.targetSchema, JSON.stringify(['not', 'an', 'object']), 'utf8');
      const initialState = captureTargetState(fixture);

      const checkRes = spawnSync(process.execPath, ['scripts/api-check.mjs'], {
        cwd: fixture.fixtureDir,
        env: { ...process.env, OPENAPI_SOURCE: fixture.sourceOpenApiPath },
        encoding: 'utf8',
      });

      assert.equal(checkRes.status, 1);
      assert(
        checkRes.stderr.includes('FAIL: openapi/openapi.json is not a valid non-null JSON object'),
      );

      assertTargetStateMatches(fixture, initialState);
    });

    it('should detect BE source drift when source openapi differs from copy and enforce read-only invariant', () => {
      const fixture = setupFixtureWorkspace('drift-be-source', {
        includeInitialErrorCodes: true,
      });

      spawnSync(process.execPath, ['scripts/api-sync.mjs'], {
        cwd: fixture.fixtureDir,
        env: { ...process.env, OPENAPI_SOURCE: fixture.sourceOpenApiPath },
      });

      // Alter source schema
      const sourceObj = JSON.parse(readFileSync(fixture.sourceOpenApiPath, 'utf8'));
      sourceObj.info.title = 'Drifted Source Title';
      writeFileSync(fixture.sourceOpenApiPath, JSON.stringify(sourceObj, null, 2), 'utf8');

      const initialState = captureTargetState(fixture);

      const checkRes = spawnSync(process.execPath, ['scripts/api-check.mjs'], {
        cwd: fixture.fixtureDir,
        env: { ...process.env, OPENAPI_SOURCE: fixture.sourceOpenApiPath },
        encoding: 'utf8',
      });

      assert.equal(checkRes.status, 1);
      assert(checkRes.stderr.includes('BE source check: DRIFT'));

      assertTargetStateMatches(fixture, initialState);
    });

    it('should detect sidecar hash mismatch when sidecar sha256 differs from copy and enforce read-only invariant', () => {
      const fixture = setupFixtureWorkspace('drift-sidecar-mismatch', {
        includeInitialErrorCodes: true,
      });

      spawnSync(process.execPath, ['scripts/api-sync.mjs'], {
        cwd: fixture.fixtureDir,
        env: { ...process.env, OPENAPI_SOURCE: fixture.sourceOpenApiPath },
      });

      writeFileSync(
        fixture.targetSidecar,
        '0000000000000000000000000000000000000000000000000000000000000000\n',
        'utf8',
      );

      const initialState = captureTargetState(fixture);

      const checkRes = spawnSync(process.execPath, ['scripts/api-check.mjs'], {
        cwd: fixture.fixtureDir,
        env: { ...process.env, OPENAPI_SOURCE: fixture.sourceOpenApiPath },
        encoding: 'utf8',
      });

      assert.equal(checkRes.status, 1);
      assert(checkRes.stderr.includes('Sidecar hash: MISMATCH'));

      assertTargetStateMatches(fixture, initialState);
    });

    it('should detect missing files in src/app/core/api and enforce read-only invariant', () => {
      const fixture = setupFixtureWorkspace('drift-missing-client-files', {
        includeInitialErrorCodes: true,
      });

      spawnSync(process.execPath, ['scripts/api-sync.mjs'], {
        cwd: fixture.fixtureDir,
        env: { ...process.env, OPENAPI_SOURCE: fixture.sourceOpenApiPath },
      });

      const clientFiles = getRelativeFileList(fixture.targetApiDir);
      assert(clientFiles.length > 0);
      rmSync(join(fixture.targetApiDir, clientFiles[0]));

      const initialState = captureTargetState(fixture);

      const checkRes = spawnSync(process.execPath, ['scripts/api-check.mjs'], {
        cwd: fixture.fixtureDir,
        env: { ...process.env, OPENAPI_SOURCE: fixture.sourceOpenApiPath },
        encoding: 'utf8',
      });

      assert.equal(checkRes.status, 1);
      assert(checkRes.stderr.includes('DRIFT - Missing files in src/app/core/api'));

      assertTargetStateMatches(fixture, initialState);
    });

    it('should detect extra files in src/app/core/api and enforce read-only invariant', () => {
      const fixture = setupFixtureWorkspace('drift-extra-client-files', {
        includeInitialErrorCodes: true,
      });

      spawnSync(process.execPath, ['scripts/api-sync.mjs'], {
        cwd: fixture.fixtureDir,
        env: { ...process.env, OPENAPI_SOURCE: fixture.sourceOpenApiPath },
      });

      writeFileSync(join(fixture.targetApiDir, 'extra-untracked.ts'), '// extra file\n', 'utf8');

      const initialState = captureTargetState(fixture);

      const checkRes = spawnSync(process.execPath, ['scripts/api-check.mjs'], {
        cwd: fixture.fixtureDir,
        env: { ...process.env, OPENAPI_SOURCE: fixture.sourceOpenApiPath },
        encoding: 'utf8',
      });

      assert.equal(checkRes.status, 1);
      assert(checkRes.stderr.includes('DRIFT - Extra files in src/app/core/api'));

      assertTargetStateMatches(fixture, initialState);
    });

    it('should detect modified files in src/app/core/api and enforce read-only invariant', () => {
      const fixture = setupFixtureWorkspace('drift-modified-client-files', {
        includeInitialErrorCodes: true,
      });

      spawnSync(process.execPath, ['scripts/api-sync.mjs'], {
        cwd: fixture.fixtureDir,
        env: { ...process.env, OPENAPI_SOURCE: fixture.sourceOpenApiPath },
      });

      const clientFiles = getRelativeFileList(fixture.targetApiDir);
      assert(clientFiles.length > 0);
      const targetFile = join(fixture.targetApiDir, clientFiles[0]);
      writeFileSync(targetFile, `${readFileSync(targetFile, 'utf8')}\n// modified`, 'utf8');

      const initialState = captureTargetState(fixture);

      const checkRes = spawnSync(process.execPath, ['scripts/api-check.mjs'], {
        cwd: fixture.fixtureDir,
        env: { ...process.env, OPENAPI_SOURCE: fixture.sourceOpenApiPath },
        encoding: 'utf8',
      });

      assert.equal(checkRes.status, 1);
      assert(checkRes.stderr.includes('DRIFT - Modified files in src/app/core/api'));

      assertTargetStateMatches(fixture, initialState);
    });

    it('should detect catalog validation error during error codes generation in check and enforce read-only invariant', () => {
      const fixture = setupFixtureWorkspace('drift-catalog-gen-error', {
        includeInitialErrorCodes: true,
      });

      spawnSync(process.execPath, ['scripts/api-sync.mjs'], {
        cwd: fixture.fixtureDir,
        env: { ...process.env, OPENAPI_SOURCE: fixture.sourceOpenApiPath },
      });

      // Corrupt x-error-catalog with invalid defaultLocation
      const schemaObj = JSON.parse(readFileSync(fixture.targetSchema, 'utf8'));
      const firstKey = Object.keys(schemaObj['x-error-catalog'].codes)[0];
      schemaObj['x-error-catalog'].codes[firstKey].defaultLocation = 'invalid_location';
      const newSchemaRaw = JSON.stringify(schemaObj, null, 2);
      writeFileSync(fixture.targetSchema, newSchemaRaw, 'utf8');
      writeFileSync(fixture.sourceOpenApiPath, newSchemaRaw, 'utf8');
      const newHash = createHash('sha256')
        .update(readFileSync(fixture.targetSchema))
        .digest('hex')
        .toUpperCase();
      writeFileSync(fixture.targetSidecar, `${newHash}\n`, 'utf8');

      const initialState = captureTargetState(fixture);

      const checkRes = spawnSync(process.execPath, ['scripts/api-check.mjs'], {
        cwd: fixture.fixtureDir,
        env: { ...process.env, OPENAPI_SOURCE: fixture.sourceOpenApiPath },
        encoding: 'utf8',
      });

      assert.equal(checkRes.status, 1);
      assert(checkRes.stderr.includes('DRIFT - Error generating error codes in temp directory:'));

      assertTargetStateMatches(fixture, initialState);
    });

    it('should fail when ng-openapi-gen fails in check and enforce read-only invariant', () => {
      const fixture = setupFixtureWorkspace('drift-ng-openapi-gen-fail', {
        includeInitialErrorCodes: true,
      });

      spawnSync(process.execPath, ['scripts/api-sync.mjs'], {
        cwd: fixture.fixtureDir,
        env: { ...process.env, OPENAPI_SOURCE: fixture.sourceOpenApiPath },
      });

      // Valid JSON object with valid catalog, but missing OpenAPI version causing ng-openapi-gen to fail
      const catalogObj = JSON.parse(readFileSync(fixture.targetSchema, 'utf8'))['x-error-catalog'];
      const brokenSchema = JSON.stringify({
        notOpenApiVersion: '1.0',
        info: { title: 'Broken Spec', version: '1.0.0' },
        'x-error-catalog': catalogObj,
      });
      writeFileSync(fixture.targetSchema, brokenSchema, 'utf8');
      writeFileSync(fixture.sourceOpenApiPath, brokenSchema, 'utf8');
      const brokenHash = createHash('sha256').update(brokenSchema).digest('hex').toUpperCase();
      writeFileSync(fixture.targetSidecar, `${brokenHash}\n`, 'utf8');

      const initialState = captureTargetState(fixture);

      const checkRes = spawnSync(process.execPath, ['scripts/api-check.mjs'], {
        cwd: fixture.fixtureDir,
        env: { ...process.env, OPENAPI_SOURCE: fixture.sourceOpenApiPath },
        encoding: 'utf8',
      });

      assert.equal(checkRes.status, 1);
      assert(checkRes.stderr.includes('Generator in temp folder failed with exit code'));

      assertTargetStateMatches(fixture, initialState);
    });

    it('should fail and enforce read-only invariant when custom OPENAPI_SOURCE does not exist', () => {
      const fixture = setupFixtureWorkspace('drift-missing-custom-source', {
        includeInitialErrorCodes: true,
      });

      const initialState = captureTargetState(fixture);

      const checkRes = spawnSync(process.execPath, ['scripts/api-check.mjs'], {
        cwd: fixture.fixtureDir,
        env: { ...process.env, OPENAPI_SOURCE: 'non-existent-source.json' },
        encoding: 'utf8',
      });

      assert.equal(checkRes.status, 1);
      assert(checkRes.stderr.includes('OPENAPI_SOURCE file does not exist'));

      assertTargetStateMatches(fixture, initialState);
    });

    it('should pass when custom OPENAPI_SOURCE exists and matches copy', () => {
      const fixture = setupFixtureWorkspace('drift-custom-source-match', {
        includeInitialErrorCodes: true,
      });

      spawnSync(process.execPath, ['scripts/api-sync.mjs'], {
        cwd: fixture.fixtureDir,
        env: { ...process.env, OPENAPI_SOURCE: fixture.sourceOpenApiPath },
      });

      const initialState = captureTargetState(fixture);

      const checkRes = spawnSync(process.execPath, ['scripts/api-check.mjs'], {
        cwd: fixture.fixtureDir,
        env: { ...process.env, OPENAPI_SOURCE: fixture.sourceOpenApiPath },
        encoding: 'utf8',
      });

      assert.equal(checkRes.status, 0);
      assert(checkRes.stdout.includes('BE source check: MATCH'));

      assertTargetStateMatches(fixture, initialState);
    });

    it('should skip BE source check and pass when OPENAPI_SOURCE is omitted and default BE source does not exist', () => {
      const fixture = setupFixtureWorkspace('drift-default-source-skipped', {
        includeInitialErrorCodes: true,
      });

      spawnSync(process.execPath, ['scripts/api-sync.mjs'], {
        cwd: fixture.fixtureDir,
        env: { ...process.env, OPENAPI_SOURCE: fixture.sourceOpenApiPath },
      });

      const customEnv = { ...process.env };
      delete customEnv.OPENAPI_SOURCE;

      const initialState = captureTargetState(fixture);

      const checkRes = spawnSync(process.execPath, ['scripts/api-check.mjs'], {
        cwd: fixture.fixtureDir,
        env: customEnv,
        encoding: 'utf8',
      });

      assert.equal(checkRes.status, 0);
      assert(checkRes.stdout.includes('BE source check: SKIPPED (BE source file not found)'));
      assert(checkRes.stdout.includes('CHECK COMPLETE: GREEN (0 DRIFT)'));

      assertTargetStateMatches(fixture, initialState);
    });

    it('should fail and enforce read-only invariant when targetApiDir is missing', () => {
      const { fixtureDir, sourceOpenApiPath, targetApiDir } = setupFixtureWorkspace(
        'drift-missing-client-dir',
        {
          includeInitialErrorCodes: true,
        },
      );

      rmSync(targetApiDir, { recursive: true, force: true });
      assert(!existsSync(targetApiDir));

      const initialState = captureTargetState({
        targetSchema: join(fixtureDir, 'openapi/openapi.json'),
        targetSidecar: join(fixtureDir, 'openapi/openapi.json.sha256'),
        targetErrorCodes: join(fixtureDir, 'src/app/core/http/api-error-codes.ts'),
        targetApiDir,
      });
      assert(initialState.coreApi === null);

      const checkRes = spawnSync(process.execPath, ['scripts/api-check.mjs'], {
        cwd: fixtureDir,
        env: { ...process.env, OPENAPI_SOURCE: sourceOpenApiPath },
        encoding: 'utf8',
      });

      assert.equal(checkRes.status, 1);
      assert(
        checkRes.stderr.includes('Missing openapi/openapi.json, sidecar, or src/app/core/api'),
      );

      // Invariant: all 4 targets unchanged (including absent targetApiDir)
      assertTargetStateMatches(
        {
          targetSchema: join(fixtureDir, 'openapi/openapi.json'),
          targetSidecar: join(fixtureDir, 'openapi/openapi.json.sha256'),
          targetErrorCodes: join(fixtureDir, 'src/app/core/http/api-error-codes.ts'),
          targetApiDir,
        },
        initialState,
      );
    });

    it('should fail and enforce read-only invariant when openapi copy is missing', () => {
      const fixture = setupFixtureWorkspace('drift-missing-openapi-copy', {
        includeInitialErrorCodes: true,
      });

      rmSync(fixture.targetSchema, { force: true });
      const initialState = captureTargetState(fixture);
      assert(initialState.schema === null);

      const checkRes = spawnSync(process.execPath, ['scripts/api-check.mjs'], {
        cwd: fixture.fixtureDir,
        env: { ...process.env, OPENAPI_SOURCE: fixture.sourceOpenApiPath },
        encoding: 'utf8',
      });

      assert.equal(checkRes.status, 1);
      assert(
        checkRes.stderr.includes('Missing openapi/openapi.json, sidecar, or src/app/core/api'),
      );

      assertTargetStateMatches(fixture, initialState);
    });
  });
});
