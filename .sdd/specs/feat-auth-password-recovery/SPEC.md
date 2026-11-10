# SPEC — Khôi phục mật khẩu FE bằng email

- Status: **APPROVED**, revision r1; nội dung hành vi giữ nguyên bản r1 trình duyệt.
- Ngày: 2026-10-29.
- Issue: https://github.com/hhh10234/hqscare-web/issues/10 — assignee quangviet123, enhancement, estimate L / confidence Medium.
- Người duyệt SPEC: người dùng trực tiếp trong phiên Navigator hiện tại, xác nhận **“chốt và duyệt”** ngày 2026-10-29; bao gồm Q1–Q5 và yêu cầu r1.
- Bản áp dụng cho agent: `.sdd/specs/feat-auth-password-recovery/SPEC.md` trong repo FE. Bản lưu Navigator giữ basename DRAFT để liên tục lịch sử; trạng thái hiện hành theo metadata này.
- Phạm vi approval: chốt hành vi SPEC và cho phép lập plan CORE DRAFT. **Không phải approval plan, quyền viết code, Git hoặc runtime.** Agent dừng sau plan để review/snapshot/approval riêng.

## 1. Nguồn và giới hạn chứng cứ

### 1.1. Baseline quan sát, chưa phải snapshot preapproval

- FE HEAD: `82f3d7e93ccee6a6afcd879d75f8ef7742c6c2ca`, local develop. Kiểm lại trong lượt soạn r1: modified `package-lock.json` và `src/environments/environment.development.ts`; không sửa/restore/nhận ownership hai file này.
- BE HEAD: `0bc4f0815cc9acbb6642ca6b1c5d56ac17bf63ae`, working tree sạch tại lượt kiểm. Nhánh local vẫn `feature/vietvq_recovery-password`, không gọi là develop.
- Publication BE: `0bc4f0815cc9acbb6642ca6b1c5d56ac17bf63ae`; source commit `0c76214035dddd5b314972fd6850d69f250a261e`.
- OpenAPI đã kiểm trước lượt soạn: SHA-256 `A5D060011E62B5D0079F0E8D0C2D0FF269C100FF5D794D3311C96795FE0264D6`, 329 error codes / 13 operations; BE và FE khớp nguyên byte. Không cần api:sync. Khi chạy gate phải kiểm drift lại, không coi quan sát cũ là kết quả api:check.
- SPEC BE `.sdd/specs/feat-auth-account/SPEC.md` v0.12 §10: APPROVED/nghiệm thu theo hồ sơ BE. Test lịch sử dùng sender giả; runtime/SMTP thật trên máy này **UNVERIFIED**. Timing enumeration vẫn UNVERIFIED theo §10.7; không suy an toàn từ cùng status/body.
- Rule FE đã đọc cho r1: task-management, api-client, http-auth, routing, i18n, angular; styling §1–200 và testing đầy đủ. Agent vẫn phải đọc toàn bộ rule áp dụng và ADR live theo command trước lập plan.
- Chưa có plan task, snapshot, test/build/mutation hoặc browser evidence. SPEC không phải raw output tool và không phải hồ sơ nghiệm thu.

### 1.2. Thiết kế và quyết định đã có

Figma file `oohcl5TuMf6BC8JsxTFhC9`, đã đọc qua MCP trong cùng task:

| Frame | Node | Kích thước tham chiếu |
| --- | --- | --- |
| Forgot Password Desktop | 39:486 | 1440 × 900 |
| Forgot Password Mobile | 39:518 | 375 × 840 |
| Reset Password Desktop | 39:542 | 1440 × 998 |
| Reset Password Mobile | 39:623 | 375 × 840 |

- URL gốc: `https://www.figma.com/design/oohcl5TuMf6BC8JsxTFhC9/Authentication?node-id=<node-with-hyphen>&m=dev`.
- Mobile reset có Form `39:659` rỗng. **Người dùng đã đồng ý bổ sung đầy đủ chức năng desktop cho mobile**: email/change email, mã, mật khẩu mới/xác nhận, toggle, đặt lại, gửi lại/chờ, quay về đăng nhập.
- Chưa sửa Figma. Figma là tham chiếu hierarchy/bố cục, không phải yêu cầu pixel-perfect; source theme/font/field base và responsive/a11y được ưu tiên theo rule hiện hành.
- Các quyết định backend đã công bố là đầu vào hợp đồng; approval BE không thay approval FE hoặc quyền runtime hiện tại.

## 2. Mục tiêu và phạm vi

Người dùng chưa đăng nhập đi từ Login đến yêu cầu khôi phục bằng email đã đăng ký, nhận mã qua kênh mail, nhập mã cùng mật khẩu mới và xác nhận trong một POST; thành công quay lại đăng nhập bằng **username**, không đăng nhập tự động.

Trong scope: hai màn hình desktop/mobile, routing registry/lazy auth routes, feature service dùng client sinh, validation, request/resend/confirm state, HTTP public exclusions và error ownership hẹp, i18n/a11y/theme, tests/mutation/runtime theo quyền được cấp.

### Ngoài scope

- Không có bước verify OTP/API xác minh riêng, SMS, đăng ký, đổi mật khẩu khi đang đăng nhập, quản trị user hoặc PRD mới.
- Không sửa BE, schema, generated output, CONSTITUTION, thuật toán Web Locks/token rotation/reuse/epoch, storage auth hoặc guest guard chung.
- Không thêm auto login, xác thực bằng email thay username, API polling trạng thái SMTP hoặc endpoint giả.
- Không cài/nâng package; package hoặc coverage tooling mới phải trình riêng trong plan nếu thật sự cần.
- Không refactor toàn Login/shell/theme, tạo shared abstraction khi chưa có nhu cầu hoặc đổi palette để sao Figma.
- Không commit/push/PR/merge, gửi mail thật hoặc gọi endpoint thay đổi mật khẩu khi chưa có quyền riêng.

## 3. Hợp đồng backend và tích hợp hiện có

| API | Model/hàm sinh hiện có | Thành công | Lỗi |
| --- | --- | --- | --- |
| POST `/api/auth/password-reset/request` | `RequestPasswordResetCommand { email: string }`; `authRequestPasswordReset` | 202, body rỗng | 400 validation; 409 conflict lưu; 429; 500/network |
| POST `/api/auth/password-reset/confirm` | `ConfirmPasswordResetCommand { email: string; code: string; newPassword: string }`; `authConfirmPasswordReset` | 200, body rỗng | 400 validation; 401 `Auth.InvalidPasswordResetCode`; 409 concurrency; 429; 500/network |

- `Api.invoke(...)` trả Promise; feature service gọi client, component không inject Api/HttpClient. Không DTO tay, không sửa hàm/model sinh. Model confirm không chứa confirmPassword.
- 202 chỉ là tiếp nhận; cùng status/body cho email không tồn tại/không hoạt động, trong cooldown và SMTP lỗi sau tiếp nhận. Không khẳng định đã gửi/đã kích hoạt mã.
- Mã là string đúng 6 chữ số ASCII, bảo toàn số 0 đầu. Thời hạn 10 phút bắt đầu từ kích hoạt sau SMTP thành công, không phải lúc FE nhận 202.
- Backend áp tối thiểu 1 phút giữa các lần tiếp nhận gửi theo email chuẩn hóa; trong khoảng chờ vẫn 202 và không gia hạn cooldown. Mã mới kích hoạt mới vô hiệu mã cũ; lỗi SMTP có thể giữ mã cũ.
- Sai tối đa 5 lần trên một mã; lần sai thứ năm làm mã mất hiệu lực. API không trả số lần còn lại hoặc nguyên nhân invalid chi tiết.
- Rate limit IP: request 5/60 giây, confirm 10/60 giây; 429 `Common.TooManyRequests` và Retry-After. FE không tự phát đủ request để ép rate limit trong runtime chưa được phép.
- Confirm thành công thu hồi toàn bộ phiên cũ của tài khoản ở BE. 409/DB failure có thể xảy ra sau khi mã đã tiêu thụ/mốc thu hồi đã ghi; không được hứa mật khẩu/phiên chắc chắn chưa đổi khi kết quả không rõ.

### Điểm tích hợp xác định từ source

- `core/http/constants/http-endpoints.constants.ts:4–8` hiện chỉ loại login/register/refresh-token. Bearer và refresh interceptor dùng exact pathname qua `isExcludedAuthEndpoint`; cần delta hẹp cho cả hai reset endpoints.
- `core/http/error.interceptor.ts:230–263` chỉ trả ProblemDetails trực tiếp cho login 401; reset phải nhận lỗi theo hợp đồng caller rõ ràng, không rơi vào nhánh bảo mật/logout của endpoint protected.
- Global interceptor hiện sở hữu toast 409/429/5xx/network; `HandledHttpError` giữ status/problem/traceId/retryAfter. Giữ ownership để không tạo toast/banner lỗi trùng lặp.
- `parseRetryAfterHeader` hiện chỉ nhận integer 0–300, ngoài miền/date/thiếu → null; không tự mở rộng parser chung trong task này.
- Registry Login hiện `/auth/login`, `guestOnly: true`; `guestGuard` chờ bootstrap khi checking rồi redirect authenticated tới returnUrl đã sanitize hoặc Home.
- `AuthService.sessionState`, `sessionEpoch`, `currentEpoch` có sẵn. `logout(explicitTargetEpoch?)` có navigation, storage/broadcast và logout HTTP; không phải API chỉ xóa form hoặc xác nhận reset.

## 4. Quyết định FE đã duyệt

**Q1–Q5 được người dùng chốt và duyệt ngày 2026-10-29 trong SPEC r1.** Chúng cụ thể hóa WHAT/UX; tên file/component/HOW còn để plan agent trình.

| ID | Quyết định | Lý do / hệ quả |
| --- | --- | --- |
| Q1 | Thêm `/auth/forgot-password` và `/auth/reset-password` là registry leaf public guestOnly, ẩn navigation, lazy ngoài AppLayout như Login. Không alias mới. | Giữ kiến trúc auth hiện tại; authenticated theo guestGuard hiện hữu, không cho reset trực tiếp trong phiên đăng nhập. |
| Q2 | Email và state luồng chỉ giữ memory trong vòng đời recovery. Reload/direct reset thiếu context → forgot; không mang email/code/password qua URL, history.state, session/local storage. Recovery không kế thừa returnUrl; quay Login canonical không query/fragment. | Giảm lưu dữ liệu nhạy cảm, chấp nhận reload phải nhập lại email; tránh thành công reset dẫn tự động tới protected route. |
| Q3 | Reset không ghi/xóa auth storage, không gọi logout, không broadcast thu hồi. Khi session đổi khỏi anonymous hoặc epoch thay đổi, vô hiệu attempt UI cũ, xóa dữ liệu recovery; không để callback reset cũ navigate/toast/xóa phiên mới. | Luồng dành cho khách; BE thu hồi theo tài khoản. Không biết identity tài khoản của phiên mới nên không thể xóa mù quáng. Session mới có thể vẫn bị BE thu hồi nếu thuộc chính tài khoản reset; protocol auth hiện hành xử lý, không FE suy đoán. |
| Q4 | Sau request/resend202 đặt khoảng chờ UX 60 giây tính từ lúc FE nhận phản hồi; không hiển thị countdown hết hạn OTP chính xác. Giữ deadline qua đổi email/back trong cùng context; refresh bỏ context. | API không có thời điểm nhận/kích hoạt; 60 giây là guard UX bảo thủ, không phải cooldown/OTP authoritative. Backend vẫn bảo vệ khi reload/đa tab. |
| Q5 | Confirm409/5xx/network: không auto retry; xóa code/password, giữ email và buộc quay nhánh xin mã mới trước confirm tiếp. Có hướng dẫn có thể đăng nhập lại hoặc xin mã mới; không báo thành công/thất bại chắc chắn khi outcome chưa rõ. | Mã có thể đã bị tiêu thụ và phiên có thể bị thu hồi. Đổi lại, lỗi mạng trước khi tới BE cũng cần xin lại mã theo lựa chọn bảo thủ này. |

## 5. Yêu cầu chuẩn tắc đã duyệt

Các SHALL dưới đây là yêu cầu của SPEC r1 APPROVED. Agent dùng để lập plan DRAFT; chỉ triển khai sau khi plan đúng revision có snapshot Navigator COMPLETE và được người phụ trách duyệt riêng.

### Routing và vòng đời

- **FE-001**: Khi anonymous bấm Forgot password ở Login, hệ thống SHALL mở route forgot từ registry thay placeholder toast. Hai recovery leaf SHALL có title i18n, guestOnly và không hiển thị menu; không thay aliases/guard/returnUrl policy chung.
- **FE-002**: Khi direct/reload route reset không có context email từ request202 trong recovery memory, hệ thống SHALL chuyển forgot mà không gửi API. Route admission SHALL tuân guestGuard/bootstrap hiện hữu; không quyết định từ checking.
- **FE-003**: Khi đổi email/back Login/ra khỏi recovery/destroy, hệ thống SHALL hủy hiệu lực callback UI liên quan và xóa code/password/xác nhận. Đổi email có thể giữ email để sửa và deadline UX hiện hữu; thoát recovery xóa cả email/context. Không persist dữ liệu qua URL/storage/history.
- **FE-004**: Khi một operation bắt đầu, hệ thống SHALL chụp operation identity, context generation và epoch đang ổn định anonymous; trước submit, áp dụng response và phát navigation/toast chậm SHALL kiểm lại ownership/trạng thái. Kết quả stale SHALL không mutate form/context mới, xóa auth, navigate hoặc hiển thị notice cũ. Promise bị bỏ kết quả không đồng nghĩa HTTP đã hủy hoặc BE chưa thực hiện.
- **FE-005**: Khi auth state chuyển checking/authenticated hoặc epoch thay đổi trong luồng, hệ thống SHALL vô hiệu recovery attempt và clear sensitive fields, chặn submit mới khi checking. Khi phiên mới ổn định authenticated và recovery vẫn là route đang active, hệ thống SHALL rời recovery tới Home từ registry theo guest policy không có returnUrl; nếu navigation khác đã thay thế recovery thì không điều hướng lại. Khi chỉ epoch đổi nhưng trạng thái đã ổn định anonymous, hệ thống SHALL về forgot với context mới rỗng; không gửi API tự động. Integration test SHALL chứng minh không redirect tạm Login/xóa phiên mới. Không sửa thuật toán auth nền.

### Request, resend và thời gian

- **FE-006**: Khi submit email hợp lệ và không busy/cooldown, hệ thống SHALL gửi đúng một request bằng generated model/hàm. Email được trim khoảng trắng ngoài; không tự lower-case/rewrite địa chỉ theo giả định backend. Khi202 đúng context, chuyển reset và hiển thị notice có điều kiện, không thông báo chắc chắn đã gửi mail.
- **FE-007**: Email SHALL required, đúng định dạng theo validator hiện hữu phù hợp contract, tối đa256 ký tự sau trim. Form invalid SHALL không gọi API; hiển thị lỗi khi touched/submitted và focus lỗi phù hợp. BE vẫn quyết định hợp lệ.
- **FE-008**: Sau request/resend202, hệ thống SHALL đặt deadline UX 60 giây. UI SHALL tính remaining từ deadline, không trừ biến một lần mỗi tick; cập nhật đúng khi tab background/wake và dọn timer khi destroy. Không gọi API/poll khi countdown về0.
- **FE-009**: Resend SHALL gọi cùng request endpoint với email context. Trong request/confirm/resend pending SHALL chỉ có một mutation của recovery đang chạy, chống double-submit/Enter+click. Resend202 SHALL xóa code/password/xác nhận cũ, reset deadline và chỉ hiển thị thông báo tiếp nhận có điều kiện; không tuyên bố mã cũ đã bị BE vô hiệu.
- **FE-010**: Hướng dẫn SHALL nói mã có hiệu lực10phút từ khi được kích hoạt/gửi thành công theo hợp đồng, không dựng mốc expiry từ202. UI SHALL không tự đếm sai5lần, hiển thị số lần còn lại hoặc phân biệt account missing/expired/consumed/exhausted từ cùng401.

### Confirm và validation

- **FE-011**: Mã SHALL là text string khớp `[0-9]{6}`, với inputmode numeric/autocomplete one-time-code phù hợp; không dùng number input/parseInt làm mất số0. Paste một mã6số SHALL giữ nguyên; không âm thầm cắt chuỗi sai để biến thành hợp lệ.
- **FE-012**: Mật khẩu mới SHALL required, ít nhất8ký tự và có chữ hoa, chữ thường, số, ký tự trong tập `! ? * . @ # $ % ^ & + =` theo contract. Không trim/normalize/rewrite mật khẩu hoặc cấm thêm ký tự mà contract không cấm. Xác nhận SHALL required và khớp nguyên giá trị; chỉ gửi email/code/newPassword.
- **FE-013**: Khi form hợp lệ và không busy/rate-blocked, confirm SHALL gửi một POST duy nhất, không có verify trung gian/auto retry. Controls mutation/change-email SHALL có trạng thái loading/disabled rõ và phòng re-entry cả handler, không chỉ CSS.
- **FE-014**: Khi confirm200 đúng context anonymous chưa bị thay thế, hệ thống SHALL clear recovery data, chuyển Login canonical và hiển thị notice dịch được rằng mật khẩu đã đặt lại, các phiên cũ bị thu hồi và cần đăng nhập bằng username. Không autoauth, prefill mật khẩu/username bằng email hoặc gọi logout.

### HTTP, lỗi và ownership

- **FE-015**: Hai reset endpoint SHALL bị loại khỏi ambient Bearer và refresh/replay bằng exact parsed pathname trong boundary API hiện hữu, kể cả lúc token đang có.401 reset SHALL không refresh, replay, logout, ghi auth storage/broadcast hoặc redirect như token reuse. Giữ regression protected refresh-once và exclusions khác, không loại toàn prefix `/api/auth`.
- **FE-016**:400 SHALL map validationErrors bằng field/code đã sinh tới email/code/newPassword; field rỗng/không map được thành form error an toàn, không bỏ lỗi. errors/message/detail từ BE không được hiển thị thẳng; known code dùng generated constants + mapping dịch, unknown code/status có fallback và traceId nếu có. ConfirmPassword chỉ có validation FE.
- **FE-017**: Confirm401 `Auth.InvalidPasswordResetCode` SHALL có thông báo trung tính “mã không hợp lệ hoặc đã hết hạn” và hướng xin mã mới; không phân biệt tài khoản/lý do hoặc auto request mã. Giữ người dùng trên reset; xóa code/password/xác nhận để nhập lại, email giữ nguyên. Không khẳng định còn lần thử.
- **FE-018**:429 SHALL giữ ownership toast toàn cục hiện hữu; feature không tạo toast/banner lỗi trùng. Feature SHALL dùng retryAfter được parser hiện hữu chấp nhận để chặn đúng operation bị429; request và resend cùng nhóm, confirm riêng. Deadline hiệu lực là max(deadline hiện có, now + retryAfter). Giá trị0 SHALL không bị thay bằng default hoặc tạo loop; null/malformed/out-of-range/date SHALL không tạo deadline suy đoán, chỉ manual retry với pending guard và deadline UX còn hiệu lực. Backend tiếp tục là rate-limit authority.
- **FE-019**: Request409/5xx/network SHALL không chuyển reset hoặc báo đã nhận202. Confirm409/5xx/network SHALL xử lý outcome không chắc chắn theo Q5; không auto retry. Dùng notice hướng dẫn trạng thái không chắc chắn khác vai trò với global error toast; không lặp cùng nội dung lỗi. Không tự gọi logout/đổi mật khẩu khác/kiểm credential để xác định outcome.
- **FE-020**: Plan SHALL mô tả shape lỗi thực tế tới caller qua interceptor stack, đặc biệt reset401/ValidationErrors/HandledHttpError, và cách chặn side effect stale. Mọi delta error interceptor SHALL chỉ đúng reset endpoint cần thiết; không thay ownership/phân loại login/register/refresh/protected. Success/error callback cũ và toast đợi dictionary SHALL được kiểm theo lifecycle ownership; nếu cần context metadata mới thì trình chính xác trong plan, không bỏ guard chung để tránh test.

### UI, i18n và bảo mật

- **FE-021**: UI SHALL giữ hierarchy Figma, tái dùng asset/identity hiện có và theme/font/field base thật. Mobile reset SHALL đủ chức năng desktop theo quyết định đã có. Dùng Tailwind scale/PrimeNG21 public API, không pixel-copy/palette riêng/SCSS né rule. Không tạo asset/font download mới nếu asset khớp đã có.
- **FE-022**: Hai password field SHALL dùng PrimeNG Password/toggle qua API public, autocomplete new-password, accessible name cho toggle/field, keyboard focus-visible và không che label/helper. Form SHALL có label/required/invalid/aria-describedby, thông báo trạng thái đọc được bằng assistive tech; countdown không aria-live đọc mỗi giây. Điều hướng dùng anchor/routerLink đúng registry và một Tab stop; submit/resend là button đúng type.
- **FE-023**: UI SHALL dùng English-text keys/TranslatePipe và vi translation theo rule hiện hành, en text fallback và interpolation đúng. Title/validation/helper/status/toast/aria SHALL phản ứng dictionary readiness/lang, không dùng instant trước readiness. Không thêm language/debug control production chỉ để test en.
- **FE-024**: Layout SHALL reflow thực ở320/375/390px và desktop1280/1440, màn thấp có scroll tự nhiên, không horizontal overflow hoặc fixed-height cắt form. Kiểm Light/Dark, contrast/focus trên nền thật, reduced-motion/forced-colors khi áp dụng; không thay viewport/DPR thành bằng chứng native zoom.
- **FE-025**: Không log/email payload/OTP/password/token/cookie, analytics/session replay dữ liệu form hoặc persist secret. Không read/dump credential để kiểm chứng. Runtime dùng account/mailbox và môi trường được cấp riêng; evidence/screenshot tránh trường nhạy cảm/OTP/password/request body kể cả fixture. Mạng/SMTP/timing chưa kiểm SHALL ghi UNVERIFIED, không thay bằng mock PASS.

## 6. Ma trận kịch bản và kiểm thử dự kiến

| Given / When | Then | SHALL | Kiểm dự kiến |
| --- | --- | --- | --- |
| Anonymous bấm Forgot; deep link từng route; reload reset mất context | Routes thật/guest policy đúng, không gọi request tự động | 001–003 | RouterTestingHarness + App/routes thật; browser |
| Checking có deferred bootstrap; phiên mới authenticated | Chờ settlement, không hiện/submit như guest rồi giành redirect | 002,004–005 | Guard/feature integration |
| Email trống/sai/257ký tự; sửa email đang có server error | Không API trước valid; lỗi field đúng vòng đời | 006–007,016 | Typed form/DOM + HTTP |
| Request202 cho mọi kết quả backend ẩn | Notice có điều kiện, reset context; không khẳng định gửi mail | 006,010 | Service/component + runtime khi được phép |
| Resend trong60giây, tab background/wake, đổi email/back | Không request trước deadline; deadline không reset sớm; teardown sạch | 008–009 | Fake clock có cleanup + browser |
| Code012345/paste6số; code5/7số hoặc ký tự khác | Giữ012345 nguyên byte, input sai không submit | 011 | Form + captured request assertion không log body |
| Password boundary/mismatch/toggle keyboard | Policy đúng, confirmPassword không lên wire | 012–013,022 | Validators/DOM + browser |
| Double click/Enter; resend và confirm tranh nhau | Một mutation pending, không duplicate POST | 009,013 | Deferred Promise + HTTP stack |
| Confirm401/400/unknown problem | Lỗi form đúng, không token/refresh/replay/logout/navigation | 015–017,020 | HTTP interceptors thật + feature integration |
| Có ambient token; lookalike URL/external host/reset path suffix | Chỉ exact reset exclusion, protected boundary giữ nguyên | 015 | Bearer/refresh/url regression |
|429 header0/1/60/300/null/malformed/date/>300 | Parse theo rule live; đúng nhóm deadline, một toast, không auto retry | 018 | HTTP+feature+clock; runtime429 riêng khi có quyền |
| Confirm409/500/network và request cùng lỗi | Không success; confirm cần mã mới, không retry mù | 019 | Status/error shape integration |
| Confirm200 ở anonymous ổn định | Clear dữ liệu, Login canonical + notice, không logout/autoauth | 014 | Router/service/DOM + runtime |
| Response request/resend/confirm success/error đến muộn sau đổi email/thoát/session mới | Không cập nhật/notice/navigate cũ, không ảnh hưởng E2 | 003–005,020 | Deferred response + auth lifecycle integration; đa tab runtime |
| Dictionary cold/delayed/en programmatic/theme/viewport | Text/title/ARIA và trạng thái đúng, không overflow/focus mất | 021–024 | Engine/providers thật + browser theo quyền |

## 7. Tiêu chí nghiệm thu — chỉ Navigator tick

- [ ] AC-1: Routes/entry/back/change-email/deep-link/reload đúng FE-001–005, có chứng cứ routes thật và browser.
- [ ] AC-2: Request/resend202 trung tính, pending/deadline/429 và không tự suy expiry/delivery đúng FE-006–010/018.
- [ ] AC-3: Validation/email/code012345/password/confirm payload và success username-login đúng FE-011–014/016–017.
- [ ] AC-4: Hai endpoint public không Bearer/refresh/replay/logout; protected auth regression giữ nguyên, FE-015/020.
- [ ] AC-5: Network/409/500, unknown code/traceId, error ownership và stale callback/phiên E2 được kiểm đúng FE-004–005/016–020.
- [ ] AC-6: Mobile đủ chức năng; Light/Dark, vi/en theo cơ chế hiện hữu, keyboard/a11y/reflow được kiểm đúng FE-021–024.
- [ ] AC-7: Gate repo đạt, coverage business logic mới >=80% được đo đúng; mutation GREEN → RED assertion hành vi → byte/hash restore → GREEN cho nhóm mới, không skip/nới gate.
- [ ] AC-8: Browser/app/API thật và thu hồi phiên được kiểm trong quyền được cấp; giới hạn SMTP/timing/đa tab ghi rõ, không dùng historical BE acceptance thay runtime FE.
- [ ] AC-9: Diff đúng scope, giữ thay đổi có sẵn; plan/evidence/transcript/snapshot truy vết được, agent bàn giao REVIEW; Navigator nghiệm thu độc lập. Git/merge/issue close tuân quyền riêng.

## 8. Chiến lược kiểm chứng và gate

### 8.1. Gate có sẵn, chưa chạy

Plan dùng command thật qua `.claude/tools/run-evidence.ps1`, create-only và giữ exit code/warning/failure. Tối thiểu theo rule live: build, lint --max-warnings0 qua script, format:check, test --watch=false, tsc spec theo config thật, api:check với nguồn đã kiểm drift, check:licenses; thêm check:site-identity/test:scripts khi phạm vi ảnh hưởng yêu cầu. Không đoán CLI coverage/tsconfig; agent phải đối chiếu script/Angular config thật, trình package mới nếu thiếu công cụ.

Nguồn api:check dự kiến dùng OPENAPI_SOURCE trỏ `C:\Users\ADMIN\Downloads\HQS\hqscare-server\src\Api\openapi.json` sau kiểm commit/changelog/full hash lại. Không sync để chữa gate hoặc sửa BE/schema/generated.

### 8.2. Mutation dự kiến, HOW phải review trong plan

- Phá public exclusion riêng từng reset endpoint → assertion không Bearer/không refresh/replay phải RED.
- Bỏ busy guard hoặc nhận response generation cũ → double-submit/stale-response test tương ứng RED.
- Chuyển code sang number hoặc bỏ password-match validator → case012345/mismatch RED.
- Bỏ deadline guard hoặc xử lý retryAfter0 bằng truthiness → assertion thời gian/0 RED.
- Bỏ guest metadata/route wiring hoặc clear-sensitive/success ownership guard → routes/lifecycle integration RED.
- Bỏ translation binding/ARIA/Tab reachability quan trọng → assertion DOM/engine thích hợp RED; browser vẫn cần riêng cho keyboard thật/contrast.

Mutation phải trên code path thật, chạy đủ test liên quan; compiler error/timeout/test không chạy không tính RED. Ưu tiên bản chép cô lập không junction/symlink; working tree cần quyền/backup hash/ownership/restore byte rõ trong plan. Không tự mutation ở lượt soạn SPEC.

### 8.3. Runtime và quyền

- Anonymous UI/browser có thể tách khỏi gọi API thật. Quyền browser/API/test account/mailbox hiện **chưa cấp** cho task này; rule ghi quyền phiên cũ không tự áp dụng.
- Happy path thật cần BE/worker/DB/Redis/SMTP môi trường test và email do người phụ trách cho phép; không tự cấu hình secret/trust/connection string để vượt blocker.
- Auth/multi-tab integration cần test account do người phụ trách cấp và quyền thu hồi phiên; proof không chứa token/cookie/OTP/password. Test behavior quan sát được, không in auth storage.
-429 thực cần điều kiện/permission riêng, không tự flood/ép bằng fixture server thay app. Không có condition thì UNVERIFIED/BLOCKED tiêu chí liên quan.
- Browser tool theo rule repo; profile bận/không có tool → báo giới hạn, không phá khóa/đổi MCP/permission/driver để lách.
- Evidence/mock/unit chứng minh logic trong phạm vi, không chứng minh delivery/runtime BE. Không kéo inherited auth blockers ngoài scope thành yêu cầu viết lại nền auth; ghi regression boundary và blocker thực tế.

## 9. Cổng triển khai và việc còn mở

1. **Đã hoàn tất cổng SPEC:** người dùng trực tiếp xác nhận “chốt và duyệt” ngày 2026-10-29 cho r1, gồm Q1–Q5. Approval này không ủy quyền Navigator tự duyệt plan hoặc cấp quyền runtime/Git.
2. Navigator cài bản APPROVED vào `.sdd/specs/feat-auth-password-recovery/SPEC.md` cùng delta governance tối thiểu cần thiết trong scope được duyệt; không để agent sửa rule/SPEC.
3. Sau đó giao `/start-task` trong repo FE (đã đọc command thật; chưa gọi): CORE phải thấy SPEC APPROVED trước viết plan. Agent DRAFT plan và dừng; không triển khai chỉ vì issue đã tạo.
4. Review plan: exact files/HOW/error ownership/stale-toast handling/epoch lifecycle/tests/mutation/coverage/runtime quyền/rollback và bảo toàn dirty files. Mâu thuẫn mới phải trả review, không tự chọn cách hiểu.
5. Navigator xác định công cụ snapshot, chụp bản plan + baseline + local files liên quan bằng create-only, manifest/full hash và kiểm integrity COMPLETE **trước** approval plan. Chưa có snapshot tool/bằng chứng thì không approve.
6. Chỉ sau plan đúng revision + snapshot COMPLETE + người phụ trách duyệt mới giao agent code. Agent kết REVIEW; Navigator tự kiểm và tick AC/DoD. Git/PR/merge/đóng issue cần quyền riêng; không tự merge.

### Lịch sử

- 2026-10-29 r1 DRAFT: soạn tại workspace Navigator từ publication BE, Figma đã đọc và source FE hiện tại; chưa sửa code FE/BE, chưa approval, chưa chạy gate hoặc nghiệm thu.
- 2026-10-29 r1 APPROVED: người dùng xác nhận “chốt và duyệt” sau bản bàn giao r1; chốt Q1–Q5 và các yêu cầu. Chỉ cập nhật metadata/trạng thái/lịch sử, không đổi hành vi r1. Cho phép lập plan DRAFT; chưa có approval plan/snapshot/triển khai hoặc nghiệm thu.
