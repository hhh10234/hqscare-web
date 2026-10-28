# ADR-FE-002 — Sinh client bằng ng-openapi-gen

- Ngày: 2026-09-29
- Quyết định: **generator + global đã được yêu cầu; người dùng chốt 2026-10-01: local exact 1.1.0, client Promise,
  `shared` không import `@api/*`, production gọi API cùng origin; pipeline `api:sync`/`api:check` duyệt cùng plan Bước 3**
- Nguồn user: https://www.npmjs.com/package/ng-openapi-gen ; yêu cầu ban đầu có “global”
- Kiểm chứng repo: **ĐÃ TÍCH HỢP — Bước 3 DONE 2026-10-02**; navigator tự chạy lại, có harness + mutation
  (baseline `2026-10-02-step3-done`)
- Phạm vi: Bước 3; không gọi auth/users thật

## Đã chọn

Dùng ng-openapi-gen, không openapi-typescript. OpenAPI backend là nguồn duy nhất; model và client sinh, không DTO tay.
Cài global phải được thực hiện trong task, hoặc báo blocker cụ thể; không âm thầm đổi thành chỉ devDependency.

## Người dùng chốt 2026-10-01

- Global ng-openapi-gen 1.1.0 (kiểm version/PATH hiện có trước khi cài) **và** local devDependency exact 1.1.0 để npm
  scripts chạy cùng version trên mọi máy/CI.
- Giữ default function-based client + `Api.invoke` Promise (đi qua HttpClient nên interceptor vẫn chạy; không huỷ được
  request đang chạy). Không per-tag services hoặc enum number.
- `shared` không import `@api/*`; ESLint chặn từ Bước 3.
- Production `apiBaseUrl: ''` (cùng origin); dev `https://localhost:54021` qua `environment.development.ts`.

## Duyệt cùng plan Bước 3 (2026-10-01 13:29), đã nghiệm thu 2026-10-02

- Copy schema nguyên byte vào openapi/, sidecar SHA-256, sinh output core/api qua vùng tạm; không chạm BE.
- Đưa generated output vào cây repo (khi có git sau này mới commit); ESLint/Prettier ignore đúng thư mục generated.
- api:check regenerate temp + so file/hash/source drift; read-only với output đang review.
- Bổ sung qua review:
  - Hai script `JSON.parse` nguồn/bản sao trước khi gọi generator, vì ng-openapi-gen 1.1.0 thử đọc YAML khi JSON hỏng
    và có thể sinh client 0 model mà vẫn exit 0.
  - Thay 3 đích thất bại thì khôi phục từng đích độc lập.
  - Nếu khôi phục không đủ: giữ `node_modules/.tmp-api-sync/backup`, exit 1, và từ chối lần chạy sau tới khi xử lý xong.

## Vì sao cả global và local

Global đáp ứng thao tác CLI của user nhưng máy khác/global update có thể đổi output. Local lock cho script lặp lại.
Hai bản phải được trình rõ, không lấy yêu cầu global làm phép thêm mọi tooling. Snapshot repo không rollback global.

## Kết quả tích hợp Bước 3 (2026-10-02)

- Sinh từ `openapi.json` BE C-4 SHA-256 `51616F57AAA2425C301199B7C0939F53378A23F44C173E05A5A02427932DF24A`, khớp mục
  mới nhất API-CHANGELOG: 13 model, 11 function (30 file `.ts`).
- Tên hàm theo operationId (vd. `usersGetUsers`). `ProblemDetails` có `errorCode`, `traceId`, `errors`,
  `validationErrors`. Hàm sinh chỉ dùng `application/json`; số nguyên là `number`.
- Build compile đạt. Chưa có HTTP integration thật: chưa gọi endpoint, chưa kiểm `application/problem+json` của
  response lỗi hay `Retry-After`. Task HTTP/auth sẽ kiểm.

## Probe trước Bước 3 (lịch sử, không phải kiểm chứng app)

Generator1.1.0 đã đọc schema BE3.1.1 ở thư mục thử. Schema có9 paths/11 operations lúc khảo sát, không operationId.
Tên sinh theo path/method. ProblemDetails thiếu errorCode/traceId/errors/validationErrors; request có wildcard
Content-Type, response chọn text/json.

## Blocker/kiểm chứng

- Xem `.rules/api-client.md`, `.sdd/requests/backend-contract.md`. Phân trang đã thống nhất ở CONSTITUTION 1.1.
- Mốc hợp đồng:
  - BE Task C-3 (schema lỗi, media type, operationId `{Controller}_{Action}`, số nguyên Strict) DONE 2026-09-30 22:17
    (`74CF22C0…`).
  - C-4 DONE 2026-10-01 17:51 (`51616F57…`). Bước 3 sinh từ bản C-4.
- Mỗi lần sync sau theo `.rules/api-client.md`: hash nguồn phải trùng mục mới nhất API-CHANGELOG, ghi hash đầy đủ.
- Nghiệm thu dựa trên evidence mới + navigator chạy lại, không nâng trạng thái từ probe cũ.
