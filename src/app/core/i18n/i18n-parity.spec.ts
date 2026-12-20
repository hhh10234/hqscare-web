import { API_ERROR_CODES } from '@core/http/api-error-codes';
import { getBackendErrorMessageKey } from '@core/http/constants/http-error.constants';
import { describe, expect, it } from 'vitest';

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

  it('provides a distinct Vietnamese translation for each calendar-boundary API error', () => {
    const viContent = parseJson(fs.readFileSync(viPath, 'utf8'));
    const codes = [
      API_ERROR_CODES.CareTask_VerificationDateOutOfRange,
      API_ERROR_CODES.CareTask_NextOccurrenceDateOutOfRange,
      API_ERROR_CODES.CropSeason_CarePlanDateOutOfRange,
      API_ERROR_CODES.CropSeason_CarePlanOccurrenceDateOutOfRange,
    ];
    const translations = codes.map((code) => {
      const key = getBackendErrorMessageKey(code);
      expect(key, code).toBeTruthy();
      const translation = viContent[key ?? ''];
      expect(translation, code).toEqual(expect.any(String));
      expect(translation, code).not.toBe(key);
      return translation;
    });
    expect(new Set(translations).size).toBe(codes.length);
  });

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
      'Overview',
      'Login',
      'Logout',
      '403 - Forbidden',
      '404 - Not Found',
      'Welcome to {{brand}}',
      '404 - Page Not Found',
      'The requested page does not exist or has been moved.',
      'Back to Overview',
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

  it('should contain all required keys for Password Recovery feature in vi.json', () => {
    const viContent = parseJson(fs.readFileSync(viPath, 'utf8'));
    const viKeys = getFlatKeys(viContent);

    const recoveryKeys = [
      'Forgot Password',
      'Reset Password',
      'Enter your email address to receive a 6-digit password reset code.',
      'Email Address',
      'Enter your email address',
      'Email address is required.',
      'Please enter a valid email address.',
      'Send Reset Code',
      'Sending...',
      'Back to Sign In',
      'If an account exists for this email, a reset code has been sent.',
      'If an account exists for this email, a reset code will be sent.',
      'Failed to request password reset code. Please try again.',
      'Send reset code in {{seconds}}s',
      'Reset code sent to',
      'Reset code for',
      'Change email',
      'The outcome of the previous reset attempt is uncertain. For security reasons, please request a new code before continuing.',
      'Reset Code',
      'Resend in {{seconds}}s',
      'Resend Code',
      'Enter 6-digit code',
      'Reset code is required.',
      'Reset code must be exactly 6 digits.',
      'New Password',
      'Enter new password',
      'New password is required.',
      'Password must be at least 8 characters long.',
      'Password must contain at least one special character (! ? * . @ # $ % ^ & + =).',
      'Confirm Password',
      'Confirm new password',
      'Please confirm your new password.',
      'Passwords do not match.',
      'Resetting...',
      'The reset code is invalid or has expired. Please request a new code or try again.',
      'If an account exists for this email, a new reset code has been sent.',
      'Failed to reset password. Please try again.',
      'Failed to resend code. Please try again.',
      'Password Reset Successful',
      'Your password has been reset successfully. Please sign in with your new password.',
      'The reset code is invalid or has expired.',
      'Reset code is invalid or has expired.',
      'Password reset code is required.',
      'Password reset code format is invalid.',
      'New password is too short.',
      'New password must contain at least one uppercase letter.',
      'New password must contain at least one lowercase letter.',
      'New password must contain at least one digit.',
      'New password must contain at least one special character.',
      'New password cannot be the same as the current password.',
    ];

    for (const key of recoveryKeys) {
      expect(viKeys.has(key)).toBe(true);
    }
  });

  it('should contain all required keys with exact Vietnamese values for Monitoring full-flow batch in vi.json', () => {
    const viContent = parseJson(fs.readFileSync(viPath, 'utf8'));

    const monitoringTranslations: Record<string, string> = {
      'Total actual yield by season': 'Tổng sản lượng thực tế theo mùa vụ',
      'Operational Cost': 'Chi phí vận hành',
      Margin: 'Biên lợi nhuận',
      CareTaskDue: 'Việc chăm sóc đến hạn',
      SummaryPublished: 'Báo cáo đã xuất bản',
    };

    for (const [key, expectedValue] of Object.entries(monitoringTranslations)) {
      expect(viContent[key]).toBe(expectedValue);
    }
  });

  it('should contain all required keys with exact Vietnamese values for Monitoring record types in vi.json', () => {
    const viContent = parseJson(fs.readFileSync(viPath, 'utf8'));

    const recordTypeTranslations: Record<string, string> = {
      'Input Campaign': 'Chiến dịch mua vật tư',
      'Output Contract': 'Hợp đồng đầu ra',
      'Supplementary Request': 'Yêu cầu bổ sung',
      'Season Production Summary': 'Báo cáo tổng kết mùa vụ',
      'Care Task': 'Công việc chăm sóc',
      'Expected Care': 'Chăm sóc dự kiến',
      Finding: 'Ghi nhận',
      'Inventory Item': 'Vật tư trong kho',
      'Crop Season': 'Mùa vụ',
    };

    for (const [key, expectedValue] of Object.entries(recordTypeTranslations)) {
      expect(viContent[key]).toBe(expectedValue);
    }
  });

  it('should contain all required keys with exact Vietnamese values for Orchard Map Positions error & label batch in vi.json', () => {
    const viContent = parseJson(fs.readFileSync(viPath, 'utf8'));

    const positionsTranslations: Record<string, string> = {
      'Planting row length cannot accommodate more positions.':
        'Chiều dài luống cây không đủ để thêm vị trí mới.',
      'Generate New': 'Sinh mới toàn bộ',
      'Append Positions': 'Thêm nối tiếp',
      'Planting Row': 'Luống cây',
      'Reload the record before saving again.': 'Vui lòng tải lại bản ghi mới nhất trước khi lưu.',
      'Session discarded': 'Phiên làm việc đã thay đổi.',
      'Planting row': 'Luống cây',
      'All planting rows': 'Tất cả luống cây',
      'No planting rows found.': 'Không tìm thấy luống cây nào.',
      'Unable to load planting rows for the selected zone.':
        'Không thể tải danh sách luống cây của phân vùng đã chọn.',
      'All empty positions in row': 'Tất cả vị trí trống trong luống',
      'All empty in row': 'Tất cả vị trí trống trong luống',
      'Cannot regenerate positions for a row that already has plants.':
        'Không thể tạo lại toàn bộ vị trí cho luống cây đã có cây trồng.',
      'Appending positions requires existing positions on the planting row.':
        'Chế độ thêm nối tiếp yêu cầu luống cây phải đã có các vị trí hiện hữu.',
      'Enter row name': 'Nhập tên luống (ví dụ: Luống 01)',
      'Total Positions': 'Tổng vị trí',
      'Close replace form': 'Đóng biểu mẫu thay thế',
      'Far Plant Position (> 2.0m)': 'Cây xa luống (> 2.0m)',
      'Orchard has no plant positions yet, please configure plant positions first':
        'Vườn chưa có vị trí cây, hãy cấu hình vị trí cây trước',
      'Relocate Position': 'Di dời vị trí',
      'Drag the magenta marker along the row, click any point on the row, or slide the distance control below.':
        'Kéo điểm hồng dọc theo luống, bấm vào vị trí trên luống hoặc kéo thanh khoảng cách bên dưới.',
      'Snap to planting row line': 'Bám theo đường luống',
      'Distance along row': 'Khoảng cách dọc luống',
      'Offset from row': 'Độ lệch khỏi luống',
      'Snap onto row': 'Đưa về đường luống',
      'This position is more than 2.0m from the planting row line.':
        'Vị trí này đang cách đường luống hơn 2.0m.',
      'Select position to relocate': 'Chọn vị trí cần di dời',
      'Selected Plant Position': 'Vị trí cây đang chọn',
      'Relocating Plant Position': 'Vị trí cây đang di dời',
    };

    for (const [key, expectedValue] of Object.entries(positionsTranslations)) {
      expect(viContent[key]).toBe(expectedValue);
    }
  });
});
