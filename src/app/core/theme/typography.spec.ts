import { describe, expect, it } from 'vitest';

interface FsStats {
  size: number;
}

interface FsModule {
  existsSync: (path: string) => boolean;
  readFileSync: (path: string, encoding: string) => string;
  statSync: (path: string) => FsStats;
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

describe('Typography & Self-hosted Inter font', () => {
  const tailwindPath = path.resolve(process.cwd(), 'src/tailwind.css');
  const tailwindContent = fs.readFileSync(tailwindPath, 'utf-8');

  it('should define @font-face rules for 4 Inter weights with swap display and no unicode-range', () => {
    expect(tailwindContent).toContain("font-family: 'Inter';");
    expect(tailwindContent).toContain('font-weight: 400;');
    expect(tailwindContent).toContain('font-weight: 500;');
    expect(tailwindContent).toContain('font-weight: 600;');
    expect(tailwindContent).toContain('font-weight: 700;');

    expect(tailwindContent).toContain(
      "src: url('/fonts/inter/Inter-Regular.woff2') format('woff2');",
    );
    expect(tailwindContent).toContain(
      "src: url('/fonts/inter/Inter-Medium.woff2') format('woff2');",
    );
    expect(tailwindContent).toContain(
      "src: url('/fonts/inter/Inter-SemiBold.woff2') format('woff2');",
    );
    expect(tailwindContent).toContain("src: url('/fonts/inter/Inter-Bold.woff2') format('woff2');");

    const fontDisplayMatches = tailwindContent.match(/font-display:\s*swap;/g);
    expect(fontDisplayMatches).not.toBeNull();
    expect(fontDisplayMatches?.length).toBe(4);

    // Full font files: no unicode-range property to ensure full NFC & NFD Vietnamese support
    expect(tailwindContent).not.toMatch(/unicode-range\s*:/);
  });

  it('should synchronize Tailwind @theme --font-sans with Inter as primary font', () => {
    expect(tailwindContent).toContain('@theme');
    expect(tailwindContent).toContain('--font-sans:');
    expect(tailwindContent).toMatch(/--font-sans:\s*['"]Inter['"]/);
  });

  it('should configure root font-size: 14px on html and 1rem on body', () => {
    expect(tailwindContent).toContain('@layer base');
    expect(tailwindContent).toMatch(/html\s*\{[^}]*font-size:\s*14px;/);
    expect(tailwindContent).toMatch(/html\s*\{[^}]*font-family:[^}]*['"]Inter['"]/);
    expect(tailwindContent).toMatch(/body\s*\{[^}]*font-size:\s*1rem;/);
    expect(tailwindContent).toMatch(/body\s*\{[^}]*line-height:\s*1\.5;/);
  });

  it('should not contain universal font-family override that would break PrimeIcons', () => {
    expect(tailwindContent).not.toMatch(/\*\s*\{[^}]*font-family/);
    expect(tailwindContent).not.toMatch(/\*,\s*::before,\s*::after\s*\{[^}]*font-family/);
  });

  it('should preserve control density utilities with absolute px minimum dimensions', () => {
    expect(tailwindContent).toMatch(/\.control-management\s*\{[^}]*min-height:\s*44px;/);
    expect(tailwindContent).toMatch(/\.control-worker\s*\{[^}]*min-height:\s*48px;/);
    expect(tailwindContent).toMatch(/\.control-worker\s*\{[^}]*min-width:\s*44px;/);
  });

  it('should have all 4 Inter WOFF2 files and OFL license file in public/fonts/inter/', () => {
    const fontsDir = path.resolve(process.cwd(), 'public/fonts/inter');
    const expectedFiles = [
      'Inter-Regular.woff2',
      'Inter-Medium.woff2',
      'Inter-SemiBold.woff2',
      'Inter-Bold.woff2',
      'OFL.txt',
    ];

    for (const file of expectedFiles) {
      const filePath = path.resolve(fontsDir, file);
      expect(fs.existsSync(filePath)).toBe(true);
      const stats = fs.statSync(filePath);
      expect(stats.size).toBeGreaterThan(1000);
    }
  });

  it('should verify SIL Open Font License 1.1 and upstream copyright notice in OFL.txt', () => {
    const oflPath = path.resolve(process.cwd(), 'public/fonts/inter/OFL.txt');
    expect(fs.existsSync(oflPath)).toBe(true);
    const oflContent = fs.readFileSync(oflPath, 'utf-8');

    expect(oflContent).toContain('SIL OPEN FONT LICENSE Version 1.1');
    expect(oflContent).toContain('The Inter Project Authors');
    expect(oflContent).toContain('https://github.com/rsms/inter');
  });

  it('Issue #64 r8: should not contain global prefers-reduced-motion !important universal override in tailwind.css', () => {
    expect(tailwindContent).not.toMatch(/@media\s*\(\s*prefers-reduced-motion\s*:\s*reduce\s*\)/);
    expect(tailwindContent).not.toMatch(/animation-duration:\s*0\.01ms\s*!important/);
    expect(tailwindContent).not.toMatch(/transition-duration:\s*0\.01ms\s*!important/);
  });
});
