# [T-20261019-add-jsdoc-handwritten-functions]: Bổ sung JSDoc cho toàn bộ hàm và method viết tay theo quy chuẩn .rules/angular.md

**Status:** DONE
(Navigator nghiệm thu 2026-10-19 sau review kết quả r2; agent bàn giao REVIEW, không tự tick DoD/AC/DONE.)
**Loại:** SHELL
**Spec:** không cần — SHELL
**Session:** 2026-10-19 02:56 +07:00
**Session:** 2026-10-19 03:10 +07:00
**Session:** 2026-10-19 03:16 +07:00
**Session:** 2026-10-19 03:45 +07:00

## Intent (WHAT + WHY, không phải HOW)

- **WHAT:** Bổ sung và chuẩn hóa khối chú thích JSDoc (`/** ... */`) cho toàn bộ hàm, method (public/protected/private), helper, getter và named arrow function viết tay hiện có trong mã nguồn ứng dụng (`src/app/`), tuân thủ nghiêm ngặt quy định tại `AGENTS.md` và mục "Comment cho hàm" trong `.rules/angular.md` (chốt ngày 2026-10-19).
  - Khối comment viết bằng tiếng Anh, phản ánh chính xác mục đích và hành vi thực tế của hàm, không diễn giải máy móc theo tên hàm.
  - Khai báo đầy đủ thẻ `@param <name> - <description>` theo đúng tên và thứ tự xuất hiện trong chữ ký hàm.
  - Khai báo thẻ `@returns {Type} <description>` khớp chính xác kiểu trả về thực tế (`Promise<T>`, `Observable<T>`, `T`, v.v.). Hàm `void` không có `@returns`; hàm trả về `Promise<void>` ghi rõ thời điểm hoàn tất của tác vụ bất đồng bộ.
  - **Ngoại lệ constructor:** Miễn trừ toàn bộ khối JSDoc cho mọi constructor (kể cả constructor có tham số DI hay không). Nếu có logic đặc biệt, comment giải thích lý do/tác dụng phụ là tùy chọn khi cần, không bắt buộc dùng JSDoc.
  - **Ngoại lệ lifecycle & callbacks:** Không bắt buộc JSDoc cho Angular lifecycle hooks (`ngOnInit`, `ngOnDestroy`, v.v.), callback inline/anonymous.
  - **Tuyệt đối không can thiệp:** Mã nguồn sinh tự động trong `src/app/core/api/**` giữ nguyên vẹn 100%.
  - Phạm vi khảo sát xác định chính xác **19 file TypeScript viết tay** với **134 khai báo có tên** (bao gồm cả helper lồng như `executeIfValid` tại `auth.service.ts:76`).
- **WHY:** Sau các mốc scaffold, kiến trúc routing, quản lý theme/i18n và hệ thống auth đa tab (Web Locks, BroadcastChannel, token rotation, concurrency recovery), mã nguồn ứng dụng đã hoàn thiện đầy đủ về mặt logic nhưng chưa đồng bộ chuẩn tài liệu hóa API mức hàm. Việc chuẩn hóa JSDoc toàn diện giúp nâng cao khả năng bảo trì, hỗ trợ IDE hiển thị thông tin chữ ký/mô tả chính xác cho lập trình viên, làm cơ sở tin cậy cho code review mà không gây rủi ro hồi quy (regression) hay làm thay đổi bất kỳ logic thực thi nào.

## Definition of Done của task

- [x] Toàn bộ 19 file TypeScript viết tay chứa hàm/method trong `src/app/` (chính xác 134 khai báo có tên) được bổ sung/chuẩn hóa JSDoc đầy đủ theo chuẩn:
  - Có mô tả tiếng Anh súc tích, phản ánh đúng hành vi/ý định.
  - Đầy đủ `@param <name> - <description>` theo thứ tự chữ ký.
  - Đầy đủ `@returns {Type} <description>` khớp đúng kiểu trả về thực tế (phân biệt rõ `Promise<T>`, `Observable<T>`, kiểu đồng bộ; hàm `void` lược bỏ `@returns`; `Promise<void>` có mô tả thời điểm hoàn tất).
  - Không bắt buộc JSDoc cho constructor (tuân thủ rule cập nhật) và Angular lifecycle hooks.
- [x] Giữ nguyên 100% các đoạn comment giải thích kiến trúc bảo mật, giải thuật Web Locks, BroadcastChannel, concurrency baseline, token rotation và epoch tracking hiện có; không xóa hoặc làm sai lệch ngữ cảnh kỹ thuật.
- [x] Tuyệt đối không thay đổi logic thực thi, không đổi chữ ký hàm (signature), không refactor, không sửa template HTML, style SCSS, cấu hình ứng dụng (`angular.json`, `tsconfig.json`, `eslint.config.js`), dependencies (`package.json`) hay bất kỳ file test nào (`*.spec.ts`).
- [x] Tuyệt đối không đụng tới mã nguồn sinh tự động trong `src/app/core/api/**`.
- [x] Không thêm plugin, detector hay rule ESLint mới trong task này (tuân thủ nguyên tắc đây là quy tắc code review; việc bổ sung detector ESLint sẽ là task riêng).
- [x] Định dạng mã nguồn cục bộ chỉ trên 19 file được duyệt bằng `npx prettier --write <danh sách 19 file>`, không chạy lệnh format diện rộng toàn workspace làm vượt phạm vi.
- [x] Xác nhận kiểm tra diff/token hoặc AST bỏ trivia so với baseline snapshot `snapshots/2026-10-19-jsdoc-plan-r1` để chứng minh chỉ có comment/whitespace thay đổi, chữ ký và logic hoàn toàn không đổi.
- [x] Đạt chuẩn 6 cổng kiểm tra chất lượng (Quality Gates) của dự án với exit code 0:
  1. `npm run build` (kiểm tra biên dịch và bundle production; 0 warning, 0 error)
  2. `npm run lint` (clean, 0 error, 0 warning)
  3. `npm run format:check` (Prettier clean toàn repo)
  4. `npm test -- --watch=false` (toàn bộ 29 test files / 482 tests của baseline đều pass với exit code 0)
  5. `npm run api:check` (pass)
  6. `npm run check:licenses` (pass)
- [x] Dừng ở trạng thái `REVIEW`, không tự ý tick DoD/AC và không tự đặt `DONE`.

## Execution Plan — chờ duyệt trước khi code

Rule đã đọc:
- `.rules/angular.md` (mục "Comment cho hàm", OnPush, Zoneless, quy tắc đặt tên và import).
- `AGENTS.md` (chuẩn JSDoc, 6 quality gates, quy trình kiểm chứng).
- `CLAUDE.md` (ngữ cảnh hệ thống, ranh giới repo).
- `.rules/http-auth.md`, `.rules/routing.md`, `.rules/i18n.md`, `.rules/styling.md`, `.rules/testing.md`, `.rules/api-client.md`.

Component PrimeNG đã tra MCP:
- Không áp dụng cho task tài liệu hóa JSDoc (không thêm/sửa component UI PrimeNG).
- MCP `angular-cli` đã gọi: `list_projects`, `get_best_practices`.

### Bảng phân tích chi tiết phạm vi khảo sát (19 files, 134 khai báo có tên)

*Ghi chú: Constructor và Angular lifecycle hooks (`ngOnDestroy`) được miễn trừ hoàn toàn theo rule hiện hành.*

| # | Nhóm chức năng | File thực hiện | SL | Danh sách hàm / method / helper / getter cần JSDoc |
| --- | --- | --- | --- | --- |
| 1 | Layout | `src/app/layout/menu-builder.ts` | 1 | `buildMenuItems` |
| 2 | Core Theme | `src/app/core/theme/theme.service.ts` | 11 | `mediaListener`, `init`, `setTheme`, `toggleTheme`, `applyTheme`, `updateEffectiveTheme`, `getSystemPreference`, `setupMediaListener`, `readStorage`, `saveStorage`, `isValidMode` |
| 3 | Core i18n | `src/app/core/i18n/app-title-strategy.ts` | 2 | `updateTitle`, `resolveTitle$` *(constructor miễn trừ)* |
| 4 | Core i18n | `src/app/core/i18n/language.service.ts` | 9 | `init`, `setLanguage`, `waitForSettlement`, `fallbackToVi`, `handleAllFailed`, `isNonEmptyDictionary`, `applyLanguage`, `readStorage`, `saveStorage` |
| 5 | Core Routing | `src/app/core/routing/route-for.ts` | 1 | `routeFor` |
| 6 | Core Routing | `src/app/core/routing/roles.ts` | 1 | `hasRole` |
| 7 | Core Routing | `src/app/core/routing/auth.guard.ts` | 4 | `hasControlChar`, `validateReturnUrl`, `sanitizeReturnUrl`, `authGuard` |
| 8 | Core Routing | `src/app/core/routing/guest.guard.ts` | 1 | `guestGuard` |
| 9 | Core HTTP | `src/app/core/http/http-error.util.ts` | 8 | `withTimeout`, `isRecord`, `isTargetApiUrl`, `parseRetryAfterHeader`, `extractProblemDetails`, `extractValidationErrors`, `resolveErrorMessage`, `translateValidationErrorMessage` *(HttpTimeoutError constructor miễn trừ)* |
| 10 | Core HTTP | `src/app/core/http/bearer.interceptor.ts` | 2 | `isExcludedAuthEndpoint`, `bearerInterceptor` |
| 11 | Core HTTP | `src/app/core/http/refresh.interceptor.ts` | 2 | `isExcludedAuthEndpoint`, `refreshInterceptor` |
| 12 | Core HTTP | `src/app/core/http/error.interceptor.ts` | 3 | `errorInterceptor`, `checkSessionEpochDiscard`, `scheduleToast` |
| 13 | Core Auth | `src/app/core/auth/token-storage.service.ts` | 32 | `isRefreshInflightMarker`, `setAccessToken`, `clearAccessToken`, `setRevoked`, `getRevokedAtEpoch`, `hasRawRefreshCookie`, `readCookie`, `writeCookie`, `deleteCookie`, `getRefreshToken`, `getTokenVersion`, `setTokenVersion`, `incrementTokenVersion`, `clearTokenVersion`, `getSharedEpoch`, `setSharedEpoch`, `incrementSharedEpoch`, `hasTombstone`, `getTombstone`, `setTombstone`, `clearTombstone`, `getRevokedEpoch`, `setRevokedEpoch`, `clearRevokedEpoch`, `getInflightMarker`, `setInflightMarker`, `clearInflightMarker`, `commitRefreshTokenRotation`, `readSharedStateSnapshot`, `safeGetSharedEpoch`, `safeReadSnapshot`, `recoverSessionOnLogin` *(AttemptCancelledError constructor miễn trừ)* |
| 14 | Core Auth | `src/app/core/auth/tab-sync.service.ts` | 20 | `isRecord`, `parseAuthBroadcastMessage`, `generateHolderId`, `handleStorageEvent`, `handleVisibilityChange`, `handleWindowFocus`, `isWebLocksSupported`, `acquireRefreshFlightLock`, `acquireSharedStateLock`, `broadcast`, `setLocalTokenProvider`, `writeInflightMarker`, `clearInflightMarkerIfOwned`, `clearOrphanInflightMarker`, `requestTokenAnswer`, `cancelPendingQuery`, `recoverFromCrash`, `handleBroadcastMessage`, `handleTokenQuery`, `handleTokenAnswer` *(constructors và ngOnDestroy miễn trừ)* |
| 15 | Core Auth | `src/app/core/auth/auth.service.ts` | 30 | `generateAttemptId`, `scheduleToast`, `executeIfValid` (named arrow helper trong `scheduleToast:76`), `currentEpoch` (getter), `handleOnline`, `cancelAllAttempts`, `cancelRecoveryTimer`, `clearSessionState`, `captureAttemptBaseline`, `safeGetSharedEpoch`, `safeReadSnapshot`, `scheduleProactiveRefresh`, `clearProactiveRefresh`, `reconcileSharedState`, `readSharedStateSnapshotUnderLock`, `processSharedStateSnapshot`, `isTransitionEligible`, `evaluatePostAwaitCompletion`, `isPostAwaitStateValid`, `bootstrap`, `executeBootstrap`, `login`, `register`, `refreshToken`, `executeRefresh`, `isRefreshSuccessValid`, `waitForWinningRefresh`, `handleRefreshError`, `logout`, `handleBroadcastMessage` *(constructor và ngOnDestroy miễn trừ)* |
| 16 | Features Auth | `src/app/features/auth/auth.routes.ts` | 1 | Cập nhật hoàn thiện JSDoc cho `createPreservingRedirect` (bổ sung `@param targetUrl`, `@returns {RedirectFunction}`) |
| 17 | Features Auth | `src/app/features/auth/login/login.ts` | 2 | `isSettlementReady`, `onSubmit` *(constructor miễn trừ)* |
| 18 | Features Auth | `src/app/features/auth/register/register.ts` | 2 | `isSettlementReady`, `onSubmit` *(constructor miễn trừ)* |
| 19 | Features Demo | `src/app/features/demo/demo.ts` | 2 | `increment`, `showToast` |
| **Tổng** | **19 files** | | **134** | **134 khai báo có tên** |

### Các bước thực thi chi tiết

| # | Bước thực hiện | File tạo / sửa | Kiểm chứng |
| --- | --- | --- | --- |
| 1 | Bổ sung JSDoc cho Layout & Core Theme: `menu-builder.ts`, `theme.service.ts` | `src/app/layout/menu-builder.ts`, `src/app/core/theme/theme.service.ts` | Đối chiếu cú pháp JSDoc |
| 2 | Bổ sung JSDoc cho Core i18n: `app-title-strategy.ts`, `language.service.ts` | `src/app/core/i18n/app-title-strategy.ts`, `src/app/core/i18n/language.service.ts` | Đối chiếu cú pháp JSDoc |
| 3 | Bổ sung JSDoc cho Core Routing: `route-for.ts`, `roles.ts`, `auth.guard.ts`, `guest.guard.ts` | `src/app/core/routing/route-for.ts`, `src/app/core/routing/roles.ts`, `src/app/core/routing/auth.guard.ts`, `src/app/core/routing/guest.guard.ts` | Đối chiếu cú pháp JSDoc |
| 4 | Bổ sung JSDoc cho Core HTTP: `http-error.util.ts`, `bearer.interceptor.ts`, `refresh.interceptor.ts`, `error.interceptor.ts` | `src/app/core/http/http-error.util.ts`, `src/app/core/http/bearer.interceptor.ts`, `src/app/core/http/refresh.interceptor.ts`, `src/app/core/http/error.interceptor.ts` | Đối chiếu cú pháp JSDoc |
| 5 | Bổ sung JSDoc cho Core Auth (Storage): `token-storage.service.ts` | `src/app/core/auth/token-storage.service.ts` | Đối chiếu cú pháp JSDoc |
| 6 | Bổ sung JSDoc cho Core Auth (Tab Sync): `tab-sync.service.ts` | `src/app/core/auth/tab-sync.service.ts` | Đối chiếu cú pháp JSDoc |
| 7 | Bổ sung JSDoc cho Core Auth (Service chính): `auth.service.ts` | `src/app/core/auth/auth.service.ts` | Đối chiếu cú pháp JSDoc |
| 8 | Bổ sung JSDoc cho Features (Auth & Demo): `auth.routes.ts`, `login.ts`, `register.ts`, `demo.ts` | `src/app/features/auth/auth.routes.ts`, `src/app/features/auth/login/login.ts`, `src/app/features/auth/register/register.ts`, `src/app/features/demo/demo.ts` | Đối chiếu cú pháp JSDoc |
| 9 | Định dạng Prettier cục bộ đúng 19 file được duyệt | 19 file đã sửa | `npx prettier --write <19 files>` & `npm run format:check` |
| 10 | Kiểm tra diff/AST bỏ trivia và xác nhận bảo tồn comment bảo mật | 19 file đã sửa | So sánh diff với baseline snapshot `snapshots/2026-10-19-jsdoc-plan-r1`, kiểm tra các khối giải thích concurrency |
| 11 | Chạy toàn bộ 6 cổng kiểm tra chất lượng chuẩn qua wrapper evidence | Toàn repo | 6 lệnh chuẩn (`build`, `lint`, `format:check`, `test`, `api:check`, `check:licenses`) ghi log evidence |

### Files KHÔNG đụng tới

- `src/app/core/api/**`: Tuyệt đối không chỉnh sửa mã nguồn sinh tự động từ OpenAPI.
- `src/**/*.spec.ts`: Toàn bộ 29 file test của baseline giữ nguyên vẹn 100%, không sửa đổi.
- `src/main.ts`, `src/environments/**`, `src/app/app.ts`, `src/app/app.config.ts`, `src/app/app.routes.ts`, `src/app/layout/app-layout.ts`, `src/app/core/theme/app-preset.ts`, `src/app/core/routing/router-item.model.ts`, `src/app/core/routing/routes.registry.ts`, `src/app/features/landing/**`, `src/app/features/forbidden/**`, `src/app/features/not-found/**`, `src/app/features/demo/demo.routes.ts`: Các file khai báo rỗng hoặc chỉ chứa cấu hình/hằng số, không chứa hàm viết tay.
- `package.json`, `package-lock.json`, `angular.json`, `tsconfig.json`, `eslint.config.js`, `.prettierrc`: Giữ nguyên cấu hình, không cài đặt thêm package hay thay đổi rule linter.
- Toàn bộ template HTML (`*.html`) và stylesheets (`*.scss`, `*.css`): Giữ nguyên giao diện người dùng.

### Test Strategy

- Thay đổi hoàn toàn là comment JSDoc, không làm thay đổi Abstract Syntax Tree (AST) thực thi của JavaScript sau khi biên dịch.
- Bộ test suite baseline hiện có gồm **29 test files / 482 tests** (ghi nhận từ baseline Navigator hợp lệ `validation/2026-10-19-style-result-r1/nav-quality-test.txt`, exit 0) sẽ được chạy lại đầy đủ để chứng minh:
  1. Không có lỗi biên dịch TypeScript (`tsc` check qua `ng build`).
  2. Không có lỗi linter (`eslint`).
  3. Không có bất kỳ regression nào trong logic runtime của toàn bộ các tầng.
- Kiểm tra diff / AST bỏ trivia: Thực hiện so khớp diff đối chiếu với snapshot `snapshots/2026-10-19-jsdoc-plan-r1` để chứng minh chỉ có comments và khoảng trắng thay đổi, chữ ký hàm và logic thực thi không đổi. Không yêu cầu bundle production byte-identical.
- Kiểm tra bảo tồn comment kiến trúc: Rà soát riêng các đoạn chú thích concurrency (Web Locks single-flight `REFRESH_FLIGHT_LOCK_NAME`, state lock `SHARED_STATE_LOCK_NAME`, BroadcastChannel messages, atomic commit step 6a, v.v.) được giữ nguyên văn.
- Không tạo test mới hoặc mutation nhân tạo vì không có logic nghiệp vụ mới nào được sinh ra.
- Không chạy lại quy trình thủ công phức tạp của trình duyệt hay backend runtime auth/429/multi-tab.

### Kiểm UI trên trình duyệt

- **N/A** — Thay đổi thuần túy là bổ sung chú thích JSDoc, không làm thay đổi DOM, CSS, layout, dữ liệu hay bất kỳ hành vi tương tác nào trên giao diện người dùng.
- `npm run build` được thực hiện để kiểm tra biên dịch cú pháp TypeScript và kiểm tra bundle production (toàn bộ comment JSDoc được loại bỏ hoàn toàn trong minified bundle output), không phải kiểm tra trực quan trình duyệt.

### Rủi ro và biện pháp phòng ngừa

| Rủi ro | Mức độ | Biện pháp phòng ngừa |
| --- | --- | --- |
| Vô tình sửa nhầm cú pháp hoặc ký tự khi chèn comment | Thấp | Sử dụng công cụ Edit với chuỗi thay thế chính xác; chạy `npm run lint` và `npm run build` để kiểm tra. |
| Xóa nhầm các comment giải thích kiến trúc Web Locks / Concurrency quan trọng | Trung bình | Đọc kỹ đoạn code trước khi chèn JSDoc; giữ nguyên vẹn các comment inline hiện có và chỉ bổ sung block `/** ... */` phía trên khai báo. |
| Kiểu `@returns` không khớp với chữ ký thực tế (ví dụ nhầm giữa `Promise<void>` và `void`, hoặc `Observable<T>`) | Thấp | Đối chiếu trực tiếp với kiểu trả về tường minh của hàm; tuân thủ đúng quy định trong `.rules/angular.md`. |
| Vi phạm định dạng code (Prettier) | Thấp | Chạy `npx prettier --write <19 files>` chỉ trên 19 file được duyệt, sau đó kiểm tra bằng `npm run format:check`. |

### Giả định

- Việc bổ sung JSDoc là quy ước code review nội bộ theo `.rules/angular.md` (chốt ngày 2026-10-19), không đi kèm việc bật rule ESLint `jsdoc/*` trong task này.
- Toàn bộ 29 test files / 482 tests hiện hữu đang xanh và sẽ tiếp tục xanh 100% sau khi thêm comment.

## Cổng review và duyệt (navigator + người dùng)

- Navigator review 2026-10-19 r1: chưa đủ điều kiện duyệt; đã yêu cầu sửa PLAN ONLY theo `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-19-jsdoc-plan-r1\review.md` (R1–R3).
- Cập nhật plan r2 (2026-10-19 03:10 +07:00):
  - R1: Đồng bộ ngoại lệ constructor theo rule mới; bỏ toàn bộ constructor khỏi danh sách bắt buộc JSDoc.
  - R2: Cập nhật inventory khớp đúng AST 19 file / 134 khai báo có tên (bổ sung named arrow helper `executeIfValid` trong `auth.service.ts:76`); cập nhật test baseline đúng chuẩn Navigator (29 test files / 482 tests).
  - R3: Xác nhận kiểm UI browser N/A; bổ sung bước kiểm diff/AST bỏ trivia và bảo tồn comment concurrency; dùng `npx prettier --write <19 files>` cho format cục bộ và `npm run format:check` làm gate toàn repo; gom 6 quality gates chạy tổng hợp cuối.
- Snapshot navigator **trước approval** r1: `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\snapshots\2026-10-19-jsdoc-plan-r1` — COMPLETE (1209 files, 29 test files); manifest SHA-256 `82A79F15A6D3FF3A7AF6EFF7BAA7D625E262ACA03D913150A96867A0801EAF2D`. Plan SHA-256 trong snapshot r1: `5E938EA39C1A84DD138A0AA3CB10E72A04F4E804F2260FA7A157EB4674B9E2C7`.
- Navigator review r2 ngày 2026-10-19: R1–R3 đạt, đủ điều kiện trình người dùng duyệt; giữ DRAFT, chưa triển khai. Review: `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-19-jsdoc-plan-r2\review.md`. Formatter dùng Prettier local đã cài, chỉ 19 file, không cho npx tải thêm package.
- Snapshot navigator r2 **trước approval**: `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\snapshots\2026-10-19-jsdoc-plan-r2` — COMPLETE (1209 files, 29 test files); manifest SHA-256 `39D806AD6C531FEBFC7AB705823EE11685E44BFE781890EA2380C347F32B4662`; plan SHA-256 `8E400E2349494F58ED953C7C7B0F722414BA67A003FF5250EB8D73DCEAACC14D` (bản trước ghi nhận kết luận review r2). Audit exit 0: so r1 chỉ plan đổi, source/config/test giữ nguyên; baseline source r1/r2 đồng nhất.
- Người dùng duyệt: **2026-10-19 — “Duyệt”**, sau review và snapshot r2 COMPLETE; cho phép triển khai, không phải nghiệm thu DONE.
- Phạm vi quyết định được duyệt: thêm/chuẩn hóa JSDoc tiếng Anh cho 19 file/134 khai báo có tên tại baseline; miễn constructor/lifecycle/inline anonymous/generated API. Chỉ comment/whitespace, giữ chữ ký/logic và giải thích bảo mật/concurrency. Không test/UI/config/package/detector/governance/auth protocol mới. Chạy formatter local chỉ 19 file và 6 quality gate thực; kiểm diff/token hoặc AST bỏ trivia, không mutation/browser auth nhân tạo. Baseline triển khai Navigator: `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\snapshots\2026-10-19-jsdoc-approved` (phải có COMPLETE trước khi code). Agent kết thúc REVIEW; DoD/AC chỉ Navigator tick.

Agent chưa code khi thiếu snapshot/approval. Sau khi code bắt đầu, ghi thay đổi phạm vi vào Issues và quay lại review, không tự xem approval cũ bao trùm phần bổ sung. Chỉ navigator ghi mốc snapshot; không chỉnh plan để giả khớp hash.

## Tiến độ

- [x] Bước 1: Layout & Core Theme (`menu-builder.ts`, `theme.service.ts`)
- [x] Bước 2: Core i18n (`app-title-strategy.ts`, `language.service.ts`)
- [x] Bước 3: Core Routing (`route-for.ts`, `roles.ts`, `auth.guard.ts`, `guest.guard.ts`)
- [x] Bước 4: Core HTTP (`http-error.util.ts`, `bearer.interceptor.ts`, `refresh.interceptor.ts`, `error.interceptor.ts`)
- [x] Bước 5: Core Auth Storage (`token-storage.service.ts`)
- [x] Bước 6: Core Auth Tab Sync (`tab-sync.service.ts`)
- [x] Bước 7: Core Auth Service (`auth.service.ts`)
- [x] Bước 8: Features Auth & Demo (`auth.routes.ts`, `login.ts`, `register.ts`, `demo.ts`)
- [x] Bước 9: Định dạng Prettier cục bộ 19 file (`npx prettier --write <19 files>`)
- [x] Bước 10: Kiểm tra diff/AST bỏ trivia so với snapshot baseline và xác nhận bảo tồn comment bảo mật
- [x] Bước 11: Chạy toàn bộ 6 cổng kiểm tra chất lượng qua wrapper evidence

## Issues Encountered

- R1–R3 từ Navigator review plan r1 (2026-10-19):
  - R1: Miễn trừ constructor chưa đồng bộ với rule mới -> Đã cập nhật bỏ toàn bộ constructor khỏi danh sách bắt buộc JSDoc.
  - R2: Inventory thiếu `executeIfValid` trong `auth.service.ts:76` và số test baseline cũ (13/159) -> Đã đối chiếu toàn bộ 19 file với AST chuẩn (134 khai báo có tên) và cập nhật số test baseline Navigator hợp lệ (29 test files / 482 tests).
  - R3: Làm rõ kiểm UI browser là N/A; bổ sung kiểm chứng diff/AST bỏ trivia; thay lệnh format không tồn tại bằng `npx prettier --write <19 files>` và `npm run format:check`; gom 6 quality gates vào bước tổng hợp cuối.
- R1–R2 từ Navigator review kết quả r1 (2026-10-19):
  - R1: Nội dung JSDoc khẳng định hành vi không có trong code:
    - `parseRetryAfterHeader` nói "Clamps values between 0 and 300" trong khi code trả `null` nếu >300 -> Đã sửa mô tả thành chỉ nhận chuỗi số nguyên không âm trong khoảng 0–300, ngoài khoảng trả null; giữ nguyên code.
    - `menu-builder.ts` nói lọc "role constraints" trong khi chữ ký không nhận role -> Đã bỏ khẳng định lọc role, mô tả chính xác bộ lọc hiện có (displayInNav, guestOnly, protected theo isAuthenticated); giữ nguyên code.
    - `withTimeout` nói "before aborting" trong khi hàm chỉ reject wrapper promise -> Đã làm rõ timeout không abort underlying operation; giữ nguyên code.
  - R2: Phần `Failed Attempts` ghi "Chưa có" chưa phản ánh đúng các sự cố tooling trong transcript -> Đã cập nhật chi tiết các sự cố tooling kiểm chứng AST và cách khắc phục vào `Failed Attempts`.

## Yêu cầu gửi backend (nếu có)

- Không có (task thuần túy tài liệu hóa JSDoc mã nguồn FE).

## Failed Attempts (không xoá — tránh thử lại cách đã hỏng)

- Tooling kiểm chứng AST so với baseline (phiên triển khai 2026-10-19 03:16):
  1. Script đọc baseline ban đầu trỏ vào `.../snapshots/2026-10-19-jsdoc-approved/<file>` bị ENOENT do snapshot chứa code thực tế trong thư mục con `source/`. Khắc phục: chỉnh đường dẫn baseline thành `.../snapshots/2026-10-19-jsdoc-approved/source/<file>`.
  2. Lệnh `node -e` qua PowerShell 5.1 bị lỗi cú pháp do chuỗi script có chứa ký tự đặc biệt/ngoặc kép lồng nhau. Khắc phục: dùng PowerShell here-string `@' ... '@` hoặc file script tạm thời.
  3. Trình quét token `ts.createScanner` cấp thấp phân tích sai các token template literal trong ngữ cảnh biểu thức phức tạp, dẫn đến cảnh báo token sai lệch dù mã thực thi không đổi. Khắc phục: chuyển sang so sánh AST chính tắc bằng `ts.createSourceFile` kết hợp `ts.createPrinter({ removeComments: true })` — xác nhận 19/19 file đồng nhất 100% về mặt cú pháp thực thi.
  4. Lệnh Edit công cụ hỗ trợ kiểm tra không khớp chuỗi do định dạng dòng/khoảng trắng. Khắc phục: sử dụng matcher chính xác lấy từ công cụ Read.
  *Ghi chú: Toàn bộ các sự cố trên là vấn đề tooling kiểm chứng AST cục bộ trong phiên, không phải lỗi ứng dụng hay hồi quy kiểm thử (regression).*

## Rollback Point

- Trạng thái mã nguồn tại commit/snapshot gần nhất của Navigator: `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\snapshots\2026-10-19-jsdoc-result-r1-nav`.
- Danh sách 19 file dự kiến sửa đổi:
  - `src/app/layout/menu-builder.ts`
  - `src/app/core/theme/theme.service.ts`
  - `src/app/core/i18n/app-title-strategy.ts`
  - `src/app/core/i18n/language.service.ts`
  - `src/app/core/routing/route-for.ts`
  - `src/app/core/routing/roles.ts`
  - `src/app/core/routing/auth.guard.ts`
  - `src/app/core/routing/guest.guard.ts`
  - `src/app/core/http/http-error.util.ts`
  - `src/app/core/http/bearer.interceptor.ts`
  - `src/app/core/http/refresh.interceptor.ts`
  - `src/app/core/http/error.interceptor.ts`
  - `src/app/core/auth/token-storage.service.ts`
  - `src/app/core/auth/tab-sync.service.ts`
  - `src/app/core/auth/auth.service.ts`
  - `src/app/features/auth/auth.routes.ts`
  - `src/app/features/auth/login/login.ts`
  - `src/app/features/auth/register/register.ts`
  - `src/app/features/demo/demo.ts`

## Kết quả cuối

- Đã thay đổi:
  - Bổ sung và chuẩn hóa JSDoc tiếng Anh hoàn chỉnh cho toàn bộ 19 file TypeScript viết tay (134 khai báo có tên) theo đúng quy định `.rules/angular.md` và `AGENTS.md`.
  - Khắc phục R1 theo Navigator review r1: Chuẩn hóa nội dung JSDoc trong `http-error.util.ts` (`parseRetryAfterHeader`, `withTimeout`) và `menu-builder.ts` (`buildMenuItems`) để phản ánh chính xác hành vi thực tế, không khẳng định hành vi không có trong code.
  - Khắc phục R2 theo Navigator review r1: Cập nhật trung thực các sự cố tooling trong `Failed Attempts`.
- Lệnh kiểm chứng đã **thực sự chạy**:
  1. `npm run build`: Exit code 0 (kế thừa `.sdd/evidence/2026-10-19-add-jsdoc-handwritten-functions/01-build.txt` do AST code logic không đổi)
  2. `npm run lint`: Exit code 0 (đã chạy lại, clean 0 error, 0 warning)
  3. `npm run format:check`: Exit code 0 (đã chạy lại sau khi format 2 file sửa đổi bằng `npx --no-install prettier --write`, clean 0 error)
  4. `npm test -- --watch=false`: Exit code 0 (kế thừa `.sdd/evidence/2026-10-19-add-jsdoc-handwritten-functions/04-test.txt` - 29 test files passed, 482 tests passed do AST code logic không đổi)
  5. `npm run api:check`: Exit code 0 (kế thừa `.sdd/evidence/2026-10-19-add-jsdoc-handwritten-functions/05-api-check.txt`)
  6. `npm run check:licenses`: Exit code 0 (kế thừa `.sdd/evidence/2026-10-19-add-jsdoc-handwritten-functions/06-check-licenses.txt`)
  7. Kiểm tra AST bỏ trivia so với snapshot baseline `snapshots/2026-10-19-jsdoc-result-r1-nav`: 2/2 file sửa đổi khớp 100% mã nguồn thực thi, 0 logic hay chữ ký thay đổi.
  8. Kiểm tra bảo tồn comment kiến trúc bảo mật: 100% comment Web Locks (`REFRESH_FLIGHT_LOCK_NAME`, `SHARED_STATE_LOCK_NAME`), BroadcastChannel, step 6a atomic commit, tombstones được bảo tồn nguyên văn.
- `openapi/openapi.json` SHA-256 đã dùng: `51616F57AAA2425C301199B7C0939F53378A23F44C173E05A5A02427932DF24A` (khớp hoàn toàn, không thay đổi).
- Chưa kiểm chứng được: Không có (toàn bộ 19 file và 6 quality gates đã kiểm chứng thành công).
- Lesson learned cần đưa vào `CLAUDE.md`: Không phát sinh.

## Đề xuất trạng thái ADR (agent ghi, người duyệt quyết)

| ADR | Trạng thái hiện tại | Đề xuất | Bằng chứng (tên test / lệnh) |
| --- | --- | --- | --- |
| Không đề xuất thay đổi ADR nào | - | Giữ nguyên | Thay đổi chỉ bổ sung comment tài liệu hóa JSDoc, không ảnh hưởng kiến trúc ADR |

## Duyệt (chỉ người duyệt ghi)

- **Navigator nghiệm thu DONE — 2026-10-19, review kết quả r2.** Đóng R1–R2; chỉ hai source file đổi comment + plan, AST 2/2 đồng nhất, mọi file khác giữ nguyên hash. Nội dung Retry-After/menu/timeout đã đúng thực tế; Failed Attempts được bổ sung. Không cần vòng agent mới.
- Bằng chứng r2: `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-19-jsdoc-result-r2\review.md`; `nav-01-r2-audit.txt` exit 0, Navigator tự chạy lint/format qua wrapper `nav-02-lint.txt`, `nav-03-format.txt` exit 0. Đã audit actual resume → check, formatter và AST. Kế thừa build/test/api/licenses Navigator r1 vì AST và đầu vào liên quan giữ nguyên; baseline test 29 file/482 tests pass. Không chạy lại toàn bộ 6 gate ở r2, không mutation/browser nhân tạo.
- Navigator tick DoD sau kiểm chứng; agent đã giữ REVIEW. Snapshot nghiệm thu `2026-10-19-jsdoc-done` được chốt riêng sau cập nhật này. Auth foundation vẫn REVIEW độc lập, không được đóng bởi task JSDoc.

### Lịch sử trả sửa r1 (đã đóng ở r2)

- Người duyệt: Navigator · Ngày: 2026-10-19 · Review kết quả r1.
- Đã tự chạy lại: 6/6 quality gate exit 0, 29 test files/482 tests pass; diff đúng 19 file comment-only, TypeScript AST thực thi đồng nhất 19/19, 134 khai báo có JSDoc/@param khớp; comment bảo mật/concurrency giữ nguyên. Đã audit transcript resume/formatter/AST/quality/check thực.
- Kết luận: **trả sửa, giữ REVIEW; chưa DONE**, DoD chưa tick. Review `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-19-jsdoc-result-r1\review.md`: R1 sửa mô tả Retry-After clamp, menu role filtering và timeout abort không đúng code; R2 ghi Failed Attempts khớp transcript. Không đổi logic/test/config/package/governance. Baseline trả sửa `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\snapshots\2026-10-19-jsdoc-result-r1-nav` phải COMPLETE trước resume; chỉ kiểm lại phần đổi, kế thừa quality còn hợp lệ theo review. Auth foundation REVIEW độc lập.
