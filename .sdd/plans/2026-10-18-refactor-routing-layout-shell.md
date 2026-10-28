# [T-20261018-routing-layout-shell]: Refactor routing thành lazy feature routes và tách layout shell

**Status:** DONE
(agent triển khai dừng ở REVIEW; chỉ navigator tick DoD/AC và đặt DONE)
**Loại:** SHELL
**Spec:** không cần — SHELL
**Session:** 2026-10-18 06:47 +07:00
**Session:** 2026-10-18 09:17 +07:00
**Session:** 2026-10-18 10:04 +07:00
**Session:** 2026-10-18 11:53 +07:00
**Session:** 2026-10-18 12:35 +07:00
**Session:** 2026-10-18 12:45 +07:00

## Intent (WHAT + WHY, không phải HOW)

- **WHAT:** Tái cấu trúc kiến trúc routing và layout của ứng dụng:
  1. Chuyển `<router-outlet />` gốc và component `<p-toast />` toàn cục ra component gốc `App` (`src/app/app.ts`, `src/app/app.html`), gỡ bỏ việc mount cứng `AppLayout` tại root component.
  2. Tái cấu trúc `src/app/app.routes.ts` thành bộ điều phối các nhánh top-level: nhánh shell layout kỹ thuật (`path: ''`, `component: AppLayout`, nhúng child `<router-outlet />` vào body) cho các trang có layout (`/`, `/demo`); nhánh xác thực độc lập (`/login`, `/register`) nằm ngoài layout; và các trang độc lập (`/403`, `/404`, wildcard `**`) nằm ngoài layout.
  3. Đóng gói các route trang lá của từng feature thành `<feature>.routes.ts` (`landing.routes.ts`, `demo.routes.ts`, `auth.routes.ts`), nạp lười (lazy loading) qua `loadChildren`, các trang lá nạp qua `loadComponent`.
  4. Giữ `routeFor()` tập trung chuẩn xác cho các page leaf routes của `ROUTES_REGISTRY`, bảo toàn tuyệt đối object identity `data.routeItem === item`, `data.roles`, và gắn guard (`authGuard`, `guestGuard`). Tách biệt rõ ràng với các route kỹ thuật shell/mount (không title, không nav metadata, không auth ngầm).
- **WHY:** Hiện tại `AppLayout` đang được mount trực tiếp trong template của root component `App`, khiến tất cả các trang (kể cả trang đăng nhập, đăng ký và các trang lỗi/độc lập) đều bị ép buộc hiển thị chung khung header, menubar và container của layout; đồng thời toàn bộ route đang được khai báo phẳng trong `app.routes.ts` bằng `loadComponent`. Việc tách rời layout shell và lazy loading feature routes giúp tối ưu hóa bundle size, phân định rõ ranh giới kiến trúc giữa các trang độc lập và trang nghiệp vụ có layout, tạo điều kiện thuận lợi cho việc mở rộng các module tính năng sau này mà không làm phá vỡ các cơ chế an toàn của guards, bootstrap/reconcile settlement, dynamic page titles hay hệ thống toast toàn cục.

## Definition of Done của task

- [x] `src/app/app.ts` và `src/app/app.html` chứa root `<router-outlet />` và một `<p-toast />` toàn cục duy nhất với breakpoints `{ '420px': { width: 'calc(100vw - 2rem)', right: '1rem', left: '1rem' } }`. Không import hay mount trực tiếp `AppLayout`.
- [x] `src/app/layout/app-layout.html` loại bỏ component `<p-toast />` để tránh nhân đôi toast; giữ nguyên `<header class="layout-header ...">` với menubar, button theme/lang và body container `<main class="layout-content p-4"><router-outlet /></main>`. `src/app/layout/app-layout.ts` loại bỏ import `Toast` không dùng.
- [x] `app.routes.ts` đóng vai trò điều phối các nhánh cấp cao:
  - Nhánh shell layout kỹ thuật: `path: ''`, `component: AppLayout`, có child `<router-outlet />` phục vụ các trang công khai có layout (`/`, `/demo`). Việc nằm trong shell layout không đòi hỏi hay ngụ ý cần xác thực.
  - Nhánh xác thực độc lập: các route `/login` và `/register` nạp lazy qua `loadChildren` trỏ tới `features/auth/auth.routes.ts`, hiển thị hoàn toàn ngoài `AppLayout`, giữ nguyên URL `/login` và `/register`.
  - Nhánh trang độc lập: `/403` (`ROUTES_REGISTRY.forbidden.path`), `/404` (`ROUTES_REGISTRY.notFound.path`), và wildcard `**` (`redirectTo: ROUTES_REGISTRY.notFound.router`) nằm ngoài `AppLayout`.
- [x] Các feature quản lý route con qua `<feature>.routes.ts` (ví dụ `landing.routes.ts`, `demo.routes.ts`, `auth.routes.ts`), nạp qua `loadChildren`; các trang lá nạp qua `loadComponent`.
- [x] `ROUTES_REGISTRY` giữ vai trò là nguồn chân lý duy nhất (Single Source of Truth) cho path, router link, menu item, title i18n key và route metadata. Không hardcode chuỗi URL rải rác.
- [x] Hợp đồng route và helper `routeFor()` được phân định nhất quán:
  - `routeFor(item, { loadComponent })` phục vụ duy nhất cho các page leaf routes ứng với từng item trong `ROUTES_REGISTRY`. Giữ nguyên vẹn reference identity `data.routeItem === item`, `data.roles === item.role` nếu có, và gắn đúng guard (`authGuard` nếu `protected: true`, `guestGuard` nếu `guestOnly: true`). Không clone hoặc mutate `path` để né invariant.
  - Các route kỹ thuật (shell layout route, lazy mount delegates, wildcard) được khai báo minh bạch trong `app.routes.ts` với whitelist cụ thể, không gán title, không nav metadata, và không thêm auth ngầm.
  - Invariant test trong `app.routes.spec.ts` resolve đệ quy toàn bộ cây route thực tế (bao gồm gọi `loadChildren()`): chứng minh mỗi item trong `ROUTES_REGISTRY` có đúng một leaf route, ghép ancestor path ra đúng URL canonical `item.router`, và chỉ chứa các route kỹ thuật được phép.
- [x] Bảo toàn toàn bộ cơ chế bảo vệ của `authGuard` và `guestGuard`, bootstrap và reconcile settlement (Q17/ADR-FE-006), `returnUrl` validation/sanitization, role verification và route metadata. Không tạo trang protected/placeholder giả trong production chỉ để minh họa guard.
- [x] Khởi tạo language (`LanguageService.init()`), theme (`ThemeService.init()`), auth (`AuthService.bootstrap()`) tại root `provideAppInitializer` trong `src/app/app.config.ts` được giữ nguyên vẹn, độc lập với việc `AppLayout` có được mount hay không.
- [x] Hệ thống Toast notifications thông qua singleton `MessageService` hoạt động ổn định và nhất quán trên cả trang auth (ví dụ thông báo thành công sau đăng ký chuyển sang `/login`) lẫn các trang có layout, không bị nuốt thông báo và không render trùng lặp component.
- [x] Test suite tích hợp routing được bổ sung đầy đủ và đúng phương pháp:
  - Fixture `App` thật + routes thật + `MessageService` singleton (không chỉ dựa vào `RouterTestingHarness`) kiểm tra: đúng 1 toast duy nhất, render content tại outlet gốc hoặc outlet con, mount/unmount layout shell khi đổi nhánh.
  - Direct URL navigation đến cả trang có layout (`/`, `/demo`) và trang không layout (`/login`, `/register`, `/403`, `/404`).
  - Cập nhật dynamic title qua `AppTitleStrategy` đồng bộ trên cả trang layout và non-layout.
  - Guard test với guard thật và `AuthService` double có deferred Promise: kiểm chứng việc chờ trạng thái `checking` trước khi settlement, resolve rồi xác nhận redirect hoặc cho phép truy cập. Dùng fixture route test-only cho protected route.
- [x] Mutation testing có mục tiêu đạt RED khi làm sai hành vi cốt lõi trên fixture `App` thật và guard -> khôi phục byte-exact -> GREEN.
- [x] Kiểm chứng giao diện trực quan trên trình duyệt thật (Chrome DevTools): kiểm tra render trang có layout, trang không layout, toast notifications qua luồng UI hiện có (ví dụ demo showcase toast), không ép 429, không đọc thông tin nhạy cảm, responsive 375px và desktop.
- [x] Tuân thủ đầy đủ 6 kiểm tra chất lượng chuẩn trong `AGENTS.md` chạy qua wrapper của repo với exit code thật.
- [x] Trạng thái dừng ở `REVIEW`, không tự ý tick DoD/AC hay chuyển `DONE`.

## Execution Plan — chờ duyệt trước khi code

Rule đã đọc: `.rules/angular.md`, `.rules/routing.md`, `.rules/styling.md`, `.rules/http-auth.md`, `.rules/testing.md`, `.rules/i18n.md`, `AGENTS.md`, `CLAUDE.md`, ADR-FE-004, ADR-FE-006, ADR-FE-007.
Component PrimeNG đã tra: `Toast`, `Menubar`, `Button` (tra cứu TypeScript declaration files v21.1.10).

| # | Bước | File tạo / sửa | Kiểm chứng |
| --- | --- | --- | --- |
| 1 | Khảo sát baseline đối chiếu snapshot `snapshots/2026-10-18-ngx-translate-done` và `snapshots/2026-10-18-routing-plan-r1` do Navigator cung cấp. Không dùng lệnh git, không git init. | Không sửa code | Đối chiếu danh sách file |
| 2 | Giữ nguyên helper `routeFor()` cho leaf routes với chữ ký `{ loadComponent }` chuẩn. Khẳng định hợp đồng và bổ sung unit test kiểm tra invariant trong `route-for.spec.ts`. | `src/app/core/routing/route-for.spec.ts` | `npm test -- --watch=false --include=src/app/core/routing/route-for.spec.ts` qua wrapper |
| 3 | Tạo lazy feature route files cho các module: Landing (`landing.routes.ts`), Demo (`demo.routes.ts`), Auth (`auth.routes.ts`), sử dụng đúng `ROUTES_REGISTRY` items nguyên vẹn. | `src/app/features/landing/landing.routes.ts`, `src/app/features/demo/demo.routes.ts`, `src/app/features/auth/auth.routes.ts` (mới) | `npm run build` qua wrapper |
| 4 | Tái cấu trúc `app.routes.ts` thành bộ điều phối top-level branches (shell branch `AppLayout`, lazy auth routes, standalone routes `/403`, `/404`, wildcard `**`). | `src/app/app.routes.ts` | `npm run build` qua wrapper |
| 5 | Cập nhật `App` component (`app.ts`, `app.html`): đưa `<router-outlet />` và `<p-toast />` toàn cục ra root template, gỡ bỏ `AppLayout` khỏi imports/template. | `src/app/app.ts`, `src/app/app.html` | `npm test -- --watch=false --include=src/app/app.spec.ts` qua wrapper |
| 6 | Cập nhật `AppLayout` component (`app-layout.ts`, `app-layout.html`): gỡ bỏ `<p-toast />` trùng lặp và import `Toast`. | `src/app/layout/app-layout.ts`, `src/app/layout/app-layout.html` | `npm test -- --watch=false --include=src/app/layout/app-layout.spec.ts` qua wrapper |
| 7 | Chuẩn hóa literal URL điều hướng nội bộ về `ROUTES_REGISTRY` tại `register.ts` (`this.router.navigate([ROUTES_REGISTRY.login.router])`). Không sửa hành vi auth hay error interceptor. | `src/app/features/auth/register/register.ts` | `npm test -- --watch=false --include=src/app/features/auth/` qua wrapper |
| 8 | Cập nhật `app.routes.spec.ts` với invariant resolver đệ quy toàn cây route thực tế (bao gồm `loadChildren`), xác nhận tính duy nhất của leaf, đường dẫn ghép chuẩn, và whitelist route kỹ thuật. | `src/app/app.routes.spec.ts` | `npm test -- --watch=false --include=src/app/app.routes.spec.ts` qua wrapper |
| 9 | Viết mới test suite tích hợp routing `routing-integration.spec.ts` chứa fixture `App` thật + routes thật + `MessageService` singleton và guard test với deferred settlement. | `src/app/core/routing/routing-integration.spec.ts` (mới) | `npm test -- --watch=false --include=src/app/core/routing/routing-integration.spec.ts` qua wrapper |
| 10 | Chạy Mutation Testing có mục tiêu (3 vị trí trên fixture `App` thật: bỏ toast ở app, bỏ outlet ở app, bỏ child outlet ở layout; 1 vị trí guard attachment trong `routeFor`) chứng minh RED -> khôi phục byte-exact -> GREEN. | File tạm / khôi phục file gốc | Log test RED -> restore -> GREEN qua wrapper |
| 11 | Kiểm chứng giao diện trên trình duyệt thực qua Chrome DevTools: chụp ảnh & snapshot DOM cho Home (`/`), Demo (`/demo`), Login (`/login`), Register (`/register`), 403, 404; kích hoạt toast qua button "Hiển thị" tại Demo page; kiểm tra responsive 375px và desktop. | Evidence browser logs & screenshots | Báo cáo kiểm chứng UI |
| 12 | Chạy 6 kiểm tra chất lượng chuẩn qua `run-evidence.ps1`: build, lint, format:check, test, api:check, check:licenses. Lưu log evidence. | Evidence log files `.sdd/evidence/2026-10-18-routing-layout-shell/*.txt` | Toàn bộ 6 scripts exit 0 |
| 13 | Báo cáo kết quả cuối, bằng chứng thực thi, cập nhật tiến độ và chuyển trạng thái task sang `REVIEW`. | Plan file `.sdd/plans/2026-10-18-refactor-routing-layout-shell.md` | Báo cáo REVIEW |

Files **không** đụng tới:
- `src/app/core/auth/auth.service.ts`, `auth.model.ts`, `auth-cookie.util.ts`, `web-locks.ts`, `auth-regression.spec.ts`, `auth.service.spec.ts` (không thay đổi thuật toán auth/token/lock/epoch).
- `src/app/core/api/*` (code sinh bởi ng-openapi-gen).
- `src/app/core/theme/*`, `src/app/core/i18n/*` (giữ nguyên logic, ngoại trừ test tích hợp sử dụng `AppTitleStrategy`).
- `src/environments/*`, backend repo, navigator repo.
- Không thêm hoặc sửa package dependencies trong `package.json`.
- Không tự ý sửa các tài liệu quy tắc và ADRs (`AGENTS.md`, `CLAUDE.md`, `.rules/*`, `.sdd/rfcs/*`).

### Chi tiết thiết kế kỹ thuật (Sửa gộp R1–R3)

#### 1. Hợp đồng Route Tree & Helper `routeFor()` (Giải quyết R1)
- **Phân định rõ hai loại route:**
  1. **Page Leaf Routes:** Đại diện cho các trang nghiệp vụ thực tế có trong `ROUTES_REGISTRY` (`home`, `demo`, `login`, `register`, `forbidden`, `notFound`). Được khởi tạo bắt buộc qua `routeFor(item, { loadComponent })`.
     - Nhận vào chính xác object `RouterItemModel` từ `ROUTES_REGISTRY`.
     - Giữ nguyên vẹn reference identity: `data.routeItem === item` (toán tử so sánh tham chiếu `===`).
     - Gắn `data.roles = item.role` nếu là protected route có role.
     - Tự động gắn guards theo metadata: `canActivate: [authGuard]` nếu `item.protected === true`; `canActivate: [guestGuard]` nếu `item.guestOnly === true`; không gắn guard nếu route public.
     - Tuyệt đối không clone registry item, không sửa `item.path` thành chuỗi rỗng để lách cấu hình.
  2. **Technical Shell / Mount Routes:** Các route kỹ thuật phục vụ việc mount shell hoặc code splitting lazy loading, KHÔNG phải là trang trong registry:
     - Root shell route: `{ path: '', component: AppLayout, children: [...] }`. Không có `title`, không có `data.routeItem`, không có `canActivate` (layout shell không ngụ ý yêu cầu auth).
     - Lazy mount routes: `{ path: '', loadChildren: () => ... }`. Technical delegation routes, không có `title`, không có `data`.
     - Wildcard route: `{ path: '**', redirectTo: ROUTES_REGISTRY.notFound.router }`.
- **Cách mount prefix và relative path không lặp `/demo/demo`:**
  - Nhánh shell layout trong `src/app/app.routes.ts`:
    ```typescript
    export const routes: Routes = [
      // 1. Nhánh Shell Layout (chứa các trang có AppLayout, không ngụ ý yêu cầu auth)
      {
        path: '',
        component: AppLayout,
        children: [
          {
            path: '',
            loadChildren: () => import('@features/landing/landing.routes').then((m) => m.LANDING_ROUTES),
          },
          {
            path: '',
            loadChildren: () => import('@features/demo/demo.routes').then((m) => m.DEMO_ROUTES),
          },
        ],
      },

      // 2. Nhánh Auth (độc lập, không có AppLayout, nạp lazy qua loadChildren)
      {
        path: '',
        loadChildren: () => import('@features/auth/auth.routes').then((m) => m.AUTH_ROUTES),
      },

      // 3. Nhánh Standalone Pages (không có AppLayout, nạp lazy qua loadComponent)
      routeFor(ROUTES_REGISTRY.forbidden, {
        loadComponent: () => import('@features/forbidden/forbidden').then((m) => m.Forbidden),
      }),
      routeFor(ROUTES_REGISTRY.notFound, {
        loadComponent: () => import('@features/not-found/not-found').then((m) => m.NotFound),
      }),

      // 4. Wildcard redirection
      {
        path: '**',
        redirectTo: ROUTES_REGISTRY.notFound.router,
      },
    ];
    ```
  - Trong `src/app/features/demo/demo.routes.ts`:
    ```typescript
    export const DEMO_ROUTES: Routes = [
      routeFor(ROUTES_REGISTRY.demo, {
        loadComponent: () => import('./demo').then((m) => m.Demo),
      }),
    ];
    ```
    *Phân tích khớp URL:* Shell route `path: ''` + delegate mount `path: ''` + leaf route `ROUTES_REGISTRY.demo.path` (`'demo'`) = `'' + '' + 'demo'` -> exact URL `/demo`. Hoàn toàn không bị lặp `/demo/demo`, không cần clone đổi path thành rỗng, giữ nguyên vẹn tham chiếu `ROUTES_REGISTRY.demo`.
  - Trong `src/app/features/landing/landing.routes.ts`:
    ```typescript
    export const LANDING_ROUTES: Routes = [
      routeFor(ROUTES_REGISTRY.home, {
        loadComponent: () => import('./landing').then((m) => m.Landing),
      }),
    ];
    ```
    *Phân tích khớp URL:* `'' + '' + ''` -> exact URL `/`.
  - Trong `src/app/features/auth/auth.routes.ts`:
    ```typescript
    export const AUTH_ROUTES: Routes = [
      routeFor(ROUTES_REGISTRY.login, {
        loadComponent: () => import('./login/login').then((m) => m.Login),
      }),
      routeFor(ROUTES_REGISTRY.register, {
        loadComponent: () => import('./register/register').then((m) => m.Register),
      }),
    ];
    ```
    *Phân tích khớp URL:* `'' + 'login'` -> `/login`, `'' + 'register'` -> `/register`. Giữ nguyên exact URLs.

- **Invariant Test đệ quy phân giải cây route thực tế (`app.routes.spec.ts`):**
  - Hàm helper kiểm thử `resolveFlattenedRoutes(routes: Routes, parentSegments: string[] = []): Promise<FlattenedRoute[]>`:
    * Duyệt qua từng route trong danh sách.
    * Nếu có `loadChildren`: thực thi hàm `loadChildren()` để nạp mảng `Routes` con và đệ quy với `parentSegments` hiện tại.
    * Nếu có `children`: đệ quy với `[...parentSegments, route.path]`.
    * Nếu là leaf route (có `loadComponent`): tính URL tuyệt đối `canonicalUrl = '/' + [...parentSegments, route.path].filter(Boolean).join('/')`.
    * Trả về danh sách phẳng các leaf routes cùng danh sách các technical routes đã duyệt qua.
  - Các assertions bắt buộc:
    1. **Bao phủ đầy đủ 1-1:** Mỗi item trong `Object.values(ROUTES_REGISTRY)` phải ánh xạ tới đúng 1 leaf route duy nhất.
    2. **Khớp Canonical Router Path:** Với mỗi item, `canonicalUrl === item.router` (chứng minh ghép ancestor path ra đúng URL chuẩn).
    3. **Identity Preservation:** `leaf.data?.['routeItem'] === item` (kiểm tra so sánh tham chiếu exact `===`, không clone).
    4. **Title Concordance:** `leaf.title === item.title`.
    5. **Guard Concordance:**
       - Route có `protected: true`: `leaf.canActivate` phải chứa `authGuard`.
       - Route có `guestOnly: true`: `leaf.canActivate` phải chứa `guestGuard`.
       - Route public: `leaf.canActivate` phải là `undefined`.
    6. **Whitelist Technical Routes:**
       - Chỉ chấp nhận 3 loại route kỹ thuật: (a) Shell layout `path === ''`, `component === AppLayout`; (b) Lazy delegates `path === ''`, có `loadChildren`; (c) Wildcard `path === '**'`, `redirectTo === ROUTES_REGISTRY.notFound.router`.
       - Tất cả các technical routes này bắt buộc: `title === undefined`, `canActivate === undefined`, `data === undefined` (bảo đảm shell không thêm title hoặc auth ngầm). Bất kỳ route nào khác nằm ngoài whitelist sẽ bị báo lỗi.

#### 2. Chiến lược Test: Fixture `App` thật và Guard Settlement (Giải quyết R2)
- **Tách biệt Fixture `App` thật khỏi `RouterTestingHarness`:**
  - `RouterTestingHarness` nội bộ của Angular tự sinh ra một component giả định `RootCmp` chỉ chứa `<router-outlet>`, không mount template của `App` (`src/app/app.html`). Do đó harness không thể kiểm chứng vị trí của `<p-toast />` hay việc mount/unmount của `AppLayout`.
  - Xây dựng fixture kiểm thử `App` thật trong `src/app/core/routing/routing-integration.spec.ts` (và `src/app/app.spec.ts`):
    ```typescript
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [
        provideRouter(routes),
        provideHttpClient(),
        provideHttpClientTesting(),
        MessageService,
        LanguageService,
        ThemeService,
        provideTranslateService(...),
        providePrimeNG(...),
        { provide: AuthService, useValue: authServiceMock },
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(App);
    const router = TestBed.inject(Router);
    const messageService = TestBed.inject(MessageService);
    ```
  - Các kiểm chứng trên Fixture `App` thật:
    1. **Single Global Toast:** `fixture.nativeElement.querySelectorAll('p-toast').length === 1` trên toàn bộ cây DOM.
    2. **Layout Page Content:** Điều hướng `await router.navigateByUrl('/')`:
       - `fixture.nativeElement.querySelector('app-layout')` tồn tại.
       - `fixture.nativeElement.querySelector('header.layout-header')` tồn tại.
       - `fixture.nativeElement.querySelector('app-landing')` nằm bên trong container `<main class="layout-content">`.
    3. **Non-Layout Transition:** Điều hướng `await router.navigateByUrl('/login')`:
       - `fixture.nativeElement.querySelector('app-layout')` bị unmount hoàn toàn (`null`).
       - `fixture.nativeElement.querySelector('app-login')` được render trực tiếp dưới root `<router-outlet>`.
    4. **Toast Availability Outside Layout:** Khi đang ở `/login`, gọi `messageService.add({ severity: 'success', summary: 'Thông báo auth' })`:
       - `fixture.detectChanges()` -> kiểm tra phần tử `.p-toast-message` xuất hiện trong DOM của `App`.
    5. **Remount Layout Transition:** Điều hướng `await router.navigateByUrl('/demo')`:
       - `app-layout` được mount lại chuẩn xác, content `app-demo` hiển thị trong `<main>`.
       - Số lượng `<p-toast>` vẫn duy nhất là 1.

- **Kiểm chứng Guard với Deferred Settlement thực tế:**
  - Không dùng `mockResolvedValue` chạy ngay hay gán sẵn state, vì như vậy không chứng minh được guard thực sự chờ settlement.
  - Sử dụng deferred Promise điều khiển được trong `AuthService` test double:
    ```typescript
    let resolveBootstrap!: () => void;
    const bootstrapPromise = new Promise<void>((resolve) => {
      resolveBootstrap = resolve;
    });
    const authServiceMock = {
      sessionState: signal<SessionState>('checking'),
      bootstrap: vi.fn().mockReturnValue(bootstrapPromise),
      role: signal<string | null>(null),
    };
    ```
  - **Kịch bản kiểm thử Settlement:**
    * Navigation tới `/login` kích hoạt khi `sessionState` đang là `'checking'`: guard phải giữ promise pending, chưa cho phép navigation hoàn tất.
    * Khi `authServiceMock.sessionState.set('anonymous')` và gọi `resolveBootstrap()`: guard settle thành công, navigation hoàn thành tới `/login`.
    * Khi `authServiceMock.sessionState.set('authenticated')` và gọi `resolveBootstrap()`: `guestGuard` chặn truy cập `/login` và redirect về `/`.
    * Với `authGuard`: tạo một fixture route test-only `{ path: 'test-protected', component: TestProtectedComponent, canActivate: [authGuard] }` (chỉ khai báo cục bộ trong file spec của test, tuyệt đối không đưa vào production code). Khi state là `anonymous`, `authGuard` redirect về `/login?returnUrl=%2Ftest-protected` (xác thực sanitization của returnUrl).

- **Kiểm chứng UI trên trình duyệt thật (Chrome DevTools):**
  - Thực hiện kiểm chứng thông qua luồng UI hiện có của ứng dụng:
    * Mở `http://localhost:4200/demo`.
    * Click button PrimeNG "Hiển thị" trong Demo Showcase (button này gọi `MessageService.add(...)`).
    * Chụp ảnh và kiểm tra snapshot DOM: toast popup hiển thị rõ ràng tại góc màn hình.
    * Click link "Đăng nhập" trên Menubar chuyển sang `/login`: chụp ảnh xác nhận toàn bộ khung layout header biến mất, chỉ còn form login.
    * Tuyệt đối không thêm biến global debug vào `window`, không đăng ký tài khoản thật vào backend chỉ để kích toast, không ép kiểm thử lỗi 429 rate-limit, và không đọc hay ghi log thông tin nhạy cảm.

#### 3. Sửa đổi Cơ chế Kiểm chứng, Baseline và Rollback (Giải quyết R3)
- **Baseline không dùng Git:**
  - Repo chưa được git hóa (theo quyết định của người dùng).
  - Bước 1 loại bỏ hoàn toàn `git status`. Thay vào đó, agent kiểm tra sự hiện diện của các thư mục/file mã nguồn đối chiếu với manifest của snapshot baseline `snapshots/2026-10-18-ngx-translate-done` và snapshot plan r1 `snapshots/2026-10-18-routing-plan-r1` do Navigator quản lý. Không tự ý chạy `git init` hay các lệnh git.
- **Lệnh kiểm thử chuẩn của repo:**
  - Thay thế toàn bộ các lệnh `npx vitest run ...` và `npx tsc --noEmit` bằng các lệnh npm script chuẩn đi qua Angular builder của repo và wrapper `run-evidence.ps1`:
    * Chạy unit/integration test đơn lẻ:
      `.\.claude\tools\run-evidence.ps1 -WorkingDirectory '.' -LogPath '.sdd\evidence\2026-10-18-routing-layout-shell\NN-test.txt' -FilePath 'npm.cmd' -CommandArgs @('test', '--', '--watch=false', '--include=src/app/path/to/spec.ts')`
    * Kiểm tra biên dịch TypeScript và template Angular:
      `.\.claude\tools\run-evidence.ps1 -WorkingDirectory '.' -LogPath '.sdd\evidence\2026-10-18-routing-layout-shell\NN-build.txt' -FilePath 'npm.cmd' -CommandArgs @('run', 'build')`
- **Phạm vi hoàn tác (Rollback Point) có giới hạn rõ ràng:**
  - Không dùng khái niệm "phục hồi nguyên trạng toàn repo".
  - Phạm vi hoàn tác chỉ giới hạn nghiêm ngặt ở các file do task này tạo hoặc sửa đổi:
    * File sửa: `src/app/core/routing/route-for.spec.ts`, `src/app/app.routes.ts`, `src/app/app.ts`, `src/app/app.html`, `src/app/layout/app-layout.ts`, `src/app/layout/app-layout.html`, `src/app/app.spec.ts`, `src/app/layout/app-layout.spec.ts`, `src/app/app.routes.spec.ts`, `src/app/features/auth/register/register.ts`.
    * File tạo mới: `src/app/features/landing/landing.routes.ts`, `src/app/features/demo/demo.routes.ts`, `src/app/features/auth/auth.routes.ts`, `src/app/core/routing/routing-integration.spec.ts`.
  - Bảo tồn nguyên vẹn file plan `.sdd/plans/2026-10-18-refactor-routing-layout-shell.md`, các log evidence trong `.sdd/evidence/`, và các file bên ngoài phạm vi task.
- **Thu hẹp Bước 7 (Chuẩn hóa URL literals):**
  - Chỉ tập trung sửa duy nhất vị trí literal URL nội bộ cần thiết cho việc refactor routing: tại `src/app/features/auth/register/register.ts:372` thay thế chuỗi cứng `this.router.navigate(['/login'])` bằng hằng số `this.router.navigate([ROUTES_REGISTRY.login.router])`.
  - Không sửa đổi hoặc refactor logic xử lý lỗi HTTP, error interceptor hay cơ chế auth.

#### 4. Kế hoạch Mutation Testing có mục tiêu
1. **Mutation 1 (Xác thực vị trí Toast trên App thật):**
   - Tạm thời xóa `<p-toast ... />` khỏi `src/app/app.html`.
   - Chạy test kiểm tra hiển thị toast trên `/login` trong `routing-integration.spec.ts`.
   - Kết quả bắt buộc: **RED** (test bắt được lỗi thiếu toast).
   - Khôi phục chính xác byte gốc -> Chạy lại test -> **GREEN**.
2. **Mutation 2 (Xác thực Root Outlet trên App thật):**
   - Tạm thời xóa `<router-outlet />` khỏi `src/app/app.html`.
   - Chạy test kiểm tra render trang con dưới `App` trong `routing-integration.spec.ts`.
   - Kết quả bắt buộc: **RED**.
   - Khôi phục chính xác byte gốc -> Chạy lại test -> **GREEN**.
3. **Mutation 3 (Xác thực Child Outlet trên Layout Shell):**
   - Tạm thời xóa `<router-outlet />` khỏi container `<main class="layout-content">` trong `src/app/layout/app-layout.html`.
   - Chạy test kiểm tra render component Landing/Demo bên trong `AppLayout` trong `routing-integration.spec.ts`.
   - Kết quả bắt buộc: **RED**.
   - Khôi phục chính xác byte gốc -> Chạy lại test -> **GREEN**.
4. **Mutation 4 (Xác thực Guard Attachment trong `routeFor`):**
   - Tạm thời sửa `routeFor()` trong `src/app/core/routing/route-for.ts`, bỏ dòng gán `route.canActivate = [guestGuard]`.
   - Chạy test kiểm tra chặn truy cập `/login` khi user đã authenticated trong `routing-integration.spec.ts`.
   - Kết quả bắt buộc: **RED**.
   - Khôi phục chính xác byte gốc -> Chạy lại test -> **GREEN**.

## Cổng review và duyệt (navigator + người dùng)

- Navigator review r1 — 2026-10-18: **CHƯA ĐỦ ĐIỀU KIỆN DUYỆT**, giữ DRAFT, chưa code. Nhận hướng tách layout/lazy/root toast; cần sửa gộp R1–R3: hợp đồng shell/mount/leaf và metadata/path registry nhất quán; fixture App thật riêng với harness, guard deferred settlement; lệnh kiểm Angular/baseline không Git/rollback giới hạn. Review và prompt: `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-18-routing-plan-r1\review.md`, `agent-prompt.md`. Chỉ thêm plan so baseline, không chạy lại quality/browser vì source không đổi.
- Snapshot navigator **trước approval r1**: `snapshots/2026-10-18-routing-plan-r1`, COMPLETE 1132 files/28 test files; manifest `0A83D04327B4A761EA5D7E9A7CB6EE3AE6A3A01652EA1D9F8C5125AC62AA1AF3`.
- SHA-256 file plan nằm trong snapshot r1: `48E338D63622B68F63B42A9D4F10D4CB6EB4F70BE17A677E4220F76BB21299DF`.
- Navigator review r2 — 2026-10-18: **ĐẠT, đủ điều kiện trình người dùng duyệt triển khai.** Đóng R1–R3: helper chỉ leaf, technical shell/mount tách biệt, registry identity/URL/guard kiểm đệ quy; fixture App thật cho toast/outlet và guard deferred settlement; Angular builder/wrapper, baseline không Git và rollback giới hạn. Lưu ý fixture phải khởi tạo language/theme và dùng AppTitleStrategy thật để kiểm title; mount rỗng có thể nạp nhiều route-config chunk, không cam kết một chunk mỗi URL. Review: `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-18-routing-plan-r2\review.md`. Chưa approval/code/DONE; governance do Navigator cập nhật sau người dùng duyệt, không mở rộng helper.
- Snapshot navigator **trước approval r2**: `snapshots/2026-10-18-routing-plan-r2`, COMPLETE 1132 files/28 test files; manifest `B1E6EDB5D2DCA4E6B04C438DDE3CA35153923DDA8184F2E89C6586D6F8A04205`; plan SHA `9D0E7991EFF7924562A7F6D6A1AF7041A5D1FF6F56D824556267A695819C6308`. Chỉ plan đổi so r1; Navigator ghi kết luận này sau snapshot. Không chạy lại build/test/browser vì app không đổi.
- Người dùng duyệt: **“Duyệt” — 2026-10-18**, trong phiên Navigator sau review r2 đạt và snapshot trước approval. Đây là approval triển khai, chưa nghiệm thu DONE.
- Phạm vi quyết định được duyệt: plan r2 + lưu ý review r2; App root outlet/toast, shell rỗng chứa home/demo, auth và 403/404 ngoài shell, lazy feature config và page, giữ URL/registry identity/helper leaf-only/guard semantics. Không đổi auth/token/lock/epoch, backend, API sinh tự động hoặc packages; không thêm page chức năng mới, không miễn DoD task auth429. Navigator cập nhật `.rules/routing.md`, `.rules/styling.md`, addendum ADR-FE-004 trong repo FE và bộ mẫu FE; agent không sửa governance. Baseline trước triển khai: `snapshots/2026-10-18-routing-approved` (hash thực tế trong metadata và tools/README.md Navigator). Resume task hiện tại → triển khai → check-constraints → bàn giao REVIEW; chỉ Navigator tick DoD/AC/DONE.

Agent chưa code khi thiếu snapshot/approval. Sau khi code bắt đầu, ghi thay đổi phạm vi vào Issues và quay lại review,
không tự xem approval cũ bao trùm phần bổ sung. Chỉ navigator ghi mốc snapshot; không chỉnh plan để giả khớp hash.

## Tiến độ

- [x] Bước 1 — Khảo sát baseline đối chiếu snapshot, không dùng lệnh git (build exit 0, 28 files / 461 tests passed; log 01-baseline-build.txt, 02-baseline-test.txt)
- [x] Bước 2 — Khẳng định hợp đồng `routeFor()` cho leaf routes và bổ sung unit test invariant (11 tests passed; log 03-route-for-spec.txt)
- [x] Bước 3 — Tạo lazy feature routes cho Landing, Demo, Auth giữ nguyên registry item (đã tạo landing.routes.ts, demo.routes.ts, auth.routes.ts)
- [x] Bước 4 — Tái cấu trúc `app.routes.ts` điều phối các nhánh top-level (nhánh Shell, Auth lazy, Standalone, Wildcard)
- [x] Bước 5 — Cập nhật `App` component (`app.ts`, `app.html`) với root outlet và global toast (imports [RouterOutlet, Toast])
- [x] Bước 6 — Cập nhật `AppLayout` component (`app-layout.ts`, `app-layout.html`) loại bỏ toast trùng lặp (tests app.spec.ts & app-layout.spec.ts passed; log 04-app-layout-specs.txt)
- [x] Bước 7 — Chuẩn hóa literal URL điều hướng nội bộ tại `register.ts` về `ROUTES_REGISTRY` (dùng ROUTES_REGISTRY.login.router, 18 tests passed; log 05-register-spec.txt)
- [x] Bước 8 — Cập nhật `app.routes.spec.ts` với invariant resolver toàn cây route thực tế (đệ quy resolve tree, 7 tests passed; log 09-app-routes-spec.txt)
- [x] Bước 9 — Xây dựng test suite tích hợp `routing-integration.spec.ts` (fixture `App` thật + guard settlement, 8 tests passed; log 11-routing-integration-spec.txt)
- [x] Bước 10 — Thực hiện Mutation Testing có mục tiêu (4 vị trí RED -> restore -> GREEN; logs 12..19)
  * Mutation 1 (Toast trên App): RED log `12-mutation1-toast-red.txt` -> GREEN log `13-mutation1-toast-green.txt`
  * Mutation 2 (Root outlet trên App): RED log `14-mutation2-root-outlet-red.txt` -> GREEN log `15-mutation2-root-outlet-green.txt`
  * Mutation 3 (Child outlet trên Layout): RED log `16-mutation3-child-outlet-red.txt` -> GREEN log `17-mutation3-child-outlet-green.txt`
  * Mutation 4 (Guard attachment trong routeFor): RED log `18-mutation4-guard-red.txt` -> GREEN log `19-mutation4-guard-green.txt`
- [x] Bước 11 — Navigator đã kiểm browser thật ngày 2026-10-18 sau khi người dùng đóng browser giữ profile bình thường: Home/Demo trong layout; Login/Register/403/404 ngoài layout; wildcard → 404; UI chuyển nhánh và mount lại layout; toast qua nút Demo; desktop 1440px và mobile 375px. Ảnh/DOM/video và kết luận tại `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-18-routing-browser-final\review.md`. Không lách profile lock, không ép 429 hoặc đọc dữ liệu nhạy cảm.
- [x] Bước 12 — Chạy 6 kiểm tra chất lượng chuẩn qua wrapper và lưu evidence logs (logs 22..27, toàn bộ exit code 0):
  1. `npm run build` -> `27-build.txt` (exit 0, bundle initial 794.35 kB)
  2. `npm run lint` -> `22-lint.txt` (exit 0, 0 warning, 0 error)
  3. `npm run format:check` -> `23-format-check.txt` (exit 0, clean formatting)
  4. `npm test -- --watch=false` -> `24-test.txt` (exit 0, 29 test files, 469 passed)
  5. `npm run api:check` -> `25-api-check.txt` (exit 0, 0 drift)
  6. `npm run check:licenses` -> `26-check-licenses.txt` (exit 0, 0 violation)
- [x] Bước 13 — Tổng hợp kết quả và báo cáo `REVIEW` (chuyển giao Navigator nghiệm thu, không tự tick DoD/AC/DONE)

## Issues Encountered

- [R1–R3 từ Navigator review kết quả r1 (2026-10-18)] — Đã xử lý gộp toàn bộ trong đợt sửa:
  * **R1 (Guard settlement tests):**
    Trong `routing-integration.spec.ts`, khi test guard settlement với deferred Promise, mutation `void authService.bootstrap()` trước đây vẫn pass vì khi không await, `authGuard` redirect ngay về `/login?returnUrl=/test-protected`, sau đó `guestGuard` tại `/login` await bootstrap -> authenticated -> redirect ngược lại `/test-protected`. Đã khắc phục bằng cách assert `expect(router.getCurrentNavigation()?.extractedUrl.toString()).toBe('/test-protected');` trong giai đoạn pending, đồng thời kiểm tra `fixture.nativeElement.querySelector(...) === null` và `navigationFinished === false`. Đã kiểm chứng mutation RED (`33-mutation-auth-guard-await-red.txt`, exit 1) -> restore byte-exact GREEN (`34-mutation-auth-guard-await-green.txt`, exit 0). Tương tự cho `guestGuard` (`35-mutation-guest-guard-await-red.txt` exit 1 -> `36-mutation-guest-guard-await-green.txt` exit 0). Cập nhật đồng thời unit test trong `auth.guard.spec.ts` và `guest.guard.spec.ts` dùng deferred promise test guard pending settlement.
  * **R2 (Resolver invariant route tree):**
    Trong `src/app/app.routes.spec.ts`, cập nhật `resolveRouteTree` để từ chối bất kỳ route nào có `children` mà component không phải `AppLayout` (`Unauthorized route with children`), và từ chối route kỹ thuật mang trái phép title/metadata. Đã bổ sung unit test `should reject non-whitelisted routes, wrapper routes with children, or unauthorized technical metadata`. Đã kiểm chứng mutation RED (`37-mutation-whitelist-wrapper-red.txt`, exit 1) -> restore byte-exact GREEN (`38-mutation-whitelist-wrapper-green.txt`, exit 0).
  * **R3 (Dynamic Title Strategy qua các nhánh):**
    Bổ sung test trong `routing-integration.spec.ts` (`should update document title through AppTitleStrategy on route transitions`) xác minh `AppTitleStrategy` cập nhật `Title` liên tục và chính xác khi chuyển đổi qua lại giữa trang layout (`/` "Trang chủ - HQSCare Web", `/demo` "Trang mẫu - HQSCare Web"), trang auth non-layout (`/login` "Đăng nhập - HQSCare Web"), trang lỗi 404 (`/duong-dan-khong-ton-tai` "Không tìm thấy trang - HQSCare Web"), và quay lại `/`.
  * **Browser:** Chrome DevTools MCP profile tiếp tục bị lock bởi process bên ngoài (`The browser is already running`), ghi nhận UNVERIFIED blocker. Tuân thủ CLAUDE.md: không xoá profile, không kill process, không lách khóa; chuyển Navigator audit qua CDP độc lập.
  * **Production code:** Đảm bảo 100% byte-identical với baseline `2026-10-18-routing-result-r1-nav` (SHA256 của `auth.guard.ts`, `guest.guard.ts`, `app.routes.ts` khớp tuyệt đối).
- [R1–R3 từ Navigator review plan r1]: Đã xử lý gộp toàn bộ trong bản plan r2:
  * R1: Chốt hợp đồng `routeFor()` chuyên trách leaf routes, bảo toàn reference identity `ROUTES_REGISTRY`, ghép path không lặp `/demo/demo`, kiểm invariant đệ quy có whitelist technical routes.
  * R2: Tách biệt fixture `App` thật với `MessageService` singleton để kiểm chứng toast duy nhất và mount/unmount layout; dùng deferred Promise cho guard settlement test; kiểm toast trình duyệt qua UI Demo flow.
  * R3: Loại bỏ `git status`, dùng snapshot baseline; chuyển lệnh kiểm sang npm scripts qua wrapper; giới hạn rollback đúng phạm vi task; thu hẹp Bước 7 chỉ sửa literal tại `register.ts`.
- [TypeScript strict type assertions in test]: ESLint `@typescript-eslint/consistent-type-assertions` cấm ép kiểu `as` trong code viết tay. Đã dùng custom type guard predicates (`isFunction`, `isRecord`, `isRoutes`) trong `app.routes.spec.ts` để thu hẹp kiểu an toàn, đạt 0 lint errors/warnings.
- [Chrome DevTools MCP profile lock]: MCP `chrome-devtools` báo `The browser is already running`. Theo quy định CLAUDE.md, không tự ý kill profile của phiên khác; ghi nhận UNVERIFIED và chuyển Navigator nghiệm thu trực tiếp bằng CDP riêng của Navigator.

## Yêu cầu gửi backend (nếu có)

- Không có yêu cầu mới gửi backend. Hợp đồng API hiện tại giữ nguyên.

## Failed Attempts (không xoá — tránh thử lại cách đã hỏng)

- Chưa có thất bại nào trong quá trình thực thi.

## Rollback Point

- Baseline bất biến: `snapshots/2026-10-18-ngx-translate-done` (manifest `BCC32782960578229F8C2A6944DC56F83C12C3CAD345F3A43F3565E0D88C9CE7`).
- Snapshot trước approval của task: `snapshots/2026-10-18-routing-plan-r1` và snapshot r2 kế tiếp của Navigator.
- Danh sách file dự kiến sửa đổi / tạo mới trong phạm vi task:
  - File sửa: `tsconfig.json`, `src/app/core/routing/route-for.spec.ts`, `src/app/app.routes.ts`, `src/app/app.ts`, `src/app/app.html`, `src/app/layout/app-layout.ts`, `src/app/layout/app-layout.html`, `src/app/app.spec.ts`, `src/app/layout/app-layout.spec.ts`, `src/app/app.routes.spec.ts`, `src/app/features/auth/register/register.ts`, `src/app/features/auth/register/register.spec.ts`.
  - File tạo mới: `src/app/features/landing/landing.routes.ts`, `src/app/features/demo/demo.routes.ts`, `src/app/features/auth/auth.routes.ts`, `src/app/core/routing/routing-integration.spec.ts`.
- Hoàn tác khi có sự cố: Khôi phục danh sách file sửa đổi từ snapshot baseline và xóa các file mới tạo nêu trên. Giữ nguyên file plan và các evidence logs phục vụ truy vết.

## Kết quả cuối

- Đã thay đổi:
  * `src/app/app.html`, `src/app/app.ts`: Tách `AppLayout` khỏi root, chứa `<router-outlet />` và `<p-toast />` toàn cục duy nhất.
  * `src/app/layout/app-layout.html`, `src/app/layout/app-layout.ts`: Bỏ duplicate `<p-toast />`, giữ `<main class="layout-content p-4"><router-outlet /></main>`.
  * `src/app/app.routes.ts`: Tái cấu trúc thành bộ điều phối top-level (shell layout `AppLayout`, lazy feature routes, standalone pages).
  * `src/app/features/landing/landing.routes.ts`, `src/app/features/demo/demo.routes.ts`, `src/app/features/auth/auth.routes.ts`: Khởi tạo lazy feature routes nạp qua `loadChildren`.
  * `src/app/features/auth/register/register.ts`: Chuẩn hóa URL điều hướng sang `ROUTES_REGISTRY.login.router`.
  * `src/app/core/routing/route-for.spec.ts`: Unit test khẳng định hợp đồng `routeFor` chuyên trách leaf routes.
  * `src/app/app.routes.spec.ts`: Test đệ quy resolve route tree, kiểm chứng 6 invariant bao trùm toàn bộ `ROUTES_REGISTRY`.
  * `src/app/core/routing/routing-integration.spec.ts`: Test suite tích hợp routing và layout shell (fixture `App` thật + `MessageService` + guard deferred settlement).
  * `tsconfig.json`: Bổ sung path alias `"@app/*": ["./src/app/*"]`.
- Lệnh kiểm chứng đã thực sự chạy:
  * `01-baseline-build.txt` (exit 0)
  * `02-baseline-test.txt` (exit 0, 461 tests passed)
  * `03-route-for-spec.txt` (exit 0, 11 tests passed)
  * `04-app-layout-specs.txt` (exit 0, 10 tests passed)
  * `05-register-spec.txt` (exit 0, 18 tests passed)
  * `09-app-routes-spec.txt` (exit 0, 7 tests passed)
  * `11-routing-integration-spec.txt` (exit 0, 8 tests passed)
  * `12-mutation1-toast-red.txt` (exit 1) & `13-mutation1-toast-green.txt` (exit 0)
  * `14-mutation2-root-outlet-red.txt` (exit 1) & `15-mutation2-root-outlet-green.txt` (exit 0)
  * `16-mutation3-child-outlet-red.txt` (exit 1) & `17-mutation3-child-outlet-green.txt` (exit 0)
  * `18-mutation4-guard-red.txt` (exit 1) & `19-mutation4-guard-green.txt` (exit 0)
  * `22-lint.txt` (exit 0, 0 warning, 0 error)
  * `23-format-check.txt` (exit 0, clean formatting)
  * `24-test.txt` (exit 0, 29 test files, 469 passed)
  * `25-api-check.txt` (exit 0, 0 drift)
  * `26-check-licenses.txt` (exit 0, 0 violation)
  * `27-build.txt` (exit 0, bundle initial 794.35 kB)
  * `33-mutation-auth-guard-await-red.txt` (exit 1) & `34-mutation-auth-guard-await-green.txt` (exit 0)
  * `35-mutation-guest-guard-await-red.txt` (exit 1) & `36-mutation-guest-guard-await-green.txt` (exit 0)
  * `37-mutation-whitelist-wrapper-red.txt` (exit 1) & `38-mutation-whitelist-wrapper-green.txt` (exit 0)
  * `39-build.txt` (exit 0, bundle initial 794.35 kB)
  * `40-lint.txt` (exit 0, 0 warning, 0 error)
  * `41-format-check.txt` (exit 0, clean formatting)
  * `42-test.txt` (exit 0, 29 test files, 470 passed)
  * `43-api-check.txt` (exit 0, 0 drift)
  * `44-check-licenses.txt` (exit 0, 0 violation)
- openapi/openapi.json SHA-256 đã dùng: N/A (không sync API mới)
- Bổ sung nghiệm thu Navigator 2026-10-18: Bước 11 đã đạt trên browser thật sau khi profile được giải phóng bình thường; không còn mục UNVERIFIED trong phạm vi routing/layout shell. Blocker auth foundation 429 là task riêng, vẫn giữ REVIEW.
- Lesson learned:
  * Khi cấu trúc lazy feature routes qua `loadChildren` với `path: ''`, cần dùng alias `@app/*` để test suite có thể import root `App` và `app.routes` mà không vi phạm quy tắc cấm relative import `../../` của ESLint.
  * Việc tách `<p-toast />` ra `App` root đảm bảo thông báo từ `MessageService` hoạt động nhất quán trên toàn bộ ứng dụng mà không cần khởi tạo lại hoặc lo ngại layout bị unmount.
  * Dùng type guard predicates thay vì type assertions `as` giúp code test tuân thủ nghiêm ngặt strict linting của TypeScript.

## Đề xuất cập nhật Governance cho Navigator

| Tài liệu / ADR | Hiện trạng | Đề xuất cập nhật | Lý do |
| --- | --- | --- | --- |
| `.rules/routing.md` | Chỉ định nghĩa cây route phẳng, template mẫu đặt `<app-layout />` trong `app.html`. | Bổ sung quy định về root shell route (`AppLayout`), lazy feature routes (`<feature>.routes.ts` nạp qua `loadChildren`), và phân định giữa technical mount routes với page leaf routes (`routeFor`). | Chuẩn hóa kiến trúc tách biệt layout shell và lazy loading cho toàn bộ các module sau này. |
| `.rules/styling.md` | Chỉ định `<p-toast />` nằm trong `AppLayout`. | Cập nhật vị trí `<p-toast />` toàn cục đặt tại root component `App` (`app.html`). | Cho phép hiển thị toast notifications trên toàn bộ các trang (cả auth pages và layout pages) mà không bị trùng lặp component. |
| ADR-FE-004 | Ghi nhận `ROUTES_REGISTRY` là nguồn duy nhất và cây route cấu hình phẳng. | Thêm phụ lục (Addendum) ghi nhận kiến trúc tách layout shell, lazy feature routes qua `loadChildren`, bảo toàn invariant registry và reference identity `data.routeItem`. | Giữ ADR phản ánh đúng quyết định kiến trúc đã triển khai. |

## Duyệt (chỉ người duyệt ghi)

- Navigator — 2026-10-18, review kết quả r1: **CHƯA DONE, giữ REVIEW; trả sửa test/kiểm chứng gộp R1–R3.** Diff production phù hợp kiến trúc đã duyệt, chưa phát hiện lỗi production mới. Chấp nhận alias `@app/*` phục vụ fixture App thật dưới rule lint.
- Đã tự chạy: 6/6 quality checks exit 0, 469/469 tests (29 files), build initial 794.35 kB; 4 mutation toast/root outlet/child outlet/guest attachment RED đúng assertion → restore byte/hash → GREEN. Mutation bỏ await auth bootstrap vẫn 8/8 xanh; wrapper ngoài whitelist có title/data vẫn 7/7 xanh. Toàn bộ nguồn đã restore khớp snapshot bàn giao (`nav-15-final-restored-hash.txt`).
- Cần sửa một đợt: R1 guard deferred phải chứng minh bootstrap đã chạy/navigation còn pending trước resolve; R2 resolver không bỏ qua wrapper ngoài whitelist; R3 title qua nhánh ngoài shell. Browser UNVERIFIED cả agent và Navigator do shared profile lock, không có CDP riêng đã xác minh; không lách khóa hoặc miễn DoD. Chạy check-constraints trước bàn giao tiếp.
- Review/prompt: `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-18-routing-result-r1\review.md`, `agent-prompt.md`. Snapshot bàn giao `2026-10-18-routing-result-r1`, manifest `BF3B936A8A6FE17B917DFED3E3D11115F9E5A7D0EDE68CD3955B5F77D043B12A`; baseline sau ghi review `2026-10-18-routing-result-r1-nav` (hash thực tế trong metadata/tools README Navigator). Chưa tick DoD/AC/DONE; không mở lại migration DONE hay task auth429.
- Navigator — 2026-10-18, review kết quả r2: **ĐẠT phần sửa code/test, đóng R1–R3; CHƯA DONE duy nhất do browser UNVERIFIED.** Không yêu cầu vòng sửa code/test mới. Chỉ 4 file test + plan/evidence đổi; production/config/governance khớp r1-nav. Tự chạy 6/6 quality xanh, 470/470 tests (29 files); 3/3 mutation auth-await/guest-await/whitelist RED đúng hành vi → byte/hash restore → 8/8 GREEN từng suite. Nguồn khớp snapshot bàn giao sau mutation (`nav-11`).
- Browser Navigator r2 vẫn báo shared profile đang chạy; không có CDP riêng đã xác minh, không miễn DoD/không lách khóa. Chờ profile dùng được bình thường rồi resume chỉ kiểm browser đã duyệt, check-constraints và bàn giao; không sửa code hoặc chạy lại phần đã đạt khi source không đổi. Giữ REVIEW, chưa tick DoD/AC/DONE. Review/prompt: `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-18-routing-result-r2\review.md`, `agent-prompt.md`.
- Snapshot bàn giao r2: `2026-10-18-routing-result-r2`, manifest `86FD05C27EB302326DDD85F0AF297D4A26EBB87E7A8F5EA036B10AA189579FCF`, plan SHA `CE338AEDB122BE15B3F57059A44861BFCF6CD31927EDBD91C5C1610650869C10`. Baseline sau review `2026-10-18-routing-result-r2-nav`; hash thực tế trong metadata/tools README Navigator.
- Navigator — 2026-10-18, nghiệm thu cuối: **ĐẠT, DONE; tick toàn bộ DoD và Bước 11.** Người dùng đã đóng browser giữ profile bình thường, Navigator kết nối lại profile chung và kiểm trực tiếp 6 route public, wildcard, chuyển Demo → Login và 404 → Home → Demo; layout mount/unmount đúng, toast host duy nhất, title đúng, desktop 1440px/mobile 375px hiển thị đúng. Toast kích từ UI Demo: desktop có alert trong tool snapshot; mobile video/frame ghi popup thật, DOM xác nhận rộng 343px với gutter 16px, không tràn. Không đăng ký tài khoản/ép 429/đọc token hoặc lách profile lock.
- Hash live trước nghiệm thu khớp toàn bộ 1180 file baseline browser-hold-r3 (`nav-01-preacceptance-hash.txt` exit 0), kế thừa quality/mutation r2 còn hiệu lực (6/6, 470 tests, RED → restore → GREEN); không chạy lại phần không đổi. Agent đã dừng REVIEW đúng vai trò; chỉ Navigator chuyển DONE ở mốc này. Review và evidence: `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-18-routing-browser-final\review.md`. Snapshot sau nghiệm thu `2026-10-18-routing-done`; manifest/plan SHA thực tế trong metadata và tools README Navigator, phép so sánh cuối chỉ cho phép plan routing đổi. Không trả agent vòng mới; task auth foundation vẫn REVIEW do blocker riêng.
