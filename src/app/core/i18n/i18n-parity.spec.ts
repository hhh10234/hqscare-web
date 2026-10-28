interface FsModule {
  existsSync: (path: string) => boolean;
  readFileSync: (path: string, encoding: string) => string;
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

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseJson(content: string): Record<string, unknown> {
  const parsed: unknown = JSON.parse(content);
  if (isRecord(parsed)) {
    return parsed;
  }
  return {};
}

function getFlatKeys(obj: Record<string, unknown>, prefix = ''): Map<string, string> {
  const result = new Map<string, string>();
  for (const [key, value] of Object.entries(obj)) {
    const fullKey = prefix ? `${prefix}.${key}` : key;
    if (isRecord(value)) {
      const nested = getFlatKeys(value, fullKey);
      for (const [nKey, nVal] of nested.entries()) {
        result.set(nKey, nVal);
      }
    } else if (typeof value === 'string') {
      result.set(fullKey, value);
    }
  }
  return result;
}

function extractPlaceholders(text: string): string[] {
  const matches = text.match(/\{\{\s*[\w.]+\s*\}\}/g);
  return matches ? matches.map((m) => m.replace(/\s+/g, '')).sort() : [];
}

describe('i18n Parity (vi.json vs en.json)', () => {
  const viPath = path.resolve(process.cwd(), 'public/i18n/vi.json');
  const enPath = path.resolve(process.cwd(), 'public/i18n/en.json');

  it('should have both vi.json and en.json existing on disk', () => {
    expect(fs.existsSync(viPath)).toBe(true);
    expect(fs.existsSync(enPath)).toBe(true);
  });

  it('should comply with catalog convention: en.json contains {} or only html.* clusters, vi.json is flat', () => {
    const viContent = parseJson(fs.readFileSync(viPath, 'utf8'));
    const enContent = parseJson(fs.readFileSync(enPath, 'utf8'));

    const viKeys = getFlatKeys(viContent);
    const enKeys = getFlatKeys(enContent);

    // Any keys in en.json must strictly start with 'html.'
    for (const enKey of enKeys.keys()) {
      expect(enKey.startsWith('html.')).toBe(true);
      // And every html.* key in en.json must also exist in vi.json
      expect(viKeys.has(enKey)).toBe(true);
    }

    // vi.json should not contain raw nested objects (it should be a flat dictionary of English sentence keys)
    for (const [key, val] of Object.entries(viContent)) {
      expect(typeof val).toBe('string');
      expect(typeof key).toBe('string');
    }
  });

  it('should have matching interpolation placeholders between English sentence keys and Vietnamese translations in vi.json', () => {
    const viContent = parseJson(fs.readFileSync(viPath, 'utf8'));
    const viKeys = getFlatKeys(viContent);

    for (const [key, viVal] of viKeys.entries()) {
      const keyPlaceholders = extractPlaceholders(key);
      const valPlaceholders = extractPlaceholders(viVal);
      expect(valPlaceholders).toEqual(keyPlaceholders);
    }
  });

  it('should have matching interpolation placeholders for all shared html.* keys if present', () => {
    const viContent = parseJson(fs.readFileSync(viPath, 'utf8'));
    const enContent = parseJson(fs.readFileSync(enPath, 'utf8'));

    const viKeys = getFlatKeys(viContent);
    const enKeys = getFlatKeys(enContent);

    for (const [key, enVal] of enKeys.entries()) {
      if (key.startsWith('html.')) {
        const viVal = viKeys.get(key);
        expect(viVal).toBeDefined();
        if (viVal !== undefined) {
          const viPlaceholders = extractPlaceholders(viVal);
          const enPlaceholders = extractPlaceholders(enVal);
          expect(viPlaceholders).toEqual(enPlaceholders);
        }
      }
    }
  });

  it('should contain all required keys for Step 5 public routing, nav, auth, and shared features in vi.json', () => {
    const viContent = parseJson(fs.readFileSync(viPath, 'utf8'));
    const viKeys = getFlatKeys(viContent);

    const requiredKeys = [
      'HQSCare',
      '{{page}} - {{brand}}',
      'Theme',
      'Toggle dark mode',
      'Light',
      'Dark',
      'System',
      'Language',
      'Vietnamese',
      'English',
      'Home',
      'Demo',
      'Login',
      'Logout',
      '403 - Forbidden',
      '404 - Not Found',
      'Welcome to {{brand}}',
      'View Demo',
      '404 - Page Not Found',
      'The requested page does not exist or has been moved.',
      'Back to Home',
      '403 - Access Denied',
      'You do not have permission to access this page. Please contact administrator.',
      'Sign In',
      'Enter your credentials to continue',
      'Username',
      'Password',
      'Signing in...',
      'Retry in {{seconds}}s',
      'Please enter username',
      'Please enter password',
      'Username or password is incorrect',
      'Account Locked',
      'Temporary Lock',
      'Sign Out Error',
      'Security Warning',
      'Session Expired',
      'Synchronization Timeout',
      'Too Many Requests',
      'Please try again in {{seconds}} seconds.',
      'An unexpected system error occurred.',
      'Could not connect to server. Please check your network connection.',
      'Apply',
      'Reset',
      'Sort',
      'Sort Options',
      'This field is required.',
      'Please enter at least {{min}} characters.',
      'Please enter at most {{max}} characters.',
      'Minimum value is {{min}}.',
      'Maximum value is {{max}}.',
      'Value must be an integer.',
      'Invalid date.',
      'Date must be on or after {{min}}.',
      'Date must be on or before {{max}}.',
      'Please select both start date and end date.',
      'End date must be on or after start date.',
      'Showing from {{from}} to {{to}} of {{total}} {{listName}}',
      'Rows per page',
      'No matching records found.',
    ];

    for (const key of requiredKeys) {
      expect(viKeys.has(key)).toBe(true);
    }
  });
});
