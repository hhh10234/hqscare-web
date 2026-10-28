# [T-20261020-generate-typescript-error-codes-from-openapi-catalog]: Sinh const mã lỗi TypeScript từ x-error-catalog.codes trong OpenAPI

**Status:** DONE
(agent triển khai dừng ở REVIEW; chỉ navigator tick DoD/AC và đặt DONE)
**Loại:** SHELL
**Spec:** không cần — SHELL (theo `.rules/http-auth.md` mục "Dùng mã lỗi generated trong TypeScript" và `.rules/api-client.md`)
**Session:** 2026-10-20 06:30 +07:00 | Sửa plan theo review r1: 2026-10-20 06:39 +07:00 | Tiếp tục triển khai sau duyệt: 2026-10-20 06:50 +07:00 | Hoàn thành triển khai và kiểm chứng: 2026-10-20 07:28 +07:00 | Sửa gộp R1–R3 theo Navigator review r1: 2026-10-20 08:14 +07:00 | Sửa phần R1 còn thiếu theo Navigator review r2: 2026-10-20 11:07 +07:00 | Sửa hai phần R1 còn lại theo Navigator review r3: 2026-10-20 12:13 +07:00

## Intent (WHAT + WHY, không phải HOW)

- **WHAT:** Xây dựng bộ sinh tự động (generator) độc lập gồm module pure renderer/validator và CLI runner để đọc siêu dữ liệu danh mục lỗi chuẩn hóa `x-error-catalog.codes` từ file hợp đồng `openapi/openapi.json` hiện có (51 mã lỗi, SHA-256 nguồn BE `083C4CC971FAB88E70CAB2D4C38E17AF9F4806C76761D8370C71D0C4517F6EAE`), sinh ra các đối tượng hằng số TypeScript `as const` kèm kiểu dữ liệu, đặt tại `src/app/core/http/api-error-codes.ts` bên ngoài thư mục client của `ng-openapi-gen`. Tích hợp logic staged generation và ma trận backup/rollback 4 đích độc lập vào `api:sync.mjs`, tích hợp kiểm tra drift và tính bất biến read-only vào `api:check.mjs`. Tách biệt rõ ràng runner kiểm thử: Angular Vitest spec kiểm tra contract/type compatibility và Node native test runner (`node --test`) kiểm tra logic generator/pipeline trong thư mục tạm cô lập. Thực hiện mutation testing thực chất trên implementation code để chứng minh khả năng bắt lỗi, không đổi DTO string mở, không sửa mapper lỗi/i18n, không sửa backend, không thêm dependency package và không migrate consumer trong task này.
- **WHY:** Mặc dù backend đã công bố và FE đã đồng bộ `x-error-catalog` ở task baseline `2026-10-20-sync-openapi-error-catalog`, bộ sinh client `ng-openapi-gen@1.1.0` bỏ qua vendor extensions `x-*` và chỉ sinh DTO `string` mở cho `errorCode` và `validationErrors[].code`. Theo quy định tại `.rules/http-auth.md` (chốt ngày 2026-10-20), code TypeScript viết tay không được duy trì danh sách mã lỗi viết tay song song và không được chép string literal rải rác khi phân nhánh xử lý lỗi backend đã biết. Generator này cung cấp nguồn const duy nhất, hỗ trợ IDE autocomplete, kiểm tra kiểu chặt chẽ tại thời điểm compile, đồng thời phân biệt rành mạch giữa root `errorCode` và `validationErrors[].code`, bảo vệ toàn diện tính toàn vẹn của ứng dụng.

## Definition of Done của task

- [x] Tạo generator độc lập `scripts/generate-error-codes.mjs` xuất khẩu (export) các hàm pure renderer/validator (`parseAndValidateCatalog`, `codeToIdentifier`, `renderTypeScriptSource`) có thể import để unit test mà không chạy CLI ghi file; CLI chỉ thực thi khi file được chạy trực tiếp qua `process.argv[1]`.
- [x] Xác thực nghiêm ngặt siêu dữ liệu `x-error-catalog`:
  - Lập tức dừng với thông báo lỗi rõ ràng và exit code 1 nếu: `x-error-catalog` thiếu hoặc không phải object, `codes` thiếu, không phải object (loại null/array), hoặc là object rỗng, mã lỗi rỗng/không phải chuỗi, hoặc `defaultLocation` không thuộc 3 giá trị hỗ trợ (`errorCode`, `validationErrorItem`, `both`).
  - Không hardcode các số đếm 51, 20, 34 vào logic generator để không chặn backend bổ sung mã mới hợp lệ (51/20/34 là baseline kiểm chứng của schema hiện hành).
- [x] Cơ chế xử lý định danh (identifier) và chống va chạm (collision detection):
  - Chuyển đổi mã lỗi thành identifier hợp lệ bằng cách thay dấu `.` bằng `_` (ví dụ `Auth.InvalidRefreshToken` -> `Auth_InvalidRefreshToken`). Kiểm tra identifier khớp chuẩn JavaScript (`^[a-zA-Z_$][a-zA-Z0-9_$]*$`).
  - Duy trì `Map<string, string>` theo dõi `identifier -> originalCode`. Nếu phát hiện 2 mã nguồn khác nhau tạo ra cùng identifier, generator lập tức ném lỗi va chạm `CatalogValidationError` kèm tên 2 mã và dừng thực thi (exit 1), không tự ý thêm hậu tố ngẫu nhiên làm mất tính dự đoán.
- [x] Đảm bảo tính deterministic tuyệt đối và an toàn định dạng (formatting & escaping):
  - Sắp xếp danh sách mã theo thứ tự Unicode code-point (`a < b ? -1 : a > b ? 1 : 0`), không phụ thuộc locale hệ thống hay hệ điều hành.
  - Chuẩn hóa line endings cố định LF (`\n`), mã hóa UTF-8 không BOM.
  - Header chuẩn, tuyệt đối không chứa timestamp động để tránh tạo drift giả.
  - Escape ký tự chuỗi an toàn cho TypeScript wire literals.
  - Escape ký tự đặc biệt trong JSDoc comment (đặc biệt chuỗi `*/` được thay thế bằng `*&#47;` hoặc `* /`, chuẩn hóa newline xuống dòng) để không phá vỡ cú pháp block comment.
  - Mã sinh ra tự động tuân thủ 100% quy tắc Prettier (2 spaces, single quotes, semicolons, trailing commas) và ESLint hiện hành, pass `npm run lint` và `npm run format:check` mà không cần chạy formatter sửa chữa sau khi sinh.
- [x] Cấu trúc export của `src/app/core/http/api-error-codes.ts` phân biệt rành mạch ngữ nghĩa:
  - `API_ERROR_CODES`: object tổng hợp chứa toàn bộ 51 mã lỗi có trong `x-error-catalog.codes` dưới dạng `as const`.
  - `ROOT_ERROR_CODES`: object chứa 20 mã lỗi có hint xuất hiện tại root `ProblemDetails.errorCode` (`defaultLocation === 'errorCode' || 'both'`).
  - `VALIDATION_ERROR_CODES`: object chứa 34 mã lỗi có hint xuất hiện trong `validationErrors[].code` (`defaultLocation === 'validationErrorItem' || 'both'`).
  - Các type union tương ứng: `ApiErrorCode`, `RootErrorCode`, `ValidationErrorCode`.
  - Comment chú thích rõ: `ROOT_ERROR_CODES` và `VALIDATION_ERROR_CODES` là **default-location hints của catalog**, không phải runtime allowlist đóng kín. Vị trí mã thực tế phụ thuộc vào response mapping/hợp đồng của từng endpoint; code nghiệp vụ luôn duy trì cơ chế fallback an toàn cho mã chưa biết (unknown error code).
  - Thuộc tính `errors` của ProblemDetails (`Record<string, string[]>`) chỉ chứa messages theo trường, không phải mã lỗi và không được so sánh với các hằng số này.
- [x] Tích hợp staged generation và ma trận rollback 4 đích vào `scripts/api-sync.mjs`:
  - Đọc nguồn OpenAPI **một lần** vào `sourceBuffer`. Cả client `ng-openapi-gen` và const `api-error-codes.ts` đều được sinh/validate trong thư mục tạm `node_modules/.tmp-api-sync/` từ **cùng `sourceBuffer` và hash** trước khi chạm vào bất kỳ đích chính nào.
  - Mở rộng cơ chế backup & rollback độc lập cho 4 đích:
    1. `coreApi`: `src/app/core/api` (thư mục)
    2. `schema`: `openapi/openapi.json` (file)
    3. `sidecar`: `openapi/openapi.json.sha256` (file)
    4. `errorCodes`: `src/app/core/http/api-error-codes.ts` (file)
  - Xử lý chính xác trường hợp đích thứ tư chưa tồn tại ở lần chạy đầu tiên: khi rollback sau lỗi thay thế, file đích thứ tư phải được xóa bỏ (`rmSync(targetErrorCodes, { force: true })`) để trở lại trạng thái absent nguyên vẹn.
  - Rollback độc lập từng đích: nếu một đích lỗi, các đích khác vẫn được khôi phục về trạng thái ban đầu byte-identical; nếu có đích không khôi phục được thì giữ nguyên thư mục rescue backup `tmpBackup`, in cảnh báo giải cứu và chặn lần sync tiếp theo.
- [x] Tích hợp kiểm tra drift và tính bất biến read-only vào `scripts/api-check.mjs`:
  - Sinh tạm `api-error-codes.ts` từ bản sao `openapi/openapi.json` và so sánh byte-by-byte với `src/app/core/http/api-error-codes.ts`. Báo `DRIFT` và trả exit code 1 nếu file bị thiếu hoặc có sai lệch nội dung.
  - Đo hash toàn bộ 4 đích trước và sau khi chạy `api:check` để chứng minh 100% tính read-only, không tự gọi `api:sync` để tự sửa.
- [x] Tách biệt runner kiểm thử và xây dựng test suites đầy đủ:
  - **Angular Spec (`src/app/core/http/api-error-codes.spec.ts`):** Chạy qua `@angular/build:unit-test` (`npm test -- --watch=false`). Đọc catalog qua `require('node:fs')` (pattern chuẩn từ `i18n-parity.spec.ts`) để đối chiếu toàn bộ 51 keys và 51 values thật 1:1, kiểm tra tính phân biệt nhóm (disjoint/intersection của 3 mã `both`), kiểm tra wire values và kiểm tra tính tương thích của open string DTO (`string | undefined`) với hằng số mã lỗi.
  - **Node Pipeline Spec (`scripts/generate-error-codes.spec.mjs`):** Chạy bằng Node test runner có sẵn (`node --test scripts/generate-error-codes.spec.mjs`). Kiểm tra các pure functions, kiểm tra validation (catalog thiếu/sai, mã rỗng, location sai), kiểm tra collision detection, kiểm tra deterministic rendering, kiểm tra escaping, và kiểm tra ma trận rollback 4 đích trong harness thư mục tạm cô lập (không dùng junction/symlink).
- [x] Thực hiện mutation testing thực chất trên implementation code có bằng chứng:
  - **Mutation 1 (Collision Guard):** Bỏ qua kiểm tra `collisionMap.has(identifier)` trong `scripts/generate-error-codes.mjs` -> chạy `npm run test:scripts` -> test collision detection phải báo **RED** -> khôi phục hash -> **GREEN**.
  - **Mutation 2 (Deterministic Sort):** Bỏ qua `.sort(...)` khi duyệt keys trong `scripts/generate-error-codes.mjs` -> chạy `npm run test:scripts` -> test deterministic order phải báo **RED** -> khôi phục hash -> **GREEN**.
  - **Mutation 3 (Wire Value):** Sửa một hằng số trong `src/app/core/http/api-error-codes.ts` -> chạy `npm test -- --watch=false` -> test parity trong `api-error-codes.spec.ts` phải báo **RED** -> khôi phục hash -> **GREEN**.
  - **Mutation 4 (Drift Check):** Sửa nội dung `src/app/core/http/api-error-codes.ts` -> chạy `node scripts/api-check.mjs` -> phải báo **DRIFT** (exit 1) -> khôi phục hash -> **GREEN**.
  - **Mutation 5 (Rollback 4 đích):** Giả lập lỗi ghi ở đích 4 trong quá trình replacement của `scripts/api-sync.mjs` -> chạy test rollback trong `scripts/generate-error-codes.spec.mjs` -> xác nhận 4 đích được rollback byte-identical (đích 4 trở về absent nếu trước đó chưa có) -> khôi phục -> **GREEN**.
- [x] Cập nhật `package.json` với 2 scripts rõ ràng:
  - `"api:generate-error-codes": "node scripts/generate-error-codes.mjs"`
  - `"test:scripts": "node --test scripts/generate-error-codes.spec.mjs"`
- [x] Không đổi kiểu DTO trong `src/app/core/api/**`, không sửa mapper/interceptor/i18n/backend, không thêm package npm ngoài, không migrate consumer trong task này.
- [x] DoD chung trong `AGENTS.md`: `npm run build` 0 error / 0 warning; `npm run lint` sạch (0 warning); `npm run format:check` pass; `npm test -- --watch=false` pass 100%; `npm run test:scripts` pass 100%; `npm run api:check` GREEN (0 DRIFT); `npm run check:licenses` pass.

## Execution Plan — chờ duyệt trước khi code

Rule đã đọc: `.rules/api-client.md`, `.rules/http-auth.md`, `.rules/testing.md`, `.rules/angular.md`, `CLAUDE.md`, `AGENTS.md`, ADR-FE-002.
Component PrimeNG đã tra MCP: Không có (task tooling generator & contract typing, không thao tác UI/PrimeNG).

| # | Bước | File tạo / sửa | Kiểm chứng |
| --- | --- | --- | --- |
| 1 | Xây dựng script generator `scripts/generate-error-codes.mjs` (export pure renderer/validator + CLI runner) | Tạo: `scripts/generate-error-codes.mjs` | Test import module không ghi file; chạy CLI độc lập qua `node scripts/generate-error-codes.mjs` sinh file hợp lệ |
| 2 | Sinh file hằng số TypeScript `src/app/core/http/api-error-codes.ts` từ catalog hiện có | Tạo: `src/app/core/http/api-error-codes.ts` | File sinh ra có đủ 51 mã, 20 root hints, 34 validation hints, JSDoc comment đã escape `*/`, format chuẩn Prettier/ESLint |
| 3 | Mở rộng `scripts/api-sync.mjs` hỗ trợ staged generation cùng buffer và ma trận rollback 4 đích | Sửa: `scripts/api-sync.mjs` | Chạy pipeline sync trong vùng tạm: sinh cả client và const trước khi thay; kiểm tra rollback 4 đích khôi phục byte-identical kể cả khi đích 4 ban đầu absent |
| 4 | Mở rộng `scripts/api-check.mjs` kiểm tra drift của `api-error-codes.ts` và tính bất biến read-only | Sửa: `scripts/api-check.mjs` | Chạy `npm run api:check` xác nhận kiểm tra drift 4 đích đạt GREEN (0 DRIFT); đo hash 4 đích trước và sau kiểm tra không đổi |
| 5 | Cập nhật `package.json` thêm 2 scripts tiện ích | Sửa: `package.json` | Chạy `npm run api:generate-error-codes` và `npm run test:scripts` thành công |
| 6 | Xây dựng bộ test Angular spec `src/app/core/http/api-error-codes.spec.ts` | Tạo: `src/app/core/http/api-error-codes.spec.ts` | `npm test -- --watch=false` pass 100%, đối chiếu 51/51 keys/values với catalog qua `require('node:fs')`, assert wire values, assert DTO string compatibility |
| 7 | Xây dựng bộ test Node pipeline spec `scripts/generate-error-codes.spec.mjs` | Tạo: `scripts/generate-error-codes.spec.mjs` | `node --test scripts/generate-error-codes.spec.mjs` pass 100%, kiểm tra pure validation, collision detection, deterministic sort, failure injection & rollback harness |
| 8 | Thực hiện 5 ca mutation testing có bằng chứng RED -> restore -> GREEN | Tạm sửa file implementation & file sinh | Ghi nhận 5 log RED tương ứng: mutation collision guard, mutation deterministic sort, mutation wire value, mutation drift check, mutation rollback matrix; khôi phục hash và ghi nhận GREEN |
| 9 | Chạy toàn bộ quality gates FE và lập báo cáo kết quả | Bằng chứng evidence logs | `build` (0 error/warning), `lint` (0 warning), `format:check` (pass), `test` (pass 100%), `test:scripts` (pass 100%), `api:check` (GREEN 0 drift), `check:licenses` (pass) |

---

### Chi tiết Kỹ thuật và Thiết kế Thực thi (Xử lý gộp R1 – R3)

#### Điều kiện thực thi Navigator chốt ở r2

- Mục này và các sửa chốt r2 trong plan ưu tiên hơn ví dụ cũ mâu thuẫn. Không mở rộng ngoài các file đã liệt kê; giữ DRAFT tới approval.
- Hàm parse/validate chỉ nhận record không null/array, codes không rỗng; metadata từng entry phải là record, các field đem render JSDoc phải đúng kiểu hoặc reject rõ. Chuẩn hóa function naming nội bộ khi triển khai; mọi entrypoint đều validate trước ghi. CLI resolve input/output từ repo root dựa import.meta.url, chuẩn hóa path khi kiểm direct invocation trên Windows.
- Giữ kiểu DTO thật: type compatibility test tham chiếu `ProblemDetails` từ generated model, không chỉ mô phỏng bằng string tự khai; không thu hẹp DTO. Test tập đầy đủ keys/values độc lập từ catalog và subgroup hints.
- CLI generate chỉ ghi sau render/validation thành công, không tự sync nguồn/sidecar/client; script tiện ích không thay api:check.
- JSDoc giữ description/status/location/conditions theo catalog, xử lý multiline và dấu đóng comment. Counts là baseline không hardcode vào generator; so sánh `<`/`>` là thứ tự JS ổn định (UTF-16), đủ với identifier ASCII được chấp nhận, không gọi localeCompare.
- Fixture compile/parse output escaping bằng TypeScript local hiện có hoặc kiểm tương đương thật; không chỉ assert có `* /` rồi kết luận file hợp lệ. Giữ lint/format cho output, không thêm ignore config trong phạm vi này.
- Backup phải đủ và xác minh trước replacement; restore lỗi giữ cứu hộ trên đĩa cho đủ đích cần khôi phục, kể cả file; không chỉ giữ buffer RAM sau khi process kết thúc. Chặn rescue chưa xử lý như pipeline hiện hành; cleanup không xóa rescue hoặc failed evidence.
- Hash read-only trước/sau là assertion của harness/evidence (có thể thêm diagnostic trong check nếu phù hợp), bao gồm missing file; không để hash baseline yêu cầu file tồn tại làm mất nhánh DRIFT missing. Regression strict JSON, custom/missing BE source và nonzero ng-openapi-gen phải được giữ.
- Mutation rollback thực hiện đúng mục Node harness bên dưới, không coi failure injection đơn thuần là RED. Theo dõi bằng tên đích `errorCodes`, không nhầm “đích thứ tư” với thứ tự replacement (errorCodes ghi ở bước 2).

#### 1. Kiến trúc Generator `scripts/generate-error-codes.mjs` (R1 + R3)
- **Module Exports (Pure Functions):**
  - `parseAndValidateCatalog(schemaObject | schemaBuffer)`:
    - Kiểm tra `schemaObject['x-error-catalog']`: nếu thiếu hoặc không phải object -> throw `CatalogValidationError`.
    - Kiểm tra `schemaObject['x-error-catalog'].codes`: nếu thiếu hoặc không phải object -> throw `CatalogValidationError`.
    - Duyệt qua từng entry:
      - `code`: phải là string không rỗng.
      - `defaultLocation`: phải thuộc `['errorCode', 'validationErrorItem', 'both']`. Nếu ngoài tập này -> throw `CatalogValidationError` rõ ràng.
      - Chuyển `code` thành `identifier` qua `codeToIdentifier`. Kiểm tra khớp `^[a-zA-Z_$][a-zA-Z0-9_$]*$`.
      - Kiểm tra collision: lưu `identifier -> originalCode` trong Map. Nếu trùng lặp -> throw `CatalogValidationError: Identifier collision detected: "${identifier}" generated from both "${prevCode}" and "${code}"`.
    - Trả về danh sách entries đã chuẩn hóa và phân loại.
  - `codeToIdentifier(code)`: Thay thế toàn bộ dấu `.` bằng dấu `_`.
  - `renderTypeScriptSource(validatedEntries)`:
    - Sắp xếp danh sách entries theo Unicode code-point của `code`: `(a, b) => (a.code < b.code ? -1 : a.code > b.code ? 1 : 0)`.
    - Escape JSDoc: thay thế `*/` thành `*&#47;` hoặc `* /`, chuẩn hóa newline thành `\n   * `.
    - Render cấu trúc 3 objects (`API_ERROR_CODES`, `ROOT_ERROR_CODES`, `VALIDATION_ERROR_CODES`) và 3 union types.
    - Đảm bảo indentation 2 spaces, single quotes `'`, semicolons `;`, trailing commas, LF line endings `\n`, UTF-8 không BOM.
- **CLI Runner Entrypoint:**
  - Kiểm tra `process.argv[1] === fileURLToPath(import.meta.url)`. Nếu chạy trực tiếp:
    - Đọc `inputPath` (mặc định `openapi/openapi.json`).
    - Đọc buffer, parse JSON, gọi `renderTypeScriptSource`.
    - Ghi ra `outputPath` (mặc định `src/app/core/http/api-error-codes.ts`).
    - Trả exit code 0 nếu thành công, in lỗi và exit code 1 nếu thất bại.

#### 2. Cấu trúc Output và Semantics `src/app/core/http/api-error-codes.ts` (R3)
```ts
/**
 * AUTO-GENERATED FILE - DO NOT EDIT MANUALLY.
 * Generated by: scripts/generate-error-codes.mjs
 * Source: openapi/openapi.json (x-error-catalog)
 */

/**
 * All known backend error codes from x-error-catalog.
 */
export const API_ERROR_CODES = {
  /**
   * The refresh token is invalid, expired, or belongs to a revoked user/session.
   * HTTP 401 | Default location hint: errorCode
   */
  Auth_InvalidRefreshToken: 'Auth.InvalidRefreshToken',
  // ... toàn bộ 51 mã
} as const;

/**
 * Error codes with default location hint at root ProblemDetails.errorCode (defaultLocation: 'errorCode' | 'both').
 * NOTE: Location is a catalog hint, not a runtime allowlist. Actual response contract governs.
 */
export const ROOT_ERROR_CODES = {
  Auth_Forbidden: 'Auth.Forbidden',
  Auth_InvalidRefreshToken: 'Auth.InvalidRefreshToken',
  // ... 20 mã
} as const;

/**
 * Error codes with default location hint in validationErrors[].code (defaultLocation: 'validationErrorItem' | 'both').
 * NOTE: Location is a catalog hint, not a runtime allowlist. Actual response contract governs.
 */
export const VALIDATION_ERROR_CODES = {
  Auth_RefreshToken_Required: 'Auth.RefreshToken.Required',
  // ... 34 mã
} as const;

export type ApiErrorCode = (typeof API_ERROR_CODES)[keyof typeof API_ERROR_CODES];
export type RootErrorCode = (typeof ROOT_ERROR_CODES)[keyof typeof ROOT_ERROR_CODES];
export type ValidationErrorCode = (typeof VALIDATION_ERROR_CODES)[keyof typeof VALIDATION_ERROR_CODES];
```

#### 3. Ma trận Staged Generation và Rollback 4 Đích trong `api:sync.mjs` (R2)
- **Staged Generation:**
  - `sourceBuffer` được đọc 1 lần từ nguồn BE hoặc `OPENAPI_SOURCE`.
  - Vùng tạm `node_modules/.tmp-api-sync/` chứa:
    - `input.json` (chứa `sourceBuffer`)
    - `output/` (thư mục đầu ra của `ng-openapi-gen`)
    - `api-error-codes.ts` (file sinh của generator mã lỗi)
  - Chạy `ng-openapi-gen` vào `output/`. Nếu thất bại -> hủy bỏ ngay, exit 1.
  - Chạy `generateErrorCodesSource(sourceBuffer)` ghi vào `tmpDir/api-error-codes.ts`. Nếu thất bại -> hủy bỏ ngay, exit 1.
- **Ma trận 4 Đích:**
  1. `coreApi`: `src/app/core/api` (thư mục)
  2. `schema`: `openapi/openapi.json` (file)
  3. `sidecar`: `openapi/openapi.json.sha256` (file)
  4. `errorCodes`: `src/app/core/http/api-error-codes.ts` (file)
- **Trạng thái ban đầu & Backup (`tmpBackup`):**
  - Ghi nhận `existed` cho cả 4 đích. Nếu `existed === true`, sao chép nguyên vẹn vào `tmpBackup` (`cpSync` đệ quy cho thư mục, buffer cho file).
- **Thứ tự thay thế:**
  1. Thay `coreApi` từ `output/`
  2. Thay `errorCodes` từ `tmpDir/api-error-codes.ts`
  3. Ghi `schema` từ `sourceBuffer`
  4. Ghi `sidecar` với chuỗi hash hex kết thúc bằng `\n`
- **Quy trình Rollback độc lập:**
  - Nếu xảy ra lỗi ở bất kỳ bước thay thế nào:
    - Bắt đầu rollback độc lập từng đích:
      - `coreApi`: nếu trước đó existed thì xóa và chép lại từ backup; nếu không existed thì xóa sạch.
      - `errorCodes`: nếu trước đó existed thì ghi lại buffer ban đầu; nếu trước đó **KHÔNG existed (absent)** thì xóa file bằng `rmSync(..., { force: true })`.
      - `schema`: nếu trước đó existed thì ghi lại buffer ban đầu; nếu không existed thì xóa.
      - `sidecar`: nếu trước đó existed thì ghi lại buffer ban đầu; nếu không existed thì xóa.
    - Kiểm tra lại toàn bộ 4 đích sau khi restore:
      - Nếu có bất kỳ đích nào không khôi phục được: đánh dấu `hasUnresolvedBackup = true`, giữ nguyên thư mục `tmpBackup`, in rõ danh sách đích lỗi và đường dẫn cứu hộ, exit 1. Lần chạy sau từ chối chạy nếu `tmpBackup` còn tồn tại.
      - Nếu tất cả 4 đích đều khôi phục thành công: in xác nhận rollback thành công, xóa `tmpBackup`, exit 1.

#### 4. Mở rộng `scripts/api-check.mjs` (R2)
- Đọc `copyBuffer` từ `openapi/openapi.json`.
- Đo hash của cả 4 đích trước khi chạy kiểm tra.
- Sinh `tmpDir/api-error-codes.ts` từ `copyBuffer`, là sibling của `tmpOutput/` dùng riêng cho client ng-openapi-gen; không đặt const trong thư mục client tạm vì phép so file client sẽ báo extra/missing giả.
- So sánh nội dung giữa `tmpDir/api-error-codes.ts` và `src/app/core/http/api-error-codes.ts`:
  - Nếu file đích không tồn tại -> `DRIFT - Missing file`, `hasDrift = true`.
  - Nếu nội dung khác nhau byte-by-byte -> `DRIFT - Modified file`, `hasDrift = true`.
- Đo hash của cả 4 đích sau khi chạy kiểm tra, đảm bảo hash trước và sau bằng nhau 100% (chứng minh tính READ-ONLY, không có tác dụng phụ).

#### 5. Phân chia Runner và Chiến lược Kiểm thử (R1)
- **Tệp 1: `src/app/core/http/api-error-codes.spec.ts` (Angular Spec):**
  - Runner: `npm test -- --watch=false` (Vitest qua `@angular/build:unit-test`).
  - Cách lấy JSON hợp lệ với cấu hình hiện tại:
    - Dùng khai báo tối thiểu có kiểu cho FsModule/PathModule/NodeRequire và process, cùng require('fs')/require('path') như `src/app/core/i18n/i18n-parity.spec.ts:1-20`; không dùng `any`. JSON.parse nhận vào `unknown`, kiểm record/metadata bằng type guard trước khi truy cập; không ép kiểu để che dữ liệu sai.
    - Đọc `openapi/openapi.json` từ `path.resolve(process.cwd(), 'openapi/openapi.json')`.
  - Assertions:
    - Duyệt qua toàn bộ `Object.keys(catalog.codes)` (51 mã): kiểm tra mỗi mã đều có mặt trong `API_ERROR_CODES` với giá trị chuỗi trùng khớp 100%.
    - Kiểm tra 20 mã trong `ROOT_ERROR_CODES`: mỗi mã phải có `defaultLocation === 'errorCode' || defaultLocation === 'both'`.
    - Kiểm tra 34 mã trong `VALIDATION_ERROR_CODES`: mỗi mã phải có `defaultLocation === 'validationErrorItem' || defaultLocation === 'both'`.
    - Kiểm tra giao và hiệu: 3 mã `User.CannotDeleteSelf`, `User.CannotDeactivateSelf`, `User.InvalidCurrentPassword` xuất hiện ở cả hai nhóm; các mã chỉ thuộc root không có trong validation và ngược lại.
    - Wire values: assert các giá trị literal quan trọng (`Auth_InvalidRefreshToken === 'Auth.InvalidRefreshToken'`, `Common_ConcurrencyConflict === 'Common.ConcurrencyConflict'`).
    - Type safety / Open string compatibility: gán biến kiểu `string | undefined` (mô phỏng `ProblemDetails.errorCode`) và so sánh với `ROOT_ERROR_CODES.Auth_InvalidRefreshToken` không gây lỗi compile TypeScript.
- **Tệp 2: `scripts/generate-error-codes.spec.mjs` (Node Pipeline Spec):**
  - Runner: `node --test scripts/generate-error-codes.spec.mjs` (kích hoạt qua `npm run test:scripts`).
  - Thư mục làm việc: Thư mục tạm cô lập `node_modules/.tmp-test-error-codes/` (tự dọn dẹp trong `after`), tuyệt đối không dùng symlink hay junction.
  - Assertions:
    - `parseAndValidateCatalog`: throw error khi catalog thiếu, sai kiểu, code rỗng, hoặc `defaultLocation` không hợp lệ (`invalid_location`).
    - Collision Detection: cung cấp fixture schema chứa 2 mã va chạm (ví dụ `User.Email.Required` và `User.Email_Required`) -> assert hàm throw `CatalogValidationError` chứa thông điệp collision.
    - Determinism: chạy `renderTypeScriptSource` với catalog bị xáo trộn thứ tự keys -> assert kết quả trả về bằng nhau 100% byte-for-byte với catalog gốc.
    - Escaping: truyền fixture có `*/` trong description -> assert output render chứa `*&#47;` hoặc `* /`, không chứa chuỗi đóng block comment nguyên bản.
    - Pipeline harness phải chạy bản chép thật của `scripts/api-sync.mjs`/`api-check.mjs` và generator hiện hành bằng process Node trong repo fixture cô lập, không viết lại/mô phỏng thuật toán rollback trong test. Dependency cần thiết là bản chép thật hoặc stub generator có nhãn rõ chỉ cho failure-path; ít nhất một ca tích hợp dùng ng-openapi-gen thật. Không gán fixture thành bằng chứng app/API runtime.
    - Ma trận failure injection: generation const thất bại trước replacement (bốn đích giữ nguyên); lỗi sau từng bước replacement, bao gồm lỗi sau khi errorCodes đã được ghi nhưng trước khi hoàn tất schema/sidecar (kiểm existing và absent); một restore bị lỗi vẫn thử các đích còn lại, giữ rescue và lần sync tiếp theo bị chặn. Đối chiếu toàn bộ file bytes/path set và trạng thái absent, không chỉ exit code.
    - Mutation 5 phải bỏ logic xóa errorCodes-previously-absent trong script thật được harness chép/chạy, rồi lỗi sau khi file đó đã tồn tại: assertion phải RED vì file rác còn lại. Failure injection trên implementation đúng là negative test GREEN, không tính riêng là mutation RED.
    - Check harness: missing/modified const, catalog/generator lỗi, drift source/sidecar/client cũ vẫn exit khác 0 và không sửa bốn đích; hash trước/sau bao gồm trạng thái absent. Không dùng api:sync để chữa trước khi đo.

---

### Chi tiết các tệp tin

- **Files tạo mới:**
  - `scripts/generate-error-codes.mjs` (bộ sinh const TypeScript độc lập: pure functions + CLI)
  - `scripts/generate-error-codes.spec.mjs` (test suite Node cho generator và pipeline)
  - `src/app/core/http/api-error-codes.ts` (file hằng số sinh tự động)
  - `src/app/core/http/api-error-codes.spec.ts` (test suite Angular spec cho contract parity và types)
  - `.sdd/plans/2026-10-20-generate-typescript-error-codes-from-openapi-catalog.md` (plan của task)
  - `.sdd/evidence/2026-10-20-generate-typescript-error-codes-from-openapi-catalog/*` (logs bằng chứng)
- **Files sửa đổi:**
  - `scripts/api-sync.mjs` (tích hợp staged generation và ma trận backup/rollback 4 đích)
  - `scripts/api-check.mjs` (tích hợp kiểm tra drift `api-error-codes.ts` và tính bất biến read-only)
  - `package.json` (thêm 2 scripts `"api:generate-error-codes"` và `"test:scripts"`)
- **Files KHÔNG đụng tới:**
  - Backend `D:\HQSCare_Server\*` (tuyệt đối chỉ đọc).
  - Client sinh sẵn `src/app/core/api/**` (không sửa tay bất kỳ file nào).
  - Schema OpenAPI `openapi/openapi.json` và sidecar `openapi/openapi.json.sha256` (giữ nguyên bản baseline `083C4CC9...`).
  - Model `ProblemDetails` (giữ nguyên kiểu `string` mở, không thu hẹp thành union).
  - Code ứng dụng hiện có: `http-error.util.ts`, `error.interceptor.ts`, `auth.service.ts` (không migrate consumer trong task này).
  - Toàn bộ các file i18n (`public/i18n/*`).
  - Không thêm package mới vào `dependencies` hoặc `devDependencies`.

---

### Chiến lược Mutation Testing (5 ca mutation thực chất)

Mỗi ca mutation được thực hiện bằng cách tạm sửa file implementation hoặc file sinh, chạy lệnh kiểm chứng để lấy log **RED**, sau đó khôi phục file bằng bản lưu (đối chiếu hash) và chạy lại để lấy log **GREEN**:

1. **Mutation 1 (Collision Guard Implementation):**
   - *Thao tác:* Trong `scripts/generate-error-codes.mjs`, comment/xóa dòng kiểm tra trùng lặp `if (collisionMap.has(identifier)) throw ...`.
   - *Lệnh kiểm chứng:* `npm run test:scripts`.
   - *Kỳ vọng:* Test case `should throw error on identifier collision` trong `generate-error-codes.spec.mjs` bị **RED** (không bắt được lỗi va chạm).
   - *Khôi phục:* Khôi phục code gốc -> test **GREEN**.
2. **Mutation 2 (Deterministic Sort Implementation):**
   - *Thao tác:* Trong `scripts/generate-error-codes.mjs`, bỏ dòng `.sort(...)` khi sắp xếp entries.
   - *Lệnh kiểm chứng:* `npm run test:scripts`.
   - *Kỳ vọng:* Test case `should produce deterministic output regardless of key order` bị **RED**.
   - *Khôi phục:* Khôi phục code gốc -> test **GREEN**.
3. **Mutation 3 (Wire Value Integrity):**
   - *Thao tác:* Trong `src/app/core/http/api-error-codes.ts`, sửa `'Auth.InvalidRefreshToken'` thành `'Auth.InvalidRefreshTokenMutated'`.
   - *Lệnh kiểm chứng:* `npm test -- --watch=false`.
   - *Kỳ vọng:* Test case contract parity trong `api-error-codes.spec.ts` bị **RED**.
   - *Khôi phục:* Khôi phục file sinh -> test **GREEN**.
4. **Mutation 4 (Drift Detection in api:check):**
   - *Thao tác:* Trong `src/app/core/http/api-error-codes.ts`, sửa một ký tự hoặc xóa một dòng comment.
   - *Lệnh kiểm chứng:* `npm run api:check`.
   - *Kỳ vọng:* `api:check` in `[api:check] DRIFT - Modified file: src/app/core/http/api-error-codes.ts` và trả exit code 1 (**RED**).
   - *Khôi phục:* Khôi phục file sinh -> `api:check` báo `GREEN (0 DRIFT)` (exit 0).
5. **Mutation 5 (Rollback 4 Đích khi Đích 4 Absent):**
   - *Thao tác:* Trong `scripts/api-sync.mjs`, sửa logic rollback của đích thứ 4 để bỏ qua việc xóa file khi ban đầu file chưa tồn tại (giữ file rác).
   - *Lệnh kiểm chứng:* `npm run test:scripts`.
   - *Kỳ vọng:* Test case rollback đích thứ 4 absent bị **RED** (phát hiện file đích 4 vẫn còn tồn tại sau rollback).
   - *Khôi phục:* Khôi phục code gốc -> test **GREEN**.

---

### Kiểm UI trên trình duyệt

- **N/A:** Task thuần túy về tooling TypeScript code generation, kiểm tra hợp đồng schema và pipeline kiểm tra drift. Không có thay đổi giao diện, CSS hay route.

### Rủi ro & Giả định

- **Rủi ro:** Đích thứ tư `src/app/core/http/api-error-codes.ts` chưa từng tồn tại trước task này; nếu rollback không xóa sạch thì có thể để lại file không hoàn chỉnh.
  - *Biện pháp giảm thiểu:* Đã thiết kế cơ chế ghi nhận `existed` trước khi thay thế; nếu ban đầu absent thì rollback sẽ gọi `rmSync(..., { force: true })` và xác minh file không còn tồn tại.
- **Rủi ro:** File mã lỗi nằm trong `src/app/core/http/` chịu sự kiểm tra của ESLint và Prettier; nếu generator sinh định dạng không khớp sẽ gây lỗi lint/format.
  - *Biện pháp giảm thiểu:* Cấu hình pure renderer xuất ra định dạng chuẩn 100% khớp với `.prettierrc` (2 spaces, single quotes, semicolons, trailing commas); chạy `lint` và `format:check` trong quality gates.
- **Giả định:** Nguồn `openapi/openapi.json` giữ nguyên mã băm `083C4CC971FAB88E70CAB2D4C38E17AF9F4806C76761D8370C71D0C4517F6EAE` trong suốt thời gian thực thi task.

## Cổng review và duyệt (navigator + người dùng)

- Navigator review: **2026-10-20 r1 — CHƯA ĐẠT để trình duyệt triển khai**. Giữ DRAFT, chưa code. Sửa gộp R1 runner/test Node và mutation thật; R2 staged generation cùng buffer và rollback/check bốn đích với fixture failure; R3 validate/escape catalog và format output. Review: `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-20-error-codes-plan-r1\review.md`. Baseline 51/20/34 đúng catalog; không cần làm lại task sync hoặc migrate consumer.
- Navigator review r2: **2026-10-20 — ĐỦ ĐIỀU KIỆN TRÌNH NGƯỜI DÙNG DUYỆT sau snapshot COMPLETE**. R1–R3 được xử lý và Navigator chốt trực tiếp điều kiện thực thi r2 trong plan, không cần vòng sửa riêng. Giữ DRAFT, chưa code. Review: `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-20-error-codes-plan-r2\review.md`. Chỉ generator/pipeline/tests/package scripts; không consumer migration.
- Snapshot navigator **trước approval**: `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\snapshots\2026-10-20-error-codes-plan-r2-preapproval` — **COMPLETE**, 1389 files / 30 test files; manifest SHA-256 `50E6B9A57D5BF849397F7F95E5A961DDAF238431E7117666649EB152F72099F5`. Audit manifest/COMPLETE và toàn bộ source snapshot khớp; baseline schema hash giữ nguyên, bốn file mới chưa tồn tại.
- SHA-256 file plan nằm trong snapshot: `9ABF0FE9446FF30EA1D3029E9BEF27B0F3BCD843D8F36DEEC0024120A3B55A42`. Live chỉ bổ sung metadata snapshot sau capture; không sửa snapshot.
- Người dùng duyệt: **“Duyệt”** trong phiên Navigator FE, ghi nhận **2026-10-20 06:47 +07:00**. **APPROVED**, chưa triển khai/chưa nghiệm thu; DoD/tiến độ giữ unchecked. Audit 06:47:47 +07:00: toàn bộ 1389 file snapshot đúng bytes/hash, scoped baseline scripts/package/schema/sidecar chưa đổi, bốn file mới chưa tồn tại; live plan trước approval `C6C96EC5204FFD091AB68979F573C5600FE0C7AA7DEEA85996426D4CCA92A0F4` chỉ khác snapshot bởi metadata snapshot.
- Phạm vi quyết định được duyệt: tạo `scripts/generate-error-codes.mjs`, `scripts/generate-error-codes.spec.mjs`, `src/app/core/http/api-error-codes.ts`, `src/app/core/http/api-error-codes.spec.ts`; sửa `scripts/api-sync.mjs`, `scripts/api-check.mjs`, `package.json` (hai script đã nêu), cùng plan/evidence task. Áp dụng điều kiện Navigator chốt r2 và review r2, snapshot COMPLETE ở trên. Không dependency/config/governance/BE/i18n/consumer migration; không sửa tay generated client/DTO, giữ schema/sidecar/client byte baseline. Agent resume → implementation/tests/mutations/gates → check-constraints → REVIEW; chỉ Navigator tick DoD/DONE.

Agent chưa code khi thiếu snapshot/approval. Sau khi code bắt đầu, ghi thay đổi phạm vi vào Issues và quay lại review,
không tự xem approval cũ bao trùm phần bổ sung. Chỉ navigator ghi mốc snapshot; không chỉnh plan để giả khớp hash.

## Tiến độ

- [x] Bước 1 — Xây dựng script generator độc lập `scripts/generate-error-codes.mjs` (pure functions + CLI)
- [x] Bước 2 — Sinh file `src/app/core/http/api-error-codes.ts` từ `openapi/openapi.json`
- [x] Bước 3 — Mở rộng `scripts/api-sync.mjs` hỗ trợ staged generation cùng buffer và ma trận rollback 4 đích
- [x] Bước 4 — Mở rộng `scripts/api-check.mjs` kiểm tra drift cho `api-error-codes.ts` và tính bất biến read-only
- [x] Bước 5 — Cập nhật `package.json` thêm 2 scripts (`api:generate-error-codes`, `test:scripts`)
- [x] Bước 6 — Viết bộ Angular spec `src/app/core/http/api-error-codes.spec.ts` (contract parity 51 mã & types)
- [x] Bước 7 — Viết bộ Node pipeline spec `scripts/generate-error-codes.spec.mjs` (validation, collision, rollback)
- [x] Bước 8 — Thực hiện 5 ca mutation testing có bằng chứng RED -> restore -> GREEN
- [x] Bước 9 — Chạy toàn bộ quality gates FE (`build`, `lint`, `format:check`, `test`, `test:scripts`, `api:check`, `check:licenses`)

## Issues Encountered

- [Không có vấn đề phát sinh cản trở trong quá trình triển khai]

## Yêu cầu gửi backend (nếu có)

- [Không có — backend đã cung cấp `x-error-catalog` đầy đủ trong OpenAPI spec]

## Failed Attempts (không xoá — tránh thử lại cách đã hỏng)

- **Survivor mutation kiểm tra restore client rỗng:** Ban đầu `scripts/api-sync.mjs` chỉ kiểm tra tồn tại thư mục `existsSync(targetApiDir)` khi restore `coreApi`. Navigator review r1 chỉ ra mutation thay restore bằng `mkdirSync` (tạo thư mục rỗng) vẫn pass test. Đã giải quyết bằng hàm `areDirectoriesEqual(backupCoreApi, targetApiDir)` kiểm tra đối xứng tập đường dẫn con và so sánh từng byte file; bổ sung Mutation 6 trong test suite để bắt lỗi, giữ rescue backup và fail rollback.
- **Survivor mutation bỏ kiểm tra bytes trong `areDirectoriesEqual` (Navigator review r2):** Khi tạm bỏ so sánh byte file (`bufA.equals(bufB)`) trong khi vẫn giữ so sánh danh sách đường dẫn relative, test runner ban đầu vẫn pass 31/31 (survived) do các test case rollback chỉ so sánh path set và có điểm so sánh tự thân (`areDirectoriesEqual(targetApiDir, join(fixtureDir, 'src/app/core/api'))`). Đã giải quyết triệt để bằng cách:
  - Loại bỏ hoàn toàn việc so sánh đĩa tự thân; triển khai helper in-memory snapshot độc lập `captureTargetState` (lưu trữ buffer file và map relative path -> buffer của toàn bộ 4 đích) và `assertTargetStateMatches` so sánh đối chiếu byte-for-byte với snapshot ban đầu trước khi sync/check thực thi.
  - Bổ sung test mutation hook `core_api_corrupted_bytes` trong `scripts/api-sync.mjs` để mô phỏng lỗi file client bị sửa đổi nội dung nhưng giữ nguyên cấu trúc đường dẫn khi restore.
  - Thêm test case Node native xác nhận: khi client bytes bị hỏng trong quá trình rollback restore, hệ thống phát hiện rollback không hoàn tất (`Rollback INCOMPLETE`), lưu giữ thư mục rescue backup nguyên trạng bytes ban đầu, và vẫn phục hồi độc lập các đích còn lại.
  - Kiểm chứng qua Mutation 7: bỏ phép so bytes trong `areDirectoriesEqual` làm assertion fail RED (`27-mutation-7-bytes-guard-red.txt`), khôi phục check đưa test suite về GREEN 44/44 (`28-mutation-7-bytes-guard-green.txt`).
- **Survivor mutation bỏ qua khôi phục sidecar (`sidecar-restore-disabled` - Navigator review r3):** Khi nhánh restore sidecar khi `existed` bị bypass bằng `sidecarRestored = true;` mà không thực sự ghi lại file ban đầu, trước đó mọi negative run dừng trước bước ghi sidecar nên mutation này sống sót (44/44 pass). Đã giải quyết triệt để bằng cách:
  - Bổ sung hook inject swap error `during_sidecar` (ghi dở nội dung hỏng vào file sidecar trên đĩa trước khi ném lỗi) và `after_sidecar` trong `scripts/api-sync.mjs`.
  - Thêm test case Node native kiểm thử rollback khi swap error xảy ra lúc đang ghi sidecar cho cả 2 trạng thái ban đầu: sidecar đã tồn tại (`rollback-during-sidecar-existed`) và sidecar ban đầu chưa tồn tại (`rollback-during-sidecar-absent`, xác nhận file sidecar rác bị xóa sạch).
  - Bổ sung hook inject restore error cho schema (`__TEST_INJECT_RESTORE_ERROR__: 'schema'`) và sidecar (`'sidecar'`), xác nhận khi restore schema/sidecar bị lỗi thì các đích khác vẫn được phục hồi độc lập, log in đúng tên đích chưa phục hồi, và thư mục rescue backup lưu giữ nguyên vẹn buffer ban đầu.
  - Bắt trúng survivor qua Mutation 8: vô hiệu hóa restore sidecar làm assertion fail RED (`36-mutation-8-sidecar-restore-red.txt`), khôi phục check đưa test suite về GREEN 48/48 (`37-mutation-8-sidecar-restore-green.txt`).
- **Survivor mutation làm hỏng rescue backup khi reentry (`reentry-rescue-schema-corrupted` - Navigator review r3):** Khi ghi đè `corrupted on reentry\n` vào file rescue `backup/openapi.json` ngay trước nhánh báo lỗi unresolved rồi return exit 1, test suite trước đó chỉ kiểm tra exit code 1 và thông báo lỗi stderr mà không kiểm tra tính bất biến của thư mục rescue và các target sau lần chạy bị chặn. Đã giải quyết triệt để bằng cách:
  - Triển khai helper `captureRescueDirState(backupDir)` (ghi nhận danh sách relative paths và buffer từng file trong thư mục rescue) và `assertRescueDirStateMatches(backupDir, savedRescueState)` (xác minh cấu trúc file và nội dung byte-for-byte không bị sửa đổi).
  - Trước mỗi lần gọi reentry bị chặn, chụp độc lập trạng thái hiện có của cả 4 targets (`captureTargetState`) và toàn bộ thư mục rescue (`captureRescueDirState`).
  - Sau khi reentry kết thúc, xác minh cả 4 targets và toàn bộ các file trong thư mục rescue được bảo toàn nguyên trạng byte-for-byte (`assertTargetStateMatches` và `assertRescueDirStateMatches`).
  - Áp dụng trên toàn bộ 5 test cases rescue: `rescue-backup`, `rescue-backup-schema`, `rescue-backup-sidecar`, `client-restore-empty-dir`, `client-restore-corrupted-bytes`.
  - Bắt trúng survivor qua Mutation 9: làm hỏng file trong thư mục rescue lúc reentry làm assertion fail RED (`38-mutation-9-reentry-rescue-schema-red.txt`) trên cả 5 ca rescue, khôi phục code đưa test suite về GREEN 48/48 (`39-mutation-9-reentry-rescue-schema-green.txt`).
- **Biến thể định danh `__proto__` gây đột biến prototype:** Khi khai báo `{ __proto__: value }` trong object literal JS/TS, thuộc tính `__proto__` kích hoạt setter nội bộ của `Object.prototype`, làm mất thuộc tính own property và khiến `Object.keys()` trả về mảng rỗng. Đã giải quyết bằng cú pháp computed property `{ ['__proto__']: value }` qua hàm `formatPropertyKey`, bảo toàn own property và giữ nguyên chuỗi wire value.
- **Rò rỉ ký tự bare carriage return `\r`:** Việc tách dòng bằng `\r?\n` chỉ xử lý cặp CRLF mà bỏ qua ký tự `\r` đơn lẻ, dẫn đến nguy cơ rò rỉ `\r` vào comment JSDoc và code TypeScript sinh ra. Đã giải quyết bằng hàm `normalizeNewlines(text)` chuyển đổi toàn bộ `\r\n` và bare `\r` thành `\n` đơn nhất ở cả input parser và output renderer.
- **Neo đường dẫn tương đối của CLI theo CWD của tiến trình gọi:** Ban đầu `runCli` dùng `resolve(process.argv[n])` làm mốc tham chiếu theo CWD của caller thay vì gốc repository `REPO_ROOT`. Đã giải quyết bằng `resolve(REPO_ROOT, process.argv[n])`, đảm bảo CLI gọi từ bất kỳ thư mục con nào cũng resolve đúng file trong repo.
- **Lỗi cú pháp khi dynamic import TypeScript types trong Node test runner:** Khi kiểm thử thực thi ESM module của code sinh chứa `as const`, Node.js loader ném `SyntaxError: Unexpected identifier 'as'`. Đã giải quyết bằng cách dùng `ts.transpileModule` với `target: ES2022` và `module: ESNext` để biên dịch sang pure JS ESM trước khi dynamic import, không sử dụng `eval` hay `new Function` bị cấm.
- **Thiếu khai báo import `Buffer` trong `scripts/api-check.mjs`:** Sử dụng `Buffer.from` trực tiếp vi phạm rule `no-undef` của ESLint. Đã giải quyết bằng `import { Buffer } from 'node:buffer';`.
- **Lỗi `no-unused-vars` ESLint trong test harness:** Biến `targetErrorCodes` được destructure trong test rescue backup mà không dùng trực tiếp. Đã sửa bằng cách thêm assertion xác minh `targetErrorCodes` không được khôi phục do lỗi inject, đảm bảo lint sạch 0 warning.

## Rollback Point

- Repo chưa git: Khôi phục từ snapshot navigator trước approval.
- Nếu cần rollback thủ công: Xóa `scripts/generate-error-codes.mjs`, `scripts/generate-error-codes.spec.mjs`, `src/app/core/http/api-error-codes.ts`, `src/app/core/http/api-error-codes.spec.ts`, khôi phục bản gốc của `scripts/api-sync.mjs`, `scripts/api-check.mjs`, `package.json`.

## Kết quả cuối

- **Đã thay đổi:**
  - `scripts/generate-error-codes.mjs` (tạo mới): Module pure validator/renderer và CLI runner sinh mã lỗi từ `x-error-catalog`. Hỗ trợ computed property `['__proto__']`, chuẩn hóa newline `\n` loại bỏ bare `\r`, JSDoc escaping, và CLI resolve relative paths theo `REPO_ROOT`.
  - `src/app/core/http/api-error-codes.ts` (tạo mới): File hằng số TypeScript `as const` chứa 51 mã backend, chia nhóm `API_ERROR_CODES`, `ROOT_ERROR_CODES`, `VALIDATION_ERROR_CODES` và type unions tương ứng.
  - `scripts/api-sync.mjs` (sửa đổi): Staged generation cùng buffer cho ng-openapi-gen và custom generator; ma trận backup/rollback 4 đích (`src/app/core/api`, `src/app/core/http/api-error-codes.ts`, `openapi/openapi.json`, `openapi/openapi.json.sha256`) có xác minh backup trước thay thế, xác minh restore byte-identical & path set (ngăn mutation restore thư mục rỗng và corrupted bytes), xử lý swap failure boundary cuối (`during_sidecar`, `after_sidecar`), restore error schema/sidecar, xóa đích khi ban đầu absent và cơ chế giữ rescue backup bất biến khi reentry.
  - `scripts/api-check.mjs` (sửa đổi): Tích hợp kiểm tra drift byte-by-byte cho `api-error-codes.ts` từ `copyBuffer`, assert tính bất biến read-only qua hash của cả 4 đích trước và sau kiểm tra (kể cả khi đích ban đầu absent hoặc có early return).
  - `package.json` (sửa đổi): Thêm `"api:generate-error-codes": "node scripts/generate-error-codes.mjs"` và `"test:scripts": "node --test scripts/generate-error-codes.spec.mjs"`.
  - `src/app/core/http/api-error-codes.spec.ts` (tạo mới): 6 test cases Vitest kiểm tra contract parity 1:1 (51 mã), location hints (20 root, 34 validation), intersection (3 mã both), wire literals, và tương thích kiểu DTO thật `ProblemDetails` (`errorCode`, `validationErrors`, missing codes, unknown codes không ép kiểu `as`).
  - `scripts/generate-error-codes.spec.mjs` (tạo mới): 48 test cases Node native runner (`node --test`) mở rộng toàn diện:
    - Pure validation, collision detection, determinism sort, JSDoc escaping, định danh `__proto__` computed property, chuẩn hóa CR/CRLF, CLI path resolution (foreign CWD, absolute paths, validation failure).
    - Pipeline harness trong fixture cô lập dùng độc quyền in-memory snapshots (`captureTargetState`, `assertTargetStateMatches`, `captureRescueDirState`, `assertRescueDirStateMatches`): happy path, staging error, swap errors sau từng bước (kể cả `during_sidecar` existed/absent), restore errors schema/sidecar độc lập, rescue backup retention & re-entry block bảo vệ toàn vẹn targets và toàn bộ thư mục rescue, empty directory restore detection, và corrupted bytes client restore detection.
    - Check/failure matrix 17 ca bao phủ toàn bộ các nhánh: catalog/generator error, source drift, sidecar drift, client missing file / extra file / modified file, strict JSON non-object (`[]`), custom source valid, default BE source missing fallback, nonzero `ng-openapi-gen`, cùng xác minh bất biến read-only độc lập cho toàn bộ 4 đích (gồm cả absent).
- **Lệnh kiểm chứng đã thực sự chạy + exit code gốc + đường dẫn evidence:**
  - Baseline build: `npm run build` -> exit code 0 (`.sdd/evidence/2026-10-20-generate-typescript-error-codes-from-openapi-catalog/00-baseline-build.txt`)
  - Mutation 1 (Collision Guard): RED exit code 1 (`.../01-mutation-1-collision-red.txt`) -> GREEN exit code 0 (`.../02-mutation-1-collision-green.txt`)
  - Mutation 2 (Deterministic Sort): RED exit code 1 (`.../03-mutation-2-sort-red.txt`) -> GREEN exit code 0 (`.../04-mutation-2-sort-green.txt`)
  - Mutation 3 (Wire Value): RED exit code 1 (`.../05-mutation-3-wire-red.txt`) -> GREEN exit code 0 (`.../06-mutation-3-wire-green.txt`)
  - Mutation 4 (Drift Check): RED exit code 1 (`.../07-mutation-4-drift-red.txt`) -> GREEN exit code 0 (`.../08-mutation-4-drift-green.txt`)
  - Mutation 5 (Rollback 4 Đích khi Absent): RED exit code 1 (`.../09-mutation-5-rollback-red.txt`) -> GREEN exit code 0 (`.../10-mutation-5-rollback-green.txt`)
  - Mutation 6 (Client Empty Directory Restore Mutation - R1 Review): RED exit code 1 (`.../18b-mutation-6-client-empty-restore-red.txt`) -> GREEN exit code 0 (`.../19-mutation-6-client-empty-restore-green.txt`)
  - Mutation 7 (Client Bytes Guard Mutation - R2 Review): RED exit code 1 (`.../27-mutation-7-bytes-guard-red.txt`) -> GREEN exit code 0 (`.../28-mutation-7-bytes-guard-green.txt`)
  - Mutation 8 (Sidecar Restore Disabled - R3 Review): RED exit code 1 (`.../36-mutation-8-sidecar-restore-red.txt`) -> GREEN exit code 0 (`.../37-mutation-8-sidecar-restore-green.txt`)
  - Mutation 9 (Reentry Rescue Corrupted - R3 Review): RED exit code 1 (`.../38-mutation-9-reentry-rescue-schema-red.txt`) -> GREEN exit code 0 (`.../39-mutation-9-reentry-rescue-schema-green.txt`)
  - Quality Gate 1 (test:scripts r3): `node --test scripts/generate-error-codes.spec.mjs` -> exit code 0 (`.../40-gate-test-scripts.txt`), 48 tests passed, 0 failed
  - Quality Gate 2 (test Angular r3): `npm test -- --watch=false` -> exit code 0 (`.../41-gate-test-angular.txt`), 31 test files passed, 547 tests passed
  - Quality Gate 3 (lint r3): `npm run lint` -> exit code 0 (`.../42-gate-lint.txt`), "All files pass linting." (0 errors, 0 warnings)
  - Quality Gate 4 (format:check r3): `npm run format:check` -> exit code 0 (`.../43-gate-format.txt`), "All matched files use Prettier code style!"
  - Quality Gate 5 (build r3): `npm run build` -> exit code 0 (`.../44-gate-build.txt`), Initial total 830.72 kB (0 errors, 0 warnings)
  - Quality Gate 6 (api:check r3): `npm run api:check` -> exit code 0 (`.../45-gate-api-check.txt`), "MATCH (083C4CC971FAB88E70CAB2D4C38E17AF9F4806C76761D8370C71D0C4517F6EAE)", "CHECK COMPLETE: GREEN (0 DRIFT)"
  - Quality Gate 7 (check:licenses r3): `npm run check:licenses` -> exit code 0 (`.../46-gate-check-licenses.txt`), "PASS: Zero baseline violations detected across dependency tree."
- **`openapi/openapi.json` SHA-256 đã dùng:** `083C4CC971FAB88E70CAB2D4C38E17AF9F4806C76761D8370C71D0C4517F6EAE`
- **Chưa kiểm chứng được:** Không có — toàn bộ các thiếu sót R1 từ review r3 (boundary ghi cuối sidecar existed/absent, restore error schema/sidecar độc lập, và oracle bảo toàn byte-identical cho toàn bộ 4 targets và thư mục rescue backup khi reentry) đã được thực thi đầy đủ với bằng chứng thực tế (Mutation 8 RED/GREEN và Mutation 9 RED/GREEN bắt trúng 2 survivor mutations của Navigator, quality gates 40–46 pass 100%).
- **Lesson learned cần đưa vào `CLAUDE.md`:**
  - `node --test` của Node 20+ chạy rất nhanh (~15s cho 48 test gồm integration/fixture/drift matrix) và hoàn toàn độc lập với bundle của trình duyệt/Angular Vitest, thích hợp cho kiểm thử tooling scripts và pipeline harnesses.
  - Khi so sánh trạng thái thư mục sau restore/rollback, không được chỉ dựa vào `existsSync(dir)` hay chỉ so sánh tập relative paths mà bắt buộc phải so sánh đối xứng cả tập đường dẫn tương đối và nội dung byte (`areDirectoriesEqual`) để tránh lọt mutation restore thư mục rỗng hoặc file bị hỏng byte.
  - Test harness kiểm thử rollback/restore bắt buộc phải dùng oracle in-memory độc lập chụp buffer/path map trước khi thao tác, tuyệt đối tránh self-comparison (so sánh thư mục với chính nó trên đĩa) khiến assertion luôn đúng giả tạo.
  - Khi kiểm thử cơ chế chặn reentry khi có thư mục rescue backup dở dang, bắt buộc phải chụp snapshot in-memory độc lập của cả 4 targets và toàn bộ các file trong thư mục rescue trước khi gọi reentry, sau đó so sánh byte-identical để bảo đảm tiến trình bị chặn không làm sai lệch hay sửa đổi bất kỳ file cứu hộ nào trên đĩa.
  - Thuộc tính `__proto__` trong JavaScript object literal bắt buộc phải được render dưới dạng computed property `['__proto__']` để không làm thay đổi prototype chain và đảm bảo thuộc tính được liệt kê như own property.
  - Việc kiểm tra định dạng Prettier cho code sinh tự động ngay từ hàm `renderTypeScriptSource` giúp file xuất ra đạt chuẩn 100%, không cần bước post-process format làm bẩn kiểm tra drift.
  - Cơ chế rollback 4 đích độc lập với xử lý xóa file khi ban đầu `absent` (`rmSync(..., { force: true })`) đảm bảo hệ thống không để lại file rác khi gặp lỗi bất ngờ giữa chừng.

## Đề xuất trạng thái ADR (agent ghi, người duyệt quyết)

| ADR | Trạng thái hiện tại | Đề xuất | Bằng chứng (tên test / lệnh) |
| --- | --- | --- | --- |
| ADR-FE-002 | APPROVED | Giữ nguyên (bổ sung tooling generator sinh const từ vendor extension ngoài ng-openapi-gen) | api:check 0 drift, api:sync 4 đích |

## Duyệt (chỉ người duyệt ghi)

### Nghiệm thu kết quả r4 — Navigator 2026-10-20 12:31 +07:00

- **ĐẠT — ĐÃ NGHIỆM THU DONE.** Navigator tick toàn bộ DoD; đóng hai phần R1 cuối: sidecar write existed/absent + restore-failure schema/sidecar, và oracle nguyên trạng bốn targets/toàn bộ rescue khi reentry. R2/R3/17 ca check kế thừa kết quả đã đạt; không cần vòng trả agent.
- Mutation Navigator bỏ restore sidecar: assertion RED46/48; phá rescue schema khi reentry: assertion RED43/48. Restore nguyên bytes → GREEN48/48. Không còn backup riêng; 155 live source/config thuộc baseline khớp snapshot. api-sync SHA-256 `B058DA804D0EB54C592691EB13FFEA77C21FFD834B3463CB7655AD733F48B516`.
- Navigator build830.72kB, Angular547tests/31files, lint max-warnings0, format hai scripts thay đổi, api0drift, licenses PASS. Angular chỉ loại probe diagnostic auth đang làm song song; không claim nghiệm thu probe hoặc toàn live suite gồm probe. Format phần không đổi tái dùng byte-proof Navigator r3; actual full format agent PASS. Không đổi consumer/DTO/BE.
- Snapshot dùng nghiệm thu COMPLETE `2026-10-20-error-codes-result-r4b`,1492files/33testfiles, manifest `05D81D371BA5670C3579B73E17F1FA7CA90E207E0BECD76E95310F9D309E05E8`. Snapshot r4 đầu lỗi số file thay đổi, giữ log/thư mục, không dùng làm baseline. Actual transcript mutations36–39/gates40–46/check-constraints call_117514 đã đối chiếu. Auth song song không revert/nghiệm thu thay.
- Biên bản: `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-20-error-codes-result-r4\acceptance.md`; nav-01 đến nav-11 và JSON summary cùng thư mục. Schema giữ hash `083C4CC971FAB88E70CAB2D4C38E17AF9F4806C76761D8370C71D0C4517F6EAE`.

### Lịch sử review kết quả r3 — Navigator 2026-10-20

- **CHƯA ĐẠT — giữ REVIEW, chưa tick DoD/AC/DONE.** Oracle independent buffers/path/absent, corrupted-client byte guard và 17 ca api:check đã đạt. R2/R3 giữ kết luận đạt; check-constraints mới đã đối chiếu actual transcript call_50960. Chỉ còn phần R1 boundary cuối/restore-failure schema-sidecar và bảo toàn toàn bộ targets/rescue khi reentry.
- Navigator mutation byte guard assertion RED43/44 → restore GREEN44/44. Hai mutation **sidecar-restore-disabled** và **reentry-rescue-schema-corrupted** vẫn SURVIVED44/44: chưa có lỗi sau sidecar thay đổi, reentry chỉ kiểm một phần rescue/state. Không khẳng định implementation hiện tại mất dữ liệu live. Claim phần chưa kiểm chứng ở trên chưa đủ căn cứ.
- Snapshot r3 COMPLETE1471files/32testfiles, manifest `5781DE5087ECA36CB5D1120924D46898FDB072DB3A24B085D802F92B08B7F375`. Audit toàn bộ snapshot bytes/diff/transcript PASS. 155 source/config files ngoài .sdd byte-identical snapshot focus r3; tái dùng Navigator build830.72kB/full547tests31files/lint/format/api0drift PASS và licenses723 với lock không đổi. Final live bytes khớp snapshot, không còn backup mutation riêng; không revert focus DONE/auth song song.
- Review/prompt resume → check: `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-20-error-codes-result-r3\review.md`; evidence nav-01 đến nav-04 cùng thư mục. Sửa gộp đúng hai phần còn lại, không mở plan mới hoặc kiểm lặp các ca đã đạt; không có blocker BE/approval mới.

### Lịch sử review kết quả r2 — Navigator 2026-10-20

- **CHƯA ĐẠT — giữ REVIEW, chưa tick DoD/AC/DONE.** R2 own-key/LF và R3 CLI đã đạt; backup/restore implementation, byte-level const drift và DTO compatibility đã cải thiện đúng. Chỉ trả phần R1 kiểm chứng còn thiếu theo review r2.
- Navigator tự chạy Node 31/31, Angular 546/546 (31 files), build 830.37 kB, lint, format và api:check GREEN 0 DRIFT đều exit 0. Licenses tái dùng bằng chứng độc lập r1 vì package/lock không đổi. Mutation proto/LF/CLI/empty client restore đều assertion RED; restore nguyên bytes rồi GREEN 31/31. **Mutation bỏ so bytes trong areDirectoriesEqual vẫn SURVIVED 31/31**: rollback tests chỉ so path set, có self-comparison tại spec:764; check/failure matrix theo điều kiện plan vẫn chưa đầy đủ. Không kết luận dữ liệu live bị mất.
- Snapshot bàn giao r2 COMPLETE 1448 files / 32 test files, manifest `6373055F01534FFB3FD2ACC9B16F1FF02A25F42052C77851594AE56260B96E0A`. Scoped source sau mutation khớp snapshot; schema/sidecar/30 generated client/package-lock giữ nguyên. Không revert focus song song.
- Review và prompt resume → check: `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-20-error-codes-result-r2\review.md`; evidence Navigator `nav-01`, `nav-02b`, `nav-03` đến `nav-09`. Audit `nav-02` fail do chạy cùng mutation, giữ log; bản chạy lại sau restore PASS. Cần hoàn thiện oracle bytes/path/absent cả bốn đích và phần matrix còn thiếu, hiệu chỉnh claim plan:374, chạy check-constraints mới rồi bàn giao REVIEW một đợt. Không có blocker cần BE/approval mới.

### Lịch sử review r1

- Người duyệt: Navigator FE · Ngày: 2026-10-20 · Review kết quả r1.
- Đã tự chạy lại: build 830.37 kB, Angular 546 tests / 31 files, Node 18/18, lint, format, api:check 0 DRIFT và licenses 723 packages đều exit 0. Snapshot/scope/transcript audit PASS; 30 generated client files/schema/sidecar/package-lock byte baseline. Collision/sort/absent-cleanup/wire mutations assertion RED; drift mutation phát hiện đúng và read-only cả bốn đích; restore nguyên byte rồi GREEN. Mutation bỏ restore client, thay bằng thư mục rỗng, vẫn PASS 18/18 (SURVIVED), xác nhận lỗ hổng kiểm chứng rollback. Các source mutations đã khôi phục; scoped live bytes khớp snapshot kết quả.
- Kết luận: **TRẢ LẠI — CHƯA ĐẠT, giữ REVIEW; không tick DoD/AC/DONE.** R1 xác minh backup/restore bytes/path set và hoàn thiện failure/check matrix đã duyệt; R2 xử lý own-key `__proto__` và LF-only metadata; R3 CLI relative arguments phải resolve từ repo root. Hiệu chỉnh Failed Attempts/phần chưa kiểm chứng theo transcript. Không revert focus song song, không mở lại task sync/style DONE.
- Review và prompt resume → check: `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-20-error-codes-result-r1\review.md`; evidence độc lập `nav-01` đến `nav-11` cùng thư mục. Baseline bàn giao vòng sửa: snapshot `2026-10-20-error-codes-result-r1c`, COMPLETE 1429 files / 32 test files, manifest SHA-256 `AB6A2228D7D473DEEA419D23CC8EE73EC65F8D2E00B3CC50E3E42634F897F03F`. Hai attempt r1/r1b không COMPLETE do thêm ảnh focus lúc capture, giữ nguyên không dùng làm baseline. Không có blocker ngoài quyền agent; sửa trong phạm vi đã duyệt.
