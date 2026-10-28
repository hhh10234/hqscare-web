# ADR-FE-008 — English-text keys và khởi động tiếng Việt

- Ngày: 2026-10-26.
- Quyết định: **APPROVED về quy ước theo lựa chọn người dùng**; triển khai theo plan `2026-10-26-remove-topbar-lang-catalog-convention`, Navigator review r2 kèm làm rõ. Chưa nghiệm thu kết quả.
- Thay thế phần JSON lồng/mirror semantic keys và preference quyết định locale khởi động của ADR-FE-007/ADR-FE-003. Giữ lựa chọn ngx-translate, các hành vi async/fallback/locale/auth không bị thay thế.

## Quyết định

1. Bỏ controls VI/EN khỏi TopBar, giữ theme/sidebar/title. i18n vẫn tồn tại, vi mặc định/fallback mạng, en programmatic. `init()` luôn vi bất kể app.lang=en cũ, không xóa storage diện rộng; setLanguage vi/en và storage an toàn giữ nguyên.
2. Text thường dùng chính text tiếng Anh làm key. vi.json dịch key đó; en.json không lặp text thường. Ví dụ vi: `"Save": "Lưu"`. en không có Save, hiển thị English key qua parser.
3. Chỉ cụm thật sự chứa HTML dùng semantic key/object `html.<group>.<item>` trong cả hai file. Hiện chưa có HTML → en={} hợp lệ. Không thêm markup hoặc bypass sanitizer để hợp thức hóa key.
4. Placeholder không dịch tên: `"Hello {{name}}": "Xin chào {{name}}"`. Template chỉ xuất giá trị không phải key i18n. Không ghép câu bằng nối chuỗi; xử lý collision bằng text rõ ngữ cảnh.
5. Root TranslateService không content fallback vi toàn cục; vi cache không làm en hiển thị vi. Missing handler dùng public TranslateParser để nội suy English key; missing semantic HTML warn+empty, missing vi text warn+English đã nội suy. Network fallback do coordinator/generation quản lý, không nhầm en{} success với HTTP error.
6. Không đổi backend codes/generated types/auth protocol. Partial mapping errorCode→English key trong core/http/constants; giữ unknown/status/network/field/traceId/RetryAfter0/epoch/logout semantics.
7. Registry vẫn nguồn route title, đổi giá trị semantic nav.* sang English title keys, không đổi ownership của ADR-FE-004. Giữ async title/stale cancellation và menu expansion/focus/drawer lifecycle.

## Đánh đổi và kiểm chứng

- en.json nhỏ, nhưng missing English text là kết quả hợp lệ nên không dùng translated===key để phát hiện thiếu dịch. Source-key coverage, duplicate/collision và placeholder parity phải được kiểm riêng; không đòi text-key mirror en/vi.
- en={} chỉ hợp lệ khi loader thành công. vi phải có dữ liệu, reject null/array/primitive. Giữ pending/latest-settlement/all-failed, không lấy lastSettlement cũ làm readiness mới.
- Kiểm engine/providers/HTTP loader/parser thật cả en/vi, cached/cold/delayed/error/races, template pipe và dynamic consumers. Mutation provider trên app.config.ts thật, không bản chép trong spec.
- Vì bỏ UI locale và init luônvi, browser production kiểm vi/controls/theme/sidebar/title/date/number. **Chấp nhận riêng task này** phần en qua programmatic Angular integration có loader/TranslateService/coordinator thật, pipe/menu/title/form/error/locale; không coi đây là browser en. Không thêm production debug hooks/global hoặc gọi auth/BE thật để test.
- Agent không tự tick DoD/DONE. Navigator review diff/transcript/gates/mutation/browser; known API drift giữ báo thật. Không đổi package/config timeout/runner để ép xanh; chiến lược test khác cần duyệt.

## Nguồn quyết định

- Người dùng phiên Navigator ngày 2026-10-26: bỏ nút ngôn ngữ, vi mặc định, text thường dịch trực tiếp; làm rõ en.json không lặp text thường, chỉ HTML giữ semantic object; nội suy giữ tên biến.
- `.rules/i18n.md` là hướng dẫn triển khai hiện hành cho task này. ADR cũ giữ nguyên làm lịch sử; trạng thái triển khai do plan/review mới quyết định, không suy từ câu 'chưa triển khai' lịch sử.
