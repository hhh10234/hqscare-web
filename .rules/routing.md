# .rules/routing.md — Route registry, menu, guard, role

> ADR-FE-004: phần public routing được duyệt cùng plan Bước 5 r4 ngày 2026-10-04 16:54; đã nghiệm thu 2026-10-05.
> **Chỉ route công khai/layout/menu/title đã tích hợp.** Không làm guard, mock session, login hoặc role thật khi chưa có SPEC auth FE APPROVED.

## Model đã chấp nhận

Đặt ở `src/app/core/routing/router-item.model.ts`. Người dùng chấp nhận cú pháp `Record` và `string[]` ngày
2026-10-04 20:47 để phù hợp lint có sẵn; giữ nguyên các field và tính optional. Không đổi model để tiện cho helper.

```ts
export type RouterChildModel = Record<string, RouterItemModel>;

export interface RouterItemModel {
  title?: string;
  router?: string;
  path?: string;
  displayInNav?: boolean;
  icon?: string;
  protected?: boolean;
  role?: string[];
  child?: RouterChildModel;
}
```

## Ý nghĩa field

| Field | Ý nghĩa |
| --- | --- |
| khoá object | định danh dùng trong code, không phải label hiển thị |
| `path` | path Angular tương đối với cha; scaffold chỉ có `''`, `'demo'`, `'404'` |
| `router` | đường dẫn nội bộ tuyệt đối cho link, ghép từ path cha/con |
| `title` | key i18n cho menu/title tab |
| `displayInNav` | có mặt trong menu; false không có nghĩa cấm truy cập |
| `icon` | class PrimeIcons |
| `protected` | cần đăng nhập; registry cụ thể phải ghi boolean tường minh dù model cho optional |
| `role` | dành cho tập role được vào ở task auth; không có trong registry scaffold |
| `child` | các nút con; scaffold kiểm cấu trúc qua fixture, chưa đăng ký Angular route lồng |

Mọi nút scaffold phải `protected: false`, không có `role`. `routeFor` từ chối metadata protected/role khi guard chưa
được triển khai: **không bỏ qua cờ bảo vệ rồi cho truy cập**. Có thể dùng fixture metadata protected để kiểm điều kiện
từ chối, nhưng không dựng route protected chạy thật hoặc auth service giả.

## Registry và Angular Routes — đã tích hợp ở Bước 5

- `ROUTES_REGISTRY` typed bằng `satisfies RouterChildModel`, là nguồn path/link/menu/title duy nhất:
  - `home`: path `''`, router `'/'`, title `nav.home`, hiện menu;
  - `demo`: path `'demo'`, router `'/demo'`, title `nav.demo`, hiện menu;
  - `notFound`: path `'404'`, router `'/404'`, title `nav.notFound`, ẩn menu.
- `routeFor(item, options)` lấy path/title và `data.routeItem` từ registry. Options chỉ nhận
  `{ loadComponent: () => Promise<Type<unknown>> }`; không spread options, không cho ghi đè metadata/guard/redirect.
  Từ chối `protected !== false` (kể cả thiếu), có `role` (kể cả `[]`), thiếu `path`/`title`, hoặc `child` không rỗng.
- Cả ba page lazy qua `loadComponent`. Ngoại lệ route kỹ thuật duy nhất hiện tại là wildcard `**`:
  `redirectTo: ROUTES_REGISTRY.notFound.router`. Thay danh sách route/ngoại lệ phải nêu trong plan.
- `routerLink`/navigate lấy từ registry, không rải URL viết tay. Nút menu không tự tạo chuỗi URL riêng.
- Chưa có route param nên **không có** `toUrl` hoặc `withComponentInputBinding`. Task có nhu cầu mới trình helper:
  bắt thiếu/thừa tham số, encode segment, không thay chuỗi ngây thơ cho id chứa `/`, `?`, `#`.
- Invariant kiểm đệ quy bằng danh sách path tổ tiên, không lấy `router` cha làm path:
  `'/' + [...ancestorPaths, item.path].filter((p) => p !== '').join('/')`.
  Link có `router` và `path`; group có `child`, `title`, `protected: false`, không có `router`.
  Test cấu trúc chạy trên fixture độc lập; test key `nav.*` đọc từ điển vi/en thật, không fallback sang bộ key giả.
- Không tạo màn hình quản trị users/login placeholder chỉ để minh hoạ guard trong scaffold.

## Menu và layout công khai — đã tích hợp ở Bước 5

- Baseline Bước 5 dùng PrimeNG `Menubar`; task AppLayout sidebar/topbar 2026-10-24 được phép thay bằng
  `PanelMenu` desktop + `Drawer` mobile theo plan r2 và phần làm rõ Navigator. Model vẫn từ hàm thuần
  `buildMenuItems` và registry, không có danh sách URL/label thứ hai.
- Nhãn dùng `translateObjectSignal('nav')` tại field của layout, tự cập nhật khi file dịch nạp xong/đổi locale.
  Không gọi `translate()` đồng bộ trong `computed` khi từ điển có thể chưa nạp. Title tab theo `.rules/i18n.md`.
- Chỉ ẩn **group không có đích điều hướng** khi không còn child hiển thị. Link có router vẫn hiện nếu mọi child ẩn.
- Home dùng `routerLinkActiveOptions: { exact: true }`, không active trên mọi route con.
- `<p-toast />` duy nhất và `<router-outlet />` luôn ở ngoài điều kiện chờ từ điển; nạp dịch chưa xong vẫn phải tồn tại.
- Link điều hướng Landing/404 là native `<a>` + `routerLink` + PrimeNG `pButton`/`ButtonLabel`/`ButtonIcon`.
  Không đặt `routerLink` trên host `<p-button>` tạo hai Tab stop. Test href, `tabIndex === 0`, không có điểm dừng thứ hai;
  kiểm Tab/Enter/click trên browser, không lấy `.focus()` thay cho Tab tuần tự.
- Header ở 375px dùng fallback `flex-wrap` đã duyệt (brand và controls có thể xuống dòng), không tràn ngang.
  Toast dùng breakpoints 420px: width `calc(100vw - 2rem)`, left/right `1rem`; đo khi toast còn hiển thị, animation xong.
- Không thêm kiểm role giả vào public menu; giữ biên để mở rộng ở SPEC auth.

## Sau scaffold — cần SPEC auth APPROVED

- Chuỗi role chỉ nằm ở `ROLES`; hiện BE trả Admin/Customer, nhưng guard/menu không được đóng cứng hai role.
- SPEC chốt semantics role rỗng/không có khi protected true (đề xuất: mọi phiên đã đăng nhập), và inheritance
  (đề xuất: con không mở hơn cha, role con là tập con role cha khi cha hạn chế role). Chưa triển khai các quy tắc này.
- Helper route gắn guard theo metadata; không cho options tuỳ ý bỏ/ghi đè guard. Test các nhánh lazy/deep link.
- Guard functional đọc auth service, không đọc storage trực tiếp; chưa đăng nhập trả UrlTree tới login có returnUrl
  nội bộ đã kiểm; sai quyền tới trang forbidden. Auth bootstrap/loading phải có hành vi được SPEC định nghĩa.
- Menu lọc từ cùng chính sách role; menu ẩn không thay thế guard hay quyền backend.
- Không triển khai phần này bằng việc duyệt plan scaffold. SPEC phải xử lý session/refresh/cross-tab trước.

## Kiểm chứng

1. Router/path khớp khi ghép các path cha/con khác rỗng; title/key i18n hợp lệ, path không trùng trong cùng cấp.
2. Mọi nút scaffold `protected: false`; helper từ chối protected thiếu/true, mọi `role`, child không rỗng.
3. Routes thật khớp registry hai chiều, mỗi nút đúng một route, chỉ có thêm wildcard; options không ghi đè metadata.
4. Navigation thật tới public page và 404, lazy load, menu/title đổi theo locale; link Tab/Enter/click được.
5. Test menu phân biệt group rỗng với link lá; test toast/outlet trước khi flush từ điển; test theme click trên DOM thật.
6. Mutation phá source thật → assertion RED → khôi phục đúng SHA-256 → GREEN. Thêm `tabindex="-1"` riêng vào mỗi link
   Landing/404 phải làm test đỏ; đếm mọi `<a>` bằng selector đơn thuần không chứng minh khả năng tới bằng Tab.

Bằng chứng nghiệm thu ở plan `.sdd/plans/2026-10-04-scaffold-step-5-public-routing.md`, mục Review kết quả r3.
Task auth sau này bổ sung role cha/con, filter nhiều role, guard chưa đăng nhập/sai quyền, returnUrl ngoài,
refresh/bootstrap thất bại. Không báo các test này đã có ở Bước 5.

## Bổ sung hiện hành — Q17 r10 APPROVED 2026-10-16

Auth đã có SPEC/plan chính r10 APPROVED; phụ lục Q17 r10 được người dùng duyệt gồm LOGIN_IN_PROGRESS và commit6a. Những giới hạn “sau scaffold/chưa auth” phía trên mô tả giai đoạn public routing. Chỉ triển khai phần auth đã duyệt, không tự đổi role/registry/path hoặc mở scope.

Guard protected/guest await bootstrap/reconcile promise settlement, không đọc storage trực tiếp và không quyết định quyền từ checking. Khi worker cũ nhường owner cho phiên mới, caller phải chờ trạng thái phiên mới ổn định; không redirect tạm login rồi quay lại. Kiểm RouterTestingHarness ở R24/R25 theo phụ lục và request E1 không replay bằng token E2. ADR-FE-004 phần bổ sung và ADR-FE-006 là căn cứ; runtime chưa nghiệm thu.

## Bổ sung đã duyệt — lazy feature routes và layout shell, 2026-10-18

Người dùng duyệt plan `2026-10-18-refactor-routing-layout-shell` r2 sau review Navigator. Phần này thay các giới hạn
cây phẳng/ngoại lệ kỹ thuật của Bước 5 trong đúng phạm vi task; **APPROVED, runtime chưa kiểm chứng**.

- `App` chứa outlet gốc và một toast toàn cục, không mount cứng `AppLayout`. Khởi tạo language/theme/auth và singleton
  MessageService vẫn ở cấp app, không phụ thuộc layout. Toast/outlet không bị điều kiện chờ dictionary che mất.
- `app.routes.ts` điều phối: shell `path: ''`, `component: AppLayout`, `children` gồm hai delegate rỗng tới landing/demo;
  delegate rỗng tới auth là nhánh ngang hàng ngoài shell; tiếp theo 403, 404 và wildcard cuối. Shell không dùng
  `pathMatch: 'full'`, không title/data/guard; layout không ngụ ý đăng nhập.
- Landing/demo/auth quản lý leaf trong `<feature>.routes.ts`, nạp qua `loadChildren`, page dùng `loadComponent`.
  Giữ URL `/`, `/demo`, `/login`, `/register`, `/403`, `/404`. Delegate đều `path: ''`; prefix page thuộc registry leaf,
  không clone/mutate registry để đổi path. Có thể nạp nhiều route-config chunk khi tìm match; không cam kết mỗi URL chỉ một chunk.
- `routeFor(item, { loadComponent })` vẫn **leaf-only**, không thêm generic shell/group helper. Giữ đúng object identity
  `data.routeItem === item`, title/path và `data.roles === item.role` khi có; gắn authGuard/guestGuard theo metadata hiện hành.
  Không đổi thuật toán auth, guard settlement, role hoặc returnUrl. Không tạo protected page production minh họa.
- Invariant resolve cây thật (kể cả lazy children): mỗi registry page đúng một leaf, ghép ancestor path đúng `item.router`,
  metadata/guard đúng. Whitelist kỹ thuật chỉ gồm shell AppLayout rỗng, ba lazy delegates rỗng nêu trên và wildcard tới 404;
  các nút này không title/data/guard. Không thêm cấu hình ngoài whitelist mà không trình plan.
- Test root toast/outlet/layout mount–unmount phải dùng fixture **App thật + routes thật**, không lấy RootCmp của
  RouterTestingHarness thay App. Kiểm title/i18n qua strategy thật, toast DOM trên auth và một singleton xuyên nhánh.
  Guard thật dùng AuthService double có deferred promise để chứng minh checking còn chờ trước settlement; fixture protected
  chỉ ở test. Mutation bỏ root toast/root outlet/child outlet/guest guard phải RED đúng assertion rồi restore byte/hash/GREEN.
- Browser dùng UI sẵn có demo toast → chuyển auth, direct URLs, desktop/375px, không debug API hoặc đăng ký chỉ để kích toast.
  Task auth foundation vẫn REVIEW với blocker môi trường 429/Retry-After0/CORS, không miễn DoD hoặc ép 429.

## Bổ sung đã duyệt — lazy AppLayout, 2026-11-07

- Trong task tích hợp PR13, shell top-level `path: ''` giữ nguyên children/delegates và thứ tự; thay eager
  `component: AppLayout` bằng `loadComponent: () => import('./layout/app-layout').then((m) => m.AppLayout)`.
  Không eager import AppLayout trong root routes. Addendum này thay đúng yêu cầu eager component ở mục 2026-10-18.
- Chỉ một shell rỗng trả đúng AppLayout; không component/loadChildren/redirect/title/data/guards/providers trên shell,
  không nested/duplicate shell hoặc wrapper lạ. Lazy leaf và delegate restrictions, registry identity, URL/redirect/guard
  settlement, root singleton toast/title và layout UI giữ nguyên. Home hiện hành là `/home`, không `/landing`.
- Invariant resolver kiểm loader thật trả AppLayout cùng whitelist cấu trúc; negative tests giữ chống metadata/wrapper,
  eager shell cũ, wrong component, nested/duplicate shell. Navigation và fixture App thật vẫn phải kiểm shell mount/unmount.
- Đây là approval chia chunk, không cam kết byte savings/chunk filename; build production thật không warning mới đạt.
  Giữ warning initial 950000 bytes/error 1200000 bytes, không đổi package/theme/auth để đủ budget.

## Bổ sung đã duyệt — auth URL prefix r2, 2026-10-18

Người dùng duyệt plan `2026-10-18-refactor-auth-url-auth-prefix` r2 kèm hai làm rõ của Navigator, sau snapshot
`2026-10-18-auth-url-plan-r2` COMPLETE. Đây là **APPROVED triển khai, chưa nghiệm thu runtime**; thay yêu cầu giữ URL
login/register và whitelist kỹ thuật của phần layout shell ở đúng phạm vi sau:

- Registry leaf login: path `auth/login`, router `/auth/login`; register: path `auth/register`, router `/auth/register`.
  Giữ title/menu/protected/guestOnly và identity; delegate auth vẫn rỗng, lazy-loaded ngoài AppLayout, helper vẫn leaf-only.
- Ba redirect kỹ thuật top-level `/auth` → `/auth/login`, `/login` → `/auth/login`, `/register` → `/auth/register`,
  đều `pathMatch: 'full'`. RedirectFunction trả UrlTree với queryParams/fragment từ snapshot, target lấy registry;
  không tự ghép query string, không dùng string redirect tuyệt đối làm mất returnUrl. Subpath lạ vẫn 404.
- Navigation nội bộ kể cả AuthService/error interceptor dùng registry, không dựa vào alias cũ. Chỉ thay target/import,
  không thay thuật toán auth/token/storage/Web Locks/epoch/error handling. Guard chặn returnUrl primary segment `auth`
  cùng các route bị chặn trước đó, giữ sanitize và bootstrap settlement.
- Whitelist đúng ba redirect, đúng vị trí/mỗi path một lần, full match, target/behavior đúng; không children/loaders/
  components/title/data/guards hoặc metadata thực thi ngoài thiết kế. Giữ whitelist shell/delegates/wildcard; xử lý
  wildcard riêng trước nhánh alias. Negative tests và mutation phải bắt redirect ngoài danh mục/metadata trái phép.
- Test canonical URLs bằng literal độc lập; cập nhật cả positive và negative navigation assertions, không để test chống
  stale redirect còn kiểm URL cũ. Router thật kiểm query/fragment theo ngữ nghĩa, gồm returnUrl lồng/encoded;
  fixture App thật giữ shell/toast/title và deferred guards. Mutation RED đúng assertion → byte/hash restore → GREEN.
- Browser public URLs/redirects desktop/375px qua UI hiện có; không gửi login/register POST hoặc lặp Ca B/refresh hai tab.
  Task auth foundation vẫn REVIEW; approval URL này không miễn Ca A/Q17-P2 hay tiêu chí auth còn lại.

## AppLayout sidebar/topbar — phạm vi cấp quyền 2026-10-24

Navigator chốt plan `2026-10-24-applayout-sidebar-topbar` r2 kèm phần làm rõ bắt buộc; chỉ triển khai sau snapshot
preapproval COMPLETE và cổng APPROVED. Đây là quyền triển khai, chưa phải nghiệm thu runtime.

- Thay Menubar bằng PanelMenu desktop và Drawer mobile PrimeNG21; giữ registry/menu builder duy nhất, lọc phiên,
  Home exact và logout. Title topbar lấy metadata route/i18n hiện hành; không tạo map URL/title hay document-title strategy thứ hai.
- Giữ Home/Demo trong shell; login/403/404 ngoài shell, register hiện về404. Không đổi route/guard/auth/API, không package mới.
  Root giữ một toast, outlet không chờ dictionary. Auth/focus/Inter đã DONE không bị mở lại bởi task này.
- Content cuộn theo document/body; sidebar cuộn riêng, topbar sticky. Root Inter14px: sidebar16rem/224px,
  Drawer18rem/252px; CSS md và JS matchMedia cùng48rem. Không che root overflow bằng main overflow-x-hidden.
  Topbar wrap đủ control/brand/title, target>=44px, giữ token/focus hiện hành; không dựng primitive UI hoặc custom trap.
- Sidebar collapse phải inert/ẩn đúng keyboard/a11y. Drawer dùng focus trap tích hợp; đóng mọi đường, resize desktop
  bỏ mask/body lock, quay mobile không tự mở. Return focus sau overlay đóng thật tới native trigger còn connected;
  không coi onHide/microtask/delay cố định là after-animation, không override motion hook làm mất cleanup nội bộ.
  Accessible name/ID đặt trên overlay thực qua API public/PT, không chỉ host. Observer/listener/pending focus cleanup khi destroy/reopen.
- Unit/mutation kiểm đường đóng độc lập; jsdom không chứng minh Tab/inert/trap. Browser anonymous kiểm desktop,
  320/375/390 và767/768, Tab/Shift+Tab, active/i18n/theme, close/focus/resize/unmount. Không submit auth/gọi BE/secrets.
  Evidence create-only/tool thật/wrapper/owned cleanup; profile busy dừng UNVERIFIED, không lách config/TLS/profile.
- Agent chỉ sửa bảy file implementation/test/i18n trong plan và hồ sơ task; không governance. Giữ REVIEW sau
  resume → check-constraints; Navigator kiểm độc lập rồi mới tick DONE. API known drift báo exit1 thật, không tự sync/nới checker.

### Sidebar navigation delta — thiết kế chốt 2026-10-24

Chỉ triển khai sau snapshot preapproval delta COMPLETE và cổng APPROVED trong cùng plan; không thay route/auth/API/packages.

- Active theo Router path exact, bỏ qua query/fragment/matrix; tối đa một current mỗi menu khả dụng, ancestor theo cây đã lọc,
  không prefix/click state. ID từ key registry ổn định, không thêm parent/route production giả. Current có aria-current=page
  trên native anchor qua PT typed, ancestor/group/idle không có; kiểm gỡ attribute sau navigation.
- Current dùng primary/primary-contrast, ancestor dùng primary nhạt; kiểm chữ/icon/chevron/hover/expanded Light/Dark thực,
  không suy contrast từ tên utility. Expanded-only không được giả ancestor. Giữ manual collapse qua đổi ngôn ngữ;
  route đổi mở ancestor; state expansion không thành nguồn active route, không mutate registry.
- Bỏ viền panel/item bằng dt scoped authoritative; PT/public API cho hai PanelMenu, không global override/::ng-deep/important.
  Parent có visible children dùng chevron native ở mọi cấp; leaf không chevron. Giữ focus PrimeNG trên đúng keyboard owner,
  không ép mọi link tabindex=0 hoặc xóa outline để hợp thức styling.
- Unit/component fixtures kiểm nested DOM/ARIA/chevron/expansion; production browser kiểm Home/Demo/direct/back-forward,
  locale/theme cùng R1–R3 topbar/Drawer/focus của review kết quả r1. jsdom/class-only không chứng minh computed CSS/trap.
  Mutation phá behavior/config authoritative → assertion RED → restore byte/hash → GREEN, evidence create-only qua wrapper.
