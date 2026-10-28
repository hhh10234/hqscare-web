import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

// Parse arguments
let lockfilePath = 'package-lock.json';
const args = process.argv.slice(2);
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--lockfile' && args[i + 1]) {
    lockfilePath = args[i + 1];
    i++;
  }
}

const resolvedPath = resolve(process.cwd(), lockfilePath);
if (!existsSync(resolvedPath)) {
  console.error(`ERROR: Lockfile not found at ${resolvedPath}`);
  process.exit(1);
}

let lockfileData;
try {
  const raw = readFileSync(resolvedPath, 'utf8');
  const content = raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw;
  lockfileData = JSON.parse(content);
} catch (err) {
  console.error(`ERROR: Failed to read or parse lockfile: ${err.message}`);
  process.exit(1);
}

// 1. Lockfile integrity check
if (!lockfileData.lockfileVersion || lockfileData.lockfileVersion < 2) {
  console.error(
    `ERROR: Unsupported or missing lockfileVersion (${lockfileData.lockfileVersion}). Expected version >= 2.`,
  );
  process.exit(1);
}

if (
  !lockfileData.packages ||
  typeof lockfileData.packages !== 'object' ||
  Object.keys(lockfileData.packages).length === 0
) {
  console.error(
    'ERROR: "packages" field is missing or empty in lockfile. Cannot verify dependency tree.',
  );
  process.exit(1);
}

// 2. Scan packages
const licenseCounts = {};
const violations = [];
let scannedCount = 0;

for (const [pkgPath, pkgInfo] of Object.entries(lockfileData.packages)) {
  // Skip the root project entry itself
  if (pkgPath === '') {
    continue;
  }

  scannedCount++;

  // Determine package name (support npm alias via entry.name)
  let pkgName = pkgInfo.name;
  if (!pkgName) {
    const lastNodeModulesIndex = pkgPath.lastIndexOf('node_modules/');
    if (lastNodeModulesIndex !== -1) {
      pkgName = pkgPath.substring(lastNodeModulesIndex + 'node_modules/'.length);
    } else {
      pkgName = pkgPath;
    }
  }

  const version = pkgInfo.version || '';
  const majorMatch = version.match(/^v?(\d+)/);
  const major = majorMatch ? parseInt(majorMatch[1], 10) : 0;

  // Track license distribution
  let license = pkgInfo.license;
  if (typeof license === 'object' && license !== null && license.type) {
    license = license.type;
  } else if (!license) {
    license = 'UNKNOWN';
  }
  licenseCounts[license] = (licenseCounts[license] || 0) + 1;

  // Check baseline rules:
  // - primeng >= 22
  // - @primeuix/themes >= 3
  // - primeicons >= 8
  // - @primeui/license-manager (any version)
  if (pkgName === 'primeng' && major >= 22) {
    violations.push({
      package: pkgName,
      path: pkgPath,
      version,
      rule: 'primeng >= 22 is forbidden by baseline policy',
    });
  } else if (pkgName === '@primeuix/themes' && major >= 3) {
    violations.push({
      package: pkgName,
      path: pkgPath,
      version,
      rule: '@primeuix/themes >= 3 is forbidden by baseline policy',
    });
  } else if (pkgName === 'primeicons' && major >= 8) {
    violations.push({
      package: pkgName,
      path: pkgPath,
      version,
      rule: 'primeicons >= 8 is forbidden by baseline policy',
    });
  } else if (pkgName === '@primeui/license-manager') {
    violations.push({
      package: pkgName,
      path: pkgPath,
      version,
      rule: '@primeui/license-manager is strictly forbidden',
    });
  }
}

// 3. Print report (Plain text breakdown only - NEVER dump raw JSON)
console.log('=== HQSCare License Guard Baseline Check ===');
console.log(`Lockfile: ${lockfilePath}`);
console.log(`Scanned packages: ${scannedCount}`);
console.log('License distribution:');

const sortedLicenses = Object.entries(licenseCounts).sort((a, b) => b[1] - a[1]);
for (const [license, count] of sortedLicenses) {
  console.log(`  ${license}: ${count}`);
}

console.log('---');
console.log('Note: This is an automated baseline policy guard, not a full legal certification.');

if (violations.length > 0) {
  console.error('\nFAIL: Baseline violations detected:');
  for (const v of violations) {
    console.error(`  - [VIOLATION] Package: ${v.package}@${v.version} at '${v.path}' -> ${v.rule}`);
  }
  process.exit(1);
}

console.log('\nPASS: Zero baseline violations detected across dependency tree.');
process.exit(0);
