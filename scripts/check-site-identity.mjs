import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Buffer } from 'node:buffer';
import ts from 'typescript';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const REPO_ROOT = resolve(__dirname, '..');

/**
 * Resolves the runtime exported SITE_IDENTITY constant by transpiling
 * the TypeScript source file with the project's installed TypeScript compiler.
 *
 * @returns {Promise<{ title: string; logo: string; logoShort: string; favicon: string }>}
 */
async function resolveSiteIdentity() {
  const tsPath = resolve(REPO_ROOT, 'src/app/core/constants/site-identity.constants.ts');
  const tsSource = readFileSync(tsPath, 'utf-8');

  const { outputText } = ts.transpileModule(tsSource, {
    compilerOptions: {
      module: ts.ModuleKind.ESNext,
      target: ts.ScriptTarget.ES2022,
    },
  });

  const base64Source = Buffer.from(outputText, 'utf-8').toString('base64');
  const dataUri = `data:text/javascript;base64,${base64Source}`;
  const importedModule = await import(dataUri);

  if (!importedModule.SITE_IDENTITY || typeof importedModule.SITE_IDENTITY !== 'object') {
    throw new Error('Failed to resolve exported SITE_IDENTITY from site-identity.constants.ts');
  }

  return importedModule.SITE_IDENTITY;
}

/**
 * Main execution checking consistency between SITE_IDENTITY and src/index.html.
 */
async function main() {
  try {
    const identity = await resolveSiteIdentity();
    const indexPath = resolve(REPO_ROOT, 'src/index.html');
    const indexHtml = readFileSync(indexPath, 'utf-8');

    let hasError = false;

    // 1. Check title
    const expectedTitleTag = `<title>${identity.title}</title>`;
    if (!indexHtml.includes(expectedTitleTag)) {
      console.error(
        `[check:site-identity] Error: Expected title tag "${expectedTitleTag}" not found in src/index.html`,
      );
      hasError = true;
    }

    // 2. Check icon link elements
    const iconRegex = /<link\s+[^>]*rel=["']icon["'][^>]*>/gi;
    const matches = [...indexHtml.matchAll(iconRegex)];

    if (matches.length !== 1) {
      console.error(
        `[check:site-identity] Error: Expected exactly 1 <link rel="icon"> in src/index.html, but found ${matches.length}`,
      );
      hasError = true;
    } else {
      const iconTag = matches[0][0];

      if (!iconTag.includes('type="image/svg+xml"')) {
        console.error(
          `[check:site-identity] Error: Favicon link tag must have type="image/svg+xml". Found: ${iconTag}`,
        );
        hasError = true;
      }

      if (!iconTag.includes(`href="${identity.favicon}"`)) {
        console.error(
          `[check:site-identity] Error: Favicon link tag href must match identity.favicon ("${identity.favicon}"). Found: ${iconTag}`,
        );
        hasError = true;
      }
    }

    if (hasError) {
      console.error('[check:site-identity] FAILED: src/index.html does not match SITE_IDENTITY.');
      process.exit(1);
    }

    console.log(
      `[check:site-identity] PASSED: src/index.html matches SITE_IDENTITY (title: "${identity.title}", favicon: "${identity.favicon}").`,
    );
    process.exit(0);
  } catch (error) {
    console.error('[check:site-identity] Fatal error:', error);
    process.exit(1);
  }
}

await main();
