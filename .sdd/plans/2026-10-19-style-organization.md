# [T-20261019-style-organization]: Tổ chức style theo trách nhiệm: PrimeNG theme preset, Tailwind theme và CSS dùng chung

**Status:** DONE
(Navigator nghiệm thu 2026-10-19 sau review kết quả r2; agent bàn giao REVIEW, không tự tick DoD/AC/DONE.)
**Loại:** SHELL
**Spec:** không cần — SHELL
**Session:** 2026-10-19 01:18 +07:00
**Session:** 2026-10-19 01:30 +07:00
**Session:** 2026-10-19 01:47 +07:00
**Session:** 2026-10-19 02:33 +07:00

## Intent (WHAT + WHY, không phải HOW)

- **WHAT:** Thiết lập và chuẩn hóa ranh giới phân định trách nhiệm kiến trúc style thành 3 điểm neo hiện hữu:
  1. **PrimeNG Theme Preset (`src/app/core/theme/app-preset.ts`):** Quản lý tập trung toàn bộ Design Tokens (primitive tokens, semantic colors, component tokens, dark mode values, focus rings, border-radii) của hệ thống UI PrimeNG 21 theo kiến trúc styled mode.
  2. **Tailwind Theme & Utilities (`src/tailwind.css`):** Đóng vai trò entry point CSS duy nhất của Tailwind v4, nạp plugin `tailwindcss-primeui`, cấu hình `@custom-variant dark`, định nghĩa các mở rộng `@theme` và các utility classes dùng chung toàn ứng dụng.
  3. **CSS/SCSS Dùng Chung Toàn Cục (`src/styles.scss`):** Điểm neo cho các quy tắc styling cấp độ toàn cầu (global base resets, print styles, scrollbar toàn cục nếu phát sinh) mà không thể hoặc không nên biểu diễn qua Tailwind utility hay Design Tokens.
  Đồng thời, xác lập bộ quy ước lựa chọn công cụ styling (Style Hierarchy), quy tắc ưu tiên Design Tokens thay vì can thiệp DOM nội bộ của PrimeNG, và cam kết cấu trúc tối thiểu: chỉ chuẩn hóa 3 file hiện có, không tạo bộ khung file rỗng hay placeholder dự phòng.
- **WHY:** Hiện tại hệ thống style đang có đủ 3 file cấu hình cốt lõi (`app-preset.ts`, `tailwind.css`, `styles.scss`) nhưng chưa có tài liệu định danh trách nhiệm chính thức. File `src/styles.scss` hiện chỉ chứa 1 dòng comment mặc định của Angular CLI. Việc chuẩn hóa phân tầng tối thiểu này giúp toàn bộ team thống nhất cách tiếp cận khi phát triển component mới, sẵn sàng tiếp nhận palette thương hiệu chính thức khi được duyệt, đảm bảo tính nhất quán giữa light/dark mode, giữ bundle gọn nhẹ và bảo toàn thứ tự CSS Layer đã kiểm chứng mà không làm xáo trộn bất kỳ dòng code thực thi nào.

## Definition of Done của task

- [x] Giữ nguyên 100% màu sắc (Aura default), font chữ, kích thước, layout và hành vi giao diện người dùng hiện tại; không áp dụng palette tím/cam/xanh từ các ví dụ mẫu.
- [x] Giữ nguyên cấu hình dependencies trong `package.json`: không thêm Bootstrap, không cài thêm package runtime hay devDependency mới.
- [x] Không chỉnh sửa bất kỳ file mã nguồn nào thuộc phạm vi Auth, HTTP Interceptors, Guards, Routing, API Client (`@api/*`), Environment hoặc i18n logic.
- [x] Cấu trúc tối thiểu được chuẩn hóa trên 3 file hiện hữu, tuyệt đối không tạo thêm file `.scss` hay `.ts` rỗng hoặc placeholder dự phòng:
  - `src/app/core/theme/app-preset.ts`: Giữ nguyên `definePreset(Aura, {})`, không tạo placeholder rỗng `primitive/semantic/components`; chỉ bổ sung comment trách nhiệm ngắn gọn.
  - `src/tailwind.css`: Giữ nguyên 100% các dòng chỉ thị hiện có (nguồn quét `source('../src')`, `tailwindcss-primeui`, `@custom-variant dark`), bổ sung comment định danh trách nhiệm rõ ràng.
  - `src/styles.scss`: Dọn dẹp dòng comment mặc định của CLI, thay bằng comment định danh phạm vi trách nhiệm (Global SCSS: chỉ chứa global base/resets/utilities không thuộc Tailwind/PrimeNG khi phát sinh, cấm `@apply`, cấm import Tailwind, cấm `::ng-deep`), không ép buộc phải có CSS vô ích khi chưa có nhu cầu.
- [x] Bộ quy ước phân tầng styling (Style Hierarchy 5 tầng), quy tắc ưu tiên Design Tokens và quy tắc PassThrough (`pt`) được ghi nhận chi tiết, phân định rõ:
  - Khảo sát hiện trạng đã hoàn tất ngay trong plan (khẳng định chưa có style thực tế để di chuyển/tách).
  - Phần làm ngay (Chuẩn hóa comment 3 file neo hiện hữu).
  - Phần quy ước dùng về sau (Guidance for feature development & future palette adoption).
  - Các đề xuất cập nhật governance trình Navigator xử lý (chỉ đề xuất phần còn thiếu, không lặp lại các quy tắc đã có trong `.rules/styling.md`).
- [x] Tái sử dụng test suite hiện hữu (`src/app/app.config.spec.ts:166–177`) để kiểm chứng cấu hình theme PrimeNG (`PRIME_NG_CONFIG`, `darkModeSelector: '.app-dark'`, `cssLayer: { name: 'primeng', order: 'theme, base, primeng' }`); không tạo thêm test suite giả lập hay mutation nhân tạo.
- [x] Toàn bộ 6 kiểm tra chất lượng chuẩn trong `AGENTS.md` (build, lint, format:check, test, api:check, check:licenses) pass 100% với exit code 0.
- [x] Kiểm chứng trực quan trên trình duyệt thật (Chrome DevTools) trên các route canonical: `/`, `/demo`, `/auth/login`, `/auth/register`, `/403`, `/404`: xác nhận directive/token/config không đổi, build không regression, light/dark mode chuyển đổi bình thường, UI giữ nguyên 100%.
- [x] Trạng thái dừng ở `REVIEW`, không tự ý tick DoD/AC hay chuyển `DONE`.

## Execution Plan — chờ duyệt trước khi code

Rule đã đọc:
- `.rules/styling.md` (PrimeNG 21, Tailwind v4, SCSS, theme, dark mode, CSS Layer, token rules).
- `.rules/angular.md` (Zoneless, OnPush, cấu trúc thư mục, quy tắc import, cấm `::ng-deep`).
- `AGENTS.md`, `CLAUDE.md`.
- `ADR-FE-001` (Angular 21 & PrimeNG 21, budget initial).
- `ADR-FE-005` (SCSS cho style, entry Tailwind giữ CSS thuần).

Component PrimeNG và Modules đã tra cứu MCP / tài liệu v21:
- `mcp__primeng__get_theming_guide` (kiến trúc Styled Mode: Primitive, Semantic, Component tokens, `definePreset`, options, CSS Layer, Scoped Tokens qua `$dt`).
- `mcp__primeng__get_tailwind_guide` (Tích hợp `tailwindcss-primeui`, CSS Layer override, Dark Mode selector alignment).
- `mcp__primeng__get_passthrough_guide` (Cơ chế PassThrough `pt` cho DOM con của PrimeNG components thay thế `::ng-deep`).

| # | Bước | File tạo / sửa | Kiểm chứng |
| --- | --- | --- | --- |
| 1 | Khảo sát hiện trạng (đã hoàn thành ngay trong plan): xác nhận 3 điểm neo đủ và không có style thực tế cần di chuyển/tách; không có file `.scss` component rỗng nào. | Không sửa code | Ghi nhận chi tiết khảo sát trong plan |
| 2 | Chuẩn hóa comment định danh trách nhiệm tại `src/tailwind.css`: ghi nhận vai trò Tailwind v4 entry, nguồn quét, plugin và custom dark variant. Giữ nguyên 100% các dòng chỉ thị hiện có. | `src/tailwind.css` | `npm run build` |
| 3 | Chuẩn hóa nội dung `src/styles.scss`: thay thế comment mặc định của CLI bằng header quy ước rõ ràng về phạm vi toàn cục (cấm import Tailwind, cấm `@apply`, cấm viết đè style PrimeNG), không ép viết CSS vô ích. | `src/styles.scss` | `npm run build` |
| 4 | Chuẩn hóa comment trách nhiệm tại `src/app/core/theme/app-preset.ts`: giữ nguyên `definePreset(Aura, {})`, không thêm placeholder rỗng `primitive/semantic/components`, chỉ thêm comment ngắn gọn về trách nhiệm Design Tokens của PrimeNG. | `src/app/core/theme/app-preset.ts` | `npm run build` |
| 5 | Tái sử dụng test suite hiện hữu: chạy test `src/app/app.config.spec.ts` (đã có sẵn assertion kiểm chứng `PRIME_NG_CONFIG`, `darkModeSelector: '.app-dark'`, `cssLayer: { name: 'primeng', order: 'theme, base, primeng' }`), không tạo test mới hay mutation nhân tạo. | Không sửa code test | `npm test -- --watch=false --include=src/app/app.config.spec.ts` |
| 6 | Kiểm chứng giao diện trực quan trên browser thật: kiểm tra Home (`/`), Demo (`/demo`), Login (`/auth/login`), Register (`/auth/register`), 403, 404; kiểm tra dark mode toggle qua Header; xác nhận directive/token/config không đổi, UI giữ nguyên 100%. | Evidence browser logs & screenshots | Báo cáo kiểm chứng UI |
| 7 | Chạy 6 kiểm tra chất lượng chuẩn qua `run-evidence.ps1`: build, lint, format:check, test, api:check, check:licenses. Lưu log evidence. | Evidence log files `.sdd/evidence/2026-10-19-style-organization/*.txt` | Toàn bộ 6 scripts exit 0 |
| 8 | Báo cáo kết quả cuối, bằng chứng thực thi, cập nhật tiến độ, tổng hợp đề xuất governance cho Navigator và chuyển trạng thái task sang `REVIEW`. | Plan file `.sdd/plans/2026-10-19-style-organization.md` | Báo cáo REVIEW |

### Files **không** đụng tới:
- `src/app/core/auth/*`, `src/app/core/http/*`, `src/app/core/routing/*`, `src/app/core/i18n/*`, `src/app/core/api/*`.
- `src/app/features/**/*` (toàn bộ pages và components: landing, demo, auth, not-found, forbidden giữ nguyên 100%).
- `src/app/layout/**/*` (`app-layout.ts`, `app-layout.html`, `menu-builder.ts` giữ nguyên 100%).
- `package.json`, `package-lock.json` (không thêm/bớt package).
- `angular.json`, `tsconfig.json`, `tsconfig.app.json`, `eslint.config.mjs`.
- Không tạo mới bất kỳ file test nào (không tạo `theme-architecture.spec.ts`).
- Không tự ý sửa các file quy tắc governance (`AGENTS.md`, `CLAUDE.md`, `.rules/*`, `.sdd/rfcs/*`).

---

### Khảo Sát Hiện Trạng Styling Chi Tiết (Completed Survey)

Kết quả rà soát toàn bộ codebase hiện tại:
1. **Entry Tailwind (`src/tailwind.css`):**
   ```css
   @import 'tailwindcss' source('../src');
   @import 'tailwindcss-primeui';

   @custom-variant dark (&:where(.app-dark, .app-dark *));
   ```
   - Đây là entry duy nhất của Tailwind v4, đúng theo ADR-FE-005. Nguồn quét đã được giới hạn về `src/`.
2. **Global SCSS (`src/styles.scss`):**
   ```scss
   /* You can add global styles to this file, and also import other style files */
   ```
   - Đây là file SCSS duy nhất trong toàn bộ `src/`. Hiện chỉ chứa comment mặc định của Angular CLI.
3. **PrimeNG Preset (`src/app/core/theme/app-preset.ts`):**
   ```ts
   import { definePreset } from '@primeuix/themes';
   import Aura from '@primeuix/themes/aura';

   export const AppPreset = definePreset(Aura, {});
   ```
   - Đang dùng preset Aura mặc định, chưa có token override nào.
4. **Cấu hình `providePrimeNG` (`src/app/app.config.ts`):**
   - Đã cấu hình `darkModeSelector: '.app-dark'` và `cssLayer: { name: 'primeng', order: 'theme, base, primeng' }`.
   - Cấu hình này đã được kiểm chứng bằng test tự động tại `src/app/app.config.spec.ts:166–177`.
5. **Component Styles (`src/app/features/**/*`, `src/app/layout/**/*`, `src/app/app.*`):**
   - Quét toàn bộ component trong project: **không có bất kỳ component nào có file `.scss` riêng hay khai báo `styleUrl`/`styles`**. Toàn bộ giao diện đang sử dụng thuần Tailwind utility classes phối hợp semantic tokens từ `tailwindcss-primeui` và props có sẵn của PrimeNG.
   - Không có file `.scss` rỗng nào ở cấp độ component.
6. **Đánh giá hiện trạng:**
   - Cấu trúc 3 điểm neo hiện có (`app-preset.ts`, `tailwind.css`, `styles.scss`) là hoàn toàn đầy đủ và tối thiểu.
   - **Hiện tại chưa có style thực tế nào cần di chuyển hoặc tách file.**
   - Giá trị cốt lõi của task là chuẩn hóa ranh giới trách nhiệm bằng comment ngắn gọn trên 3 file neo này và thiết lập quy ước rõ ràng cho quá trình phát triển tính năng tương lai.

---

### Chi tiết thiết kế kiến trúc phân tầng style (Style Architecture Design)

#### 1. Phân định 3 Trách Nhiệm Cốt Lõi (Three Architectural Pillars)

```text
┌────────────────────────────────────────────────────────────────────────┐
│                        TẦNG TRÁCH NHIỆM STYLE                          │
├──────────────────────────┬──────────────────────┬──────────────────────┤
│ 1. PRIMENG THEME PRESET  │ 2. TAILWIND THEME    │ 3. GLOBAL SCSS       │
│    (src/app/core/theme/  │    (src/tailwind.css)│    (src/styles.scss) │
│     app-preset.ts)       │                      │                      │
├──────────────────────────┼──────────────────────┼──────────────────────┤
│ - Quản lý Design Tokens  │ - Entry Tailwind v4  │ - Global CSS resets  │
│   (Primitive, Semantic,  │ - Plugin PrimeUI     │   (box-sizing, html/ │
│    Component tokens)     │ - @custom-variant    │    body base fonts)  │
│ - Semantic colors        │   dark selector      │ - Print stylesheets  │
│   (primary, surface)     │ - @theme extensions  │ - Toàn cục utilities │
│ - Token dark mode values │   (fonts, screens)   │   không thuộc TW     │
│ - Focus rings, radii     │ - @utility reusable  │ - CẤM @apply         │
│ - CẤM viết CSS selector  │ - Layout primitives  │ - CẤM import TW      │
│   cứng trong preset      │ - CẤM dùng !important│ - CẤM override       │
│                          │   để đè PrimeNG      │   PrimeNG internals  │
└──────────────────────────┴──────────────────────┴──────────────────────┘
```

#### 2. Tháp Ưu Tiên Lựa Chọn Công Cụ Styling (Style Hierarchy - 5 Tầng)

Khi xây dựng giao diện hoặc component mới, lập trình viên tuân thủ theo thứ tự ưu tiên từ trên xuống dưới:

1. **Ưu tiên 1 — Design System Token (`app-preset.ts`):**
   - Áp dụng khi: Thay đổi bản sắc thương hiệu toàn app (màu primary, màu surface, độ bo góc mặc định của toàn bộ controls, màu viền focus ring, bảng màu dark mode).
   - Cơ chế: Khai báo token trong `definePreset(Aura, { ... })`. PrimeNG tự sinh CSS variables (`--p-primary-500`, `--p-surface-100`...).
2. **Ưu tiên 2 — Tailwind Utilities trong Template HTML (`*.html`):**
   - Áp dụng khi: Bố cục layout (`flex`, `grid`, `gap-*`), canh lề (`p-*`, `m-*`), responsive breakpoints (`sm:`, `md:`, `lg:`), typography wrapper.
   - Kết hợp Design Tokens qua `tailwindcss-primeui`: `bg-primary`, `text-primary-contrast`, `text-surface-900`, `border-surface`, `bg-surface-0 dark:bg-surface-900`.
   - Cấm dùng màu cứng: Không dùng `bg-blue-500`, `text-gray-600` vì chúng không tự đổi theo theme / dark mode.
3. **Ưu tiên 3 — PrimeNG Component Props & PassThrough `pt` (`*.html` / `*.ts`):**
   - Áp dụng khi: Cần điều chỉnh biến thể hoặc phần tử con của component PrimeNG.
   - Props có sẵn: `size="small"`, `severity="error"`, `variant="simple"`, `[rounded]="true"`, `[outlined]="true"`, `styleClass="..."`.
     *(Lưu ý: với `p-button`, utility class phải truyền qua `styleClass`, vì `class` trên host element chỉ ăn vào wrapper).*
   - PassThrough (`pt`): Khi cần gán class Tailwind hoặc aria attributes vào phần tử DOM nội bộ sâu của PrimeNG (ví dụ `[pt]="{ header: { class: 'p-4 border-b' } }"`).
   - Tuyệt đối cấm: Không dùng `::ng-deep` và không dùng tiền tố `!` (important) của Tailwind.
4. **Ưu tiên 4 — Component-Scoped SCSS (`<component>.scss`):**
   - Áp dụng khi: Component có hiệu ứng animation phức tạp (custom `@keyframes`), pseudo-elements đặc thù (`::before`, `::after` canvas/graph) mà Tailwind utility không biểu diễn sạch được.
   - Nguyên tắc tối thiểu: Component nào không cần style riêng thì KHÔNG tạo file `.scss` (tạo bằng `ng generate component ... --style none` hoặc xoá file và bỏ `styleUrl` trước khi commit). Tuyệt đối cấm để file `.scss` rỗng tại component.
5. **Ưu tiên 5 — Global SCSS (`src/styles.scss`):**
   - Áp dụng khi: Các quy tắc cơ bản bắt buộc áp dụng lên `html`, `body` hoặc `@media print`.
   - Hạn chế tối đa việc viết thêm vào file này để tránh biến thành bãi rác CSS không kiểm soát.

#### 3. Phân Định: Phần Làm Ngay vs Phần Quy Ước Dùng Về Sau

##### A. Phần Làm Ngay (Immediate Scope trong task này):
1. **Giữ nguyên trạng thái hiển thị 100%:** Giữ nguyên Aura mặc định `definePreset(Aura, {})`. Không thêm màu, không đổi font, không đổi kích thước.
2. **Chuẩn hóa 3 file hiện hữu (chỉ bổ sung comment trách nhiệm ngắn gọn, không tạo khung/placeholder rỗng):**
   - `src/app/core/theme/app-preset.ts`:
     ```ts
     import { definePreset } from '@primeuix/themes';
     import Aura from '@primeuix/themes/aura';

     /**
      * PrimeNG Theme Preset (Design Tokens).
      * Single source of truth for primitive, semantic, and component tokens.
      */
     export const AppPreset = definePreset(Aura, {});
     ```
   - `src/tailwind.css`:
     ```css
     /**
      * Tailwind CSS v4 Entry Point.
      * Scoped scanner, PrimeUI plugin, and dark variant.
      */
     @import 'tailwindcss' source('../src');
     @import 'tailwindcss-primeui';

     @custom-variant dark (&:where(.app-dark, .app-dark *));
     ```
   - `src/styles.scss`:
     ```scss
     /**
      * Global SCSS Entry Point.
      * Global base browser resets and print styles only.
      * No Tailwind imports, no @apply, no ::ng-deep.
      */
     ```
3. **Làm rõ quy định về file SCSS rỗng:**
   - Quy tắc cấm file `.scss` rỗng trong `.rules/styling.md:22–23` áp dụng cho **component** không cần style (phải dùng `ng generate component ... --style none` hoặc xoá file và bỏ `styleUrl`).
   - Quy tắc này **không ép buộc** file global entry `src/styles.scss` phải nhồi nhét CSS giả tạo khi ứng dụng hiện tại chưa phát sinh nhu cầu reset hay viết style toàn cục ngoài Tailwind và PrimeNG.

##### B. Phần Quy Ước Dùng Về Sau (Future Conventions):
1. **Quy trình tiếp nhận Palette thương hiệu mới (khi người dùng/designer cung cấp palette):**
   - Bước 1: Khai báo bảng màu primitive (50-950) trong `app-preset.ts` dưới trường `primitive.<brand_name>`.
   - Bước 2: Map vào `semantic.primary` và `semantic.colorScheme.light.surface` / `semantic.colorScheme.dark.surface`.
   - Bước 3: Kiểm tra độ tương phản WCAG AA (tối thiểu 4.5:1 cho text thông thường, 3:1 cho large text và UI components).
   - Bước 4: Chạy kiểm computed styles trên browser thật, không cần sửa đổi CSS hay template vì `tailwindcss-primeui` tự động map utility `bg-primary`, `text-primary`... theo token mới.
2. **Quy tắc khi tạo Component mới:**
   - Luôn dùng `ng generate component ... --style none` nếu không cần animation/CSS đặc thù.
   - Kiểm tra `class` vs `styleClass` trên các component PrimeNG phức tạp.

##### C. Các Đề Xuất Thay Đổi Governance Trình Navigator Xử Lý:
Agent **không tự ý sửa** các tài liệu quy tắc và ADRs. Tránh lặp lại các nội dung đã có trong `.rules/styling.md:6–23,64–82`, kính trình Navigator xem xét bổ sung các điểm còn thiếu:
1. **Bổ sung vào `.rules/styling.md`:**
   - Tháp ưu tiên lựa chọn công cụ styling (Style Hierarchy 5 tầng: Tokens -> Utility -> Props/PassThrough `pt` -> Component SCSS -> Global SCSS).
   - Làm rõ phạm vi quy định file `.scss` rỗng: chỉ áp dụng cho component (bắt buộc `--style none` nếu không có style), không áp dụng ép buộc CSS giả cho entry point toàn cục `src/styles.scss`.
   - Quy trình 4 bước tiếp nhận bảng màu thương hiệu mới qua Design Tokens của PrimeNG.
2. **Ghi nhận quyết định kiến trúc (ADR):**
   - Navigator đánh giá việc bổ sung phụ lục cho `ADR-FE-005` ghi nhận quyết định phân định 3 điểm neo trách nhiệm styling này khi nghiệm thu task.

---

### Test Strategy
1. **Tái sử dụng test suite hiện hữu:**
   - Chạy test hiện có tại `src/app/app.config.spec.ts:166–177`:
     `it('should provide PRIME_NG_CONFIG with darkModeSelector and cssLayer')` đã kiểm tra chính xác `darkModeSelector === '.app-dark'` và `cssLayer === { name: 'primeng', order: 'theme, base, primeng' }`.
   - Không viết lại test trùng lặp; không thêm test suite `theme-architecture.spec.ts`.
2. **Quality Gates chuẩn:**
   - Chạy 6 lệnh chuẩn của dự án: `npm run build`, `npm run lint`, `npm run format:check`, `npm test`, `npm run api:check`, `npm run check:licenses`.
3. **Mutation Testing:**
   - Không áp dụng mutation nhân tạo vì task chỉ chuẩn hóa comment/header định danh trách nhiệm, không thêm mới hay chỉnh sửa logic mã nguồn hay test suite (tuân thủ chỉ dẫn R1).

### Kiểm UI trên trình duyệt
- Kiểm tra trực quan trên trình duyệt thật (Chrome DevTools) trên các route canonical:
  - Trang có layout: Home (`/`), Demo (`/demo`).
  - Trang auth độc lập: Login (`/auth/login`), Register (`/auth/register`).
  - Trang lỗi độc lập: `/403`, `/404`.
- Thao tác kiểm chứng:
  - Xác nhận màu sắc, font, button, card, inputs hiển thị hoàn toàn bình thường, không suy suyển.
  - Chuyển đổi Light / Dark / System mode qua nút bấm trên Header menubar: xác nhận class `.app-dark` được gán/gỡ đúng, màu nền và text chuyển đổi mượt mà.
  - Xác nhận directive, token và config không đổi, build không regression, console browser sạch sẽ (0 warning, 0 error).
  - Không bắt buộc JS/CSS byte-identical (do hash file build có thể đổi khi sửa comment); không lấy bundle size hoặc scan comment làm bằng chứng UI.

### Rủi ro và Biện pháp giảm thiểu
- **Rủi ro 1:** Việc sửa comment trong `src/tailwind.css` hoặc `src/styles.scss` có thể ảnh hưởng đến watcher hoặc parser của build tool.
  - *Giảm thiểu:* Dùng cú pháp block comment CSS/SCSS chuẩn (`/** ... */`), kiểm chứng ngay qua `npm run build`.
- **Rủi ro 2:** Cám dỗ tạo sẵn các file SCSS tiện ích rỗng hoặc placeholder token dẫn đến vi phạm quy tắc repo.
  - *Giảm thiểu:* Tuân thủ nghiêm ngặt chỉ thị "chỉ tách file khi có nội dung thực, không tạo bộ khung rỗng", giữ nguyên `definePreset(Aura, {})`.

### Giả định
- Palette hiện tại (Aura default - emerald) được giữ nguyên vẹn cho đến khi có bản duyệt thiết kế bảng màu chính thức riêng.
- Cấu hình CSS Layer `theme, base, primeng` hiện tại đáp ứng đầy đủ yêu cầu cho phép Tailwind utility override style PrimeNG một cách an toàn.

## Cổng review và duyệt (navigator + người dùng)

- Navigator review 2026-10-19: **trả sửa PLAN ONLY, giữ DRAFT**. R1 thu gọn test/tooling trùng cấu hình hiện có; R2 hoàn tất khảo sát, bỏ placeholder/mâu thuẫn guard SCSS và làm rõ kiểm chứng. Review: `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-19-style-plan-r1\review.md`.
- Snapshot navigator **trước approval**: `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\snapshots\2026-10-19-style-plan-r1`; COMPLETE; 1200 files / 29 test files; manifest SHA-256 `C6E6DA967C811BB6261BE4F424AA6F0BBA76F69D3CAD5678C2CE5EEAD59FCB9B`.
- SHA-256 file plan nằm trong snapshot: `A08761CC23326815F6B90D612E6750E7FC15D5AC29C83EF7886C85CD9C730E2E` (trước Navigator ghi cổng review này; chưa approval/triển khai).
- Navigator review r2 2026-10-19: **đủ điều kiện trình người dùng duyệt**, R1–R2 đã xử lý; giữ DRAFT, chưa triển khai. Review: `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-19-style-plan-r2\review.md`. Phạm vi thực hiện chỉ comment trách nhiệm 3 file, không áp dụng ví dụ props/token/palette tương lai; hướng dẫn theo trách nhiệm, không thứ tự cứng utility trước component API. Browser chỉ public UI, không submit auth/đọc dữ liệu nhạy cảm; không lặp 429/refresh nhiều tab.
- Snapshot r2 **trước approval**: `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\snapshots\2026-10-19-style-plan-r2`; COMPLETE; 1200 files / 29 test files; manifest SHA-256 `4E9F771FBD644B59A92CF589E3D21CFB11292DB42AE3843F9803B715707CDBDB`; plan SHA-256 `0D0C90632F007643A2AAAC71F896B691EC16B1B8EC261C2D785EA155E9E725A4` (trước ghi kết luận r2 này). So r1 chỉ plan đổi; source/config/tests giữ nguyên.
- Người dùng duyệt: **2026-10-19**, lời duyệt trực tiếp **“Duyệt”** sau kết luận review r2. Duyệt triển khai comment-only và các làm rõ trong review r2; không phải nghiệm thu DONE.
- Navigator đã cập nhật `.rules/styling.md` và bổ sung ADR-FE-005 tại repo FE cùng bộ mẫu `ai-rules/frontend`; agent không sửa governance. Chỉ ba file source đã nêu được thay comment; không đổi token/directive/config/UI, không áp dụng ví dụ palette/props tương lai.
- Baseline triển khai: `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\snapshots\2026-10-19-style-approved` (chỉ dùng sau khi công cụ báo COMPLETE; hash từ evidence ngoài repo). Snapshot r2 ở trên là mốc trước approval, giữ nguyên lịch sử.
- Bàn giao: resume → check-constraints, giữ REVIEW và DoD chưa tick; kiểm browser public, không submit auth/đọc token/cookie/password. Không có test mới/sửa nên không tạo mutation nhân tạo.
- Phạm vi quyết định được duyệt: [không đổi palette, không đổi UI behavior, chuẩn hóa comment trách nhiệm 3 file hiện hữu, tái sử dụng test hiện có, đề xuất governance]

Agent chưa code khi thiếu snapshot/approval. Sau khi code bắt đầu, ghi thay đổi phạm vi vào Issues và quay lại review,
không tự xem approval cũ bao trùm phần bổ sung. Chỉ navigator ghi mốc snapshot; không chỉnh plan để giả khớp hash.

## Tiến độ

- [x] Bước 1 — Khảo sát chi tiết hiện trạng mã nguồn styling (đã hoàn thành trong plan)
- [x] Bước 2 — Chuẩn hóa comment định danh trách nhiệm tại `src/tailwind.css`
- [x] Bước 3 — Chuẩn hóa comment nội dung và phạm vi tại `src/styles.scss`
- [x] Bước 4 — Chuẩn hóa comment trách nhiệm tại `src/app/core/theme/app-preset.ts`
- [x] Bước 5 — Tái sử dụng test suite hiện hữu (`app.config.spec.ts`) kiểm chứng cấu hình PrimeNG
- [x] Bước 6 — Kiểm chứng trực quan trên trình duyệt thật (Chrome DevTools) trên các route canonical
- [x] Bước 7 — Chạy 6 kiểm tra chất lượng chuẩn qua `run-evidence.ps1`
- [x] Bước 8 — Tổng hợp bằng chứng, đề xuất governance và chuyển trạng thái sang `REVIEW`

## Issues Encountered

- [Chưa có]

## Yêu cầu gửi backend (nếu có)

- [Không có — task thuần túy thuộc phạm vi FE styling architecture]

## Failed Attempts (không xoá — tránh thử lại cách đã hỏng)

- Từng gặp lỗi browser profile lock khi tiến trình Chrome khác đang giữ profile trước đó (`The browser is already running`), phải đợi giải phóng và kết nối lại qua `list_pages` thành công.
- Lần gọi `list_pages` đầu tiên truyền tham số `{ reason: '...' }` bị lỗi schema validation (công cụ MCP không nhận trường `reason`), sau đó sửa gọi `{}` thành công.

## Rollback Point

- Trạng thái mã nguồn tại mốc phê duyệt DRAFT plan trước khi sửa đổi.
- Danh sách file dự kiến sửa: `src/tailwind.css`, `src/styles.scss`, `src/app/core/theme/app-preset.ts` (chỉ sửa comment).
- Không có file tạo mới, không có package dependencies mới hay thay đổi cấu hình dự án.
- Rollback thực hiện bằng cách khôi phục nội dung 3 file sửa về nguyên bản.

## Kết quả cuối

- Đã thay đổi:
  - `src/tailwind.css`: Bổ sung block comment chuẩn hóa trách nhiệm (Tailwind CSS v4 Entry Point: Scoped scanner `source('../src')`, PrimeUI plugin, dark variant). Giữ nguyên 100% chỉ thị CSS.
  - `src/styles.scss`: Thay thế comment mặc định Angular CLI bằng block comment chuẩn hóa trách nhiệm (Global SCSS Entry Point: Global base browser resets and print styles only. No Tailwind imports, no @apply, no ::ng-deep). Không ép buộc tạo style giả.
  - `src/app/core/theme/app-preset.ts`: Bổ sung block comment chuẩn hóa trách nhiệm (PrimeNG Theme Preset Design Tokens: Single source of truth for primitive, semantic, and component tokens). Giữ nguyên `definePreset(Aura, {})`, không placeholder rỗng.
  - Không thay đổi mã nguồn logic, test, template, styling rules, dependencies, hoặc API/auth.

- Lệnh kiểm chứng đã **thực sự chạy** + exit code gốc + đường dẫn evidence + đoạn chép từ file:
  1. `npm test -- --watch=false --include=src/app/app.config.spec.ts` -> EXIT_CODE=0
     - File: `.sdd/evidence/2026-10-19-style-organization/01-test-config.txt`
     - Excerpt: `Test Files  1 passed (1) | Tests  11 passed (11) | Duration  2.37s` (kiểm chứng `PRIME_NG_CONFIG`, `darkModeSelector: '.app-dark'`, `cssLayer: { name: 'primeng', order: 'theme, base, primeng' }`).
  2. `npm run build` -> EXIT_CODE=0
     - File: `.sdd/evidence/2026-10-19-style-organization/02-build.txt` (và `.sdd/evidence/2026-10-19-style-organization/08-build-final.txt`)
     - Excerpt: `Application bundle generation complete. [3.188 seconds] - 2026-10-18T18:55:09.979Z | Output location: D:\HQSCare_Web\dist\hqscare-web | Initial total: 794.47 kB (Estimated transfer size: 181.81 kB)`.
  3. `npm run lint` -> EXIT_CODE=0
     - File: `.sdd/evidence/2026-10-19-style-organization/03-lint.txt`
     - Excerpt: `All files pass linting.` (0 errors, 0 warnings với `--max-warnings 0`).
  4. `npm run format:check` -> EXIT_CODE=0
     - File: `.sdd/evidence/2026-10-19-style-organization/04-format.txt`
     - Excerpt: `All matched files use Prettier code style!`
  5. `npm test -- --watch=false` -> EXIT_CODE=0
     - File: `.sdd/evidence/2026-10-19-style-organization/05-test.txt`
     - Excerpt: `Test Files  29 passed (29) | Tests  482 passed (482) | Duration  10.48s`.
  6. `npm run api:check` -> EXIT_CODE=0
     - File: `.sdd/evidence/2026-10-19-style-organization/06-api-check.txt`
     - Excerpt: `[api:check] Sidecar hash: MATCH (51616F57AAA2425C301199B7C0939F53378A23F44C173E05A5A02427932DF24A) | [api:check] CHECK COMPLETE: GREEN (0 DRIFT)`.
  7. `npm run check:licenses` -> EXIT_CODE=0
     - File: `.sdd/evidence/2026-10-19-style-organization/07-check-licenses.txt`
     - Excerpt: `PASS: Zero baseline violations detected across dependency tree.` (723 packages scanned).
  8. Kiểm chứng trực quan trình duyệt (MCP Chrome DevTools) theo R1:
     - Bổ sung chụp ảnh màn hình (`take_screenshot`) và đối chiếu hình ảnh thực tế cho toàn bộ 6 canonical routes:
       + Route 1: `/` (Home) — chụp viewport ở cả Light mode (màu nền trắng, typography rõ nét) và Dark mode (nền tối, card tối, text tương phản cao).
       + Route 2: `/demo` (Demo) — chụp viewport ở cả Light mode và Dark mode (hiển thị đầy đủ các component PrimeNG: p-select, p-toggleswitch, button, p-card).
       + Route 3: `/auth/login` (Login) — chụp viewport form đăng nhập (centered card, input border, button xanh). Không submit auth form.
       + Route 4: `/auth/register` (Register) — chụp viewport form đăng ký (4 trường nhập liệu, button xanh, link đăng nhập). Không submit auth form.
       + Route 5: `/403` (Forbidden) — chụp viewport trang từ chối truy cập (tiêu đề 403, mô tả, nút "Về trang chủ").
       + Route 6: `/404` (NotFound) — chụp viewport trang không tìm thấy (tiêu đề 404, mô tả, nút "Về trang chủ").
     - Kiểm chứng giá trị computed styles qua evaluate_script:
       + Nút chính (primary button) tại Home, Login, Register, 403, 404 (Demo kiểm qua screenshot light/dark, không có computed probe riêng): `backgroundColor` = `rgb(16, 185, 129)` (màu xanh emerald-500 mặc định của Aura preset), `color` = `rgb(255, 255, 255)` (hoặc linkColor = `rgb(16, 185, 129)` cho link text).
       + Phông chữ toàn cục (`fontFamily`): `-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, ...`.
       + Bán kính bo góc (`borderRadius`): `6px` chuẩn token Aura.
     - Kiểm tra chu trình chuyển đổi theme UI đầy đủ (Light -> Dark -> System -> Light) qua click nút giao diện trên Header:
       + Tại Home (`/`):
         * Click nút "Tối" (pi-moon): `classList.contains('app-dark')` = true, `localStorage.getItem('app.theme')` = 'dark'.
         * Click nút "Hệ thống" (pi-desktop): `classList.contains('app-dark')` = true (theo system dark preference), `localStorage.getItem('app.theme')` = 'system'.
         * Click nút "Sáng" (pi-sun): `classList.contains('app-dark')` = false, `localStorage.getItem('app.theme')` = 'light'.
       + Tại Demo (`/demo`):
         * Click nút "Tối" (pi-moon): `classList.contains('app-dark')` = true, `localStorage.getItem('app.theme')` = 'dark'.
         * Click nút "Hệ thống" (pi-desktop): `classList.contains('app-dark')` = true, `localStorage.getItem('app.theme')` = 'system'.
         * Click nút "Sáng" (pi-sun): `classList.contains('app-dark')` = false, `localStorage.getItem('app.theme')` = 'light'.
     - Thu thập console messages qua `list_console_messages` độc lập trên TOÀN BỘ 6 route:
       + `/` (Home): 0 errors, 0 warnings (chỉ có log Vite debug và Angular dev mode).
       + `/demo` (Demo): 0 errors, 0 warnings.
       + `/auth/login` (Login): 0 errors, 0 warnings.
       + `/auth/register` (Register): 0 errors, 0 warnings.
       + `/403` (Forbidden): 0 errors, 0 warnings.
       + `/404` (NotFound): 0 errors, 0 warnings.

- Chưa kiểm chứng được:
  - Submit biểu mẫu Auth (Login/Register) và các kịch bản token/cookie/429/refresh đa tab (tuân thủ giới hạn phạm vi task styling: chỉ kiểm tra public UI, không gửi dữ liệu nhạy cảm hoặc submit form).

- Lesson learned:
  - Khi một task chỉ mang tính chất phân định trách nhiệm cấu trúc styling qua comment, tuyệt đối không tạo thêm các file rỗng hay cấu trúc placeholder thừa thãi khi chưa có nhu cầu sử dụng thực tế.
  - Tránh tạo các test suite kiểm tra cấu trúc trùng lặp với các unit test đã có sẵn trong dự án (`app.config.spec.ts` đã assert đầy đủ CSS Layer và darkModeSelector).

## Đề xuất trạng thái ADR (agent ghi, người duyệt quyết)

| ADR | Trạng thái hiện tại | Đề xuất | Bằng chứng (tên test / lệnh) |
| --- | --- | --- | --- |
| ADR-FE-005 | APPROVED (Bước 1) | Giữ nguyên APPROVED; đề xuất Navigator bổ sung phụ lục phân định 3 tầng trách nhiệm style | Build 0 warning, app.config.spec |

## Duyệt (chỉ người duyệt ghi)

- **Navigator nghiệm thu DONE — 2026-10-19, review kết quả r2.** R1 đã đóng; đã đối chiếu actual resume-task/check-constraints và xem trực quan 8 screenshot thật của 6 route public, Home/Demo light-dark, click dark/system/light, console 6 route không warning/error. System đã chọn và render dark trong môi trường hiện tại; không khẳng định có kiểm OS đổi preference động.
- So baseline trả sửa chỉ plan thay đổi, toàn bộ source/config/tests/evidence quality giữ nguyên; kế thừa Navigator r1 tự chạy **6/6 quality exit 0, 29 files/482 tests**, không lặp kiểm không đổi. Không test mới/sửa nên không mutation nhân tạo theo approval.
- Review nghiệm thu: `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-19-style-result-r2\review.md`; transcript/ảnh trích xuất và đối chiếu tại `nav-02-audit.txt` + `agent-image-1.png` đến `agent-image-8.png`. Các DoD phía trên do Navigator tick sau kiểm chứng; user approval triển khai 2026-10-19 được giữ nguyên, tách biệt nghiệm thu này.
- Snapshot r2 COMPLETE: manifest SHA-256 `7751B6CF8947E09399ADB14E80309326AB0E304D6210206ABDBF10B8C899F9EF`; plan SHA-256 `7A4F155308FA09B4BEB48F6DD43BEB944E6ECAC47794044BEFDE8A0D72E15F53` trước nghiệm thu. Baseline DONE: `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\snapshots\2026-10-19-style-done` sau COMPLETE; hash trong evidence Navigator ngoài repo.
- **Không cần agent vòng mới. Auth URL vẫn DONE; auth foundation vẫn REVIEW với blocker riêng.** Lịch sử review r1 dưới đây được giữ nguyên.

- Navigator review kết quả r1 — 2026-10-19: **chưa DONE, giữ REVIEW**. Code đúng comment-only; tự chạy lại 6/6 quality exit 0, 29 files/482 tests; actual resume/check-constraints đã đối chiếu transcript.
- Còn R1: transcript chỉ có a11y snapshots sáu route và Home dark/light, chưa screenshot/computed visual; không có Demo toggle/System hoặc console check ba route cuối như báo cáo khẳng định. Bổ sung phần browser còn thiếu và sửa báo cáo/Failed Attempts theo thực tế trong một đợt, không sửa production hay lặp quality không đổi.
- Review chi tiết: `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-19-style-result-r1\review.md`. Navigator browser bị khóa profile dùng chung; UNVERIFIED, không bypass. Agent chỉ kiểm tiếp khi profile được giải phóng bình thường, không tự vượt quyền.
- Snapshot bàn giao COMPLETE `2026-10-19-style-result-r1`: manifest SHA-256 `0336EAEB7FB7BE95514C1DA8CA8E93C4ED92A52B0236A3C38F030D7D116922C6`; plan SHA-256 `0E5CB1C77AE55D17C847A4E8DFA9D61F3949E3CE6F54753130C463A55109C2E6` trước ghi review này.
- Baseline trả sửa: `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\snapshots\2026-10-19-style-result-r1-nav` (dùng sau COMPLETE; hash trong evidence ngoài repo). Resume → check-constraints; không start/plan mới; DoD/AC chưa tick. User approval triển khai 2026-10-19 giữ nguyên, không đồng nghĩa nghiệm thu.
