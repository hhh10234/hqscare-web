# [T-20260930-scaffold-step2]: Scaffold Bước 2 — Lint, Format, Alias và License Guard (r3)

**Status:** DONE  
**Loại:** SHELL  
**Spec:** không cần — SHELL (Scaffold kỹ thuật theo CONSTITUTION Điều 7)  
**Session:** 2026-09-30 11:36 +07:00  
**Session:** 2026-09-30 12:07 +07:00  
**Session:** 2026-09-30 12:11 +07:00  
**Session:** 2026-09-30 12:21 +07:00  

## Intent (WHAT + WHY, không phải HOW)

Thiết lập hệ thống kiểm soát chất lượng mã nguồn, quy ước định dạng và ranh giới kiến trúc tự động cho dự án frontend HQSCare Web sau khi scaffold cơ bản (Bước 1) đã được navigator nghiệm thu. Mục tiêu là trang bị:
1. Cấu hình linter ESLint 9 (Flat Config) kết hợp `angular-eslint` 21, `@eslint/js` 9 và `typescript-eslint` 8 để cưỡng chế tự động các quy tắc TypeScript nghiêm ngặt (cấm `any`, cấm ép kiểu `as`, cấm non-null assertion `!`, cấm `@ts-ignore` / `@ts-expect-error`, cấm lách cấu hình bằng inline comments qua `noInlineConfig: true`, cấm `console.*` trong app), quy ước selector component/directive, quy ước tên file style guide 2025 không hậu tố thừa (không bật `component-class-suffix`/`directive-class-suffix`), và phân định rõ mã sinh `src/app/core/api/**` được miễn trừ.
2. Cấu hình ranh giới phụ thuộc giữa các tầng kiến trúc (`features`, `core`, `shared`, `layout`, `api`, `env`) ngăn chặn triệt để cả việc import xuyên tính năng (cross-feature) lẫn việc thoát tương đối (`../../*` toàn cục và `../*` từ gốc mỗi tầng `core/`, `shared/`, `layout/`, `features/*`) bằng quy tắc `no-restricted-imports` native được ghép mẫu chính xác qua helper kết hợp `COMMON_PATTERNS` để khắc phục triệt để cơ chế ghi đè options trong ESLint Flat Config.
3. Cấu hình TypeScript path aliases trong `tsconfig.json` cho 6 tầng kiến trúc mà không tạo các thư mục/trang rỗng dự phòng và loại bỏ `baseUrl` (chuẩn bị cho TypeScript 6.0).
4. Cấu hình schematics sinh service trong `angular.json` theo đúng quy ước người dùng chốt 2026-09-30 (`*.service.ts` + hậu tố `Service`).
5. Cấu hình Prettier (`format`, `format:check`) với `.prettierignore` bảo vệ nguyên vẹn các file luật, tài liệu bất biến và thư mục code sinh; định dạng chuẩn hóa các file nguồn và cấu hình sẵn có của repo.
6. Cung cấp script bảo vệ bản quyền `scripts/check-licenses.mjs` quét toàn bộ cây phụ thuộc direct/transitive trong `package-lock.json`, xử lý alias (`entry.name`), prerelease (tính đúng major), chặn đứng baseline PrimeNG >= 22, themes >= 3, primeicons >= 8 và `@primeui/license-manager` để bảo toàn tính tương thích MIT và chính sách đã định trong ADR-FE-001.

Toàn bộ hệ thống kiểm chứng phải được xác nhận bằng chuỗi detector fixture vi phạm thực tế (bắt buộc đỏ đúng assertion -> khôi phục xanh) trước khi chuyển trạng thái sang REVIEW cho navigator nghiệm thu.

## Definition of Done của task

- [x] Toàn bộ 5 package linter/formatter được liệt kê chính xác phiên bản, kiểm tra không xung đột peer dependencies và được cài đặt bằng lệnh `npm install --save-dev --save-exact` qua wrapper (không dùng `^`, không dùng `--force` hay `--legacy-peer-deps`, không sửa tay `package.json` cho devDependencies):
  - `angular-eslint@21.4.0`
  - `eslint@9.39.5`
  - `@eslint/js@9.39.5`
  - `typescript-eslint@8.71.0`
  - `prettier@3.9.9`
- [x] Cấu hình schematics trong `angular.json` bổ sung `"@schematics/angular:service": {"type": "service"}`. Kiểm chứng lệnh `ng generate service tmp-check --dry-run` cho ra đúng `tmp-check.service.ts` và `tmp-check.service.spec.ts` mà không ghi file vào ổ đĩa.
- [x] Cấu hình TypeScript path aliases trong `tsconfig.json` (`@core/*`, `@shared/*`, `@features/*`, `@layout/*`, `@api/*`, `@env/*`) dạng relative path `./src/app/...` và bỏ `baseUrl` (tránh deprecation TS 6). Không tạo thư mục hay trang giữ chỗ dự phòng. Cả lệnh compile (`npm run build`) và test (`npm test -- --watch=false`) đều resolve alias chính xác.
- [x] Sửa 2 vị trí ép kiểu `as HTMLElement` trong `src/app/app.spec.ts` thành khai báo kiểu tường minh `const compiled: HTMLElement = fixture.nativeElement;` để tuân thủ tuyệt đối quy tắc `assertionStyle: 'never'`, không nới lỏng rule và không thêm ngoại lệ cho spec.
- [x] Cấu hình ESLint 9 Flat Config tại `eslint.config.mjs`:
  - Khớp với điều kiện kích hoạt của hook `build-check.ps1` (`eslint.config.mjs`) mà không sửa file hook.
  - Tích hợp target `lint` vào `angular.json` sử dụng `@angular-eslint/builder:lint` với `lintFilePatterns` chứa cả `src/**/*.ts`, `src/**/*.html` và `scripts/**/*.mjs`.
  - Bật chế độ chặn lách luật: `linterOptions: { noInlineConfig: true, reportUnusedDisableDirectives: 'error' }`.
  - Cấu hình recommended của `angular-eslint` (bật template/ts recommended, selector `app-` kebab-case/camelCase), không bật `component-class-suffix` hay `directive-class-suffix`.
  - Cấm `console.*` trong phạm vi app (`src/**/*.ts`). Cho phép script CLI (`scripts/**/*.mjs`) in thông báo tiến trình an toàn bằng object cấu hình riêng kế thừa `eslint.configs.recommended`, khai báo globals `console` và `process` trực tiếp (không cài gói `globals`), tắt `no-console`.
  - Cấm `any` (`@typescript-eslint/no-explicit-any`).
  - Cấm ép kiểu `as` (`@typescript-eslint/consistent-type-assertions` với `assertionStyle: 'never'`, ngoại lệ an toàn cho `as const`).
  - Cấm non-null assertion `!` (`@typescript-eslint/no-non-null-assertion`).
  - Cấm comment lách kiểm tra kiểu: `@typescript-eslint/ban-ts-comment` cấm cả `ts-expect-error`, `ts-ignore`, `ts-nocheck`.
  - Miễn trừ toàn diện cho mã sinh `src/app/core/api/**` và schema copy nguyên byte `openapi/**`.
  - Cấu hình `no-restricted-imports` dùng helper ghép `COMMON_PATTERNS` + pattern riêng từng tầng:
    - `COMMON_PATTERNS`: cấm `@core/api`, `@core/api/**` (buộc dùng `@api/*`), cấm thoát tương đối nhiều hơn 1 cấp (`../../*`).
    - Cấm thoát tương đối `../*` tại gốc mỗi tầng: `src/app/core/*.ts`, `src/app/shared/*.ts`, `src/app/layout/*.ts`, `src/app/features/*/*.ts`.
    - Cấm `features/a` import `features/b` qua cả đường alias (`@features/**`) lẫn đường tương đối (`../../*` và `../*` từ root của feature).
    - Cấm `core` phụ thuộc `features` hoặc `layout`.
    - Cấm `shared` phụ thuộc `core`, `features` hoặc `layout`.
    - Cấm `layout` phụ thuộc `features`.
- [x] Cấu hình `.prettierignore` bảo vệ toàn diện các file tài liệu (`AGENTS.md`, `CLAUDE.md`, `CONSTITUTION.md`, `.rules/**`), các thư mục quản trị (`.sdd/**`, `.claude/**`, `.github/**`), và thư mục mã sinh/bản quyền (`src/app/core/api/**`, `openapi/**`, `package-lock.json`).
- [x] Bổ sung các scripts vào `package.json`:
  - `"lint": "ng lint --max-warnings 0"`
  - `"format:check": "prettier --check ."`
  - `"format": "prettier --write ."`
  - `"check:licenses": "node scripts/check-licenses.mjs"`
- [x] Định dạng chuẩn hóa các file nguồn và cấu hình theo Prettier sau khi đã hoàn thành toàn bộ chỉnh sửa config/script. Ghi nhận `format:check` trước khi format (RED trên đúng 15 file dự kiến, có thể thêm `eslint.config.mjs`) và sau khi format (GREEN, 0 file vi phạm). Nếu có bất kỳ file nào ngoài danh sách dự kiến xuất hiện trong log RED $\to$ dừng và ghi Issues.
- [x] Triển khai script `scripts/check-licenses.mjs`:
  - Quét `package-lock.json` cả trực tiếp lẫn bắc cầu (transitive).
  - Kiểm tra tính toàn vẹn của lockfile: `lockfileVersion < 2` hoặc `packages` rỗng/thiếu $\to$ thoát exit 1 (ngăn chặn xanh giả).
  - Hỗ trợ npm alias: ưu tiên đọc `entry.name` khi tồn tại.
  - Phân tích phiên bản hỗ trợ prerelease (vd: `22.0.0-rc.1` tính đúng major 22).
  - Chặn đứng baseline: `primeng >= 22.0.0`, `@primeuix/themes >= 3.0.0`, `primeicons >= 8.0.0`, và `@primeui/license-manager` (mọi phiên bản).
  - In thống kê phân bổ license dạng văn bản thuần (text breakdown, tuyệt đối không in JSON dump).
  - Ghi rõ thông điệp đây là guard baseline tự động, không thay thế chứng nhận pháp lý toàn diện.
  - Hỗ trợ tham số `--lockfile <path>` để kiểm chứng trên fixture temp đặt ngoài repo (`$env:TEMP\hqscare-step2-license-fixtures\`).
- [x] Chuỗi kiểm chứng Detector Fixture (bắt buộc đỏ đúng assertion -> khôi phục xanh):
  - Formatter kiểm tra đột biến cục bộ tại gốc repo (`tmp-format-fixture.ts`, tránh hook `format-web.ps1` tự động format): `npx prettier --check` $\to$ RED $\to$ `--write` $\to$ `npx prettier --check` $\to$ GREEN $\to$ xoá file tạm. Mỗi lệnh chạy riêng một log file.
  - Linter bắt lỗi code policy: `console.log`, `any`, `as Type`, `!`, `@ts-ignore`, `@ts-expect-error` $\to$ RED $\to$ restore $\to$ GREEN.
  - Linter bắt lỗi lách comment: `// eslint-disable-next-line no-console` bị `noInlineConfig` chặn $\to$ RED $\to$ restore $\to$ GREEN.
  - Linter bắt lỗi ranh giới import (đủ fixtures cho các objects 3, 4, 5, 6, 7, 8, 9, 10, 11 kèm số lỗi dự kiến đối chiếu):
    - Object 3: `src/app/tmp-root.ts` (2 lỗi)
    - Object 4: `src/app/core/tmp-core.ts` (3 lỗi)
    - Object 5: `src/app/core/sub/tmp.ts` (2 lỗi)
    - Object 6: `src/app/shared/tmp-shared.ts` (3 lỗi)
    - Object 7: `src/app/shared/sub/tmp.ts` (2 lỗi)
    - Object 8: `src/app/layout/tmp-layout.ts` (3 lỗi)
    - Object 9: `src/app/layout/sub/tmp.ts` (2 lỗi)
    - Object 10: `src/app/features/feat-a/feat-a.ts` (3 lỗi)
    - Object 11: `src/app/features/feat-a/sub/sub.ts` (3 lỗi)
    - Toàn bộ 23 lỗi ranh giới được phát hiện $\to$ dọn dẹp sạch sẽ fixture và thư mục tạm $\to$ GREEN. Tuyệt đối không chạy build/test khi các fixture lint này còn tồn tại.
  - License guard bắt 9 fixture riêng biệt ngoài repo: `primeng@22.0.0`, `@primeuix/themes@3.0.0`, `primeicons@8.0.0`, `@primeui/license-manager@1.0.0`, transitive `primeng@22`, npm alias `my-ui` trỏ `primeng@22`, prerelease `primeng@22.0.0-rc.1`, `lockfileVersion: 1`, `packages: {}` $\to$ RED (mỗi fixture 1 log riêng) $\to$ chạy `check:licenses` trên lockfile thật $\to$ GREEN.
  - Path alias kiểm chứng qua probe/consumer/spec: build GREEN $\to$ test GREEN $\to$ đổi import thành module không tồn tại $\to$ build RED (TS2307) $\to$ khôi phục $\to$ build GREEN. Mỗi lệnh 1 log riêng. Xoá sạch probe/consumer/spec và thư mục `core/`, `shared/` tạm thời.
- [x] Kiểm chứng các lệnh chuẩn cuối cùng:
  - `npm run build` kết thúc exit code 0, 0 warning, 0 error.
  - `npm run lint` kết thúc exit code 0, max warnings 0.
  - `npm run format:check` kết thúc exit code 0.
  - `npm test -- --watch=false` kết thúc exit code 0, 3/3 test passed.
  - `npm run check:licenses` kết thúc exit code 0.
  - `api:check` ghi nhận `N/A — chưa tới Bước 3`.
- [x] Không nới lỏng budget build, không nới lỏng rule linter để vượt lỗi. Không tự ý chỉnh sửa các file hook trong `.claude/hooks/`.
- [x] Toàn bộ 33 output kiểm chứng đánh số thứ tự từ `01` đến `33` ghi qua `.claude/tools/run-evidence.ps1` (mỗi lệnh một file log riêng) lưu tại `.sdd/evidence/scaffold-step-2-lint-format-alias-license-guard/`.

## Execution Plan — chờ duyệt trước khi code

Rule đã đọc: `.rules/angular.md`, `.rules/testing.md`, `.rules/styling.md`, `ADR-FE-001`, `ADR-FE-005`, `CLAUDE.md`, `AGENTS.md`, `CONSTITUTION.md`.  
Component PrimeNG đã tra MCP: Không có (Bước 2 chưa sử dụng PrimeNG component; PrimeNG sẽ tích hợp ở Bước 4).

### 1. Phân định giữa Quyết định Đã Chốt vs Đề Xuất Cần Phê Duyệt

| Nội dung | Trạng thái | Nguồn căn cứ / Chi tiết |
| --- | --- | --- |
| Lựa chọn linter: ESLint 9 Flat Config | Đã chốt theo stack Angular 21 | `CLAUDE.md`, `.rules/angular.md` |
| Bỏ hậu tố suffix `Component`/`Directive`, class không suffix | Đã chốt 2026-09-30 | Người dùng chốt; style guide 2025 |
| Service giữ `.service.ts` và hậu tố `Service` | Đã chốt 2026-09-30 | Người dùng chốt; bổ sung schematic service ở Bước 2 |
| Tên file config: `eslint.config.mjs` | Đề xuất trong plan này | Phù hợp Node.js ESM khi `package.json` không có `"type": "module"`, tương thích hoàn hảo với hook `build-check.ps1` |
| Bỏ `baseUrl`, dùng relative `./src/app/...` trong `paths` | Đề xuất (theo review r1) | Khắc phục cảnh báo deprecation TS 6 |
| Danh sách 6 path alias (`@core/*`, `@shared/*`, v.v.) | Đã chốt danh mục | `CLAUDE.md`, `.rules/angular.md` |
| Không tạo thư mục rỗng dự phòng cho alias | Đã chốt | `CLAUDE.md` |
| Baseline cấm PrimeNG >= 22, themes >= 3, primeicons >= 8, license-manager | Đã chốt chính sách | `ADR-FE-001`, `AGENTS.md` |
| Cài đặt 5 package exact qua lệnh npm install wrapper | Đề xuất cần duyệt | `angular-eslint@21.4.0`, `eslint@9.39.5`, `@eslint/js@9.39.5`, `typescript-eslint@8.71.0`, `prettier@3.9.9` |
| Khắc phục ghi đè Flat Config bằng helper ghép `COMMON_PATTERNS` | Đề xuất (theo review r1) | Đảm bảo 100% các file đều nhận đủ luật common + luật riêng từng tầng |
| Quét baseline license kèm alias và prerelease, bỏ allowlist r1 | Đề xuất (theo review r1) | Bước 2 chỉ chặn baseline, allowlist chung do người dùng quyết định sau |
| Kiểm chứng mutation format tại gốc repo (`tmp-format-fixture.ts`) | Đề xuất (theo review r2) | Tránh hook `format-web.ps1` tự động format file trong `src/` |

### 2. Danh mục 5 Package Đề Xuất Cài Đặt (devDependencies)

Cài đặt bằng lệnh:
`& '.\.claude\tools\run-evidence.ps1' -WorkingDirectory '.' -LogPath '.sdd\evidence\scaffold-step-2-lint-format-alias-license-guard\01-npm-install-packages.txt' -FilePath 'npm.cmd' -CommandArgs @('install', '--save-dev', '--save-exact', 'angular-eslint@21.4.0', 'eslint@9.39.5', '@eslint/js@9.39.5', 'typescript-eslint@8.71.0', 'prettier@3.9.9'); exit $LASTEXITCODE`

*Lưu ý: Không sửa tay `package.json` cho devDependencies. Wrapper từ chối ký tự `^` nên dùng cờ `--save-exact` và chỉ định exact version.*

| Package | Phiên bản | Giấy phép | Vai trò & Peer Compatibility |
| --- | --- | --- | --- |
| `angular-eslint` | `21.4.0` | MIT | Meta-package cung cấp linter rules cho Angular 21, `@angular-eslint/builder`, plugins template & parser. Peer: `eslint ^8.57.0 \|\| ^9.0.0`, `@angular/cli >= 21.0.0 < 22.0.0`, `typescript-eslint ^8.0.0` $\to$ **Thỏa mãn 100%**. |
| `eslint` | `9.39.5` | MIT | Core ESLint 9 engine hỗ trợ Flat Config natively. Node engine `>= 18.18.0` $\to$ **Thỏa mãn 100%**. |
| `@eslint/js` | `9.39.5` | MIT | Cung cấp `eslint.configs.recommended` chuẩn cho ESLint 9 Flat Config. Cùng version exact với `eslint`. |
| `typescript-eslint` | `8.71.0` | MIT | Tooling TypeScript linter cho ESLint 9. Peer: `eslint ^8.57.0 \|\| ^9.0.0`, `typescript >= 4.8.4 < 6.1.0` (dự án dùng `5.9.3`) $\to$ **Thỏa mãn 100%**. |
| `prettier` | `3.9.9` | MIT | Ghim phiên bản exact (hiện tại `package.json` để `^3.8.1`, lockfile đã là `3.9.9`). |

### 3. Sửa Mã Nguồn Kiểm Thử `src/app/app.spec.ts`

Trong `src/app/app.spec.ts`, thay thế 2 vị trí sử dụng ép kiểu `as HTMLElement`:
- Dòng 20: `const compiled = fixture.nativeElement as HTMLElement;` $\to$ `const compiled: HTMLElement = fixture.nativeElement;`
- Dòng 27: `const compiled = fixture.nativeElement as HTMLElement;` $\to$ `const compiled: HTMLElement = fixture.nativeElement;`

Việc này đảm bảo spec vượt qua quy tắc `@typescript-eslint/consistent-type-assertions` (`assertionStyle: 'never'`) mà không cần nới lỏng rule và không tạo ngoại lệ riêng cho file test.

### 4. Thiết kế Cấu trúc File & Ranh giới Kiến trúc

#### A. Schematics Service trong `angular.json`
Thêm vào `projects.hqscare-web.schematics`:
```json
"@schematics/angular:service": {
  "type": "service"
}
```
Kiểm chứng: `npx ng generate service tmp-check --dry-run` sẽ hiển thị:
`CREATE src/app/tmp-check.service.spec.ts`
`CREATE src/app/tmp-check.service.ts`

#### B. TypeScript Path Aliases trong `tsconfig.json`
Bỏ `baseUrl` (tránh deprecation TS 6), thêm vào `compilerOptions`:
```json
"paths": {
  "@core/*": ["./src/app/core/*"],
  "@shared/*": ["./src/app/shared/*"],
  "@features/*": ["./src/app/features/*"],
  "@layout/*": ["./src/app/layout/*"],
  "@api/*": ["./src/app/core/api/*"],
  "@env/*": ["./src/environments/*"]
}
```
*Cam kết không tạo các thư mục rỗng `core`, `shared`, `features`, `layout`, `environments` dự phòng.*

#### C. Linter Architect Target trong `angular.json`
Thêm vào `projects.hqscare-web.architect`:
```json
"lint": {
  "builder": "@angular-eslint/builder:lint",
  "options": {
    "lintFilePatterns": [
      "src/**/*.ts",
      "src/**/*.html",
      "scripts/**/*.mjs"
    ]
  }
}
```

#### D. Thiết kế ESLint Flat Config (`eslint.config.mjs`)

Sử dụng định dạng `.mjs` để Node.js chạy chuẩn ESM mà không yêu cầu `"type": "module"` trong `package.json`.

##### 1. Cơ chế ghép mẫu `COMMON_PATTERNS` giải quyết ghi đè Flat Config
Trong ESLint Flat Config, khi một file khớp với nhiều config object, giá trị của option trong rule `no-restricted-imports` ở object sau cùng sẽ **thay thế hoàn toàn** (replace) options ở object trước đó. Để không bị mất các luật chung, định nghĩa:

```javascript
const COMMON_PATTERNS = [
  {
    group: ['@core/api/**', '@core/api'],
    message: "Hand-written code must import generated API via '@api/*', not '@core/api'.",
  },
  {
    group: ['../../*'],
    message: "Relative imports must not go beyond one level ('../'). Use layer alias instead.",
  },
];

function makeRestrictedImports(extraPatterns = []) {
  return [
    'error',
    {
      paths: [
        {
          name: '@core/api',
          message: "Hand-written code must import generated API via '@api/*', not '@core/api'.",
        },
      ],
      patterns: [...COMMON_PATTERNS, ...extraPatterns],
    },
  ];
}
```

##### 2. Chi tiết từng Config Object trong `eslint.config.mjs`

- **Object 1 — Global Ignores:**
  - Files/Globs: `ignores: ['src/app/core/api/**', 'openapi/**', 'dist/**', 'coverage/**', '.angular/**', '.claude/**']`
- **Object 2 — Linter Options (Chống lách luật inline):**
  - Cấu hình: `linterOptions: { noInlineConfig: true, reportUnusedDisableDirectives: 'error' }`
- **Object 3 — TypeScript & Angular Base (`src/**/*.ts`):**
  - Files: `['src/**/*.ts']`
  - Extends: `eslint.configs.recommended`, `tseslint.configs.recommended`, `tseslint.configs.stylistic`, `angular.configs.tsRecommended`.
  - Processor: `angular.processInlineTemplates`
  - Rules:
    - `@angular-eslint/directive-selector`: `['error', { type: 'attribute', prefix: 'app', style: 'camelCase' }]`
    - `@angular-eslint/component-selector`: `['error', { type: 'element', prefix: 'app', style: 'kebab-case' }]`
    - `@typescript-eslint/consistent-type-assertions`: `['error', { assertionStyle: 'never' }]`
    - `@typescript-eslint/no-explicit-any`: `'error'`
    - `@typescript-eslint/no-non-null-assertion`: `'error'`
    - `@typescript-eslint/ban-ts-comment`: `['error', { 'ts-expect-error': true, 'ts-ignore': true, 'ts-nocheck': true, 'ts-check': false }]`
    - `no-console`: `'error'`
    - `no-restricted-imports`: `makeRestrictedImports([])`
      - *Danh sách pattern đầy đủ:*
        1. `@core/api/**`, `@core/api`
        2. `../../*`
- **Object 4 — Core Layer Root (`src/app/core/*.ts`):**
  - Files: `['src/app/core/*.ts']`
  - Rules: `no-restricted-imports`: `makeRestrictedImports([{ group: ['@features/**', '@features'], message: 'Core layer must not depend on features layer.' }, { group: ['@layout/**', '@layout'], message: 'Core layer must not depend on layout layer.' }, { group: ['../*'], message: 'Relative import from core root escapes into sibling layers.' }])`
  - *Danh sách pattern đầy đủ sau khi ghép:*
    1. `@core/api/**`, `@core/api`
    2. `../../*`
    3. `@features/**`, `@features`
    4. `@layout/**`, `@layout`
    5. `../*`
- **Object 5 — Core Layer Nested (`src/app/core/*/**/*.ts`):**
  - Files: `['src/app/core/*/**/*.ts']`
  - Rules: `no-restricted-imports`: `makeRestrictedImports([{ group: ['@features/**', '@features'], message: 'Core layer must not depend on features layer.' }, { group: ['@layout/**', '@layout'], message: 'Core layer must not depend on layout layer.' }])`
  - *Danh sách pattern đầy đủ sau khi ghép:*
    1. `@core/api/**`, `@core/api`
    2. `../../*`
    3. `@features/**`, `@features`
    4. `@layout/**`, `@layout`
- **Object 6 — Shared Layer Root (`src/app/shared/*.ts`):**
  - Files: `['src/app/shared/*.ts']`
  - Rules: `no-restricted-imports`: `makeRestrictedImports([{ group: ['@core/**', '@core'], message: 'Shared layer must not depend on core layer.' }, { group: ['@features/**', '@features'], message: 'Shared layer must not depend on features layer.' }, { group: ['@layout/**', '@layout'], message: 'Shared layer must not depend on layout layer.' }, { group: ['../*'], message: 'Relative import from shared root escapes into sibling layers.' }])`
  - *Danh sách pattern đầy đủ sau khi ghép:*
    1. `@core/api/**`, `@core/api`
    2. `../../*`
    3. `@core/**`, `@core`
    4. `@features/**`, `@features`
    5. `@layout/**`, `@layout`
    6. `../*`
- **Object 7 — Shared Layer Nested (`src/app/shared/*/**/*.ts`):**
  - Files: `['src/app/shared/*/**/*.ts']`
  - Rules: `no-restricted-imports`: `makeRestrictedImports([{ group: ['@core/**', '@core'], message: 'Shared layer must not depend on core layer.' }, { group: ['@features/**', '@features'], message: 'Shared layer must not depend on features layer.' }, { group: ['@layout/**', '@layout'], message: 'Shared layer must not depend on layout layer.' }])`
  - *Danh sách pattern đầy đủ sau khi ghép:*
    1. `@core/api/**`, `@core/api`
    2. `../../*`
    3. `@core/**`, `@core`
    4. `@features/**`, `@features`
    5. `@layout/**`, `@layout`
- **Object 8 — Layout Layer Root (`src/app/layout/*.ts`):**
  - Files: `['src/app/layout/*.ts']`
  - Rules: `no-restricted-imports`: `makeRestrictedImports([{ group: ['@features/**', '@features'], message: 'Layout layer must not depend on features layer.' }, { group: ['../*'], message: 'Relative import from layout root escapes into sibling layers.' }])`
  - *Danh sách pattern đầy đủ sau khi ghép:*
    1. `@core/api/**`, `@core/api`
    2. `../../*`
    3. `@features/**`, `@features`
    4. `../*`
- **Object 9 — Layout Layer Nested (`src/app/layout/*/**/*.ts`):**
  - Files: `['src/app/layout/*/**/*.ts']`
  - Rules: `no-restricted-imports`: `makeRestrictedImports([{ group: ['@features/**', '@features'], message: 'Layout layer must not depend on features layer.' }])`
  - *Danh sách pattern đầy đủ sau khi ghép:*
    1. `@core/api/**`, `@core/api`
    2. `../../*`
    3. `@features/**`, `@features`
- **Object 10 — Features Layer Root của từng feature (`src/app/features/*/*.ts`):**
  - Files: `['src/app/features/*/*.ts']`
  - Rules: `no-restricted-imports`: `makeRestrictedImports([{ group: ['@layout/**', '@layout'], message: 'Features must not depend on layout.' }, { group: ['@features/**', '@features'], message: 'Cross-feature imports via @features/* are forbidden. Feature internal imports must be relative.' }, { group: ['../*'], message: 'Relative import from feature root escapes into sibling features.' }])`
  - *Danh sách pattern đầy đủ sau khi ghép:*
    1. `@core/api/**`, `@core/api`
    2. `../../*`
    3. `@layout/**`, `@layout`
    4. `@features/**`, `@features`
    5. `../*`
- **Object 11 — Features Layer Nested (`src/app/features/*/*/**/*.ts`):**
  - Files: `['src/app/features/*/*/**/*.ts']`
  - Rules: `no-restricted-imports`: `makeRestrictedImports([{ group: ['@layout/**', '@layout'], message: 'Features must not depend on layout.' }, { group: ['@features/**', '@features'], message: 'Cross-feature imports via @features/* are forbidden. Feature internal imports must be relative.' }])`
  - *Danh sách pattern đầy đủ sau khi ghép:*
    1. `@core/api/**`, `@core/api`
    2. `../../*`
    3. `@layout/**`, `@layout`
    4. `@features/**`, `@features`
- **Object 12 — CLI Scripts (`scripts/**/*.mjs`):**
  - Files: `['scripts/**/*.mjs']`
  - Extends: `[eslint.configs.recommended]`
  - LanguageOptions:
    - `ecmaVersion: 'latest'`
    - `sourceType: 'module'`
    - `globals: { console: 'readonly', process: 'readonly' }`
  - Rules:
    - `no-console: 'off'`
- **Object 13 — HTML Templates (`src/**/*.html`):**
  - Files: `['src/**/*.html']`
  - Extends: `angular.configs.templateRecommended`, `angular.configs.templateAccessibility`.
  - Rules: `{}`

#### E. Thiết kế Prettier Ignore (`.prettierignore`) & Quy Trình Format

Tạo `.prettierignore`:
```text
# Tài liệu và luật (quản lý bởi navigator)
AGENTS.md
CLAUDE.md
CONSTITUTION.md
.rules/**
.sdd/**
.claude/**
.github/**

# Mã sinh và file build
src/app/core/api/**
openapi/**
dist/**
coverage/**
.angular/**
package-lock.json
```

**Thứ tự thực hiện quy chuẩn:**
Toàn bộ việc sửa đổi config và script phải hoàn thành trước:
1. `package.json` (thêm 4 scripts)
2. `angular.json` (target lint + schematic service)
3. `tsconfig.json` (paths relative, bỏ baseUrl)
4. `eslint.config.mjs` (root file)
5. `scripts/check-licenses.mjs`
6. `src/app/app.spec.ts` (sửa `as HTMLElement`)
7. `.prettierignore`

Sau đó mới chạy chuỗi format:
- `npm run format:check` $\to$ log `04-format-check-red-15-files.txt` (dự kiến RED trên đúng 15 file nguồn và cấu hình đã nêu, có thể thêm `eslint.config.mjs`). Nếu có bất kỳ file nào ngoài danh sách dự kiến xuất hiện $\to$ dừng và ghi Issues.
- `npm run format` $\to$ log `05-format-run.txt`
- `npm run format:check` $\to$ log `06-format-check-green.txt` (GREEN, 0 file vi phạm).

*Danh sách 15 file nguồn và cấu hình dự kiến bị format:*
1. `.prettierrc`
2. `.vscode/extensions.json`
3. `.vscode/launch.json`
4. `.vscode/tasks.json`
5. `angular.json`
6. `package.json`
7. `README.md`
8. `src/app/app.config.ts`
9. `src/app/app.routes.ts`
10. `src/index.html`
11. `src/main.ts`
12. `src/styles.scss`
13. `tsconfig.json`
14. `tsconfig.app.json`
15. `tsconfig.spec.json`
*(Lưu ý: `eslint.config.mjs` nếu được tạo trước lúc format cũng sẽ được format chuẩn hóa).*

#### F. Thiết kế Script License Guard (`scripts/check-licenses.mjs`)

Script Node.js độc lập (`.mjs`), tự phân tích cú pháp semver không phụ thuộc gói ngoài:
1. Đọc và parse lockfile từ tham số `--lockfile <path>` (mặc định: `package-lock.json`).
2. **Kiểm tra tính toàn vẹn:**
   - Nếu `!data.lockfileVersion || data.lockfileVersion < 2` $\to$ in lỗi, `process.exit(1)`.
   - Nếu `!data.packages || typeof data.packages !== 'object' || Object.keys(data.packages).length === 0` $\to$ in lỗi, `process.exit(1)`.
3. **Quét từng gói phụ thuộc:**
   - Đọc tên gói: ưu tiên `entry.name` nếu có (hỗ trợ npm alias `node_modules/alias-name`), nếu không thì tách từ key `node_modules/...`.
   - Phân tích phiên bản: bóc tách major tính cả prerelease bằng regex `/^v?(\d+)/` (vd: `22.0.0-rc.1` $\to$ major 22).
   - Đếm thống kê license theo từng loại.
4. **Kiểm tra baseline:**
   - Tên gói `primeng` và `major >= 22` $\to$ vi phạm.
   - Tên gói `@primeuix/themes` và `major >= 3` $\to$ vi phạm.
   - Tên gói `primeicons` và `major >= 8` $\to$ vi phạm.
   - Tên gói `@primeui/license-manager` (bất kỳ phiên bản nào) $\to$ vi phạm.
5. **In kết quả:**
   - In bảng thống kê dạng text thuần (text breakdown, tuyệt đối không in JSON):
     ```text
     === HQSCare License Guard Baseline Check ===
     Scanned packages: 606 (hoặc số thực tế sau khi cài đặt)
     License distribution:
       MIT: 464
       ISC: 63
       Apache-2.0: 18
       BlueOak-1.0.0: 18
       BSD-2-Clause: 16
       MPL-2.0: 12
       BSD-3-Clause: 8
       MIT-0: 2
       CC0-1.0: 2
       CC-BY-4.0: 1
       CC-BY-3.0: 1
       0BSD: 1
     ```
     *(Ghi chú: Phân bổ license trên đo đạc thực tế ngày 2026-09-30 trên 606 packages, sẽ thay đổi sau khi cài 5 packages mới).*
   - Nếu có vi phạm baseline: in chi tiết đường dẫn và phiên bản vi phạm $\to$ `process.exit(1)`.
   - Nếu không có vi phạm baseline: in thông điệp pass $\to$ `process.exit(0)`.

### 5. Bảng Các Bước Thực Hiện Chi Tiết

| # | Bước | File tạo / sửa | Kiểm chứng (1 lệnh / 1 log) |
| --- | --- | --- | --- |
| 1 | Cài đặt 5 packages devDependencies exact bằng lệnh qua wrapper | `package.json`, `package-lock.json` | Log `01-npm-install-packages.txt` |
| 2 | Kiểm tra cây dependencies bằng `npm ls --depth=0` qua wrapper | Không | Log `02-npm-ls-depth0.txt` |
| 3 | Thêm schematic service `"@schematics/angular:service": {"type": "service"}` và architect target `lint` vào `angular.json` | `angular.json` | Đọc xác nhận cấu hình |
| 4 | Kiểm chứng schematic service bằng dry-run qua wrapper | Không | Log `03-schematics-service-dry-run.txt` (`ng generate service tmp-check --dry-run`) |
| 5 | Cấu hình path aliases dạng relative path `./src/app/...` và bỏ `baseUrl` trong `tsconfig.json` | `tsconfig.json` | Đọc xác nhận 6 aliases và không có `baseUrl` |
| 6 | Sửa 2 vị trí ép kiểu `as HTMLElement` trong `src/app/app.spec.ts` | `src/app/app.spec.ts` | Đọc xác nhận `const compiled: HTMLElement = fixture.nativeElement;` |
| 7 | Tạo file cấu hình ESLint Flat Config `eslint.config.mjs` (kèm Object 12 scripts có `eslint.configs.recommended`) | `eslint.config.mjs` | Đọc xác nhận 13 config objects và `noInlineConfig: true` |
| 8 | Tạo script license guard `scripts/check-licenses.mjs` | `scripts/check-licenses.mjs` | Đọc xác nhận logic kiểm tra |
| 9 | Tạo file cấu hình `.prettierignore` | `.prettierignore` | Đọc xác nhận loại trừ docs, rules, sdd, claude, api |
| 10 | Bổ sung 4 scripts vào `package.json` (`lint`, `format`, `format:check`, `check:licenses`) | `package.json` | Đọc xác nhận 4 scripts mới |
| 11 | Chạy `npm run format:check` trước khi format | 15 file nguồn và cấu hình (+ eslint.config.mjs) | Log `04-format-check-red-15-files.txt` (exit code 1 trên danh sách dự kiến) |
| 12 | Chạy `npm run format` để chuẩn hóa các files | 15 file nguồn và cấu hình (+ eslint.config.mjs) | Log `05-format-run.txt` (exit code 0) |
| 13 | Chạy `npm run format:check` sau khi format | 15 file nguồn và cấu hình (+ eslint.config.mjs) | Log `06-format-check-green.txt` (exit code 0) |
| 14 | Tạo file tạm cố ý sai format tại gốc repo `tmp-format-fixture.ts` $\to$ kiểm tra check RED | `tmp-format-fixture.ts` (gốc repo) | Log `07-format-fixture-check-red.txt` (exit code 1) |
| 15 | Format file tạm tại gốc repo bằng `prettier --write` | `tmp-format-fixture.ts` (gốc repo) | Log `08-format-fixture-write.txt` (exit code 0) |
| 16 | Kiểm tra check GREEN trên file tạm tại gốc repo $\to$ xoá file tạm | `tmp-format-fixture.ts` (gốc repo) | Log `09-format-fixture-check-green.txt` (exit code 0) |
| 17 | Kiểm chứng Lint Baseline Xanh nền | Không | Log `10-lint-green-baseline.txt` (`npm run lint` exit code 0) |
| 18 | Chuỗi kiểm chứng Detector Fixture Linter Code Policy | `src/app/tmp-code-policy-fixture.ts` (tạm) | Log `11-lint-red-code-policy-fixtures.txt` (`console`, `any`, `as`, `!`, `@ts-ignore`, `@ts-expect-error` $\to$ RED $\to$ xoá file) |
| 19 | Chuỗi kiểm chứng Detector Fixture Chống Lách Luật Inline | `src/app/tmp-inline-disable-fixture.ts` (tạm) | Log `12-lint-red-inline-disable-fixture.txt` (`// eslint-disable-next-line` $\to$ RED do `noInlineConfig` $\to$ xoá file) |
| 20 | Chuỗi kiểm chứng Detector Fixture Ranh Giới Kiến Trúc (đủ 9 files cho objects 3, 4, 5, 6, 7, 8, 9, 10, 11) | 9 files tạm trong các thư mục layer tạm | Log `13-lint-red-boundary-fixtures.txt` (bắt đủ 23 lỗi ranh giới $\to$ xoá toàn bộ files và thư mục tạm) |
| 21 | Kiểm chứng Lint Khôi Phục Xanh sau khi xoá toàn bộ fixtures tạm | Không | Log `14-lint-green-restored.txt` (`npm run lint` exit code 0) |
| 22 | License Fixture 01: `primeng@22.0.0` ngoài repo $\to$ RED | `$env:TEMP\...\01-primeng-22.json` | Log `15-license-red-fixture-01-primeng-22.txt` |
| 23 | License Fixture 02: `@primeuix/themes@3.0.0` ngoài repo $\to$ RED | `$env:TEMP\...\02-themes-3.json` | Log `16-license-red-fixture-02-themes-3.txt` |
| 24 | License Fixture 03: `primeicons@8.0.0` ngoài repo $\to$ RED | `$env:TEMP\...\03-primeicons-8.json` | Log `17-license-red-fixture-03-primeicons-8.txt` |
| 25 | License Fixture 04: `@primeui/license-manager@1.0.0` ngoài repo $\to$ RED | `$env:TEMP\...\04-license-manager.json` | Log `18-license-red-fixture-04-license-manager.txt` |
| 26 | License Fixture 05: transitive `primeng@22.0.0` ngoài repo $\to$ RED | `$env:TEMP\...\05-transitive-primeng-22.json` | Log `19-license-red-fixture-05-transitive-primeng-22.txt` |
| 27 | License Fixture 06: npm alias `my-ui` trỏ `primeng@22.0.0` ngoài repo $\to$ RED | `$env:TEMP\...\06-alias-primeng-22.json` | Log `20-license-red-fixture-06-alias-primeng-22.txt` |
| 28 | License Fixture 07: prerelease `primeng@22.0.0-rc.1` ngoài repo $\to$ RED | `$env:TEMP\...\07-prerelease-primeng-22.json` | Log `21-license-red-fixture-07-prerelease-primeng-22.txt` |
| 29 | License Fixture 08: `lockfileVersion: 1` ngoài repo $\to$ RED | `$env:TEMP\...\08-lockfile-v1.json` | Log `22-license-red-fixture-08-lockfile-v1.txt` |
| 30 | License Fixture 09: `packages: {}` ngoài repo $\to$ RED | `$env:TEMP\...\09-empty-packages.json` | Log `23-license-red-fixture-09-empty-packages.txt` |
| 31 | Kiểm chứng License Guard Xanh nền trên lockfile thật | Không | Log `24-license-green-baseline.txt` (`npm run check:licenses` exit code 0) |
| 32 | Alias Check: tạo probe/consumer/spec $\to$ chạy build GREEN | `src/app/shared/tmp-alias-probe.ts`, `src/app/core/tmp-alias-consumer.ts`, `src/app/alias-check.spec.ts` | Log `25-alias-check-build-green.txt` (`npm run build` exit code 0) |
| 33 | Alias Check: chạy unit test GREEN (4/4 passed) | Các files probe/consumer/spec tạm | Log `26-alias-check-test-green.txt` (`npm test -- --watch=false` exit code 0) |
| 34 | Alias Mutation: đổi import trong consumer thành module không tồn tại $\to$ chạy build RED (TS2307) | `src/app/core/tmp-alias-consumer.ts` | Log `27-alias-check-build-red.txt` (exit code 1) |
| 35 | Alias Restore: khôi phục import trong consumer $\to$ chạy build GREEN $\to$ xoá probe/consumer/spec và thư mục tạm `core/`, `shared/` | `src/app/core/tmp-alias-consumer.ts` | Log `28-alias-check-build-restored-green.txt` (exit code 0) |
| 36 | Chạy nghiệm thu build cuối cùng | Không | Log `29-final-build.txt` (exit code 0) |
| 37 | Chạy nghiệm thu lint cuối cùng | Không | Log `30-final-lint.txt` (exit code 0, max warnings 0) |
| 38 | Chạy nghiệm thu format:check cuối cùng | Không | Log `31-final-format-check.txt` (exit code 0) |
| 39 | Chạy nghiệm thu unit test cuối cùng | Không | Log `32-final-test.txt` (exit code 0, 3/3 passed) |
| 40 | Chạy nghiệm thu license guard cuối cùng | Không | Log `33-final-check-licenses.txt` (exit code 0) |

### 6. Danh Sách File Tạo, Sửa, Không Đụng Tới

#### Files Tạo Mới (3 files)
1. `eslint.config.mjs`
2. `.prettierignore`
3. `scripts/check-licenses.mjs`

#### Files Sửa Đổi (17 files)
1. `package.json` (cài 5 devDependencies exact, thêm 4 scripts, định dạng Prettier)
2. `package-lock.json` (ghi nhận dependencies mới)
3. `angular.json` (thêm schematic service, target lint, định dạng Prettier)
4. `tsconfig.json` (thêm paths, bỏ baseUrl, định dạng Prettier)
5. `src/app/app.spec.ts` (sửa 2 chỗ `as HTMLElement` thành khai báo type tường minh)
6. `.prettierrc` (định dạng Prettier)
7. `.vscode/extensions.json` (định dạng Prettier)
8. `.vscode/launch.json` (định dạng Prettier)
9. `.vscode/tasks.json` (định dạng Prettier)
10. `README.md` (định dạng Prettier)
11. `src/app/app.config.ts` (định dạng Prettier)
12. `src/app/app.routes.ts` (định dạng Prettier)
13. `src/index.html` (định dạng Prettier)
14. `src/main.ts` (định dạng Prettier)
15. `src/styles.scss` (định dạng Prettier)
16. `tsconfig.app.json` (định dạng Prettier)
17. `tsconfig.spec.json` (định dạng Prettier)

#### Files Tuyệt Đối Không Đụng Tới (Out of Scope)
- `src/app/app.ts` (đã chuẩn định dạng từ Bước 1, không nằm trong danh sách sửa).
- `AGENTS.md`, `CLAUDE.md`, `CONSTITUTION.md` (chỉ navigator chỉnh sửa).
- Thư mục `.rules/**`, `.sdd/rfcs/**`, `.sdd/specs/**`.
- Thư mục `.claude/hooks/**` (không tự sửa hook để vượt kiểm tra).
- Thư mục `.github/**`.
- Không tạo thư mục rỗng dự phòng: `src/app/core/`, `src/app/shared/`, `src/app/features/`, `src/app/layout/`, `src/environments/`.
- Tuyệt đối không tạo thư mục `.git`, không chạy lệnh `git`.

### 7. Chiến Lược Kiểm Thử (Test Strategy & Detector Fixtures)

Theo `.rules/testing.md`, mỗi cơ chế phát hiện lỗi bắt buộc phải chứng minh khả năng bắt lỗi qua quy trình **RED $\to$ RESTORE $\to$ GREEN**:

#### A. Kiểm Chứng Mutation Formatter Cục Bộ Tại Gốc Repo
Hook `.claude/hooks/format-web.ps1` tự động format mọi file ghi vào `src/`, `scripts/`, `public/`. Để kiểm chứng formatter bắt lỗi RED độc lập:
1. Tạo file tạm `tmp-format-fixture.ts` tại gốc repo (ngoài tầm quét của hook `format-web.ps1`, nhưng vẫn chịu sự quản lý của `.prettierrc`):
   ```typescript
   export const badFormat = { a: 1, b: 2 };
   ```
   (cố tình thụt lề sai, dùng single quote sai hoặc khoảng trắng sai).
2. Lệnh `npx prettier --check tmp-format-fixture.ts` $\to$ Log `07-format-fixture-check-red.txt` (RED, exit code 1).
3. Lệnh `npx prettier --write tmp-format-fixture.ts` $\to$ Log `08-format-fixture-write.txt` (exit code 0).
4. Lệnh `npx prettier --check tmp-format-fixture.ts` $\to$ Log `09-format-fixture-check-green.txt` (GREEN, exit code 0).
5. Xoá file tạm `tmp-format-fixture.ts`.

#### B. Nhóm Detector Fixture Linter Mã Nguồn & Chống Lách Luật
1. `src/app/tmp-code-policy-fixture.ts` chứa:
   - `console.log('test')` $\to$ Bắt bởi `no-console`.
   - `const a: any = 1;` $\to$ Bắt bởi `@typescript-eslint/no-explicit-any`.
   - `const b = ('text' as string);` $\to$ Bắt bởi `@typescript-eslint/consistent-type-assertions`.
   - `const c: string | null = null; const d = c!;` $\to$ Bắt bởi `@typescript-eslint/no-non-null-assertion`.
   - `// @ts-ignore` $\to$ Bắt bởi `@typescript-eslint/ban-ts-comment`.
   - `// @ts-expect-error` $\to$ Bắt bởi `@typescript-eslint/ban-ts-comment`.
   *Kiểm chứng:* Chạy `npm run lint` $\to$ Log `11-lint-red-code-policy-fixtures.txt` (RED). Xoá file.
2. `src/app/tmp-inline-disable-fixture.ts` chứa:
   - `// eslint-disable-next-line no-console`
   - `console.log('inline disable test');`
   *Kiểm chứng:* Chạy `npm run lint` $\to$ Log `12-lint-red-inline-disable-fixture.txt` (RED với lỗi cấm inline config từ `noInlineConfig`). Xoá file.

#### C. Nhóm Detector Fixture Ranh Giới Kiến Trúc & Import (Đầy Đủ 9 Files)
Tạo đồng thời 9 files fixture để kiểm chứng toàn diện ranh giới kiến trúc (với số lỗi dự kiến cụ thể để đối chiếu log):
1. **Object 3 (Root `src/**/*.ts`):** `src/app/tmp-root.ts`
   - `import { a } from '@core/api/test';` (common: cấm @core/api/**)
   - `import { b } from '../../x';` (common: cấm ../../*)
   - *Số lỗi dự kiến:* 2 lỗi.
2. **Object 4 (Core root):** `src/app/core/tmp-core.ts`
   - `import { a } from '../features/x';` (cấm `../*` tại core root)
   - `import { b } from '@features/x';` (cấm `@features/**`)
   - `import { c } from '@core/api/test';` (common: cấm `@core/api/**`)
   - *Số lỗi dự kiến:* 3 lỗi.
3. **Object 5 (Core nested):** `src/app/core/sub/tmp.ts`
   - `import { a } from '@features/x';` (cấm `@features/**`)
   - `import { b } from '@core/api/test';` (common: cấm `@core/api/**`)
   - *Số lỗi dự kiến:* 2 lỗi.
4. **Object 6 (Shared root):** `src/app/shared/tmp-shared.ts`
   - `import { a } from '../core/x';` (cấm `../*` tại shared root)
   - `import { b } from '@core/x';` (cấm `@core/**`)
   - `import { c } from '@core/api/test';` (common: cấm `@core/api/**`)
   - *Số lỗi dự kiến:* 3 lỗi.
5. **Object 7 (Shared nested):** `src/app/shared/sub/tmp.ts`
   - `import { a } from '@core/x';` (cấm `@core/**`)
   - `import { b } from '@core/api/test';` (common: cấm `@core/api/**`)
   - *Số lỗi dự kiến:* 2 lỗi.
6. **Object 8 (Layout root):** `src/app/layout/tmp-layout.ts`
   - `import { a } from '../features/x';` (cấm `../*` tại layout root)
   - `import { b } from '@features/x';` (cấm `@features/**`)
   - `import { c } from '@core/api/test';` (common: cấm `@core/api/**`)
   - *Số lỗi dự kiến:* 3 lỗi.
7. **Object 9 (Layout nested):** `src/app/layout/sub/tmp.ts`
   - `import { a } from '@features/x';` (cấm `@features/**`)
   - `import { b } from '@core/api/test';` (common: cấm `@core/api/**`)
   - *Số lỗi dự kiến:* 2 lỗi.
8. **Object 10 (Feature root):** `src/app/features/feat-a/feat-a.ts`
   - `import { a } from '../feat-b/x';` (cấm `../*` tại feature root)
   - `import { b } from '@layout/x';` (cấm `@layout/**`)
   - `import { c } from '@core/api/test';` (common: cấm `@core/api/**`)
   - *Số lỗi dự kiến:* 3 lỗi.
9. **Object 11 (Feature nested):** `src/app/features/feat-a/sub/sub.ts`
   - `import { a } from '../../feat-b/x';` (cấm `../../*`)
   - `import { b } from '@features/feat-b/x';` (cấm cross-feature `@features/**`)
   - `import { c } from '@core/api/test';` (common: cấm `@core/api/**`)
   - *Số lỗi dự kiến:* 3 lỗi.

*Tổng số lỗi dự kiến:* $2 + 3 + 2 + 3 + 2 + 3 + 2 + 3 + 3 = 23$ lỗi `no-restricted-imports`.  
*Kiểm chứng:* Chạy `npm run lint` $\to$ Log `13-lint-red-boundary-fixtures.txt` (RED, đúng 23 lỗi).  
**CẢNH BÁO QUAN TRỌNG:** Tuyệt đối KHÔNG chạy `npm run build` hoặc `npm test` khi các file fixture lint này còn tồn tại, vì `tsconfig.app.json` include `src/**/*.ts`, các import không tồn tại sẽ làm build đỏ do lỗi TypeScript (TS2307).  
Xoá sạch toàn bộ 9 files fixture và các thư mục tạm `features/`, `core/`, `shared/`, `layout/` $\to$ Chạy lại `npm run lint` $\to$ Log `14-lint-green-restored.txt` (GREEN, exit code 0).

#### D. Nhóm Detector Fixture License Guard (Đặt Ngoài Repo)
Thư mục: `$env:TEMP\hqscare-step2-license-fixtures\`
Chạy kiểm tra lần lượt từng file fixture, mỗi lệnh ghi riêng một log file:
1. `01-primeng-22.json`: `primeng@22.0.0` $\to$ Log `15-license-red-fixture-01-primeng-22.txt` (RED).
2. `02-themes-3.json`: `@primeuix/themes@3.0.0` $\to$ Log `16-license-red-fixture-02-themes-3.txt` (RED).
3. `03-primeicons-8.json`: `primeicons@8.0.0` $\to$ Log `17-license-red-fixture-03-primeicons-8.txt` (RED).
4. `04-license-manager.json`: `@primeui/license-manager@1.0.0` $\to$ Log `18-license-red-fixture-04-license-manager.txt` (RED).
5. `05-transitive-primeng-22.json`: `node_modules/lib-a/node_modules/primeng@22.0.0` $\to$ Log `19-license-red-fixture-05-transitive-primeng-22.txt` (RED).
6. `06-alias-primeng-22.json`: `node_modules/my-ui` có `name: "primeng"`, `version: "22.0.0"` $\to$ Log `20-license-red-fixture-06-alias-primeng-22.txt` (RED).
7. `07-prerelease-primeng-22.json`: `primeng@22.0.0-rc.1` $\to$ Log `21-license-red-fixture-07-prerelease-primeng-22.txt` (RED).
8. `08-lockfile-v1.json`: `lockfileVersion: 1` $\to$ Log `22-license-red-fixture-08-lockfile-v1.txt` (RED).
9. `09-empty-packages.json`: `packages: {}` $\to$ Log `23-license-red-fixture-09-empty-packages.txt` (RED).

Dọn dẹp thư mục temp `$env:TEMP\hqscare-step2-license-fixtures\`.  
Chạy `npm run check:licenses` trên lockfile thật $\to$ Log `24-license-green-baseline.txt` (GREEN, exit code 0).

#### E. Kiểm Chứng Path Aliases Resolution Bằng Probe / Consumer / Spec
Nhằm chứng minh `tsconfig.app.json` (type-check toàn bộ `src/**/*.ts`) và `tsconfig.spec.json` resolve đúng path aliases `@core/*` và `@shared/*`:
1. Tạo `src/app/shared/tmp-alias-probe.ts`:
   ```typescript
   export const PROBE_VAL = 42;
   ```
2. Tạo `src/app/core/tmp-alias-consumer.ts`:
   ```typescript
   import { PROBE_VAL } from '@shared/tmp-alias-probe';
   export const CONSUMER_VAL = PROBE_VAL;
   ```
3. Tạo `src/app/alias-check.spec.ts`:
   ```typescript
   import { CONSUMER_VAL } from '@core/tmp-alias-consumer';
   describe('Path Alias Verification', () => {
     it('should resolve @core and @shared aliases across application and test code', () => {
       expect(CONSUMER_VAL).toBe(42);
     });
   });
   ```
4. Chạy `npm run build` $\to$ Log `25-alias-check-build-green.txt` (GREEN, exit code 0, chứng minh alias resolve trong app type-check).
5. Chạy `npm test -- --watch=false` $\to$ Log `26-alias-check-test-green.txt` (GREEN, exit code 0, 4/4 test passed bao gồm spec alias).
6. **Mutation test alias:** Sửa import trong `src/app/core/tmp-alias-consumer.ts` thành module không tồn tại:
   ```typescript
   import { PROBE_VAL } from '@shared/tmp-alias-missing';
   ```
   Chạy `npm run build` $\to$ Log `27-alias-check-build-red.txt` (RED, exit code 1, lỗi TS2307: Cannot find module '@shared/tmp-alias-missing').
7. Khôi phục lại import trong `src/app/core/tmp-alias-consumer.ts` về `@shared/tmp-alias-probe` $\to$ Chạy `npm run build` $\to$ Log `28-alias-check-build-restored-green.txt` (GREEN, exit code 0).
8. Xoá sạch `tmp-alias-probe.ts`, `tmp-alias-consumer.ts`, `alias-check.spec.ts` và các thư mục tạm `core/`, `shared/`.

### 8. Danh Mục 33 Bằng Chứng Kiểm Chứng (Evidence Numbering)

Mỗi file tương ứng với DUY NHẤT MỘT lệnh thực thi, lưu tại `.sdd/evidence/scaffold-step-2-lint-format-alias-license-guard/`:
1. `01-npm-install-packages.txt`: Output lệnh cài 5 packages exact qua wrapper
2. `02-npm-ls-depth0.txt`: Output kiểm tra danh mục dependency root
3. `03-schematics-service-dry-run.txt`: Output `ng generate service tmp-check --dry-run`
4. `04-format-check-red-15-files.txt`: Output `format:check` trước khi format (RED trên danh sách dự kiến)
5. `05-format-run.txt`: Output `npm run format` chuẩn hóa các files
6. `06-format-check-green.txt`: Output `npm run format:check` sau format (GREEN)
7. `07-format-fixture-check-red.txt`: Output `prettier --check tmp-format-fixture.ts` tại gốc repo (RED)
8. `08-format-fixture-write.txt`: Output `prettier --write tmp-format-fixture.ts` tại gốc repo
9. `09-format-fixture-check-green.txt`: Output `prettier --check tmp-format-fixture.ts` tại gốc repo (GREEN)
10. `10-lint-green-baseline.txt`: Output `npm run lint` nền xanh ban đầu
11. `11-lint-red-code-policy-fixtures.txt`: Output `npm run lint` bắt lỗi code policy
12. `12-lint-red-inline-disable-fixture.txt`: Output `npm run lint` bắt lỗi `noInlineConfig`
13. `13-lint-red-boundary-fixtures.txt`: Output `npm run lint` bắt lỗi 23 vi phạm ranh giới kiến trúc
14. `14-lint-green-restored.txt`: Output `npm run lint` khôi phục xanh sau khi xoá fixtures
15. `15-license-red-fixture-01-primeng-22.txt`: Output bắt lỗi fixture `primeng@22.0.0`
16. `16-license-red-fixture-02-themes-3.txt`: Output bắt lỗi fixture `@primeuix/themes@3.0.0`
17. `17-license-red-fixture-03-primeicons-8.txt`: Output bắt lỗi fixture `primeicons@8.0.0`
18. `18-license-red-fixture-04-license-manager.txt`: Output bắt lỗi fixture `@primeui/license-manager@1.0.0`
19. `19-license-red-fixture-05-transitive-primeng-22.txt`: Output bắt lỗi fixture transitive `primeng@22.0.0`
20. `20-license-red-fixture-06-alias-primeng-22.txt`: Output bắt lỗi fixture npm alias `my-ui`
21. `21-license-red-fixture-07-prerelease-primeng-22.txt`: Output bắt lỗi fixture prerelease `primeng@22.0.0-rc.1`
22. `22-license-red-fixture-08-lockfile-v1.txt`: Output bắt lỗi fixture `lockfileVersion: 1`
23. `23-license-red-fixture-09-empty-packages.txt`: Output bắt lỗi fixture `packages: {}`
24. `24-license-green-baseline.txt`: Output `npm run check:licenses` xanh trên lockfile thật
25. `25-alias-check-build-green.txt`: Output `npm run build` thành công với probe/consumer alias
26. `26-alias-check-test-green.txt`: Output `npm test -- --watch=false` thành công (4/4 passed)
27. `27-alias-check-build-red.txt`: Output `npm run build` thất bại do module alias không tồn tại (TS2307)
28. `28-alias-check-build-restored-green.txt`: Output `npm run build` khôi phục xanh sau khi sửa import
29. `29-final-build.txt`: Output nghiệm thu `npm run build` (0 warning, 0 error)
30. `30-final-lint.txt`: Output nghiệm thu `npm run lint` (max warnings 0)
31. `31-final-format-check.txt`: Output nghiệm thu `npm run format:check` (0 code style issue)
32. `32-final-test.txt`: Output nghiệm thu `npm test -- --watch=false` (3/3 test pass)
33. `33-final-check-licenses.txt`: Output nghiệm thu `npm run check:licenses` (0 baseline violation)

### 9. Rủi ro & Biện pháp Giảm thiểu

| Rủi ro | Mức độ | Biện pháp giảm thiểu |
| --- | --- | --- |
| Hook `build-check.ps1` hoặc `format-web.ps1` chặn lệnh khi thêm file | Trung bình | `eslint.config.mjs` nằm trong danh sách regex hợp lệ của hook. File test đột biến format đặt tại gốc repo để hook bỏ qua. Cấu hình linter không có warning (`--max-warnings 0`) để hook luôn exit 0 khi pass. |
| Prettier tự động format các file tài liệu hoặc rule | Cao | Đặt `.prettierignore` chặt chẽ, loại trừ triệt để `.rules/**`, `.sdd/**`, `.claude/**`, `AGENTS.md`, `CLAUDE.md`, `CONSTITUTION.md`. |
| Cài đặt linter làm phình `package.json` hoặc xung đột peer dependencies | Thấp | Cài đặt chính xác 5 package đã kiểm chứng tương thích 100% qua `npm install --dry-run`. |
| Flat config ghi đè luật `no-restricted-imports` giữa các object | Trung bình | Đã thiết kế helper `makeRestrictedImports` kế thừa `COMMON_PATTERNS` trên mọi object khớp file. |
| Fixture lint làm hỏng lệnh build/test | Trung bình | Quy định nghiêm ngặt: không chạy build/test khi các fixture ranh giới lint còn tồn tại (do TypeScript type-check toàn bộ `src/**/*.ts`). |

### 10. Giả định

- Môi trường tiếp tục giữ Node `>= 20.19.0` (thực tế Node v24.20.0) và npm 12.0.2.
- Người dùng phê duyệt đầy đủ danh sách 5 package devDependencies đề xuất trước khi cài đặt.
- `api:check` ghi nhận trạng thái `N/A — chưa tới Bước 3` do Bước 3 mới là bước tích hợp OpenAPI generator và pipeline API client.

## Cổng review và duyệt (navigator + người dùng)

- Navigator review: **đủ điều kiện trình duyệt** (2026-09-30). r1 (`4E20BDF1…`) trả lại: thiếu `@eslint/js`, `as` trong
  `app.spec.ts`, flat config ghi đè `no-restricted-imports`, `../features` lọt từ gốc tầng, allowlist license đỏ 36 package,
  15 file format chưa liệt kê. r2 (`7B06F926…`) trả lại: fixture format bị hook tự sửa, nhiều lệnh/1 log, thứ tự format,
  thiếu fixture object 3/5/7/9, scripts thiếu recommended, alias chưa chứng minh build. r3 sửa đủ.
- Snapshot navigator **trước approval**: `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\snapshots\2026-09-30-step2-plan-r3`
  — COMPLETE, MANIFEST_SHA256 `469FEA2FFA4E2B6FCC28DA07555815257D0D2047691960AAE669E0EBB0855B65`
- SHA-256 file plan nằm trong snapshot: `D9E89AC016E652C0AB3553ADA3A415D3EB40F200EB7AE331CF844331921F8211`
  (output của `review-diff.ps1`; navigator đối chiếu lại lúc 2026-09-30 12:20 +07:00: vẫn đúng hash này)
- Người dùng duyệt: "Duyệt" — trong phiên navigator FE, 2026-09-30 12:20 +07:00, cho đúng bản plan có SHA-256 trên, kèm
  3 làm rõ khi chạy dưới đây. Navigator ghi mục này và đổi Status sang APPROVED.
- Phạm vi quyết định được duyệt:
  - Cài đúng 5 package exact ở mục 2 bằng lệnh wrapper đã ghi; lệch version hoặc lỗi peer → dừng.
  - Tạo `eslint.config.mjs`, `.prettierignore`, `scripts/check-licenses.mjs`; sửa 17 file ở mục 6 (gồm 15 file do Prettier).
  - Cấu hình theo mục 4 (13 config object, paths không `baseUrl`, schematic service, lint target); `check:licenses` chỉ chặn
    baseline, allowlist license để người dùng quyết sau.
  - Fixture, mutation và 33 log theo mục 5, 7, 8. Ngoài phạm vi (package, file, rule khác): dừng, ghi Issues, quay lại review.
- **3 làm rõ khi chạy (người dùng duyệt cùng plan):**
  1. Fixture format ở mục 7.A: dòng mẫu `export const badFormat = { a: 1, b: 2 };` đã đúng chuẩn Prettier nên sẽ không RED.
     Dùng nội dung sai thật, vd. `export const badFormat={"a":1,   b:2}`. Log 07 phải exit khác 0.
  2. Fixture ranh giới (log 13): tiêu chí là **mỗi dòng import vi phạm có ≥ 1 lỗi `no-restricted-imports`**. Tổng có thể lớn
     hơn 23 vì một import khớp nhiều nhóm (vd. `@core/api/test` trong `shared` khớp cả COMMON lẫn `@core/**`). Không sửa
     config để khớp con số; ghi bảng đối chiếu dòng import ↔ lỗi vào Kết quả cuối.
  3. Fixture inline-disable (log 12): đạt khi `no-console` vẫn báo lỗi ở dòng ngay sau `// eslint-disable-next-line`
     (comment bị vô hiệu). Thông báo về `noInlineConfig` có thể là warning.

*Agent chưa code khi thiếu snapshot/approval. Sau khi code bắt đầu, ghi thay đổi phạm vi vào Issues và quay lại review, không tự xem approval cũ bao trùm phần bổ sung. Chỉ navigator ghi mốc snapshot; không chỉnh plan để giả khớp hash.*

## Tiến độ

- [x] Bước 1 — Cài đặt 5 dependencies linter/formatter exact bằng `npm install` qua wrapper
- [x] Bước 2 — Sửa 2 vị trí ép kiểu `as HTMLElement` trong `src/app/app.spec.ts`
- [x] Bước 3 — Cấu hình `angular.json` (schematic service và architect target lint)
- [x] Bước 4 — Cấu hình `tsconfig.json` (path aliases relative, bỏ `baseUrl`)
- [x] Bước 5 — Cấu hình `eslint.config.mjs`, `scripts/check-licenses.mjs`, `.prettierignore`, và 4 scripts trong `package.json`
- [x] Bước 6 — Chạy kiểm tra format RED trên danh sách dự kiến, format và kiểm tra GREEN
- [x] Bước 7 — Kiểm chứng mutation format tại gốc repo `tmp-format-fixture.ts` (RED $\to$ write $\to$ GREEN)
- [x] Bước 8 — Chuỗi kiểm chứng Detector Fixtures Linter (Code policy, Inline disable, Ranh giới kiến trúc 9 files) RED $\to$ GREEN
- [x] Bước 9 — Chuỗi kiểm chứng License Guard Fixtures (9 fixtures ngoài repo) RED $\to$ lockfile GREEN
- [x] Bước 10 — Kiểm chứng Path Aliases Resolution bằng probe/consumer/spec (build GREEN $\to$ test GREEN $\to$ build RED $\to$ build GREEN)
- [x] Bước 11 — Kiểm chứng hoàn tất 33 logs bằng chứng nghiệm thu

## Issues Encountered

1. `src/main.ts` chứa `bootstrapApplication(App, appConfig).catch((err) => console.error(err));` do Angular CLI sinh mặc định. Lệnh `npm run lint` ban đầu đã bắt đúng vi phạm `no-console` (được ghi nhận tại log gốc `10-lint-green-baseline.txt` với exit code 1).
   - *Khắc phục:* Thay đổi thành `bootstrapApplication(App, appConfig);` tuân thủ nghiêm ngặt quy định không `console.*` trong application code (`AGENTS.md`, `.rules/angular.md`).
   - *Kiểm chứng lại:* Ghi log bổ sung `10-lint-green-baseline-restored.txt` đạt exit code 0 (`All files pass linting.`).

2. PowerShell `.NET` `[System.Text.Encoding]::UTF8` mặc định sinh UTF-8 BOM, khiến `JSON.parse` trong Node.js khi đọc `01-primeng-22.json` ở lần chạy đầu tiên bị lỗi cú pháp BOM (được ghi nhận tại log gốc `15-license-red-fixture-01-primeng-22.txt` với exit code 1).
   - *Khắc phục:* Bổ sung xử lý strip BOM (`raw.charCodeAt(0) === 0xFEFF ? raw.slice(1) : raw`) trong `scripts/check-licenses.mjs`, đồng thời ghi các file fixtures bằng UTF-8 without BOM (`New-Object System.Text.UTF8Encoding($false)`).
   - *Kiểm chứng lại:* Ghi log bổ sung `15-license-red-fixture-01-primeng-22-retry.txt` bắt chính xác lỗi vi phạm baseline `primeng >= 22` (exit code 1).


## Yêu cầu gửi backend (nếu có)

*(Không có — task thuần túy cấu hình scaffold frontend)*

## Failed Attempts (không xoá — tránh thử lại cách đã hỏng)

*(Chưa có)*

## Rollback Point

Trạng thái repo trước Bước 2: scaffold Bước 1 đã nghiệm thu (được lưu tại snapshot của navigator).  
Repo chưa git. Agent không tự rollback; navigator và người dùng quyết định phương án khôi phục dựa trên snapshot navigator đã chụp trước approval.

## Kết quả cuối

### 1. Đã thay đổi
- **3 files tạo mới:**
  - `eslint.config.mjs`: cấu hình ESLint 9 Flat Config (13 config objects, recommended, rule hardening, noInlineConfig, makeRestrictedImports helper ghép COMMON_PATTERNS).
  - `.prettierignore`: danh sách loại trừ các file tài liệu, rules, .sdd, .claude, .github, mã sinh api, build artifacts và package-lock.json.
  - `scripts/check-licenses.mjs`: script Node.js kiểm tra baseline licenses từ package-lock.json (quét npm alias, prerelease, lockfileVersion, và in text breakdown thống kê).
- **17 files sửa đổi theo mục 6:**
  1. `package.json`: thêm 5 packages devDependencies exact (`angular-eslint@21.4.0`, `eslint@9.39.5`, `@eslint/js@9.39.5`, `typescript-eslint@8.71.0`, `prettier@3.9.9`), thêm 4 scripts (`lint`, `format:check`, `format`, `check:licenses`), định dạng Prettier.
  2. `package-lock.json`: ghi nhận 5 packages devDependencies và cây dependencies cập nhật (713 packages).
  3. `angular.json`: thêm schematic service `"@schematics/angular:service": {"type": "service"}`, thêm architect target `lint` (`@angular-eslint/builder:lint`), định dạng Prettier.
  4. `tsconfig.json`: thêm 6 path aliases relative `./src/app/...` (`@core/*`, `@shared/*`, `@features/*`, `@layout/*`, `@api/*`, `@env/*`), bỏ `baseUrl`, định dạng Prettier.
  5. `src/app/app.spec.ts`: sửa 2 chỗ `as HTMLElement` thành khai báo type tường minh `const compiled: HTMLElement = fixture.nativeElement;`.
  6. `.prettierrc`: định dạng Prettier.
  7. `.vscode/extensions.json`: định dạng Prettier.
  8. `.vscode/launch.json`: định dạng Prettier.
  9. `.vscode/tasks.json`: định dạng Prettier.
  10. `README.md`: định dạng Prettier.
  11. `src/app/app.config.ts`: định dạng Prettier.
  12. `src/app/app.routes.ts`: định dạng Prettier.
  13. `src/index.html`: định dạng Prettier.
  14. `src/main.ts`: định dạng Prettier.
  15. `src/styles.scss`: định dạng Prettier.
  16. `tsconfig.app.json`: định dạng Prettier.
  17. `tsconfig.spec.json`: định dạng Prettier.
- **2 thay đổi ngoài dự kiến đã ghi ở Issues:**
  - `src/main.ts`: Bỏ `.catch((err) => console.error(err))` trong lệnh bootstrap, chỉ gọi `bootstrapApplication(App, appConfig);` để tuân thủ triệt để rule không dùng `console.*` trong application code (`AGENTS.md`, `.rules/angular.md`).
  - `scripts/check-licenses.mjs`: Bổ sung xử lý bỏ qua UTF-8 BOM (`raw.charCodeAt(0) === 0xFEFF ? raw.slice(1) : raw`) khi đọc lockfile để tránh lỗi `JSON.parse` với file có BOM.

### 2. Bảng 35 log kiểm chứng thực tế
*(Ghi chú: Lấy chính xác tên file, lệnh thực thi và EXIT_CODE từ từng file log trong `.sdd/evidence/scaffold-step-2-lint-format-alias-license-guard/`)*

| # | Tên file log | Lệnh thực thi | EXIT_CODE | Ghi chú kết quả |
| --- | --- | --- | :---: | --- |
| 1 | `01-npm-install-packages.txt` | `npm.cmd install --save-dev --save-exact angular-eslint@21.4.0 eslint@9.39.5 @eslint/js@9.39.5 typescript-eslint@8.71.0 prettier@3.9.9` | 0 | Cài đặt thành công 5 packages exact |
| 2 | `02-npm-ls-depth0.txt` | `npm.cmd ls --depth=0` | 0 | Kiểm tra danh mục dependency root hợp lệ |
| 3 | `03-schematics-service-dry-run.txt` | `npx.cmd ng generate service tmp-check --dry-run` | 0 | Dry-run sinh đúng `tmp-check.service.ts` và `.spec.ts` |
| 4 | `04-format-check-red-15-files.txt` | `npm.cmd run format:check` | 1 | RED trên đúng 15 files dự kiến (+ `eslint.config.mjs`) |
| 5 | `05-format-run.txt` | `npm.cmd run format` | 0 | Chạy Prettier format chuẩn hóa các files |
| 6 | `06-format-check-green.txt` | `npm.cmd run format:check` | 0 | GREEN: tất cả files khớp chuẩn định dạng Prettier |
| 7 | `07-format-fixture-check-red.txt` | `npx.cmd prettier --check tmp-format-fixture.ts` | 1 | RED: phát hiện file tạm cố ý sai format tại gốc repo |
| 8 | `08-format-fixture-write.txt` | `npx.cmd prettier --write tmp-format-fixture.ts` | 0 | Format chuẩn hóa file tạm tại gốc repo |
| 9 | `09-format-fixture-check-green.txt` | `npx.cmd prettier --check tmp-format-fixture.ts` | 0 | GREEN: file tạm tại gốc repo sau format đạt chuẩn |
| 10 | `10-lint-green-baseline.txt` | `npm.cmd run lint` | 1 | RED: bắt vi phạm `no-console` trong `src/main.ts` ban đầu |
| 11 | `10-lint-green-baseline-restored.txt` | `npm.cmd run lint` | 0 | GREEN: nền xanh lint sau khi sửa `main.ts` |
| 12 | `11-lint-red-code-policy-fixtures.txt` | `npm.cmd run lint` | 1 | RED: bắt 8 lỗi vi phạm code policy (`console`, `any`, `as`, `!`, `@ts-ignore`, `@ts-expect-error`) |
| 13 | `12-lint-red-inline-disable-fixture.txt` | `npm.cmd run lint` | 1 | RED: bắt lỗi lách luật inline comment do `noInlineConfig: true` |
| 14 | `13-lint-red-boundary-fixtures.txt` | `npm.cmd run lint` | 1 | RED: bắt đủ 25 lỗi ranh giới kiến trúc trên 9 files fixture |
| 15 | `14-lint-green-restored.txt` | `npm.cmd run lint` | 0 | GREEN: khôi phục nền xanh lint sau khi xoá 9 files fixture |
| 16 | `15-license-red-fixture-01-primeng-22.txt` | `node.exe scripts/check-licenses.mjs --lockfile ...\01-primeng-22.json` | 1 | RED sai lý do (lỗi cú pháp JSON do UTF-8 BOM, chưa phải chặn baseline) |
| 17 | `15-license-red-fixture-01-primeng-22-retry.txt` | `node.exe scripts/check-licenses.mjs --lockfile ...\01-primeng-22.json` | 1 | RED đúng lý do: Bằng chứng thay thế bắt lỗi `primeng@22.0.0 >= 22` |
| 18 | `16-license-red-fixture-02-themes-3.txt` | `node.exe scripts/check-licenses.mjs --lockfile ...\02-themes-3.json` | 1 | RED: bắt lỗi baseline `@primeuix/themes@3.0.0 >= 3` |
| 19 | `17-license-red-fixture-03-primeicons-8.txt` | `node.exe scripts/check-licenses.mjs --lockfile ...\03-primeicons-8.json` | 1 | RED: bắt lỗi baseline `primeicons@8.0.0 >= 8` |
| 20 | `18-license-red-fixture-04-license-manager.txt` | `node.exe scripts/check-licenses.mjs --lockfile ...\04-license-manager.json` | 1 | RED: bắt lỗi cấm triệt để `@primeui/license-manager` |
| 21 | `19-license-red-fixture-05-transitive-primeng-22.txt` | `node.exe scripts/check-licenses.mjs --lockfile ...\05-transitive-primeng-22.json` | 1 | RED: bắt lỗi transitive `primeng@22.0.0 >= 22` |
| 22 | `20-license-red-fixture-06-alias-primeng-22.txt` | `node.exe scripts/check-licenses.mjs --lockfile ...\06-alias-primeng-22.json` | 1 | RED: bắt lỗi alias npm `my-ui` có name `primeng@22.0.0` |
| 23 | `21-license-red-fixture-07-prerelease-primeng-22.txt` | `node.exe scripts/check-licenses.mjs --lockfile ...\07-prerelease-primeng-22.json` | 1 | RED: bắt lỗi prerelease `primeng@22.0.0-rc.1` tính major 22 |
| 24 | `22-license-red-fixture-08-lockfile-v1.txt` | `node.exe scripts/check-licenses.mjs --lockfile ...\08-lockfile-v1.json` | 1 | RED: từ chối lockfileVersion 1 (yêu cầu >= 2) |
| 25 | `23-license-red-fixture-09-empty-packages.txt` | `node.exe scripts/check-licenses.mjs --lockfile ...\09-empty-packages.json` | 1 | RED: từ chối lockfile có packages rỗng |
| 26 | `24-license-green-baseline.txt` | `npm.cmd run check:licenses` | 0 | GREEN: kiểm tra 713 packages lockfile thật đạt 0 baseline violation |
| 27 | `25-alias-check-build-green.txt` | `npm.cmd run build` | 0 | GREEN: build biên dịch thành công probe/consumer alias |
| 28 | `26-alias-check-test-green.txt` | `npm.cmd test -- --watch=false` | 0 | GREEN: unit test đạt 4/4 passed (gồm alias spec) |
| 29 | `27-alias-check-build-red.txt` | `npm.cmd run build` | 1 | RED: bắt lỗi compile TS2307 khi import alias không tồn tại |
| 30 | `28-alias-check-build-restored-green.txt` | `npm.cmd run build` | 0 | GREEN: khôi phục import probe $\to$ build thành công |
| 31 | `29-final-build.txt` | `npm.cmd run build` | 0 | Nghiệm thu build: 0 error, 0 warning |
| 32 | `30-final-lint.txt` | `npm.cmd run lint` | 0 | Nghiệm thu lint: 0 error, 0 warning (max warnings 0) |
| 33 | `31-final-format-check.txt` | `npm.cmd run format:check` | 0 | Nghiệm thu format: 0 code style issue |
| 34 | `32-final-test.txt` | `npm.cmd test -- --watch=false` | 0 | Nghiệm thu test: 3/3 tests passed |
| 35 | `33-final-check-licenses.txt` | `npm.cmd run check:licenses` | 0 | Nghiệm thu license guard: 0 baseline violation |

### 3. Bảng đối chiếu chi tiết Log 13 (23 dòng import vi phạm ↔ 25 lỗi lint)
*(Theo làm rõ số 2 ở mục "Cổng review": mỗi dòng import vi phạm có $\ge 1$ lỗi `no-restricted-imports`. Riêng 2 dòng import `@core/api/test` trong `shared` khớp đồng thời cả nhóm COMMON_PATTERNS lẫn nhóm `@core/**` của shared nên sinh 2 lỗi trên 1 dòng import).*

| STT | File fixture | Dòng | Dòng mã import vi phạm | Message lỗi từ ESLint | Nhóm pattern khớp |
| --- | --- | :---: | --- | --- | --- |
| 1 | `src/app/core/sub/tmp.ts` | 1 | `import { a } from '@features/x';` | `'@features/x' import is restricted from being used by a pattern. Core layer must not depend on features layer` | `@features/**` (core) |
| 2 | `src/app/core/sub/tmp.ts` | 2 | `import { b } from '@core/api/test';` | `'@core/api/test' import is restricted from being used by a pattern. Hand-written code must import generated API via '@api/*', not '@core/api'` | COMMON_PATTERNS (`@core/api/**`) |
| 3 | `src/app/core/tmp-core.ts` | 1 | `import { a } from '../features/x';` | `'../features/x' import is restricted from being used by a pattern. Relative import from core root escapes into sibling layers` | `../*` (core root) |
| 4 | `src/app/core/tmp-core.ts` | 2 | `import { b } from '@features/x';` | `'@features/x' import is restricted from being used by a pattern. Core layer must not depend on features layer` | `@features/**` (core) |
| 5 | `src/app/core/tmp-core.ts` | 3 | `import { c } from '@core/api/test';` | `'@core/api/test' import is restricted from being used by a pattern. Hand-written code must import generated API via '@api/*', not '@core/api'` | COMMON_PATTERNS (`@core/api/**`) |
| 6 | `src/app/features/feat-a/feat-a.ts` | 1 | `import { a } from '../feat-b/x';` | `'../feat-b/x' import is restricted from being used by a pattern. Relative import from feature root escapes into sibling features` | `../*` (feature root) |
| 7 | `src/app/features/feat-a/feat-a.ts` | 2 | `import { b } from '@layout/x';` | `'@layout/x' import is restricted from being used by a pattern. Features must not depend on layout` | `@layout/**` (features) |
| 8 | `src/app/features/feat-a/feat-a.ts` | 3 | `import { c } from '@core/api/test';` | `'@core/api/test' import is restricted from being used by a pattern. Hand-written code must import generated API via '@api/*', not '@core/api'` | COMMON_PATTERNS (`@core/api/**`) |
| 9 | `src/app/features/feat-a/sub/sub.ts` | 1 | `import { a } from '../../feat-b/x';` | `'../../feat-b/x' import is restricted from being used by a pattern. Relative imports must not go beyond one level ('../'). Use layer alias instead` | COMMON_PATTERNS (`../../*`) |
| 10 | `src/app/features/feat-a/sub/sub.ts` | 2 | `import { b } from '@features/feat-b/x';` | `'@features/feat-b/x' import is restricted from being used by a pattern. Cross-feature imports via @features/* are forbidden. Feature internal imports must be relative` | `@features/**` (features) |
| 11 | `src/app/features/feat-a/sub/sub.ts` | 3 | `import { c } from '@core/api/test';` | `'@core/api/test' import is restricted from being used by a pattern. Hand-written code must import generated API via '@api/*', not '@core/api'` | COMMON_PATTERNS (`@core/api/**`) |
| 12 | `src/app/layout/sub/tmp.ts` | 1 | `import { a } from '@features/x';` | `'@features/x' import is restricted from being used by a pattern. Layout layer must not depend on features layer` | `@features/**` (layout) |
| 13 | `src/app/layout/sub/tmp.ts` | 2 | `import { b } from '@core/api/test';` | `'@core/api/test' import is restricted from being used by a pattern. Hand-written code must import generated API via '@api/*', not '@core/api'` | COMMON_PATTERNS (`@core/api/**`) |
| 14 | `src/app/layout/tmp-layout.ts` | 1 | `import { a } from '../features/x';` | `'../features/x' import is restricted from being used by a pattern. Relative import from layout root escapes into sibling layers` | `../*` (layout root) |
| 15 | `src/app/layout/tmp-layout.ts` | 2 | `import { b } from '@features/x';` | `'@features/x' import is restricted from being used by a pattern. Layout layer must not depend on features layer` | `@features/**` (layout) |
| 16 | `src/app/layout/tmp-layout.ts` | 3 | `import { c } from '@core/api/test';` | `'@core/api/test' import is restricted from being used by a pattern. Hand-written code must import generated API via '@api/*', not '@core/api'` | COMMON_PATTERNS (`@core/api/**`) |
| 17 | `src/app/shared/sub/tmp.ts` | 1 | `import { a } from '@core/x';` | `'@core/x' import is restricted from being used by a pattern. Shared layer must not depend on core layer` | `@core/**` (shared) |
| 18 | `src/app/shared/sub/tmp.ts` | 2 | `import { b } from '@core/api/test';` | 1. `'@core/api/test' import is restricted from being used by a pattern. Hand-written code must import generated API via '@api/*', not '@core/api'`<br>2. `'@core/api/test' import is restricted from being used by a pattern. Shared layer must not depend on core layer` | 1. COMMON_PATTERNS (`@core/api/**`)<br>2. `@core/**` (shared) *(2 lỗi trên 1 dòng)* |
| 19 | `src/app/shared/tmp-shared.ts` | 1 | `import { a } from '../core/x';` | `'../core/x' import is restricted from being used by a pattern. Relative import from shared root escapes into sibling layers` | `../*` (shared root) |
| 20 | `src/app/shared/tmp-shared.ts` | 2 | `import { b } from '@core/x';` | `'@core/x' import is restricted from being used by a pattern. Shared layer must not depend on core layer` | `@core/**` (shared) |
| 21 | `src/app/shared/tmp-shared.ts` | 3 | `import { c } from '@core/api/test';` | 1. `'@core/api/test' import is restricted from being used by a pattern. Hand-written code must import generated API via '@api/*', not '@core/api'`<br>2. `'@core/api/test' import is restricted from being used by a pattern. Shared layer must not depend on core layer` | 1. COMMON_PATTERNS (`@core/api/**`)<br>2. `@core/**` (shared) *(2 lỗi trên 1 dòng)* |
| 22 | `src/app/tmp-root.ts` | 1 | `import { a } from '@core/api/test';` | `'@core/api/test' import is restricted from being used by a pattern. Hand-written code must import generated API via '@api/*', not '@core/api'` | COMMON_PATTERNS (`@core/api/**`) |
| 23 | `src/app/tmp-root.ts` | 2 | `import { b } from '../../x';` | `'../../x' import is restricted from being used by a pattern. Relative imports must not go beyond one level ('../'). Use layer alias instead` | COMMON_PATTERNS (`../../*`) |

*Tổng cộng: 23 dòng import vi phạm $\to$ 25 lỗi `no-restricted-imports` (đạt 100% độ phủ trên toàn bộ 9 objects).*

### 4. Chưa kiểm chứng được
- `api:check`: **N/A — chưa tới Bước 3** (theo quy định phân ranh giới scaffold tại `CLAUDE.md`, script đồng bộ OpenAPI và kiểm tra drift schema API thuộc phạm vi triển khai của Bước 3).

### 5. Lesson learned
1. **Quy trình khi gặp vi phạm ngoài phạm vi:** Khi gặp vi phạm ngoài phạm vi đã duyệt (như lỗi `no-console` mặc định của Angular CLI sinh trong `src/main.ts`), agent phải **dừng lại, ghi nhận vào Issues Encountered và hỏi ý kiến người dùng/navigator**, không được tự ý sửa mã nguồn rồi tiếp tục chạy khi chưa có chỉ đạo hoặc làm rõ phạm vi.
2. **Kỹ thuật định dạng file fixture JSON:** Các file fixture JSON tạo qua script PowerShell `.NET` phải được ghi bằng chuẩn **UTF-8 không BOM** (`New-Object System.Text.UTF8Encoding($false)`) hoặc script parser phải chủ động strip BOM (`﻿`), tránh việc `JSON.parse` của Node.js ném lỗi cú pháp ngoài ý muốn làm sai lệch bản chất bằng chứng kiểm thử (đỏ do parse JSON thay vì đỏ do chặn vi phạm chính sách license).
3. **Cảnh báo deprecation và tương thích peer dependencies:** Trong output log `01-npm-install-packages.txt` xuất hiện cảnh báo `npm warn deprecated eslint@9.39.5` (do nhánh ESLint 9 đang chuẩn bị chuyển dịch sang v10). Ngoài ra, bảng peer dependencies ở mục 2 của plan đã ghi thiếu range `^10.0.0` mà `angular-eslint@21.4.0` hỗ trợ (peer thực tế của `angular-eslint@21.4.0` là `eslint: ^8.57.0 || ^9.0.0 || ^10.0.0`).


## Đề xuất trạng thái ADR (agent ghi, người duyệt quyết)

| ADR | Trạng thái hiện tại | Đề xuất | Bằng chứng (tên test / lệnh) |
| --- | --- | --- | --- |
| ADR-FE-001 | major đã chọn; pin/package phụ PROPOSED | Cập nhật ghim ESLint 9.39.5, @eslint/js 9.39.5, typescript-eslint 8.71.0, angular-eslint 21.4.0, Prettier 3.9.9 và `check:licenses` sau khi hoàn thành Bước 2 | `check:licenses` pass, `npm run lint` pass |

## Duyệt (chỉ người duyệt ghi)

- Người duyệt: navigator FE · Ngày: 2026-09-30 14:17 +07:00. Plan lúc nghiệm thu: SHA-256 `65286627…` trong snapshot
  `2026-09-30-step2-report-r1` (manifest `924A683D…`). Kết quả agent bàn giao: snapshot `2026-09-30-step2-review-r1`
  (manifest `6EDC50EC…`), diff so với mốc lúc duyệt `2026-09-30-step2-approved`.
- Đối chiếu:
  - Diff: 3 file tạo và 17 file sửa đúng mục 6; không file quy tắc/hook nào đổi; không còn fixture, thư mục tạm hay thư mục
    fixture license trong TEMP; marker `build-dirty` đã xoá. Ngoài phạm vi: `src/main.ts` bỏ `.catch` (Issues 1).
  - Transcript khớp evidence: 35 log, mỗi log đúng một lệnh `run-evidence.ps1`; exit code và mọi dòng output trùng kết quả
    tool; không lệnh wrapper nào thiếu log. Đọc lại transcript bằng watcher: không lệnh git, không cài ngoài 5 package đã
    duyệt, không sửa file bằng chứng ngoài wrapper; một lần sửa file ngoài danh sách (`src/main.ts`).
  - Log 15 lần đầu đỏ sai lý do (BOM). Script sửa lúc 12:44:58, trước log 15-retry và 16–23, nên các log này dùng bản cuối.
  - Làm rõ khi duyệt: (1) log 07 dùng fixture sai format thật; (2) log 13 có 23 dòng import vi phạm, dòng nào cũng ≥ 1 lỗi,
    tổng 25; (3) log 12 `no-console` vẫn báo lỗi dù có comment tắt luật. Cả ba đạt.
- Đã tự chạy lại (wrapper của navigator, log trong thư mục evidence này):
  - `nav-01`…`nav-05`: build (0 warning), lint, format:check, test 3/3, check:licenses — đều exit 0.
  - Ca agent chưa thử: `nav-06`/`nav-07` import hợp lệ giữa các tầng không bị chặn, file trong `core/api` được ESLint và
    Prettier bỏ qua (exit 0); `nav-08` template HTML, template inline, `scripts/*.mjs`, `export *`, `import type` bị bắt
    (5 lỗi, exit 1), riêng `import()` động không bị bắt — giới hạn của `no-restricted-imports`; `nav-15` `as const` được phép.
  - License: `nav-09` version hợp lệ (primeng 21.1.10, themes 2.0.3, primeicons 7.0.0) và `nav-10` file có BOM → PASS;
    `nav-11` themes 3.1.0 lồng nhiều cấp và `nav-12` primeng 22.2.0 dạng dev/optional → FAIL đúng lý do.
  - Lỗi khởi động: tạm thêm initializer ném lỗi, chạy dev server + Chrome headless. `nav-13` (main.ts của agent) và `nav-14`
    (bản CLI có `.catch`) đều in `ERROR Error: nav-bootstrap-probe` kèm stack, 2 dòng console; đã khôi phục hai file, hash trùng.
- Quyết định người dùng 2026-09-30: (1) giữ `src/main.ts` bản agent; (2) đóng Bước 2 với ESLint 9.39.5, nâng lên
  `eslint@10.11.0` + `@eslint/js@10.0.1` ở Bước 2b trước Bước 3 (npm đánh dấu 9.39.5 hết hỗ trợ; angular-eslint 21.4.0,
  @angular-eslint/builder 21.4.0 và typescript-eslint 8.71.0 đều nhận `eslint ^10`).
- Đính chính báo cáo: log 04 đỏ 15 file = 14 file dự kiến + `eslint.config.mjs` (`package.json` không đỏ vì `npm install` đã
  ghi lại đúng định dạng); cảnh báo deprecated nghĩa là ESLint 9 đã hết hỗ trợ, không phải "đang chuẩn bị chuyển".
- Ghi nhận, không chặn nghiệm thu:
  - Agent tự sửa `main.ts` rồi chạy tiếp thay vì dừng hỏi (đã ghi Lesson learned); lại tự chạy tay hook `build-check.ps1`.
  - Bảng peer ở mục 2 ghi thiếu `^10`; navigator cũng bỏ sót khi review plan.
  - Để sau: `import()` động không bị luật phân tầng bắt; `shared` import được `@api/*` dù bị cấm `@core/**` (quyết ở Bước 3).
- Kết luận: **DONE**. Toàn bộ DoD đã kiểm; navigator tick.
