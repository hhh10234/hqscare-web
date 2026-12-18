import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { lstatSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  BROWSER_SPECS,
  isPassthroughRun,
  resolveChromeBinary,
  runUnitTests,
} from './run-unit-tests.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const REPO_ROOT = resolve(__dirname, '..');

/**
 * Creates a file predicate returning true only for paths in the provided set.
 *
 * @param {Iterable<string>} allowedPaths - Paths treated as regular non-symlink files.
 * @returns {(filePath: string) => boolean} Predicate function for unit testing.
 */
function makeRegularFileSet(allowedPaths) {
  const set = new Set(allowedPaths);
  return (filePath) => set.has(filePath);
}

/**
 * Builds the default set of regular files required for full dual-lane execution.
 *
 * @param {string} repoRoot - Repository root path.
 * @param {string} chromePath - Valid Chrome executable path to include.
 * @returns {Set<string>} Set containing ng.js, all 10 browser specs, and Chrome.
 */
function createRequiredFilesSet(repoRoot, chromePath) {
  const files = new Set([
    resolve(repoRoot, 'node_modules/@angular/cli/bin/ng.js'),
    ...BROWSER_SPECS.map((spec) => resolve(repoRoot, spec)),
  ]);
  if (chromePath) {
    files.add(chromePath);
  }
  return files;
}

describe('run-unit-tests', () => {
  describe('BROWSER_SPECS', () => {
    it('should contain the exact 10 browser specs and all 10 must exist on disk as regular non-symlink files', () => {
      assert.equal(BROWSER_SPECS.length, 10);
      for (const relPath of BROWSER_SPECS) {
        const absPath = resolve(REPO_ROOT, relPath);
        const stat = lstatSync(absPath);
        assert.equal(stat.isFile(), true, `Expected regular file: ${relPath}`);
        assert.equal(stat.isSymbolicLink(), false, `Expected non-symlink file: ${relPath}`);
      }
    });
  });

  describe('isPassthroughRun', () => {
    it('should return false only for full non-watch invocations without targeted flags or positional args', () => {
      assert.equal(isPassthroughRun(['--watch=false']), false);
      assert.equal(isPassthroughRun(['--watch=false', '--no-progress']), false);
    });

    it('should return true for watch mode, targeted flags, info flags, and positional paths', () => {
      assert.equal(isPassthroughRun([]), true);
      assert.equal(isPassthroughRun(['--watch']), true);
      assert.equal(isPassthroughRun(['--watch=false', '--include=src/app/app.spec.ts']), true);
      assert.equal(isPassthroughRun(['--watch=false', '--include', 'src/app/app.spec.ts']), true);
      assert.equal(isPassthroughRun(['--watch=false', '--exclude=foo.spec.ts']), true);
      assert.equal(isPassthroughRun(['--watch=false', '--browsers=ChromiumHeadless']), true);
      assert.equal(isPassthroughRun(['--watch=false', '--filter=Orchard']), true);
      assert.equal(isPassthroughRun(['--watch=false', '--list-tests']), true);
      assert.equal(isPassthroughRun(['--watch=false', '--help']), true);
      assert.equal(isPassthroughRun(['--watch=false', '-h']), true);
      assert.equal(isPassthroughRun(['--watch=false', '--version']), true);
      assert.equal(isPassthroughRun(['--watch=false', 'src/app/app.spec.ts']), true);
    });
  });

  describe('resolveChromeBinary', () => {
    it('should return explicit CHROME_BIN when it points to a regular non-symlink file', () => {
      const customPath = '/custom/chrome/bin';
      const resolved = resolveChromeBinary(
        { CHROME_BIN: customPath },
        'linux',
        makeRegularFileSet([customPath]),
      );
      assert.equal(resolved, customPath);
    });

    it('should throw explicitly when CHROME_BIN is invalid and never fall back to platform paths', () => {
      assert.throws(
        () =>
          resolveChromeBinary(
            { CHROME_BIN: '/invalid/chrome' },
            'linux',
            makeRegularFileSet(['/usr/bin/google-chrome']),
          ),
        /CHROME_BIN does not point to a regular non-symlink file/,
      );
    });

    it('should resolve platform candidate binaries when CHROME_BIN is unset', () => {
      assert.equal(
        resolveChromeBinary({}, 'linux', makeRegularFileSet(['/usr/bin/chromium'])),
        '/usr/bin/chromium',
      );
      assert.equal(
        resolveChromeBinary(
          {},
          'win32',
          makeRegularFileSet(['C:/Program Files/Google/Chrome/Application/chrome.exe']),
        ),
        'C:/Program Files/Google/Chrome/Application/chrome.exe',
      );
      assert.equal(
        resolveChromeBinary(
          {},
          'darwin',
          makeRegularFileSet(['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome']),
        ),
        '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      );
    });

    it('should throw when no platform Chrome binary exists', () => {
      assert.throws(
        () => resolveChromeBinary({}, 'linux', makeRegularFileSet([])),
        /No Chrome\/Chromium regular non-symlink executable found/,
      );
    });
  });

  describe('runUnitTests', () => {
    it('should execute Pass 1 jsdom (--exclude x10) then Pass 2 ChromiumHeadless (--include x10 + CHROME_BIN)', () => {
      const chromePath = '/usr/bin/google-chrome';
      const files = createRequiredFilesSet(REPO_ROOT, chromePath);
      const calls = [];
      const result = runUnitTests({
        cliArgs: ['--watch=false'],
        env: {},
        platform: 'linux',
        repoRoot: REPO_ROOT,
        isRegularFileFn: makeRegularFileSet(files),
        runner: (command, args, options) => {
          calls.push({ command, args, options });
          return 0;
        },
      });

      assert.equal(result, 0);
      assert.equal(calls.length, 2);

      const expectedNgCli = resolve(REPO_ROOT, 'node_modules/@angular/cli/bin/ng.js');
      assert.equal(calls[0].command, process.execPath);
      assert.deepEqual(calls[0].args, [
        expectedNgCli,
        'test',
        '--watch=false',
        ...BROWSER_SPECS.map((spec) => `--exclude=${spec}`),
      ]);
      assert.equal(calls[0].options.env.NG_CLI_ANALYTICS, 'false');
      assert.equal(calls[0].options.env.CHROME_BIN, undefined);

      assert.equal(calls[1].command, process.execPath);
      assert.deepEqual(calls[1].args, [
        expectedNgCli,
        'test',
        '--watch=false',
        '--browsers=ChromiumHeadless',
        ...BROWSER_SPECS.map((spec) => `--include=${spec}`),
      ]);
      assert.equal(calls[1].options.env.NG_CLI_ANALYTICS, 'false');
      assert.equal(calls[1].options.env.CHROME_BIN, chromePath);
    });

    it('should short-circuit and skip Pass 2 when Pass 1 fails', () => {
      const chromePath = '/usr/bin/google-chrome';
      const files = createRequiredFilesSet(REPO_ROOT, chromePath);
      const calls = [];
      const result = runUnitTests({
        cliArgs: ['--watch=false'],
        env: {},
        platform: 'linux',
        repoRoot: REPO_ROOT,
        isRegularFileFn: makeRegularFileSet(files),
        runner: (command, args, options) => {
          calls.push({ command, args, options });
          return 1;
        },
      });

      assert.equal(result, 1);
      assert.equal(calls.length, 1);
    });

    it('should propagate non-zero exit code when Pass 2 fails', () => {
      const chromePath = '/usr/bin/google-chrome';
      const files = createRequiredFilesSet(REPO_ROOT, chromePath);
      const calls = [];
      const result = runUnitTests({
        cliArgs: ['--watch=false'],
        env: {},
        platform: 'linux',
        repoRoot: REPO_ROOT,
        isRegularFileFn: makeRegularFileSet(files),
        runner: (command, args, options) => {
          calls.push({ command, args, options });
          return calls.length === 1 ? 0 : 2;
        },
      });

      assert.equal(result, 2);
      assert.equal(calls.length, 2);
    });

    it('should fail with exit code 1 without running tests when a required browser spec is missing', () => {
      const chromePath = '/usr/bin/google-chrome';
      const files = createRequiredFilesSet(REPO_ROOT, chromePath);
      files.delete(resolve(REPO_ROOT, BROWSER_SPECS[0]));
      const calls = [];
      const result = runUnitTests({
        cliArgs: ['--watch=false'],
        env: {},
        platform: 'linux',
        repoRoot: REPO_ROOT,
        isRegularFileFn: makeRegularFileSet(files),
        runner: (command, args, options) => {
          calls.push({ command, args, options });
          return 0;
        },
      });

      assert.equal(result, 1);
      assert.equal(calls.length, 0);
    });

    it('should fail with exit code 1 without running tests when Chrome binary is missing', () => {
      const files = createRequiredFilesSet(REPO_ROOT, '');
      const calls = [];
      const result = runUnitTests({
        cliArgs: ['--watch=false'],
        env: {},
        platform: 'linux',
        repoRoot: REPO_ROOT,
        isRegularFileFn: makeRegularFileSet(files),
        runner: (command, args, options) => {
          calls.push({ command, args, options });
          return 0;
        },
      });

      assert.equal(result, 1);
      assert.equal(calls.length, 0);
    });

    it('should forward arguments 1:1 to ng test in passthrough mode', () => {
      const files = new Set([resolve(REPO_ROOT, 'node_modules/@angular/cli/bin/ng.js')]);
      const calls = [];
      const result = runUnitTests({
        cliArgs: ['--watch=false', '--include=src/app/app.spec.ts'],
        env: {},
        platform: 'linux',
        repoRoot: REPO_ROOT,
        isRegularFileFn: makeRegularFileSet(files),
        runner: (command, args, options) => {
          calls.push({ command, args, options });
          return 0;
        },
      });

      assert.equal(result, 0);
      assert.equal(calls.length, 1);
      assert.deepEqual(calls[0].args, [
        resolve(REPO_ROOT, 'node_modules/@angular/cli/bin/ng.js'),
        'test',
        '--watch=false',
        '--include=src/app/app.spec.ts',
      ]);
    });
  });
});
