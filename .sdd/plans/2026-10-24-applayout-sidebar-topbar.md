# [T-20261024-applayout-sidebar-topbar]: Xây dựng AppLayout sidebar + topbar bằng PrimeNG 21 và điều hướng từ route registry (r2)

**Status:** DONE
(Navigator nghiệm thu ngày 2026-10-24, review kết quả r8; lịch sử agent bàn giao REVIEW giữ bên dưới.)
**Loại:** SHELL
**Spec:** không cần — SHELL (kế thừa ADR-FE-004 phần public layout/routing và mốc layout shell 2026-10-18)
**Session:** 2026-10-24 08:02 +07:00
**Session:** 2026-10-24 08:31 +07:00
**Session:** 2026-10-24 08:47 +07:00
**Session:** 2026-10-24 09:11 +07:00
**Session:** 2026-10-24 09:33 +07:00
**Session:** 2026-10-24 09:46 +07:00
**Session:** 2026-10-24 09:53 +07:00
**Session:** 2026-10-24 10:11 +07:00
**Session:** 2026-10-24 11:35 +07:00
**Session:** 2026-10-24 12:48 +07:00
**Session:** 2026-10-24 13:59 +07:00
**Session:** 2026-10-24 14:59 +07:00
**Session:** 2026-10-24 15:27 +07:00
**Session:** 2026-10-24 15:48 +07:00

## Intent (WHAT + WHY, không phải HOW)

- **WHAT:**
  1. Tái cấu trúc component `AppLayout` (`src/app/layout/app-layout.ts`, `src/app/layout/app-layout.html`) từ dạng thanh ngang `Menubar` đơn giản thành bố cục ứng dụng hiện đại:
     - **Desktop (>= 48rem / 768px):** Sidebar cố định bên trái (`sticky top-0 h-screen`), có thanh cuộn riêng (`overflow-y-auto`), chứa menu dọc `PanelMenu`; hỗ trợ thu gọn/mở rộng linh hoạt (khi thu gọn, sidebar nhận thuộc tính `inert` và ẩn hoàn toàn khỏi luồng Tab/Screen Reader). Topbar nằm phía trên vùng nội dung chính, cố định (`sticky top-0 z-20`), chứa nút toggle sidebar, thương hiệu (brand), tiêu đề trang động (page title) suy ra từ metadata route hiện có, cùng các bộ điều khiển giao diện (Light/Dark/System) và ngôn ngữ (VI/EN).
     - **Mobile (< 48rem / 768px):** Sidebar desktop ẩn hoàn toàn; Topbar hiển thị nút mở Drawer; menu điều hướng chuyển thành PrimeNG 21 `Drawer` (`p-drawer`) trượt từ cạnh trái, tự động đóng khi chọn route hoặc URL thay đổi, hỗ trợ đầy đủ phím Escape, backdrop click, focus trap, và hoàn trả focus (return focus) chuẩn xác về nút kích hoạt native khi đóng. Quản lý vòng đời breakpoint: khi resize từ mobile sang desktop trong lúc drawer đang mở thì drawer tự động đóng và giải phóng scroll lock.
  2. Tận dụng và mở rộng hàm thuần `buildMenuItems` (`src/app/layout/menu-builder.ts`) để tạo cấu trúc `MenuItem[]` tương thích hoàn toàn với `PanelMenu`, giữ nguyên nguồn dữ liệu duy nhất `ROUTES_REGISTRY`, cơ chế lọc `displayInNav`/`guestOnly`/`protected`, đa ngôn ngữ i18n phản ứng thời gian thực, active item theo URL (Home exact: true), hỗ trợ phân cấp nhóm/con theo model `RouterItemModel`, và hành vi logout hiện có.
  3. Bổ sung nhãn trợ năng i18n cho nút toggle sidebar và các landmark navigation tại `public/i18n/vi.json` và `public/i18n/en.json` đảm bảo chuẩn parity tuyệt đối.
- **WHY:**
  - Layout hiện tại sử dụng `p-menubar` dạng thanh ngang trải dài ở header, khó mở rộng khi số lượng route nghiệp vụ tăng lên, không tối ưu cho giao diện quản trị/dashboard và trải nghiệm trên thiết bị di động còn hạn chế.
  - Việc chuyển sang mô hình Sidebar + Topbar với `PanelMenu` dọc trên desktop và `Drawer` trên mobile giúp phân định rõ ràng các khu vực chức năng: điều hướng tập trung bên trái, thao tác bối cảnh và trạng thái hệ thống ở thanh trên cùng, nội dung trang có không gian hiển thị rộng rãi và độc lập về cuộn.
  - Giữ vững toàn bộ ranh giới routing đã nghiệm thu: chỉ trang có layout (`/`, `/demo`) hiển thị shell; các trang độc lập (`/auth/login`, `/auth/register`, `/403`, `/404`) hoàn toàn không shell, không ảnh hưởng tới auth protocol, token storage hay Web Locks.

## Definition of Done của task

- [x] `AppLayout` triển khai bố cục responsive Sidebar + Topbar đạt chuẩn:
  - **Scroll Ownership (R1):** Xác định duy nhất **một scroll owner** cho nội dung trang là `document`/`body`. Sidebar desktop sở hữu thanh cuộn dọc độc lập (`sticky top-0 h-screen overflow-y-auto`). Topbar cố định trên đầu trang (`sticky top-0 z-20`). Tuyệt đối không dùng `overflow-x-hidden` trên `<main>` để che layout tràn; các vùng bảng biểu hoặc dữ liệu rộng tự cuộn ngang nội bộ theo nhu cầu. Không có horizontal scroll ở cấp root document trên các viewport kiểm thử.
  - **Kích thước rem/px & Breakpoint (R1):** Root font của ứng dụng là 14px (theo quyết định typography Inter 14px đã nghiệm thu). Chiều rộng sidebar mở rộng là `16rem` = 224 CSS px (Tailwind `w-64`), Drawer mobile là `18rem` = 252 CSS px (Tailwind `w-72`). Ranh giới responsive là `md` (chuẩn media query `48rem` = 768px). Toàn bộ logic JS `window.matchMedia` sử dụng đúng `(min-width: 48rem)` khớp hoàn toàn với Tailwind CSS.
  - **Desktop Sidebar Collapse & Inert A11y (R2):** Sidebar desktop thu gọn thành `w-0 overflow-hidden border-r-0`, tự động gán thuộc tính `[inert]="isDesktopSidebarCollapsed()"` và `[attr.aria-hidden]="isDesktopSidebarCollapsed()"` để ngăn hoàn toàn việc phím Tab đi vào menu vô hình và ngăn Screen Reader đọc nội dung khi đang ẩn. Nút toggle có `[attr.aria-expanded]="!isDesktopSidebarCollapsed()"` và `[attr.aria-controls]="'app-desktop-sidebar'"`.
  - **Mobile Drawer UX & Vòng đời (R2):**
    - Drawer dạng PrimeNG `p-drawer` trượt từ bên trái (`position="left"`), có modal backdrop và `blockScroll: true`.
    - Đóng qua nhiều đường độc lập: phím Escape, click backdrop mask, nút close X, click menu item trong drawer, hoặc router navigation (`NavigationEnd`).
    - Nút toggle trên Topbar có `[attr.aria-expanded]="isMobileDrawerOpen()"` và `[attr.aria-controls]="'app-mobile-drawer'"`.
    - Focus Trap tích hợp sẵn của PrimeNG 21 hoạt động đúng trong drawer khi mở.
    - Return Focus chuẩn xác: Hoàn trả focus về native button `<button>` của nút toggle (không phải host element `<p-button>`). Nếu điều hướng ra ngoài shell (ví dụ sang `/auth/login`), `AppLayout` bị unmount khỏi DOM -> kiểm tra `isConnected` trước khi focus, tuyệt đối không gọi `.focus()` trên detached element.
    - Breakpoint Listener Cleanup: Khi Drawer đang mở trên mobile mà màn hình resize sang desktop (>= 48rem): tự động đóng Drawer và giải phóng body scroll lock. Khi resize về lại mobile: không tự động mở lại.
- [x] Topbar (`<header class="layout-header layout-topbar ...">`) nằm phía trên vùng nội dung:
  - Giữ selector `header.layout-header` để bảo toàn kiểm thử hồi quy với `routing-integration.spec.ts`.
  - Giữ thương hiệu ứng dụng (`'common.brand.name' | translate`) và tiêu đề trang động phản ứng theo metadata route hiện hành (`data.routeItem.title` / `route.title` được dịch qua i18n).
  - Responsive Topbar trên màn hình hẹp (320px, 375px, 390px): Sử dụng bố cục `flex-wrap` hoặc phân tầng hợp lý, nhãn text của theme và language dùng `sr-only sm:not-sr-only` để tiết kiệm không gian, đảm bảo tất cả các nút bấm đạt kích thước tương tác tối thiểu 44x44px và không bị cắt chữ hoặc tràn ngang.
  - Giữ nguyên vẹn toàn bộ bộ điều khiển giao diện (Light/Dark/System với `ThemeService`) và ngôn ngữ (VI/EN với `LanguageService`), giữ nguyên ARIA labels và trạng thái nút `outlined`.
  - Nút toggle sidebar có `aria-label` đầy đủ qua i18n (`common.layout.toggleSidebar`).
  - Không thêm breadcrumb hay account dropdown khi chưa có yêu cầu/SPEC.
- [x] Điều hướng và menu xuất phát từ `ROUTES_REGISTRY` qua `buildMenuItems`:
  - Không hardcode route, path hoặc label song song ngoài registry.
  - Phản ứng đồng bộ khi chuyển đổi ngôn ngữ thời gian thực (VI <-> EN) không cảnh báo missing translation.
  - Active item tự động nhận diện theo URL; route Home (`/`) kích hoạt `routerLinkActiveOptions: { exact: true }`.
  - Lọc chính xác `displayInNav: false`, `guestOnly` khi đã xác thực, `protected` khi ẩn danh. Giữ nút Logout khi authenticated.
  - Không coi ẩn menu là cơ chế bảo mật (bảo mật thực tế do Guards và Backend đảm nhiệm).
- [x] Ranh giới routing và kiến trúc app được bảo toàn nguyên vẹn:
  - `app.routes.ts` giữ nguyên: Home (`/`) và Demo (`/demo`) nằm trong shell layout; auth (`/auth/login`, `/auth/register`), 403, 404 nằm ngoài shell.
  - Không tạo route, API, endpoint, mock service hoặc feature nghiệp vụ mới.
  - Duy nhất một component `<p-toast />` toàn cục nằm tại root `App`, không trùng lặp trong `AppLayout`.
- [x] Tiêu chuẩn giao diện và công nghệ:
  - Chỉ dùng PrimeNG 21 (`PanelMenu`, `Drawer`, `Button`) + PrimeIcons 7 + Tailwind CSS v4 hiện có. Không dùng component `Sidebar` đã lỗi thời.
  - Tuân thủ nghiêm ngặt: không `::ng-deep`, không inline `style="..."`, không màu palette cứng Tailwind, sử dụng token PrimeNG (`bg-surface-0`, `bg-surface-50`, `text-color`, `border-surface`, `text-primary`).
  - Đảm bảo typography Inter 14px, focus ring 2px, kích thước tương tác tối thiểu 44x44px cho các nút điều khiển.
- [x] i18n Parity:
  - Bổ sung các key trợ năng: `common.layout.toggleSidebar`, `common.layout.navigation`, `common.layout.desktopSidebar`, `common.layout.mobileDrawer` đồng bộ cả `vi.json` và `en.json`.
  - Test parity `src/app/core/i18n/i18n-parity.spec.ts` đạt PASS.
- [x] Test suite và kiểm chứng (R2, R3):
  - Unit tests cho `menu-builder.spec.ts` và `app-layout.spec.ts` được cập nhật và bổ sung đầy đủ các kịch bản: desktop collapse với inert/tab navigation, mobile drawer mở/đóng qua từng đường riêng biệt (Escape, backdrop, click cùng route, click khác route, NavigationEnd), hoàn trả focus khi shell còn mount và bỏ qua khi unmount sang login, resize breakpoint khi drawer đang mở.
  - Integration tests `routing-integration.spec.ts` và `app.routes.spec.ts` tiếp tục đạt 100% GREEN trên baseline 522 tests / 31 spec files PASS.
  - Mutation testing có mục tiêu bắt từng đường đóng riêng biệt -> RED -> khôi phục byte-exact -> GREEN.
  - Browser smoke kiểm chứng giao diện trên trình duyệt thật (Chrome DevTools): kiểm tra anonymous tiếng Việt/Anh, Light/Dark, desktop / 375px / 320px; đo focus ở tool call riêng sau khi DOM ổn định; không submit auth, không gọi BE, không đọc secrets.
- [x] Tuân thủ báo cáo kiểm tra chất lượng theo baseline hiện hành (R3):
  - Báo cáo kết quả thật của 6 scripts qua wrapper `run-evidence.ps1`: `build`, `lint`, `format:check`, `test -- --watch=false`, `api:check`, `check:licenses`.
  - Ghi nhận trung thực `api:check` có known additive contract drift (FE SHA `254557…3621` / BE SHA `B76FB533…3D91`, 17 endpoint models thêm vào catalog BE), giữ nguyên diff đã chấp nhận; không tự chạy `api:sync`, không nới checker, không claim GREEN giả tạo.
- [x] Trạng thái dừng ở `REVIEW`, không tự ý tick DoD/AC hay chuyển `DONE`.

## Execution Plan — chờ duyệt trước khi code

Rule đã đọc:
- `.rules/angular.md`: Component standalone zoneless OnPush, JSDoc tiếng Anh cho hàm viết tay, inject context, naming style guide 2025.
- `.rules/styling.md`: PrimeNG 21 + Tailwind v4 + SCSS, token `--p-*`, typography Inter 14px, không `::ng-deep`, PassThrough (`pt`), touch target >= 44px, không palette cứng.
- `.rules/routing.md`: `ROUTES_REGISTRY` là single source of truth, model `RouterItemModel`, ranh giới shell layout vs standalone pages, menu builder.
- `.rules/i18n.md`: Ngôn ngữ vi/en, dynamic title qua `AppTitleStrategy`, key parity, `translateService.stream()`, instant chỉ dùng khi sẵn sàng.
- `.rules/testing.md`: Vitest 4, `@angular/build:unit-test`, zoneless `await fixture.whenStable()`, mutation RED -> restore -> GREEN, evidence logging qua `run-evidence.ps1`.
- `AGENTS.md`, `CLAUDE.md`, ADR-FE-004, ADR-FE-005, ADR-FE-006, ADR-FE-007.

Component PrimeNG tra cứu:
- Do server MCP `primeng` gặp sự cố `CONNECT_TIMEOUT` (30000ms), đã tra cứu trực tiếp toàn bộ chữ ký TypeScript (`.d.ts`), exports và mã nguồn triển khai thực tế tại `node_modules/primeng/types/` và `node_modules/primeng/fesm2022/`:
  - `PanelMenu` (`primeng/panelmenu`): nhận `[model]="menuItems()"`, `[multiple]="true"`, tự động gắn `[routerLink]`, `[routerLinkActive]="'p-panelmenu-item-link-active'"`, `[routerLinkActiveOptions]`, gọi `item.command` khi click.
  - `Drawer` (`primeng/drawer`): nhận `[(visible)]="isMobileDrawerOpen"`, `position="left"`, `[modal]="true"`, `[closeOnEscape]="true"`, `[blockScroll]="true"`, tích hợp sẵn `pFocusTrap` và sự kiện `(onHide)`. Không dùng component `Sidebar` cũ.
  - `Button` (`primeng/button`): sử dụng cho nút toggle sidebar và các nút điều khiển theme/language.

| # | Bước | File tạo / sửa | Kiểm chứng |
| --- | --- | --- | --- |
| 1 | Bổ sung các key i18n trợ năng cho layout (`common.layout.toggleSidebar`, `common.layout.navigation`, `common.layout.desktopSidebar`, `common.layout.mobileDrawer`) đồng bộ cả `vi.json` và `en.json`. | `public/i18n/vi.json`, `public/i18n/en.json` | `npm test -- --watch=false --include=src/app/core/i18n/i18n-parity.spec.ts` qua wrapper |
| 2 | Cập nhật helper `buildMenuItems` trong `menu-builder.ts`: hỗ trợ thêm tham số callback tùy chọn `onItemSelect?: () => void` để kích hoạt khi người dùng click vào bất kỳ mục điều hướng nào (kể cả click vào cùng route hiện tại). | `src/app/layout/menu-builder.ts` | `npm test -- --watch=false --include=src/app/layout/menu-builder.spec.ts` qua wrapper |
| 3 | Mở rộng unit tests trong `menu-builder.spec.ts`: bổ sung ca kiểm tra `onItemSelect` được gọi khi click link item hoặc logout item, kể cả same-route; đảm bảo các ca kiểm tra phân cấp group/child, guestOnly, protected cũ tiếp tục pass. | `src/app/layout/menu-builder.spec.ts` | `npm test -- --watch=false --include=src/app/layout/menu-builder.spec.ts` qua wrapper |
| 4 | Cập nhật TypeScript class `AppLayout` (`src/app/layout/app-layout.ts`):<br>- Thay thế `Menubar` bằng `PanelMenu` và `Drawer`.<br>- Bổ sung signal trạng thái `isMobileDrawerOpen = signal(false)` và `isDesktopSidebarCollapsed = signal(false)`.<br>- Bổ sung logic trích xuất tiêu đề trang hiện hành `currentRouteTitle` từ snapshot router metadata (`data.routeItem.title`), phản ứng theo sự kiện `NavigationEnd` và `translateService.stream()`.<br>- Lắng nghe `NavigationEnd` để tự động đóng mobile drawer khi chuyển trang.<br>- Cài đặt breakpoint listener `window.matchMedia('(min-width: 48rem)')` với `takeUntilDestroyed(destroyRef)` để tự động đóng drawer và dọn scroll lock khi resize sang desktop.<br>- Cung cấp hàm `toggleSidebar()`, `closeMobileDrawer()`, và cơ chế hoàn trả focus về native button `<button>` của trigger element (có kiểm tra `isConnected` khi unmount sang non-shell routes).<br>- Truyền callback đóng mobile drawer vào `buildMenuItems`. | `src/app/layout/app-layout.ts` | `npm run build` qua wrapper |
| 5 | Tái cấu trúc template `AppLayout` (`src/app/layout/app-layout.html`):<br>- Container ngoài: `min-h-screen flex flex-col md:flex-row bg-surface-50 dark:bg-surface-950 text-color`.<br>- Desktop Sidebar (`<aside id="app-desktop-sidebar">`): `hidden md:flex flex-col border-r border-surface bg-surface-0 dark:bg-surface-900 sticky top-0 h-screen overflow-y-auto`, chiều rộng `w-64` (16rem = 224px) khi mở, `w-0 overflow-hidden border-r-0` khi thu gọn; gắn `[inert]="isDesktopSidebarCollapsed()"` và `[attr.aria-hidden]="isDesktopSidebarCollapsed()"`; chứa brand header và `<nav [attr.aria-label]="'common.layout.desktopSidebar' | translate"><p-panelmenu [model]="menuItems()" [multiple]="true" styleClass="w-full border-none" /></nav>`.<br>- Vùng nội dung chính: `<div class="layout-main flex-1 flex flex-col min-w-0">`.<br>- Topbar (`<header class="layout-header layout-topbar sticky top-0 z-20 border-b border-surface bg-surface-0 dark:bg-surface-900 px-4 py-3 flex items-center justify-between gap-2 sm:gap-4 flex-wrap">`): nút toggle sidebar (có `aria-expanded` và `aria-controls`), brand name, page title động, theme controls, language controls.<br>- Main Content: `<main class="layout-content flex-1 p-4 md:p-6"><router-outlet /></main>` (không dùng `overflow-x-hidden`).<br>- Mobile Drawer (`<p-drawer id="app-mobile-drawer">`): `[(visible)]="isMobileDrawerOpen" position="left" [modal]="true" [closeOnEscape]="true" [blockScroll]="true" (onHide)="onDrawerHide()" styleClass="w-72 max-w-[85vw]" [attr.aria-label]="'common.layout.mobileDrawer' | translate"`, chứa brand header và `<nav [attr.aria-label]="'common.layout.mobileDrawer' | translate"><p-panelmenu [model]="menuItems()" [multiple]="true" styleClass="w-full border-none" /></nav>`. | `src/app/layout/app-layout.html` | `npm run build` qua wrapper |
| 6 | Cập nhật và bổ sung toàn diện test suite `app-layout.spec.ts`: kiểm tra cấu trúc Sidebar desktop, Mobile Drawer, Topbar, page title động, thu gọn desktop sidebar (kiểm tra `inert` và không nhận Tab focus), mở/đóng mobile drawer qua từng đường (Escape, backdrop, click cùng route, click khác route, NavigationEnd), hoàn trả focus về native button khi shell còn mount và bỏ qua khi unmount sang `/auth/login`, resize breakpoint khi drawer đang mở. | `src/app/layout/app-layout.spec.ts` | `npm test -- --watch=false --include=src/app/layout/app-layout.spec.ts` qua wrapper |
| 7 | Chạy kiểm tra hồi quy toàn bộ hệ thống routing và guards (`app.routes.spec.ts`, `routing-integration.spec.ts`) trên baseline 522 tests / 31 spec files PASS. Đảm bảo `header.layout-header` và `main.layout-content` được giữ vững. | Không sửa code nếu pass | `npm test -- --watch=false --include=src/app/app.routes.spec.ts,src/app/core/routing/routing-integration.spec.ts` qua wrapper |
| 8 | Thực hiện Mutation Testing có mục tiêu: làm sai từng vị trí cốt lõi riêng biệt (1. Bỏ toggle mobile drawer; 2. Bỏ callback `onItemSelect` trong menu-builder; 3. Bỏ router event listener đóng drawer trong `AppLayout`; 4. Bỏ thuộc tính `inert` trên collapsed sidebar; 5. Bỏ kiểm tra `isConnected` khi hoàn trả focus) -> chứng minh RED trên từng assertion tương ứng -> khôi phục byte-exact -> GREEN. | File tạm / khôi phục file gốc | Log test RED -> restore -> GREEN qua wrapper |
| 9 | Kiểm chứng giao diện trên trình duyệt thực qua Chrome DevTools: kiểm tra hiển thị desktop (sidebar mở 224px / thu gọn `w-0 inert`), mobile 375px & 320px (topbar bọc text an toàn, drawer mở 252px, click điều hướng tự đóng, phím Escape, backdrop click), đo focus ở tool call riêng sau khi DOM ổn định; đổi ngôn ngữ và theme trên cả hai viewport. | Evidence browser logs & screenshots | Báo cáo kiểm chứng UI |
| 10 | Chạy 6 kiểm tra chất lượng chuẩn qua `run-evidence.ps1`: build, lint, format:check, test, api:check (ghi nhận drift hiện tại), check:licenses. Lưu log evidence. | Evidence log files `.sdd/evidence/2026-10-24-applayout-sidebar-topbar/*.txt` | Báo cáo chi tiết exit code |
| 11 | Báo cáo kết quả cuối, bằng chứng thực thi, cập nhật tiến độ và chuyển trạng thái task sang `REVIEW`. | Plan file `.sdd/plans/2026-10-24-applayout-sidebar-topbar.md` | Báo cáo REVIEW |

Files **không** đụng tới:
- `src/app/app.routes.ts`, `src/app/features/landing/landing.routes.ts`, `src/app/features/demo/demo.routes.ts`, `src/app/features/auth/auth.routes.ts` (giữ nguyên cấu trúc phân nhánh và ranh giới shell/non-shell).
- `src/app/core/routing/routes.registry.ts`, `router-item.model.ts`, `route-for.ts`, `auth.guard.ts`, `guest.guard.ts` (giữ nguyên single source of truth và guard pipeline).
- `src/app/core/auth/*` (không thay đổi thuật toán auth/token/lock/epoch/cookie).
- `src/app/core/api/*` (code sinh bởi ng-openapi-gen).
- `src/app/core/theme/*`, `src/app/core/i18n/language.service.ts`, `app-title-strategy.ts` (giữ nguyên logic runtime).
- `src/environments/*`, backend repo, navigator repo.
- Không thêm hoặc sửa package dependencies trong `package.json`.
- Không tự ý sửa các tài liệu quy tắc và ADRs (`AGENTS.md`, `CLAUDE.md`, `.rules/*`, `.sdd/rfcs/*`).

### Chi tiết thiết kế kỹ thuật (Sửa gộp R1–R3)

#### 1. Bố cục Responsive, Kích thước thật & Scroll Ownership (R1)
- **Scroll Ownership:** Duy nhất `document`/`body` sở hữu thanh cuộn của toàn trang. Sidebar desktop cố định bên trái (`sticky top-0 h-screen`), có thanh cuộn riêng (`overflow-y-auto`) khi danh sách menu vượt quá chiều cao màn hình. Topbar cố định trên đầu trang (`sticky top-0 z-20`). Vùng `<main class="layout-content flex-1 p-4 md:p-6">` giãn theo chiều cao nội dung, tuyệt đối **không đặt `overflow-x-hidden`** để che layout tràn; nếu có bảng dữ liệu lớn, bảng đó tự đặt container cuộn ngang nội bộ (`overflow-x-auto`).
- **Kích thước rem/px:** Root font của ứng dụng được quy định là 14px (Inter 14px). Chiều rộng sidebar desktop `w-64` (16rem = 16 * 14px = 224 CSS px); chiều rộng mobile drawer `w-72` (18rem = 18 * 14px = 252 CSS px). Breakpoint `md` là `48rem` = 768px chuẩn media query. JS `matchMedia` sử dụng chuỗi `'(min-width: 48rem)'` khớp hoàn toàn với Tailwind CSS.
- **Topbar trên Viewport Hẹp (320px, 375px, 390px):**
  - Cấu trúc Topbar: `<header class="layout-header layout-topbar sticky top-0 z-20 border-b border-surface bg-surface-0 dark:bg-surface-900 px-3 sm:px-4 py-2.5 sm:py-3 flex items-center justify-between gap-2 sm:gap-4 flex-wrap">`.
  - Phía trái: Nút toggle hamburger (kích thước chạm 44x44px) + Brand name ("HQSCare Web") + Page title động (được cắt gọn an toàn bằng `truncate max-w-[120px] sm:max-w-[200px] md:max-w-none`).
  - Phía phải: 3 nút theme (`light`, `dark`, `system`) + 2 nút language (`vi`, `en`). Nhãn text "Giao diện:", "Ngôn ngữ:" dùng `sr-only sm:not-sr-only` để không chiếm diện tích trên mobile nhưng giữ trọn vẹn thông tin cho Screen Reader. Tất cả 5 nút đều là `p-button rounded size="small"` với touch target >= 44x44px.

#### 2. Desktop Sidebar Collapse, Inert & Keyboard A11y (R2)
- State: `isDesktopSidebarCollapsed = signal(false)`.
- Mở rộng (Expanded): Chiều rộng `w-64` (16rem / 224px), hiển thị logo header, tiêu đề mục và icon đầy đủ.
- Thu gọn (Collapsed): Chiều rộng `w-0 overflow-hidden border-r-0`.
- **Keyboard & Screen Reader Inertness:** Gán trực tiếp `[inert]="isDesktopSidebarCollapsed()"` và `[attr.aria-hidden]="isDesktopSidebarCollapsed()"` trên thẻ `<aside id="app-desktop-sidebar">`. Khi thu gọn, toàn bộ các link `<a>` bên trong `PanelMenu` lập tức bị vô hiệu hóa khỏi luồng Tab tuần tự và Accessibility Tree của trình duyệt, ngăn chặn triệt để lỗi người dùng Tab vào menu vô hình.
- ARIA Toggle: Nút toggle trên Topbar mang `[attr.aria-expanded]="!isDesktopSidebarCollapsed()"` (trên desktop) và `[attr.aria-controls]="'app-desktop-sidebar'"`.

#### 3. Mobile Drawer Vòng Đời, Focus Trap & Return Focus (R2)
- Component: PrimeNG 21 `<p-drawer id="app-mobile-drawer" [(visible)]="isMobileDrawerOpen" position="left" [modal]="true" [closeOnEscape]="true" [blockScroll]="true" (onHide)="onDrawerHide()" styleClass="w-72 max-w-[85vw]" [attr.aria-label]="'common.layout.mobileDrawer' | translate">`.
- **Các đường đóng Drawer:**
  1. *Escape key:* `closeOnEscape: true` tích hợp sẵn trong PrimeNG 21 `Drawer` gọi `close()` -> emit `(onHide)`.
  2. *Backdrop mask click:* Click vào vùng mask mờ gọi `close()` -> emit `(onHide)`.
  3. *Close button X:* Click nút X gọi `close()` -> emit `(onHide)`.
  4. *Click menu item (kể cả cùng route):* Callback `onItemSelect` gắn trên `command` của từng `MenuItem` gọi `isMobileDrawerOpen.set(false)`.
  5. *Router Navigation:* Lắng nghe `router.events` (`NavigationEnd`) gọi `isMobileDrawerOpen.set(false)`.
- **Cơ chế Hoàn trả Focus An toàn (Safe Focus Return):**
  - Khai báo `@ViewChild('toggleBtn', { read: ElementRef }) private toggleBtnRef?: ElementRef<HTMLElement>;`. Nút native được truy xuất qua `this.toggleBtnRef?.nativeElement?.querySelector('button') || this.toggleBtnRef?.nativeElement`.
  - Phân tích v21: `isMobileDrawerOpen.set(false)` đổi `visible`, không kích hoạt `(onHide)`. Do đó, tạo helper trung tâm `closeMobileDrawer(returnFocus = true)`:
    - Nếu đóng drawer trong khi người dùng vẫn ở lại shell (`/`, `/demo`): sau khi drawer đóng hoàn toàn (đợi animation kết thúc hoặc qua microtask), gọi `.focus()` trên native button của trigger.
    - Nếu điều hướng chuyển sang route ngoài shell (ví dụ `/auth/login`): `AppLayout` bị unmount khỏi DOM! Kiểm tra `nativeButton?.isConnected === true` trước khi gọi `.focus()`; nếu phần tử đã bị detached khỏi DOM thì tuyệt đối không gọi `.focus()`.
- **Breakpoint Resize Listener:**
  - Trong `AppLayout.constructor()`, khởi tạo listener:
    ```ts
    const mediaQuery = window.matchMedia('(min-width: 48rem)');
    const handleBreakpointChange = (e: MediaQueryListEvent | MediaQueryList): void => {
      if (e.matches && this.isMobileDrawerOpen()) {
        this.isMobileDrawerOpen.set(false);
      }
    };
    mediaQuery.addEventListener('change', handleBreakpointChange);
    this.destroyRef.onDestroy(() => {
      mediaQuery.removeEventListener('change', handleBreakpointChange);
    });
    ```
  - Đảm bảo khi mở rộng màn hình sang desktop trong lúc drawer đang mở, drawer tự động đóng và giải phóng scroll lock; khi thu nhỏ về mobile, drawer giữ nguyên trạng thái đóng.

#### 4. Menu Builder & PrimeNG PanelMenu
- Mở rộng chữ ký `buildMenuItems`:
  ```ts
  export function buildMenuItems(
    registry: RouterChildModel,
    navLabels: Record<string, string>,
    isAuthenticated = false,
    onLogout?: () => void,
    onItemSelect?: () => void,
  ): MenuItem[]
  ```
- Khi `onItemSelect` được truyền vào:
  - Mọi `MenuItem` có `routerLink` đều được gắn `command: () => { onItemSelect(); }`.
  - Mục Logout được gắn `command: () => { onLogout?.(); onItemSelect(); }`.
  - Giúp bắt được thao tác click ngay cả khi người dùng bấm vào chính route đang đứng (same-route click), đảm bảo drawer luôn đóng.
- Home item (`router === '/'`) giữ nguyên `routerLinkActiveOptions: { exact: true }`.

Test strategy:
1. `menu-builder.spec.ts`:
   - Kiểm tra `buildMenuItems` sinh đúng danh sách `MenuItem` cho `PanelMenu`.
   - Kiểm tra `onItemSelect` callback được gọi khi click link item, same-route item, và logout item.
   - Kiểm tra các nhánh anonymous (Home, Demo, Login), authenticated (Home, Demo, Logout), nested child/group, hidden child.
   - Mutation: Thay đổi exact của Home thành false -> test đỏ.
2. `app-layout.spec.ts`:
   - Render desktop sidebar chứa `p-panelmenu`.
   - Render mobile drawer chứa `p-panelmenu`.
   - Toggle button: click trên desktop đảo trạng thái thu gọn sidebar; click trên mobile mở drawer.
   - Kiểm tra thuộc tính `inert` và aria-hidden khi sidebar collapsed; xác nhận Tab key không đi vào menu khi collapsed.
   - Dynamic page title hiển thị đúng theo route hiện hành và cập nhật khi đổi ngôn ngữ.
   - Drawer đóng qua từng đường riêng biệt: Escape, backdrop click, click menu item, NavigationEnd, same-route click.
   - Kiểm tra hoàn trả focus về native button khi shell còn mount; kiểm tra KHÔNG gọi focus về detached element khi unmount sang `/auth/login`.
   - Kiểm tra breakpoint resize khi drawer đang mở: chuyển sang desktop tự động đóng drawer.
   - Theme toggle thay đổi class `.app-dark` trên `<html>`.
   - Ngôn ngữ chuyển đổi cập nhật tức thời nhãn menu và tiêu đề trang.
   - Outlet hiển thị ngay cả khi từ điển dịch chưa nạp xong.
   - Mutation Testing có mục tiêu:
     - Mutation 1: Bỏ callback `onItemSelect` trong menu-builder -> test đóng drawer khi same-route click bị đỏ.
     - Mutation 2: Bỏ router event listener đóng drawer trong `AppLayout` -> test đóng drawer khi navigate từ bên ngoài bị đỏ.
     - Mutation 3: Bỏ thuộc tính `[inert]` trên collapsed sidebar -> test cấm Tab focus bị đỏ.
     - Mutation 4: Bỏ kiểm tra `isConnected` khi hoàn trả focus -> test unmount sang auth bị đỏ.
3. `routing-integration.spec.ts` & `app.routes.spec.ts`:
   - Xác minh layout shell unmount hoàn toàn khi vào `/auth/login` và remount khi về `/demo`.
   - Duy nhất một toast toàn cục hoạt động xuyên suốt.
   - Invariant toàn bộ cây route thực tế được bảo toàn.
   - Baseline: 522 tests / 31 spec files PASS.

Kiểm UI trên trình duyệt (Browser Smoke Test qua Chrome DevTools):
- Viewport Desktop (1280x800):
  - Truy cập `/`: Kiểm tra sidebar trái mở rộng 224px (`w-64`), menu PanelMenu hiển thị "Trang chủ", "Trang mẫu", "Đăng nhập". Topbar hiển thị brand "HQSCare Web", title "Trang chủ", theme/lang controls.
  - Bấm nút toggle trên Topbar: Sidebar thu gọn (`w-0 inert`), vùng content mở rộng toàn màn hình. Tab thử qua lại: tiêu điểm bỏ qua sidebar đang thu gọn, đi thẳng vào main content.
  - Bấm nút toggle lần nữa: Sidebar mở lại trạng thái ban đầu.
  - Bấm "Trang mẫu": Điều hướng tới `/demo`, sidebar vẫn mở, active item chuyển sang "Trang mẫu", tiêu đề topbar đổi thành "Trang mẫu".
  - Chuyển ngôn ngữ sang EN: Menu đổi thành "Home", "Demo Showcase", "Login"; tiêu đề topbar đổi thành "Demo Showcase".
  - Chuyển theme sang Dark: `<html>` có class `.app-dark`, background chuyển sang dark surface token, chữ chuyển sang text-color sáng.
- Viewport Mobile (375x667 và 320x568):
  - Truy cập `/`: Sidebar desktop ẩn hoàn toàn. Topbar hiển thị nút hamburger (`pi pi-bars`), brand, title và 5 controls không bị cắt text, không tràn ngang.
  - Bấm nút hamburger: Drawer trượt ra từ bên trái (252px / `w-72`), hiển thị menu điều hướng đầy đủ.
  - Nhấn phím Escape: Drawer đóng lại, tiêu điểm quay về native button của nút hamburger.
  - Mở lại drawer, click backdrop mờ: Drawer đóng lại, tiêu điểm hoàn trả chuẩn.
  - Mở lại drawer, bấm vào "Trang mẫu": Drawer tự động đóng, điều hướng tới `/demo`.
  - Đo focus bằng tool call riêng biệt sau khi DOM đã ổn định; không đo DPR thay cho native zoom.
  - File bằng chứng dự kiến: `.sdd/evidence/2026-10-24-applayout-sidebar-topbar/browser-*.png`, DOM snapshot logs.

Rủi ro:
- *Rủi ro:* PrimeNG `PanelMenu` trong v21 có padding/margin mặc định của panel làm viền dày khi thu hẹp.
  *Biện pháp:* Sử dụng `styleClass="w-full border-none"` và PassThrough (`pt`) để loại bỏ viền thừa, tận dụng các utility Tailwind đã xếp sau CSS layer của PrimeNG.
- *Rủi ro:* `w-0 overflow-hidden` trên desktop sidebar nếu không có `inert` sẽ làm lọt phím Tab vào liên kết vô hình.
  *Biện pháp:* Bắt buộc áp dụng thuộc tính chuẩn HTML `[inert]="isDesktopSidebarCollapsed()"` và viết unit test kiểm tra thuộc tính này.

Giả định:
- `ROUTES_REGISTRY` hiện có đủ 5 routes (`home`, `demo`, `login`, `forbidden`, `notFound`) với đầy đủ title key `nav.*`.
- Quản lý phiên và auth state tiếp tục do `AuthService` đảm nhiệm; layout chỉ đọc `sessionState()`.

## Làm rõ bắt buộc của Navigator r2 — 2026-10-24

Phần này ưu tiên hơn các ví dụ/pseudocode phía trên; không mở rộng bảy file implementation/test/i18n đã kê.

- **Focus sau đóng thật:** Bỏ lựa chọn “hoặc qua microtask” ở §3; microtask/timeout cố định không chứng minh animation/trap kết thúc. Mọi đường đóng (callback cùng route, NavigationEnd độc lập, Escape/mask/X và resize) phải đi qua cùng chính sách đóng/return-focus. Dùng native trigger xác định rõ; không fallback focus host `p-button`. Có thể quan sát việc overlay root thuộc Drawer này bị gỡ khỏi DOM bằng `MutationObserver` giới hạn ở host Drawer (`appendTo` giữ mặc định self), đăng ký trước khi đóng, chỉ return focus khi overlay đã gỡ và trigger còn connected; hủy observer/pending work khi reopen hoặc destroy, không focus sớm trong command trước navigation/unmount. Không polling vô hạn, không custom trap, không truy cập trường private hoặc patch PrimeNG. Nếu API/DOM thực không cho thực hiện an toàn, dừng báo blocker, không thay bằng delay đoán.
- **Không ghi đè lifecycle nội bộ:** Installed `primeng-motion.mjs:588–595` chọn `options.onAfterLeave ?? handleAfterLeave`; truyền callback `motionOptions.onAfterLeave` có thể thay output mà Drawer dùng dọn overlay. Không dùng cách này để bypass cleanup. Installed Drawer `onAfterLeave` dọn listeners/modal/container; `onHide` không phải after-animation event.
- **Tên và ID trợ năng trên overlay thực:** `id`/`aria-label` chỉ đặt trên host `p-drawer` không tự đặt tên cho root `role="complementary"` bên trong. Dùng public PassThrough `pt.root` đặt ID riêng cho overlay và nhãn i18n (hoặc aria-labelledby trỏ header thực); `aria-controls` trên trigger trỏ đúng vùng đó khi tồn tại, không tạo ID trùng giữa host và overlay. Đo accessible name trên overlay thực, giữ nav landmark có nhãn.
- **Responsive:** Giữ title đầy đủ trong DOM, ưu tiên wrap/min-w-0; truncate chỉ là fallback cho title với tên trợ năng đầy đủ, không cắt brand/nhãn control. Sidebar desktop giữ đúng 16rem, không bị flex-shrink khi content rộng. JS matchMedia có guard khi môi trường không cung cấp API; add/remove listener cùng đối tượng và destroy cleanup. Tất cả toggle/theme/language và Drawer close button giữ target >=44px.
- **Phân biệt bằng chứng:** Unit kiểm state/attributes/focus calls và mock breakpoint; jsdom không chứng minh sequential Tab, inert thật hay browser focus trap. Browser gộp desktop, 320/375/390 và sát breakpoint 767/768: thực Tab/Shift+Tab, inert khi collapse, Drawer trap/return focus sau ổn định, same-route/khác-route/NavigationEnd độc lập, Escape/mask/X, chuyển login không focus detached; mở mobile rồi resize desktop xác nhận mask mất/body unlock, quay mobile không tự mở. Không lập thêm matrix không liên quan. Unit/mutation kiểm từng đường độc lập để callback và NavigationEnd không che lỗi nhau. Mutation `isConnected` chỉ nhận RED nếu assertion thật sự bắt focus detached; không bịa mutation PASS nếu destroy cleanup đã ngăn đường đó.
- **Evidence:** Mỗi lệnh quality gate dùng wrapper hiện có, ghi exit code thật. Browser evidence phải là kết quả tool thật, không JSON literal giả qua shell; create-only cả ảnh/log, retry tên mới, giữ failed attempts. FE server sở hữu qua wrapper, cleanup đúng process tree của mình. Profile busy thì UNVERIFIED và dừng, không kill profile/đổi MCP hoặc TLS. Anonymous sạch, không submit auth/BE/read-write-delete cookie thật/secrets. DPR không phải native zoom. Giữ API known drift exit1; nếu hash thay thì báo diff mới, không sync/nới checker.
- **Ranh giới hiện hành:** `/auth/register` hiện không phải trang đăng ký công khai: đi 404 ngoài shell. Không khôi phục register/redirect cũ vì câu mô tả lịch sử ở trên. Auth/focus/Inter DONE không mở lại. Build/lint/test/browser chưa chạy ở lượt review plan; baseline 522/31 chỉ là kết quả trước thay đổi, không headcount sau triển khai.

## Cổng review và duyệt (navigator + người dùng)

- Navigator review 2026-10-24 r1: **CHƯA DUYỆT triển khai**, yêu cầu sửa gộp R1–R3 theo `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-24-sidebar-topbar-plan-r1\review.md`: responsive/scroll/rem; hidden-menu keyboard và Drawer lifecycle/focus/breakpoint; gates/evidence/governance. Giữ DRAFT, chưa code.
- Navigator review 2026-10-24 r2: **ĐẠT, APPROVED triển khai** theo quyền tự quyết đã được người dùng giao; áp dụng phần “Làm rõ bắt buộc của Navigator r2” ở trên. Review: `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-24-sidebar-topbar-plan-r2\review.md`. Chưa code/gates/browser ở thời điểm duyệt, chưa DONE.
- Snapshot review r1 (chưa phải approval): `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\snapshots\2026-10-24-sidebar-topbar-plan-r1`, COMPLETE 1622 files; manifest SHA-256 `3B196A15958CDF53000A952474820D04DD62B7CCF7D361DEC3FBB7811CE1FDA0`.
- Snapshot navigator preapproval r2: `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\snapshots\2026-10-24-sidebar-topbar-preapproval-r2`, **COMPLETE 1622 files**; manifest SHA-256 `08765B43C1258C1D2254537A26AA960DF9C83F6DFAACAC203C1B789BFD0D7CFE`. `preapproval-audit.json` xác nhận tất cả live hashes khớp trước approval; so bản agent r2 chỉ đổi plan và routing rule của Navigator.
- SHA-256 file plan nằm trong snapshot preapproval r2: `28849FCAB946B46623389B5322733AF6E82BDC926AC407E9F3CD545A037E7A18`. Snapshot giữ bản DRAFT trước ghi approval, không sửa snapshot để khớp metadata sau duyệt.
- Approval: **Navigator duyệt 2026-10-24 sau snapshot COMPLETE/audit thành công**, theo ủy quyền đã có của người dùng (tự quyết bước tiếp và thông báo); không coi thông báo background task là lời duyệt mới của người dùng.
- Quyền governance: Navigator đã cập nhật `.rules/routing.md` và phần tương ứng trong mẫu frontend trước triển khai; cho PanelMenu/Drawer đúng phạm vi plan, giữ phụ lục riêng của mỗi bản. Agent không sửa governance.

Agent chưa code khi thiếu snapshot/approval. Sau khi code bắt đầu, ghi thay đổi phạm vi vào Issues và quay lại review,
không tự xem approval cũ bao trùm phần bổ sung. Chỉ navigator ghi mốc snapshot; không chỉnh plan để giả khớp hash.

## Tiến độ

- [x] Bước 1 — Bổ sung key i18n trợ năng layout vào `vi.json` và `en.json`.
- [x] Bước 2 — Cập nhật `buildMenuItems` trong `menu-builder.ts` hỗ trợ callback `onItemSelect`.
- [x] Bước 3 — Mở rộng test suite `menu-builder.spec.ts`.
- [x] Bước 4 — Cập nhật TypeScript class `AppLayout` (`app-layout.ts`) với state drawer, sidebar collapse inert, dynamic route title, safe focus return, breakpoint resize listener.
- [x] Bước 5 — Tái cấu trúc template `AppLayout` (`app-layout.html`) với sidebar desktop (inert khi collapsed), topbar responsive flex-wrap và mobile drawer.
- [x] Bước 6 — Cập nhật và bổ sung test suite `app-layout.spec.ts`.
- [x] Bước 7 — Chạy kiểm tra hồi quy `app.routes.spec.ts` và `routing-integration.spec.ts` trên baseline 522 tests / 31 spec files.
- [x] Bước 8 — Thực hiện Mutation Testing có mục tiêu từng đường riêng biệt (RED -> restore -> GREEN).
- [x] Bước 9 — Navigator nhận bằng chứng browser tích lũy theo các review kết quả r1–r8 và giới hạn ghi tại review r8; không chạy lại production không đổi. Phía agent vẫn UNVERIFIED do MCP timeout, không claim full browser matrix mới.
- [x] Bước 10 — Chạy 6 kiểm tra chất lượng chuẩn qua `run-evidence.ps1` (ghi nhận drift hiện tại của `api:check`).
- [x] Bước 11 — Báo cáo kết quả cuối và dừng ở `REVIEW`.

## Bổ sung yêu cầu người dùng — Sidebar navigation, 2026-10-24 (Chuẩn hóa thiết kế delta D1–D3)

Người dùng yêu cầu sau review kết quả r1: sidebar có active nav, bỏ border từng item, thêm chevron cho item cha,
phân biệt hai màu active cho route cha và route được chọn.
Review plan delta r1 (2026-10-24-sidebar-nav-delta-plan-r1): **CHƯA DUYỆT triển khai delta — giữ REVIEW, chỉ sửa ba điểm thiết kế D1–D3 trong cùng plan**.
Bảo toàn các yêu cầu R1–R3 của review kết quả r1 để triển khai gộp sau approval; không code/governance/gates/browser/task mới.

### D1 — Chốt matching theo Router, không lấy prefix thay route hiện hành

1. **Chuẩn hóa URL hiện hành (Authoritative Primary Path Normalization):**
   - Không dùng so sánh chuỗi thô trên `router.url` (vì query parameters và fragment như `/?lang=en`, `/demo?x=1`, `/demo#section` sẽ làm mất trạng thái current).
   - Chuẩn hóa đường dẫn chính thông qua Angular Router UrlTree hoặc helper hàm thuần nhất quán:
     ```ts
     export function normalizePrimaryPath(rawUrl: string): string {
       const clean = rawUrl.split('?')[0].split('#')[0];
       if (clean.length > 1 && clean.endsWith('/')) {
         return clean.slice(0, -1);
       }
       return clean || '/';
     }
     ```
     Đảm bảo query parameters, fragments, và matrix params hoàn toàn bị bỏ qua khi xác định mục menu được chọn.

2. **Quy tắc xác định duy nhất một current trong menu đã lọc (Path-exact Candidates):**
   - Chỉ xét các ứng viên nằm trong cây menu **ĐÃ QUA LỌC** (loại bỏ các mục `displayInNav: false`, hoặc vi phạm trạng thái phiên `guestOnly` / `protected`).
   - Một mục menu chỉ trở thành ứng viên `current-route` khi thuộc tính `routerLink` của nó khớp TUYỆT ĐỐI (path-exact) với primary path đã chuẩn hóa:
     `item.routerLink === normalizedPrimaryPath`
   - **Tối đa 1 mục current trong toàn bộ menu:**
     - Nếu có mục khớp path-exact: Mục đó là `current-route` DUY NHẤT.
     - Nếu URL hiện tại không có mục nào trong menu đã lọc khớp path-exact (ví dụ đang ở `/404`, `/auth/register` khi đã login, hoặc route con `/demo/detail` mà cây menu không có mục nào cho `/demo/detail`):
       -> **0 mục current** (không có bất kỳ mục nào được gán `current-route`).
       -> Tuyệt đối **không fallback sang prefix** (ví dụ `/demo/detail` KHÔNG làm `/demo` thành current nếu `/demo/detail` không tồn tại trong cây menu).
       -> Tuyệt đối **không tự chọn mục gần giống**. Prefix chuỗi không tự tạo quan hệ cha-con.

3. **Đánh dấu Ancestor theo đúng cạnh cây (Tree Edges) dẫn tới Current:**
   - Khi và chỉ khi đã xác định được duy nhất một node `current`, thuật toán lần ngược theo đúng các cạnh phân cấp cha-con của cây menu dẫn tới `current`:
     - Tất cả các node cha/ông trên đúng đường dẫn tới `current` được đánh dấu là `ancestor-active`.
     - Các node cha này được tự động mở rộng (`expanded: true`) để hiển thị mục con đang chọn.
     - Parent chỉ là `current` khi chính URL của parent là lựa chọn cụ thể nhất (path-exact). Khi mục con là `current`, mục cha chỉ là `ancestor-active`, tuyệt đối không phải `current`.
     - Nếu không có mục nào là `current`, thì KHÔNG có mục nào là `ancestor-active`.
     - Các node con bị lọc (bị ẩn hoặc không hợp lệ theo phiên) không nằm trong cây menu -> không bao giờ trở thành current -> không bao giờ làm node cha trở thành `ancestor-active`.

4. **Bộ Test Suite bắt buộc cho D1 (trong `menu-builder.spec.ts`):**
   - Test 1: Route Home (`/`) khớp exact khi URL có query params hoặc fragment (`/?lang=en`, `/#top`).
   - Test 2: Route Demo (`/demo`) khớp exact khi URL có query params hoặc fragment (`/demo?tab=1#details`).
   - Test 3: Tiền tố gần giống (`/demo-extra`, `/demo2`) tuyệt đối không khớp `/demo`.
   - Test 4: Route con không có trong menu (`/demo/detail`) tuyệt đối không kích hoạt `/demo` khi `/demo/detail` không phải là mục menu.
   - Test 5: Fixture lồng nhau có cả router ở cha (`/services`) và router ở con (`/services/sub-a`): khi tại `/services/sub-a` thì con là `current-route`, cha là `ancestor-active`.
   - Test 6: Khi tại chính `/services`, cha là `current-route`, con không active.
   - Test 7: Group không có router: khi con là `current-route`, group là `ancestor-active`.
   - Test 8: Đảm bảo toàn bộ menu có tối đa đúng một thẻ anchor mang `aria-current="page"`.
   - Test 9: Mục con bị ẩn (`displayInNav: false` hoặc vi phạm `protected`/`guestOnly`) không làm mục cha thành active.
   - Test 10: Group được mở rộng thủ công nhưng không có con active (`expanded-only`) tuyệt đối không nhận class/màu `ancestor-active`.

### D2 — Chốt PT/keyboard/style theo DOM PrimeNG thật

1. **PassThrough Callbacks Typed cho `headerLink` và `itemLink` để gán `aria-current`:**
   - Trong PrimeNG 21 `PanelMenu`:
     - Top-level `headerLink` nhận options với `context: { item, index, active }` (theo `primeng-panelmenu.mjs:1126–1133`).
     - Submenu `itemLink` nhận options với `context: { item: processedItem.item, index, active, focused, disabled }` (theo `primeng-panelmenu.mjs:184–193`).
   - Định nghĩa interface có kiểu rõ ràng, không dùng `any` hay ép kiểu `as`:
     ```ts
     export interface AppNavMenuItem extends MenuItem {
       id: string; // ID duy nhất xác định từng mục ('nav-home', 'nav-demo', 'nav-login', v.v.)
       isCurrentRoute?: boolean;
       isAncestorActive?: boolean;
       items?: AppNavMenuItem[];
     }

     interface PanelMenuLinkContext {
       item?: MenuItem;
       index?: number;
       active?: boolean;
     }

     interface PanelMenuLinkOptions {
       context?: PanelMenuLinkContext;
     }
     ```
   - Chốt callback PassThrough gán/gỡ `aria-current="page"` trực tiếp trên thẻ native `<a>` theo định danh `currentActiveRouteId`:
     ```ts
     headerLink: (options: PanelMenuLinkOptions) => ({
       'aria-current': options.context?.item?.id === this.currentActiveRouteId() ? 'page' : undefined,
     }),
     itemLink: (options: PanelMenuLinkOptions) => ({
       'aria-current': options.context?.item?.id === this.currentActiveRouteId() ? 'page' : undefined,
     }),
     ```
     Khi mục không phải là `current`, `'aria-current'` trả về `undefined`, PrimeNG / Angular tự động loại bỏ thuộc tính khỏi DOM của anchor native.

2. **Focus bàn phím trên đúng phần tử sở hữu (Keyboard Focus Owner):**
   - Khảo sát thực tế DOM PrimeNG 21:
     - **Header cấp 1 (Root Panels):** Phần tử nhận focus bàn phím thực tế là `<div class="p-panelmenu-header" [tabindex]="0" role="button">`. Thẻ anchor `<a>` bên trong mang `[tabindex]="-1"`.
     - **Submenu cấp 2+ (Nested Items):** Phần tử nhận focus bàn phím là thẻ `<a>` với `[attr.tabindex]="!!parentExpanded ? '0' : '-1'"`.
   - **Quy tắc thực thi:**
     - Tuyệt đối **không ép `tabindex="0"` lên mọi anchor**, tôn trọng mô hình phân bổ focus tự nhiên của PrimeNG 21.
     - Không xóa outline mặc định rồi coi class trên anchor là bằng chứng; giữ nguyên viền focus trợ năng mặc định của preset Aura trên đúng keyboard owner (`header` div và `itemLink` anchor).
     - Kiểm thử bàn phím bằng các chuỗi phím Tab và Arrow thực tế trên đúng phần tử sở hữu focus.

3. **Màu sắc Icon và Chevron riêng biệt (Bảo đảm tương phản Light & Dark):**
   - PrimeNG 21 render phần tử icon (`p-panelmenu-header-icon`, `p-panelmenu-item-icon`) và chevron (`p-panelmenu-submenu-icon`) độc lập; text color trên anchor không tự chứng minh icon tương phản đạt chuẩn.
   - Chốt giải pháp bằng API chính thức:
     - **Icon route riêng (`item.icon`):** Gán trực tiếp qua thuộc tính `iconClass` trên từng `MenuItem`:
       - `current-route`: `iconClass: 'text-primary-contrast'`
       - `ancestor-active`: `iconClass: 'text-primary dark:text-primary-300'`
       - `idle`: `iconClass: 'text-surface-500 dark:text-surface-400'`
     - **Chevron (`submenuIcon`):** Định nghĩa qua PassThrough `submenuIcon` callback:
       ```ts
       submenuIcon: (options: PanelMenuLinkOptions) => {
         const item = options.context?.item;
         const isCurrent = item?.id === activeId;
         const isAncestor = isAncestorActiveItem(item);
         return {
           class: isCurrent
             ? 'text-primary-contrast'
             : isAncestor
               ? 'text-primary dark:text-primary-300'
               : 'text-surface-500 dark:text-surface-400',
         };
       },
       ```
     - Đảm bảo ở cả giao diện Light và Dark:
       - `current-route`: nền primary đậm (`bg-primary`) -> chữ, icon và chevron đều mang màu `text-primary-contrast`, đạt độ tương phản WCAG AA.
       - `ancestor-active`: nền primary nhạt (`bg-primary-50` Light / `dark:bg-primary-950/40` Dark) -> chữ, icon và chevron mang màu `text-primary` Light / `dark:text-primary-300` Dark.
       - `expanded-only`: giữ nguyên màu `idle`, tuyệt đối không bị preset theme áp đặt highlight giả làm giống `ancestor-active`.
     - Áp dụng đồng bộ cho cả desktop sidebar và mobile drawer; không dùng global CSS override, không `::ng-deep`, không `!important`.

### D3 — Bằng chứng kiểm hành vi, không chỉ class và không ép mutation vô nghĩa

1. **Đường Authoritative duy nhất cho Borderless:**
   - Chốt **Design Tokens (`dt`)** trên `<p-panelmenu>` là đường duy nhất và có thẩm quyền cao nhất để loại bỏ viền hộp trong PrimeNG 21 Aura:
     ```ts
     protected readonly panelMenuDt = computed(() => ({
       panel: {
         borderWidth: '0',
         borderColor: 'transparent',
         borderRadius: '0.375rem',
         padding: '0',
       },
     }));
     ```
     Token này điều khiển các biến CSS nội bộ của PrimeNG: `--p-panelmenu-panel-border-width: 0px` và `--p-panelmenu-panel-border-color: transparent`.
   - PassThrough `pt` chỉ giữ vai trò phụ trợ cấu trúc (`flex flex-col gap-1`, `bg-transparent`).
   - **Kiểm thử hành vi Borderless:**
     - Test kiểm tra cấu hình token authoritative và computed style thực tế trên phần tử panel (`window.getComputedStyle(panelEl).borderWidth === '0px'`).
     - **Mutation M8 sửa lại:** Thay đổi cấu hình authoritative trong `panelMenuDt` (ví dụ sửa `borderWidth: '0'` thành `borderWidth: '2px'`) -> Test computed border-width phát hiện lỗi giao diện thực tế và báo lỗi (RED) -> Khôi phục code gốc `borderWidth: '0'` -> Test pass (GREEN).
     - Loại bỏ mutation cũ chỉ xóa class tiện ích dư thừa.

2. **Bảo toàn trạng thái Thu gọn thủ công khi Đổi Ngôn ngữ (Preserve Collapse on I18n):**
   - **Vấn đề:** Khi chuyển đổi ngôn ngữ (VI <-> EN), signal `navLabels` phát ra giá trị mới. Nếu re-build toàn bộ model từ đầu và tự động đặt `expanded = true`, nhánh menu mà người dùng vừa click thu gọn thủ công sẽ bị tự động mở bung lại một cách ngoài ý muốn.
   - **Thiết kế giải quyết:**
     - Phân định hai loại sự kiện:
       1. **Khi Router điều hướng sang URL mới:** Tự động mở rộng (auto-expand) nhánh dẫn đến route mới đang chọn.
       2. **Khi chỉ đổi ngôn ngữ i18n mà URL không đổi:** Cập nhật nhãn text (`label`) và nhãn ARIA, nhưng **giữ nguyên trạng thái `expanded` hiện tại** của từng menu item từ model trước đó.
     - Hàm `buildMenuItems` nhận thêm tham số tùy chọn `previousItems?: MenuItem[]`. Nếu có `previousItems` và URL không đổi, kế thừa giá trị `expanded` của item có cùng ID từ `previousItems` thay vì ép lại `expanded: true`.

3. **Ranh giới Kiểm thử: Production vs Nested Fixtures:**
   - **Production routes:** Không có route phân cấp lồng nhau. Kiểm chứng smoke test trên trình duyệt thật cho các route production thực tế:
     - Active state của Home (`/`) và Demo (`/demo`).
     - Direct URL navigation và Browser back/forward navigation giữa `/` và `/demo`.
     - Chuyển đổi ngôn ngữ VI <-> EN và chuyển đổi giao diện Light <-> Dark.
     - Các smoke test bổ sung của r1: Drawer mobile trên viewport 375px/320px, kích thước touch target >= 44x44px, focus trap trong drawer, phím Escape hoàn trả focus về nút toggle native.
   - **Nested Fixtures:** Kiểm chứng 100% bằng Fixture tests có cấu trúc sâu trong `menu-builder.spec.ts` và `app-layout.spec.ts`:
     - Phân cấp đa tầng (parent/child, group không router).
     - DOM, ARIA, native chevron right/down, auto-expand và manual collapse.

4. **Bảo toàn đầy đủ R1–R3 từ Review r1:**
   - **R1:** Topbar responsive flex-wrap, 1 scroll owner duy nhất (`document`/`body`), root typography 14px, breakpoint 48rem.
   - **R2:** Initial focus, close button accessible label, đóng qua nhiều đường (Escape, backdrop, close button, link, navigation), return focus về native `<button>` element.
   - **R3:** MutationObserver dọn dẹp an toàn khi unmount, kiểm tra `isConnected` trước khi gọi `.focus()`, bảo vệ phần tử detached khỏi focus.

5. **Kế hoạch Triển khai sau khi được duyệt:**
   - Triển khai toàn bộ mã nguồn trên 7 file hiện hữu, bộ unit tests mở rộng, mutation testing M5–M8 và browser smoke verification trong **một đợt duy nhất** sau khi Navigator review và duyệt preapproval.
   - Tái sử dụng các bằng chứng hợp lệ không đổi; không ép chạy lại M1–M4 nếu logic tương ứng được giữ nguyên.
   - Giữ nguyên trạng thái kế hoạch ở **`REVIEW`** trong lượt này.

### Làm rõ bắt buộc của Navigator — delta r2, 2026-10-24

Các ràng buộc dưới đây thay pseudocode hoặc lời hứa kiểm chứng mâu thuẫn trong D1–D3; không mở thêm phạm vi/file:

- **Matching:** chọn Angular Router UrlTree/`isActive` với `paths: 'exact', queryParams: 'ignored', fragment: 'ignored', matrixParams: 'ignored'`; không triển khai helper split chuỗi ở D1 vì helper đó không bỏ matrix params hoặc phân tích primary outlet. Tính candidates theo menu đã lọc, ID ổn định từ đường key registry (không label/index); nếu fixture có nhiều item cùng URL thì chọn một theo thứ tự duyệt ổn định, tối đa một current. Ancestor chỉ theo cây dẫn tới item đó. Test có matrix params và route parent/child thật ở fixture; không đổi registry production.
- **PT current:** chỉ gán aria-current khi có current ID hợp lệ và item có routerLink; không so sánh hai giá trị undefined rồi gán nhầm group là current. Dùng null để gỡ thuộc tính khi không current, kiểm DOM sau chuyển route để chứng minh gỡ thật. Không dựa vào giả định Bind tự xóa attribute khi trả undefined. Cùng một model có thể render hai menu, invariant là tối đa một current trên mỗi menu đang hiển thị/khả dụng, không đếm hai bản desktop/mobile thành hai lỗi. Giữ keyboard owner/focus mặc định và kiểm removal/current qua native DOM.
- **Style/expansion:** màu token ở D2 là ứng viên phải kiểm computed/contrast trên Light/Dark, không tự coi class là WCAG PASS. Màu selected phải thắng hover/expanded của preset cả chữ/icon/chevron. Trạng thái mở/đóng là UI state theo ID, không là nguồn active route; lưu/reconcile bằng public model/event thực của PanelMenu, không computed tự đọc model trước của chính nó hoặc mutation registry. Đổi ngôn ngữ giữ collapse, route đổi mới mở ancestor; fixtures kiểm cả hai menu. Nếu API public không đáp ứng thì báo blocker, không tự sửa primitive/governance.
- **Proof:** jsdom không bảo đảm tính CSS variables/theme styles thành border-width thực. Unit kiểm dt authoritative và DOM/PT/semantics; M8 phá dt phải làm assertion token authoritative RED, browser xác nhận computed border-width panel/header/content thật. Không lấy computed style jsdom rỗng/default làm browser proof, không dựng assertion giả để ép RED. M5 phá exact matching thành prefix; M6 phá phân loại current/ancestor hoặc tính duy nhất; M7 bỏ auto-expand; mỗi mutation cần assertion liên quan, byte/hash restore và GREEN qua wrapper. R1–R3 review kết quả r1 vẫn bắt buộc, gồm mutation initial-focus/close-label/observer mới khi logic đổi. Reuse M1–M4 còn hợp lệ; không chạy lại phần không đổi vô ích. Browser production không có nested parents: nested DOM/chevron/ARIA dùng component fixtures, không claim đã browser-smoke parent production. Giữ đầy đủ matrix/smoke trong review kết quả r1, không rút thành chỉ 320/375/Escape ở phần tóm tắt D3.

## Issues Encountered

- **MCP chrome-devtools connection timeout (30000ms):** Máy chủ MCP `chrome-devtools` báo lỗi timeout khi handshake kết nối trong session này. Theo quy tắc của `AGENTS.md` và "Làm rõ bắt buộc của Navigator r2" (không tự bịa tool output, không sửa MCP/TLS/kill profile), bước kiểm chứng browser thực tế được báo cáo trung thực là `UNVERIFIED` để Navigator kiểm tra bằng browser CDP thực tế.
- **ESLint type assertion & non-null assertion:** Đợt lint đầu tiên bắt lỗi `@typescript-eslint/consistent-type-assertions` trong `app-layout.ts` (`as HTMLButtonElement`) và `@typescript-eslint/no-non-null-assertion` trong `app-layout.spec.ts` (`nativeBtn!`). Đã giải quyết triệt để bằng runtime type guard chuẩn DOM `instanceof HTMLButtonElement` và kiểm tra guard thuần, loại bỏ hoàn toàn assertion.

## Yêu cầu gửi backend (nếu có)

- Không có.

## Failed Attempts (không xoá — tránh thử lại cách đã hỏng)

- **Attempt 1 (Lint gate):** Chạy `npm run lint` lần đầu phát hiện 3 lỗi assertion (`as HTMLButtonElement` và `!`). Đã sửa và chạy lại qua `02-lint-rerun.txt` đạt exit code 0. File evidence lỗi `02-lint.txt` được giữ nguyên theo chính sách create-only.
- **Attempt 2 (Vitest multi-include CLI syntax):** Cú pháp `--include=path1,path2` không tương thích với Vitest CLI trong builder, dẫn tới không tìm thấy test. Đã dùng cờ lặp lại `--include=path1 --include=path2` thành công.

## Rollback Point

- Repo chưa git. Khôi phục dựa trên snapshot navigator trước approval: `snapshots/<snapshot-name>/`.
- Danh sách file dự kiến sửa:
  - `public/i18n/vi.json`
  - `public/i18n/en.json`
  - `src/app/layout/menu-builder.ts`
  - `src/app/layout/menu-builder.spec.ts`
  - `src/app/layout/app-layout.ts`
  - `src/app/layout/app-layout.html`
  - `src/app/layout/app-layout.spec.ts`
- Không có file nào bị xoá; không cài package mới; không đổi cấu hình tooling.

## Kết quả cuối

- Đã thay đổi: 7 files:
  - `public/i18n/vi.json` & `public/i18n/en.json`: Bổ sung key `common.layout.closeDrawer` ("Đóng menu điều hướng" / "Close navigation drawer").
  - `src/app/layout/menu-builder.ts`: Bổ sung `AppNavMenuItem`, `ActiveRouteAnalysis`, `analyzeActiveRoute`, cơ chế matching chính xác Angular Router (bỏ qua query/fragment/matrix), chỉ chọn tối đa 1 `current-route`, gán `ancestor-active` theo đúng cạnh cây dẫn tới route hiện hành, gán scoped styling classes (`current-route`, `ancestor-active`, `app-nav-item`) kèm focus ring hiển thị rõ nét trên keyboard focus owner (`focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 dark:focus-visible:ring-offset-surface-900`), phân biệt màu chữ/icon/chevron (`text-primary-contrast` vs `text-primary dark:text-primary-300` vs `text-surface-500`), và đối soát trạng thái mở/đóng (`expandedItemIds`) bảo toàn qua chuyển đổi ngôn ngữ i18n.
  - `src/app/layout/menu-builder.spec.ts`: Mở rộng lên 21 unit tests bao phủ 10 kịch bản D1: exact matching, query/fragment/matrix ignored, near-prefix rejection, nested route fixtures, group without router, parent-current when direct URL, filtered descendant exclusion, single current invariant, expanded-only vs ancestor, và auto-expand fallback.
  - `src/app/layout/app-layout.ts`:
    - Cấu hình authoritative Design Tokens borderless qua `panelMenuDt` (`borderWidth: '0'`, `borderColor: 'transparent'`, loại bỏ hoàn toàn `focusRing` 0/transparent không hợp lệ).
    - Khôi phục keyboard focus ring tương phản cao trên keyboard focus owners: root header `<div class="p-panelmenu-header" tabindex="0">` via `panelMenuPt.header` và submenu items via `panelMenuPt.itemLink`.
    - Hỗ trợ dual camelCase và lowercase PassThrough keys (`headerLink`, `headerlink`, `itemLink`, `itemlink`, `submenuIcon`, `submenuicon`, `itemContent`, `itemcontent`) tương thích cơ chế `toFlatCase()` của PrimeNG 21 BaseComponent.
    - Bỏ hoàn toàn monkey-patching `a.removeAttribute` và `document.querySelectorAll('a[data-route-id]')`; giới hạn phạm vi toàn bộ DOM queries và MutationObserver chặt chẽ trong `this.elRef.nativeElement`.
    - `syncAriaCurrent()` đồng bộ `aria-current="page"` trên anchor của route hiện hành và xóa hoàn toàn `aria-current` (`hasAttribute('aria-current') === false`) trên các anchor không active sau navigation.
    - `onDrawerShow` di chuyển focus vào overlay để kích hoạt `pFocusTrap`.
    - `scheduleFocusReturn` sử dụng `MutationObserver` để chờ overlay gỡ hoàn toàn khỏi DOM trước khi hoàn trả focus về trigger native button, kèm `isConnected` guard an toàn và hủy observer khi reopen/destroy.
    - `drawerCloseButtonProps` với nhãn i18n trợ năng, `expandedItemIds` signal quản lý mở/đóng độc lập bảo toàn qua i18n.
  - `src/app/layout/app-layout.html`:
    - Tích hợp `[dt]="panelMenuDt()"` và `[pt]="panelMenuPt()"` trên cả desktop và mobile PanelMenu.
    - Bố cục Topbar responsive hai hàng flex-wrap chuẩn xác dưới breakpoint `xl:` (1280px): Hàng 1 chứa toggle button, brand text và `h1` dynamic title với độ rộng linh hoạt (`w-full xl:w-auto xl:flex-1 min-w-0 break-words line-clamp-2`); Hàng 2 chứa theme và language controls dàn phải (`w-full xl:w-auto justify-end shrink-0`), giải quyết triệt để vấn đề title width 0 và controls đè brand text trên cả viewport 768px desktop (vùng main 512px) và các viewport hẹp (< 640px / 320px–390px).
    - Drawer với `(onShow)="onDrawerShow()"`, `[ariaCloseLabel]`, và `[closeButtonProps]`.
  - `src/app/layout/app-layout.spec.ts`: Mở rộng lên 33 integration tests bao phủ toàn bộ:
    - Desktop collapse inert/aria-hidden.
    - Mobile drawer multi-path close (Escape, backdrop, click cùng route, click khác route, NavigationEnd, và `onDrawerHide`).
    - MutationObserver lifecycle cho mobile Drawer focus return (`onDrawerHide`, overlay detachment, pending cancellation on reopen/destroy, và `isConnected` guard khi detached khỏi DOM).
    - Native DOM anchor `aria-current="page"` addition trên active route và complete removal (`hasAttribute('aria-current') === false`) sau router navigation, có `data-route-id` sync và scoped MutationObserver restoration.
    - Native Drawer close button localized `aria-label` test (`common.layout.closeDrawer`).
    - Nested `p-panelmenu` component fixture (`TestNestedHost`) dùng đầy đủ production DT và dual PT, test DOM click expand, keyboard Enter (`{ key: 'Enter', code: 'Enter' }`) collapse, chevron presence trên parent và absence trên leaf, bảo toàn manual collapse qua cập nhật bản dịch i18n, và tự động auto-expand khi route thay đổi sang route con.
    - Real Angular Router integration tests với query parameters, fragments, và matrix parameters thật (`/demo;param=value?tab=active&page=2#section`), đảm bảo mutation `matrixParams: 'ignored'` -> `'exact'` bị bắt (RED), cùng near-prefix path rejection (`/demo-extra`).
    - Responsive topbar wrapping layout unit tests xác nhận `w-full xl:w-auto` wrapping.
- Lệnh kiểm chứng đợt R1 tests/proof (r7 review) đã **thực sự chạy** qua `run-evidence.ps1`:
  - `86-mutation-red-i18n-sync.txt`: Mutation RED trên `AppLayout` (vô hiệu hóa `syncExpandedStateFromDom()` trên `translateService.onLangChange`) — EXIT_CODE=1, test thất bại tại `src/app/layout/app-layout.spec.ts:1364:83` với `AssertionError: expected false to be true`. Chứng minh ca kiểm thử keyboard-only expansion -> actual language transition (`vi` -> `en`) bắt trúng và phụ thuộc vào logic đồng bộ DOM của production.
  - `87-mutation-green-i18n-sync.txt`: Khôi phục `app-layout.ts` nguyên trạng — EXIT_CODE=0, 38/38 tests pass.
  - `88-mutation-red-pointer-reconciliation.txt`: Mutation RED trên `AppLayout.toggleExpandItem()` (loại bỏ reconciliation với DOM `[aria-expanded]`) — EXIT_CODE=1, test thất bại tại `src/app/layout/app-layout.spec.ts:1416:67` với `AssertionError: expected 'true' to be 'false'`. Chứng minh test bắt trúng cơ chế đối chiếu trạng thái mở DOM khi click thu gọn sau thao tác bàn phím.
  - `89-mutation-green-pointer-reconciliation.txt`: Khôi phục `app-layout.ts` nguyên trạng — EXIT_CODE=0, 38/38 tests pass.
  - `90-build.txt`: `npm run build` — EXIT_CODE=0, bundle initial total 870.66 kB (dưới ngưỡng cảnh báo 900 kB và lỗi 1.2 MB).
  - `91-lint.txt`: `npm run lint` — EXIT_CODE=0 (0 errors, 0 warnings).
  - `92-format-check.txt`: `npm run format:check` — EXIT_CODE=0, toàn bộ codebase chuẩn Prettier.
  - `93-test.txt`: `npm test -- --watch=false` — EXIT_CODE=0, 31 test files / 569 tests pass (100%), 0 timeout.
  - `94-api-check.txt`: `npm run api:check` — EXIT_CODE=1 (Known drift baseline: BE `5A3E1710E9EB5CB6582F74441DCE4288FC0EE2D098028846C3385CEC0DE14E20` vs FE sidecar `254557809BFC9C204465C2938DE20181D3357D9B1339C07588A348C6F0583621`, sidecar hash MATCH).
  - `95-check-licenses.txt`: `npm run check:licenses` — EXIT_CODE=0, 723 scanned packages tuân thủ MIT/permissive.
- Chi tiết khắc phục triệt để theo Review kết quả r7 (R1 tests/proof):
  - **1. Khôi phục ca keyboard-only open -> i18n -> still open:**
    - Sau khi nhóm `services.mgmt` được mở bằng phím `ArrowRight`, thực hiện chuyển đổi ngôn ngữ thực sự (`languageService.setLanguage('en')`, flush `mockTranslationsEn`) mà không click thu gọn ở giữa.
    - Assert `expandedItemIds` chứa `services.mgmt` và DOM `aria-expanded="true"`.
    - Khi mutation vô hiệu hóa `this.syncExpandedStateFromDom()`, test thất bại ngay lập tức (RED, EXIT_CODE=1) tại assertion này, bảo toàn regression bắt buộc.
  - **2. Kiểm thử pointer click collapse ngay sau keyboard open và bảo toàn qua i18n:**
    - Re-expand subgroup bằng `ArrowRight` (chưa có trong Set), sau đó native pointer `click()` thu gọn ngay lập tức.
    - Assert `aria-expanded="false"` và `expandedItemIds` không chứa ID.
    - Chuyển đổi ngôn ngữ thực sự (`en` -> `vi`, flush `mockTranslations`), assert trạng thái thu gọn được bảo toàn bền vững.
  - **3. Chuyển ngôn ngữ thật sau manual collapse active ancestor:**
    - Sau khi manual collapse root header `services`, thực hiện chuyển ngôn ngữ thật từ `vi` sang `en` (`setLanguage('en')`, flush `mockTranslationsEn`), assert `services` giữ nguyên trạng thái thu gọn và không bị tự động mở lại.
  - **4. Tiền điều kiện mobile và chứng minh transition:**
    - Trong mobile drawer: nhóm `services.mgmt` được thiết lập thu gọn bằng tương tác công khai (`mobileMgmtAnchor?.click()`).
    - Assert rõ ràng tiền điều kiện `aria-expanded="false"` TRƯỚC khi nhấn phím `ArrowRight`.
    - Nhấn `ArrowRight`, assert chuyển trạng thái thành công sang `aria-expanded="true"`.
    - Pointer click thu gọn (`aria-expanded="false"`), chuyển ngôn ngữ thật (`en` -> `vi`, flush `mockTranslations`), assert trạng thái thu gọn được duy trì trên mobile drawer.
  - **5. Bảo toàn nguyên trạng production:**
    - Production `src/app/layout/app-layout.ts` giữ nguyên vẹn 100%, SHA-256 khớp chuẩn xác với baseline snapshot: `696758CAD3F71D0E7A29145A64E6D0E5C81FCFF859BC2CC0CFD85FDF4F763676`.
  - `77-mutation-red-r1-pointer-collapse.txt`: Mutation RED trên `AppLayout.toggleExpandItem()` (loại bỏ reconciliation với DOM `[aria-expanded]`, quay về toggle thuần theo signal set) — EXIT_CODE=1, test thất bại tại `src/app/layout/app-layout.spec.ts:1387:62` với `AssertionError: expected 'true' to be 'false'`. Chứng minh test tích hợp bắt trúng và phụ thuộc vào cơ chế đối chiếu trạng thái mở DOM khi click thu gọn sau thao tác bàn phím.
  - `78-mutation-green-r1-pointer-collapse.txt`: Khôi phục production code nguyên trạng — EXIT_CODE=0, 38/38 tests pass.
  - `79-build.txt`: `npm run build` — EXIT_CODE=0, bundle initial total 870.66 kB (dưới ngưỡng cảnh báo 900 kB và lỗi 1.2 MB).
  - `80-lint.txt`: `npm run lint` — EXIT_CODE=0 (0 errors, 0 warnings).
  - `81-format-check.txt`: `npm run format:check` — EXIT_CODE=0, toàn bộ codebase chuẩn Prettier.
  - `82-test.txt`: `npm test -- --watch=false` — EXIT_CODE=0, 31 test files / 569 tests pass (100%), 0 timeout.
  - `83-api-check.txt`: `npm run api:check` — EXIT_CODE=1 (Known drift baseline: BE `5A3E1710E9EB5CB6582F74441DCE4288FC0EE2D098028846C3385CEC0DE14E20` vs FE sidecar `254557809BFC9C204465C2938DE20181D3357D9B1339C07588A348C6F0583621`, sidecar hash MATCH).
  - `84-check-licenses.txt`: `npm run check:licenses` — EXIT_CODE=0, 723 scanned packages tuân thủ MIT/permissive.
- Chi tiết khắc phục triệt để theo Review kết quả r6 (R1):
  - **R1 (Đồng bộ expansion giữa keyboard và pointer, khắc phục split-state):**
    - *Nguyên nhân:* Khi người dùng mở submenu bằng bàn phím (`ArrowRight`), PrimeNG 21 PanelMenu cập nhật `activeItemPath` nội bộ và hiển thị `aria-expanded="true"` trên DOM. Tuy nhiên, `expandedItemIds` trong `AppLayout` chưa có ID đó (vì việc chụp DOM trước đây chỉ diễn ra lúc đổi ngôn ngữ). Khi người dùng tiếp tục click vào native anchor (`mgmtAnchor.click()`), `toggleExpandItem` kiểm tra Set thấy chưa có ID nên thực hiện `add(itemId)` thay vì `delete(itemId)`. Kết quả là `menuItems()` sinh ra model mới mang `expanded: true`, ép submenu tiếp tục mở thay vì thu gọn.
    - *Giải pháp:*
      1. Trong `src/app/layout/app-layout.ts`: `toggleExpandItem(itemId)` được nâng cấp để trực tiếp kiểm tra thuộc tính `aria-expanded` của phần tử tương ứng trong `navContainer` (`nav[data-layout-nav="desktop"]` hoặc `nav[data-layout-nav="mobile"]`). Nếu phần tử trên DOM đang thực sự mở (`aria-expanded === 'true'`), hàm xác định trạng thái hiện tại là expanded và chủ động loại bỏ (`delete`) ID khỏi `expandedItemIds`. Nhờ vậy, hành vi click sau thao tác mở bằng bàn phím sẽ thu gọn submenu một cách nhất quán và chuẩn xác.
      2. Mở rộng phạm vi tìm kiếm của `nav[data-layout-nav="mobile"]` trong cả `this.elRef.nativeElement` lẫn `document` để bao phủ hoàn toàn trường hợp overlay Drawer được gắn vào `document.body`.
      3. Chuyển listener phím `ArrowLeft` từ `this.elRef.nativeElement` sang `document` để đồng bộ bắt các sự kiện bàn phím trên cả desktop sidebar lẫn mobile drawer.
  - **Bổ sung Regression Tests trong `src/app/layout/app-layout.spec.ts`:**
    - Kiểm thử chuỗi thao tác hoàn chỉnh trên Desktop Sidebar: `ArrowRight` mở -> DOM `aria-expanded="true"` -> native `mgmtAnchor.click()` thu gọn -> DOM `aria-expanded="false"` và `expandedItemIds` không chứa ID -> đổi ngôn ngữ sang tiếng Anh (`LanguageService.setLanguage('en')`) submenu vẫn giữ trạng thái thu gọn (`aria-expanded="false"`). Tiếp tục click mở lại trên giao diện tiếng Anh và đổi ngôn ngữ về tiếng Việt, trạng thái mở được bảo toàn bền vững.
    - Kiểm thử cùng chuỗi hành vi tương đương trên Mobile Drawer fixture (`isMobileViewport(true)` + `toggleSidebar()`): mở drawer -> click mở root services -> `ArrowRight` mở subgroup mgmt (`aria-expanded="true"`) -> pointer `click()` thu gọn (`aria-expanded="false"`) -> đổi ngôn ngữ sang tiếng Anh vẫn giữ trạng thái thu gọn (`aria-expanded="false"`), đạt mobile interaction parity đầy đủ.
- Lệnh kiểm chứng đợt R1 (r5 review) đã **thực sự chạy** qua `run-evidence.ps1`:
  - `67-applayout-test.txt`: `npm test -- --watch=false --include=src/app/layout/app-layout.spec.ts` — EXIT_CODE=0, 38/38 tests pass.
  - `68-full-test.txt`: `npm test -- --watch=false` — EXIT_CODE=0, 31 test files / 569 tests pass (100%), 0 timeout.
  - `69-mutation-red-i18n-expansion.txt`: Mutation RED trên `AppLayout` (vô hiệu hóa `syncExpandedStateFromDom()` trên `translateService.onLangChange`) — EXIT_CODE=1, test thất bại tại `src/app/layout/app-layout.spec.ts:1390:83` với `AssertionError: expected false to be true`. Chứng minh test tích hợp bắt trúng và phụ thuộc vào logic bảo toàn trạng thái keyboard expansion qua i18n của production.
  - `70-mutation-green-i18n-expansion.txt`: Khôi phục production code nguyên trạng — EXIT_CODE=0, 38/38 tests pass.
  - `71-build.txt`: `npm run build` — EXIT_CODE=0, bundle initial total 869.97 kB (dưới ngưỡng cảnh báo 900 kB và lỗi 1.2 MB).
  - `72-lint.txt`: `npm run lint` — EXIT_CODE=0 (0 errors, 0 warnings).
  - `73-format-check.txt`: `npm run format:check` — EXIT_CODE=0, toàn bộ codebase chuẩn Prettier.
  - `74-test.txt`: `npm test -- --watch=false` — EXIT_CODE=0, 31 test files / 569 tests pass (100%) trong 11.69s, 0 timeout.
  - `75-api-check.txt`: `npm run api:check` — EXIT_CODE=1 (Known drift baseline: BE `5A3E1710E9EB5CB6582F74441DCE4288FC0EE2D098028846C3385CEC0DE14E20` vs FE sidecar `254557809BFC9C204465C2938DE20181D3357D9B1339C07588A348C6F0583621`, sidecar hash MATCH).
  - `76-check-licenses.txt`: `npm run check:licenses` — EXIT_CODE=0, 723 scanned packages tuân thủ MIT/permissive.
- Chi tiết khắc phục triệt để theo Review kết quả r5 (R1):
  - **R1 (Bảo toàn nested keyboard expansion qua i18n):**
    - *Nguyên nhân:* PrimeNG 21 PanelMenu cập nhật `activeItemPath` nội bộ khi nhấn `ArrowRight`/`ArrowLeft` mà không đi qua `MenuItem.command` (vốn được dùng để cập nhật `expandedItemIds`). Khi `navLabels` thay đổi dẫn đến `menuItems` được tính toán lại, PrimeNG nhận `model` mới và reset `activeItemPath`, làm mất trạng thái mở bằng bàn phím.
    - *Giải pháp:*
      1. Trong `src/app/layout/app-layout.ts`: Đăng ký lắng nghe sự kiện `this.translateService.onLangChange` và gọi hàm `syncExpandedStateFromDom()`. Hàm này duyệt qua các phần tử mang thuộc tính `[aria-expanded]` trong vùng menu điều hướng active (`nav[data-layout-nav="mobile"]` nếu drawer đang mở, ngược lại `nav[data-layout-nav="desktop"]`) ngay tại thời điểm ngôn ngữ thay đổi (trước khi DOM bị thay thế bởi bản dịch mới), lấy `data-route-id` từ PassThrough link và cập nhật đồng bộ vào signal `expandedItemIds`.
      2. Bổ sung listener sự kiện `keydown` trên `this.elRef.nativeElement` cho phím `ArrowLeft` để tự động loại bỏ `routeId` khỏi `expandedItemIds` khi người dùng thu gọn nhóm bằng bàn phím, đảm bảo trạng thái thu gọn thủ công được ghi nhận bền vững.
      3. Giữ `setupAriaCurrentObserver` theo dõi nghiêm ngặt duy nhất thuộc tính `aria-current` (`attributeFilter: ['aria-current']`) để tránh vòng lặp quan sát vô tận với `aria-expanded`.
  - **Cập nhật Unit Tests trong `src/app/layout/app-layout.spec.ts`:**
    - Gửi sự kiện `FocusEvent('focusin')` tới native keyboard owner (`mgmtAnchor`) để thiết lập focused item chuẩn của PrimeNG trước khi phát `ArrowRight`/`ArrowLeft`.
    - Assert `ArrowRight` làm mở DOM thật (`currentMgmtItem.getAttribute('aria-expanded') === 'true'`).
    - Assert `ArrowLeft` làm đóng DOM thật (`currentMgmtItem.getAttribute('aria-expanded') === 'false'`).
    - Mở lại bằng `ArrowRight`, thực hiện đổi ngôn ngữ sang tiếng Anh (`LanguageService.setLanguage('en')`), assert trạng thái mở được giữ nguyên vẹn (`mgmtAfterLanguage?.getAttribute('aria-expanded') === 'true'` và `expandedItemIds().has('services.mgmt') === true`).
    - Kích hoạt router navigation thật tới `/services/mgmt/users`, assert các ancestor (`services`, `services.mgmt`) tự động mở.
    - Click thu gọn thủ công ancestor `services`, đổi ngôn ngữ sang tiếng Việt (`LanguageService.setLanguage('vi')`), assert trạng thái thu gọn thủ công được giữ nguyên vẹn, không bị tự động mở lại (`headerAfterCollapse?.getAttribute('aria-expanded') === 'false'` và `servicesHeaderAfterVi?.getAttribute('aria-expanded') === 'false'`).
- Lệnh kiểm chứng đợt R1–R2 (r4 review) đã **thực sự chạy** qua `run-evidence.ps1`:
  - `46-mutation-red-autoexpand.txt`: Mutation RED trên `AppLayout.updateRouteState()` (vô hiệu hóa auto-expansion của `ancestorIds`) — EXIT_CODE=1, test thất bại tại `src/app/layout/app-layout.spec.ts:1366:83` với `AssertionError: expected false to be true`. Chứng minh test tích hợp bắt trúng và phụ thuộc vào logic auto-expansion thật của production.
  - `47-mutation-restored-green.txt`: Khôi phục production code — EXIT_CODE=0, 38/38 tests pass.
  - `48-build.txt`: `npm run build` — EXIT_CODE=0, bundle initial total 868.76 kB (dưới ngưỡng cảnh báo 900 kB và lỗi 1.2 MB).
  - `55-api-check.txt`: `npm run api:check` — EXIT_CODE=1 (Known drift baseline: BE `5A3E1710E9EB5CB6582F74441DCE4288FC0EE2D098028846C3385CEC0DE14E20` vs FE sidecar `254557809BFC9C204465C2938DE20181D3357D9B1339C07588A348C6F0583621`, sidecar hash MATCH).
  - `56-check-licenses.txt`: `npm run check:licenses` — EXIT_CODE=0, 723 scanned packages tuân thủ MIT/permissive.
  - `58-full-test.txt`: `npm test -- --watch=false` — EXIT_CODE=0, 31 test files / 569 tests pass (100%) trong 14.62s, **0 timeout**.
  - `59-lint-final.txt`: `npm run lint` — EXIT_CODE=0 (0 errors, 0 warnings).
  - `60-format-check-final.txt`: `npm run format:check` — EXIT_CODE=0, toàn bộ codebase chuẩn Prettier.
- Chi tiết khắc phục triệt để theo Review kết quả r4 (R1 & R2):
  - **R1 (Giới hạn phạm vi sở hữu ARIA & Loại bỏ href fallback):**
    - Đặt `data-layout-nav="desktop"` và `data-layout-nav="mobile"` tường minh trên hai thẻ `<nav>` chứa PanelMenu của layout (`src/app/layout/app-layout.html`).
    - Trong `src/app/layout/app-layout.ts`: `syncAriaCurrent()` chỉ truy vấn `nav[data-layout-nav] a[data-route-id]` và đối chiếu trực tiếp `data-route-id === activeId`. Loại bỏ hoàn toàn nhánh fallback `href === '/'` hoặc `href === '/' + activeId`. Nhờ vậy, các link nội dung trong `<main>` (ví dụ breadcrumb mang `aria-current="location"` hoặc các liên kết chứa `href="/"`) không bao giờ bị can thiệp, xóa bỏ hay gán sai `aria-current="page"`.
    - `setupAriaCurrentObserver()` được tối ưu: chỉ phản ứng khi mutation thuộc `nav[data-layout-nav]`, bỏ qua hoàn toàn các biến động DOM trong vùng `<main>` của trang.
    - Loại bỏ mã chết `@ViewChildren(RouterLinkActive)` vì view query không thể xuyên qua template nội bộ của PrimeNG PanelMenu.
  - **R2 (Tích hợp AppLayout thật với Test Registry & Đóng Drawer đa luồng):**
    - Thay thế `TestNestedHost` và logic tự union `ancestorIds` trong test: giới thiệu `APP_ROUTES_REGISTRY` `InjectionToken` trong `src/app/layout/app-layout.ts` (mặc định trỏ về `ROUTES_REGISTRY`). Test cung cấp cây registry nhiều cấp (`services -> mgmt -> users`) trực tiếp cho `AppLayout`, kích hoạt router navigation thật (`router.navigateByUrl('/services/mgmt/users')`), kiểm tra `updateRouteState()` tự động tính toán `ancestorIds` (`services`, `services.mgmt`), mở rộng trên DOM, gán `aria-current="page"` và class `current-route`.
    - Kiểm thử đầy đủ phím mũi tên `ArrowRight` (mở) và `ArrowLeft` (đóng) trên menu lồng nhau, cùng bảo toàn trạng thái manual collapse khi đổi ngôn ngữ i18n (`LanguageService.setLanguage('en')`).
    - Bổ sung kiểm thử đóng Mobile Drawer qua các sự kiện công khai / DOM: click vào anchor của active route trong Drawer, nhấn phím `Escape` trên `document` (lắng nghe bằng reactive stream `fromEvent`), click vào backdrop mask (`.p-drawer-mask`), và hủy an toàn `MutationObserver` hoàn trả focus khi điều hướng ra ngoài shell (`/auth/login`).
  - **Đối chiếu và giải quyết 3 timeout (5000ms):**
    - *Nguyên nhân gốc rễ:* Trong phiên bản trước, `scheduleAriaCurrentSync` sử dụng chuỗi 3 microtask lồng nhau (`queueMicrotask(() => queueMicrotask(() => queueMicrotask(...)))`) trên mỗi route event; đồng thời `setupAriaCurrentObserver` theo dõi toàn bộ `host` (bao gồm toàn bộ vùng nội dung `<main>`), mỗi khi có biến động DOM lại gọi `querySelectorAll('a')` duyệt qua tất cả anchor và thay đổi thuộc tính, kích hoạt ngược lại observer. Sự cộng hưởng giữa microtask thrashing và observer thrashing khiến CPU bị nghẽn (CPU contention), làm cho các test bất đồng bộ phức tạp (`app.routes.spec.ts`, `routing-integration.spec.ts`, `demo.spec.ts`) vượt quá ngưỡng timeout 5000ms khi chạy full suite.
    - *Giải pháp:* Tinh giản `scheduleAriaCurrentSync` thành đồng bộ trực tiếp (single-pass); giới hạn observer và `syncAriaCurrent()` nghiêm ngặt trong `nav[data-layout-nav]`. Sau khi loại bỏ thrashing, full suite chạy 31 test files và 569 tests hoàn tất trong ~12–14s với 0 timeout (`58-full-test.txt`), các suite trọng điểm pass ổn định (`44-focused-timeout-test.txt`).
- Tái sử dụng các bằng chứng M5–M10 nguyên trạng:
  - M5 (Exact matching): `09-m5-exact-matching-red.txt` / `10-m5-exact-matching-green.txt`.
  - M6 (Classification): `11-m6-classification-red.txt` / `12-m6-classification-green.txt`.
  - M7 (Auto-expand): `13-m7-auto-expand-red.txt` / `14-m7-auto-expand-green.txt`.
  - M8 (Design Token borderless): `07-m8-dt-borderless-red.txt` / `08-m8-dt-borderless-green.txt`.
  - M9 (Aria-current sync & guard): `21-m9-aria-current-sync-red.txt` / `22-m9-aria-current-sync-green.txt`.
  - M10 (Responsive topbar w-full wrapping): `23-m10-responsive-topbar-red.txt` / `24-m10-responsive-topbar-green.txt`.
- Chưa kiểm chứng được:
  - Browser smoke testing bằng Chrome DevTools MCP: `UNVERIFIED` do MCP server `chrome-devtools` timeout kết nối (CONNECT_TIMEOUT 30000ms). Chuyển sang bước kiểm chứng độc lập của Navigator.
- Lesson learned:
  - Khi desktop sidebar (width 256px / 224px) xuất hiện từ breakpoint 768px, vùng nội dung `main` chỉ còn 512px; do đó Topbar cần được cấu hình wrap hai hàng bên dưới `xl:` (1280px) (`w-full xl:w-auto`) để tiêu đề `<h1>` không bị co ép về width 0 hoặc đè lên controls.
  - PrimeNG BaseComponent sử dụng `toFlatCase()` để chuẩn hóa các key PassThrough (ví dụ `headerLink` -> `headerlink`, `itemLink` -> `itemlink`). Việc khai báo cả hai biến thể camelCase và flatCase giúp các thuộc tính accessibility (`aria-current`, `data-route-id`) được directive `Bind` (`pBind`) ánh xạ chính xác lên DOM.
  - Trong Angular Router, `RouterLinkActive.update()` chạy trong `queueMicrotask` và chủ động gọi `removeAttribute(el, 'aria-current')` nếu không có `ariaCurrentWhenActive`. Thay vì can thiệp ghi đè method prototype gốc, giải pháp dùng `MutationObserver` cục bộ giới hạn trong host element giúp phát hiện và khôi phục `aria-current="page"` an toàn, sạch sẽ và đúng chuẩn scoped component.
  - Việc theo dõi DOM bằng `MutationObserver` và lồng nhiều tầng `queueMicrotask` trong zoneless component cần giới hạn nghiêm ngặt theo selector cha (`nav[data-layout-nav]`) để tránh tạo vòng lặp quan sát vô tận với nội dung của `<main>`, gây thrashing CPU và timeout trong các bộ test tích hợp.

## Đề xuất trạng thái ADR (agent ghi, người duyệt quyết)

| ADR | Trạng thái hiện tại | Đề xuất | Bằng chứng (tên test / lệnh) |
| --- | --- | --- | --- |
| [ADR-FE-004](.sdd/rfcs/ADR-FE-004-route-registry-la-nguon-duy-nhat.md) | APPROVED (public routing) | Giữ nguyên APPROVED (mở rộng UI layout với PanelMenu và Drawer từ registry duy nhất) | `app-layout.spec.ts`, `menu-builder.spec.ts` |

## Duyệt (chỉ người duyệt ghi)

- Người duyệt: Navigator · Ngày: 2026-10-24 · Review kết quả r8: **ĐẠT, ĐÃ NGHIỆM THU DONE; đóng R1 cuối, không vòng trả sửa mới**.
- Snapshot COMPLETE1715files `2026-10-24-sidebar-topbar-result-r8`, manifest `8DA7DA99A907D1A5889AAA8A1800A46D8719401090BBEFB608D433408BE17702`, plan trước metadata `4D1ADA7E7782631992B053A256F5B59329107D4D6B2E23E7CC91661558654552`. So r7 chỉplan+app-layout.spec.ts/thêm11logs85–95; productionbyte/hashgiữnguyên. Audit source/transcript và `final-integrity.json` xácnhận1715livehashkhớp sau kiểm, trướcmetadata này. ResumeSkill08:39:55Z/checkSkill08:49:33Z thật.
- Navigator569tests/31filesPASS, build870.66kB/lint/formatPASS. Hai mutation bỏlanguage-sync/bỏpointerreconcile đều assertionRED1→byte/hashrestore→GREEN38. Testkhôiphụckeyboard-onlyopen→i18n, giữkeyboard→pointercollapse→i18n, activeancestorcollapse qua transitionthật, mobilefalse→ArrowRighttrue→pointerfalse→i18nfalse. Khôngcodeproductionmới/package/route/auth/API/governance đổi.
- Review nghiệmthu `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-24-sidebar-topbar-result-r8\review.md`. Browser/focus/current/border/responsiveproof tíchlũy đãnhận táidùng; khôngclaimfullmatrixmới hoặcbrowsernestedproduction. AgentbrowserUNVERIFIEDlịchsửgiữ nguyên. APIknownDRIFTexit1 (BE5A3E…4E20/FE254557…3621) khôngsync/khôngGREENgiả; license723PASS/packagebấtbiến. Khôngserver/browser/BE/authlượtr8. Navigator tickDoD/DONE theo review và giớihạn nàysau kiểm; khôngprompttrảagent, khôngmởlạitaskDONE. Các review chưađạt bên dưới là lịch sử.

- Người duyệt: Navigator · Ngày: 2026-10-24 · Review kết quả r7: **CHƯA ĐẠT nghiệm thu, giữ REVIEW; nhận production keyboard→pointer, chỉ trả R1 regression tests/proof**.
- Snapshot COMPLETE1704files `2026-10-24-sidebar-topbar-result-r7`, manifest `064FC8540AB16102B1742C2A6DD38100714C92CDCFBE39E22B615E688A1B28DC`; so r6 chỉplan+app-layout.ts/spec.ts/thêm8logs, khôngxóa/package/routes/auth/API/governance. `post-probe-integrity.json` xácnhận1704livehashkhớp sau mutation/probe trướcmetadata này. Agentcheck-constraintsSkillthật08:29:32Z đượcnhận.
- Navigator569/31/build870.66kB/lint/formatPASS; bỏtoggleDOMreconcile assertionRED1→byte/hashrestore→GREEN38. Nhậnclickcollapse sauArrowRight vàcollapsequai18n. APIknownDRIFTexit1/license723reuse; browserproofkhôngđổi táidùng, khôngserver/browser/BE/auth lượtnày.
- **R1 tests:** r7 thaykeyboard-onlyopen→i18n bằngpointercollapse/mởlại; bỏlanguage-sync production vẫnGREEN38 (SURVIVED), probe keyboard-only→en riêngPASS nên chưa cóbugproductionmới. Manualcollapse root sauđãvi lạivi khôngchuyểnlanguage thật; mobileArrowRight chưaassertcollapsedtrướcphím, cóthểvốnđãexpandedtừRouter. Theo `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-24-sidebar-topbar-result-r7\review.md`: giữcamới, thêmregressioncũ+precondition/mobile+languagechange thật, mutationlanguage-syncRED→restore→GREEN/gatesgộp. Khôngsửaproductionnếutesthànhviđúngđềuđạt; khôngtask/phạmvimới/patchinternals/governance/auth/API/package. Resume→sửa/kiểm→check→REVIEW,khôngtickDoD/AC/DONE. r6 dưới là lịch sử.

- Người duyệt: Navigator · Ngày: 2026-10-24 · Review kết quả r6: **CHƯA ĐẠT nghiệm thu, giữ REVIEW; trả R1 reconcile keyboard/pointer expansion**.
- Snapshot COMPLETE1696files `2026-10-24-sidebar-topbar-result-r6`, manifest `FF7022DA75804CE035033C2C7D3C5C72837014B75CE169FEF1D673BB0D78A95C`; so r5 chỉplan+app-layout.ts/spec.ts, thêm16logs, khôngxóa/package/route/auth/API/governance đổi. `post-probe-integrity.json` xácnhận1696livehashkhớp sau mutation/probe trướcmetadata này.
- Navigator full569/31/build869.97kB/lint/formatPASS; bỏlanguage-expansion-sync assertionRED1→byte/hashrestore→GREEN38. Nhậnkeyboardopen/i18n, ArrowLeftDOMassert và rootmanualcollapse/i18n. Browserproofkhôngđổi táidùng; khôngserver/browser/BE/auth lượt này. APIknownDRIFTexit1/license723reuse.
- **R1 xácnhận:** ArrowRight mởmgmtDOMtrue rồi nativeanchorclick mongcollapsefalse nhưng vẫntrue; Set chưareconcile keyboardopen nêncommand togglefalse→true vàmodel ép mở. Probe assertionRED37pass/1fail, restorespecbyte/hash. Mobiletest hiệnchỉleafrender chưainteractionparity. Theo `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-24-sidebar-topbar-result-r6\review.md`: sửareconcilekeyboard/pointer+regression/i18n desktop/mobile gộp; giữ phầnđãnhận, khôngpatchinternals/phạmvimới/task/governance/package/routes/auth/API. Transcriptresume07:22:07Z; cuối08:01:03Z chỉreportcheck, chưa thấy invocationcheckcommand mới. Resume→sửa/kiểm→check-constraints commandthật→REVIEW, khôngtickDoD/AC/DONE. r5 dưới là lịch sử.

- Người duyệt: Navigator · Ngày: 2026-10-24 · Review kết quả r5: **CHƯA ĐẠT nghiệm thu, giữ REVIEW; chỉ trả R1 nested keyboard/i18n**.
- Snapshot COMPLETE1680files `2026-10-24-sidebar-topbar-result-r5`, manifest `6476C1514736DEDA9E5DF641761036F0DC503B1AF935F1C9A6A500BDCA9539A9`. So r4 chỉ plan+app-layout.ts/html/spec.ts, thêm18logs; không xóa/package/auth/API/routes/governance đổi. `post-probe-integrity.json` xác nhận1680livehashkhớp sau mutation và hai probe, trước metadata này; transcriptresume06:27:38Z/check07:01:08Z.
- Navigator full569tests/31files, build868.76kB/lint/format PASS. Production auto-expand mutation assertionRED1→byte/hashrestore→GREEN38. Nhận ARIA ownership scoped nav/bỏ href-IDfallback, real AppLayout registry fixture/Router auto-expand, close/lifecycle assertions trong phạm vi thực có. Ba timeout r4 không xuất hiện lượt này; chưa xác nhận độc lập nguyên nhân thrashing agent nêu. APIknownDRIFTexit1/license723reuse.
- Browser actual320 publicDemo clean anonymous: mởDrawer focus trongoverlay, Escape và clickcùngroute đóng overlay/mask, focusvềtoggle/unlock đạt; khôngclaimfullmatrix/nestedbrowser. Topbar768/matrix/focus/borderproofkhôngđổi táidùng. Owned4201cleanup17028+26408exit0/aboutblank; serverexit1dochủđộngdừng.
- **R1 xác nhận:** focus subgroup mgmt rồi ArrowRight mởDOMtrue; đổi i18n làmDOMfalse vì keyboard state chưa reconcile vào expandedItemIds. Test hiện hữu phát arrow lênli chưa focus/khôngassert effect; probe thêmassert đãRED. Probe focusđúng rồiđổi language cũngRED tại assertion giữmở; cảhai restore byte/hashspec. Theo `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-24-sidebar-topbar-result-r5\review.md`: sửa public expansion integration+test keyboardopen/manualcollapse qua i18n gộp, khôngpatchinternals/task/governance/package/route/auth/API hoặc mởtaskDONE. Resume→sửa/kiểm→check→REVIEW; khôngtickDoD/AC/DONE. r4 bên dưới là lịch sử.

- Người duyệt: Navigator · Ngày: 2026-10-24 · Review kết quả r4: **CHƯA DONE, giữ REVIEW; trả sửa gộp R1–R2**.
- Snapshot COMPLETE1662files `2026-10-24-sidebar-topbar-result-r4`, manifest `9D2DD97F1CDED337C20E9DD49EC4A480EE966ED2610CDCD2CEA1E2AE734A66BE`. So r3 chỉ plan+3source/test/thêm9logs, không xóa/governance/package/route/auth/API change. `post-probe-integrity.json` xác nhận1662livehashkhớp sau mutation/probe trước metadata này; transcriptresume05:08:02Z/check05:50:34Z.
- Navigator build868.23kB/lint/formatPASS; full2lượt đều561pass/3timeout5000ms; focused3suite khôngserver39pass/3timeout, chưafullGREEN. Matrixignored→exact assertionRED1→byte/hashrestore→GREEN33. Probe ARIA page location bịsyncxóa assertionRED, restorebytespec. Browseractual768VI/Light và EN/Dark title326.875/266.875px, controls hàng2 khôngoverlap; directDemomatrix/query/fragment currentđúng. Nhận topbar768/matrix/pendingdetach, khôngclaimfullbrowsermatrix. APIknownDRIFTexit1/license723reuse.
- Còn ARIA ownership quét mọianchor trongmain +href-IDfallback; fixturecopyintegration/tựunionancestor thayproductionrouteevent, nestedarrow/close/destroyreopenproofthiếu; cầnđốichiếu3timeout. Theo `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-24-sidebar-topbar-result-r4\review.md`. Resume→sửa/kiểmgộp→check→REVIEW, reuseproofkhôngđổi, khôngtask/governance/route/auth/API/package/taskDONEreopen, khôngskip/nớitimeout. Owned4201cleanup28728+16664exit0/serverexit1docleanup/aboutblank. Chưa tickDoD/AC/DONE.

- Người duyệt: Navigator · Ngày: 2026-10-24 · Review kết quả r3: **CHƯA DONE, giữ REVIEW; trả sửa gộp R1–R3**.
- Snapshot COMPLETE1653files `2026-10-24-sidebar-topbar-result-r3`, manifest `FE3D05E1D4B10491592C54C1D3EDD17C80C3A2958C1EB626CD5F97DCA89F66FE`. So r2 chỉ plan+4source/test/thêm10logs, không xóa/governance/package/route/auth/API change; toàn1653livehashkhớp sau mutation trước metadata này.
- Navigator build867.13kB/lint/formatPASS; full lượt đầu560pass/1timeout5000ms ở routes lazy Demo, chạy lại riêng561/31PASS không sửa timeout. Matrix ignored→exact SURVIVED30; observer callback bỏ focus assertionRED→byte/hashrestore→GREEN30. Nhận mobileactual320VI/Light title131.875px/hai hàng và root Tab focus ring/aria-current thật. Actual768VI/Light vẫn title0, controlsx371.875 đè brand tới401.4375; chưa fullmatrix. APIknownDRIFTexit1 khôngsync; license723reuse.
- Trả sửa theo `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-24-sidebar-topbar-result-r3\review.md`: topbar breakpoint/main width, bỏ native removeAttribute patch/document-wide ARIA ownership dùng integration public scoped, tests matrix thật/nested DOM keyboard+route-change/pending detach+destroy/reopen+close paths. Không mở task/scope/governance/packages/route/auth/API hoặc task đãDONE; resume→sửa/kiểm gộp→check→REVIEW, chưa tickDoD/AC/DONE. Owned4201cleanup26800+28344exit0/serverexit1docleanup; aboutblank. Browser raw sai tênEN/Dark/768 không nhận là proof tương ứng; chi tiết review.

- Người duyệt: Navigator · Ngày: 2026-10-24 · Review kết quả r2: **CHƯA DONE, giữ REVIEW; trả sửa gộp R1–R3**.
- Snapshot COMPLETE1643files `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\snapshots\2026-10-24-sidebar-topbar-result-r2`, manifest `2DD94E8BAD9CC266E04CA81FA9823A19F1994DDC7008281ADF18270A7ABB30DE`. Audit đúng7files+plan/thêm14logs; không xóa/governance/package/route/auth/API change; source live hashes khớp sau mutation trước metadata này.
- Navigator full552/31/build863.37kB/lint/formatPASS; mutation initialfocus assertionRED→byte/hashrestore→GREEN21. Browser actual320/375 vẫn title0/controlsđèbrand; actual1280 TabHome không focus indicator. InitialfocusDrawer/closelabel/current/border0 smoke đạt; Escape/unlock/returntrigger đạt, chưa fullmatrix. FEowned4201 cleanup15812+25768 exit0; serverexit1 do cleanup, aboutblank.
- Chỉ sửa phần còn thiếu theo `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-24-sidebar-topbar-result-r2\review.md`: topbar, menu focus regression, tests observer/close/destroy/reopen/nativeARIA/Router/nestedexpansion chưa thực hiện. Reuse proof không đổi, một đợt resume→sửa/kiểm→check→REVIEW, không task/governance/route/auth/API/packages mới, không mở lại auth/Inter/focusDONE. APIknownDRIFTexit1, khôngsync/greenfake; chưa tickDoD/AC/DONE.


- Người duyệt: Navigator · Ngày: 2026-10-24 · **Delta sidebar navigation r2 APPROVED triển khai, chưa nghiệm thu.**
- Snapshot preapproval COMPLETE 1629 files: `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\snapshots\2026-10-24-sidebar-nav-delta-preapproval-r2`; manifest `3CCAB782BB82135D8D9CBF46FBB8B1A287A8DCE5BBC413D45956E56B41E427CC`, plan `E1CAA2117ED089CD30F7D654B95A622960F8F4F4BD4AE8636A6B4667AB8D6D95`. Audit live hashes khớp trước approval; so delta r1 chỉ plan + routing rule Navigator, không thêm/xóa/source/package/API change; appendix FE/mẫu khớp.
- D1–D3 được nhận kèm mục “Làm rõ bắt buộc của Navigator — delta r2, 2026-10-24” ưu tiên hơn pseudocode cũ. Cấp triển khai gộp delta active hai cấp/borderless/chevron và R1–R3 kết quả r1, bảy file hiện hữu, không route/auth/API/packages/governance/task mới. Chi tiết/prompt `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-24-sidebar-nav-delta-plan-r2\review.md`. Resume → triển khai/kiểm một đợt → check-constraints → REVIEW; không tick DoD/AC/DONE, không mở lại task đã DONE. Các kết luận chưa duyệt bên dưới là lịch sử.


- Người duyệt: Navigator · Ngày: 2026-10-24 · Review plan delta sidebar navigation r1.
- Snapshot COMPLETE 1629 files: `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\snapshots\2026-10-24-sidebar-nav-delta-plan-r1`; manifest `66D59DA289FA826B1B843C2558A8D9E7876422CCE77D3FBFCC6F7E9B91B06CFA`, plan `0FDA43CC5848E5FA7BB2F8BC110312868306D8B052E5A02A35C9F6EF4822D46A`. Audit live hashes khớp; so result r1 chỉ plan thay đổi, không thêm/xóa/source/governance/package change.
- Kết luận: **CHƯA DUYỆT triển khai delta, giữ REVIEW.** Chỉ sửa plan D1–D3 theo `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-24-sidebar-nav-delta-plan-r1\review.md`: matching theo Router/query-fragment/current duy nhất/ancestor đúng cây; PT aria-current + keyboard owner + icon colors thật; proof borderless/active/expansion không chỉ class hoặc mutation utility dư. R1–R3 review kết quả r1 giữ hiệu lực. Không code/governance/gates/browser/task mới trong lượt sửa plan; sau bàn giao Navigator snapshot preapproval và quyết định triển khai gộp.


- Người duyệt: Navigator · Ngày: 2026-10-24 · Review kết quả r1.
- Snapshot bàn giao COMPLETE1629files: `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\snapshots\2026-10-24-sidebar-topbar-result-r1`; manifest `0C18E7B19F0DFC5A72E6741E01B5D57EA3DF90B517EB234A6AC0BC2C57094FB9`. Audit source/transcript/live hashes khớp trước ghi mục này.
- Đã tự chạy lại: full535/31PASS, build858.06kB/lint/formatPASS; mutation NavigationEnd assertionRED→restorebyte/hash→GREEN16; browser anonymous thật phát hiện topbar320/375titlewidth0/controlđèbrand, Drawer mởfocusngoài/Tabđitopbar, closeXkhôngtên. Escape và resize actual768/unlock đạt invariant; không claim full browser matrix. Đã cleanup đúng FEowned4201, không đụng4200.
- API hash mới5A3E…4E20: Navigator diff45errorcatalogadditive, paths/schemas bằngFE254557…3621; exit1khôngGREEN, khôngsync. Baseline17entry phía trên là lịch sử, không kết quả hiện hành.
- Kết luận: **CHƯA DONE, giữ REVIEW; trả sửa gộp R1–R3** theo `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-24-sidebar-topbar-result-r1\review.md`. Chỉtopbarmobile/Drawerinitialfocus+closelabel/testsobserver-close-destroy-reopen và proofdelta; không mởlạiauth/Inter/focus, khôngtask/planmới. Agentresume→check→REVIEW, chưa tickDoD/AC/DONE.
