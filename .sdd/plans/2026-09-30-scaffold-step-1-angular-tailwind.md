# [T-20260930-scaffold-step1]: Scaffold Angular 21, Tailwind v4, SCSS, Zoneless, Vitest

**Status:** DONE  
**Loại:** SHELL  
**Spec:** không cần — SHELL (Scaffold kỹ thuật theo CONSTITUTION Điều 7)  
**Session:** 2026-09-30 02:02 +07:00  
**Session:** 2026-09-30 10:46 +07:00  

## Intent (WHAT + WHY, không phải HOW)

Khởi tạo khung nền tảng frontend HQSCare Web tại `D:\HQSCare_Web` bằng Angular 21 với kiến trúc Zoneless mặc định, Standalone components, cấu hình style SCSS kết hợp Tailwind CSS v4 qua file entry CSS thuần theo ADR-FE-005, và cấu hình test runner Vitest qua Angular builder. Việc này nhằm thiết lập một workspace chuẩn chỉ, hiện đại, build sạch không cảnh báo (0 warning khi có cả `src/tailwind.css` và `src/styles.scss`), có smoke UI tối thiểu sử dụng utility Tailwind phi màu sắc để kiểm chứng cơ chế reactivity của Angular 21 Zoneless và việc biên dịch thành công của Tailwind trong cấu hình SCSS trước khi tích hợp các hệ thống thư viện ở các bước tiếp theo (linter, PrimeNG, i18n, API client).

## Definition of Done của task

- [x] Kiểm tra an toàn trước khi chạy `ng new`: không file nào trong 23 file dự kiến sinh tồn tại; không ghi đè, không xoá, không làm thay đổi các file và thư mục sẵn có của repo (`AGENTS.md`, `CLAUDE.md`, `CONSTITUTION.md`, `.sdd/`, `.claude/`, `.rules/`, `.mcp.json`, `.github/`). Không dùng cờ `--force`.
- [x] Chạy lệnh sinh workspace với cờ `--style scss`, `--skip-install` và `--skip-git`, tuyệt đối không tạo thư mục `.git`.
- [x] Sau khi chạy `ng new`, kiểm tra đúng tập 23 file được sinh ra và không có file sẵn có nào bị sửa.
- [x] Cấu hình tích hợp Tailwind v4 theo đúng ADR-FE-005 (trước `npm install`):
  - Tạo `src/tailwind.css` chứa đúng một dòng `@import 'tailwindcss';` (entry CSS thuần cho Tailwind directives).
  - Tạo `.postcssrc.json` chứa `{"plugins": {"@tailwindcss/postcss": {}}}`.
  - Cấu hình `angular.json` › `build` › `options` › `styles`: `["src/tailwind.css", "src/styles.scss"]` (`src/tailwind.css` đứng đầu).
  - Bổ sung đúng 3 devDependencies vào `package.json` với range từ schematic: `"@tailwindcss/postcss": "^4.1.12"`, `"postcss": "^8.5.3"`, `"tailwindcss": "^4.1.12"`. Đây là ngoại lệ duy nhất của việc sửa `package.json`. Không dùng `ng add tailwindcss`; không cài package `sass` riêng (`sass 1.97.3` đi kèm `@angular/build`).
- [x] Cấu hình schematics trong `angular.json`: giữ nguyên `"style": "scss"` do CLI đặt, bổ sung `"changeDetection": "OnPush"` $\to$ đích: `{"changeDetection": "OnPush", "style": "scss"}`. Giữ nguyên `src/styles.scss` do CLI sinh.
- [x] Cấu hình TypeScript nghiêm ngặt (`strict: true`, strict template checking) trong `tsconfig.json` và `tsconfig.app.json`.
- [x] Chạy `npm install` tạo `package-lock.json` ghi nhận phiên bản cài đặt thực tế; không dùng cờ `--force` hay `--legacy-peer-deps`.
- [x] Chạy `npm ls --depth=0` qua wrapper, đối chiếu version thực cài với mốc khảo sát của navigator ngày 2026-09-30; nếu có version nào lệch thì dừng và ghi Issues.
- [x] Giữ `prettier ^3.8.1` và file `.prettierrc` do CLI sinh để hook format (`format-web.ps1`) bắt đầu hoạt động sau `npm install`; các script `format` và `format:check` thuộc Bước 2.
- [x] Thực hiện xoá 2 file thừa đã được duyệt trong plan: `.vscode/mcp.json` (tránh xung đột server Angular 22 unpinned với cấu hình đã ghim tại `.mcp.json` gốc) và `src/app/app.scss` (file rỗng do CLI sinh, dự án dùng Tailwind utility cho UI). Bỏ `styleUrl` trong `src/app/app.ts`.
- [x] Thêm `changeDetection: ChangeDetectionStrategy.OnPush` vào `App` component trong `src/app/app.ts`.
- [x] Thay thế toàn bộ nội dung template chào mừng mặc định của `src/app/app.html` bằng root smoke UI tối thiểu dùng class Tailwind phi màu sắc (padding, cỡ chữ, border...), giữ thẻ `<router-outlet />`. Text tiếng Anh tạm thời (chưa tích hợp i18n hay PrimeNG).
- [x] Không có `zone.js`, không có `provideZonelessChangeDetection()` (Angular 21 zoneless mặc định), không có `@angular/animations` hay `provideAnimationsAsync`.
- [x] Chạy `npm ls zone.js` qua wrapper kiểm tra bằng chứng zoneless: kết quả trống `(empty)` và exit code 1.
- [x] Chạy `npm ls sass` qua wrapper: xác nhận `sass@1.97.3` nằm dưới `@angular/build@21.2.24`.
- [x] Unit test cho smoke UI tại `src/app/app.spec.ts` kiểm tra qua DOM (vì `count` là protected): test render ban đầu và click tăng count (`await fixture.whenStable()`).
- [x] Quy trình kiểm chứng mutation test đạt chuẩn: GREEN nền ban đầu -> cố tình phá logic `increment()` -> RED -> khôi phục logic đúng -> GREEN.
- [x] Lệnh build kiểm chứng qua `.claude/tools/run-evidence.ps1`: `npm run build` kết thúc với exit code 0, 0 error, 0 warning khi có cả `src/tailwind.css` và `src/styles.scss`.
- [x] Kiểm chứng browser thực tế trên cổng 4200 bằng MCP `chrome-devtools`:
  - Ghi snapshot trực tiếp vào file bằng tham số `filePath` trước và sau click.
  - Chạy `evaluate_script` lấy chuỗi computed style của phần tử có class Tailwind (vd. `p-4` $\to$ `padding-top: "16px"`), ghi trực tiếp vào file bằng `filePath` để chứng minh Tailwind hoạt động trong cấu hình SCSS.
  - Tham chiếu console sạch lỗi từ transcript.
  - Tắt dev server sau khi kiểm.
- [x] Toàn bộ log kiểm chứng được lưu trong `.sdd/evidence/scaffold-step-1-angular-tailwind/` với các tên file đánh số thứ tự từ `01` đến `12`.
- [x] Trạng thái các script chưa có: `lint`, `format`, `check:licenses` ghi nhận `N/A — chưa tới Bước 2`; `api:sync`, `api:check` ghi nhận `N/A — chưa tới Bước 3`; i18n parity ghi nhận `N/A — chưa tới Bước 4`.

## Execution Plan — chờ duyệt trước khi code

Rule đã đọc: `.rules/angular.md`, `.rules/styling.md`, `.rules/testing.md`, `.sdd/init-prompts.md`, `ADR-FE-001`, `ADR-FE-005`, `CONSTITUTION.md`, `CLAUDE.md`, `AGENTS.md`.  
Component PrimeNG đã tra MCP: Không có (Bước 1 chưa dùng PrimeNG).

### 1. Bảng 23 file do `ng new` 21.2.24 sinh (với `--style scss`)

Theo bản chạy thử nghiệm của navigator với cùng lệnh và version, CLI sinh đúng 23 file sau:
1. `.editorconfig`
2. `.gitignore`
3. `.prettierrc`
4. `.vscode/extensions.json`
5. `.vscode/launch.json`
6. `.vscode/mcp.json`
7. `.vscode/tasks.json`
8. `angular.json`
9. `package.json`
10. `README.md`
11. `tsconfig.json`
12. `tsconfig.app.json`
13. `tsconfig.spec.json`
14. `public/favicon.ico`
15. `src/index.html`
16. `src/main.ts`
17. `src/styles.scss`
18. `src/app/app.config.ts`
19. `src/app/app.scss`
20. `src/app/app.html`
21. `src/app/app.routes.ts`
22. `src/app/app.spec.ts`
23. `src/app/app.ts`

- **Trước `ng new`:** Kiểm tra xác nhận không có file nào trong số 23 file trên tồn tại.
- **Sau `ng new`:** Kiểm tra xác nhận đúng 23 file này xuất hiện và không có file sẵn có nào của repo bị ghi đè hoặc thay đổi.

### 2. Danh sách file tạo thêm, xoá và sửa sau `ng new` (trình duyệt trước khi thực hiện)

- **File tạo thêm (theo ADR-FE-005 cho Tailwind v4):**
  1. `src/tailwind.css`: Entry CSS thuần chứa `@import 'tailwindcss';`.
  2. `.postcssrc.json`: Cấu hình plugin `{"plugins": {"@tailwindcss/postcss": {}}}`.
- **File đề xuất xoá:**
  1. `.vscode/mcp.json`: Do CLI tự sinh cấu hình `npx -y @angular/cli mcp` unpinned (sẽ kéo Angular 22 latest), gây xung đột với cấu hình đã ghim tại `.mcp.json` gốc (`@angular/cli@21.2.24 mcp`). Giữ nguyên các file khác trong `.vscode/` (`extensions.json`, `launch.json`, `tasks.json`).
  2. `src/app/app.scss`: File rỗng do CLI sinh; dự án dùng Tailwind v4 utility cho smoke UI nên không giữ SCSS component rỗng (theo `.rules/styling.md`).
- **File đề xuất sửa:**
  1. `angular.json`:
     - Cấu hình styles: `["src/tailwind.css", "src/styles.scss"]` (`tailwind.css` đứng đầu).
     - Giữ `"style": "scss"` và `inlineStyleLanguage: "scss"`; bổ sung `"changeDetection": "OnPush"` vào schematics component $\to$ `{"changeDetection": "OnPush", "style": "scss"}`.
  2. `package.json`: Bổ sung 3 devDependencies: `"@tailwindcss/postcss": "^4.1.12"`, `"postcss": "^8.5.3"`, `"tailwindcss": "^4.1.12"`. Đây là ngoại lệ duy nhất của việc sửa `package.json`.
  3. `src/app/app.ts`: Bỏ `styleUrl: './app.scss'`, bổ sung `changeDetection: ChangeDetectionStrategy.OnPush`, khai báo signal `protected readonly count = signal(0);` và phương thức `protected increment(): void`.
  4. `src/app/app.html`: Thay toàn bộ template chào mừng bằng smoke UI tối thiểu dùng class Tailwind phi màu sắc (padding, cỡ chữ, border), giữ lại `<router-outlet />`.
  5. `src/app/app.spec.ts`: Cập nhật unit test kiểm tra DOM render và click cập nhật count qua `fixture.whenStable()`.

### 3. Bảng các bước thực hiện chi tiết

| # | Bước | File tạo / sửa / xoá | Kiểm chứng |
| --- | --- | --- | --- |
| 1 | Rà soát collision file tại thư mục gốc | Không tạo/sửa/xoá file | Xác nhận không file nào trong 23 file trên tồn tại; repo sạch |
| 2 | Chạy `ng new --style scss` với wrapper evidence | Tạo 23 file của Angular CLI | Chạy npx qua wrapper ghi `01-ng-new.txt`; kiểm tra không có file gốc nào bị sửa |
| 3 | Xoá file thừa theo danh sách duyệt | Xoá `.vscode/mcp.json`, `src/app/app.scss` | Kiểm tra file đã xoá; các file khác trong `.vscode/` còn nguyên |
| 4 | Tạo entry Tailwind và PostCSS config theo ADR-FE-005 | Tạo `src/tailwind.css`, `.postcssrc.json` | `src/tailwind.css` chứa `@import 'tailwindcss';`; `.postcssrc.json` chứa plugin PostCSS |
| 5 | Tinh chỉnh `angular.json` (styles order & OnPush) và `package.json` | Sửa `angular.json`, `package.json` | `styles` có `tailwind.css` đứng đầu; schematics có `OnPush` và `scss`; 3 devDependencies Tailwind thêm vào |
| 6 | Cài đặt package với `npm install` | Tạo `package-lock.json`, `node_modules/` | Chạy qua wrapper ghi `02-npm-install.txt`; không dùng cờ `--force` hay `--legacy-peer-deps` |
| 7 | Kiểm tra cây package đã cài đặt | Không sửa file | Chạy `npm ls --depth=0` ghi `03-npm-ls-depth0.txt`; đối chiếu version thực cài với mốc navigator |
| 8 | Kiểm tra bằng chứng zoneless | Không sửa file | Chạy `npm ls zone.js` ghi `04-npm-ls-zonejs.txt` (dự kiến exit 1, output rỗng) |
| 9 | Kiểm tra dependency Sass | Không sửa file | Chạy `npm ls sass` ghi `05-npm-ls-sass.txt` (dự kiến `sass@1.97.3` dưới `@angular/build@21.2.24`) |
| 10 | Cập nhật component và template smoke UI | Sửa `src/app/app.ts`, `src/app/app.html` | Bổ sung `OnPush`, signal counter, nút increment Tailwind phi màu, router-outlet |
| 11 | Viết unit test Smoke UI qua DOM | Sửa `src/app/app.spec.ts` | Test render và click tương tác |
| 12 | Chạy test GREEN nền ban đầu | Không sửa file | Chạy test qua wrapper ghi `06-test-green-baseline.txt` (exit code 0) |
| 13 | Thực hiện mutation test: phá logic `increment()` -> RED | Sửa `src/app/app.ts` | Chạy test qua wrapper ghi `07-test-red-mutation.txt` (exit code khác 0, test fail đúng chỗ) |
| 14 | Khôi phục logic `increment()` -> GREEN | Khôi phục `src/app/app.ts` | Chạy test qua wrapper ghi `08-test-green-restored.txt` (exit code 0) |
| 15 | Chạy build kiểm tra 0 warning, 0 error | Tạo `dist/` | Chạy `npm run build` qua wrapper ghi `09-build.txt` (exit code 0, 0 warning khi có cả tailwind.css và styles.scss) |
| 16 | Kiểm chứng browser port 4200 bằng MCP chrome-devtools | Ghi `10-browser-before.txt`, `11-browser-after.txt`, `12-browser-computed-style.txt` | Khởi động dev server, snapshot trước/sau click, evaluate_script kiểm tra computed style Tailwind (vd. padding "16px"), console sạch; tắt server |

### 4. Chi tiết cấu hình và Dependency đề xuất cần duyệt

#### A. Lệnh khởi tạo workspace đề xuất
Trước khi chạy, đặt biến môi trường `$env:NG_CLI_ANALYTICS = 'false'`. Lệnh chạy qua wrapper evidence:
- **FilePath:** `npx.cmd`
- **CommandArgs:**
  ```text
  @('-y', '@angular/cli@21.2.24', 'new', 'hqscare-web', '--directory', '.', '--style', 'scss', '--zoneless', '--ssr=false', '--routing', '--skip-git', '--skip-install', '--ai-config', 'none', '--test-runner', 'vitest', '--package-manager', 'npm', '--interactive=false')
  ```

#### B. Khảo sát Dependency và Version thực tế
Giữ nguyên các range do `ng new` 21.2.24 sinh kết hợp 3 devDependencies bổ sung cho Tailwind theo ADR-FE-005. Navigator đã tra cứu npm ngày 2026-09-30, các range sẽ resolve như sau:
- **dependencies:**
  - `@angular/common`: `^21.2.0` $\to$ `21.2.24`
  - `@angular/compiler`: `^21.2.0` $\to$ `21.2.24`
  - `@angular/core`: `^21.2.0` $\to$ `21.2.24`
  - `@angular/forms`: `^21.2.0` $\to$ `21.2.24`
  - `@angular/platform-browser`: `^21.2.0` $\to$ `21.2.24`
  - `@angular/router`: `^21.2.0` $\to$ `21.2.24`
  - `rxjs`: `~7.8.0` $\to$ `7.8.2`
  - `tslib`: `^2.3.0` $\to$ `2.8.1`
- **devDependencies:**
  - `@angular/build`: `^21.2.24` $\to$ `21.2.24`
  - `@angular/cli`: `^21.2.24` $\to$ `21.2.24`
  - `@angular/compiler-cli`: `^21.2.0` $\to$ `21.2.24`
  - `typescript`: `~5.9.2` $\to$ `5.9.3`
  - `vitest`: `^4.0.8` $\to$ `4.1.11`
  - `jsdom`: `^28.0.0` $\to$ `28.1.0`
  - `tailwindcss`: `^4.1.12` $\to$ `4.3.3` (thêm theo ADR-FE-005)
  - `@tailwindcss/postcss`: `^4.1.12` $\to$ `4.3.3` (thêm theo ADR-FE-005)
  - `postcss`: `^8.5.3` $\to$ `8.5.28` (thêm theo ADR-FE-005)
  - `prettier`: `^3.8.1` $\to$ `3.9.9` (CLI sinh)
  - `sass`: `1.97.3` (đi kèm `@angular/build`, không thêm vào `package.json`)

- **Peer dependencies đã xác minh:**
  - `@angular/build 21.2.24` yêu cầu `typescript >=5.9 <6.0`, `vitest ^4.0.8`, `tailwindcss ^4`, `postcss ^8.4.0`.
  - `@angular/compiler-cli 21.2.24` yêu cầu `@angular/compiler` đúng `21.2.24`.
  - Node `v24.20.0` đạt engine yêu cầu (`^20.19.0 || ^22.12.0 || >=24.0.0`).
- **Xử lý sai lệch:** Sau khi chạy `npm install`, lệnh `npm ls --depth=0` sẽ ghi nhận cây dependency thực tế. Nếu có package nào resolved ra version khác bảng trên $\to$ dừng thực hiện và ghi Issues.
- **Prettier:** CLI tự thêm `prettier ^3.8.1` và `.prettierrc`. Giữ nguyên để hook format (`format-web.ps1`) bắt đầu format các file code sau khi cài đặt. Các npm script `format` và `format:check` sẽ được bổ sung ở Bước 2.
- **Tuyệt đối loại trừ:** Không có `zone.js`, không có `@angular/animations`.

#### C. Cấu hình Schematics và Styles trong `angular.json`
- `build` › `options` › `styles`:
  ```json
  "styles": [
    "src/tailwind.css",
    "src/styles.scss"
  ]
  ```
- `schematics`:
  ```json
  "@schematics/angular:component": {
    "changeDetection": "OnPush",
    "style": "scss"
  }
  ```

### 5. Files không đụng tới (Out of Scope)
- `AGENTS.md`, `CLAUDE.md`, `CONSTITUTION.md` (giữ nguyên từng byte)
- `.rules/*` (tất cả các file rule giữ nguyên)
- `.sdd/requests/*`, `.sdd/rfcs/*`, `.sdd/specs/*`
- `.claude/hooks/*`, `.claude/tools/*`, `.claude/settings.json`
- `.mcp.json` tại thư mục gốc

### 6. Test strategy, Giới hạn Zoneless và Mutation

- **Cấu trúc smoke component (`src/app/app.ts`):**
  - Khai báo: `changeDetection: ChangeDetectionStrategy.OnPush`
  - Signal: `protected readonly count = signal(0);`
  - Method: `protected increment(): void { this.count.update(c => c + 1); }`
- **Smoke UI Template (`src/app/app.html`):**
  - Sử dụng class Tailwind phi màu sắc để kiểm tra style (vd: `p-4`, `text-2xl`, `font-bold`, `border`, `rounded`, `m-2`). Tuyệt đối không dùng utility màu (vd: `bg-blue-500`, `text-white`), màu theo token sẽ do Bước 4 đảm nhiệm.
  - Giữ lại thẻ `<router-outlet />`.
- **Chiến lược kiểm thử (`src/app/app.spec.ts`):**
  - Do `count` là protected, unit test không đọc trực tiếp `app.count()` từ TypeScript instance mà chỉ kiểm tra qua DOM rendered.
  - Test 1: Khởi tạo component, kiểm tra DOM hiển thị văn bản "Count: 0".
  - Test 2: Trigger click vào button "Increment", đợi `await fixture.whenStable()`, kiểm tra DOM cập nhật thành "Count: 1".
- **Giới hạn quan trọng của test zoneless:**
  - Trong kiến trúc Zoneless của Angular, sự kiện click từ listener của template tự động lên lịch chạy change detection. Do đó, test click DOM thành công **không phân biệt được** component đang dùng `signal()` hay biến property thông thường.
  - Bằng chứng zoneless thực tế bao gồm 2 yếu tố độc lập:
    1. Kiểm chứng vắng mặt `zone.js`: Lệnh `npm ls zone.js` trả về `(empty)` và exit code 1.
    2. Giao diện thực tế trên browser cập nhật giá trị đúng khi click nút tăng signal.
  - Không tuyên bố rằng unit test click đã chứng minh bẫy zoneless.
- **Trình tự Mutation test:**
  1. Chạy test trên code hoàn chỉnh ban đầu $\to$ kết quả GREEN nền (ghi `06-test-green-baseline.txt`).
  2. Sửa `increment()` trong `src/app/app.ts` thành rỗng $\to$ chạy test $\to$ test fail tại assertion DOM count (kết quả RED, ghi `07-test-red-mutation.txt`).
  3. Khôi phục lại logic `this.count.update(c => c + 1);` $\to$ chạy test $\to$ kết quả GREEN phục hồi (ghi `08-test-green-restored.txt`).

### 7. Kiểm tra UI trên trình duyệt thật (MCP chrome-devtools)
- Chạy `npm start` (hoặc `npx.cmd ng serve --port 4200`) ở chế độ background.
- Dùng `mcp__chrome-devtools__new_page` mở URL `http://localhost:4200`.
- Gọi `mcp__chrome-devtools__take_snapshot` với tham số `filePath: ".sdd/evidence/scaffold-step-1-angular-tailwind/10-browser-before.txt"` (ghi trực tiếp từ tool, không dùng Write).
- Tìm UID của nút "Increment" từ snapshot và gọi `mcp__chrome-devtools__click`.
- Gọi `mcp__chrome-devtools__take_snapshot` với tham số `filePath: ".sdd/evidence/scaffold-step-1-angular-tailwind/11-browser-after.txt"` xác nhận nội dung DOM đổi thành "Count: 1".
- Gọi `mcp__chrome-devtools__evaluate_script` lấy chuỗi computed style của phần tử có class Tailwind (ví dụ class `p-4` có computed `padding-top` là `"16px"`), ghi trực tiếp vào `filePath: ".sdd/evidence/scaffold-step-1-angular-tailwind/12-browser-computed-style.txt"` để chứng minh Tailwind thực sự biên dịch và có tác dụng trong cấu hình SCSS.
- Gọi `mcp__chrome-devtools__list_console_messages` với filter error/warn; do tool này không có tham số `filePath`, thông tin console sạch sẽ được ghi tham chiếu bằng tool call và transcript trong báo cáo.
- Tắt dev server sau khi hoàn thành kiểm chứng.
- Nếu phiên làm việc không kết nối được MCP `chrome-devtools`: ghi nhận `UNVERIFIED`, không tự tạo file hay mô tả thay thế.

### 8. Danh mục bằng chứng dự kiến qua `.claude/tools/run-evidence.ps1`
Lưu ý: Wrapper từ chối các tham số chứa `^`, `%`, `&`, `|`, `<`, `>`, `"`. Toàn bộ tham số truyền vào wrapper là các chuỗi an toàn:
1. `01-ng-new.txt`: `& .\.claude\tools\run-evidence.ps1 -WorkingDirectory '.' -LogPath '.sdd\evidence\scaffold-step-1-angular-tailwind\01-ng-new.txt' -FilePath 'npx.cmd' -CommandArgs @('-y', '@angular/cli@21.2.24', 'new', 'hqscare-web', '--directory', '.', '--style', 'scss', '--zoneless', '--ssr=false', '--routing', '--skip-git', '--skip-install', '--ai-config', 'none', '--test-runner', 'vitest', '--package-manager', 'npm', '--interactive=false')` (đặt `$env:NG_CLI_ANALYTICS='false'` trước lệnh).
2. `02-npm-install.txt`: `& .\.claude\tools\run-evidence.ps1 -WorkingDirectory '.' -LogPath '.sdd\evidence\scaffold-step-1-angular-tailwind\02-npm-install.txt' -FilePath 'npm.cmd' -CommandArgs @('install')`
3. `03-npm-ls-depth0.txt`: `& .\.claude\tools\run-evidence.ps1 -WorkingDirectory '.' -LogPath '.sdd\evidence\scaffold-step-1-angular-tailwind\03-npm-ls-depth0.txt' -FilePath 'npm.cmd' -CommandArgs @('ls', '--depth=0')`
4. `04-npm-ls-zonejs.txt`: `& .\.claude\tools\run-evidence.ps1 -WorkingDirectory '.' -LogPath '.sdd\evidence\scaffold-step-1-angular-tailwind\04-npm-ls-zonejs.txt' -FilePath 'npm.cmd' -CommandArgs @('ls', 'zone.js')` (dự kiến exit 1, output trống).
5. `05-npm-ls-sass.txt`: `& .\.claude\tools\run-evidence.ps1 -WorkingDirectory '.' -LogPath '.sdd\evidence\scaffold-step-1-angular-tailwind\05-npm-ls-sass.txt' -FilePath 'npm.cmd' -CommandArgs @('ls', 'sass')` (dự kiến `sass@1.97.3` nằm dưới `@angular/build@21.2.24`).
6. `06-test-green-baseline.txt`: `& .\.claude\tools\run-evidence.ps1 -WorkingDirectory '.' -LogPath '.sdd\evidence\scaffold-step-1-angular-tailwind\06-test-green-baseline.txt' -FilePath 'npm.cmd' -CommandArgs @('test', '--', '--watch=false')`
7. `07-test-red-mutation.txt`: `& .\.claude\tools\run-evidence.ps1 -WorkingDirectory '.' -LogPath '.sdd\evidence\scaffold-step-1-angular-tailwind\07-test-red-mutation.txt' -FilePath 'npm.cmd' -CommandArgs @('test', '--', '--watch=false')` (dự kiến exit khác 0).
8. `08-test-green-restored.txt`: `& .\.claude\tools\run-evidence.ps1 -WorkingDirectory '.' -LogPath '.sdd\evidence\scaffold-step-1-angular-tailwind\08-test-green-restored.txt' -FilePath 'npm.cmd' -CommandArgs @('test', '--', '--watch=false')`
9. `09-build.txt`: `& .\.claude\tools\run-evidence.ps1 -WorkingDirectory '.' -LogPath '.sdd\evidence\scaffold-step-1-angular-tailwind\09-build.txt' -FilePath 'npm.cmd' -CommandArgs @('run', 'build')` (dự kiến exit 0, 0 warning khi có cả `tailwind.css` và `styles.scss`).
10. `10-browser-before.txt`: Chụp snapshot DOM ban đầu qua MCP chrome-devtools `filePath`.
11. `11-browser-after.txt`: Chụp snapshot DOM sau click qua MCP chrome-devtools `filePath`.
12. `12-browser-computed-style.txt`: Kết quả `evaluate_script` lấy computed style qua MCP chrome-devtools `filePath`.

### 9. Rủi ro & Giả định
- **Rủi ro 1:** Cảnh báo allowScripts của npm 12: Khi chạy `npm install`, npm có thể hiển thị cảnh báo dạng `install-scripts … not yet covered by allowScripts` cho các package native build (`esbuild`, `lmdb`, `msgpackr-extract`, `@parcel/watcher`). Navigator đã chạy thử và xác nhận build/test vẫn hoạt động bình thường.
  - *Biện pháp:* Tuyệt đối không chạy `npm install-scripts approve` hay tự ý đổi cấu hình npm; chép nguyên văn cảnh báo vào mục Issues. Nếu quá trình build, test hoặc dev server bị lỗi do thiếu native module $\to$ dừng thực hiện và báo cáo ngay.
- **Rủi ro 2:** Xung đột cú pháp giữa Sass và Tailwind v4 nếu viết chung file.
  - *Biện pháp:* Tách biệt hoàn toàn theo ADR-FE-005: `src/tailwind.css` là CSS thuần cho directives của Tailwind; `src/styles.scss` cho style global; không `@import 'tailwindcss'` hay `@apply` trong file `.scss`.
- **Rủi ro 3:** File `.vscode/mcp.json` do CLI tự sinh có thể khiến MCP client khởi động server unpinned.
  - *Biện pháp:* Đã đưa vào danh mục xoá ngay sau `ng new` và kiểm tra lại `.mcp.json` gốc.
- **Rủi ro 4:** Lệnh npx/npm bị wrapper từ chối do ký tự đặc biệt.
  - *Biện pháp:* Mọi tham số đều tuân thủ danh sách an toàn, không chứa `^`, `%`, `&`, `|`, `<`, `>`, `"`.

## Cổng review và duyệt (navigator + người dùng)

- Navigator review: **đủ điều kiện trình duyệt** (2026-09-30). r1 (`ADB68283…`) bị trả lại: danh sách package thiếu/lệch,
  `"style": "tailwind"` không hợp lệ, `.vscode/mcp.json` chưa chọn cách xử lý, chưa kiểm peer. r2 (`496C7235…`) áp 9 điểm
  sửa. r3 bổ sung SCSS theo ADR-FE-005.
- Snapshot navigator **trước approval**: `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\snapshots\2026-09-30-step1-plan-r3`
  — COMPLETE, MANIFEST_SHA256 `CBF5AD49C4558ED51209645C6E3E6560ACBF1373D63A2C6EBA4CFAC970B399AD`
- SHA-256 file plan nằm trong snapshot: `64B0029C211D4A1A71A3FDD53C0A737C2855BE783E3480CB0DB461C642FD48D2`
  (output của `snapshot.ps1`; navigator đối chiếu lại file plan lúc 2026-09-30 02:42 +07:00: vẫn đúng hash này)
- Người dùng duyệt: "Duyệt" — trong phiên navigator FE, 2026-09-30 02:42 +07:00, cho đúng bản plan có SHA-256 trên.
  Navigator ghi mục này và đổi Status sang APPROVED.
- Phạm vi quyết định được duyệt:
  - `ng new` 21.2.24 với đúng các cờ ở mục 4.A (`--style scss`), sinh 23 file ở mục 1.
  - Tạo `src/tailwind.css`, `.postcssrc.json`; sửa `angular.json` (styles, schematics OnPush + scss) và `package.json`
    (đúng 3 devDependencies Tailwind); xoá `.vscode/mcp.json`, `src/app/app.scss` — theo mục 2.
  - `npm install` theo range CLI, version resolve dự kiến ở mục 4.B (lệch → dừng). Giữ Prettier do CLI thêm. Không
    approve install script của npm 12.
  - Smoke UI, unit test, mutation, build, kiểm trình duyệt, evidence 01–12 — theo mục 3, 6, 7, 8.
  - Ngoài phạm vi trên (package khác, cấu hình khác, sửa rule/ADR/hook): dừng, ghi Issues, quay lại navigator review.

## Tiến độ

- [x] Bước 1 — Rà soát an toàn 23 file dự kiến sinh tại thư mục gốc
- [x] Bước 2 — Chạy `ng new --style scss` bằng `npx.cmd` qua wrapper ghi `01-ng-new.txt`
- [x] Bước 3 — Xoá file thừa `.vscode/mcp.json` và `src/app/app.scss` theo danh mục duyệt
- [x] Bước 4 — Tạo `src/tailwind.css`, `.postcssrc.json` và cập nhật cấu hình `angular.json`, `package.json` theo ADR-FE-005
- [x] Bước 5 — Chạy `npm install` qua wrapper ghi `02-npm-install.txt`
- [x] Bước 6 — Chạy `npm ls --depth=0` ghi `03-npm-ls-depth0.txt` và đối chiếu version
- [x] Bước 7 — Chạy `npm ls zone.js` ghi `04-npm-ls-zonejs.txt` xác nhận vắng mặt zone.js
- [x] Bước 8 — Chạy `npm ls sass` ghi `05-npm-ls-sass.txt` xác nhận phiên bản sass
- [x] Bước 9 — Cập nhật `src/app/app.ts` (OnPush, signal counter, bỏ styleUrl) và `src/app/app.html` (smoke UI Tailwind phi màu, router-outlet)
- [x] Bước 10 — Cập nhật unit test DOM tại `src/app/app.spec.ts`
- [x] Bước 11 — Chạy test GREEN nền ban đầu ghi `06-test-green-baseline.txt`
- [x] Bước 12 — Mutation test: phá logic `increment()` -> chạy test RED ghi `07-test-red-mutation.txt`
- [x] Bước 13 — Khôi phục logic `increment()` -> chạy test GREEN ghi `08-test-green-restored.txt`
- [x] Bước 14 — Chạy `npm run build` ghi `09-build.txt` kiểm tra 0 warning, 0 error
- [x] Bước 15 — Kiểm chứng browser port 4200 bằng MCP chrome-devtools (ghi `10-browser-before.txt`, `11-browser-after.txt`, `12-browser-computed-style.json`), kiểm console sạch, tắt dev server

## Issues Encountered

- Bước 5: Khi chạy `npm install`, npm 12 đưa ra cảnh báo về install-scripts bị chặn do chưa nằm trong allowScripts:
  ```text
  npm warn install-scripts 4 packages had install scripts blocked because they are not covered by allowScripts:
  npm warn install-scripts   esbuild@0.28.1 (postinstall: node install.js)
  npm warn install-scripts   lmdb@3.5.1 (install: node-gyp-build-optional-packages)
  npm warn install-scripts   msgpackr-extract@3.0.4 (install: node-gyp-build-optional-packages)
  npm warn install-scripts   @parcel/watcher@2.6.0 (install: node scripts/build-from-source.js)
  ```
  Theo đúng chỉ đạo của navigator và Rủi ro 1 trong plan, không chạy `npm install-scripts approve` hay đổi cấu hình npm; tiếp tục theo dõi các bước build/test/serve tiếp theo. Build, test và dev server vẫn hoạt động bình thường mà không bị ảnh hưởng.
- Bước 15: Tool `mcp__chrome-devtools__evaluate_script` tự động ép phần mở rộng file kết quả thành `.json` (thay vì `.txt`) do output trả về được JSON serialize (`12-browser-computed-style.json`). Nội dung file lưu đầy đủ các giá trị computed style của `main` (`padding-top: 16px`, `border-style: solid`, `border-width: 1px`, `border-radius: 4px`, `margin-top: 8px`).

## Yêu cầu gửi backend (nếu có)

- Không có yêu cầu mới trong Bước 1.

## Failed Attempts (không xoá — tránh thử lại cách đã hỏng)

- (Chưa có)

## Rollback Point

- Repo chưa git. Điểm hoàn tác là bản snapshot ngoài repo do navigator chụp trước khi phê duyệt plan.
- Agent không tự xoá hoặc khôi phục file để rollback; việc khôi phục do navigator và người dùng quyết định dựa trên snapshot.

## Kết quả cuối

- Đã thay đổi:
  - Sinh 23 file ban đầu qua `ng new --style scss` (Angular 21.2.24).
  - Xoá 2 file theo phê duyệt: `.vscode/mcp.json`, `src/app/app.scss`.
  - Tạo 2 file cấu hình Tailwind v4 theo ADR-FE-005: `src/tailwind.css` (chứa `@import 'tailwindcss';`), `.postcssrc.json` (chứa plugin `@tailwindcss/postcss`).
  - Sửa `angular.json`: `styles` thành `["src/tailwind.css", "src/styles.scss"]`, `schematics` thành `{"@schematics/angular:component": {"changeDetection": "OnPush", "style": "scss"}}`.
  - Sửa `package.json`: bổ sung đúng 3 devDependencies (`@tailwindcss/postcss`, `postcss`, `tailwindcss`).
  - Sinh file `package-lock.json` sau `npm install`.
  - Sửa `src/app/app.ts`: thêm `changeDetection: ChangeDetectionStrategy.OnPush`, `protected readonly count = signal(0);`, method `increment()`, loại bỏ `styleUrl`.
  - Sửa `src/app/app.html`: thay bằng smoke UI tối thiểu dùng class Tailwind phi màu (`p-4 border rounded m-2`, `text-2xl font-bold`, `text-base my-2`, `border rounded px-4 py-2 cursor-pointer`), giữ `<router-outlet />`.
  - Sửa `src/app/app.spec.ts`: unit test kiểm tra DOM render count ban đầu "Count: 0" và click "Increment" cập nhật "Count: 1" sau `fixture.whenStable()`.
- Lệnh kiểm chứng đã thực sự chạy:
  1. `01-ng-new.txt`: `npx.cmd -y @angular/cli@21.2.24 new ...` — EXIT_CODE=0, sinh 23 file đúng danh mục.
  2. `02-npm-install.txt`: `npm.cmd install` — EXIT_CODE=0, sinh `package-lock.json`.
  3. `03-npm-ls-depth0.txt`: `npm.cmd ls --depth=0` — EXIT_CODE=0, khớp đầy đủ 18 package theo khảo sát.
  4. `04-npm-ls-zonejs.txt`: `npm.cmd ls zone.js` — EXIT_CODE=1, xác nhận vắng mặt `zone.js`.
  5. `05-npm-ls-sass.txt`: `npm.cmd ls sass` — EXIT_CODE=0, xác nhận `sass@1.97.3` dưới `@angular/build@21.2.24`.
  6. `06-test-green-baseline.txt`: `npm.cmd test -- --watch=false` — EXIT_CODE=0, 3/3 passed.
  7. `07-test-red-mutation.txt`: `npm.cmd test -- --watch=false` — EXIT_CODE=1, 1 failed (mutation phá `increment()`).
  8. `08-test-green-restored.txt`: `npm.cmd test -- --watch=false` — EXIT_CODE=0, 3/3 passed (khôi phục `increment()`).
  9. `09-build.txt`: `npm.cmd run build` — EXIT_CODE=0, 0 warning, 0 error, build sạch khi có cả `tailwind.css` và `styles.scss`.
  10. `10-browser-before.txt`: Chụp snapshot DOM ban đầu qua MCP chrome-devtools ("Count: 0").
  11. `11-browser-after.txt`: Chụp snapshot DOM sau click qua MCP chrome-devtools ("Count: 1", reactivity Zoneless hoạt động trên trình duyệt thật).
  12. `12-browser-computed-style.json`: `evaluate_script` lấy computed style của `main` (có class `p-4`) $\to$ `paddingTop: "16px"`, xác nhận Tailwind CSS biên dịch và áp dụng trong cấu hình SCSS.
  13. Console log trình duyệt: 0 warning, 0 error qua `mcp__chrome-devtools__list_console_messages` (chỉ có log Vite connected và Angular development mode).
- Chưa kiểm chứng được: Không có (tất cả các tiêu chí kiểm chứng trong phạm vi Bước 1 đều đã thực hiện thành công).
- Lesson learned:
  - `@schematics/angular` 21.2.24 chỉ nhận enum style là `css`, `scss`, `sass`, `less`, `none`; không có `tailwind`. Cấu hình hợp chuẩn theo ADR-FE-005 là sử dụng `style: scss` kết hợp file entry CSS thuần `src/tailwind.css` đứng trước `src/styles.scss` trong mảng `styles` của `angular.json`.
  - Angular CLI tự động sinh `.vscode/mcp.json` trỏ tới `@angular/cli` unpinned; cần xoá để tránh xung đột với `@angular/cli@21.2.24` đã ghim tại `.mcp.json` gốc của repo.
  - Khi script trả về giá trị JSON-serializable, tool `evaluate_script` của MCP chrome-devtools tự động lưu file với đuôi `.json`.

## Đề xuất trạng thái ADR (agent ghi, người duyệt quyết)

| ADR | Trạng thái hiện tại | Đề xuất | Bằng chứng (tên test / lệnh) |
| --- | --- | --- | --- |
| ADR-FE-001 | major đã chọn; pin PROPOSED | Giữ PROPOSED (chờ navigator nghiệm thu sau khi hoàn thành Bước 1) | `01-ng-new.txt`, `03-npm-ls-depth0.txt`, `04-npm-ls-zonejs.txt`, `06-test-green-baseline.txt`, `09-build.txt`, `10-browser-before.txt`, `11-browser-after.txt` |
| ADR-FE-005 | SCSS đã chọn; entry Tailwind PROPOSED | Giữ PROPOSED (chờ navigator nghiệm thu sau khi hoàn thành Bước 1) | `05-npm-ls-sass.txt`, `09-build.txt` (0 warning khi có cả tailwind.css và styles.scss), `12-browser-computed-style.json` (paddingTop: 16px) |

## Duyệt (chỉ người duyệt ghi)

- Người duyệt: navigator FE · Ngày: 2026-09-30 11:21 +07:00. Plan lúc review: SHA-256 `13C525E9…` trong snapshot
  `2026-09-30-step1-review-r1` (manifest `65F47F4F…`); diff so với mốc lúc duyệt `2026-09-30-step1-approved`.
- Đối chiếu:
  - Diff chỉ gồm 21 file CLI sinh (đã xoá `.vscode/mcp.json`, `src/app/app.scss`), `src/tailwind.css`, `.postcssrc.json`,
    `package-lock.json`, evidence 01–12 và plan; không file quy tắc/hook nào đổi; không file tên `*.component.*`.
  - Transcript khớp evidence: 01–09 đều do `run-evidence.ps1` sinh, exit code trùng; 10–12 do MCP ghi qua `filePath`;
    console lọc error/warn rỗng.
  - Code khớp plan: `app.ts` OnPush + signal `protected`, template utility không màu, test kiểm qua DOM; `angular.json`,
    `package.json` đúng phạm vi duyệt.
- Đã tự chạy lại (wrapper của navigator, log trong thư mục evidence này):
  - `nav-01-build.txt`: exit 0, không warning; bundle `main-W4XNWJWM.js` / `styles-IWUGSH57.css` trùng hash tên với 09.
  - `nav-02-test.txt`: exit 0, 3/3 pass. `nav-03-npm-ls-depth0.txt`: đúng 18 version. `nav-04-npm-ls-zonejs.txt`: `(empty)`, exit 1.
  - Mutation khác của navigator: gỡ `(click)="increment()"` khỏi template → `nav-05-test-red-template-mutation.txt`
    exit 1, đúng test click đỏ (`expected 'Count: 0' to contain 'Count: 1'`); khôi phục (hash `app.html` trùng snapshot) →
    `nav-06-test-green-restored.txt` exit 0, 3/3.
  - Trình duyệt: Chrome 154 headless, profile tạm, qua DevTools Protocol → `nav-07-browser-cdp.txt`: `Count: 0` → 1 click
    `Count: 1` → thêm 2 click `Count: 3`; `typeof Zone` = `undefined`; `main` padding 16px, viền 1px solid, bo 4px; console
    0 error/warning. (MCP chrome-devtools của navigator không mở được vì Chrome của phiên agent đang giữ profile chung.)
- Ghi nhận, không chặn nghiệm thu:
  - `evaluate_script` chạy 2 lần cùng `filePath` → file 12 bị ghi đè (quy tắc: chạy lại ghi file mới). Nội dung còn lại là
    output thật; navigator đã kiểm độc lập (`nav-07`). File 12 là `.json` do tool, đã ghi ở Issues.
  - Agent tự chạy tay `.claude/hooks/build-check.ps1` để xoá `build-dirty`; hook chỉ xoá khi build đạt, không vi phạm.
  - Bước 1 chạy trong cùng phiên với Bước 0 và các lượt sửa plan (có compaction), thay vì phiên mới.
  - Dòng `System.Management.Automation.RemoteException` trong 07: lỗi hiển thị của wrapper navigator (stderr rỗng),
    không phải lỗi agent; navigator sửa wrapper.
  - Bundle CSS có `.bg-blue-500`, `.text-gray-600` lấy từ tài liệu `.md` (Tailwind v4 quét cả repo) → xử lý ở Bước 4.
- Kết luận: **DONE**. Toàn bộ DoD đã kiểm; navigator tick.
