# ADR-FE-005 — SCSS cho style, entry Tailwind giữ CSS thuần

- Ngày: 2026-09-30
- Quyết định: **APPROVED** — SCSS do người dùng chọn ("style dùng scss", 2026-09-30); cách tách entry Tailwind do
  navigator đề xuất, người dùng duyệt cùng plan Bước 1 (2026-09-30 02:42)
- Kiểm chứng repo: **ĐÃ CHẠY ĐẠT** ở Bước 1 (2026-09-30) — xem "Bằng chứng trong repo"
- Phạm vi: Bước 1 (cấu hình), mọi file style về sau

## Bối cảnh

Yêu cầu gốc có Tailwind v4; người dùng thêm yêu cầu viết style bằng SCSS. Tài liệu Tailwind v4
(https://tailwindcss.com/docs/compatibility): "Tailwind CSS v4.0 is a full-featured CSS build tool designed for a
specific workflow, and is not designed to be used with CSS preprocessors like Sass, Less, or Stylus."
Schematic `tailwind` nội bộ của `@schematics/angular` 21.2.24 (dùng cho `ng new --style tailwind` và
`ng add tailwindcss`): khi project không có file style `.css`, nó tạo riêng `src/tailwind.css` chứa
`@import 'tailwindcss';` và đưa file đó lên đầu `angular.json` › `styles`, không đưa Tailwind vào file `.scss`.

## Quyết định

- `ng new --style scss`: CLI tự đặt `inlineStyleLanguage: "scss"`, schematic component `"style": "scss"`,
  `src/styles.scss` cho style global.
- Thêm Tailwind đúng như schematic trên: `src/tailwind.css` (CSS thuần) đứng đầu mảng `styles`, `.postcssrc.json`
  với plugin `@tailwindcss/postcss`, devDependencies `tailwindcss` ^4.1.12, `@tailwindcss/postcss` ^4.1.12,
  `postcss` ^8.5.3 (range lấy từ `latest-versions` của schematic 21.2.24).
- Mọi directive Tailwind chỉ nằm trong `src/tailwind.css`. File `.scss` không `@apply`, `@reference`, `theme()`,
  không import Tailwind; cần giá trị theme thì dùng CSS variable. Sass dùng `@use`/`@forward`, không `@import`.
- Sass đi kèm `@angular/build` 21.2.24 (dependency `sass` 1.97.3), không cài riêng.

## Bổ sung 2026-10-19 — ba điểm neo trách nhiệm (APPROVED, chưa nghiệm thu task)

Người dùng duyệt plan `2026-10-19-style-organization` r2 ngày 2026-10-19, gồm các làm rõ của Navigator:

- Giữ ba file hiện hữu: preset PrimeNG cho design tokens; entry Tailwind cho directive/theme/utility;
  global SCSS cho quy tắc toàn app thực sự cần. Style riêng ở component khi phát sinh, không tạo file rỗng dự phòng.
- Component props/PassThrough dùng theo API từng component; không áp thứ tự cứng utility trước component API.
- Global SCSS được giữ chỉ comment trách nhiệm khi chưa có nội dung thực; không thêm CSS vô ích.
- Phạm vi triển khai hiện tại chỉ comment ngắn ở `app-preset.ts`, `tailwind.css`, `styles.scss`;
  giữ nguyên `definePreset(Aura, {})`, directive/config và giao diện. Chưa duyệt palette/font/kích thước mới.
- Không thêm package/test/config hoặc khung token dự phòng. Tái sử dụng test cấu hình hiện có, sáu quality gate
  và kiểm UI public thật; chỉ Navigator nghiệm thu sau bàn giao REVIEW.

Quy ước chi tiết tại `.rules/styling.md` › "Ranh giới trách nhiệm". Đây là approval triển khai, không phải bằng chứng
build/browser mới đã đạt; bằng chứng Bước 1 bên dưới giữ nguyên phạm vi lịch sử.

## Hệ quả và phương án không chọn

- `@import 'tailwindcss'` trong `styles.scss`: Tailwind không hỗ trợ, Sass xử lý `@import` trước → không chọn.
- `ng new --style tailwind` rồi đổi component sang scss: được, nhưng entry Tailwind mang tên `styles.css` dễ bị đổi
  nhầm sang `.scss`, và thiếu file SCSS global. Không chọn vì tên file không nói rõ vai trò.
- `ng add tailwindcss` sau `npm install`: dùng đúng schematic trên nhưng cần cài 2 lần và tự chọn range/section ghi vào
  `package.json`; không chọn để plan xác định trước được từng thay đổi.
- Hệ quả: style theo component không dùng được `@apply`; bù lại bằng class Tailwind trong template và CSS variable.

## Bằng chứng trong repo (Bước 1, DONE 2026-09-30)

Plan `.sdd/plans/2026-09-30-scaffold-step-1-angular-tailwind.md`: `npm ls sass` ra `sass@1.97.3` dưới
`@angular/build@21.2.24`; build 0 warning với `src/tailwind.css` + `src/styles.scss` (09, navigator chạy lại `nav-01`);
Chrome thật: `main` có padding 16px / viền 1px / bo 4px từ class Tailwind (12, `nav-07`).

## Còn mở

Tailwind v4 tự quét cả repo: bundle Bước 1 có `.bg-blue-500`, `.text-gray-600` lấy từ tài liệu `.md`. Bước 4 giới hạn
nguồn quét (`source(...)` / `@source not` trong `src/tailwind.css`) — khi đó `tailwind.css` không còn đúng một dòng;
navigator cập nhật ADR này theo kết quả Bước 4.

## Bằng chứng thực tế (ngoài repo, không phải nghiệm thu)

Navigator chạy thử 2026-09-30 trong scratchpad: `ng new` 21.2.24 với `--style scss` và các cờ của plan Bước 1 sinh 23
file; thêm Tailwind như trên; `npm install` exit 0 (npm 12 cảnh báo install script chưa được cho phép của `esbuild`,
`lmdb`, `msgpackr-extract`, `@parcel/watcher` — build/test vẫn chạy); `npm ls` ra Angular 21.2.24, TS 5.9.3,
Vitest 4.1.11, jsdom 28.1.0, Tailwind 4.3.3, PostCSS 8.5.28, Prettier 3.9.9, `sass` 1.97.3 (qua `@angular/build`),
không có `zone.js`; `ng build` exit 0, không warning; CSS build có `.text-3xl`, `.font-bold`; SCSS component
(`math.div`, nesting) biên dịch đúng; `ng test` 2/2 pass. Nghiệm thu thật là evidence của Bước 1 trong repo + navigator
chạy lại.
