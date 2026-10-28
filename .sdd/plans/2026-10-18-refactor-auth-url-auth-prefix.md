# [T-20261018-auth-url-prefix]: Đổi URL auth thành /auth/login, /auth/register và cấu hình redirects

**Status:** DONE
(Navigator nghiệm thu 2026-10-19 sau review kết quả r2; agent bàn giao REVIEW, không tự tick nghiệm thu)
**Loại:** SHELL
**Spec:** không cần — SHELL
**Session:** 2026-10-18 22:52 +07:00 (lập DRAFT r1); 2026-10-18 23:06 +07:00 (sửa gộp R1–R3 theo review r1 Navigator); 2026-10-18 23:21 +07:00 (triển khai theo plan APPROVED kèm 2 làm rõ); 2026-10-18 23:54 +07:00 (hoàn tất triển khai, 5 mutation, 6 evidence, chuyển REVIEW); 2026-10-19 00:44 +07:00 (trả sửa R1 whitelist providers/vị trí lồng & R2 bàn giao/evidence theo review r1 Navigator)

## Intent (WHAT + WHY, không phải HOW)

- **WHAT:**
  1. Đổi URL các trang xác thực thành `/auth/login` và `/auth/register` bằng cách cập nhật `ROUTES_REGISTRY` (`login.path: 'auth/login'`, `login.router: '/auth/login'`; `register.path: 'auth/register'`, `register.router: '/auth/register'`).
  2. Cấu hình route kỹ thuật redirect `/auth` về `/auth/login` với `pathMatch: 'full'` sử dụng `RedirectFunction` tạo `UrlTree` bảo toàn đầy đủ `queryParams` (bao gồm `returnUrl` lồng/encoded) và `fragment`.
  3. Cấu hình các route kỹ thuật redirect tương thích liên kết cũ: `/login` -> `/auth/login` và `/register` -> `/auth/register`, cả hai đều `pathMatch: 'full'`, sử dụng `RedirectFunction` bảo toàn `queryParams` và `fragment` qua `UrlTree`. Bất kỳ subpath không tồn tại nào (ví dụ `/login/extra`) đều không khớp và đi vào 404.
  4. Cập nhật mọi lời gọi navigation nội bộ trong toàn codebase sang `ROUTES_REGISTRY.login.router` (bao gồm 11 vị trí trong `auth.service.ts`, 1 vị trí trong `error.interceptor.ts`, và `auth.guard.ts`), đồng thời cập nhật các test liên quan (`auth.service.spec.ts`, `auth-regression.spec.ts`, `error.interceptor.spec.ts`, `auth.guard.spec.ts`). Tuyệt đối không giữ URL hardcode rải rác.
  5. Cập nhật `validateReturnUrl` trong `auth.guard.ts`: từ chối các URL auth thuộc prefix `/auth` (`/auth`, `/auth/login`, `/auth/register`, `/auth;...`) và tiếp tục từ chối các URL cũ (`/login`, `/register`, `/403`, `/404`) để ngăn triệt để vòng lặp redirect (redirect loop).
  6. Mở rộng invariant test trong `app.routes.spec.ts`: xây dựng whitelist exact chỉ chấp nhận đúng ba route redirect kỹ thuật top-level `/auth`, `/login`, `/register` với `pathMatch: 'full'`, đích đến tương ứng registry, không có children/loaders/components/title/data/guards hoặc metadata trái phép; bổ sung negative tests từ chối redirect ngoài danh mục hoặc redirect mang metadata trái phép.
- **WHY:**
  - Chuẩn hóa cấu trúc không gian tên URL cho toàn bộ phân hệ xác thực theo tiền tố `/auth/*`, quản lý tập trung qua `ROUTES_REGISTRY` làm SSoT.
  - Khắc phục cơ chế redirect string của Angular vốn làm mất query parameters (như `/login?returnUrl=%2Fdemo` bị mất query thành `/auth/login`), đảm bảo `RedirectFunction` trả `UrlTree` giữ nguyên vẹn queryParams và fragment.
  - Loại bỏ hoàn toàn URL hardcode trong `auth.service.ts` và `error.interceptor.ts`, bảo đảm mọi navigation tuân thủ quy tắc registry mà không làm thay đổi logic auth/token/lock hay tiêu chí review của auth foundation.
  - Whitelist exact và negative tests bảo vệ kiến trúc route tree không bị lọt các route redirect tùy tiện.

## Definition of Done của task

- [x] `ROUTES_REGISTRY` cập nhật `login.path: 'auth/login'`, `login.router: '/auth/login'` và `register.path: 'auth/register'`, `register.router: '/auth/register'`. Các thuộc tính `title`, `displayInNav`, `icon`, `protected: false`, `guestOnly: true` được giữ nguyên vẹn.
- [x] Cấu trúc `src/app/app.routes.ts` giữ nguyên delegate rỗng `path: ''` nạp lazy `AUTH_ROUTES` ngoài `AppLayout`, bảo đảm các trang auth hiển thị độc lập ngoài shell layout.
- [x] `src/app/features/auth/auth.routes.ts` khai báo đầy đủ các route theo đúng thứ tự và cấu hình:
  1. Route redirect kỹ thuật: `{ path: 'auth', pathMatch: 'full', redirectTo: redirectToLogin }` sử dụng `RedirectFunction` trả `UrlTree` bảo toàn `queryParams` và `fragment`.
  2. Route leaf `ROUTES_REGISTRY.login` nạp component `Login` qua `routeFor`.
  3. Route leaf `ROUTES_REGISTRY.register` nạp component `Register` qua `routeFor`.
  4. Route redirect kỹ thuật tương thích: `{ path: 'login', pathMatch: 'full', redirectTo: redirectToLogin }` sử dụng `RedirectFunction` bảo toàn `queryParams` và `fragment`.
  5. Route redirect kỹ thuật tương thích: `{ path: 'register', pathMatch: 'full', redirectTo: redirectToRegister }` sử dụng `RedirectFunction` bảo toàn `queryParams` và `fragment`.
  Mọi redirect đều có `pathMatch: 'full'`; URL không khớp chính xác (như `/login/extra`) chuyển tiếp sang 404.
- [x] `src/app/core/routing/auth.guard.ts`:
  - `authGuard` điều hướng người dùng ẩn danh (anonymous) về `ROUTES_REGISTRY.login.router` (`/auth/login`), kèm `returnUrl` đã sanitize nếu hợp lệ. Không hardcode chuỗi URL.
  - `validateReturnUrl` từ chối các URL thuộc prefix `/auth` (`/auth`, `/auth/login`, `/auth/register`, `/auth;...`) và các URL cũ (`/login`, `/register`, `/403`, `/404`), fallback về `'/'`.
- [x] Thay thế toàn bộ 11 vị trí `router.navigate(['/login'])` trong `src/app/core/auth/auth.service.ts` và 1 vị trí trong `src/app/core/http/error.interceptor.ts` thành `[ROUTES_REGISTRY.login.router]`, kèm import `{ ROUTES_REGISTRY } from '@core/routing/routes.registry'`. Không thay đổi logic token, storage, locks, epoch, error handling.
- [x] Cập nhật các test liên quan đến `auth.service.ts` và `error.interceptor.ts`:
  - `src/app/core/auth/auth.service.spec.ts`: cập nhật các assertion kỳ vọng `toHaveBeenCalledWith(['/auth/login'])` (sử dụng literal string trong test assertion độc lập để kiểm chứng canonical URL).
  - `src/app/core/auth/auth-regression.spec.ts`: cập nhật các assertion kỳ vọng `toHaveBeenCalledWith(['/auth/login'])` (dùng literal string `/auth/login`).
  - `src/app/core/http/error.interceptor.spec.ts`: cập nhật assertion kỳ vọng `toHaveBeenCalledWith(['/auth/login'])`.
- [x] `guestGuard` bảo toàn cơ chế: người dùng đã đăng nhập truy cập `/auth/login` hoặc `/auth/register` bị điều hướng về safe `returnUrl` hoặc `'/'`.
- [x] Mọi link và điều hướng nội bộ (`login.html`, `register.html`, `register.ts`, `menu-builder.ts`) tự động trỏ đến URL mới thông qua `ROUTES_REGISTRY`, không hardcode chuỗi URL rải rác.
- [x] Whitelist route kỹ thuật trong `app.routes.spec.ts` được cập nhật chính xác (R3):
  - Nhận diện đúng ba route redirect top-level `/auth`, `/login`, `/register` với `pathMatch === 'full'`.
  - Kiểm chứng các route này không có children, loadChildren, component, loadComponent, title, data, canActivate hay metadata thực thi.
  - Tổng số redirect technical routes trong toàn cây route phải bằng đúng 3.
  - Có negative tests chứng minh: thêm redirect ngoài whitelist (như `extra`) hoặc gắn guard/title/data/children vào redirect route sẽ bị `resolveRouteTree` từ chối ngay.
- [x] Invariant test toàn cây route `resolveRouteTree` chứng minh: mỗi item trong `ROUTES_REGISTRY` có đúng 1 leaf route, canonical URL khớp chính xác `item.router` (`/auth/login`, `/auth/register`), guards gắn đúng.
- [x] Test suite tích hợp `routing-integration.spec.ts` và `app.routes.spec.ts` kiểm chứng toàn diện bằng Router thật:
  - Direct navigation đến `/auth/login` và `/auth/register` render đúng component ngoài layout; test assert bằng URL literal độc lập `/auth/login` và `/auth/register`.
  - Navigation đến `/auth` redirect sang `/auth/login`, giữ nguyên query/fragment (như `/auth?returnUrl=%2Fdemo#sec` -> `/auth/login?returnUrl=%2Fdemo#sec`).
  - Navigation đến `/login` redirect sang `/auth/login`, giữ nguyên query/fragment (như `/login?returnUrl=%2Fdemo` -> `/auth/login?returnUrl=%2Fdemo`).
  - Navigation đến `/register` redirect sang `/auth/register`, giữ nguyên query/fragment.
  - Subpath không tồn tại như `/login/extra` đi vào 404 (do `pathMatch: 'full'`).
  - Guard settlement và redirect người dùng ẩn danh từ protected route về `/auth/login?returnUrl=...`.
  - Hệ thống toast toàn cục (`MessageService`) và layout shell unmount/remount hoạt động ổn định không bị hồi quy.
- [x] Không thay đổi logic core auth, token storage, Web Locks, interceptors, và không can thiệp vào các tiêu chí kiểm thử của task auth foundation đang `REVIEW`. Không gọi BE hoặc lặp Ca B/refresh hai tab.
- [x] Chạy Mutation Testing có mục tiêu đạt RED khi làm sai hành vi redirect (mất query/fragment, sai target) / guard / registry -> khôi phục byte-exact -> GREEN.
- [x] Bằng chứng kiểm tra giao diện trực quan trên trình duyệt thực qua Chrome DevTools: test navigation URL mới, redirects, responsive 375px & desktop.
- [x] Tuân thủ 6 lệnh kiểm tra chất lượng chuẩn trong `AGENTS.md` chạy qua wrapper `run-evidence.ps1` với exit code thật.
- [x] Dừng ở `REVIEW`, không tự ý tick DoD/AC hay chuyển `DONE`.

## Execution Plan — chờ duyệt trước khi code

Rule đã đọc: `.rules/routing.md`, `.rules/angular.md`, `.rules/styling.md`, `.rules/http-auth.md`, `.rules/testing.md`, `.rules/i18n.md`, `AGENTS.md`, `CLAUDE.md`, ADR-FE-004, ADR-FE-006, ADR-FE-007.
Component PrimeNG: không thêm component PrimeNG mới. Sử dụng các component hiện có: `Toast`, `Menubar`, `Button`, `InputText`, `Message`.

| # | Bước | File tạo / sửa | Kiểm chứng |
| --- | --- | --- | --- |
| 1 | Cập nhật `ROUTES_REGISTRY` trong `routes.registry.ts`: đổi `login.path` thành `'auth/login'`, `login.router` thành `'/auth/login'`; `register.path` thành `'auth/register'`, `register.router` thành `'/auth/register'`. Cập nhật unit test invariant trong `routes.registry.spec.ts`. | `src/app/core/routing/routes.registry.ts`, `src/app/core/routing/routes.registry.spec.ts` | `npm test -- --watch=false --include=src/app/core/routing/routes.registry.spec.ts` qua wrapper |
| 2 | Cập nhật `auth.guard.ts`: đổi anonymous redirect target thành `ROUTES_REGISTRY.login.router`; bổ sung `'auth'` vào danh sách primary segments bị từ chối trong `validateReturnUrl`. Cập nhật unit test trong `auth.guard.spec.ts`. | `src/app/core/routing/auth.guard.ts`, `src/app/core/routing/auth.guard.spec.ts` | `npm test -- --watch=false --include=src/app/core/routing/auth.guard.spec.ts` qua wrapper |
| 3 | Cập nhật `auth.routes.ts`: định nghĩa `RedirectFunction` bảo toàn queryParams/fragment trả `UrlTree`; thêm redirect `/auth`, `/login`, `/register` với `pathMatch: 'full'`; giữ 2 leaf routes qua `routeFor`. | `src/app/features/auth/auth.routes.ts` | `npm run build` qua wrapper |
| 4 | Cập nhật 11 vị trí `router.navigate(['/login'])` trong `auth.service.ts` và 1 vị trí trong `error.interceptor.ts` sang `[ROUTES_REGISTRY.login.router]`, kèm import tương ứng. Cập nhật test `auth.service.spec.ts`, `auth-regression.spec.ts`, `error.interceptor.spec.ts` với expectation literal `/auth/login`. | `src/app/core/auth/auth.service.ts`, `src/app/core/auth/auth.service.spec.ts`, `src/app/core/auth/auth-regression.spec.ts`, `src/app/core/http/error.interceptor.ts`, `src/app/core/http/error.interceptor.spec.ts` | `npm test -- --watch=false --include=src/app/core/auth/auth.service.spec.ts` và `src/app/core/http/error.interceptor.spec.ts` qua wrapper |
| 5 | Cập nhật test `menu-builder.spec.ts` và `register.spec.ts`: cập nhật URL kỳ vọng sang `/auth/login` và `/auth/register` (sử dụng literal string trong test assertion độc lập). | `src/app/layout/menu-builder.spec.ts`, `src/app/features/auth/register/register.spec.ts` | `npm test -- --watch=false --include=src/app/layout/menu-builder.spec.ts` và `src/app/features/auth/register/register.spec.ts` qua wrapper |
| 6 | Cập nhật `app.routes.spec.ts`: xây dựng whitelist exact cho đúng 3 redirect technical routes (`/auth`, `/login`, `/register`) với `pathMatch: 'full'` và không mang metadata; bổ sung negative tests; bổ sung test navigation cho URL mới và các luồng redirect giữ queryParams/fragment. | `src/app/app.routes.spec.ts` | `npm test -- --watch=false --include=src/app/app.routes.spec.ts` qua wrapper |
| 7 | Cập nhật `routing-integration.spec.ts`: cập nhật các kịch bản chuyển trang không layout, dynamic page title, guard settlement và anonymous redirect sang `/auth/login`; bổ sung test backward compatibility redirect bảo toàn query parameters và fragment; test `/login/extra` đi vào 404. | `src/app/core/routing/routing-integration.spec.ts` | `npm test -- --watch=false --include=src/app/core/routing/routing-integration.spec.ts` qua wrapper |
| 8 | Chạy Mutation Testing có mục tiêu (5 vị trí: bỏ redirect queryParams trong RedirectFunction, vi phạm whitelist redirect, đổi target anonymous redirect trong `auth.guard.ts`, bỏ kiểm tra `'auth'` trong `validateReturnUrl`, sửa path trong `ROUTES_REGISTRY`) chứng minh RED -> khôi phục byte-exact -> GREEN. | File tạm / khôi phục file gốc | Log test RED -> restore -> GREEN qua wrapper |
| 9 | Kiểm chứng giao diện trên trình duyệt thực qua Chrome DevTools: chụp ảnh & snapshot DOM cho `/auth/login`, `/auth/register`, redirect từ `/auth`, `/login`, `/register` kèm queryParams, kiểm tra subpath không tồn tại `/login/extra` vào 404, responsive desktop và 375px. | Evidence browser logs & screenshots | Báo cáo kiểm chứng UI |
| 10 | Chạy 6 kiểm tra chất lượng chuẩn qua `run-evidence.ps1`: build, lint, format:check, test, api:check, check:licenses. Lưu log evidence. | Evidence log files `.sdd/evidence/2026-10-18-refactor-auth-url-auth-prefix/*.txt` | Toàn bộ 6 scripts exit 0 |
| 11 | Báo cáo kết quả, cập nhật tiến độ và chuyển trạng thái task sang `REVIEW`. | Plan file `.sdd/plans/2026-10-18-refactor-auth-url-auth-prefix.md` | Báo cáo REVIEW |

Files **không** đụng tới:
- `src/app/core/auth/auth.model.ts`, `src/app/core/auth/auth-cookie.util.ts`, `src/app/core/auth/web-locks.ts`, `src/app/core/auth/tab-sync.service.ts`, `src/app/core/auth/token-storage.service.ts` (không thay đổi logic auth/token/lock/epoch hoặc tiêu chí review của auth foundation).
- `src/app/core/http/auth.interceptor.ts` (không thay đổi interceptor gắn access token).
- `src/app/core/api/*` (code sinh bởi ng-openapi-gen).
- `src/app/features/landing/*`, `src/app/features/demo/*`, `src/app/features/forbidden/*`, `src/app/features/not-found/*`.
- `src/environments/*`, backend repo, navigator repo.
- Không thêm hoặc sửa package dependencies trong `package.json`.
- Không tự ý sửa các tài liệu quy tắc và ADRs (`AGENTS.md`, `CLAUDE.md`, `.rules/*`, `.sdd/rfcs/*`).

### Chi tiết thiết kế kỹ thuật

#### 1. Yêu cầu đã chốt vs Đề xuất cần duyệt
- **Đã chốt:**
  1. Đổi URL auth thành `/auth/login` và `/auth/register`.
  2. `/auth` redirect tới `/auth/login` với `pathMatch: 'full'` và bảo toàn queryParams/fragment.
  3. Giữ auth lazy-loaded ngoài `AppLayout`.
  4. Cập nhật `ROUTES_REGISTRY` và mọi link/navigation/guard fallback/test liên quan, không hardcode URL rải rác.
  5. Cập nhật đích navigation trong `auth.service.ts` (11 chỗ) và `error.interceptor.ts` (1 chỗ) sang `ROUTES_REGISTRY.login.router`.
  6. Giữ guard, returnUrl và metadata hiện tại; không thay logic HTTP/auth hoặc tiêu chí task auth đang REVIEW.
- **Đề xuất đã thống nhất:**
  1. *Cơ chế RedirectFunction (giải quyết R1):* Sử dụng `RedirectFunction` trong Angular Router trả về `UrlTree` với snapshot queryParams và fragment:
     ```typescript
     // Helper for redirecting to target route while preserving queryParams and fragment
     export const redirectToRoute = (targetUrl: string): RedirectFunction => {
       return (snapshot) => {
         const router = inject(Router);
         return router.createUrlTree([targetUrl], {
           queryParams: snapshot.queryParams,
           fragment: snapshot.fragment ?? undefined,
         });
       };
     };
     ```
     Áp dụng cho `/auth`, `/login`, và `/register`. Cả ba đều có `pathMatch: 'full'`.
  2. *Cập nhật navigation nội bộ (giải quyết R2):* Thay thế 11 vị trí `router.navigate(['/login'])` trong `auth.service.ts` và 1 vị trí trong `error.interceptor.ts` thành `[ROUTES_REGISTRY.login.router]`. Cập nhật các test liên quan với assertion độc lập bằng literal `'/auth/login'`.
  3. *Whitelist exact cho redirect routes (giải quyết R3):* Trong `resolveRouteTree`, chỉ chấp nhận đúng ba route redirect `{ path: 'auth' | 'login' | 'register', pathMatch: 'full', redirectTo: ... }`, assert không có metadata thừa, và kiểm tra tổng số lượng redirect routes bằng đúng 3. Bổ sung negative tests từ chối redirect ngoài danh mục hoặc có metadata vi phạm.

#### 2. Cấu trúc `ROUTES_REGISTRY`
```typescript
export const ROUTES_REGISTRY = {
  home: {
    path: '',
    router: '/',
    title: 'nav.home',
    displayInNav: true,
    icon: 'pi pi-home',
    protected: false,
  },
  demo: {
    path: 'demo',
    router: '/demo',
    title: 'nav.demo',
    displayInNav: true,
    icon: 'pi pi-box',
    protected: false,
  },
  login: {
    path: 'auth/login',
    router: '/auth/login',
    title: 'nav.login',
    displayInNav: true,
    icon: 'pi pi-sign-in',
    protected: false,
    guestOnly: true,
  },
  register: {
    path: 'auth/register',
    router: '/auth/register',
    title: 'nav.register',
    displayInNav: true,
    icon: 'pi pi-user-plus',
    protected: false,
    guestOnly: true,
  },
  forbidden: {
    path: '403',
    router: '/403',
    title: 'nav.forbidden',
    displayInNav: false,
    icon: 'pi pi-lock',
    protected: false,
  },
  notFound: {
    path: '404',
    router: '/404',
    title: 'nav.notFound',
    displayInNav: false,
    icon: 'pi pi-exclamation-triangle',
    protected: false,
  },
} satisfies RouterChildModel;
```

#### 3. Cấu trúc `auth.routes.ts`
```typescript
import { inject } from '@angular/core';
import { RedirectFunction, Router, Routes } from '@angular/router';
import { routeFor } from '@core/routing/route-for';
import { ROUTES_REGISTRY } from '@core/routing/routes.registry';

/**
 * Creates a RedirectFunction that preserves queryParams and fragment.
 */
export const createPreservingRedirect = (targetUrl: string): RedirectFunction => {
  return (snapshot) => {
    const router = inject(Router);
    return router.createUrlTree([targetUrl], {
      queryParams: snapshot.queryParams,
      fragment: snapshot.fragment ?? undefined,
    });
  };
};

export const AUTH_ROUTES: Routes = [
  // 1. Technical redirect /auth -> /auth/login with full match and query preservation
  {
    path: 'auth',
    pathMatch: 'full',
    redirectTo: createPreservingRedirect(ROUTES_REGISTRY.login.router),
  },

  // 2. Leaf routes for Login and Register
  routeFor(ROUTES_REGISTRY.login, {
    loadComponent: () => import('./login/login').then((m) => m.Login),
  }),
  routeFor(ROUTES_REGISTRY.register, {
    loadComponent: () => import('./register/register').then((m) => m.Register),
  }),

  // 3. Technical redirects for backward compatibility (/login and /register)
  {
    path: 'login',
    pathMatch: 'full',
    redirectTo: createPreservingRedirect(ROUTES_REGISTRY.login.router),
  },
  {
    path: 'register',
    pathMatch: 'full',
    redirectTo: createPreservingRedirect(ROUTES_REGISTRY.register.router),
  },
];
```

#### 4. Cập nhật `auth.guard.ts`
```typescript
// Inside validateReturnUrl:
const segments = currentPath.split('/').filter(Boolean);
if (segments.length > 0) {
  const primarySegment = segments[0].split(';')[0].toLowerCase();
  if (['auth', 'login', 'register', '403', '404'].includes(primarySegment)) {
    return DEFAULT_URL;
  }
}

// Inside authGuard anonymous branch:
const loginPath = ROUTES_REGISTRY.login.router;
const safeReturn = sanitizeReturnUrl(state.url);
if (safeReturn) {
  return router.createUrlTree([loginPath], {
    queryParams: { returnUrl: safeReturn },
  });
}

return router.createUrlTree([loginPath]);
```

#### 5. Cập nhật `auth.service.ts` và `error.interceptor.ts`
```typescript
// Inside auth.service.ts (11 locations) and error.interceptor.ts (1 location):
// Replace hardcoded '/login' with ROUTES_REGISTRY.login.router:
import { ROUTES_REGISTRY } from '@core/routing/routes.registry';

// Example in auth.service.ts:
void this.router.navigate([ROUTES_REGISTRY.login.router]);

// Example in error.interceptor.ts:
void router?.navigate([ROUTES_REGISTRY.login.router]);
```

#### 6. Whitelist exact và invariant trong `app.routes.spec.ts`
```typescript
// TechnicalRoute interface includes redirect
interface TechnicalRoute {
  type: 'shell-layout' | 'lazy-delegate' | 'wildcard' | 'redirect';
  path: string | undefined;
  route: Route;
}

// Approved exact redirect whitelist:
const APPROVED_REDIRECTS = new Set(['auth', 'login', 'register']);

// Inside resolveRouteTree:
if (r.redirectTo) {
  if (!r.path || !APPROVED_REDIRECTS.has(r.path)) {
    throw new Error(`Unauthorized redirect route: path='${r.path}' is not in approved whitelist`);
  }
  if (r.pathMatch !== 'full') {
    throw new Error(`Redirect route path='${r.path}' must have pathMatch: 'full'`);
  }
  if (
    r.children ||
    r.loadChildren ||
    r.loadComponent ||
    r.component ||
    r.title ||
    r.data ||
    r.canActivate
  ) {
    throw new Error(`Redirect route path='${r.path}' carries unauthorized metadata, children, or handlers`);
  }
  technicalRoutes.push({ type: 'redirect', path: r.path, route: r });
  continue;
}
```

### Test Strategy
- **Unit test `ROUTES_REGISTRY`:** Kiểm tra invariant đệ quy `validateRegistryStructure` với path `'auth/login'` và `'auth/register'` ghép thành đúng `router` `'/auth/login'` và `'/auth/register'`.
- **Unit test `auth.guard.ts`:**
  - Bổ sung các test cases cho `validateReturnUrl`: `/auth`, `/auth/login`, `/auth/register`, `/auth;param=1`, `/auth/login?param=1`, `/(auth/login)` đều phải fallback về `'/'`. Tiếp tục kiểm tra các ca cũ `/login`, `/register`.
  - Kiểm tra `authGuard` khi anonymous trả về `UrlTree` trỏ tới `ROUTES_REGISTRY.login.router` (`/auth/login`) có hoặc không có `returnUrl`.
- **Unit test `auth.service.spec.ts` & `auth-regression.spec.ts`:**
  - Kiểm tra các lệnh điều hướng logout, token hết hạn, session invalidation: assert độc lập bằng literal `expect(routerMock.navigate).toHaveBeenCalledWith(['/auth/login'])`.
- **Unit test `error.interceptor.spec.ts`:**
  - Kiểm tra 401 unauthenticated redirect: assert `expect(routerMock.navigate).toHaveBeenCalledWith(['/auth/login'])`.
- **Unit test `app.routes.spec.ts`:**
  - Whitelist exact kiểm tra đúng 3 redirect routes kỹ thuật (`/auth`, `/login`, `/register`).
  - Negative tests:
    + Thêm `{ path: 'extra', pathMatch: 'full', redirectTo: ... }` -> ném lỗi `Unauthorized redirect route`.
    + Thêm `{ path: 'auth', redirectTo: ... }` (thiếu `pathMatch: 'full'`) -> ném lỗi `must have pathMatch: 'full'`.
    + Thêm redirect mang `canActivate` hoặc `title` hoặc `data` -> ném lỗi unauthorized metadata.
  - Assert 1-1 giữa registry items và leaf routes (canonical URL là `/auth/login` và `/auth/register`).
  - Kiểm tra điều hướng thực tế bằng Router:
    + Navigate `/auth/login` nạp `Login`.
    + Navigate `/auth/register` nạp `Register`.
    + Navigate `/auth` redirect sang `/auth/login`, giữ queryParams và fragment.
    + Navigate `/login` redirect sang `/auth/login`, giữ queryParams và fragment (ví dụ `/login?returnUrl=%2Fdemo` -> `/auth/login?returnUrl=%2Fdemo`).
    + Navigate `/register` redirect sang `/auth/register`, giữ queryParams và fragment.
    + Subpath không tồn tại `/login/extra` đi vào 404.
    + Đảm bảo `/auth/login` và `/auth/register` không bị redirect mặc định bắt nhầm.
- **Integration test `routing-integration.spec.ts`:**
  - Thử nghiệm trên fixture `App` thật: unmount `AppLayout` khi vào `/auth/login`, hiển thị toast toàn cục từ `MessageService`, remount `AppLayout` khi sang `/demo`.
  - Title strategy cập nhật đúng "Đăng nhập - HQSCare Web" khi vào `/auth/login`.
  - Guard settlement: anonymous chờ checking rồi giải quyết vào `/auth/login`.
  - Redirect từ protected route `/test-protected` chuyển về `/auth/login?returnUrl=%2Ftest-protected`.
  - Authenticated user truy cập `/auth/login` bị redirect về `'/'`.
  - Backward compatibility: truy cập `/login?returnUrl=%2Fdemo` tự động chuyển tiếp tới `/auth/login?returnUrl=%2Fdemo`.

### Mutation Testing Strategy
1. **Mutation 1 (Registry mismatch):** Đổi `ROUTES_REGISTRY.login.path` thành `'login'` trong khi `router` là `'/auth/login'` -> `routes.registry.spec.ts` phải RED với lỗi `router mismatch`. Khôi phục -> GREEN.
2. **Mutation 2 (Redirect query loss - R1):** Trong `createPreservingRedirect`, bỏ truyền `queryParams: snapshot.queryParams` -> test redirect trong `app.routes.spec.ts` / `routing-integration.spec.ts` kiểm tra bảo toàn returnUrl bị RED. Khôi phục -> GREEN.
3. **Mutation 3 (Whitelist exact bypass - R3):** Bỏ kiểm tra `APPROVED_REDIRECTS.has(r.path)` trong `resolveRouteTree` -> negative test thêm route redirect trái phép bị RED. Khôi phục -> GREEN.
4. **Mutation 4 (ReturnUrl loop prevention):** Xóa `'auth'` khỏi danh sách kiểm tra primary segment trong `validateReturnUrl` -> `auth.guard.spec.ts` phải RED ở test case `/auth/login`. Khôi phục -> GREEN.
5. **Mutation 5 (Service navigation target - R2):** Đổi đích navigation trong `auth.service.ts` sang `'/wrong-login'` -> `auth.service.spec.ts` và `auth-regression.spec.ts` phải RED ở assertion navigation. Khôi phục -> GREEN.

### Rủi ro và giả định
- **Rủi ro 1: Vòng lặp redirect (Redirect loop) khi login:** Nếu `returnUrl` được phép trỏ tới `/auth/login` hoặc `/auth`, người dùng sau khi đăng nhập thành công sẽ bị quay lại trang auth.
  - *Biện pháp:* `validateReturnUrl` từ chối triệt để toàn bộ segment `'auth'`, ép fallback về `'/'`.
- **Rủi ro 2: Angular Router redirect làm mất query parameters (R1):** String redirect tuyệt đối làm rỗng query parameters.
  - *Biện pháp:* Sử dụng `RedirectFunction` tạo `UrlTree` với snapshot queryParams và fragment cho tất cả các redirect (`/auth`, `/login`, `/register`).
- **Rủi ro 3: Whitelist route tree lọt các redirect lạ (R3):** Invariant chỉ kiểm tra `redirectTo` mà không giới hạn path sẽ cho phép route ngoài luồng.
  - *Biện pháp:* Khóa exact `APPROVED_REDIRECTS = new Set(['auth', 'login', 'register'])`, yêu cầu `pathMatch: 'full'`, cấm mọi metadata thừa, và assert tổng số lượng redirect routes bằng đúng 3. Bổ sung negative tests.
- **Rủi ro 4: Ảnh hưởng tới task auth foundation đang `REVIEW` (R2):** Thay đổi trong `auth.service.ts` và `error.interceptor.ts` có thể bị lo ngại ảnh hưởng tới logic auth.
  - *Biện pháp:* Chỉ thay đổi duy nhất đích navigation sang `ROUTES_REGISTRY.login.router` và import tương ứng, không thay đổi thuật toán, state, token, cookie, locks, epoch. Kế thừa bằng chứng kiểm thử của auth foundation, chỉ chạy lại các test liên quan và 6 quality checks tiêu chuẩn.

## Cổng review và duyệt (navigator + người dùng)

- Navigator review: 2026-10-18 r1 — trả sửa PLAN ONLY, giữ DRAFT; R1 redirect giữ query/fragment, R2 navigation nội bộ dùng registry, R3 whitelist exact. Review file: `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-18-auth-url-plan-r1\review.md`.
- Snapshot navigator **trước approval**: `snapshots/2026-10-18-auth-url-plan-r1`, COMPLETE, 1181 files / 29 test files; manifest `DACC875474970D1DF664BC7215660F9B94C43FE3CD920A835045311DEF501C26`; plan SHA `24B4B18216F0BE3317685DCEEA7FEBE1A6F25FCDFE42B0F7AD413ECAC42C64E3`. `nav-03-verify.txt` exit0, chỉ thêm plan so baseline trước.
- SHA-256 file plan nằm trong snapshot: `24B4B18216F0BE3317685DCEEA7FEBE1A6F25FCDFE42B0F7AD413ECAC42C64E3` (bản r1). Bản r2 sửa gộp R1–R3 đang trình review.
- Navigator review r2, 2026-10-18: **đủ điều kiện trình người dùng duyệt**, đóng R1–R3 ở mức thiết kế; chưa APPROVED/code. Review: `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-18-auth-url-plan-r2\review.md`. Hai làm rõ kèm approval: whitelist đúng vị trí/mỗi path một lần/target và giữ wildcard riêng; cập nhật cả negative navigation assertions, giữ ngữ nghĩa query/fragment lồng/encoded. Không cần vòng sửa plan mới.
- Snapshot r2 **trước approval**: `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\snapshots\2026-10-18-auth-url-plan-r2`; COMPLETE, 1181 files/29 test files; manifest `B7BB42CE46CB9B6E36470821CB36D0C59649C5316F66B291C47BA0A023126B0A`; plan SHA `E60B92E1766DA7FBB30EAB0E39F246D70C1C51FC9816476DD8835038BE3B3C0C` (trước ghi cổng review r2). Nav-02 verify exit0: R1→R2 chỉ plan đổi, source/config/tests giữ nguyên.
- Người dùng duyệt: **2026-10-18, lời duyệt “Duyệt” sau review Navigator r2**; duyệt plan r2 kèm hai làm rõ trong review, sau snapshot COMPLETE nêu trên. Đây là approval triển khai, chưa nghiệm thu runtime.
- Phạm vi quyết định được duyệt: `/auth/login`, `/auth/register`; redirect full-match `/auth` và hai alias cũ `/login`, `/register` giữ query/fragment bằng RedirectFunction/UrlTree; auth ngoài AppLayout; navigation nội bộ qua registry, chặn returnUrl auth; thay đích navigation/import và tests trong 14 file dự kiến, không thay thuật toán HTTP/auth/token/lock/epoch. Whitelist exact kiểm vị trí, mỗi path đúng một lần, target/behavior và metadata; giữ wildcard riêng. Cập nhật cả negative navigation assertions; test query/fragment theo ngữ nghĩa gồm nested/encoded returnUrl. Không package/config/API/BE, không mở lại Ca B/refresh hai tab hoặc chốt auth foundation.
- Navigator cập nhật routing rule/ADR-FE-004 tại repo và bộ mẫu FE để phản ánh approval này. Agent không tự sửa governance; bàn giao REVIEW, không tick DoD/AC/DONE.
- Navigator review kết quả r1, **2026-10-19: chưa DONE, giữ REVIEW**. Production URL đạt; 6/6 quality exit0, 29 files/482 tests; browser public desktop/375px Navigator đã kiểm đạt. Trả sửa gộp R1 whitelist chưa chặn providers/vị trí alias lồng, R2 báo cáo Failed Attempts/browser/file count/restore evidence và chưa xác minh invocation check-constraints. Review: `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-18-auth-url-result-r1\review.md`. Snapshot bàn giao `2026-10-18-auth-url-result-r1`, manifest `F7467AD66629EF5BB0A523B416F3CB31450C45B15E8DEB289FB7976913C32344`; mọi live file khớp lại sau mutation (`nav-18-live-restore.txt`). Chỉ Navigator ghi cổng review này; giữ lịch sử agent để agent tự sửa trung thực, DoD chưa tick. Tiếp tục resume → check, không plan mới/không lặp browser đã đạt; auth foundation vẫn REVIEW.

## Tiến độ

- [x] Bước 1 — Cập nhật `ROUTES_REGISTRY` (`auth/login`, `auth/register`) và `routes.registry.spec.ts`.
- [x] Bước 2 — Cập nhật `auth.guard.ts` (anonymous fallback, returnUrl sanitize) và `auth.guard.spec.ts`.
- [x] Bước 3 — Cập nhật `auth.routes.ts` (`createPreservingRedirect`, redirect `/auth`, `/login`, `/register` với `pathMatch: 'full'`, leaf routes).
- [x] Bước 4 — Cập nhật `auth.service.ts` (11 vị trí), `error.interceptor.ts` (1 vị trí) sang `ROUTES_REGISTRY.login.router`; cập nhật test `auth.service.spec.ts`, `auth-regression.spec.ts`, `error.interceptor.spec.ts`.
- [x] Bước 5 — Cập nhật `menu-builder.spec.ts` và `register.spec.ts`.
- [x] Bước 6 — Cập nhật `app.routes.spec.ts` (whitelist exact redirect, negative tests, navigation tests kèm query preservation).
- [x] Bước 7 — Cập nhật `routing-integration.spec.ts` (tích hợp layout, title, guard settlement, toast, query preservation redirect).
- [x] Bước 8 — Mutation testing có mục tiêu (5 vị trí: RED -> restore byte-exact -> GREEN).
- [x] Bước 9 — Navigator nghiệm thu browser độc lập ĐẠT tại review r1 (desktop/375px, URL/redirect/query/fragment/link/404). Agent không tự kiểm được vì profile lock; không nhận evidence Navigator là lượt chạy của agent.
- [x] Bước 10 — Chạy 6 kiểm tra chất lượng chuẩn qua `run-evidence.ps1`.
- [x] Bước 11 — Báo cáo kết quả và chuyển trạng thái sang `REVIEW`.
- [x] Bước 12 — Sửa R1: Nâng cấp `resolveRouteTree` trong `app.routes.spec.ts` chặn `providers`/executable metadata, vị trí lồng, trùng alias; thêm 4 negative tests.
- [x] Bước 13 — Chạy mutation R1-A (`providers` mutant trong `auth.routes.ts`) và R1-B (nested location mutant trong `app.routes.spec.ts`) qua `run-evidence.ps1` (RED -> restore byte-exact verified by SHA-256 -> GREEN).
- [x] Bước 14 — Chạy kiểm tra đầy đủ chất lượng (test-full, build, lint, format:check) qua `run-evidence.ps1` (logs 12–15).

## Issues Encountered

- **Chrome DevTools MCP Profile Collision:** Khi gọi tool `list_pages` của MCP `chrome-devtools`, MCP báo lỗi `"The browser is already running for C:\Users\hhhtt\.cache\chrome-devtools-mcp\chrome-profile"`. Tuân thủ chặt chẽ bài học khảo sát trong `CLAUDE.md` và quy định tại `AGENTS.md`, agent không tự ý kill process trình duyệt, không xóa/sửa khóa profile hay sửa cấu hình MCP để lách. Agent báo UNVERIFIED cho phần UI browser; port 4200 TCP listening chỉ xác nhận server đang chạy, không thay thế UI evidence. Bằng chứng kiểm UI thực tế trên Desktop (1440x900) và Mobile (375x812) đã được Navigator kiểm chứng độc lập ĐẠT tại review r1 (ảnh Desktop/Mobile, DOM, 404 subpath, console không warning/error).

## Yêu cầu gửi backend (nếu có)

*(Không có — task thuần routing phía frontend)*

## Failed Attempts (không xoá — tránh thử lại cách đã hỏng)

- **1. Direct Vitest Execution Failure:** Lần đầu chạy test focused bằng `npx vitest` trực tiếp bị thất bại (2 files / no tests) do thiếu module alias mapping (`@core/*`, `@features/*`) và Angular JIT compiler facade chưa được bootstrap ngoài Angular builder. Khắc phục: chuyển sang dùng `npm test -- --include="..." --watch=false` qua `@angular/build:unit-test`.
- **2. Initial Mutation 5 Mutant Survival:** Lần đầu thực hiện Mutation 5 (thay đổi URL navigation trong `auth.service.ts` tại bootstrap sequence dòng 744 sang `'/legacy-login'`), khi chạy `npm test -- --include="src/app/core/auth/auth.service.spec.ts"` thì toàn bộ 21/21 tests vẫn pass (mutant sống sót do `auth.service.spec.ts` không mock timeout chờ bootstrap). Khắc phục: chuyển điểm mutation sang dòng 1345 trong logout sequence (`router.navigate([ROUTES_REGISTRY.login.router])`), chạy test bắt được RED với 3 tests failed, sau đó khôi phục byte-exact đạt GREEN (đồng thời Navigator audit xác nhận mutant bootstrap được bắt bởi `auth-regression.spec.ts` tại `BOOTSTRAP-WAITER-TIMEOUT`).

## Rollback Point

- Baseline phục hồi: snapshot `snapshots/2026-10-19-auth-url-result-r1-nav` (COMPLETE, nav-20-review-baseline-verify.txt exit0).
- Danh sách file thực tế sửa: **13 source/test files** (file `routes.registry.spec.ts` không đổi do test generic hiện có đã tự động kiểm tra registry và phát hiện mismatch, không sửa vô ích chỉ để đủ số lượng 14):
  1. `src/app/core/routing/routes.registry.ts`
  2. `src/app/core/routing/auth.guard.ts`
  3. `src/app/core/routing/auth.guard.spec.ts`
  4. `src/app/features/auth/auth.routes.ts`
  5. `src/app/core/auth/auth.service.ts`
  6. `src/app/core/auth/auth.service.spec.ts`
  7. `src/app/core/auth/auth-regression.spec.ts`
  8. `src/app/core/http/error.interceptor.ts`
  9. `src/app/core/http/error.interceptor.spec.ts`
  10. `src/app/layout/menu-builder.spec.ts`
  11. `src/app/features/auth/register/register.spec.ts`
  12. `src/app/app.routes.spec.ts`
  13. `src/app/core/routing/routing-integration.spec.ts`
- Hoàn tác nếu có yêu cầu: khôi phục nguyên trạng 13 file trên từ snapshot navigator `snapshots/2026-10-19-auth-url-result-r1-nav`. Không thay đổi package dependencies hay file cấu hình global.

## Kết quả cuối

- **Đã thay đổi:** Đúng 13 source/test files theo phạm vi plan được duyệt (trong đó đợt trả sửa R1 chỉ sửa `src/app/app.routes.spec.ts`, không sửa production `auth.routes.ts` hay bất kỳ file nào khác):
  1. `src/app/core/routing/routes.registry.ts`: Chuyển path và router của `login` sang `auth/login`, `/auth/login`; `register` sang `auth/register`, `/auth/register`.
  2. `src/app/core/routing/auth.guard.ts`: Thêm `'auth'` vào danh sách rejected segments trong `validateReturnUrl`; fallback ẩn danh dùng `ROUTES_REGISTRY.login.router`.
  3. `src/app/core/routing/auth.guard.spec.ts`: Cập nhật ma trận test `validateReturnUrl` kiểm tra từ chối `/auth`, `/auth/login`, `/auth/register`, matrix parameters và negative assertions.
  4. `src/app/features/auth/auth.routes.ts`: Triển khai `createPreservingRedirect`, 3 redirect kỹ thuật (`/auth`, `/login`, `/register`) với `pathMatch: 'full'`, 2 leaf routes.
  5. `src/app/core/auth/auth.service.ts`: Thay thế toàn bộ 11 vị trí hardcode `navigate(['/login'])` bằng `navigate([ROUTES_REGISTRY.login.router])`.
  6. `src/app/core/auth/auth.service.spec.ts`: Cập nhật assertions điều hướng sang `['/auth/login']`.
  7. `src/app/core/auth/auth-regression.spec.ts`: Cập nhật tất cả 19 vị trí positive và negative navigation assertions sang `['/auth/login']` (giữ nguyên các endpoint API `${api}/api/auth/login`).
  8. `src/app/core/http/error.interceptor.ts`: Cập nhật 1 vị trí điều hướng unauthenticated 401 sang `ROUTES_REGISTRY.login.router`.
  9. `src/app/core/http/error.interceptor.spec.ts`: Cập nhật assertion điều hướng sang `['/auth/login']`.
  10. `src/app/layout/menu-builder.spec.ts`: Cập nhật routerLink expectations sang `'/auth/login'` và `'/auth/register'`.
  11. `src/app/features/auth/register/register.spec.ts`: Cập nhật navigation assertions sau đăng ký thành công sang `toHaveBeenCalledWith(['/auth/login'])`.
  12. `src/app/app.routes.spec.ts`:
      - Nâng cấp `resolveRouteTree`: (1) Chặn vị trí lồng (`parentSegments.length > 0` ném lỗi); (2) Khóa whitelist exact 3 redirect (`auth`, `login`, `register`); (3) Chặn trùng alias (`seenRedirectPaths`); (4) Khóa metadata thực thi (`ALLOWED_REDIRECT_KEYS = new Set(['path', 'pathMatch', 'redirectTo'])`, ném lỗi nếu `Object.keys(r)` chứa bất kỳ key nào khác như `providers`, `canMatch`, `resolve`, `title`, `data`, v.v.); (5) Gán `canonicalUrl: '/' + r.path`.
      - Main test: Xác nhận mỗi redirect xuất hiện đúng 1 lần, `canonicalUrl === '/' + path`, `providers === undefined`, `Object.keys()` khớp exact.
      - 4 negative tests mới: vị trí lồng, metadata `providers`, trùng alias, metadata `canMatch`.
      - Navigation tests kiểm tra fallthrough 404 cho subpaths và bảo toàn queryParams/fragment.
  13. `src/app/core/routing/routing-integration.spec.ts`: Cập nhật navigation tests, shell unmount/remount assertions, title strategy, guard settlement, toast và test redirect tương thích ngược bảo toàn query param lồng.

- **Mutation testing có mục tiêu:**
  - *Đợt 1 (M1–M5 ban đầu):*
    - M1: `routes.registry.ts` sửa router thành `/login` -> `routes.registry.spec.ts` RED -> khôi phục GREEN.
    - M2: `auth.routes.ts` bỏ queryParams trong redirect `/auth` -> `app.routes.spec.ts` RED -> khôi phục GREEN.
    - M3: `auth.routes.ts` thêm unwhitelisted redirect `/extra` -> `app.routes.spec.ts` `resolveRouteTree` RED -> khôi phục GREEN.
    - M4: `auth.guard.ts` bỏ `'auth'` khỏi `validateReturnUrl` -> `auth.guard.spec.ts` RED -> khôi phục GREEN.
    - M5: `auth.service.ts` sửa dòng 1345 điều hướng sang `/legacy-login` -> `auth.service.spec.ts` RED -> khôi phục GREEN.
  - *Đợt 2 (Sửa R1 qua `run-evidence.ps1` & xác minh SHA-256 byte-exact):*
    - M-R1-A (`providers` mutant trên alias `auth` trong `auth.routes.ts`):
      - RED: `08-mutation-providers-red.txt` (exit code 1: `Error: Redirect route 'auth' carries unauthorized properties or executable metadata: providers`).
      - Restore byte-exact: SHA-256 `F8994A6D38EA28752A9184A9B29A6ACE2A5CC051F8C8E50C993C4B381513A056` (khớp 100% baseline).
      - GREEN: `09-mutation-providers-green.txt` (exit code 0: 14 passed).
    - M-R1-B (bỏ kiểm tra `parentSegments.length > 0` trong `app.routes.spec.ts`):
      - RED: `10-mutation-nested-red.txt` (exit code 1: `AssertionError: promise resolved instead of rejecting`).
      - Restore byte-exact: SHA-256 `7952AADE6BD86F2505F8663A9CF73449FAE383D03D9178C5CEA4AB2EFD90AD01` (khớp 100% baseline).
      - GREEN: `11-mutation-nested-green.txt` (exit code 0: 14 passed).

- **Lệnh kiểm chứng đã thực sự chạy (lưu tại `.sdd/evidence/2026-10-18-refactor-auth-url-auth-prefix/`):**
  - `01-build.txt`: `npm run build` -> Exit code 0, 0 errors, 0 warnings, bundle size 794.47 kB (ngưỡng cảnh báo 900 kB).
  - `02-lint.txt`: `npm run lint` -> Exit code 0, 0 errors, 0 warnings.
  - `03-format.txt`: `npm run format:check` -> Exit code 0, all matched files match Prettier code style.
  - `04-test.txt`: `npm test -- --watch=false` -> Exit code 0, 29 test files passed, 482 tests passed, 0 failures.
  - `05-api-check.txt`: `npm run api:check` -> Exit code 0, MATCH SHA-256 `51616F57...`, 0 DRIFT.
  - `06-licenses.txt`: `npm run check:licenses` -> Exit code 0, 723 packages scanned, zero baseline violations.
  - `07-test-app-routes.txt`: `npm test -- --include=src/app/app.routes.spec.ts --watch=false` -> Exit code 0, 14 passed.
  - `08-mutation-providers-red.txt`: Mutation providers trên alias auth -> Exit code 1 (RED).
  - `09-mutation-providers-green.txt`: Khôi phục byte-exact auth.routes.ts -> Exit code 0 (GREEN).
  - `10-mutation-nested-red.txt`: Mutation nested redirect check -> Exit code 1 (RED).
  - `11-mutation-nested-green.txt`: Khôi phục byte-exact app.routes.spec.ts -> Exit code 0 (GREEN).
  - `12-test-full.txt`: `npm test -- --watch=false` -> Exit code 0, 29 test files passed, 482 tests passed, 0 failures.
  - `13-build.txt`: `npm run build` -> Exit code 0, 0 errors, 0 warnings, bundle size 794.47 kB.
  - `14-lint.txt`: `npm run lint` -> Exit code 0, 0 errors, 0 warnings.
  - `15-format.txt`: `npm run format:check` -> Exit code 0, all matched files match Prettier code style.
  - `16-api-check.txt`: `npm run api:check` -> Exit code 0, MATCH SHA-256 `51616F57...`, 0 DRIFT.
  - `17-licenses.txt`: `npm run check:licenses` -> Exit code 0, 723 packages scanned, zero baseline violations.

- **Ghi nhận lịch sử transcript & bằng chứng (R2):**
  - Thừa nhận các mutation ban đầu M1–M5 được chạy trực tiếp trong terminal agent mà chưa lưu log evidence qua wrapper `run-evidence.ps1` và chưa lưu hash restore. Bằng chứng độc lập Navigator tại review r1 (`nav-09-*` đến `nav-18-live-restore.txt`) đã chứng minh tính hợp lệ của đợt 1.
  - Toàn bộ các mutation bổ sung R1-A và R1-B ở đợt trả sửa này được ghi đầy đủ qua wrapper `run-evidence.ps1` kèm đối chiếu SHA-256 byte-exact trước/sau khi khôi phục.

- **Chưa kiểm chứng được:**
  - Browser UI snapshot qua MCP `chrome-devtools` (do profile lock từ phiên trình duyệt đang chạy: UNVERIFIED). Dev server port 4200 phản hồi tốt. Bằng chứng kiểm UI thực tế trên Desktop (1440x900) và Mobile (375x812) đã được Navigator kiểm chứng độc lập ĐẠT tại review r1.

## Đề xuất trạng thái ADR (agent ghi, người duyệt quyết)

| ADR | Trạng thái hiện tại | Đề xuất | Bằng chứng (tên test / lệnh) |
| --- | --- | --- | --- |
| ADR-FE-004 | APPROVED (bổ sung layout shell 2026-10-18) | Cập nhật bổ sung không gian tên URL `/auth/login` và `/auth/register` cùng các route redirect kỹ thuật tương thích | Test suite `app.routes.spec.ts` và `routing-integration.spec.ts` |

## Duyệt (chỉ người duyệt ghi)

- Người nghiệm thu: Navigator FE · Ngày: 2026-10-19. Approval triển khai của người dùng giữ nguyên lời duyệt ngày 2026-10-18; đây là kết luận kiểm chứng Navigator, không ghi thêm lời duyệt người dùng.
- Kết luận: **DONE — đóng R1–R2**. Đọc diff mới so baseline `2026-10-19-auth-url-result-r1-nav`: chỉ `app.routes.spec.ts`, plan, 11 evidence mới; production/config/API/governance không đổi. Snapshot bàn giao r2 COMPLETE, manifest `58B2A014E38B1B0F6CD79E90ABFF628463E0B70AD9FA11BC35780FA29E2CEC67`, plan SHA trước nghiệm thu `815F4551803586A39418139B0F42FA75E8FCBCA327A052B7FC6F81E088E3C775`.
- Đối chiếu transcript thật: resume-task call1144/result1145; check-constraints call1342/result1343; hai mutation mới RED/hash restore/GREEN và 6 quality logs12–17 thực sự chạy. Agent đã sửa lịch sử Failed Attempts, số file và phân biệt browser Navigator. Không nghiệm thu chỉ bằng lời khai.
- Navigator tự chạy lại qua wrapper: build/lint/format/test/api:check/check:licenses exit0; 29 files/482 tests; build 794.47 kB; API0DRIFT SHA `51616F57AAA2425C301199B7C0939F53378A23F44C173E05A5A02427932DF24A`; licenses0violation. Evidence `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-19-auth-url-result-r2\nav-03-*` đến `nav-08-*`.
- Navigator mutation thêm providers vào alias thật, bỏ nested-check, bỏ duplicate-check: 3/3 RED đúng lỗi whitelist/rejects assertion → restore SHA-256 → 14/14 GREEN; `nav-09-*`/`nav-10-*`. `nav-11-verification-summary.txt` exit0 xác minh mọi 1199 live file khớp snapshot trước ghi nghiệm thu; không sửa feature code.
- Kế thừa browser public desktop/375px và mutation registry/query/returnUrl/navigation r1 còn hợp lệ do production byte không đổi. Không chạy lại browser/Ca A/Ca B/refresh hai tab. Review tổng hợp: `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-19-auth-url-result-r2\review.md`.
- Navigator tick toàn bộ DoD theo bằng chứng trên; tiêu chí agent dừng REVIEW đã đạt trước nghiệm thu. Không còn việc cần trả agent trong task URL này. **Auth foundation vẫn REVIEW** với blocker riêng; không đóng Ca A/Q17-P2 hoặc mở lại migration/routing đã DONE.
