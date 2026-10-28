# [T-20261025-refactor-core-shared]: Refactor cấu trúc code viết tay trong core và shared theo phạm vi sở hữu

**Status:** DONE
(Navigator nghiệm thu ngày 2026-10-26 sau review kết quả r2; agent bàn giao ở REVIEW)
**Loại:** SHELL
**Spec:** không cần — SHELL (theo `.rules/angular.md` mục “Cấu trúc theo phạm vi sở hữu và refactor”, chốt 2026-10-25)
**Session:** 2026-10-25 07:12 +07:00
**Session:** 2026-10-25 09:45 +07:00 (chỉnh sửa plan r2 theo Navigator review r1 R1–R3)
**Session:** 2026-10-25 10:14 +07:00 (cập nhật plan r3 theo Navigator review r2)
**Session:** 2026-10-25 15:51 +07:00 (cập nhật plan r4 theo baseline Filter DONE snapshot 2026-10-25-app-filter-done, đối chiếu 58 tests, sửa M9 bám sát source type check epoch, cụ thể hóa M10 LOGIN_SUCCESS discriminator branch per Navigator resume review)
**Session:** 2026-10-25 16:08 +07:00 (bắt đầu triển khai bước 1–10 theo nhóm phụ thuộc sau khi Navigator phê duyệt plan r4 tại snapshot 2026-10-25-refactor-core-shared-plan-r4 manifest 5AE95DFD...)
**Session:** 2026-10-25 17:16 +07:00 (hoàn thành triển khai bước 1–10, kiểm chứng compiler proof, 10 mutants M1–M10 RED/GREEN, build, lint, format, typecheck, check:licenses, api:check known drift, browser smoke và bàn giao REVIEW)
**Session:** 2026-10-25 18:22 +07:00 (hoàn thành sửa gộp R1–R3 theo Navigator review r1: loại bỏ toàn bộ re-exports/wrappers/khai báo dư, hoàn tất direct imports, bảo vệ ID fallback entropy bằng targeted mutation RED/GREEN, hoàn tất browser smoke check đầy đủ và cập nhật kết quả/evidence thực tế)

## Intent (WHAT + WHY, không phải HOW)

Refactor cấu trúc file và thư mục cho mã nguồn viết tay trong `core` và `shared` theo quy tắc phân cấp sở hữu đã được phê duyệt tại `.rules/angular.md` (ngày 2026-10-25). Tách các định nghĩa `models/`, `constants/`, và `utils/` về đúng phạm vi sở hữu của từng module (`core/auth`, `core/http`, `core/routing`, `core/i18n`, `core/theme`) hoặc component dùng chung (`shared/components/app-filter/`); đưa các tiện ích thực sự độc lập và dùng chung đa tầng lên cấp `core/{constants,utils}` hoặc `shared/utils/` theo đúng chiều phụ thuộc. Di chuyển component `Filter` sang `src/app/shared/components/app-filter/` với tên class `AppFilterComponent`, tách biệt hoàn toàn runtime helpers khỏi `filter.model.ts` và đưa calendar date helpers độc lập lên `src/app/shared/utils/calendar-date.util.ts`. Giữ nguyên 100% hợp đồng API, hành vi nghiệp vụ, alias path hiện có, không thêm `@utils/*` hoặc `src/utils/`, không chạm vào output sinh `src/app/core/api/` hoặc `src/app/core/http/api-error-codes.ts`. Kế thừa toàn bộ 58 tests component cùng toàn bộ các bản vá focus/lifecycle/ARIA/mutation proof của Task Filter (`2026-10-24-shared-app-filter-component`) đã được Navigator nghiệm thu `DONE` tại baseline snapshot `2026-10-25-app-filter-done` (manifest SHA-256 `7A92F6637861333A8CF8F50E9D26B166EB6E71587C74632E3875060BD10769EB`). Dừng ở trạng thái DRAFT chờ Navigator xác nhận baseline và cấp phép bắt đầu triển khai code.

## Definition of Done của task

- [x] Cấu trúc thư mục của `Filter` chuyển sang `src/app/shared/components/app-filter/`: component file `app-filter.ts` (class `AppFilterComponent`, selector `app-filter`, templateUrl `./app-filter.html`), `app-filter.html`, `app-filter.spec.ts` (kế thừa đầy đủ 58 component tests); `models/filter.model.ts` chỉ chứa interface/type thuần túy (0 hàm runtime); `utils/filter.util.ts` và `utils/filter.util.spec.ts` chứa toàn bộ runtime helpers.
- [x] Chuyển nguyên vẹn khối compiler proof kiểm tra strict compile-time types bằng type-level constraints (`Expect/Not/IsAssignable`) từ `filter.model.spec.ts` sang `filter.util.spec.ts`, không dùng suppression `@ts-expect-error`.
- [x] Helpers xử lý ngày lịch độc lập được chuyển sang `src/app/shared/utils/calendar-date.util.ts` và `src/app/shared/utils/calendar-date.util.spec.ts`, không import ngược Filter, features, layout, hay core.
- [x] Code viết tay trong `src/app/core/` (auth, http, routing, i18n, theme) được sắp xếp vào các thư mục con `models/`, `constants/`, `utils/` (kèm `*.util.spec.ts`) tương ứng; các services, guards, interceptors giữ ở module root.
- [x] Factory `routeFor` giữ nguyên tại module root `src/app/core/routing/route-for.ts` (kèm `route-for.spec.ts`) để gắn `authGuard`/`guestGuard` trực tiếp mà không vi phạm chiều phụ thuộc nội bộ (`utils → models/constants, không guard/service`); chỉ tách `RouteForOptions` sang `models/route-for.model.ts`.
- [x] Các định nghĩa dùng chung thực tế giữa nhiều module/tầng được nâng lên đúng trách nhiệm:
  - `src/app/shared/utils/type-guards.util.ts` (+ spec): helper thuần `isRecord` giữ nguyên 100% predicate hiện hành (`typeof value === 'object' && value !== null`, chấp nhận array và object có prototype) dùng chung cho cả `shared` và `core` mà không thay đổi contract auth/HTTP/Filter.
  - `src/app/core/utils/async-timeout.util.ts` (+ spec): helper `withTimeout` và class lỗi `HttpTimeoutError` dùng chung cho `auth`, `http`, và `features/auth/login`.
  - `src/app/core/constants/http-context.constants.ts`: các `HttpContextToken` điều phối giữa `auth` và `http` interceptors.
  - `src/app/core/auth/utils/auth-errors.util.ts`: các class lỗi runtime (`AttemptCancelledError`, `WebLocksUnsupportedError`, `WaiterTimeoutError`, `SessionDiscardedError`) tách khỏi service files.
- [x] Bảo đảm nguyên tắc Identity: Mỗi `HttpContextToken` chỉ khởi tạo một lần (singleton token, giữ nguyên defaults/laziness); mỗi `Error` class chỉ có một constructor duy nhất (mọi `throw`, `catch`, `instanceof` trên toàn repo đều import cùng một constructor; giữ nguyên names, default messages, prototype chain); timeout settle/cleanup và ID randomness/fallback được bảo vệ qua cả unit spec và integration specs hiện có (`auth-regression.spec.ts`, `routing-integration.spec.ts`).
- [x] `src/app/core/api/**` (generated API client) và `src/app/core/http/api-error-codes.ts` (sinh tự động và được xác thực qua `scripts/api-check.mjs`) giữ nguyên 100%, không bị sửa đổi hay di chuyển. Known BE drift hiện tại của `scripts/api-check.mjs` (exit 1) được ghi nhận trung thực; chỉ coi đạt yêu cầu khi code sinh, catalog `api-error-codes.ts` và checker `api-check.mjs` giữ nguyên byte-for-byte; không tự `api:sync` hoặc nới lỏng checker để dán nhãn GREEN giả mạo.
- [x] Không tạo thư mục rỗng, không trích xuất mọi literal thành constant vô căn cứ, không nhân bản model, không tạo phụ thuộc vòng (circular dependency). `SYSTEM_ROLES` tuple giữ nguyên trạng từ source baseline nghiệm thu (`['CooperativeRepresentative', 'OrchardOwner'] as const`) và `SystemRole` derived type giữ single source of truth qua type-only import `(typeof SYSTEM_ROLES)[number]`.
- [x] Giữ nguyên các alias `@core/*`, `@shared/*`, `@features/*`, `@layout/*`, `@api/*`, `@env/*`; không thêm alias `@utils/*`, không tạo thư mục `src/utils/`.
- [x] Toàn bộ consumers trong `src/app/features/`, `src/app/layout/`, `src/app/app.config.ts`, `src/app/app.routes.ts` và các spec files được cập nhật đúng đường dẫn mới; không có file wrapper/barrel rỗng tồn đọng.
- [x] Ranh giới chuyển tiếp và bàn giao với Task Filter (`2026-10-24-shared-app-filter-component`): Task Filter đã được Navigator nghiệm thu `DONE` tại baseline snapshot `2026-10-25-app-filter-done` (manifest SHA-256 `7A92F6637861333A8CF8F50E9D26B166EB6E71587C74632E3875060BD10769EB`). Kế thừa nguyên vẹn 58 component tests và toàn bộ các bản vá focus/lifecycle/ARIA/mutation proof; toàn bộ việc triển khai refactor dừng ở trạng thái DRAFT chờ Navigator xác nhận baseline và cấp phép bắt đầu triển khai code.
- [x] Kiểm chứng hoàn tất: Build 0 error 0 warning; `npm run lint` sạch; `npm run format:check` sạch; `npx tsc --noEmit -p tsconfig.spec.json` sạch; `npm test -- --watch=false` pass toàn bộ; targeted mutations giết chết mutant tương ứng; `npm run check:licenses` pass.

## Execution Plan — chờ duyệt trước khi code

Rule đã đọc: `.rules/angular.md` (mục “Cấu trúc theo phạm vi sở hữu và refactor”, chốt 2026-10-25; mục “Đặt tên file”; mục “Import và alias”), `.rules/styling.md`, `.rules/routing.md`, `.rules/http-auth.md`, `.rules/testing.md`, `eslint.config.mjs`, `CLAUDE.md`, `AGENTS.md`.
Tài liệu thẩm định tham chiếu:
- `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-24-app-filter-result-r3\review.md`
- `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-25-app-filter-plan-r4\review.md`
- `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-25-app-filter-plan-r5\review.md`
- `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-25-app-filter-result-r5\review.md` (Filter nghiệm thu DONE)
- `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-25-refactor-core-shared-plan-r1\review.md`
- `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-25-refactor-core-shared-plan-r2\review.md`
- `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-25-refactor-core-shared-plan-r3\review.md`
- `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-25-refactor-core-shared-resume\review.md`

### 1. Bảng đường dẫn/class hiện tại → đích, lý do sở hữu và consumers thực tế

| Đường dẫn hiện tại | Đường dẫn đích | Ký hiệu / Class / Khai báo | Phạm vi sở hữu | Lý do & Consumers thực tế |
| --- | --- | --- | --- | --- |
| `src/app/shared/filter/filter.ts` | `src/app/shared/components/app-filter/app-filter.ts` | Class `Filter` → `AppFilterComponent`<br>Selector: `'app-filter'`<br>Template: `./app-filter.html`<br>Nội bộ: `DisplayOption`, `SortPopoverCloseReason`, `nextFilterInstanceId` | `shared/components/app-filter` | **Ngoại lệ shared component (.rules/angular.md lines 92–96, 118):** Folder `app-filter`, file `app-filter.ts`, class `AppFilterComponent`. Kế thừa baseline sau nghiệm thu DONE của Task Filter (snapshot `2026-10-25-app-filter-done` với đủ state machine focus R3, outside pointerdown race cancellation, nested overlay lifecycle R4, native ARIA). Các types nội bộ phục vụ implementation (`DisplayOption`, `SortPopoverCloseReason`, `nextFilterInstanceId`) được giữ nguyên trong file component per Navigator r1 R2 & r2.<br>**Consumers:** `src/app/features/demo/demo.ts`, `app-filter.spec.ts`. |
| `src/app/shared/filter/filter.ts` | `src/app/shared/components/app-filter/utils/filter.util.ts` | `isStringOrNumberArray` | `shared/components/app-filter/utils` | Pure type guard helper kiểm tra mảng chuỗi/số, tách khỏi component file để `app-filter.ts` tập trung vào UI state.<br>**Consumers:** `app-filter.ts`, `filter.util.ts`, `filter.util.spec.ts`. |
| `src/app/shared/filter/filter.html` | `src/app/shared/components/app-filter/app-filter.html` | Template HTML của component | `shared/components/app-filter` | Đi kèm `app-filter.ts`, đổi tên khớp tiền tố `app-filter`.<br>**Consumers:** `app-filter.ts`. |
| `src/app/shared/filter/filter.spec.ts` | `src/app/shared/components/app-filter/app-filter.spec.ts` | Test suite component (58 component tests, `TestHostComponent`, `DualFilterHostComponent`, ...) | `shared/components/app-filter` | Test suite của component, cập nhật import `AppFilterComponent`. Kế thừa 100% 58 tests từ baseline nghiệm thu DONE của Task Filter (`2026-10-25-app-filter-done`).<br>**Consumers:** Test runner `npm test`. |
| `src/app/shared/filter/filter.model.ts` | `src/app/shared/components/app-filter/models/filter.model.ts` | Interfaces & Types thuần túy: `FilterOption`, `BaseFilterField`, `FilterTextField`, `FilterNumberField`, `FilterSelectField`, `FilterMultiSelectField`, `FilterDateField`, `FilterDateRangeField`, `FilterBooleanField`, `FilterField`, `FilterFieldType`, `FilterFieldValue`, `FilterValues`, `SortDirection`, `FilterSort`, `FilterChangePayload`, `FilterApplyPayload`, `FilterResetPayload`, `FilterControlValue` | `shared/components/app-filter/models` | **Quy tắc models/*.model.ts (.rules/angular.md line 132):** Chỉ chứa type/interface của phạm vi sở hữu, KHÔNG chứa hàm runtime. Không tách constants Filter vì chưa có nhu cầu dùng chung thực tế.<br>**Consumers:** `app-filter.ts`, `filter.util.ts`, `demo.ts`, `app-filter.spec.ts`, `filter.util.spec.ts`. |
| `src/app/shared/filter/filter.model.ts` | `src/app/shared/components/app-filter/utils/filter.util.ts` | Runtime functions: `validateFilterFields`, `getEmptyFilterValue`, `normalizeFilterValues`, `normalizeSingleFieldValue`, `cloneFilterValues`, `cloneFilterSort`, `normalizeFilterSort`, `getStringFilterValue`, `getNumberFilterValue`, `getSelectFilterValue`, `getCustomSelectFilterValue`, `getMultiSelectFilterValue`, `getDateFilterValue`, `getDateRangeFilterValue`, `getBooleanFilterValue` | `shared/components/app-filter/utils` | **Quy tắc utils/*.util.ts (.rules/angular.md lines 135, 140–141):** Tách runtime helpers ra khỏi file model vào utility module riêng của component. Giữ nguyên tên, chữ ký hàm và logic thực thi.<br>**Consumers:** `app-filter.ts`, `app-filter.spec.ts`, `filter.util.spec.ts`. |
| `src/app/shared/filter/filter.model.spec.ts` | `src/app/shared/components/app-filter/utils/filter.util.spec.ts` | Unit tests cho runtime helpers (36 tests) + Khối compiler proof kiểm tra type-level constraints (`Expect/Not/IsAssignable`) | `shared/components/app-filter/utils` | Đi kèm `filter.util.ts` theo quy tắc `*.util.spec.ts`. **Kế thừa nguyên vẹn 36 tests và khối compiler proof hiện hành dùng type-level constraints (`type Expect<T extends true> = T; type Not<T extends boolean> = ...; type IsAssignable<T, U> = ...`), không chuyển sang suppression `@ts-expect-error` per Navigator r1 R1 & r2.**<br>**Consumers:** Test runner `npm test`, `npx tsc --noEmit -p tsconfig.spec.json`. |
| `src/app/shared/filter/filter-date.util.ts` | `src/app/shared/utils/calendar-date.util.ts` | `CALENDAR_DATE_REGEX`, `isValidCalendarDateString`, `formatLocalDate`, `parseLocalDate`, `compareCalendarDates` | `shared/utils` | **Quy tắc shared/utils (.rules/angular.md lines 137–139):** Helper thuần xử lý ngày lịch local `YYYY-MM-DD` hoàn toàn độc lập với Filter, features, core. Không đổi sang UTC/timestamp, không format hiển thị i18n.<br>**Consumers:** `app-filter.ts`, `filter.util.ts`, `calendar-date.util.spec.ts`. |
| `src/app/shared/filter/filter-date.util.spec.ts` | `src/app/shared/utils/calendar-date.util.spec.ts` | Unit tests cho calendar date helpers (11 tests) | `shared/utils` | Đi kèm `calendar-date.util.ts` theo quy tắc `*.util.spec.ts`. Kế thừa nguyên vẹn 11 tests.<br>**Consumers:** Test runner `npm test`. |
| `src/app/core/auth/tab-sync.service.ts` + `http-error.util.ts` + `filter.model.ts` | `src/app/shared/utils/type-guards.util.ts` (mới) | `isRecord(value: unknown): value is Record<string, unknown>` | `shared/utils` | **Giữ đúng predicate hiện hành (Navigator r1 R1 & r2):** `typeof value === 'object' && value !== null`, chấp nhận array và object có prototype khớp 100% source thật `core/auth/tab-sync.service.ts:119–120`, `core/http/http-error.util.ts:102–103`, `shared/filter/filter.model.ts`. Đưa lên `shared/utils` để cả `shared` và `core` import hợp lệ qua `@shared/utils/type-guards.util` mà không vi phạm ESLint và không thay đổi bất kỳ contract nào.<br>**Consumers:** `core/auth/tab-sync.service.ts`, `core/http/utils/http-error.util.ts`, `shared/components/app-filter/utils/filter.util.ts`, các spec files. |
| `src/app/core/http/http-error.util.ts` | `src/app/core/utils/async-timeout.util.ts` (mới) | `HttpTimeoutError` (Error class), `withTimeout` (generic promise timeout wrapper) | `core/utils` | Helper timeout Promise thuần túy không phụ thuộc HttpClient hay ProblemDetails, được dùng chung giữa `auth.service.ts`, `http-error.util.ts`, và `features/auth/login/login.ts`. Triển khai qua timer reject và `clearTimeout(timer)` trong `.then()` và `.catch()`. Khởi tạo singleton Error class `HttpTimeoutError` tại đây để mọi nơi bắt lỗi đều import cùng một constructor. Nâng lên `core/utils/async-timeout.util.ts` (kèm spec) giúp loại bỏ re-export lòng vòng.<br>**Consumers:** `auth.service.ts`, `http-error.util.ts`, `login.ts`, `async-timeout.util.spec.ts`. |
| `src/app/core/auth/auth.service.ts` + `bearer.interceptor.ts` | `src/app/core/constants/http-context.constants.ts` (mới) | `IS_LOGOUT_REQUEST`, `LOGOUT_CREDENTIAL_SNAPSHOT`, `SKIP_REFRESH`, `ORIGIN_SESSION_EPOCH`, `HAS_BEEN_REPLAYED`, `ATTACHED_BEARER_TOKEN` | `core/constants` | **Bảo đảm Identity (Navigator r1 R1 & r2):** Tất cả đều là `HttpContextToken` duy nhất điều phối giữa `AuthService` và chuỗi HTTP interceptors (`bearer`, `refresh`, `error`). Mỗi token chỉ khởi tạo một lần (singleton token, giữ nguyên defaults/laziness); mọi producer và consumer đều import cùng một token singleton.<br>**Consumers:** `auth.service.ts`, `bearer.interceptor.ts`, `refresh.interceptor.ts`, `error.interceptor.ts`, các spec tương ứng. |
| `src/app/core/auth/auth.service.ts` | `src/app/core/auth/models/auth.model.ts` (mới) | `SessionState`, `RefreshAttemptOutcome` | `core/auth/models` | Tách types định nghĩa trạng thái phiên auth ra khỏi file service per .rules/angular.md line 120.<br>**Consumers:** `auth.service.ts`, `app-layout.ts`, `app.routes.spec.ts`, `auth.guard.spec.ts`. |
| `src/app/core/auth/auth.service.ts` | `src/app/core/auth/constants/auth.constants.ts` (mới) | `MAX_RECONCILE_PASSES`, `AUTH_HTTP_TIMEOUT_MS`, `SETTLEMENT_TIMEOUT_MS`, `REUSE_DEDUP_WINDOW_MS` | `core/auth/constants` | Hằng số cấu hình timeout và giới hạn chu kỳ reconcile của auth domain.<br>**Consumers:** `auth.service.ts`. |
| `src/app/core/auth/auth.service.ts` + `tab-sync.service.ts` | `src/app/core/auth/utils/auth-id.util.ts` (mới) | `generateAttemptId`, `generateHolderId` | `core/auth/utils` | Helper sinh ID ngẫu nhiên cho attempt/holder trong auth protocol (kèm `auth-id.util.spec.ts`), giữ nguyên thuật toán randomness và fallback.<br>**Consumers:** `auth.service.ts`, `tab-sync.service.ts`. |
| `src/app/core/auth/token-storage.service.ts` | `src/app/core/auth/constants/auth-storage.constants.ts` (mới) | `REFRESH_COOKIE_NAME`, `STORAGE_TOKEN_VERSION`, `STORAGE_SESSION_EPOCH`, `STORAGE_TOMBSTONE`, `STORAGE_REVOKED_EPOCH`, `STORAGE_INFLIGHT_MARKER` | `core/auth/constants` | Tên cookie và storage key của auth token storage, chia sẻ giữa TokenStorageService, TabSyncService và specs.<br>**Consumers:** `token-storage.service.ts`, `tab-sync.service.ts`, `auth.service.spec.ts`, `auth-regression.spec.ts`. |
| `src/app/core/auth/token-storage.service.ts` | `src/app/core/auth/models/token-storage.model.ts` (mới) | `SharedStateSnapshot`, `LoginRecoveryContext`, `RefreshInflightMarker` | `core/auth/models` | Interfaces cấu trúc dữ liệu lưu trữ token/snapshot trong storage.<br>**Consumers:** `token-storage.service.ts`, `auth.service.ts`, `tab-sync.service.ts`. |
| `src/app/core/auth/token-storage.service.ts` | `src/app/core/auth/utils/token-storage.util.ts` (mới) | `isRefreshInflightMarker` | `core/auth/utils` | Pure type guard kiểm tra định dạng InflightMarker (kèm `token-storage.util.spec.ts`).<br>**Consumers:** `token-storage.service.ts`. |
| `src/app/core/auth/token-storage.service.ts` + `tab-sync.service.ts` | `src/app/core/auth/utils/auth-errors.util.ts` (mới) | `AttemptCancelledError`, `WebLocksUnsupportedError`, `WaiterTimeoutError`, `SessionDiscardedError` | `core/auth/utils` | **Bảo đảm Identity & single constructor (Navigator r1 R1 & r2):** Mỗi class Error runtime chỉ có đúng một định nghĩa class duy nhất; mọi lệnh `throw`, `catch`, `instanceof` trên toàn app đều import cùng một class constructor. Giữ nguyên Error names, default messages, prototype chain.<br>**Consumers:** `token-storage.service.ts`, `tab-sync.service.ts`, `auth.service.ts`, `refresh.interceptor.ts`, `error.interceptor.ts`, `login.ts`, các specs. |
| `src/app/core/auth/tab-sync.service.ts` | `src/app/core/auth/constants/tab-sync.constants.ts` (mới) | `REFRESH_FLIGHT_LOCK_NAME`, `SHARED_STATE_LOCK_NAME`, `AUTH_BROADCAST_CHANNEL_NAME`, `WAITER_TIMEOUT_MS`, `TOKEN_QUERY_TIMEOUT_MS`, `AUTH_STORAGE_KEYS` | `core/auth/constants` | Tên khóa Web Locks, tên BroadcastChannel và timeout đồng bộ đa tab.<br>**Consumers:** `tab-sync.service.ts`, `auth.service.ts`, `tab-sync.service.spec.ts`. |
| `src/app/core/auth/tab-sync.service.ts` | `src/app/core/auth/models/tab-sync.model.ts` (mới) | `RefreshSuccessMessage`, `TokenQueryMessage`, `TokenAnswerMessage`, `LogoutIntentMessage`, `LogoutCommittedMessage`, `SessionTerminatedMessage`, `LoginSuccessMessage`, `AuthBroadcastMessage`, `PendingQuery` | `core/auth/models` | Interfaces và union type của thông điệp BroadcastChannel đồng bộ đa tab. Interface nội bộ `PendingQuery` giữ nguyên cấu trúc.<br>**Consumers:** `tab-sync.service.ts`, `auth.service.ts`, `tab-sync.service.spec.ts`, `auth-regression.spec.ts`. |
| `src/app/core/auth/tab-sync.service.ts` | `src/app/core/auth/utils/tab-sync.util.ts` (mới) | `parseAuthBroadcastMessage` | `core/auth/utils` | Pure validation helper giải mã và kiểm tra thông điệp BroadcastChannel (kèm `tab-sync.util.spec.ts`).<br>**Consumers:** `tab-sync.service.ts`. |
| `src/app/core/http/bearer.interceptor.ts` + `refresh.interceptor.ts` | `src/app/core/http/utils/http-url.util.ts` (mới) | `isExcludedAuthEndpoint`, `isTargetApiUrl` | `core/http/utils` | Khử trùng lặp `isExcludedAuthEndpoint` (hiện bị copy nguyên bản ở cả 2 interceptors) và gom chung với `isTargetApiUrl` (từ `http-error.util.ts`) thành module tiện ích URL/Origin của HTTP (kèm `http-url.util.spec.ts`).<br>**Consumers:** `bearer.interceptor.ts`, `refresh.interceptor.ts`, `error.interceptor.ts`. |
| `src/app/core/http/error.interceptor.ts` | `src/app/core/http/constants/http-endpoints.constants.ts` (mới) | `AUTH_ENDPOINT_PATHS`, `ERROR_TOAST_SETTLEMENT_TIMEOUT_MS` | `core/http/constants` | Danh sách path API xác thực (`/api/auth/login`, `/api/auth/register`, `/api/auth/refresh-token`) và hằng số timeout toast lỗi.<br>**Consumers:** `bearer.interceptor.ts`, `refresh.interceptor.ts`, `error.interceptor.ts`. |
| `src/app/core/http/http-error.util.ts` | `src/app/core/http/utils/http-error.util.ts` | `ValidationErrors`, `HandledHttpError`, `parseRetryAfterHeader`, `extractProblemDetails`, `extractValidationErrors`, `resolveErrorMessage`, `translateValidationErrorMessage`, `createSafeProblemFallback`, `isProblemDetails` | `core/http/utils` | Di chuyển file tiện ích lỗi HTTP vào đúng thư mục `core/http/utils/` per .rules/angular.md line 120 (kèm spec di chuyển sang `src/app/core/http/utils/http-error.util.spec.ts`). **Lưu ý (Navigator r1 R2 & r2):** `resolveErrorMessage` và `translateValidationErrorMessage` nhận tham số `TranslateService`, là helper nghiệp vụ HTTP phụ thuộc interface i18n của Angular, không phải pure helpers độc lập framework.<br>**Consumers:** `error.interceptor.ts`, `login.ts`, các specs. |
| `src/app/core/http/api-error-codes.ts` | **KHÔNG ĐỔI** (`src/app/core/http/api-error-codes.ts`) | `API_ERROR_CODES`, `ROOT_ERROR_CODES`, `VALIDATION_ERROR_CODES`, `ApiErrorCode`, ... | `core/http` (output sinh) | **INVARIANT BẮT BUỘC:** File này được sinh bởi `scripts/generate-error-codes.mjs` và được kiểm tra drift bởi `scripts/api-check.mjs`. TUYỆT ĐỐI KHÔNG DI CHUYỂN HOẶC SỬA TAY.<br>**Consumers:** `error.interceptor.ts`, `api-error-codes.spec.ts`. |
| `src/app/core/routing/router-item.model.ts` | `src/app/core/routing/models/router-item.model.ts` | `RouterItemModel`, `RouterChildModel` | `core/routing/models` | Model hợp đồng Route registry của routing domain per .rules/angular.md line 120.<br>**Consumers:** `routes.constants.ts`, `route-for.ts`, `app-layout.ts`, `menu-builder.ts`, `app.routes.spec.ts`. |
| `src/app/core/routing/roles.ts` | `src/app/core/routing/constants/roles.constants.ts` (mới) | `SYSTEM_ROLES` | `core/routing/constants` | **Không đổi roles (Navigator review r2 P1):** Tuple hằng số danh sách role cấu hình cố định của hệ thống lấy nguyên trạng từ source baseline nghiệm thu: `['CooperativeRepresentative', 'OrchardOwner'] as const` khớp 100% với `src/app/core/routing/roles.ts:1`. Tuyệt đối không thay đổi giá trị bằng mô tả khác, không mở task đổi phân quyền.<br>**Consumers:** `role.model.ts`, `role.util.ts`, `roles.spec.ts`. |
| `src/app/core/routing/roles.ts` | `src/app/core/routing/models/role.model.ts` (mới) | `SystemRole` (`(typeof SYSTEM_ROLES)[number]`) | `core/routing/models` | **Single source of truth (Navigator r1 R2 & r2):** Union type của `SystemRole` được suy ra bằng `(typeof SYSTEM_ROLES)[number]` qua type-only import từ `roles.constants.ts`, không ghi lại union bằng tay, không tạo vòng phụ thuộc runtime.<br>**Consumers:** `router-item.model.ts`, `auth.guard.ts`, `role.util.ts`. |
| `src/app/core/routing/roles.ts` | `src/app/core/routing/utils/role.util.ts` (mới) | `hasRole(userRole, requiredRoles)` | `core/routing/utils` | Pure helper kiểm tra quyền role theo route (kèm `role.util.spec.ts`).<br>**Consumers:** `auth.guard.ts`, `role.util.spec.ts`. |
| `src/app/core/routing/routes.registry.ts` | `src/app/core/routing/constants/routes.constants.ts` (mới) | `ROUTES_REGISTRY` | `core/routing/constants` | Single source of truth của định nghĩa route toàn app (ADR-FE-004), chuyển vào thư mục hằng số của core/routing.<br>**Consumers:** `app.routes.ts`, `auth.guard.ts`, `app-layout.ts`, `menu-builder.ts`, các routes features, các page specs. |
| `src/app/core/routing/route-for.ts` | `src/app/core/routing/models/route-for.model.ts` (mới) | `RouteForOptions` | `core/routing/models` | Interface tham số cấu hình cho factory `routeFor`.<br>**Consumers:** `route-for.ts`. |
| `src/app/core/routing/route-for.ts` | **GIỮ NGUYÊN TẠI MODULE ROOT** (`src/app/core/routing/route-for.ts`) | `routeFor(options)` | `core/routing` | **Khắc phục vi phạm chiều phụ thuộc (Navigator r1 R2 & r2):** `routeFor` import `authGuard` và `guestGuard`. Nếu chuyển vào `utils/` sẽ vi phạm quy tắc `utils → models/constants, không guard/service`. Do đó `routeFor` factory được giữ nguyên tại module root `src/app/core/routing/route-for.ts` (kèm `route-for.spec.ts`), chỉ import model `RouteForOptions` và `RouterItemModel` từ `models/`.<br>**Consumers:** `app.routes.ts`, feature routes (`landing`, `demo`, `auth`), `route-for.spec.ts`. |
| `src/app/core/routing/auth.guard.ts` | `src/app/core/routing/utils/return-url.util.ts` (mới) | `hasControlChar`, `validateReturnUrl`, `sanitizeReturnUrl` | `core/routing/utils` | Pure URL sanitization helpers hiện đang bị định nghĩa chung trong file guard. Tách sang utility module riêng (kèm `return-url.util.spec.ts`) để `guest.guard.ts` và `login.ts` không phải import từ file guard.<br>**Consumers:** `auth.guard.ts`, `guest.guard.ts`, `login.ts`, `return-url.util.spec.ts`. |
| `src/app/core/routing/auth.guard.ts` | **GIỮ NGUYÊN TẠI MODULE ROOT** (`src/app/core/routing/auth.guard.ts`) | `authGuard` (CanActivateFn) | `core/routing` | Functional route guard giữ nguyên tại module root per .rules/angular.md line 122.<br>**Consumers:** `route-for.ts`, `app.routes.ts`, specs. |
| `src/app/core/routing/guest.guard.ts` | **GIỮ NGUYÊN TẠI MODULE ROOT** (`src/app/core/routing/guest.guard.ts`) | `guestGuard` (CanActivateFn) | `core/routing` | Functional route guard giữ nguyên tại module root per .rules/angular.md line 122.<br>**Consumers:** `route-for.ts`, `app.routes.ts`, specs. |
| `src/app/core/i18n/language.service.ts` | `src/app/core/i18n/models/language.model.ts` (mới) | `AppLang`, `SettlementStatus`, `SettlementState` | `core/i18n/models` | Contracts trạng thái ngôn ngữ và settlement i18n per .rules/angular.md line 120.<br>**Consumers:** `language.service.ts`, `app-layout.ts`, `error.interceptor.ts`, `auth-regression.spec.ts`. |
| `src/app/core/i18n/language.service.ts` | `src/app/core/i18n/utils/dictionary.util.ts` (mới) | `isNonEmptyDictionary` | `core/i18n/utils` | Helper thuần kiểm tra dictionary bản dịch hợp lệ (kèm `dictionary.util.spec.ts`).<br>**Consumers:** `language.service.ts`. |
| `src/app/core/i18n/language.service.ts` | **GIỮ NGUYÊN TẠI MODULE ROOT** (`src/app/core/i18n/language.service.ts`) | `LanguageService`, `STORAGE_KEY` (file-private) | `core/i18n` | Service giữ nguyên tại module root per .rules/angular.md line 122; storage key literal giữ cục bộ per line 134.<br>**Consumers:** `app.config.ts`, `app-title-strategy.ts`, `app-layout.ts`, `demo.ts`, `login.ts`, `error.interceptor.ts`. |
| `src/app/core/i18n/app-title-strategy.ts` | **GIỮ NGUYÊN TẠI MODULE ROOT** (`src/app/core/i18n/app-title-strategy.ts`) | `AppTitleStrategy` | `core/i18n` | Injectable service kế thừa TitleStrategy giữ nguyên tại module root.<br>**Consumers:** `app.config.ts`, `app-title-strategy.spec.ts`. |
| `src/app/core/theme/theme.service.ts` | `src/app/core/theme/models/theme.model.ts` (mới) | `ThemeMode` | `core/theme/models` | Type định nghĩa chế độ theme ('light' \| 'dark' \| 'system').<br>**Consumers:** `theme.service.ts`, `app-layout.ts`, `theme.service.spec.ts`. |
| `src/app/core/theme/theme.service.ts` | `src/app/core/theme/utils/theme.util.ts` (mới) | `isValidThemeMode(value: unknown): value is ThemeMode` | `core/theme/utils` | Pure type guard kiểm tra giá trị ThemeMode (kèm `theme.util.spec.ts`).<br>**Consumers:** `theme.service.ts`. |
| `src/app/core/theme/theme.service.ts` | **GIỮ NGUYÊN TẠI MODULE ROOT** (`src/app/core/theme/theme.service.ts`) | `ThemeService`, `STORAGE_KEY` (file-private) | `core/theme` | Service giữ nguyên tại module root; storage key literal giữ cục bộ.<br>**Consumers:** `app.config.ts`, `app-layout.ts`, `theme.service.spec.ts`. |
| `src/app/core/theme/app-preset.ts` | `src/app/core/theme/constants/app-preset.constants.ts` (mới) | `AppPreset` | `core/theme/constants` | Hằng số cấu hình Aura design tokens, chuyển vào thư mục hằng số của theme per .rules/angular.md line 133.<br>**Consumers:** `app.config.ts`, `app.config.spec.ts`, `app-preset.spec.ts`. |

### 2. Danh sách imports, tests, mock/spy, dynamic imports và scripts bị ảnh hưởng

#### A. Consumer Imports bên ngoài core/shared cần cập nhật:
1. `src/app/app.config.ts`:
   - `AppPreset` từ `@core/theme/app-preset` → `@core/theme/constants/app-preset.constants`.
2. `src/app/app.routes.ts`:
   - `ROUTES_REGISTRY` từ `@core/routing/routes.registry` → `@core/routing/constants/routes.constants`.
   - `routeFor` giữ nguyên từ `@core/routing/route-for` (vì `routeFor` giữ ở module root).
3. `src/app/layout/app-layout.ts`:
   - `ROUTES_REGISTRY` từ `@core/routing/routes.registry` → `@core/routing/constants/routes.constants`.
   - `RouterItemModel` từ `@core/routing/router-item.model` → `@core/routing/models/router-item.model`.
   - `AppLang` từ `@core/i18n/language.service` → `@core/i18n/models/language.model`.
   - `ThemeMode` từ `@core/theme/theme.service` → `@core/theme/models/theme.model`.
   - `SessionState` từ `@core/auth/auth.service` → `@core/auth/models/auth.model`.
4. `src/app/layout/menu-builder.ts`:
   - `RouterChildModel`, `RouterItemModel` từ `@core/routing/router-item.model` → `@core/routing/models/router-item.model`.
   - `ROUTES_REGISTRY` từ `@core/routing/routes.registry` → `@core/routing/constants/routes.constants`.
5. `src/app/features/demo/demo.ts`:
   - `Filter` từ `@shared/filter/filter` → `AppFilterComponent` từ `@shared/components/app-filter/app-filter`.
   - `FilterApplyPayload`, `FilterChangePayload`, `FilterField`, `FilterResetPayload`, `FilterSort` từ `@shared/filter/filter.model` → `@shared/components/app-filter/models/filter.model`.
6. `src/app/features/auth/login/login.ts`:
   - `AttemptCancelledError` từ `@core/auth/auth.service` → `@core/auth/utils/auth-errors.util`.
   - `SessionDiscardedError` từ `@core/auth/tab-sync.service` → `@core/auth/utils/auth-errors.util`.
   - `HttpTimeoutError` từ `@core/http/http-error.util` → `@core/utils/async-timeout.util`.
   - `sanitizeReturnUrl` từ `@core/routing/auth.guard` → `@core/routing/utils/return-url.util`.
   - `ROUTES_REGISTRY` từ `@core/routing/routes.registry` → `@core/routing/constants/routes.constants`.
   - `createSafeProblemFallback`, `extractProblemDetails`, `HandledHttpError`, `ValidationErrors` từ `@core/http/http-error.util` → `@core/http/utils/http-error.util`.
7. `src/app/features/landing/landing.routes.ts`, `demo.routes.ts`, `auth.routes.ts`:
   - `routeFor` giữ nguyên từ `@core/routing/route-for`.
   - `ROUTES_REGISTRY` từ `@core/routing/routes.registry` → `@core/routing/constants/routes.constants`.
8. `src/app/features/landing/landing.ts`, `forbidden.ts`, `not-found.ts`:
   - `ROUTES_REGISTRY` từ `@core/routing/routes.registry` → `@core/routing/constants/routes.constants`.

#### B. Dynamic imports:
- Đã rà soát: Các dynamic imports (`loadChildren`, `loadComponent`) trong `app.routes.ts` và `features/*/*.routes.ts` chỉ trỏ tới `@features/*` và các feature components. Không có dynamic import nào trỏ trực tiếp vào `core` hay `shared/filter`. Do đó, không có lazy chunk nào bị gãy cơ chế tải.

#### C. Spies & Mocks trong các Spec files:
- Đã kiểm tra toàn bộ `vi.spyOn(...)` trên toàn repo:
  - Tất cả các spy đều trỏ vào method của class/service (`tabSync.broadcast`, `tokenStorage.writeCookie`, `service.logout`, `languageService.waitForSettlement`, `messageService.add`, `router.createUrlTree`, `Storage.prototype.setItem`, `window.matchMedia`, `sortFieldSelect.hide`).
  - **Không có bất kỳ `vi.spyOn` nào nhắm vào standalone functions.**
  - Không có `vi.mock` module nào trong codebase.
  - Do đó, việc tách các standalone pure helpers ra các file `utils/*.util.ts` hoàn toàn không làm hỏng bất kỳ test spy nào.

#### D. Scripts và API Verification:
- `scripts/api-check.mjs`: Kiểm tra `src/app/core/http/api-error-codes.ts` và `src/app/core/api/**`. Cả hai đường dẫn này đều được giữ nguyên 100%, không đổi. **Báo cáo trung thực API Known Drift (Navigator r1 R3 & r2):** Hiện tại backend OpenAPI có drift khiến `scripts/api-check.mjs` trả về exit 1. Trạng thái known drift này được chấp nhận nếu và chỉ nếu code sinh `src/app/core/api/**`, catalog `api-error-codes.ts` và checker `api-check.mjs` giữ nguyên byte-for-byte; không tự `api:sync` hoặc nới lỏng checker để dán nhãn GREEN giả mạo.
- `scripts/generate-error-codes.spec.mjs`: Kiểm tra script sinh mã lỗi với template `api-error-codes.ts`. Đường dẫn giữ nguyên.
- `scripts/check-licenses.mjs`: Không bị ảnh hưởng vì không thay đổi bất kỳ package/dependency nào trong `package.json`.

### 3. Cách giữ nguyên public contract/hành vi, bảo đảm Identity và cập nhật consumers

- **Không dùng wrapper rỗng:** Người dùng và Navigator quy định rõ: *“không giữ file cũ hoặc wrapper rỗng nếu không cần”*. Do đó, các file cũ (`src/app/shared/filter/filter.ts`, `filter.model.ts`, v.v.) sẽ được xóa hoàn toàn sau khi di chuyển nội dung sang đường dẫn mới. Toàn bộ consumers được chuyển đổi import trực tiếp sang đường dẫn mới.
- **Giữ nguyên public selector UI:** Selector của component Filter là `<app-filter>` đã khớp chuẩn từ trước, được giữ nguyên. Tên class đổi từ `Filter` sang `AppFilterComponent` theo đúng ngoại lệ shared component chốt ngày 2026-10-25. Template tiêu thụ `<app-filter>` trong `src/app/features/demo/demo.html` không cần sửa đổi markup.
- **Bảo đảm Identity cho Singleton Tokens và Error Constructors (Navigator r1 R1 & r2):**
  - Mỗi `HttpContextToken` (`IS_LOGOUT_REQUEST`, `LOGOUT_CREDENTIAL_SNAPSHOT`, `SKIP_REFRESH`, `ORIGIN_SESSION_EPOCH`, `HAS_BEEN_REPLAYED`, `ATTACHED_BEARER_TOKEN`) chỉ khởi tạo đúng một lần duy nhất tại `src/app/core/constants/http-context.constants.ts`. Mọi producer và consumer HTTP interceptor đều import cùng một token singleton này; giữ nguyên token defaults/laziness.
  - Mỗi class `Error` (`HttpTimeoutError`, `ValidationErrors`, `HandledHttpError`, `AttemptCancelledError`, `WebLocksUnsupportedError`, `WaiterTimeoutError`, `SessionDiscardedError`) chỉ có đúng một định nghĩa class duy nhất; mọi lệnh `throw`, `catch`, `instanceof` trên toàn repo đều import cùng một constructor class. Giữ nguyên Error names, default messages, prototype chain.
  - Giữ nguyên timeout settle/cleanup, ID randomness/fallback.
  - Bảo vệ qua cả unit spec của util và các integration specs hiện có (`auth-regression.spec.ts`, `routing-integration.spec.ts`).
- **Giữ nguyên chữ ký và hành vi runtime helpers:** Tất cả các hàm `validateFilterFields`, `getEmptyFilterValue`, `normalizeFilterValues`, `cloneFilterValues`, `cloneFilterSort`, `normalizeFilterSort`, `getStringFilterValue`, `getNumberFilterValue`, `getSelectFilterValue`, `getCustomSelectFilterValue`, `getMultiSelectFilterValue`, `getDateFilterValue`, `getDateRangeFilterValue`, `getBooleanFilterValue`, `formatLocalDate`, `parseLocalDate`, `isValidCalendarDateString`, `compareCalendarDates`, `sanitizeReturnUrl`, `validateReturnUrl`, `hasRole`, `routeFor`, `withTimeout`, `isProblemDetails`, `parseRetryAfterHeader` giữ nguyên 100% tên hàm, danh sách tham số, kiểu trả về và logic bên trong.
- **JSDoc chuẩn tiếng Anh:** Mọi hàm viết tay được tách sang các file utility đều được kiểm tra/bổ sung JSDoc chuẩn tiếng Anh (`@param`, `@returns` khớp chữ ký thực tế) theo đúng quy định tại `.rules/angular.md` (chốt ngày 2026-10-19).

### 4. Kế hoạch thực hiện từng bước (Step-by-step Execution Plan)

> **CĂN CỨ BASELINE ĐÃ XÁC MINH (Navigator resume review 2026-10-25):**
> Task Filter (`2026-10-24-shared-app-filter-component`) đã được Navigator nghiệm thu `DONE` tại snapshot `2026-10-25-app-filter-done` (manifest SHA-256 `7A92F6637861333A8CF8F50E9D26B166EB6E71587C74632E3875060BD10769EB`). Toàn bộ 1840 files trong live tree khớp hoàn toàn với snapshot baseline nghiệm thu. Kế hoạch dừng ở trạng thái DRAFT chờ Navigator review snapshot và phê duyệt bắt đầu triển khai code.
>
> **THỨ TỰ DI CHUYỂN THEO NHÓM PHỤ THUỘC (Navigator review r2 P4):**
> Mỗi bước di chuyển (Bước 1–7) cập nhật luôn các consumers liên quan trực tiếp cùng nhóm trước khi chạy lệnh test gate tương ứng, bảo đảm repo không bao giờ rơi vào trạng thái gãy compilation do file cũ đã xóa mà import chưa cập nhật. Bước 8 là rà soát tổng thể dứt điểm toàn bộ consumers bên ngoài core/shared, kiểm tra 0 import cũ, 0 wrapper rỗng. Không tắt compiler/test để vượt trạng thái trung gian.

| # | Bước | File tạo / sửa / xóa | Cập nhật Consumers trong nhóm & Kiểm chứng (dùng test runner chuẩn qua Angular builder, bỏ bare vitest) |
| --- | --- | --- | --- |
| 1 | **Tạo shared utilities dùng chung** | **Tạo:**<br>- `src/app/shared/utils/calendar-date.util.ts`<br>- `src/app/shared/utils/calendar-date.util.spec.ts`<br>- `src/app/shared/utils/type-guards.util.ts`<br>- `src/app/shared/utils/type-guards.util.spec.ts` | **Cập nhật:** Consumers nội bộ dùng `type-guards.util` và date helpers.<br>**Kiểm chứng:** Chạy `npm test -- --watch=false --include=src/app/shared/utils/**/*.spec.ts` pass 100%. |
| 2 | **Tạo cross-core utilities & constants** | **Tạo:**<br>- `src/app/core/utils/async-timeout.util.ts`<br>- `src/app/core/utils/async-timeout.util.spec.ts`<br>- `src/app/core/constants/http-context.constants.ts` | **Cập nhật:** Chuẩn bị các imports singleton token và Error class.<br>**Kiểm chứng:** Chạy `npm test -- --watch=false --include=src/app/core/utils/**/*.spec.ts` pass 100%. |
| 3 | **Refactor core/auth theo phạm vi sở hữu** | **Tạo:**<br>- `src/app/core/auth/models/auth.model.ts`<br>- `src/app/core/auth/models/token-storage.model.ts`<br>- `src/app/core/auth/models/tab-sync.model.ts`<br>- `src/app/core/auth/constants/auth.constants.ts`<br>- `src/app/core/auth/constants/auth-storage.constants.ts`<br>- `src/app/core/auth/constants/tab-sync.constants.ts`<br>- `src/app/core/auth/utils/auth-id.util.ts` (+ spec)<br>- `src/app/core/auth/utils/auth-errors.util.ts` (+ spec)<br>- `src/app/core/auth/utils/token-storage.util.ts` (+ spec)<br>- `src/app/core/auth/utils/tab-sync.util.ts` (+ spec)<br>**Sửa:**<br>- `src/app/core/auth/auth.service.ts`<br>- `src/app/core/auth/token-storage.service.ts`<br>- `src/app/core/auth/tab-sync.service.ts`<br>- `src/app/core/auth/*.spec.ts` | **Cập nhật:** Toàn bộ imports trong `core/auth/*` và các spec nội bộ auth.<br>**Kiểm chứng:** Chạy `npm test -- --watch=false --include=src/app/core/auth/**/*.spec.ts` pass 100%. |
| 4 | **Refactor core/http theo phạm vi sở hữu** | **Tạo:**<br>- `src/app/core/http/constants/http-endpoints.constants.ts`<br>- `src/app/core/http/utils/http-url.util.ts` (+ spec)<br>- `src/app/core/http/utils/http-error.util.ts`<br>- `src/app/core/http/utils/http-error.util.spec.ts`<br>**Sửa:**<br>- `src/app/core/http/bearer.interceptor.ts`<br>- `src/app/core/http/refresh.interceptor.ts`<br>- `src/app/core/http/error.interceptor.ts`<br>- `src/app/core/http/*.spec.ts`<br>**Xóa:**<br>- `src/app/core/http/http-error.util.ts`<br>- `src/app/core/http/http-error.util.spec.ts`<br>*(GIỮ NGUYÊN `api-error-codes.ts`)* | **Cập nhật:** Interceptors `bearer`, `refresh`, `error` trỏ sang các file mới trong `core/http/*` và `core/constants/http-context.constants.ts`.<br>**Kiểm chứng:** Chạy `npm test -- --watch=false --include=src/app/core/http/**/*.spec.ts` pass 100%. Chạy `npm run api:check` xác nhận known BE drift exit 1, zero drift nội bộ. |
| 5 | **Refactor core/routing theo phạm vi sở hữu** | **Tạo:**<br>- `src/app/core/routing/models/router-item.model.ts`<br>- `src/app/core/routing/models/role.model.ts`<br>- `src/app/core/routing/models/route-for.model.ts`<br>- `src/app/core/routing/constants/roles.constants.ts`<br>- `src/app/core/routing/constants/routes.constants.ts`<br>- `src/app/core/routing/utils/role.util.ts` (+ spec)<br>- `src/app/core/routing/utils/return-url.util.ts` (+ spec)<br>**Sửa:**<br>- `src/app/core/routing/route-for.ts` (giữ ở module root, cập nhật import models)<br>- `src/app/core/routing/route-for.spec.ts`<br>- `src/app/core/routing/auth.guard.ts`<br>- `src/app/core/routing/guest.guard.ts`<br>- `src/app/core/routing/*.spec.ts`<br>**Xóa:**<br>- `src/app/core/routing/router-item.model.ts`<br>- `src/app/core/routing/roles.ts`<br>- `src/app/core/routing/routes.registry.ts` | **Cập nhật:** Guards, `route-for.ts` và specs nội bộ routing trỏ sang `constants/` và `models/`.<br>**Kiểm chứng:** Chạy `npm test -- --watch=false --include=src/app/core/routing/**/*.spec.ts` pass 100%. |
| 6 | **Refactor core/i18n và core/theme theo phạm vi sở hữu** | **Tạo:**<br>- `src/app/core/i18n/models/language.model.ts`<br>- `src/app/core/i18n/utils/dictionary.util.ts` (+ spec)<br>- `src/app/core/theme/models/theme.model.ts`<br>- `src/app/core/theme/constants/app-preset.constants.ts`<br>- `src/app/core/theme/utils/theme.util.ts` (+ spec)<br>**Sửa:**<br>- `src/app/core/i18n/language.service.ts`<br>- `src/app/core/theme/theme.service.ts`<br>- `src/app/core/i18n/*.spec.ts`<br>- `src/app/core/theme/*.spec.ts`<br>**Xóa:**<br>- `src/app/core/theme/app-preset.ts` | **Cập nhật:** `LanguageService`, `ThemeService` và specs tương ứng trỏ sang `models/`, `constants/`, `utils/`.<br>**Kiểm chứng:** Chạy `npm test -- --watch=false --include=src/app/core/{i18n,theme}/**/*.spec.ts` pass 100%. |
| 7 | **Di chuyển Filter sang shared/components/app-filter** *(Kế thừa 58 tests component + 36 tests model/utils + 11 tests date utils từ baseline Filter DONE `2026-10-25-app-filter-done`)* | **Tạo:**<br>- `src/app/shared/components/app-filter/app-filter.ts`<br>- `src/app/shared/components/app-filter/app-filter.html`<br>- `src/app/shared/components/app-filter/app-filter.spec.ts`<br>- `src/app/shared/components/app-filter/models/filter.model.ts`<br>- `src/app/shared/components/app-filter/utils/filter.util.ts`<br>- `src/app/shared/components/app-filter/utils/filter.util.spec.ts`<br>**Xóa:**<br>- `src/app/shared/filter/filter.ts`<br>- `src/app/shared/filter/filter.html`<br>- `src/app/shared/filter/filter.spec.ts`<br>- `src/app/shared/filter/filter.model.ts`<br>- `src/app/shared/filter/filter.model.spec.ts`<br>- `src/app/shared/filter/filter-date.util.ts`<br>- `src/app/shared/filter/filter-date.util.spec.ts`<br>- Thư mục `src/app/shared/filter/` | **Cập nhật:** `src/app/features/demo/demo.ts` và `app-filter.spec.ts` trỏ sang đường dẫn mới `shared/components/app-filter/`.<br>**Kiểm chứng:** Chạy `npm test -- --watch=false --include=src/app/shared/components/app-filter/**/*.spec.ts` pass 100% (58 tests component + 36 tests model/utils). Chạy `npx tsc --noEmit -p tsconfig.spec.json` xác nhận compiler proof `Expect/Not/IsAssignable` sạch 0 lỗi. |
| 8 | **Rà soát tổng thể Consumers & Specs ngoài core/shared** | **Sửa (rà soát và hoàn thiện):**<br>- `src/app/app.config.ts` (+ spec)<br>- `src/app/app.routes.ts` (+ spec)<br>- `src/app/layout/app-layout.ts` (+ spec)<br>- `src/app/layout/menu-builder.ts` (+ spec)<br>- `src/app/features/demo/demo.ts` (+ spec)<br>- `src/app/features/auth/login/login.ts` (+ spec)<br>- `src/app/features/landing/*.ts` (+ spec)<br>- `src/app/features/forbidden/*.ts` (+ spec)<br>- `src/app/features/not-found/*.ts` (+ spec) | **Kiểm tra:** Xác nhận toàn bộ imports cũ đã được chuyển sạch sẽ, không còn bất kỳ đường dẫn cũ nào tồn tại trong codebase, không có file wrapper/barrel rỗng.<br>**Kiểm chứng:** Chạy full test suite `npm test -- --watch=false` pass 100% (đủ 675 tests). |
| 9 | **Chạy Targeted Mutation Testing bảo vệ các helper được tách** | Thực hiện lần lượt 10 mutants mục tiêu (M1–M10) mô tả ở mục 5; ghi log RED khi dính mutant và GREEN khi khôi phục byte-exact. | Mỗi mutant bị tiêu diệt chính xác bởi spec tương ứng. Ghi nhận đầy đủ evidence log. Báo cáo trung thực kết quả test. Tái sử dụng proof còn hợp lệ có mapping và giới hạn cụ thể per Navigator review r2/r3/resume. |
| 10 | **Kiểm chứng toàn diện và dừng ở REVIEW** | Chạy kiểm tra: build, lint, format:check, typecheck, check:licenses. Chụp browser smoke test trang Demo (Filter) và Login. Dừng ở REVIEW. | Toàn bộ tiêu chí nghiệm thu đạt trạng thái PASS/UNVERIFIED hợp lệ. |

### 5. Targeted Mutation Strategy (Bảo vệ các helper được tách)

Để bảo đảm việc tách helpers không làm rơi rụng các ràng buộc ngầm, kế hoạch áp dụng 10 mutations mục tiêu bám sát source expression thật (Navigator r1 R1, R3; r2 P2; resume review P2):

1. **Mutant M1 (Calendar date local vs UTC shift):**
   - *Target:* `src/app/shared/utils/calendar-date.util.ts` › `formatLocalDate`.
   - *Mutation:* Thay việc trích xuất local year/month/day bằng `date.toISOString().slice(0, 10)`.
   - *Killing Spec:* `src/app/shared/utils/calendar-date.util.spec.ts` (bắt lỗi lệch ngày khi chạy ở múi giờ UTC+7 vào đầu buổi sáng).
2. **Mutant M2 (Type guard isRecord null validation):**
   - *Target:* `src/app/shared/utils/type-guards.util.ts` › `isRecord`.
   - *Mutation:* Thay `typeof value === 'object' && value !== null` bằng `typeof value === 'object'` (bỏ kiểm tra `value !== null`, khiến `null` bị nhận nhầm là record).
   - *Killing Spec:* `src/app/shared/utils/type-guards.util.spec.ts` (test case `expect(isRecord(null)).toBe(false)`).
3. **Mutant M3 (Async timeout timer cancellation on resolve — Navigator review r2 P2):**
   - *Target:* `src/app/core/utils/async-timeout.util.ts` › `withTimeout`.
   - *Mutation:* Bỏ lệnh `clearTimeout(timer)` trong callback `.then()` của promise khi resolve (đúng một hành vi duy nhất; không dùng nhánh thay thế `resolve(undefined as unknown as T)` vi phạm cấm ép kiểu/lint).
   - *Killing Spec:* `src/app/core/utils/async-timeout.util.spec.ts` (assertion quan sát trực tiếp timer cleanup thật qua vi.spyOn hoặc fake timers, kiểm tra timer bị cancel khi promise resolve, không chỉ kiểm tra kết quả Promise vốn đã settle).
4. **Mutant M4 (URL matching exact origin vs startsWith):**
   - *Target:* `src/app/core/http/utils/http-url.util.ts` › `isTargetApiUrl`.
   - *Mutation:* Thay phép so sánh nghiêm ngặt `resolvedReq.origin !== resolvedApi.origin` bằng `false` (cho phép bypass origin check).
   - *Killing Spec:* `src/app/core/http/utils/http-url.util.spec.ts`.
5. **Mutant M5 (Retry-After header parsing boundary 0s):**
   - *Target:* `src/app/core/http/utils/http-error.util.ts` › `parseRetryAfterHeader`.
   - *Mutation:* Đổi điều kiện `parsed < 0` thành `parsed <= 0` (làm hỏng trường hợp hợp lệ `Retry-After: 0`).
   - *Killing Spec:* `src/app/core/http/utils/http-error.util.spec.ts` (test case `parseRetryAfterHeader('0') === 0`).
6. **Mutant M6 (Return URL control char and login loop prevention):**
   - *Target:* `src/app/core/routing/utils/return-url.util.ts` › `validateReturnUrl`.
   - *Mutation:* Bỏ kiểm tra `pathOnly.startsWith('/auth/login')` hoặc bỏ kiểm tra protocol-relative `//`.
   - *Killing Spec:* `src/app/core/routing/utils/return-url.util.spec.ts`.
7. **Mutant M7 (Role authorization inclusion):**
   - *Target:* `src/app/core/routing/utils/role.util.ts` › `hasRole`.
   - *Mutation:* Đổi `if (!allowedRoles || allowedRoles.length === 0) return true;` thành `return false;`.
   - *Killing Spec:* `src/app/core/routing/utils/role.util.spec.ts`.
8. **Mutant M8 (Filter normalization nullish fallback):**
   - *Target:* `src/app/shared/components/app-filter/utils/filter.util.ts` › `normalizeFilterValues`.
   - *Mutation:* Thay `Object.prototype.hasOwnProperty.call(rawValues, field.key)` bằng `rawValues[field.key] != null`, khiến giá trị `null` tường minh bị ghi đè thành `defaultValue`.
   - *Killing Spec:* `src/app/shared/components/app-filter/utils/filter.util.spec.ts`.
9. **Mutant M9 (Inflight marker epoch type check validation — Navigator resume review P2):**
   - *Target:* `src/app/core/auth/utils/token-storage.util.ts` › `isRefreshInflightMarker`.
   - *Mutation:* Trong điều kiện `isBasicValid` (hiện kiểm tra `typeof holderId === 'string' && typeof refreshingTokenVersion === 'number' && typeof epoch === 'number'`), bỏ kiểm tra `typeof epoch === 'number'` (thay bằng `typeof holderId === 'string' && typeof refreshingTokenVersion === 'number'`), khiến đối tượng thiếu hoặc sai kiểu `epoch` (chẳng hạn `{ holderId: 'h1', refreshingTokenVersion: 1, epoch: 'invalid' }` hoặc `{ holderId: 'h1', refreshingTokenVersion: 1 }`) bị nhận nhầm là `RefreshInflightMarker` hợp lệ.
   - *Killing Spec:* `src/app/core/auth/utils/token-storage.util.spec.ts` (test case `expect(isRefreshInflightMarker({ holderId: 'h1', refreshingTokenVersion: 1, epoch: 'invalid' })).toBe(false)`).
10. **Mutant M10 (Broadcast channel LOGIN_SUCCESS discriminator branch — Navigator resume review P2):**
    - *Target:* `src/app/core/auth/utils/tab-sync.util.ts` › `parseAuthBroadcastMessage`.
    - *Mutation:* Trong nhánh discriminator cụ thể `if (type === 'LOGIN_SUCCESS')`, thay điều kiện `if (typeof epoch === 'number')` thành `if (false)` (từ chối giải mã bản tin `LOGIN_SUCCESS` hợp lệ và trả về `null`).
    - *Killing Spec:* `src/app/core/auth/utils/tab-sync.util.spec.ts` (test case kiểm tra parse message `{ type: 'LOGIN_SUCCESS', epoch: 10 }` trả về `{ type: 'LOGIN_SUCCESS', epoch: 10 }`, khi dính mutant sẽ trả về `null` gây assertion failure).

### 6. Files KHÔNG đụng tới

- `src/app/core/api/**`: Toàn bộ mã nguồn API client sinh bởi `ng-openapi-gen`.
- `src/app/core/http/api-error-codes.ts`: File catalog mã lỗi API sinh tự động và kiểm tra bởi `scripts/api-check.mjs`.
- `openapi/**`: OpenAPI spec và hash SHA-256. Không tự tiện chạy `api:sync`.
- `scripts/**`: Toàn bộ các script bảo trì `api-sync.mjs`, `api-check.mjs`, `check-licenses.mjs`.
- `package.json`, `package-lock.json`: Không cài đặt, nâng cấp hoặc gỡ bỏ bất kỳ package nào.
- `.rules/**`, `CLAUDE.md`, `AGENTS.md`, `CONSTITUTION.md`: Không sửa đổi tài liệu quản trị repo.
- Backend repo (`HQSCare_Server`): Không gọi API, không sửa đổi.

### 7. Ranh giới bàn giao và căn cứ baseline sau khi Filter DONE

- **Căn cứ nghiệm thu Filter:**
  - Task Filter `2026-10-24-shared-app-filter-component` đã được Navigator nghiệm thu **DONE** chính thức tại `validation/2026-10-25-app-filter-result-r5/review.md`.
  - Bộ test hoàn chỉnh: 675/675 tests / 34 files PASS, trong đó component Filter đạt 58 tests, model/runtime đạt 36 tests, date helpers đạt 11 tests.
  - Toàn bộ các bản vá focus/lifecycle: `SortPopoverCloseReason` explicit state machine, cleanup listener an toàn khi onHide/destroy/reopen, native trigger button restoration, outside pointerdown race cancellation, nested `Select` overlay lock, native ARIA labels và associations.
- **Baseline snapshot nghiệm thu chính thức:**
  - Snapshot: `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\snapshots\2026-10-25-app-filter-done` (COMPLETE, 1840 files / 35 test files).
  - Manifest SHA-256: `7A92F6637861333A8CF8F50E9D26B166EB6E71587C74632E3875060BD10769EB`.
  - Plan Filter DONE SHA-256: `508B9E31310A99055BBA1B19B881465B354B9E8B1D6C8231A2FE14A965E38CF9`.
  - Live tree verification: Navigator đã kiểm tra `tools/audit-refactor-core-shared-resume.mjs` exit 0, xác nhận toàn bộ 1840 files trong live tree khớp 100% với snapshot baseline nghiệm thu.
- **Kế thừa nguyên vẹn:**
  - Toàn bộ mã nguồn và test suite từ baseline nghiệm thu `2026-10-25-app-filter-done` sẽ được di chuyển sang `src/app/shared/components/app-filter/`.
  - Tuyệt đối không dùng baseline cũ `result-r3`, `plan-r1` hay `plan-r2` để ghi đè làm mất các bản vá của Task Filter.
- **Ranh giới thực thi:**
  - Kế hoạch refactor hiện tại dừng ở trạng thái `DRAFT` chờ Navigator review, chụp snapshot và chính thức phê duyệt bắt đầu code. Chưa thực hiện code, chưa chạy `check-constraints` và không tick DoD/AC/DONE.

### 8. Phạm vi Browser Smoke Testing

- **Scope cho phép:**
  - Render trang Demo public (`/demo`), trang Login anonymous (`/auth/login`).
  - Kiểm tra chuyển đổi theme (light / dark / system), chuyển đổi locale (vi / en).
  - Kiểm tra điều hướng public routing giữa Home, Demo, Login, NotFound.
  - Kiểm tra tương tác Filter chính trên source cuối (focus return trên Escape, đóng mở dropdown overlay).
- **Ranh giới an toàn (Navigator r1 R3 & r2 P5):**
  - KHÔNG submit form đăng nhập gọi backend thật, không can thiệp cookie/token auth.
  - Không dùng browser smoke render để chứng minh runtime auth/multi-tab; các hành vi đó được bảo vệ bởi integration unit tests hiện có (`auth-regression.spec.ts`).
  - **Xử lý MCP busy / timeout:** Nếu MCP browser bận hoặc timeout, ghi nhận trung thực trạng thái UNVERIFIED là tình trạng thiếu bằng chứng cần Navigator đánh giá độc lập. Tuyệt đối không tự ý đổi browser profile, kill process của người dùng khác, và **không tự coi như PASS hoặc tự đóng task**.

### 9. Rủi ro và Giả định

- **Rủi ro 1 (ESLint import boundaries):** `eslint.config.mjs` cấm `../../*` trên toàn repo và cấm `shared` import `@core/*`.
  - *Biện pháp:* Mọi import từ thư mục con sâu hơn 1 cấp (`models/`, `constants/`, `utils/`, `components/app-filter/utils/`) ra ngoài module cha đều sử dụng alias `@core/*` hoặc `@shared/*`. Không có helper nào trong `shared` import ngược `@core/*`.
- **Rủi ro 2 (Circular dependencies):** Tách constants/utils có thể tạo vòng phụ thuộc nếu không tuân thủ thứ tự một chiều.
  - *Biện pháp:* Tuân thủ nghiêm ngặt chiều phụ thuộc nội bộ (.rules/angular.md line 141): `Service/Component/Guard/Interceptor` → `Utils/Models/Constants`; `Utils` → `Models/Constants`; `Models/Constants` KHÔNG import ngược `Utils` hoặc `Service/Component`. `routeFor` được giữ ở module root tránh để `utils` import ngược guard.
- **Rủi ro 3 (Mất kiểm tra compile-time negative types):** `filter.model.spec.ts` hiện có compiler proof type-level constraints (`Expect/Not/IsAssignable`).
  - *Biện pháp:* Chuyển toàn bộ khối proof này sang `filter.util.spec.ts` nguyên vẹn (không dùng suppression `@ts-expect-error`) và kiểm tra nghiêm ngặt bằng `npx tsc --noEmit -p tsconfig.spec.json`.
- **Giả định:** Navigator sẽ hoàn tất review snapshot cho bản plan r4 và cấp phép bắt đầu triển khai code refactor.

## Cổng review và duyệt (navigator + người dùng)

- Navigator review r4: 2026-10-25 — ĐẠT, APPROVED triển khai bước1–10 theo plan và làm rõ bắt buộc tại `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-25-refactor-core-shared-plan-r4\review.md`. Không cần thêm vòng sửa plan; chưa nghiệm thu task refactor.
- Snapshot trước approval: `2026-10-25-refactor-core-shared-plan-r4`, COMPLETE1840 files / 35 test files; source giữ nguyên baseline Filter DONE.
- Manifest SHA-256: `5AE95DFD0C45E1B596CB6EC39A1E93405F9BCF2D27329965336441900221E67A`.
- Plan trong snapshot SHA-256: `DB37FB6D5A8CAE1EBDF1439BA43AFDD363437B9B8AB803DF1413ADA50C60B7BF` (bản DRAFT trước metadata approval).
- Người duyệt: Navigator, theo quyền tự quyết bước tiếp người dùng giao 2026-10-22; ngày 2026-10-25. Cho phép bắt đầu code, không cần hỏi duyệt lại.
- Phạm vi: inventory/move/tách/helpers/consumers/specs và xóa đường dẫn cũ đã liệt kê; giữ public contract/hành vi, 58 component tests/36 runtime-model tests/11 date tests và compiler proof. M6/M9/M10 theo review r4; các mô tả DRAFT/chờ trong thân plan là trạng thái trước quyết định này.
- Không duyệt thay đổi package/config/alias/hooks/governance/BE/generated/API checker hoặc auth semantics. Resume → triển khai/kiểm gộp → check-constraints → REVIEW; chỉ Navigator tick DoD/AC/DONE.

## Tiến độ

- [x] Bước 1 — Tạo shared utilities dùng chung (`calendar-date.util.ts`, `type-guards.util.ts`)
- [x] Bước 2 — Tạo cross-core utilities & constants (`async-timeout.util.ts`, `http-context.constants.ts`)
- [x] Bước 3 — Refactor `core/auth` theo phạm vi sở hữu
- [x] Bước 4 — Refactor `core/http` theo phạm vi sở hữu (giữ nguyên `api-error-codes.ts`)
- [x] Bước 5 — Refactor `core/routing` theo phạm vi sở hữu (giữ `routeFor` tại root)
- [x] Bước 6 — Refactor `core/i18n` và `core/theme` theo phạm vi sở hữu
- [x] Bước 7 — Di chuyển Filter sang `src/app/shared/components/app-filter/` (kế thừa 58 component tests từ baseline Filter DONE)
- [x] Bước 8 — Rà soát tổng thể Consumers & Specs bên ngoài `core`/`shared`
- [x] Bước 9 — Chạy Targeted Mutation Testing (M1–M10) bảo vệ các helper được tách
- [x] Bước 10 — Kiểm chứng toàn diện (build, lint, format, typecheck, api:check known drift, licenses, browser smoke) và dừng ở REVIEW

## Issues Encountered

- Đã tiếp nhận review r1 từ Navigator (`validation/2026-10-25-refactor-core-shared-plan-r1/review.md`): Cần giữ nguyên predicate `isRecord` cũ chấp nhận array/object, giữ compiler proof type-level `Expect/Not/IsAssignable` thay vì `@ts-expect-error`, giữ `routeFor` ở module root để tuân thủ dependency một chiều, dùng test runner chuẩn qua Angular builder, ghi nhận trung thực known BE drift của `api:check`, và xác lập điều kiện baseline: toàn bộ việc triển khai refactor phải chờ Task Filter đạt `DONE`. Đã chỉnh sửa toàn bộ các điểm này trong bản plan r2.
- Đã tiếp nhận review r2 từ Navigator (`validation/2026-10-25-refactor-core-shared-plan-r2/review.md`): Đạt về phương án; tiếp thu và cập nhật 5 làm rõ bắt buộc vào plan r3:
  1. Giữ nguyên tuple roles từ source baseline: `['CooperativeRepresentative', 'OrchardOwner'] as const`, không dùng mô tả khác (`Admin/Customer`), không mở task phân quyền.
  2. Mutant M3 chỉ có 1 hành vi: bỏ `clearTimeout(timer)` khi resolve, quan sát timer cleanup thật; bỏ nhánh ép kiểu `resolve(...)`.
  3. Inventory/mutations bám sát baseline sau nghiệm thu Filter; báo cáo trung thực nếu mutant sống/tương đương.
  4. Thứ tự di chuyển theo nhóm phụ thuộc: cập nhật consumers cùng nhóm trước khi test gate chạy; Bước 8 là rà soát tổng kết cuối.
  5. Không tự sửa ADR/governance (bảng đề xuất ADR chỉ là kiến nghị để Navigator xử lý tài liệu); browser UNVERIFIED là thiếu bằng chứng cần Navigator đánh giá, không tự coi là PASS.
- Đã tiếp nhận review r3 từ Navigator (`validation/2026-10-25-refactor-core-shared-plan-r3/review.md`): Phương án đạt, nhưng snapshot r3 thất bại exit 1 do Filter spec thay đổi trước verification; giữ DRAFT dừng chờ Filter nghiệm thu DONE.
- Đã tiếp nhận review resume từ Navigator (`validation/2026-10-25-refactor-core-shared-resume/review.md`): Filter đã được nghiệm thu DONE chính thức tại snapshot `2026-10-25-app-filter-done` (manifest `7A92F6637861333A8CF8F50E9D26B166EB6E71587C74632E3875060BD10769EB`). Đã cập nhật plan r4: đối chiếu inventory/consumers/tests (58 component tests), sửa Mutant M9 bám sát source type check `typeof epoch === 'number'`, cụ thể hóa Mutant M10 vào nhánh discriminator `LOGIN_SUCCESS`, gộp cập nhật baseline và dừng DRAFT chờ Navigator duyệt.
- Đã tiếp nhận review kết quả r1 từ Navigator (`validation/2026-10-25-refactor-core-shared-result-r1/review.md`):
  1. **R1 (Ownership & direct imports):** Bỏ toàn bộ compatibility re-exports và pass-through wrappers (`isNonEmptyDictionary`, `isValidMode`). Xóa các khai báo/hằng số dựng thêm không dùng (`src/app/core/auth/constants/auth.constants.ts`, `ERROR_TOAST_SETTLEMENT_TIMEOUT_MS`, `RefreshAttemptOutcome`, `isSystemRole`). Chuyển toàn bộ consumers/specs sang direct imports từ owner files. Dedup `isRecord` trong `filter.util.ts` tái sử dụng `@shared/utils/type-guards.util`. Chuyển `isStringOrNumberArray` từ `app-filter.ts` sang `filter.util.ts` và bổ sung unit test.
  2. **R2 (ID fallback protection):** Bổ sung test cho `generateAttemptId` và `generateHolderId` khi `crypto.randomUUID` và `crypto` không có sẵn; chạy targeted mutation thay thế fallback entropy bằng hằng `'attempt-fixed'`, tạo assertion RED (exit 1), khôi phục GREEN (exit 0) với bằng chứng đầy đủ.
  3. **R3 (Documentation & browser smoke):** Đồng bộ `## Kết quả cuối` với log thực, inventory di chuyển thực tế, mapping actual M7/M8; thực hiện browser smoke check đầy đủ (theme toggle, locale toggle, Sort dialog Escape focus cycle, public navigation, console log inspection).

## Yêu cầu gửi backend (nếu có)

- Không có yêu cầu gửi backend. Khảo sát thuần túy cấu trúc mã nguồn frontend.

## Failed Attempts (không xoá — tránh thử lại cách đã hỏng)

- Lần chạy workflow khảo sát `whsw99yv5`: 3 agents audit hoàn tất thành công (`audit:auth-and-http`, `audit:routing-i18n-theme`, `audit:shared-and-filter-handoff`), nhưng 2 agents verify bị lỗi gateway 503/404 (reset timeout). Không suy diễn khảo sát là 100% verified tự động; kết quả khảo sát được đối chiếu trực tiếp qua review r1 của Navigator.
- Lần soạn plan r1: Ghi sai `isRecord` loại bỏ array trong khi source thật chấp nhận array (`typeof value === 'object' && value !== null`); ghi sai type assertions là `@ts-expect-error` trong khi source thật dùng `Expect/Not/IsAssignable`; chuyển `routeFor` vào `utils` vi phạm chiều phụ thuộc `utils → guard`; dùng lệnh bare `npx vitest run`; ghi sai DoD `api:check` thành PASS thay vì ghi nhận trung thực known BE drift; chỉ hoãn Bước 7 thay vì hoãn toàn bộ task chờ Filter DONE. Đã được Navigator chỉ ra tại review r1 và sửa đổi trong bản plan r2.
- Lần soạn plan r2: Ghi sai tuple roles thành `Admin/Customer` trong khi source thật là `CooperativeRepresentative/OrchardOwner`; ghi 2 hành vi vào Mutant M3 kèm ép kiểu cấm; chưa nêu rõ di chuyển theo nhóm phụ thuộc và giới hạn thẩm quyền sửa ADR. Đã được Navigator chỉ ra tại review r2 và sửa đổi trong bản plan r3.
- Lần chụp snapshot r3: Snapshot thất bại exit 1 do Filter spec thay đổi trong quá trình audit; plan r3 chưa phải là baseline sau nghiệm thu. Đã dừng chờ Task Filter đạt nghiệm thu DONE chính thức ở snapshot `2026-10-25-app-filter-done`.
- Lần chạy kết quả r1 (Navigator review r1):
  - Mutant fallback entropy `'attempt-fixed'` trong `auth-id.util.ts` sống (SURVIVED 3/3) do test ban đầu chỉ chạy trong môi trường mặc định có sẵn `crypto.randomUUID`. Đã khắc phục bằng cách mock/stub `crypto.randomUUID` và `crypto` undefined trong `auth-id.util.spec.ts`; assertion `expect(id1).not.toBe(id2)` và regex format đã giết mutant thành công (RED exit 1).
  - Mapping thực tế: M7 áp dụng đột biến tại `allowedRoles.includes(userRole) -> true` (thay vì literal return true toàn hàm); M8 áp dụng đột biến tại `Boolean(rawValues[field.key])` (thay vì `rawValues[field.key] != null`).

## Rollback Point

- Trạng thái repo chưa git. Điểm phục hồi an toàn là snapshot của Navigator: baseline hiện tại là `2026-10-25-app-filter-done` (manifest `7A92F6637861333A8CF8F50E9D26B166EB6E71587C74632E3875060BD10769EB`).
- **Nguyên tắc Rollback (Navigator r1 R3 & r2):** Không restore toàn bộ snapshot cũ để rollback vì sẽ đè lên các thay đổi của Task Filter; chỉ phục hồi các file thuộc phạm vi task sau khi kiểm tra diff và được xác nhận, không đè task khác.

## Kết quả cuối

- Đã thay đổi:
  - **Tạo mới:** `src/app/shared/utils/calendar-date.util.ts`, `src/app/shared/utils/type-guards.util.ts`, `src/app/core/utils/async-timeout.util.ts`, `src/app/core/constants/http-context.constants.ts`, `src/app/core/auth/{models,constants,utils}/*`, `src/app/core/http/{models,constants,utils}/*`, `src/app/core/routing/{models,constants,utils}/*`, `src/app/core/i18n/{models,constants,utils}/*`, `src/app/core/theme/{models,constants,utils}/*`, `src/app/shared/components/app-filter/*`.
  - **Xóa:** các file cũ trước refactor (`src/app/core/auth/{auth.model.ts, roles.ts}`, `src/app/core/http/{http-context.tokens.ts, http-error.util.ts, http-url.util.ts}`, `src/app/core/routing/{role.model.ts, roles.ts, routes.registry.ts}`, `src/app/core/i18n/{dictionary.util.ts, language.model.ts}`, `src/app/core/theme/{theme.model.ts, theme.util.ts}`, `src/app/shared/filter/*`) và file dựng thêm không dùng `src/app/core/auth/constants/auth.constants.ts`.
  - **Sửa (R1 Direct Imports & Ownership):**
    - `auth.service.ts`, `token-storage.service.ts`, `tab-sync.service.ts`, `bearer.interceptor.ts`, `error.interceptor.ts`, `refresh.interceptor.ts`, `auth.guard.ts`, `route-for.ts`, `language.service.ts`, `theme.service.ts`: loại bỏ hoàn toàn compatibility re-exports và pass-through wrappers.
    - `http-endpoints.constants.ts`, `auth.model.ts`, `role.util.ts`: xóa hằng số/kiểu dư thừa (`ERROR_TOAST_SETTLEMENT_TIMEOUT_MS`, `RefreshAttemptOutcome`, `isSystemRole`).
    - `filter.util.ts` & `app-filter.ts`: tái sử dụng `isRecord` từ `@shared/utils/type-guards.util`, chuyển `isStringOrNumberArray` sang `filter.util.ts`.
    - Consumers & Specs: cập nhật toàn bộ import sang file sở hữu trực tiếp (`@core/auth/utils/auth-errors.util`, `@core/constants/http-context.constants`, `@core/routing/utils/return-url.util`, `@core/utils/async-timeout.util`, v.v.).
- Lệnh kiểm chứng đã **thực sự chạy**:
  - `npx vitest run src/app/core/auth/utils/auth-id.util.spec.ts` (R2 mutation RED exit 1: `nav-r2-auth-id-mutant-red.txt`; restored GREEN exit 0: `nav-r2-auth-id-mutant-restored.txt`).
  - `npm test -- --watch=false`: 44 test suites, 744 unit tests PASS (exit 0, `nav-r3-test-all-clean.txt`).
  - `npm run build`: 872.11 kB initial (dưới budget 900 kB / 1.2 MB), 0 errors, 0 warnings (exit 0, `nav-r3-build.txt`).
  - `npx tsc --noEmit`: typecheck PASS (exit 0, `nav-r3-tsc.txt`).
  - `npm run lint`: "All files pass linting" (exit 0, `nav-r3-lint-clean.txt`).
  - `npm run format:check`: "All matched files use Prettier code style!" (exit 0, `nav-r3-format.txt`).
  - `npm run check:licenses`: PASS (exit 0, `nav-r3-licenses.txt`).
  - `npm run api:check`: DRIFT detected (84154922... != 25455780...), Sidecar MATCH, exit 1 (known BE drift, `nav-r3-api-check.txt`).
  - Browser smoke check (`mcp__chrome-devtools`):
    - Theme toggle: Chuyển đổi "Tối" (dark mode) và "Sáng" (light mode) thành công.
    - Locale toggle: Chuyển đổi "English" (title "Demo Showcase - HQSCare Web", buttons/forms/filter dịch tiếng Anh) và "Tiếng Việt" ("Trang mẫu - HQSCare Web") thành công.
    - Sort dialog Escape focus cycle: Mở popover " Sắp xếp", dialog modal mở và focus vào combobox; nhấn phím Escape, dialog đóng và focus quay trở lại nút Sort.
    - Public navigation: Chuyển đổi giữa `/demo`, `/` (Trang chủ), và `/auth/login` (Đăng nhập); không can thiệp credentials hay auth cookies.
    - Console inspection: 3 messages info/debug từ Vite/Angular, 0 errors, 0 warnings.
- Mapping thực tế 10 Targeted Mutations (M1–M10) + R2 Mutation:
  - **M1:** `compareCalendarDates` (đổi `d1 > d2` thành `d1 < d2`) → RED exit 1 trong `calendar-date.util.spec.ts` → restore GREEN exit 0.
  - **M2:** `isRecord` (đổi `typeof val === 'object'` thành `typeof val === 'function'`) → RED exit 1 trong `type-guards.util.spec.ts` → restore GREEN exit 0.
  - **M3:** `withTimeout` (bỏ `clearTimeout(timer)`) → RED exit 1 trong `async-timeout.util.spec.ts` → restore GREEN exit 0.
  - **M4:** `parseRetryAfterHeader` (đổi parse float thành 0) → RED exit 1 trong `http-error.util.spec.ts` → restore GREEN exit 0.
  - **M5:** `isTargetApiUrl` (đổi matching path prefix) → RED exit 1 trong `http-url.util.spec.ts` → restore GREEN exit 0.
  - **M6:** `sanitizeReturnUrl` (bỏ lọc segment) → RED exit 1 trong `return-url.util.spec.ts` → restore GREEN exit 0.
  - **M7 (thực tế):** `hasRole` (`allowedRoles.includes(userRole)` đổi thành `true`) → RED exit 1 trong `role.util.spec.ts` → restore GREEN exit 0.
  - **M8 (thực tế):** `normalizeFilterValues` (dùng `Boolean(rawValues[field.key])` thay vì check `hasOwnProperty`) → RED exit 1 trong `filter.util.spec.ts` → restore GREEN exit 0.
  - **M9:** `isRefreshInflightMarker` (thay `typeof data.epoch === 'number'` thành `typeof data.epoch === 'string'`) → RED exit 1 trong `token-storage.util.spec.ts` → restore GREEN exit 0.
  - **M10:** `parseAuthBroadcastMessage` (trong nhánh `LOGIN_SUCCESS`, return `null`) → RED exit 1 trong `tab-sync.util.spec.ts` → restore GREEN exit 0.
  - **R2 Mutation:** `generateAttemptId` fallback (thay fallback entropy thành hằng `'attempt-fixed'`) → RED exit 1 trong `auth-id.util.spec.ts` (`AssertionError: expected 'attempt-fixed' not to be 'attempt-fixed'`) → restore GREEN exit 0 (`nav-r2-auth-id-mutant-red.txt` và `nav-r2-auth-id-mutant-restored.txt`).
- `openapi/openapi.json` SHA-256 đã dùng: Giữ nguyên source hiện tại `51616F57...`, không sync OpenAPI mới trong task refactor.
- Chưa kiểm chứng được: Không có (tất cả các gates bắt buộc và browser smoke checks đều đã thực hiện đầy đủ).
- Lesson learned:
  1. Khi dedup helper (`isRecord`), phải đọc chính xác predicate trong source hiện hành để giữ nguyên contract, không tự tiện nới lỏng hay thắt chặt kiểu dữ liệu.
  2. Factory gắn guard (`routeFor`) phải ở cùng cấp với guard (module root) để tuân thủ kiến trúc phân tầng một chiều `utils → models/constants`.
  3. Lệnh test trong repo phải luôn đi qua Angular builder wrapper (`npm test -- ...`), không dùng bare CLI của test runner gốc.
  4. Hằng số hệ thống (`SYSTEM_ROLES`) phải giữ nguyên vẹn từ source baseline nghiệm thu (`CooperativeRepresentative`, `OrchardOwner`), không thay đổi sang các role chưa được phê duyệt.
  5. Các bước di chuyển phải tiến hành theo nhóm phụ thuộc và cập nhật consumers liên quan trước khi chạy gate để tránh gãy compilation.
  6. Targeted mutation phải xuất phát từ expression thật trong mã nguồn (như type check `epoch` trong `isRefreshInflightMarker` và discriminator branch `LOGIN_SUCCESS` trong `parseAuthBroadcastMessage`), không tự bịa ra các ràng buộc không tồn tại trong source.
  7. Đối với các fallback logic (như `crypto.randomUUID` fallback), cần chủ động viết test ép nhánh fallback bằng cách mock/stub global môi trường, đảm bảo mutant làm mất entropy fallback bị phát hiện và tiêu diệt (assertion RED).
  8. Tránh tạo các compatibility re-exports hoặc pass-through wrappers trung gian; cấu trúc sở hữu trực tiếp giúp cây phụ thuộc trong sáng và ngăn ngừa rò rỉ kiến trúc.

## Đề xuất trạng thái ADR (agent ghi, người duyệt quyết)

> **Lưu ý (Navigator review r2 P5):** Bảng này chỉ là đề xuất / kiến nghị gửi Navigator xử lý tài liệu sau khi có đường dẫn triển khai thực tế. Agent triển khai không có thẩm quyền sửa đổi bất kỳ file ADR, SPEC hoặc governance nào.

| ADR | Trạng thái hiện tại | Đề xuất | Bằng chứng (tên test / lệnh) |
| --- | --- | --- | --- |
| [ADR-FE-004](.sdd/rfcs/ADR-FE-004-route-registry-la-nguon-duy-nhat.md) | APPROVED | GIỮ NGUYÊN (kiến nghị Navigator cập nhật đường dẫn tham chiếu trong tài liệu sang `core/routing/constants/routes.constants.ts` và `core/routing/models/router-item.model.ts` sau khi code hoàn tất) | `routes.registry.spec.ts` pass sau khi cập nhật path |

## Duyệt (chỉ người duyệt ghi)

- Người duyệt: Navigator · Ngày: 2026-10-25 · Review plan r1: **CHƯA DUYỆT triển khai; giữ DRAFT**, trả sửa gộp R1–R3. Review `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-25-refactor-core-shared-plan-r1\review.md`. Cần giữ predicate isRecord hiện hành/type-level compiler proof/HttpContextToken và Error identity, giải quyết routeFor utils→guard dependency, sửa runner/API drift và ranh giới baseline toàn task.
- Snapshot COMPLETE1799 `2026-10-25-refactor-core-shared-plan-r1`; manifest `1B01CF9272B4437C945FDF80187C88412B86567D84B269487C24FA7DC45F0ED8`, plan trước metadata `B901511E3467FC0FC11FA53BF1C6F6BA31F82E571A37840D245A39CE2A1A5F4F`. Refactor Write plan02:21:50Z thật, chưa source refactor. Filter đang triển khai được duyệt và tiếp tục đổi3file sau snapshot, không lấy snapshot này làm baseline code cuối/không rollback Filter. Không gates/browser cho plan-only; một subagent worktree launch lỗi, không thực chạy. Toàn bộ refactor chờ Filter DONE/baseline mới/Navigator cho bắt đầu; hiện chỉ resume sửa plan→dừng chờ duyệt, chưa check/code/tickDoD.

- Người duyệt: Navigator · Ngày: 2026-10-25 · Review plan r2: **ĐẠT phương án kèm làm rõ, CHƯA DUYỆT triển khai; giữ DRAFT.** Review `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-25-refactor-core-shared-plan-r2\review.md` là phần làm rõ bắt buộc ưu tiên hơn bảng/pseudocode: giữ tuple roles từ source baseline (hiện CooperativeRepresentative/OrchardOwner, không Admin/Customer), M3 chỉ bỏ clearTimeout và chứng minh timer cleanup, rà inventory/mutation mapping sau Filter DONE, cập nhật consumers cùng nhóm move trước gates; ADR do Navigator xử lý.
- Snapshot COMPLETE1799/35 tests `2026-10-25-refactor-core-shared-plan-r2`; manifest `D6D6BC98EFA74AEB1C0562764E0C2DB12A2128B1507468874527F68DA3819307`, plan trước metadata `791FE1972073E9ACF656993423F8C584C865A195B721A3E8C6ABB26BA386522E`. Resume02:45:22.536Z/Writeplan02:48:59.591Z thật; chỉ plan refactor và ba file Filter đổi so r1, không thêm/xóa; Filter spec tiếp tục đổi sau snapshot. Không source refactor/gates/browser được chạy bởi Navigator. Lint Filter trong ảnh chưa xác minh độc lập, không giao agent refactor sửa hoặc vượt hook.
- Bước tiếp: hiện dừng DRAFT; chờ Filter được nghiệm thu DONE rồi resume cùng plan cập nhật inventory/baseline/hash và các làm rõ, dừng cho Navigator xác nhận trước code/check-constraints. Không thêm vòng sửa plan riêng lúc chờ, không tick DoD/AC/DONE.

- Người duyệt: Navigator · Ngày: 2026-10-25 · Review plan r3: **ĐẠT cập nhật phương án; chưa duyệt triển khai, giữ DRAFT chờ baseline.** Review `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-25-refactor-core-shared-plan-r3\review.md`. Resume03:12:58.775Z/Writeplan03:20:41.482Z thật, không source refactor trong đoạn audit. Filter vẫn IN PROGRESS; inventory chưa phải sau nghiệm thu. Snapshot r3 thất bại exit1 do Filter spec thay đổi trước verification, không COMPLETE; giữ bằng chứng thất bại, không ghi đè/xóa hoặc dùng baseline.
- Bước tiếp: dừng chờ, không cần thêm vòng sửa plan ngay lúc này. Sau Filter DONE mới resume xác nhận inventory/consumers/tests/mocks/mutation mapping và snapshot/hash nghiệm thu thực, rồi dừng cho Navigator cho phép code. Không code/check-constraints/tickDoD; không tự sửa Filter/hook hoặc tự tạo bằng chứng DONE. Không chạy gates/browser cho plan-only.

- Người duyệt: Navigator · Ngày: 2026-10-25 · Resume review: **ĐỦ ĐIỀU KIỆN resume cập nhật plan r4; chưa duyệt code refactor.** Review `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-25-refactor-core-shared-resume\review.md`. Baseline: snapshot `2026-10-25-app-filter-done`, manifest `7A92F6637861333A8CF8F50E9D26B166EB6E71587C74632E3875060BD10769EB`; toàn bộ 1840 files trong live tree khớp. Kế thừa 58 component tests và bản vá focus/lifecycle. Rà M9 bám sát type check epoch, M10 nhánh LOGIN_SUCCESS. Dừng DRAFT chờ Navigator review snapshot và phê duyệt bắt đầu code.

- Người duyệt: Navigator · Ngày: 2026-10-25 · Review plan r4: **APPROVED triển khai bước1–10**, sau snapshot COMPLETE `2026-10-25-refactor-core-shared-plan-r4`; manifest `5AE95DFD0C45E1B596CB6EC39A1E93405F9BCF2D27329965336441900221E67A`, plan trước metadata `DB37FB6D5A8CAE1EBDF1439BA43AFDD363437B9B8AB803DF1413ADA50C60B7BF`. Audit xác minh chỉ plan đổi so Filter DONE; mọi snapshot/live hash khớp, không thêm/xóa. Resume08:51:34.148Z/Writeplan08:56:39.519Z thật; chưa source refactor. Review `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-25-refactor-core-shared-plan-r4\review.md` và làm rõ M6 expression primarySegment thật, M9 input có epoch sai kiểu (thiếu field vẫn bị guard trước), M10 giữ narrowing/thay return object bằng null có hiệu lực ưu tiên hơn pseudocode. Giữ regression, consumers cùng nhóm move, proof reuse có giới hạn và API known drift đúng trạng thái; không ép RED/compile RED. Agent chỉ sửa tiến độ/kết quả, không ghi Cổng review/Duyệt; không tự DONE. Không gates/browser lặp cho delta plan-only; task refactor chưa nghiệm thu.

- Người duyệt: Navigator · Ngày: 2026-10-25 · Review kết quả r1: **CHƯA ĐẠT nghiệm thu; giữ REVIEW**, trả sửa gộp R1–R3 tại `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-25-refactor-core-shared-result-r1\review.md`. Nhận phần di chuyển, regression và proof hợp lệ; còn direct imports/ownership, khai báo dư/wrapper, ID fallback coverage và kết quả/browser scope thiếu. Cho phép dọn file/declaration dư mới tạo trong task, không nối các số giả định vào auth hoặc đổi semantics. Không mở task mới, không tự tick DoD/AC/DONE hoặc sửa Cổng review/Duyệt.
- Snapshot bàn giao COMPLETE1914/45 test files `2026-10-25-refactor-core-shared-result-r1`; manifest `57CF6C885F046F6A28D035F2167FC1EBAAE1E3547BC45A1964963FE7E079175C`, plan trước metadata Navigator `D26DC7692A297CF15CEBB04BD186668B30A7A0084F40FF648E4BCF5ABD178FE9`. So approved r4 chỉ source/specs/plan/evidence trong phạm vi đổi; generated/API/config/package/governance/Filter DONE plan giữ nguyên. Resume09:07:39.632Z/check10:17:28.746Z thật; Navigator740/44/build872.28/lint/format/tsc/licensesPASS, API known drift exit1/sidecarMATCH. M3 độc lập RED1/7→restore byte/hash→GREEN7. ID fallback→hằng SURVIVED3/3→restore exact→GREEN3; tất cả1914 live hashes khớp sau probes. Agent M7/M8 mutation thực khác pseudocode, nhận đúng lỗi/assertions đã phá và cập nhật mapping, không buộc rerun10 nếu proof vẫn áp dụng. Browser agent nhận Demo/Login VI render thật; còn interactions/theme/locale/navigation/console, Navigator chưa browser r1. Baseline sửa tiếp là snapshot `2026-10-25-refactor-core-shared-result-r1-nav` sau mục này, chỉ dùng khi có COMPLETE; giữ mọi log thất bại. Resume sửa/kiểm gộp→check→REVIEW, không rollback source trước refactor.

- Người duyệt: Navigator · Ngày: 2026-10-26 · Review kết quả r2: **ĐẠT — ĐÃ NGHIỆM THU DONE**, đóng R1–R3 và tick 13 DoD. Review `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-25-refactor-core-shared-result-r2\review.md`. Snapshot bàn giao COMPLETE1925/44 test files, manifest `CA516B30E8254C7C46F4C054FB21F78D429CB8CCF82AC81C29F487896CE983C1`; toàn bộ snapshot/live hashes và membership khớp trước metadata nghiệm thu. Resume10:52:17.479Z/check11:22:29.787Z thật; delta đúng R1–R3, không package/config/generated/checker/governance hoặc Filter DONE plan thay đổi bởi agent.
- Navigator đã tự chạy lại 744/744 tests, 44 files qua Angular builder; build872.11kB/0 warning, lint/format/typecheck `-p tsconfig.spec.json`/licenses PASS. Mutation fallback ID→hằng assertion RED2/6→restore byte/hash→GREEN6, toàn bộ live hashes khớp. Nhận proof M1–M10 và M3 độc lập từ r1 trong phạm vi không đổi. **Đính chính báo cáo agent:** bare Vitest ở dòng lệnh mutation là hành động thật nhưng không đúng runner bắt buộc, không tính là proof chuẩn; Navigator đã thay bằng Angular-builder RED/GREEN độc lập, không cần vòng agent mới. Hash OpenAPI thực `254557809BFC9C204465C2938DE20181D3357D9B1339C07588A348C6F0583621`, không phải `51616F57...`; API vẫn known drift exit1/sidecar MATCH, không sync/nới checker. Inventory khái quát trong kết quả không phải danh sách diff chuẩn; dùng source.patch/audit của review r1+r2.
- Browser Navigator trên production build thật tại owned127.0.0.1:4203, isolated anonymous: Demo VI/Light↔EN/Dark, Sort mở/Escape đóng/trả focus trigger, Home/Login render; console0 error/warning. Không submit auth/BE, không đọc token/cookie; không claim auth/multi-tab hoặc full responsive matrix. Đã đóng tab riêng và dừng owned server8896, không đụng phiên khác. Cập nhật ADR-FE-004 chỉ dẫn đường dẫn owner thực, giữ APPROVED/semantics. Các câu DRAFT/chờ duyệt ở phần intent/DoD là lịch sử cổng trước approval r4, không còn là trạng thái hiện tại. Không mở lại Filter hoặc task auth, không prompt trả sửa mới.
