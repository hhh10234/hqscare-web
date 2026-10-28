# ADR-FE-003 — i18n lúc chạy

- Ngày: 2026-09-29
- Quyết định: **APPROVED**
- Phê duyệt: người dùng duyệt cùng plan Bước 4 r4 (2026-10-02 21:29): Transloco 8.4.0, primelocale 2.5.0, vi mặc định +
  en, và một chuỗi báo lỗi dự phòng viết sẵn trong code khi không tải được file dịch nào.
- Kiểm chứng: **ĐÃ CHẠY ĐẠT** ở Bước 4 (2026-10-04); `AppTitleStrategy` đã tích hợp và nghiệm thu ở Bước 5
  (2026-10-05). Phần title/registry được duyệt cùng plan Bước 5 r4 ngày 2026-10-04 16:54.

## Quyết định thay thế (2026-10-17)

Người dùng chọn chuyển sang ngx-translate. [ADR-FE-007](ADR-FE-007-chuyen-sang-ngx-translate.md) thay lựa chọn thư viện/API Transloco cho task migration mới; phần dưới giữ lịch sử đúng thời điểm nghiệm thu. App vẫn đang dùng Transloco cho đến khi plan migration được duyệt và triển khai; không coi quyết định mới là kết quả kiểm chứng.

## Bối cảnh

Lúc lập ADR, người dùng cần i18n nhưng chưa chọn thư viện/ngôn ngữ mặc định. SPA cần đổi ngôn ngữ không reload,
cả text app lẫn PrimeNG. Lựa chọn đã được duyệt ở mốc ghi trên.
Backend không dịch message, mã lỗi ổn định dùng làm khoá. Auth/ProblemDetails chưa nằm trong scaffold.

## Quyết định

- Transloco8.4.0; vi mặc định/fallback, en bổ sung; runtime JSON public/i18n, khoá lồng và parity test.
- primelocale2.5.0 cho text component PrimeNG; loader/service i18n tập trung.
- html lang, active locale, PrimeNG text và title tab đổi cùng lựa chọn; storage chỉ giữ preference, lỗi storage không
  làm app hỏng. Test đổi nhanh và HTTP load lỗi, không coi cached happy path là đủ.
- AppTitleStrategy dịch route key từ Bước 5; Bước 4 đã chuẩn bị translation service/tests, không tạo registry giả dư thừa.
- Giờ hiển thị +0700 theo hướng BE; format số theo locale đang chọn. LOCALE_ID DI một lần không tự đổi runtime:
  truyền locale hiện hành cho pipe hoặc wrapper được plan giải thích/test, không chỉ registerLocaleData rồi tuyên bố xong.
- Text API lỗi chỉ dùng code để dịch; traceId khi có, status0 fallback. Mapping HTTP thực làm sau schema/SPEC.

## Hệ quả

Thêm thư viện/runtime loader; cần xử lý lần tải đầu/thất bại/race. Angular built-in i18n phù hợp build theo locale
nhưng không được chọn vì yêu cầu đổi ngôn ngữ lúc chạy. Thay quyết định đã duyệt cần ADR thay thế.
Không dùng quyết định i18n để thêm trang login hoặc nhập dữ liệu thật.

## Ghi chú triển khai (Bước 4)

- `provideTransloco` phải có `reRenderOnLangChange: true`. Thiếu dòng này thì pipe không render lại: đổi ngôn ngữ chỉ
  đổi `<html lang>`, text giữ ngôn ngữ cũ cho tới khi reload (lỗi gặp ở Bước 4).
- Nhãn dịch trong TS lấy bằng `translateSignal` / `translateObjectSignal`. Gọi `translate()` đồng bộ trong `computed`
  hoặc khởi tạo field sẽ chạy trước khi file dịch nạp xong: hiện key thô và cảnh báo `Missing translation`.
- Loader không tự bắt lỗi. Transloco 8.4.0 tự thử lại (`failedRetries`) rồi nạp `fallbackLang`. Khi `vi` đã có trong
  cache, `load('en')` lỗi kết thúc bằng `EMPTY` (không `next`, không `translationLoadFailure`), nên `LanguageService`
  quyết định sau khi `load()` kết thúc, kiểm `getTranslation(lang)`; không lưu ngôn ngữ nạp lỗi vào storage.
- `primelocale/js/vi.js`, `js/en.js` chỉ có export tên (`vi`, `en`); không import `.json`.

## Bằng chứng

Bước 4 (plan `.sdd/plans/2026-10-02-scaffold-step-4-primeng-theme-i18n.md`, DONE 2026-10-04):
- Test parity, fallback cache lạnh/ấm, race, storage throw, đồng bộ PrimeNG locale, ngày/số vi/en; `app.config.spec.ts`
  assert `TRANSLOCO_CONFIG` thật.
- Navigator mutation và kiểm trình duyệt: đổi vi↔en không reload, tải lần đầu không có key thô, console 0 cảnh báo.

Bước 5 (plan `.sdd/plans/2026-10-04-scaffold-step-5-public-routing.md`, DONE 2026-10-05):
- `AppTitleStrategy` lấy title key từ registry qua `Subject`, `switchMap` và `selectTranslate`; huỷ luồng route cũ khi
  điều hướng nhanh. Dùng template `common.title.withPage` và brand `common.brand.name`, không ghép brand cứng.
- Menu dùng `translateObjectSignal('nav')` tại field; toast/outlet luôn tồn tại trước khi từ điển nạp xong.
- Test title khi đổi route/ngôn ngữ và bản dịch đến trễ; mutation bỏ `switchMap` bị test bắt ở review r2.
- Navigator kiểm browser CDP r2: title/menu/heading VI↔EN, deep link Demo và 404; không reload, console 0 error/warning.
  Evidence navigator ghi đúng nguồn ở plan, không coi là MCP của agent. R3 chỉ sửa test Tab và báo cáo, không đổi production.
