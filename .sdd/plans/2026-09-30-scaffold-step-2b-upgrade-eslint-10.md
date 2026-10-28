# [T-20260930-scaffold-step-2b-upgrade-eslint-10]: Nâng cấp ESLint lên 10.11.0 và @eslint/js lên 10.0.1 (exact)

**Status:** DONE
(agent triển khai dừng ở REVIEW; chỉ navigator tick DoD/AC và đặt DONE)
**Loại:** SHELL
**Spec:** không cần — SHELL (nâng cấp công cụ kiểm soát chất lượng mã nguồn scaffold)
**Session:**
- 2026-09-30 14:36 +07:00 (bản r1)
- 2026-09-30 20:11 +07:00 (bản r2)
- 2026-09-30 20:18 +07:00 (bản r3)
- 2026-09-30 20:26 +07:00 (bản r3 duyệt; IN PROGRESS)

---

## Thay đổi so với r2

Theo phản hồi review của navigator ngày 2026-09-30 cho bản r2, bản r3 cập nhật các điểm sau:
1. **Bảng đối chiếu migrate (Mục 3.B):**
   - Hàng 3 (`#config-lookup-from-file`): Sửa lại đúng nguyên văn hành vi: ESLint 10 tìm `eslint.config.*` bắt đầu từ thư mục của từng file được lint rồi đi lên (v9 tìm theo thư mục làm việc hiện tại). Repo chỉ có `eslint.config.mjs` ở gốc, không có config con trong `src/`, `scripts/`, nên kết quả như cũ.
   - Hàng 9 (`#stylish-formatter`): Sửa lại: chỉ đổi cách bật/tắt màu (`NO_COLOR`, `NODE_DISABLE_COLORS`, cờ `--color` / `--no-color`); nội dung thông báo lỗi không đổi. Bỏ câu "builder tự xử lý output".
   - Hàng 15 (`#scope-manager`): ScopeManager tuỳ biến phải tự resolve tham chiếu tới biến global khai báo trong code và có method `addGlobals(names: string[])`. Chạm tới parser tuỳ biến (`typescript-eslint` cho file `.ts`). Bỏ "getVariables", "globalReturn".
   - Hàng 16 (`#rule-context`): Các member bị loại bỏ là `context.getCwd()`, `getFilename()`, `getPhysicalFilename()`, `getSourceCode()`, `parserOptions`, `parserPath`. Bỏ các ví dụ `context.parserServices`, `context.getScope()`.
   - Hàng 17 (`#sourcecode-methods-removed`): Các method bị loại bỏ là `getTokenOrCommentBefore()`, `getTokenOrCommentAfter()`, `isSpaceBetweenTokens()`, `getJSDocComment()`. Bỏ `getComments()`, `getNodeByRangeIndex()`.
   - Kết luận các hàng 15–17: Không ghi "plugin đã cập nhật / đã hỗ trợ native" (vì chưa có nguồn). Ghi rõ: peer range của `typescript-eslint` và `angular-eslint` khai báo nhận `eslint ^10`; bằng chứng thật là lint chạy trên `.ts`, template (`.html` và inline) và `.mjs` ở các bước 6–16.
2. **Nhóm A (10 files):** Thêm import `@api/nav-ok-model` vào `core/nav-ok/nav-ok-core.ts`, `layout/nav-ok-layout.ts` và `features/nav-ok/nav-ok.ts` (ví dụ `import { apiValue } from '@api/nav-ok-model';` rồi dùng giá trị đó). Không cần tạo file đích trong `core/api/` vì lint không resolve module. Vẫn không có `shared` → `@api`. Sửa số lượng thành 10 files thật.
3. **Mục p06 & p07:** Chỉ khẳng định điều có log. `@eslint/js@10.0.1` đòi `eslint ^10` (log `p06-peer-eslint-js.txt`), nên không thể nâng riêng `@eslint/js`; phải nâng cả hai trong cùng một lệnh install. Bỏ nhận định "chỉ nâng eslint cũng xung đột peer" vì `@eslint/js@9.39.5` không khai báo `peerDependencies`. Đã chạy log `p07-dependencies-eslint.txt` qua wrapper ghi nhận `eslint@10.11.0` không phụ thuộc `@eslint/js`.
4. **Probe E:** Kỳ vọng chỉ ghi theo rule id và file (đúng 1 lỗi `no-unassigned-vars` ở `scripts/tmp-v10-probe.mjs`, EXIT_CODE=1). Không đoán trước câu thông báo hay vị trí dòng:cột; sẽ chép nguyên văn từ log sau khi chạy.
5. **Thứ tự thực hiện:** Đưa bước ghi danh sách thư mục baseline lên Bước 1 (`01-dirs-baseline.txt`), trước probe E (Bước 2) vì probe E là fixture đầu tiên được tạo trên đĩa. Đánh số lại liên tục toàn bộ 23 bước kiểm chứng.

---

## 1. Intent (WHAT + WHY, không phải HOW)

- **WHAT:** Nâng cấp gói `eslint` từ `9.39.5` lên `10.11.0` (exact) và gói `@eslint/js` từ `9.39.5` lên `10.0.1` (exact) trong `devDependencies` của `package.json` và `package-lock.json` thông qua wrapper `run-evidence.ps1`. Giữ nguyên toàn bộ các package khác: `angular-eslint@21.4.0`, `@angular-eslint/builder@21.4.0`, `typescript-eslint@8.71.0`, `prettier@3.9.9`.
- **WHY:** Loại bỏ cảnh báo deprecation `npm warn deprecated eslint@9.39.5` đã ghi nhận tại Log 01 của Bước 2 (ESLint v9.x đã chính thức hết hạn hỗ trợ EOL vào ngày 2026-08-06 theo trang chính thức [ESLint Version Support](https://eslint.org/version-support)). Toàn bộ các plugin và builder của Angular/TypeScript (`angular-eslint@21.4.0`, `@angular-eslint/builder@21.4.0`, `typescript-eslint@8.71.0`) đều đã công bố hỗ trợ peer dependency `eslint: ^8.57.0 || ^9.0.0 || ^10.0.0` (đã xác minh thực tế qua npm view và lưu log `p01`–`p03`).

---

## 2. Definition of Done của task

- [x] Gói `eslint` được nâng lên chính xác `10.11.0` và `@eslint/js` lên `10.0.1` trong `package.json` và `package-lock.json` qua lệnh `npm install --save-dev --save-exact eslint@10.11.0 @eslint/js@10.0.1`.
- [x] Log cài đặt qua wrapper không còn xuất hiện cảnh báo `npm warn deprecated eslint` và không có lỗi `ERESOLVE`. Không approve install script.
- [x] `npm ls eslint @eslint/js angular-eslint @angular-eslint/builder typescript-eslint` qua wrapper chạy đạt với exit code 0; cây dependencies chỉ có duy nhất một `eslint@10.11.0` (các nhánh khác deduped) và một `@eslint/js@10.0.1`.
- [x] Log `npx eslint --version` qua wrapper xác nhận phiên bản `v10.11.0`.
- [x] Xác nhận `ng lint` thực sự chạy ESLint 10 thông qua probe `scripts/tmp-v10-probe.mjs`:
  - Trước khi cài đặt ESLint 10: lint XANH (exit 0) vì `eslint:recommended` của ESLint 9 chưa có rule `no-unassigned-vars`.
  - Sau khi cài đặt ESLint 10: lint ĐỎ (exit 1) bắt đúng 1 lỗi `no-unassigned-vars` tại file `scripts/tmp-v10-probe.mjs`.
- [x] Toàn bộ mã nguồn hiện tại của dự án vượt qua `npm run lint` (`ng lint --max-warnings 0`) với 0 error, 0 warning.
- [x] Tái kiểm chứng 3 nhóm fixture Bước 2 (chép nguyên văn từ bộ lưu của navigator, không tự viết lại):
  - Fixture chính sách mã nguồn TS (`src/app/tmp-code-policy-fixture.ts`): đỏ (exit 1), đúng 8 lỗi trùng khớp 1-1 với Log 11 của Bước 2.
  - Fixture cấm inline disable (`src/app/tmp-inline-disable-fixture.ts`): đỏ (exit 1), `no-console` vẫn báo lỗi ở dòng 2 trùng khớp Log 12 của Bước 2.
  - Fixture 23 dòng import ranh giới kiến trúc (9 files): đỏ (exit 1), đúng 25 lỗi `no-restricted-imports` trùng khớp 1-1 với Log 13 của Bước 2.
- [x] Bổ sung và kiểm chứng các nhóm fixture mới:
  - **Nhóm A (Import hợp lệ giữa các tầng không bị chặn - 10 files):** `core`, `layout` và `feature` import `@core/*`, `@shared/*`, `@api/*`; import `./` trong cùng tầng; một `../` ở file lồng trong `core` và trong cùng một `feature`; `as const` -> lint XANH (exit 0).
  - **Nhóm B (Thư mục code sinh `core/api/**`):** File `src/app/core/api/tmp-generated.ts` chứa code vi phạm cú pháp/import được `ignores` bỏ qua -> lint XANH (exit 0). Thêm log đối chứng đặt ngoài `core/api/` -> lint ĐỎ (exit 1).
  - **Nhóm C1 (Template HTML ngoài thiếu alt):** `src/app/tmp-missing-alt.html` chứa `<img src="test.png" />` -> lint ĐỎ (exit 1, lỗi `@angular-eslint/template/alt-text`).
  - **Nhóm C2 (Template inline trong TS thiếu alt):** Component `src/app/tmp-inline-alt.ts` có template inline thiếu alt -> lint ĐỎ (exit 1, lỗi `@angular-eslint/template/alt-text`).
  - **Nhóm D (Script CLI dùng biến chưa khai báo):** Script `scripts/tmp-undef.mjs` dùng biến toàn cục chưa khai báo -> lint ĐỎ (exit 1, lỗi `no-undef`).
- [x] Toàn bộ fixture tạm và thư mục tạm được dọn sạch; log danh sách thư mục trong `src/` và `scripts/` sau dọn dẹp trùng khớp 100% với log trước khi tạo fixture (không để lại thư mục rỗng).
- [x] Không chạy `build`/`test` và không dừng lượt khi còn fixture trên đĩa.
- [x] Bộ kiểm tra nghiệm thu tổng thể chạy đạt đầy đủ qua wrapper:
  - `npm run build` (exit 0, 0 warning).
  - `npm run lint` (exit 0, 0 warning, 0 error).
  - `npm run format:check` (exit 0, toàn bộ file tuân thủ Prettier).
  - `npm test -- --watch=false` (exit 0, chép dòng tổng kết runner 3 test trong 1 file).
  - `npm run check:licenses` (exit 0, quét toàn bộ lockfile, ghi số package và loại license mới nếu có).

---

## 3. Khảo sát tiền-plan (Pre-plan Survey)

### A. Khảo sát Peer Dependencies và Engines (Đã chạy và lưu log tiền tố `p01`–`p07`)

Các lệnh khảo sát đã được thực hiện bằng wrapper `run-evidence.ps1` vào thư mục `.sdd/evidence/scaffold-step-2b-upgrade-eslint-10/`:

1. **`angular-eslint@21.4.0` peerDependencies:**
   - Lệnh: `npm view angular-eslint@21.4.0 peerDependencies`
   - Log: `.sdd/evidence/scaffold-step-2b-upgrade-eslint-10/p01-peer-angular-eslint.txt` (EXIT_CODE=0)
   - Kết quả:
     ```text
     {
       eslint: '^8.57.0 || ^9.0.0 || ^10.0.0',
       typescript: '*',
       '@angular/cli': '>= 21.0.0 < 22.0.0',
       'typescript-eslint': '^8.0.0'
     }
     ```
   - Đánh giá: Hỗ trợ chính thức `^10.0.0`. `eslint@10.11.0` thoả mãn hoàn toàn.

2. **`@angular-eslint/builder@21.4.0` peerDependencies:**
   - Lệnh: `npm view @angular-eslint/builder@21.4.0 peerDependencies`
   - Log: `.sdd/evidence/scaffold-step-2b-upgrade-eslint-10/p02-peer-angular-eslint-builder.txt` (EXIT_CODE=0)
   - Kết quả:
     ```text
     {
       eslint: '^8.57.0 || ^9.0.0 || ^10.0.0',
       typescript: '*',
       '@angular/cli': '>= 21.0.0 < 22.0.0'
     }
     ```
   - Đánh giá: Hỗ trợ chính thức `^10.0.0`. `eslint@10.11.0` thoả mãn hoàn toàn.

3. **`typescript-eslint@8.71.0` peerDependencies:**
   - Lệnh: `npm view typescript-eslint@8.71.0 peerDependencies`
   - Log: `.sdd/evidence/scaffold-step-2b-upgrade-eslint-10/p03-peer-typescript-eslint.txt` (EXIT_CODE=0)
   - Kết quả:
     ```text
     {
       eslint: '^8.57.0 || ^9.0.0 || ^10.0.0',
       typescript: '>=4.8.4 <6.1.0'
     }
     ```
   - Đánh giá: Hỗ trợ chính thức `^10.0.0`. `eslint@10.11.0` thoả mãn hoàn toàn.

4. **`eslint@10.11.0` engines:**
   - Lệnh: `npm view eslint@10.11.0 engines`
   - Log: `.sdd/evidence/scaffold-step-2b-upgrade-eslint-10/p04-engines-eslint.txt` (EXIT_CODE=0)
   - Kết quả: `{ node: '^20.19.0 || ^22.13.0 || >=24' }`
   - Đánh giá: Môi trường máy trạm chạy Node.js `v24.20.0` (đã ghi nhận từ Bước 1 và Bước 2), đáp ứng hoàn toàn điều kiện `>=24`.

5. **`@eslint/js@10.0.1` engines:**
   - Lệnh: `npm view @eslint/js@10.0.1 engines`
   - Log: `.sdd/evidence/scaffold-step-2b-upgrade-eslint-10/p05-engines-eslint-js.txt` (EXIT_CODE=0)
   - Kết quả: `{ node: '^20.19.0 || ^22.13.0 || >=24' }`
   - Đánh giá: Node.js `v24.20.0` đáp ứng hoàn toàn điều kiện `>=24`.

6. **`@eslint/js@10.0.1` peerDependencies:**
   - Lệnh: `npm view @eslint/js@10.0.1 peerDependencies`
   - Log: `.sdd/evidence/scaffold-step-2b-upgrade-eslint-10/p06-peer-eslint-js.txt` (EXIT_CODE=0)
   - Kết quả: `{ eslint: '^10.0.0' }`
   - Đánh giá: `@eslint/js@10.0.1` đòi `eslint: ^10.0.0`. Do đó không thể nâng riêng `@eslint/js` lên 10 khi chưa có eslint 10.

7. **`eslint@10.11.0` dependencies:**
   - Lệnh: `npm view eslint@10.11.0 dependencies`
   - Log: `.sdd/evidence/scaffold-step-2b-upgrade-eslint-10/p07-dependencies-eslint.txt` (EXIT_CODE=0)
   - Kết quả: Không có `@eslint/js` trong dependencies của `eslint@10.11.0`.
   - **Hệ quả kiến trúc:** `@eslint/js@10.0.1` đòi `eslint: ^10.0.0` (log `p06`), còn `eslint@10.11.0` không phụ thuộc vào `@eslint/js` (log `p07`). Vì vậy, không thể nâng riêng `@eslint/js@10.0.1` được; hai gói bắt buộc phải được nâng cấp đồng thời trong cùng một lệnh `npm install --save-dev --save-exact eslint@10.11.0 @eslint/js@10.0.1`.

---

### B. Đối chiếu Hướng dẫn Migrate Chính thức của ESLint v10

Nguồn tài liệu chính thức: [Migrate to ESLint v10.0.0](https://eslint.org/docs/latest/use/migrate-to-10.0.0)

Bảng đối chiếu toàn bộ 14 mục "Breaking changes for users" cùng 3 mục "Breaking changes for plugin developers" liên quan tới `typescript-eslint` và `angular-eslint` (sử dụng đúng anchor và nội dung chi tiết từ tài liệu chính thức):

| STT | Mục phá vỡ & Anchor chính thức | Link mục lục tài liệu | Tác động tới cấu hình dự án (`eslint.config.mjs`) & mã nguồn | Kết luận / Hành động |
| --- | --- | --- | --- | --- |
| 1 | **Drop Node.js < v20.19, v21, v23** | [#drop-old-node](https://eslint.org/docs/latest/use/migrate-to-10.0.0#drop-old-node) | Yêu cầu Node `^20.19.0 \|\| ^22.13.0 \|\| >=24`. Máy trạm chạy Node `v24.20.0`. | **Không ảnh hưởng**. Thoả mãn `>=24`. |
| 2 | **`eslint:recommended` has been updated** | [#eslint-recommended](https://eslint.org/docs/latest/use/migrate-to-10.0.0#eslint-recommended) | Thêm 3 rule mới: `no-unassigned-vars`, `no-useless-assignment`, `preserve-caught-error`. Object 3 (`src/**/*.ts`) và Object 12 (`scripts/**/*.mjs`) đều `extends: [eslint.configs.recommended]`. Codebase hiện tại không vi phạm 3 rule này. | **Không ảnh hưởng**. Dùng `no-unassigned-vars` làm probe E để chứng minh `ng lint` chạy ESLint 10 thật. |
| 3 | **New configuration file lookup algorithm** | [#config-lookup-from-file](https://eslint.org/docs/latest/use/migrate-to-10.0.0#config-lookup-from-file) | ESLint 10 tìm `eslint.config.*` bắt đầu từ thư mục của từng file được lint rồi đi lên (v9 tìm theo thư mục hiện tại). Repo chỉ có `eslint.config.mjs` ở gốc, không có config con trong `src/`, `scripts/`. | **Không ảnh hưởng**. Kết quả tìm file config như cũ. |
| 4 | **Old config format no longer supported** | [#remove-eslintrc](https://eslint.org/docs/latest/use/migrate-to-10.0.0#remove-eslintrc) | Loại bỏ hoàn toàn `.eslintrc*` và cờ `ESLINT_USE_FLAT_CONFIG=false`. Dự án sử dụng Flat Config từ đầu. | **Không ảnh hưởng**. |
| 5 | **JSX references are now tracked** | [#jsx-reference-tracking](https://eslint.org/docs/latest/use/migrate-to-10.0.0#jsx-reference-tracking) | Dự án Angular sử dụng TS và HTML template, không dùng cú pháp JSX. | **Không ảnh hưởng**. |
| 6 | **`eslint-env` comments are reported as errors** | [#eslint-env-comments](https://eslint.org/docs/latest/use/migrate-to-10.0.0#eslint-env-comments) | Cấm comment `/* eslint-env */`. Dự án khai báo globals tường minh qua `languageOptions.globals` trong `eslint.config.mjs`. | **Không ảnh hưởng**. Không có comment `/* eslint-env */` nào trong mã nguồn. |
| 7 | **Jiti < v2.2.0 are no longer supported** | [#drop-old-jiti](https://eslint.org/docs/latest/use/migrate-to-10.0.0#drop-old-jiti) | Dự án dùng Node 24 ESM native (`eslint.config.mjs`), không sử dụng jiti. | **Không ảnh hưởng**. |
| 8 | **POSIX character classes in glob patterns** | [#posix-character-classes](https://eslint.org/docs/latest/use/migrate-to-10.0.0#posix-character-classes) | Cấu hình không sử dụng POSIX character classes (như `[[:alpha:]]`) trong glob patterns. | **Không ảnh hưởng**. |
| 9 | **`stylish` formatter now uses native `styleText`** | [#stylish-formatter](https://eslint.org/docs/latest/use/migrate-to-10.0.0#stylish-formatter) | `stylish` formatter sử dụng `styleText` native của Node.js: chỉ đổi cách bật/tắt màu (`NO_COLOR`, `NODE_DISABLE_COLORS`, cờ `--color` / `--no-color`); nội dung thông báo lỗi không đổi. | **Không ảnh hưởng**. |
| 10 | **Deprecated options of the `radix` rule** | [#radix](https://eslint.org/docs/latest/use/migrate-to-10.0.0#radix) | Dự án không cấu hình rule `radix`. | **Không ảnh hưởng**. |
| 11 | **`no-shadow-restricted-names` reports `globalThis`** | [#no-shadow-restricted-names](https://eslint.org/docs/latest/use/migrate-to-10.0.0#no-shadow-restricted-names) | Codebase không khai báo biến nào tên `globalThis`. | **Không ảnh hưởng**. |
| 12 | **`func-names` schema is stricter** | [#func-names](https://eslint.org/docs/latest/use/migrate-to-10.0.0#func-names) | Dự án không cấu hình rule `func-names`. | **Không ảnh hưởng**. |
| 13 | **`allowConstructorFlags` of `no-invalid-regexp`** | [#no-invalid-regexp](https://eslint.org/docs/latest/use/migrate-to-10.0.0#no-invalid-regexp) | Dự án không cấu hình tuỳ chọn này. | **Không ảnh hưởng**. |
| 14 | **`name` property added to ESLint core configs** | [#eslint-config-name](https://eslint.org/docs/latest/use/migrate-to-10.0.0#eslint-config-name) | Configs từ `@eslint/js` có thêm thuộc tính `name`. Cấu hình mảng flat config nhận thuộc tính này bình thường. | **Không ảnh hưởng**. |
| 15 | **New requirements for `ScopeManager`** | [#scope-manager](https://eslint.org/docs/latest/use/migrate-to-10.0.0#scope-manager) | ScopeManager tuỳ biến phải tự resolve tham chiếu tới biến global khai báo trong code và có method `addGlobals(names)`. Chạm tới parser tuỳ biến (`typescript-eslint` cho file `.ts`). Peer range của `typescript-eslint` khai báo nhận `eslint ^10`. | Bằng chứng thật là lint chạy thành công trên `.ts` ở các bước 6–16. |
| 16 | **Removal of deprecated `context` members** | [#rule-context](https://eslint.org/docs/latest/use/migrate-to-10.0.0#rule-context) | Các member bị loại bỏ: `context.getCwd()`, `context.getFilename()`, `context.getPhysicalFilename()`, `context.getSourceCode()`, `context.parserOptions`, `context.parserPath`. Peer range của `angular-eslint` và `typescript-eslint` khai báo nhận `eslint ^10`. | Bằng chứng thật là lint chạy thành công trên `.ts` và template ở các bước 6–16. |
| 17 | **Removal of deprecated `SourceCode` methods** | [#sourcecode-methods-removed](https://eslint.org/docs/latest/use/migrate-to-10.0.0#sourcecode-methods-removed) | Các method bị loại bỏ: `getTokenOrCommentBefore()`, `getTokenOrCommentAfter()`, `isSpaceBetweenTokens()`, `getJSDocComment()`. Peer range của `angular-eslint` và `typescript-eslint` khai báo nhận `eslint ^10`. | Bằng chứng thật là lint chạy thành công trên `.ts` và template ở các bước 6–16. |

**Kết luận kỹ thuật:** ESLint 10.11.0 và @eslint/js 10.0.1 tương thích 100% với cấu hình hiện tại. **KHÔNG cần sửa bất kỳ dòng nào trong `eslint.config.mjs`**, không tắt/hạ mức rule, không thêm ignore.

---

## 4. Execution Plan — chờ duyệt trước khi code

Rule đã đọc: `.rules/angular.md`, `.rules/testing.md`, `ADR-FE-001`, `CLAUDE.md`, `AGENTS.md`.
Component PrimeNG đã tra MCP: N/A (bước chất lượng tooling, chưa tích hợp PrimeNG vào app).

| # | Bước | File tạo / sửa / xoá | Kiểm chứng / Lệnh wrapper | Ghi chú & Exit code dự kiến |
| --- | --- | --- | --- | --- |
| 1 | Ghi danh sách thư mục baseline trước fixture | Không đổi | `powershell.exe -NoProfile -Command "Get-ChildItem -Directory -Recurse src, scripts \| ForEach-Object { $_.FullName.Replace((Get-Location).Path + [IO.Path]::DirectorySeparatorChar, '') } \| Sort-Object"` | Log `01-dirs-baseline.txt`. EXIT_CODE=0. Lưu cấu trúc thư mục gốc sạch trước khi tạo bất kỳ fixture nào. |
| 2 | Tạo probe ESLint 10 trước install & kiểm tra xanh | Tạo tạm: `scripts/tmp-v10-probe.mjs` (2 dòng: `let neverAssigned; console.log(neverAssigned);`). Xoá ngay sau lệnh. | `npm.cmd run lint` | Log `02-v10-probe-before-install-green.txt`. EXIT_CODE=0 (ESLint 9 recommended chưa có `no-unassigned-vars`). |
| 3 | Cài đặt `eslint@10.11.0` và `@eslint/js@10.0.1` exact | Sửa: `package.json`, `package-lock.json` | `npm.cmd install --save-dev --save-exact eslint@10.11.0 @eslint/js@10.0.1` | Log `03-install-eslint-10.txt`. EXIT_CODE=0. Không có `npm warn deprecated eslint`, không có `ERESOLVE`. |
| 4 | Kiểm tra phiên bản eslint CLI | Không đổi | `npx.cmd eslint --version` | Log `04-eslint-version.txt`. EXIT_CODE=0. In ra `v10.11.0`. |
| 5 | Kiểm tra cây phụ thuộc | Không đổi | `npm.cmd ls eslint @eslint/js angular-eslint @angular-eslint/builder typescript-eslint` | Log `05-npm-ls.txt`. EXIT_CODE=0. Cây chỉ có duy nhất 1 `eslint@10.11.0` (các nhánh khác deduped) và 1 `@eslint/js@10.0.1`. |
| 6 | Kiểm tra lint nền dự án hiện tại | Không đổi | `npm.cmd run lint` | Log `06-lint-baseline-green.txt`. EXIT_CODE=0. 0 errors, 0 warnings. |
| 7 | Tạo probe ESLint 10 sau install & kiểm tra đỏ | Tạo tạm: `scripts/tmp-v10-probe.mjs` (y như bước 2). Xoá ngay sau lệnh. | `npm.cmd run lint` | Log `07-v10-probe-after-install-red.txt`. EXIT_CODE=1. Đỏ đúng 1 lỗi `no-unassigned-vars` tại `scripts/tmp-v10-probe.mjs` (chứng minh ESLint 10 chạy thật). |
| 8 | Tái kiểm chứng Fixture chính sách mã nguồn TS (Bước 2) | Chép từ navigator: `step2-code-policy/src/app/tmp-code-policy-fixture.ts`. Xoá ngay sau lệnh. | `npm.cmd run lint` | Log `08-lint-red-step2-code-policy.txt`. EXIT_CODE=1. Bắt đủ 8 lỗi trùng khớp 1-1 với Log 11 của Bước 2. |
| 9 | Tái kiểm chứng Fixture cấm inline disable (Bước 2) | Chép từ navigator: `step2-inline-disable/src/app/tmp-inline-disable-fixture.ts`. Xoá ngay sau lệnh. | `npm.cmd run lint` | Log `09-lint-red-step2-inline-disable.txt`. EXIT_CODE=1. `no-console` vẫn báo lỗi ở dòng 2 trùng khớp Log 12 Bước 2. |
| 10 | Tái kiểm chứng Fixture 23 dòng import ranh giới (Bước 2) | Chép 9 file từ navigator: `step2-boundary/`. Xoá 9 file và thư mục tạm ngay sau lệnh. | `npm.cmd run lint` | Log `10-lint-red-step2-boundary-23-imports.txt`. EXIT_CODE=1. Bắt đủ 25 lỗi `no-restricted-imports` trùng khớp 1-1 Log 13. |
| 11 | Bổ sung Fixture Nhóm A: Import hợp lệ giữa các tầng không bị chặn | Tạo 10 file tạm probe: core, layout, feature import `@core/*`, `@shared/*`, `@api/*`, `./`, `../` lồng, `as const`. Bỏ shared → `@api/*`. Xoá 10 files và thư mục tạm ngay sau lệnh. | `npm.cmd run lint` | Log `11-lint-green-fixture-allowed-imports.txt`. EXIT_CODE=0. Toàn bộ import hợp lệ không bị chặn nhầm. |
| 12 | Bổ sung Fixture Nhóm B1: File trong `core/api/` được bỏ qua (`ignores`) | Tạo tạm: `src/app/core/api/tmp-generated.ts` chứa code vi phạm cú pháp/import. Xoá ngay sau lệnh. | `npm.cmd run lint` | Log `12-lint-green-fixture-core-api-ignored.txt`. EXIT_CODE=0. Code sinh được bỏ qua hoàn toàn. |
| 13 | Bổ sung Fixture Nhóm B2: Đối chứng cùng nội dung ngoài `core/api/` bị bắt | Tạo tạm: `src/app/tmp-not-ignored.ts` cùng nội dung như B1. Xoá ngay sau lệnh. | `npm.cmd run lint` | Log `13-lint-red-fixture-core-api-control.txt`. EXIT_CODE=1. Bắt các lỗi vi phạm syntax/import. |
| 14 | Bổ sung Fixture Nhóm C1: Template HTML ngoài thiếu `alt` | Tạo tạm: `src/app/tmp-missing-alt.html` chứa `<img src="test.png" />`. Xoá ngay sau lệnh. | `npm.cmd run lint` | Log `14-lint-red-fixture-template-missing-alt.txt`. EXIT_CODE=1. Lỗi `@angular-eslint/template/alt-text`. |
| 15 | Bổ sung Fixture Nhóm C2: Template inline trong TS thiếu `alt` | Tạo tạm: `src/app/tmp-inline-alt.ts` component TS có template inline thiếu alt. Xoá ngay sau lệnh. | `npm.cmd run lint` | Log `15-lint-red-fixture-inline-template-missing-alt.txt`. EXIT_CODE=1. Lỗi `@angular-eslint/template/alt-text`. |
| 16 | Bổ sung Fixture Nhóm D: Script CLI dùng biến chưa khai báo | Tạo tạm: `scripts/tmp-undef.mjs` chứa `export const leaked = undefinedGlobal;`. Xoá ngay sau lệnh. | `npm.cmd run lint` | Log `16-lint-red-fixture-script-undef.txt`. EXIT_CODE=1. Lỗi `no-undef`. |
| 17 | Kiểm tra danh sách thư mục sau dọn dẹp | Không đổi | `powershell.exe -NoProfile -Command "Get-ChildItem -Directory -Recurse src, scripts \| ForEach-Object { $_.FullName.Replace((Get-Location).Path + [IO.Path]::DirectorySeparatorChar, '') } \| Sort-Object"` | Log `17-dirs-after-cleanup.txt`. EXIT_CODE=0. Phải trùng khớp 100% với `01-dirs-baseline.txt`. |
| 18 | Kiểm tra khôi phục lint nền sạch | Không đổi | `npm.cmd run lint` | Log `18-lint-green-restored.txt`. EXIT_CODE=0. 0 errors, 0 warnings. |
| 19 | Kiểm chứng build tổng thể | Không đổi | `npm.cmd run build` | Log `19-final-build.txt`. EXIT_CODE=0. 0 warnings, 0 errors. |
| 20 | Kiểm chứng lint tổng thể | Không đổi | `npm.cmd run lint` | Log `20-final-lint.txt`. EXIT_CODE=0. 0 errors, 0 warnings. |
| 21 | Kiểm chứng format code tổng thể | Không đổi | `npm.cmd run format:check` | Log `21-final-format-check.txt`. EXIT_CODE=0. Toàn bộ file tuân thủ Prettier. |
| 22 | Kiểm chứng unit test tổng thể | Không đổi | `npm.cmd test -- --watch=false` | Log `22-final-test.txt`. EXIT_CODE=0. Chép dòng tổng kết (3 test trong 1 file). |
| 23 | Kiểm chứng license baseline | Không đổi | `npm.cmd run check:licenses` | Log `23-final-check-licenses.txt`. EXIT_CODE=0. Ghi số package quét và loại license mới nếu có. |

---

### Files thực tế tạo / sửa / không đụng tới

- **File sửa chính thức:**
  - `package.json` (cập nhật version `eslint` thành `10.11.0`, `@eslint/js` thành `10.0.1`).
  - `package-lock.json` (sinh bởi npm install, ghi nhận version thực tế và cây transitive).
- **Files KHÔNG đụng tới:**
  - `eslint.config.mjs` (giữ nguyên hoàn toàn, không thay đổi cú pháp, không hạ mức rule, không thêm ignore).
  - `.sdd/rfcs/ADR-FE-001-ghim-angular-21-va-primeng-21-mit.md` (không sửa; dành riêng cho navigator sau khi DONE theo `AGENTS.md:128`).
  - `angular.json`, `tsconfig.json`, `tsconfig.app.json`, `tsconfig.spec.json`.
  - `scripts/check-licenses.mjs`.
  - Toàn bộ mã nguồn thực tế của ứng dụng (`src/main.ts`, `src/app/app.ts`, `src/app/app.config.ts`, `src/app/app.routes.ts`, `src/app/app.spec.ts`).
- **File tạm phục vụ kiểm chứng (được tạo, chạy lint riêng lẻ và xoá sạch ngay sau mỗi bước):**
  - Bước 2 & Bước 7: `scripts/tmp-v10-probe.mjs`
  - Bước 8: `src/app/tmp-code-policy-fixture.ts`
  - Bước 9: `src/app/tmp-inline-disable-fixture.ts`
  - Bước 10: `src/app/tmp-root.ts`, `src/app/core/tmp-core.ts`, `src/app/core/sub/tmp.ts`, `src/app/features/feat-a/feat-a.ts`, `src/app/features/feat-a/sub/sub.ts`, `src/app/layout/tmp-layout.ts`, `src/app/layout/sub/tmp.ts`, `src/app/shared/tmp-shared.ts`, `src/app/shared/sub/tmp.ts`
  - Bước 11 (Nhóm A - đúng 10 files):
    1. `src/app/nav-const.ts`
    2. `src/app/shared/nav-ok-shared-const.ts`
    3. `src/app/shared/nav-ok-shared.ts`
    4. `src/app/core/nav-ok-core-root.ts`
    5. `src/app/core/nav-ok/nav-ok-local.ts`
    6. `src/app/core/nav-ok/nav-ok-core.ts`
    7. `src/app/layout/nav-ok-layout.ts`
    8. `src/app/features/nav-ok/nav-ok-helper.ts`
    9. `src/app/features/nav-ok/sub/nav-ok-sub.ts`
    10. `src/app/features/nav-ok/nav-ok.ts`
  - Bước 12: `src/app/core/api/tmp-generated.ts`
  - Bước 13: `src/app/tmp-not-ignored.ts`
  - Bước 14: `src/app/tmp-missing-alt.html`
  - Bước 15: `src/app/tmp-inline-alt.ts`
  - Bước 16: `scripts/tmp-undef.mjs`

---

### Chi tiết các Fixtures kiểm chứng

#### 1. Probe chứng minh ng lint chạy ESLint 10 thật (Bước 2 & Bước 7)
Tạo file `scripts/tmp-v10-probe.mjs`:
```javascript
let neverAssigned;
console.log(neverAssigned);
```
- **Trước khi cài đặt ESLint 10 (Bước 2):** `npm run lint` cho kết quả **XANH (EXIT_CODE=0)** vì bộ `eslint:recommended` của ESLint 9 chưa có rule `no-unassigned-vars`. Xoá file sau khi chạy.
- **Sau khi cài đặt ESLint 10 (Bước 7):** `npm run lint` cho kết quả **ĐỎ (EXIT_CODE=1)** báo đúng 1 lỗi `no-unassigned-vars` tại file `scripts/tmp-v10-probe.mjs`. Chi tiết dòng:cột và thông báo lỗi sẽ được chép nguyên văn từ file log sau khi chạy. Xoá file sau khi chạy.

#### 2. Tái kiểm chứng 3 nhóm Fixture Bước 2 (Chép nguyên văn từ Navigator)
Chép nguyên bản từ `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\fixtures\lint-probes\`:
- **Chính sách mã nguồn TS (`step2-code-policy\src\app\tmp-code-policy-fixture.ts`):**
  ```typescript
  // @ts-ignore
  const ignored = 1;

  // @ts-expect-error
  const expected = 2;

  console.log('test');

  export const a: any = 1;

  export const b = 'text' as string;

  const c: string | null = null;
  export const d = c!;
  ```
  *Kỳ vọng:* Bắt đủ 8 lỗi tương ứng `ban-ts-comment` (1:1, 4:1), `no-unused-vars` (2:7, 5:7), `no-console` (7:1), `no-explicit-any` (9:17), `consistent-type-assertions` (11:18), `no-non-null-assertion` (14:18) trùng khớp 1-1 với Log 11 của Bước 2.
- **Cấm inline disable (`step2-inline-disable\src\app\tmp-inline-disable-fixture.ts`):**
  ```typescript
  // eslint-disable-next-line no-console
  console.log('attempt-bypass');
  ```
  *Kỳ vọng:* Bắt lỗi do `no-console` vẫn báo ở dòng 2 (2:1 error Unexpected console statement no-console), chứng minh comment tắt luật vô hiệu; cảnh báo `noInlineConfig` ở dòng 1 xuất hiện hợp lệ trùng khớp Log 12 của Bước 2.
- **23 dòng import vi phạm ranh giới kiến trúc (`step2-boundary/` gồm 9 files):**
  - Chép đúng 9 file: `src/app/tmp-root.ts`, `src/app/core/tmp-core.ts`, `src/app/core/sub/tmp.ts`, `src/app/features/feat-a/feat-a.ts`, `src/app/features/feat-a/sub/sub.ts`, `src/app/layout/tmp-layout.ts`, `src/app/layout/sub/tmp.ts`, `src/app/shared/tmp-shared.ts`, `src/app/shared/sub/tmp.ts`.
  *Kỳ vọng:* Bắt đủ đúng 25 lỗi `no-restricted-imports` trên 23 dòng import trùng khớp 1-1 với Log 13 của Bước 2.

#### 3. Các nhóm Fixture bổ sung mới (Bước 11 – Bước 16)
- **Nhóm A: Import hợp lệ giữa các tầng không bị chặn (Bước 11 - đúng 10 files):**
  - `src/app/nav-const.ts`:
    ```typescript
    export const NAV_ROLES = ['Admin', 'Customer'] as const;
    ```
  - `src/app/shared/nav-ok-shared-const.ts`:
    ```typescript
    export const constValue = 3;
    ```
  - `src/app/shared/nav-ok-shared.ts` (không import `@api`):
    ```typescript
    import { constValue } from './nav-ok-shared-const';
    export const sharedValue = constValue;
    ```
  - `src/app/core/nav-ok-core-root.ts`:
    ```typescript
    import { sharedValue } from '@shared/nav-ok-shared';
    import { local } from './nav-ok/nav-ok-local';
    export const other = [sharedValue, local];
    ```
  - `src/app/core/nav-ok/nav-ok-local.ts`:
    ```typescript
    export const local = 2;
    ```
  - `src/app/core/nav-ok/nav-ok-core.ts` (thêm import `@api/nav-ok-model`):
    ```typescript
    import { sharedValue } from '@shared/nav-ok-shared';
    import { apiValue } from '@api/nav-ok-model';
    import { other } from '../nav-ok-core-root';
    export const coreValue = [sharedValue, apiValue, other];
    ```
  - `src/app/layout/nav-ok-layout.ts` (thêm import `@api/nav-ok-model`):
    ```typescript
    import { coreValue } from '@core/nav-ok/nav-ok-core';
    import { sharedValue } from '@shared/nav-ok-shared';
    import { apiValue } from '@api/nav-ok-model';
    export const layoutValue = [coreValue, sharedValue, apiValue];
    ```
  - `src/app/features/nav-ok/nav-ok-helper.ts`:
    ```typescript
    export const helper = 1;
    ```
  - `src/app/features/nav-ok/sub/nav-ok-sub.ts`:
    ```typescript
    import { helper } from '../nav-ok-helper';
    export const subValue = helper;
    ```
  - `src/app/features/nav-ok/nav-ok.ts` (thêm import `@api/nav-ok-model`):
    ```typescript
    import { coreValue } from '@core/nav-ok/nav-ok-core';
    import { sharedValue } from '@shared/nav-ok-shared';
    import { subValue } from './sub/nav-ok-sub';
    import { apiValue } from '@api/nav-ok-model';
    export const featureRoutes = [coreValue, sharedValue, subValue, apiValue];
    ```
  *Lưu ý:* Không cần tạo file đích trong `core/api/` vì lint không resolve module. Vẫn không có `shared` → `@api`.
  *Kỳ vọng:* `npm run lint` cho kết quả **XANH (EXIT_CODE=0)**.

- **Nhóm B: Code sinh trong `core/api/` được bỏ qua & đối chứng (Bước 12 & 13):**
  - B1 (Bỏ qua - Xanh): `src/app/core/api/tmp-generated.ts`:
    ```typescript
    export const apiValue: any = console.log('generated');
    ```
    *Kỳ vọng:* `npm run lint` cho kết quả **XANH (EXIT_CODE=0)**.
  - B2 (Đối chứng - Đỏ): `src/app/tmp-not-ignored.ts` cùng nội dung:
    ```typescript
    export const apiValue: any = console.log('generated');
    ```
    *Kỳ vọng:* `npm run lint` cho kết quả **ĐỎ (EXIT_CODE=1)** báo lỗi `no-explicit-any` và `no-console`.

- **Nhóm C1: Template HTML ngoài thiếu `alt` (Bước 14):**
  - `src/app/tmp-missing-alt.html`:
    ```html
    <img src="test.png" />
    ```
  *Kỳ vọng:* `npm run lint` cho kết quả **ĐỎ (EXIT_CODE=1)** báo lỗi `@angular-eslint/template/alt-text`.

- **Nhóm C2: Template inline trong component TS thiếu `alt` (Bước 15):**
  - `src/app/tmp-inline-alt.ts`:
    ```typescript
    import { Component } from '@angular/core';

    @Component({
      selector: 'app-tmp-inline-alt',
      template: '<img src="test.png">',
    })
    export class TmpInlineAlt {}
    ```
  *Kỳ vọng:* `npm run lint` cho kết quả **ĐỎ (EXIT_CODE=1)** báo lỗi `@angular-eslint/template/alt-text`.

- **Nhóm D: Script CLI dùng biến chưa khai báo (Bước 16):**
  - `scripts/tmp-undef.mjs`:
    ```javascript
    export const leaked = undefinedGlobal;
    ```
  *Kỳ vọng:* `npm run lint` cho kết quả **ĐỎ (EXIT_CODE=1)** báo lỗi `no-undef`.

---

### Rủi ro và Giả định

- **Rủi ro:** `npm install` có thể cập nhật các gói transitive khác hoặc sinh cảnh báo bất thường trong `package-lock.json`.
  - *Biện pháp:* Dùng cờ `--save-exact`, chỉ định đích danh `eslint@10.11.0` và `@eslint/js@10.0.1`. Kiểm tra log install không có ERESOLVE và không có deprecation warning. Chạy `npm run check:licenses` để đảm bảo 0 vi phạm baseline.
- **Giả định:** Node.js môi trường `v24.20.0` đáp ứng engine của ESLint 10 (`>=24`). Các plugin Angular/TypeScript ESLint khai báo nhận `eslint ^10` ở peerDependencies.

---

## 5. Cổng review và duyệt (navigator + người dùng)

- Navigator review: **đủ điều kiện trình duyệt** (2026-09-30). r1 (`4387B219…`) trả lại: agent định sửa ADR-FE-001; ngày EOL,
  anchor và hàng "Core rules changes" không có nguồn; ghi sai `eslint:recommended` chỉ áp cho scripts; thiếu peer
  `@eslint/js`; fixture Bước 2 bị viết lại khác bản cũ; không dọn fixture giữa các lần chạy. r2 (`5BEBD120…`) trả lại: hàng
  3, 15–17 bảng migrate tự suy (chỉ đọc mục lục); nhóm A thiếu `@api/*`; câu "chỉ nâng eslint cũng xung đột peer" sai. r3 sửa đủ.
- Snapshot navigator **trước approval**: `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\snapshots\2026-09-30-step2b-plan-r3`
  — COMPLETE, MANIFEST_SHA256 `EA438E827A275F88415D93E090D34D7D60EC618D66B4B7F1A015219D6BC9B7C6`
- SHA-256 file plan nằm trong snapshot: `E40A091A4375FDAC337BDBF6B3AA2C9CE6CA8941837B59B9EEF1CA8C30E1FD4F`
  (output của `review-diff.ps1`; navigator đối chiếu lại lúc 2026-09-30 20:23 +07:00: vẫn đúng hash này)
- Người dùng duyệt: "Duyệt" — trong phiên navigator FE, 2026-09-30 20:23 +07:00, cho đúng bản plan có SHA-256 trên, kèm
  3 làm rõ khi chạy dưới đây. Navigator ghi mục này và đổi Status sang APPROVED.
- Phạm vi quyết định được duyệt:
  - Cài devDependencies exact `eslint@10.11.0`, `@eslint/js@10.0.1` bằng một lệnh wrapper ở bước 3; lệch version, lỗi peer
    hoặc `ERESOLVE` → dừng.
  - Giữ nguyên `angular-eslint@21.4.0`, `@angular-eslint/builder@21.4.0`, `typescript-eslint@8.71.0`, `prettier@3.9.9`.
  - Giữ nguyên hoàn toàn `eslint.config.mjs`, không hạ mức rule, không thêm ignore.
  - Không sửa `ADR-FE-001` (dành riêng cho navigator sau khi DONE).
  - Chỉ sửa `package.json`, `package-lock.json`; fixture tạm và 23 log theo mục 4 và "Chi tiết các Fixtures". Ngoài phạm vi
    (package, file, rule khác): dừng, ghi Issues, quay lại review.
- **3 làm rõ khi chạy (người dùng duyệt cùng plan):**
  1. Nhóm B (log 12, 13): tiêu chí theo mục "Chi tiết các Fixtures". Log 12 không có thông báo nào từ
     `src/app/core/api/tmp-generated.ts`; log 13 báo đúng `@typescript-eslint/no-explicit-any` và `no-console` ở
     `src/app/tmp-not-ignored.ts`. Chữ "vi phạm cú pháp/import" ở DoD và bảng mục 4 chỉ là mô tả lỏng, không phải tiêu chí.
  2. Log 01 và 17: đoạn script sau `-Command` truyền nguyên văn qua `-CommandArgs` (đặt trong nháy đơn ở PowerShell ngoài để
     `$_` không bị thay); `ARG[2]` trong log phải đúng đoạn script đó. Chạy lỗi thì chạy lại với tên log mới, không ghi đè.
  3. Log nào lệch kỳ vọng — kể cả log 02 (probe trước install) không xanh, hay log 08–10 khác dòng lỗi của log 11–13 Bước 2 —
     thì dừng, ghi Issues, không chạy bước sau, không sửa config.

---

## 6. Tiến độ

- [x] Bước 1 — Ghi danh sách thư mục baseline trước khi tạo bất kỳ fixture nào (`01-dirs-baseline.txt`).
- [x] Bước 2 — Kiểm tra probe ESLint 10 trước install xanh (`02-v10-probe-before-install-green.txt`).
- [x] Bước 3 — Cài đặt `eslint@10.11.0` và `@eslint/js@10.0.1` exact qua wrapper (`03-install-eslint-10.txt`).
- [x] Bước 4 — Kiểm tra phiên bản eslint CLI (`04-eslint-version.txt`).
- [x] Bước 5 — Kiểm tra `npm ls` không lỗi peer (`05-npm-ls.txt`).
- [x] Bước 6 — Kiểm tra lint nền dự án hiện tại xanh (`06-lint-baseline-green.txt`).
- [x] Bước 7 — Kiểm tra probe ESLint 10 sau install đỏ đúng lỗi no-unassigned-vars (`07-v10-probe-after-install-red.txt`).
- [x] Bước 8 — Tái kiểm chứng fixture chính sách mã nguồn TS đỏ 8 lỗi trùng Log 11 (`08-lint-red-step2-code-policy.txt`).
- [x] Bước 9 — Tái kiểm chứng fixture cấm inline disable đỏ no-console dòng 2 trùng Log 12 (`09-lint-red-step2-inline-disable.txt`).
- [x] Bước 10 — Tái kiểm chứng fixture 23 dòng import ranh giới đỏ đủ 25 lỗi trùng Log 13 (`10-lint-red-step2-boundary-23-imports.txt`).
- [x] Bước 11 — Bổ sung fixture Nhóm A (Allowed imports - 10 files) kiểm tra lint xanh (`11-lint-green-fixture-allowed-imports.txt`).
- [x] Bước 12 — Bổ sung fixture Nhóm B1 (Core API ignored) kiểm tra lint xanh (`12-lint-green-fixture-core-api-ignored.txt`).
- [x] Bước 13 — Bổ sung fixture Nhóm B2 (Core API đối chứng ngoài core/api) kiểm tra lint đỏ (`13-lint-red-fixture-core-api-control.txt`).
- [x] Bước 14 — Bổ sung fixture Nhóm C1 (Template HTML thiếu alt) kiểm tra lint đỏ (`14-lint-red-fixture-template-missing-alt.txt`).
- [x] Bước 15 — Bổ sung fixture Nhóm C2 (Template inline thiếu alt) kiểm tra lint đỏ (`15-lint-red-fixture-inline-template-missing-alt.txt`).
- [x] Bước 16 — Bổ sung fixture Nhóm D (Script dùng biến undef) kiểm tra lint đỏ (`16-lint-red-fixture-script-undef.txt`).
- [x] Bước 17 — Ghi danh sách thư mục sau dọn dẹp và đối chiếu trùng khớp 100% với baseline (`17-dirs-after-cleanup.txt`).
- [x] Bước 18 — Kiểm tra khôi phục lint nền sạch xanh (`18-lint-green-restored.txt`).
- [x] Bước 19 — Kiểm tra build cuối xanh 0 warning (`19-final-build.txt`).
- [x] Bước 20 — Kiểm tra lint cuối xanh 0 error 0 warning (`20-final-lint.txt`).
- [x] Bước 21 — Kiểm tra format cuối xanh (`21-final-format-check.txt`).
- [x] Bước 22 — Kiểm tra unit test cuối xanh chép dòng tổng kết (`22-final-test.txt`).
- [x] Bước 23 — Kiểm tra license baseline cuối xanh ghi số package và license mới (`23-final-check-licenses.txt`).

---

## 7. Issues Encountered

- [Chưa có issue nào phát sinh trong giai đoạn lập plan.]

---

## 8. Yêu cầu gửi backend (nếu có)

- Không có — task thuộc phạm vi SHELL tooling FE.

---

## 9. Failed Attempts (không xoá — tránh thử lại cách đã hỏng)

- Chưa có.

---

## 10. Rollback Point

- Repo chưa git theo lựa chọn của người dùng. Rollback hoàn toàn dựa trên snapshot của navigator trước approval (`2026-09-30-step2-done`).
- Nếu gặp lỗi chặn trong quá trình thực hiện: dừng lại ngay lập tức, ghi nhận vào Issues Encountered; tuyệt đối không tự ý rollback và không tự ý sửa `eslint.config.mjs`.
- Nếu người dùng quyết định rollback: chép lại `package.json` và `package-lock.json` từ snapshot navigator `2026-09-30-step2-done` rồi chạy lệnh `npm ci`. Tuyệt đối không cài lại bản 9 bằng lệnh `npm install`.

---

## 11. Kết quả cuối

### A. Danh sách file đã đổi chính thức
- `package.json`: cập nhật `eslint` thành `10.11.0`, `@eslint/js` thành `10.0.1` trong `devDependencies`.
- `package-lock.json`: cập nhật lockfile cho `eslint@10.11.0`, `@eslint/js@10.0.1` và cây phụ thuộc tương ứng.
- **Không đổi:** `eslint.config.mjs` giữ nguyên 100%, không sửa rule, không sửa severity, không thêm ignore.
- **Không đổi:** Toàn bộ file mã nguồn ứng dụng, script, config Angular/TS không bị thay đổi. Toàn bộ fixture và thư mục tạm đã được dọn sạch hoàn toàn (đối chiếu baseline thư mục trùng 100%).

---

### B. Bảng tổng hợp 23 log kiểm chứng

| # | Tên log | Lệnh thực thi | Exit Code | Kết quả chép từ log |
|---|---|---|---|---|
| 01 | `01-dirs-baseline.txt` | `powershell.exe -NoProfile -Command "Get-ChildItem -Directory -Recurse src, scripts \| ForEach-Object { $_.FullName.Replace((Get-Location).Path + [IO.Path]::DirectorySeparatorChar, '') } \| Sort-Object"` | 0 | `src\app` |
| 02 | `02-v10-probe-before-install-green.txt` | `npm.cmd run lint` | 0 | `All files pass linting.` |
| 03 | `03-install-eslint-10.txt` | `npm.cmd install --save-dev --save-exact eslint@10.11.0 @eslint/js@10.0.1` | 0 | `added 9 packages, removed 28 packages, changed 13 packages, and audited 569 packages in 4s`<br>`found 0 vulnerabilities`<br>Không có `npm warn deprecated eslint`, không có `ERESOLVE`. |
| 04 | `04-eslint-version.txt` | `npx.cmd eslint --version` | 0 | `v10.11.0` |
| 05 | `05-npm-ls.txt` | `npm.cmd ls eslint @eslint/js angular-eslint @angular-eslint/builder typescript-eslint` | 0 | Cây phụ thuộc sạch: duy nhất một `eslint@10.11.0` (các nhánh khác deduped) và một `@eslint/js@10.0.1`. |
| 06 | `06-lint-baseline-green.txt` | `npm.cmd run lint` | 0 | `All files pass linting.` (0 errors, 0 warnings) |
| 07 | `07-v10-probe-after-install-red.txt` | `npm.cmd run lint` | 1 | `scripts/tmp-v10-probe.mjs:1:5 error 'neverAssigned' is always 'undefined' because it's never assigned no-unassigned-vars`<br>`✖ 1 problem (1 error, 0 warnings)` |
| 08 | `08-lint-red-step2-code-policy.txt` | `npm.cmd run lint` | 1 | `src/app/tmp-code-policy-fixture.ts`<br>`✖ 8 problems (8 errors, 0 warnings)` (trùng khớp 100% Log 11 Bước 2) |
| 09 | `09-lint-red-step2-inline-disable.txt` | `npm.cmd run lint` | 1 | `src/app/tmp-inline-disable-fixture.ts`<br>`1:1 warning '// eslint-disable-next-line no-console' has no effect because you have 'noInlineConfig' setting in your config`<br>`2:1 error Unexpected console statement no-console`<br>`✖ 2 problems (1 error, 1 warning)` (trùng khớp 100% Log 12 Bước 2) |
| 10 | `10-lint-red-step2-boundary-23-imports.txt` | `npm.cmd run lint` | 1 | 9 files vi phạm ranh giới kiến trúc:<br>`✖ 25 problems (25 errors, 0 warnings)` lỗi `no-restricted-imports` (trùng khớp 100% Log 13 Bước 2) |
| 11 | `11-lint-green-fixture-allowed-imports.txt` | `npm.cmd run lint` | 0 | `All files pass linting.` (Nhóm A - 10 files import hợp lệ giữa các tầng không bị chặn) |
| 12 | `12-lint-green-fixture-core-api-ignored.txt` | `npm.cmd run lint` | 0 | `All files pass linting.` (Nhóm B1 - `src/app/core/api/tmp-generated.ts` được bỏ qua hoàn toàn) |
| 13 | `13-lint-red-fixture-core-api-control.txt` | `npm.cmd run lint` | 1 | `src/app/tmp-not-ignored.ts`<br>`1:24 error Unexpected any. Specify a different type @typescript-eslint/no-explicit-any`<br>`1:30 error Unexpected console statement no-console`<br>`✖ 2 problems (2 errors, 0 warnings)` |
| 14 | `14-lint-red-fixture-template-missing-alt.txt` | `npm.cmd run lint` | 1 | `src/app/tmp-missing-alt.html`<br>`1:1 error <img/> element must have a text alternative @angular-eslint/template/alt-text`<br>`✖ 1 problem (1 error, 0 warnings)` |
| 15 | `15-lint-red-fixture-inline-template-missing-alt.txt` | `npm.cmd run lint` | 1 | `src/app/tmp-inline-alt.ts`<br>`5:14 error <img/> element must have a text alternative @angular-eslint/template/alt-text`<br>`✖ 1 problem (1 error, 0 warnings)` |
| 16 | `16-lint-red-fixture-script-undef.txt` | `npm.cmd run lint` | 1 | `scripts/tmp-undef.mjs`<br>`1:23 error 'undefinedGlobal' is not defined no-undef`<br>`✖ 1 problem (1 error, 0 warnings)` |
| 17 | `17-dirs-after-cleanup.txt` | `powershell.exe -NoProfile -Command "Get-ChildItem -Directory -Recurse src, scripts \| ForEach-Object { $_.FullName.Replace((Get-Location).Path + [IO.Path]::DirectorySeparatorChar, '') } \| Sort-Object"` | 0 | `src\app` (trùng khớp 100% với baseline `01-dirs-baseline.txt`) |
| 18 | `18-lint-green-restored.txt` | `npm.cmd run lint` | 0 | `All files pass linting.` (0 errors, 0 warnings) |
| 19 | `19-final-build.txt` | `npm.cmd run build` | 0 | `Application bundle generation complete.` (0 warnings, 0 errors) |
| 20 | `20-final-lint.txt` | `npm.cmd run lint` | 0 | `All files pass linting.` (0 errors, 0 warnings) |
| 21 | `21-final-format-check.txt` | `npm.cmd run format:check` | 0 | `All matched files use Prettier code style!` |
| 22 | `22-final-test.txt` | `npm.cmd test -- --watch=false` | 0 | `Test Files  1 passed (1)`<br>`Tests  3 passed (3)` |
| 23 | `23-final-check-licenses.txt` | `npm.cmd run check:licenses` | 0 | `Scanned packages: 694`<br>`PASS: Zero baseline violations detected across dependency tree.` |

---

### C. So sánh chi tiết từng dòng lỗi giữa Log 08–10 (Bước 2b) và Log 11–13 (Bước 2)

#### 1. Log 08 vs Log 11 Bước 2 (Chính sách mã nguồn TS - `src/app/tmp-code-policy-fixture.ts`)
| Dòng:Cột | Mức | Rule ID | Log 11 Bước 2 | Log 08 Bước 2b | Kết quả đối chiếu |
|---|---|---|---|---|---|
| `1:1` | error | `@typescript-eslint/ban-ts-comment` | Use "@ts-expect-error" instead of "@ts-ignore"... | Use "@ts-expect-error" instead of "@ts-ignore"... | **Trùng khớp 100%** |
| `2:7` | error | `@typescript-eslint/no-unused-vars` | 'ignored' is assigned a value but never used | 'ignored' is assigned a value but never used | **Trùng khớp 100%** |
| `4:1` | error | `@typescript-eslint/ban-ts-comment` | Do not use "@ts-expect-error" because it alters compilation errors | Do not use "@ts-expect-error" because it alters compilation errors | **Trùng khớp 100%** |
| `5:7` | error | `@typescript-eslint/no-unused-vars` | 'expected' is assigned a value but never used | 'expected' is assigned a value but never used | **Trùng khớp 100%** |
| `7:1` | error | `no-console` | Unexpected console statement | Unexpected console statement | **Trùng khớp 100%** |
| `9:17` | error | `@typescript-eslint/no-explicit-any` | Unexpected any. Specify a different type | Unexpected any. Specify a different type | **Trùng khớp 100%** |
| `11:18` | error | `@typescript-eslint/consistent-type-assertions` | Do not use any type assertions | Do not use any type assertions | **Trùng khớp 100%** |
| `14:18` | error | `@typescript-eslint/no-non-null-assertion` | Forbidden non-null assertion | Forbidden non-null assertion | **Trùng khớp 100%** |
*Tổng kết:* 8/8 lỗi trùng khớp 100%.

#### 2. Log 09 vs Log 12 Bước 2 (Cấm inline disable - `src/app/tmp-inline-disable-fixture.ts`)
| Dòng:Cột | Mức | Rule ID | Log 12 Bước 2 | Log 09 Bước 2b | Kết quả đối chiếu |
|---|---|---|---|---|---|
| `1:1` | warning | (compiler/config) | '// eslint-disable-next-line no-console' has no effect because you have 'noInlineConfig' setting in your config | '// eslint-disable-next-line no-console' has no effect because you have 'noInlineConfig' setting in your config | **Trùng khớp 100%** |
| `2:1` | error | `no-console` | Unexpected console statement | Unexpected console statement | **Trùng khớp 100%** |
*Tổng kết:* Comment tắt luật hoàn toàn vô hiệu, lỗi `no-console` vẫn báo ở dòng 2 trùng khớp 100%.

#### 3. Log 10 vs Log 13 Bước 2 (23 dòng import vi phạm ranh giới kiến trúc - 9 files / 25 lỗi)
| File | Dòng:Cột | Rule ID | Mô tả hạn chế import | Trùng khớp |
|---|---|---|---|---|
| `src/app/core/sub/tmp.ts` | `1:1` | `no-restricted-imports` | `@features/x`: Core layer must not depend on features layer | **Đúng** |
| `src/app/core/sub/tmp.ts` | `2:1` | `no-restricted-imports` | `@core/api/test`: Hand-written code must import generated API via '@api/*', not '@core/api' | **Đúng** |
| `src/app/core/tmp-core.ts` | `1:1` | `no-restricted-imports` | `../features/x`: Relative import from core root escapes into sibling layers | **Đúng** |
| `src/app/core/tmp-core.ts` | `2:1` | `no-restricted-imports` | `@features/x`: Core layer must not depend on features layer | **Đúng** |
| `src/app/core/tmp-core.ts` | `3:1` | `no-restricted-imports` | `@core/api/test`: Hand-written code must import generated API via '@api/*', not '@core/api' | **Đúng** |
| `src/app/features/feat-a/feat-a.ts` | `1:1` | `no-restricted-imports` | `../feat-b/x`: Relative import from feature root escapes into sibling features | **Đúng** |
| `src/app/features/feat-a/feat-a.ts` | `2:1` | `no-restricted-imports` | `@layout/x`: Features must not depend on layout | **Đúng** |
| `src/app/features/feat-a/feat-a.ts` | `3:1` | `no-restricted-imports` | `@core/api/test`: Hand-written code must import generated API via '@api/*', not '@core/api' | **Đúng** |
| `src/app/features/feat-a/sub/sub.ts` | `1:1` | `no-restricted-imports` | `../../feat-b/x`: Relative imports must not go beyond one level ('../'). Use layer alias instead | **Đúng** |
| `src/app/features/feat-a/sub/sub.ts` | `2:1` | `no-restricted-imports` | `@features/feat-b/x`: Cross-feature imports via @features/* are forbidden. Feature internal imports must be relative | **Đúng** |
| `src/app/features/feat-a/sub/sub.ts` | `3:1` | `no-restricted-imports` | `@core/api/test`: Hand-written code must import generated API via '@api/*', not '@core/api' | **Đúng** |
| `src/app/layout/sub/tmp.ts` | `1:1` | `no-restricted-imports` | `@features/x`: Layout layer must not depend on features layer | **Đúng** |
| `src/app/layout/sub/tmp.ts` | `2:1` | `no-restricted-imports` | `@core/api/test`: Hand-written code must import generated API via '@api/*', not '@core/api' | **Đúng** |
| `src/app/layout/tmp-layout.ts` | `1:1` | `no-restricted-imports` | `../features/x`: Relative import from layout root escapes into sibling layers | **Đúng** |
| `src/app/layout/tmp-layout.ts` | `2:1` | `no-restricted-imports` | `@features/x`: Layout layer must not depend on features layer | **Đúng** |
| `src/app/layout/tmp-layout.ts` | `3:1` | `no-restricted-imports` | `@core/api/test`: Hand-written code must import generated API via '@api/*', not '@core/api' | **Đúng** |
| `src/app/shared/sub/tmp.ts` | `1:1` | `no-restricted-imports` | `@core/x`: Shared layer must not depend on core layer | **Đúng** |
| `src/app/shared/sub/tmp.ts` | `2:1` | `no-restricted-imports` | `@core/api/test`: Hand-written code must import generated API via '@api/*', not '@core/api' | **Đúng** |
| `src/app/shared/sub/tmp.ts` | `2:1` | `no-restricted-imports` | `@core/api/test`: Shared layer must not depend on core layer | **Đúng** |
| `src/app/shared/tmp-shared.ts` | `1:1` | `no-restricted-imports` | `../core/x`: Relative import from shared root escapes into sibling layers | **Đúng** |
| `src/app/shared/tmp-shared.ts` | `2:1` | `no-restricted-imports` | `@core/x`: Shared layer must not depend on core layer | **Đúng** |
| `src/app/shared/tmp-shared.ts` | `3:1` | `no-restricted-imports` | `@core/api/test`: Hand-written code must import generated API via '@api/*', not '@core/api' | **Đúng** |
| `src/app/shared/tmp-shared.ts` | `3:1` | `no-restricted-imports` | `@core/api/test`: Shared layer must not depend on core layer | **Đúng** |
| `src/app/tmp-root.ts` | `1:1` | `no-restricted-imports` | `@core/api/test`: Hand-written code must import generated API via '@api/*', not '@core/api' | **Đúng** |
| `src/app/tmp-root.ts` | `2:1` | `no-restricted-imports` | `../../x`: Relative imports must not go beyond one level ('../'). Use layer alias instead | **Đúng** |
*Tổng kết:* Đủ 25/25 lỗi trên 23 dòng import tại 9 file trùng khớp 100% với Log 13 Bước 2.

---

### D. Dòng tổng kết Unit Test (chép nguyên văn từ Log 22)
```text
 Test Files  1 passed (1)
      Tests  3 passed (3)
```

---

### E. Kết quả rà soát License (chép nguyên văn từ Log 23)
- Lockfile: `package-lock.json`
- Scanned packages: **694** (giảm 19 gói so với 713 gói ở Bước 2 do ESLint 10 tinh gọn cây transitive).
- Phân bố license:
  - `MIT`: 527
  - `ISC`: 65
  - `Apache-2.0`: 34
  - `BSD-2-Clause`: 22
  - `BlueOak-1.0.0`: 18
  - `MPL-2.0`: 12
  - `BSD-3-Clause`: 9
  - `MIT-0`: 2
  - `CC0-1.0`: 2
  - `CC-BY-4.0`: 1
  - `CC-BY-3.0`: 1
  - `0BSD`: 1
- **Kết luận:** Không phát sinh loại license mới ngoài baseline; 0 baseline violations detected.

---

### F. Các cảnh báo trong Log Install (chép nguyên văn từ Log 03)
- **Hoàn toàn KHÔNG có cảnh báo deprecation** `npm warn deprecated eslint`.
- **Hoàn toàn KHÔNG có lỗi** `ERESOLVE`.
- Cảnh báo xuất hiện trong log cài đặt:
```text
npm warn install-scripts 4 packages had install scripts blocked because they are not covered by allowScripts:
npm warn install-scripts   @parcel/watcher@2.6.0 (install: node-gyp rebuild)
npm warn install-scripts   esbuild@0.28.1 (postinstall: node install.js)
npm warn install-scripts   lmdb@3.5.1 (install: node-gyp rebuild)
npm warn install-scripts   msgpackr-extract@3.0.4 (install: node-gyp rebuild)
npm warn install-scripts
npm warn install-scripts Run `npm install-scripts ls` to review, or `npm install-scripts approve <pkg>` to allow.
```
*(Tuân thủ quy định: không chạy approve install script).*

---

## 12. Đề xuất trạng thái ADR (agent ghi, người duyệt quyết)

| ADR | Trạng thái hiện tại | Đề xuất | Bằng chứng (tên test / lệnh) |
| --- | --- | --- | --- |
| [ADR-FE-001](.sdd/rfcs/ADR-FE-001-ghim-angular-21-va-primeng-21-mit.md) | PROPOSED cho ESLint 10 | APPROVED (ghi nhận pin `eslint@10.11.0` và `@eslint/js@10.0.1` exact thay thế 9.39.5) | `03-install-eslint-10.txt`, `04-eslint-version.txt`, `05-npm-ls.txt`, `20-final-lint.txt` |

---

## 13. Duyệt (chỉ người duyệt ghi)

- Người duyệt: navigator FE · Ngày: 2026-09-30 21:41 +07:00. Plan lúc nghiệm thu: SHA-256 `29CB75DE…` trong snapshot
  `2026-09-30-step2b-review-r1` (MANIFEST_SHA256 `50165AB150FA6875DA5EB8F8AD3E35F31B50DD07C5A7D909E31BB9B4AD8FA499`).
- Đã kiểm:
  - Diff so với mốc trước triển khai `2026-09-30-step2b-approved`: chỉ `package.json` (2 pin), `package-lock.json`, plan và
    23 log mới. `eslint.config.mjs`, code app, script, config Angular/TS không đổi; thư mục `src/`, `scripts/` như trước.
  - 23 log ↔ transcript `b4f4b19a…`: mỗi log đúng 1 lệnh wrapper, exit code khớp, không thiếu dòng output. Ngoài wrapper chỉ có
    lệnh chép/xoá fixture và liệt kê file; không approve install script, không git, không force. Build/test chỉ chạy sau khi
    dọn fixture; cả 23 bước nằm trong một lượt, không dừng lượt khi còn fixture.
  - Log 08–10 trùng từng dòng (file, dòng:cột, thông báo, rule) với log 11–13 Bước 2 (navigator so bằng script).
  - Lockfile: 713 → 694 entry (+9, −28, đổi 13), tất cả thuộc cây phụ thuộc của ESLint. 9 package mới đều MIT; bỏ
    `@eslint/eslintrc`, `js-yaml`, `argparse` nên mất loại license Python-2.0; không có loại license mới.
- Đã tự chạy lại (wrapper của navigator, log `nav-01…11` trong thư mục evidence này):
  - build 0 warning; lint; format:check; test 3/3; check:licenses 694 package, 0 vi phạm.
  - `npm ls --all` exit 0; chỉ có UNMET OPTIONAL (Angular, esbuild…, gồm `zone.js` — đúng với app zoneless).
  - Bộ probe riêng của navigator trên ESLint 10: `allowed/` lint và format xanh (nav-07, 08); `uncovered/` đỏ đúng 5 lỗi, trùng
    từng dòng với nav-08 Bước 2, `import()` động vẫn lọt như giới hạn đã biết (nav-09); probe mới `v10-rules/`:
    `no-unassigned-vars`, `preserve-caught-error`, `no-useless-assignment` báo ở cả `.ts` trong `src/` lẫn `.mjs` trong
    `scripts/` (nav-10); lint xanh sau khi dọn probe (nav-11).
- Lưu ý cho bước sau: từ ESLint 10, `throw new Error(...)` trong `catch` phải kèm `{ cause: error }` (`preserve-caught-error`),
  áp cho cả code app.
- Kết luận: **DONE** 2026-09-30 21:41 +07:00. ADR-FE-001, bảng version trong AGENTS.md và `init-prompts.md` do navigator cập nhật.
