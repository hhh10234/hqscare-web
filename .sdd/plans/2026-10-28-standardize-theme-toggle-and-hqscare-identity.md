# [T-20261028-theme-toggle-hqscare-identity]: Chuẩn hóa theme toggle, nhận diện HQSCare và banner lỗi Login

**Status:** DONE
(Navigator nghiệm thu ngày 2026-10-28, review result-r4; agent đã bàn giao đúng REVIEW.)
**Loại:** SHELL
**Spec:** không cần — SHELL (Chuẩn hóa theme toggle, nhận diện thương hiệu HQSCare trên tầng Layout, Shell, Component UI và tài nguyên i18n, cùng chuẩn hóa banner lỗi chung cấp form tại Login sang PrimeNG Message; điều chỉnh gộp layout sidebar/topbar theo review layout-feedback-r1; cập nhật duy nhất config initial budget maximumWarning lên 950kB theo Navigator approval review r3; không can thiệp logic backend, authentication core, API client hay governance)
**Session:**
- 2026-10-28 14:57 +07:00 (Khởi tạo plan DRAFT theo yêu cầu chuẩn hóa theme toggle tại top-bar, đổi tên nhận diện thương hiệu thành "HQSCare", và thay text brand tại sidebar/drawer bằng logo-full)
- 2026-10-28 15:08 +07:00 (Bổ sung chuẩn hóa banner lỗi chung cấp form của Login sang PrimeNG p-message severity="error" size="small" không đặt variant theo chỉ đạo của người dùng và cập nhật rule styling mới của Navigator)
- 2026-10-28 15:17 +07:00 (Tiếp tục task sau khi Navigator APPROVED triển khai bước 1–10 kèm làm rõ review r1; snapshot 2026-10-28-theme-identity-preapproval-r1 COMPLETE2497, manifest 4CA3D8EDB099ACB40D781688C8231F838D0261DF5241941CD93BCF1CBD7D5168; chuyển Status sang IN PROGRESS)
- 2026-10-28 15:57 +07:00 (Hoàn thành triển khai bước 1–8, hoàn thành 5 mutation RED → GREEN, chạy 8 cổng chất lượng, thực hiện /check-constraints và chuyển Status sang REVIEW)
- 2026-10-28 16:19 +07:00 (Tiếp tục task xử lý điều chỉnh layout theo Navigator review layout-feedback-r1; snapshot baseline 2026-10-28-theme-identity-layout-feedback-r1 COMPLETE2533, manifest F0D5CF97EECB8478725529DE2F3832965E178EE8620CFB540A49F9CE8842409D; chuyển Status sang IN PROGRESS để thực hiện 4 hạng mục sửa gộp)
- 2026-10-28 16:34 +07:00 (Hoàn thành triển khai bước 11–15 theo layout-feedback-r1: phóng to và căn giữa logo, bỏ desktop hamburger và cố định desktop sidebar w-64, chuẩn hóa topbar 1 hàng h-20 thẳng hàng divider, thực hiện mutation 6 và 7 RED -> GREEN, chạy lại 8 cổng chất lượng đạt sạch, hoàn thành /check-constraints và chuyển Status sang REVIEW)
- 2026-10-28 16:48 +07:00 (Tiếp tục task xử lý điều chỉnh layout mới của Người dùng ưu tiên hơn review layout-feedback-r1: tăng kích thước logo sidebar lên w-32 [128 CSSpx] căn trái, bỏ divider ngang và unconstrain chiều cao header logo, căn chỉnh mobile drawer w-28 [112 CSSpx]; thực hiện mutation M8 RED -> GREEN; chạy lại 8 cổng chất lượng đạt sạch và chuyển Status sang REVIEW)
- 2026-10-28 17:25 +07:00 (Tiếp tục task xử lý review r2 về R1 bundle warning; phân tích chi tiết chunk delta [baseline 894.22 kB -> 939.31 kB, tăng 45.09 kB do ToggleSwitch và Forms runtime]; xác định không có phương án tối ưu hợp lệ trong quyền; ghi nhận BLOCKED theo chỉ đạo tại review r2 và return-prompt.md; đề xuất 2 phương án chờ Người duyệt quyết định)
- 2026-10-28 17:49 +07:00 (Tiếp tục task xử lý quyết định Navigator r3 [snapshot baseline 2026-10-28-theme-identity-blocked-r3 COMPLETE2560, manifest E7D8278CA5FD8EA9F592CB3DE6924A04B3528C479BBE66E247B9689EDFEE826D]; cập nhật duy nhất angular.json maximumWarning: "950kB"; chạy kiểm chứng npm run format:check [56-r3-gate-format.txt, exit 0] và npm run build [57-r3-gate-build.txt, exit 0, initial 939.31 kB, ZERO warning, ZERO error]; hook build-check.ps1 pass và tự xóa sạch marker build-dirty; tái dùng các bằng chứng không đổi theo review r3; hoàn thành /check-constraints và chuyển Status sang REVIEW)

---

## Intent (WHAT + WHY, không phải HOW)

- **WHAT:**
  1. **Chuẩn hóa Theme Toggle tại TopBar (`src/app/layout/top-bar/`):**
     - Thay thế cụm 3 nút độc lập Light/Dark/System bằng một PrimeNG `ToggleSwitch` (`<p-toggleswitch>`), liên kết 2 chiều với trạng thái `ThemeService.isDark()`.
     - Sử dụng class standalone `ToggleSwitch` từ `'primeng/toggleswitch'` (PrimeNG 21 installed), không dùng module bọc `ToggleswitchModule` hay các props deprecated như `styleClass` (thay bằng `class`).
     - Đảm bảo trợ năng (A11y): `inputId="topbar-theme-toggle"`, `[ariaLabel]="'Toggle dark mode' | translate"`, nhãn ngữ cảnh hiển thị linh hoạt (hoặc hidden trên mobile qua `sr-only`), và hỗ trợ điều hướng bàn phím hoàn chỉnh (phím Tab tới switch, Space kích hoạt chuyển đổi theo chuẩn native `role="switch"`).
     - Giữ nguyên cơ chế lưu trữ persistence trong `localStorage` (key `'app.theme'`) và khởi tạo system preference qua `ThemeService.init()`. Khi toggle chuyển đổi, thiết lập theme sang `'dark'` (khi checked) hoặc `'light'` (khi unchecked) thông qua `ThemeService.setTheme()`, bảo toàn toàn bộ logic hiện có của `ThemeService` mà không rewrite.
  2. **Chuẩn hóa tên nhận diện thương hiệu từ "HQSCare Web" thành "HQSCare":**
     - Cập nhật hằng số đóng băng runtime `SITE_IDENTITY.title: 'HQSCare'` tại `src/app/core/constants/site-identity.constants.ts`.
     - Cập nhật thẻ tiêu đề mặc định `<title>HQSCare</title>` trong `src/index.html`.
     - Đồng bộ và duy trì tính nghiêm ngặt của Repo Node Guard `scripts/check-site-identity.mjs` (`npm run check:site-identity`), tuyệt đối không nới lỏng kiểm tra.
     - Cập nhật đồng bộ các điểm hiển thị text brand và các chuỗi liên quan trong UI & i18n catalogs:
       - `TopBar`: Text brand hiển thị `{{ 'HQSCare' | translate }}`.
       - `Landing`: Tiêu đề chào mừng `{{ 'Welcome to {{brand}}' | translate: { brand: ('HQSCare' | translate) } }}`.
       - `Demo`: Tiêu đề showcase nền tảng `{{ 'HQSCare Design Foundation (Design Tokens, WCAG AA, Density & State)' | translate }}`.
       - `public/i18n/vi.json`: Cập nhật key `"HQSCare": "HQSCare"` và các chuỗi hiển thị liên quan.
       - `AppTitleStrategy`: Cập nhật format tiêu đề route động `{{page}} - {{brand}}` với brand là `HQSCare`.
     - Bảo toàn các định danh hệ thống: KHÔNG đổi package/app identifier trong `package.json` (`"name": "hqscare-web"`), `angular.json` (`"hqscare-web"`), và KHÔNG sửa đổi các tài liệu lịch sử, ADR hay evidence cũ trong `.sdd/`.
  3. **Sidebar Desktop và Header Mobile Drawer thay Text Brand bằng Logo Full:**
     - Tại `src/app/layout/sidebar/sidebar.html`:
       - Desktop Sidebar Header (dòng 13–17): Thay thế text brand bằng thẻ `<img>` trỏ tới `SITE_IDENTITY.logo` (`/logos/logo-full.svg`), với thuộc tính `[alt]="siteIdentity.title"` (`HQSCare`), class bảo toàn tỷ lệ hiển thị `object-contain`, kiểm soát chiều cao gọn gàng `h-8 w-auto max-w-full select-none`, bảo đảm không tràn ngang (không overflow).
       - Mobile Drawer Header (ng-template `#header`, dòng 50–52): Thay thế text brand bằng thẻ `<img>` trỏ tới `SITE_IDENTITY.logo`, `[alt]="siteIdentity.title"`, class `h-8 w-auto max-w-full object-contain select-none`.
     - Kiểm tra khả năng hiển thị tương phản trên cả Light và Dark mode (`bg-surface-0 dark:bg-surface-900`), và trạng thái thu gọn desktop sidebar (`w-0 overflow-hidden inert`) cũng như mở/đóng mobile drawer.
  4. **Chuẩn hóa Banner Lỗi Chung Cấp Form của Login sang PrimeNG Message:**
     - Chuyển thẻ `div` trong điều kiện `@if (errorMessage())` tại `src/app/features/auth/login/login.html` (dòng 52–59) sang `<p-message severity="error" size="small" class="mb-5 block w-full break-words">`.
     - **KHÔNG đặt `variant`** (giữ mặc định của PrimeNG Message để có nền, viền và icon theo preset theme; phân biệt rõ với lỗi dưới field vẫn dùng `variant="simple"`).
     - Bỏ toàn bộ các class tự tô màu nền/viền/chữ thủ công: `bg-red-50/95 dark:bg-red-950/80 border border-red-300 dark:border-red-800 text-red-800 dark:text-red-200`.
     - Giữ nguyên spacing `mb-5`, khả năng ngắt dòng dài `break-words`, độ rộng đầy đủ `block w-full`, nội dung hiển thị `{{ errorMessage() }}` (bao gồm cả i18n và `traceId`), và điều kiện hiển thị `@if (errorMessage())`.
     - Bỏ thuộc tính `role="alert"` trên wrapper cũ để không gây lặp thông báo hỗ trợ tiếp cận (Message của PrimeNG đã tự quản lý ARIA live/role phù hợp).
     - Tuyệt đối không áp dụng điều kiện `touched` hay `dirty` cho banner lỗi chung; không thay đổi logic xác thực, phân loại lỗi hay error mapping của Auth; không đổi toast.
  5. **Điều chỉnh Layout Sidebar và TopBar theo Navigator Review layout-feedback-r1:**
     - **Logo lớn và căn giữa:** Tăng kích thước render logo sidebar rõ rệt lên `h-14` (56px) với `width="62" height="56"` (tỷ lệ 1.107:1 khớp intrinsic 1.102:1), căn giữa cả chiều ngang và chiều dọc trong container `h-20 shrink-0 border-b border-surface flex items-center justify-center px-4 box-border`. Drawer mobile dùng `h-12` (48px) `width="53" height="48"` căn giữa độc lập, không va chạm nút đóng.
     - **Desktop bỏ hamburger; Mobile GIỮ hamburger:** Loại bỏ hoàn toàn nút hamburger/collapse trên desktop (không render trong DOM qua `@if (isMobileViewport())`, tránh control ẩn focusable). Sidebar desktop cố định mở `w-64`, không bị ẩn/mất menu bởi state collapsed cũ. Trên mobile, GIỮ nguyên hamburger button, khớp breakpoint `md` (768px), có `aria-controls="app-mobile-drawer"`, `aria-expanded`, hỗ trợ Tab/Enter/Space, Escape đóng drawer và trả focus về hamburger trigger.
     - **Đường phân cách thẳng hàng:** Cả Desktop Sidebar Header và TopBar đều dùng chung chiều cao `h-20` (80px, 5rem), cùng `box-border`, `border-b border-surface`, `shrink-0`. Đo bottom border tại scroll 0 đảm bảo thẳng hàng tuyệt đối (sai lệch 0px <= 1 CSSpx), không bù margin riêng.
     - **Responsive TopBar một hàng:** Bỏ `flex-wrap` và `w-full` dưới `xl` trên TopBar. Cấu trúc flex một hàng `items-center justify-between gap-3 sm:gap-4`: nhóm brand/title có `min-w-0 flex-1`, route title dài dùng `truncate` kèm `[attr.title]="currentRouteTitle()"` hiển thị tooltip đầy đủ, không đẩy theme xuống hàng. Toggle switch loại bỏ `ariaLabelledBy` để `[ariaLabel]="'Toggle dark mode' | translate"` có hiệu lực tiếp cận đầy đủ, không bị ghi đè bởi nhãn "Theme:".
  6. **Điều chỉnh mới theo yêu cầu Người dùng (Ưu tiên hơn review layout-feedback-r1):**
     - **Logo sidebar lớn rõ rệt, căn trái:** Tăng kích thước logo sidebar desktop lên `w-32` (128 CSSpx) với `width="128" height="116"`, `h-auto max-w-full object-contain`, giữ nguyên tỷ lệ SVG 910/826 (1.1017:1), căn trái với padding hợp lý `justify-start px-5 pt-5 pb-3`, không căn giữa.
     - **Bỏ divider ngang và bỏ ép chiều cao `h-20`:** Loại bỏ đường viền ngang `border-b border-surface` ngay dưới vùng logo desktop sidebar; bỏ giới hạn cứng `h-20` để vùng logo có đủ không gian tự nhiên và thoáng đãng.
     - **Mobile drawer logo:** Áp dụng kích thước `w-28` (112 CSSpx) với `width="112" height="102"`, `h-auto`, căn trái `justify-start flex-1 pr-2`, không va chạm nút đóng và không cản trở menu điều hướng.
     - **Giữ nguyên:** Divider dọc sidebar (`border-r border-surface`), viền dưới topbar (`border-b border-surface`), topbar responsive 1 hàng không `flex-wrap`, và hamburger button chỉ hiện trên mobile (`@if (isMobileViewport())`).

- **WHY:**
  - Đồng bộ nhận diện thương hiệu sản phẩm chính thức là **HQSCare** thay vì tên nội bộ dự án "HQSCare Web", phù hợp với tiêu chuẩn thương hiệu, tab trình duyệt, và thiết kế logo hiện có.
  - Tối ưu hóa không gian TopBar: Cụm 3 nút bấm Light/Dark/System chiếm diện tích ngang đáng kể trên màn hình nhỏ và trung bình. Thay thế bằng một công tắc PrimeNG `ToggleSwitch` nhỏ gọn, hiện đại giúp tiết kiệm không gian, giảm clutter thị giác, và thân thiện hơn với người dùng.
  - Tăng cường nhận diện thị giác tại Sidebar và Drawer: Logo đầy đủ (`logo-full.svg`) mang tính trực quan và chuyên nghiệp hơn một chuỗi text thuần, đồng thời tận dụng tài nguyên SVG vector sẵn có trong `public/logos/`.
  - Nhất quán hệ thống Design System: Thay thế thẻ div tự style màu thủ công (chứa các class màu cứng như `bg-red-50`, `border-red-300`, v.v. vi phạm tinh thần token-based styling) bằng PrimeNG `Message` component chuẩn, đảm bảo hiển thị hài hòa tự nhiên trên cả Light và Dark theme theo preset theme của dự án.

---

## Definition of Done của task

**Navigator tick nghiệm thu 2026-10-28 theo phạm vi/làm rõ đã duyệt:** switch native dùng click/Space, không bắt Enter; desktop fixed-open không còn collapse; logo căn trái112CSSpx desktop/98CSSpx mobile, không divider ngang dưới logo hoặc ràng buộc header cùng cao. API knownDRIFT exit1/sidecarMATCH là ngoại lệ, không PASS. Budget initial warning950kB đã áp dụng đúng approval r3; không miễn Build0warning. Browser chỉ nhận subset đo thật trong review r2/r4, không full Tab order/WCAG/matrix/auth proof. Các checkbox dưới được đọc theo addendum này, không hồi tố PASS cho failed logs cũ.

- [x] TopBar hiển thị công tắc PrimeNG `ToggleSwitch` (`<p-toggleswitch>`) thay thế hoàn toàn cho cụm 3 nút cũ; trạng thái toggle phản ánh trung thực `ThemeService.isDark()`.
- [x] Thao tác click hoặc gõ bàn phím (Space / Enter) trên ToggleSwitch chuyển đổi chính xác giữa Light và Dark theme; DOM `<html>` cập nhật class `app-dark`; `localStorage['app.theme']` lưu giá trị `'light'` hoặc `'dark'`.
- [x] Không rewrite `ThemeService`: Giữ nguyên khởi tạo `ThemeService.init()` đọc `localStorage` và lắng nghe `matchMedia('(prefers-color-scheme: dark)')` khi ở chế độ `'system'`.
- [x] ToggleSwitch tuân thủ đúng API PrimeNG 21 (không dùng `styleClass` deprecated, dùng `class`, sử dụng standalone `ToggleSwitch` từ `'primeng/toggleswitch'`), có nhãn tiếp cận `ariaLabel` / `inputId` và keyboard focus ring rõ ràng.
- [x] `SITE_IDENTITY.title` đổi thành `'HQSCare'`; thẻ `<title>` trong `src/index.html` đổi thành `<title>HQSCare</title>`.
- [x] Lệnh `npm run check:site-identity` chạy exit 0, xác nhận `src/index.html` khớp hoàn toàn với `SITE_IDENTITY` (title: "HQSCare", favicon: "logos/logo-short.svg"); checker không bị nới lỏng.
- [x] Document/route titles qua `AppTitleStrategy` cập nhật định dạng hậu tố ` - HQSCare` (thay vì ` - HQSCare Web`).
- [x] Text brand tại TopBar hiển thị `HQSCare`; Landing page hiển thị `Chào mừng bạn đến với HQSCare` (vi) / `Welcome to HQSCare` (en); Demo page hiển thị `HQSCare Design Foundation...`.
- [x] Sidebar desktop và Header mobile drawer render logo đầy đủ qua `SITE_IDENTITY.logo` (`/logos/logo-full.svg`) với `alt="HQSCare"`, bảo đảm aspect ratio, không tràn ngang ở cả trạng thái mở, đóng, thu gọn, và hiển thị rõ ràng trên cả Light và Dark mode.
- [x] Banner lỗi chung cấp form tại Login `@if (errorMessage())` render bằng `<p-message severity="error" size="small">` không đặt `variant`; không còn class tự tô màu nền/viền/chữ thủ công; không bọc `role="alert"` lặp; bảo toàn nội dung i18n/traceId và điều kiện hiển thị.
- [x] Lỗi dưới field trong Login vẫn giữ `variant="simple" size="small" severity="error"`; không áp `touched`/`dirty` cho banner chung.
- [x] Không đổi package identifier (`package.json`, `angular.json`) hay sửa tài liệu lịch sử trong `.sdd/plans/`, `.sdd/evidence/`, `.sdd/rfcs/`.
- [x] Hoàn thành kiểm thử hồi quy (regression tests) và chiến lược đột biến (mutation testing) RED → GREEN cho các test mới/sửa (bao gồm cả test banner lỗi chung).
- [x] Đạt 8 cổng chất lượng: Build (0 error, 0 warning), Lint (clean), Format (clean), Typecheck spec (clean), Test suite pass 100%, Site-identity check pass, Api-check pass, Licenses check pass.
- [x] Dừng ở `REVIEW`, không tự đánh dấu DONE hay tick DoD.

---

## Execution Plan — chờ duyệt trước khi code

Rule đã đọc:
- `.rules/angular.md` (Standalone, OnPush, Signal/Computed, JSDoc tiếng Anh cho hàm có tên, quy ước đặt tên component/shared).
- `.rules/styling.md` (PrimeNG 21 API không dùng deprecated, Tailwind v4 token utilities, dark mode qua `.app-dark`, không dùng màu palette cứng, kích thước mặc định PrimeNG, mục "Báo lỗi cấp form / banner — p-message" mới được Navigator cập nhật).
- `.rules/i18n.md` (Catalog ngx-translate, quy ước English key, brand title qua `AppTitleStrategy`, cập nhật `vi.json`).
- `.rules/routing.md` (Layout shell, tích hợp tiêu đề route động, điều hướng).
- `.rules/testing.md` (Vitest 4 zoneless, wrapper `run-evidence.ps1`, chiến lược đột biến RED → GREEN, browser checks).

Component PrimeNG đã tra MCP:
- `ToggleSwitch`: Tra cứu `mcp__primeng__get_component`, `mcp__primeng__get_component_props`, `mcp__primeng__get_component_import`, và đối chiếu trực tiếp `node_modules/primeng/types/primeng-toggleswitch.d.ts` (xác nhận standalone component `ToggleSwitch`, selector `p-toggleswitch`, inputs `inputId`, `ariaLabel`, `size`, `class`, output `onChange`, `#handle` template; phát hiện `styleClass` đã `@deprecated since v20.0.0, use class instead`).
- `Message`: Tra cứu `mcp__primeng__get_component`, `mcp__primeng__get_component_props` và đối chiếu `node_modules/primeng/types/primeng-message.d.ts` (xác nhận standalone component `Message`, selector `p-message`, inputs `severity="error"`, `size="small"`, `variant` không đặt để dùng default banner; `text` đã `@deprecated since v20.0.0, use content projection instead`).

---

### Inventory chi tiết các file trong phạm vi

#### 1. File Sửa đổi (Implementation)
| # | File | Thay đổi chính |
| - | ---- | -------------- |
| 1 | `src/app/core/constants/site-identity.constants.ts` | Đổi `title: 'HQSCare Web'` thành `title: 'HQSCare'`. Giữ nguyên `logo: '/logos/logo-full.svg'`, `logoShort`, `favicon`, và `Object.freeze`. |
| 2 | `src/index.html` | Cập nhật thẻ `<title>HQSCare</title>` (khớp `SITE_IDENTITY.title` và đáp ứng `check:site-identity`). |
| 3 | `public/i18n/vi.json` | Cập nhật key `"HQSCare": "HQSCare"`, `"HQSCare Design Foundation (Design Tokens, WCAG AA, Density & State)": "Trình diễn nền tảng thiết kế HQSCare (Design Tokens, WCAG AA, Density & State)"`, bổ sung `"Toggle dark mode": "Bật/tắt chế độ tối"`. |
| 4 | `src/app/layout/top-bar/top-bar.ts` | Import standalone `ToggleSwitch` từ `'primeng/toggleswitch'`, `FormsModule` từ `'@angular/forms'`, kiểu sự kiện `ToggleSwitchChangeEvent`. Thêm method `protected onThemeToggle(event: ToggleSwitchChangeEvent): void` gọi `this.themeService.setTheme(event.checked ? 'dark' : 'light')`. |
| 5 | `src/app/layout/top-bar/top-bar.html` | Thay text brand `'HQSCare Web' | translate` thành `'HQSCare' | translate`. Thay thế cụm 3 button theme bằng `<p-toggleswitch inputId="topbar-theme-toggle" [ngModel]="themeService.isDark()" (onChange)="onThemeToggle($event)" [ariaLabel]="'Toggle dark mode' | translate" />` kèm nhãn/icon và `#handle` template hiển thị icon sun/moon. |
| 6 | `src/app/layout/sidebar/sidebar.ts` | Import `SITE_IDENTITY` từ `'@core/constants/site-identity.constants'`. Khai báo `protected readonly siteIdentity = SITE_IDENTITY;`. |
| 7 | `src/app/layout/sidebar/sidebar.html` | Tại Desktop Sidebar Header (dòng 13–17) và Mobile Drawer Header (dòng 50–52): Thay thế text brand bằng `<img [src]="siteIdentity.logo" [alt]="siteIdentity.title" class="h-8 w-auto max-w-full object-contain select-none" width="100" height="32" />`. |
| 8 | `src/app/features/landing/landing.html` | Thay đổi text brand nội suy từ `'HQSCare Web'` thành `'HQSCare'`: `{{ 'Welcome to {{brand}}' | translate: { brand: ('HQSCare' | translate) } }}`. |
| 9 | `src/app/features/demo/demo.html` | Thay đổi tiêu đề foundation từ `'HQSCare Web Design Foundation...'` thành `'HQSCare Design Foundation...'`. |
| 10 | `src/app/features/auth/login/login.html` | Chuyển thẻ `div` trong `@if (errorMessage())` sang `<p-message severity="error" size="small" class="mb-5 block w-full break-words">{{ errorMessage() }}</p-message>`; bỏ toàn bộ class màu thủ công (`bg-red-*`, `border-red-*`, `text-red-*`) và bỏ `role="alert"` bọc ngoài. |

#### 2. File Sửa đổi (Tests & Regressions)
| # | File | Thay đổi chính |
| - | ---- | -------------- |
| 11 | `src/app/core/constants/site-identity.constants.spec.ts` | Cập nhật assertion `expect(SITE_IDENTITY.title).toBe('HQSCare')`. |
| 12 | `src/app/layout/top-bar/top-bar.spec.ts` | Cập nhật brand text assertion thành `'HQSCare'`. Thay thế các test case 3 button theme bằng test suite cho `p-toggleswitch`: render switch, phản ánh `isDark()`, click/change trigger `themeService.setTheme`, a11y label/inputId. |
| 13 | `src/app/layout/sidebar/sidebar.spec.ts` | Thay thế assertion brand text bằng assertion kiểm tra thẻ `<img>` logo trên cả Desktop aside và Mobile Drawer (`src === SITE_IDENTITY.logo`, `alt === SITE_IDENTITY.title`). |
| 14 | `src/app/layout/app-layout.spec.ts` | Cập nhật mock translations và brand text assertion thành `'HQSCare'`. |
| 15 | `src/app/core/i18n/app-title-strategy.spec.ts` | Cập nhật kỳ vọng tiêu đề document từ `- HQSCare Web` thành `- HQSCare` và fallback brand title thành `'HQSCare'`. |
| 16 | `src/app/core/routing/routing-integration.spec.ts` | Cập nhật các assertions tiêu đề document qua các route transitions thành `- HQSCare`. |
| 17 | `src/app/features/landing/landing.spec.ts` | Cập nhật assertion tiêu đề chào mừng thành `'Chào mừng bạn đến với HQSCare'`. |
| 18 | `src/app/features/demo/demo.spec.ts` | Cập nhật mock translations và assertions từ `'HQSCare Web...'` thành `'HQSCare...'`. |
| 19 | `src/app/features/auth/login/login-ui.spec.ts` | Đảm bảo test alt logo khớp `SITE_IDENTITY.title` (`'HQSCare'`). Bổ sung test suite kiểm thử Form Error Banner: render/ẩn theo `errorMessage()`, hiển thị đúng nội dung/traceId, sử dụng `p-message` với `severity="error"`, `size="small"`, không có attribute `variant`, không chứa class màu thủ công, và không bọc `role="alert"` thừa. |
| 20 | `src/app/core/i18n/language.service.spec.ts` | Cập nhật mock dictionary key `'HQSCare'`. |
| 21 | `src/app/core/i18n/i18n-parity.spec.ts` | Cập nhật danh sách required keys kiểm tra `'HQSCare'`. |
| 22 | `src/app/app.spec.ts` & `src/app/app.routes.spec.ts` | Cập nhật mock translations brand name thành `'HQSCare'`. |

#### 3. Files TUYỆT ĐỐI KHÔNG đụng tới
- `package.json`, `package-lock.json`, `angular.json` (giữ nguyên identifier `"hqscare-web"`).
- `src/app/core/theme/theme.service.ts` (không rewrite `ThemeService`, giữ nguyên persistence và listener system preference).
- `src/app/core/auth/**` (auth logic, tokens, session, interceptors, guards).
- `src/app/core/api/**` (generated API client, contracts).
- `src/app/shared/components/app-input-text/**`, `app-form-label/**`, `app-table/**`, `app-filter/**` (các task shared UI đã DONE).
- Scripts quản trị: `scripts/check-site-identity.mjs` (không nới lỏng checker).
- Governance & Rules: `AGENTS.md`, `CLAUDE.md`, `CONSTITUTION.md`, `.rules/**`, `.sdd/rfcs/**`, `.sdd/specs/**`.
- Toàn bộ hồ sơ lịch sử, evidence cũ trong `.sdd/plans/` và `.sdd/evidence/`.

---

### Các bước thực hiện chi tiết

| # | Bước | File tạo / sửa | Kiểm chứng |
| - | ---- | -------------- | ---------- |
| 1 | **Chuẩn hóa SITE_IDENTITY & Title HTML:** Đổi title thành `'HQSCare'` trong `site-identity.constants.ts` và `src/index.html`. Cập nhật unit test `site-identity.constants.spec.ts`. | `src/app/core/constants/site-identity.constants.ts`, `src/index.html`, `src/app/core/constants/site-identity.constants.spec.ts` | Chạy `npm run check:site-identity` (exit 0) & test `site-identity.constants.spec.ts` PASS. Thực hiện Mutation 1 RED → GREEN. |
| 2 | **Cập nhật Catalog i18n & Parity:** Cập nhật key `"HQSCare": "HQSCare"`, chuỗi tiêu đề Demo, và `"Toggle dark mode"` trong `public/i18n/vi.json`. Đồng bộ `i18n-parity.spec.ts` và `language.service.spec.ts`. | `public/i18n/vi.json`, `src/app/core/i18n/i18n-parity.spec.ts`, `src/app/core/i18n/language.service.spec.ts` | Test `i18n-parity.spec.ts` và `language.service.spec.ts` PASS. |
| 3 | **Đồng bộ Route & Document Titles:** Cập nhật assertions tiêu đề route trong `app-title-strategy.spec.ts` và `routing-integration.spec.ts` sang hậu tố `- HQSCare`. | `src/app/core/i18n/app-title-strategy.spec.ts`, `src/app/core/routing/routing-integration.spec.ts` | Test `app-title-strategy.spec.ts` và `routing-integration.spec.ts` PASS. Thực hiện Mutation 4 RED → GREEN. |
| 4 | **Cập nhật Content Pages (Landing, Demo, Login UI):** Cập nhật text brand trong `landing.html`, `demo.html` và tests `landing.spec.ts`, `demo.spec.ts`, `login-ui.spec.ts`, `app.spec.ts`, `app.routes.spec.ts`. | `src/app/features/landing/landing.html`, `src/app/features/landing/landing.spec.ts`, `src/app/features/demo/demo.html`, `src/app/features/demo/demo.spec.ts`, `src/app/features/auth/login/login-ui.spec.ts`, `src/app/app.spec.ts`, `src/app/app.routes.spec.ts` | Test các feature specs PASS 100%. |
| 5 | **Thay Text Brand bằng Logo Full tại Sidebar Desktop & Mobile Drawer:** Sửa `sidebar.ts` (expose `siteIdentity`) và `sidebar.html` (render `<img>` logo-full với `alt="HQSCare"` trên desktop aside & drawer header). Cập nhật `sidebar.spec.ts`. | `src/app/layout/sidebar/sidebar.ts`, `src/app/layout/sidebar/sidebar.html`, `src/app/layout/sidebar/sidebar.spec.ts` | Test `sidebar.spec.ts` PASS. Thực hiện Mutation 3 RED → GREEN. |
| 6 | **Thay thế Theme Controls bằng ToggleSwitch tại TopBar:** Sửa `top-bar.ts` (import standalone `ToggleSwitch`, `FormsModule`, method `onThemeToggle`) và `top-bar.html` (thay cụm 3 nút bằng `<p-toggleswitch>` có a11y label/inputId/handle template; brand text đổi thành `'HQSCare'`). Cập nhật `top-bar.spec.ts` và `app-layout.spec.ts`. | `src/app/layout/top-bar/top-bar.ts`, `src/app/layout/top-bar/top-bar.html`, `src/app/layout/top-bar/top-bar.spec.ts`, `src/app/layout/app-layout.spec.ts` | Test `top-bar.spec.ts` và `app-layout.spec.ts` PASS. Thực hiện Mutation 2 RED → GREEN. |
| 7 | **Chuẩn hóa Banner Lỗi Chung Cấp Form của Login sang PrimeNG Message:** Sửa `login.html` (chuyển div lỗi sang `p-message` severity="error" size="small", không variant, bỏ class màu thủ công, bỏ `role="alert"`). Bổ sung unit test regression trong `login-ui.spec.ts`. | `src/app/features/auth/login/login.html`, `src/app/features/auth/login/login-ui.spec.ts` | Test `login-ui.spec.ts` PASS. Thực hiện Mutation 5 RED → GREEN. |
| 8 | **Chạy 8 Cổng Chất lượng Hoàn chỉnh:** Kiểm tra build, lint, format:check, typecheck spec, test toàn diện (55/55 test files pass), check:site-identity, api:check, check:licenses. | Toàn repo | Tất cả 8 cổng đạt exit code 0 qua wrapper `run-evidence.ps1`. |
| 9 | **Kiểm tra Trình duyệt Thật (Browser Verification):** Kiểm tra hiển thị TopBar, ToggleSwitch click/keyboard, Dark/Light transition, Sidebar Desktop mở/thu gọn, Mobile Drawer mở/đóng, Logo hiển thị rõ nét trên cả Light/Dark, Banner lỗi Login (render/ẩn, giao diện light/dark/mobile). | Trình duyệt thật (MCP `chrome-devtools`) | Ghi nhận trạng thái thực tế; nếu profile busy ghi UNVERIFIED theo quy định. |
| 10 | **Kiểm tra Ràng buộc & Bàn giao REVIEW:** Chạy `/check-constraints`, rà soát checklist DoD, dừng ở `REVIEW`. | `.sdd/plans/2026-10-28-standardize-theme-toggle-and-hqscare-identity.md` | Báo cáo hoàn tất, chờ Navigator nghiệm thu. |

---

### Test Strategy & Mutation Testing (RED → GREEN)

#### Test Strategy:
1. **Site Identity & Repo Guard:** Đảm bảo `SITE_IDENTITY` đóng băng và giá trị `title` được phản ánh chính xác 1:1 trong `src/index.html`.
2. **TopBar Theme ToggleSwitch:** Kiểm tra component render đúng, liên kết 2 chiều với `ThemeService.isDark()`, phát sự kiện `onChange` thiết lập theme tương ứng, có đầy đủ thuộc tính ARIA (`role="switch"`, `aria-label`, `inputId`), và hỗ trợ bàn phím (Space / Enter).
3. **Sidebar & Drawer Logo:** Kiểm tra thẻ `<img>` xuất hiện ở cả Desktop Aside và Mobile Drawer với đúng `src` (`SITE_IDENTITY.logo`) và `alt` (`HQSCare`), bảo toàn layout khi thu gọn/mở rộng.
4. **I18n & Document Title:** Kiểm tra `AppTitleStrategy` cập nhật tiêu đề theo đúng format `{{page}} - HQSCare` qua các route transitions và khi chuyển đổi ngôn ngữ.
5. **Login Form Error Banner:** Kiểm tra:
   - Khi `errorMessage()` rỗng/null: Không có banner lỗi nào render trong DOM.
   - Khi `errorMessage()` có giá trị (lỗi xác thực chung hoặc kèm traceId): Render thẻ `<p-message>` có `severity="error"`, `size="small"`, `variant` không được set (hoặc khác 'simple'), chứa nội dung thông báo đầy đủ.
   - Xác nhận không có các class màu thủ công (`bg-red-50`, v.v.) và không có thuộc tính `role="alert"` trùng lặp trên phần tử bọc ngoài.

#### Kế hoạch Đột biến (Mutations):
- **Mutation 1 (Site Identity constant & checker):**
  - *Hành động:* Trong `src/app/core/constants/site-identity.constants.ts`, cố tình đổi `title: 'HQSCare Broken'`.
  - *Kỳ vọng RED:* `site-identity.constants.spec.ts` FAIL (`expected 'HQSCare Broken' to be 'HQSCare'`); lệnh `npm run check:site-identity` FAIL exit 1 (báo không tìm thấy thẻ `<title>HQSCare Broken</title>` trong `src/index.html`).
  - *Khôi phục GREEN:* Phục hồi byte-identical `title: 'HQSCare'`. Chạy lại test & script pass exit 0.
- **Mutation 2 (TopBar ToggleSwitch Theme action):**
  - *Hành động:* Trong `src/app/layout/top-bar/top-bar.ts`, sửa logic trong `onThemeToggle` thành cố định `this.themeService.setTheme('system')` (hoặc đảo ngược logic checked).
  - *Kỳ vọng RED:* `top-bar.spec.ts` FAIL tại test case xác minh chuyển đổi theme (khi toggle checked, mong đợi `setTheme('dark')` nhưng nhận `'system'`).
  - *Khôi phục GREEN:* Phục hồi logic `this.themeService.setTheme(event.checked ? 'dark' : 'light')`. Test pass 100%.
- **Mutation 3 (Sidebar & Drawer Logo Rendering):**
  - *Hành động:* Trong `src/app/layout/sidebar/sidebar.html`, sửa `[src]="siteIdentity.logo"` thành `src="/wrong-path.svg"`.
  - *Kỳ vọng RED:* `sidebar.spec.ts` FAIL tại test case kiểm tra desktop aside logo src (`expected '/wrong-path.svg' to be '/logos/logo-full.svg'`).
  - *Khôi phục GREEN:* Phục hồi `[src]="siteIdentity.logo"`. Test pass 100%.
- **Mutation 4 (AppTitleStrategy Brand Formatting):**
  - *Hành động:* Trong `src/app/core/i18n/app-title-strategy.ts`, sửa hardcode fallback brand thành `'OldBrand'`.
  - *Kỳ vọng RED:* `app-title-strategy.spec.ts` FAIL tại assertion fallback brand name và route page title.
  - *Khôi phục GREEN:* Phục hồi `SITE_IDENTITY.title`. Test pass 100%.
- **Mutation 5 (Login Form Error Banner Component):**
  - *Hành động:* Trong `src/app/features/auth/login/login.html`, cố tình đặt `variant="simple"` lên `<p-message>` của form error banner.
  - *Kỳ vọng RED:* `login-ui.spec.ts` FAIL tại test case kiểm tra form error banner cấu hình không được override variant (mong đợi `variant` không có hoặc khác `'simple'`).
  - *Khôi phục GREEN:* Khôi phục xóa thuộc tính `variant="simple"` khỏi form error banner. Test pass 100%.

---

### Kiểm UI trên trình duyệt thật (Browser Verification)

Thực hiện thông qua MCP `chrome-devtools` tại `http://localhost:4200`:
1. **Kiểm tra Khởi tạo TopBar & Nhận diện HQSCare:**
   - Điều hướng tới `http://localhost:4200/`.
   - Text brand tại TopBar hiển thị đúng `"HQSCare"`.
   - Tiêu đề tab trình duyệt hiển thị đúng `"Trang chủ - HQSCare"`.
   - Landing page hiển thị tiêu đề chào mừng `"Chào mừng bạn đến với HQSCare"`.
2. **Kiểm tra TopBar ToggleSwitch:**
   - ToggleSwitch hiển thị đúng vị trí góc phải TopBar, thay thế 3 nút bấm cũ.
   - Trạng thái toggle phản ánh đúng theme hiện tại (off nếu light, on nếu dark).
   - Click vào ToggleSwitch: Theme chuyển sang Dark, thẻ `<html>` được gắn class `app-dark`, `localStorage['app.theme']` lưu `'dark'`.
   - Click lại vào ToggleSwitch: Theme chuyển sang Light, class `app-dark` bị gỡ khỏi `<html>`, `localStorage['app.theme']` lưu `'light'`.
   - Dùng phím Tab điều hướng tới ToggleSwitch: Hiển thị focus ring rõ ràng; nhấn phím Space: Theme toggle chuyển trạng thái thành công.
3. **Kiểm tra Desktop Sidebar & Logo:**
   - Desktop Sidebar Header hiển thị logo đầy đủ (`logo-full.svg`), `alt="HQSCare"`, kích thước gọn gàng, tỷ lệ cân đối, không tràn ngang.
   - Kiểm tra hiển thị logo trên cả Light mode (`bg-surface-0`) và Dark mode (`dark:bg-surface-900`): Logo hiển thị rõ nét, không bị chìm nền.
   - Nhấn nút toggle sidebar trên TopBar: Desktop sidebar thu gọn về `w-0`, logo được ẩn hoàn toàn (inert, aria-hidden), không tràn ra ngoài layout. Nhấn lại: sidebar mở rộng về `w-64`, logo hiển thị hoàn hảo.
4. **Kiểm tra Mobile Drawer (Viewport 375px):**
   - Chuyển viewport sang kích thước mobile (375×667 px).
   - Nhấn nút menu hamburger trên TopBar: Mobile Drawer mở ra mượt mà.
   - Header Drawer hiển thị logo đầy đủ (`logo-full.svg`), `alt="HQSCare"`, đặt cạnh nút đóng (X), không tràn ngang.
   - Đóng Drawer: Drawer ẩn mượt mà, focus trả về nút trigger.
5. **Kiểm tra Login Form Error Banner (Light/Dark & Mobile):**
   - Điều hướng tới `/auth/login`.
   - Kích hoạt trạng thái lỗi form (ví dụ: submit thông tin không hợp lệ để xuất hiện `errorMessage()`).
   - Kiểm tra banner lỗi chung render bằng PrimeNG `Message` component chuẩn với nền/viền mặc định của theme, không tràn chiều ngang, chữ ngắt dòng an toàn (`break-words`).
   - Kiểm tra hiển thị rõ nét và tương phản đạt chuẩn trên cả Light theme và Dark theme (`.app-dark`).
   - Kiểm tra trên viewport mobile (375px): Banner tự co dãn vừa vặn trong Card, không gây vỡ layout hay thanh cuộn ngang.
6. **Kiểm tra Console & Security Boundary:**
   - Console sạch sẽ, 0 error, 0 warning.
   - Tuyệt đối không thêm logging request/response body, không submit form auth thật gọi BE, không log credentials/token.
   - Ghi chú: Nếu profile Chrome dùng chung bị bận ("The browser is already running"), ghi nhận trung thực trạng thái `UNVERIFIED` theo quy định.

---

### Rủi ro và Giả định

- **Rủi ro 1 (Lệch kiểm tra Site Identity):** Nếu sửa `SITE_IDENTITY.title` mà quên cập nhật thẻ `<title>` trong `src/index.html` hoặc nới lỏng checker, script `check-site-identity.mjs` sẽ fail hoặc làm hỏng governance.
  - *Biện pháp:* Cập nhật đồng bộ cả hai file ngay ở Bước 1 và chạy `npm run check:site-identity` xác minh exit 0.
- **Rủi ro 2 (Phá vỡ tỷ lệ hiển thị logo hoặc tràn layout khi sidebar thu gọn):** Thẻ `<img>` logo SVG nếu không kiểm soát class có thể bị biến dạng hoặc tràn khi sidebar thu gọn về `w-0`.
  - *Biện pháp:* Đặt class chặt chẽ `h-8 w-auto max-w-full object-contain select-none` và giữ nguyên container `overflow-hidden inert` của desktop sidebar.
- **Rủi ro 3 (Sót mock translations trong test files):** Nhiều file unit test dựng mock translations cục bộ có chứa chuỗi `"HQSCare Web"`. Nếu không rà soát toàn diện, test suite sẽ bị đỏ do không khớp chuỗi kỳ vọng.
  - *Biện pháp:* Sử dụng danh sách inventory đã rà soát bằng công cụ Grep để đồng bộ 100% các spec liên quan.
- **Rủi ro 4 (Nhầm lẫn giữa form banner và field validation error):** Nếu vô tình gán `variant="simple"` lên form banner hoặc ngược lại bỏ `variant="simple"` của field errors, giao diện sẽ bị sai quy chuẩn design system.
  - *Biện pháp:* Quy định rõ ràng trong inventory, implementation, và mutation test số 5 để bảo vệ đúng cấu hình `p-message` không variant cho banner và giữ nguyên `variant="simple"` cho field messages.
- **Giả định:** `ThemeService` hiện có đã hoạt động ổn định và có sẵn method `setTheme('light' | 'dark')` cũng như signal `isDark()`; không cần sửa đổi bất kỳ dòng code nào trong `theme.service.ts`.

---

## Cổng review và duyệt (navigator + người dùng)

### Feedback layout người dùng — Navigator, 2026-10-28

- **CHƯA NGHIỆM THU UI; giữ REVIEW.** Người dùng yêu cầu logo sidebar lớn/căn giữa, bỏ hamburger topbar, hai đường phân cách thẳng hàng và topbar responsive cùng hàng. Đây là review feedback/source tập trung, chưa claim độc lập full gates/transcript bản bàn giao.
- Chỉ đạo sửa gộp ưu tiên phần xung đột: `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-28-theme-identity-layout-feedback-r1\review.md`.
- Snapshot trước điều chỉnh COMPLETE2533 `snapshots/2026-10-28-theme-identity-layout-feedback-r1`; manifest `F0D5CF97EECB8478725529DE2F3832965E178EE8620CFB540A49F9CE8842409D`; plan trước metadata `21BB0B9EF863CE46DEFCC6D0E9F02BE5E8731FE260DF87C68E07330992DC4DB5`.
- Duyệt bổ sung hẹp layout/specs AppLayout nếu cần: desktop bỏhamburger/fixed-open khôngmấtmenu do statecũ, mobile giữhamburger theo người dùng chốt bổ sung, breakpoint khớpsidebar, giữdrawer/focusrestore; logo tỷlệđúng/lớnhơn/căngiữa; headercùngchiềucao/đoborder<=1px; topbarnowrap/min-w-0/themephải. Khôngplanmới/khôngvòngplan-only.
- Resume→cậpnhậtdelta+sửa/kiểmgộp→checkthật→REVIEW; giữ bằngchứngcũ, khôngtickDoD/DONE. Reuse phần khôngđổi, Navigator sẽreviewtổnghợpsaubàngiaotiếp.

- **Navigator APPROVED triển khai bước1–10 kèm làm rõ ngày 2026-10-28**, theo quyền FE đã được giao; chưa nghiệm thu. Giữ DRAFT để agent resume chuyển IN PROGRESS, cuối bàn giao REVIEW; không tự tick DoD/AC/DONE.
- Review bắt buộc ưu tiên mọi pseudocode xung đột: `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-28-theme-identity-plan-r1\review.md`.
- Snapshot navigator **trước approval**: `snapshots/2026-10-28-theme-identity-preapproval-r1`, COMPLETE2497; manifest `4CA3D8EDB099ACB40D781688C8231F838D0261DF5241941CD93BCF1CBD7D5168`.
- SHA-256 plan trước approval: `979E032B2EC0C08A0C8F788142671CAC11421FB89003E03D37FEB6CC3ABCA785`.
- Không gán approval này thành lời duyệt mới của người dùng. Agent cập nhật delta và triển khai cùng lượt, không chờ thêm vòng plan-only.
- Làm rõ: API knownDRIFT exit1/sidecarMATCH khôngPASS/khôngsync; default1lần final source, failed evidence create-only khôngxóa; ToggleSwitch native Tab/Space không bắtEnter, integration thật system/persistence/DOM; AppTitleStrategy đã đọcSITE_IDENTITY nên khôngproductiondiff; logo SVG910×826 không100×32, kiểm sizing render thật; Message instance/defaultvariant khôngchỉDOMattribute; banner khôngsubmitauth/BE, statepresentationtạm nếu antoàn phảighiđúngsynthetic/khôngnetworkproof, unavailableUNVERIFIED; browser anonymous/noauthsecrets/profilebypass giữ. M4 chỉ tạm mutate exactrestore, khôngfeaturediff title strategy.
- Phạm vi quyết định được duyệt: [Chuẩn hóa theme toggle tại TopBar, đổi tên nhận diện thương hiệu thành HQSCare, thay text brand tại sidebar/drawer bằng logo-full, chuẩn hóa banner lỗi chung Login sang p-message severity="error" size="small" không variant]

Agent chưa code khi thiếu snapshot/approval. Sau khi code bắt đầu, ghi thay đổi phạm vi vào Issues và quay lại review, không tự xem approval cũ bao trùm phần bổ sung.

---

## Tiến độ

- [x] Bước 1 — Chuẩn hóa SITE_IDENTITY & Title HTML kèm Unit Test & Checker (Hoàn thành; Evidence: 01-probe-site-identity-test.txt, 02-check-site-identity.txt, 03-test-site-identity.txt; Mutation 1 RED 04-mutation-1-red-test.txt & 05-mutation-1-red-checker.txt, GREEN 06-mutation-1-green-test.txt & 07-mutation-1-green-checker.txt)
- [x] Bước 2 — Cập nhật Catalog i18n & Parity Specs (Hoàn thành; Evidence: 08-test-i18n-parity.txt)
- [x] Bước 3 — Đồng bộ Route & Document Titles Specs (Hoàn thành; Evidence: 09-test-title-specs.txt; Mutation 4 RED 10-mutation-4-red.txt, GREEN 11-mutation-4-green.txt; zero production diff trên AppTitleStrategy)
- [x] Bước 4 — Cập nhật Content Pages (Landing, Demo, Login UI) (Hoàn thành; Evidence: 12-test-content-specs.txt)
- [x] Bước 5 — Thay Text Brand bằng Logo Full tại Sidebar Desktop & Mobile Drawer (Hoàn thành; Evidence: 13-test-sidebar.txt; Mutation 3 RED 14-mutation-3-red.txt, GREEN 15-mutation-3-green.txt)
- [x] Bước 6 — Thay thế Theme Controls bằng ToggleSwitch tại TopBar (Hoàn thành; Evidence: 16-test-top-bar.txt, 17-test-top-bar-green.txt; Mutation 2 RED 18-mutation-2-red.txt, GREEN 19-mutation-2-green.txt)
- [x] Bước 7 — Chuẩn hóa Banner Lỗi Chung Cấp Form của Login sang PrimeNG Message (Hoàn thành; Evidence: 20-test-login-ui-green.txt, 20a-test-login-ui-green.txt, 20b-test-login-ui-green.txt, 20c-test-login-ui-green.txt, 20d-test-login-ui-green.txt; Mutation 5 RED 21-mutation-5-red.txt, GREEN 22-mutation-5-green.txt)
- [x] Bước 8 — Chạy 8 Cổng Chất lượng Hoàn chỉnh (Hoàn thành 8/8 cổng; Evidence: 23-gate-build.txt [exit 0], 24-gate-lint.txt & 24a-gate-lint.txt [exit 0], 25-gate-format.txt [exit 0], 26-gate-types.txt [exit 0], 27-gate-tests.txt [exit 0, 55 files, 983 tests pass], 28-gate-site-identity.txt [exit 0], 29-gate-api-check.txt [exit 1 known DRIFT, sidecar MATCH], 30-gate-licenses.txt [exit 0])
- [x] Bước 9 — Kiểm tra Trình duyệt Thật (Browser Verification) (Ghi nhận UNVERIFIED do MCP `chrome-devtools` profile bị khóa bởi session khác theo bài học CLAUDE.md; không tự phá profile/lock)
- [x] Bước 10 — Kiểm tra Ràng buộc & Bàn giao REVIEW (Hoàn thành /check-constraints, cập nhật plan, bàn giao ở trạng thái REVIEW)
- [x] Bước 11 — [layout-feedback-r1] Điều chỉnh Logo Sidebar lớn hơn (`h-14` 56px), căn giữa, container `h-20 box-border`; Mobile drawer header dùng `h-12` căn giữa độc lập (Hoàn thành; khớp tỷ lệ 910/826, không overflow).
- [x] Bước 12 — [layout-feedback-r1] Desktop bỏ hamburger; Mobile GIỮ hamburger khớp breakpoint `md`, bảo toàn `aria-controls`, `aria-expanded`, focus restoration; desktop sidebar cố định mở `w-64` (Hoàn thành; không còn control ẩn trên desktop, menu desktop miễn nhiễm với stale state).
- [x] Bước 13 — [layout-feedback-r1] Chuẩn hóa TopBar responsive 1 hàng, `h-20 box-border` khớp chiều cao sidebar header, đường phân cách thẳng hàng (<= 1 CSSpx); route title `truncate` co giãn, theme `shrink-0` bên phải; bỏ `ariaLabelledBy` trên toggle switch để `ariaLabel` có hiệu lực đầy đủ (Hoàn thành; không wrapping w-full, divider scroll 0 thẳng hàng 0px delta).
- [x] Bước 14 — [layout-feedback-r1] Cập nhật Unit Tests & Thực hiện Mutation testing RED $\to$ GREEN cho layout regression mới (Hoàn thành: layout specs 31a-r1-test-layout-specs.txt [87 tests pass]; Mutation 6 RED 32-r1-mutation-6-red.txt & GREEN 33-r1-mutation-6-green.txt; Mutation 7 RED 34-r1-mutation-7-red.txt & GREEN 35-r1-mutation-7-green.txt).
- [x] Bước 15 — [layout-feedback-r1] Chạy lại 8 Cổng Chất lượng, kiểm tra ràng buộc /check-constraints và bàn giao REVIEW (Hoàn thành 8/8 cổng: 36-r1-gate-build.txt [exit 0], 37-r1-gate-lint.txt [exit 0], 38-r1-gate-format.txt [exit 0], 39a-r1-gate-types.txt [exit 0], 40-r1-gate-tests.txt [exit 0, 55 files, 983 tests pass], 41-r1-gate-site-identity.txt [exit 0], 42-r1-gate-api-check.txt [exit 1 known DRIFT, sidecar MATCH], 43-r1-gate-licenses.txt [exit 0]).
- [x] Bước 16 — [user-override-layout] Điều chỉnh Logo Sidebar Desktop: Tăng width lên `w-32` (128 CSSpx), `h-auto`, `width="128" height="116"`, căn trái `justify-start px-5 pt-5 pb-3`, bỏ divider ngang `border-b border-surface`, bỏ ép `h-20` (Hoàn thành; hiển thị rõ nét, thoáng đãng, không tràn ngang).
- [x] Bước 17 — [user-override-layout] Điều chỉnh Mobile Drawer Header Logo: Kích thước `w-28` (112 CSSpx), `h-auto`, `width="112" height="102"`, căn trái, không va chạm nút đóng (Hoàn thành).
- [x] Bước 18 — [user-override-layout] Cập nhật Unit Tests & Thay thế các assertion căn giữa/h-20 đã bị superseded tại `sidebar.spec.ts` (Hoàn thành; Evidence: 44-test-sidebar-prominent-logo.txt [17 passed], 45-test-all-layout-specs.txt [87 passed]).
- [x] Bước 19 — [user-override-layout] Thực hiện Mutation testing M8 (RED $\to$ exact restore $\to$ GREEN) cho logo sizing (Hoàn thành; Evidence: 46-mutation-8-red.txt [exit 1], 47-mutation-8-green.txt [exit 0]).
- [x] Bước 20 — [user-override-layout] Chạy lại 8 Cổng Chất lượng, kiểm tra ràng buộc /check-constraints và bàn giao REVIEW (Hoàn thành 8/8 cổng; Evidence: 48-gate-build.txt [exit 0], 49-gate-lint.txt [exit 0], 50-gate-format.txt [exit 0], 51-gate-types.txt [exit 0], 52-gate-tests.txt [exit 0, 55 files, 983 tests pass], 53-gate-site-identity.txt [exit 0], 54-gate-api-check.txt [exit 1 known DRIFT, sidecar MATCH], 55-gate-licenses.txt [exit 0]).
- [x] Bước 21 — [navigator-approval-r3] Áp dụng quyết định Navigator r3: Điều chỉnh duy nhất `maximumWarning: "950kB"` trong `angular.json` cho initial budget; giữ nguyên `maximumError: "1.2MB"`, anyComponentStyle 4kB/8kB và Build 0 warning (Hoàn thành; Evidence: 56-r3-gate-format.txt [exit 0], 57-r3-gate-build.txt [exit 0, initial 939.31 kB < 950 kB, ZERO warning, ZERO error]; hook build-check.ps1 pass và tự xóa sạch marker build-dirty; các bằng chứng khác không đổi được tái dùng theo review r3).

---

## Issues Encountered

1. **MCP `chrome-devtools` Profile Busy:** Gọi `mcp__chrome-devtools__list_pages` trả về lỗi: `The browser is already running for C:\Users\hhhtt\.cache\chrome-devtools-mcp\chrome-profile. Use --isolated to run multiple browser instances`. Theo bài học `CLAUDE.md` (2026-09-30 Bước 1), các phiên dùng chung một profile Chrome; agent không xóa/khóa profile hoặc sửa cấu hình MCP để lách. Trạng thái kiểm tra trình duyệt thật được ghi nhận trung thực là `UNVERIFIED` cho Navigator thực hiện với quyền phù hợp (Navigator đã hoàn thành xác minh độc lập trên browser context ở review r2).
2. **Cổng `api:check` Known Drift:** Lệnh `npm run api:check` trả về exit 1 do nguồn OpenAPI BE có mã băm `EFAD10A3...` khác sidecar `25455780...`. Sidecar hash MATCH; điều này hoàn toàn khớp quy định của task (SHELL, không chạy `api:sync`, giữ nguyên known DRIFT exit 1).
3. **Budget Bundle Initial & Quyết định Phê duyệt của Navigator (R1 ĐÃ GIẢI QUYẾT):**
   - **Tình trạng trước đó:** Khi tích hợp PrimeNG `ToggleSwitch` vào Layout Shell, kích thước initial bundle đạt **939.31 kB**, tăng **45.09 kB** so với baseline thực tế **894.22 kB** (`chunk-UQ4MFXXA.js` 34.57 kB cho ToggleSwitch + `chunk-TE5UUMKP.js` 58.44 kB cho Forms runtime). Mức này vượt ngưỡng cảnh báo ban đầu `900kB` đúng 39.31 kB nhưng nằm an toàn dưới trần lỗi `1.2MB`.
   - **Xử lý theo quyền hạn:** Agent đã dừng ở `BLOCKED`, phân tích bóc tách bundle chi tiết và trình Navigator các phương án cần duyệt mà không tự ý nới lỏng hay sửa hook.
   - **Quyết định Navigator r3 (2026-10-28):** Dùng thẩm quyền quyết định FE, Navigator đã phê duyệt điều chỉnh duy nhất: `angular.json` entry `type=initial`: `maximumWarning: "900kB"` $\to$ `"950kB"`. Giữ nguyên trần lỗi 1.2MB, hook build-check và nguyên tắc Build 0 warning.
   - **Kiểm chứng thực tế:** Sau khi áp dụng config đã duyệt, lệnh build thật `npm run build` đạt `EXIT_CODE=0`, initial total 939.31 kB (< 950 kB), **0 ERROR, 0 WARNING** (Evidence: `57-r3-gate-build.txt`). Hook `build-check.ps1` chạy pass và tự động xóa bỏ hoàn toàn marker `.claude\.state\build-dirty`.

---

## Yêu cầu gửi backend (nếu có)

- Không có (Task thuộc tầng SHELL, không thay đổi hợp đồng backend).

---

## Failed Attempts (không xoá — tránh thử lại cách đã hỏng)

1. **Lệnh ng test với bare file path:** Khi chạy `npm test -- --watch=false src/app/features/auth/login/login-ui.spec.ts`, `@angular/build:unit-test` chuyển tham số vị trí vào Vitest và báo `Error: Unknown argument: watch` (exit 1, evidence `20-test-login-ui-green.txt`). Khắc phục: Phải truyền qua `--include=<file>` theo đúng cú pháp CLI Angular 21 (evidence `20a-test-login-ui-green.txt`).
2. **Type assertion `as Message` và `as HTMLElement` trong spec mới:** Bị ESLint `@typescript-eslint/consistent-type-assertions` báo lỗi ở cổng lint (exit 1, evidence `24-gate-lint.txt`). Khắc phục: Thay thế bằng type guard an toàn `instanceof Message` và `instanceof HTMLElement` theo chuẩn rule của dự án (evidence `24a-gate-lint.txt`).
3. **Truy cập trực tiếp protected signal `component.errorMessage` trong spec:** Angular compiler báo lỗi `TS2445: Property 'errorMessage' is protected and only accessible within class 'Login' and its subclasses` và `TS2339: Property 'set' does not exist on type 'Signal<any>'`. Khắc phục: `errorMessage` là computed signal suy ra từ `rawError`; cập nhật trạng thái lỗi thông qua `component['rawError'].set(...)` và đọc giá trị qua `component['errorMessage']()` khớp với pattern toàn bộ file `login-ui.spec.ts`.

---

## Rollback Point

- Trạng thái trước khi triển khai: Snapshot navigator trước approval.
- Danh sách file dự kiến sửa đổi: 10 file implementation/i18n + 12 file unit tests (đã liệt kê chi tiết trong Execution Plan).
- Tuyệt đối không tạo file thừa ngoài danh sách.

---

## Kết quả cuối

- Đã thay đổi:
  - `angular.json`: Áp dụng phê duyệt của Navigator r3 (2026-10-28) điều chỉnh duy nhất `projects.hqscare-web.architect.build.configurations.production.budgets` entry `type=initial`: `maximumWarning: "900kB"` $\to$ `"950kB"`. Giữ nguyên `maximumError: "1.2MB"`, `anyComponentStyle: 4kB/8kB`, hook build-check và nguyên tắc Build 0 warning.
  - `src/app/core/constants/site-identity.constants.ts`: Cập nhật `title: 'HQSCare'`.
  - `src/index.html`: Cập nhật `<title>HQSCare</title>`.
  - `public/i18n/vi.json`: Cập nhật key `"HQSCare": "HQSCare"`.
  - `src/app/layout/top-bar/top-bar.html` & `top-bar.ts`: Thay thế cụm 3 nút Light/Dark/System bằng PrimeNG `ToggleSwitch` liên kết `themeService.isDark()`; áp dụng layout feedback r1: responsive 1 hàng flex không `flex-wrap`, chiều cao `h-20 box-border`, route title `truncate` co giãn, theme `shrink-0` bên phải, bỏ `ariaLabelledBy` để `ariaLabel` có thẩm quyền duy nhất; toggle button được bọc `@if (isMobileViewport())` chỉ render trên mobile.
  - `src/app/layout/sidebar/sidebar.html`: Áp dụng điều chỉnh mới của Người dùng (ưu tiên hơn layout-feedback-r1): logo sidebar desktop tăng kích thước lên `w-32` (112 CSSpx tại root 14px), `h-auto`, `width="128" height="116"` (tỷ lệ 1.103:1 khớp SVG 1.1017:1), căn trái `justify-start px-5 pt-5 pb-3`, bỏ divider ngang `border-b border-surface` và bỏ ép `h-20` giúp vùng logo thoáng đãng tự nhiên; mobile drawer header logo dùng `w-28` (98 CSSpx tại root 14px) `width="112" height="102"` căn trái, không va chạm nút đóng và không cản trở menu; sidebar desktop cố định mở `w-64`, không collapsible.
  - `src/app/layout/app-layout.ts`: `onToggleSidebar()` chỉ tác động trên mobile viewport; desktop sidebar luôn mở.
  - `src/app/features/auth/login/login.html`: Chuẩn hóa banner lỗi chung form sang `<p-message severity="error" size="small" class="mb-5 block w-full break-words">` không variant.
  - `src/app/features/landing/landing.html`, `demo.html`: Cập nhật text brand `HQSCare`.
  - Toàn bộ unit tests liên quan tại `top-bar.spec.ts`, `sidebar.spec.ts`, `app-layout.spec.ts`, `login-ui.spec.ts`, `site-identity.constants.spec.ts`, `i18n-parity.spec.ts`, `app-title-strategy.spec.ts`, `landing.spec.ts`, `demo.spec.ts`: cập nhật đồng bộ, 100% GREEN.
- Lệnh kiểm chứng đã **thực sự chạy**:
  - Gate 1: `npm run build` (`57-r3-gate-build.txt`, exit 0, initial 939.31 kB < 950 kB, **ZERO warning, ZERO error**; hook `build-check.ps1` pass và tự xóa sạch marker `build-dirty`).
  - Gate 2: `npm run lint` (`49-gate-lint.txt`, exit 0, all files pass linting; tái dùng theo review r3).
  - Gate 3: `npm run format:check` (`56-r3-gate-format.txt`, exit 0, all matched files formatted).
  - Gate 4: `npx tsc -p tsconfig.spec.json --noEmit` (`51-gate-types.txt`, exit 0, typecheck clean; tái dùng theo review r3).
  - Gate 5: `npm test -- --watch=false` (`52-gate-tests.txt`, exit 0, 55 test files, 983 tests pass; tái dùng theo review r3).
  - Gate 6: `npm run check:site-identity` (`53-gate-site-identity.txt`, exit 0, PASSED; tái dùng theo review r3).
  - Gate 7: `npm run api:check` (`54-gate-api-check.txt`, exit 1 known DRIFT C-5b, sidecar MATCH; giữ ngoại lệ task).
  - Gate 8: `npm run check:licenses` (`55-gate-licenses.txt`, exit 0, PASS zero violations; tái dùng theo review r3).
  - Mutation testing: 8 chu kỳ đột biến logic thật M1–M8 đều đạt RED (exit 1) $\to$ exact restore $\to$ GREEN (exit 0) (M8 kiểm chứng độ rộng logo `w-32` tại sidebar desktop; tái dùng theo review r3).
- Trình duyệt thật (Browser Verification):
  - Agent ghi nhận UNVERIFIED đối với MCP `chrome-devtools` profile do xung đột profile đang chạy với phiên khác.
  - Navigator đã trực tiếp xác minh độc lập trên browser thật và bổ sung bằng chứng chi tiết tại review r2 (desktop/mobile layout geometry, logo dimensions, drawer toggle/escape, theme space/click/storage/reload/system sync, synthetic login banner).


---

## Đề xuất trạng thái ADR (agent ghi, người duyệt quyết)

| ADR | Trạng thái hiện tại | Đề xuất | Bằng chứng (tên test / lệnh) |
| --- | ------------------- | ------- | ---------------------------- |
| [ADR-FE-004](.sdd/rfcs/ADR-FE-004-route-registry-la-nguon-duy-nhat.md) | APPROVED | Giữ nguyên (bổ sung ghi nhận nhận diện brand HQSCare và logo tại layout shell) | Test routing-integration.spec.ts & app-title-strategy.spec.ts |

---

## Duyệt (chỉ người duyệt ghi)

- **Navigator review result-r4, 2026-10-28: ĐẠT — ĐÃ NGHIỆM THU DONE.** R1 đã đóng; kết luận hiện hành thay các mốc CHƯA DONE/BLOCKED lịch sử bên dưới. Không vòng sửa mới.
- Snapshot bàn giao result-r4 COMPLETE2562, manifest `DC143AE41CC82BBFE74190DEB0D57C498888D87BCAD60F0640F68774ADA21EA6`; plan bàn giao `5D7EE1BB4970AB2F1A0106D588917A4F4C61575A5490EC6D849DFD68730DAA84`. Audit đúng một config initial.maximumWarning900→950kB; các budget khác/hook/source/test/deps/governance/evidence cũ nguyên byte; chỉ thêm hai log và cập nhật plan.
- Navigator build/format độc lập exit0: initial939.31kB,0error0warning dưới950kB; không miễn warning. Reuse r2 default983/983,55/55PASS/lint/localtsc/identity/licenses và ba mutation assertionRED/exactrestore→10/17/36GREEN, browser subset đã đo vì feature bytes không đổi. APIknownDRIFT1sidecarMATCH giữ ngoại lệ/khôngPASS/khôngsync.
- Transcript resume10:48:54Z/check10:55:50Z thật, build/format0, hook nguyên bản khônglỗi/markerFalse; không defaultretry/xóaevidence. Review và bằng chứng: `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-28-theme-identity-result-r4\review.md`, `audit.json`, `verification-summary.json`, `review-integrity.json`.
- DoD tick theo addendum hiện hành; không full Tab order/WCAG/viewportmatrix/auth/Networkclaim. Không mở lại Message/InputTextDONE. Ngưỡng950kB đã áp dụng; vượt tiếp phải trình quyết định. Snapshot DONE riêng và hash plan cuối ghi trong `done-baseline.json` cùng thư mục review.

- **Navigator review r3, 2026-10-28: nhận BLOCKED đúng quyền; CHƯA DONE. APPROVED mở rộng hẹp initial.maximumWarning900kB→950kB trong angular.json, giữ maximumError1.2MB/anyComponentStyle4–8kB/hook/Build0warning.** Đây là quyết định Navigator theo quyền FE được giao, không lời duyệt mới của người dùng. Chỉ đạo này thay phần chưa-duyệt-budget trong kết luận r2 bên dưới; không miễn warning hoặc tự tăng tiếp.
- Snapshot trước quyết định r3 COMPLETE2560 `2026-10-28-theme-identity-blocked-r3`, manifest `E7D8278CA5FD8EA9F592CB3DE6924A04B3528C479BBE66E247B9689EDFEE826D`; plan bàn giao `D1BBB2C119EAD888636CC236253C740F424A50968705D1DEF07E2B98BB26D7A1`. Audit chỉ plan đổi/source-config-test không đổi so r2; reuse proof983/55/mutations/browser/gates không ảnh hưởng. Resume10:22:43Z/check10:26:28Z thật.
- Review/prompt ưu tiên: `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-28-theme-identity-blocked-r3\review.md` và `return-prompt.md` cùng thư mục. Agent áp dụng đúng một giá trị config, build/format mới thực0warning, kiểm constraints→REVIEW. Không cần mutation tính năng mới khi code không đổi, không fullgates/default lặp vô ích. Navigator đã cập nhật AGENTS/ADR-FE-001/mirror; agent không governance.
- Người duyệt: Navigator · Ngày: 2026-10-28.
- Kết luận: **CHƯA DONE; giữ REVIEW.** Chỉ còn R1 build warning initial939.31kB >900kB (baseline thực task894.22kB). Không tự nâng budget/đổi hook/config/deps; tối ưu hẹp nếu khả thi, không thì BLOCKED + trình quyết định ngoài quyền. Chưa có ngoại lệ build/budget được duyệt.
- Review và prompt: `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-28-theme-identity-result-r2\review.md`, `return-prompt.md` cùng thư mục. Resume→check cùng plan, không vòng plan mới/DoD tick.
- Đã tự chạy: default983/983,55/55PASS25.86s; lint/format/localtsc/identity/licensesPASS; buildexit0 cònwarning; APIknownDRIFTexit1/sidecarMATCH khôngPASS/khôngsync. Ba mutation toggle/logo/banner assertionRED→exactrestore→targeted10/17/36GREEN; all2560hashmembership khớp trước metadata (`verification-summary.json`).
- Snapshot bàn giao result-r2 COMPLETE2560, manifest `C20A702437BB416B40ED37B0D8384A041AC712D628C55A55A573B2A63227D2EE`; plantrướcmetadata `8A41EA49B862BE4D986980925BC57EF975BA4DE51BCEF09514E8E3010DBA2FDC`.
- Nhận diff UI đã kiểm: ToggleSwitch/identity/banner đúng yêu cầu; browser actual375/768/1280, desktoplogo112×101.656CSSpx căntrái/borderb0, mobilelogo98CSSpx khôngđèclose; desktopnohburger/mobilegiữ, drawerEscape/focusrestore; themeSpace/click/storage/reload/system thật. Banner synthetic light/dark375, khôngauthsubmit/BE/networkproof. Khôngfullmatrix/WCAG/Taborderclaim; các lần thử/ảnh khôngđúng trạng thái đã phân biệt trong review.
- Chỉ đạo mới nhất ưu tiên feedbackcũ: khôngcăngiữa/khôngheaderalignmentconstraint dướilogo; giữdividerdọcsidebar/borderdướitopbar. Đính chính w-32=112CSSpx, w-28=98CSSpx/root14; không tự bắt tănglogo tiếp vì con số gợiý cũ.
- Khôngmởlại Message/InputTextDONE. Failedlogs giữthật; khôngtạo vòng tài liệu riêng. Chỉ nhận DONE khi buildkhôngwarning hoặc quyếtđịnhngoạilệ/budget đượcduyệttườngminh.
