# [T-20261020-sync-openapi-error-catalog]: Đồng bộ OpenAPI error catalog mới từ backend theo API-CHANGELOG.md

**Status:** DONE
(agent triển khai dừng ở REVIEW; chỉ navigator tick DoD/AC và đặt DONE)
**Loại:** SHELL
**Spec:** không cần — SHELL (hợp đồng API theo `D:\HQSCare_Server\API-CHANGELOG.md` và `.rules/api-client.md`)
**Session:** 2026-10-20 05:53 +07:00 | Tiếp tục triển khai sau duyệt: 2026-10-20 06:04 +07:00

## Intent (WHAT + WHY, không phải HOW)

- **WHAT:** Đồng bộ hợp đồng OpenAPI từ backend (`D:\HQSCare_Server\src\Api\openapi.json`, SHA-256: `083C4CC971FAB88E70CAB2D4C38E17AF9F4806C76761D8370C71D0C4517F6EAE`) vào repo FE qua pipeline `api:sync` hiện có (`scripts/api-sync.mjs`). Cập nhật bản sao `openapi/openapi.json` và sidecar `openapi/openapi.json.sha256`. Xác nhận diff của schema, kiểm chứng diff của mã nguồn client sinh sẵn (`src/app/core/api`) bằng công cụ so sánh trực tiếp (không giả định), chạy `api:check` kiểm drift với nguồn BE thật, và thực thi toàn bộ các quality gate FE theo `AGENTS.md`.
- **WHY:** Backend đã công bố mục mới nhất trong `D:\HQSCare_Server\API-CHANGELOG.md` bổ sung Error Catalog (`x-error-catalog`), ánh xạ mã lỗi từng operation (`x-error-codes`, `x-applied-profiles`), và response HTTP 415 cho 7 endpoint nhận body. Do mã băm của nguồn BE đã tăng từ `51616F57...` lên `083C4CC9...`, lệnh `npm run api:check` trên FE hiện báo `DRIFT`. Việc đồng bộ sẽ đưa hợp đồng OpenAPI trong FE lên bản mới nhất, khôi phục trạng thái `GREEN` cho `api:check`, đồng thời xác nhận rằng bộ sinh client `ng-openapi-gen@1.1.0` giữ nguyên vẹn mã nguồn client hiện hành, đảm bảo an toàn và tương thích tuyệt đối cho các tầng HTTP/auth và feature phía trên.

## Definition of Done của task

- [x] Đối chiếu mã băm SHA-256 nguồn BE `D:\HQSCare_Server\src\Api\openapi.json` khớp chính xác mục mới nhất trong `D:\HQSCare_Server\API-CHANGELOG.md`: `083C4CC971FAB88E70CAB2D4C38E17AF9F4806C76761D8370C71D0C4517F6EAE`.
- [x] Chạy pipeline `npm run api:sync` thành công: cập nhật `openapi/openapi.json`, `openapi/openapi.json.sha256` (chuỗi hex chữ thường kết thúc bằng `\n`), và tái sinh/thay thư mục `src/app/core/api` qua pipeline có backup/rollback từng đích (không phải filesystem transaction nguyên tử).
- [x] Xác nhận diff schema `openapi/openapi.json`: ghi nhận đầy đủ các bổ sung metadata (`x-error-catalog`, `x-error-codes`, `x-applied-profiles`, mô tả markdown mã lỗi, response 415 cho 7 endpoints); các route, HTTP methods, và schema DTO dữ liệu 2xx giữ nguyên.
- [x] Xác nhận diff mã nguồn client sinh `src/app/core/api`: chạy kiểm tra so sánh diff trực tiếp trên toàn bộ 30 file `.ts` sinh ra, xác nhận diff = 0 (không có file thêm, bớt hoặc sửa đổi nội dung), do `ng-openapi-gen@1.1.0` bỏ qua các extension vendor `x-*` và 415 response đã sử dụng model `ProblemDetails` có sẵn.
- [x] Tuân thủ chặt chẽ hợp đồng lỗi: giữ nguyên `errorCode` và `validationErrors[].code` là open string (`string`); tra cứu mã lỗi validation tại `validationErrors[].code`, không coi thuộc tính `errors` (`Record<string, string[]>`) là mã lỗi; duy trì cơ chế fallback an toàn cho các mã lỗi chưa biết.
- [x] Không tự chế mã nguồn const / enum từ `x-error-catalog`, không sửa đổi mapper lỗi HTTP hoặc mở rộng tài nguyên i18n trong task sync này.
- [x] Không sửa đổi backend, không sửa tay code trong `src/app/core/api`, không sửa generator `ng-openapi-gen`, không thay đổi `package.json`, `package-lock.json` hay cấu hình `ng-openapi-gen.json`.
- [x] Không gộp vào task `input-focus` hoặc mở lại task `http-error-contract` đã `DONE`.
- [x] `npm run api:check` chạy đạt `GREEN (0 DRIFT)` (đối chiếu thành công cả 3 bước: BE source MATCH, Sidecar MATCH, Code output 0 drift).
- [x] DoD chung trong `AGENTS.md`: `npm run build` 0 error / 0 warning; `npm run lint` sạch (0 warning); `npm run format:check` pass; `npm test -- --watch=false` pass 100% (30 test files / 540 tests); `npm run check:licenses` pass.

## Execution Plan — chờ duyệt trước khi code

Rule đã đọc: `.rules/api-client.md`, `.rules/testing.md`, `.rules/http-auth.md`, `CLAUDE.md`, `AGENTS.md`, ADR-FE-002.
Component PrimeNG đã tra MCP: Không có (task tooling / contract sync, không thêm/sửa component UI).

| # | Bước | File tạo / sửa | Kiểm chứng |
| --- | --- | --- | --- |
| 1 | Xác minh SHA-256 nguồn BE và chạy pipeline `api:sync` | Sửa: `openapi/openapi.json`, `openapi/openapi.json.sha256`, `src/app/core/api/*` | Chạy qua runner evidence: SHA-256 nguồn BE khớp `083C4CC971FAB88E70CAB2D4C38E17AF9F4806C76761D8370C71D0C4517F6EAE`, exit code gốc 0, in đủ 13 models / 11 functions (30 file `.ts`) |
| 2 | Kiểm chứng diff schema và diff client sinh sẵn | Không sửa file code | Chạy script kiểm tra diff: phân tích diff schema `openapi.json` (bổ sung `x-error-catalog`, `x-error-codes`, `x-applied-profiles`, 415 response); xác nhận diff của `src/app/core/api` bằng 0 |
| 3 | Chạy kiểm tra tính nhất quán hợp đồng `api:check` | Không sửa file code | Chạy qua runner evidence: `npm run api:check` exit code 0, in `BE source check: MATCH`, `Sidecar hash: MATCH`, `CHECK COMPLETE: GREEN (0 DRIFT)` |
| 4 | Chạy toàn bộ quality gates FE | Không sửa file code | Chạy qua runner evidence: `build` (0 error/warning), `lint` (0 warning), `format:check` (pass), `test` (pass 100% 30 files / 540 tests), `check:licenses` (0 violation) |

### Chi tiết các tệp tin

- **Files tạo / sửa:**
  - `openapi/openapi.json` (sửa — do `api:sync` copy nguyên byte từ BE)
  - `openapi/openapi.json.sha256` (sửa — do `api:sync` cập nhật chuỗi hex SHA-256 mới)
  - `src/app/core/api/*` (tái sinh qua `api:sync` — nội dung giữ nguyên 100%, được xác nhận bằng diff)
  - `.sdd/plans/2026-10-20-sync-openapi-error-catalog.md` (tạo — file plan của task)
  - `.sdd/evidence/2026-10-20-sync-openapi-error-catalog/*` (tạo — các file log evidence theo quy chuẩn)
- **Files KHÔNG đụng tới:**
  - Backend `D:\HQSCare_Server\*` (tuyệt đối chỉ đọc).
  - Package & cấu hình: `package.json`, `package-lock.json`, `ng-openapi-gen.json`, `tsconfig*.json`, `angular.json`, `eslint.config.js`.
  - Scripts pipeline: `scripts/api-sync.mjs`, `scripts/api-check.mjs`, `scripts/check-licenses.mjs`.
  - Application code: `src/app/core/http/*`, `src/app/core/auth/*`, `src/app/features/*`, `src/app/shared/*`, `src/app/layout/*`, `public/i18n/*`.
  - Tuyệt đối không chỉnh sửa generated code bằng tay; không tạo thêm file model/DTO thủ công.
  - Không gộp vào task `input-focus` hoặc mở lại task `http-error-contract` đã hoàn tất.

### Test strategy

- Task này là task đồng bộ hợp đồng schema (không thay đổi code chức năng TypeScript hay component).
- Xác minh tính toàn vẹn qua 3 lớp kiểm chứng:
  1. **Diff schema & diff generated client:** Đo lường và xác nhận chính xác các thay đổi trong `openapi.json` và chứng minh `src/app/core/api` có 0 diff sau khi tái sinh.
  2. **`api:check` toàn diện:** Kiểm tra tính khớp 3 chiều giữa BE source, bản sao FE, sidecar SHA-256, và code sinh từ thư mục tạm.
  3. **Regression suite:** Chạy toàn bộ 30 test files (540 tests) bằng Vitest (`npm test -- --watch=false`) để đảm bảo không có bất kỳ ảnh hưởng ngoài ý muốn nào.

### Kiểm UI trên trình duyệt

- **N/A:** Task thuần túy về tooling và schema contract sync, không có thay đổi giao diện, route hay CSS.

### Rủi ro & Giả định

- **Rủi ro:** `ng-openapi-gen` có thể sinh thêm file hoặc làm biến đổi chữ ký hàm nếu schema có thay đổi không mong muốn.
  - *Biện pháp giảm thiểu:* Đã chạy probe thực tế trước trên schema mới, xác nhận generator sinh chính xác 30 files trùng khớp 100% byte-for-byte với `src/app/core/api` hiện tại.
- **Giả định:** Nguồn backend tại `D:\HQSCare_Server\src\Api\openapi.json` ổn định và giữ nguyên mã băm `083C4CC971FAB88E70CAB2D4C38E17AF9F4806C76761D8370C71D0C4517F6EAE` trong suốt thời gian thực thi task.

## Cổng review và duyệt (navigator + người dùng)

- Navigator review: **2026-10-20 — ĐỦ ĐIỀU KIỆN TRÌNH NGƯỜI DÙNG DUYỆT**, với điều kiện thực thi trong `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-20-sync-openapi-error-catalog-plan-r1\review.md`. Giữ DRAFT, chưa sync/chưa triển khai. Generated 30 file/0 diff là kỳ vọng từ probe; sau sync phải so byte với baseline, khác dự kiến thì dừng báo Navigator. Hash nguồn phải khớp changelog mới nhất và hash được duyệt. Pipeline thay từng đích có rollback, không phải filesystem transaction nguyên tử. Test count 540/30 là baseline, ghi số thực khi chạy; probe/stdout trước approval không thay evidence nghiệm thu.
- Snapshot navigator **trước approval**: `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\snapshots\2026-10-20-sync-openapi-error-catalog-preapproval` — **COMPLETE**, 1357 files / 30 test files; manifest SHA-256 `8F4BBB5C6DD80BC13C579657AB06865E1D053BFAF97374466307563D18937D4E`.
- SHA-256 file plan nằm trong snapshot: `80B830FB5E579497929BDB0C9C22EFCBCC7CDF95F0BA1C6E84BA49F280B8FC51`. Bản live chỉ bổ sung hai dòng metadata snapshot này sau capture; không sửa bản snapshot.
- Người dùng duyệt: **“Duyệt”** trong phiên Navigator FE; ghi nhận **2026-10-20 06:02 +07:00**. Status APPROVED, chưa triển khai/chưa nghiệm thu. Audit ngay trước ghi approval: 1357 file snapshot đúng hash; live chỉ khác metadata snapshot của plan; nguồn BE giữ hash được duyệt.
- Phạm vi quyết định được duyệt: dùng pipeline `api:sync` hiện có với nguồn BE SHA-256 `083C4CC971FAB88E70CAB2D4C38E17AF9F4806C76761D8370C71D0C4517F6EAE`; cập nhật nguyên byte `openapi/openapi.json`, sidecar và tái sinh `src/app/core/api/**`; cập nhật plan/evidence task. Tuân thủ điều kiện thực thi trong review r1. Không thêm codegen const, sửa mapper/i18n/scripts/package/config/BE; không mở lại task khác. Khác nguồn hoặc generated diff ngoài kỳ vọng thì dừng báo Navigator.

Agent chưa code khi thiếu snapshot/approval. Sau khi code bắt đầu, ghi thay đổi phạm vi vào Issues và quay lại review,
không tự xem approval cũ bao trùm phần bổ sung. Chỉ navigator ghi mốc snapshot; không chỉnh plan để giả khớp hash.

## Tiến độ

- [x] Bước 1 — Chạy `npm run api:sync` cập nhật schema, sidecar và generated client
- [x] Bước 2 — Kiểm tra và ghi nhận diff schema và diff generated client (xác nhận 0 diff cho `src/app/core/api`)
- [x] Bước 3 — Chạy `npm run api:check` xác nhận 0 drift với nguồn BE thật
- [x] Bước 4 — Chạy toàn bộ quality gates FE (`build`, `lint`, `format:check`, `test`, `check:licenses`)

## Issues Encountered

- Script diff `node_modules/.tmp-diff-check.mjs` lần đầu giả định trường `catalog.errorCodes`, trong khi schema BE thực tế đặt tên là `catalog.codes`. Lệnh ghi nhận tại evidence `02-schema-and-generated-diff.txt` với exit code 1. Đã sửa script sử dụng `catalog.codes` và `layer`, chạy lại và ghi nhận evidence thành công tại `02b-schema-and-generated-diff.txt` với exit code 0.

## Yêu cầu gửi backend (nếu có)

- [Không có — backend đã cung cấp đầy đủ OpenAPI spec kèm Error Catalog chuẩn hóa]

## Failed Attempts (không xoá — tránh thử lại cách đã hỏng)

- Lần 1 script diff kiểm tra schema đọc `catalog.errorCodes`: TypeError tại runtime, exit code 1 ghi tại `.sdd/evidence/2026-10-20-sync-openapi-error-catalog/02-schema-and-generated-diff.txt`. Khắc phục: đổi sang `catalog.codes` theo đúng cấu trúc `x-error-catalog` của BE, hoàn thành tại `02b-schema-and-generated-diff.txt`.

## Rollback Point

- Trạng thái trước khi chạy sync:
  - `openapi/openapi.json` (SHA-256: `51616F57AAA2425C301199B7C0939F53378A23F44C173E05A5A02427932DF24A`)
  - `openapi/openapi.json.sha256` (`51616f57aaa2425c301199b7c0939f53378a23f44c173e05a5a02427932df24a\n`)
  - `src/app/core/api` (30 file `.ts` tương ứng với bản C-4)
- Khi có sự cố, pipeline `api:sync` có sẵn cơ chế backup tự động khôi phục từng đích từ `node_modules/.tmp-api-sync/backup`.
- Repo chưa git: phục hồi theo snapshot của navigator trước approval (`C:\Users\hhhtt\Downloads\hqscare-fe-navigator\snapshots\2026-10-20-sync-openapi-error-catalog-preapproval`).

## Kết quả cuối

- **Đã thay đổi:**
  - `openapi/openapi.json`: Cập nhật nguyên byte từ nguồn BE `D:\HQSCare_Server\src\Api\openapi.json` (SHA-256: `083C4CC971FAB88E70CAB2D4C38E17AF9F4806C76761D8370C71D0C4517F6EAE`, dung lượng tăng từ 27,203 lên 130,172 bytes; bổ sung `x-error-catalog` với 51 mã lỗi/11 profiles, `x-error-codes`, `x-applied-profiles`, và 7 responses HTTP 415 trỏ về `ProblemDetails`).
  - `openapi/openapi.json.sha256`: Cập nhật chuỗi hash SHA-256 chữ thường kết thúc `\n`: `083c4cc971fab88e70cab2d4c38e17af9f4806c76761d8370c71d0c4517f6eae\n`.
  - `src/app/core/api`: Tái sinh qua `api:sync`, pipeline thay từng đích có backup/rollback (không phải transaction nguyên tử toàn bộ filesystem). So sánh đối chiếu byte-by-byte với snapshot preapproval xác nhận 30/30 file `.ts` trùng khớp 100% (0 diff).
- **Lệnh kiểm chứng đã thực sự chạy + exit code gốc + đường dẫn evidence:**
  1. `npm run build` (baseline check): exit code 0
     - File: `.sdd\evidence\2026-10-20-sync-openapi-error-catalog\00-baseline-build.txt`
     - Trích đoạn:
       ```text
       Initial total  | 829.81 kB |               188.65 kB
       Application bundle generation complete. [3.431 seconds] - 2026-10-19T23:05:11.987Z
       EXIT_CODE=0
       ```
  2. `npm run api:sync`: exit code 0
     - File: `.sdd\evidence\2026-10-20-sync-openapi-error-catalog\01-api-sync.txt`
     - Trích đoạn:
       ```text
       [api:sync] Source SHA-256: 083C4CC971FAB88E70CAB2D4C38E17AF9F4806C76761D8370C71D0C4517F6EAE
       [api:sync] ng-openapi-gen local version: 1.1.0
       [api:sync] Generated: 13 models, 11 functions (30 total .ts files)
       [api:sync] SHA-256: 083C4CC971FAB88E70CAB2D4C38E17AF9F4806C76761D8370C71D0C4517F6EAE
       EXIT_CODE=0
       ```
  3. Kiểm tra diff schema và generated client: exit code 0
     - File: `.sdd\evidence\2026-10-20-sync-openapi-error-catalog\02b-schema-and-generated-diff.txt`
     - Trích đoạn:
       ```text
       Client Verification Summary:
       - Total Files Compared: 30
       - Exact Byte Matches: 30
       - Byte Mismatches: 0
       - Missing Files: 0
       - Extra Files: 0
       >> VERDICT: GENERATED CLIENT DIFF IS EXACTLY 0 (100% BYTE-IDENTICAL TO BASELINE)

       [2.1] x-error-catalog Inspection:
       - x-error-catalog present: true (version: 1.0)
       - Total Error Codes declared: 51
       - Total Profiles declared: 11
         * Domain errors: 12
         * Application errors: 29
         * Api errors: 10
       [2.3] HTTP 415 Unsupported Media Type Additions:
         [OK] Auth_Register has 415 -> schema: #/components/schemas/ProblemDetails
         [OK] Auth_Login has 415 -> schema: #/components/schemas/ProblemDetails
         [OK] Auth_RefreshToken has 415 -> schema: #/components/schemas/ProblemDetails
         [OK] Auth_Logout has 415 -> schema: #/components/schemas/ProblemDetails
         [OK] Account_UpdateProfile has 415 -> schema: #/components/schemas/ProblemDetails
         [OK] Account_ChangePassword has 415 -> schema: #/components/schemas/ProblemDetails
         [OK] Users_UpdateStatus has 415 -> schema: #/components/schemas/ProblemDetails
       [2.5] Schema Data Type Verification (Open String):
       - ProblemDetails.errorCode type: "string" (Expected: "string")
       - ValidationErrorItem.code type: "string" (Expected: "string")
       - ProblemDetails.errors type: "object" (Expected: "object" dictionary)
       >> VERDICT: OPENAPI SCHEMA DIFF CONFIRMED AS ADDITIVE & COMPLIANT WITH CONTRACT RULES.
       EXIT_CODE=0
       ```
  4. `npm run api:check`: exit code 0
     - File: `.sdd\evidence\2026-10-20-sync-openapi-error-catalog\03-api-check.txt`
     - Trích đoạn:
       ```text
       [api:check] Checking OpenAPI source: D:\HQSCare_Server\src\Api\openapi.json
       [api:check] BE source check: MATCH (083C4CC971FAB88E70CAB2D4C38E17AF9F4806C76761D8370C71D0C4517F6EAE)
       [api:check] Sidecar hash: MATCH (083C4CC971FAB88E70CAB2D4C38E17AF9F4806C76761D8370C71D0C4517F6EAE)
       [api:check] CHECK COMPLETE: GREEN (0 DRIFT)
       EXIT_CODE=0
       ```
  5. `npm run build`: exit code 0
     - File: `.sdd\evidence\2026-10-20-sync-openapi-error-catalog\04-build.txt`
     - Trích đoạn:
       ```text
       Initial total  | 829.81 kB |               188.65 kB
       Application bundle generation complete. [3.488 seconds] - 2026-10-19T23:11:15.975Z
       EXIT_CODE=0
       ```
  6. `npm run lint`: exit code 0
     - File: `.sdd\evidence\2026-10-20-sync-openapi-error-catalog\05-lint.txt`
     - Trích đoạn:
       ```text
       All files pass linting.
       EXIT_CODE=0
       ```
  7. `npm run format:check`: exit code 0
     - File: `.sdd\evidence\2026-10-20-sync-openapi-error-catalog\06-format-check.txt`
     - Trích đoạn:
       ```text
       Checking formatting...
       All matched files use Prettier code style!
       EXIT_CODE=0
       ```
  8. `npm test -- --watch=false`: exit code 0
     - File: `.sdd\evidence\2026-10-20-sync-openapi-error-catalog\07-test.txt`
     - Trích đoạn:
       ```text
       Test Files  30 passed (30)
            Tests  540 passed (540)
         Start at  06:12:00
         Duration  13.36s (transform 5.43s, setup 10.43s, import 33.46s, tests 34.56s, environment 75.68s)
       EXIT_CODE=0
       ```
  9. `npm run check:licenses`: exit code 0
     - File: `.sdd\evidence\2026-10-20-sync-openapi-error-catalog\08-check-licenses.txt`
     - Trích đoạn:
       ```text
       Scanned packages: 723
       PASS: Zero baseline violations detected across dependency tree.
       EXIT_CODE=0
       ```
- **`openapi/openapi.json` SHA-256 đã dùng:** `083C4CC971FAB88E70CAB2D4C38E17AF9F4806C76761D8370C71D0C4517F6EAE`.
- **Chưa kiểm chứng được:** Không có.
- **Lesson learned:** Khi viết script kiểm tra cấu trúc extension vendor OpenAPI (`x-*`), cần đối chiếu key cụ thể từ JSON gốc (`codes` thay vì `errorCodes`) để tránh lỗi TypeError runtime.

## Đề xuất trạng thái ADR (agent ghi, người duyệt quyết)

| ADR | Trạng thái hiện tại | Đề xuất | Bằng chứng (tên test / lệnh) |
| --- | --- | --- | --- |
| ADR-FE-002 | APPROVED (Bước 3 DONE) | Giữ nguyên APPROVED (tiếp tục sử dụng pipeline `api:sync` và `api:check` theo đúng ADR) | `npm run api:sync`, `npm run api:check` |

## Duyệt (chỉ người duyệt ghi)

- Người duyệt: Navigator FE · Ngày: **2026-10-20 06:26 +07:00**.
- Đã tự chạy lại: build (829.81 kB, không warning/error), full test (540 tests / 30 files), api:check (BE source MATCH / sidecar MATCH / 0 DRIFT), lint, format:check, check:licenses (723 packages): tất cả exit 0. So byte 30/30 generated giữ nguyên; audit hai snapshot/manifest, schema additive, source hash/changelog và transcript thật PASS.
- Kết luận: **ĐÃ NGHIỆM THU — DONE**, không còn việc trả agent cho task sync. Biên bản và failed attempts giữ tại `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-20-sync-openapi-error-catalog-result-r1\acceptance.md`. Result snapshot COMPLETE1367files/30testfiles, manifest `E7B5C47ABCA672448F13D54F0948BDD02417FDFA90BF2813EB0EBBCF51864703`. Browser/mutation mới N/A vì không có UI/code/test chức năng mới. Task focus đang triển khai riêng; các thay đổi preset/spec/styles.scss của task đó không được nghiệm thu ở đây. Failed agent diff, interrupted sync và hai lỗi command/audit Navigator đã được ghi trong biên bản; mọi failed log được giữ nguyên.
