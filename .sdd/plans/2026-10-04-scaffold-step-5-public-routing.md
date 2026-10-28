# [T-20261004-scaffold-step-5]: Public routing, layout, menu và title cho scaffold

**Status:** DONE (navigator nghiệm thu r3, 2026-10-05 05:12 +07:00)
(Navigator tick DoD sau kiểm chứng độc lập; xem mục Review kết quả r3 và các ngoại lệ ghi rõ ở đó.)
**Loại:** SHELL (Scaffold kỹ thuật, không làm auth/guard/nghiệp vụ CORE)
**Spec:** không cần — SHELL (theo ranh giới phê duyệt trong `CLAUDE.md`)
**Session:** 2026-10-04 13:02 +07:00
**Session (r2):** 2026-10-04 14:11 +07:00
**Session (r3):** 2026-10-04 14:50 +07:00
**Session (r4):** 2026-10-04 16:02 +07:00
**Session (code):** 2026-10-04 17:35 +07:00
**Session (review):** 2026-10-04 19:18 +07:00
**Session (r2 fix):** 2026-10-04 21:18 +07:00
**Session (r3 fix — mốc cập nhật báo cáo từ Get-Date, không phải lúc bắt đầu sửa):** 2026-10-05 04:49 +07:00

## Intent (WHAT + WHY, không phải HOW)

1. Thiết lập hệ thống định tuyến công khai (Public Routing) dựa trên nguồn sự thật duy nhất là `ROUTES_REGISTRY` (typed bằng `satisfies RouterChildModel`) tại `src/app/core/routing/`, giữ nguyên model `RouterItemModel` do người dùng cung cấp.
2. Triển khai helper `routeFor` sinh Angular `Route` từ registry, đảm bảo tính bất biến của metadata và từ chối nghiêm ngặt (throw error) mọi route có `protected !== false` (kể cả thiếu cờ), có `role` (kể cả mảng rỗng `[]`), thiếu `path`/`title`, hoặc có `child` trong giai đoạn scaffold. Options chỉ cho phép `loadComponent` và không dùng object spread để ngăn rò rỉ cấu hình cấm.
3. Chuyển phần header và thông báo từ `app.html` sang tầng layout chuyên biệt `src/app/layout/` với `AppLayout`, tích hợp Menubar PrimeNG công khai tự động suy ra từ registry (xử lý an toàn nhãn i18n, hỗ trợ ca nút có router nhưng mọi con đều ẩn, cấu hình `{ exact: true }` cho home để tránh active vĩnh viễn), giữ một `<p-toast />` duy nhất cho toàn ứng dụng với cấu hình `breakpoints` chống tràn viewport 375px.
4. Tách trang mẫu Bước 4 sang route lazy `src/app/features/demo/` (dự kiến làm giảm kích thước bundle initial của `main.js`), đồng thời tạo trang Landing công khai (`src/app/features/landing/`) và trang 404 Not Found (`src/app/features/not-found/`). Toàn bộ URL nội bộ (redirect wildcard, nút về trang chủ) đều trỏ qua registry, không viết tay URL chuỗi.
5. Triển khai `AppTitleStrategy` tại `src/app/core/i18n/app-title-strategy.ts` dựa trên luồng `switchMap` + `selectTranslate` để đồng bộ tiêu đề tab trình duyệt theo key i18n của route và ngôn ngữ hiện hành, dùng mẫu template có tham số `common.title.withPage` (`"{{page}} - {{brand}}"`), lấy tên brand từ `common.brand.name`, không gây cảnh báo `Missing translation` ở lần tải đầu.

## Definition of Done của task

- [x] `RouterChildModel` và `RouterItemModel` tại `src/app/core/routing/router-item.model.ts` đúng model đã chấp nhận: `type RouterChildModel = Record<string, RouterItemModel>` và `role?: string[]`. Ngoại lệ so với yêu cầu ban đầu “giữ nguyên 100%” được người dùng chốt 2026-10-04 20:47 +07:00; không coi là giữ nguyên cú pháp ban đầu.
- [x] `ROUTES_REGISTRY` tại `src/app/core/routing/routes.registry.ts` được type bằng `satisfies RouterChildModel`, mọi route scaffold đều `protected: false`, không có `role`.
- [x] Invariant của registry được kiểm tra đệ quy qua toàn bộ cây `child`: `router` được tính từ danh sách `path` của các nút tổ tiên bỏ đoạn rỗng (`'/' + [...ancestorPaths, item.path].filter((p) => p !== '').join('/')`); nút link có cả `router` và `path`; nút group có `child`, `title`, `protected: false` và không có `router`; không nút nào thiếu cả hai; mọi nút đều `protected: false`; tách riêng hàm kiểm tra cấu trúc đệ quy (chạy được trên fixture độc lập với từ điển tĩnh) khỏi hàm kiểm tra mọi `title` bắt đầu bằng `'nav.'` và tồn tại trong `vi.json`/`en.json` (chạy trên `ROUTES_REGISTRY` thật); kèm 2 fixture lồng nhau kiểm chứng đệ quy (cây đúng pass, cây sai đỏ).
- [x] `routeFor` tại `src/app/core/routing/route-for.ts` sinh Angular `Route` từ registry; `options` nhận kiểu chặt chẽ `{ loadComponent: () => Promise<Type<unknown>> }`, không spread options; từ chối (throw Error) nếu: `protected !== false`, có `role` (kể cả `[]`), thiếu `path` hoặc `title`, hoặc có `child` khác rỗng.
- [x] Router công khai nạp lazy component bằng `loadComponent`; wildcard `**` điều hướng an toàn về `ROUTES_REGISTRY.notFound.router`; xác nhận bằng detector URL viết tay (chứng minh trước bằng 5 fixture vi phạm ngoài repo, chạy sau khi code có log bằng chứng riêng) không có bất kỳ URL nội bộ viết tay nào ngoài registry trong toàn bộ `src/app`.
- [x] Không tạo helper `toUrl` hay abstraction dự phòng do không có route param trong scope; không bật `withComponentInputBinding` khi chưa có nhu cầu param.
- [x] Tầng layout `src/app/layout/` chứa `AppLayout` với thẻ landmark `<header>` bọc Menubar (dùng template `#start` cho brand dạng `<span>`, không dùng `<h1>` để mỗi trang con sở hữu `<h1>` riêng; template `#end` cho cụm controls theme & language giữ chữ "Giao diện:" / "Ngôn ngữ:" trong DOM qua class `sr-only sm:not-sr-only` để giữ nguyên assertion DOM text; nút theme dùng input của `Button` với `icon`, `rounded`, `size="small"`, `ariaLabel` từ key `common.theme.*`, `[outlined]` thể hiện trạng thái đang chọn; nút language dùng input `size="small"`, `rounded`, `[label]` từ key `common.language.viShort`/`enShort`, `ariaLabel` từ key `common.language.vi`/`en`, `[outlined]` thể hiện trạng thái đang chọn; cụm controls sắp xếp flex `flex items-center gap-1 sm:gap-2 flex-wrap` có phương án dự phòng `flex-wrap` khi 375px bị tràn, nếu vẫn tràn thì DỪNG hỏi), một `<p-toast />` duy nhất và `<router-outlet />`.
- [x] Toast tại `AppLayout` được cấu hình input `[breakpoints]="{ '420px': { width: 'calc(100vw - 2rem)', right: '1rem', left: '1rem' } }"` để co gọn trong viewport 375px mà không bị tràn lề trái/phải.
- [x] Menu công khai dùng PrimeNG `Menubar` suy ra từ registry thông qua hàm thuần `buildMenuItems` và signal `translateObjectSignal('nav')` tại field của `AppLayout`, ban đầu trả về chuỗi rỗng và tự động cập nhật khi từ điển nạp xong hoặc khi đổi ngôn ngữ, không gọi `translate()` đồng bộ và không gây cảnh báo console; phân biệt đúng group và link (chỉ ẩn group rỗng không có đích điều hướng; nút có router và có child nhưng mọi con ẩn vẫn hiển thị như link lá); cấu hình `routerLinkActiveOptions: { exact: true }` cho `home` để không bị active ở mọi trang.
- [x] Header và toast ở viewport 375px nằm hoàn toàn trong màn hình (`getBoundingClientRect()` cho mọi phần tử có `left >= 0 && right <= innerWidth`, và `scrollWidth <= clientWidth`).
- [x] `AppTitleStrategy` tại `src/app/core/i18n/app-title-strategy.ts` lắng nghe `titleKey$` qua luồng `switchMap` + `selectTranslate`; tự động cập nhật khi đổi route hoặc đổi ngôn ngữ; định dạng qua template có tham số `common.title.withPage` = `"{{page}} - {{brand}}"`; tên ứng dụng lấy từ `common.brand.name`; an toàn ở lần tải đầu khi từ điển chưa nạp (không bắn cảnh báo missing translation).
- [x] Cập nhật `<title>` tĩnh trong `src/index.html` thành `HQSCare Web` (trùng giá trị `common.brand.name`).
- [x] Toàn bộ hành vi Bước 4 (theme, dark mode `.app-dark`, đổi ngôn ngữ vi/en không reload, fallback ngôn ngữ, primelocale, format ngày/số, toast notification, layer styleClass test) được giữ nguyên vẹn trong route lazy `/demo`.
- [x] Đo bundle initial trước/sau: dời trang mẫu sang lazy dự kiến làm giảm initial bundle so với baseline 776.41 kB của Bước 4; nếu initial không giảm so với 776.41 kB thì DỪNG hỏi người dùng/navigator; không tự ý nới budget cảnh báo 900 kB / lỗi 1.2 MB; báo cáo đầy đủ kích thước chunk lazy của `demo`, `landing`, `not-found`.
- [x] Đủ 6 lệnh kiểm tra chất lượng tự động: build 0 error/0 warning, lint pass, format:check pass, test pass, api:check GREEN (0 drift), check:licenses PASS (0 violation).
- [x] Bộ unit test toàn diện: bổ sung `app.routes.spec.ts` dùng `RouterTestingHarness` kiểm tra routes thật ↔ registry và điều hướng thật (`/`, `/demo` lazy, URL lạ → 404, nút trang chủ); ánh xạ toàn bộ 8 test cũ của `app.spec.ts` sang `app-layout.spec.ts` và `demo.spec.ts` không làm mất assertion; stub/restore `window.matchMedia` bằng `vi.stubGlobal('matchMedia', ...)` và `vi.unstubAllGlobals()` trong mọi spec render `Menubar`.
- [x] 7 ca Mutation testing phá file chạy thật (M1: đổi router lệch path, M2: routeFor options override qua spread không dùng as, M3: routeFor bỏ chặn protected/role, M4: routes bỏ nối registry dùng .then((m) => m.Demo) không lỗi kiểu, M5: app-title-strategy title không đổi theo ngôn ngữ, M6: menu-builder bỏ qua kiểm tra group rỗng / con ẩn, M7: wiring TitleStrategy trong app.config.ts) đều làm test ĐỎ do assertion -> khôi phục -> XANH, có hash SHA-256 trước/sau ghi nhận từ file thật.
- [x] Kiểm chứng đủ hành vi trình duyệt thật theo `testing.md` mục 1–8: profile mới có storage trống trước khi chạy app; deep link trực tiếp `/demo` với `app.lang=en`; kiểm tra active class trên menu và title 404 tiếng Anh; đo bounds header/toast 375px khi hiển thị ổn định; đổi theme/ngôn ngữ, Tab/Enter/click; console 0 error/0 warning; mỗi ảnh một file path mới. **Ngoại lệ công cụ:** navigator kiểm qua Chrome/CDP profile riêng (`nav-20` r2), không phải MCP; agent không có bằng chứng `list_console_messages` ở r2 và vẫn ghi `UNVERIFIED` cho mục đó. Không tick như thể agent đã thực hiện đầy đủ MCP.

## Execution Plan — chờ duyệt trước khi code

Rule và tài liệu đã đọc:
- `AGENTS.md` (Phiên bản DRAFT 0.1, cập nhật 2026-10-02)
- `CLAUDE.md` (Cập nhật 2026-10-04, Bước 4 đã nghiệm thu, phạm vi Bước 5)
- `CONSTITUTION.md` (Phiên bản 1.1, 7 điều luật dự án)
- `.rules/routing.md` (Route registry, model, ý nghĩa field, menu, kiểm chứng Bước 5)
- `.rules/i18n.md` (Transloco 8.4.0, cấu hình, TitleStrategy, quy ước khoá, ngày/số)
- `.rules/styling.md` (PrimeNG 21, Tailwind v4, SCSS, token layer, dark mode, toast ở layout)
- `.rules/testing.md` (Vitest, zoneless, run-evidence.ps1, mutation thật, browser testing)
- `.rules/angular.md` (Component OnPush, signal/computed, naming style guide 2025, layer boundaries)
- `ADR-FE-004` (Route registry là nguồn duy nhất — model giữ nguyên, semantics/helper PROPOSED)
- `ADR-FE-003` (i18n runtime bằng Transloco — APPROVED, TitleStrategy ở Bước 5)
- `ADR-FE-001` (Angular 21 + PrimeNG 21 — APPROVED, mục Budget initial 900 kB / 1.2 MB)
- Plan Bước 4 (`2026-10-02-scaffold-step-4-primeng-theme-i18n.md`, mục 18 DONE 2026-10-04)

Mã nguồn và cấu hình hiện có đã đọc:
- `src/app/app.ts`, `src/app/app.html`, `src/app/app.routes.ts`, `src/app/app.config.ts`, `src/app/app.spec.ts`, `src/app/app.config.spec.ts`
- `src/index.html`
- `src/app/core/i18n/language.service.ts`, `src/app/core/i18n/transloco-http.loader.ts`
- `src/app/core/theme/theme.service.ts`, `src/app/core/theme/theme.service.spec.ts`, `src/app/core/theme/app-preset.ts`
- `public/i18n/vi.json`, `public/i18n/en.json`
- `eslint.config.mjs` (quy tắc cấm cast `as` và ranh giới tầng)

Thư viện và mã nguồn phụ thuộc đã kiểm tra trong `node_modules/` (kết hợp đối chiếu nhận xét navigator r1/r2):
- `node_modules/primeng/fesm2022/primeng-menubar.mjs`:
  - Dòng 788–789 & 872–876: `Menubar` gọi `window.matchMedia(`(max-width: ${this.breakpoint})`)` trong hàm `bindMatchMediaListener()` khi khởi tạo component. Việc jsdom 28.1.0 không có hàm này khiến test render `Menubar` lỗi `TypeError` được xác định từ nhận xét navigator r1; giải pháp là stub/restore `window.matchMedia` bằng `vi.stubGlobal` và `vi.unstubAllGlobals()`.
  - Dòng 330–331: `routerLinkActiveOptions` trên `MenuItem` mặc định là `{ exact: false }`. Do đó, mục menu trỏ về `'/'` (Trang chủ) nếu không có cấu hình `{ exact: true }` sẽ luôn luôn được gán class active `p-menubar-item-link-active` ở mọi route con (`/demo`, `/404`).
- `node_modules/primeng/types/primeng-toast.d.ts`:
  - Dòng 238–240: Component `Toast` hỗ trợ input `breakpoints?: { [key: string]: any }`. Việc token `toast.width` của preset Aura mặc định là `25rem` (400px) gây tràn lề trái ở viewport mobile 375px được xác định từ nhận xét navigator r1. Cấu hình `[breakpoints]="{ '420px': { width: 'calc(100vw - 2rem)', right: '1rem', left: '1rem' } }"` sẽ thu nhỏ toast về 343px ở màn hình 375px, đảm bảo toast nằm trọn trong viewport.
- `node_modules/@jsverse/transloco/fesm2022/jsverse-transloco.mjs`:
  - Dòng 664–671: Phương thức `selectTranslate(key, params, lang)` trả về Observable lắng nghe `langChanges$`. Nếu không truyền `lang`, nó tự động chờ `load()` hoàn tất và phát lại giá trị dịch mỗi khi ngôn ngữ thay đổi.
  - Dòng 1636–1676: Các hàm `translateSignal` và `translateObjectSignal` có `initialValue` an toàn (`''` hoặc `{}`) (nguồn: nhận xét navigator r1), sau đó kết nối `selectTranslate`. Sử dụng `translateObjectSignal('nav')` tại field của `AppLayout` cho phép menu lấy nhãn an toàn mà không gọi `translate()` đồng bộ trong `computed`, ngăn chặn hoàn toàn cảnh báo `Missing translation` ở lần tải đầu.

Component PrimeNG đã tra MCP và đối chiếu `.d.ts`:
- Tra MCP `mcp__primeng__get_component` với `name: "Menubar"`: props `model: MenuItem[]`, sections `basic, command, router, template`, stats 15 props / 5 templates.
- Tra MCP `mcp__primeng__get_component_import` với `component: "Menubar"`: trả về `import { MenubarModule } from 'primeng/menubar'`.
- Tra MCP `mcp__primeng__get_example` với `component: "Menubar"`, `section: "router"`, `variant: "typescript"`: mẫu cấu hình `MenuItem` với `routerLink`.
- Đối chiếu `.d.ts` thật tại `node_modules/primeng/types/primeng-menubar.d.ts`: `Menubar` là standalone component (`ɵcmp` standalone: `true`), selector `p-menubar`, export cả `Menubar` và `MenubarModule`. Ta import trực tiếp class standalone `Menubar` từ `primeng/menubar` theo đúng quy ước Angular 21 và PrimeNG 21.

### Danh mục Route cụ thể đề xuất trong `ROUTES_REGISTRY` (ADR-FE-004)

| Khoá object | `path` | `router` | `title` (key i18n) | `displayInNav` | `icon` | `protected` | `role` | Mục đích |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `home` | `''` | `'/'` | `'nav.home'` | `true` | `'pi pi-home'` | `false` | không có | Trang chủ / Landing page công khai |
| `demo` | `'demo'` | `'/demo'` | `'nav.demo'` | `true` | `'pi pi-box'` | `false` | không có | Trang mẫu chuyển từ Bước 4 (lazy loaded) |
| `notFound` | `'404'` | `'/404'` | `'nav.notFound'` | `false` | `'pi pi-exclamation-triangle'` | `false` | không có | Trang lỗi 404 Not Found |

Ngoại lệ route kỹ thuật: Wildcard `{ path: '**', redirectTo: ROUTES_REGISTRY.notFound.router }` định tuyến mọi URL không khớp về route `notFound` (sử dụng thuộc tính từ registry, không viết tay chuỗi `'/404'`).
Tất cả các route scaffold đều có `protected: false` tường minh, không có mảng `role`.
Nội dung trang Landing: Chỉ hiển thị lời chào trung tính và tên thương hiệu lấy từ key `common.brand.name` (sử dụng các key i18n `landing.*`: tiêu đề chào mừng `landing.welcome` = "Chào mừng bạn đến với {{brand}}" / "Welcome to {{brand}}", và liên kết điều hướng công khai tới Trang mẫu `landing.viewDemo` = "Xem trang mẫu" / "View Demo Showcase" với `[routerLink]="ROUTES_REGISTRY.demo.router"`). Tuyệt đối không mô tả nghiệp vụ, không có câu "Hệ thống quản lý dịch vụ" / "Service Management System", không tự diễn giải tên viết tắt HQSCare. Câu giới thiệu chính thức sẽ do người dùng quyết định khi triển khai feature.
Toàn bộ component được sinh bằng lệnh Angular CLI thông qua script `ng` trong `package.json` (không dùng `npx`, không tạo file trực tiếp, tuân thủ `.rules/angular.md` và `.rules/styling.md`):
- `npm.cmd run ng -- generate component layout/app-layout --style none --skip-tests --flat`
- `npm.cmd run ng -- generate component features/landing --style none --skip-tests`
- `npm.cmd run ng -- generate component features/demo --style none --skip-tests`
- `npm.cmd run ng -- generate component features/not-found --style none --skip-tests`

### Kế hoạch thực hiện từng bước

| # | Bước | File tạo / sửa | Kiểm chứng |
| --- | --- | --- | --- |
| 1 | Tạo RouterItemModel & ROUTES_REGISTRY | Tạo `src/app/core/routing/router-item.model.ts`<br>Tạo `src/app/core/routing/routes.registry.ts` | Unit test `routes.registry.spec.ts`: tách riêng hàm `validateRegistryStructure` kiểm tra invariant đệ quy `router` được tính từ danh sách `path` của các nút tổ tiên bỏ đoạn rỗng, phân biệt metadata link vs group (group cần `title`, `protected: false`, có `child`, không có `router`), path không trùng lặp, protected luôn là boolean false; kiểm chứng đệ quy qua 2 fixture lồng nhau độc lập với từ điển tĩnh (cây đúng pass, cây sai đỏ); và hàm `validateRegistryI18nKeys` kiểm tra mọi `title` trên `ROUTES_REGISTRY` thật bắt đầu bằng `'nav.'` và tồn tại trong `vi.json`/`en.json`. |
| 2 | Tạo helper `routeFor` | Tạo `src/app/core/routing/route-for.ts` | Unit test `route-for.spec.ts`: sinh Route đúng path, title, data.routeItem; options chỉ nhận `loadComponent` và không spread; throw Error nếu `protected !== false` (test `true` và `undefined`), có `role` (kể cả `[]`), thiếu `path`/`title`, hoặc có `child`; test truyền options qua biến interface rộng có đủ các field cấm (`path`, `title`, `data`, `canActivate`, `canMatch`, `redirectTo`) để tuân thủ lint cấm `as`. |
| 3 | Tạo `AppTitleStrategy` và cập nhật index.html | Tạo `src/app/core/i18n/app-title-strategy.ts`<br>Sửa `src/index.html` (title -> HQSCare Web) | Unit test `app-title-strategy.spec.ts` dùng `RouterTestingHarness`: cập nhật title tab theo template `common.title.withPage` (`"{{page}} - {{brand}}"`), brand từ `common.brand.name`; cập nhật khi đổi ngôn ngữ; an toàn khi từ điển chưa nạp ở lần tải đầu. |
| 4 | Bổ sung i18n key cho route/nav/features | Sửa `public/i18n/vi.json`<br>Sửa `public/i18n/en.json` | Test `i18n-parity.spec.ts` pass, kiểm tra đủ key `common.language.viShort` / `enShort` ("VI" / "EN"), `nav.home`, `nav.demo`, `nav.notFound`, `landing.welcome`, `landing.viewDemo`, `notFound.*`, `common.title.withPage`. |
| 5 | Tạo các feature pages (Landing, Demo, NotFound) | Tạo `src/app/features/landing/landing.ts`, `landing.html`<br>Tạo `src/app/features/demo/demo.ts`, `demo.html`<br>Tạo `src/app/features/not-found/not-found.ts`, `not-found.html` | Unit test `demo.spec.ts` (kế thừa các test từ `app.spec.ts` Bước 4), `landing.spec.ts`, `not-found.spec.ts` (kiểm tra nút về trang chủ dùng `ROUTES_REGISTRY.home.router`). |
| 6 | Tạo menu builder & Layout component | Tạo `src/app/layout/menu-builder.ts`<br>Tạo `src/app/layout/app-layout.ts`, `app-layout.html` | Unit test `menu-builder.spec.ts`: hàm thuần nhận registry và từ điển nhãn, tra nhãn bằng khoá bỏ tiền tố `nav.`, phân biệt group rỗng vs link lá (nút có router nhưng mọi con ẩn vẫn là link), cấu hình `{ exact: true }` cho home; `app-layout.spec.ts` (có stub/restore `window.matchMedia` bằng `vi.stubGlobal` và `vi.unstubAllGlobals()`): render thẻ landmark `<header>` bọc `Menubar` với template `#start` (brand `<span>`), template `#end` (cụm controls theme icon và language text dùng input `icon`, `rounded`, `size="small"`, `ariaLabel`, `outlined` thể hiện mục đang chọn từ key `common.theme.*` và `common.language.*`, giữ chữ "Giao diện:"/"Ngôn ngữ:" qua `sr-only sm:not-sr-only`, `flex-wrap` chống tràn ở 375px), toast có breakpoints, outlet. |
| 7 | Cấu hình app.routes.ts, app.routes.spec.ts & app.config.ts | Sửa `src/app/app.routes.ts`<br>Tạo `src/app/app.routes.spec.ts`<br>Sửa `src/app/app.config.ts` | Unit test `app.routes.spec.ts` dùng `RouterTestingHarness`: kiểm tra routes thật ↔ registry (mỗi path xuất hiện 1 lần, `data.routeItem` trùng tham chiếu), điều hướng thật `/` -> Landing, `/demo` -> lazy Demo, URL lạ -> 404; `app.config.spec.ts`: assert `TitleStrategy` provider được cung cấp với `AppTitleStrategy`. |
| 8 | Refactor App component | Sửa `src/app/app.ts`<br>Sửa `src/app/app.html`<br>Sửa `src/app/app.spec.ts` | `app.html` chỉ chứa `<app-layout />`. `app.spec.ts` (có stub/restore `window.matchMedia` bằng `vi.stubGlobal` và `vi.unstubAllGlobals()`) kiểm tra bootstrap App và nhúng Layout. Đảm bảo toàn bộ 8 test cũ của `app.spec.ts` được ánh xạ đầy đủ sang các spec mới theo bảng ánh xạ. |
| 9 | Kiểm tra hồi quy 6 lệnh & đo bundle & quét URL viết tay | Chạy build, lint, format:check, test, api:check, check:licenses qua wrapper run-evidence.ps1; chạy detector quét URL nội bộ viết tay ngoài registry trong `src/app` | So sánh kích thước bundle initial với baseline 776.41 kB (dự kiến giảm do dời Demo sang lazy chunk). Nếu initial không giảm so với 776.41 kB thì DỪNG hỏi; ghi nhận kích thước các lazy chunks. Detector URL viết tay (dùng `\x22`, bắt `routerLink="…"`, `navigate([`, `navigateByUrl(`, `href="/`, `redirectTo:`) được chứng minh trước bằng 5 fixture vi phạm ngoài repo đỏ, sau đó quét `src/app` và ghi log kiểm chứng mới sau khi hoàn thành code. |
| 10 | Thực hiện 7 ca Mutation Testing | Thử phá 7 điểm cấu hình/code thật -> log RED -> restore -> verify hash -> log GREEN | 7 log RED và 7 log GREEN khôi phục (M1: router lệch path, M2: routeFor options override qua spread, M3: routeFor bỏ chặn protected/role, M4: routes bỏ nối registry dùng .then((m) => m.Demo), M5: app-title-strategy không đổi theo ngôn ngữ, M6: menu-builder bỏ qua kiểm tra group rỗng / con ẩn, M7: wiring TitleStrategy trong app.config.ts). |
| 11 | Kiểm chứng trình duyệt thật qua MCP chrome-devtools | Thao tác 8 kịch bản kiểm thử trình duyệt, chụp ảnh screenshot và log console | 8 ảnh/snapshot mới trong `.sdd/evidence/scaffold-step-5-public-routing/`, console 0 error/0 warning. |

### Files không đụng tới:
- `CONSTITUTION.md` (bất biến)
- `AGENTS.md`, `CLAUDE.md`, `.rules/*`, `.sdd/rfcs/*` (chỉ navigator cập nhật sau khi nghiệm thu)
- `src/app/core/api/**` (code sinh bất biến)
- `openapi/**`, `scripts/**` (giữ nguyên không sửa)
- `.claude/**` (không sửa tool/hook)
- `angular.json`, `package.json`, `package-lock.json` (không thêm/sửa package hay budget)

### Test Strategy:

1. `routes.registry.spec.ts`:
   - Phân định rõ 2 hàm kiểm tra riêng biệt:
     - **Hàm `validateRegistryStructure(registry: RouterChildModel, ancestorPaths: string[] = [])`**: Chỉ kiểm tra tính bất biến về cấu trúc đệ quy:
       - Duyệt đệ quy qua toàn bộ cây `child` (chuẩn bị sẵn cho cấu trúc lồng nhau trong tương lai).
       - Định nghĩa metadata:
         - Link: Bắt buộc có cả `router` và `path`. Giá trị `router` phải khớp chính xác danh sách `path` của các nút tổ tiên bỏ đoạn rỗng: `'/' + [...ancestorPaths, item.path].filter((p) => p !== '').join('/')`.
         - Group: Có `child` khác rỗng, có `title`, có `protected: false`, không được có `router`.
         - Nút không có cả hai (hoặc có cả hai nhưng sai cấu trúc): bị coi là lỗi (throw Error).
       - Kiểm tra `protected === false` trên mọi nút (kể cả link và group).
       - Kiểm tra không có thuộc tính `role` trên bất kỳ nút nào (hoặc `role === undefined`).
       - Kiểm tra `path` không bị trùng lặp giữa các nút anh em cùng cấp.
       - Kiểm tra `title` bắt buộc bắt đầu bằng tiền tố `'nav.'` (theo quy ước `.rules/i18n.md`).
       - Duyệt đệ quy: nếu nút có `child`, gọi `validateRegistryStructure(item.child, [...ancestorPaths, item.path])`.
     - **Hàm `validateRegistryI18nKeys(registry: RouterChildModel, viKeys: Set<string>, enKeys: Set<string>)`**:
       - Duyệt đệ quy qua `ROUTES_REGISTRY` thật: xác nhận mọi `title` tồn tại trong cả `public/i18n/vi.json` và `en.json`.
   - Bổ sung 2 fixture cây lồng nhau độc lập với từ điển để kiểm chứng nhánh đệ quy:
     - Fixture 1 (Cây hợp lệ): group `admin` (`path: 'admin'`, `title: 'nav.admin'`, `protected: false`, không có `router`, có `child` chứa `users` với `path: 'users'`, `title: 'nav.adminUsers'`, `protected: false`, `router: '/admin/users'`) -> `validateRegistryStructure` vượt qua (pass).
     - Fixture 2 (Cây sai): group `admin` có con `users` nhưng ghi sai `router: '/users'` thay vì `'/admin/users'` -> `validateRegistryStructure` ném lỗi (fail assertion).
   - Kiểm tra `ROUTES_REGISTRY` thật: Chạy cả `validateRegistryStructure(ROUTES_REGISTRY)` và `validateRegistryI18nKeys(ROUTES_REGISTRY, viKeys, enKeys)`.
   - (Bỏ ý "test kiểm satisfies": compiler TypeScript tự động kiểm tra `satisfies RouterChildModel` khi build; không có assertion runtime nào kiểm tra được từ khoá kiểu tĩnh này).

2. `route-for.spec.ts`:
   - Sinh đối tượng Angular `Route` đúng `path`, `title`, `loadComponent`, và `data.routeItem` (trùng tham chiếu với item trong registry).
   - Từ chối nghiêm ngặt (ném ngoại lệ `toThrowError`):
     - `item.protected !== false` (test cả 2 trường hợp: khi `protected === true`, hoặc `protected === undefined`). Bỏ các ca `null` do strict null checks và lint cấm `as`.
     - Có `role` (test cả 2 trường hợp: mảng rỗng `[]` và mảng có quyền `['Admin']`).
     - Thiếu `path` (undefined).
     - Thiếu `title` (undefined hoặc chuỗi rỗng).
     - Có `child` khác rỗng (Bước 5 chưa hỗ trợ child, không được bỏ rơi con im lặng).
   - Kiểu `options` chỉ nhận `{ loadComponent: () => Promise<Type<unknown>> }`. Hàm chỉ lấy đúng thuộc tính `loadComponent`, không spread `options` để ngăn rò rỉ các thuộc tính cấm.
   - Để kiểm tra các thuộc tính cấm mà không vi phạm lint cấm `as` (`eslint.config.mjs` cấm `as` và `@ts-expect-error`):
     Khai báo interface riêng cho test kế thừa `RouteForOptions` với đầy đủ các field cấm:
     ```ts
     interface ForbiddenOptions extends RouteForOptions {
       redirectTo?: string;
       path?: string;
       canActivate?: unknown[];
       canMatch?: unknown[];
       title?: string;
       data?: Record<string, unknown>;
     }
     const extraOptions: ForbiddenOptions = {
       loadComponent: () => Promise.resolve(DummyComponent),
       redirectTo: '/bypass',
       path: 'hacked',
       title: 'hacked-title',
       canActivate: [],
       canMatch: [],
       data: { hack: true },
     };
     const route = routeFor(validItem, extraOptions);
     expect(route.path).toBe(validItem.path);
     expect(route.title).toBe(validItem.title);
     expect(route.data?.['routeItem']).toBe(validItem);
     expect('redirectTo' in route).toBe(false);
     expect('canActivate' in route).toBe(false);
     expect('canMatch' in route).toBe(false);
     expect('hack' in (route.data ?? {})).toBe(false);
     ```

3. `app.routes.spec.ts`:
   - Nối routes thật (`routes` trong `src/app/app.routes.ts`) với `ROUTES_REGISTRY`:
     - Mỗi nút trong `ROUTES_REGISTRY` có `path` xuất hiện đúng một lần trong mảng `routes`.
     - `data.routeItem` của route là chính nút tương ứng trong registry (so sánh tham chiếu `toBe`).
     - `path` và `title` của route khớp với registry.
     - Route kỹ thuật duy nhất trong `routes` là wildcard `{ path: '**', redirectTo: ROUTES_REGISTRY.notFound.router }`.
   - Điều hướng thật bằng `RouterTestingHarness` (`@angular/router/testing`):
     - `const harness = await RouterTestingHarness.create();`
     - `await harness.navigateByUrl('/')` -> URL là `'/'`, instance component hiển thị là `Landing`.
     - `await harness.navigateByUrl('/demo')` -> URL là `'/demo'`, lazy load thành công `Demo`.
       *(Ghi chú: Thử nghiệm sớm `loadComponent: () => import(...)` trong harness dưới `@angular/build:unit-test`. Nếu không chạy được do hạn chế của builder unit test thì ghi Issues và DỪNG, không thay bằng route eager chép trong spec).*
     - `await harness.navigateByUrl('/duong-dan-khong-ton-tai')` -> router redirect sang `'/404'` -> assert `router.url` là `'/404'`, component hiển thị là `NotFound`.
     - Trên `NotFound`, kiểm tra nút "Về trang chủ" có thuộc tính `routerLink` / `href` trùng khớp với `ROUTES_REGISTRY.home.router`.

4. `menu-builder.spec.ts`:
   - Phân định trách nhiệm kiến trúc:
     - `translateObjectSignal('nav')` cần Angular Injection Context nên được khai báo và khởi tạo tại field của `AppLayout` component.
     - `menu-builder.ts` là hàm thuần tuý (`pure function`): `buildMenuItems(registry: RouterChildModel, navLabels: Record<string, string>): MenuItem[]`.
     - Tra nhãn menu bằng khoá đã bỏ tiền tố `nav.`: `const key = item.title.replace(/^nav\./, ''); const label = navLabels[key] || '';`. Mọi `title` trong registry bắt buộc bắt đầu bằng `'nav.'` để đảm bảo nhãn không bị rỗng ngoài ý muốn.
   - Chuyển registry thành danh sách `MenuItem[]` của PrimeNG:
     - Nút có `displayInNav: false` (như `notFound`) bị loại bỏ hoàn toàn.
     - Link lá không có `child`: có `label`, `icon`, `routerLink`, và `routerLinkActiveOptions: { exact: true }` cho `home` (`'/'`).
     - Nút group có `child`: sinh `items: MenuItem[]` lồng nhau.
     - Nút group rỗng (không có con hoặc mọi con đều có `displayInNav: false`): bị loại bỏ.
     - **Ca nút có `router` và có `child`, nhưng mọi con đều ẩn:** Vẫn hiển thị bình thường như một link lá với `routerLink`, gán `items: undefined` (không sinh `items: []` để tránh icon mũi tên dropdown rỗng).
   - Phân chia kiểm thử:
     - `app-layout.spec.ts`: Kiểm tra signal đổi nhãn khi chuyển ngôn ngữ vi → en mà không tạo lại component; spy `console.warn` xác nhận ở lần tải đầu khi từ điển chưa nạp không có bất kỳ cảnh báo `Missing translation` nào (nhãn trả về chuỗi rỗng `''` thay vì key thô).
     - `menu-builder.spec.ts`: Kiểm tra hàm thuần với cấu trúc `ROUTES_REGISTRY` thật (`home`, `demo` có `routerLink` đúng theo registry, `notFound` bị ẩn hoàn toàn), và sử dụng fixture giả lập cho các ca group lồng nhau / con ẩn.

5. `app-title-strategy.spec.ts`:
   - Kiểm tra cơ chế `AppTitleStrategy`:
     - Sử dụng `titleKey$` phát ra từ `buildTitle(snapshot)`.
     - Nối với `switchMap` và `selectTranslate`: tự động nạp từ điển, tự động cập nhật khi đổi ngôn ngữ, huỷ luồng cũ khi có navigation mới.
     - Format tiêu đề bằng template có tham số: `common.title.withPage` = `"{{page}} - {{brand}}"` với `brand` lấy từ `common.brand.name`.
   - Test qua router thật bằng `RouterTestingHarness` kết hợp `HttpTestingController` (không mock `RouterStateSnapshot`):
     - Ca 1: Điều hướng tới route khi `vi.json` đang pending (chưa flush): không có cảnh báo console; sau khi flush `vi.json`, `document.title` cập nhật chính xác `"Trang chủ - HQSCare Web"`.
     - Ca 2: Điều hướng `/demo` rồi ngay lập tức `/` trước khi flush: title cuối cùng là của `/`, không bị luồng `/demo` ghi đè.
     - Ca 3: Đổi ngôn ngữ sang `en` không điều hướng: `document.title` tự động cập nhật thành `"Home - HQSCare Web"`.
     - Ca 4: Route không có title (nếu có): `document.title` chỉ hiển thị `"HQSCare Web"`.

6. Bảng ánh xạ 8 test cũ của `app.spec.ts` sang các file mới (không làm mất assertion nào):

| Test cũ trong `app.spec.ts` (Bước 4) | File mới ở Bước 5 | Tên test mới | Assertion được giữ nguyên |
|---|---|---|---|
| 1. `should create the app` | `src/app/app.spec.ts` | `should create the app and render app-layout` | Kiểm tra component `App` tồn tại và thẻ `<app-layout>` có mặt trong DOM. |
| 2. `should render initial count as 0 zoneless` | `src/app/features/demo/demo.spec.ts` | `should render initial count as 0 zoneless` | `expect(countDisplay?.textContent).toContain('Số lần bấm: 0')` |
| 3. `should increment count on button click zoneless` | `src/app/features/demo/demo.spec.ts` | `should increment count on button click zoneless` | Click nút `#increment-button button`, `expect(countDisplay?.textContent).toContain('Số lần bấm: 1')` |
| 4. `should format date and number correctly` | `src/app/features/demo/demo.spec.ts` | `should format date and number correctly` | `expect(dateDisplay?.textContent).toContain('02/10/2026 14:30')`, `expect(numberDisplay?.textContent).toContain('1.234.567,89')` |
| 5. `should forward styleClass "rounded-none border-dashed" to internal .p-button on layer test button` | `src/app/features/demo/demo.spec.ts` | `should forward styleClass "rounded-none border-dashed" to internal .p-button on layer test button` | `testButton?.classList.contains('rounded-none')` là true, `border-dashed` là true; `controlButton` là false |
| 6. `should call MessageService.add on toast button click` | `src/app/features/demo/demo.spec.ts` | `should call MessageService.add on toast button click` | Click `#show-toast-button button`, `messageService.messageObserver` nhận message `toastAdded = true` |
| 7. `should re-render DOM texts when language changes without recreating component` | Tách 2 phần:<br>a) `src/app/layout/app-layout.spec.ts`<br>b) `src/app/features/demo/demo.spec.ts` | a) `should update header and menu texts, lang attribute, and active items when language changes`<br>b) `should re-render demo DOM texts when language changes without recreating component` | a) Header: `Giao diện:` → `Theme:` → `Giao diện:` (chữ được giữ trong DOM qua `sr-only sm:not-sr-only`), `<html lang="en">`, class `app-dark`, nhãn menu `Trang chủ` → `Home`.<br>b) Card Demo: `Trình diễn Component PrimeNG` → `PrimeNG Component Showcase`, `Số lần bấm: 0` → `Count: 0`, `Kiểm thử Layer` → `Test Layer`, cities `Hà Nội` → `Hanoi`. |
| 8. `should display translated city options on initial load without missing translation warnings` | `src/app/features/demo/demo.spec.ts` | `should display translated city options on initial load without missing translation warnings` | Khởi tạo khi translation đang in flight; `warnSpy` không bắt cảnh báo `Missing translation`, tên các option thành phố hiển thị đúng sau khi flush `vi.json`. |

7. Kỹ thuật Stub/Restore `window.matchMedia`:
   Trong `app-layout.spec.ts` và `app.spec.ts` (các spec render `Menubar`), do jsdom 28.1.0 không có hàm này, ta áp dụng mẫu stub chuẩn của Vitest để giải phóng hoàn toàn sau mỗi test:
   ```ts
   beforeEach(() => {
     vi.stubGlobal(
       'matchMedia',
       vi.fn().mockImplementation((query: string) => ({
         matches: false,
         media: query,
         onchange: null,
         addListener: vi.fn(),
         removeListener: vi.fn(),
         addEventListener: vi.fn(),
         removeEventListener: vi.fn(),
         dispatchEvent: vi.fn(),
       }))
     );
   });
   afterEach(() => {
     vi.unstubAllGlobals();
   });
   ```
   *(Lưu ý: Mẫu cũ trong `theme.service.spec.ts` dùng `originalMatchMedia = window.matchMedia` khi jsdom không có hàm này sẽ để lại stub rò rỉ sang các test sau. Mẫu `vi.stubGlobal` + `vi.unstubAllGlobals` khắc phục triệt để vấn đề này).*

8. `app.config.spec.ts`:
   - Giữ nguyên 6 test hiện có: `ApiConfiguration`, `HttpClient`, `MessageService`, `DATE_PIPE_DEFAULT_OPTIONS`, `TRANSLOCO_CONFIG`, `PRIME_NG_CONFIG`.
   - Bổ sung assertion: `TestBed.inject(TitleStrategy)` là instance của `AppTitleStrategy`.

### Mutation Strategy (Dự kiến thực hiện ở Bước 10):

1. **M1 (Registry Invariant: router lệch path)**: Trong `src/app/core/routing/routes.registry.ts`, sửa `ROUTES_REGISTRY.demo.router` thành `'/demos'` (lệch với `path: 'demo'`) -> Chạy test qua wrapper: `routes.registry.spec.ts` ĐỎ do assertion kiểm tra invariant `router` ↔ `path` thất bại (chỉ spec này đỏ, không làm gãy load module của các spec khác) -> Khôi phục file -> Đối chiếu SHA-256 trước/sau -> Chạy lại test XANH.
2. **M2 (routeFor Options Override mà không cast)**: Trong `src/app/core/routing/route-for.ts`, sửa code cố tình spread `...options` sau các field của registry: `return { path: item.path, title: item.title, data: { routeItem: item }, ...options };` -> Chạy test qua wrapper: `route-for.spec.ts` ĐỎ do assertion cấm options ghi đè metadata thất bại (khi truyền `extraOptions` có `path: 'hacked'`, `path` của route bị ghi đè thành `'hacked'`) -> Khôi phục file -> Đối chiếu SHA-256 -> Chạy lại test XANH.
3. **M3 (routeFor Bỏ Chặn Protected/Role)**: Trong `src/app/core/routing/route-for.ts`, comment bỏ nhánh kiểm tra `item.protected !== false` hoặc `item.role !== undefined` -> Chạy test qua wrapper: `route-for.spec.ts` ĐỎ do assertion throw Error khi gặp cờ bảo vệ/role thất bại -> Khôi phục file -> Đối chiếu SHA-256 -> Chạy lại test XANH.
4. **M4 (AppRoutes Bỏ Nối Registry)**: Trong `src/app/app.routes.ts`, viết tay route `demo` bằng object literal `{ path: 'demo', loadComponent: () => import('@features/demo/demo').then((m) => m.Demo) }` thay vì gọi `routeFor(ROUTES_REGISTRY.demo, ...)` (sử dụng `.then((m) => m.Demo)` để khớp kiểu Angular Route mà không gây lỗi biên dịch TS2322) -> Chạy test qua wrapper: `app.routes.spec.ts` ĐỎ do assertion `data.routeItem` phải trùng tham chiếu với registry thất bại -> Khôi phục file -> Đối chiếu SHA-256 -> Chạy lại test XANH.
5. **M5 (AppTitleStrategy Không Đổi Theo Ngôn Ngữ)**: Trong `src/app/core/i18n/app-title-strategy.ts`, sửa luồng title chỉ dịch 1 lần bằng `take(1)` hoặc không lắng nghe `langChanges$` -> Chạy test qua wrapper: `app-title-strategy.spec.ts` ĐỎ ở ca đổi sang `en` title không đổi theo -> Khôi phục file -> Đối chiếu SHA-256 -> Chạy lại test XANH.
6. **M6 (menu-builder Xử Lý Group Rỗng và Link Lá)**: Trong `src/app/layout/menu-builder.ts`, bỏ qua kiểm tra group rỗng hoặc gán `items: []` cho link lá (thay vì `undefined`) -> Chạy test qua wrapper: `menu-builder.spec.ts` ĐỎ do assertion cấu trúc MenuItem thất bại (xuất hiện group rỗng hoặc link lá có mảng `items: []`) -> Khôi phục file -> Đối chiếu SHA-256 -> Chạy lại test XANH.
7. **M7 (AppConfig Bỏ Wiring TitleStrategy)**: Trong `src/app/app.config.ts`, comment bỏ provider `TitleStrategy`: `// { provide: TitleStrategy, useClass: AppTitleStrategy }` -> Chạy test qua wrapper: `app.config.spec.ts` ĐỎ do assertion `TestBed.inject(TitleStrategy)` là instance của `AppTitleStrategy` thất bại -> Khôi phục file -> Đối chiếu SHA-256 -> Chạy lại test XANH.

Mỗi ca mutation sẽ có 1 log RED và 1 log GREEN riêng biệt được ghi qua `.claude/tools/run-evidence.ps1`, kèm bảng băm SHA-256 trước khi sửa và sau khi khôi phục đối chiếu byte-identical.

### Kiểm UI trên trình duyệt thật (Dự kiến thực hiện ở Bước 11 qua MCP `chrome-devtools`):

Dev server nền: port 4200. Mọi tương tác đều được kiểm chứng trên trình duyệt Chrome thật qua MCP:
- **Kịch bản 1 (Tải lần đầu với storage trống):** Mở trình duyệt tại `http://localhost:4200/` -> gọi `evaluate_script` chạy `localStorage.clear()` -> reload trang trước khi app render (đúng `testing.md` mục 8). Xác nhận Landing page hiển thị, Menubar hiển thị đầy đủ nhãn tiếng Việt ("Trang chủ", "Trang mẫu"), title tab là "Trang chủ - HQSCare Web", console 0 warning/0 error (không có warning Missing translation). Lưu ảnh: `browser-b5-01-landing-vi.png`.
- **Kịch bản 2 (Deep link với ngôn ngữ lưu sẵn):** Gọi `evaluate_script` chạy `localStorage.setItem('app.lang', 'en')` -> mở thẳng URL `http://localhost:4200/demo` (deep link tải mới trang). Xác nhận trang Demo nạp lazy thành công, Menubar và giao diện hiển thị tiếng Anh ngay lần tải đầu ("Home", "Demo Showcase"), title tab là "Demo Showcase - HQSCare Web", console sạch. Lưu ảnh: `browser-b5-02-demo-deeplink-en.png`.
- **Kịch bản 3 (Tương tác trên trang Demo):** Bấm "Increment" counter -> số lần bấm tăng từ 0 thành 1 zoneless. Bấm "Show Toast" -> toast xuất hiện (chụp ngay qua a11y snapshot / evaluate DOM). Mở Select chọn thành phố "Hanoi". Lưu ảnh: `browser-b5-03-demo-interactive.png`.
- **Kịch bản 4 (Mở thẳng URL lạ khi đang ở `en`):** Mở thẳng URL không tồn tại: `http://localhost:4200/invalid-route-probe`. Router điều hướng về `/404`. Hiển thị trang 404 Not Found, title tab hiển thị chính xác tiếng Anh: "Page Not Found - HQSCare Web". Bấm nút "Back to Home" (thuộc tính `routerLink` lấy từ registry) -> URL quay về `/`. Lưu ảnh: `browser-b5-04-not-found-en.png`.
- **Kịch bản 5 (Đổi ngôn ngữ vi <-> en tại trang chủ):** Đang ở trang chủ tiếng Anh, bấm nút "Tiếng Việt" -> Menubar đổi nhãn thành "Trang chủ", "Trang mẫu"; title tab đổi thành "Trang chủ - HQSCare Web". Bấm lại "English" -> chuyển lại tiếng Anh mượt mà không reload trang. Lưu ảnh: `browser-b5-05-lang-toggle.png`.
- **Kịch bản 6 (Kiểm tra mục menu active `routerLinkActiveOptions`):** Điều hướng tới `/demo`. Chạy `evaluate_script` kiểm tra class của các phần tử menu: chỉ có mục menu "Trang mẫu" (hoặc "Demo Showcase") mang class `p-menubar-item-link-active`, mục "Trang chủ" / "Home" KHÔNG mang class này (chứng minh cấu hình `{ exact: true }` cho home hoạt động chính xác, không bị sáng ở mọi trang).
- **Kịch bản 7 (Kiểm tra responsive và Toast ở viewport 375px):**
  - Chạy `resize_page` thành 375x667. Menubar tự động thu gọn các mục menu vào nút hamburger (`.p-menubar-button`).
  - **Cấu trúc Header Menubar**:
    - Toàn bộ component `<p-menubar>` được bọc bên trong thẻ ngữ nghĩa `<header class="layout-header border-b border-surface">` (đảm bảo landmark ARIA chuẩn và giữ nguyên vẹn assertion `querySelector('header')` của test layout).
    - Template `#start`: Chứa brand name dưới thẻ `<span class="font-bold text-lg text-primary mr-4 select-none">` lấy từ `common.brand.name` (HQSCare Web). Tuyệt đối KHÔNG dùng thẻ `<h1>` trong header vì thẻ `<h1>` được dành riêng cho tiêu đề nội dung trang chính bên trong `<router-outlet>`.
    - Template `#end`: Bọc toàn bộ cụm điều khiển giao diện và ngôn ngữ trong container flex có khả năng wrap: `<div class="flex items-center gap-1 sm:gap-2 flex-wrap">`.
    - **Nhãn mô tả**: Giữ nguyên hai nhãn "Giao diện:" (`common.theme.label`) và "Ngôn ngữ:" (`common.language.label`) trong DOM với class `sr-only sm:not-sr-only` (ẩn trên mobile để tiết kiệm diện tích nhưng vẫn có mặt trong DOM cho accessibility và giữ nguyên vẹn assertion của các test cũ).
    - **Bộ nút Theme**: Gồm 3 nút tương ứng với 3 chế độ (`light`, `dark`, `system`), sử dụng PrimeNG Button với các component inputs trực tiếp (`[rounded]="true"`, `size="small"`, `[outlined]="themeService.theme() !== 'mode'"`), tuyệt đối không dùng tên class trong `styleClass`:
      - Light: Icon `pi pi-sun`, `[ariaLabel]="'common.theme.light' | transloco"`, `[outlined]="themeService.theme() !== 'light'"`.
      - Dark: Icon `pi pi-moon`, `[ariaLabel]="'common.theme.dark' | transloco"`, `[outlined]="themeService.theme() !== 'dark'"`.
      - System: Icon `pi pi-desktop`, `[ariaLabel]="'common.theme.system' | transloco"`, `[outlined]="themeService.theme() !== 'system'"`.
    - **Bộ nút Language**: Gồm 2 nút bấm nhỏ chuyển đổi ngôn ngữ, sử dụng PrimeNG Button với các component inputs trực tiếp (`[rounded]="true"`, `size="small"`, `[outlined]="languageService.currentLang() !== 'lang'"`):
      - Nút Tiếng Việt: `[label]="'common.language.viShort' | transloco"`, `[ariaLabel]="'common.language.vi' | transloco"`, `[outlined]="languageService.currentLang() !== 'vi'"`.
      - Nút English: `[label]="'common.language.enShort' | transloco"`, `[ariaLabel]="'common.language.en' | transloco"`, `[outlined]="languageService.currentLang() !== 'en'"`.
    - **Lưu ý cấu trúc Layout và i18n**: Trong `app-layout.html`, `<p-toast />` và `<router-outlet />` nằm ở cấp root, hoàn toàn nằm ngoài mọi directive `*transloco`. Binding nhãn trong template header dùng pipe `| transloco` (hoặc bọc cục bộ trong `#start`/`#end`), đảm bảo toast lỗi dự phòng và outlet luôn hiển thị ngay cả khi từ điển chưa nạp xong hoặc nạp lỗi.
    - **Phương án dự phòng khi đo ở 375px bị tràn:** Container `#end` đã cấu hình `flex-wrap` để tự động xuống dòng trong trường hợp diện tích chiều ngang hẹp. Nếu sau khi wrap mà header vẫn tràn toạ độ x ở 375px (`scrollWidth > clientWidth` hoặc phần tử con có `rect.right > 375`), agent phải **DỪNG và HỎI** người dùng/navigator thay vì tự ý xoá bớt nút hoặc đổi font size.
  - Chạy `evaluate_script` đo `getBoundingClientRect()` cho mọi phần tử trong header: xác nhận `rect.left >= 0 && rect.right <= 375`.
  - Đo `document.documentElement.scrollWidth <= document.documentElement.clientWidth` là `true` (không tràn ngang).
  - Bấm nút hiển thị Toast -> chạy `evaluate_script` đo `getBoundingClientRect()` của phần tử `.p-toast-message`: xác nhận `rect.left >= 0 && rect.right <= 375` (nhờ cấu hình `[breakpoints]="{ '420px': { width: 'calc(100vw - 2rem)', right: '1rem', left: '1rem' } }"`, toast co lại gọn trong viewport 375px, không bị tràn toạ độ x âm sang bên trái). Lưu ảnh: `browser-b5-07-viewport-375px-toast.png`.
- **Kịch bản 8 (Đổi theme):** Bấm nút "Tối" -> `<html>` có class `app-dark`, giao diện chuyển sang dark mode. Bấm "Sáng" -> class `app-dark` được gỡ bỏ. Lưu ảnh: `browser-b5-08-theme-dark.png`.
- **Kịch bản 9 (Kiểm tra console):** Gọi `list_console_messages` toàn bộ phiên, ghi nhận tool call và `pageId`, xác nhận 0 error, 0 warning (không chép kết quả console thành file bằng Write theo đúng `testing.md`).

### Rủi ro:

1. **Bundle initial của `main.js`:**
   - Dời trang mẫu Bước 4 (với các component PrimeNG nặng như `Select` và virtual scroller) sang route lazy `/demo` dự kiến sẽ làm giảm kích thước bundle initial của `main.js` so với baseline Bước 4 (776.41 kB raw).
   - Tuy nhiên, nếu sau khi build thực tế kích thước initial không giảm so với 776.41 kB, agent phải **DỪNG và HỎI** người dùng/navigator; tuyệt đối không tự ý điều chỉnh hay nới lỏng ngưỡng budget đã duyệt (900 kB cảnh báo / 1.2 MB lỗi).
   - Kế hoạch sẽ báo cáo chi tiết kích thước của các chunk lazy: `demo`, `landing`, `not-found`.
2. **Lần tải đầu tiên và race condition trong i18n:**
   - Khi ứng dụng vừa khởi động, router kích hoạt `TitleStrategy.updateTitle` trước khi file từ điển `vi.json` được nạp xong. Nếu gọi `translate()` đồng bộ, Transloco sẽ trả về key thô và bắn cảnh báo ra console.
   - *Biện pháp giải quyết:* `AppTitleStrategy` sử dụng luồng phản ứng `switchMap` + `selectTranslate()`. Transloco sẽ tự động chờ từ điển nạp xong mới phát ra giá trị và tự động cập nhật khi đổi ngôn ngữ. Menubar sử dụng `translateObjectSignal('nav')` với giá trị khởi tạo `{}` an toàn, không gây cảnh báo.
3. **Ranh giới tầng `eslint.config.mjs`:**
   - Tầng `features` bị cấm nghiêm ngặt không được import bất kỳ thứ gì từ `@layout/*`.
   - Tầng `shared` cấm import `@api/*`. Tầng `core` không import `features` hay `layout`.
   - Các trang feature (`Landing`, `Demo`, `NotFound`) chỉ được kết nối với Layout thông qua Angular Router (`<router-outlet />`).

### Giả định:

1. Không thêm bất kỳ package npm mới nào. Toàn bộ thư viện cần thiết (`@angular/*`, `primeng@21.1.10`, `@jsverse/transloco@8.4.0`, `primeicons@7.0.0`) đã có sẵn trong `package.json` từ Bước 4.
2. Port 4200 khả dụng cho dev server khi kiểm chứng trình duyệt.

## Quyết định chờ người dùng phê duyệt (Consolidated Pending Decisions)

Dưới đây là các quyết định thiết kế cho Bước 5 được tổng hợp tường minh kèm phương án và đánh đổi để người dùng và navigator xem xét:

1. **Danh sách Route cụ thể trong `ROUTES_REGISTRY`:**
   - `home`: `path: ''`, `router: '/'`, `title: 'nav.home'`, `displayInNav: true` (Landing page công khai).
   - `demo`: `path: 'demo'`, `router: '/demo'`, `title: 'nav.demo'`, `displayInNav: true` (Trang mẫu PrimeNG/i18n chuyển từ Bước 4, nạp lazy). Đề xuất giữ trong menu ở giai đoạn scaffold; sẽ gỡ khỏi menu khi có các trang nghiệp vụ thật.
   - `notFound`: `path: '404'`, `router: '/404'`, `title: 'nav.notFound'`, `displayInNav: false` (Trang 404).
2. **Cơ chế xử lý route không tồn tại (404):**
   - *Phương án A (Đề xuất):* Chuyển hướng wildcard `**` về route 404 (`redirectTo: ROUTES_REGISTRY.notFound.router`).
     - *Ưu điểm:* Registry là nguồn sự thật duy nhất cho mọi URL; đồng nhất URL trên thanh địa chỉ thành `/404`; cho phép các service/guard/interceptor sau này có thể tái sử dụng để điều hướng về `/404` khi API trả về Not Found.
     - *Đánh đổi:* URL người dùng gõ sai sẽ bị thay thế trên thanh địa chỉ thành `/404` thay vì giữ nguyên URL sai.
   - *Phương án B:* Giữ nguyên URL người dùng gõ sai và render trực tiếp `NotFound` component tại wildcard `path: '**'`.
     - *Ưu điểm:* Người dùng nhìn thấy rõ URL sai họ vừa nhập.
     - *Đánh đổi:* Không có URL `/404` tường minh trong registry; việc điều hướng lập trình từ code nghiệp vụ khi gặp lỗi 404 sẽ cần cấu hình phụ.
3. **Lựa chọn Component Menu:**
   - Đề xuất: Dùng `Menubar` của PrimeNG 21.1.10, import class standalone `Menubar` từ `primeng/menubar`.
4. **Cấu hình router `withComponentInputBinding`:**
   - Đề xuất: Không bật `withComponentInputBinding` ở Bước 5 vì toàn bộ các route công khai hiện tại không có route params, tuân thủ nguyên tắc không tạo cấu hình thừa khi chưa có nhu cầu.
5. **Định dạng Title và i18n:**
   - Đề xuất: Dùng template i18n có tham số `common.title.withPage` = `"{{page}} - {{brand}}"` (áp dụng cho cả `vi.json` và `en.json`), lấy tên brand từ `common.brand.name`. Tránh việc tự ghép chuỗi thủ công trong mã nguồn TypeScript theo đúng `.rules/i18n.md`.
6. **Semantics và ràng buộc bảo vệ trong ADR-FE-004:**
   - Metadata link: bắt buộc có cả `router` và `path`. Metadata group: có `child` khác rỗng, không có `router`. Nút có `router` và có `child` nhưng mọi con ẩn vẫn hiển thị như link lá.
   - `routeFor`: từ chối nghiêm ngặt (throw Error) nếu gặp `protected !== false`, có `role` (kể cả `[]`), thiếu `path`/`title`, hoặc có `child`. Options chỉ nhận `{ loadComponent }` và không spread options.

## Cổng review và duyệt (navigator + người dùng)

- **Navigator review:** **TRẢ LẠI r1** (2026-10-04) — xem "Nhận xét navigator — r1" cuối mục này. Giữ DRAFT, chưa sửa code.
- **Snapshot navigator trước approval:** COMPLETE — `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\snapshots\2026-10-04-step5-plan-r1`; manifest SHA-256 `6718CD5E491A024376DDE2B501F83B3B83DDB5A7438042158E4C4995FB9278CF`.
- **SHA-256 file plan nằm trong snapshot:** `76F25777CD6FD54418DFA95E497197E338BE1A2ED42B2862F6136802DB6AD764` (bản r1 trước khi navigator ghi nhận xét). Snapshot r1 không cấp quyền triển khai cho bản sửa sau.
- **Navigator review r2:** **TRẢ LẠI r2** (2026-10-04) — xem "Nhận xét navigator — r2". Giữ DRAFT, chưa sửa code.
- **Snapshot navigator r2:** COMPLETE — `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\snapshots\2026-10-04-step5-plan-r2`; manifest SHA-256 `57FB775CBCDAD5A0AFB4D0123B31F71360ED54AF48C7A0A9CD76E79D977B004F`; plan r2 trong snapshot `D2F218590FAFB1393D4A55E7472246509680D7B4C2076FF205108B418C11F0A8` (bản trước khi navigator ghi nhận xét r2). Snapshot r2 không cấp quyền triển khai cho bản sửa sau.
- **Navigator review r3:** **TRẢ LẠI r3 để sửa nhỏ** (2026-10-04) — xem "Nhận xét navigator — r3". Giữ DRAFT, chưa sửa code.
- **Snapshot navigator r3:** COMPLETE — `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\snapshots\2026-10-04-step5-plan-r3`; manifest SHA-256 `F281B1404BE4E37D85D061726914524E0879D5EA9E29D6FB10CA50B5C2142B80`; plan r3 trong snapshot `4C347267280509BDDC1EB5A6AD111C5648B74093C41F5D6252012118894364C2` (bản trước khi navigator ghi nhận xét r3). Snapshot r3 không cấp quyền triển khai cho bản sửa sau.
- **Navigator review r4:** **ĐỦ ĐIỀU KIỆN TRÌNH DUYỆT** (2026-10-04), kèm 2 làm rõ khi triển khai — xem "Nhận xét navigator — r4". Chưa phải approval; chờ người dùng duyệt.
- **Snapshot navigator r4 (trước approval):** COMPLETE — `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\snapshots\2026-10-04-step5-plan-r4`; manifest SHA-256 `393F64E58134104DB5C5F81E720D87F6950734FFC79187D88AAB621CEC00E23A`; plan r4 trong snapshot `E7AE465B8AD6C10C101F7E60545E11F32F6F50F429D0B7E061A51F817C293170` (bản trước khi navigator ghi nhận xét r4).
- **Người dùng duyệt r4:** **ĐÃ DUYỆT** 2026-10-04 16:54 +07:00. Navigator ghi theo câu trả lời của người dùng trong phiên
  navigator.
  - Bản được duyệt: plan r4 ở snapshot r4 bên trên, cộng "Nhận xét navigator — r4" và 2 làm rõ trong đó.
  - Quyết định của người dùng (đều là phương án navigator đề xuất):
    1. Danh sách route: `home` `''`, `demo` `'demo'` (hiện trong menu), `notFound` `'404'` (không hiện trong menu);
       mọi nút `protected: false`, không `role`.
    2. URL không tồn tại: wildcard `**` chuyển hướng về `ROUTES_REGISTRY.notFound.router` (phương án A).
    3. Header như plan: nút theme dạng icon, nút ngôn ngữ `VI`/`EN`, nút đang chọn tô đặc (`[outlined]` cho nút không
       chọn), chữ "Giao diện:"/"Ngôn ngữ:" chỉ ẩn ở màn hẹp, `flex-wrap` khi tràn (vẫn tràn thì DỪNG hỏi).
    4. Duyệt phần còn lại của mục "Quyết định chờ người dùng phê duyệt": `Menubar` của PrimeNG 21.1.10; không bật
       `withComponentInputBinding`; title `common.title.withPage` = `{{page}} - {{brand}}`; semantics ADR-FE-004 ở mục 6
       của phần đó.
- **Phạm vi quyết định được duyệt:**
  - Không thêm package, không đổi `angular.json`/`package.json`/lockfile/budget.
  - Không guard, không auth/role thật, không trang login/admin, không `toUrl`.
  - Code và test theo Execution Plan r4, kèm 2 làm rõ của navigator.
- **Mốc trước triển khai:** snapshot `2026-10-04-step5-approved`, navigator chụp ngay sau khi ghi lời duyệt này. Thay đổi
  scope hoặc Execution Plan sau mốc này phải ghi Issues và quay lại review. Ngoại lệ duy nhất: agent sửa chữ trong plan
  theo 2 làm rõ r4.

### Nhận xét navigator — r1, 2026-10-04

**Kết luận: TRẢ LẠI r1 để sửa plan (r2).** Giữ DRAFT; chưa sửa code. Nhận xét này không cấp approval.

Đã kiểm:

- Diff `2026-10-04-step4-rules-sync` → `2026-10-04-step5-plan-r1`: chỉ thêm plan này và 6 log `p01`–`p06`; không file code nào đổi.
- Transcript `11e925c0…` (13:02–13:20):
  - Dòng Session 13:02 lấy từ `Get-Date`.
  - 6 lần gọi wrapper khớp 6 log, đều `EXIT_CODE=0`.
  - Đoạn trích trong "Kết quả cuối" khớp log: initial 776.41 kB; 6 file, 36 test.
- MCP gọi thật:
  - `get_component` (Menubar: 15 props, 5 templates, có section `router`);
  - `get_component_import` (trả `MenubarModule`);
  - `get_example` section `router`: lần đầu lỗi vì thiếu `variant`, lần hai được.
- `.d.ts` của Menubar: `Menubar` là standalone (cờ trong `ɵcmp` là `true`), file export cả `Menubar` và `MenubarModule`. Khớp plan.
- File đã đọc thật:
  - các rule/ADR trong danh sách; plan Bước 4 dòng 1060–1139;
  - `app.ts`, `app.html`, `app.routes.ts`, `app.config.ts`, `app.spec.ts`, `app.config.spec.ts`, `index.html`;
  - `language.service.ts`, `theme.service.ts`, `vi.json`, `en.json`, `eslint.config.mjs`.
  - `AGENTS.md`/`CLAUDE.md` được nạp tự động.
- Hướng đúng:
  - registry `satisfies`, mọi nút `protected: false`;
  - không `toUrl`, không `withComponentInputBinding`; lazy `loadComponent`;
  - một `<p-toast />` ở layout; `TitleStrategy` ở `core/i18n/`;
  - không thêm package.

Cần sửa trong r2:

1. **Thiếu test nối registry với `app.routes.ts` thật** (`routing.md` › "Kiểm chứng" ý 3–5; prompt: "Test import registry/routes thật").
   - Thêm `app.routes.spec.ts` import `routes` thật:
     - mỗi nút registry có `path` xuất hiện đúng một lần;
     - `data.routeItem` là chính nút đó; `path`/`title` trùng registry;
     - route kỹ thuật duy nhất là wildcard.
   - Điều hướng thật bằng `RouterTestingHarness` (`@angular/router/testing`):
     - `/` → Landing;
     - `/demo` → Demo, nạp lazy;
     - URL lạ → 404 (assert `router.url`);
     - nút về trang chủ có `href` bằng `ROUTES_REGISTRY.home.router`.
   - Repo này chưa từng chạy `import()` lazy trong `@angular/build:unit-test`. Thử sớm; không chạy được thì ghi Issues và
     DỪNG, không thay bằng route eager chép trong spec.
2. **Invariant registry thiếu kiểm `router` ↔ `path`** (`routing.md` ý 1).
   - Thêm: `router` bằng `'/'` ghép các `path` cha/con khác rỗng. Duyệt đệ quy qua `child`, dù hiện chưa có nút con.
   - Bỏ ý "test kiểm `satisfies`": compiler kiểm `satisfies` khi build; không có assertion runtime nào làm được việc này.
   - Định nghĩa theo metadata:
     - link: có `router` và `path`;
     - group: có `child`, không có `router`;
     - nút không có cả hai: sai.
3. **`routeFor` cần chặn chặt hơn, và nêu kiểu `options`.**
   - Từ chối (throw) khi:
     - `protected !== false` (thiếu cờ cũng từ chối);
     - có `role`, kể cả mảng rỗng;
     - thiếu `path` hoặc `title`;
     - có `child`: Bước 5 không hỗ trợ; không được bỏ con im lặng.
   - Kiểu `options` chỉ có thứ Bước 5 dùng (`loadComponent`). Code lấy đúng field cho phép, không spread cả `options`, để
     `canActivate`/`canMatch`/`redirectTo`/`path`/`title`/`data` không lọt vào route.
   - Lint cấm `as` (trừ `as const`) và `@ts-expect-error` (`eslint.config.mjs` dòng 74–90). Test runtime truyền
     `options` qua một biến (không phải object literal) có các field cấm, rồi assert route sinh ra không có chúng.
4. **Chưa ánh xạ đủ 8 test của `app.spec.ts`.**
   - Thêm bảng: test cũ → file và tên test mới.
   - Test "should re-render DOM texts when language changes…" assert cả header (`Giao diện:` → `Theme:`) lẫn trang mẫu.
     Tách phần header sang `app-layout.spec.ts`, phần trang mẫu sang `demo.spec.ts`; giữ nguyên assertion.
   - Không xoá assertion nào.
   - Layout spec nên kiểm hành vi thật thay vì chỉ spy service: class `app-dark` trên `<html>`, `html lang`, nhãn đổi theo
     ngôn ngữ.
5. **`Menubar` gọi `window.matchMedia` khi khởi tạo** (`primeng-menubar.mjs` dòng 788–789, 872–876).
   - jsdom 28.1.0 không có hàm này (không thấy trong `node_modules/jsdom/lib`); repo không có file setup test.
   - Spec render Menubar (`app-layout.spec.ts`, `app.spec.ts`) sẽ lỗi `TypeError`.
   - Nêu cách stub trong spec, có restore, như `theme.service.spec.ts`. Không sửa code chạy thật để né.
6. **Menu: cách dịch label, và các ca group/link.**
   - Nêu cách lấy label; không gọi `translate()` đồng bộ trong `computed`.
     - `translateSignal`/`translateObjectSignal` an toàn: `initialValue` là `''`/`{}`, rồi chờ `selectTranslate`
       (Transloco dòng 1636–1676).
     - Trước khi file dịch nạp xong thì label rỗng, không hiện key thô.
   - Thêm unit test:
     - label đổi vi → en mà không tạo lại component;
     - lần tải đầu không có `Missing translation` (spy `console.warn` như test tên thành phố ở Bước 4).
   - Thêm ca còn thiếu (`routing.md` › "Menu công khai"): nút có `router` và có `child`, nhưng mọi con đều ẩn → vẫn là
     link, không bị ẩn, không sinh `items: []`.
   - `routerLinkActiveOptions` mặc định là `{ exact: false }` (`primeng-menubar.mjs` dòng 330–331), nên `home` (`/`) sáng ở
     mọi trang.
     - Đặt `{ exact: true }` cho `home` (hoặc cho mọi link).
     - Kiểm trên trình duyệt: ở `/demo` chỉ mục Trang mẫu có class `p-menubar-item-link-active`.
7. **`AppTitleStrategy`: nêu cơ chế cụ thể.**
   - Hướng hợp lý:
     - `updateTitle` đẩy key (`buildTitle(snapshot)`) vào một luồng; `switchMap` sang `selectTranslate(key)`.
     - Không truyền `lang` thì `selectTranslate` tự chờ `load()` và phát lại khi `langChanges$` đổi (Transloco dòng 664–670).
     - Navigation mới huỷ luồng của navigation cũ.
   - Tên ứng dụng lấy từ key `common.brand.name` (cùng nguồn với header), không viết cứng.
   - `${pageTitle} - ${brand}` là ghép chuỗi; `i18n.md` yêu cầu dùng tham số.
     - Đề xuất key có tham số, vd. `common.title.withPage` = `{{page}} - {{brand}}` ở cả vi/en.
     - Hoặc nêu lý do giữ ghép chuỗi để người dùng quyết.
   - Test qua router thật (`RouterTestingHarness` + `routes` thật + Transloco nạp qua `HttpTestingController` như
     `app.spec.ts`), không mock `RouterStateSnapshot`. Các ca:
     - điều hướng trước khi `vi.json` nạp: không có cảnh báo; title đúng sau khi flush;
     - điều hướng `/demo` rồi `/` trước khi flush: title là của `/`, không bị luồng cũ ghi đè;
     - đổi sang `en`, không điều hướng: title tiếng Anh;
     - route không có title: chỉ tên ứng dụng (nếu giữ ca này).
   - `<title>` tĩnh `HQSCare Web` trong `index.html` phải trùng giá trị `common.brand.name`.
8. **Header ở 375px chưa có thiết kế.**
   - Header hiện có: brand, "Giao diện:" + 3 nút, "Ngôn ngữ:" + 2 nút. Thêm Menubar (chuyển sang nút hamburger dưới
     `breakpoint` mặc định `960px`, dòng 702).
   - Nêu cụ thể:
     - phần nào xuống dòng, ẩn chữ hay thu thành nút icon;
     - nhãn trợ năng giữ thế nào (key i18n);
     - có dùng template `start`/`end` của Menubar không.
   - Kiểm 375px bằng `getBoundingClientRect()`: mọi phần tử của header nằm trong `[0, innerWidth]`. `scrollWidth` không đủ.
   - Toast:
     - token `toast.width` của Aura là `25rem` (400px), rộng hơn viewport 375px;
     - toast neo bên phải nên phần tràn nằm bên trái (x âm), `scrollWidth` không đo được;
     - kiểm toast ở 375px nằm trong viewport; tràn thì dùng input `breakpoints` của `Toast` (có trong
       `primeng-toast.d.ts`).
   - Thương hiệu đang là `<h1>` trong header. Đề xuất mỗi trang (Landing, 404, Demo) có một `<h1>` riêng; thương hiệu
     trong header không dùng `<h1>`.
9. **URL viết tay.**
   - Wildcard `redirectTo: '/404'` phải lấy `ROUTES_REGISTRY.notFound.router`.
   - Nút "Về trang chủ" phải lấy `ROUTES_REGISTRY.home.router`.
   - Thêm vào DoD: không có URL nội bộ viết tay ngoài registry. Kiểm bằng lệnh tìm kiếm có log, và test `href` lấy từ
     registry.
10. **Mutation chưa phủ chỗ quan trọng.** Giữ M2, M3, M5. Sửa/thêm:
    - M1: đổi `demo.router` thành `'/demos'` (lệch `path`). Bản r1 đặt `home.protected = true` thì `routeFor` throw ngay
      khi import `app.routes.ts`; các spec khác đỏ vì lỗi nạp module, không do assertion.
    - Bỏ nhánh từ chối `protected`/`role` trong `route-for.ts` → `route-for.spec.ts` đỏ.
    - Bỏ nối registry: viết tay route `demo` trong `app.routes.ts` (`{ path: 'demo', loadComponent }`) →
      `app.routes.spec.ts` đỏ (`routing.md` › "Kiểm chứng" ý 5).
    - Title chỉ dịch một lần, không theo đổi ngôn ngữ → ca đổi `en` đỏ. M4 "bỏ brand" chỉ kiểm định dạng; giữ hay bỏ
      tuỳ plan.
    - Mỗi ca: SHA-256 trước khi phá và sau khi khôi phục; một log RED, một log GREEN.
11. **Kiểm trình duyệt còn thiếu ca.**
    - Kịch bản 1: xoá storage **trước** khi app chạy (mở trang → `localStorage.clear()` → tải lại), đúng `testing.md` ý 8.
    - Thêm: lưu `app.lang=en`, rồi mở thẳng `/demo` (deep link, tải mới) → menu và title tiếng Anh ngay lần tải đầu;
      console sạch.
    - Thêm: title trang 404 khi đang `en`; mục menu đang chọn (ý 6); toast ở 375px (ý 8).
    - `list_console_messages`: ghi tool call và pageId; không chép kết quả console thành file bằng Write.
12. **Bundle.**
    - Rủi ro 1 viết "chắc chắn sẽ làm giảm" nhưng chưa có số đo. Ghi là dự kiến.
    - Initial không giảm so với 776.41 kB thì DỪNG hỏi.
    - Báo cả kích thước chunk lazy của `demo`, `landing`, `not-found`.
13. **Sửa Rollback Point.**
    - `validation\2026-10-04-step4-review-r3\` là thư mục log của navigator, không phải snapshot.
    - Manifest `EE3124D3…` thuộc `snapshots\2026-10-04-step4-review-r3`, bản trước DONE và trước khi đồng bộ rule.
    - Ghi: điểm khôi phục là snapshot navigator ghi ở mục "Cổng review và duyệt". Không tự ghép đường dẫn với hash.
14. **Nhỏ:**
    - Component tạo bằng `ng generate component … --style none` (`angular.md` › "Đặt tên file", `styling.md`); liệt kê
      lệnh.
    - "Rule đã đọc" thêm các file code đã đọc (prompt yêu cầu). Cần dùng `transloco-http.loader.ts`, `app-preset.ts` thì
      đọc trước.
    - Mô tả ngắn nội dung Landing (key `landing.*`). Không thêm nội dung giả hay tính năng chưa có API.

Quyết định chờ người dùng (navigator đề xuất, chưa duyệt; trình lại ở r2):

- **Danh sách route:** `home` `''`; `demo` `'demo'` (hiện trong menu, tên "Trang mẫu" / "Demo Showcase"); `notFound`
  `'404'` (không hiện trong menu). Navigator đề xuất giữ; bỏ `demo` khỏi menu khi có trang thật.
- **404:** chuyển hướng `**` → `/404` (URL người dùng gõ bị thay bằng `/404`), hay hiện trang 404 ngay tại URL đó.
  Navigator đề xuất giữ chuyển hướng: registry đồng nhất, và sau này điều hướng tới `/404` được khi API báo không tìm thấy.
  Ghi rõ đánh đổi trong plan.
- **Menu:** `Menubar` của PrimeNG 21.1.10, import class standalone `Menubar`.
- **`withComponentInputBinding`:** không bật, vì chưa có route param.
- **Định dạng title** (ý 7) và **semantics ADR-FE-004** (định nghĩa group/link, luật của `routeFor` ở ý 2–3).

### Nhận xét navigator — r2, 2026-10-04

**Kết luận: TRẢ LẠI r2 để sửa (r3).** Giữ DRAFT; chưa sửa code. Phần lớn 14 ý r1 đã sửa đúng; còn các điểm dưới.
Nhận xét này không cấp approval.

Đã kiểm:

- Diff `2026-10-04-step5-plan-r1` → `2026-10-04-step5-plan-r2`: chỉ đổi plan này và thêm log `p07`; không file code nào đổi.
- Transcript `11e925c0…` (14:11–14:18):
  - Dòng Session r2 14:11 lấy từ `Get-Date`. Sửa bằng Edit từng chỗ.
  - Phiên agent bị nén ngữ cảnh lúc 14:13 (trước các lần sửa) và 14:18.
  - `p07` khớp lần gọi wrapper. `.sdd/**` nằm trong `.prettierignore`, nên `p07` không kiểm file plan.
- Đạt so với r1: ý 1, 3, 4, 5, 6, 7, 9, 11, 12; mục "Quyết định chờ người dùng phê duyệt" có đủ phương án và đánh đổi.
- Navigator kiểm thêm cấu hình toast đề xuất:
  - toast `top-right` đặt inline `right: 20px` (`primeng-toast.mjs` dòng 23–27);
  - `breakpoints` sinh CSS kèm `!important` (dòng 631–634), nên đè được style inline. Cấu hình đề xuất hợp lý.

Cần sửa trong r3:

1. **Ghi "đã đọc" cho file không tồn tại.**
   - Mục "Mã nguồn và cấu hình hiện có đã đọc" có `src/app/core/i18n/i18n-date.pipe.ts` và `i18n-decimal.pipe.ts`.
     Repo không có hai file này: `core/i18n/` chỉ có `language.service.ts`, `transloco-http.loader.ts` và các spec.
   - Transcript không có lần đọc nào. Hai tên này xuất hiện lần đầu trong chính lệnh Edit lúc 14:14, ngay sau khi phiên bị
     nén. Xoá.
   - Mục "đã kiểm tra trực tiếp trong `node_modules/`" ghi cả các dữ kiện agent chưa đọc trong phiên:
     Transloco dòng 1636–1676, token `toast.width` của Aura, jsdom không có `matchMedia`.
     - Các dữ kiện này đúng (navigator đã kiểm).
     - Nguồn phải ghi là "nhận xét navigator r1", không phải "agent đã kiểm".
2. **Nội dung Landing sai, và do agent tự đặt.**
   - Plan mô tả hệ thống là "chăm sóc và quản lý chất lượng dịch vụ y tế" / "Healthcare Quality & Service Care Management
     System".
   - Theo PRD, HQSCare là hệ thống quản lý chăm sóc cây trồng cho vườn Hòa Quả Sơn, không phải y tế.
   - Bước 5 chưa làm theo PRD (`CLAUDE.md`). Landing chỉ có lời chào trung tính và tên thương hiệu
     (`common.brand.name`): không mô tả nghiệp vụ, không tự diễn giải tên viết tắt.
   - Câu giới thiệu chính thức, nếu cần, do người dùng quyết.
3. **Rollback Point vẫn sai.**
   - r2 ghi: snapshot "được ghi nhận tại mục Cổng review" là `…\snapshots\2026-10-04-step4-review-r3` (`EE3124D3…`).
   - Mục Cổng review không ghi r3. r3 là bản trước khi Bước 4 DONE và trước khi đồng bộ rule. Khôi phục về đó sẽ mất
     plan Bước 4 đã DONE và rule mới.
   - Ghi đúng: "snapshot navigator mới nhất ở mục Cổng review và duyệt; bản được duyệt sẽ ghi ở đó". Không chép đường dẫn
     hay hash nào khác.
4. **Mutation:**
   - **M4 sẽ lỗi kiểu, không đỏ do assertion.**
     - Plan viết `loadComponent: () => import('./features/demo/demo')`. `Route.loadComponent` chỉ nhận `Type` hoặc
       `{ default: Type }` (`@angular/router/types/_router_module-chunk.d.ts` dòng 1890, 2269).
     - Navigator thử bằng tsc 5.9.3 của repo, trên file tạm ngoài repo: dạng này lỗi TS2322 khi `Demo` là export có tên;
       dạng `.then((m) => m.Demo)` qua.
     - Lỗi kiểu làm test đỏ vì build, không phải do assertion (`testing.md` › RED → restore → GREEN).
     - Viết: `{ path: 'demo', loadComponent: () => import('@features/demo/demo').then((m) => m.Demo) }`.
   - **M2 dùng `as`.**
     - `(options as Record<string, unknown>)` bị lint cấm. tsc 5.9.3 báo TS2352 nếu `RouteForOptions` là interface;
       chỉ qua nếu là type alias.
     - Dùng mutation không cần cast, đúng lỗi mà rule muốn chặn: trả route với `...options` đặt **sau** các field lấy từ
       registry. Test truyền options qua biến phải đỏ.
   - **r2 bỏ mất 2 mutation của r1:**
     - menu group/link (prompt Bước 5 yêu cầu có mutation cho menu);
     - wiring `TitleStrategy` trong `app.config.ts`.
     Thêm lại cả hai; DoD và Bước 10 đổi thành 7 ca.
5. **Invariant đệ quy tính sai khi có nút con.**
   - Công thức `parentRouter === '' ? '/' + item.path : parentRouter + '/' + item.path` dựa vào `router` của nút cha:
     - cha `home` (`/`) có con `x` → ra `//x`; đúng là `/x`;
     - con `path: ''` dưới `/demo` → ra `/demo/`; đúng là `/demo`;
     - group không có `router` → con không có gốc để ghép. Con `users` dưới group `path: 'admin'` phải là `/admin/users`.
   - Tính từ danh sách `path` của các nút tổ tiên, bỏ đoạn rỗng:
     `'/' + [...ancestorPaths, item.path].filter((p) => p !== '').join('/')`.
   - Registry thật chưa có nút con, nên nhánh đệ quy chưa từng chạy. Thêm 2 fixture lồng nhau: một cây đúng phải qua, một
     cây sai phải đỏ.
6. **Menu:**
   - Nói rõ `translateObjectSignal('nav')` gọi ở đâu.
     - Hàm này cần injection context: đặt ở field của `AppLayout`.
     - `menu-builder.ts` là hàm thuần, nhận registry và từ điển nhãn.
     - Test đổi nhãn vi → en và test không cảnh báo ở lần tải đầu đặt trong `app-layout.spec.ts`; `menu-builder.spec.ts`
       test cấu trúc.
   - Nếu builder tra nhãn bằng khoá đã bỏ tiền tố `nav.`: invariant registry phải assert mọi `title` bắt đầu bằng `nav.`
     (quy ước `i18n.md`). Nếu không, một title ngoài `nav.*` thành nhãn rỗng mà không ai biết.
   - Ca registry thật dùng `ROUTES_REGISTRY` thật: `home`, `demo` có `routerLink` bằng `router` trong registry, `notFound`
     không có trong menu. Fixture chỉ dùng cho ca group.
7. **Header ở 375px vẫn chưa có thiết kế.**
   - "Theme, Language dạng nhỏ/icon sắp xếp responsive" chưa đủ để duyệt.
   - Ghi cấu trúc và class dự kiến:
     - phần nào xuống dòng hay ẩn ở màn hẹp;
     - nút theme/ngôn ngữ còn chữ hay chỉ icon (icon nào, `aria-label` dùng key nào);
     - Menubar có dùng template `start`/`end` không.
   - Giữ chữ "Giao diện:"/"Ngôn ngữ:" trong DOM (có thể `sr-only` ở màn hẹp) để assertion 7a còn nghĩa. Nếu bỏ, ghi
     assertion thay thế vào bảng ánh xạ.
8. **Nhỏ:**
   - Stub `matchMedia`:
     - jsdom không có hàm này, nên `originalMatchMedia` là `undefined` và `if (originalMatchMedia)` không khôi phục gì.
       Stub còn sống sang test sau.
     - Dùng `vi.stubGlobal('matchMedia', …)` + `vi.unstubAllGlobals()` trong `afterEach`, hoặc xoá thuộc tính khi bản gốc
       không có.
     - Mẫu ở `theme.service.spec.ts` cũng mắc lỗi này. Không sửa file đó trong Bước 5 nếu chưa được duyệt.
   - Lệnh tạo component:
     - không dùng `npx`; dùng `npm.cmd run ng -- generate component …` (script `ng` có sẵn trong `package.json`);
     - bỏ phương án "hoặc tạo file trực tiếp" (`angular.md`: sinh bằng `ng generate`);
     - `AppLayout` đặt ở `src/app/layout/app-layout.ts` (không thư mục con) thì cần `--flat`;
     - liệt kê từng lệnh.
   - DoD "không có URL nội bộ viết tay": thêm vào Bước 9 một lệnh tìm kiếm có log. Vd. tìm `routerLink="/`,
     `navigateByUrl('/`, `redirectTo: '/`, `'/demo'`, `'/404'` trong `src/app`, trừ registry và spec.
   - Ca `protected: null`, `path: null` hay `path` không phải chuỗi không tạo được nếu không cast (strict null, lint cấm
     `as`). Bỏ; chỉ test `undefined` và `true`.
   - Test options cấm: biến thử phải có đủ `path`, `title`, `data`, `canActivate`, `canMatch`, `redirectTo`; assert từng
     field.

Quyết định chờ người dùng: mục "Quyết định chờ người dùng phê duyệt" của r2 đã đủ phương án và đánh đổi. Navigator sẽ
trình người dùng chốt khi plan đạt.

### Nhận xét navigator — r3, 2026-10-04

**Kết luận: TRẢ LẠI r3 để sửa nhỏ (r4).** Thiết kế và test strategy đã đủ; còn lỗi cụ thể ở lệnh, đường dẫn và key i18n.
Giữ DRAFT; chưa sửa code. Nhận xét này không cấp approval.

Đã kiểm:

- Diff `2026-10-04-step5-plan-r2` → `2026-10-04-step5-plan-r3`: chỉ đổi plan này và thêm log `p08`; không file code nào đổi.
- Transcript `11e925c0…` (14:50–15:30):
  - Dòng Session r3 14:50 lấy từ `Get-Date`.
  - Phiên agent bị nén ngữ cảnh lúc 15:28, giữa các lần sửa.
  - Một lần gọi wrapper, khớp `p08`.
- Đạt so với r2:
  - ý 1: bỏ 2 file không tồn tại; ghi nguồn "nhận xét navigator" cho dữ kiện lấy từ navigator;
  - ý 3: Rollback Point;
  - ý 4: 7 mutation; M2 và M4 không cần cast, biên dịch được;
  - ý 5: công thức tính theo `path` tổ tiên, có 2 fixture;
  - ý 6: menu;
  - ý 8: `vi.stubGlobal`, bỏ ca `null`, test options cấm đủ field.

Cần sửa trong r4:

1. **Lệnh tìm URL viết tay (`p08`) báo PASS giả.**
   - Lệnh chạy qua wrapper bằng `powershell.exe -Command "…"`. PowerShell 5.1 bỏ dấu `"` khi truyền tham số sang exe, nên
     process con nhận `routerLink=/` thay vì `routerLink="/`. Navigator thử `& { Write-Output 'pattern=[routerLink="/]' }`
     theo cách đó: in ra `pattern=[routerLink=/]`. Cùng bài học ở Bước 3.
   - Navigator chạy lại đúng lệnh của `p08` bằng bản sao wrapper, trên fixture ngoài repo có `<a routerLink="/demo">`:
     vẫn in PASS, `EXIT_CODE=0`. Cùng các pattern đó chạy ngay trong process hiện tại thì bắt được.
   - `p08` chạy khi chưa có code Bước 5, nên dù lệnh đúng cũng không chứng minh được DoD dòng 25.
   - Sửa:
     - không để ký tự `"` trong tham số `-Command`, vd. viết `\x22` trong regex;
     - bắt mọi `routerLink="…"` tĩnh (không có `[ ]`), không chỉ `="/`; thêm `navigate([` có chuỗi và `href="/`;
     - chứng minh detector bằng fixture vi phạm ngoài repo, mỗi pattern một file, ca nào cũng phải đỏ; rồi mới chạy trên
       repo;
     - DoD dẫn log chạy **sau khi code**, không dẫn `p08`. Giữ nguyên `p08`, ghi vào "Failed Attempts".
2. **Lệnh `ng generate` cho feature tạo thừa một cấp thư mục.**
   - Navigator chạy `--dry-run` (không ghi file):
     - `npm.cmd run ng -- generate component features/landing/landing --style none --skip-tests --dry-run` tạo
       `src/app/features/landing/landing/landing.ts`;
     - dạng `features/landing` tạo `src/app/features/landing/landing.ts`, đúng bảng file của plan.
   - Sửa 3 lệnh feature thành `features/landing`, `features/demo`, `features/not-found`. Lệnh
     `layout/app-layout --flat` đã đúng.
3. **Header: key, trạng thái nút, độ rộng.**
   - Các key `app.theme.label|light|dark|system` và `app.language.label|vi|en` không có trong `vi.json`/`en.json`. Key thật
     là `common.theme.*` và `common.language.*` (`vi.json` dòng 6–16). Bước 4 của plan cũng không thêm key `app.*`.
   - Chữ `VI`/`EN` hiển thị cũng phải là key (`i18n.md`: không viết cứng text hiển thị, trừ tên thương hiệu). Vd. thêm
     `common.language.viShort` / `enShort` ở cả hai file.
   - Giữ cách thể hiện mục đang chọn như Bước 4: nút không chọn dùng `[outlined]`. r3 cho cả 3 nút theme cùng
     `styleClass="p-button-sm p-button-text p-button-rounded"`, nên người dùng không thấy theme hay ngôn ngữ nào đang chọn.
   - Dùng input của `Button` (`icon`, `rounded`, `size="small"`, `ariaLabel`, `variant`/`outlined`; có trong
     `primeng-button.d.ts`) thay cho tên class đặt trong `styleClass`.
   - Giữ thẻ `<header>` bọc Menubar: đó là landmark, và assertion 7a dùng `querySelector('header')`.
   - Ở 375px, brand + nút hamburger + 5 nút + padding của Menubar khá sát. Ghi trước phương án dự phòng (vd. cho cụm `#end`
     xuống dòng bằng `flex-wrap`), để khi đo bị tràn thì không phải tự chế cách khác. Cần cách khác thì DỪNG hỏi.
4. **Fixture "cây hợp lệ" sẽ đỏ.**
   - Fixture 1 dùng `title: 'nav.adminUsers'`. Key này không có trong `vi.json`/`en.json`, mà validator kiểm key tồn tại,
     nên cây "đúng" không qua.
   - Group `admin` cũng cần `title` và `protected: false`.
   - Dùng key có thật cho fixture (vd. `nav.home`), hoặc tách: fixture chỉ kiểm cấu trúc, còn kiểm key i18n chỉ chạy trên
     registry thật.
5. **Landing vẫn còn câu mô tả nghiệp vụ.**
   - "Hệ thống quản lý dịch vụ" / "Service Management System" vẫn là mô tả do agent đặt, và không đúng sản phẩm.
   - Bỏ câu này. Landing chỉ có lời chào và liên kết tới Trang mẫu (lấy từ registry). Câu giới thiệu, nếu có, do người
     dùng duyệt sau.

Quyết định chờ người dùng: như r2. Navigator trình người dùng chốt khi plan đạt.

### Nhận xét navigator — r4, 2026-10-04

**Kết luận: ĐỦ ĐIỀU KIỆN TRÌNH DUYỆT**, kèm 2 làm rõ khi triển khai (dưới). Chưa phải approval; chờ người dùng duyệt.

Đã kiểm:

- Diff `2026-10-04-step5-plan-r3` → `2026-10-04-step5-plan-r4`: chỉ đổi plan này; không có log mới, không file code nào đổi.
- Transcript `11e925c0…` (16:02–16:06):
  - Dòng Session r4 16:02 lấy từ `Get-Date`.
  - Có đọc thật `vi.json`, `en.json` và `primeng-button.d.ts`.
  - Phiên agent bị nén ngữ cảnh lúc 16:04.
  - Lúc 16:46 prompt r4 được gửi thêm một lần rồi bị ngắt ngay: chỉ chạy `Get-Date`, không sửa gì. Snapshot r4 chụp sau
    đó (16:46:46).
- Đạt đủ 5 ý r3:
  - detector: không còn `"` trong `-Command` (dùng `\x22`), pattern rộng hơn, 5 fixture vi phạm ngoài repo chạy trước khi
    quét, DoD dẫn log chạy sau khi code, `p08` ghi vào "Failed Attempts";
  - 3 lệnh `ng generate` cho feature tạo đúng đường dẫn;
  - header: key `common.theme.*`/`common.language.*` có thật; thêm `viShort`/`enShort`; dùng input của `Button` (`icon`,
    `rounded`, `size`, `ariaLabel`, `outlined`; có trong `primeng-button.d.ts`); giữ `<header>`; `flex-wrap`, vẫn tràn thì
    DỪNG hỏi;
  - tách kiểm cấu trúc (chạy trên fixture) khỏi kiểm key i18n (chạy trên registry thật);
  - Landing chỉ có lời chào và liên kết Trang mẫu lấy từ registry.

Làm rõ khi triển khai (thuộc phạm vi được duyệt). Trước khi code, agent sửa lại hai chỗ này trong plan bằng Edit và ghi
vào Issues; không đổi gì khác.

1. **`ThemeService` không có `currentTheme()`.** Signal là `theme` (`theme.service.ts` dòng 11; `app.html` hiện dùng
   `themeService.theme()`). Dùng `themeService.theme()`.
2. **`<p-toast />` và `<router-outlet />` phải nằm ngoài mọi `*transloco`.**
   - Plan dùng `t('…')` trong binding của header, tức là directive cấu trúc `*transloco="let t"`.
   - Directive này chỉ tạo view sau khi file dịch nạp xong, và không tạo view nếu nạp lỗi hoàn toàn
     (`jsverse-transloco.mjs` dòng 1236–1292).
   - Nếu toast nằm trong đó: toast báo lỗi dự phòng của Bước 4 (khi không tải được file dịch nào) sẽ không hiện, và trang
     trống cho tới khi file dịch nạp xong.
   - Cách đơn giản: dùng pipe `| transloco` cho binding ở header như Bước 4. Nếu vẫn dùng `*transloco`, chỉ bọc nội dung
     `#start`/`#end`.
   - `app-layout.spec.ts` assert có `p-toast` và `router-outlet` ngay khi `vi.json` chưa flush.

Quyết định chờ người dùng (mục "Quyết định chờ người dùng phê duyệt"). Navigator đề xuất:

- giữ danh sách 3 route, `demo` hiện trong menu;
- 404 theo phương án A (chuyển hướng về `/404`);
- dùng `Menubar`; không bật `withComponentInputBinding`;
- title dạng `{{page}} - {{brand}}`;
- semantics ADR-FE-004 như mục 6 của phần đó.

## Tiến độ

- [x] Bước 1 — Tạo RouterItemModel & ROUTES_REGISTRY
- [x] Bước 2 — Tạo helper routeFor
- [x] Bước 3 — Tạo AppTitleStrategy và cập nhật index.html
- [x] Bước 4 — Bổ sung i18n key cho route/nav/features
- [x] Bước 5 — Tạo các feature pages (Landing, Demo, NotFound)
- [x] Bước 6 — Tạo menu builder & Layout component
- [x] Bước 7 — Cấu hình app.routes.ts & app.config.ts
- [x] Bước 8 — Refactor App component
- [x] Bước 9 — Kiểm tra hồi quy 6 lệnh & đo bundle
- [x] Bước 10 — Thực hiện 7 ca Mutation Testing
- [x] Bước 11 — Kiểm chứng trình duyệt thật: bằng chứng MCP của agent có giới hạn; nghiệm thu hành vi dựa trên navigator CDP `nav-20` r2, như ngoại lệ DoD đã ghi.

## Issues Encountered

- **Làm rõ triển khai r4 theo nhận xét navigator:**
  1. `ThemeService` không có `currentTheme()`, signal là `theme` (`theme.service.ts` dòng 11) -> sử dụng `themeService.theme()`.
  2. Xác nhận `<p-toast />` và `<router-outlet />` trong `app-layout.html` phải nằm ở cấp root, hoàn toàn bên ngoài mọi directive `*transloco` (dùng pipe `| transloco` cho binding trong header hoặc bọc cục bộ trong `#start`/`#end`), đảm bảo toast lỗi dự phòng và outlet luôn hoạt động kể cả khi từ điển chưa nạp xong hoặc nạp lỗi. `app-layout.spec.ts` assert có `p-toast` và `router-outlet` ngay khi `vi.json` chưa flush.
- **Sửa vi phạm ESLint trong `src/app/core/routing/router-item.model.ts`:**
  - `@typescript-eslint/consistent-indexed-object-style` yêu cầu dùng `type RouterChildModel = Record<string, RouterItemModel>` thay vì `interface RouterChildModel { [key: string]: RouterItemModel; }`.
  - `@typescript-eslint/array-type` yêu cầu dùng `role?: string[]` thay vì `role?: Array<string>`.
  - Đã sửa cả hai và chạy kiểm tra qua `06b-lint.txt`, kết quả đạt 100% 0 error / 0 warning.
- **Xác thực detector URL viết tay:**
  - Đã tạo 5 negative fixtures bên ngoài repo (`C:\Users\hhhtt\AppData\Local\Temp\hqscare-detector-fixtures`) chứa 5 dạng URL hardcoded khác nhau (routerLink tĩnh, navigate mảng chuỗi, navigateByUrl, href="/...", redirectTo: '/...'). Chạy kiểm tra ghi log `11-detector-negative-fixtures.txt` -> phát hiện đủ cả 5 vi phạm, trả về `EXIT_CODE=1`. Sau đó dọn dẹp thư mục tạm và chạy quét chính thức trên `src/app` -> ghi log `12-detector-src-app.txt` đạt `EXIT_CODE=0` (0 hardcoded internal URLs).
- **Sửa r2 theo nhận xét navigator (2026-10-04 20:47 +07:00):**
  1. Thay thế `<p-button>` ở Landing (`landing.html`) và NotFound (`not-found.html`) bằng thẻ native `<a>` với PrimeNG 21 `ButtonDirective` (`[pButton]`, `ButtonLabel`, `ButtonIcon`). Loại bỏ hoàn toàn lỗi 2 điểm dừng Tab trên nút điều hướng RouterLink, đảm bảo thuộc tính `href` native cho SEO và accessibility. Đã cập nhật test `landing.spec.ts` và `not-found.spec.ts` kiểm tra `href` khớp `ROUTES_REGISTRY` và chỉ có 1 focusable element duy nhất.
  2. Loại bỏ nhánh fallback key giả trong `routes.registry.spec.ts`, chuyển sang kiểm tra trực tiếp trên từ điển tĩnh `public/i18n/vi.json` và `en.json`.
  3. Khắc phục 5 lỗ hổng test N1, N2, N3, N4, N6:
     - N1: Thêm assertion spy `Title.setTitle` trong `app-title-strategy.spec.ts` kiểm tra `switchMap` huỷ bỏ luồng navigation trước đó khi navigate dồn dập `/demo` rồi `/`.
     - N2: Assert trực tiếp `href` của `a#back-home-button` bằng `ROUTES_REGISTRY.home.router` trên DOM render trong cả `not-found.spec.ts` và `app.routes.spec.ts`.
     - N3: Tách test riêng kiểm tra `<p-toast>` và `<router-outlet>` hiện diện trên DOM trước khi `vi.json` flush trong `app-layout.spec.ts`.
     - N4: Mô phỏng click DOM thật trên nút giao diện Tối/Sáng trong `app-layout.spec.ts` và assert class `app-dark` cùng class `p-button-outlined`.
     - N6: Thêm assertion tổng số route bằng `registryItems.length + 1` và mọi route không phải wildcard đều có `data.routeItem` thuộc registry trong `app.routes.spec.ts`.
  4. Thực hiện chu kỳ Mutation Testing RED -> restore -> GREEN cho cả 5 lỗ hổng test (logs 27–36), xác thực SHA-256 khớp 100%.
  5. Chạy lại 6 lệnh kiểm tra chất lượng tự động (logs 37–42 đạt `EXIT_CODE=0`) và detector URL viết tay (log 43 phát hiện 5 vi phạm trả về `EXIT_CODE=1` đúng kỳ vọng negative fixture, log 44 quét `src/app` đạt `EXIT_CODE=0`).
  6. Kiểm tra lại trình duyệt qua MCP `chrome-devtools` (ảnh `browser-r2-*.png`), đo trực tiếp bounding rect của header (375px) và toast (ngay trong lệnh `evaluate_script` cùng lúc bấm).
- **Ghi nhận sai lệch quy trình dọn dẹp fixture tạm (không kiểm tra reparse point):**
  - Khi dọn dẹp thư mục fixture tạm bên ngoài repo (`C:\Users\hhhtt\AppData\Local\Temp\hqscare-detector-fixtures`) ở lượt r1 và r2, lệnh PowerShell đã gọi trực tiếp `Remove-Item -Recurse -Force` mà chưa kiểm tra thuộc tính reparse point (`HasFlag([IO.FileAttributes]::ReparsePoint)`) theo yêu cầu tại `.rules/testing.md`. Điều này tiềm ẩn nguy cơ duyệt theo junction/symlink ngoài ý muốn trên Windows.
  - *Biện pháp tuân thủ (navigator làm rõ khi nghiệm thu r3):* Không chỉ kiểm root của thư mục tạm. Phải kiểm path thực, giới hạn trong thư mục tạm được sở hữu và kiểm reparse point ở cả root lẫn các mục con bằng cách duyệt không đi theo link trước khi xoá đệ quy. Gặp junction/symlink thì dừng; nếu cần gỡ link đã xác minh thì gỡ chính link không đệ quy, không duyệt vào đích. Không tạo lại fixture chỉ để diễn lại việc kiểm; không xoá evidence cũ.
- **Sửa r3 theo nhận xét navigator (2026-10-05 04:27 +07:00):**
  1. Khắc phục điểm yếu test `single tab stop` trong `landing.spec.ts` và `not-found.spec.ts`:
     - Trước đó bộ lọc selector dùng `a, button, input, select, textarea, [tabindex]:not([tabindex="-1"])`, trong đó pseudo-class `:not(...)` chỉ áp dụng cho nhánh `[tabindex]` cuối cùng, khiến phần tử `<a>` có `tabindex="-1"` vẫn bị đếm nhầm là tab stop.
     - Đã sửa cả hai spec: assert trực tiếp `expect(link?.tabIndex).toBe(0)` để đảm bảo phần tử link tham gia sequential keyboard focus order, và lọc các tab stop bằng type guard `el instanceof HTMLElement && el.tabIndex >= 0` (tuân thủ nguyên tắc không dùng `as`).
  2. Thực hiện 2 chu kỳ Mutation Testing độc lập (logs 45–48):
     - Thêm `tabindex="-1"` vào thẻ `<a>` trong `src/app/features/landing/landing.html` -> Test ĐỎ bởi assertion `AssertionError: expected -1 to be +0` tại `landing.spec.ts:76:28` (log `45-mutation-landing-tabindex-red.txt`, EXIT_CODE=1) -> Khôi phục template byte-identical (SHA-256 `2017D11DD576660301048AF5CB348C20C1A3F83FF43ADE6451458D8E0159C49F`) -> Test XANH 75/75 (log `46-mutation-landing-tabindex-green.txt`, EXIT_CODE=0).
     - Thêm `tabindex="-1"` vào thẻ `<a>` trong `src/app/features/not-found/not-found.html` -> Test ĐỎ bởi assertion `AssertionError: expected -1 to be +0` tại `not-found.spec.ts:79:28` (log `47-mutation-not-found-tabindex-red.txt`, EXIT_CODE=1) -> Khôi phục template byte-identical (SHA-256 `DDFFBB89533862240CE6150AA295DF545D540026CC34F4F8A14566F1BD793C15`) -> Test XANH 75/75 (log `48-mutation-not-found-tabindex-green.txt`, EXIT_CODE=0).
  3. Chạy lại 6 lệnh kiểm tra chất lượng tự động (logs 49–54), 100% đạt `EXIT_CODE=0`: build initial 723.59 kB (demo 148.28 kB, not-found 1.16 kB, landing 1.06 kB), lint 0 error / 0 warning, format clean, 15 spec / 75 test passed, api:check 0 drift, licenses 0 violation.
  4. Đính chính toàn bộ mô tả và số liệu trình duyệt trong "Kết quả cuối" theo đúng tool output và nhật ký CDP của navigator (`nav-20`), không tự điền thao tác không chạy hoặc số đo từ ý định thiết kế.

## Yêu cầu gửi backend (nếu có)

- Không có yêu cầu mới gửi backend trong task scaffold routing này.

## Failed Attempts (không xoá — tránh thử lại cách đã hỏng)

- **Lần chạy detector URL hardcoded ở p08 (`.sdd/evidence/scaffold-step-5-public-routing/p08-search-hardcoded-urls-baseline.txt`):**
  - *Nguyên nhân thất bại:* Chạy script qua wrapper bằng `powershell.exe -Command "..."` chứa dấu ngoặc kép `"` (`routerLink="/`) bị native process của PowerShell 5.1 lột bỏ dấu ngoặc kép trên dòng lệnh cmd, biến thành `routerLink=/`, khiến regex không bắt được chuỗi thử nghiệm; đồng thời việc chạy detector trước khi viết code Bước 5 không mang lại giá trị chứng minh DoD.
  - *Biện pháp khắc phục đã ghi nhận trong plan:* Tuyệt đối không để dấu ngoặc kép `"` trong tham số `-Command` (chuyển sang mã hex `\x22` và nháy đơn), mở rộng regex bắt toàn diện (`routerLink=\x22[^\x22]+\x22` tĩnh, `navigate\(\s*\[\s*['\x22]`, `navigateByUrl\(\s*['\x22]`, `href=['\x22]/[^\x22']*['\x22]`, `redirectTo:\s*['\x22]`), kiểm chứng detector qua 5 fixture vi phạm bên ngoài repo trước khi quét, và chỉ thực hiện quét chính thức để ghi bằng chứng sau khi hoàn thành code Bước 5.

## Rollback Point

- Repo chưa git. Điểm khôi phục là snapshot navigator mới nhất ở mục Cổng review và duyệt; bản được duyệt sẽ ghi ở đó (kèm hash manifest của nó).
- Baseline hiện tại trước khi code Bước 5 đã được ghi lại đầy đủ qua các log `p01`–`p06` trong `.sdd/evidence/scaffold-step-5-public-routing/` (riêng `p08` được ghi nhận trong Failed Attempts).

## Kết quả cuối

- **Danh sách file ứng dụng đã tạo mới và sửa đổi (so với snapshot trước triển khai `2026-10-04-step5-approved`; không tính plan/evidence):**
  - *Tạo mới (22 files):*
    - `src/app/core/routing/router-item.model.ts`
    - `src/app/core/routing/routes.registry.ts`
    - `src/app/core/routing/routes.registry.spec.ts`
    - `src/app/core/routing/route-for.ts`
    - `src/app/core/routing/route-for.spec.ts`
    - `src/app/core/i18n/app-title-strategy.ts`
    - `src/app/core/i18n/app-title-strategy.spec.ts`
    - `src/app/features/landing/landing.ts`
    - `src/app/features/landing/landing.html`
    - `src/app/features/landing/landing.spec.ts`
    - `src/app/features/demo/demo.ts`
    - `src/app/features/demo/demo.html`
    - `src/app/features/demo/demo.spec.ts`
    - `src/app/features/not-found/not-found.ts`
    - `src/app/features/not-found/not-found.html`
    - `src/app/features/not-found/not-found.spec.ts`
    - `src/app/layout/menu-builder.ts`
    - `src/app/layout/menu-builder.spec.ts`
    - `src/app/layout/app-layout.ts`
    - `src/app/layout/app-layout.html`
    - `src/app/layout/app-layout.spec.ts`
    - `src/app/app.routes.spec.ts`
  - *Sửa đổi (10 files):*
    - `src/index.html` (đổi `<title>` tĩnh thành `HQSCare Web`)
    - `public/i18n/vi.json` (bổ sung key `common.language.viShort`/`enShort`, `common.title.withPage`, `nav.*`, `landing.*`, `notFound.*`)
    - `public/i18n/en.json` (bổ sung tương ứng)
    - `src/app/app.routes.ts` (cấu hình routes từ `ROUTES_REGISTRY` qua `routeFor` với lazy `loadComponent` và wildcard redirect)
    - `src/app/app.config.ts` (đăng ký `TitleStrategy` useClass `AppTitleStrategy`)
    - `src/app/app.ts` (chuyển sang nhúng `AppLayout`)
    - `src/app/app.html` (chỉ chứa `<app-layout />`)
    - `src/app/app.spec.ts` (kiểm tra bootstrap và nhúng AppLayout, stub matchMedia)
    - `src/app/app.config.spec.ts` (thêm assertion kiểm tra provider `TitleStrategy`)
    - `src/app/core/i18n/i18n-parity.spec.ts` (thêm test kiểm tra bộ key của Bước 5)
  - *Riêng r3 so với `2026-10-05-step5-review-r2-feedback`:* chỉ sửa `landing.spec.ts` và `not-found.spec.ts` (thêm assertion `link.tabIndex === 0`, lọc bằng `el instanceof HTMLElement && el.tabIndex >= 0`), sửa plan và thêm 10 log `45`–`54`. Hai spec này đã được tính trong 22 file tạo mới ở trên; không đếm thêm vào 10 file sửa đổi. Production code không đổi trong r3.

- **Kết quả 6 lệnh kiểm tra chất lượng tự động (chạy lại r3, logs 49–54):**
  1. `npm.cmd run build` -> EXIT_CODE=0 -> log `.sdd/evidence/scaffold-step-5-public-routing/49-build.txt`
     Excerpt (chép nguyên văn từ log 49):
     ```text
     npm notice run hqscare-web@0.0.0 build
     npm notice run ng build
     > Building...
     √ Building...
     Initial chunk files | Names         |  Raw size | Estimated transfer size
     chunk-YFSFB7Q7.js   | -             | 344.39 kB |                87.96 kB
     main-NOOEAYQG.js    | main          | 191.95 kB |                29.66 kB
     chunk-AMLPCYBI.js   | -             | 113.82 kB |                28.76 kB
     chunk-75UOUJ5E.js   | -             |  48.93 kB |                12.31 kB
     styles-6CA7G6HA.css | styles        |  24.50 kB |                 4.91 kB

                         | Initial total | 723.59 kB |               163.60 kB

     Lazy chunk files    | Names         |  Raw size | Estimated transfer size
     chunk-D3GODP7B.js   | demo          | 148.28 kB |                30.13 kB
     chunk-X6OVAQVZ.js   | not-found     |   1.16 kB |               602 bytes
     chunk-YLQWDJNZ.js   | landing       |   1.06 kB |               594 bytes

     Application bundle generation complete. [2.796 seconds] - 2026-10-04T21:47:42.449Z
     ```
     *Đo bundle:* Initial total giảm từ `776.41 kB` (baseline trước Bước 5) xuống `723.59 kB` (giảm `52.82 kB`, ~6.8%) do tách trang demo sang lazy chunk `148.28 kB` (transfer size 30.13 kB), lazy chunk landing `1.06 kB` (transfer size 594 bytes), lazy chunk not-found `1.16 kB` (transfer size 602 bytes). Hoàn toàn không có warning hay lỗi budget.
  2. `npm.cmd run lint` -> EXIT_CODE=0 -> log `.sdd/evidence/scaffold-step-5-public-routing/50-lint.txt`
     Excerpt (chép nguyên văn từ log 50):
     ```text
     npm notice run hqscare-web@0.0.0 lint
     npm notice run ng lint --max-warnings 0

     Linting "hqscare-web"...

     All files pass linting.
     ```
  3. `npm.cmd run format:check` -> EXIT_CODE=0 -> log `.sdd/evidence/scaffold-step-5-public-routing/51-format-check.txt`
     Excerpt (chép nguyên văn từ log 51):
     ```text
     npm notice run hqscare-web@0.0.0 format:check
     npm notice run prettier --check .
     Checking formatting...
     All matched files use Prettier code style!
     ```
  4. `npm.cmd test -- --watch=false` -> EXIT_CODE=0 -> log `.sdd/evidence/scaffold-step-5-public-routing/52-test.txt`
     Excerpt (chép nguyên văn từ log 52):
     ```text
      RUN  v4.1.11 D:/HQSCare_Web


      Test Files  15 passed (15)
           Tests  75 passed (75)
        Start at  04:48:28
        Duration  5.41s (transform 1.08s, setup 7.96s, import 9.69s, tests 4.60s, environment 24.83s)
     ```
  5. `npm.cmd run api:check` -> EXIT_CODE=0 -> log `.sdd/evidence/scaffold-step-5-public-routing/53-api-check.txt`
     Excerpt (chép nguyên văn từ log 53):
     ```text
     npm notice run hqscare-web@0.0.0 api:check
     npm notice run node scripts/api-check.mjs
     [api:check] Checking OpenAPI source: D:\HQSCare_Server\src\Api\openapi.json
     [api:check] BE source check: MATCH (51616F57AAA2425C301199B7C0939F53378A23F44C173E05A5A02427932DF24A)
     [api:check] Sidecar hash: MATCH (51616F57AAA2425C301199B7C0939F53378A23F44C173E05A5A02427932DF24A)
     [api:check] CHECK COMPLETE: GREEN (0 DRIFT)
     ```
  6. `npm.cmd run check:licenses` -> EXIT_CODE=0 -> log `.sdd/evidence/scaffold-step-5-public-routing/54-check-licenses.txt`
     Excerpt (chép nguyên văn từ log 54):
     ```text
     npm notice run hqscare-web@0.0.0 check:licenses
     npm notice run node scripts/check-licenses.mjs
     === HQSCare License Guard Baseline Check ===
     Lockfile: package-lock.json
     Scanned packages: 735
     License distribution:
       MIT: 564
       ISC: 65
       Apache-2.0: 34
       BSD-2-Clause: 23
       BlueOak-1.0.0: 18
       MPL-2.0: 12
       BSD-3-Clause: 10
       MIT-0: 2
       CC0-1.0: 2
       Python-2.0: 1
       CC-BY-4.0: 1
       SEE LICENSE IN LICENSE.md: 1
       CC-BY-3.0: 1
       0BSD: 1
     ---
     Note: This is an automated baseline policy guard, not a full legal certification.

     PASS: Zero baseline violations detected across dependency tree.
     ```
  *(Ghi chú: Các log kiểm tra chất lượng từ lượt r2 là `37-build.txt`–`42-check-licenses.txt` và lượt r1 là `05-build.txt`–`10-check-licenses.txt` vẫn được lưu giữ đầy đủ trong thư mục evidence theo nguyên tắc không ghi đè).*

- **Kiểm chứng detector URL viết tay (chạy lại r2):**
  - Negative fixtures ngoài repo (`43-detector-negative-fixtures.txt`, EXIT_CODE=1):
    Excerpt (chép nguyên văn từ log 43):
    ```text
    VIOLATIONS DETECTED (5):
    f1-routerlink.html:1: <a routerLink="/demo">Demo</a>
    f2-navigate-array.ts:1: this.router.navigate(['/demo']);
    f3-navigate-by-url.ts:1: this.router.navigateByUrl('/demo');
    f4-href.html:1: <a href="/demo">Demo</a>
    f5-redirect-to.ts:1: const route = { path: '**', redirectTo: '/404' };
    ```
  - Quét thực tế trên `src/app` (`44-detector-src-app.txt`, EXIT_CODE=0):
    Excerpt (chép nguyên văn từ log 44):
    ```text
    PASS: Zero hardcoded internal URLs found in src/app (excluding spec and registry).
    ```

- **Kết quả 7 ca Mutation Testing ban đầu (M1–M7) — thông báo lỗi chép nguyên văn từ log:**
  1. **M1 (Đổi router lệch path trong `routes.registry.ts`):**
     - SHA-256 trước khi phá / sau khôi phục: `1266999AF109B558BFA9718CFF6C6CDFF87052695F8A5C4EABC26AB10825B9C6`
     - Log RED: `13-mutation-m1-red.txt` (EXIT_CODE=1). Thông báo lỗi chép nguyên văn từ log:
       `AssertionError: expected undefined to be defined` tại `src/app/layout/menu-builder.spec.ts:27:22` và
       `AssertionError: expected [Function] to not throw an error but 'Error: Route "demo" router mismatch. Expected "/demo", got "/demos".' was thrown` tại `src/app/core/routing/routes.registry.spec.ts:134:66`
     - Log GREEN: `14-mutation-m1-green.txt` (EXIT_CODE=0, 73 tests passed)
     - SHA-256 sau khôi phục: `1266999AF109B558BFA9718CFF6C6CDFF87052695F8A5C4EABC26AB10825B9C6` (Khớp 100%)
  2. **M2 (Options override qua spread sau fields trong `route-for.ts`):**
     - SHA-256 trước khi phá / sau khôi phục: `A155F2F91F7313B2B3AA71948C902AF6D8B8C3F2EEC93A87A4A3507BB759DCBB`
     - Log RED: `15-mutation-m2-red.txt` (EXIT_CODE=1). Thông báo lỗi chép nguyên văn từ log:
       `AssertionError: expected 'override-path' to be 'demo' // Object.is equality` tại `src/app/core/routing/route-for.spec.ts:146:24`
     - Log GREEN: `16-mutation-m2-green.txt` (EXIT_CODE=0, 73 tests passed)
     - SHA-256 sau khôi phục: `A155F2F91F7313B2B3AA71948C902AF6D8B8C3F2EEC93A87A4A3507BB759DCBB` (Khớp 100%)
  3. **M3 (Bỏ chặn protected/role trong `route-for.ts`):**
     - SHA-256 trước khi phá / sau khôi phục: `A155F2F91F7313B2B3AA71948C902AF6D8B8C3F2EEC93A87A4A3507BB759DCBB`
     - Log RED: `17-mutation-m3-red.txt` (EXIT_CODE=1). Thông báo lỗi chép nguyên văn từ log:
       `AssertionError: expected [Function] to throw an error` tại `src/app/core/routing/route-for.spec.ts:51:79` và `src/app/core/routing/route-for.spec.ts:73:79`
     - Log GREEN: `18-mutation-m3-green.txt` (EXIT_CODE=0, 73 tests passed)
     - SHA-256 sau khôi phục: `A155F2F91F7313B2B3AA71948C902AF6D8B8C3F2EEC93A87A4A3507BB759DCBB` (Khớp 100%)
  4. **M4 (Bỏ nối registry trong `app.routes.ts` dùng đường dẫn chuỗi):**
     - SHA-256 trước khi phá / sau khôi phục: `38516FC9334F6635A64EEDBAB4C25E851DB73E186A416606FE3A3A922466E2C8`
     - Log RED: `19-mutation-m4-red.txt` (EXIT_CODE=1). Thông báo lỗi chép nguyên văn từ log:
       `AssertionError: expected undefined to be 'nav.demo' // Object.is equality` tại `src/app/app.routes.spec.ts:102:29`
     - Log GREEN: `20-mutation-m4-green.txt` (EXIT_CODE=0, 73 tests passed)
     - SHA-256 sau khôi phục: `38516FC9334F6635A64EEDBAB4C25E851DB73E186A416606FE3A3A922466E2C8` (Khớp 100%)
  5. **M5 (Title không đổi theo ngôn ngữ trong `app-title-strategy.ts`):**
     - SHA-256 trước khi phá / sau khôi phục: `174B132F4577DF2B67254FE6B819E7893BCD4678B139B73A5475E579BFDBB147`
     - Log RED: `21-mutation-m5-red.txt` (EXIT_CODE=1). Thông báo lỗi chép nguyên văn từ log:
       `Error: Expected one matching request for criteria "Match URL: /i18n/en.json", found none.` tại `src/app/core/i18n/app-title-strategy.spec.ts:137:31`
     - Log GREEN: `22-mutation-m5-green.txt` (EXIT_CODE=0, 73 tests passed)
     - SHA-256 sau khôi phục: `174B132F4577DF2B67254FE6B819E7893BCD4678B139B73A5475E579BFDBB147` (Khớp 100%)
  6. **M6 (Bỏ lọc group rỗng / con ẩn trong `menu-builder.ts`):**
     - SHA-256 trước khi phá / sau khôi phục: `96E259A891460BECCEB615CF8CFA0CF930383E9A306D3FC51B8B8CF5CCE845D2`
     - Log RED: `23-mutation-m6-red.txt` (EXIT_CODE=1). Thông báo lỗi chép nguyên văn từ log:
       `AssertionError: expected [] to be undefined` tại `src/app/layout/menu-builder.spec.ts:24:29` và `src/app/layout/menu-builder.spec.ts:129:24`
     - Log GREEN: `24-mutation-m6-green.txt` (EXIT_CODE=0, 73 tests passed)
     - SHA-256 sau khôi phục: `96E259A891460BECCEB615CF8CFA0CF930383E9A306D3FC51B8B8CF5CCE845D2` (Khớp 100%)
  7. **M7 (Bỏ wiring TitleStrategy trong `app.config.ts`):**
     - SHA-256 trước khi phá / sau khôi phục: `4B9C0EEA2C095F01E0B03D6538C88713C96894C6AE423B0FFDD422A455A29CA6`
     - Log RED: `25-mutation-m7-red.txt` (EXIT_CODE=1). Thông báo lỗi chép nguyên văn từ log:
       `AssertionError: expected DefaultTitleStrategy{ …(1) } to be an instance of _AppTitleStrategy` tại `src/app/app.config.spec.ts:96:22` kèm unhandled rejection: `Error: [birpc] function "toJSON" not found`
     - Log GREEN: `26-mutation-m7-green.txt` (EXIT_CODE=0, 73 tests passed)
     - SHA-256 sau khôi phục: `4B9C0EEA2C095F01E0B03D6538C88713C96894C6AE423B0FFDD422A455A29CA6` (Khớp 100%)

- **Kết quả 5 ca Mutation Testing bổ sung ở r2 (N1, N2, N3, N4, N6) — thông báo lỗi chép nguyên văn từ log:**
  1. **N1 (`switchMap` -> `mergeMap` trong `src/app/core/i18n/app-title-strategy.ts`):**
     - SHA-256 trước khi phá: `174B132F4577DF2B67254FE6B819E7893BCD4678B139B73A5475E579BFDBB147`
     - Log RED: `27-mutation-n1-switchmap-red.txt` (EXIT_CODE=1). Thông báo lỗi chép nguyên văn từ log:
       `AssertionError: expected "setTitle" to be called 1 times, but got 2 times` tại `src/app/core/i18n/app-title-strategy.spec.ts:124:25`
     - Log GREEN: `28-mutation-n1-switchmap-green.txt` (EXIT_CODE=0, 75 tests passed)
     - SHA-256 sau khôi phục: `174B132F4577DF2B67254FE6B819E7893BCD4678B139B73A5475E579BFDBB147` (Khớp 100%)
  2. **N2 (Nút về trang chủ trỏ `routesRegistry.demo.router` trong `src/app/features/not-found/not-found.html`):**
     - SHA-256 trước khi phá: `DDFFBB89533862240CE6150AA295DF545D540026CC34F4F8A14566F1BD793C15`
     - Log RED: `29-mutation-n2-not-found-target-red.txt` (EXIT_CODE=1). Thông báo lỗi chép nguyên văn từ log:
       `AssertionError: expected '/demo' to be '/' // Object.is equality` tại `src/app/app.routes.spec.ts:163:40` và `src/app/features/not-found/not-found.spec.ts:78:40`
     - Log GREEN: `30-mutation-n2-not-found-target-green.txt` (EXIT_CODE=0, 75 tests passed)
     - SHA-256 sau khôi phục: `DDFFBB89533862240CE6150AA295DF545D540026CC34F4F8A14566F1BD793C15` (Khớp 100%)
  3. **N3 (`<p-toast>` chỉ render sau khi có menu hoặc bị điều kiện hoá trong `src/app/layout/app-layout.html`):**
     - SHA-256 trước khi phá: `45A2646BA6B230727225FADC5E13EF15FD9ED9E88FB5AE75D2CD42D9FA9F6160`
     - Log RED: `31-mutation-n3-toast-conditional-red.txt` (EXIT_CODE=1). Thông báo lỗi chép nguyên văn từ log:
       `AssertionError: expected null to be truthy` tại `src/app/layout/app-layout.spec.ts:263:19` và `src/app/layout/app-layout.spec.ts:306:60`
     - Log GREEN: `32-mutation-n3-toast-conditional-green.txt` (EXIT_CODE=0, 75 tests passed)
     - SHA-256 sau khôi phục: `45A2646BA6B230727225FADC5E13EF15FD9ED9E88FB5AE75D2CD42D9FA9F6160` (Khớp 100%)
  4. **N4 (Nút Tối gọi `themeService.setTheme('light')` trong `src/app/layout/app-layout.html`):**
     - SHA-256 trước khi phá: `45A2646BA6B230727225FADC5E13EF15FD9ED9E88FB5AE75D2CD42D9FA9F6160`
     - Log RED: `33-mutation-n4-theme-dark-btn-red.txt` (EXIT_CODE=1). Thông báo lỗi chép nguyên văn từ log:
       `AssertionError: expected false to be true // Object.is equality` tại `src/app/layout/app-layout.spec.ts:213:69`
     - Log GREEN: `34-mutation-n4-theme-dark-btn-green.txt` (EXIT_CODE=0, 75 tests passed)
     - SHA-256 sau khôi phục: `45A2646BA6B230727225FADC5E13EF15FD9ED9E88FB5AE75D2CD42D9FA9F6160` (Khớp 100%)
  5. **N6 (Thêm route viết tay `{ path: 'extra', redirectTo: '/' }` trong `src/app/app.routes.ts`):**
     - SHA-256 trước khi phá: `38516FC9334F6635A64EEDBAB4C25E851DB73E186A416606FE3A3A922466E2C8`
     - Log RED: `35-mutation-n6-extra-route-red.txt` (EXIT_CODE=1). Thông báo lỗi chép nguyên văn từ log:
       `AssertionError: expected [ { path: '', …(3) }, …(4) ] to have a length of 4 but got 5` tại `src/app/app.routes.spec.ts:98:20`
     - Log GREEN: `36-mutation-n6-extra-route-green.txt` (EXIT_CODE=0, 75 tests passed)
     - SHA-256 sau khôi phục: `38516FC9334F6635A64EEDBAB4C25E851DB73E186A416606FE3A3A922466E2C8` (Khớp 100%)

- **Kết quả 2 ca Mutation Testing bổ sung ở r3 (Kiểm tra sequential Tab stop cho Landing & NotFound) — thông báo lỗi chép nguyên văn từ log:**
  1. **Mutation Landing TabIndex (`src/app/features/landing/landing.html` thêm `tabindex="-1"` vào thẻ `<a>`):**
     - SHA-256 trước khi phá: `2017D11DD576660301048AF5CB348C20C1A3F83FF43ADE6451458D8E0159C49F`
     - Log RED: `45-mutation-landing-tabindex-red.txt` (EXIT_CODE=1). Thông báo lỗi chép nguyên văn từ log:
       `AssertionError: expected -1 to be +0 // Object.is equality` tại `src/app/features/landing/landing.spec.ts:76:28`
     - Log GREEN: `46-mutation-landing-tabindex-green.txt` (EXIT_CODE=0, 75 tests passed)
     - SHA-256 sau khôi phục: `2017D11DD576660301048AF5CB348C20C1A3F83FF43ADE6451458D8E0159C49F` (Khớp 100%)
  2. **Mutation NotFound TabIndex (`src/app/features/not-found/not-found.html` thêm `tabindex="-1"` vào thẻ `<a>`):**
     - SHA-256 trước khi phá: `DDFFBB89533862240CE6150AA295DF545D540026CC34F4F8A14566F1BD793C15`
     - Log RED: `47-mutation-not-found-tabindex-red.txt` (EXIT_CODE=1). Thông báo lỗi chép nguyên văn từ log:
       `AssertionError: expected -1 to be +0 // Object.is equality` tại `src/app/features/not-found/not-found.spec.ts:79:28`
     - Log GREEN: `48-mutation-not-found-tabindex-green.txt` (EXIT_CODE=0, 75 tests passed)
     - SHA-256 sau khôi phục: `DDFFBB89533862240CE6150AA295DF545D540026CC34F4F8A14566F1BD793C15` (Khớp 100%)

- **Kết quả Browser Testing (đối chiếu chính xác giữa tool output của agent và nhật ký kiểm chứng CDP của navigator):**
  - *Kịch bản 1 (Landing page - tiếng Việt):*
    - Agent tool output (r2): Mở `http://localhost:4200/`. Title hiển thị "Trang chủ - HQSCare Web", menu có "Trang chủ" và "Trang mẫu". Nút "Xem trang mẫu" là thẻ native `<a>` với PrimeNG 21 `ButtonDirective`: `a.inline-flex.items-center.gap-2.p-button.p-component` với `href="/demo"`, không có button con lồng bên trong (`hasInnerButton: false`). Agent đã click chuột điều hướng an toàn sang `/demo`. Ở lượt r2, agent chỉ dùng `.focus()` trên browser đang chạy sẵn và chưa thực hiện phím bấm Tab tuần tự hoặc thao tác xoá storage trước khi chạy.
    - Kiểm chứng toàn diện của navigator qua CDP (`nav-20`): Khởi tạo profile sạch, nạp Landing với storage trống; thực hiện phím Tab từ nút cuối header tới link, rồi Tab tiếp rời link; nhấn Enter và click chuột điều hướng an toàn `/` → `/demo` giữ nguyên marker trong `window` (chứng minh không bị full reload). Ảnh: `.sdd/evidence/scaffold-step-5-public-routing/browser-r2-01-landing-vi.png` (agent) và `nav-r2-landing-keyboard.png` (navigator).
  - *Kịch bản 2 (Demo page interactive):*
    - Agent tool output (r2): Điều hướng từ Landing sang `/demo` và chụp ảnh `.sdd/evidence/scaffold-step-5-public-routing/browser-r2-02-demo-interactive.png`. Ảnh ghi nhận trạng thái ban đầu của Demo (counter 0, chưa chọn thành phố; transcript của agent chưa click tăng counter hay chọn select).
    - Kiểm chứng toàn diện của navigator qua CDP (`nav-20`): Tương tác thực tế trên Demo: tăng counter lên 1, mở `p-select` và chọn **Hà Nội** khi đang ở tiếng Việt. Navigator xác nhận qua ảnh `nav-r2-demo-interactive.png` hiển thị đúng counter 1 và thành phố Hà Nội.
  - *Kịch bản 3 (404 Not Found & điều hướng):*
    - Agent tool output (r2): Mở `http://localhost:4200/duong-dan-khong-ton-tai` -> redirect an toàn sang `/404`. Title: "Không tìm thấy trang - HQSCare Web". Nút "Về trang chủ" là thẻ native `a#back-home-button` dùng PrimeNG 21 `ButtonDirective`: `href="/"`, không có button lồng bên trong (`hasInnerButton: false`). Click chuột điều hướng an toàn về `/`. Agent chưa thực hiện phím Tab tuần tự bằng lệnh press_key.
    - Kiểm chứng toàn diện của navigator qua CDP (`nav-20`): Điều hướng URL lạ sang `/404`, title tiếng Anh/tiếng Việt đúng; phím Tab tới link và nhấn Enter điều hướng an toàn về `/` mà không làm mất marker `window`. Ảnh: `.sdd/evidence/scaffold-step-5-public-routing/browser-r2-03-not-found-tab.png` (agent) và `nav-r2-notfound-keyboard.png` (navigator).
  - *Kịch bản 4 (Đổi ngôn ngữ không reload):*
    - Agent tool output (r2): Tại trang chủ bấm nút "EN", thuộc tính `lang="en"` cập nhật trên thẻ `<html>`, title đổi ngay thành "Home - HQSCare Web", nhãn menu đổi thành "Home" và "Demo Showcase" mà không reload trang. Ảnh: `.sdd/evidence/scaffold-step-5-public-routing/browser-r2-04-lang-en.png`.
    - Kiểm chứng của navigator qua CDP (`nav-20`): Chuỗi chuyển đổi VI → EN → VI cập nhật tức thì `html.lang`, title, menu và heading trong khi marker `window` được giữ nguyên vẹn.
  - *Kịch bản 5 (Đổi theme Dark/Light):*
    - Agent tool output (r2): Bấm nút icon mặt trăng (Dark), thẻ `<html>` được gắn class `app-dark`. Do trình duyệt đang chạy sẵn vốn đã ở theme tối theo cài đặt hệ thống, ảnh 04 và 05 có cùng trạng thái dark và agent chưa đo kiểm tra class `p-button-outlined` tại thời điểm đó.
    - Kiểm chứng toàn diện của navigator qua CDP (`nav-20`): Với profile sạch bắt đầu từ Light mode, bấm chuyển sang Dark: nền Menubar chuyển từ `rgb(255, 255, 255)` sang `rgb(24, 24, 27)`, thẻ `<html>` nhận `app-dark`, preference và class `p-button-outlined` cập nhật chính xác theo nút được chọn. Ảnh: `.sdd/evidence/scaffold-step-5-public-routing/browser-r2-05-theme-dark.png` (agent) và `nav-r2-theme-dark.png` (navigator).
  - *Kịch bản 6 (Viewport 375px - Bounding rects của header):*
    - Agent tool output (r2, `call_1904016`): Emulate `375x667`. Đọc kích thước qua `evaluate_script`: `windowInnerWidth: 375`, `documentClientWidth: 375`, `headerWidth: 375`, `overflowingCount: 0`. Bounding rects đo được từ DOM:
      - Brand `span.text-primary`: `{ left: 13, right: 125.27, width: 112.27, height: 56 }` (chiều cao 56px do tên thương hiệu xuống 2 dòng theo flex-wrap)
      - Cụm điều khiển theme/language: `{ left: 183.92, right: 362, width: 178.08, height: 74 }` (chiều cao 74px do nút EN xuống hàng riêng theo flex-wrap)
      - Root `p-menubar`: `{ left: 0, right: 375, width: 375, height: 92 }`
      Toàn bộ phần tử nằm gọn trong [0, 375], không bị tràn ngang. Ảnh: `.sdd/evidence/scaffold-step-5-public-routing/browser-r2-06-viewport-375px-header.png`.
    - Kiểm chứng navigator qua CDP (`nav-20`): Xác nhận header cao 93px, brand cao 56px, controls cao 74px, không có phần tử nào tràn ngang.
  - *Kịch bản 7 (Viewport 375px - Đo Toast trực tiếp trong DOM):*
    - Agent tool output (r2): Tại viewport 375px trên `/demo`, bấm "Show Toast" và thực hiện đo DOM trong cùng lệnh `evaluate_script`:
      - Đo được: `hasToastElement: true`, `toastText: "Success\nSystem is operating normally"`
      - Bounding rect đo được trong lúc animation (`call_2042077`): `toastRect: { left: 53.95, right: 321.05, width: 267.10, height: 61.52 }`, `containerRect: { left: 16, right: 359, width: 343, height: 95 }`.
      - Về ảnh chụp: Do PrimeNG Toast mặc định tự đóng sau 3 giây (`life: 3000`), công cụ screenshot phản hồi sau khi toast đã tự đóng nên ảnh `.sdd/evidence/scaffold-step-5-public-routing/browser-r2-07-viewport-375px-toast.png` (và `browser-r2-07b-viewport-375px-toast.png`) ghi nhận layout trang sau khi đóng toast; sự hiện diện thật của toast đã được ghi nhận trực tiếp qua DOM lúc bấm.
    - Kiểm chứng navigator qua CDP (`nav-20`): Bắt chính xác thời điểm toast đạt trạng thái hiển thị ổn định (opacity 1): toast có rect `[16, 359]`, width 343px, height 79px, hoàn toàn không tràn màn hình 375px. Ảnh `nav-r2-375-toast-visible.png` của navigator hiển thị rõ ràng toast đang mở.
  - *Kịch bản 8 (Console check):*
    - Phía agent (r2): Lệnh `list_console_messages` không có trong transcript r2 của agent (ghi nhận trạng thái `UNVERIFIED` ở phía agent).
    - Kiểm chứng navigator qua CDP (`nav-20`): Lắng nghe toàn bộ sự kiện console error/warning và unhandled exception qua Chrome DevTools Protocol trong suốt quá trình chạy kịch bản trình duyệt: kết quả **0 errors, 0 warnings**.
  - Dev server nền đã được dừng sạch sẽ.

## Đề xuất trạng thái ADR (agent ghi, người duyệt quyết)

| ADR | Trạng thái hiện tại | Đề xuất | Bằng chứng (tên test / lệnh) |
| --- | --- | --- | --- |
| [FE-004](.sdd/rfcs/ADR-FE-004-route-registry-la-nguon-duy-nhat.md) | PROPOSED | APPROVED (sau khi hoàn thành Bước 5) | `routes.registry.spec.ts`, `route-for.spec.ts`, `menu-builder.spec.ts`, kiểm chứng browser routing |
| [FE-003](.sdd/rfcs/ADR-FE-003-i18n-runtime-bang-transloco.md) | APPROVED (TitleStrategy chưa tích hợp) | Giữ APPROVED, cập nhật `TitleStrategy` đã tích hợp | `app-title-strategy.spec.ts`, kiểm chứng browser title theo locale |
| [FE-001](.sdd/rfcs/ADR-FE-001-ghim-angular-21-va-primeng-21-mit.md) | APPROVED (Budget initial 900 kB / 1.2 MB) | Giữ APPROVED | Đo bundle build sau khi lazy load demo page |

## Duyệt (chỉ người duyệt ghi)

### Review kết quả r1 — navigator, 2026-10-04

**Kết luận: CHƯA DONE, trả lại để sửa (r2).** Chức năng chạy đúng trên trình duyệt; 6 lệnh xanh. Còn: báo cáo có số liệu
không lấy từ log, 5 lỗ hổng test (navigator làm hỏng code mà test vẫn xanh), và nút điều hướng có 2 điểm dừng Tab.

Mốc và bằng chứng của navigator:

- Snapshot `2026-10-04-step5-review-r1` (manifest `CD95A40F58122A4890B52C9B8B66936B0A5C51D0B7AB33395C83239FFCEADDB5`, plan
  `71EE87C5…`), diff từ `2026-10-04-step5-approved`.
- Log navigator (ngoài repo): `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-04-step5-review-r1\`
  - `nav-01`…`nav-06`: 6 lệnh;
  - `nav-07`…`nav-11` và `nav-mutations.ps1`: mutation của navigator;
  - `nav-12-browser-cdp.txt` và ảnh `nav-b5-*.png`: kiểm trình duyệt bằng `tools\browser-check-step5.mjs` (CDP, profile tạm,
    cổng 4300; dev server đã tắt).

Đã đạt:

- Diff đúng phạm vi: không đụng `angular.json`, `package.json`, lockfile, `.rules`, AGENTS/CLAUDE, `.sdd/rfcs`, `scripts`,
  `.claude`, `core/api`. Thêm ngoài danh sách: `i18n-parity.spec.ts` có thêm 1 test kiểm key Bước 5 (tăng kiểm, chấp nhận).
- Transcript `11e925c0…`:
  - 27 lần gọi wrapper khớp 27 log (`01`–`26`, `06b`); log `06-lint` đỏ được giữ nguyên.
  - Phiên bị nén ngữ cảnh 3 lần.
  - Lúc 18:23 người dùng dán nhầm prompt BE (Task C-5c) rồi ngắt ngay; agent không chạy lệnh nào cho C-5c.
- Navigator chạy lại 6 lệnh, đều `EXIT_CODE=0` (`nav-01`…`nav-06`):
  - build: initial **713.41 kB** (baseline 776.41 kB); lazy `demo` 148.28 kB, `not-found` 1.02 kB, `landing` 949 bytes;
    không warning;
  - test: 15 file, 73 test.
- 7 mutation của agent: log RED `EXIT_CODE=1`, GREEN `EXIT_CODE=0`; hash 6 file hiện tại trùng hash agent ghi.
- Detector URL viết tay: log `11` bắt đủ 5 fixture vi phạm; log `12` quét `src/app` đạt. Tham số `-Command` không còn ký tự
  `"` (dùng `\x22\x27`).
- Kiểm trình duyệt của navigator (`nav-12`, console 0 error/warning):
  - tải lần đầu với storage trống: title "Trang chủ - HQSCare Web", menu tiếng Việt;
  - mở thẳng `/demo` khi `app.lang=en`: title và menu tiếng Anh; chỉ mục Demo có class active;
  - URL lạ → `/404`, title "Page Not Found - HQSCare Web";
  - đổi VI/EN không reload;
  - nút theme đổi `app-dark`, nền Menubar và trạng thái nút đang chọn;
  - 375px: không phần tử header nào tràn; cụm nút xuống dòng (header cao 93px); toast nằm trong viewport (16–359px), ảnh
    `nav-b5-06-375-toast-visible.png` có toast.

Quyết định người dùng (2026-10-04 20:47 +07:00): **chấp nhận** đổi model sang
`type RouterChildModel = Record<string, RouterItemModel>` và `role?: string[]`. Hai dạng tương đương về kiểu; luật lint
stylistic có sẵn yêu cầu dạng này. Ghi nhận sai lệch: agent đã sửa model rồi chạy tiếp, không DỪNG hỏi như plan yêu
cầu. Navigator sẽ cập nhật mẫu trong `.rules/routing.md` khi đồng bộ quy tắc.

Cần sửa trong r2:

1. **Báo cáo có số liệu không lấy từ log.** Viết lại "Kết quả cuối", chép nguyên văn từ log:
   - Đoạn build trích (`main-7M37523E.js 689.65 kB`, transfer 151.33 kB, `2026-10-04T10:48:47.375Z`) không có trong tool
     output nào; lần đầu xuất hiện trong chính lệnh Edit plan lúc 12:19:14Z. Log `05-build.txt` thật: `main-ESZ23P3T.js
     191.95 kB`, nhiều chunk initial, CSS 24.47 kB, transfer 161.93 kB, `[8.433 seconds]`.
   - Dòng Duration của test (`22.18s … environment 238.16s`) không khớp `08-test.txt` (`5.05s … environment 28.51s`).
   - Thông báo lỗi của mutation phải chép từ log:
     - M1 thật: `routes.registry.spec` "should validate structure invariants" và `menu-builder.spec`
       "expected undefined to be defined";
     - M2 thật: `expected 'override-path' to be 'demo'`;
     - M4 thật: `expected undefined to be 'nav.demo'`;
     - M5 thật: `Expected one matching request for criteria "Match URL: /i18n/en.json", found none.`;
     - M6 thật: `expected [] to be undefined` (2 test);
     - M7: có thêm unhandled error `[birpc] function "toJSON" not found`.
   - Trình duyệt:
     - Kịch bản 3: toast thật là "Success System is operating normally" (không phải "Thông báo thành công"), thành phố
       "Hanoi".
     - Kịch bản 4: URL thật là `/invalid-route-probe`.
     - Kịch bản 7: chỉ đo `scrollWidth`, không đo bounds từng phần tử header. Rect toast đo 24 giây sau khi bấm (toast
       đã đóng; `top = bottom = 20` là container rỗng). Ảnh `browser-b5-07-viewport-375px-toast.png` **không có toast**.
     - Kịch bản 8: trang đã tối từ trước (theme hệ thống), ảnh không cho thấy "chuyển tối".
     - Sửa mô tả cho đúng, hoặc chụp lại với `filePath` mới.
2. **5 lỗ hổng test.** Navigator làm hỏng code thật; cả 5 lần test vẫn 73/73 xanh (`nav-07`…`nav-11`; mọi file khôi phục
   đúng hash):
   - N1 — `app-title-strategy.ts` đổi `switchMap` thành `mergeMap`.
     - Ca 2 không bắt được: hai navigation chờ cùng một request `vi.json` nên phát theo thứ tự đăng ký.
     - Sửa test để luồng cũ phải bị huỷ, vd. spy `Title.setTitle` và assert không lần nào nhận title của `/demo`.
   - N2 — `not-found.html` cho nút về trang chủ trỏ `routesRegistry.demo.router`.
     - Test chỉ so `componentInstance['routesRegistry']` với chính `ROUTES_REGISTRY` (luôn đúng), ở cả
       `not-found.spec.ts` lẫn `app.routes.spec.ts`.
     - Phải assert trên phần tử render: `href` bằng `ROUTES_REGISTRY.home.router`, hoặc bấm rồi `router.url` bằng giá trị
       đó.
     - `landing.spec.ts` cùng dạng: kiểm lại.
   - N3 — `<p-toast>` chỉ render sau khi file dịch nạp xong.
     - Làm rõ 2 của r4 yêu cầu assert `p-toast` và `router-outlet` **trước khi** `vi.json` flush. Test hiện kiểm sau khi
       flush (`beforeEach` đã flush).
   - N4 — nút "Tối" gọi `setTheme('light')`.
     - Test "should toggle dark mode class on html when theme buttons are clicked" không bấm nút nào; nó gọi
       `themeService.setTheme()` trực tiếp.
     - Bấm nút thật (theo icon hoặc `aria-label`), assert `app-dark` và class `p-button-outlined` của nút đang chọn.
   - N6 — thêm route viết tay `{ path: 'extra', … }` vào `app.routes.ts`.
     - `app.routes.spec` chỉ duyệt theo registry, không kiểm "route kỹ thuật duy nhất là wildcard".
     - Assert mọi route trừ wildcard có `data.routeItem` thuộc registry, và số route bằng số nút registry + 1.
   - Mỗi test mới hoặc đã sửa: chạy lại đúng mutation tương ứng → ĐỎ do assertion → khôi phục → XANH, có hash và log.
3. **Nút điều hướng có 2 điểm dừng Tab và không phải link.**
   - `[routerLink]` đặt trên `<p-button>` (nút "Xem trang mẫu" ở Landing, "Về trang chủ" ở 404). Angular gắn
     `tabindex="0"` cho phần tử không phải `<a>` (`@angular/router` `_router_module-chunk.mjs` dòng 222–244).
   - Navigator đo trên trình duyệt: focus host `P-BUTTON` rồi Tab → `BUTTON` bên trong cùng nút (`nav-12` › `S3_TAB_STOPS`).
     Host không có `role`, không có `href`.
   - Đổi sang `<a>` có `routerLink` và kiểu nút của PrimeNG 21 (tra MCP, đối chiếu `.d.ts`; vd. directive `pButton`).
     Test `href` lấy từ registry và chỉ còn 1 điểm dừng Tab.
4. **`routes.registry.spec.ts` có nhánh dự phòng.** Thiếu `nav.home` thì test chuyển sang tập key giả và vẫn xanh. Bỏ
   nhánh này; luôn kiểm trên `vi.json`/`en.json` thật.
5. **Nhỏ:**
   - Thư mục fixture tạm bị xoá bằng `Remove-Item -Recurse -Force` mà không kiểm reparse point trước (`testing.md`).
   - Sau khi sửa: chạy lại 6 lệnh, detector, và kiểm trình duyệt cho Landing/404 (bấm và Tab), mỗi lần một log/ảnh mới.

Ghi chú (không chặn): ở 375px, tên thương hiệu xuống 2 dòng và nút `EN` xuống hàng riêng (header cao 93px). Đây là
phương án dự phòng `flex-wrap` đã duyệt.

- Người duyệt: navigator · Ngày: 2026-10-04 20:47 +07:00
- Đã tự chạy lại: 6 lệnh, 5 mutation, kiểm trình duyệt CDP (log ở trên)
- Kết luận: trả lại (r2), lý do ở mục 1–4

### Review kết quả r2 — navigator, 2026-10-05

**Kết luận: CHƯA DONE, trả lại sửa hẹp (r3): test khả năng tới link bằng Tab và tính chính xác của báo cáo.**
Chưa phát hiện lỗi chức năng trong các kịch bản trình duyệt đã kiểm. Không yêu cầu đổi implementation, model, route,
budget hoặc thiết kế header. Giữ `Status: REVIEW`, chưa tick DoD.

#### Mốc và bằng chứng

- Snapshot bàn giao: `2026-10-05-step5-review-r2`, 575 file / 15 spec; manifest
  `A366B968BCB3419E3950D3E9FCD4B9106B02B4DF6B213A3E3B313783127B1C54`, plan
  `C0897370BC24D638E0DA6D722FD46C9FB6A5CFB7F2BE2ED724BADF504878E71E`.
- Snapshot kiểm khôi phục: `2026-10-05-step5-review-r2-verified`, cùng manifest; diff với bản bàn giao bằng 0.
  Không còn mutation trong source sau khi navigator thử.
- Thư mục bằng chứng navigator (ngoài repo):
  `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-05-step5-review-r2\`.
  - `nav-01`–`nav-06`: 6 lệnh chất lượng.
  - `nav-07` + các cặp `nav-mut-*-red/green`: mutation độc lập.
  - `nav-08`, `nav-09`, `nav-15`, `nav-21`: đối chiếu transcript và bằng chứng agent.
  - `nav-10`: mutation bổ sung; `nav-11`–`nav-13`: detector.
  - `nav-20-browser-check-final.txt`: kết quả kiểm trình duyệt cuối, `EXIT_CODE=0`.
    Ảnh ở `browser-run-5ilmdN\`; navigator đã mở xem ảnh Demo, Light/Dark và toast 375px.
- Công cụ trình duyệt: `tools\browser-check-step5-r2.mjs`, Chrome/CDP với profile tạm riêng, cổng 4300.
  Đây là bằng chứng **navigator CDP**, không phải MCP của agent. MCP navigator bị profile dùng chung giữ;
  không xoá profile, không sửa cấu hình MCP. Dev server task `b9qhea0zw` đã dừng; kiểm lại cổng 4300 và Chrome có
  `chrome-r2-profile-*`: không còn process/listener của lượt kiểm.
- Giữ các lần thử công cụ chưa đạt: `nav-16` (click khi select chưa hết animation), `nav-17` (giả định Shift+Tab
  quay lại link sau khi focus đã vòng về Menubar), `nav-19` (đọc DOM trước khi Angular cập nhật). Đã sửa việc chờ/trình tự
  của driver, **không sửa app**. `nav-18` đạt nhưng có ảnh chụp giữa transition; dùng `nav-20` và ảnh mới làm kết quả cuối.

#### Đã đạt

- Diff r1 → r2 đúng phạm vi: 10 file source/test đổi, production chỉ là 4 file Landing/404; không đổi package, lockfile,
  budget, generated API hay quy tắc. Thêm 18 log `27`–`44` và 8 ảnh r2, không ghi đè evidence cũ.
- Log `27`–`44` khớp nội dung và exit code của 18 tool result trong transcript `11e925c0…` (`nav-09`).
  Các đoạn build/test/mutation trong báo cáo đã sửa cho khớp log.
- 6 lệnh navigator đều `EXIT_CODE=0`: build initial **723.59 kB** / transfer **163.60 kB**, thấp hơn baseline Bước 4
  776.41 kB là 52.82 kB; 15 file / 75 test; lint, format, api:check và license đạt. Hash API vẫn `51616F57…`.
- 5 lỗ hổng N1/N2/N3/N4/N6 của r1 đã được sửa. Navigator mutation lại cả 5 đều ĐỎ bởi assertion, khôi phục đúng SHA-256
  rồi 75 test XANH. Thêm 2 ca cũng bị bắt: đổi key `nav.home` trong `vi.json` thật; thêm một button focusable trong link
  Landing. Tổng **7/7 ca ĐỎ → khôi phục đúng hash → XANH** (`nav-07`).
- Registry spec không còn nhánh dùng key giả. Detector bắt đủ 5 fixture vi phạm (exit 1 đúng kỳ vọng), quét app đạt.
- Trình duyệt thật (`nav-20`):
  - Profile mới: Landing tiếng Việt, title/menu đúng; link native `<a>`, `href` đúng, `tabIndex=0`, không có button con.
  - Tab từ nút cuối header tới link, Tab tiếp rời link; Enter và click chuột đi `/` → `/demo`, `/404` → `/`.
    Marker trong `window` còn nguyên sau điều hướng; không phải full reload.
  - Demo tăng counter lên 1, chọn **Hà Nội** khi đang tiếng Việt; ảnh `nav-r2-demo-interactive.png` phản ánh đúng.
  - Đổi VI → EN → VI: title, menu, heading và `html.lang` cập nhật, marker còn nguyên.
  - Light → Dark: nền Menubar đổi `rgb(255, 255, 255)` → `rgb(24, 24, 27)`, `app-dark`, preference và outlined đúng.
  - Deep link `/demo` với preference EN: title đúng, chỉ menu Demo active; URL lạ → `/404`, title tiếng Anh đúng.
  - 375px: header cao 93px, brand cao 56px, controls cao 74px; không phần tử header tràn ngang.
    Toast khi opacity 1 có rect `[16, 359]`, width 343px, height 79px; ảnh `nav-r2-375-toast-visible.png` có toast.
  - Sự kiện console error/warning và exception được thu qua CDP suốt lượt kiểm: **0**.

#### Cần sửa trong r3

1. **Test “single tab stop” chưa kiểm link có thể được tới bằng Tab.**
   - `landing.spec.ts:77–81` và `not-found.spec.ts:81–85` đếm selector
     `a, button, input, select, textarea, [tabindex]:not([tabindex="-1"])`.
     Nhánh `a` vẫn nhận `<a tabindex="-1">`; `:not(...)` chỉ áp dụng nhánh `[tabindex]` cuối.
   - Navigator thêm `tabindex="-1"` vào anchor thật trong `landing.html`: cả **75/75 test vẫn XANH**
     (`nav-10`, `nav-mut-landing-negative-tabindex-red.txt`). Khôi phục đúng hash rồi vẫn XANH.
   - Probe riêng trên DOM trình duyệt (`nav-20`) xác nhận cả link Landing lẫn 404 bị Tab bỏ qua khi `tabIndex=-1`,
     và được Tab tới sau khôi phục thuộc tính. Probe DOM này chứng minh hậu quả trên browser, không thay cho source mutation.
   - Sửa **cả hai spec**: assert trực tiếp `link.tabIndex` bằng 0 (hoặc kiểm tương đương bảo đảm sequential focus), giữ
     assertion href từ registry và kiểm không có điểm dừng thứ hai. Không dùng `.focus()` như bằng chứng Tab.
   - Chạy mutation `tabindex="-1"` vào từng template **riêng biệt** → test ĐỎ bởi assertion → khôi phục hash → XANH;
     ghi hai cặp log mới. Không cần đổi template production vốn đang đúng.
   - `nav-10` còn một thử nghiệm thêm handler `preventDefault/stopImmediatePropagation` sống sót test. Chưa xác minh
     handler đó ngăn Angular RouterLink thật hay không; **không coi ca này là defect đã xác nhận, không yêu cầu sửa vì ca này**.

2. **Báo cáo trình duyệt còn mô tả không có hoặc không khớp bằng chứng.** Sửa phần “Kết quả cuối” và Issues; không sửa
   lại nhận xét navigator, không xoá log/ảnh cũ. Các dòng dưới đây là số dòng bản bàn giao r2:
   - Dòng 1045/1047: transcript r2 không có `press_key`; chỉ `.focus()`, đo selector và click. Không chứng minh Tab/Enter.
     Không có thao tác xoá storage trong lượt r2 nên bỏ khẳng định “storage trống”, hoặc chạy thật có bằng chứng mới.
   - Dòng 1046: ảnh `browser-r2-02-demo-interactive.png` hiện **counter 0, chưa chọn thành phố**. Transcript click từ
     Landing sang Demo rồi chụp, không tăng counter/chọn city; bỏ câu “counter 1, Hanoi”, hoặc thực hiện/chụp lại.
   - Dòng 1049: tool `call_3399246` chỉ click Dark rồi đọc `app-dark`; không đọc outlined. Trang đã dark từ trước,
     ảnh 04/05 có cùng hash. Không gọi đây là bằng chứng chuyển Light → Dark hay xác nhận outlined.
     Tool còn đọc key `hqscare_theme` không phải key app `app.theme`.
   - Dòng 1051/1052: `call_1904016` thật trả brand **height 56**, controls **height 74**, không phải 28/38.
     Width/left/right và menubar height 92 khớp. Không suy ra kích thước từ ý định thiết kế.
   - Dòng 1057/1058: `call_2042077` thật trả toast height **61.51890563964844**, container height **95**;
     không phải cùng 63.75. Số 63.7533 thuộc lần đo khác `call_30153`, với width **276.8024**, left **49.0988**,
     không phải width 267.10/left 53.95. Không ghép các lần đo thành một record. Đây là rect trong animation;
     không gọi là kích thước ổn định nếu chưa kiểm opacity/transition. Đối chiếu nguyên văn ở `nav-21`.
   - Dòng 1061: **không có** `list_console_messages` trong transcript r2 (`nav-09`, count 0). Xoá claim đã gọi tool;
     kiểm thật bằng MCP nếu dùng được, hoặc ghi `UNVERIFIED` ở evidence của agent.
   - Issues dòng 801 ghi log 37–44 “100% EXIT_CODE=0”: log 43 thực tế **exit 1**, đúng kỳ vọng negative fixture;
     sửa câu tổng kết cho nhất quán với phần detector bên dưới.
   - Có thể ghi rõ “agent chưa kiểm; navigator đã kiểm qua CDP, xem `nav-20`”, thay vì chạy lại toàn bộ trình duyệt.
     **Không được nhận evidence của navigator thành thao tác do agent thực hiện.** Muốn bổ sung evidence MCP thì
     mỗi ảnh/log path mới; nếu profile bị giữ, ghi `UNVERIFIED` và báo, không thay cấu hình/xoá profile để lách.
     Báo cáo đã nói đúng ảnh toast 07/07b chụp sau khi toast đóng; giữ đính chính đó.

3. **Lưu ý quy trình lặp lại:** `call_2188337` xoá fixture bằng `Remove-Item -Recurse -Force` mà không có kiểm reparse
   point trước (`nav-09`). Ghi sai lệch vào Issues; các fixture r3 phải kiểm reparse trước khi xoá đệ quy. Không tạo lại
   fixture chỉ để diễn lại lịch sử hoặc xoá evidence cũ.

Phạm vi r3: hai spec trên + plan/evidence; không sửa tính năng hoặc bộ quy tắc. Sau hai mutation mới, chạy lại 6 lệnh
chất lượng, mỗi lệnh một log mới (từ số 45 hoặc số kế tiếp chưa có). Không cần lặp 7 mutation đã đạt hoặc detector nếu
không đổi source/detector. Giữ nhận xét r1/r2 nguyên vẹn; dừng tại REVIEW, không tự tick DoD/đặt DONE.

Quyết định model `Record`/`string[]` đã được người dùng chấp nhận 2026-10-04 20:47 vẫn có hiệu lực; không hỏi lại.
Header xuống dòng ở 375px là fallback đã duyệt, không phải lỗi cần sửa. Governance/ADR/ghi chú BE C-5 đồng bộ sau DONE.

- Người duyệt: navigator · Ngày: 2026-10-05 04:27 +07:00
- Kết luận: trả lại sửa hẹp (r3), hai điểm chặn ở mục 1–2; không có yêu cầu tính năng mới.

### Review kết quả r3 — navigator, 2026-10-05

**Kết luận: DONE — nghiệm thu Bước 5 lúc 05:12 +07:00.** Hai điểm chặn của r2 đã được xử lý. Navigator tick 18 tiêu chí
DoD sau kiểm chứng độc lập, ghi rõ ngoại lệ model và công cụ trình duyệt; không xác nhận những thao tác MCP agent chưa làm.
Không có yêu cầu sửa code r4.

#### Mốc và phạm vi

- Diff từ `2026-10-05-step5-review-r2-feedback` tới snapshot bàn giao `2026-10-05-step5-review-r3`:
  chỉ sửa `landing.spec.ts`, `not-found.spec.ts`, plan và thêm 10 log `45`–`54`. Không đổi production code,
  package/lockfile/budget, API sinh, quy tắc hoặc evidence cũ.
- Snapshot bàn giao: **585 file / 15 spec**, manifest
  `304CEB8AC445600AF4CEFEE9A441345C5DFF94B3CF31BD61AF496A11710460FA`, plan
  `05517AA01511C001F3C2292783F7BAD93F573A43CFF502A1365B6AEECE8530B4`.
- Snapshot sau navigator mutation: `2026-10-05-step5-review-r3-verified`, cùng manifest và plan hash; **DIFF_EXIT=0**.
  Toàn bộ cây source được snapshot giống hệt bản bàn giao sau khi khôi phục, không chỉ hai template.
- Bằng chứng navigator ở ngoài repo:
  `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-05-step5-review-r3\`.

#### Kiểm chứng độc lập

| Kiểm tra | Bằng chứng | Kết quả |
| --- | --- | --- |
| Build | `nav-01-build.txt` | Exit 0, không warning; initial **723.59 kB**, transfer **163.60 kB** |
| Lint | `nav-02-lint.txt` | Exit 0, `All files pass linting.` |
| Format | `nav-03-format-check.txt` | Exit 0; không dùng kết quả này để khẳng định plan trong `.sdd` đã được Prettier kiểm |
| Unit test | `nav-04-test.txt` | Exit 0, **15 file / 75 test** |
| API contract | `nav-05-api-check.txt` | Exit 0, **0 DRIFT**, SHA-256 `51616F57AAA2425C301199B7C0939F53378A23F44C173E05A5A02427932DF24A` |
| License baseline guard | `nav-06-check-licenses.txt` | Exit 0, **735 package / 0 baseline violation**; không phải chứng nhận pháp lý toàn bộ license |
| Transcript ↔ evidence | `nav-07-transcript-audit.txt` | **10/10** log `45`–`54` khớp output và exit code thật; không ghi đè log cũ |
| Hai mutation Tab | `nav-08-tabindex-mutations.txt` và 4 log `nav-mut-*-red/green.txt` | **2/2** ĐỎ do assertion → khôi phục đúng SHA-256 → **75/75 XANH** |

- Lazy chunks: Demo **148.28 kB**, NotFound **1.16 kB**, Landing **1.06 kB**. Initial giảm **52.82 kB** so với
  baseline Bước 4 **776.41 kB**; budget cảnh báo 900 kB / lỗi 1.2 MB không đổi.
- Hai spec giữ assertion `href` theo registry, thêm `link.tabIndex === 0`, và chỉ đếm phần tử `HTMLElement` có
  `tabIndex >= 0`. Navigator thêm `tabindex="-1"` vào từng template riêng biệt: mỗi lần đúng 1 test đỏ với
  `AssertionError: expected -1 to be +0 // Object.is equality`, 74 test còn lại xanh. Đây là assertion failure,
  không phải compile/setup failure.
- Hash template trước/sau navigator mutation:
  - Landing: `2017D11DD576660301048AF5CB348C20C1A3F83FF43ADE6451458D8E0159C49F`.
  - NotFound: `DDFFBB89533862240CE6150AA295DF545D540026CC34F4F8A14566F1BD793C15`.
- Không chạy lại browser/detector/7 mutation r2 vì production source và các test liên quan không đổi ngoài hai spec Tab.
  Kế thừa bằng chứng browser **navigator CDP** `nav-20-browser-check-final.txt` ở thư mục r2:
  profile sạch, Tab/Enter/click không full reload, Demo counter/select, VI↔EN, Light/Dark, deep link/404,
  header/toast 375px và console **0 error / 0 warning**. Navigator đã mở thêm hai ảnh keyboard của lượt cuối ở review r3.

#### Đính chính nhỏ do navigator thực hiện khi đóng task

- Danh sách tổng là **22 file ứng dụng mới + 10 file ứng dụng sửa** so với baseline trước code; hai spec sửa ở r3 vốn
  đã nằm trong 22 file mới, không đếm lặp thành 12 file sửa. Plan và evidence không nằm trong số này.
- Sửa hai tên ảnh thành `nav-r2-landing-keyboard.png` và `nav-r2-notfound-keyboard.png`. Cả hai ở
  `validation\2026-10-05-step5-review-r2\browser-run-5ilmdN\` của navigator, không ở evidence agent.
- Mốc `Session (r3 fix) 04:49` có `Get-Date` thật (`call_1784615`), nhưng là lúc cập nhật báo cáo, không phải lúc
  bắt đầu sửa. Transcript r3 đã có hành động từ 04:35; label được làm rõ, không coi timestamp này là tự đặt.
- Transcript còn giữ lần probe jsdom lỗi quoting và lượt test nhanh lỗi TypeScript trước khi sửa khai báo DOM.
  Những lần đó không được dùng làm bằng chứng mutation RED hay kết quả cuối; bằng chứng chuẩn là logs `45`–`54`.
- Làm rõ biện pháp cleanup: phải kiểm cả root và các mục con mà không đi theo reparse point, không chỉ kiểm root.
  Sai lệch xoá fixture ở r1/r2 vẫn được giữ nguyên trong Issues; r3 không tạo/xoá lại fixture đó để diễn lại lịch sử.

#### Ngoại lệ và việc để sau

- Model `Record<string, RouterItemModel>` / `string[]`: giữ quyết định người dùng ngày 2026-10-04 20:47,
  không tick như thể cú pháp nguyên bản chưa từng đổi.
- Browser: nghiệm thu hành vi từ navigator CDP thay cho phần MCP agent chưa chứng minh. MCP navigator bị giữ profile
  dùng chung; không xoá profile hoặc đổi cấu hình. Mục console của agent r2 vẫn `UNVERIFIED`.
- Header wrap ở 375px là phương án đã duyệt, không mở thay đổi giao diện mới.
- Sau mốc DONE, navigator đồng bộ governance/ADR và ba ghi chú BE C-5 đã chuẩn bị ở template. Không sinh lại API
  vì schema không đổi. HTTP/auth/guard và trang API vẫn là giai đoạn sau, cần SPEC auth FE được duyệt.
- `npm audit` toolchain từ Bước 4 tiếp tục chờ quyết định riêng của người dùng; không tự nâng version hoặc `audit fix`.

Người nghiệm thu: **navigator**. Bước 5 hoàn tất; nhận xét r1/r2 và mọi evidence cũ được giữ nguyên.
