import { spawnSync } from 'node:child_process';
import { lstatSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const REPO_ROOT = resolve(__dirname, '..');
const NG_CLI_REL_PATH = 'node_modules/@angular/cli/bin/ng.js';

export const BROWSER_SPECS = Object.freeze([
  'src/app/layout/sidebar/sidebar-truncation.browser.spec.ts',
  'src/app/features/supplies/output-contracts/contract-workspace-layout.browser.spec.ts',
  'src/app/layout/paginated-page-layout.browser.spec.ts',
  'src/app/features/orchard-management/orchard-map/orchard-map-workspace.spec.ts',
  'src/app/features/orchard-management/orchard-map/components/map-editor.spec.ts',
  'src/app/features/orchard-management/orchard-map/components/planting-row-line.controller.spec.ts',
  'src/app/features/orchard-management/orchard-map/presenters/boundary-panel.presenter.spec.ts',
  'src/app/features/orchard-management/orchard-map/presenters/zone-panel.presenter.spec.ts',
  'src/app/features/orchard-management/orchard-map/presenters/row-panel.presenter.spec.ts',
  'src/app/features/orchard-management/orchard-map/workspace-transition.gate.spec.ts',
  'src/app/features/orchard-management/orchard-map/utils/orchard-geo.util.spec.ts',
  'src/app/features/orchard-management/orchard-map/geometry-error-format.pipe.spec.ts',
]);

const CHROME_CANDIDATES_BY_PLATFORM = Object.freeze({
  linux: [
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ],
  win32: [
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  ],
  darwin: ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'],
});

const PASSTHROUGH_FLAG_PREFIXES = Object.freeze([
  '--include',
  '--exclude',
  '--browsers',
  '--filter',
  '--list-tests',
  '--help',
  '-h',
  '--version',
]);

/**
 * Checks whether a path exists as a regular non-symlink file.
 *
 * @param {string} filePath - Filesystem path to inspect.
 * @returns {boolean} True when the path is a regular file and not a symlink.
 */
function isRegularNonSymlinkFile(filePath) {
  if (typeof filePath !== 'string' || filePath.length === 0) {
    return false;
  }
  try {
    const stat = lstatSync(filePath);
    return stat.isFile() && !stat.isSymbolicLink();
  } catch {
    return false;
  }
}

/**
 * Normalizes a process runner result to a numeric exit code.
 *
 * @param {number | { status?: number | null } | null | undefined} result - Runner return value.
 * @returns {number} Exit code, defaulting to 1 when unavailable.
 */
function normalizeExitCode(result) {
  if (typeof result === 'number') {
    return result;
  }
  if (result && typeof result.status === 'number') {
    return result.status;
  }
  return 1;
}

/**
 * Invokes a child process synchronously while inheriting stdio.
 *
 * @param {string} command - Executable path to invoke.
 * @param {string[]} args - Argument list passed to the executable.
 * @param {{ cwd?: string; env?: NodeJS.ProcessEnv }} options - Spawn options.
 * @returns {number} Child process exit code.
 */
function defaultRunner(command, args, options) {
  const result = spawnSync(command, args, {
    stdio: 'inherit',
    cwd: options.cwd,
    env: options.env,
  });
  if (result.error) {
    console.error(`[run-unit-tests] Failed to execute ${command}:`, result.error);
    return 1;
  }
  return typeof result.status === 'number' ? result.status : 1;
}

/**
 * Determines whether CLI arguments should pass directly through to `ng test`
 * instead of executing the dual-lane full non-watch suite.
 *
 * @param {readonly string[]} cliArgs - CLI arguments forwarded after `ng test`.
 * @returns {boolean} True when passthrough mode must be used.
 */
export function isPassthroughRun(cliArgs) {
  if (!Array.isArray(cliArgs) || !cliArgs.includes('--watch=false')) {
    return true;
  }
  for (const arg of cliArgs) {
    if (typeof arg !== 'string' || !arg.startsWith('-')) {
      return true;
    }
    if (PASSTHROUGH_FLAG_PREFIXES.some((prefix) => arg.startsWith(prefix))) {
      return true;
    }
  }
  return false;
}

/**
 * Resolves a regular non-symlink Chrome/Chromium executable path from `env.CHROME_BIN`
 * or standard platform installation paths without downloading browsers.
 *
 * @param {NodeJS.ProcessEnv} [env=process.env] - Environment variables object.
 * @param {string} [platform=process.platform] - Target Node platform identifier.
 * @param {(filePath: string) => boolean} [isRegularFileFn=isRegularNonSymlinkFile] - File predicate.
 * @returns {string} Verified Chrome/Chromium executable path.
 */
export function resolveChromeBinary(
  env = process.env,
  platform = process.platform,
  isRegularFileFn = isRegularNonSymlinkFile,
) {
  const configuredBin = typeof env?.CHROME_BIN === 'string' ? env.CHROME_BIN.trim() : '';
  if (configuredBin.length > 0) {
    if (!isRegularFileFn(configuredBin)) {
      throw new Error(`CHROME_BIN does not point to a regular non-symlink file: ${configuredBin}`);
    }
    return configuredBin;
  }

  const candidates = CHROME_CANDIDATES_BY_PLATFORM[platform] ?? [];
  for (const candidate of candidates) {
    if (isRegularFileFn(candidate)) {
      return candidate;
    }
  }

  throw new Error(
    `No Chrome/Chromium regular non-symlink executable found for platform "${platform}". Set CHROME_BIN to a valid executable path.`,
  );
}

/**
 * Runs Angular unit tests either in passthrough mode or as the dual-lane
 * (jsdom + ChromiumHeadless) non-watch suite.
 *
 * @param {object} [options={}] - Runner configuration.
 * @param {readonly string[]} [options.cliArgs=[]] - CLI flags forwarded to Angular CLI.
 * @param {NodeJS.ProcessEnv} [options.env=process.env] - Environment variables.
 * @param {string} [options.platform=process.platform] - Target Node platform identifier.
 * @param {string} [options.repoRoot=REPO_ROOT] - Repository root directory.
 * @param {(command: string, args: string[], options: { cwd?: string; env?: NodeJS.ProcessEnv }) => number | { status?: number | null }} [options.runner=defaultRunner] - Process execution callback.
 * @param {(filePath: string) => boolean} [options.isRegularFileFn=isRegularNonSymlinkFile] - Regular non-symlink file predicate.
 * @returns {number} Final process exit code.
 */
export function runUnitTests({
  cliArgs = [],
  env = process.env,
  platform = process.platform,
  repoRoot = REPO_ROOT,
  runner = defaultRunner,
  isRegularFileFn = isRegularNonSymlinkFile,
} = {}) {
  const ngCliPath = resolve(repoRoot, NG_CLI_REL_PATH);
  if (!isRegularFileFn(ngCliPath)) {
    console.error(`[run-unit-tests] Angular CLI binary not found as regular file: ${ngCliPath}`);
    return 1;
  }

  if (isPassthroughRun(cliArgs)) {
    return normalizeExitCode(
      runner(process.execPath, [ngCliPath, 'test', ...cliArgs], {
        cwd: repoRoot,
        env: { ...env, NG_CLI_ANALYTICS: 'false' },
      }),
    );
  }

  for (const specRelPath of BROWSER_SPECS) {
    const specAbsPath = resolve(repoRoot, specRelPath);
    if (!isRegularFileFn(specAbsPath)) {
      console.error(`[run-unit-tests] Missing required browser spec file: ${specAbsPath}`);
      return 1;
    }
  }

  let chromeBin;
  try {
    chromeBin = resolveChromeBinary(env, platform, isRegularFileFn);
  } catch (error) {
    console.error(`[run-unit-tests] ${error instanceof Error ? error.message : String(error)}`);
    return 1;
  }

  const pass1Args = [
    ngCliPath,
    'test',
    ...cliArgs,
    ...BROWSER_SPECS.map((spec) => `--exclude=${spec}`),
  ];
  console.log('[run-unit-tests] Pass 1/2: Running jsdom unit test lane...');
  const pass1Code = normalizeExitCode(
    runner(process.execPath, pass1Args, {
      cwd: repoRoot,
      env: { ...env, NG_CLI_ANALYTICS: 'false' },
    }),
  );
  if (pass1Code !== 0) {
    console.error(`[run-unit-tests] Pass 1 (jsdom) failed with exit code ${pass1Code}.`);
    return pass1Code;
  }

  const pass2Args = [
    ngCliPath,
    'test',
    ...cliArgs,
    '--browsers=ChromiumHeadless',
    ...BROWSER_SPECS.map((spec) => `--include=${spec}`),
  ];
  console.log('[run-unit-tests] Pass 2/2: Running ChromiumHeadless browser test lane...');
  const pass2Code = normalizeExitCode(
    runner(process.execPath, pass2Args, {
      cwd: repoRoot,
      env: { ...env, CHROME_BIN: chromeBin, NG_CLI_ANALYTICS: 'false' },
    }),
  );
  if (pass2Code !== 0) {
    console.error(`[run-unit-tests] Pass 2 (ChromiumHeadless) failed with exit code ${pass2Code}.`);
  }
  return pass2Code;
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const exitCode = runUnitTests({
    cliArgs: process.argv.slice(2),
    env: process.env,
    platform: process.platform,
    repoRoot: REPO_ROOT,
  });
  process.exit(exitCode);
}
