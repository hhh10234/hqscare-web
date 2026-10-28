# ADR-FE-007 — Chuyển i18n runtime sang ngx-translate

- Ngày: 2026-10-17
- Quyết định: **APPROVED về lựa chọn thư viện** — người dùng xác nhận chuyển từ Transloco sang `@ngx-translate/core` trong phiên Navigator ngày 2026-10-17.
- Thay thế: phần lựa chọn thư viện/cách gọi API Transloco của ADR-FE-003. Giữ các yêu cầu hành vi và bằng chứng lịch sử của ADR cũ.
- Kiểm chứng tích hợp: **CHƯA TRIỂN KHAI / UNVERIFIED**. Chọn thư viện không phải duyệt version, plan hoặc xác nhận migration đã chạy đạt.

## Bối cảnh

Scaffold và auth hiện dùng Transloco8.4.0. Người dùng muốn chuyển sang ngx-translate. Đây là task migration riêng; không gộp vào plan auth đang REVIEW, không thay đổi giao thức auth để phục vụ đổi thư viện.

Auth giữ REVIEW: thiếu môi trường/kịch bản được phép cho response429 thật, Retry-After kể cả0 và CORS; người dùng giữ nguyên DoD. Migration không đóng hoặc miễn cổng này.

## Quyết định

- Chuyển toàn bộ runtime i18n sang `@ngx-translate/core`; dùng loader HTTP tương thích. Loại bỏ dependency/import/provider/pipe/mock Transloco đang hoạt động sau khi hoàn tất. Không giữ hai engine lâu dài hoặc thêm tầng abstraction tổng quát chỉ để dự phòng.
- Giữ vi mặc định/fallback, en bổ sung, JSON lồng `public/i18n/{vi,en}.json`, tập key và nội dung hiện có trừ chỉnh sửa thật sự cần thiết được nêu trong plan.
- Giữ đổi ngôn ngữ không reload, preference `app.lang` chỉ vi/en và storage lỗi vẫn hoạt động. Đồng bộ text/menu/title/html lang/PrimeNG locale/ngày giờ/số theo lựa chọn mới nhất; response cũ không ghi đè trạng thái mới.
- Giữ primelocale2.5.0, PrimeNG21, Angular21 zoneless và mọi package không liên quan. Không thêm Zone.js để né regression.
- Giữ fallback khi tải dictionary lỗi, cả cache lạnh/ấm; không coi dictionary rỗng là tải thành công hoặc lưu locale tải lỗi. Giữ thông báo dự phòng đã duyệt khi không tải được dictionary nào, không mở rộng hardcoded UI text.
- Translation cần phản ứng với thay đổi ngôn ngữ và chờ dictionary. Không thay máy móc `translate()` bằng `instant()` trong field/computed rồi hiện key thô; chọn stream/signal/API phù hợp version được duyệt và quản lý vòng đời subscription.
- HTTP tải dictionary vẫn qua HttpClient; không gắn credential/refresh/toast API. Không dùng bypass interceptor như cách né kiểm thử. Auth/ProblemDetails/validation giữ code mapping, interpolation traceId và Retry-After0 như cũ; không đổi token/lock/epoch/replay behavior.

## Version đề xuất — cần duyệt trong plan trước cài

Khảo sát npm registry và tài liệu chính thức ngày 2026-10-17:

| Package | Đề xuất exact | Peer metadata | License |
| --- | --- | --- | --- |
| `@ngx-translate/core` | 18.0.0 | `@angular/common >=18`, `@angular/core >=18`, `rxjs >=7` | MIT |
| `@ngx-translate/http-loader` | 18.0.0 | Angular common/core >=18, core >=18.0.0 | MIT |

Peer ranges nhận Angular21/RxJS7 nhưng **không thay bằng chứng chạy thật zoneless**. Agent kiểm lại nguồn/API của exact version, trình dependency/lockfile diff dự kiến trong plan; chưa cài, không force/legacy-peer-deps hoặc nâng stack ngoài scope.

Tài liệu v18 dùng `provideTranslateService` với loader provider bên trong; `provideTranslateHttpLoader` mặc định prefix `/assets/i18n/`, failOnError=false. Plan phải đặt đúng `/i18n/`, giữ nhận diện HTTP failure (đề xuất failOnError=true) và không vô tình bỏ qua interceptor. `use()` latest-call-wins không tự chứng minh các side effect locale/storage/title cũng đúng. Chi tiết triển khai cần test, không copy logic fallback riêng Transloco.

## Plan và nghiệm thu

1. Task mới `refactor-i18n-ngx-translate`; `/start-task` chỉ khảo sát/lập plan rồi dừng. Navigator review và chụp snapshot trước khi người dùng duyệt. Agent không sửa governance/SPEC/ADR.
2. Inventory production/test/config và baseline auth r13-nav; liệt kê chỗ đổi i18n trong auth/http, không refactor thuật toán auth. Không sửa historical plans/evidence hoặc tick auth DONE.
3. Kiểm hành vi: loader/config thực; key parity/interpolation/missing-code fallback; cold start/dictionary chậm; lỗi target với fallback cache lạnh/ấm; cả dictionary lỗi; đổi vi→en→vi với response đảo thứ tự; storage throw; menu/title/form validation/toast và locale PrimeNG/ngày/số. Chạy zoneless thật, không chỉ manual detectChanges để che lỗi.
4. Chạy sáu quality commands hiện có. Không giảm assertion/skip test hoặc sửa expectation chỉ để xanh; auth regression phải tiếp tục bao phủ behavior sau thay mock/provider i18n.
5. Browser app thật đổi vi/en không reload, title/menu/validation/toast và PrimeNG đồng bộ, console không lỗi/cảnh báo ngoài ca lỗi cố ý. Mutation có mục tiêu cho late response/title hoặc fallback; Navigator tự kiểm và đánh giá phần evidence auth bị ảnh hưởng.
6. Evidence auth cũ chỉ đúng snapshot cũ. Kế thừa phần token/lock không đổi khi diff chứng minh; i18n/auth UI/config/tests đã đổi phải có bằng chứng hậu migration. Không rerun toàn matrix hai tab/ép429 chỉ vì đổi thư viện; không gọi task mới độc lập về file hoặc bằng chứng auth.

## Nguồn

- https://ngx-translate.org/getting-started/installation/
- https://ngx-translate.org/reference/configuration/
- https://ngx-translate.org/reference/translate-service-api/
- https://registry.npmjs.org/@ngx-translate%2fcore/18.0.0
- https://registry.npmjs.org/@ngx-translate%2fhttp-loader/18.0.0
