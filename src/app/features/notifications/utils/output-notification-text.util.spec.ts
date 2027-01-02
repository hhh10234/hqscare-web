import {
  NotificationTranslator,
  OUTPUT_EVENT_LABELS,
  outputNotificationText,
} from './output-notification-text.util';

interface FileSystem {
  readFileSync: (file: string, encoding: string) => string;
}
declare const require: (id: 'fs') => FileSystem;

/**
 * Translates with the shipped Vietnamese dictionary, like the notifications page.
 * @returns {NotificationTranslator} Translator that fails on a missing key.
 */
function vietnamese(): NotificationTranslator {
  const raw: unknown = JSON.parse(require('fs').readFileSync('public/i18n/vi.json', 'utf8'));
  const catalog = new Map(Object.entries(raw ?? {}));
  return (key, params = {}) => {
    const text: unknown = catalog.get(key);
    if (typeof text !== 'string') throw new Error(`Missing translation: ${key}`);
    return text.replace(/{{(\w+)}}/g, (_, name: string) => params[name] ?? `{{${name}}}`);
  };
}

describe('outputNotificationText', () => {
  const translate = vietnamese();

  it('names every output event in Vietnamese', () => {
    for (const label of OUTPUT_EVENT_LABELS.values()) expect(translate(label)).toBeTruthy();
  });

  it.each([
    [
      'AllocationAccepted',
      'Orchard Vườn Út Hiền has accepted its allocation of 1250.5.',
      'Vườn Vườn Út Hiền đã nhận chỉ tiêu 1.250,5.',
    ],
    [
      'AllocationResponseReminder',
      'A supply allocation awaits your response by 24/12/2026.',
      'Chỉ tiêu phân bổ đang chờ vườn trả lời, hạn 24/12/2026.',
    ],
    [
      'SupplementaryChanged',
      'The supplementary request to your orchard has changed: 1500.5 kg to deliver by 31/12/2026. Please respond within 2 days.',
      'HTX đã sửa yêu cầu bổ sung: 1.500,5 kg, giao trước 31/12/2026. Hãy trả lời trong 2 ngày.',
    ],
    [
      'SupplementaryClosed',
      'The cooperative has closed its supplementary request to your orchard; no more fruit is needed for it.',
      'HTX đã đóng yêu cầu bổ sung. Vườn không cần giao thêm cho yêu cầu này.',
    ],
    [
      'DeliveryLotReceived',
      'Delivery lot LG.01-A was received with 980.25 (declared 1000).',
      'Lô LG.01-A đã cân: 980,25 (khai báo 1.000).',
    ],
    [
      'BuyerReturnRecorded',
      'Part of delivery lot LG-01 (150 KG) was returned. Reason: pesticide residue.',
      'Người mua trả lại 150 KG của lô LG-01. Lý do: tồn dư thuốc bảo vệ thực vật.',
    ],
    [
      'SettlementStatementIssued',
      'Settlement statement HD-01-BK01 has been issued: 8500000 VND to receive. Please review and answer it.',
      'HTX đã gửi bảng kê HD-01-BK01: vườn thực nhận 8.500.000 VND. Hãy kiểm tra và trả lời.',
    ],
    [
      'DeliveryChanged',
      'Delivery lot LG-01 has been cancelled by the orchard owner. Reason: Trời mưa. Hẹn hôm sau.',
      'Chủ vườn đã hủy lô LG-01. Lý do: Trời mưa. Hẹn hôm sau.',
    ],
    [
      'CommitmentChanged',
      'Orchard A has withdrawn its commitment of 500 while holding an allocation of 300.',
      'Vườn A đã rút cam kết 500, trong khi đang có chỉ tiêu 300.',
    ],
    [
      'SupplyRequestChanged',
      'Supply request NC-01 has been updated: the request has been closed and no longer accepts commitments.',
      'Thông báo nhu cầu NC-01 thay đổi: đã đóng, không nhận thêm cam kết.',
    ],
    [
      'SupplyRequestChanged',
      'Supply request NC-01 has been updated; orchards that committed to an item marked "reconfirm" must reconfirm their commitment: Xoài Cát Chu (reconfirm): quantity reduced from 1000 KG to 800 KG, member purchase price changed from 42000 to 40000; Bưởi: response deadline extended to 2026-12-30.',
      'Thông báo nhu cầu NC-01 thay đổi: Xoài Cát Chu (cần xác nhận lại): số lượng đổi từ 1.000 thành 800 KG, giá thu mua đổi từ 42.000 thành 40.000; Bưởi: gia hạn trả lời đến 30/12/2026. Vườn đã cam kết mặt hàng có ghi “cần xác nhận lại” phải xác nhận lại.',
    ],
    [
      'SupplyRequestChanged',
      'Supply request NC-02 has been updated: Bưởi Năm Roi: delivery deadline moved from 2027-01-16 to 2027-01-18.',
      'Thông báo nhu cầu NC-02 thay đổi: Bưởi Năm Roi: hạn giao đổi từ 16/01/2027 thành 18/01/2027.',
    ],
  ])('translates %s', (eventType, content, expected) => {
    expect(outputNotificationText(eventType, content, translate)).toBe(expected);
  });

  it('keeps other events and unknown sentences as stored', () => {
    expect(outputNotificationText('CareTaskDue', 'Your allocation has changed.', translate)).toBe(
      'Your allocation has changed.',
    );
    expect(outputNotificationText('AllocationChanged', 'Something new.', translate)).toBe(
      'Something new.',
    );
    expect(outputNotificationText(null, 'Plain', translate)).toBe('Plain');
  });
});
