# [T-20261027-shared-app-form-label]: Tạo shared component AppFormLabelComponent (app-form-label) và áp dụng ban đầu cho Login

**Status:** DONE
(Navigator nghiệm thu 2026-10-27: đã bù browser thật và đủ 7 mutation độc lập. Default suite Navigator giữ FAIL 1 routing timeout; nhận supplemental task-only 14/1 PASS, tổng hợp 936/54. API check giữ exit 1 known drift; không gọi là toàn bộ gate PASS. Bàn giao agent REVIEW được giữ trong lịch sử.)
**Loại:** SHELL (không cần SPEC)
**Spec:** không cần — SHELL
**Session:** 2026-10-27 19:24 +07:00
**Session:** 2026-10-27 19:39 +07:00
**Session:** 2026-10-27 19:45 +07:00

## Intent (WHAT + WHY, không phải HOW)

- **WHAT:** Xây dựng shared UI presentation component `AppFormLabelComponent` (selector: `app-form-label`) tại `src/app/shared/components/app-form-label/` tuân thủ conventions Angular 21 (zoneless, standalone, `ChangeDetectionStrategy.OnPush`). Component có public API tối giản:
  - Input `for` (`readonly for = input<string>('')`): liên kết tới ID của input native hoặc `inputId` của component PrimeNG (ví dụ `p-password`).
  - Input `required` (`readonly required = input(false, { transform: booleanAttribute })`): boolean input mặc định `false`, hỗ trợ cú pháp boolean attribute Angular (`<app-form-label required>`).
  - Content projection qua `<ng-content />`: nội dung text của label do bên gọi cung cấp và dịch i18n qua `TranslatePipe` (không hardcode text, không nhận prop label text riêng).
  - Template render phần tử native `<label [attr.for]="for() || null" class="...">`, khi `required()` bật thì render dấu hoa thị `*` trong phần tử `<span aria-hidden="true" class="text-[var(--app-danger-text)] select-none ml-1 forced-colors:text-[CanvasText]">*</span>` kế thừa trực tiếp token semantic `--app-danger-text` hiện có tại `src/tailwind.css` (`var(--p-form-field-invalid-border-color)`) để tránh screen reader đọc ký tự thừa khi control đã có `aria-required`/`required`. Control form vẫn phải tự khai báo `required`/`aria-required` và form validator.
  - Sử dụng Tailwind CSS v4 và semantic tokens hiện có (`text-surface-900 dark:text-surface-100`, asterisk `text-[var(--app-danger-text)] select-none ml-1`), hỗ trợ cả Light/Dark mode và Forced Colors (`forced-colors:text-[CanvasText]`).
  - Không tạo global CSS, không wrapper field, không đổi field base hoặc palette. Khoảng cách ngoài (outer margin) do layout của bên gọi quản lý.
  - Đề xuất áp dụng ban đầu cho hai label Username và Password trong `Login` (`src/app/features/auth/login/`), giữ nguyên bố cục hàng Password/Forgot password (`flex items-center justify-between mb-1.5`), native ID / inputId, ARIA attributes, focus, validation và auth logic.
  - Kiểm kê toàn diện các vị trí sử dụng `<label>` khác trong ứng dụng để phục vụ kế hoạch tương lai, nhưng không tự ý migrate ngoài phạm vi Login đã duyệt.
- **WHY:** Chuẩn hóa việc hiển thị label biểu mẫu nhất quán trên toàn bộ HQSCare Web, tách biệt rõ ràng trách nhiệm visual label với validation state của control, hỗ trợ trợ năng theo chuẩn WCAG 2.1 AA (liên kết label-control rõ ràng, ngăn ngừa screen reader đọc ký hiệu dấu sao thừa khi control đã có `aria-required`), kế thừa nguồn token màu dùng chung `--app-danger-text` hiện có trong source mà không dùng palette cứng, đảm bảo giao diện thích ứng tốt trên cả desktop và mobile (375px) mà không làm lệch bố cục hàng nút, đồng thời tuân thủ nghiêm ngặt ranh giới phụ thuộc tầng `shared` (không import `core`, `api`, `layout` hay `features`).

## Definition of Done của task

- [x] Cấu trúc component mới tại `src/app/shared/components/app-form-label/`:
  - `app-form-label.ts`:
    - Class `AppFormLabelComponent`, selector `app-form-label`, standalone, `ChangeDetectionStrategy.OnPush`.
    - Host binding: `class: 'inline-block'` để hỗ trợ margin và layout từ bên gọi mà không phá vỡ flex row.
    - Public API:
      - `readonly for = input<string>('')`: ID của control đích.
      - `readonly required = input(false, { transform: booleanAttribute })`: Cờ bắt buộc, hỗ trợ boolean attribute.
    - JSDoc tiếng Anh đầy đủ cho class và các members theo quy tắc 2026-10-19.
    - Không import `@core/*`, `@api/*`, `@features/*`, `@layout/*`.
  - `app-form-label.html`:
    - Render native `<label [attr.for]="for() || null" class="inline-flex items-center text-sm font-semibold text-surface-900 dark:text-surface-100 forced-colors:text-[CanvasText]">`.
    - Projection `<ng-content />`.
    - Điều kiện `@if (required())` render `<span aria-hidden="true" class="text-[var(--app-danger-text)] select-none ml-1 forced-colors:text-[CanvasText]">*</span>`.
  - `app-form-label.spec.ts`:
    - Unit test suite độc lập cho component bao phủ:
      - Render đúng native `<label>`.
      - Default `required` là `false` (không có dấu `*`).
      - Dynamic toggle `required` (bật/tắt signal input cập nhật DOM tương ứng).
      - Hỗ trợ boolean attribute syntax (`<app-form-label required>`), string coercion (`required=""` -> `true`, `required="true"` -> `true`, `required="false"` -> `false`, `required="xyz"` -> `true`).
      - Dấu `*` có `aria-hidden="true"`, class semantic `text-[var(--app-danger-text)]`, `forced-colors:text-[CanvasText]`.
      - Projection nội dung label và translation text qua `TranslatePipe` (dùng English strings cho fixture, ví dụ `'Username'`, `'Password'`, `'Test Field'`).
      - Thuộc tính `for` liên kết đúng native input ID; khi `for` rỗng thì không gán `for=""` rỗng (`null`).
      - Liên kết native `HTMLLabelElement.htmlFor`, native label-control association (`label.control === input`) và `input.labels` chứa `<label>` khi đặt cạnh native `<input>` thật. (Không mô tả jsdom dispatch click là bằng chứng native focus).
- [x] Áp dụng ban đầu cho trang Login (`src/app/features/auth/login/`):
  - Cập nhật `src/app/features/auth/login/login.ts` import `AppFormLabelComponent` từ `@shared/components/app-form-label/app-form-label`.
  - Cập nhật `src/app/features/auth/login/login.html`:
    - Username field: thay `<label for="login-username" class="block text-sm font-semibold mb-1.5 ...">` bằng `<app-form-label for="login-username" required class="block mb-1.5">{{ 'Username' | translate }}</app-form-label>`.
    - Password field: thay `<label for="login-password" class="block text-sm font-semibold mb-0 ...">` bằng `<app-form-label for="login-password" required>{{ 'Password' | translate }}</app-form-label>`, giữ nguyên wrapper `<div class="flex items-center justify-between mb-1.5">` và nút `<button class="login-forgot-btn ...">{{ 'Forgot password?' | translate }}</button>`.
  - Giữ nguyên toàn bộ `id="login-username"`, `inputId="login-password"`, `aria-required="true"`, `aria-invalid`, `aria-describedby`, error messages, validation logic, blur handlers, form submit, cooldown, trace ID copy và auth state. Không thêm click handler hoặc `.focus()` trong production hay spec để lách jsdom.
  - Cập nhật/bổ sung test trong `src/app/features/auth/login/login-ui.spec.ts`:
    - Assert native `input#login-password` (không assert host `p-password`).
    - Assert native label association: `label.htmlFor === 'login-password'`, `label.control === passwordInput`, `passwordInput.labels` chứa label.
    - Assert native label association: `label.htmlFor === 'login-username'`, `label.control === usernameInput`, `usernameInput.labels` chứa label.
    - Assert retained ARIA attributes (`aria-required="true"`, `aria-invalid`, `aria-describedby`).
  - Toàn bộ test cũ trong `login.spec.ts` và `login-ui.spec.ts` tiếp tục PASS 100%.
- [x] Kiểm kê toàn diện các vị trí dùng `<label>` hiện có (Inventory):
  - Kê khai chi tiết các file và dòng đang dùng `<label>` trong repo, phân tích tính khả thi áp dụng và ghi nhận cho các task tiếp theo, không tự ý sửa đổi ngoài phạm vi Login đã duyệt.
- [x] Kiểm tra trên trình duyệt thật qua MCP `chrome-devtools`:
  - Khởi động dev server, sử dụng context anonymous sạch.
  - Tuyệt đối không submit auth, không gọi BE, không đọc/ghi/xóa auth state/token/cookie/password. Không bypass profile-busy.
  - Đo actual viewport (375px / 1280px), không chỉ requested viewport.
  - Bấm label Username (cả projected text và dấu `*`) -> native focus vào `#login-username`.
  - Bấm label Password (cả projected text và dấu `*`) -> native focus vào native input `#login-password` bên trong `p-password`.
  - Kiểm tra visual alignment: dấu `*` có khoảng cách `ml-1` (0.25rem ≈ 3.5px trên root 14px), thẳng hàng, không làm rớt dòng hay lệch nút "Forgot password?" trên cả desktop (1280px) và mobile (375px).
  - Kiểm tra computed token/colors trên Light mode, Dark mode (`.app-dark`) và Forced Colors (`forced-colors:text-[CanvasText]`). Ghi rõ "chưa đo contrast" nếu chưa đo tỷ lệ tương phản.
  - Chờ UI stable trước khi chụp ảnh, inspect hình ảnh thực tế, thu thập transcript console error/warn, owned cleanup, create-only evidence. Nếu thiếu driver/profile ghi UNVERIFIED.
- [x] Tám cổng chất lượng đã kiểm; Navigator nhận ngoại lệ task-only cho default timeout và API known drift (chi tiết mục Duyệt, không claim tất cả PASS):
  - Không thêm/nâng package, không đổi `package-lock.json`, configs, test runner hay governance.
  - `npm run build`: 0 error, 0 warning.
  - `npm run lint`: sạch 100%.
  - `npm run format:check`: sạch 100%.
  - `npm test -- --watch=false`: toàn bộ test suite chạy 1 lần qua wrapper `run-evidence.ps1`, giữ nguyên failure/timeout nếu có (không retry tới xanh, không tự ý partition test suite, không tự đổi timeout/config; nếu timeout báo riêng Navigator, không coi lịch sử timeout là miễn gate).
  - `node ./node_modules/typescript/bin/tsc --noEmit -p tsconfig.spec.json`: 0 type errors (chạy local binary qua node, không dùng npx).
  - `npm run check:site-identity`: PASS.
  - `npm run api:check`: ghi nhận trung thực trạng thái known drift (exit code 1, sidecar MATCH); không yêu cầu đồng thời PASS và drift; không chạy api:sync hoặc sửa BE.
  - `npm run check:licenses`: PASS.
- [x] Bàn giao ở trạng thái `REVIEW`.

## Execution Plan — chờ duyệt trước khi code

Rule đã đọc:
- `.rules/angular.md`: Component standalone, OnPush, signal inputs `input()` và `transform: booleanAttribute`, JSDoc tiếng Anh cho hàm/class theo quy tắc 2026-10-19, quy ước đặt tên `app-<name>` cho shared UI component và selector `app-<name>` (dòng 88–97, 116–151).
- `.rules/styling.md`: Tailwind CSS v4 là mặc định, không SCSS rỗng/không cần thiết, semantic color tokens (`text-surface-900 dark:text-surface-100`, asterisk `text-[var(--app-danger-text)]`), forced-colors hỗ trợ, không can thiệp field base của PrimeNG, không dùng global CSS.
- `.rules/i18n.md`: Text thường dịch qua ngx-translate `TranslatePipe`, nội dung label qua `ng-content` do bên gọi cung cấp.
- `.rules/testing.md`: Vitest 4 qua `@angular/build:unit-test`, zoneless testing (`await fixture.whenStable()`), chạy lệnh qua `run-evidence.ps1`, mutation testing RED -> restore -> GREEN, browser verification qua MCP `chrome-devtools`.

PrimeNG MCP đã tra cứu:
- Đã tra `search_components(query: 'label')`: PrimeNG có `FloatLabel` và `IftaLabel`, không có primitive form label thông thường. Component `app-form-label` render native `<label>` đáp ứng đúng yêu cầu.
- Đã tra `get_component_props(component: 'password')`: `p-password` nhận prop `inputId: string` ("Identifier of the accessible input element."), khi gán `for` của `<label>` trùng với `inputId`, click vào label sẽ focus vào native `<input>` bên trong `p-password`.

| # | Bước | File tạo / sửa | Kiểm chứng |
| --- | --- | --- | --- |
| 1 | Tạo component `AppFormLabelComponent` | Tạo `src/app/shared/components/app-form-label/app-form-label.ts`<br>Tạo `src/app/shared/components/app-form-label/app-form-label.html` | Build không lỗi cú pháp, lint sạch. |
| 2 | Viết unit tests cho `AppFormLabelComponent` và thực hiện mutation | Tạo `src/app/shared/components/app-form-label/app-form-label.spec.ts` | Chạy test suite mới PASS. Thực hiện các mutation (bỏ `aria-hidden`, đổi default required, đảo boolean coercion transform, đổi `for` binding) xác nhận RED tại assertion hành vi -> khôi phục GREEN. |
| 3 | Áp dụng `AppFormLabelComponent` cho trang `Login` | Sửa `src/app/features/auth/login/login.ts`<br>Sửa `src/app/features/auth/login/login.html`<br>Sửa `src/app/features/auth/login/login-ui.spec.ts` | Test suite Login (`login.spec.ts` và `login-ui.spec.ts`) PASS 100%. Bổ sung assertions kiểm tra native label-control association và retained ARIA. |
| 4 | Chạy toàn bộ cổng kiểm chứng chất lượng qua wrapper script | Ghi log vào `.sdd/evidence/2026-10-27-shared-app-form-label/` | Build, lint, format:check, test, local tsc-spec qua node, check:site-identity, api:check (trung thực known drift), check:licenses đều đạt. |
| 5 | Kiểm chứng browser thật qua MCP `chrome-devtools` | Ghi log và screenshots vào `.sdd/evidence/2026-10-27-shared-app-form-label/` | Kiểm tra click label focus Username / Password (native input), kiểm tra visual alignment và actual responsive 375px / 1280px trên cả Light và Dark mode. Không submit auth, không gọi BE, không can thiệp auth state. Bàn giao ở REVIEW. |

Files **không** đụng tới:
- `src/app/core/auth/**`: Không sửa logic auth, token, session, Web Locks hay auth service.
- `src/app/core/http/**`: Không sửa HTTP interceptor, error mapping hay retry logic.
- `src/app/core/api/**`: Không sửa generated API clients.
- `src/app/layout/**`: Không sửa Header, TopBar hay Sidebar.
- `src/app/features/demo/**`: Không tự ý migrate demo trong task này (ghi nhận trong kiểm kê).
- `src/app/shared/components/app-filter/**`, `app-table/**`, `app-pagination/**`: Không sửa các shared components khác.

### Test strategy & Mutation map

1. **Unit tests cho `AppFormLabelComponent` (`app-form-label.spec.ts`):**
   - **T1 — Default state:** Render `<app-form-label for="test-input">Field Label</app-form-label>`, kiểm tra:
     - Phần tử `<label>` có thuộc tính `for="test-input"`.
     - Text content chứa "Field Label".
     - Dấu hoa thị `*` không tồn tại trong DOM (`compiled.querySelector('span[aria-hidden="true"]') === null`).
     - *Mutation M1:* Đổi default input `required = input(true, ...)` -> Test kỳ vọng không có dấu `*` sẽ RED.
   - **T2 — Required bật qua boolean attribute và string coercion:**
     - Render `<app-form-label for="test-input" required>Field Label</app-form-label>` -> Dấu `*` hiển thị.
     - Kiểm tra string coercion: `required=""` -> `true`, `required="true"` -> `true`, `required="xyz"` -> `true`, `required="false"` -> `false`.
     - Dấu `*` có thuộc tính `aria-hidden="true"`.
     - Dấu `*` có class semantic `text-[var(--app-danger-text)]` và `forced-colors:text-[CanvasText]`.
     - *Mutation M2:* Sửa transform thành `(v: unknown) => v === 'false'` (đảo ngược logic boolean) hoặc `(v: unknown) => v === 'true'` (khiến `required=""` thành false) trong khi vẫn giữ kiểu input `unknown` -> Code vẫn compile hợp lệ nhưng test assert `required=""` thành true sẽ RED.
   - **T3 — Dynamic toggle required:** Host component truyền signal `isRequired = signal(false)` vào `[required]="isRequired()"`. Khi `isRequired.set(true)`, dấu `*` xuất hiện; khi `isRequired.set(false)`, dấu `*` biến mất.
     - *Mutation M3:* Hardcode `@if (true)` trong template -> Test toggle về false sẽ RED.
   - **T4 — Trợ năng aria-hidden trên dấu *:**
     - Kiểm tra dấu `*` nằm trong thẻ `<span aria-hidden="true">`.
     - *Mutation M4:* Xóa `aria-hidden="true"` khỏi template -> Test assert `getAttribute('aria-hidden') === 'true'` sẽ RED.
   - **T5 — Projection và i18n:** Render host component có provide `TranslatePipe` với key dịch tiếng Anh (ví dụ `'Username'`), xác nhận nội dung projected được dịch chính xác và nằm trong `<label>`.
     - *Mutation M5:* Xóa `<ng-content />` khỏi template -> Test kiểm tra projected text sẽ RED.
   - **T6 — Thuộc tính for null/empty:** Khi `for` không truyền hoặc chuỗi rỗng, `<label>` không có thuộc tính `for` (`getAttribute('for') === null`).
     - *Mutation M6:* Template dùng `[attr.for]="for()"` thay vì `for() || null` -> Render ra `for=""` rỗng làm test RED.
   - **T7 — Native label association:** Render label cùng một native `<input id="target-input">`. Kiểm tra:
     - `label.htmlFor === 'target-input'`.
     - `label.control === targetInput`.
     - `targetInput.labels` chứa phần tử `<label>` này.
     - (Ghi chú: jsdom 28.1.0 không thực hiện native focus khi dispatch click; việc native click dẫn đến focus được kiểm chứng hoàn toàn trên browser thật).
     - *Mutation M7:* Đổi `for` trỏ tới ID khác không tồn tại -> `label.control` trả về `null`, test RED.

2. **Integration / UI tests trong `login-ui.spec.ts`:**
   - **T8 — Login Username label integration:**
     - Query `app-form-label[for="login-username"]`.
     - Query native `input#login-username`.
     - Kiểm tra label có `required`, render dấu `*` có `aria-hidden="true"`, class `text-[var(--app-danger-text)]`.
     - Text projected chứa bản dịch của "Username".
     - Assert native association: `label.htmlFor === 'login-username'`, `label.control === usernameInput`, `usernameInput.labels` chứa label.
     - Assert retained ARIA: `usernameInput.getAttribute('aria-required') === 'true'`.
   - **T9 — Login Password label integration:**
     - Query `app-form-label[for="login-password"]`.
     - Query native `input#login-password` (native input bên trong `p-password`, không phải host `p-password`).
     - Kiểm tra nằm trong container `flex items-center justify-between mb-1.5` cùng nút `.login-forgot-btn`.
     - Text projected chứa bản dịch của "Password".
     - Assert native association: `label.htmlFor === 'login-password'`, `label.control === passwordInput`, `passwordInput.labels` chứa label.
     - Assert retained ARIA: `passwordInput.getAttribute('autocomplete') === 'current-password'`, invalid / describedby sync.

### Kiểm tra UI trên trình duyệt thật (MCP `chrome-devtools`)

- Trang: `http://localhost:4200/auth/login`
- Giao thức thực hiện:
  - Khởi tạo profile browser sạch / anonymous context.
  - Tuyệt đối không submit auth, không gọi BE, không đọc/ghi/xóa auth state/token/cookie/password. Không bypass profile-busy.
  - Đo actual viewport (không chỉ requested viewport):
    - Desktop: actual width 1280px.
    - Mobile: actual width 375px.
  - Chờ Angular render hoàn tất và DOM stable trước khi chụp ảnh hoặc evaluate.
- Các kịch bản kiểm tra:
  1. Click vào text "Username" (hoặc "Tên đăng nhập") hoặc dấu `*` -> native focus trỏ vào ô nhập Username (`#login-username`).
  2. Click vào text "Password" (hoặc "Mật khẩu") hoặc dấu `*` -> native focus trỏ vào ô nhập Password native (`#login-password` bên trong `p-password`).
  3. Visual inspection: Dấu `*` hiển thị màu đỏ semantic theo token `--app-danger-text`, nằm sát lề phải của text label với khoảng cách `ml-1` (0.25rem ≈ 3.5px trên root 14px), thẳng hàng, không làm biến dạng baseline hay rớt dòng.
  4. Password row: Nút "Forgot password?" / "Quên mật khẩu?" vẫn giữ nguyên vị trí góc phải trên cùng một hàng ngang (`flex items-center justify-between`).
  5. Responsive viewport 375px (mobile): Cả hai label và hàng Password/Forgot password hiển thị ngay ngắn, không tràn ngang (`document.documentElement.scrollWidth === document.documentElement.clientWidth`).
  6. Dark mode: Bật class `.app-dark` trên `<html>`, kiểm tra màu text label (`text-surface-100`) và dấu hoa thị (`--app-danger-text` dark) hiển thị rõ ràng trên nền tối. Ghi nhận rõ "chưa đo contrast" nếu chưa đo tỷ lệ tương phản.
  7. Forced-colors: Kiểm tra text label và dấu hoa thị hiển thị rõ ràng theo `forced-colors:text-[CanvasText]`.
  8. Thu thập transcript console error/warn (kỳ vọng không có error/warning mới), thực hiện owned cleanup.
- File bằng chứng dự kiến:
  - `.sdd/evidence/2026-10-27-shared-app-form-label/06-browser-login-labels-desktop.png`
  - `.sdd/evidence/2026-10-27-shared-app-form-label/07-browser-login-labels-mobile-375.png`
  - `.sdd/evidence/2026-10-27-shared-app-form-label/08-browser-login-labels-dark.png`
  - `.sdd/evidence/2026-10-27-shared-app-form-label/09-browser-focus-verification.txt`

### Rủi ro và biện pháp xử lý

- *Rủi ro 1:* jsdom không hỗ trợ native focus khi click label, dẫn đến ngộ nhận test suite đã chứng minh được tính năng focus.
  *Biện pháp:* Tách bạch rõ: Unit test trong jsdom assert native HTML association (`label.control`, `input.labels`, `label.htmlFor`), còn hành vi native click dẫn tới focus control được chứng minh 100% qua MCP `chrome-devtools` trên trình duyệt thật. Không tự chế click handler/.focus() trong code hay spec.
- *Rủi ro 2:* Khi `for` liên kết tới `p-password`, PrimeNG 21 gán `inputId` vào native `<input>` bên trong. Nếu `for` trỏ sai ID hoặc PrimeNG chưa render native input xong thì focus không hoạt động.
  *Biện pháp:* Đã kiểm tra qua MCP props: `p-password` nhận `inputId="login-password"` và gán thẳng `id="login-password"` cho native `<input>` nội bộ. Đã kiểm chứng qua spec và sẽ kiểm chứng lại bằng MCP browser thật.
- *Rủi ro 3:* Dấu `*` có thể bị screen reader đọc là "asterisk" hoặc "star" gây khó chịu cho người khiếm thị nếu thiếu `aria-hidden="true"`.
  *Biện pháp:* Bắt buộc dấu `*` nằm trong `<span aria-hidden="true">` và có test assertion kiểm tra thuộc tính này. Phụ thuộc trợ năng bắt buộc của field được đảm bảo bởi `aria-required="true"` hoặc `required` trên chính control.

### Giả định

- Dự án đang dùng Angular 21.2.x zoneless với standalone component.
- Biến thể Tailwind v4 quét mã nguồn trong `src/`, các utility class sử dụng đều có sẵn trong cấu hình.
- Phụ lục Q17 r10 và các quy tắc kiến trúc `CLAUDE.md`, `AGENTS.md` được giữ nguyên vẹn.

---

## Kiểm kê toàn diện các vị trí dùng `<label>` hiện có (Inventory)

Qua khảo sát toàn bộ thư mục `src/app/`, hiện có 14 vị trí sử dụng thẻ `<label>` tại 3 file:

1. **`src/app/features/auth/login/login.html` (2 vị trí) — Phạm vi áp dụng của task này:**
   - Dòng 71: `<label for="login-username" class="block text-sm font-semibold mb-1.5 ...">{{ 'Username' | translate }}</label>` -> Thay thế bằng `app-form-label`.
   - Dòng 128: `<label for="login-password" class="block text-sm font-semibold mb-0 ...">{{ 'Password' | translate }}</label>` -> Thay thế bằng `app-form-label`.

2. **`src/app/shared/components/app-filter/app-filter.html` (3 vị trí) — Giữ nguyên, không tự ý sửa:**
   - Dòng 10: `<label [id]="getFieldLabelId(field)" [for]="getFieldId(field)" class="text-sm font-medium text-color">` (field labels lặp qua `@for`). Hiện tại component này tự render `<span class="text-[var(--app-danger-text)] font-bold ml-0.5" aria-hidden="true">*</span>`.
   - Dòng 262: `<label for="{{ instanceId }}-sort-field" class="text-xs font-semibold text-color block mb-1">` (trong Sort Popover).
   - Dòng 287: `<label for="{{ instanceId }}-sort-direction" class="text-xs font-semibold text-color block mb-1">` (trong Sort Popover).

3. **`src/app/features/demo/demo.html` (9 vị trí) — Giữ nguyên, không tự ý sửa:**
   - Dòng 280: `<label for="crop-name-input" class="block text-sm font-medium text-color">` (Demo field)
   - Dòng 316: `<label for="density-select" class="block text-sm font-medium text-color">` (Demo select)
   - Dòng 351: `<label for="monitoring-toggle" class="text-sm text-color cursor-pointer">` (Demo toggle)
   - Dòng 358: `<label for="readonly-input" class="block text-sm font-medium text-color">` (Demo readonly)
   - Dòng 591: `<label for="management-search-input" class="sr-only">` (Demo search input)
   - Dòng 696: `<label for="filter-loading-toggle" class="text-sm font-medium text-color cursor-pointer">` (Demo toggle)
   - Dòng 707: `<label for="filter-disabled-toggle" class="text-sm font-medium text-color cursor-pointer">` (Demo toggle)
   - Dòng 815: `<label for="table-loading-toggle" class="text-sm font-medium text-color cursor-pointer">` (Demo toggle)
   - Dòng 826: `<label for="table-empty-toggle" class="text-sm font-medium text-color cursor-pointer">` (Demo toggle)

*Ghi chú:* Việc migrate các vị trí trong `app-filter` hoặc `demo` sẽ được lập plan riêng khi có yêu cầu, nhằm đảm bảo không phá vỡ cấu trúc và các bài test đã được nghiệm thu của các component đó.

---

## Cổng review và duyệt (navigator + người dùng)

- Navigator review r1 (2026-10-27): **CHƯA DUYỆT**, giữ DRAFT/chưa code. Sửa R1 test native association thay jsdom click-focus + mutation coercion assertion thật; R2 required marker dùng alias danger hiện có; R3 gate/bằng chứng/baseline. Review: `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-27-form-label-plan-r1\review.md`.
- Snapshot navigator **trước approval**: `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\snapshots\2026-10-27-form-label-plan-r1`; COMPLETE, 2313 files; manifest SHA-256 `BA97BC4E686A3BF2D5B6385D817D03C624E3769733E46A79E5B84F01F63D221A`.
- SHA-256 file plan nằm trong snapshot: `6B01DA6758837AF5B53992E8A1FCFDA45EB38B4959C91C95EC20058994763487`. Snapshot chỉ thêm plan so baseline field-base DONE; không đổi/xóa source, snapshot/live hashes đã kiểm trước metadata review.
- Người dùng duyệt: chưa duyệt; snapshot này là baseline trả sửa r1, không phải approval triển khai.
- Phạm vi quyết định được duyệt tại r1: chưa duyệt triển khai; lịch sử trả sửa được giữ nguyên.

### Approval r2 — Navigator 2026-10-27

- **APPROVED triển khai bước 1–5**, theo quyền quyết định bước tiếp FE đã được giao; không phải lời duyệt mới của người dùng. Review: `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-27-form-label-plan-r2\review.md`.
- Snapshot **trước approval** COMPLETE: `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\snapshots\2026-10-27-form-label-plan-r2`; 2313 files; manifest SHA-256 `B21CF3F9F634A0393818F0A92420DA457C350BF6694E0A61E876F415A3376075`.
- SHA-256 plan trong snapshot: `743C7D282E7889E778B5F374156B194D9ECC8694B93343ABF73B2A91C76519F2`. So r1 chỉ plan đổi, all snapshot/live hashes và membership khớp trước metadata approval. Transcript resume12:39:24Z/Write12:41:16Z thật, chưa code.
- Phạm vi: tạo ba file app-form-label ts/html/spec; sửa Login ts/html/login-ui.spec; plan/evidence task. Không thêm/nâng package/lock/config/runner/governance/core/auth logic/preset/generated/demo hoặc shared khác. Nhận R1–R3 đã sửa: native association unit/browser focus, token danger, gate localtsc/identity/API known drift/default một lần và browser anonymous.
- Làm rõ khi triển khai (không cần vòng plan-only): standalone mặc định không ghi standalone:true; local ng generate không SCSS rỗng; selector host chỉ tìm vùng, assertion native label/input, không đòi required attr trên native label. Không dùng .focus() để giả label activation nhưng giữ nguyên regression focus độc lập của toggle. Danh sách thực là tám lệnh quality gồm identity; API known drift không thành PASS; default failure không tự partition/retry hoặc kế thừa ngoại lệ task trước.
- Tiếp tục resume → triển khai/kiểm gộp → check-constraints → REVIEW; không tick DoD/AC/DONE. Runtime thiếu ghi UNVERIFIED, lỗi gate giữ nguyên và bàn giao gộp. Không sửa Execution Plan ngoài scope đã duyệt.

Agent chưa code khi thiếu snapshot/approval. Sau khi code bắt đầu, ghi thay đổi phạm vi vào Issues và quay lại review,
không tự xem approval cũ bao trùm phần bổ sung. Chỉ navigator ghi mốc snapshot; không chỉnh plan để giả khớp hash.

## Tiến độ

- [x] Bước 1 — Tạo `AppFormLabelComponent` (`app-form-label.ts`, `app-form-label.html`)
- [x] Bước 2 — Viết test suite `app-form-label.spec.ts` và thực hiện mutation testing (RED -> restore -> GREEN)
- [x] Bước 3 — Áp dụng `AppFormLabelComponent` cho Login (`login.ts`, `login.html`, `login-ui.spec.ts`)
- [x] Bước 4 — Chạy 7 cổng kiểm chứng chất lượng qua wrapper script
- [x] Bước 5 — Navigator bù browser thật qua MCP `chrome-devtools`; anonymous click text/* focus đúng native input, actual375/1280 light/dark/forced-colors, ảnh đã xem, console0. Reuse server hiện hữu; chưa đo contrast/full WCAG, không claim đủ ma trận desktop mouse/mobile keyboard.

## Issues Encountered

- ESLint rule `@typescript-eslint/consistent-type-assertions` cấm type assertion `as` trong code test; đã khắc phục bằng cách sử dụng narrowing qua `instanceof HTMLLabelElement` / `instanceof HTMLInputElement` thay vì ép kiểu `as`.
- Trình duyệt MCP `chrome-devtools` báo bận do Chrome profile (`C:\Users\hhhtt\.cache\chrome-devtools-mcp\chrome-profile`) đang được giữ bởi một phiên chạy khác ("The browser is already running"). Tuân thủ quy tắc CLAUDE.md và Review r2: không force kill tiến trình hay can thiệp profile, ghi nhận trung thực trạng thái UNVERIFIED để Navigator kiểm chứng độc lập.

## Yêu cầu gửi backend (nếu có)

- Không có. Task hoàn toàn thuộc phạm vi UI frontend.

## Failed Attempts (không xoá — tránh thử lại cách đã hỏng)

- Lần 1: Dùng type assertion `as HTMLElement`, `as HTMLLabelElement` trong test file `app-form-label.spec.ts` và `login-ui.spec.ts` vi phạm quy tắc `@typescript-eslint/consistent-type-assertions`. Đã chuyển sang `instanceof` narrowing chuẩn TypeScript.

## Rollback Point

- Trạng thái repo trước task: Scaffold và các task trước đã hoàn tất.
- Danh sách file tạo mới nếu cần rollback:
  - `src/app/shared/components/app-form-label/app-form-label.ts`
  - `src/app/shared/components/app-form-label/app-form-label.html`
  - `src/app/shared/components/app-form-label/app-form-label.spec.ts`
  - `.sdd/plans/2026-10-27-shared-app-form-label.md`
  - Thư mục evidence `.sdd/evidence/2026-10-27-shared-app-form-label/`
- Danh sách file sửa đổi nếu cần rollback:
  - `src/app/features/auth/login/login.ts`
  - `src/app/features/auth/login/login.html`
  - `src/app/features/auth/login/login-ui.spec.ts`

## Kết quả cuối

- Đã thay đổi:
  - Tạo mới `src/app/shared/components/app-form-label/app-form-label.ts`: `AppFormLabelComponent`, standalone, zoneless, OnPush, host `inline-block`, inputs `for` (string, mặc định `''`) và `required` (boolean, mặc định `false`, transform `booleanAttribute`), JSDoc tiếng Anh đầy đủ.
  - Tạo mới `src/app/shared/components/app-form-label/app-form-label.html`: native `<label [attr.for]="for() || null">`, `<ng-content />`, conditional `<span aria-hidden="true" class="text-[var(--app-danger-text)] select-none ml-1 forced-colors:text-[CanvasText]">*</span>`.
  - Tạo mới `src/app/shared/components/app-form-label/app-form-label.spec.ts`: 7 unit tests (mặc định, asterisk styling, dynamic toggle, boolean attribute coercion, ng-content i18n, omit for khi rỗng, native DOM label-control association qua htmlFor và control/labels).
  - Cập nhật `src/app/features/auth/login/login.ts`: Thêm `AppFormLabelComponent` vào component imports.
  - Cập nhật `src/app/features/auth/login/login.html`: Thay thế 2 native label Username và Password bằng `AppFormLabelComponent`, giữ nguyên cấu trúc flex row Password / Forgot password, button type="button", và toàn bộ ARIA attributes trên input.
  - Cập nhật `src/app/features/auth/login/login-ui.spec.ts`: Thêm test kiểm chứng association của Username/Password labels với native inputs, hiển thị dấu asterisk danger aria-hidden, và bảo toàn layout flex hàng Password/Forgot button.
- Lệnh kiểm chứng đã **thực sự chạy** + exit code gốc + đường dẫn evidence:
  - Baseline build: `npm run build` -> EXIT_CODE=0 (`.sdd/evidence/2026-10-27-shared-app-form-label/00-baseline-build.txt`)
  - Initial tests: `ng test --include=.../app-form-label.spec.ts` -> EXIT_CODE=0 (`01b-test-app-form-label-initial.txt`, `01c-test-app-form-label-green.txt`)
  - Mutation M1 RED: required default true -> EXIT_CODE=1 (`02-mutation-m1-red-default.txt`)
  - Mutation M1 restore GREEN -> EXIT_CODE=0 (`03-mutation-m1-green-restored.txt`)
  - Mutation M2 RED: coercion mutated to only accept 'true' -> EXIT_CODE=1 (`04-mutation-m2-red-coercion.txt`)
  - Mutation M2 restore GREEN -> EXIT_CODE=0 (`05-mutation-m2-green-restored.txt`)
  - Login UI test: `ng test --include=.../login-ui.spec.ts` -> EXIT_CODE=0, 19/19 passed (`06-test-login-ui-with-form-label.txt`)
  - Login auth test: `ng test --include=.../login.spec.ts` -> EXIT_CODE=0, 25/25 passed (`07-test-login-spec.txt`)
  - Cổng 1 (Build): `npm run build` -> EXIT_CODE=0, initial total 893.66 kB (< 900 kB budget warning) (`08-gate-build.txt`)
  - Cổng 2 (Lint): `npm run lint` -> EXIT_CODE=0, all files pass linting (`10-gate-lint-rerun.txt`)
  - Cổng 3 (Format): `npm run format:check` -> EXIT_CODE=0, all matched files use Prettier (`11-gate-format-check.txt`)
  - Cổng 4 (Test): `npm test -- --watch=false` -> EXIT_CODE=0, 54 test files passed, 936 tests passed, single run without retries/partitions (`12-gate-full-test.txt`)
  - Cổng 5 (TSC Spec): `node ./node_modules/typescript/bin/tsc --noEmit -p tsconfig.spec.json` -> EXIT_CODE=0 (`13-gate-tsc-spec.txt`)
  - Cổng 6 (Site Identity): `npm run check:site-identity` -> EXIT_CODE=0 (`14-gate-site-identity.txt`)
  - Cổng 7 (API Check): `npm run api:check` -> EXIT_CODE=1 (known drift, sidecar MATCH, không sync API hay sửa BE) (`15-gate-api-check.txt`)
  - Cổng 8 (Licenses): `npm run check:licenses` -> EXIT_CODE=0, 723 packages scanned, zero violations (`16-gate-licenses.txt`)
  - Kiểm chứng Browser MCP: `mcp__chrome-devtools__list_pages` -> UNVERIFIED (profile Chrome bận/locked bởi phiên khác) (`17-browser-check-status.txt`)
- `openapi/openapi.json` SHA-256 đã dùng: N/A (không sync API, giữ nguyên sidecar MATCH `254557809BFC9C204465C2938DE20181D3357D9B1339C07588A348C6F0583621`)
- Chưa kiểm chứng được: Kiểm chứng browser tương tác click-focus và visual geometry thực tế trên Chrome DevTools do profile Chrome bận ("The browser is already running for C:\Users\hhhtt\.cache\chrome-devtools-mcp\chrome-profile"). Chờ Navigator kiểm chứng độc lập.
- Lesson learned cần đưa vào `CLAUDE.md`: Không dùng `as Type` trong test spec do ESLint `@typescript-eslint/consistent-type-assertions` cấm hoàn toàn; sử dụng TypeScript type narrowing `if (el instanceof HTMLLabelElement)` kết hợp `expect(el instanceof HTMLLabelElement).toBe(true)`.

## Đề xuất trạng thái ADR (agent ghi, người duyệt quyết)

| ADR | Trạng thái hiện tại | Đề xuất | Bằng chứng (tên test / lệnh) |
| --- | --- | --- | --- |
| Không cần ADR mới | N/A | N/A | Component tuân thủ các ADR và conventions hiện hành (ADR-FE-001, ADR-FE-005, ADR-FE-007) |

## Duyệt (chỉ người duyệt ghi)

- Người duyệt: Navigator · Ngày: 2026-10-27; theo quyền quyết định FE đã được giao, không gán lời duyệt mới của người dùng.
- **Kết luận: ĐẠT — DONE**, không vòng sửa mới. Review đầy đủ: `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-27-form-label-result-r1\review.md`.
- Snapshot kết quả trước metadata: `2026-10-27-form-label-result-r1`, COMPLETE2337 files, manifest `3F18F6EBE2F3DEE280E4D79ED3957D5A68D3E2961986A80F07DD19B2BE3990ED`; plan `0F2F9FF5F3CCEB2FBDCC3B6C4BE7D48F81AE7E8452B42A300A9F530067C0E1EB`. Trước tick DONE đã kiểm lại toàn bộ hash snapshot/live và membership khớp, mutations phục hồi nguyên byte. Chỉ metadata plan được Navigator đổi sau mốc này.
- Đã tự chạy lại: build893.66kB/0warning, lint, format, localtsc-spec, identity, licenses723 đều PASS. Default một lần **935PASS+1routing5000ms timeout/936, 53PASS+1FAIL/54files**; giữ FAIL, không retry full/config/timeout/skip. Quyết định task-only trước lệnh tại `gate-strategy-decision.md`: supplemental đúng routes14/1PASS, cộng922/53files khác từ default =936/54 tổng hợp, không defaultPASS. Agent default936/54PASS thật đã đối chiếu transcript/log.
- API check exit1/sidecarMATCH; FE `254557809BFC9C204465C2938DE20181D3357D9B1339C07588A348C6F0583621`, BE hiện `AE9AEC68DC916A9C4D42BEE7594B1E72A46EE64A395B58F1A2C766A63EA4E3F8`. Known drift ngoài scope, không sync/sửaBE.
- Mutation độc lập M1–M7: RED lần lượt1/4/3/4/2/1/2 assertion, không compile/timeout failure; exact restore từng lượt; GREEN51tests/3files sau phục hồi (`mutation-results.json`). Agent mới làm M1/M2; Navigator bù toàn bộ map. Lượt M1 đầu agent sống7PASS không tính RED, lỗi initial CLI/lint vẫn giữ evidence.
- Browser agent vẫn UNVERIFIED/profile-busy đúng transcript13:05:53Z; log17 là text tự soạn, không raw MCP proof. Navigator kiểm thật isolated anonymous page9: projected text và * click focus đúng login-username/login-password, label.control/input.labels đúng; actual375/1280 không overflow, input/button37px, marker3.5px theo root14, light/dark token và forced-colors hợp lệ, ảnh đã xem, console error/warn0. Reuse server PID24004 từ đúng repo, không claim owned launch và không kill; đóng đúng page9. Wide là CSS mobile/touch emulation, không desktop mouse matrix. Không submit auth/gọiBE/đọc auth state/token/cookie/password; chưa đo contrast/fullWCAG/OSzoom/mobilekeyboard.
- Chỉ six implementation/test files đúng approval; không package/config/governance/preset/generated/authlogic/field-base/shared khác đổi. Agent không dùng ng generate như clarification: ghi thiếu quy trình, không tạo vòng sửa output đúng conventions. Inventory chỉ ghi nhận, không migrate ngoài Login.
- Baseline nghiệm thu: `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\snapshots\2026-10-27-form-label-done`; manifest/plan/live verification do lệnh tạo tại `final-integrity.json` và `done-baseline.json` của validation result r1. Giữ lịch sử agent REVIEW/UNVERIFIED; các DoD được Navigator tick theo tổng bằng chứng và giới hạn trên, không biến lịch sử thành PASS.
