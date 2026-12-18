# CLAUDE.md — Ngữ cảnh HQSCare Web

@AGENTS.md

> Trạng thái (2026-10-16): scaffold đã DONE; SPEC auth APPROVED 2026-10-06, plan chính r10 duyệt 2026-10-13.
> Auth phần sửa code/test r8 đạt review 2026-10-15; task REVIEW/runtime UNVERIFIED. Phụ lục Q17 r10 APPROVED
> 2026-10-16 gồm LOGIN_IN_PROGRESS và commit6a, được triển khai theo §6 và ADR-FE-006. Chưa nghiệm thu Q17.
> Rule ở `AGENTS.md` và `.rules/`; file này giữ ngữ cảnh/quyết định, không coi đề xuất là đã triển khai.

## Mục tiêu

Dựng frontend Angular 21 + PrimeNG 21 + Tailwind v4 gọi các API backend hiện có: auth, account, admin users.
Chưa làm theo PRD Owner/Manager/Worker. Backend hiện có Admin/Customer; thiết kế role phải dễ đổi.
Scaffold Bước 0–5 **không làm auth/guard/nghiệp vụ**. Các task đó cần SPEC FE APPROVED sau scaffold.

Repo `D:\HQSCare_Web` đã có Git; default branch `develop` (2026-10-29). Task mới theo `.rules/task-management.md`: Issue → plan local → PR. Chỉ commit/push khi được giao/duyệt; nhánh riêng vào `develop`, không tự init lại/push thẳng/merge.
Navigator ở `C:\Users\hhhtt\Downloads\hqscare-fe-navigator`, bộ mẫu ở `C:\Users\hhhtt\Downloads\ai-rules\frontend`.
Agent triển khai chạy trong repo FE. Navigator không viết code tính năng.

## Quyết định đã chọn và đề xuất

| Nội dung | Trạng thái quyết định | Kiểm chứng tích hợp |
| --- | --- | --- |
| Angular 21 + PrimeNG 21, Tailwind v4 | Người dùng đã chọn; pin Angular/tooling duyệt ở plan Bước 1, PrimeNG ở plan Bước 4 (2026-10-02) | Angular + Tailwind: đã chạy đạt Bước 1 (2026-09-30); PrimeNG + Aura + dark mode: đã chạy đạt Bước 4 (2026-10-04) |
| SCSS cho style; entry Tailwind `src/tailwind.css` giữ CSS | SCSS: người dùng chọn 2026-09-30; tách entry: duyệt cùng plan Bước 1 (ADR-FE-005) | Đã chạy đạt Bước 1 (2026-09-30) |
| Tên file kiểu style guide 2025; service giữ `.service.ts` | Người dùng chọn 2026-09-30 | Schematic service đã cấu hình ở Bước 2 (2026-09-30) |
| ng-openapi-gen 1.1.0 global + local exact, client Promise | Người dùng chốt 2026-10-01 (ADR-FE-002) | Đã chạy đạt Bước 3 (2026-10-02) |
| i18n: Transloco 8.4.0, vi mặc định + en, primelocale | Người dùng duyệt cùng plan Bước 4 (2026-10-02, ADR-FE-003) | Đã chạy đạt Bước 4 (2026-10-04); AppTitleStrategy theo registry đã chạy đạt Bước 5 (2026-10-05) |
| Chuyển i18n sang ngx-translate, giữ vi/en/primelocale | Người dùng chọn 2026-10-17, ADR-FE-007 thay phần thư viện của FE-003; exact version/cách migration chờ plan được duyệt | CHƯA triển khai; app còn Transloco. Task riêng, auth giữ REVIEW, không miễn DoD429/Retry-After0 |
| Model RouterItemModel, registry, public routing/menu/title | Public semantics/helper duyệt cùng plan Bước 5 r4 (2026-10-04 16:54); cú pháp Record/string[] chấp nhận 20:47 cùng ngày | Đã chạy đạt Bước 5 (2026-10-05); không có auth/guard/role thật |
| Auth FE: refresh cookie không HttpOnly do FE ghi từ JSON BE; access token trong bộ nhớ; Web Locks single-flight, thiếu API thì dừng refresh an toàn | SPEC `feat-auth-fe` APPROVED 2026-10-06; timeout/cookie/path/role cụ thể chờ duyệt plan riêng | Chưa triển khai; HTTP runtime/browser UNVERIFIED |

Không có dòng nào ở đây cấp quyền triển khai CORE. Agent phải trình các đề xuất liên quan trong plan.

## Cấu trúc đích (tạo dần, không dựng file rỗng dự phòng)

```text
openapi/              openapi.json, openapi.json.sha256
scripts/              api-sync.mjs, api-check.mjs, check-licenses.mjs
public/i18n/          vi.json, en.json
src/environments/     development/production apiBaseUrl (public config, no secret)
src/tailwind.css      Tailwind entry (plain CSS, never .scss)
src/styles.scss       global SCSS
src/app/
  core/
    api/              generated output; @api/*
    routing/          router model, registry
    i18n/             loader, locale coordination, TitleStrategy
    theme/            PrimeNG preset and theme state
    auth/             later: approved auth SPEC only
    http/             later: approved HTTP/auth task only
  shared/             reusable components/pipes/utils
  layout/             header, public menu, content outlet
  features/<feature>/ routes, pages, components, services
  app.config.ts, app.routes.ts, app.ts
```

Chiều phụ thuộc (lint cưỡng chế từ Bước 2; `shared` cấm `@api/*` từ Bước 3):

```text
features/a -> core, shared, api, env    (not features/b or layout)
layout     -> core, shared, api, env
shared     -> env                      (not api, core, layout or features)
core       -> api, env, shared         (not layout or features)
app.*      -> all
```

Alias không tạo cả tầng nếu chưa cần. Kiểm rule với fixture vi phạm, không chỉ cấu hình rồi nói đã cưỡng chế.
Tên file mặc định (2026-09-30): kiểu style guide 2025, không đuôi `.component`/`.directive`; service giữ
`.service.ts` + hậu tố `Service`. Ngoại lệ shared component (2026-10-25): folder/file `app-<name>`, class
`App<Name>Component`, selector `app-<name>`. Models/constants/utils riêng nằm trong component hoặc `core/<module>/`;
phần dùng chung thực tế được đưa lên `core/{models,constants,utils}` hoặc `shared/{models,constants,utils}` theo
trách nhiệm và chiều phụ thuộc, không thêm alias `@utils/*`. Chỉ refactor theo plan được duyệt, không tự mở lại DONE
hoặc di chuyển `core/api/` sinh tự động. Quy tắc đầy đủ ở `.rules/angular.md`.
Bước 5 không bật `withComponentInputBinding` và không tạo `toUrl` vì chưa có route params. Nhu cầu mới phải nêu trong plan.

## Dev và nguồn chỉ đọc

- FE `http://localhost:4200` (CORS BE hiện cho origin này).
- BE HTTPS `https://localhost:54021`; HTTP 54022 redirect. Không tắt TLS verification để thử.
  Nếu thiếu trust dev certificate, báo người dùng xử lý thay vì sửa trust store âm thầm.
- OpenAPI `D:\HQSCare_Server\src\Api\openapi.json`; source mặc định tương đối FE
  `../HQSCare_Server/src/Api/openapi.json`, override bằng `OPENAPI_SOURCE`.
- BE `API-CHANGELOG.md`, `.rules/`, `.sdd/specs/feat-auth-account/SPEC.md`, ADR-003/016/018 chỉ đọc.
- Không sửa repo BE, `ai-rules/backend/` hoặc memory navigator BE.
- MCP project `.mcp.json`: người dùng duyệt server rồi kiểm `/mcp`. Không reset/bypass lựa chọn đã từ chối tự động.
- JSON chứa `$ref` từng làm Gemini qua 9router lỗi API: đọc bằng chương trình, in text summary, không dump schema.
  Session hỏng → session mới + `/resume-task`, không nạp lại transcript hỏng bằng `/resume`/`--continue`.

## ADR

| ADR | Tóm tắt | Quyết định | Kiểm chứng |
| --- | --- | --- | --- |
| [FE-001](.sdd/rfcs/ADR-FE-001-ghim-angular-21-va-primeng-21-mit.md) | Angular21/PrimeNG21, license, pin, budget | Major đã chọn; pin Angular duyệt Bước 1, PrimeNG duyệt Bước 4; budget initial 900 kB / 1.2 MB duyệt 2026-10-03 | Angular: đã chạy đạt Bước 1; PrimeNG: đã chạy đạt Bước 4 (2026-10-04) |
| [FE-002](.sdd/rfcs/ADR-FE-002-client-api-sinh-bang-ng-openapi-gen.md) | ng-openapi-gen global + local, `api:sync`/`api:check` | Người dùng chốt 2026-10-01; pipeline duyệt cùng plan Bước 3 | Đã chạy đạt Bước 3 (2026-10-02) |
| [FE-003](.sdd/rfcs/ADR-FE-003-i18n-runtime-bang-transloco.md) | Transloco, vi/en | APPROVED (plan Bước 4, 2026-10-02); title/registry duyệt ở Bước 5 r4 | Đã chạy đạt Bước 4; AppTitleStrategy đã chạy đạt Bước 5 (2026-10-05) |
| [FE-004](.sdd/rfcs/ADR-FE-004-route-registry-la-nguon-duy-nhat.md) | Model router, registry, public menu/title | APPROVED phần public (plan Bước 5 r4, 2026-10-04 16:54); cú pháp model chấp nhận 20:47; auth/role inheritance chưa duyệt | Đã chạy đạt Bước 5 (2026-10-05) |
| [FE-005](.sdd/rfcs/ADR-FE-005-scss-cho-style-entry-tailwind-giu-css.md) | SCSS cho style, entry Tailwind giữ CSS | APPROVED (SCSS người dùng chọn; tách entry duyệt cùng plan Bước 1) | Đã chạy đạt Bước 1 |

- [FE-007](.sdd/rfcs/ADR-FE-007-chuyen-sang-ngx-translate.md): ngx-translate thay Transloco — lựa chọn thư viện APPROVED 2026-10-17; chưa duyệt version/plan, chưa triển khai/kiểm chứng. FE-003 giữ lịch sử; `.rules/i18n.md` là chỉ dẫn đích migration.

Decision approval và verification là hai trục khác nhau. Chỉ navigator sửa ADR/trạng thái sau khi đối chiếu approval
và tự kiểm. Agent chỉ đề xuất trong plan. Đổi một quyết định đã được duyệt → ADR thay thế, giữ lịch sử.
Bản PROPOSED được chỉnh trong quá trình review, không giả lập lịch sử APPROVED.

## Hợp đồng API — trạng thái (2026-10-05)

Yêu cầu và phản hồi của BE ở [.sdd/requests/backend-contract.md](.sdd/requests/backend-contract.md):
- Đã thống nhất: phân trang `{ items, metadata: { pageNumber, pageSize, totalCount, totalPages, hasPreviousPage,
  hasNextPage } }` (CONSTITUTION 1.1 Điều 3), khớp schema hiện tại.
- Mốc BE: C-2 DONE 2026-09-30, C-3 DONE 2026-09-30 22:17, C-4 DONE 2026-10-01 17:51.
- Client hiện sinh từ `openapi.json` `51616F57…` (Bước 3, khớp mục mới nhất API-CHANGELOG). Code sinh có:
  - `ProblemDetails` đủ `errorCode`/`traceId`/`errors`/`validationErrors`;
  - hàm sinh dùng `application/json`;
  - tên hàm theo operationId `{Controller}_{Action}`;
  - số nguyên là `number`, body JSON phải gửi `number`.
- Xử lý lỗi HTTP, `application/problem+json`, `Retry-After` kiểm ở task HTTP/auth.
- Lỗi model binding theo BE ADR-016 §4: `field` camelCase có chỉ số mảng, bỏ tiền tố `$.`, `""` là lỗi cả form.
- BE chưa đặt cookie/đổi `AllowCredentials`; SPEC auth FE APPROVED: FE tự ghi refresh token vào cookie không HttpOnly từ JSON BE và gửi lại trong JSON body. Chi tiết cookie/CORS kiểm trong plan và browser runtime.
- C-5a/C-5b (BE báo 2026-10-04): schema không đổi, không chạy `api:sync`. `type` của lỗi 415 dùng RFC 9457 như mọi lỗi;
  FE rẽ nhánh theo `status`/`errorCode`. `phoneNumber` rỗng/toàn khoảng trắng lưu và trả `null`; số có khoảng trắng
  đầu/cuối vẫn invalid. Form tương lai trim trước gửi, rỗng gửi `null`, response `null` hiển thị ô trống.
  Startup validation cho rate limit/KnownProxies chỉ là vận hành; chi tiết ở `backend-contract.md`.

## Mốc sau scaffold (2026-10-05)

- Plan Bước 5 `.sdd/plans/2026-10-04-scaffold-step-5-public-routing.md` DONE sau navigator review r3.
  Ba page lazy: Home, Demo, NotFound; layout/menu/title từ registry; tất cả public, chưa auth/guard.
- Navigator chạy lại build/lint/format/test/api:check/licenses đạt: 15 spec / 75 test, initial 723.59 kB.
  Đây là số liệu nghiệm thu Bước 5, không thay thế kiểm chứng của task mới.
- Browser navigator CDP r2 được kế thừa ở r3 vì production không đổi; ghi đúng nguồn, không xem là MCP của agent.
  Header 375px dùng flex-wrap đã duyệt; link Landing/404 là native anchor, đúng một Tab stop.
- 2026-10-06: SPEC auth FE APPROVED sau khi người dùng chọn FE tự ghi cookie không HttpOnly và duyệt cách xử lý fallback/chờ/lỗi/điều hướng. Việc kế tiếp: lập plan auth DRAFT, trình chi tiết cookie/timeout/path/role để người dùng duyệt; snapshot trước approval. Chưa triển khai auth hay tạo mock auth.
- `npm audit` toolchain ở Bước 4: 14 vấn đề (12 high, 2 critical), chưa xử lý; chờ quyết định người dùng.
  Không tự chạy audit fix hoặc nâng Angular 22 trong task khác.

## Bài học đã khảo sát và review

- Probe `npx -y @primeng/mcp@21.1.10` lỗi Zod schema; ghim thêm SDK1.25.2 và zod3.25.76 handshake được.
  Chưa xác định chính xác version transitive gây lỗi; `.mcp.json` giữ workaround để thử ở project.
- Probe `ng new --directory .` đụng `.editorconfig` có sẵn bị merge conflict. Bộ quy tắc không đặt sẵn các file CLI
  sinh như `.editorconfig`, `.prettierrc`, `.gitignore` root; không dùng force để ghi đè collision.
- Tài liệu PrimeNG21 còn ví dụ animation/theme cũ. Dùng `theme: { preset, options }`, đối chiếu migration/package.
- resource.value ném khi error; hasValue trước khi đọc. API vẫn experimental, chưa được mặc nhiên duyệt.
- `2026-09-30` (Bước 1) — MCP `chrome-devtools` của mọi phiên dùng chung một profile Chrome: phiên nào mở trước giữ trình
  duyệt, phiên kia báo "The browser is already running". Không xoá/khoá profile hay sửa cấu hình MCP để lách.
- `2026-09-30` (Bước 1) — Tailwind v4 tự quét cả repo, kể cả tài liệu `.md`: bundle có `.bg-blue-500`, `.text-gray-600`
  chỉ vì chúng là ví dụ "cấm" trong rule. Bước 4 đã giới hạn nguồn quét: `@import 'tailwindcss' source('../src')`.
- `2026-10-03` (Bước 4) — Thiếu `reRenderOnLangChange: true` thì đổi ngôn ngữ chỉ đổi `<html lang>`, text giữ ngôn ngữ
  cũ cho tới khi reload. Test viết trên provider chép riêng trong spec vẫn xanh khi cấu hình thật sai: assert
  `TRANSLOCO_CONFIG` qua `appConfig.providers`, mutation phá chính `app.config.ts`.
- `2026-10-04` (Bước 4) — `translate()` đồng bộ trong `computed` chạy trước khi file dịch nạp xong → key thô
  (`demo.cities.hn`) và cảnh báo console; lỗi chỉ thấy ở lần tải đầu trước khi đổi ngôn ngữ. Dùng `translateObjectSignal`.
- `2026-10-03` (Bước 4) — Toast PrimeNG tự đóng sau 3 s; ảnh chụp qua MCP mất vài giây nên không còn toast. Agent từng mô
  tả ảnh có toast trong khi ảnh không có: navigator luôn mở ảnh/snapshot để đối chiếu.
- `2026-10-03` (Bước 4) — `class` trên `<p-button>` không tới `<button class="p-button">`; dùng `styleClass`.
- `2026-10-05` (Bước 5) — `routerLink` trên host `<p-button>` tạo thêm điểm dừng Tab. Link dùng native anchor +
  ButtonDirective; test href và `tabIndex === 0`. Selector liệt kê `a` vẫn đếm anchor `tabindex="-1"`, còn `.focus()`
  không chứng minh sequential Tab. Navigator mutation từng template để thử chính assertion đó.
- `2026-10-05` (Bước 5) — Đo/chụp sau khi Angular render và animation xong; root class đổi chưa có nghĩa controls đã
  đổi label/outlined. Bằng chứng browser do navigator chạy phải ghi đúng CDP/log, không nhận thành tool MCP của agent.

## Quy trình mỗi task

1. `/start-task` → đọc rule/ADR, lập plan DRAFT, nêu rõ package/version và quyết định cần duyệt. Dừng, chưa code.
2. Người dùng chuyển plan cho navigator → review và snapshot **trước approval**. Snapshot nằm ngoài FE, có hash plan.
3. Người dùng duyệt đúng phiên bản plan → agent IN PROGRESS, cập nhật tiến độ/evidence.
4. `/check-constraints` → báo PASS/FAIL/N/A/UNVERIFIED, dừng REVIEW. Không tick DoD/AC/DONE.
5. Navigator đọc diff + transcript thật, tự build/lint/test, mutation kiểm test mới, rồi mới nghiệm thu.

Một task một session; tiếp tục dở bằng session mới + `/resume-task <slug>`. Thay phạm vi plan cần review/snapshot mới.
Bước 0 là đọc môi trường/rule, không cài hay chạy script tải package; prompt riêng ở `.sdd/init-prompts.md`.
Hooks là hỗ trợ, **không thay thế DoD hoặc review**. Xem `.claude/hooks/README.md` để biết phạm vi và giới hạn thật.

## Ranh giới phê duyệt

- Scaffold: plan + quyết định cấu hình được duyệt, không cần feature SPEC.
- CORE (auth, phân quyền, token/refresh): SPEC FE APPROVED trước cả plan triển khai.
- Agent không tự sửa rule/SPEC/ADR. Phát hiện mâu thuẫn → ghi Issues, dừng phần bị ảnh hưởng, gửi navigator.
- Navigator giữ luật chung byte-identical và chuyển yêu cầu BE qua người dùng; không tự gửi/sửa backend.


## Căn cứ triển khai hiện hành — Q17, 2026-10-16

Người dùng duyệt phụ lục Q17 r10 gồm LOGIN_IN_PROGRESS/6a. ADR-FE-006 ghi quyết định reconcile đa tab và T9, ADR-FE-004 có bổ sung guard settlement; SPEC FE-AUTH-012..015 và rules http-auth/routing/testing đã cập nhật. Các dòng “chưa auth/chờ plan” trong bảng lịch sử phía trên giữ ngữ cảnh trước plan chính, không phủ định approval hiện hành. Không tự mở scope.

Baseline trước triển khai: snapshots/2026-10-16-auth-q17-approved tại workspace navigator, chỉ dùng khi COMPLETE. Prompt validation/2026-10-16-auth-q17-approved/agent-prompt.md tại workspace navigator. Agent chỉ sửa file §6, chạy kiểm/test/mutation đã duyệt và trả REVIEW; navigator không viết code tính năng. Runtime browser/BE sau review implementation dùng quyền đã cấp, không tự DONE.
