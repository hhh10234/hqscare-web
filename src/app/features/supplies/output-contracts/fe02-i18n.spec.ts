import { STATEMENT_STATUS_LABELS } from '@core/components/settlement-statement/settlement-statement';
import { BACKEND_ERROR_MESSAGES } from '@core/http/constants/http-error.constants';
import {
  allocationWarningLabel,
  contractStatusLabel,
  lotStatusLabel,
  supplyStatusLabel,
} from './utils/contract-format.util';
import { OUTPUT_EVENT_LABELS } from '@app/features/notifications/utils/output-notification-text.util';
import { RETURN_REASON_LABELS } from './components/shipment-panel/shipment-panel';

interface FileSystem {
  readFileSync: (file: string, encoding: string) => string;
  readdirSync: (dir: string) => string[];
  statSync: (path: string) => { isDirectory: () => boolean };
}
declare const require: (id: 'fs') => FileSystem;
const fs = require('fs');

/**
 * Reads the actual flat Vietnamese dictionary with runtime narrowing.
 * @returns {Record<string, string>} Flat Vietnamese text resources.
 */
function dictionary(): Record<string, string> {
  const raw: unknown = JSON.parse(fs.readFileSync('public/i18n/vi.json', 'utf8'));
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('Invalid catalog');
  const result: Record<string, string> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (typeof value === 'string') result[key] = value;
  }
  return result;
}

/**
 * Lists template files below a directory.
 * @param dir - Directory relative to the repository root.
 * @returns {string[]} HTML file paths.
 */
function templates(dir: string): string[] {
  return fs.readdirSync(dir).flatMap((name) => {
    const path = `${dir}/${name}`;
    if (fs.statSync(path).isDirectory()) return templates(path);
    return name.endsWith('.html') ? [path] : [];
  });
}

describe('FE-02 Vietnamese resources', () => {
  const catalog = dictionary();

  it('covers every literal template key and dynamic label with placeholder parity', () => {
    const keys = [
      'Output contracts',
      'Create output contract',
      'Output contract details',
      'Supply requests',
      'My delivery lots',
      'Supply progress',
      'Supply capacity',
      'My settlement statements',
      ...Object.values(STATEMENT_STATUS_LABELS),
      ...Object.values(RETURN_REASON_LABELS),
      ...OUTPUT_EVENT_LABELS.values(),
      ...['Open', 'Completed', 'Other'].map(contractStatusLabel),
      ...['Draft', 'Published'].map(supplyStatusLabel),
      ...['Delivered', 'Inspected'].map(lotStatusLabel),
      ...['ContractAllocation.BelowTarget', 'ContractAllocation.AboveCommitment', 'X'].map(
        allocationWarningLabel,
      ),
    ];
    const files = [
      ...templates('src/app/features/supplies/output-contracts'),
      ...templates('src/app/features/harvest-supply/my-supply-contributions'),
      ...templates('src/app/features/harvest-supply/my-delivery-lots'),
      ...templates('src/app/features/harvest-supply/supply-requests'),
      ...templates('src/app/features/harvest-supply/my-settlements'),
      ...templates('src/app/features/supplies/supply-capacity'),
      ...templates('src/app/core/components/settlement-statement'),
      'src/app/features/crop-seasons/components/crop-season-expected-yield.html',
    ];
    expect(files.length).toBeGreaterThan(8);
    for (const file of files) {
      const source = fs.readFileSync(file, 'utf8');
      for (const match of source.matchAll(/'([^']+)'\s*\)?\s*\|\s*translate/g)) {
        if (match[1]) keys.push(match[1]);
      }
    }
    for (const key of keys) {
      expect(catalog[key], key).toBeTruthy();
      expect((catalog[key]?.match(/{{\w+}}/g) ?? []).sort(), key).toEqual(
        (key.match(/{{\w+}}/g) ?? []).sort(),
      );
    }
  });

  it('stacks every FE-02 table as cards on narrow screens', () => {
    const files = [
      ...templates('src/app/features/supplies/output-contracts'),
      ...templates('src/app/features/supplies/supply-capacity'),
      ...templates('src/app/features/harvest-supply/my-delivery-lots'),
    ];
    const tables = files.flatMap((file) =>
      [...fs.readFileSync(file, 'utf8').matchAll(/<app-table\s[^]*?rowKey\]?=[^]*?>\s/g)].map(
        (match) => ({ file, tag: match[0] }),
      ),
    );
    expect(tables.length).toBeGreaterThanOrEqual(11);
    for (const { file, tag } of tables) {
      expect(tag, file).toMatch(/cardsBelow="(md|lg|xl)"/);
    }
  });

  it('translates every FE-02 wave 1 error code and warning to the approved Vietnamese text', () => {
    const expected: Record<string, string> = {
      'OutputCommitment.TermsChanged':
        'Điều khoản vừa thay đổi. Đã tải lại, vui lòng xem và gửi lại.',
      'OutputCommitment.NoReconfirmationNeeded': 'Cam kết đã theo điều khoản mới nhất.',
      'DeliveryLot.TermsReconfirmationRequired':
        'Cần xác nhận lại cam kết theo điều khoản mới trước khi giao.',
      'DeliveryLot.ExceedsHarvestRemaining':
        'Số này lớn hơn lượng còn lại của phiếu hái. Vườn cần sửa phiếu hái trước.',
      'DeliveryLot.HarvestUnitMismatch':
        'Mặt hàng này không tính bằng kg, tạ hoặc tấn nên không giao từ phiếu hái được. Hãy liên hệ HTX.',
      'DeliveryLot.CodeAlreadyExists': 'Mã lô này đã được dùng. Hãy nhập mã khác.',
      'OrchardSupplyRequest.CodeAlreadyExists': 'Mã thông báo nhu cầu này đã được dùng.',
      'MemberOrchard.NotAvailableForSupply':
        'Vườn hoặc tài khoản chủ vườn đã ngừng hoạt động nên không ai trả lời được. Hãy chọn vườn khác.',
      'HarvestRecord.BelowDeliveredQuantity': 'Không thể giảm dưới lượng đã giao từ bản ghi này.',
    };
    for (const [code, vi] of Object.entries(expected)) {
      const key = BACKEND_ERROR_MESSAGES[code];
      expect(key, code).toBeTruthy();
      expect(catalog[key ?? ''], code).toBe(vi);
    }
    expect(catalog[allocationWarningLabel('ContractAllocation.TermsNotReconfirmed')]).toBe(
      'Vườn chưa xác nhận điều khoản mới.',
    );
  });
});
