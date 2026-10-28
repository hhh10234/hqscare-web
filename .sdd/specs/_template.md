# SPEC — [Tên feature frontend]

- Status: DRAFT | APPROVED | SUPERSEDED
- Ngày: [ngày thực tế]
- Người dùng duyệt: [chưa có / tham chiếu approval]
- Nguồn backend: [SPEC/rules/ADR/OpenAPI hash thực tế có evidence]
- ADR liên quan: [...]

## Mục tiêu và phạm vi

[Người dùng nào, hành vi nào; chỉ API hiện có. Không đưa PRD mới vào khi chưa được yêu cầu.]

## Out of Scope

[Liệt kê tường minh.]

## Hợp đồng và trạng thái backend

| API | Request/response sinh | Trạng thái/lỗi | Schema có đủ chưa? |
| --- | --- | --- | --- |

Không tự thêm type API. Thiếu field → yêu cầu BE, đánh dấu BLOCKED phần phụ thuộc.

## Quyết định cần người dùng chốt

[Ví dụ auth: refresh storage, phối hợp cross-tab,409/retry/backoff,429,expire/logout/offline.]

## Yêu cầu chuẩn tắc

- FE-001: Hệ thống SHALL ...

Mỗi SHALL có trigger, trạng thái đầu, kết quả, lỗi/fallback rõ. Không chỉ viết “xử lý đúng”.

## Bảo mật (nếu auth)

- Access token bộ nhớ; refresh body theo backend hiện tại. Nơi lưu refresh cần quyết định, không mặc định localStorage.
- Refresh single-flight cả giữa tab, rotation/reuse có thể thu hồi mọi phiên; không retry token cũ mù quáng.
- 401 một lần refresh/replay, bearer đúng origin/path, public/asset/i18n không token; không log secret.
- Logout/expired/409/429/tab crash/race có ma trận trạng thái; returnUrl chỉ đường dẫn nội bộ đã kiểm.
- Guard chỉ UX; BE quyết định quyền thật.

## Kịch bản và lỗi

| Given | When | Then | Mã SHALL | Test dự kiến |
| --- | --- | --- | --- | --- |

## Tiêu chí nghiệm thu (chỉ navigator tick)

- [ ] [SHALL + kết quả đo được + bằng chứng + test/mutation]

## Kiểm chứng

Unit, HTTP mocked, cross-tab/browser, integration khi BE sẵn, negative/security case, mutation.
Kết quả chưa chạy ghi UNVERIFIED. User data/token không xuất hiện trong log/evidence.

## Còn mở và lịch sử duyệt

[Không APPROVED khi vẫn còn lựa chọn cốt lõi chưa chốt. Navigator viết; người dùng duyệt; agent triển khai không sửa.]
