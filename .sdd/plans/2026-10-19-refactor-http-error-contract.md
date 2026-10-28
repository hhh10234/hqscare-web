# [T-20261019-http-error-contract]: Refactor hợp đồng lỗi HTTP và cách component auth nhận lỗi

**Status:** DONE
(Navigator nghiệm thu ngày 2026-10-19 theo review r13; đã đóng generated drift bằng generator và tự kiểm api:check PASS. Chỉ hoàn tất task refactor này, không đóng auth foundation.)
**Loại:** CORE (cần SPEC)
**Spec:** `.sdd/specs/feat-auth-fe/SPEC.md` (FE-AUTH-008, FE-AUTH-009)
**Session:** 2026-10-19 05:56 +07:00 | Tiếp tục trả sửa R1–R3: 2026-10-19 07:02 +07:00 | Tiếp tục trả sửa R2.1–R2.2: 2026-10-19 08:25 +07:00 | Tiếp tục hoàn tất R3.1: 2026-10-19 08:45 +07:00 | Tiếp tục theo review r4: 2026-10-19 09:12 +07:00 | Tiếp tục theo review r5: 2026-10-19 09:50 +07:00 | Tiếp tục theo review r7 và giải phóng profile browser: 2026-10-19 10:08 +07:00 | Tiếp tục trả R8.1 theo review r8: 2026-10-19 10:42 +07:00 | Tiếp tục trả R9.1 theo review r9: 2026-10-19 11:21 +07:00 | Tiếp tục theo review r10: 2026-10-19 12:00 +07:00 | Thực hiện chuẩn hóa generated theo quyết định duyệt: 2026-10-19 13:12 +07:00

## Intent (WHAT + WHY, không phải HOW)

- **WHAT:** Tái cấu trúc hợp đồng xử lý lỗi HTTP giữa tầng hạ tầng (`error.interceptor`, `http-error.util`) và tầng giao diện (`Login`, `Register`):
  1. Thiết lập thứ tự chuyển đổi lỗi rõ ràng và ranh giới bất khả xâm phạm tại `error.interceptor`: scope URL -> kiểm tra response epoch discard -> phân luồng catchError (bỏ qua `SessionDiscardedError`, cảnh báo `WaiterTimeoutError`, xử lý `isLogoutReq`, kiểm tra error epoch discard) -> **ngoại lệ rethrow nguyên bản `HttpErrorResponse` cho `/api/auth/refresh-token` trước bất kỳ phân loại/bọc lỗi nào** -> phân loại HTTP errors cho caller/UI.
  2. Phân định rõ lỗi nghiệp vụ theo ngữ cảnh endpoint và errorCode: HTTP 409 Conflict tại `/api/auth/register` (ví dụ `User.EmailAlreadyExists` đã xác minh tại BE `UserErrors.cs:10–11`) được truyền dưới dạng `ProblemDetails` về component `Register` để hiển thị trên form, KHÔNG toast global. Lỗi 409 tại refresh endpoint rethrow nguyên bản cho `AuthService.handleRefreshError`. Lỗi 409 không xác định ngoài auth mới fallback toast global.
  3. Tạo class cụ thể `ValidationErrors` (kế thừa `Error`) đóng gói dữ liệu validation từ API model sinh sẵn, `traceId`, `errorCode`, và `detail`, cho phép component phân loại trực tiếp bằng `error instanceof ValidationErrors`.
  4. Tạo class cụ thể `HandledHttpError` (kế thừa `Error`) đóng gói các lỗi đã được thông báo tập trung qua Toast (lỗi mạng/status 0, 5xx, rate limit 429 kèm `retryAfter`, khóa tài khoản 403 `User.AccountLockedTemporarily` và `User.AccountLocked`). Thao tác kết thúc thất bại, `finally` dọn loading, nhưng form không hiển thị banner lỗi trùng lặp.
  5. Cung cấp type guard an toàn và nghiêm ngặt `isProblemDetails(err: unknown): err is ProblemDetails` trong `http-error.util.ts`: cho phép `undefined` cho các thuộc tính optional (khớp hoàn hảo với output của `extractProblemDetails` và `createSafeProblemFallback`), kiểm tra runtime mọi thuộc tính xuất hiện và các phần tử/dictionary lồng nhau, từ chối mixed valid/invalid shapes (như `{ errorCode: 'foo', validationErrors: 42 }` hoặc `{ traceId: 123 }`), không nhận `Error` hay object rỗng, và cung cấp safe fallback `ProblemDetails` khi body rỗng/HTML/unparseable mà không rò rỉ server internals ra UI/log.
  6. Xóa bỏ hoàn toàn việc import `HttpErrorResponse`, các nhánh kiểm tra HTTP status code trong component auth (`Login`, `Register`), và xóa bỏ cả status branching trong các computed signals ngoài catch. Component giữ nguyên cấu trúc `try / catch / finally` trực tiếp, map field validation, hiển thị `traceId` kể cả khi mapped-only qua signal chuyên biệt `formTraceId`.
  7. Thực thi cơ chế chặn gửi lặp / countdown timer 429 bắt buộc theo FE-AUTH-009: kiểm tra submit gate `isSubmitDisabled()` **ngay đầu handler `onSubmit()`** của cả `Login` và `Register` (chặn cả phím Enter và programmatic invocation trong lúc cooldown), kết hợp binding template và `DestroyRef` cleanup timer.
- **WHY:** Hiện tại `error.interceptor` đang ngoại lệ các auth endpoint (`/api/auth/login`, `/api/auth/register`), buộc `Login` và `Register` phải tự kiểm tra `HttpErrorResponse`, tự đọc status code (400, 401, 403, 429), tự phân loại `User.AccountLockedTemporarily` và parse header `Retry-After`. Điều này vi phạm nguyên tắc phân tách trách nhiệm (tầng UI không được phụ thuộc chi tiết giao vận HTTP), dẫn đến phân tán logic thông báo lỗi, nguy cơ hiển thị toast/banner trùng lặp, và làm rò rỉ transport concern vào component. Đồng thời, việc phân định ranh giới rõ ràng đảm bảo `AuthService.handleRefreshError` giữ trọn vẹn quyền sở hữu session cleanup, epoch lock và header `Retry-After` mà không bị can thiệp bởi interceptor.

## Definition of Done của task

- [x] `error.interceptor` tuân thủ flow chuyển đổi lỗi có thứ tự nghiêm ngặt: URL scope -> response epoch discard -> catchError (`SessionDiscardedError` -> `WaiterTimeoutError` -> `isLogoutReq` -> error epoch discard -> non-HttpErrorResponse -> **ngoại lệ refresh rethrow `HttpErrorResponse` nguyên bản trước phân loại HTTP**) -> phân loại lỗi cho caller.
- [x] `AuthService.handleRefreshError` giữ trọn vẹn quyền sở hữu quản lý phiên, epoch/state lock, Web Locks, dọn session, và nhận nguyên vẹn `HttpErrorResponse` kèm header `Retry-After` (tại `auth.service.ts:1307–1314`). `error.interceptor` không tự thực hiện session transition hay xóa session state.
- [x] Phân định rõ 409 Conflict: tại refresh endpoint rethrow nguyên bản cho AuthService; tại `/api/auth/register` (ví dụ `User.EmailAlreadyExists`) ném `ProblemDetails` về form `Register`, không toast global; 409 không rõ nguồn gốc ngoài auth mới toast global.
- [x] Class `ValidationErrors extends Error` được định nghĩa trong `@core/http/http-error.util.ts`, chứa `validationErrors` (từ `ProblemDetails['validationErrors']`), `traceId`, `errorCode`, `detail`.
- [x] Class `HandledHttpError extends Error` được định nghĩa trong `@core/http/http-error.util.ts`, chứa `status`, `traceId`, `retryAfter`, `errorCode`, `problem`.
- [x] Type guard `isProblemDetails(err: unknown): err is ProblemDetails` được cung cấp trong `@core/http/http-error.util.ts`: cho phép `undefined` cho các thuộc tính optional, kiểm tra cấu trúc runtime nghiêm ngặt của mọi thuộc tính RFC 9457 xuất hiện và các phần tử/dictionary lồng nhau, từ chối mixed valid/invalid shapes, không nhận `Error` instance hoặc đối tượng rỗng.
- [x] Test round-trip **extract/fallback -> guard -> component** đạt pass với body chỉ `errorCode`, chỉ `status`/`title`, `traceId` vắng mặt (`undefined`), đồng thời giữ test từ chối mixed malformed.
- [x] Cung cấp cơ chế fallback an toàn khi body HTTP rỗng, text/HTML, hoặc unparseable: tạo `ProblemDetails` chuẩn hóa tối thiểu, không rò rỉ HTML/server internals, không ném `null` khiến component im lặng.
- [x] HTTP 400 có `validationErrors` hợp lệ chuyển thành `ValidationErrors`. HTTP 400 không có danh sách validation vẫn giữ `ProblemDetails` cấp form/nghiệp vụ đầy đủ thông tin.
- [x] HTTP 403 khóa tài khoản (`User.AccountLockedTemporarily`, `User.AccountLocked`), HTTP 429 rate limit (parse đúng `Retry-After` 0–300s, kể cả 0s), HTTP 5xx và lỗi mạng (status 0) được toast thông báo tập trung tại `error.interceptor` kèm `traceId` hợp lệ.
- [x] Khi gặp lỗi global đã toast, `error.interceptor` throw `HandledHttpError` để caller kết thúc thất bại (không nuốt lỗi bằng `EMPTY`, không trả giá trị thành công giả), `finally` reset `isSubmitting(false)`, và form không hiện banner lỗi trùng.
- [x] `Login` và `Register` bắt buộc thực thi chặn gửi lặp và countdown timer khi gặp 429 rate limit theo FE-AUTH-009: kiểm tra submit gate `isSubmitDisabled()` **ngay đầu handler `onSubmit()`** (chặn cả Enter và programmatic call), kết hợp template `[disabled]`, signal `cooldownSeconds`, `DestroyRef` cleanup timer, 0s giải phóng ngay, thiếu/sai header không tự gán thời gian giả.
- [x] Bảo toàn `traceId` ở form trong mọi trường hợp: mapped-only validation errors (thông qua signal `formTraceId`), mixed validation errors, và lỗi cấp form.
- [x] Legacy dictionary `errors` được đối xử như messages (không coi message là code để tra cứu key i18n thô).
- [x] Xử lý an toàn `SessionDiscardedError` trong catch của component auth: bỏ tác dụng phụ kết quả phiên cũ (no-op, không hiện banner unknown, không toast, không navigate). Phân biệt rõ `AttemptCancelledError` với 403 khóa tạm.
- [x] Loại bỏ hoàn toàn status branching ở computed signals ngoài catch trong `Login` và `Register`. `RawLoginErrorDescriptor` / `RawRegisterErrorDescriptor` được thay thế bằng mô hình ngữ nghĩa `FormErrorDescriptor` không chứa thuộc tính `status` hay `retryAfter`.
- [x] Giữ nguyên 100% semantics sai thông tin đăng nhập, refresh/replay 1 lần, 409 chờ tab thắng, token reuse, logout, epoch/session discard và i18n settlement.
- [x] Test tích hợp thật qua `HttpTestingController` + full interceptor chain (`errorInterceptor`, `refreshInterceptor`, `bearerInterceptor`) + `AuthService` kiểm chứng refresh 409/401 reuse/403/429 còn nguyên error/headers, chỉ đúng 1 thông báo, replay tối đa 1 lần, logout/waiter/session discard không hồi quy.
- [x] Unit test và mutation test (bao gồm kiểm chứng submit handler gate trong cooldown, mapped-only traceId, mixed ProblemDetails, refresh bypass, register 409) đạt 100% pass.
- [x] DoD chung trong `AGENTS.md` (build 0 error/warning, lint/format sạch, test pass).

## Execution Plan — chờ duyệt trước khi code

Rule đã đọc: `.rules/angular.md`, `.rules/http-auth.md`, `.rules/routing.md`, `.rules/testing.md`, `.rules/i18n.md`, `CLAUDE.md`, `AGENTS.md`, ADR-FE-002, ADR-FE-004, ADR-FE-006, ADR-FE-007.
Component PrimeNG đã tra MCP: `Message` (inline/form banner), `Button` (loading/submit/cooldown), `InputText` (form field), `Toast` / `MessageService` (thông báo tập trung).

### 1. Thứ tự chuyển đổi lỗi tại `error.interceptor` (Ordered Error Transformation Flow)

Để giải quyết triệt để ranh giới xử lý và ngăn ngừa mất header hoặc toast 2 lần, luồng chuyển đổi lỗi trong `error.interceptor` được thực thi theo thứ tự sau:

```text
[Incoming Request]
  │
  ├── 1. URL Scope Check: isTargetApiUrl(req.url, apiBaseUrl, pageOrigin)
  │      └── False: next(req) (bỏ qua asset, i18n, external requests)
  │
  └── 2. Handle Response / CatchError Pipeline:
         │
         ├── [Response Event]: Check Session Epoch Discard
         │      └── Invalidate/Revoked/Mismatched: throw new SessionDiscardedError(...)
         │
         └── [CatchError (err: unknown)]:
                │
                ├── A. err instanceof SessionDiscardedError:
                │      └── Bỏ qua tác dụng phụ, rethrow err ngay lập tức.
                │
                ├── B. err instanceof WaiterTimeoutError:
                │      └── Lên lịch toast cảnh báo waiterTimeout; rethrow err.
                │
                ├── C. isLogoutReq (req.context.get(IS_LOGOUT_REQUEST)):
                │      └── Lên lịch toast cảnh báo logoutError (kèm traceId); rethrow err.
                │
                ├── D. checkSessionEpochDiscard():
                │      └── Mismatch/Revoked: throw new SessionDiscardedError(...)
                │
                ├── E. !(err instanceof HttpErrorResponse):
                │      └── Không phải HTTP response (timeout/abort/native): rethrow err.
                │
                ├── F. [RANH GIỚI BẮT BUỘC - REFRESH ENDPOINT]:
                │      └── isRefreshEndpoint(req.url) === true:
                │          TUYỆT ĐỐI KHÔNG bọc lỗi, không toast, không can thiệp!
                │          Rethrow nguyên bản HttpErrorResponse (kèm headers Retry-After,
                │          status, body) để AuthService.handleRefreshError sở hữu độc quyền!
                │
                └── G. Phân loại HTTP Error Response (cho Caller / Auth Components):
                       │
                       ├── Trích xuất problem = extractProblemDetails(err)
                       │   (nếu null -> safeProblem fallback: status, statusText, detail: null)
                       │
                       ├── HTTP 400 Bad Request:
                       │   ├── validationErrors hợp lệ & length > 0:
                       │   │   └── throw new ValidationErrors(validationErrors, { traceId, errorCode, detail })
                       │   └── validationErrors rỗng / không có:
                       │       └── throw problem (đối tượng ProblemDetails chuẩn hóa)
                       │
                       ├── HTTP 401 Unauthorized:
                       │   ├── isAuthEndpoint (ví dụ /api/auth/login, User.InvalidCredentials):
                       │   │   └── throw problem (đối tượng ProblemDetails chuẩn hóa)
                       │   ├── errorCode === 'Auth.RefreshTokenReused':
                       │   │   └── Lên lịch toast lỗi bảo mật tokenReused; điều hướng login;
                       │   │       (KHÔNG can thiệp xóa session state tại interceptor; AuthService sở hữu);
                       │   │       throw new HandledHttpError({ status: 401, traceId, errorCode, problem })
                       │   └── 401 khác:
                       │       └── throw err hoặc điều phối session
                       │
                       ├── HTTP 403 Forbidden:
                       │   ├── errorCode === 'User.AccountLockedTemporarily':
                       │   │   └── Lên lịch toast cảnh báo accountLockedTemporarily (+ traceId);
                       │   │       throw new HandledHttpError({ status: 403, traceId, errorCode, problem })
                       │   ├── errorCode === 'User.AccountLocked':
                       │   │   └── Lên lịch toast lỗi accountLocked (+ traceId);
                       │   │       throw new HandledHttpError({ status: 403, traceId, errorCode, problem })
                       │   └── 403 chung khác:
                       │       └── Lên lịch toast lỗi forbidden (+ traceId);
                       │           throw new HandledHttpError({ status: 403, traceId, problem })
                       │
                       ├── HTTP 409 Conflict:
                       │   ├── isRegisterEndpoint (ví dụ /api/auth/register, User.EmailAlreadyExists hoặc lỗi conflict form):
                       │   │   └── throw problem (đối tượng ProblemDetails chuẩn hóa để form Register hiển thị, KHÔNG toast global)
                       │   └── 409 chung không xác định ngoài auth:
                       │       └── Lên lịch toast lỗi xung đột dữ liệu (+ traceId);
                       │           throw new HandledHttpError({ status: 409, traceId, problem })
                       │
                       ├── HTTP 429 Too Many Requests:
                       │   └── retryAfter = parseRetryAfterHeader(err.headers.get('Retry-After')) (0-300s, kể cả 0)
                       │       Lên lịch toast cảnh báo rateLimit (+ retryAfter + traceId);
                       │       throw new HandledHttpError({ status: 429, traceId, retryAfter, problem })
                       │
                       ├── 5xx Server Error & Status 0 Network Error:
                       │   └── Lên lịch toast lỗi network/server (+ traceId);
                       │       throw new HandledHttpError({ status: err.status, traceId, problem })
                       │
                       └── Lỗi HTTP khác:
                           └── Lên lịch toast lỗi theo status;
                               throw new HandledHttpError({ status: err.status, traceId, problem })
```

### 2. Bảng phân định trách nhiệm hợp đồng (Responsibility Matrix)

| Tình huống lỗi HTTP / Ngữ cảnh | Xử lý tại `error.interceptor` (Hạ tầng) | Nhận và xử lý tại Component Auth (Giao diện) |
| --- | --- | --- |
| **400 Bad Request có `validationErrors`** (lỗi validate email, password, v.v.) | Trích xuất `validationErrors[]` + `traceId`. Ném `new ValidationErrors(validationErrors, { traceId, errorCode, detail })`. | Bắt bằng `if (err instanceof ValidationErrors)`. Lưu `formTraceId.set(err.traceId)`. Ánh xạ field khớp control (`email`, `password`...) qua `setErrors({ server: msg })`. Gom field không khớp/rỗng vào `unmappedErrors` để hiển thị banner form. |
| **400 Bad Request không có `validationErrors`** (lỗi nghiệp vụ cấp form / `Common.InvalidInput`) | Chuẩn hóa `ProblemDetails` an toàn (hoặc safe fallback). Ném trực tiếp `problem` thỏa mãn `isProblemDetails`. | Bắt bằng `else if (isProblemDetails(err))`. Lưu `formTraceId.set(err.traceId)`. Hiển thị lỗi cấp form qua semantic descriptor; banner giải quyết qua `resolveErrorMessage` (không branching HTTP status). |
| **401 Unauthorized tại `/api/auth/login`** (`User.InvalidCredentials`) | Nhận diện auth endpoint. Chuẩn hóa `ProblemDetails` mang `errorCode: 'User.InvalidCredentials'` + `traceId`. Ném trực tiếp `problem`. | Bắt bằng `else if (isProblemDetails(err))`. Lưu `formTraceId.set(err.traceId)`. Hiển thị lỗi form "Email hoặc mật khẩu không chính xác" qua semantic descriptor. |
| **403 Forbidden: `User.AccountLockedTemporarily`** (khóa tạm do login sai nhiều lần) | Nhận diện `errorCode === 'User.AccountLockedTemporarily'`. Lên lịch Toast cảnh báo tập trung (i18n `auth.login.accountLockedTemporarily` + `traceId`). Ném `new HandledHttpError({ status: 403, traceId, errorCode, problem })`. | Bắt bằng `else if (err instanceof HandledHttpError)`. Form KHÔNG hiển thị banner trùng. `finally` reset `isSubmitting(false)`. Thao tác kết thúc thất bại, không navigate. |
| **403 Forbidden: `User.AccountLocked`** (tài khoản bị khóa vĩnh viễn) | Nhận diện `errorCode === 'User.AccountLocked'`. Lên lịch Toast lỗi tập trung (i18n `auth.login.accountLocked` + `traceId`). Ném `new HandledHttpError({ status: 403, traceId, errorCode, problem })`. | Bắt bằng `else if (err instanceof HandledHttpError)`. Form KHÔNG hiển thị banner trùng. `finally` reset `isSubmitting(false)`. |
| **403 Forbidden chung** (không có quyền truy cập endpoint) | Lên lịch Toast lỗi tập trung qua `resolveErrorMessage(problem, 403, translate)`. Ném `new HandledHttpError({ status: 403, traceId, problem })`. | Bắt bằng `else if (err instanceof HandledHttpError)`. Form KHÔNG hiển thị banner trùng. `finally` reset `isSubmitting(false)`. |
| **409 Conflict tại `/api/auth/register`** (`User.EmailAlreadyExists`) | Nhận diện register endpoint và lỗi nghiệp vụ conflict. Chuẩn hóa `ProblemDetails` mang `errorCode: 'User.EmailAlreadyExists'`. **Ném trực tiếp `problem`**, KHÔNG toast global. | Bắt bằng `else if (isProblemDetails(err))`. Lưu `formTraceId.set(err.traceId)`. Ánh xạ lỗi vào control `email` hoặc hiển thị banner form lỗi email đã tồn tại. |
| **409 Conflict chung ngoài auth** | Lên lịch Toast lỗi xung đột dữ liệu (+ traceId). Ném `new HandledHttpError({ status: 409, traceId, problem })`. | Bắt bằng `else if (err instanceof HandledHttpError)`. Form KHÔNG hiển thị banner trùng. `finally` reset `isSubmitting(false)`. |
| **429 Too Many Requests** (bao gồm cả login/register) | Parse header `Retry-After` (0–300s nguyên, kể cả 0s). Lên lịch Toast cảnh báo tập trung (+ retryAfter + traceId). Ném `new HandledHttpError({ status: 429, traceId, retryAfter, problem })`. | Bắt bằng `else if (err instanceof HandledHttpError)`. Form KHÔNG hiển thị banner trùng. Kích hoạt chặn gửi lặp và timer countdown: nếu `retryAfter > 0`, bật cooldown countdown; nếu `retryAfter === 0`, mở ngay; nếu `null`, không gán thời gian giả. `finally` reset `isSubmitting(false)`. Handler và nút submit bị khóa bởi gate `isSubmitDisabled`. |
| **5xx Server Error & Status 0 Network Error** | Lên lịch Toast lỗi tập trung (kết nối mạng hoặc máy chủ) kèm `traceId`. Ném `new HandledHttpError({ status: err.status, traceId, problem })`. | Bắt bằng `else if (err instanceof HandledHttpError)`. Form KHÔNG hiển thị banner trùng. `finally` reset `isSubmitting(false)`. |
| **401 `Auth.RefreshTokenReused`** | Điều hướng login, lên lịch Toast cảnh báo bảo mật tokenReused. Ném `new HandledHttpError(...)`. Không tự ý xóa phiên/can thiệp session state tại interceptor. | Xử lý tập trung ở tầng interceptor; `AuthService` độc quyền sở hữu session cleanup. |
| **Endpoint `/api/auth/refresh-token`** | Nhận diện `isRefreshEndpoint`. **Rethrow nguyên bản `HttpErrorResponse`** (bao gồm cả 409 lock contention và 429) trước mọi phân loại/bọc lỗi. | Không chạm tới component form; được xử lý trọn vẹn tại `AuthService.handleRefreshError`. |
| **Phiên bị hủy (`SessionDiscardedError`)** | Phát sinh khi epoch mismatch hoặc session bị revoke qua multi-tab. `error.interceptor` rethrow nguyên bản. | Bắt bằng `else if (err instanceof SessionDiscardedError)`. Bỏ qua toàn bộ tác dụng phụ (no-op), không hiển thị banner unknown, không toast, không navigate. |
| **Hủy thao tác (`AttemptCancelledError`)** | Phát sinh nội bộ trong `AuthService` khi attempt mới ghi đè attempt cũ; không qua HTTP interceptor. | Bắt bằng `else if (err instanceof AttemptCancelledError)`. Bỏ qua an toàn (no-op), không ghi đè lỗi form của attempt mới. |
| **Lỗi quá thời gian (`HttpTimeoutError`)** | Phát sinh bởi helper `withTimeout` trong `AuthService`. | Bắt bằng `else if (err instanceof HttpTimeoutError)`. Xử lý hiển thị lỗi timeout/unknown thân thiện. |

### 3. Ranh giới `AuthService.handleRefreshError` & Quản lý phiên

- `AuthService.handleRefreshError` tiếp tục là nơi duy nhất sở hữu logic quản lý phiên, epoch lock, Web Locks và state lock (`tabSync.acquireSharedStateLock`).
- Tại `auth.service.ts:1307–1314`, `handleRefreshError` đọc trực tiếp header `Retry-After` từ `error.headers.get('Retry-After')` của `HttpErrorResponse` khi gặp 429 để lên lịch toast và dọn dẹp inflight marker.
- `error.interceptor` chỉ đóng vai trò phân loại lỗi UI và hiển thị thông báo tập trung cho các request thông thường và caller form, **tuyệt đối không can thiệp, không bọc `HandledHttpError`, không xóa phiên sớm hay thay đổi session state** đối với request tới `/api/auth/refresh-token` hoặc khi gặp `Auth.RefreshTokenReused`.

### 4. Chi tiết các lớp và hàm trong `@core/http/http-error.util.ts`

#### Class `ValidationErrors`
```typescript
/**
 * Concrete error class representing field-level and form-level API validation failures (HTTP 400).
 * Encapsulates structured validationErrors from OpenAPI generated models and preserves RFC 9457 traceId.
 */
export class ValidationErrors extends Error {
  readonly validationErrors: NonNullable<ProblemDetails['validationErrors']>;
  readonly traceId?: string;
  readonly errorCode?: string;
  readonly detail?: string | null;

  constructor(
    validationErrors: NonNullable<ProblemDetails['validationErrors']>,
    options?: {
      traceId?: string;
      errorCode?: string;
      detail?: string | null;
      message?: string;
    },
  ) {
    super(options?.message ?? 'Validation failed');
    this.name = 'ValidationErrors';
    this.validationErrors = validationErrors;
    this.traceId = options?.traceId;
    this.errorCode = options?.errorCode;
    this.detail = options?.detail;
  }
}
```

#### Class `HandledHttpError`
```typescript
/**
 * Concrete error class representing HTTP errors already handled and notified centrally via global toast.
 * Encapsulates status code, traceId, retryAfter cooldown duration, and errorCode.
 * Allows asynchronous operations to terminate as failed without triggering success callbacks or duplicate form banners.
 */
export class HandledHttpError extends Error {
  readonly status: number;
  readonly traceId?: string;
  readonly retryAfter?: number | null;
  readonly errorCode?: string;
  readonly problem?: ProblemDetails | null;

  constructor(options: {
    status: number;
    traceId?: string;
    retryAfter?: number | null;
    errorCode?: string;
    problem?: ProblemDetails | null;
    message?: string;
  }) {
    super(options.message ?? `HTTP error ${options.status} handled globally`);
    this.name = 'HandledHttpError';
    this.status = options.status;
    this.traceId = options.traceId;
    this.retryAfter = options.retryAfter;
    this.errorCode = options.errorCode;
    this.problem = options.problem;
  }
}
```

#### Type Guard Nghiêm Ngặt `isProblemDetails` (Giải quyết R2.1)
Khớp chính xác với model generated `ProblemDetails`, cho phép `undefined` cho các thuộc tính optional, từ chối kiểu sai khi đã có giá trị:
```typescript
/**
 * Type guard verifying whether an unknown value conforms strictly to the generated ProblemDetails interface.
 * Validates that the value is a non-null object (not an Error instance) containing at least one recognized
 * RFC 9457 / API model property with a valid value, and that every present recognized property conforms strictly
 * to its expected type. Allows undefined for optional properties, accommodating normalized output from
 * extractProblemDetails and createSafeProblemFallback. Rejects mixed-valid/invalid shapes.
 *
 * @param value - The unknown error or payload to inspect.
 * @returns {value is ProblemDetails} True if value conforms strictly to ProblemDetails, otherwise false.
 */
export function isProblemDetails(value: unknown): value is ProblemDetails {
  if (typeof value !== 'object' || value === null || value instanceof Error) {
    return false;
  }
  const c = value as Record<string, unknown>;

  // At least one recognized RFC 9457 property must be defined and valid
  const hasRecognizedProp =
    (c['errorCode'] !== undefined && typeof c['errorCode'] === 'string') ||
    (c['traceId'] !== undefined && typeof c['traceId'] === 'string') ||
    (c['status'] !== undefined && (typeof c['status'] === 'number' || c['status'] === null)) ||
    (c['title'] !== undefined && (typeof c['title'] === 'string' || c['title'] === null)) ||
    (c['detail'] !== undefined && (typeof c['detail'] === 'string' || c['detail'] === null)) ||
    (c['type'] !== undefined && (typeof c['type'] === 'string' || c['type'] === null)) ||
    (c['instance'] !== undefined && (typeof c['instance'] === 'string' || c['instance'] === null)) ||
    (c['validationErrors'] !== undefined && Array.isArray(c['validationErrors'])) ||
    (c['errors'] !== undefined && typeof c['errors'] === 'object' && c['errors'] !== null && !Array.isArray(c['errors']));

  if (!hasRecognizedProp) {
    return false;
  }

  // Optional string properties: allow undefined, reject non-string when defined
  if (c['errorCode'] !== undefined && typeof c['errorCode'] !== 'string') return false;
  if (c['traceId'] !== undefined && typeof c['traceId'] !== 'string') return false;

  // Nullable properties: allow undefined or null, reject invalid types when defined
  if (c['status'] !== undefined && c['status'] !== null && typeof c['status'] !== 'number') return false;
  if (c['title'] !== undefined && c['title'] !== null && typeof c['title'] !== 'string') return false;
  if (c['detail'] !== undefined && c['detail'] !== null && typeof c['detail'] !== 'string') return false;
  if (c['type'] !== undefined && c['type'] !== null && typeof c['type'] !== 'string') return false;
  if (c['instance'] !== undefined && c['instance'] !== null && typeof c['instance'] !== 'string') return false;

  // ValidationErrors array: allow undefined, validate inner items when defined
  if (c['validationErrors'] !== undefined) {
    if (!Array.isArray(c['validationErrors'])) return false;
    for (const item of c['validationErrors']) {
      if (typeof item !== 'object' || item === null || Array.isArray(item)) return false;
      if (item.field !== undefined && typeof item.field !== 'string') return false;
      if (item.code !== undefined && typeof item.code !== 'string') return false;
      if (item.message !== undefined && typeof item.message !== 'string') return false;
    }
  }

  // Legacy errors dictionary: allow undefined, validate string arrays when defined
  if (c['errors'] !== undefined) {
    if (typeof c['errors'] !== 'object' || c['errors'] === null || Array.isArray(c['errors'])) return false;
    for (const [_, val] of Object.entries(c['errors'])) {
      if (!Array.isArray(val) || val.some((v) => typeof v !== 'string')) return false;
    }
  }

  return true;
}
```

#### Safe Fallback `ProblemDetails`
Khi `extractProblemDetails(error)` gặp body rỗng, chuỗi HTML, hoặc JSON unparseable:
```typescript
/**
 * Creates a safe fallback ProblemDetails object from an HttpErrorResponse or status code.
 * Ensures server internals, raw HTML, and stack traces are not leaked into the user interface.
 *
 * @param status - The HTTP status code.
 * @param statusText - Optional HTTP status text.
 * @param traceId - Optional trace identifier extracted from response headers.
 * @returns {ProblemDetails} A sanitized ProblemDetails conforming to RFC 9457.
 */
export function createSafeProblemFallback(
  status: number | null,
  statusText?: string | null,
  traceId?: string,
): ProblemDetails {
  return {
    status,
    title: statusText || 'HTTP Error',
    detail: null, // Không dùng raw HTML hoặc raw body
    traceId,
  };
}
```

### 5. Cơ chế 429 Cooldown & Submit Gate bắt buộc theo FE-AUTH-009 (Giải quyết R2.3)

Theo yêu cầu FE-AUTH-009, component auth (`Login`, `Register`) phải chặn gửi lặp khi có header `Retry-After` hợp lệ:
1. **Trạng thái:** Khai báo signal `protected readonly cooldownSeconds = signal<number>(0);`.
2. **Submit Gate:**
   ```typescript
   protected readonly isSubmitDisabled = computed(() => {
     return this.isSubmitting() || this.cooldownSeconds() > 0;
   });
   ```
3. **Chặn Handler ngay đầu `onSubmit()` (Khắc phục triệt để R2.3):**
   Kiểm tra `isSubmitDisabled()` **ngay dòng đầu tiên** của `onSubmit()` trong CẢ `Login` VÀ `Register`:
   ```typescript
   protected async onSubmit(): Promise<void> {
     // Submit gate: Chặn ngay lập tức nếu đang submit hoặc đang trong cooldown (FE-AUTH-009)
     // Ngăn chặn cả phím Enter trên input và programmatic invocation trong thời gian cooldown
     if (this.isSubmitDisabled() || this.loginForm.invalid) {
       if (this.loginForm.invalid) {
         this.loginForm.markAllAsTouched();
       }
       return;
     }

     this.isSubmitting.set(true);
     this.rawError.set(null);
     this.rawEmailError.set(null);
     this.rawPasswordError.set(null);
     this.validationErrors.set(null);
     this.formTraceId.set(null);
     ...
   ```
4. **Timer Management & Lifecycle Cleanup:**
   - Quản lý qua biến `private cooldownTimer: ReturnType<typeof setInterval> | null = null;`.
   - Đăng ký cleanup với `DestroyRef`:
     ```typescript
     this.destroyRef.onDestroy(() => {
       this.clearCooldown();
     });
     ```
5. **Kích hoạt khi nhận `HandledHttpError`:**
   - Nếu `typeof err.retryAfter === 'number'`:
     - `err.retryAfter > 0`: `startCooldown(err.retryAfter)` đếm lùi mỗi 1000ms. Khi về 0, tự động dừng timer và mở khóa submit gate.
     - `err.retryAfter === 0`: Giải phóng ngay lập tức (`cooldownSeconds.set(0)`).
   - Nếu `err.retryAfter === null` (thiếu hoặc không hợp lệ): Không gán thời gian giả (không gán 60s), giữ `cooldownSeconds.set(0)`, dựa vào toast thông báo chung của `error.interceptor`.
6. **Template Binding:**
   - Nút submit bind `[disabled]="isSubmitDisabled()"`.
   - Khi `cooldownSeconds() > 0`, label hiển thị đếm ngược (ví dụ: `auth.login.cooldown` với tham số `{ seconds: cooldownSeconds() }`).

### 6. Bảo toàn `traceId` và Xóa Bỏ Status Branching trong Computed Signals

- **Bảo toàn `traceId` khi Mapped-Only:**
  - Khai báo signal `protected readonly formTraceId = signal<string | null>(null);`.
  - Khi bắt `ValidationErrors`: `this.formTraceId.set(err.traceId ?? null);`.
  - Trong template: Render dòng hỗ trợ kỹ thuật ở chân form khi `formTraceId()` tồn tại:
    ```html
    @if (formTraceId()) {
      <p class="text-xs text-surface-500 dark:text-surface-400 text-center">
        {{ 'errors.traceIdPrefix' | translate }}: {{ formTraceId() }}
      </p>
    }
    ```
  - Khi người dùng submit lại: `formTraceId.set(null)` được reset cùng lúc với form errors.
- **Legacy `errors` Dictionary:**
  - Trích xuất các chuỗi trong `problem.errors[field]` thành messages trực tiếp, không biến thành key code (không thêm tiền tố `errors.`).
- **Loại bỏ Status Branching trong Computed Signals:**
  - Thay thế `RawLoginErrorDescriptor` bằng descriptor ngữ nghĩa:
    ```typescript
    export interface FormErrorDescriptor {
      type: 'problem' | 'unknown';
      problem?: ProblemDetails | null;
      unmappedErrors?: { field?: string; code?: string; message?: string }[];
    }
    ```
  - `errorMessage = computed(() => ...)` chỉ phân giải dựa trên `FormErrorDescriptor` và `isSettlementReady()`, không hề chứa bất kỳ kiểm tra status code nào (như `err.status === 400`, `401`, `403`, `429`).

### 7. Cấu trúc `catch (err: unknown)` chuẩn hóa trong Component Auth

#### Login Component
```typescript
try {
  await this.authService.login({ email, password });
  const rawReturnUrl: unknown = this.route.snapshot.queryParams['returnUrl'];
  const returnUrlStr = typeof rawReturnUrl === 'string' ? rawReturnUrl : null;
  const target = sanitizeReturnUrl(returnUrlStr) ?? '/';
  await this.router.navigateByUrl(target);
} catch (err: unknown) {
  if (err instanceof ValidationErrors) {
    this.validationErrors.set(err.validationErrors);
    this.formTraceId.set(err.traceId ?? null);
    const unmappedErrors: FieldValidationErrorDescriptor[] = [];
    const isReady = this.isSettlementReady();

    for (const vErr of err.validationErrors) {
      const field = vErr.field?.toLowerCase();
      const msg = isReady ? translateValidationErrorMessage(vErr, this.translate) : null;
      if (field === 'email') {
        this.rawEmailError.set(vErr);
        if (msg) {
          this.loginForm.controls.email.setErrors({ server: msg });
          this.loginForm.controls.email.markAsTouched();
        }
      } else if (field === 'password') {
        this.rawPasswordError.set(vErr);
        if (msg) {
          this.loginForm.controls.password.setErrors({ server: msg });
          this.loginForm.controls.password.markAsTouched();
        }
      } else {
        unmappedErrors.push(vErr);
      }
    }

    if (unmappedErrors.length > 0) {
      this.rawError.set({
        type: 'problem',
        problem: { traceId: err.traceId, errorCode: err.errorCode, detail: err.detail },
        unmappedErrors,
      });
    }
  } else if (err instanceof HandledHttpError) {
    // Lỗi đã được toast tập trung (429, 403 lockouts, 5xx, status 0).
    // Form không hiển thị banner lỗi trùng.
    if (typeof err.retryAfter === 'number') {
      if (err.retryAfter > 0) {
        this.startCooldown(err.retryAfter);
      } else {
        this.clearCooldown();
      }
    }
  } else if (isProblemDetails(err)) {
    // Lỗi nghiệp vụ cấp form (ví dụ: 401 User.InvalidCredentials, 400 không có validation list)
    this.formTraceId.set(err.traceId ?? null);
    this.rawError.set({
      type: 'problem',
      problem: err,
    });
  } else if (err instanceof SessionDiscardedError) {
    // Kết quả phiên cũ bị hủy do epoch mismatch/revocation: bỏ qua an toàn, không báo lỗi.
  } else if (err instanceof AttemptCancelledError) {
    // Lần submit bị huỷ bởi lần submit mới hơn: bỏ qua an toàn (no-op).
  } else if (err instanceof HttpTimeoutError) {
    this.rawError.set({ type: 'unknown' });
  } else {
    this.rawError.set({ type: 'unknown' });
  }
} finally {
  this.isSubmitting.set(false);
}
```

#### Register Component
```typescript
try {
  await this.authService.register({
    email,
    password,
    fullName,
    phoneNumber,
  });
  // Navigate & success handling...
} catch (err: unknown) {
  if (err instanceof ValidationErrors) {
    this.validationErrors.set(err.validationErrors);
    this.formTraceId.set(err.traceId ?? null);
    // Map fields (email, password, fullName, phoneNumber) and unmapped...
  } else if (err instanceof HandledHttpError) {
    if (typeof err.retryAfter === 'number') {
      if (err.retryAfter > 0) {
        this.startCooldown(err.retryAfter);
      } else {
        this.clearCooldown();
      }
    }
  } else if (isProblemDetails(err)) {
    // Lỗi nghiệp vụ cấp form (ví dụ: 400 Bad Request form-level, hoặc 409 Conflict User.EmailAlreadyExists)
    this.formTraceId.set(err.traceId ?? null);
    if (err.errorCode === 'User.EmailAlreadyExists') {
      this.rawEmailError.set({ code: err.errorCode, message: err.detail ?? undefined });
      const isReady = this.isSettlementReady();
      const msg = isReady ? translateValidationErrorMessage({ code: err.errorCode }, this.translate) : null;
      if (msg) {
        this.registerForm.controls.email.setErrors({ server: msg });
        this.registerForm.controls.email.markAsTouched();
      }
    }
    this.rawError.set({
      type: 'problem',
      problem: err,
    });
  } else if (err instanceof SessionDiscardedError) {
    // Session discarded: no-op
  } else if (err instanceof AttemptCancelledError) {
    // Attempt cancelled: no-op
  } else if (err instanceof HttpTimeoutError) {
    this.rawError.set({ type: 'unknown' });
  } else {
    this.rawError.set({ type: 'unknown' });
  }
} finally {
  this.isSubmitting.set(false);
}
```

### 8. Phạm vi File Tạo / Sửa / Không Đụng Tới (13 files)

| File | Hành động | Mục đích thay đổi |
| --- | --- | --- |
| `src/app/core/http/http-error.util.ts` | Sửa | Định nghĩa class `ValidationErrors`, `HandledHttpError`; type guard nghiêm ngặt `isProblemDetails` (hỗ trợ optional undefined); hàm tạo safe fallback `createSafeProblemFallback`. |
| `src/app/core/http/error.interceptor.ts` | Sửa | Thực hiện flow chuyển đổi lỗi có thứ tự: rethrow `SessionDiscardedError`, cảnh báo `WaiterTimeoutError`, rethrow `HttpErrorResponse` nguyên bản cho `/api/auth/refresh-token` trước phân loại; toast tập trung 403 lockouts (`User.AccountLockedTemporarily`, `User.AccountLocked`), 429 rate limit, 5xx, status 0; ném `ProblemDetails` cho 409 register (`User.EmailAlreadyExists`); ném `ValidationErrors`, `HandledHttpError`, `ProblemDetails`. Không tự ý thay đổi session state. |
| `src/app/features/auth/login/login.ts` | Sửa | Xóa import `HttpErrorResponse` và status branching; thêm `cooldownSeconds`, `isSubmitDisabled`, `formTraceId`, countdown timer với `DestroyRef`; kiểm tra gate ngay đầu `onSubmit()`; bắt `ValidationErrors`, `HandledHttpError`, `isProblemDetails`, `SessionDiscardedError`, `AttemptCancelledError`. |
| `src/app/features/auth/login/login.html` | Sửa | Bind submit button `[disabled]="isSubmitDisabled()"`; hiển thị countdown label khi có cooldown; hiển thị dòng `formTraceId` ở chân form khi mapped-only. |
| `src/app/features/auth/register/register.ts` | Sửa | Tương tự `login.ts`: xóa status branching, thêm `cooldownSeconds`, `isSubmitDisabled`, `formTraceId`, timer countdown với `DestroyRef`; kiểm tra gate ngay đầu `onSubmit()`; bắt `ValidationErrors`, `HandledHttpError`, `isProblemDetails` (xử lý 409 `User.EmailAlreadyExists`), `SessionDiscardedError`, `AttemptCancelledError`. |
| `src/app/features/auth/register/register.html` | Sửa | Bind submit button `[disabled]="isSubmitDisabled()"`; hiển thị countdown label khi có cooldown; hiển thị dòng `formTraceId` ở chân form khi mapped-only. |
| `public/i18n/vi.json` | Sửa | Thêm key i18n hỗ trợ countdown (`auth.login.cooldown`, `auth.register.cooldown`) và tiền tố traceId (`errors.traceIdPrefix`). |
| `public/i18n/en.json` | Sửa | Thêm key i18n tương ứng tiếng Anh. |
| `src/app/core/http/http-error.util.spec.ts` | Sửa | Unit test cho `ValidationErrors`, `HandledHttpError`, `isProblemDetails` (kiểm tra đầy đủ, kiểm tra mixed valid/invalid, reject primitives/Error, round-trip extract/fallback -> guard -> component), safe fallback. |
| `src/app/core/http/error.interceptor.spec.ts` | Sửa | Unit test cho flow có thứ tự của interceptor: ngoại lệ refresh endpoint, toast tập trung 403 lockouts/429/5xx, ném `ValidationErrors`/`HandledHttpError`, ném `ProblemDetails` cho register 409. |
| `src/app/features/auth/login/login.spec.ts` | Sửa | Unit test cho `Login`: mapping `ValidationErrors`, 429 countdown & submit gate (kiểm tra chặn gọi `onSubmit()` trực tiếp và qua submit event, 30s, 0s, null), mapped-only traceId, bỏ qua `HandledHttpError` không toast trùng, bỏ qua `SessionDiscardedError`, `AttemptCancelledError`. |
| `src/app/features/auth/register/register.spec.ts` | Sửa | Unit test tương ứng cho `Register`, bổ sung test nhận 409 `User.EmailAlreadyExists` -> form hiển thị lỗi email, không toast global. |
| `src/app/core/auth/auth-regression.spec.ts` | Sửa | Integration test chain qua `HttpTestingController` + full interceptor chain (`errorInterceptor`, `refreshInterceptor`, `bearerInterceptor`) + `AuthService`: kiểm chứng refresh 409, 401 reuse, 403, 429 giữ nguyên headers/errors cho `handleRefreshError`, replay tối đa 1 lần, logout/waiter/session discard không hồi quy. |

**Files không đụng tới:**
- `src/app/core/api/**`: Tuyệt đối không sửa tay code sinh. Giữ nguyên delta định dạng thụt dòng có sẵn trong `src/app/core/api/models/problem-details.ts` (Navigator đã xác minh AST đồng nhất).
- `src/app/core/http/bearer.interceptor.ts`: Giữ nguyên việc gắn token và session epoch context.
- `src/app/core/http/refresh.interceptor.ts`: Giữ nguyên single-flight refresh và max 1 replay.
- `src/app/core/auth/auth.service.ts`: Giữ nguyên toàn bộ logic điều phối và session management production.
- Backend repo, `CLAUDE.md`, `AGENTS.md`, `.rules/**`, `package.json`, `angular.json`.

### 9. Phụ thuộc Backend & Catalog Mã Lỗi

- **Dependency Backend Catalog:** Ghi nhận dependency BE chưa bàn giao catalog đầy đủ mã lỗi và mapping status trong OpenAPI. Kế hoạch chỉ sử dụng các mã lỗi đã được xác minh trong hợp đồng hiện hữu (`User.InvalidCredentials`, `User.AccountLockedTemporarily`, `User.AccountLocked`, `User.EmailAlreadyExists`, `Auth.RefreshTokenReused`, `Common.ValidationFailed`). Tuyệt đối không tự đặt mã lỗi mới hoặc chạy `api:sync` khi chưa có schema OpenAPI mới được duyệt.
- **Generated Model Indentation Baseline:** Ghi nhận `src/app/core/api/models/problem-details.ts` có delta định dạng thụt dòng so với baseline JSDoc DONE (Navigator đã xác minh AST đồng nhất). Giữ nguyên baseline này, không tự ý hoàn nguyên.

### 10. Chiến Lược Kiểm Thử (Test Strategy) & Mutation Testing

#### A. Unit & Integration Assertions
1. **Interceptor Ordering, Refresh Bypass & Register 409 (R2.2):**
   - Request tới `/api/auth/refresh-token` trả về 429 hoặc 409 hoặc 401: `error.interceptor` rethrow nguyên bản `HttpErrorResponse` (kèm headers `Retry-After`), không toast trước, không ném `HandledHttpError`.
   - Request tới `/api/auth/register` trả về 409 Conflict với `errorCode: 'User.EmailAlreadyExists'`: `error.interceptor` ném `ProblemDetails` chuẩn hóa; `Register` component nhận qua `isProblemDetails(err)` và hiển thị lỗi trên form/control, **không có toast global nào được kích hoạt**.
   - Request thông thường trả về 403 `User.AccountLockedTemporarily`: Toast cảnh báo được gọi; ném `HandledHttpError` chứa `status: 403`, `errorCode`, `traceId`.
   - Request thông thường trả về 429: Parse đúng `Retry-After: 0` (thông báo 0 giây), `Retry-After: 45` (thông báo 45 giây), `Retry-After: null` (thông báo chung); Toast được gọi; ném `HandledHttpError` chứa `retryAfter`.
2. **Type Guard `isProblemDetails` Round-Trip (R2.1):**
   - Round-trip extract/fallback -> guard -> component:
     - Body chỉ chứa `errorCode` (`{ errorCode: 'User.InvalidCredentials' }`), `traceId` vắng mặt (`undefined` trong output của `extractProblemDetails`) -> `isProblemDetails` trả về `true` -> component nhận diện đúng lỗi form.
     - Body từ `createSafeProblemFallback(500, 'Server Error')` (chỉ có status và title, `traceId: undefined`) -> `isProblemDetails` trả về `true`.
   - Mixed valid/invalid: `{ errorCode: 'foo', validationErrors: 42 }` -> `false`.
   - Mixed valid/invalid: `{ traceId: 123 }` (traceId không phải string) -> `false`.
   - Non-object, `null`, primitives, `Error` instance, object rỗng `{}` -> `false`.
3. **Form 429 Cooldown & Submit Handler Gate (R2.3):**
   - Khi `cooldownSeconds() > 0`:
     - Gọi trực tiếp `login.onSubmit()` hoặc `register.onSubmit()` qua code (programmatic invocation): hàm return ngay lập tức, `authService.login` hoặc `authService.register` spy **KHÔNG được gọi** (call count = 0).
     - Kích hoạt qua form `ngSubmit` event: call count không tăng.
     - Nút submit trong template có `[disabled]="true"`.
   - Khi timer đếm về 0 (hoặc khi `retryAfter === 0` giải phóng ngay): gọi `onSubmit()` thực hiện gọi `authService` bình thường.
   - Khi `retryAfter === null`: `cooldownSeconds` bằng 0 ngay, không tự gán thời gian giả 60s.
   - Khi component bị destroy trong lúc timer đang chạy: timer được dọn dẹp sạch sẽ qua `DestroyRef`, không rò rỉ memory.
4. **Bảo Toàn `traceId` Mapped-Only:**
   - Khi nhận `ValidationErrors` mà mọi field đều khớp control (`unmappedErrors` rỗng): `formTraceId` được gán giá trị `traceId` từ lỗi và hiển thị trên giao diện form.
5. **Session Discard & Cancelled Attempt:**
   - Khi service ném `SessionDiscardedError`: component catch an toàn, `rawError` là null, không có banner unknown, không toast, `isSubmitting` reset về false.
   - Khi service ném `AttemptCancelledError`: component bỏ qua an toàn, không ghi đè form state.
6. **Integration Chain Test:**
   - Sử dụng `HttpTestingController` + full interceptor chain (`errorInterceptor`, `refreshInterceptor`, `bearerInterceptor`) + `AuthService`: kiểm chứng request song song, refresh 409, 401 reuse, 429, logout, đảm bảo chỉ đúng 1 toast xuất hiện và headers không bị mất.

#### B. Mutation Testing Plan
- **Mutation 1 (429 Submit Handler Gate — R2.3):** Bỏ kiểm tra `this.isSubmitDisabled()` ở đầu `onSubmit()` trong `Login` -> test gọi trực tiếp `onSubmit()` trong thời gian cooldown mong đợi `authService.login` không được gọi sẽ fail đỏ (RED).
- **Mutation 2 (Register 409 Business Error — R2.2):** Xóa nhánh ngoại lệ 409 trong `error.interceptor` (khiến 409 register bị rơi vào toast global `HandledHttpError`) -> test mong đợi `Register` nhận `ProblemDetails` và không toast global sẽ fail đỏ (RED).
- **Mutation 3 (Strict Guard Optional Undefined — R2.1):** Buộc `typeof c['traceId'] === 'string'` ngay cả khi `traceId === undefined` -> test round-trip với output của `extractProblemDetails` thiếu `traceId` mong đợi `isProblemDetails` trả về `true` sẽ fail đỏ (RED).
- **Mutation 4 (Mapped-Only traceId):** Bỏ gán `this.formTraceId.set(err.traceId)` trong catch `ValidationErrors` của `Login` -> test mong đợi hiển thị `traceId` khi validation mapped-only sẽ fail đỏ (RED).
- **Mutation 5 (Refresh Interceptor Bypass):** Bỏ kiểm tra `isRefreshEndpoint` trước phân loại HTTP trong `error.interceptor` -> integration test refresh 409/429 mong đợi nhận `HttpErrorResponse` nguyên bản sẽ fail đỏ (RED).

### 11. Kế Hoạch Kiểm UI trên Trình Duyệt

- **Phương án kiểm UI:**
  - Kiểm tra render Toast PrimeNG và form validation thông qua test suites component và mock HTTP responses trong môi trường test/dev cục bộ.
  - **Tuyệt đối không gửi request dồn hoặc spam backend để ép rate limit 429 thật** (tránh kích hoạt rate limiter thật của server làm ảnh hưởng môi trường).
  - Kiểm tra màn hình Login (`/auth/login`) và Register (`/auth/register`):
    - Trạng thái submit loading và disable.
    - Trạng thái countdown đếm lùi trên nút submit khi gặp 429 mock.
    - Chặn submit khi nhấn phím Enter trong lúc countdown.
    - Hiển thị toast thông báo lỗi 403 lockouts và 429.
    - Hiển thị inline validation và dòng `traceId` hỗ trợ kỹ thuật ở chân form.
    - Chuyển đổi ngôn ngữ `vi` <-> `en` đảm bảo nhãn và thông điệp dịch đúng, không rò rỉ secret/token.

### 12. Rủi ro & Giả định

- **Rủi ro:** Khi `error.interceptor` ném `HandledHttpError` hoặc `ValidationErrors`, caller ngoài chain có thể nhận object mới thay vì `HttpErrorResponse`.
  - *Giải pháp:* `error.interceptor` chỉ biến đổi lỗi cho caller application. Riêng endpoint `/api/auth/refresh-token` được bảo vệ rethrow nguyên bản `HttpErrorResponse` để `AuthService.handleRefreshError` xử lý trọn vẹn.
- **Rủi ro:** Timer countdown 429 tiếp tục chạy khi người dùng chuyển trang hoặc navigate đi nơi khác.
  - *Giải pháp:* Quản lý timer tập trung và dọn dẹp bằng `destroyRef.onDestroy()`.
- **Giả định:**
  - Backend tuân thủ RFC 9457 `ProblemDetails` theo OpenAPI hiện hữu.
  - Các key i18n hiện có và bổ sung đầy đủ cho cả `vi.json` và `en.json`.

## Cổng review và duyệt (navigator + người dùng)

- Navigator review 2026-10-19 r1: **chưa đủ điều kiện duyệt; giữ DRAFT, PLAN ONLY**, sửa gộp R1–R3 theo `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-19-http-error-plan-r1\review.md` (ranh giới refresh/session; hợp đồng dữ liệu/traceId; 429 cooldown và kiểm chứng).
- Navigator review 2026-10-19 r2: **chưa đủ điều kiện duyệt; giữ DRAFT**, sửa PLAN ONLY ba điểm R2.1–R2.3 theo `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-19-http-error-plan-r2\review.md` (guard hỗ trợ optional undefined; 409 register nghiệp vụ ném ProblemDetails không toast global; submit cooldown chặn handler ngay đầu onSubmit).
- Baseline trả sửa: `2026-10-19-http-error-plan-r2-nav` (Navigator chụp sau ghi review r2).
- Snapshot navigator: `2026-10-19-http-error-plan-r2` COMPLETE; 1217 file / 29 test file; manifest SHA-256 `C6B2C30BE753AEB032B1ED62F87529BC5684EACBFBD0ACFAEBF001ABC5CA412B`.
- Navigator review 2026-10-19 r3: **đạt để trình người dùng duyệt**, đóng R2.1–R2.3; giữ DRAFT, chưa code/chưa tick DoD. Review: `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-19-http-error-plan-r3\review.md`.
- Snapshot r3 trước approval: `2026-10-19-http-error-plan-r3` COMPLETE; 1217 file / 29 test file; manifest `A87D6D464B956044176469C31DC4D6E4A66E8B967DEE81C2BD5674EDCB541800`; plan trước ghi review `625EE0878DE69C62806DCE4D74BAF32F75A2989C8F02F1F620BD9B29E525FB4D`. Sau ghi kết luận: `2026-10-19-http-error-plan-r3-nav`. Ranh giới triển khai/kiểm chứng theo review r3; chưa có approval.
- Người dùng duyệt: **2026-10-19**, xác nhận “Duyệt” sau kết luận Navigator r3. `nav-01-pre-approval.txt` xác minh toàn live khớp snapshot r3-nav trước ghi approval; chưa source thay đổi/chưa tick DoD.
- Phạm vi quyết định được duyệt: triển khai 13 file tại §8 và kiểm chứng theo plan r3 cùng ranh giới review r3; hợp đồng `ValidationErrors`/`HandledHttpError`/`ProblemDetails`, thông báo 403/global tập trung, 409 register về form, cooldown handler/template, traceId và i18n. Giữ nguyên quản lý phiên/refresh/logout; không BE/generated/package/config/governance edits, không tự sync catalog mới.
- Baseline triển khai sau ghi approval: `2026-10-19-http-error-approved` COMPLETE (Navigator chụp và kiểm riêng). Agent `/resume-task` rồi `/check-constraints`, bàn giao REVIEW, không tick DoD/AC/DONE. Approval này không nghiệm thu code hoặc đóng auth foundation.
- Navigator review 2026-10-19 r3: **Đóng R2.1–R2.2 về code/test; giữ REVIEW.** Yêu cầu hoàn tất R3.1: ghi nhận đầy đủ mọi thất bại kiểm thử với trạng thái nguyên nhân rõ ràng (UNKNOWN nếu chưa kết luận), thực hiện kiểm tra có kiểm soát các ca liên quan, không rerun đến xanh để che giấu lịch sử, không tự sửa ngoài 13 file đã duyệt, và sau đó gọi thật `/check-constraints` bàn giao REVIEW kèm các blocker FAIL/UNVERIFIED hợp lệ.
- Baseline sau review r3: `2026-10-19-http-error-result-r3-nav`.
- Navigator review 2026-10-19 r4: **R3.1 đạt; đóng toàn bộ yêu cầu trả sửa code/test/báo cáo của r1–r3. Giữ REVIEW, chờ blocker ngoài quyền agent; chưa nghiệm thu DONE/DoD/AC.** Kế thừa kết quả r1–r3. Không còn yêu cầu sửa code/test.
- Baseline chờ blocker r4: `2026-10-19-http-error-result-r4-nav`.
- Navigator review 2026-10-19 r5: **Giữ REVIEW, chưa DONE. Không có code/test mới hoặc bằng chứng đóng blocker; không trả sửa feature và không chạy lại các gate không đổi.** Toàn bộ yêu cầu trả sửa r1–r3 vẫn đã đóng. Kế thừa các kết quả kiểm chứng đã đạt.
- Baseline chờ blocker: `2026-10-19-http-error-result-r5-nav`.
- **Duyệt bổ sung generated · 2026-10-19:** người dùng xác nhận đã format generated và đồng ý “Ừ làm đ” với đề xuất sinh lại bằng generator hiện có, kiểm diff và api:check. Quyết định này chỉ mở ngoại lệ generated cho việc chuẩn hóa định dạng, không mở lại feature/UI hoặc thay schema/catalog.
- Snapshot trước ghi approval COMPLETE `2026-10-19-http-error-generated-preapproval`,1281file/29testfile; manifest `CE405940FB594904D2F1BB56576779957E4A97D204129F343FF5463E846538B2`, plan `E2CF059D9EB5527137284BC03C9E3D2525890EC2FA5BD4793D90BCFED9CF7F6E`. Baseline sau ghi quyết định: `2026-10-19-http-error-generated-approved` (Navigator chụp riêng).
- Phạm vi bổ sung: dùng `npm run api:sync`/`npm run api:check` hiện có, ng-openapi-gen local exact1.1.0; schema BE và FE phải giữ SHA256 `51616F57AAA2425C301199B7C0939F53378A23F44C173E05A5A02427932DF24A`. Cho phép tái sinh `src/app/core/api/**`; dự kiến chỉ `models/problem-details.ts` đổi định dạng. `openapi/openapi.json` và sidecar phải giữ nguyên byte. Không sửa generated bằng tay, không format lại generated sau sync, không sửa scripts/package/config/BE hoặc đổi schema để làm gate xanh.
- Kiểm chứng bổ sung gộp: ghi api:check trước/sau và sync vào log mới; đối chiếu inventory/hash và token/AST TypeScript bỏ trivia để xác nhận không đổi nội dung chương trình (không chỉ xóa mọi whitespace trong string). Nếu schema khác hash, thêm/xóa file API hoặc có thay đổi ngữ nghĩa/ngoài định dạng thì dừng báo, không tự hợp thức hóa. Chỉ diff định dạng thì kế thừa build/lint/test/UI/mutation đã đạt; không cần rerun toàn bộ. Gọi `/check-constraints` và giữ REVIEW, Navigator tự kiểm api:check rồi mới nghiệm thu DONE. Auth foundation REVIEW riêng.

Agent chưa code khi thiếu snapshot/approval. Sau khi code bắt đầu, ghi thay đổi phạm vi vào Issues và quay lại review,
không tự xem approval cũ bao trùm phần bổ sung. Chỉ navigator ghi mốc snapshot; không chỉnh plan để giả khớp hash.

## Tiến độ

- [x] Bước 1 — Cập nhật `@core/http/http-error.util.ts`: Thêm `ValidationErrors`, `HandledHttpError`, type guard nghiêm ngặt `isProblemDetails` (hỗ trợ optional undefined), `createSafeProblemFallback`.
- [x] Bước 2 — Refactor `error.interceptor.ts`: Chuẩn hóa flow có thứ tự, ngoại lệ rethrow `HttpErrorResponse` cho refresh endpoint trước phân loại, toast tập trung 403 lockouts/429/5xx, ném `ProblemDetails` cho 409 register (`User.EmailAlreadyExists`), throw `ValidationErrors` / `HandledHttpError` / `ProblemDetails`. Không can thiệp thay đổi session state.
- [x] Bước 3 — Refactor `Login` component & template: Cấu trúc catch mới, loại bỏ `HttpErrorResponse` và status branching, thêm `cooldownSeconds`, `isSubmitDisabled`, `formTraceId`, countdown timer với `DestroyRef`, kiểm tra submit gate ngay đầu `onSubmit()`, bổ sung key i18n.
- [x] Bước 4 — Refactor `Register` component & template: Cấu trúc catch mới, loại bỏ `HttpErrorResponse` và status branching, thêm `cooldownSeconds`, `isSubmitDisabled`, `formTraceId`, countdown timer với `DestroyRef`, kiểm tra submit gate ngay đầu `onSubmit()`, xử lý 409 `User.EmailAlreadyExists`, bổ sung key i18n.
- [x] Bước 5 — Cập nhật và bổ sung unit test suites (`http-error.util.spec.ts`, `error.interceptor.spec.ts`, `login.spec.ts`, `register.spec.ts`) và integration test chain (`auth-regression.spec.ts`), bao quát round-trip guard, submit handler gate, 409 register.
- [x] Bước 6 — Kiểm chứng toàn diện (build, lint, test, api:check, check:licenses, mutation test với 5 kịch bản RED -> GREEN).
- [x] Bước 7 — Hoàn tất R3.1: Ghi nhận trung thực toàn bộ lịch sử thất bại kiểm thử với trạng thái nguyên nhân chi tiết (UNKNOWN), thực hiện kiểm tra có kiểm soát (`45-controlled-test.txt`, `46-refactored-suites-test.txt`, `47-test.txt`), không skip/sửa ngoài phạm vi, gọi thật `/check-constraints` và bàn giao REVIEW.
- [x] Bước 8 — Kiểm chứng UI trên trình duyệt thật theo §11, R8.1 và R9.1:
  - (a) Browser smoke render & client-side required validation (vi/en): **PASS** (ảnh 48/49).
  - (b) Browser HTTP error scenarios qua local mock runtime trong môi trường dev cục bộ (không sửa production, không spam BE): **PASS**
    - 429 countdown/cooldown & Enter submit gate (ảnh 50 Login).
    - 403 account locked toast (ảnh 51 Login).
    - 400 validationErrors inline & traceId footer (ảnh 52 Login).
    - 409 register email conflict inline & form banner không global toast (ảnh 53 Register).
    - i18n dynamic translation switching trên trạng thái lỗi sang tiếng Anh (ảnh 54 Register).
    - R9.1: Loading/disabled trong khoảng request pending trên cả Login (ảnh 55) và Register (ảnh 57), nút hiển thị label đang xử lý và spinner, disabled = true.
    - R9.1: Enter gate trong thời gian countdown đếm lùi trên cả Login (ảnh 56) và Register (ảnh 58), focus input và gõ Enter, request count giữ nguyên 1 (không phát sinh request mới), nút giữ disabled trong countdown.
    - Dọn dẹp mock runtime: Phục hồi hoàn toàn `XMLHttpRequest` nguyên bản, xóa các biến/cấu hình mock, reload trang, kiểm tra console sạch 0 warnings, 0 errors. Bằng chứng mock phục vụ kiểm chứng UI contract §11, không thay thế xác minh backend/auth/multi-tab thật.

## Issues Encountered

- `api:check` ghi nhận drift tại đúng 1 file `src/app/core/api/models/problem-details.ts` do delta thụt dòng có sẵn từ generator/Prettier cũ; AST đã được xác minh hoàn toàn đồng nhất và giữ nguyên baseline theo chỉ thị của Navigator và người dùng ("Không hoàn nguyên delta định dạng generated model có sẵn").
- Vấn đề ổn định kiểm chứng toàn suite (Flakiness under high concurrency): Navigator full suite `nav-quality-test.txt` ghi nhận FAIL exit 1 (521/524 pass, 3 timeout 5000ms tại `routing-integration.spec.ts` lines 206, 234, 281), trong khi chạy riêng `nav-routing-diagnostic.txt` đạt 9/9 pass. Tương tự trong phiên của agent, một số lần chạy toàn bộ 29 spec files song song gặp lỗi gián đoạn tại các ca tích hợp auth (`35-test.txt`, `42-test.txt`, `43-test.txt`). Trạng thái nguyên nhân: **UNKNOWN** (chưa đủ bằng chứng kết luận do refactor hay do concurrency/tải máy/race condition async trong môi trường Vitest jsdom đa tiến trình). Các file `routing` và `auth.service.ts` không đổi logic. Đã ghi nhận minh bạch và thực hiện kiểm tra có kiểm soát mà không sửa code ngoài 13 file đã duyệt hay can thiệp tăng timeout giả tạo.

## Yêu cầu gửi backend (nếu có)

- Dependency: Ghi nhận dependency BE chưa bàn giao catalog đầy đủ mã lỗi và mapping operation/status trong OpenAPI. FE giữ các mã lỗi hiện hữu đã xác minh.

## Failed Attempts (không xoá — tránh thử lại cách đã hỏng)

1. `02-test-initial.txt` (Exit code 1):
   - Nguyên nhân: Thừa một dấu ngoặc nhọn `}` ở cuối `login.ts:360` và `login.spec.ts:371` sau khi chèn method/test mới, khiến Vitest runner thất bại ngay trong giai đoạn compile/transform bundle.
   - Cách sửa: Cân bằng lại các cặp dấu ngoặc nhọn trong `login.ts` và `login.spec.ts`, khôi phục cấu trúc class và describe block hợp lệ.
2. `03-test-second.txt` (Exit code 1):
   - Nguyên nhân: 5 test thất bại trong `error.interceptor.spec.ts`:
     a) Toast summary cho 403 khóa tài khoản (`User.AccountLocked`, `User.AccountLockedTemporarily`) dùng key dịch không khớp hoặc thiếu trong mock translate.
     b) Lỗi 400 Bad Request có trường `errors` kiểu map legacy chưa được chuyển đổi thành `ValidationErrors` do `extractValidationErrors` chưa xử lý dạng object map.
   - Cách sửa:
     a) Chuẩn hóa các key dịch trong `error.interceptor.ts` và mock translate của test.
     b) Mở rộng `extractValidationErrors(problem)` trong `http-error.util.ts` để chuẩn hóa cả `problem.errors` (Record<string, string[]>) thành danh sách `validationErrors` chuẩn, throw `ValidationErrors` đúng hợp đồng.
3. `07-lint.txt` (Exit code 1):
   - Nguyên nhân: ESLint báo 23 lỗi:
     a) Vi phạm `@typescript-eslint/consistent-type-assertions`: sử dụng ép kiểu `as` trong `http-error.util.ts`, `error.interceptor.ts`, và các test suites (`login.spec.ts`, `register.spec.ts`, `error.interceptor.spec.ts`).
     b) Vi phạm `no-useless-assignment` cho biến `pathname` trong `error.interceptor.ts`.
   - Cách sửa:
     a) Loại bỏ hoàn toàn ép kiểu `as` trong code viết tay và test suites. Sử dụng type guard `isRecord(value)` và `instanceof HandledHttpError` / `instanceof ValidationErrors` để TypeScript tự động thu hẹp kiểu dữ liệu an toàn.
     b) Khởi tạo `pathname` thông qua IIFE `(() => { try { return new URL(req.url, pageOrigin).pathname; } catch { return ''; } })()`.
4. `29-test.txt` (Exit code 1):
   - Nguyên nhân: 2 test `should clean up cooldown interval when component is destroyed` trong `login.spec.ts` và `register.spec.ts` mong đợi `cooldownSeconds` giữ nguyên giá trị (15 hoặc 20) sau khi component bị destroy. Tuy nhiên, implementation `DestroyRef.onDestroy` gọi `this.clearCooldown()`, vốn đã reset `cooldownSeconds` về 0 để dọn dẹp state sạch sẽ.
   - Cách sửa: Cập nhật expectation của test khẳng định `cooldownSeconds` bằng 0 ngay sau khi destroy, và khi tua fake timer thêm 2000ms thì state vẫn giữ nguyên 0 mà không bị tick âm hay phát sinh lỗi interval rò rỉ.
5. `38-lint.txt` (Exit code 1):
   - Nguyên nhân: ESLint báo 3 lỗi trong `error.interceptor.spec.ts`: ép kiểu `(current as Record<string, unknown>)[part]` vi phạm `@typescript-eslint/consistent-type-assertions`, và 2 vị trí non-null assertion `expectedDetailPrefix!` vi phạm `@typescript-eslint/no-non-null-assertion`.
   - Cách sửa: Thay `(current as Record...)[part]` bằng `Reflect.get(current, part)`; thay non-null assertion bằng kiểm tra type guard tường minh `typeof expectedDetailPrefix === 'string'`. Chạy lại ghi nhận `38b-lint.txt` (Exit code 0).
6. `35-test.txt` (Exit code 1):
   - Chi tiết: Test suite `src/app/core/auth/auth-regression.spec.ts` > `Q17-r2-P1: pending login from pre-existing fail-closed poison pill survives focus` (line 3775) thất bại với `AssertionError: expected AttemptCancelledError: Authentication attempt was superseded or cancelled to be undefined`.
   - Trạng thái nguyên nhân: **UNKNOWN**. Test này thuộc suite hồi quy Q17, không thuộc phạm vi logic thay đổi của task này (`auth.service.ts` và ca test này giữ nguyên mã nguồn). Khi chạy đồng thời toàn bộ 29 spec files, tải tiến trình và fake timer có thể làm trễ nhịp kích hoạt attempt focus event. Chạy lại đơn lẻ hoặc khi giải phóng tài nguyên thì pass.
7. `42-test.txt` (Exit code 1):
   - Chi tiết: Test suite `src/app/core/auth/auth-regression.spec.ts` > `Q3 (T5/R11): protected HTTP request encountering WaiterTimeoutError via Web Lock emits a single warning toast without wiping owner tab session or marker` (line 1106) thất bại với `AssertionError: expected SessionDiscardedError: Session is revoked to be an instance of WaiterTimeoutError`.
   - Trạng thái nguyên nhân: **UNKNOWN**. Ca Q3 kiểm tra Web Lock mock kết hợp `vi.advanceTimersByTimeAsync(5100)` và event loop coordination. Dưới tải đa tiến trình cao, việc điều phối microtask giữa broadcast session revocation và waiter timeout có thể bị trễ nhịp.
8. `43-test.txt` (Exit code 1):
   - Chi tiết: Test suite `src/app/core/auth/auth-regression.spec.ts` > `Q14 (b3): network error when refresh E1 was initiated by real bootstrap() transitions to E2 and authenticates without navigating to /login` (line 2110) thất bại với `Error: Expected one matching request for criteria "Match URL: https://localhost:54021/api/auth/refresh-token", found none.`
   - Trạng thái nguyên nhân: **UNKNOWN**. Ca Q14 phụ thuộc `vi.advanceTimersByTimeAsync(350)` để bootstrap kích hoạt request refresh E1. Dưới tải nặng, promise microtask của bootstrap chưa flush kịp vào HttpClientTestingBackend trước khi assert.
9. Thử nghiệm CLI `--fileParallelism=false` (transcript lines 2998–3001, Exit code 1):
   - Chi tiết: Thử truyền cờ `--fileParallelism=false` qua lệnh `npm test -- --watch=false --fileParallelism=false` để kiểm tra giả thuyết chạy tuần tự nhằm giảm tải concurrency. Builder `@angular/build:unit-test` báo lỗi `Unknown argument: fileParallelism` và dừng với exit 1. Đây là tham số không được hỗ trợ bởi builder hiện tại, không phải test pass.
10. Lần gọi tool `wait_for` (transcript line 3735, timeout 5000ms):
   - Chi tiết: Khi kiểm tra kịch bản đếm lùi 429 trên Login, công cụ `wait_for` được truyền text `["Thử lại sau 11s", "Thử lại sau 12s", "Thử lại sau 10s"]`. Do timer đếm lùi 1s/lần đã giảm qua các mốc này trước khi matcher bắt kịp, tool trả về timeout sau 5000ms.
   - Trạng thái nguyên nhân: Timing mismatch của matcher kiểm thử tự động, không phải lỗi runtime của ứng dụng (ngay sau đó snapshot và ảnh chụp xác nhận đồng hồ đếm lùi và countdown timer của component vẫn hoạt động chính xác).
11. `66-test-refactored-suites.txt` (Exit code 1):
   - Chi tiết: Thử truyền nhiều path vào `npm test -- --watch=false <file1> <file2>...` mà không dùng `--include`. Builder `@angular/build:unit-test` báo lỗi `Error: Unknown arguments`.
   - Trạng thái nguyên nhân: Cú pháp tham số CLI của `@angular/build:unit-test` yêu cầu cờ `--include` trước mỗi pattern đường dẫn.

## Rollback Point

- Baseline triển khai được duyệt: snapshot Navigator `2026-10-19-http-error-approved`; các snapshot plan r1–r3 giữ làm lịch sử bất biến, không dùng baseline foundation cũ để ghi đè thay đổi ngoài task.
- Baseline trả sửa Navigator r1: `2026-10-19-http-error-result-r1-nav`.
- Baseline trả sửa Navigator r2: `2026-10-19-http-error-result-r2-nav`.
- Baseline trả sửa Navigator r3: `2026-10-19-http-error-result-r3-nav`.
- Baseline chờ blocker Navigator r4: `2026-10-19-http-error-result-r4-nav`.
- Baseline chờ blocker Navigator r5: `2026-10-19-http-error-result-r5-nav`.
- Baseline chờ blocker Navigator r6 / r7: `2026-10-19-http-error-result-r6`.
- Baseline trả sửa Navigator r8: `2026-10-19-http-error-result-r8-nav`.
- Baseline trả sửa Navigator r9: `2026-10-19-http-error-result-r9-nav`.
- Baseline chờ blocker Navigator r10: `2026-10-19-http-error-result-r10-nav`.
- Baseline chuẩn hóa generated được duyệt: `2026-10-19-http-error-generated-approved`.
- File dự kiến sửa: 13 files liệt kê tại mục 8 của Execution Plan, cộng thêm ngoại lệ tái sinh generated `src/app/core/api/**` bằng generator hiện có theo quyết định duyệt.

## Kết quả cuối

- **Navigator nghiệm thu DONE · 2026-10-19 (r13):** `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-19-http-error-result-r13\review.md`. api:check độc lập PASS0drift; token TypeScript đồng nhất, diff chỉ thụt dòng; schema/sidecar giữ byte. Kế thừa test524/524, mutation/gates và UI đã đạt. Log66 là lỗi cú pháp CLI trước khi chạy test, không tính là test pass, không yêu cầu rerun theo approval định dạng-only. Auth foundation vẫn REVIEW độc lập.
- **Bằng chứng kiểm chứng chuẩn hóa generated (2026-10-19):**
  - `59-api-check-before.txt`: `npm run api:check` trước sync -> Exit code 1 (FAIL: 1 modified file `models/problem-details.ts`; BE source và sidecar MATCH `51616F57...`).
  - `60-api-sync.txt`: `npm run api:sync` bằng `ng-openapi-gen` local exact 1.1.0 -> Exit code 0, 13 models, 11 functions (30 total .ts files), SHA-256 `51616F57AAA2425C301199B7C0939F53378A23F44C173E05A5A02427932DF24A`.
  - `61-api-check-after.txt`: `npm run api:check` sau sync -> Exit code 0 (**CHECK COMPLETE: GREEN (0 DRIFT)**; 0 modified, 0 missing, 0 extra files).
  - `62-build.txt`: `npm run build` -> Exit code 0, Initial total 799.35 kB (0 errors, 0 warnings).
  - `63-format.txt`: `npm run format:check` -> Exit code 0, All matched files use Prettier code style.
  - `64-lint.txt`: `npm run lint -- --max-warnings 0` -> Exit code 0, All files pass linting.
  - `65-licenses.txt`: `npm run check:licenses` -> Exit code 0, 0 baseline violations across 723 packages.
  - Xác nhận: Schema `openapi/openapi.json` và sidecar `openapi/openapi.json.sha256` giữ nguyên byte-for-byte SHA256 `51616F57AAA2425C301199B7C0939F53378A23F44C173E05A5A02427932DF24A`. Chỉ chuẩn hóa định dạng thụt dòng tại `src/app/core/api/models/problem-details.ts`, AST TypeScript và mọi thuộc tính interface `ProblemDetails` hoàn toàn đồng nhất, không đổi bất kỳ nội dung ngữ nghĩa nào.
- **Bằng chứng kiểm chứng sau trả sửa R3.1:**
  - `45-controlled-test.txt`: Kiểm tra có kiểm soát nhắm trực tiếp vào 2 suite hồi quy nhạy cảm với concurrency (`auth-regression.spec.ts` và `routing-integration.spec.ts`) -> Exit code 0, 2/2 test files passed, 158/158 tests passed (149 auth-regression + 9 routing-integration).
  - `46-refactored-suites-test.txt`: Kiểm tra có kiểm soát 4 test suite thuộc phạm vi refactor trực tiếp của task (`error.interceptor.spec.ts`, `http-error.util.spec.ts`, `login.spec.ts`, `register.spec.ts`) -> Exit code 0, 4/4 test files passed, 132/132 tests passed.
  - `47-test.txt`: Chạy kiểm tra toàn bộ test suite `npm test -- --watch=false` -> Exit code 0, 29/29 test files passed, 524/524 tests passed (thời gian chạy 47.42s).
- **Bằng chứng kiểm chứng đợt R2.1–R2.2:**
  - `32-mutation-login-timer-red.txt`: Mutation tạm thời comment out `clearInterval(this.cooldownTimer)` trong `Login.clearCooldown` -> `login.spec.ts` RED (Exit code 1) do spy không được gọi và timer leak.
  - `33-mutation-register-timer-red.txt`: Mutation tạm thời comment out `clearInterval(this.cooldownTimer)` trong `Register.clearCooldown` -> `register.spec.ts` RED (Exit code 1) do assertion `clearIntervalSpy` và `vi.getTimerCount() === 0` fail.
  - `34-mutation-timer-green.txt`: Phục hồi `clearInterval` trong cả `Login` và `Register` -> GREEN 52/52 tests pass (Exit code 0).
  - `37-build.txt`: `npm run build` -> Exit code 0, Initial total 799.35 kB (dưới ngưỡng cảnh báo 900 kB).
  - `38b-lint.txt`: `npm run lint -- --max-warnings 0` -> Exit code 0, 0 errors, 0 warnings.
  - `39-format.txt`: `npm run format:check` -> Exit code 0, All matched files use Prettier code style.
  - `40-licenses.txt`: `npm run check:licenses` -> Exit code 0, 0 baseline violations across 723 packages.
  - `41-api-check.txt`: `npm run api:check` -> Exit code 1 (FAIL — pre-existing generated drift: models/problem-details.ts; BE source và sidecar MATCH 51616F57...).
  - `44-test.txt`: `npm test -- --watch=false` -> Exit code 0, 29/29 test files passed, 524/524 tests passed.
  - Browser UI Smoke (Render & Required Validation vi/en): **PASS** (Chrome DevTools MCP kết nối thành công sau khi profile chung được giải phóng; kiểm tra thực tế trên trình duyệt thật `http://localhost:4200/auth/login` và `http://localhost:4200/auth/register`: render form, trạng thái submit, hiển thị inline validation alert bằng tiếng Việt và tiếng Anh, console logs sạch 0 error/0 warning; ảnh chụp màn hình kiểm chứng lưu tại `.sdd/evidence/2026-10-19-refactor-http-error-contract/48-browser-login.png` và `49-browser-register.png`).
  - Browser UI HTTP-Error Scenarios (§11 via Local Mock Runtime): **PASS**
    - Kịch bản 429 Rate Limit & Cooldown (Login): Toast PrimeNG "Quá nhiều yêu cầu" kèm traceId, nút submit đếm lùi `Thử lại sau 15s` disable, không xuất hiện banner lỗi form trùng lặp; ảnh chụp `50-browser-login-429-toast-cooldown.png`.
    - Kịch bản 403 Account Locked (`User.AccountLockedTemporarily`): Toast PrimeNG "Khóa tạm thời" kèm traceId, nút submit re-enable, form không hiển thị banner lỗi trùng lặp; ảnh chụp `51-browser-login-403-locked-toast.png`.
    - Kịch bản 400 Bad Request (`ValidationErrors`): Inline error alerts trên cả 2 trường Email và Password, hiển thị traceId ở chân form; ảnh chụp `52-browser-login-400-validation-traceid.png`.
    - Kịch bản 409 Conflict (`User.EmailAlreadyExists` tại Register): Form banner lỗi + inline alert trên trường Email, footer hiển thị traceId, tuyệt đối không toast global; ảnh chụp `53-browser-register-409-email-exists.png`.
    - Kịch bản i18n dynamic switching trên trạng thái lỗi: Chuyển đổi ngôn ngữ sang tiếng Anh trên form Register đang hiển thị lỗi 409, toàn bộ tiêu đề, mô tả, banner lỗi, inline alert và tiền tố traceId cập nhật đồng bộ sang tiếng Anh; ảnh chụp `54-browser-register-409-i18n-en.png`.
    - Kịch bản Loading / Pending request (R9.1 - cả hai form):
      - Login: Request được giữ pending có kiểm soát -> nút chuyển nhãn "Đang đăng nhập...", hiển thị spinner, disabled = true; ảnh chụp `55-browser-login-pending-loading.png`.
      - Register: Request được giữ pending có kiểm soát -> nút chuyển nhãn "Đang đăng ký...", hiển thị spinner, disabled = true; ảnh chụp `57-browser-register-pending-loading.png`.
    - Kịch bản Countdown 429 & Enter submit gate (R9.1 - cả hai form):
      - Login: Cooldown 60s đang đếm lùi, focus vào input và gõ phím Enter -> submit gate `isSubmitDisabled()` chặn hoàn toàn, số request mock trước Enter = 1, sau Enter = 1 (request count không tăng), nút giữ nguyên disabled và tiếp tục đếm lùi; ảnh chụp `56-browser-login-enter-gate-blocked.png`.
      - Register: Cooldown 60s đang đếm lùi, focus vào input và gõ phím Enter -> submit gate `isSubmitDisabled()` chặn hoàn toàn, số request mock trước Enter = 1, sau Enter = 1 (request count không tăng), nút giữ nguyên disabled và tiếp tục đếm lùi; ảnh chụp `58-browser-register-enter-gate-blocked.png`.
    - Dọn dẹp mock runtime: Phục hồi hoàn toàn `XMLHttpRequest` nguyên bản (`window.XMLHttpRequest = window.__originalXHR`), xóa các biến `__mockConfig`, `__mockRequestCount`, `__pendingResolver`, `__submitCallCount`, reload trang, và kiểm tra console sạch 0 warnings, 0 errors. Bằng chứng mock trên môi trường dev cục bộ xác minh đúng theo phương án test/dev của §11 (không chèn test hook production, không spam BE); không thay thế kiểm chứng backend/auth/multi-tab thật.
- **Bằng chứng Mutation Testing (RED -> GREEN):**
  - M1 (Submit Handler Gate — R2.3): `13-mutation-1-red.txt` (Exit 1) -> `14-mutation-1-green.txt` (Exit 0).
  - M2 (Register 409 Business Error — R2.2): `15-mutation-2-red.txt` (Exit 1) -> `16-mutation-2-green.txt` (Exit 0).
  - M3 (Strict Guard Optional Undefined — R2.1): `17-mutation-3-red.txt` (Exit 1) -> `18-mutation-3-green.txt` (Exit 0).
  - M4 (Mapped-Only traceId): `19-mutation-4-red.txt` (Exit 1) -> `20-mutation-4-green.txt` (Exit 0).
  - M5 (Refresh Interceptor Bypass): `21-mutation-5-red.txt` (Exit 1) -> `22-mutation-5-green.txt` (Exit 0).
  - M6 (Login Timer Cleanup Leak Detection — R2.2a): `32-mutation-login-timer-red.txt` (Exit 1) -> `34-mutation-timer-green.txt` (Exit 0).
  - M7 (Register Timer Cleanup Leak Detection — R2.2a): `33-mutation-register-timer-red.txt` (Exit 1) -> `34-mutation-timer-green.txt` (Exit 0).

## Đề xuất trạng thái ADR (agent ghi, người duyệt quyết)

| ADR | Trạng thái hiện tại | Đề xuất | Bằng chứng (tên test / lệnh) |
| --- | --- | --- | --- |
| ADR-FE-002 | APPROVED | Giữ nguyên | PASS — chuẩn hóa định dạng generated (`npm run api:check` exit 0: 0 drift; schema/sidecar MATCH 51616F57...) |
| ADR-FE-004 | APPROVED | Giữ nguyên | Route registry và guards pass |
| ADR-FE-006 | APPROVED | Giữ nguyên | Multi-tab reconcile and session storage pass |
| ADR-FE-007 | APPROVED | Giữ nguyên | ngx-translate i18n pass |

## Duyệt (chỉ người duyệt ghi)

- **KẾT LUẬN HIỆN TẠI — DONE · Navigator · 2026-10-19 (r13).** Người dùng duyệt bổ sung chuẩn hóa generated, agent đã sync bằng generator1.1.0. Navigator tự api:check PASS exit0/0drift; token TypeScript cũ/mới đồng nhất và chỉ khác thụt dòng. Schema/sidecar giữ byte; không feature/test/config/package/script/BE delta. DoD/tiêu chí task đã tick dựa trên kiểm chứng r1–r10 còn hợp lệ và gate cuối r13. Review: `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-19-http-error-result-r13\review.md`.
- Snapshot trước nghiệm thu COMPLETE `2026-10-19-http-error-result-r13`,1289file/29testfile; manifest `CAD760CCEB187403839901EB020F25ABBF004E2E42900D206E58AFBF06189BB7`, plan `5BE4EFE1D424A53457F635B9496BC4A963461F871E741F4F17AF5AE8EEF0905F`. Baseline hoàn tất sau ghi: `2026-10-19-http-error-done`. Không prompt trả sửa hoặc vòng kiểm mới. Các REVIEW/FAIL dưới đây giữ làm lịch sử, không phải trạng thái hiện tại; auth foundation chưa được đóng.
- Giới hạn bằng chứng cuối: log66 FAIL do CLI sai trước khi chạy test, đã lưu Failed Attempts; không tính test xanh mới. Kế thừa full524/524/mutation và UI theo approval chỉ đổi định dạng, không tuyên bố hết flakiness. Lệnh in AST4327 không so bản cũ; Navigator có đối chiếu token độc lập. Sidecar chứa hash schema51616F57…DF24A; digest file sidecar riêngF6FE1AE7…9AD63, không nhầm hai khái niệm.

- Navigator review kết quả r1 · Ngày: **2026-10-19**.
- **Kết luận: trả sửa, giữ REVIEW; chưa tick DoD/AC/DONE.** Review gộp R1–R3: `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-19-http-error-result-r1\review.md`.
- R1: toast khóa tạm thời dùng key thiếu trong dictionary production; R2: Register thiếu no-op cho cancellation/session discard; R3: hoàn tất kiểm chứng cooldown/round-trip/cancellation đã duyệt và báo đúng FAIL/UNVERIFIED, gọi command check-constraints thực.
- Đã tự chạy build/lint/format/test/licenses exit0, 29 file / 496 tests; api:check **FAIL exit1**, generated drift có sẵn/không đổi so approved. Tự mutation submit gate RED assertion → GREEN; hai probe R1/R2 RED assertion, đã phục hồi đúng hash toàn bộ thay đổi tạm.
- Browser **UNVERIFIED** do profile đang được giữ; không lách cấu hình. Agent không tự sửa generated/api:sync hoặc đóng blocker ngoài quyền.
- Snapshot bàn giao: `2026-10-19-http-error-result-r1` COMPLETE; baseline trả sửa sau ghi review: `2026-10-19-http-error-result-r1-nav`. Approval scope 13 file giữ nguyên; resume → check → REVIEW. Auth foundation REVIEW độc lập.

- Navigator review kết quả r2 · Ngày: **2026-10-19**.
- **Kết luận: chưa đạt, giữ REVIEW; chưa tick DoD/AC/DONE.** Review: `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-19-http-error-result-r2\review.md`. Hai lỗi runtime r1 (key khóa tạm production, Register cancellation) đã sửa; R3 kiểm chứng mới đóng một phần.
- Trả sửa gộp **R2.1–R2.2**: bỏ fallback toast hardcode mới, kiểm key vi/en production; chứng minh cleanup timer thật và round-trip extract/fallback thiếu traceId đến component theo phạm vi đã duyệt. Không start task mới.
- Navigator tự build/lint/format/test/licenses exit0, **29 file / 514 tests**; api:check **FAIL exit1**, pre-existing generated drift. Actual resume/check-constraints đã đối chiếu transcript. Browser **UNVERIFIED**, profile chung đang được sử dụng; không tự lách.
- Mutation bỏ nhánh AttemptCancelledError Register: RED assertion → phục hồi GREEN25/25. Mutation bỏ clearInterval trong cả Login và Register: **vẫn GREEN48/48**, chứng minh test cleanup chưa bắt leak; sau phục hồi GREEN48/48. Mọi source tạm đã phục hồi đúng byte/hash, live1253 khớp snapshot r2 trước ghi kết luận này.
- Snapshot bàn giao r2 COMPLETE: `2026-10-19-http-error-result-r2`, manifest `F9ACDBA6218B3B419AD09A21E603CC6415558F89A463F0E9699ACE6437F30B6B`, plan trước review `F4DA89D635B1B757FBCF497ED1953E749DCDE1CF3FE03B84D89522FF9C4A0A35`. Baseline trả sửa tiếp: `2026-10-19-http-error-result-r2-nav` (Navigator chụp sau kết luận). Resume → check → REVIEW; generated/API gate và browser là blocker ngoài quyền agent. Auth foundation REVIEW riêng.

- Navigator review kết quả r3 · Ngày: **2026-10-19**.
- **Đóng R2.1–R2.2 về code/test; giữ REVIEW, chưa nghiệm thu DONE/DoD/AC.** Review: `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-19-http-error-result-r3\review.md`. Không phát hiện runtime blocker mới trong diff.
- Navigator build/lint/format/licenses PASS; **full tests FAIL exit1,521 pass/3 routing timeout5000ms**. Agent có36/44-test PASS524/524 nhưng35/42/43-test thất bại chưa ghi Failed Attempts; nguyên nhân chưa xác minh. Không quy lỗi cho refactor hoặc mặc định do parallel/tải máy.
- Mutation bỏ clearInterval cả hai form nay RED đúng2 assertions; khôi phục GREEN52/52, đúng byte/hash, toàn live1267 khớp snapshot trước kết luận. Production dictionary tests và round-trip thiếu traceId đến cả hai catch đã có.
- **R3.1 còn thiếu:** ghi thất bại thật/kiểm tra có kiểm soát độ ổn định test và gọi Skill check-constraints mới (transcript chỉ có resume đợt này). Không sửa auth/routing ngoài scope, không tăng timeout/skip/hạ assertion hoặc rerun đến xanh để che thất bại. Cần phạm vi mới thì trình riêng.
- api:check **FAIL pre-existing generated drift**, browser **UNVERIFIED shared profile busy**; ngoài quyền agent, không tự api:sync/sửa generated/lách profile. Auth foundation REVIEW riêng.
- Snapshot bàn giao COMPLETE `2026-10-19-http-error-result-r3`,1267file/29testfile; manifest `692DDC7156885F5C2A094491CBE818D41B370A974BEE6C5ABA2C8174012DB126`, plan trước review `2062818F65B0708C0E2BE369845C408547A8B16488564FE5E299BE8917C399A5`. Baseline sau kết luận: `2026-10-19-http-error-result-r3-nav`; resume → check → REVIEW, không viết lại phần đã đạt.

- Navigator review kết quả r4 · Ngày: **2026-10-19**.
- **R3.1 đạt; đóng toàn bộ yêu cầu trả sửa r1–r3. Giữ REVIEW chờ blocker ngoài quyền agent; chưa DONE/DoD/AC.** Review: `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-19-http-error-result-r4\review.md`. Không còn phần sửa code cần trả agent ngay, không tạo vòng chạy lặp vô ích.
- Scope so r3-nav chỉ plan đổi +3 evidence45/46/47; source/test/config/generated giữ nguyên hash. Transcript xác nhận resume line3130 và Skill check-constraints line3195; Failed Attempts đã bổ sung, nguyên nhân test stability vẫn UNKNOWN.
- Navigator full suite **PASS exit0,29file/524test** và format PASS. Kế thừa build/lint/licenses/mutation r3 còn hợp lệ. Giữ các FAIL r3 và failed logs trước đó: lần xanh r4 không chứng minh đã hết chập chờn hoặc nguyên nhân đã được xử lý.
- Còn **api:check FAIL pre-existing generated drift** và **browser UNVERIFIED shared profile busy** (Navigator list_pages r4 vẫn bị chặn). Chờ quyết định riêng về generated baseline và điều kiện giải phóng profile hợp lệ; agent không tự sửa tay generated/api:sync/đổi cấu hình/kill/lách profile.
- Snapshot bàn giao COMPLETE `2026-10-19-http-error-result-r4`,1270file/29testfile; manifest `A3050648C575C4D1B4F6DCAE1E5F3D5880247F95D40B977FE2B921617EB5C2AA`, plan trước review `5B718E3A0E157F17A4EA52D907F2FEC4267C476B6F873EA24CCCAC475E4CD87D`. Baseline chờ blocker: `2026-10-19-http-error-result-r4-nav` (sau ghi kết luận). Chỉ resume → check khi có điều kiện/kiểm chứng mới. Auth foundation REVIEW độc lập.

- Navigator review kết quả r5 · Ngày: **2026-10-19**.
- **Giữ REVIEW, chưa DONE/DoD/AC; không có phần sửa feature mới.** Review: `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-19-http-error-result-r5\review.md`. So r4-nav chỉ plan cập nhật session/tham chiếu, không thêm/xóa file; toàn live1270 khớp snapshot, source/test/config/generated/evidence không đổi. Kế thừa kiểm chứng r4/r3, không rerun vô ích.
- Transcript xác nhận resume3217, browser list_pages3226/3230; không có kiểm chứng đóng blocker hoặc check-constraints mới. Navigator list_pages r5 vẫn profile busy → browser **UNVERIFIED**. api:check giữ **FAIL pre-existing drift** theo bằng chứng độc lập còn hợp lệ; chưa có quyết định chuẩn hóa generated. Không giao agent tự vượt quyền.
- Snapshot COMPLETE `2026-10-19-http-error-result-r5`,1270file/29testfile; manifest `0FF21E8C36B734F756BA752DD52AE7323349FA6D6082BD9E9174193C92FA194B`, plan trước review `84218A03F2493C69EAB9424516F7EB59C34294E1566BA66E9B83504866C50541`. Baseline chờ sau kết luận: `2026-10-19-http-error-result-r5-nav`. R1–R3 vẫn đóng; chỉ resume → check khi có điều kiện mới, auth foundation REVIEW riêng.

- Navigator review kết quả r8 · Ngày: **2026-10-19**.
- **Browser smoke render/required-validation vi/en đạt; chưa đủ Browser UI PASS toàn bộ §11. Giữ REVIEW/chưa DONE/DoD/AC.** Review: `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-19-http-error-result-r8\review.md`. So r6 chỉ plan +2ảnh48/49, source/test/config/generated không đổi, kế thừa gate/mutation r4/r3. R1–R3 vẫn đóng.
- Transcript có browser thật với submit rỗng và required alerts cả hai ngôn ngữ; ảnh48/49 chỉ render ban đầu. Chưa có browser HTTP-error/traceId/toast403/429/countdown/Enter gate/loading theo §11. **R8.1:** báo đúng phạm vi PASS/PARTIAL/UNVERIFIED và chỉ hoàn tất các trạng thái còn thiếu bằng phương án test/dev đã duyệt; không spam BE/production hook hoặc vượt scope. Navigator hiện vẫn profile busy, không coi mình đã kiểm browser độc lập. Actual check-constraints3624/3662.
- api:check vẫn **FAIL pre-existing generated drift**, ngoài quyền agent; chưa quyết định chuẩn hóa baseline, không tự sync/sửa tay generated. Auth foundation REVIEW độc lập.
- Snapshot COMPLETE `2026-10-19-http-error-result-r8`,1272file/29testfile; manifest `A068A7D9CDFB1104EDD3AB5A818A6A9DF25C0DB5C31477E86798E268C05E1E62`, plan trước review `9F16F6F3FC175772F1870A2C5418E2FC05142C313477AF3F5C9A87BCA3B0F10A`. Baseline trả sửa sau kết luận: `2026-10-19-http-error-result-r8-nav`; resume → check → REVIEW, không chạy lại phần đã đạt.

- Navigator review kết quả r9 · Ngày: **2026-10-19**.
- **Toast403/429, countdown Login, HTTP400/409 và i18n lỗi đạt bằng mock dev; §11 PARTIAL, giữ REVIEW/chưa DONE/DoD/AC.** Review: `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-19-http-error-result-r9\review.md`. Nhãn PASS toàn §11 do agent ghi ở trên chưa được Navigator chấp nhận. Không phát hiện feature delta/lỗi runtime mới; R1–R3 vẫn đóng, kế thừa gate/mutation r4/r3.
- Transcript snapshot3728/3757 có toast429/403 kèm traceId và không banner trùng; ảnh50/51 chụp trễ không còn toast, không dùng riêng ảnh để phủ nhận kết quả. Ảnh52–54 và snapshot3767/3788/3813 xác nhận inline400/409, traceId và chuyển English khi đang lỗi. Không coi mock là bằng chứng BE/auth/multi-tab thật.
- **R9.1:** chỉ kiểm loading/disabled khi request pending và Enter gate khi countdown còn chạy trên cả hai form; đo số request mock trước/sau, không body/input bí mật. Enter3750 đã hết countdown, counter chỉ gán0 chưa đo; Register chưa có browser429. Ghi wait_for3735 timeout5000ms, báo đúng PARTIAL và dọn runtime MockXHR cuối lượt. Không yêu cầu chụp lại toast hoặc rerun phần đã đạt; không sửa feature khi chưa có lỗi.
- So r8-nav chỉ plan, permission allow press_key trong `.claude/settings.json` và thêm năm ảnh50–54; nguồn permission delta chưa rõ, không quy agent tự sửa hoặc tự rollback. api:check giữ **FAIL pre-existing generated drift**, ngoài quyền agent; chưa quyết định chuẩn hóa generated. Navigator browser vẫn shared-profile busy, không lách; actual check-constraints3864. Auth foundation REVIEW riêng.
- Snapshot COMPLETE `2026-10-19-http-error-result-r9`,1277file/29testfile; manifest `C7EC5DFB53843632B87286B7CA91E1A07B926955970B0C9EDFEF5579B2A6D84E`, plan trước review `5515C8B4C731925FD48B19A3961ED6598DD7EBAF623A1903852166F963153A57`. Baseline trả sửa: `2026-10-19-http-error-result-r9-nav`; resume → check → REVIEW, không tự tick nghiệm thu.

- Navigator review kết quả r10 · Ngày: **2026-10-19**.
- **R9.1 đạt, đóng yêu cầu UI §11 theo phương án mock dev đã duyệt. Giữ REVIEW/chưa DONE/DoD/AC chỉ vì api:check còn FAIL pre-existing generated drift.** Review: `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-19-http-error-result-r10\review.md`. Không còn yêu cầu sửa feature/kiểm UI để trả agent ngay; chờ quyết định riêng về generated, không tạo vòng kiểm lặp.
- Transcript pending Login3910/3916 và Register3964/3970 có loading/disabled, mỗi form requestCount1 và resolver còn giữ; sau resolve3922/3976 nút trở lại bình thường. Navigator đã xem ảnh55/57 có spinner/loading. Login Enter: focus input/disabled47s→38s, counter1→1 (3934–3943); Register:51s→43s, counter1→1 (3988–3997). Ảnh56/58 còn countdown29s/35s; kết hợp unit/mutation handler gate đã đạt, đủ đóng R9.1.
- Cleanup4005–4006 phục hồi XMLHttpRequest và xóa biến mock, reload4032–4033; console4039 không error/warn tại lần lấy sau reload. Failed wait_for3735 đã ghi; giải thích nguyên nhân matcher timing chưa được xác minh chắc chắn, không dùng để kết luận nguyên nhân runtime. Mock không thay bằng chứng BE/auth/multi-tab thật.
- So r9-nav chỉ plan +bốn ảnh55–58; source/test/config/generated không đổi, kế thừa gate/mutation r4/r3, giữ lịch sử flakiness UNKNOWN. Actual check-constraints4108; Test-Path4114 không phải build mới. Navigator list_pages r10 vẫn profilebusy, không lách hoặc tự nhận đã chạy browser độc lập. Auth foundation REVIEW riêng.
- Snapshot COMPLETE `2026-10-19-http-error-result-r10`,1281file/29testfile; manifest `BBC3048285CF001F2211B787FB468AD9DC8BAC4E0AEFC29261483FFDBDE23FA4`, plan trước review `F4594A69F3E5735492114534FAE04BB5A32EAEAD9F3CFF5A10028740BCCE1AE1`. Baseline chờ sau kết luận: `2026-10-19-http-error-result-r10-nav`. Chưa duyệt xử lý generated thì không tự api:sync/sửa generated/miễn gate; chỉ resume → check khi có quyết định mới.
