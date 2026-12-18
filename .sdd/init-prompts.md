# Chuỗi prompt dựng khung HQSCare Web

> 2026-09-29 · Chuẩn bị bởi navigator, chưa phải phê duyệt triển khai.
> Đối tượng: agent chạy **trong D:/HQSCare_Web**, người dùng điều phối, navigator review.
> Chưa git. Không chạy cả chuỗi trong một lần. Xong một bước, navigator nghiệm thu rồi mới sang bước tiếp.

## Cách dùng

- Bước 0 là read-only, dán nguyên prompt vào phiên mới; không cần `/start-task` vì chưa triển khai.
- Bước 1–5 và 2b dùng `/start-task`: agent chỉ lập plan DRAFT. Gửi đường dẫn plan về navigator để review + chụp snapshot
  trước khi người dùng duyệt. Chưa có mốc snapshot và approval → chưa code.
- Package/version/thiết kế đề xuất ghi vào plan; một lời yêu cầu “dựng khung” không duyệt ngầm tất cả đề xuất.
- Các gói đã duyệt trong plan được cài đúng version; package bổ sung phải quay lại duyệt. Không force/legacy-peer-deps.
- Agent báo REVIEW, không tick DoD/AC/DONE. Navigator kiểm transcript/evidence, tự rerun và mutation trước nghiệm thu.
- Lệnh kiểm chứng chạy qua `.claude/tools/run-evidence.ps1` (AGENTS › BẰNG CHỨNG THẬT); log ở `.sdd/evidence/<slug>/`.
- MCP có thể tải package vào cache khi người dùng duyệt server. Không coi approval server là phép cài dependency app
  hoặc global khác. Bước 0 không chủ động chạy npx/npm install.

## Bước 0 — Đọc và kiểm môi trường, không ghi file

Dán nguyên khối:

```text
Bạn là agent triển khai frontend HQSCare, chạy trong D:/HQSCare_Web.

Đây là Bước 0 READ-ONLY: không tạo/sửa/xoá file, không install, không ng new, không git init/commit,
không gọi endpoint auth/users và không chạy script có thể tải package. Chưa dùng /start-task để code.

1. Đọc AGENTS.md, CLAUDE.md, CONSTITUTION.md, .sdd/init-prompts.md; đọc rule và ADR được chúng tham chiếu
   để hiểu scaffold. Không đọc/dump JSON OpenAPI chứa $ref ra output; nếu cần phân tích thì dùng chương trình,
   chỉ in text summary. Không sửa tài liệu dù thấy lỗi.
2. Kiểm cwd, file đang có kể cả hidden, Node/npm và đường dẫn binary, có .git/package.json/lockfile hay chưa.
   Đọc-only kiểm ng-openapi-gen global bằng npm list -g ng-openapi-gen --depth=0: chưa cài là thông tin,
   không phải lý do tự install. Không ghi token/secret vào output.
3. Kiểm project MCP đã được người dùng duyệt và có dùng được không. Chưa được duyệt/không thấy server thì
   báo UNVERIFIED, không bypass, không tự đổi .mcp.json. Không bịa đã gọi tool.
4. Trả lời tiếng Việt, không JSON:
   - 5 gạch đầu dòng mô tả scaffold và 5 điều cấm quan trọng.
   - Lựa chọn user đã chốt so với đề xuất chưa duyệt.
   - Tại sao global ng-openapi-gen không tự thay bằng local? Vì sao đề xuất thêm local?
   - Vì sao route public làm trước, auth/guard phải có SPEC APPROVED?
   - Các script chưa có thuộc bước nào; build chưa có không gọi là PASS.
   - Mâu thuẫn/blocker, đặc biệt schema lỗi đang chờ BE Task C-3; phân loại chặn phần nào.
5. Chỉ báo kết quả read-only và bước kế tiếp đề xuất; DỪNG. Không viết plan/code trong Bước 0.

Sau đó tôi sẽ gửi kết quả cho navigator. Đừng tự nhảy sang Bước 1.
```

Navigator kiểm câu trả lời + kết quả tool thật. Sai rule/hiểu nhầm approval thì sửa đầu vào trước khi cho viết app.
Agent thấy lỗi tài liệu, kể cả lỗi gõ, chỉ ghi lại để navigator sửa; không tự sửa rule.

## Bước 1 — Angular + Tailwind v4 + SCSS cơ bản

```text
/start-task Bước 1: lập plan scaffold Angular 21 tại D:/HQSCare_Web, Tailwind v4, SCSS, standalone, zoneless,
strict, routing, Vitest qua Angular builder, npm, không SSR, KHÔNG git init. Đọc init-prompts Bước 1, ADR-FE-001,
ADR-FE-005 và .rules/styling.md.

Chỉ plan trước. Đề xuất Angular/CLI/build21.2.24, TypeScript5.9.3, Vitest4.1.11, jsdom28.1.0;
liệt kê toàn bộ dependency scaffold và version/range trong plan, kiểm peers. Node phải đúng engine.
Kiểm collision file hiện có trước ng new --directory .; giữ AGENTS/CLAUDE/CONSTITUTION/.sdd/.claude/.rules,
không dùng --force, không xoá file người dùng. Đề xuất CLI flags --style scss --zoneless --ssr=false
--routing --skip-git --skip-install --ai-config none --test-runner vitest --package-manager npm --interactive=false.
Không chạy ng new/npm install trước approval. Package CLI sinh ngoài baseline phải trình rõ, không tự nâng major.
Thêm Tailwind v4 đúng như ADR-FE-005 (giống schematic tailwind nội bộ của Angular 21.2.24): src/tailwind.css,
.postcssrc.json, src/tailwind.css đứng đầu angular.json › styles, 3 devDependencies với range ghi trong ADR.

Cấu hình OnPush trong schematics (giữ style scss CLI sinh) và strict TS/template; root smoke UI tối thiểu có signal để kiểm zoneless;
không page nghiệp vụ, không PrimeNG/i18n/auth/guard lúc này. Text scaffold tạm tiếng Anh, thay bằng key ở Bước4;
không lấy ngoại lệ tạm làm chuẩn cho feature sau. Đọc rule generated/hook; không xoá hay sửa hooks để build qua.
Ng new có thể sinh .vscode/mcp.json dù ai-config none: ghi nhận và đề xuất xử lý tránh server latest trùng,
không tự tin rằng Angular MCP đã pin chỉ vì project .mcp.json có sẵn.

DoD dự kiến: npm build0 warning, test nonwatch, browser4200 signal cập nhật và class Tailwind có tác dụng, no zone.js,
lockfile/versions thật; test phải đỏ khi phá cập nhật signal rồi restore xanh.
Lint/format/check:licenses N/A tới Bước2, api:check N/A tới Bước3, i18n N/A tới Bước4.
Output kiểm chứng ghi qua `.claude/tools/run-evidence.ps1`, giữ exit code. Dừng ở plan DRAFT chờ navigator review/snapshot + user duyệt.
```

## Bước 2 — Alias, lint, format, license guard

```text
/start-task Bước 2: lập plan lint/format/alias và check:licenses cho scaffold đã được nghiệm thu.
Đọc .rules/angular.md, .rules/testing.md, ADR-FE-001. Đề xuất angular-eslint21.4.0,
ESLint9.39.5, typescript-eslint8.71.0, Prettier3.9.9; kiểm peer và liệt kê package chính xác trước duyệt.

Alias @core/@shared/@features/@layout/@api/@env, giới hạn imports theo CLAUDE. Không tạo thư mục/page dự phòng.
Flat config kiểm TS/template, no-console ở app (script CLI được in an toàn), max warnings0,
cấm cast/suppression nguy hiểm theo rule. Generated core/api và schema copy nguyên byte không format/lint.
Nếu rule cần plugin mới: đưa vào plan, không install trước approval. Không làm rule bằng regex quá rộng rồi
loại trừ cả app để hết lỗi. Trình fixtures chứng minh cross-feature/relative escape bị chặn.
Quy ước tên file người dùng chốt 2026-09-30 (.rules/angular.md): thêm "@schematics/angular:service": {"type": "service"}
vào angular.json; kiểm bằng `ng generate service tmp-check --dry-run` ra tmp-check.service.ts (dry-run, không ghi file).
Dùng config recommended của angular-eslint; không bật component-class-suffix / directive-class-suffix.

Thêm npm lint, format:check, format, check:licenses. check:licenses xem lockfile cả direct/transitive,
chặn baseline PrimeNG>=22/themes>=3/primeicons>=8/license-manager, không chỉ tên trực tiếp.
Nêu rõ đây là guard baseline, không chứng nhận mọi license. Không sửa lockfile/package cấm vào repo thật để test;
dùng fixture temp. Không nới budget/lint để pass. Xác minh .js/.mjs config với hook nhưng agent không tự sửa hook.

DoD: build/lint/format/test/check:licenses; detector fixture vi phạm -> đỏ -> restore xanh, alias compile và test
đều resolve. api:check N/A đến Bước3. Dừng ở plan DRAFT để review/snapshot trước duyệt.
```

> 2026-09-30: Bước 2 DONE với ESLint 9.39.5 (bản npm đã đánh dấu hết hỗ trợ) → nâng ở Bước 2b.

## Bước 2b — Nâng ESLint 10 (trước Bước 3)

Người dùng chốt 2026-09-30. angular-eslint 21.4.0, @angular-eslint/builder 21.4.0 và typescript-eslint 8.71.0 đều nhận
`eslint ^10`; plan Bước 2 ghi thiếu nên đã chọn 9.

```text
/start-task Bước 2b: lập plan nâng eslint 9.39.5 lên 10.11.0 và @eslint/js 9.39.5 lên 10.0.1 (exact). Giữ nguyên
angular-eslint 21.4.0, typescript-eslint 8.71.0, Prettier 3.9.9. Đọc plan Bước 2 (DONE), ADR-FE-001, .rules/angular.md
và eslint.config.mjs.

Khi lập plan: chạy `npm view <pkg>@<ver> peerDependencies` cho angular-eslint, @angular-eslint/builder và
typescript-eslint, cùng `npm view eslint@10.11.0 engines`; mỗi lệnh một log qua wrapper (tiền tố p01, p02…). Đọc hướng
dẫn migrate ESLint 10 chính thức, liệt kê thay đổi phá vỡ nào chạm tới config hiện tại, kèm link; không suy đoán.

Phạm vi mặc định: package.json + package-lock.json qua `npm install --save-dev --save-exact eslint@10.11.0 @eslint/js@10.0.1`
bằng wrapper. Nếu ESLint 10 buộc sửa eslint.config.mjs hoặc code: ghi từng thay đổi và lý do vào plan để duyệt; không
tắt/hạ mức rule, không thêm ignore để qua lint. Không đổi package khác, không force/legacy-peer-deps.

Kiểm chứng, mỗi lệnh một log: log install không còn "npm warn deprecated eslint"; npm ls không lỗi peer; lint xanh trên
code hiện tại; chạy lại fixture lint của Bước 2 (code policy, inline-disable, 23 import ranh giới) ra đúng kết quả cũ.
Thêm fixture Bước 2 còn thiếu: import hợp lệ giữa các tầng không bị chặn; file trong core/api bị bỏ qua; template HTML
và template inline thiếu alt bị bắt; scripts/*.mjs dùng biến chưa khai báo bị bắt. Dọn fixture, không để thư mục rỗng;
cuối cùng build/lint/format:check/test/check:licenses xanh.
Dừng ở plan DRAFT để navigator review/snapshot và người dùng duyệt.
```

> 2026-09-30: Bước 2b DONE (plan r3) — `eslint@10.11.0` + `@eslint/js@10.0.1`, `eslint.config.mjs` không đổi. Từ đây
> `throw new Error(...)` trong `catch` phải kèm `{ cause: error }` (`preserve-caught-error` của ESLint 10).

## Bước 3 — ng-openapi-gen global và pipeline tái lập

```text
/start-task Bước 3: lập plan cài ng-openapi-gen GLOBAL theo yêu cầu user, sinh client từ OpenAPI BE,
api:sync/api:check và cấu hình URL theo environment. Đọc .rules/api-client.md và ADR-FE-002.

Đề xuất global1.1.0 và bổ sung local devDependency exact1.1.0 cho npm scripts; trình rõ hai phạm vi để duyệt.
Kiểm global hiện có và PATH trước, không gỡ/ghi đè bản khác im lặng; ghi rollback global riêng vì snapshot không giữ nó.
Không dùng openapi-typescript, không tự viết DTO, không patch schema/generated/interceptor để vá media types.

Nguồn ../HQSCare_Server/src/Api/openapi.json, OPENAPI_SOURCE override. Copy byte-identical + SHA256 sidecar,
sinh qua temp trước khi thay core/api. Pipeline fail phải giữ output trước, không báo thành công giả.
api:check read-only với tree hiện tại, regenerate temp so file thiếu/thừa/sửa/hash/source drift. Không chạy sync
để che drift. Script dùng local binary pin khi proposal local được duyệt, không tải latest theo PATH/npx.
Api.invoke Promise là đề xuất theo default1.1; generated ignore lint/format, vẫn phải build compile.
Dev URL HTTPS54021; production không đoán host hay chứa secret. Chưa bearer/refresh/ProblemDetails/toast.

DoD: versions global/local thật, source/copy/sidecar hash bằng nhau; build/lint/format/test/checks,
fixture mutation drift và generator fail đỏ đúng chỗ -> restore xanh. Không gọi endpoint hoặc cần token.
Ghi vướng schema lỗi/media type (chờ BE Task C-3, sẽ đổi cả tên hàm sinh và kiểu số nguyên) vào Issues; generate pass
không chứng minh HTTP gọi được.
Dừng plan DRAFT cho navigator review/snapshot và user duyệt.
```

> 2026-10-01: BE Task C-3 DONE (`openapi.json` `74CF22C0…`). Người dùng chốt: global + local 1.1.0, client Promise,
> `shared` không import `@api/*`, production gọi API cùng origin (ADR-FE-002). Plan r1 trả lại; yêu cầu sửa ở phiên
> navigator.

> 2026-10-02: Bước 3 DONE.
> - Đã có: `ng-openapi-gen` 1.1.0 global + local; `api:sync`/`api:check` chặn JSON hỏng, khôi phục từng đích, giữ
>   backup cứu hộ.
> - Client sinh từ BE C-4 `51616F57…`.
> - Lần sync sau theo `.rules/api-client.md` (hash nguồn phải trùng mục mới nhất API-CHANGELOG).

## Bước 4 — PrimeNG, theme, i18n

```text
/start-task Bước 4: lập plan tích hợp PrimeNG21/Tailwind và i18n runtime. Đọc styling/i18n/testing,
ADR-FE-001/003. Package đề xuất: primeng21.1.10, cdk21.2.14, themes2.0.3, primeicons7.0.0,
tailwindcss-primeui0.6.1, Transloco8.4.0, primelocale2.5.0. Không coi đề xuất là user đã duyệt.
Trình vi mặc định/en bổ sung, Aura, dark class .app-dark, localStorage preference có try/catch và fallback.

Tra component bằng MCP21 (ghi tool thật); provider preset đúng, không animation provider cũ/zone.js.
Giới hạn nguồn quét Tailwind: bundle Bước 1 có .bg-blue-500, .text-gray-600 lấy từ tài liệu .md. Đề xuất source(...)
hoặc @source not trong src/tailwind.css, đo CSS trước/sau, chứng minh class chỉ có trong tài liệu không còn trong bundle.
Test computed CSS layer/reset/utility thật; dark, light, responsive, focus/aria. Chỉ sample UI công khai,
không account/auth/admin users. Dịch toàn bộ text app scaffold tạm từ Bước1; key parity vi/en,
html lang và PrimeNG locale đồng bộ, đổi liên tiếp không bị response cũ ghi đè, load failure có fallback rõ.
Chưa làm HTTP error interceptor. TitleStrategy kết nối registry ở Bước5; không dựng registry giả ở bước này.

DoD: tất cả scripts từ bước trước, test/mutation locale/theme/storage throw/key lệch,
browser toggle theme/lang không reload, console không error. Cấu hình permission MCP không bypass.
Dừng plan DRAFT cho navigator review/snapshot và user duyệt, chưa cài package.
```

> 2026-10-04: Bước 4 DONE.
> - Đã có: PrimeNG 21 + Aura (màu mặc định), dark mode `.app-dark`, Transloco vi/en (`reRenderOnLangChange`),
>   primelocale, ngày/số theo locale, trang mẫu công khai trong `app.html`.
> - Budget initial: cảnh báo 900 kB / lỗi 1.2 MB (người dùng duyệt 2026-10-03; ADR-FE-001).
> - Bước 5: chuyển trang mẫu sang route (lazy), `TitleStrategy` dịch title; giữ một `<p-toast />` ở layout.

## Bước 5 — Public routing, layout, menu, title

```text
/start-task Bước 5: lập plan layout và route registry PUBLIC theo model user cung cấp ở .rules/routing.md.
Đọc ADR-FE-004, i18n/styling/testing. Giữ nguyên RouterItemModel; trình semantics/path/router/title và helper
routeFor trong plan để duyệt. Menu và title dùng registry chung, không URL/label nguồn thứ hai.

Chỉ landing public +404 và layout/header/menu theo nhu cầu scaffold. Lazy routing và withComponentInputBinding
nếu plan nêu rõ. Không tạo trang admin/login placeholder, AuthService giả, guard, role thật hoặc refresh.
Route protected/role trong scope scaffold phải bị từ chối, không silently bỏ bảo vệ.
Không tạo toUrl/helper dự phòng nếu chưa có route param trong scope. Không mở rộng app vượt khung API hiện có.

DoD: route metadata invariants, navigation public/404/lazy, menu group-vs-link, title+locale cập nhật,
mutation làm sai registry phải đỏ -> restore xanh; all scripts và browser evidence. Auth tests không thuộc bước này.
Dừng ở plan DRAFT để navigator review/snapshot trước khi user duyệt.
```

> 2026-10-05: Bước 5 DONE (navigator nghiệm thu r3).
> - Public routing được duyệt cùng plan r4 ngày 2026-10-04 16:54. Cú pháp model Record/string[] được người dùng
>   chấp nhận lúc 20:47 cùng ngày; ngoại lệ so với yêu cầu ban đầu giữ nguyên 100% đã ghi trong plan.
> - Đã có: Home `/`, Demo `/demo`, NotFound `/404`, cả ba lazy; wildcard lấy đích từ registry. `routeFor` chỉ nhận
>   loadComponent, từ chối protected/role/child không rỗng; chưa có guard, auth, route param hay withComponentInputBinding.
> - Layout Menubar sinh từ registry; home active exact; title VI/EN qua AppTitleStrategy; toast/outlet không chờ dịch.
> - Link Landing/404 dùng native anchor + PrimeNG ButtonDirective, một Tab stop. Header 375px cho phép flex-wrap.
> - Navigator chạy lại build/lint/format/test/api:check/licenses đạt; 15 spec / 75 test; initial 723.59 kB.
>   Mutation tabindex âm ở từng template r3 đều RED → restore đúng hash → GREEN; nguồn sau restore byte-identical.
> - Browser navigator CDP `nav-20` r2 được kế thừa vì production không đổi ở r3; không gán thành MCP của agent.
>   Chi tiết, bằng chứng và ngoại lệ ở `.sdd/plans/2026-10-04-scaffold-step-5-public-routing.md`.
> - Đồng bộ governance và ghi chú BE C-5 không cần `api:sync`: schema vẫn `51616F57…`.

## Sau Bước 5 — dừng để viết SPEC

Navigator tổng kết khung, ghi vướng BE và viết SPEC auth FE cho user duyệt: refresh storage, cross-tab single-flight,
401/409/429/logout, guard, validation, returnUrl. Model lỗi sinh đã đủ field theo C-3/C-4; chưa có SPEC APPROVED thì
chưa triển khai. Khi hợp đồng thay đổi, đối chiếu schema trước, không vá type tay.
Sau đó mới chia task HTTP/auth/account/admin users theo API đang có. Không tự chuyển sang PRD mới.

`npm audit` toolchain ghi ở Bước 4 (14 vấn đề: 12 high, 2 critical) vẫn chờ người dùng quyết định; không tự chạy audit fix
hoặc nâng Angular 22 trong task auth hay cập nhật governance.
