# .rules/http-auth.md — Interceptor, phiên đăng nhập, token, lỗi HTTP

> SPEC `feat-auth-fe` được người dùng duyệt ngày 2026-10-06. Đăng nhập, lưu token, làm mới token và phân quyền là
> feature **CORE**: trước khi viết code vẫn phải lập plan DRAFT, trình các chi tiết cookie/timeout/path/role còn mở,
> chụp snapshot và được người dùng duyệt plan. Không coi SPEC APPROVED là quyền triển khai ngay.
>
> Nguồn hành vi backend (chỉ đọc): SPEC `feat-auth-account` của BE, BE `.rules/api-contract.md`, `.rules/auth.md`,
> BE ADR-003, ADR-016, ADR-018.

## Hành vi backend FE phải xử lý

| Tình huống | Backend làm gì |
| --- | --- |
| Đăng nhập thành công | trả `accessToken` (mặc định 15 phút), `refreshToken` (7 ngày), `expiresAt`, `role` |
| Làm mới token | BE nhận refresh token trong **JSON body**, không đọc cookie. FE giữ token trong cookie không HttpOnly tự ghi từ JSON BE (SPEC auth FE APPROVED); mỗi lần làm mới, token cũ bị xoay vòng |
| Gửi lại refresh token đã xoay vòng | coi là dùng lại (reuse) → **thu hồi mọi phiên** của người dùng |
| Hai request làm mới cùng lúc | request đến sau có thể nhận 409 `Common.ConcurrencyConflict` |
| Token bị thu hồi / token cũ thiếu claim | API cần đăng nhập trả 401 |
| Đăng xuất | cần access token + refresh token trong body; đóng cả phiên |
| Rate limit (đăng nhập, đăng ký, làm mới token; theo IP) | 429 `Common.TooManyRequests` kèm `Retry-After` (BE expose qua CORS trong Task C-3) |
| Mọi lỗi | ProblemDetails có `errorCode` và `traceId`; lỗi 400 có `errors` và `validationErrors[] { field, code, message }`. Sau BE Task C-2: `field` là đường dẫn camelCase có chỉ số mảng (`items[0].name`), `""` là lỗi cả form; lỗi model binding mang mã `Common.*` 2 đoạn (BE ADR-016 §4). Sau Task C-3: `Content-Type: application/problem+json`. Sau Task C-5a: `type` luôn là `https://datatracker.ietf.org/doc/html/rfc9457` cho mọi lỗi (kể cả 415) → không rẽ nhánh theo `type`; dùng `status` và `errorCode` |
| `phoneNumber` rỗng hoặc toàn khoảng trắng (đăng ký, `PUT /api/account/me`) | Sau Task C-5b: lưu `null`, `GET /api/account/me` trả `null`. Số có khoảng trắng ở đầu/cuối vẫn bị 400 `User.PhoneNumber.InvalidFormat` → form trim trước khi gửi, rỗng thì gửi `null` (`.sdd/requests/backend-contract.md`) |

## Dùng mã lỗi generated trong TypeScript (chốt 2026-10-20)

- Nguồn mã lỗi đã biết là `x-error-catalog.codes` trong bản OpenAPI FE đã sync và kiểm hash; không duy trì danh sách
  const/enum viết tay. `ng-openapi-gen` không tự chuyển vendor extension này thành const: cần generator riêng theo plan
  được duyệt, output deterministic và có kiểm drift. Không sửa tay client/model sinh sẵn.
- Khi artifact const đã được sinh và nghiệm thu, code TypeScript viết tay phân nhánh hoặc ánh xạ theo **mã lỗi backend
  đã biết** phải tham chiếu const đó (so sánh, `switch`, danh sách mã, computed key của bảng mapping), không chép string
  literal mã lỗi rải rác hoặc lập danh sách song song. Tên export/path import theo artifact thực tế đã duyệt, không đoán.
- Lỗi cấp response đọc `ProblemDetails.errorCode`; lỗi validation đọc từng `validationErrors[].code`. `errors` chỉ là
  dictionary message theo field, không phải mã lỗi. Không suy diễn vị trí mã từ tên const hoặc chỉ từ HTTP status;
  cùng mã có thể xuất hiện ở cả response và validation theo contract.
- DTO nhận từ BE vẫn là `string` mở. Không cast mã nhận được thành union mã đã biết, không dùng non-null assertion
  để giả định mọi mã đều có trong bảng mapping. Mã lạ, thiếu mã hoặc payload lỗi không hợp lệ phải có thông báo fallback
  an toàn; không nuốt lỗi hoặc mất `traceId` khi response có. Test phải bao gồm mã chưa có trong catalog.
- HTTP status vẫn dùng cho semantics transport/auth/rate-limit (ví dụ 401, 429, status 0); không bắt buộc thay mọi nhánh
  status bằng error code. Không rẽ nhánh theo message đã dịch, `title`, `detail` hoặc `type` của ProblemDetails.
- Ngoại lệ cho string literal: chính output generated, test/fixture kiểm wire contract và mã lạ, khóa trong tài nguyên
  i18n, ví dụ/tài liệu hợp đồng. Test hợp đồng có thể giữ literal độc lập để phát hiện giá trị const bị sinh sai; ngoại lệ
  không cho phép thêm bảng mã viết tay trong production TS. Quy tắc này chỉ áp dụng mã backend, không áp mã validation
  cục bộ của Angular/form.
- **Chuyển tiếp:** tại thời điểm chốt rule, task sync catalog đã DONE nhưng generator const chưa được triển khai/nghiệm
  thu. Không tạo import giả hoặc const viết tay để đáp ứng rule. Plan generator phải xác định tên/export, pipeline và test;
  việc chuyển các consumer hiện có sang const cần phạm vi được duyệt riêng hoặc được liệt kê rõ trong cùng plan. Rule này
  không tự cấp quyền sửa auth/HTTP/i18n hoặc mở lại task đã DONE.

## Hướng đã chốt (người dùng chọn ở SPEC BE v0.4)

- **Làm mới token một luồng (single-flight), kể cả giữa nhiều tab**: tại một thời điểm chỉ một request làm mới chạy;
  các request 401 khác chờ kết quả đó rồi gửi lại. Tab khác dùng kết quả của tab đã làm mới, không tự gửi refresh token
  cũ (sẽ bị coi là reuse).
- 401 ở API cần đăng nhập → làm mới **đúng 1 lần** rồi gửi lại request. Làm mới thất bại hoặc gửi lại vẫn 401 →
  kết thúc phiên theo SPEC, về đăng nhập. Replay trả lỗi nghiệp vụ/403/500 không tự đồng nghĩa phiên hết hạn;
  xử lý theo loại lỗi, không biến mọi lỗi sau refresh thành logout.
- Access token giữ trong bộ nhớ. Refresh token lưu trong cookie **không HttpOnly do FE tự ghi** từ JSON BE; BE vẫn nhận refresh/logout bằng JSON body. Cookie đọc được bởi JavaScript/XSS; Web Locks điều phối rotation đa tab, thiếu Web Locks thì không tự refresh và yêu cầu đăng nhập lại. Chi tiết cookie/timeout/path/role phải được duyệt ở plan auth riêng; xem SPEC APPROVED.

## Quyết định đã duyệt và chi tiết chờ plan auth

1. Người dùng chọn **FE tự ghi cookie không HttpOnly** từ JSON login/refresh; BE vẫn nhận refresh/logout trong JSON body.
   Không dùng localStorage/sessionStorage để giữ refresh token hoặc cookie HttpOnly/BE `Set-Cookie`. Cookie do FE ghi
   không chống XSS; path phải cho trang SPA đọc (nếu SPA ở `/`, `Path=/`), không khai `Domain` rộng. Plan trình tên cookie,
   `Secure`, `SameSite`, thời hạn, rotation/xóa và kiểm browser/CORS; không tự sửa BE.
2. Web Locks loại trừ refresh đa tab. `BroadcastChannel`/`storage` chỉ thông báo, không phải mutex; thiếu Web Locks hoặc
   không bảo đảm loại trừ thì không refresh và yêu cầu đăng nhập lại. Dấu in-flight bền vững phải ghi trước request;
   sau crash mà chưa biết BE đã xoay token thì không gửi lại bản cũ (SPEC FE-AUTH-004).
3. 409 `Common.ConcurrencyConflict`: chờ token mới của tab thắng trong thời hạn plan duyệt, không retry token cũ;
   401 `Auth.RefreshTokenReused`: xóa phiên và cảnh báo bảo mật. Hết thời hạn chờ thì dừng an toàn. Mất mạng/429 không
   tự retry refresh liên tục; `Retry-After` chỉ đếm ngược nếu header đọc được và hợp lệ.
4. Đăng ký thành công đi login; login thành công chỉ theo `returnUrl` nội bộ an toàn, nếu không về route mặc định.
   Timeout, route cụ thể và semantics role được trình trong plan riêng. BE đã expose `Retry-After` qua CORS ở Task C-3;
   FE chưa kiểm runtime, phải kiểm header trên trình duyệt thật trước khi dựa vào nó.

## Ràng buộc cho các task sau (auth CORE, xử lý lỗi HTTP) — scaffold chưa làm

- Interceptor functional. Thứ tự trong `withInterceptors([...])` (request đi xuôi danh sách, response đi ngược):
  `thông báo lỗi → xử lý 401/làm mới → gắn bearer`. Nhờ vậy lớp thông báo chỉ thấy lỗi **cuối cùng**, sau khi đã làm
  mới và gửi lại — không toast một 401 sắp được khôi phục. Request gửi lại đi qua lớp gắn bearer nên mang token mới.
- Request làm mới token không kích hoạt lại lớp xử lý 401 (không đệ quy); mỗi request gốc gửi lại tối đa 1 lần.
  `login`, `register`, `refresh-token` không gắn bearer và không làm mới khi gặp 401.
- Phạm vi API: parse URL bằng `new URL`, so **origin chính xác** (scheme + host + port) và pathname dưới `/api/`.
  Không `startsWith(environment.apiBaseUrl)` trên chuỗi: `https://api.example.com.evil.test` vẫn khớp tiền tố
  `https://api.example.com`. Request ngoài phạm vi (`/i18n/*.json`, asset, domain khác) đi thẳng: không token,
  không làm mới, không toast.
- Toast lỗi: một chỗ, dịch theo `errorCode` (`.rules/i18n.md`), kèm `traceId` khi response có. Lỗi mạng (status 0)
  không có `traceId` → thông báo lỗi mạng, không bịa mã. Lỗi 400 có `validationErrors`: field map được vào form
  control thì hiện ở field; phần không map được (field lạ, lỗi cấp form) vẫn phải có thông báo chung — không nuốt.
  `field` bằng `""` luôn là lỗi của cả form. Mã `Common.*` 2 đoạn trong `validationErrors` (lỗi model binding:
  `Common.InvalidJsonFormat`, `Common.InvalidInputType`, `Common.InvalidInput`) hiện thông báo chung theo loại lỗi.
- `returnUrl` sau đăng nhập chỉ nhận đường dẫn nội bộ: bắt đầu bằng đúng một `/`, không `//`, không scheme.
  SPEC cần test backslash, control characters, percent-encoding/normalization và redirect nhiều lớp; không chỉ
  kiểm prefix rồi đưa vào location.href. Lỗi parse hoặc dạng mơ hồ dùng route mặc định an toàn.
- SPEC phải có test cho: thứ tự interceptor; 401 → làm mới → gửi lại đúng 1 lần; hai 401 đồng thời chỉ sinh 1 request
  làm mới; URL ngoài phạm vi không có header `Authorization`; `returnUrl` ngoài bị bỏ.
- Kiểu dữ liệu lỗi lấy từ model `ProblemDetails` sinh sẵn. Model đã có `errorCode`, `traceId`, `errors`,
  `validationErrors` (BE C-3; FE sinh từ bản C-4 ở Bước 3, `.rules/api-client.md` › "Hợp đồng sau C-3/C-4"). Không viết
  interface hay ép kiểu để thêm field khác.

## Quyết định hiện hành — Q17 r10 APPROVED 2026-10-16

Người dùng duyệt Phụ lục Q17 r10 của .sdd/plans/2026-10-06-feat-auth-fe-foundation.md, gồm LOGIN_IN_PROGRESS và điểm commit6a. Plan chính r10 đã duyệt 2026-10-13; các mục “chờ plan” phía trên là biên scaffold/lịch sử, không yêu cầu duyệt lại các quyết định này. Đọc ADR-FE-006 và SPEC FE-AUTH-012..015 khi triển khai; chưa DONE/runtime.

- Storage/focus/visibility chỉ trigger reconcile; snapshot dưới state lock, nhả lock trước await. Cùng owner/caller settlement; worker không gọi await ngược owner. Budget5 lượt/1 detached retry và teardown theo phụ lục.
- Guard memory/generation trước storage ở TOKEN_ANSWER và refresh resolve/reject; bảo toàn phiên mới authenticated, handoff phiên mới checking. IO_ERROR/fatal query của phiên hiện tại terminal anonymous/dirty=false, không query/HTTP thừa; timeout query resolve null mới fallback. Không suy rộng “mismatch thì dirty” sang mọi outcome.
- Snapshot stale không cleanup phiên mới; pill có epoch nguồn, gỡ orphan cũ đúng điều kiện, giữ genuine/unknown; token version dương không ép1 khi hydrate. Không đọc shared epoch trong setRevoked.
- T9 pre-write shared epoch/validateAttempt trước mọi ghi dưới state lock; LOGIN_IN_PROGRESS trước cookie; 6a clearTombstone là commit, lỗi abort trước memory/broadcast. 6b dọn orphan marker sau commit; không tạo marker mới cho nextEpoch hoặc làm mất E2 sạch vì marker E1. Giữ comparator/crash matrix và schema marker trong phụ lục.
- Flight Lock -> State Lock, không state-lock await network/timer/query/flight/owner; recovery không lấy lại flight lock đã giữ. Giữ wire message/parser/REFRESH_SUCCESS predicate/newEpoch/logout/reuse notices và request epoch isolation. Không sửa BE/API/interceptor production ngoài §6.

## Khôi phục mật khẩu — SPEC r1 APPROVED 2026-10-29

Người dùng chốt và duyệt SPEC `.sdd/specs/feat-auth-password-recovery/SPEC.md` r1 cho issue #10, gồm Q1–Q5. Đây là approval hành vi để lập plan CORE DRAFT, **không phải approval plan hoặc quyền triển khai/runtime/Git**. Cần snapshot Navigator COMPLETE trước approval plan riêng.

- Bổ sung hai endpoint public exact pathname `/api/auth/password-reset/request` và `/api/auth/password-reset/confirm` vào yêu cầu không ambient Bearer/không refresh/replay khi 401. Không mở toàn prefix auth hoặc đổi boundary origin/path, protected refresh-once và protocol auth hiện hữu.
- Reset401 là lỗi luồng khôi phục, không phải token reuse/logout; giữ error ownership và xử lý response/toast stale theo FE-015–020 của SPEC. Không xóa auth storage, gọi logout hoặc broadcast thu hồi từ recovery; BE thực hiện thu hồi theo tài khoản.
- Cho phép trình trong plan hai registry leaf `/auth/forgot-password` và `/auth/reset-password`, guestOnly/ẩn menu/lazy ngoài AppLayout; thay Forgot placeholder bằng entry của luồng theo SPEC. Phần giới hạn không thêm recovery của task Login cũ chỉ còn áp dụng phạm vi task cũ; không phải cấm issue #10 đã có SPEC riêng.
- Chỉ Navigator cập nhật governance/SPEC. Agent trình exact files/HOW/test/mutation, giữ DRAFT và dừng; không sửa rule, generated output, BE hoặc nền auth để tiện triển khai.
