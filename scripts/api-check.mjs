import { createHash } from 'node:crypto';
import { Buffer } from 'node:buffer';
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync, rmSync, existsSync, readdirSync } from 'node:fs';
import { resolve, join, relative, dirname } from 'node:path';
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
 * Recursively retrieves all relative file paths inside a directory.
 *
 * @param {string} dir - Directory to scan.
 * @param {string} baseDir - Base root directory for computing relative paths.
 * @returns {string[]} Array of normalized relative file paths.
 */
function getAllFiles(dir, baseDir = dir) {
  if (!existsSync(dir)) return [];
  const entries = readdirSync(dir, { withFileTypes: true });
  let files = [];
  for (const entry of entries) {
    const fullPath = join(dir, entry.name);
    if (entry.isDirectory()) {
      files = files.concat(getAllFiles(fullPath, baseDir));
    } else if (entry.isFile()) {
      files.push(relative(baseDir, fullPath).replace(/\\/g, '/'));
    }
  }
  return files;
}

/**
 * Computes a deterministic SHA-256 fingerprint for a file or directory.
 * Returns 'ABSENT' if the target does not exist.
 *
 * @param {string} targetPath - Absolute path to file or directory.
 * @param {boolean} isDir - Whether the target is a directory.
 * @returns {string} SHA-256 hex digest or 'ABSENT'.
 */
function getTargetFingerprint(targetPath, isDir = false) {
  if (!existsSync(targetPath)) return 'ABSENT';
  if (isDir) {
    const files = getAllFiles(targetPath);
    files.sort();
    const hash = createHash('sha256');
    for (const f of files) {
      hash.update(f);
      hash.update(readFileSync(join(targetPath, f)));
    }
    return hash.digest('hex');
  }
  return createHash('sha256').update(readFileSync(targetPath)).digest('hex');
}

/**
 * Main execution function for OpenAPI contract verification.
 * Verifies that OpenAPI copy and sidecar match backend source, regenerates client code in temp
 * directory to verify zero code drift, and regenerates error codes to detect drift in api-error-codes.ts.
 * Verifies read-only status by asserting target hashes before and after check are strictly identical.
 */
async function main() {
  let hasDrift = false;
  const sourcePath = getSourcePath();
  const isCustomSource = Boolean(process.env.OPENAPI_SOURCE);

  console.log(`[api:check] Checking OpenAPI source: ${sourcePath}`);

  if (isCustomSource && !existsSync(sourcePath)) {
    console.error(`[api:check] FAIL: OPENAPI_SOURCE file does not exist at ${sourcePath}`);
    process.exitCode = 1;
    return;
  }

  const copyPath = resolve(REPO_ROOT, 'openapi/openapi.json');
  const sidecarPath = resolve(REPO_ROOT, 'openapi/openapi.json.sha256');
  const targetApiDir = resolve(REPO_ROOT, 'src/app/core/api');
  const targetErrorCodes = resolve(REPO_ROOT, 'src/app/core/http/api-error-codes.ts');

  // Record initial fingerprints immediately to verify read-only behavior unconditionally across all targets
  const beforeFingerprints = {
    schema: getTargetFingerprint(copyPath),
    sidecar: getTargetFingerprint(sidecarPath),
    coreApi: getTargetFingerprint(targetApiDir, true),
    errorCodes: getTargetFingerprint(targetErrorCodes),
  };

  function assertReadOnly() {
    const afterFingerprints = {
      schema: getTargetFingerprint(copyPath),
      sidecar: getTargetFingerprint(sidecarPath),
      coreApi: getTargetFingerprint(targetApiDir, true),
      errorCodes: getTargetFingerprint(targetErrorCodes),
    };

    for (const [key, bHash] of Object.entries(beforeFingerprints)) {
      const aHash = afterFingerprints[key];
      if (bHash !== aHash) {
        console.error(
          `[api:check] FAIL: Read-only violation! Target ${key} was modified during check (${bHash} -> ${aHash})`,
        );
        hasDrift = true;
      }
    }
  }

  try {
    if (!existsSync(copyPath) || !existsSync(sidecarPath) || !existsSync(targetApiDir)) {
      console.error(
        '[api:check] FAIL: Missing openapi/openapi.json, sidecar, or src/app/core/api!',
      );
      hasDrift = true;
      return;
    }

    // 1. Check Source vs Copy
    let copyBuffer;
    try {
      copyBuffer = readFileSync(copyPath);
    } catch (error) {
      console.error(`[api:check] Error reading openapi/openapi.json: ${error.message}`);
      hasDrift = true;
      return;
    }

    // Strict JSON syntax check on copy buffer before regeneration
    try {
      const parsed = JSON.parse(copyBuffer.toString('utf8'));
      if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
        console.error('[api:check] FAIL: openapi/openapi.json is not a valid non-null JSON object');
        hasDrift = true;
        return;
      }
    } catch (error) {
      console.error(`[api:check] FAIL: openapi/openapi.json is not valid JSON: ${error.message}`);
      hasDrift = true;
      return;
    }

    const copyHash = createHash('sha256').update(copyBuffer).digest('hex').toUpperCase();

    if (existsSync(sourcePath)) {
      try {
        const sourceBuffer = readFileSync(sourcePath);
        // Validate JSON syntax for BE source
        JSON.parse(sourceBuffer.toString('utf8'));
        const sourceHash = createHash('sha256').update(sourceBuffer).digest('hex').toUpperCase();
        if (sourceHash === copyHash) {
          console.log(`[api:check] BE source check: MATCH (${sourceHash})`);
        } else {
          console.error(`[api:check] BE source check: DRIFT (${sourceHash} != ${copyHash})`);
          hasDrift = true;
        }
      } catch (error) {
        console.error(`[api:check] BE source check: FAIL (${error.message})`);
        hasDrift = true;
      }
    } else {
      console.log('[api:check] BE source check: SKIPPED (BE source file not found)');
    }

    // 2. Check Sidecar vs Copy
    try {
      const sidecarHash = readFileSync(sidecarPath, 'utf8').trim().toUpperCase();
      if (sidecarHash === copyHash) {
        console.log(`[api:check] Sidecar hash: MATCH (${sidecarHash})`);
      } else {
        console.error(`[api:check] Sidecar hash: MISMATCH (${sidecarHash} != ${copyHash})`);
        hasDrift = true;
      }
    } catch (error) {
      console.error(`[api:check] Sidecar hash: FAIL (${error.message})`);
      hasDrift = true;
    }

    // 3. Check Code Output Drift (ng-openapi-gen and api-error-codes.ts)
    const tmpDir = resolve(REPO_ROOT, 'node_modules/.tmp-api-check');
    const tmpInput = join(tmpDir, 'input.json');
    const tmpOutput = join(tmpDir, 'output');
    const tmpErrorCodes = join(tmpDir, 'api-error-codes.ts');

    rmSync(tmpDir, { recursive: true, force: true });
    mkdirSync(tmpDir, { recursive: true });

    try {
      writeFileSync(tmpInput, copyBuffer);

      // 3.1 Check ng-openapi-gen drift
      const binScript = resolve(REPO_ROOT, 'node_modules/ng-openapi-gen/lib/index.js');
      const genResult = spawnSync(
        process.execPath,
        [binScript, '-i', tmpInput, '-o', tmpOutput, '-c', 'ng-openapi-gen.json'],
        {
          cwd: REPO_ROOT,
          encoding: 'utf8',
          stdio: 'pipe',
        },
      );

      if (genResult.status !== 0) {
        console.error(
          `[api:check] Generator in temp folder failed with exit code ${genResult.status}`,
        );
        hasDrift = true;
      } else {
        const generatedFiles = new Set(getAllFiles(tmpOutput));
        const existingFiles = new Set(getAllFiles(targetApiDir));

        const missingFiles = [];
        const extraFiles = [];
        const modifiedFiles = [];

        for (const file of generatedFiles) {
          if (!existingFiles.has(file)) {
            missingFiles.push(file);
          } else {
            const genBuf = readFileSync(join(tmpOutput, file));
            const existBuf = readFileSync(join(targetApiDir, file));
            if (!genBuf.equals(existBuf)) {
              modifiedFiles.push(file);
            }
          }
        }

        for (const file of existingFiles) {
          if (!generatedFiles.has(file)) {
            extraFiles.push(file);
          }
        }

        if (missingFiles.length > 0) {
          console.error(
            `[api:check] DRIFT - Missing files in src/app/core/api (${missingFiles.length}):`,
            missingFiles,
          );
          hasDrift = true;
        }
        if (extraFiles.length > 0) {
          console.error(
            `[api:check] DRIFT - Extra files in src/app/core/api (${extraFiles.length}):`,
            extraFiles,
          );
          hasDrift = true;
        }
        if (modifiedFiles.length > 0) {
          console.error(
            `[api:check] DRIFT - Modified files in src/app/core/api (${modifiedFiles.length}):`,
            modifiedFiles,
          );
          hasDrift = true;
        }
      }

      // 3.2 Check api-error-codes.ts drift by raw byte comparison
      try {
        const generatedErrorCodes = generateErrorCodesSource(copyBuffer);
        const generatedBuffer = Buffer.from(generatedErrorCodes, 'utf8');
        writeFileSync(tmpErrorCodes, generatedBuffer);

        if (!existsSync(targetErrorCodes)) {
          console.error('[api:check] DRIFT - Missing file: src/app/core/http/api-error-codes.ts');
          hasDrift = true;
        } else {
          const existingBuffer = readFileSync(targetErrorCodes);
          if (!existingBuffer.equals(generatedBuffer)) {
            console.error(
              '[api:check] DRIFT - Modified file: src/app/core/http/api-error-codes.ts',
            );
            hasDrift = true;
          }
        }
      } catch (err) {
        console.error(
          `[api:check] DRIFT - Error generating error codes in temp directory: ${err.message}`,
        );
        hasDrift = true;
      }
    } finally {
      rmSync(tmpDir, { recursive: true, force: true });
    }
  } finally {
    // 4. Assert read-only invariant unconditionally across all four targets
    assertReadOnly();

    if (hasDrift) {
      console.error('[api:check] CHECK COMPLETE: DRIFT / FAIL DETECTED');
      process.exitCode = 1;
    } else {
      console.log('[api:check] CHECK COMPLETE: GREEN (0 DRIFT)');
    }
  }
}

main().catch((err) => {
  console.error(err.message);
  process.exitCode = 1;
});
