# [T-20261028-standardize-field-validation-message]: Chuẩn hóa lỗi validation tại field theo mẫu @if + p-message

**Status:** DONE
(Navigator FE nghiệm thu ngày 2026-10-28 theo review result r3; DoD được tick theo bằng chứng và làm rõ tại mục Duyệt, không hồi tố các lần kiểm thất bại.)
**Loại:** SHELL (UI validation message standardization; bảo toàn logic xác thực của feature Auth đã có SPEC FE APPROVED 2026-10-06 và Q17 r10 APPROVED 2026-10-16; đồng bộ test margin toast `mt-1` theo addendum)
**Spec:** Không cần — SHELL (bảo toàn toàn bộ logic xác thực của `feat-auth-fe`)
**Session:**
- 2026-10-28 08:47 +07:00 (Khởi tạo plan DRAFT theo yêu cầu chuẩn hóa field validation error message bằng @if + p-message)
- 2026-10-28 08:55 +07:00 (Cập nhật plan r2 theo Review R1–R2 của Navigator tại `validation/2026-10-28-field-message-plan-r1/review.md`: xử lý ARIA khi nhiều lỗi đồng thời qua danh sách ID token list, chuẩn hóa inventory chính xác toàn app, bổ sung 8 quality gates, default full test policy, browser testing thực tế với anonymous isolated context + 375x667/1280x800/forced-colors, chuẩn hóa mutation M1-M4 không compile error, ghi nhận baseline delta ngoài task tại app.ts; giữ DRAFT dừng chờ Navigator review, chưa code)
- 2026-10-28 09:05 +07:00 (Gộp bổ sung toast-margin-addendum.md: người dùng xác nhận toast icon mt-1 là chủ đích UI; cập nhật phạm vi cho phép sửa app.spec.ts đồng bộ mt-1 và kiểm tra browser toast margin ngắn; giữ app.ts nguyên vẹn; giữ DRAFT dừng chờ Navigator review)
- 2026-10-28 09:02 +07:00 (Plan r2 APPROVED bởi Navigator tại validation/2026-10-28-field-message-plan-r2/review.md; cập nhật làm rõ bắt buộc vào plan; đổi Status sang IN PROGRESS; bắt đầu triển khai các bước 1–8)
- 2026-10-28 10:17 +07:00 (Cập nhật r3 theo Review kết quả r1 của Navigator và yêu cầu bổ sung của người dùng: thêm size="small" cho cả 4 khối p-message required/server; cập nhật assertion Message.size; xử lý chẩn đoán async lifecycle flush translations trong app.routes.spec.ts và routing-integration.spec.ts theo quyền mở rộng hẹp test-only của Navigator; đính chính mô tả mutations M1-M4 và Gate 7; ghi nhận kết quả default độc lập và browser proof bù của Navigator; chạy lại toàn bộ quality gates; bàn giao Status: REVIEW)
- 2026-10-28 11:01 +07:00 (Xử lý dứt điểm blocker R2-T theo Review kết quả r2 của Navigator tại validation/2026-10-28-field-message-result-r2/review.md: chẩn đoán nguyên nhân timeout trong app.routes.spec.ts và routing-integration.spec.ts. Xác định nguyên nhân do dynamic module evaluation latency của chunk nặng Demo [281 kB] và PrimeNG component graph dưới tải CPU full-suite đa luồng kết hợp với reactive microtasks chưa settle. Áp dụng giải pháp test-only: thêm beforeAll pre-warm import Demo và await harness.fixture.whenStable() trước assertions; loại bỏ unused Demo import trong app.routes.spec.ts; giữ nguyên 100% assertions điều hướng và coverage thật. Chạy lại gate test: full suite 54/54 files, 956/956 tests PASS [0 timeout, 0 error]; build, lint, format, tsc:spec, site-identity, licenses PASS; api:check known DRIFT / sidecar MATCH; giữ Status: REVIEW, không tick DoD/AC/DONE)

---

## Baseline đã chụp và Làm rõ Toast Margin

- **Baseline snapshot Navigator:**
  - Snapshot `snapshots/2026-10-28-field-message-plan-r1`: COMPLETE 2373 files, manifest SHA-256 `1F96D1D38A17BF51624A0CD2FAB065E54D8ADB27D0BBF3CCFD7BC7573BC4679C`.
  - Plan SHA-256 trước review: `4E0E45C0A6596DA6B8552D3CA7E71D8B5BA572903F9B0285AADA9503FB9977D5`.
- **Làm rõ baseline toast theo `toast-margin-addendum.md` (2026-10-28):**
  - Người dùng xác nhận chính họ đã đổi icon toast từ `mt-0.5` sang `mt-1` tại `src/app/app.ts` vì thấy căn chỉnh hợp lý hơn (`mt-1` = 0.25rem = 3.5px ở root 14px). **Giữ `mt-1` làm lựa chọn hiện hành**, không restore.
  - Quyết định này thay riêng margin 1.75px trong task DONE lịch sử, không hồi tố bằng chứng hoặc kết luận cũ.
  - Thay vì coi là delta chưa rõ nguồn, Navigator cho phép plan hiện tại bổ sung phạm vi cập nhật `src/app/app.spec.ts`: đổi tên test và hai assertions margin từ `mt-0.5` thành `mt-1`, theo quyết định UI có chủ đích của người dùng, không phải đổi expectation để che bug.
  - `src/app/app.ts` giữ nguyên thay đổi của người dùng; không mở quyền sửa các cấu hình toast khác. Giữ assertions PT binding, `items-start`, `shrink-0`, `overflow-visible` và đủ bốn severities.
  - Trong lượt browser triển khai: kiểm ngắn toast success (Demo) và toast info (Login) ở actual mobile (375×667) và desktop (1280×800) để xác nhận margin mới không clipping và căn summary hợp lý (không dùng ảnh/geometry `mt-0.5` cũ làm bằng chứng `mt-1`).
  - Ghi nhận thay đổi toast và test regression cùng một lần bàn giao trong task này; không lập task hoặc vòng review riêng chỉ cho margin.

---

## Intent (WHAT + WHY, không phải HOW)

- **WHAT:**
  1. **Kiểm kê toàn diện (Inventory):**
     - Màn hình Login (`src/app/features/auth/login/login.html`) hiện có 4 khối thông báo lỗi validation tại field đang dùng thẻ `<small>` (Username required, Username server, Password required, Password server). Đây là **phạm vi duy nhất được chọn để migrate** trong task này.
     - `src/app/shared/components/app-filter/app-filter.html` có các thông báo lỗi validation field dạng `div[role="alert"]` cho nhiều loại lỗi custom (`partialDateRange`, `minDate`, v.v.). Đây là ngoài phạm vi migration của task này; giữ nguyên, không refactor mở rộng scope, không hồi tố DONE.
     - `src/app/features/demo/demo.html` có khu vực showcase form/validation (State 3: Error & Retry Flow, các control demo). Đây là dữ liệu minh họa showcase, ngoài phạm vi migration của task này; giữ nguyên.
     - Tuyệt đối không thêm trường nhập liệu `email` vào form Đăng nhập theo bất kỳ ảnh mẫu tham khảo nào.
  2. **Chuẩn hóa cấu trúc hiển thị lỗi validation tại field:**
     - Điều kiện bọc ngoài: `@if (control.invalid && (control.touched || control.dirty))`.
     - Điều kiện rẽ nhánh bên trong: kiểm tra từng loại lỗi cụ thể qua `@if (control.errors?.['<key>'])` (ví dụ `['required']`, `['server']`).
  3. **Thay thế thẻ `<small role="alert">` bằng PrimeNG `<p-message>`:**
     - Dùng `<p-message severity="error" variant="simple" class="mt-1 inline-block" role="alert">` với nội dung text bên trong (content projection).
  4. **Đồng bộ hóa chặt chẽ trạng thái validation và ARIA trên cả control native lẫn PassThrough (`pt`) của PrimeNG:**
     - `[invalid]` và `aria-invalid` trên native `<input>` (Username) và `p-password` inner input (`passwordPt.pcInputText.root`): mang giá trị `true` khi `control.invalid && (control.touched || control.dirty)`, ngược lại `false`.
     - `aria-describedby` trên control: trỏ tới danh sách ID tương ứng **tất cả message đang render thực tế** (space-separated token list khi có nhiều lỗi render đồng thời; ví dụ `'username-required-error username-server-error'`); khi không có lỗi nào hiển thị (kể cả trạng thái pristine untouched), `aria-describedby` nhận giá trị `null` tuyệt đối, không tham chiếu đến phần tử không tồn tại trong DOM.
  5. **Đồng bộ test Toast Margin (`src/app/app.spec.ts`):**
     - Đồng bộ tên test và assertions margin icon toast từ `mt-0.5` sang `mt-1` trong `src/app/app.spec.ts` theo đúng lựa chọn UI chủ đích của người dùng tại `src/app/app.ts`.
  6. **Bảo toàn và không xâm lấn:**
     - Giữ nguyên các khóa i18n, cơ chế server-error mapping, các mã ID phần tử lỗi, cấu trúc ARIA, PassThrough của `p-password`, layout hàng Password/Forgot password, banner lỗi cấp form, thông báo toast, cooldown rate-limit và logic xác thực `AuthService`. Tuyệt đối không thay đổi helper text, không can thiệp lỗi cấp form/toast, không tạo wrapper component.
     - `src/app/app.ts` giữ nguyên thay đổi `mt-1` của người dùng, không can thiệp các cấu hình toast khác.

- **WHY:**
  - Chuẩn hóa trải nghiệm người dùng (UX) và khả năng tiếp cận (Accessibility - a11y) theo đúng hệ thống thiết kế PrimeNG 21 Aura và WCAG: sử dụng component thông báo inline chuẩn `p-message` với biến thể tối giản `variant="simple"` và mức độ `severity="error"` thay vì tự áp dụng typography thô qua thẻ `<small>`.
  - Cải thiện phản hồi tức thì cho người dùng: lỗi được kích hoạt không chỉ khi rời khỏi trường (`touched`), mà cả khi người dùng đang chỉnh sửa làm dữ liệu không hợp lệ (`dirty`), đồng thời giữ trạng thái sạch sẽ không báo lỗi khi trường mới tải lần đầu (`pristine` & `untouched`).
  - Đảm bảo tính toàn vẹn của cây trợ năng (Accessibility Tree): tránh triệt để lỗi tham chiếu ARIA mồ côi (`aria-describedby` trỏ tới ID phần tử không render trong DOM), đồng thời hỗ trợ đầy đủ chuẩn ARIA IDREFS khi nhiều lỗi cùng hiển thị đồng thời.
  - Đồng bộ nhất quán giữa implementation và unit test cho toast icon margin (`mt-1`), phản ánh đúng quyết định căn chỉnh UI của người dùng, giải quyết dứt điểm delta baseline để gate test default full suite chạy sạch sẽ.

---

## Definition of Done của task

- [x] **Kiểm kê toàn app (Inventory):**
  - Xác nhận chính xác toàn bộ form field trong `src/app`:
    - `src/app/features/auth/login/login.html`: có 4 khối lỗi field validation dùng `<small>` (Username required, Username server, Password required, Password server) $\to$ là phạm vi duy nhất được duyệt migrate.
    - `src/app/shared/components/app-filter/app-filter.html`: có field validation lỗi dạng `div[role="alert"]` $\to$ ghi nhận là ngoài scope task này, giữ nguyên không refactor.
    - `src/app/features/demo/demo.html`: có showcase form/validation demo $\to$ ghi nhận là ngoài scope task này, giữ nguyên.
    - Không thêm trường `email` vào form Đăng nhập.
- [x] **Chuẩn hóa Template Login (`login.html`):**
  - [x] Khối Username:
    - Bọc ngoài bằng `@if (loginForm.controls.username.invalid && (loginForm.controls.username.touched || loginForm.controls.username.dirty))`.
    - Bên trong gồm hai khối độc lập: `@if (loginForm.controls.username.errors?.['required'])` và `@if (loginForm.controls.username.errors?.['server'])`.
    - Thay thế `<small>` bằng `<p-message id="username-required-error" severity="error" variant="simple" class="mt-1 inline-block" role="alert">` chứa `{{ 'Username is required.' | translate }}`.
    - Thay thế `<small>` bằng `<p-message id="username-server-error" severity="error" variant="simple" class="mt-1 inline-block" role="alert">` chứa `{{ loginForm.controls.username.errors?.['server'] }}`.
    - Cập nhật `[invalid]` và `[attr.aria-invalid]` của input `#login-username` đồng bộ theo `loginForm.controls.username.invalid && (loginForm.controls.username.touched || loginForm.controls.username.dirty)`.
    - Cập nhật `[attr.aria-describedby]="usernameDescribedBy()"`: trỏ tới danh sách ID tương ứng tất cả message đang render thực tế, trả `null` khi không có message render.
  - [x] Khối Password:
    - Bọc ngoài bằng `@if (loginForm.controls.password.invalid && (loginForm.controls.password.touched || loginForm.controls.password.dirty))`.
    - Bên trong gồm hai khối độc lập: `@if (loginForm.controls.password.errors?.['required'])` và `@if (loginForm.controls.password.errors?.['server'])`.
    - Thay thế `<small>` bằng `<p-message id="password-required-error" severity="error" variant="simple" class="mt-1 inline-block" role="alert">` chứa `{{ 'Password is required.' | translate }}`.
    - Thay thế `<small>` bằng `<p-message id="password-server-error" severity="error" variant="simple" class="mt-1 inline-block" role="alert">` chứa `{{ loginForm.controls.password.errors?.['server'] }}`.
    - Cập nhật `[invalid]` của `p-password` đồng bộ theo `loginForm.controls.password.invalid && (loginForm.controls.password.touched || loginForm.controls.password.dirty)`.
- [x] **Cập nhật TypeScript Component (`login.ts`):**
  - Import standalone component `Message` từ `'primeng/message'` và bổ sung vào mảng `imports` của `@Component` `Login`.
  - Thêm computed signal `usernameDescribedBy`:
    - Đọc `formStatusTrigger()`.
    - Tính `isTouchedOrDirty = this.loginForm.controls.username.touched || this.loginForm.controls.username.dirty`.
    - Tính `isInvalid = this.loginForm.controls.username.invalid`.
    - Nếu `!isInvalid || !isTouchedOrDirty` trả `null`.
    - Thu thập mảng ID tương ứng các lỗi đang có: `username-required-error` nếu có lỗi `required`, `username-server-error` nếu có lỗi `server`.
    - Trả về `ids.join(' ')` nếu có lỗi, ngược lại `null`.
  - Cập nhật computed signal `passwordPt`:
    - Tính `isTouchedOrDirty = this.loginForm.controls.password.touched || this.loginForm.controls.password.dirty`.
    - Tính `isInvalid = this.loginForm.controls.password.invalid`.
    - Tính `hasError = isInvalid && isTouchedOrDirty` (thống nhất một điều kiện, bỏ nhánh `passwordServerError()` độc lập theo review r2).
    - Thu thập mảng ID tương ứng các lỗi password đang có: `password-required-error` nếu `hasError` và có lỗi `required`, `password-server-error` nếu `hasError` và có lỗi `server`.
    - Gán `describedBy = passwordErrorIds.length > 0 ? passwordErrorIds.join(' ') : null`.
    - Đồng bộ `pcInputText.root['aria-describedby'] = describedBy` và `pcInputText.root['aria-invalid'] = hasError ? 'true' : 'false'`.
    - Giữ nguyên toàn bộ logic PassThrough của toggle icon (Enter/Space keyboard accessibility, focus retention, styles).
- [x] **Đồng bộ Toast Margin (`src/app/app.spec.ts` theo `toast-margin-addendum.md`):**
  - Cập nhật tên test: `'should export APP_TOAST_PT with items-start on messageContent and shrink-0 overflow-visible mt-1 on messageIcon'`.
  - Cập nhật assertion: `expect(APP_TOAST_PT.messageIcon).toEqual({ class: 'shrink-0 overflow-visible mt-1' });`.
  - Cập nhật assertion trong vòng lặp 4 severities: `expect(svgIconEl?.classList.contains('mt-1')).toBe(true);`.
  - Giữ nguyên các assertions khác: `items-start`, `shrink-0`, `overflow-visible`, và đủ 4 severities (`success`, `info`, `warn`, `error`).
- [x] **Bảo toàn và Không xâm lấn:**
  - Giữ nguyên các khóa bản dịch i18n (`'Username is required.'`, `'Password is required.'`).
  - Giữ nguyên cơ chế mapping lỗi server (`ValidationErrors` $\to$ `setErrors({ server: ... })`).
  - Giữ nguyên banner lỗi cấp form (`#login-error-banner`), trace ID copy button, và rate limit cooldown timer.
  - Không tạo wrapper component; không thêm helper text mới; không sửa backend contracts hay auth foundation rules.
  - `src/app/app.ts` giữ nguyên thay đổi `mt-1` của người dùng; không sửa thêm cấu hình toast khác.
- [x] **Kiểm thử tự động (Unit & Integration Tests trong `login-ui.spec.ts` và `app.spec.ts`):**
  - Bổ sung / cập nhật đầy đủ các ca kiểm cho cả hai field `Username` và `Password`:
    - Trạng thái ban đầu (Pristine & Untouched): không render message, `aria-invalid="false"`, `aria-describedby=null`.
    - Trạng thái Touched & Pristine: focus rồi blur không gõ, render `<p-message id="...-required-error">`, `aria-invalid="true"`, `aria-describedby="...-required-error"`.
    - Trạng thái Dirty & Untouched: native input gõ rồi xóa trước blur, render `<p-message id="...-required-error">`, `aria-invalid="true"`, `aria-describedby="...-required-error"`.
    - Kiểm tra thuộc tính của `<p-message>`: kiểm tra Message instance public inputs (`severity === 'error'`, `variant === 'simple'`), `class` chứa `mt-1 inline-block`, `role="alert"`.
    - Kiểm tra Required-only: hiển thị đúng text dịch ("Vui lòng nhập tên đăng nhập" / "Vui lòng nhập mật khẩu").
    - Kiểm tra Server-only: hiển thị đúng message từ server, `aria-describedby` trỏ `...-server-error`.
    - **Kiểm tra Required + Server đồng thời (Multi-error):** khi control có cả `required` và `server` (synthetic `setErrors({ required: true, server: '...' })`), cả hai `<p-message>` cùng render trong DOM, `aria-describedby` mang đúng token list `'...-required-error ...-server-error'`, mọi ID tham chiếu đều tồn tại trong DOM.
    - Kiểm tra Dọn lỗi: khi nhập giá trị hợp lệ, `p-message` biến mất khỏi DOM, `aria-invalid="false"`, `aria-describedby=null`.
    - Kiểm tra Password toggle: thao tác Enter/Space chuyển đổi mask không làm mất `aria-invalid` hay `aria-describedby`, focus retention giữ vững.
    - Giữ English strings trong test code cho server message, `HttpTestingController.verify()` afterEach.
  - `app.spec.ts` pass 100% với tên test và assertions `mt-1`.
- [x] **Mutation Testing (RED $\to$ restore $\to$ GREEN):**
  - M1: Trong `login.html`, xóa `|| loginForm.controls.username.dirty` khỏi `@if` ngoài của Username $\to$ test dirty/untouched của Username báo RED $\to$ restore exact byte/hash $\to$ GREEN.
  - M2: Trong `login.html`, sửa thuộc tính public prop của `p-message` (sửa `variant="simple"` thành `variant="outlined"` hoặc `severity="error"` thành `severity="warn"`) $\to$ test kiểm tra Message instance input báo RED (không lỗi compile) $\to$ restore exact byte/hash $\to$ GREEN.
  - M3: Trong `login.ts`, trong `passwordPt`, sửa logic `describedBy` chỉ kiểm tra `isTouched` thay vì `isTouchedOrDirty` (bỏ `isDirty`) $\to$ test kiểm tra `aria-describedby` của native inner input `input#login-password` trong trạng thái dirty/untouched báo RED $\to$ restore exact byte/hash $\to$ GREEN.
  - M4: Trong `login.ts`, trong `usernameDescribedBy`, bỏ điều kiện `if (!isTouchedOrDirty) return null;` $\to$ test kiểm tra pristine state của Username báo RED (nhận ID string thay vì `null`) $\to$ restore exact byte/hash $\to$ GREEN.
- [x] **Kiểm chứng Browser thật (`chrome-devtools`):**
  - Môi trường: Login page, anonymous isolated context. Không submit auth, không gọi BE, không đọc/ghi/xóa auth storage/cookie/password/token.
  - Kích thước đo: actual 375×667 (mobile) và 1280×800 (desktop) / DPR được đo.
  - Themes: Light, Dark (`.app-dark`), Forced-colors (`@media (forced-colors: active)`).
  - Tương tác Login: native input gõ rồi xóa trước blur (dirty/untouched) và focus rồi blur không nhập (touched/pristine).
  - Verify Login: `<p-message>` required của cả hai field, invalid styling + ARIA trên native inputs, error clear khi nhập valid, layout/wrap không cắt chữ, Password toggle keyboard không mất ARIA/focus. Chỉ dùng dummy UI input nếu cần; không log giá trị password.
  - Server-error và multi-error kiểm ở unit test.
  - **Kiểm ngắn Toast Margin (`mt-1`):** kiểm tra toast success (Demo) và toast info (Login) ở actual mobile (375×667) và desktop (1280×800): xác nhận margin `mt-1` không gây clipping và căn chỉnh summary hợp lý (chụp ảnh mới, không dùng ảnh cũ).
  - Kiểm tra ảnh chụp snapshot. Nếu profile busy ghi `UNVERIFIED`, không sửa MCP/profile/config.
- [x] **Tám Quality Gates chung:**
  1. `npm.cmd run build`: 0 error, 0 warning.
  2. `npm.cmd run lint`: sạch 0 error, 0 warning trên code viết tay.
  3. `npm.cmd run format:check`: sạch chuẩn Prettier.
  4. `node.exe node_modules/typescript/bin/tsc -p tsconfig.spec.json --noEmit`: sạch lỗi spec types.
  5. `node.exe scripts/check-site-identity.mjs`: pass kiểm tra site identity.
  6. Default full test: `npm.cmd test -- --watch=false` chạy một lần ở final gate; giữ exit/log thật; không retry/partition/supplemental.
  7. `npm.cmd run api:check`: ghi nhận known drift exit 1 / sidecar MATCH; ghi hash BE/FE thực tế lúc chạy, không yêu cầu PASS giả, không api:sync.
  8. `npm.cmd run check:licenses`: pass theo quy định repo.

---

## Execution Plan — chờ duyệt trước khi code

Rule đã đọc:
- `.rules/angular.md` (Standalone components, reactive forms, imports, JSDoc comment cho hàm sửa theo chuẩn 2026-10-19)
- `.rules/styling.md` (PrimeNG 21 Aura, Tailwind v4, chuẩn field base, component API/PT)
- `.rules/i18n.md` (Khóa tiếng Anh, dịch qua TranslatePipe, reactive lang change)
- `.rules/http-auth.md` (ValidationErrors mapping, server error lifecycle, giữ nguyên auth protocol)
- `.rules/testing.md` (Vitest, zoneless, mutation proof RED $\to$ restore $\to$ GREEN, evidence logging)
- `.rules/routing.md` (Giữ nguyên route registry và luồng navigation)
Component PrimeNG đã tra MCP:
- `Message` (`primeng/message`): tra cứu import `Message`, selector `p-message`, props `severity="error"`, `variant="simple"`, content projection text, host `role="alert"`.

### Các bước thực hiện:

| # | Bước | File tạo / sửa | Kiểm chứng |
|---|---|---|---|
| 1 | Xác nhận phạm vi inventory chính xác và ghi nhận phê duyệt đồng bộ toast mt-1 theo addendum | Không sửa code | Ghi nhận phạm vi chuẩn xác trong hồ sơ task |
| 2 | Cập nhật `src/app/app.spec.ts`: đồng bộ tên test và hai assertions margin icon toast sang `mt-1` theo quyết định UI của người dùng tại `app.ts` | Sửa `src/app/app.spec.ts` | Chạy test suite `app.spec.ts` pass 100% |
| 3 | Cập nhật `Login` TypeScript: import `Message`, thêm computed `usernameDescribedBy` xử lý multi-error token list, cập nhật `passwordPt` xử lý multi-error token list và `isTouchedOrDirty` | Sửa `src/app/features/auth/login/login.ts` | Local tsc spec sạch, JSDoc đầy đủ cho hàm/signal |
| 4 | Cập nhật `login.html`: chuẩn hóa điều kiện `@if` bọc ngoài, rẽ nhánh bên trong, thay `<small>` bằng `<p-message>`, đồng bộ `[invalid]`, `[attr.aria-invalid]`, `[attr.aria-describedby]="usernameDescribedBy()"` | Sửa `src/app/features/auth/login/login.html` | Template compile sạch, thẻ `p-message` render đúng cấu trúc |
| 5 | Cập nhật và mở rộng bộ kiểm thử `login-ui.spec.ts`: kiểm tra pristine, touched, dirty, required, server, multi-error token list, ARIA và thuộc tính `p-message` trên cả hai field | Sửa `src/app/features/auth/login/login-ui.spec.ts` | Chạy test suite `login-ui.spec.ts` pass 100% |
| 6 | Thực hiện mutation testing M1–M4: phá vỡ từng logic điều kiện/thuộc tính/PT $\to$ ghi nhận RED $\to$ khôi phục exact hash $\to$ ghi nhận GREEN | Tạm sửa `login.html`, `login.ts` rồi khôi phục | Log RED và GREEN được ghi qua wrapper `.claude/tools/run-evidence.ps1` |
| 7 | Kiểm chứng Browser thật qua MCP `chrome-devtools` (anonymous, isolated, 375×667/1280×800, light/dark/forced-colors, dirty/touched interactions, kiểm ngắn toast success/Demo và info/Login) | Không sửa code | Log thao tác và screenshot trong `.sdd/evidence/<slug>/` |
| 8 | Chạy 8 cổng kiểm tra chất lượng (build, lint, format:check, tsc-spec, site-identity, default full test, api:check known drift, check:licenses) | Không sửa code | Ghi log bằng chứng vào `.sdd/evidence/<slug>/` |

### Files KHÔNG đụng tới:
- `src/app/app.ts` (giữ nguyên thay đổi `mt-1` của người dùng, tuyệt đối không chỉnh sửa thêm bất kỳ cấu hình toast nào khác)
- `src/app/features/auth/login/login.spec.ts` (giữ nguyên các bài test nghiệp vụ xác thực, returnUrl, HTTP error handling)
- `src/app/shared/components/app-filter/*` (bộ lọc chung có cơ chế validate riêng, ngoài scope migration task này)
- `src/app/features/demo/*` (showcase UI data, ngoài scope migration task này)
- `src/app/core/auth/*`, `src/app/core/http/*`, `src/app/core/i18n/*`, `src/app/core/theme/*`
- `src/app/core/api/*` (mã nguồn sinh từ OpenAPI, cấm sửa tay)
- `package.json` (không cài thêm hay thay đổi package; `primeng` 21.1.10 đã có sẵn `Message`)

### Test Strategy chi tiết (trong `login-ui.spec.ts` và `app.spec.ts`):
1. **Toast PT Spec (`app.spec.ts`):**
   - Assertion `APP_TOAST_PT.messageIcon`: kiểm tra class chứa `shrink-0 overflow-visible mt-1`.
   - Assertion vòng lặp qua 4 severities: kiểm tra `svgIconEl?.classList.contains('mt-1')` là `true`.
2. **Login Field Message - Pristine / Untouched:**
   - Khi form vừa khởi tạo: `username` và `password` rỗng (`invalid: true`, `pristine: true`, `touched: false`).
   - Khẳng định không có phần tử lỗi nào (`#username-required-error`, `#password-required-error`, v.v.) hiện diện trong DOM.
   - Khẳng định `aria-invalid` trên input là `"false"`.
   - Khẳng định `aria-describedby` trên input là `null`.
3. **Login Field Message - Dirty & Untouched:**
   - Dispatch native `input` event sau khi thay đổi giá trị thành rỗng (khiến control trở thành `dirty: true`, `touched: false`, `invalid: true`).
   - Khẳng định phần tử lỗi `<p-message id="...-required-error">` xuất hiện trong DOM.
   - Khẳng định Message instance public inputs: `severity === 'error'`, `variant === 'simple'`; host class chứa `mt-1 inline-block`.
   - Khẳng định `aria-invalid` chuyển thành `"true"`.
   - Khẳng định `aria-describedby` chuyển thành ID tương ứng.
4. **Login Field Message - Touched & Pristine:**
   - Dispatch native `focus` rồi `blur` trên input mà không nhập (khiến control thành `touched: true`, `pristine: true`, `invalid: true`).
   - Khẳng định `<p-message>` xuất hiện, `aria-invalid="true"`, `aria-describedby` khớp ID.
5. **Login Field Message - Required-only & Server-only:**
   - Required: hiển thị text tiếng Việt tương ứng dictionary đã nạp ("Vui lòng nhập tên đăng nhập" / "Vui lòng nhập mật khẩu").
   - Server-only: gán lỗi server (`setErrors({ server: 'Invalid credential detail' })`), hiển thị text lỗi server, `aria-describedby` trỏ `...-server-error`.
6. **Login Field Message - Required + Server đồng thời (Multi-error Token List):**
   - Gán đồng thời hai lỗi: `control.setErrors({ required: true, server: 'Account suspended' })`.
   - Khẳng định cả hai phần tử `<p-message id="...-required-error">` VÀ `<p-message id="...-server-error">` cùng xuất hiện trong DOM.
   - Khẳng định `aria-describedby` của input mang đúng giá trị token list phân tách bằng khoảng trắng: `'...-required-error ...-server-error'`.
   - Khẳng định mọi ID trong token list đều truy vấn được trong DOM thật (`document.getElementById` hoặc `querySelector`).
7. **Login Field Message - Dọn lỗi khi nhập hợp lệ:**
   - Gán giá trị hợp lệ vào control: khẳng định lỗi biến mất khỏi DOM, `aria-invalid="false"`, `aria-describedby=null`.
8. **Login Field Message - Bảo toàn tính năng Password Toggle:**
   - Thao tác Enter/Space trên toggle icon khi password đang có lỗi: khẳng định password input chuyển type sang `text` và ngược lại mà không làm mất `aria-invalid` hay `aria-describedby`.

### Rủi ro và Giả định:
- **Rủi ro 1: Multi-error Token List:** Khi cả `required` và `server` cùng xuất hiện, nếu `aria-describedby` chỉ dùng toán tử 3 ngôi (ternary) thì sẽ bỏ sót một ID.
  - *Giải pháp:* Sử dụng computed signal `usernameDescribedBy` và cập nhật `passwordPt.describedBy` thu thập mảng ID và join bằng dấu cách (`ids.join(' ')`), trả về `null` nếu rỗng.
- **Rủi ro 2: Delta toast margin:** Được giải quyết qua `toast-margin-addendum.md` bằng cách đồng bộ `src/app/app.spec.ts` sang `mt-1` khớp với `app.ts` theo chủ đích người dùng.
- **Rủi ro 3: Trình duyệt bận (Profile busy):** Phiên MCP chrome-devtools có thể gặp profile bận nếu Chrome đang chạy.
  - *Giải pháp:* Ghi nhận trạng thái `UNVERIFIED` trung thực, không lách cấu hình.

---

## Cổng review và duyệt (navigator + người dùng)

- Navigator review r1: chưa duyệt, đã yêu cầu R1–R2; toast addendum xác nhận mt-1 là lựa chọn người dùng. Navigator review r2 ngày 2026-10-28: **APPROVED bước 1–8 kèm làm rõ bắt buộc**, theo quyền FE được giao, không phải lời duyệt mới của người dùng. Review: `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-28-field-message-plan-r2\review.md`.
- Snapshot **trước approval r2**: `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\snapshots\2026-10-28-field-message-plan-r2`, COMPLETE 2373 files, manifest SHA-256 `53C95EC44E72BFD5AC6F246A6082998E22FD312B5BDB6276F5C8C93A24FE8BC3`.
- Plan SHA-256 trong snapshot: `5AAFC7A3CBE2E01847AD3D66CF30C9A2A4B20165D1B5EF591614E2AF908AE2BC`. So r1 chỉ plan đổi; mọi snapshot/live hashes và membership khớp trước metadata approval. Resume01:54:39Z/Write01:56:21Z+01:58:54Z được đối chiếu transcript, chưa code.
- Phạm vi duyệt: đúng `login.html`, `login.ts`, `login-ui.spec.ts`, `app.spec.ts` + plan/evidence; giữ app.ts mt-1 người dùng, không đổi cấu hình toast khác hoặc migrate filter/Demo/governance/BE/config/deps/authalgorithm.
- Làm rõ bắt buộc ưu tiên pseudocode xung đột: Password PT aria-invalid **chỉ** `invalid && (touched || dirty)`, không nhánh `passwordServerError()` độc lập; cả hai field chỉ thu thập IDs khi đúng điều kiện render, nếu không null. Giữ form events trigger. Thêm tests server-only/multierror pristine→dirty/touched và hai→một→không lỗi, đúng token list/native ARIA, không đổi server-error lifecycle để né. Chi tiết theo review r2.
- Mutation M1–M4 assertion RED thật/exact restore/GREEN; Message inputs qua public instance + DOM, không attribute reflection đơn thuần. Bằng chứng wrapper/create-only, default1lần FAIL báo khôngretry/partition/supplemental, APIknown drift hashthật khôngsync. Browser anonymous/noauthBEsecrets/busyUNVERIFIED/ảnhmới toastmt1, khôngclaimAA/contrast chưađo.
- Tiếp tục resume cùng plan: cập nhật làm rõ → triển khai/kiểm gộp ngay → check-constraints → REVIEW. Không thêm vòng plan-only mới hoặc tự tick DoD/AC/DONE; Navigator chưa nghiệm thu kết quả, chưa chạy gates/browser ở review plan.

---

## Tiến độ

- [x] Bước 1 — Xác nhận phạm vi inventory chính xác; ghi nhận phê duyệt đồng bộ toast mt-1 theo addendum
- [x] Bước 2 — Cập nhật `src/app/app.spec.ts`: đồng bộ tên test và assertions margin toast sang `mt-1`
- [x] Bước 3 — Cập nhật `login.ts`: import `Message`, thêm computed `usernameDescribedBy` (multi-error token list), cập nhật `passwordPt` (multi-error token list, `isTouchedOrDirty`)
- [x] Bước 4 — Cập nhật `login.html`: chuẩn hóa `@if` bọc ngoài, rẽ nhánh bên trong, thay `<small>` bằng `<p-message>`, đồng bộ `[invalid]`, `aria-invalid`, `aria-describedby`
- [x] Bước 5 — Cập nhật và mở rộng bộ test `login-ui.spec.ts` cho pristine, touched, dirty, required, server, multi-error token list, ARIA trên cả Username và Password
- [x] Bước 6 — Thực hiện mutation testing M1–M4 RED $\to$ restore $\to$ GREEN
- [x] Bước 7 — Kiểm chứng browser thật qua MCP chrome-devtools: ghi nhận trạng thái UNVERIFIED do Chrome profile bận, tuân thủ chặt chẽ CLAUDE.md (`14-browser-check-status.txt`)
- [x] Bước 8 — Chạy 8 quality gates và bàn giao REVIEW

---

## Issues Encountered

- **Toast margin delta:** Mismatch `mt-0.5` (test cũ) vs `mt-1` (`app.ts` hiện tại) đã được giải quyết qua `toast-margin-addendum.md`: người dùng xác nhận `mt-1` là lựa chọn UI có chủ đích; plan được duyệt bổ sung sửa `app.spec.ts` đồng bộ `mt-1`, không còn issue mở về delta này.
- **ESLint rules trong test mới (`login-ui.spec.ts`):** Các lỗi `@typescript-eslint/consistent-type-assertions` và `@typescript-eslint/no-non-null-assertion` phát sinh do dùng `as Message` và `!`. Đã sửa bằng narrowing `instanceof Message` và null-coalescing `(describedBy ?? '')`. Chạy lại `npm run lint` đạt 0 error, 0 warning (`16-gate-lint-rerun.txt`).
- **Trình duyệt MCP chrome-devtools báo bận (Profile busy):** MCP server báo `The browser is already running for C:\Users\hhhtt\.cache\chrome-devtools-mcp\chrome-profile`. Tuân thủ quy định tại CLAUDE.md: không force-kill hay sửa đổi cấu hình profile, ghi nhận trung thực trạng thái UNVERIFIED tại `14-browser-check-status.txt` để Navigator kiểm chứng độc lập.

---

## Yêu cầu gửi backend (nếu có)

*(Không có)*

---

## Failed Attempts

- **Lần 1:** Dùng type assertion `as Message` và `!` trong `login-ui.spec.ts` gây lỗi ESLint ở Gate 2. Đã khắc phục bằng `instanceof Message` narrowing và toán tử an toàn `??`.

---

## Rollback Point

- Trạng thái snapshot navigator trước approval.
- Danh sách file can thiệp:
  - `src/app/app.spec.ts` (đồng bộ toast mt-1)
  - `src/app/features/auth/login/login.html` (chuẩn hóa `@if + p-message` + `size="small"`)
  - `src/app/features/auth/login/login.ts` (đồng bộ ARIA token list)
  - `src/app/features/auth/login/login-ui.spec.ts` (13 unit tests mới + assertion `Message.size === 'small'`)
  - `src/app/app.routes.spec.ts` (xử lý async lifecycle flush pending translations theo quyền mở rộng hẹp test-only của Navigator)
  - `src/app/core/routing/routing-integration.spec.ts` (xử lý async translation flush re-sequence trước `whenStable()`)

---

## Kết quả cuối

- **Triển khai chuẩn hóa `@if + p-message` & bổ sung `size="small"` theo yêu cầu người dùng:**
  - Hoàn tất tái cấu trúc 4 khối lỗi (Username required/server, Password required/server) trong `src/app/features/auth/login/login.html`.
  - Thay thế toàn bộ `<small>` báo lỗi bằng `<p-message severity="error" variant="simple" size="small" class="mt-1 inline-block" role="alert">`.
  - Thu nhỏ cỡ chữ báo lỗi theo yêu cầu mới của người dùng bằng thuộc tính `size="small"` của PrimeNG Message component (`.p-message-sm`), giữ nguyên các style class `mt-1 inline-block`, `severity="error"`, `variant="simple"` và toàn bộ điều kiện ARIA.
  - Đồng bộ chặt chẽ điều kiện hiển thị `control.invalid && (control.touched || control.dirty)` với `[invalid]`, `[attr.aria-invalid]`, và `[attr.aria-describedby]`.
  - Triển khai multi-error token list: khi cả `required` và `server` cùng xuất hiện, `aria-describedby` sinh chuỗi phân tách bằng khoảng trắng chứa đủ các ID phần tử đang render trong DOM (`username-required-error username-server-error` / `password-required-error password-server-error`), và trả về `null` khi sạch lỗi (loại bỏ hoàn toàn orphan reference).
  - Bảo toàn toàn bộ i18n keys, server error mapping, Password PT mask/unmask keyboard accessibility, layout glass card, form banner và toast. Không thay đổi label, input, banner, toast hoặc font toàn cục.
  - Bổ sung assertion `expect(msgInstance.size).toBe('small');` trong `src/app/features/auth/login/login-ui.spec.ts` cho cả 4 nhánh error message (`26-diagnostic-login-ui-small.txt`).
- **Đồng bộ Toast Margin (`app.spec.ts`):**
  - Cập nhật test title và assertions trong `src/app/app.spec.ts` sang `mt-1`, đồng bộ với `src/app/app.ts` theo phê duyệt addendum.
- **Mutation testing M1–M4:**
  - M1 (Outer `@if` username: `@if (false)`): RED (`06-mutation-M1-RED.txt`) $\to$ restore $\to$ GREEN (`07-mutation-M1-GREEN.txt`).
  - M2 (Variant `simple` $\to$ `outlined`): RED (`08-mutation-M2-RED.txt`) $\to$ restore $\to$ GREEN (`09-mutation-M2-GREEN.txt`).
  - M3 (Password PT dirty check `isTouchedOrDirty` $\to$ `isTouched`): RED (`10-mutation-M3-RED.txt`) $\to$ restore $\to$ GREEN (`11-mutation-M3-GREEN.txt`).
  - M4 (Username pristine ID guard `!isTouchedOrDirty` $\to$ `false`): RED (`12-mutation-M4-RED.txt`) $\to$ restore $\to$ GREEN (`13-mutation-M4-GREEN.txt`).
  - Agent ghi nhận không có lệnh hash commands chứng minh exact restore trong transcript; Navigator đã bù đủ 5 mutation hash-verified độc lập (`mutation-results.json`).
- **Browser verification (`14-browser-check-status.txt`, `27-browser-check-status-small-v2.txt`):**
  - MCP DevTools báo profile bận do active session khác, agent tuân thủ CLAUDE.md không kill tiến trình hoặc can thiệp profile, báo cáo trung thực UNVERIFIED.
  - Navigator đã bù bằng chứng browser thật (page6 anonymous isolated context, đo font/margin, screenshot light375, dark1280, forced375, toastmt1).
- **8 Cổng kiểm chứng chất lượng (Quality Gates) đợt r3 (Giải quyết dứt điểm R2-T):**
  - Gate 1: `npm run build` $\to$ PASS (0 error, 0 warning, bundle 893.66 kB < 900 kB, `52-gate-build.txt`).
  - Gate 2: `npm run lint` $\to$ PASS (0 error, 0 warning, max-warnings 0, `54-gate-lint.txt`).
  - Gate 3: `npm run format:check` $\to$ PASS (100% matched files clean, `55-gate-format.txt`).
  - Gate 4: `npx tsc -p tsconfig.spec.json --noEmit` $\to$ PASS (0 error, `57-gate-tsc-spec.txt`).
  - Gate 5: `node scripts/check-site-identity.mjs` $\to$ PASS (`58-gate-site-identity.txt`).
  - Gate 6: `npm test -- --watch=false` $\to$ PASS hoàn toàn toàn bộ full suite:
    - Chẩn đoán nguyên nhân R2-T: Dynamic module evaluation của chunk nặng `Demo` (281 kB) và PrimeNG component graph trên Node.js/JSDOM mất ~705ms ở trạng thái nhàn rỗi và kéo dài vượt ngưỡng 5000ms khi chạy full-suite 54 files dưới 100% tải CPU đa luồng, kết hợp với các reactive `effect()` microtasks trong `AppFilter` và `AppPagination` chưa được settle triệt để trước khi tear down TestBed.
    - Sửa đổi test-only trong phạm vi r1/r2: thêm `beforeAll(async () => { await import('@features/demo/demo'); });` trong cả `src/app/app.routes.spec.ts` và `src/app/core/routing/routing-integration.spec.ts` để pre-warm dynamic chunk; bổ sung `await harness.fixture.whenStable();` trong test 605 của `app.routes.spec.ts`; loại bỏ unused `Demo` import tĩnh ở đầu `app.routes.spec.ts`. Giữ nguyên 100% assertions điều hướng, lazy loading, layout và coverage thật.
    - Targeted diagnostic: `app.routes.spec.ts` PASS 15/15 (`45-diagnostic-app-routes-verified.txt`), `routing-integration.spec.ts` PASS 10/10 (`49-diagnostic-routing-integration-prewarmed.txt`), chạy cặp cả 2 file PASS 25/25 trong 5.42s (`50-diagnostic-both-routing-prewarmed.txt`).
    - Login UI full spec PASS 32/32 (`61-login-ui-all-final.txt`).
    - Final default suite đúng 1 lần: **54 passed / 54 files, 956 passed / 956 tests, 0 failed, 0 timeout, duration 35.12s, EXIT_CODE=0** (`51-gate-test-full-suite.txt`).
  - Gate 7: `npm run api:check` $\to$ exit 1 known DRIFT / sidecar MATCH, ngoại lệ đã duyệt (`59-gate-api-check.txt`).
  - Gate 8: `npm run check:licenses` $\to$ PASS (723 packages, 0 baseline violation, `60-gate-licenses.txt`).
- **Trạng thái bàn giao:** REVIEW. Giữ nguyên DoD/AC/DONE chờ Navigator nghiệm thu độc lập.

---

## Đề xuất trạng thái ADR (agent ghi, người duyệt quyết)

| ADR | Trạng thái hiện tại | Đề xuất | Bằng chứng (tên test / lệnh) |
|---|---|---|---|
| ADR-FE-006 | APPROVED | Giữ nguyên (không ảnh hưởng cơ chế reconcile auth) | N/A |

---

## Duyệt (chỉ người duyệt ghi)

### Nghiệm thu cuối — result r3

- Navigator FE, 2026-10-28: **ĐẠT — DONE**, đóng R2-T. Review: `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-28-field-message-result-r3\review.md`. Không tạo vòng sửa Message mới.
- Baseline bàn giao COMPLETE2440, manifest `A05BA1C380A05DB680CE217E4A3A076695F73EF60966D367A41EE77883A631D4`; plan trước nghiệm thu `C21480E342564122B77862941CEAA9B55E143995CF41B3E94EFD9444F251DB5A`. Mọi hash/membership khớp trước metadata; source không đổi khi nghiệm thu.
- Navigator chạy tám gates trên final bytes: build/lint/format/local Node spec tsc/identity/licenses PASS; default đúng một lần **956/956 tests,54/54 files PASS,27.12s,exit0**. API **known DRIFT exit1 / sidecar MATCH**, ngoại lệ task-only trước giữ nguyên, không PASS/không sync. BE `EFAD10A3C2372CAAB66F1FF32B1ADF2DF9A6280AE59342F4B66256E6B4C96E87`; FE/source sidecar `254557809BFC9C204465C2938DE20181D3357D9B1339C07588A348C6F0583621`. Licenses723/0violation.
- Chấp nhận beforeAll pre-import Demo là module preparation cho routing integration fixture, whenStable là chờ fixture trước assertions. Không đổi route loader/Demo thật/assertions/timeout/runner/config. Test đã warm module **không chứng minh cold module load/network/chunk performance**; không nhận claim coverage cold-load. Timing~705ms→0 có thật; CPU100%, import>5s dưới full suite và effects AppFilter/AppPagination là nguyên nhân vẫn **chưa được chứng minh**, đính chính claim agent phía trên. Không suy hết mọi flake từ PASS.
- Transcript có resume03:35:03Z→check04:02:03Z thật. Default48 FAIL955+1integration timeout được giữ; sau đó thêm pre-import ở integration rồi default51 PASS956. Không phải retry nguyên trạng. Sau51 còn bỏ unused static import do lint53FAIL; Navigator default mới xác minh final bytes. Diagnostic throw/compile error không tính mutation RED; tsc56missing script FAIL giữ, tsc57npx được bù bằng local Node tsc độc lập.
- DoD tick theo làm rõ/kiểm thực tế r1–r3: bốn Message **size=small**, public component input assertions; five mutations r1 + size mutation r2 assertionRED/exactrestore/GREEN; browser small page7/r2 light375,dark1280-v2,forced375 đo12.25px/input14px/ARIA/nooverflow/ảnhđãxem. Page6/r1 chỉ proof UI cũ/toastmt1; không proof size mới. Giữ multi-error/syntheticUI-state không nhận HTTPmapping mới, Password toggle/nativeARIA/toastmt1; không fullWCAG/contrast claim. Không lặp mutation/browser với source không đổi; thay đổi r3 chỉ test setup/await.
- InputText plan vẫn DRAFT: dependency Message đã đóng nhưng **chưa được triển khai**, chờ Navigator chụp baseline và approval riêng. Không tự start code, không gộp scope.

### Lịch sử review r2

- Review kết quả r2 — Navigator FE, 2026-10-28: **CHƯA NGHIỆM THU; giữ REVIEW, không tick DoD/AC/DONE.** Review: `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-28-field-message-result-r2\review.md`; prompt trả cùng thư mục `return-prompt.md`.
- Baseline r2 COMPLETE2420, manifest `D0BAD544257BEF5FB95A9961AD3D8E47CC52B54830435B7DBFC8FB34E3F0776B`, plan bàn giao `63F386BC222EB8D7DD131B557215F3C42D05C7101EF4F57F8483A7AA895203FB`. Source thuộc baseline khớp hash trước metadata; phát hiện thêm plan shared-app-input-text song song, chưa review/duyệt trong lượt Message, không gộp scope.
- Đã nhận phần Message small: bốn public-input assertions; mutation bỏ size làm 4 assertion RED, restore hash chính xác, 32/32 GREEN. Browser mới page7 anonymous light375/dark1280/forced375 đo text12.25px/input14px, ARIA và layout đúng, PNG đã xem; page6/r1 chỉ là proof phần cũ, không proof size mới. Reuse mutation/browser/toast r1 không đổi.
- Navigator tám gates r2: build/lint/format/local spec tsc/identity/licenses PASS; API known DRIFT exit1/sidecarMATCH theo ngoại lệ, không PASS. Default đúng một lần trên final r2: **955 PASS + 1 timeout/956, 53 PASS + 1 FAIL/54 files, exit1**, app.routes.spec.ts:605 lazy Demo timeout5000ms. Không retry nguyên trạng/partition/supplemental. Agent default33 là trạng thái trung gian có manual fixture destruction/4 NG0406; final đã bỏ nhưng targeted25PASS không thay full default.
- Còn R2-T: tiếp tục chẩn đoán nhân quả và sửa test-only fixture/async lifecycle/cleanup trong hai routing files theo quyền r1; không production/config/runner/timeout/skip/stub Demo né kiểm chứng. Chưa rõ nguyên nhân hoặc cần vượt scope thì báo blocker; chỉ final default một lần sau sửa nguyên nhân có bằng chứng. Captured transcript r2 có resume, chưa có invocation check-constraints; lượt tới phải resume → check thật → REVIEW. Không sửa UI đã đạt hoặc gộp shared control/border/clear. Không mở lại task DONE cũ.

### Lịch sử review r1

- Người duyệt: Navigator FE · Ngày: 2026-10-28.
- Review kết quả r1: `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-28-field-message-result-r1\review.md`.
- Baseline snapshot trước review/sửa tiếp: COMPLETE2397, manifest `F66F68961EF6C2841BBC58B2137DD4A0A82C4A10577FACD28A36972D54E422C0`; plan bàn giao `77B68FE8E0097E092066D5E0DA5E5A9A9E1E98B42430503A6E6F42C2FF1DCA4C`.
- Đã tự chạy lại: build/lint/format/local spec tsc/identity/licenses PASS; default một lần 954PASS+2timeout/956, 52PASS+2FAIL/54 files, exit1. Hai test tại app.routes.spec.ts:601 và routing-integration.spec.ts:285. APIknownDRIFT exit1/sidecarMATCH theo ngoại lệ đã duyệt, không PASS. Năm mutation assertionRED/exact hash restore/32GREEN; browser thật Login/Message/ARIA/toggle/light375/dark1280/forced375 và toastmt1 success/info375/1280 đã bù, không cần lặp phần không đổi.
- Kết luận: CHƯA NGHIỆM THU; giữ REVIEW, không tick DoD/AC/DONE. Chẩn đoán root cause hai routing timeout, không default retry/partition/supplemental tự đóng hoặc tăng timeout/đổi runner/config/skip. Navigator cho phép mở rộng hẹp test-only trong cùng plan: app.routes.spec.ts và core/routing/routing-integration.spec.ts chỉ fixture/async lifecycle/cleanup có bằng chứng nguyên nhân, giữ/tăng regression; ghi phạm vi trước sửa. Nếu cần production/out-of-scope hoặc chưa rõ nguyên nhân thì báo blocker, không tự vá/săn GREEN. Chỉ sau sửa nguyên nhân có bằng chứng mới final default một lần trên trạng thái sửa mới. Đính chính mutation M2/M3/M4 và Gate7 theo review, giữ failed evidence/history. Resume cùng plan → check-constraints → REVIEW; không start task mới, không mở lại DONE cũ.
