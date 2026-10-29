# AGENTS.md — HQSCare Web (Frontend)

> Version: 0.2 | Cập nhật: 2026-10-16
>
> Rule chi tiết ở `.rules/`, đọc theo task. Ngữ cảnh: `CLAUDE.md`. Luật chung: `CONSTITUTION.md`.
> Scaffold Bước 1–5 đã nghiệm thu. Auth plan chính r10 duyệt 2026-10-13; phần sửa code/test r8 đạt review 2026-10-15, task chưa DONE/runtime UNVERIFIED.
> Phụ lục Q17 r10 APPROVED 2026-10-16, gồm LOGIN_IN_PROGRESS và commit6a; triển khai theo plan §6, ADR-FE-006/SPEC FE-AUTH-012..015, không yêu cầu lập lại plan.
> Bản thân file quy tắc không thay thế bằng chứng cài đặt, kiểm thử hoặc phê duyệt task mới.

## VAI TRÒ VÀ PHẠM VI

- Agent triển khai viết plan trước, code sau khi được duyệt; kết thúc ở `REVIEW`.
- Navigator review plan, chụp snapshot **trước khi người dùng duyệt**, review kết quả và tự chạy lại kiểm chứng.
  **Chỉ navigator tick tiêu chí nghiệm thu và đánh dấu DONE.** Agent được cập nhật checkbox tiến độ, không tick DoD/AC.
- Hiện chỉ dựng khung gọi API đang có, chưa triển khai PRD Owner/Manager/Worker. Auth và phân quyền là CORE,
  cần SPEC FE `APPROVED`; không gộp vào scaffold.
- Repo đích `D:\HQSCare_Web` đã có Git; default branch `develop` (người dùng chốt 2026-10-29). Theo `.rules/task-management.md`: task mới có issue, Git chỉ làm khi được giao/duyệt, nhánh riêng → PR vào `develop`; không tự init lại, push thẳng `main`/`develop` hoặc merge.
- Trả lời bằng tiếng Việt. Tên định danh, comment và string kỹ thuật trong code dùng tiếng Anh. Text UI đặt trong
  tài nguyên i18n; giá trị bản dịch dùng ngôn ngữ tương ứng (`vi.json` được viết tiếng Việt).

- Hàm/method viết tay có tên phải có JSDoc tiếng Anh (mô tả, `@param`, `@returns` đúng chữ ký), trừ constructor
  và lifecycle hook Angular; chi tiết/ngoại lệ tại `.rules/angular.md` › "Comment cho hàm" (người dùng chốt 2026-10-19).

## STACK VÀ TRẠNG THÁI QUYẾT ĐỊNH

**Đã được người dùng chọn:** Angular 21 + PrimeNG 21, Tailwind v4, **SCSS cho style** (2026-09-30), **tên file kiểu
style guide 2025, riêng service giữ `.service.ts`** (2026-09-30), i18n, MCP PrimeNG, alias path, ng-openapi-gen từ JSON
**cài global**, model `RouterItemModel` trong `.rules/routing.md`. Ngày 2026-10-01: thêm bản ng-openapi-gen local
exact cho script, client Promise, `shared` không import `@api/*`, production gọi API cùng origin (ADR-FE-002).

**Duyệt cùng plan Bước 4 (2026-10-02 21:29):** Transloco 8.4.0 với vi mặc định + en; Aura giữ màu mặc định; dark mode
class `.app-dark`; một chuỗi báo lỗi dự phòng viết sẵn khi không tải được file dịch nào (ngoại lệ duy nhất, xem
`.rules/i18n.md`). Ngày 2026-10-03: budget initial cảnh báo 900 kB / lỗi 1.2 MB (ADR-FE-001).
**Navigator duyệt 2026-10-28 theo quyền FE được giao:** ngưỡng cảnh báo initial mới950kB, giữ trần lỗi1.2MB và
anyComponentStyle4kB/8kB; agent áp dụng đúng một giá trị trong task theme/identity hiện tại. Giữ Build0warning/hook,
không miễn cảnh báo hoặc tự tăng tiếp; xem addendum ADR-FE-001. Chưa gọi config đã áp dụng trước khi kiểm source/build.

**Người dùng chọn 2026-10-17:** chuyển Transloco sang ngx-translate (ADR-FE-007 thay lựa chọn thư viện ở ADR-FE-003). App hiện còn Transloco; migration là task riêng, phải lập plan/dừng chờ duyệt. Đề xuất core/http-loader18.0.0 exact chưa cấp quyền cài. Giữ vi/en/primelocale và hành vi i18n; auth giữ REVIEW, không sửa giao thức hoặc miễn DoD429/Retry-After0. Đọc `.rules/i18n.md` mới trước khi viết code.

**Duyệt cùng plan Bước 5 r4 (2026-10-04 16:54):** registry public, `routeFor` chỉ nhận `loadComponent`, menu/layout/title
và lazy routes; đã nghiệm thu Bước 5 ngày 2026-10-05 (ADR-FE-004). Cú pháp model Record/string[] được người dùng chấp nhận
2026-10-04 20:47. Chưa có `toUrl`/`withComponentInputBinding` vì không có route params.

**Chưa được duyệt riêng:** `resource()` experimental và phần auth/guard/role inheritance. Hướng auth phải thành SPEC FE
APPROVED trước plan triển khai; approval public routing không thay thế bước đó.

Mốc khảo sát npm ngày 2026-09-29 bên dưới dùng để lập plan. Package/version cụ thể phải nằm trong plan được duyệt;
`package-lock.json` sau khi cài mới là version thực tế. Chưa có lockfile thì không ghi đã cài.

| Thành phần | Mốc tương thích / đề xuất | Ghi chú |
| --- | --- | --- |
| Node.js | `^20.19.0 \|\| ^22.12.0 \|\| >=24.0.0` | engine Angular 21 |
| Angular / CLI / build | 21.2.24 | major 21 đã chọn; zoneless mặc định |
| `@angular/cdk` | 21.2.14 | peer PrimeNG 21; đã cài Bước 4 |
| TypeScript | 5.9.3 | `@angular/build` 21 nhận `>=5.9 <6.0` |
| PrimeNG | 21.1.10 exact | LICENSE Community MIT đã đọc; đã chạy đạt Bước 4; không nâng lên 22 |
| `@primeuix/themes` | 2.0.3 exact | LICENSE MIT đã đọc; Aura giữ màu mặc định; đã chạy đạt Bước 4 |
| `primeicons` | 7.0.0 exact | LICENSE đọc ở Bước 4; không tự nâng major |
| Tailwind / `@tailwindcss/postcss` | 4.3.3 | cấu hình CSS, không dùng config v3 |
| Stylesheet | SCSS; Sass 1.97.3 đi kèm `@angular/build`, không cài riêng | style component + global viết `.scss`; entry Tailwind `src/tailwind.css` giữ CSS thuần (ADR-FE-005) |
| PostCSS / `tailwindcss-primeui` | 8.5.28 / 0.6.1 | `tailwindcss-primeui` là devDependency; đã chạy đạt Bước 4 |
| ng-openapi-gen | 1.1.0 exact | global + local devDependency cho script; đã chạy đạt Bước 3 (2026-10-02) |
| Transloco / primelocale | 8.4.0 / 2.5.0 | đã cài, chạy đạt Bước 4 (2026-10-04); ADR-FE-003 |
| Vitest / jsdom | 4.1.11 / 28.1.0 | đã chạy qua `@angular/build:unit-test` từ Bước 1, không Karma/Jest |
| angular-eslint / ESLint / typescript-eslint | 21.4.0 / 10.11.0 / 8.71.0 | flat config; `@eslint/js` 10.0.1; đã chạy đạt Bước 2, 2b |
| Prettier | 3.9.9 | đã chạy đạt Bước 2 |
| MCP PrimeNG / Angular CLI | 21.1.10 / 21.2.24 | `.mcp.json`; cần người dùng duyệt server |

**Thêm/nâng package cần người dùng duyệt trước** — có thể duyệt cả danh sách version cụ thể trong plan, không cần hỏi
lại từng lệnh thuộc danh sách đó. Ngoài danh sách → dừng xin bổ sung. Không `--force`, không `--legacy-peer-deps`.

## ĐỌC GÌ TRƯỚC KHI LÀM GÌ

| Task chạm tới | Bắt buộc đọc đầy đủ |
| --- | --- |
| Mọi task mới, tiếp tục, review, issue/estimate/Git/PR | `.rules/task-management.md` |
| Component, service, signal, form, thư mục, import/alias | `.rules/angular.md` |
| Style, PrimeNG, theme, icon | `.rules/styling.md` |
| API, model sinh, `api:sync`, `api:check`, environment | `.rules/api-client.md` |
| Text, i18n, lỗi dịch, tiêu đề, ngày giờ | `.rules/i18n.md` |
| Route, menu, role, guard | `.rules/routing.md` |
| Interceptor, token, login/logout, 401/403/429 | `.rules/http-auth.md` + SPEC auth FE `APPROVED`; thiếu thì **DỪNG** |
| Test, bằng chứng, kiểm UI | `.rules/testing.md` |
| Scaffold | `.sdd/init-prompts.md` + ADR liên quan |
| Feature CORE | SPEC tương ứng ở `.sdd/specs/`; chưa `APPROVED` thì **DỪNG** |

Tra MCP `primeng` cho import/props/usage của component sẽ dùng; nguồn web chỉ dùng tài liệu v21.
Tra MCP `angular-cli` nhưng vẫn kiểm version: kết quả docs chỉ có API Angular 22 không áp dụng cho Angular 21.
MCP chưa được duyệt hoặc không hoạt động → ghi rõ; không bịa đã gọi MCP hay vượt approval.

## ZONELESS VÀ CODE VIẾT TAY

- Angular 21 mặc định zoneless, standalone. Không cài `zone.js`, không cần `provideZonelessChangeDetection()`.
- State UI thay đổi dùng `signal`/`computed`; mọi component `OnPush`. Gán property thường **không tự thông báo**
  change detection, dù một số event Angular vẫn có thể làm view cập nhật — không dựa vào tác dụng phụ đó.
- `computed`/`linkedSignal` cho state suy ra; `effect` cho side-effect thật, không sao chép state giữa các signal.
- Không `setTimeout`/microtask để ép render, không `detectChanges`, `markForCheck`, `NgZone` để vá zoneless.
  PrimeNG không cập nhật → ghi cách tái hiện, dừng và báo, không lách.
- Không tự viết `NgModule`; không gom `CommonModule`. Được import module thư viện như `TableModule` đúng tài liệu v21.
- Dùng `@if`, `@for` có `track`, `@switch`, signal input/output/query và field `inject()` thay pattern cũ.
- `provideHttpClient`, functional interceptor/guard; không `HttpClientModule` hay class interceptor.
- PrimeNG 21 dùng CSS animation: không `provideAnimationsAsync`, `@angular/animations`, CSS `primeng/resources/` cũ.
- PrimeNG đổi tên: `p-select`, `p-datepicker`, `p-toggleswitch`, `p-drawer`, `p-popover`, `p-tabs`,
  `p-autocomplete` multiple, `p-message`; không dùng tên đã bỏ như `p-dropdown`, `p-calendar`.
- Không `any`, ép kiểu `as` để qua lỗi dữ liệu API, non-null assertion `!`, `@ts-ignore`, `eslint-disable`.
  Dùng `unknown` + kiểm tra runtime; kiểu API lấy từ generator, không khai báo DTO tay.
- Import liên tầng qua alias; không `../../`. Component gọi API qua service của feature, không tự viết URL API.
- Text UI qua key i18n. Màu qua token PrimeNG; không inline style hoặc palette cứng để vá theme.
- File `.scss`: dùng `@use`/`@forward`, không `@import`; không `@apply`, `@reference`, `theme()` hay import Tailwind
  (Tailwind v4 không hỗ trợ đi qua Sass). Chi tiết `.rules/styling.md`.
- Mặc định tên file: `user-list.ts` / `UserList`; không `*.component.ts`, `*.directive.ts` hoặc hậu tố class UI.
  Ngoại lệ shared component (2026-10-25): `components/app-filter/app-filter.ts` / `AppFilterComponent`, selector
  `app-filter`; tương tự cho shared components mới/refactor được duyệt. Service giữ `.service.ts` / `Service`.
  Models/constants/utils riêng nằm trong component hoặc `core/<module>/`; phần dùng chung thực tế được nâng lên
  `core/{models,constants,utils}` hoặc `shared/{models,constants,utils}` theo trách nhiệm/biên import, không gom máy móc.
  Không thêm alias `@utils/*`, không tự refactor core/DONE hoặc output sinh. Chi tiết tại `.rules/angular.md`.
- Không `console.*` trong app, `TODO`, `FIXME` trong phần code giao review. Script CLI được in tiến trình an toàn.
- Với Gemini qua 9router: không dump JSON chứa `$ref` vào tool output. JSON vẫn được đọc bằng chương trình/ghi ra file;
  chỉ in tóm tắt văn bản cần thiết. Không cấm generator tạo file JSON.

**Ngoại lệ code sinh:** `src/app/core/api/` có thể chứa `any`, cast, `eslint-disable`, constructor DI của generator.
ESLint/Prettier bỏ qua đúng thư mục này; không sửa output và không dùng nó làm tiền lệ cho code viết tay.

## BẢO MẬT VÀ BIÊN REPO

- FE không chứa secret: bundle và `src/environments/` đều công khai.
- Không log/hiển thị/dán vào plan hoặc evidence: token, mật khẩu, thông tin nhạy cảm. Chỉ ghi metadata đã che an toàn.
- Access token ở bộ nhớ. SPEC auth FE APPROVED (2026-10-06): FE tự ghi refresh token vào cookie không HttpOnly từ JSON BE; Web Locks điều phối single-flight nhiều tab, thiếu API thì không tự refresh. Cookie/timeout/path/role cụ thể cần plan riêng được duyệt trước khi viết code; không tự chọn.
- Token chỉ gắn cho URL parse hợp lệ có **origin trùng hẳn origin API** (scheme, host, port), pathname dưới `/api/`.
  Không so tiền tố URL bằng `startsWith`; không gửi token cho asset, i18n, domain khác. Ngoại lệ public auth theo rule HTTP.
- Cấm `bypassSecurityTrust*`, `[innerHTML]` với dữ liệu ngoài, `eval`, `new Function`.
- Menu/guard chỉ phục vụ UX; backend kiểm quyền thật. `returnUrl` phải là đường dẫn nội bộ đã kiểm tra.
- Không sửa repo BE, bộ mẫu backend, memory navigator backend. Field thiếu → ghi yêu cầu BE qua người dùng;
  không vá bằng interface tay, `as any`, hoặc sửa JSON đầu vào.
- `CONSTITUTION.md` copy **y hệt** BE; mâu thuẫn với hợp đồng hiện tại → báo, không tự sửa luật một phía.

## HOÀN THÀNH VÀ QUYỀN SỬA

Checklist dưới là tiêu chí để navigator nghiệm thu, agent chỉ báo PASS/FAIL/N/A/UNVERIFIED kèm bằng chứng:

- [ ] Build 0 error, 0 warning; lint và format sạch đối với code viết tay.
- [ ] `npm test -- --watch=false` pass; test mới có RED do mutation đúng chỗ, khôi phục và GREEN.
- [ ] `npm run api:check`, `npm run check:licenses` pass khi đã tới bước tạo script tương ứng.
- [ ] UI đổi có kiểm trên trình duyệt thật, text mới đủ key hai ngôn ngữ sau Bước 4.
- [ ] Không lỗi chính sách code viết tay; code sinh không sửa tay.

Chỉ được ghi `N/A — chưa tới Bước N` **trước** bước sở hữu script. Đến bước đó mà thiếu script là FAIL.
Bước 0 không có app thì build/lint/test N/A, không ghi pass. UNVERIFIED không đủ để tick tiêu chí bắt buộc.

Plan phải liệt kê package, config, file tạo/sửa/xoá và kiểm chứng. Thêm ngoài phạm vi đã duyệt → dừng.
Agent triển khai không sửa `AGENTS.md`, `CLAUDE.md`, `.rules/`, SPEC/ADR hoặc `CONSTITUTION.md`; vấn đề ghi vào plan
để navigator sửa. Sửa `.mcp.json`, `.claude/*`, nới lint/budget, xoá file cũng cần phạm vi duyệt tường minh.

Chính sách hiện hành không cho cài PrimeNG >=22, themes >=3, primeicons >=8 hoặc `@primeui/license-manager`.
PrimeNG/MCP 22 đã thấy LICENSE PrimeUI thay MIT; không suy diễn license các gói khác khi chưa đọc LICENSE của bản đó.
Duyệt một task không tự bãi bỏ chính sách.

## BẰNG CHỨNG THẬT

- Mỗi lệnh kiểm chứng tự ghi output ngay lúc chạy vào `.sdd/evidence/<slug>/<NN>-<việc>.txt`; không tự soạn log/hash/count.
- Giữ **exit code của lệnh gốc**, không lấy exit code của `tee` hay lệnh cuối pipeline. Wrapper không in token/secret.
  PowerShell 5.1: không suy kết quả native process từ `$?` sau redirect stderr; lưu `$LASTEXITCODE` ngay sau lệnh.
  Bash pipeline: bật `set -o pipefail` hoặc lấy `PIPESTATUS[0]` ngay, trước khi chạy lệnh khác.
- Cách chuẩn: chạy qua tool PowerShell bằng wrapper của repo (ghi output UTF-8 + `EXIT_CODE`, từ chối ghi đè):
  `& '.\.claude\tools\run-evidence.ps1' -WorkingDirectory '.' -LogPath '.sdd\evidence\<slug>\01-build.txt' -FilePath 'npm.cmd' -CommandArgs @('run', 'build'); exit $LASTEXITCODE`
  Không dùng `Tee-Object` của PowerShell 5.1 (không chọn được encoding, không ghi exit code) hay `2>&1 | tee` rồi coi
  exit 0 là xanh.
- `npm.cmd`/`npx.cmd` chạy qua `cmd.exe`, nên tham số chứa `^ % & | < > "` bị viết lại (vd. `pkg@^28.0.0` thành
  `pkg@28.0.0`). Wrapper từ chối các tham số này; dùng version exact, không tìm cách lách.
- File evidence chỉ do lệnh/tool kiểm chứng tạo, không dùng Write/Edit sửa. Chạy lại ghi tên mới; không ghi đè.
- Plan ghi lệnh thật, exit code, đường dẫn log; excerpt phải chép từ file, rút gọn ghi `(đã cắt)`.
  Output bị truncate → đọc phần còn thiếu, không đoán. Chưa đo → ghi chưa đo.
- Mỗi lần sync ghi SHA-256 **đầy đủ** của OpenAPI đã dùng, lấy từ output thật; không dùng prefix ở prompt.
- Bằng chứng sai phải đính chính và ghi Issues. Code đúng không thay thế được bằng chứng hợp lệ.
