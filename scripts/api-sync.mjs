import { createHash } from 'node:crypto';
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
import { resolve, join, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { generateErrorCodesSource } from './generate-error-codes.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const REPO_ROOT = resolve(__dirname, '..');

/**
 * Resolves the absolute path to the OpenAPI source specification file.
 * Prioritizes OPENAPI_SOURCE environment variable if set; otherwise falls back to local backend path.
 *
 * @returns {string} Absolute file path to the OpenAPI source JSON.
 */
function getSourcePath() {
  if (process.env.OPENAPI_SOURCE) {
    return resolve(REPO_ROOT, process.env.OPENAPI_SOURCE);
  }
  return resolve(REPO_ROOT, '../HQSCare_Server/src/Api/openapi.json');
}

/**
 * Recursively counts all TypeScript (.ts) files inside a directory.
 *
 * @param {string} dir - Directory to inspect.
 * @returns {number} Count of TypeScript files found.
 */
function countFiles(dir) {
  if (!existsSync(dir)) return 0;
  return readdirSync(dir, { recursive: true, withFileTypes: true }).filter(
    (entry) => entry.isFile() && entry.name.endsWith('.ts'),
  ).length;
}

/**
 * Recursively lists all relative file paths inside a directory.
 *
 * @param {string} dir - Directory to inspect.
 * @param {string} baseDir - Base directory for relative paths.
 * @returns {string[]} Array of relative file paths sorted alphabetically.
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
 * Compares two files to verify they are byte-identical.
 *
 * @param {string} fileA - First file path.
 * @param {string} fileB - Second file path.
 * @returns {boolean} True if both files exist and are byte-identical.
 */
function areFilesEqual(fileA, fileB) {
  if (!existsSync(fileA) || !existsSync(fileB)) return false;
  const bufA = readFileSync(fileA);
  const bufB = readFileSync(fileB);
  return bufA.equals(bufB);
}

/**
 * Main execution function for OpenAPI synchronization pipeline.
 * Coordinates staged generation from a single source buffer across ng-openapi-gen and
 * generate-error-codes, then applies atomic-like replacement with a 4-target rollback matrix.
 */
async function main() {
  const tmpDir = resolve(REPO_ROOT, 'node_modules/.tmp-api-sync');
  const tmpInput = join(tmpDir, 'input.json');
  const tmpOutput = join(tmpDir, 'output');
  const tmpErrorCodes = join(tmpDir, 'api-error-codes.ts');
  const tmpBackup = join(tmpDir, 'backup');

  // Check for any unresolved rescue backup from a prior failed run
  if (existsSync(tmpBackup)) {
    try {
      const backupEntries = readdirSync(tmpBackup);
      if (backupEntries.length > 0) {
        console.error(
          `[api:sync] ERROR: Unresolved rescue backup directory exists at ${tmpBackup}. A previous run failed to restore targets completely. Please inspect or restore rescue files and remove ${tmpBackup} before running api:sync again.`,
        );
        process.exitCode = 1;
        return;
      }
    } catch (err) {
      console.error(
        `[api:sync] ERROR: Cannot read rescue backup directory at ${tmpBackup}: ${err.message}`,
      );
      process.exitCode = 1;
      return;
    }
  }

  const sourcePath = getSourcePath();
  console.log(`[api:sync] OpenAPI source: ${sourcePath}`);

  if (!existsSync(sourcePath)) {
    console.error(`[api:sync] ERROR: OpenAPI source file does not exist at ${sourcePath}`);
    process.exitCode = 1;
    return;
  }

  let sourceBuffer;
  try {
    sourceBuffer = readFileSync(sourcePath);
  } catch (error) {
    console.error(`[api:sync] Error reading OpenAPI source file: ${error.message}`);
    process.exitCode = 1;
    return;
  }

  // Strict JSON syntax check on source buffer before any generator execution or target modification
  try {
    const parsed = JSON.parse(sourceBuffer.toString('utf8'));
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
      console.error('[api:sync] ERROR: OpenAPI source JSON must be a non-null object.');
      process.exitCode = 1;
      return;
    }
  } catch (error) {
    console.error(`[api:sync] ERROR: OpenAPI source is not valid JSON: ${error.message}`);
    process.exitCode = 1;
    return;
  }

  const hash = createHash('sha256').update(sourceBuffer).digest('hex').toUpperCase();
  console.log(`[api:sync] Source SHA-256: ${hash}`);

  const localPackageJsonPath = resolve(REPO_ROOT, 'node_modules/ng-openapi-gen/package.json');
  let generatorVersion = 'unknown';
  if (existsSync(localPackageJsonPath)) {
    try {
      const pkg = JSON.parse(readFileSync(localPackageJsonPath, 'utf8'));
      generatorVersion = pkg.version || 'unknown';
    } catch {
      // ignore
    }
  }
  console.log(`[api:sync] ng-openapi-gen local version: ${generatorVersion}`);

  const targetSchema = resolve(REPO_ROOT, 'openapi/openapi.json');
  const targetSidecar = resolve(REPO_ROOT, 'openapi/openapi.json.sha256');
  const targetApiDir = resolve(REPO_ROOT, 'src/app/core/api');
  const targetErrorCodes = resolve(REPO_ROOT, 'src/app/core/http/api-error-codes.ts');

  // Verify target paths resolve precisely to expected locations
  const expectedSchema = resolve(REPO_ROOT, 'openapi', 'openapi.json');
  const expectedSidecar = resolve(REPO_ROOT, 'openapi', 'openapi.json.sha256');
  const expectedApiDir = resolve(REPO_ROOT, 'src/app/core/api');
  const expectedErrorCodes = resolve(REPO_ROOT, 'src/app/core/http/api-error-codes.ts');

  if (
    targetSchema !== expectedSchema ||
    targetSidecar !== expectedSidecar ||
    targetApiDir !== expectedApiDir ||
    targetErrorCodes !== expectedErrorCodes
  ) {
    console.error('[api:sync] Target paths resolution mismatch!');
    process.exitCode = 1;
    return;
  }

  // Ensure clean temp inputs and outputs
  rmSync(tmpInput, { force: true });
  rmSync(tmpOutput, { recursive: true, force: true });
  rmSync(tmpErrorCodes, { force: true });
  mkdirSync(tmpDir, { recursive: true });

  let hasUnresolvedBackup = false;

  try {
    writeFileSync(tmpInput, sourceBuffer);

    // 1. Stage ng-openapi-gen into tmpOutput
    const binScript = resolve(REPO_ROOT, 'node_modules/ng-openapi-gen/lib/index.js');
    console.log(`[api:sync] Running generator via: ${process.execPath} ${binScript}`);

    const genResult = spawnSync(
      process.execPath,
      [binScript, '-i', tmpInput, '-o', tmpOutput, '-c', 'ng-openapi-gen.json'],
      {
        cwd: REPO_ROOT,
        encoding: 'utf8',
        stdio: 'inherit',
      },
    );

    if (genResult.status !== 0) {
      console.error(`[api:sync] Generator failed with exit code ${genResult.status}`);
      process.exitCode = genResult.status || 1;
      return;
    }

    // 2. Stage generateErrorCodesSource from sourceBuffer into tmpErrorCodes
    console.log('[api:sync] Generating TypeScript error codes in staging...');
    let errorCodesSource;
    try {
      if (process.env.__TEST_INJECT_STAGING_ERROR__ === 'const_generation') {
        throw new Error('Injected const generation failure in staging');
      }
      errorCodesSource = generateErrorCodesSource(sourceBuffer);
      writeFileSync(tmpErrorCodes, errorCodesSource, 'utf8');
    } catch (err) {
      console.error(
        `[api:sync] Error generating TypeScript error codes in staging: ${err.message}`,
      );
      process.exitCode = 1;
      return;
    }

    // Atomic replacement step
    console.log('[api:sync] Replacing API code and error codes...');

    // Record initial state and backup all four targets
    const backupCoreApi = join(tmpBackup, 'core-api');
    const backupErrorCodes = join(tmpBackup, 'api-error-codes.ts');
    const backupSchema = join(tmpBackup, 'openapi.json');
    const backupSidecar = join(tmpBackup, 'openapi.json.sha256');

    const initialTargetState = {
      coreApi: {
        path: targetApiDir,
        backupPath: backupCoreApi,
        existed: existsSync(targetApiDir),
      },
      errorCodes: {
        path: targetErrorCodes,
        backupPath: backupErrorCodes,
        existed: existsSync(targetErrorCodes),
        buffer: existsSync(targetErrorCodes) ? readFileSync(targetErrorCodes) : null,
      },
      schema: {
        path: targetSchema,
        backupPath: backupSchema,
        existed: existsSync(targetSchema),
        buffer: existsSync(targetSchema) ? readFileSync(targetSchema) : null,
      },
      sidecar: {
        path: targetSidecar,
        backupPath: backupSidecar,
        existed: existsSync(targetSidecar),
        buffer: existsSync(targetSidecar) ? readFileSync(targetSidecar) : null,
      },
    };

    mkdirSync(tmpBackup, { recursive: true });
    if (initialTargetState.coreApi.existed) {
      cpSync(targetApiDir, backupCoreApi, { recursive: true });
      if (!areDirectoriesEqual(targetApiDir, backupCoreApi)) {
        console.error('[api:sync] ERROR: Backup verification failed for coreApi directory.');
        process.exitCode = 1;
        return;
      }
    }
    if (initialTargetState.errorCodes.existed) {
      cpSync(targetErrorCodes, backupErrorCodes);
      if (!areFilesEqual(targetErrorCodes, backupErrorCodes)) {
        console.error('[api:sync] ERROR: Backup verification failed for api-error-codes.ts.');
        process.exitCode = 1;
        return;
      }
    }
    if (initialTargetState.schema.existed) {
      cpSync(targetSchema, backupSchema);
      if (!areFilesEqual(targetSchema, backupSchema)) {
        console.error('[api:sync] ERROR: Backup verification failed for openapi.json.');
        process.exitCode = 1;
        return;
      }
    }
    if (initialTargetState.sidecar.existed) {
      cpSync(targetSidecar, backupSidecar);
      if (!areFilesEqual(targetSidecar, backupSidecar)) {
        console.error('[api:sync] ERROR: Backup verification failed for openapi.json.sha256.');
        process.exitCode = 1;
        return;
      }
    }

    let swapError = null;
    try {
      if (process.env.__TEST_INJECT_SWAP_ERROR__ === 'before_replacement') {
        throw new Error('Injected swap failure before any target written');
      }

      // Order of replacement: core/api -> api-error-codes.ts -> openapi.json -> sidecar (written last)
      rmSync(targetApiDir, { recursive: true, force: true });
      mkdirSync(targetApiDir, { recursive: true });
      cpSync(tmpOutput, targetApiDir, { recursive: true });

      if (process.env.__TEST_INJECT_SWAP_ERROR__ === 'after_core_api') {
        throw new Error('Injected swap failure after writing coreApi');
      }

      mkdirSync(dirname(targetErrorCodes), { recursive: true });
      writeFileSync(targetErrorCodes, readFileSync(tmpErrorCodes));

      if (process.env.__TEST_INJECT_SWAP_ERROR__ === 'after_error_codes') {
        throw new Error('Injected swap failure after writing error codes');
      }

      mkdirSync(resolve(REPO_ROOT, 'openapi'), { recursive: true });
      writeFileSync(targetSchema, sourceBuffer);

      if (process.env.__TEST_INJECT_SWAP_ERROR__ === 'after_schema') {
        throw new Error('Injected swap failure after writing schema');
      }

      if (process.env.__TEST_INJECT_SWAP_ERROR__ === 'during_sidecar') {
        writeFileSync(targetSidecar, 'partial_sidecar_corrupted_hash\n', 'utf8');
        throw new Error('Injected swap failure during writing sidecar');
      }

      const hashLower = hash.toLowerCase();
      writeFileSync(targetSidecar, `${hashLower}\n`, 'utf8');

      if (process.env.__TEST_INJECT_SWAP_ERROR__ === 'after_sidecar') {
        throw new Error('Injected swap failure after writing sidecar');
      }
    } catch (err) {
      swapError = err;
    }

    if (swapError) {
      console.error(
        `[api:sync] Replacement failed (${swapError.message}). Initiating target-by-target rollback...`,
      );

      // Independent restoration for each target
      // Target 1: coreApi
      let coreApiRestored = false;
      try {
        if (process.env.__TEST_INJECT_RESTORE_ERROR__ === 'core_api') {
          throw new Error('Injected restore failure for coreApi');
        }
        if (initialTargetState.coreApi.existed) {
          rmSync(targetApiDir, { recursive: true, force: true });
          if (process.env.__TEST_INJECT_RESTORE_MUTATION__ === 'core_api_empty_dir') {
            mkdirSync(targetApiDir, { recursive: true });
          } else if (process.env.__TEST_INJECT_RESTORE_MUTATION__ === 'core_api_corrupted_bytes') {
            cpSync(backupCoreApi, targetApiDir, { recursive: true });
            const allFiles = getRelativeFileList(targetApiDir);
            if (allFiles.length > 0) {
              writeFileSync(
                join(targetApiDir, allFiles[0]),
                '// corrupted bytes mutation\n',
                'utf8',
              );
            }
          } else {
            cpSync(backupCoreApi, targetApiDir, { recursive: true });
          }
          coreApiRestored = areDirectoriesEqual(backupCoreApi, targetApiDir);
        } else {
          rmSync(targetApiDir, { recursive: true, force: true });
          coreApiRestored = !existsSync(targetApiDir);
        }
      } catch (restoreErr) {
        console.error(`[api:sync] Error restoring ${targetApiDir}: ${restoreErr.message}`);
        coreApiRestored = false;
      }

      // Target 2: errorCodes
      let errorCodesRestored = false;
      try {
        if (process.env.__TEST_INJECT_RESTORE_ERROR__ === 'error_codes') {
          throw new Error('Injected restore failure for error codes');
        }
        if (initialTargetState.errorCodes.existed) {
          if (
            existsSync(targetErrorCodes) &&
            readFileSync(targetErrorCodes).equals(initialTargetState.errorCodes.buffer)
          ) {
            errorCodesRestored = true;
          } else {
            writeFileSync(targetErrorCodes, initialTargetState.errorCodes.buffer);
            errorCodesRestored =
              existsSync(targetErrorCodes) &&
              readFileSync(targetErrorCodes).equals(initialTargetState.errorCodes.buffer);
          }
        } else {
          if (existsSync(targetErrorCodes)) {
            rmSync(targetErrorCodes, { force: true });
          }
          errorCodesRestored = !existsSync(targetErrorCodes);
        }
      } catch (restoreErr) {
        console.error(`[api:sync] Error restoring ${targetErrorCodes}: ${restoreErr.message}`);
        errorCodesRestored = false;
      }

      // Target 3: schema
      let schemaRestored = false;
      try {
        if (process.env.__TEST_INJECT_RESTORE_ERROR__ === 'schema') {
          throw new Error('Injected restore failure for schema');
        }
        if (initialTargetState.schema.existed) {
          if (
            existsSync(targetSchema) &&
            readFileSync(targetSchema).equals(initialTargetState.schema.buffer)
          ) {
            schemaRestored = true;
          } else {
            writeFileSync(targetSchema, initialTargetState.schema.buffer);
            schemaRestored =
              existsSync(targetSchema) &&
              readFileSync(targetSchema).equals(initialTargetState.schema.buffer);
          }
        } else {
          if (existsSync(targetSchema)) {
            rmSync(targetSchema, { force: true });
          }
          schemaRestored = !existsSync(targetSchema);
        }
      } catch (restoreErr) {
        console.error(`[api:sync] Error restoring ${targetSchema}: ${restoreErr.message}`);
        schemaRestored = false;
      }

      // Target 4: sidecar
      let sidecarRestored = false;
      try {
        if (process.env.__TEST_INJECT_RESTORE_ERROR__ === 'sidecar') {
          throw new Error('Injected restore failure for sidecar');
        }
        if (initialTargetState.sidecar.existed) {
          if (
            existsSync(targetSidecar) &&
            readFileSync(targetSidecar).equals(initialTargetState.sidecar.buffer)
          ) {
            sidecarRestored = true;
          } else {
            writeFileSync(targetSidecar, initialTargetState.sidecar.buffer);
            sidecarRestored =
              existsSync(targetSidecar) &&
              readFileSync(targetSidecar).equals(initialTargetState.sidecar.buffer);
          }
        } else {
          if (existsSync(targetSidecar)) {
            rmSync(targetSidecar, { force: true });
          }
          sidecarRestored = !existsSync(targetSidecar);
        }
      } catch (restoreErr) {
        console.error(`[api:sync] Error restoring ${targetSidecar}: ${restoreErr.message}`);
        sidecarRestored = false;
      }

      const unrecovered = [];
      if (!coreApiRestored) {
        unrecovered.push({ target: targetApiDir, rescuePath: backupCoreApi });
      }
      if (!errorCodesRestored) {
        unrecovered.push({ target: targetErrorCodes, rescuePath: backupErrorCodes });
      }
      if (!schemaRestored) {
        unrecovered.push({ target: targetSchema, rescuePath: backupSchema });
      }
      if (!sidecarRestored) {
        unrecovered.push({ target: targetSidecar, rescuePath: backupSidecar });
      }

      if (unrecovered.length > 0) {
        hasUnresolvedBackup = true;
        console.error(
          '[api:sync] ERROR: Rollback INCOMPLETE. The following target(s) could not be restored to initial state:',
        );
        for (const item of unrecovered) {
          console.error(`  - Target: ${item.target} (Rescue backup: ${item.rescuePath})`);
        }
        console.error(`[api:sync] Rescue backup directory retained at: ${tmpBackup}`);
        process.exitCode = 1;
        return;
      }

      console.error(
        '[api:sync] Rollback verified: All target paths successfully restored to initial state.',
      );
      rmSync(tmpBackup, { recursive: true, force: true });
      process.exitCode = 1;
      return;
    }

    // Replacement successful, clean up backup directory
    rmSync(tmpBackup, { recursive: true, force: true });

    const modelsCount = countFiles(join(targetApiDir, 'models'));
    const functionsCount =
      countFiles(join(targetApiDir, 'functions')) + countFiles(join(targetApiDir, 'fn'));
    const totalTsCount = countFiles(targetApiDir);

    console.log(
      `[api:sync] Generated: ${modelsCount} models, ${functionsCount} functions (${totalTsCount} total .ts files)`,
    );
    console.log(`[api:sync] Generated TypeScript error codes at: ${targetErrorCodes}`);
    console.log(`[api:sync] SHA-256: ${hash}`);
  } finally {
    rmSync(tmpInput, { force: true });
    rmSync(tmpOutput, { recursive: true, force: true });
    rmSync(tmpErrorCodes, { force: true });
    if (!hasUnresolvedBackup) {
      rmSync(tmpDir, { recursive: true, force: true });
    }
  }
}

main().catch((err) => {
  console.error(err.message);
  process.exitCode = 1;
});
