# [T-20261027-focus-ring-toast-icon-root-redirect]: Chỉnh focus ring 3px 75% transparent, toast severity icon alignment và redirect root "/" về login

**Status:** DONE
Navigator FE nghiệm thu ngày 2026-10-28; agent đã bàn giao REVIEW, chỉ Navigator tick DoD/AC và đặt DONE.
**Loại:** SHELL
**Spec:** không cần — SHELL (cải tiến design tokens theme, PassThrough toast và cấu hình routing root redirect; không can thiệp thuật toán auth, Web Locks hay hợp đồng BE)
**Session:** 2026-10-27 21:32 +07:00
**Session:** 2026-10-27 22:04 +07:00
**Session:** 2026-10-27 22:12 +07:00

## Intent (WHAT + WHY, không phải HOW)

- **WHAT:**
  1. **Field focus ring trong preset chung (`AppPreset`):** Cập nhật token semantic `formField.focusRing.shadow` sang spread `3px`, blur 0, offset 0, màu `color-mix(in srgb, {primary.color}, transparent 75%)` (tức 25% sắc tố primary, 75% trong suốt). Giữ nguyên bảng màu palette (green shades / slate surfaces), token viền invalid (`invalidBorderColor`), fallback outline cho chế độ trợ năng Windows High Contrast (`@media (forced-colors: active)`), và toàn bộ chỉ báo focus ring tiêu chuẩn của button/links (`semantic.focusRing`). Thực hiện kiểm kê toàn diện mọi vị trí override liên quan trong ứng dụng.
  2. **Toast dùng chung (`p-toast`):** Xử lý triệt để hiện tượng severity icon (success, info, warn, error) bị clipping/overflow viền SVG trên `<p-toast>` dùng chung tại root (`src/app/app.html`); bổ sung margin trên icon (`mt-0.5`, tương ứng 0.125rem = 1.75px trên root font 14px) để tâm quang học của icon thẳng hàng chính xác với dòng tiêu đề summary đầu tiên; đảm bảo container nội dung sử dụng `items-start` để khi detail có nội dung dài nhiều dòng hoặc trên màn hình hẹp (mobile 375px), icon vẫn neo cố định thẳng hàng với summary chứ không bị co giãn (shrink) hay căn giữa toàn bộ khối summary + detail. Ưu tiên sử dụng PassThrough (`[pt]`) công khai của PrimeNG kết hợp Tailwind CSS utility classes; tuyệt đối không dùng `::ng-deep` hay tạo custom wrapper component.
  3. **Trang mặc định & Điều hướng root `"/"`:** Chuyển đổi hành vi truy cập URL gốc `"/"` sang chuyển hướng kỹ thuật (`redirectTo`) tới `ROUTES_REGISTRY.login.router` (`/auth/login`) với `pathMatch: 'full'`, không render trang Home trên root URL. Rà soát và giải quyết triệt để rủi ro vòng lặp chuyển hướng (redirect loop) giữa root redirect, `guestGuard` (ngăn authenticated user vào login), `login.ts` (điều hướng sau khi đăng nhập thành công), và các tham chiếu "Về trang chủ" (`ROUTES_REGISTRY.home`). Chuyển định nghĩa route của Home trong `ROUTES_REGISTRY` sang `path: 'home'`, `router: '/home'` để trang Home vẫn truy cập trực tiếp và đầy đủ chức năng tại `/home` mà không làm thay đổi luồng sau đăng nhập hoặc gây lỗi dội ngược. Giữ nguyên toàn bộ các route trực tiếp khác (`/demo`, `/auth/login`, `/403`, `/404`) và wildcard `**` trỏ tới `/404`.

- **WHY:**
  - Nâng cao tính thẩm mỹ và độ tinh tế của trường nhập liệu (form fields) với vầng sáng mềm mại hơn (25% primary color trên nền 75% trong suốt) và độ dày 3px ôm sát viền; duy trì nhận diện focus rõ ràng trên cả Light và Dark theme.
  - Sửa lỗi hiển thị toast thông báo: icon chỉ thị trạng thái không bị xén nét vẽ viền SVG, căn chỉnh tự nhiên theo dòng summary đầu tiên thay vì bị lệch hoặc bị kéo vào giữa khi có detail dài, giữ trải nghiệm thông báo toàn app chuẩn mực và chuyên nghiệp.
  - Thiết lập luồng trải nghiệm đăng nhập mặc định cho người dùng khi truy cập vào hệ thống (mở trang chủ app dẫn thẳng tới màn hình đăng nhập), đồng thời bảo toàn tính toàn vẹn của hệ thống định tuyến (declarative routing registry), ngăn chặn triệt để lỗi chuyển hướng vô tận (redirect loop) giữa guard và router.

---

## Definition of Done của task

- [x] **1. Field focus ring trong preset chung (`AppPreset`):**
  - [x] `src/app/core/theme/constants/app-preset.constants.ts`: `semantic.formField.focusRing.shadow` được cập nhật chính xác thành `'0 0 0 3px color-mix(in srgb, {primary.color}, transparent 75%)'`.
  - [x] Giữ nguyên `semantic.focusRing` (2px solid primary, offset 2px) cho Button và các controls khác.
  - [x] Giữ nguyên bảng màu (green shades 50–950, surface slate 50–950) và các token viền invalid (`red.600` ở Light, `red.400` ở Dark).
  - [x] Giữ nguyên fallback High Contrast trong `src/styles.scss` (`outline: 2px solid Highlight; outline-offset: 1px`).
  - [x] Kiểm kê toàn diện các file/style liên quan đến form field focus ring trong codebase, đảm bảo không có override mâu thuẫn.
  - [x] Unit test `src/app/core/theme/app-preset.spec.ts` cập nhật assertion kiểm tra đúng giá trị `shadow` mới (3px, 75% transparent).
  - [x] Mutation test có bước làm RED test assertion liên quan shadow mới -> restore byte/content -> GREEN.

- [x] **2. Toast dùng chung (`p-toast`):**
  - [x] Cấu hình PassThrough `APP_TOAST_PT` được định nghĩa rõ ràng trong `src/app/app.ts` (sử dụng Tailwind classes) và liên kết vào `<p-toast>` tại `src/app/app.html` thông qua `[pt]="toastPt"`.
  - [x] `messageIcon` được áp dụng các class: `shrink-0 overflow-visible mt-0.5` (ngăn shrink, cho phép viền SVG tràn tự nhiên không clipping, căn thẳng hàng với dòng text summary; `mt-0.5` = 0.125rem = 1.75px trên root 14px).
  - [x] `messageContent` đảm bảo class `items-start` (ngăn icon bị căn giữa theo cả summary và detail).
  - [x] Không sử dụng `::ng-deep`, không tạo custom wrapper bao quanh `p-toast`, không sửa đổi cấu hình `MessageService` hay thêm debug hook vào production.
  - [x] Unit test trong `src/app/app.spec.ts` render `App` + `<p-toast>` thật trong DOM, gọi `messageService.add(...)` cho đủ 4 severities (`success`, `info`, `warn`, `error`) trong test fixtures, rồi assert trực tiếp:
    - Native severity SVG có class `shrink-0`, `overflow-visible`, `mt-0.5`.
    - Message content div có class `items-start`.
  - [x] Mutation test có bước làm RED assertion liên quan PassThrough của toast (bỏ binding `[pt]`, hoặc bỏ class `overflow-visible`/`mt-0.5`) -> restore -> GREEN.

- [x] **3. Default page / Root redirect và Routing Registry:**
  - [x] `src/app/core/routing/constants/routes.constants.ts`:
    - `ROUTES_REGISTRY.home` cập nhật `path: 'home'`, `router: '/home'`.
    - Đảm bảo hàm kiểm tra tính toàn vẹn `validateRegistryStructure` tiếp tục PASS (router khớp canonical path `'/home'`).
  - [x] `src/app/app.routes.ts`:
    - Bổ sung đúng 1 technical redirect route ở đầu danh sách routes (trước AppLayout shell):
      ```ts
      {
        path: '',
        pathMatch: 'full',
        redirectTo: ROUTES_REGISTRY.login.router,
      }
      ```
    - Giữ nguyên cấu trúc shell layout `AppLayout` với lazy routes con (bao gồm `Landing` tại `/home` và `Demo` tại `/demo`).
    - Giữ nguyên route `/auth/login`, các redirect tương thích `/auth` và `/login`, các standalone routes `/403`, `/404`, và wildcard `**` -> `/404`.
  - [x] `src/app/core/routing/guest.guard.ts`:
    - Cập nhật fallback redirect khi authenticated user truy cập login route từ `router.createUrlTree(['/'])` thành `router.createUrlTree([ROUTES_REGISTRY.home.router])` (`['/home']`), ngăn chặn hoàn toàn redirect loop `/` -> `/auth/login` -> `/`.
    - Bảo toàn logic kiểm tra cả `authenticated` và `checking` -> `authenticated`; có `returnUrl` an toàn thì redirect tới `returnUrl`; không có hoặc invalid thì fallback về `/home`.
  - [x] `src/app/features/auth/login/login.ts`:
    - Cập nhật fallback navigation sau khi đăng nhập thành công từ `sanitizeReturnUrl(returnUrlStr) ?? '/'` thành `sanitizeReturnUrl(returnUrlStr) ?? ROUTES_REGISTRY.home.router`, đảm bảo người dùng đăng nhập xong chuyển hướng tới `/home` thay vì bị dội ngược lại `/auth/login`.
    - Bảo toàn điều hướng tới `returnUrl` an toàn khi có query param hợp lệ.
  - [x] Cập nhật toàn diện các unit test và integration test liên quan (R1):
    - `src/app/core/routing/guest.guard.spec.ts`: cập nhật assertion fallback sang `ROUTES_REGISTRY.home.router` (`'/home'`).
    - `src/app/features/auth/login/login.spec.ts`: cập nhật assertion fallback navigation sang `ROUTES_REGISTRY.home.router` (`'/home'`).
    - `src/app/layout/menu-builder.spec.ts`: cập nhật assertion tìm item home sang `ROUTES_REGISTRY.home.router` (`'/home'`).
    - `src/app/app.routes.spec.ts`:
      - Cập nhật whitelist `ALLOWED_REDIRECT_PATHS = new Set(['', 'auth', 'login'])`.
      - Cập nhật `resolveRouteTree` cho phép technical redirect với `path: ''` (bảo đảm kiểm tra `path === undefined` riêng biệt, không bỏ qua kiểm tra path rỗng, nested, duplicate hay metadata trái phép).
      - Cập nhật integration test điều hướng: truy cập `/` chuyển hướng tới `/auth/login` (render `Login`), truy cập `/home` render `Landing` bên trong `AppLayout`.
      - Giữ assertion canonical literal độc lập (ví dụ `expect(leaf.canonicalUrl).toBe('/home')`), không dùng assertion vòng lặp tự xác nhận registry.
    - `src/app/core/routing/routing-integration.spec.ts`:
      - Cập nhật kịch bản Home (lines 185–211, 218–225, 295–344) điều hướng tới `/home` thay vì `'/'` để kiểm tra `AppLayout`, `Landing`, và title strategy.
      - Bổ sung kịch bản riêng: truy cập anonymous tại root `'/'` chuyển hướng tới `/auth/login`, render `Login` trực tiếp không có `AppLayout`, cập nhật title và duy trì singleton toast.
      - Giữ nguyên các kịch bản kiểm tra unmount/remount layout, toast ngoài layout, và guard settlement.
    - `src/app/layout/app-layout.spec.ts`:
      - Dòng 117: Sửa fixture route Home trong `provideRouter` thành `{ path: 'home', title: 'Home', component: StubPageComponent }`.
      - Dòng 708ff (fixture callback PT): Cập nhật fixture kiểm tra context item của Home theo router link `'/home'`.
      - Dòng 747–780: Sửa selector query anchor từ `a[href="/"]` thành `a[href="/home"]` (do menu production sinh theo `ROUTES_REGISTRY.home.router`), cập nhật điều hướng active route và mất `aria-current`.
      - Dòng 1201ff: Sửa selector `a[href="/"]` thành `a[href="/home"]` và kiểm tra active state với matrix/query/fragment.
      - Phân định rõ: không thay thế bừa bãi mọi `'/'` vô điều kiện trong các fixture độc lập (như title strategy hoặc sanitizer).
  - [x] Mutation tests có bước làm RED assertions:
    - Bỏ `pathMatch: 'full'` trên root redirect trong `app.routes.ts` -> RED.
    - Đổi target root redirect sang route khác -> RED.
    - Sai fallback trong `guestGuard` (đổi về `'/'`) -> RED.
    - Khôi phục chính xác byte/content -> GREEN.

- [x] **4. Browser Verification trên trình duyệt thật (MCP `chrome-devtools`):**
  - [x] Chạy context anonymous sạch, tuyệt đối không submit auth form, không gọi API backend, không đọc/ghi/xóa auth storage/secrets.
  - [x] Ghi rõ viewports thật (375x667 và 1280x800) và DPR (device scale factor).
  - [x] Nếu profile Chrome bận: ghi nhận UNVERIFIED, không tự can thiệp cấu hình MCP.
  - [x] Đo computed style của focus ring trên `InputText` và `Password` tại trang `/auth/login` và `/demo`:
    - Kiểm tra `box-shadow` có spread 3px, blur 0, offset 0, màu alpha 25% (transparent 75%) trên cả Light mode và Dark mode (`.app-dark`).
    - Không tự nhận đạt chuẩn WCAG AA nếu chưa đo tương phản thực tế trên nền; ghi nhận đúng giá trị computed style đo được.
    - Kiểm tra invalid state theo đúng hành vi source hiện tại: focus có border primary xanh + shadow 3px 75% transparent; blur có border đỏ `invalidBorderColor` và thông báo lỗi.
    - Kiểm tra keyboard focus (Tab/click) và forced-colors mode (`outline: 2px solid Highlight; outline-offset: 1px`).
  - [x] Kích hoạt hiển thị Toast từ các điểm UI production có sẵn:
    - Toast `success` tại `/demo` (qua nút "Hiển thị" gọi `showToast()`).
    - Toast `info` tại `/auth/login` (qua nút "Forgot password?").
    - Tuyệt đối không thêm nút debug hay service hook vào production để kích hoạt toast warn/error.
    - Đo actual rect của SVG icon và dòng summary text đầu tiên; xác nhận tâm quang học icon thẳng hàng với text summary (nhờ `mt-0.5` = 1.75px).
    - Kiểm tra clipping trên các ancestor containers; inspect ảnh chụp SVG icon không bị cắt nét vẽ.
    - Kiểm tra text wrapping trên mobile viewport 375px: ghi nhận trung thực hành vi của chuỗi i18n hiện có, không bịa đặt nội dung nhiều dòng.
  - [x] Kiểm tra điều hướng URL trực tiếp:
    - Truy cập root URL `http://localhost:4200/`: URL tự động chuyển hướng thành `http://localhost:4200/auth/login` và render màn hình đăng nhập (không render AppLayout/Home).
    - Truy cập trực tiếp `http://localhost:4200/home`: hiển thị trang Home (Landing) bên trong AppLayout.
    - Truy cập trực tiếp `http://localhost:4200/demo`: hiển thị trang Demo bên trong AppLayout.
    - Truy cập trực tiếp `http://localhost:4200/403`: hiển thị trang Forbidden. Bấm nút "Về trang chủ" chuyển hướng tới `/home`.
    - Truy cập trực tiếp `http://localhost:4200/404`: hiển thị trang NotFound. Bấm nút "Về trang chủ" chuyển hướng tới `/home`.
    - Truy cập route không tồn tại `http://localhost:4200/duong-dan-khong-ton-tai`: chuyển hướng về `/404` (wildcard hoạt động đúng).

- [x] **5. Tám cổng chất lượng dự án và Quy trình Gate (R2):**
  - [x] `npm run build`: 0 error, 0 warning.
  - [x] `npm run lint`: sạch 100%.
  - [x] `npm run format:check`: sạch 100%.
  - [x] `npm test -- --watch=false`: test suite chạy đúng một lần duy nhất qua wrapper `run-evidence.ps1`.
    - **Quy tắc nghiêm ngặt:** Giữ nguyên kết quả thực tế (exit code và log); nếu có timeout/failure, báo cáo trung thực với Navigator; **tuyệt đối không tự ý retry, partition, hoặc dùng `--include` bổ sung để tự đóng gate**. Quyết định task-only exception (nếu có) chỉ do Navigator ban hành.
    - Các test cục bộ phục vụ development/mutation được tách biệt rõ ràng, không gộp vào bằng chứng full gate.
  - [x] `node ./node_modules/typescript/bin/tsc --noEmit -p tsconfig.spec.json`: 0 type error.
  - [x] `npm run check:site-identity`: PASS.
  - [x] `npm run api:check`: ghi nhận đúng trạng thái known drift (exit code 1, sidecar MATCH; không tự ý api:sync).
  - [x] `npm run check:licenses`: PASS.
  - [x] Dừng ở trạng thái `REVIEW`.

---

## Execution Plan — chờ duyệt trước khi code

Rule đã đọc:
- `.rules/angular.md`: Zoneless, OnPush, standalone components, JSDoc tiếng Anh cho hàm/phương thức có tên, dependency boundaries, quy tắc không `::ng-deep`.
- `.rules/styling.md`: PrimeNG theme preset, token system, Aura preset, PassThrough (`[pt]`) cho component PrimeNG, Tailwind CSS v4 entry và utilities, không SCSS rỗng/không cần thiết.
- `.rules/routing.md`: Route registry là single source of truth, `ROUTES_REGISTRY`, `routeFor`, layout shell, technical redirects, `guestGuard`, `authGuard`, wildcard 404.
- `.rules/testing.md`: Vitest qua `@angular/build:unit-test`, zoneless testing harness, mutation testing (RED -> restore -> GREEN), bằng chứng bất biến qua `run-evidence.ps1`, kiểm tra browser anonymous an toàn.

Component PrimeNG đã tra cứu MCP:
- `mcp__primeng__get_component_pt(component: 'toast')`: Xác nhận các slot PassThrough `messageContent`, `messageIcon`, `messageText`, `summary`, `detail`.
- `mcp__primeng__get_component_tokens(component: 'toast')`: Rà soát 68 design tokens của toast (icon size, content padding, gap...), xác nhận không có token cho icon margin-top hay content align-items -> PassThrough là công cụ chuẩn mực và chính xác nhất theo quy định PrimeNG 21.

### Bảng kế hoạch triển khai

| # | Bước | File tạo / sửa | Kiểm chứng |
| --- | --- | --- | --- |
| 1 | Cập nhật focus ring trong `AppPreset` và kiểm kê overrides | Sửa `src/app/core/theme/constants/app-preset.constants.ts` | Token `formField.focusRing.shadow` đổi sang 3px và 75% transparent. Build không lỗi. |
| 2 | Cập nhật unit test cho `AppPreset` và thực hiện mutation | Sửa `src/app/core/theme/app-preset.spec.ts` | Test `app-preset.spec.ts` PASS. Thực hiện mutation (đổi shadow sang 2px hoặc 35% transparent) xác nhận test RED -> restore byte/hash -> GREEN. |
| 3 | Cấu hình PassThrough cho `p-toast` dùng chung | Sửa `src/app/app.ts`<br>Sửa `src/app/app.html` | Định nghĩa `APP_TOAST_PT` với `messageContent: { class: 'items-start' }` và `messageIcon: { class: 'shrink-0 overflow-visible mt-0.5' }`. Gán `[pt]="toastPt"` trên `<p-toast>`. |
| 4 | Viết unit test cho PassThrough của Toast và thực hiện mutation | Sửa `src/app/app.spec.ts` | Test `app.spec.ts` render App + p-toast thật, gọi MessageService kích hoạt 4 severities, assert class trên native severity SVG và messageContent. Thực hiện mutation (bỏ `[pt]` binding hoặc bỏ `overflow-visible`/`mt-0.5`) xác nhận test RED -> restore -> GREEN. |
| 5 | Cập nhật Route Registry cho Home (`/home`) | Sửa `src/app/core/routing/constants/routes.constants.ts` | `ROUTES_REGISTRY.home.path = 'home'`, `router = '/home'`. Chạy `routes.registry.spec.ts` PASS. |
| 6 | Thêm root redirect `"/"` và cập nhật các guards / navigation | Sửa `src/app/app.routes.ts`<br>Sửa `src/app/core/routing/guest.guard.ts`<br>Sửa `src/app/features/auth/login/login.ts` | Thêm root redirect route `{ path: '', pathMatch: 'full', redirectTo: ROUTES_REGISTRY.login.router }`. Cập nhật fallback của `guestGuard` và `login.ts` sang `ROUTES_REGISTRY.home.router` để triệt tiêu redirect loop. |
| 7 | Cập nhật unit test và integration test định tuyến (R1) | Sửa `src/app/core/routing/guest.guard.spec.ts`<br>Sửa `src/app/features/auth/login/login.spec.ts`<br>Sửa `src/app/layout/menu-builder.spec.ts`<br>Sửa `src/app/app.routes.spec.ts`<br>Sửa `src/app/core/routing/routing-integration.spec.ts`<br>Sửa `src/app/layout/app-layout.spec.ts` | Toàn bộ tests của route, guard, login, menu builder, routing integration và app layout PASS 100%. Thực hiện mutations (bỏ `pathMatch: 'full'`, sai target root redirect, sai fallback guard) xác nhận tests RED -> restore -> GREEN. |
| 8 | Kiểm chứng trên trình duyệt thật (MCP `chrome-devtools`) | Chạy dev server và browser headless | Thu thập bằng chứng computed style focus ring (Light/Dark/Forced-colors), toast icon alignment và không clipping (success trên `/demo`, info trên `/auth/login`), kiểm tra điều hướng root `"/"` -> `/auth/login`, `/home`, `/demo`, `/403`, `/404`. |
| 9 | Chạy kiểm tra 8 cổng chất lượng và bàn giao | Ghi evidence vào `.sdd/evidence/` | Build, lint, format, full test (1 lần qua wrapper, giữ exit code thật), typecheck, site-identity, api:check, check:licenses. Dừng ở trạng thái REVIEW. |

---

### Phân tích chuyên sâu: Kiểm kê Override Focus Ring

Kiểm kê toàn diện các file trong repo liên quan đến `formField.focusRing`:
1. `src/app/core/theme/constants/app-preset.constants.ts`:
   - Dòng 31–40: Định nghĩa `semantic.formField.focusRing`. Đây là **nguồn duy nhất** chi phối toàn bộ các form fields kế thừa preset PrimeNG (`pInputText`, `p-password`, `p-select`, `p-textarea`, `p-datepicker`).
   - Cần sửa: `shadow: '0 0 0 3px color-mix(in srgb, {primary.color}, transparent 75%)'`.
2. `src/styles.scss`:
   - Dòng 6–14: Fallback trợ năng `@media (forced-colors: active)` cho `.p-inputtext:enabled:focus`, `.p-textarea:enabled:focus`, `.p-select:not(.p-disabled).p-focus`:
     `outline: 2px solid Highlight; outline-offset: 1px;`.
   - Đánh giá: Không xung đột. Khi High Contrast tắt, browser áp dụng `box-shadow` từ `AppPreset`. Khi High Contrast bật, browser loại bỏ box-shadow và áp dụng outline 2px này. **Giữ nguyên trạng**.
3. `src/tailwind.css`:
   - Không chứa bất kỳ rule nào can thiệp vào `box-shadow` hay `focus-ring` của form controls.
4. Component Templates (`login.html`, `demo.html`):
   - `login.html`: `input#login-username` và `p-password` chỉ mang utility `forced-colors:focus:outline-[Highlight]`, không có class can thiệp vào `focus:ring` hay `focus:shadow`.
   - Kết luận: Không tồn tại override trái phép hoặc xung đột cục bộ nào. Sửa tại `AppPreset` sẽ áp dụng nhất quán và an toàn cho toàn bộ ứng dụng.

---

### Phân tích chuyên sâu: Ngăn chặn Redirect Loop và Bảo toàn luồng sau Đăng nhập

1. **Nguyên nhân tiềm ẩn vòng lặp chuyển hướng (Redirect Loop):**
   - Nếu root `'/'` chuyển hướng tới `/auth/login`:
   - Khi một người dùng đã xác thực (authenticated) truy cập vào `/`:
     1. URL `'/'` kích hoạt technical redirect đưa người dùng tới `/auth/login`.
     2. Route `/auth/login` có guard `guestGuard` (`guestOnly: true`).
     3. `guestGuard` phát hiện session là `authenticated`. Hiện tại, dòng 28 & 32 của `src/app/core/routing/guest.guard.ts` viết:
        `return router.createUrlTree(['/']);`
     4. Guard chuyển hướng người dùng quay trở lại `'/'`.
     5. URL `'/'` lại tiếp tục redirect tới `/auth/login`!
     -> **Kết quả:** Angular Router báo lỗi `Error: Detected a routing loop`.
   - Tương tự, tại `src/app/features/auth/login/login.ts` dòng 556:
     `const target = sanitizeReturnUrl(returnUrlStr) ?? '/';`
     `await this.router.navigateByUrl(target);`
     Nếu người dùng đăng nhập bình thường mà không có `returnUrl`, fallback `'/'` sẽ điều hướng họ tới `'/'`, nơi tiếp tục bị redirect trở lại `/auth/login`!

2. **Giải pháp kiến trúc dứt điểm:**
   - Cập nhật `ROUTES_REGISTRY.home`:
     ```ts
     home: {
       path: 'home',
       router: '/home',
       title: 'Home',
       displayInNav: true,
       icon: 'pi pi-home',
       protected: false,
     }
     ```
   - Định nghĩa đúng 1 technical redirect tại `src/app/app.routes.ts`:
     ```ts
     {
       path: '',
       pathMatch: 'full',
       redirectTo: ROUTES_REGISTRY.login.router,
     }
     ```
   - Cập nhật `guestGuard` (`src/app/core/routing/guest.guard.ts`):
     ```ts
     return router.createUrlTree([ROUTES_REGISTRY.home.router]); // ['/home']
     ```
   - Cập nhật `login.ts`:
     ```ts
     const target = sanitizeReturnUrl(returnUrlStr) ?? ROUTES_REGISTRY.home.router;
     await this.router.navigateByUrl(target);
     ```
   - **Lợi ích:**
     - Phân tách rõ ràng giữa trang cửa ngõ mặc định (root redirect `/` -> `/auth/login`) và trang nội dung chính sau đăng nhập (`/home`).
     - Triệt tiêu hoàn toàn nguy cơ vòng lặp redirect loop.
     - Các nút "Back to Home" (`[routerLink]="routesRegistry.home.router"`) trên trang 403 và 404 tự động dẫn về `/home`, không bị dội ngược lại trang login.
     - Giữ nguyên toàn bộ các direct routes: `/home`, `/demo`, `/403`, `/404`, `/auth/login`.
     - Giữ nguyên wildcard `**` dẫn về `/404`.

---

### Files không đụng tới

- Toàn bộ tầng core HTTP và Auth logic: `src/app/core/http/`, `src/app/core/auth/auth.service.ts`, `auth.guard.ts`, token storage, Web Locks, cookie management.
- Backend API contract và generated files: `src/app/core/api/`, `openapi/`.
- Quản trị dự án: `CLAUDE.md`, `AGENTS.md`, `.rules/`, `.sdd/specs/`, `.sdd/rfcs/`.
- Cấu hình dự án: `package.json`, `package-lock.json`, `angular.json`, `tsconfig.json`.
- Giao diện form login: `src/app/shared/components/app-form-label/`, bố cục card login, form validation.

---

### Test Strategy & Mutation Plan (R1 & R2)

1. **Test Suite `app-preset.spec.ts`:**
   - Kiểm tra `formFieldFocusRing['shadow']` bằng `'0 0 0 3px color-mix(in srgb, {primary.color}, transparent 75%)'`.
   - **Mutation 1:** Đổi giá trị `shadow` trong `app-preset.constants.ts` thành `'0 0 0 2px color-mix(in srgb, {primary.color}, transparent 75%)'` -> Chạy test -> Xác nhận RED tại `app-preset.spec.ts:96` -> Restore exact bytes -> GREEN.

2. **Test Suite `app.spec.ts` (Toast PassThrough):**
   - Render `App` + `<p-toast>` thật trong DOM.
   - Gọi `messageService.add(...)` cho cả 4 severities (`success`, `info`, `warn`, `error`).
   - Query trực tiếp phần tử DOM native SVG icon: assert có class `shrink-0`, `overflow-visible`, `mt-0.5`.
   - Query phần tử DOM content: assert có class `items-start`.
   - **Mutation 2a:** Xóa binding `[pt]="toastPt"` trên `<p-toast>` trong `app.html` -> Chạy test -> Xác nhận RED (thiếu class trên SVG/content) -> Restore -> GREEN.
   - **Mutation 2b:** Xóa class `overflow-visible` hoặc `mt-0.5` trong `APP_TOAST_PT.messageIcon.class` -> Chạy test -> Xác nhận RED -> Restore -> GREEN.

3. **Test Suite `app.routes.spec.ts` & Integration Tests:**
   - Kiểm tra whitelist `ALLOWED_REDIRECT_PATHS = new Set(['', 'auth', 'login'])`.
   - Kiểm tra `resolveRouteTree`: bắt lỗi nếu có redirect lồng nhau (parentSegments không rỗng), bắt lỗi nếu thiếu `pathMatch: 'full'`, bắt lỗi nếu path không nằm trong whitelist hoặc mang metadata/providers trái phép.
   - Kiểm tra điều hướng:
     - `await harness.navigateByUrl('/')` -> URL chuyển thành `/auth/login`, component là `Login`.
     - `await harness.navigateByUrl('/home')` -> URL là `/home`, component là `AppLayout` chứa `Landing`.
     - `await harness.navigateByUrl('/demo')` -> URL là `/demo`, component là `AppLayout` chứa `Demo`.
   - Canonical URL expectations độc lập: `expect(leaf.canonicalUrl).toBe('/home')` (không tự so sánh với `item.router`).
   - **Mutation 3a:** Đổi root redirect trong `app.routes.ts` thành `redirectTo: '/home'` -> Chạy test -> Xác nhận RED tại integration test root redirect -> Restore -> GREEN.
   - **Mutation 3b:** Bỏ `pathMatch: 'full'` trên root redirect trong `app.routes.ts` -> Chạy test -> Xác nhận RED tại `app.routes.spec.ts` -> Restore -> GREEN.

4. **Test Suite `routing-integration.spec.ts` (R1):**
   - Scenario 1: `await router.navigateByUrl('/')` -> Chuyển hướng tới `/auth/login`, `AppLayout` không được mount, `Login` render dưới router-outlet, 1 global toast được bảo tồn.
   - Scenario 2: `await router.navigateByUrl('/home')` -> `AppLayout` được mount, `Landing` render trong `<main>`, 1 global toast được bảo tồn.
   - Scenario 3: Chuyển tiếp giữa `/home` -> `/auth/login` (unmount layout) -> `/demo` (remount layout), toast hoạt động ngoài layout.
   - Scenario 4: Title strategy: `/home` -> `Trang chủ - HQSCare Web`; `/demo` -> `Trang mẫu - HQSCare Web`; `/auth/login` -> `Đăng nhập - HQSCare Web`.
   - **Mutation 4:** Đổi fallback của `guestGuard` thành `router.createUrlTree(['/'])` -> Chạy test -> Xác nhận RED -> Restore -> GREEN.

5. **Test Suite `app-layout.spec.ts` (R1):**
   - Dòng 117: Route fixture Home trong `provideRouter` đổi thành `{ path: 'home', title: 'Home', component: StubPageComponent }`.
   - Dòng 747–780: Selector query anchor đổi thành `a[href="/home"]`. `router.navigateByUrl('/home')` kích hoạt `aria-current="page"`; khi chuyển sang `/demo`, `a[href="/home"]` mất `aria-current`.
   - Dòng 1201ff: Selector `a[href="/home"]` active khi navigate tới `/home?ref=banner#intro`.
   - Giữ nguyên các fixture độc lập của title và sanitizer.

6. **Test Suite `guest.guard.spec.ts` & `login.spec.ts`:**
   - `guest.guard.spec.ts`: Xác nhận khi session là `authenticated` (và `checking` -> `authenticated`), redirect tới `/home` khi không có `returnUrl` an toàn. Giữ nguyên redirect tới safe `returnUrl`.
   - `login.spec.ts`: Xác nhận khi login thành công không có returnUrl, điều hướng tới `/home`. Giữ nguyên redirect tới safe `returnUrl`.

---

### Browser Verification Strategy (MCP `chrome-devtools`) (R2)

- **An toàn bảo mật:** Context hoàn toàn anonymous, không submit form đăng nhập, không gọi API backend, không thao tác với credential thật, không đọc token hay auth cookie.
- **Môi trường & Viewports:**
  - Viewports: Mobile (375x667) và Desktop (1280x800).
  - Ghi nhận thông số màn hình: Device Scale Factor (DPR), actual viewport dimensions.
  - Theme: Light, Dark (`.app-dark`), và Windows High Contrast (`forced-colors: active`).
  - Nếu profile Chrome bận: ghi nhận UNVERIFIED, không chỉnh sửa file profile MCP.
- **Nội dung kiểm chứng thị giác:**
  1. **Focus Ring (3px, 75% transparent):**
     - Tại `/auth/login`: Thao tác Click và Tab focus vào `input#login-username` và `#login-password`.
     - Đo computed styles: `box-shadow` có spread 3px, blur 0, offset 0, màu alpha 0.25 của primary color.
     - So sánh giữa valid focus (border primary + shadow 3px) và invalid focus (border primary + shadow 3px) và invalid blur (border đỏ lỗi + error text).
     - Kiểm tra forced-colors mode (`outline: 2px solid Highlight; outline-offset: 1px`).
     - Không tuyên bố WCAG AA nếu chưa đo tương phản thực tế trên nền; ghi nhận đúng giá trị computed style đo được.
     - Kiểm tra đối chứng: Button, ToggleSwitch giữ nguyên focus ring riêng, không bị ảnh hưởng.
  2. **Toast Icon Alignment & Không clipping (R2):**
     - Dùng các điểm UI có sẵn trong production:
       - Toast `success` tại `/demo` (bấm nút "Hiển thị" gọi `showToast()`).
       - Toast `info` tại `/auth/login` (bấm "Forgot password?" gọi `onForgotPassword()`).
     - Tuyệt đối không thêm nút debug hay service hook vào code production để kích hoạt toast warn/error.
     - Đo actual bounding rect của SVG icon và dòng text summary đầu tiên: xác nhận icon được căn chỉnh quang học thẳng hàng với summary (nhờ `mt-0.5` = 1.75px trên root 14px).
     - Kiểm tra clipping trên các ancestor containers của toast; inspect ảnh chụp SVG icon không bị cắt xén nét viền.
     - Kiểm tra text wrapping trên mobile viewport 375px: ghi nhận trung thực hành vi của chuỗi i18n hiện có, không bịa đặt nội dung nhiều dòng.
  3. **Root Redirect & Direct Navigation:**
     - Mở trình duyệt truy cập `http://localhost:4200/`: URL tự động cập nhật thành `http://localhost:4200/auth/login`, giao diện hiển thị Login card (không render AppLayout/Home).
     - Truy cập `http://localhost:4200/home`: URL là `/home`, hiển thị AppLayout và Landing page.
     - Truy cập `http://localhost:4200/demo`: URL là `/demo`, hiển thị AppLayout và Demo page.
     - Truy cập `http://localhost:4200/403` và `http://localhost:4200/404`: hiển thị đúng standalone pages; click nút "Back to Home" chuyển hướng chính xác về `/home`.
     - Truy cập route không tồn tại `http://localhost:4200/invalid-url`: rơi vào wildcard chuyển hướng về `/404`.

---

### Rủi ro và Giả định

- **Rủi ro 1 (Redirect Loop):** Nguy cơ vòng lặp vô tận nếu `guestGuard` hoặc `login.ts` tiếp tục fallback về `'/'`.
  - *Biện pháp giảm thiểu:* Đã phân tích chi tiết và quy hoạch đồng bộ `ROUTES_REGISTRY.home` sang `path: 'home'`, `router: '/home'`, đồng thời cập nhật fallback của `guestGuard` và `login.ts` sang `ROUTES_REGISTRY.home.router`.
- **Rủi ro 2 (Full Test Suite Timeout trên Windows):** Khi chạy song song toàn bộ 54 test files cùng lúc trên máy Windows, Vitest có thể gặp hiện tượng CPU/IO contention trên jsdom gây timeout cục bộ.
  - *Biện pháp giảm thiểu (R2):* Tuân thủ quy trình gate nghiêm ngặt: Chạy default suite `npm test -- --watch=false` một lần duy nhất qua wrapper `run-evidence.ps1`. Giữ nguyên exit code và log thật; nếu timeout/failure, báo cáo trung thực với Navigator; **tuyệt đối không tự ý retry, partition, hoặc dùng `--include` bổ sung để tự đóng gate**.
- **Giả định:** Người dùng và Navigator chấp thuận phương án chuyển Home từ `'/'` sang `'/home'` trong `ROUTES_REGISTRY` để đáp ứng yêu cầu root `'/'` redirect về login một cách sạch sẽ, an toàn và không gây redirect loop.

---

## Cổng review và duyệt (navigator + người dùng)

- Snapshot navigator **trước approval (r1)**: `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\snapshots\2026-10-27-focus-toast-root-plan-r1` — COMPLETE 2338 files; manifest SHA-256 `C8AFA96E806A2B6D77DD64F466B52045F7CE05DF31E148E7CC51ABA0346D2B32`.
- Plan r1 SHA-256 trong snapshot: `A4233793E9DD9B9176756A8268BFA774A5DB66DE87A9013ECB755A36F037AA10`.
- Navigator review r1: `validation/2026-10-27-focus-toast-root-plan-r1/review.md` — CHƯA DUYỆT, yêu cầu sửa plan-only R1–R2, giữ DRAFT.
- Phiên bản plan hiện tại: r2 (đã cập nhật đầy đủ R1–R2).
- Snapshot navigator **trước approval (r2)**: `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\snapshots\2026-10-27-focus-toast-root-plan-r2`; COMPLETE2338 files, manifest SHA-256 `ABD091362E7E20CFFB1CA7A29395ABD1D8F675EEE26DF67423712F358ABEBE7D`.
- SHA-256 file plan r2 trong snapshot: `9C9963C0BDEA00247E048390BAB3197E5964D669C29A3FA8D7F7194FBB5E5B48`. So r1 chỉ plan đổi; all snapshot/live hashes và membership khớp trước metadata approval. Transcript resume15:03:10Z/Write15:06:23Z thật, chưa code.
- Navigator 2026-10-27: **APPROVED bước1–9 kèm làm rõ**, theo quyền quyết định FE đã được giao; không phải lời duyệt mới của người dùng. Review: `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-27-focus-toast-root-plan-r2\review.md`.
- Phạm vi: 15implementation/testfiles đã kê + plan/evidence; fieldshadow3px/transparent75%, toastPTnativeSVG/summaryalignment, rootfullmatchlogin/Home /home + guard/Loginfallbacktargets/tests. Ngoại lệ hẹp thay yêu cầu Home '/' và rootorder cũ trong governance, không mở quyền sửa .rules/ADR/model/helper/authalgorithm/BE/config/packages.
- Làm rõ bắt buộc theo reviewr2: marginPT được tinh chỉnh nhỏ theo geometry/ảnh thật; mutation bỏbinding/overflow/margin độc lập, rootfullmatch structuralRED và guestfallbackunitRED khôngtimeoutloop. Tests absent/invalid/root/safeReturnUrl + checkingawaitsettlement giữ. Invalidfocus quan sát theo source, không sửa rule cho khớp dự đoán; CPU/IO chỉ giả thuyết, không claimAA từ alpha. Bằng chứng wrappercreateonly, default1lần failurebáo khôngretry/partition/supplemental, browseranonymous/noauthBEsecrets/profilebusyUNVERIFIED.
- Tiếp tục resume cập nhật làm rõ→triển khai ngay→check-constraints→REVIEW trong cùngplan; không vòngplan-only mới, không tickDoD/AC/DONE. Navigator chưa chạy gates/browser cho plan-only; nghiệm thu kết quả riêng sau bàn giao.

---

## Tiến độ

- [x] Bước 1: Cập nhật focus ring trong `AppPreset` và kiểm kê overrides.
- [x] Bước 2: Cập nhật unit test `AppPreset` và thực hiện mutation testing.
- [x] Bước 3: Cấu hình PassThrough `APP_TOAST_PT` cho `<p-toast>` tại root `app.html` & `app.ts`.
- [x] Bước 4: Viết unit test cho PassThrough của Toast (render DOM thật, 4 severities) và thực hiện mutation testing.
- [x] Bước 5: Cập nhật `ROUTES_REGISTRY.home` sang `path: 'home'`, `router: '/home'`.
- [x] Bước 6: Thêm root redirect `"/"` -> `ROUTES_REGISTRY.login.router` và cập nhật fallback của `guestGuard` và `login.ts`.
- [x] Bước 7: Cập nhật unit tests cho routing, guard, login, menu builder, routing integration, app layout và thực hiện mutation testing.
- [x] Bước 8: Navigator bù kiểm chứng browser thật sau bàn giao (anonymous; success tại Demo, info tại Login). Agent chỉ thử MCP và gặp profile busy, vẫn UNVERIFIED ở lần bàn giao; tick này không gán browser proof cho agent.
- [x] Bước 9: Chạy 8 cổng chất lượng (full test 1 lần qua wrapper, không partition), lưu bằng chứng và bàn giao REVIEW.

---

## Issues Encountered

- Đã tiếp thu và hoàn thành sửa đổi plan-only theo phản hồi review R1 và R2 từ Navigator (2026-10-27).
- Gate 2 (Lint): Initial check phát hiện lỗi syntax array type tại `app.spec.ts:128` (`Array<T>` forbidden, sử dụng `T[]`), ghi log `21-gate-lint.txt` exit code 1. Đã sửa sang `('success' | 'info' | 'warn' | 'error')[]` và re-run sạch 100% trong `21b-gate-lint.txt` exit code 0.
- Gate 4 (Full Test Suite một lần duy nhất): Chạy `npm test -- --watch=false` ghi nhận 53 test files passed, 1 test file timeout 5000ms (`app.routes.spec.ts:601` khi chạy đồng thời 54 files trên Windows), 942 tests passed, 1 failed, exit code 1 trong `23-gate-test.txt`. Tuân thủ nghiêm ngặt chỉ đạo của Navigator và review r2: ghi nhận exit code thật, không tự ý retry, không partition, không chạy supplemental để tự đóng gate.
- Browser Verification: Gọi MCP `chrome-devtools` nhận thông báo profile busy ("The browser is already running for C:\Users\hhhtt\.cache\chrome-devtools-mcp\chrome-profile"). Tuân thủ quy định `CLAUDE.md` ("không xoá/khoá profile hay sửa cấu hình MCP để lách"), ghi nhận trạng thái browser là UNVERIFIED do profile busy để Navigator thực hiện kiểm chứng browser độc lập.

---

## Yêu cầu gửi backend (nếu có)

- Không có. Task thuộc phạm vi SHELL (giao diện, styling và định tuyến client-side).

---

## Failed Attempts (không xoá — tránh thử lại cách đã hỏng)

- **Cách đã thử (phiên thăm dò 2026-10-27):** Chạy `npm test` trực tiếp qua PowerShell (14:29, 14:30, 14:46) và chạy `npx vitest` (14:30:27) ngoài wrapper.
  - *Kết quả:* `npx vitest` chạy độc lập bị lỗi thiếu JIT compiler do không qua Angular test runner (`@angular/build:unit-test`), và các lệnh chạy ngoài wrapper không có giá trị làm bằng chứng kiểm chứng bền vững (durable gate proof).
  - *Quyết định:* Không dùng output của các lần chạy đó làm bằng chứng gate; tuyệt đối không chạy `npx vitest` thay cho runner của Angular. Trong pha triển khai, mọi lệnh gate và test suite đầy đủ bắt buộc phải chạy qua wrapper `run-evidence.ps1` một lần duy nhất.

---

## Rollback Point

- Baseline triển khai: snapshot `2026-10-27-focus-toast-root-plan-r2` của Navigator (manifest SHA-256 `ABD091362E7E20CFFB1CA7A29395ABD1D8F675EEE26DF67423712F358ABEBE7D`), cùng metadata approval sau snapshot đã ghi trong review r2. Baseline r1 chỉ là lịch sử plan chưa duyệt.
- Không có package mới được cài đặt.
- Danh sách file dự kiến sửa đổi:
  - `src/app/core/theme/constants/app-preset.constants.ts`
  - `src/app/core/theme/app-preset.spec.ts`
  - `src/app/app.ts`
  - `src/app/app.html`
  - `src/app/app.spec.ts`
  - `src/app/core/routing/constants/routes.constants.ts`
  - `src/app/app.routes.ts`
  - `src/app/core/routing/guest.guard.ts`
  - `src/app/core/routing/guest.guard.spec.ts`
  - `src/app/features/auth/login/login.ts`
  - `src/app/features/auth/login/login.spec.ts`
  - `src/app/layout/menu-builder.spec.ts`
  - `src/app/app.routes.spec.ts`
  - `src/app/core/routing/routing-integration.spec.ts`
  - `src/app/layout/app-layout.spec.ts`

---

## Kết quả cuối

- **ĐẠT — Navigator nghiệm thu DONE ngày 2026-10-28.** Review tổng hợp: `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-28-focus-toast-root-result-r1\review.md`.
- Đúng 15 source/test files đã duyệt; ring field 3px/alpha 25%, toast PT trên native SVG và summary, root full-match Login/Home `/home` cùng fallback/test regression. Không đổi auth algorithm/helper/BE/config/packages/governance.
- Navigator tự chạy build/lint/format/typecheck/site-identity/licenses PASS; default full suite một lần **943/943 tests, 54/54 files PASS**. Kết quả agent **942 PASS + 1 timeout, exit 1** được giữ nguyên, không suy nguyên nhân CPU/IO.
- `api:check` vẫn **exit 1, known DRIFT; sidecar MATCH**, ngoại lệ task SHELL đã duyệt; không sync. BE SHA-256 `2F981E3FA1BFBCA8751D8E697A15609F56BDEF28D86C6DBF592A2C997453325E`; FE sidecar `254557809BFC9C204465C2938DE20181D3357D9B1339C07588A348C6F0583621`.
- Navigator 8 mutation độc lập đều RED assertion liên quan → exact byte/hash restore → 35/35 tests/4 files GREEN. Countercheck Router thật với root returnUrl query/fragment 3/3 PASS, không loop; hai test tạm restore nguyên byte.
- Browser thật actual 375×667 và 1280×800, DPR 1: Light/Dark field shadow; invalid focus/blur theo source; forced-colors outline 2px/offset 1px; Button/ToggleSwitch giữ focus riêng 2px/offset 2px; success/info icon nguyên nét/căn summary, mobile detail wrap thật; root/direct routes/404/Home links đạt. Không submit auth/gọi BE/đọc secrets; đã dọn đúng page/server sở hữu. Warn/error chỉ unit DOM, không claim browser bốn severity hoặc WCAG AA/contrast chưa đo.
- Agent browser profile busy vẫn UNVERIFIED trong lịch sử; Navigator đã bù proof độc lập. Lần preset RED đầu của agent không được tính mutation; Navigator bổ sung đủ. Failed/expired/wrong-viewport evidence giữ nguyên, không dùng làm proof.
- Snapshot bàn giao `2026-10-28-focus-toast-root-result-r1`: COMPLETE 2372 files, manifest `F807EC3599FBE2C41688C4156BE946353630F60F28836378FAC57F0C53A44B2D`; toàn cây khớp sau restore. Navigator chỉ đổi metadata plan để đóng task; hash/membership cuối tại `final-integrity.json`, mốc DONE `snapshots/2026-10-28-focus-toast-root-done` và `done-baseline.json` trong validation. Không tạo vòng sửa mới.

---

## Đề xuất trạng thái ADR (agent ghi, người duyệt quyết)

| ADR | Trạng thái hiện tại | Đề xuất | Bằng chứng (tên test / lệnh) |
| --- | --- | --- | --- |
| ADR-FE-001 | APPROVED | Giữ nguyên | Theme preset/Public PT PrimeNG 21; computed/browser evidence trong review, không kết luận WCAG AA khi chưa đo contrast |
| ADR-FE-004 | APPROVED | Giữ nguyên (bổ sung root redirect) | Route registry là nguồn duy nhất; root redirect kỹ thuật bảo toàn tính toàn vẹn registry |

---

## Duyệt (chỉ người duyệt ghi)

- Người duyệt: Navigator FE · Ngày: 2026-10-28, theo quyền FE được giao; không gán lời duyệt mới cho người dùng.
- Đã tự chạy lại: tám gates (API known drift giữ nguyên), default 943/943 PASS; tám mutation + restore/GREEN; browser anonymous thật và kiểm hash toàn cây. Xem review kết quả r1 cùng raw evidence.
- Kết luận: **DONE — đã nghiệm thu**, không còn lỗi chặn. Các checkbox bên trên do Navigator xác nhận; yêu cầu dừng REVIEW áp dụng cho agent ở thời điểm bàn giao. Ngoại lệ API drift có chủ đích; lịch sử timeout/browser busy không bị xóa hoặc đổi thành PASS.
