# .rules/styling.md — PrimeNG 21, Tailwind CSS v4, SCSS, theme, dark mode

> Áp dụng khi đụng style, file `.scss`, theme, component PrimeNG, icon, dark mode.
> Nguồn tra cứu: MCP `primeng` (dữ liệu v21) hoặc `https://v21.primeng.org`. **Không** dùng `primeng.org` (đó là v22).

## File style và SCSS (người dùng chọn SCSS 2026-09-30 — ADR-FE-005)

| File | Ngôn ngữ | Chứa gì |
| --- | --- | --- |
| `src/tailwind.css` | CSS thuần | entry Tailwind: `@import 'tailwindcss'` và mọi directive Tailwind (`@import 'tailwindcss-primeui'`, `@custom-variant`, `@theme`, `@utility`) |
| `src/styles.scss` | SCSS | style global tự viết (hiếm khi cần) |
| `<component>.scss` | SCSS | style riêng của component, chỉ tạo khi thật cần |

- `angular.json` › `styles`: `src/tailwind.css` đứng **trước** `src/styles.scss`. `inlineStyleLanguage: "scss"`;
  schematic component `"style": "scss"`. Sass 1.97.3 đi kèm `@angular/build`, không cài package `sass` riêng.
- Tailwind v4 không hỗ trợ đi qua Sass (tài liệu Tailwind: "not designed to be used with CSS preprocessors like
  Sass"). Vì vậy **không** đổi `tailwind.css` sang `.scss`, **không** import Tailwind trong file `.scss`, **không**
  `@apply`, `@reference`, `theme()` trong `.scss`. Cần giá trị của theme → CSS variable (`var(--p-primary-color)` của
  PrimeNG, `var(--color-…)` của Tailwind). Ưu tiên class Tailwind trong template hơn viết SCSS.
- Sass: `@use`/`@forward`, không `@import` (Dart Sass báo deprecation → build có warning). Không dùng hàm màu của Sass
  (`color.adjust`, `darken`…) trên CSS variable: giá trị đó chỉ có lúc chạy.
- Không để file `.scss` rỗng: component không cần style thì tạo bằng `ng generate component <tên> --style none`; lỡ có
  file rỗng thì bỏ `styleUrl` và xoá file trước khi giao review.
- Khi bỏ SCSS hoặc chuyển sang Tailwind, rà class tự đặt còn sót trong template và mọi consumer CSS/TS/test trong
  phạm vi task. Xóa class không còn trách nhiệm thực; nếu chỉ còn làm test hook thì chuyển selector test sang ngữ nghĩa,
  ID/thuộc tính ổn định hoặc hook chuyên biệt có lý do, giữ nguyên assertions hành vi. Không xóa ID/ARIA, class runtime,
  PrimeNG/Tailwind utility hoặc hook còn consumer chỉ vì không tìm thấy trong SCSS; không dùng cleanup để refactor toàn app.

## Bảng dữ liệu

Các bảng dữ liệu trên trang, trong panel và trong hộp thoại dùng `app-table`. Khai báo cột và dùng `appTableCell` cho nội dung riêng. `app-table` quản lý phần khung, cuộn, STT và trạng thái rỗng/tải.

## Ranh giới trách nhiệm (APPROVED 2026-10-19)

Người dùng duyệt plan `2026-10-19-style-organization` r2; chỉ chuẩn hóa comment ở ba điểm neo hiện có,
không đổi palette/font/kích thước/layout/hành vi. Chưa có style thực cần di chuyển hoặc tách file.

- `src/app/core/theme/app-preset.ts`: token giao diện PrimeNG (primitive, semantic, component), gồm light/dark và
  trạng thái control. Baseline trước task nền style là `definePreset(Aura, {})`; người dùng đã duyệt override theo
  plan `2026-10-19-style-foundation-showcase` r5 ngày 2026-10-19. Không tạo token ngoài phạm vi đã duyệt.
- `src/tailwind.css`: entry/directive Tailwind; `@theme` cho token utility và `@utility` khi có nhu cầu được duyệt.
  Không dựng bảng màu thứ hai trùng PrimeNG; layout/responsive ưu tiên utility trong template.
- API/props của component dùng cho biến thể/trạng thái được hỗ trợ; PassThrough (`pt`) khi cần class/thuộc tính cho
  phần tử con. Kiểm đúng API của từng component/version, không xem ví dụ props là API chung.
- Khi thêm/sửa component PrimeNG, kiểm `@deprecated` trong typings của version đang cài và tài liệu đúng version.
  Dùng replacement public được khuyến nghị; rà usage deprecated trong phạm vi task, không dựa riêng build/lint vì
  IDE có thể chỉ báo suggestion. Không tắt diagnostics, cast hoặc upgrade dependency để né cảnh báo. Không replace
  hàng loạt props cùng tên giữa các component: ví dụ Password v21 `styleClass` deprecated → `class`, nhưng
  `inputStyleClass` vẫn là API riêng cho inner input. Giữ đúng node host/root/inner và kiểm layout, ARIA, focus/test sau đổi.
  Nếu chưa có replacement tương đương, ghi giới hạn và xin quyết định, không tự dùng private API.
- SCSS component chỉ cho style riêng thực sự cần và không biểu diễn gọn bằng các công cụ trên; global SCSS chỉ cho
  quy tắc toàn app thực sự dùng chung. Đây là phân công trách nhiệm, không thứ tự cứng utility trước component API.
- Quy tắc cấm SCSS rỗng áp dụng component không cần style. Global entry `src/styles.scss` có thể chỉ có comment
  trách nhiệm khi chưa có CSS dùng chung; không thêm reset/typography/CSS giả để làm file có nội dung.
- Chỉ tách file khi có style thực; không tạo cây thư mục/file rỗng dự phòng. Khi có palette được duyệt riêng:
  xác định token cần đổi, map qua preset (không mặc định đổi cả surface khi chỉ đổi primary), kiểm tương phản và
  computed styles/light-dark/trạng thái control trên browser thật. Ví dụ màu/font/kích thước không phải quyết định.

## Nền style + showcase (APPROVED 2026-10-19, chờ triển khai/kiểm chứng)

Người dùng duyệt plan `2026-10-19-style-foundation-showcase` r5 bằng lời "Duyệt"; không suy approval thành app đã đạt.

- AppPreset là nguồn màu chính: primary green, surface slate dưới dạng object từng shade; text/muted, control
  border/focus, disabled/selected và component tokens light/dark theo bảng duy nhất trong plan. Không alias cả
  palette bằng chuỗi `{green}`/`{slate}`; không rải hex vào template hoặc tạo bảng hex trùng trong Tailwind.
- `src/tailwind.css` được phép thêm `@layer base { ... }` cho CSS variable aliases tham chiếu `--p-*` và page
  background. Typography hệ thống16px là baseline lịch sử; quyết định Inter14px bên dưới thay thế riêng phần này.
  Không thêm dependency hoặc nạp font từ dịch vụ/CDN ngoài lúc app chạy.
- Density utilities đặt trên native control hoặc node component thực: management min-height44px; Worker
  min-height48px/min-width44px; không dùng max-height/fixed height làm cắt text khi wrap/zoom.
- Reduced motion được phép dùng `!important` riêng trong media query đã kê trong plan cho animation-duration,
  animation-iteration-count, transition-duration và scroll-behavior; không mở quyền important để override component.
- Radius input/button6px, Card8px/no shadow, Dialog12px; Danger dark có foreground/border đủ default/hover/active.
  Đo computed styles/contrast trên nền thật, gồm alpha compositing; palette/test cấu trúc không chứng minh AA app.
- Showcase chỉ mở rộng `/demo`, có dữ liệu/tương tác ghi rõ demo và vùng minh họa management/Worker, không tạo
  shell/sidebar/role/route mới. Không sửa auth/routing/menu/layout, không backend/API giả, không thêm toast thứ hai.
- Giữ `src/styles.scss` nguyên trạng; không tạo SCSS component mới hoặc sửa config/package/generated API trong task.
  Agent chỉ sửa các file implementation/test/i18n đã kê; governance do Navigator cập nhật.

## Typography Inter14px (DONE — Navigator nghiệm thu 2026-10-24)

Navigator duyệt plan `2026-10-23-font-inter-14px` r2 và nghiệm thu r3 ngày2026-10-24; Inter/base14px thay baseline system16px.
BốnWOFF2 đạt coverage cmap NFC/NFD kết hợp FontFace loaded/UI thật; nativezoom200% vẫnUNVERIFIED theo approval.
Fontkit2.0.4 chỉ là công cụ kiểm độc lập cô lập ngoàiFE, không dependency/runtime của app. Chi tiết bằng chứng trong Duyệt của plan.

- Chỉ typography: `src/tailwind.css` được thêm4`@font-face` normal400/500/600/700, `font-display: swap`, không
  `unicode-range` hẹp; `@theme --font-sans` và font-family gốc ưu tiên Inter; root14px/body1rem/line-height1.5.
- Cho phép tải một lần archive chính thức `https://github.com/rsms/inter/releases/download/v4.0/Inter-4.0.zip`
  để tự lưu4WOFF2 và nguyên bản upstream license tại `public/fonts/inter/`. App chỉ nạp font same-origin,
  không CDN/font service lúc chạy, không package mới. Download và extract ở các thư mục mới/rỗng riêng ngoài repo;
  script kiểm đặt riêng, không chạy nội dung archive. Ghi provenance, tên entry thực, bytes/SHA256 archive/assets;
  không có file đúng thì báo, không tự đổi nguồn/format. Không xóa failed evidence để dọn báo cáo.
- Giữ nguyên PrimeIcons/font riêng, palette/preset/focus2px/transparent35%/forced-colors; không ép heading hoặc
  text-sm/xs cùng14px. Giữ weight800 hiện hữu theo font matching/synthesis, không tự thêm font. Giữ density44/48px;
  không tự mở scope sửa template/layout nếu browser phát hiện lỗi.
- Kiểm license font static riêng; npm license guard không kiểm các asset này. Kiểm font load và coverage tiếng Việt
  NFC/NFD thực: fonts.check/computed-family/canvas-metric khác fallback không tự chứng minh mọi glyph dùng Inter.
  Cần rendered-font metadata hoặc coverage cmap kết hợp FontFace loaded. Không đo được thì báo giới hạn.
- DPR/deviceScaleFactor không phải browser page zoom. Native zoom200% không hỗ trợ thì UNVERIFIED, chỉ ghi PASS
  reflow thực đo320/375/390px; không đổi cấu hình MCP hoặc thêm tooling để lách. Không submit auth/gọi BE/secrets.
- Agent chỉ sửa asset4WOFF2/license, `src/tailwind.css`, `typography.spec.ts` và plan/evidence task; không sửa governance,
  package/config/generated API/auth. Dùng evidence wrapper/create-only/owned cleanup, kết thúc REVIEW; Navigator nghiệm thu.

## Quyết định ưu tiên hiện hành — Tailwind, Figma và identity (2026-10-27)

Người dùng điều chỉnh hướng sau bản Login REVIEW. Mục này thay phần xung đột của ngoại lệ Login r4 và các ví dụ
geometry/palette lịch sử phía trên; không hồi tố kết luận DONE hoặc mở một đợt refactor toàn app.

- **Tailwind là mặc định; SCSS chỉ bất khả kháng (người dùng chốt thêm 2026-10-27):** Chuyển style component sang
  utility/variant Tailwind hoặc API/token PrimeNG, kể cả background, gradient, responsive, hover/focus, animation,
  fallback/forced-colors/reduced-motion khi biểu đạt được. Không class tự đặt/SCSS chỉ để bọc utility hoặc từng màu.
  Chỉ giữ SCSS khi chỉ rõ utility/variant/API không đáp ứng, lý do và phạm vi tối thiểu trong plan; animation hay hiệu ứng
  không mặc nhiên là ngoại lệ. Không chuyển CSS sang inline/global/file CSS hoặc `@apply` để lách. Không còn ngoại lệ
  thì xóa SCSS component và bỏ `styleUrl`. Áp dụng ngay Login, không tự mở refactor toàn app.
- **Scale rem, không pixel-copy:** Ưu tiên scale sẵn có (`p-6`, `gap-4`, `text-lg`, `rounded-xl`, `max-w-md`…),
  flex/grid, max-width và breakpoint hệ thống. Không rải arbitrary `[…px]` cho font/spacing/size/radius để chép Figma.
  Trường hợp scale không đủ mới giải thích giá trị rem hoặc biểu thức responsive; không đổi mọi px Figma sang rem
  một cách máy móc. Root14px hiện tại giữ nguyên: đánh giá kích thước render thật, không giả định1rem=16px.
  Pixel cho hairline border/focus và kích thước nội tại ảnh không bị cấm; hit target vẫn phải đạt kích thước thực yêu cầu.
- **Figma là tham chiếu thị giác, không bản đặc tả tọa độ:** Giữ nhận diện, hierarchy, nội dung và ý đồ bố cục;
  thích ứng với component/token/font/spacing sẵn có trong source. Không bắt exact px/crop/opacity/weight chỉ vì Figma;
  ưu tiên responsive, accessibility và khả năng bảo trì. Bàn giao giải thích sai khác có ý nghĩa, không yêu cầu pixel-perfect.
- **PrimeNG trước primitive tự viết:** Field password dùng `Password`/`<p-password>` (không `p-pasword`), Reactive Forms,
  toggleMask và feedback phù hợp đăng nhập. Tra API installed v21 cho inputId, autocomplete, invalid, aria,
  inputStyleClass/styleClass/pt/dt và toggle; không đoán API hoặc tự dựng input + eye button song song.
  Nếu toggle có hạn chế keyboard/a11y phải báo và đề xuất extension public được hỗ trợ, không âm thầm bỏ yêu cầu.
- **Source base là chuẩn màu và focus:** Dùng palette/semantic tokens/trạng thái control đã thiết lập trong source,
  không thiết kế lại màu Login hoặc ép light input/card trong dark theme để bám Figma. Gỡ local palette/override màu,
  viền, hover, invalid, focus ring không cần thiết; không thay bằng bảng hex/arbitrary color utilities riêng. Focus field
  theo PrimeNG preset, thống nhất InputText/Password; utility/API chỉ bổ sung phần thực sự thiếu, không đè preset.
  Nếu base thực sự cần sửa thì chỉnh public semantic/component tokens tại
  `src/app/core/theme/constants/app-preset.constants.ts`, ghi token trước/sau/lý do/ảnh hưởng dùng chung và kiểm
  Light/Dark cùng các trạng thái liên quan. Không sửa preset chỉ vì khác Figma, không tự đổi toàn palette.
  Không raw hex template, private selector, `::ng-deep`, important hoặc global override để lách encapsulation.
  Utility tới inner node qua public API, không giả scoped SCSS xuyên component.
- Login có thể giữ ảnh/glass khi hợp theme; được thích ứng card theo source base, không bắt sáng riêng khi app-dark.
  Card autoheight/short-screen scroll, focus-visible, forced-colors/reduced-motion/fallback; kiểm contrast render thật,
  chưa đo ghi UNVERIFIED. **Field base toàn dự án (người dùng điều chỉnh sau nghiệm thu Login 2026-10-27):**
  Size mặc định của PrimeNG là chuẩn field chung; không truyền `pSize`/`size` chỉ để đặt small/large và không dùng
  utility ép chiều cao/padding/font để tái tạo size riêng. Áp dụng theo public API của từng component; không xóa
  thuộc tính HTML `size` hoặc thuộc tính trùng tên có ý nghĩa khác một cách máy móc. Biến thể density thực sự cần
  (ví dụ Worker/touch) phải nêu riêng trong plan. Quyết định này thay yêu cầu Login small và min-height field lịch sử
  ở phần xung đột; không hồi tố task DONE. Không tạo shared wrapper/global CSS/preset override chỉ để có field base.
  Task điều chỉnh mới kiểm kê field hiện hữu và trình phạm vi áp dụng trong plan, không tự migrate toàn app ngoài
  danh sách được duyệt. Nút Login gọn lại bằng size mặc định PrimeNG và bỏ utility ép cao/padding/font quá lớn;
  giữ full-width, loading/cooldown/disabled và focus, không áp size nút mới cho mọi nút toàn app. Toggle căn theo field,
  không lấn label/control khác; ưu tiên vùng bấm lớn khi phù hợp, tối thiểu24×24 CSS px theo kiểm render của Navigator
  cho bố cục compact này. Không có khung khi pointer press/hold, nhưng keyboard `focus-visible` phải có outline thực
  nhìn thấy (không chỉ width/color trong computed style); giữ forced-colors. Không bỏ focus toàn cục.
- **Site identity dùng chung:** Tạo constant typed `SITE_IDENTITY` theo conventions source, gồm title, logo, shortLogo
  (không copy tên “Sesame Box” của ảnh ví dụ). HQSCare là nhận diện dự án; giữ tên hiển thị hiện tại khi chưa có yêu cầu đổi tên.
  Login dùng logo từ identity. Favicon/tab icon dùng `public/logos/logo-short.svg` hiện có với media type SVG;
  không tải lại/vẽ lại/optimize logo, không duplicate asset hoặc giữ favicon Angular mặc định làm icon chính.
  Nối identity vào title/brand hiện hữu bằng thay đổi tối thiểu; giữ route-title i18n/readiness/cancellation/fallback.
  HTML entry không import TypeScript constant: plan phải nêu cách link SVG ban đầu và runtime consumer nhất quán,
  không dựng generator/config service chỉ để đồng bộ một đường dẫn. Không để hai link icon chính cạnh tranh.
- Asset ảnh nền đã tải đúng hash/provenance thì tái dùng, không tải lại vô ích. License bên thứ ba chưa rõ ghi thật.
  Giữ auth/validation/cooldown/error ownership/i18n, forgot info root toast; không thêm API/route/flow reset password.
- Mở rộng scope cùng task: Login/tests, identity constant + consumer tối thiểu/title/favicon/tests, i18n nếu cần,
  plan/evidence; người dùng cho phép thêm preset constants và preset spec nếu base thực sự cần chỉnh màu/focus.
  Không sửa auth/http/generated/backend/package/runner/theme service/config hoặc migrate mọi trang/shell.
  Agent không sửa governance. Làm rõ source-base/Tailwind đã được người dùng chỉ đạo: resume cùng plan, cập nhật delta
  rồi sửa/kiểm gộp → check-constraints → REVIEW; không thêm vòng plan-only cho làm rõ này. Hướng mới khác phải trình duyệt.

## Cấu hình (đã chạy đạt Bước 4, 2026-10-04)

Aura (màu mặc định), `tailwindcss-primeui`, dark mode và thứ tự CSS layer đã được navigator kiểm bằng computed style và
thao tác UI trên trình duyệt thật.

Nguồn quét của Tailwind: v4 tự quét cả repo, kể cả tài liệu `.md`, nên bundle Bước 1 có `.bg-blue-500`, `.text-gray-600`
chỉ vì chúng là ví dụ trong rule. Bước 4 giới hạn nguồn quét về `src/` (CSS 7.15 kB → 4.86 kB, hai class đó biến mất).

`src/tailwind.css`:

```css
@import 'tailwindcss' source('../src');
@import 'tailwindcss-primeui';

@custom-variant dark (&:where(.app-dark, .app-dark *));
```

Không thêm khai báo thứ tự `@layer theme, base, primeng, ...;` vào file này: PrimeNG 21 tự chèn style
`layer-order` lên đầu `<head>`. Block `@layer base { ... }` cho nội dung base được duyệt ở trên là hợp lệ;
không đổi thứ tự layer hoặc cấu hình `app.config.ts`.

`primeicons/primeicons.css` thêm vào `angular.json` › `styles`, cùng mảng với `src/tailwind.css` và `src/styles.scss`.

`app.config.ts`:

```ts
providePrimeNG({
  theme: {
    preset: AppPreset, // src/app/core/theme/app-preset.ts = definePreset(Aura, {...})
    options: {
      darkModeSelector: '.app-dark',
      cssLayer: { name: 'primeng', order: 'theme, base, primeng' },
    },
  },
}),
```

Vì sao `cssLayer` như vậy: Tailwind v4 đặt utility trong layer `utilities`. Style PrimeNG mặc định **không nằm trong
layer nào** nên luôn thắng mọi utility. Đưa PrimeNG vào layer `primeng` xếp sau `theme, base` và trước `utilities`
(hướng dẫn "Override › CSS Layer" của PrimeNG v21) thì class Tailwind đặt trên component PrimeNG mới có tác dụng.

- Không dùng tiền tố `!` (important) của Tailwind để đè PrimeNG. Cần thì ghi lý do vào plan và hỏi.
- Utility cho `p-button` đặt qua input `styleClass`: `class` trên thẻ `<p-button>` chỉ nằm ở phần tử bọc ngoài, không tới
  `<button class="p-button">` bên trong. Kiểm computed style trên phần tử `.p-button`, so với một nút đối chứng.
- Không `::ng-deep`. Đổi giao diện component → design token trong preset hoặc PassThrough (`pt`).
- **Không** `provideAnimationsAsync()`, không cài `@angular/animations` (PrimeNG 21 dùng animation CSS).
- Không import CSS theme cũ (`primeng/resources/...`) — thư mục đó không tồn tại từ v18.

## Màu và dark mode

- Màu lấy theo token qua utility của `tailwindcss-primeui`: `bg-primary`, `text-primary-contrast`, `bg-emphasis`,
  `bg-highlight`, `text-color`, `text-muted-color`, `border-surface`, `bg-surface-0 dark:bg-surface-900`,
  `primary-[50-950]`, `surface-[0-950]`.
- **Không** dùng màu palette cứng của Tailwind (`bg-blue-500`, `text-gray-600`): chúng không đổi theo theme/dark mode.
- Dark mode bằng class `app-dark` trên `<html>` (`ThemeService` ở `core/theme/`, chạy đạt Bước 4): lưu lựa chọn
  `light | dark | system` ở localStorage (key `app.theme`), mặc định `system` theo `prefers-color-scheme` và đổi theo khi
  hệ điều hành đổi. Đọc/ghi storage phải `try/catch` và validate giá trị; storage lỗi vẫn đổi theme trong bộ nhớ. Kiểm
  `window.matchMedia` có tồn tại trước khi dùng (jsdom không có).
- Màu thương hiệu đổi ở `app-preset.ts` (`semantic.primary`), không rải trong component. Aura mặc định là baseline
  đã kiểm trước đây; palette HQSCare light/dark đã được duyệt theo plan r5 ngày 2026-10-19, chờ triển khai/kiểm chứng.
- Bundle: thêm component PrimeNG làm tăng initial; budget initial hiện là cảnh báo 900 kB / lỗi 1.2 MB (ADR-FE-001).
  Component nặng của một page (Select, DataTable…) đặt trong route lazy. Vượt ngưỡng thì dừng hỏi, không tự nâng budget.

## Dùng component PrimeNG

1. Tra MCP `primeng`: `get_component_import` (đường import đúng), `get_component_props`, `get_usage_example`.
   Trong plan, mục "Rule đã đọc" ghi tên component đã tra. MCP 21.1.10 có lúc trả tên sai (vd. `ToggleswitchModule`,
   đúng là `ToggleSwitch`) và link `primeng.org` (v22): import theo class standalone, đối chiếu `.d.ts` trong
   `node_modules`.
2. Import từng component vào `imports` của component dùng nó (không có module gom chung).
3. Tên component đã đổi từ v18 — bảng ở `AGENTS.md` › "PATTERN ĐÃ LỖI THỜI".
4. `showTransitionOptions` / `hideTransitionOptions` không còn tác dụng ở v21 — không dùng.
5. Theo plan routing/layout shell r2 được duyệt ngày 2026-10-18: thông báo dùng **một** `<p-toast />` tại root
   `App` (`app.html`), dùng singleton `MessageService` provide ở `app.config.ts`. Gỡ toast khỏi `AppLayout` khi triển khai;
   không đặt thêm toast trong layout/page. Giữ breakpoints 420px và kiểm toast trên cả nhánh có/không layout.
   Đây là quyết định APPROVED chờ kiểm chứng task routing, không phải bằng chứng runtime đã đạt.
6. Text có sẵn của PrimeNG (tên ngày, "No results found"…) lấy từ `primelocale` theo ngôn ngữ đang chọn
   (`.rules/i18n.md`), không dịch tay trong từng component.

## Bảo toàn hành vi UI khi sửa code (người dùng chốt 2026-11-03)

- Khi sửa chức năng, dọn class hoặc refactor, phải đối chiếu trước/sau các hành vi trong phạm vi diff: tooltip,
  loading/disabled, keyboard/focus, animation, xác nhận hành động và i18n. Không tự bỏ hoặc thay bằng cơ chế
  không tương đương chỉ để code gọn, test xanh hoặc giảm bundle. Muốn thay đổi hành vi đã có phải nêu rõ và được duyệt.
- **`aria-label`/`aria-labelledby` là accessible name, không thay `pTooltip`.** Tooltip cung cấp trợ giúp nhìn thấy;
  hai trách nhiệm bổ sung nhau. Không thay `pTooltip` bằng `aria-label` hoặc native `title` rồi báo giữ nguyên UX.
  Control chỉ có icon vẫn cần accessible name kể cả đã có tooltip; không dùng tooltip làm nơi duy nhất chứa thông tin
  bắt buộc để hiểu hoặc thực hiện tác vụ.
- Tooltip dùng PrimeNG public API đúng version, nội dung dịch theo locale và gắn vào đúng trigger tương tác.
  Khi sửa tooltip phải kiểm hover/focus theo cấu hình, nội dung/locale, dismiss và không làm hỏng click/keyboard;
  assertion chỉ có ARIA/class hoặc import Tooltip không chứng minh tooltip hoạt động.
- Chỉ sửa trong allowlist/approval hiện hành. Phát hiện tooltip hoặc hành vi cũ đã mất ngoài phần được giao thì
  ghi thiếu sót và đề xuất phạm vi sửa, không tự mở đợt sửa toàn app. Rule này không buộc thêm tooltip cho mọi nút
  hoặc tự mở scope sửa ngay mọi thiếu sót được phát hiện.

## Báo lỗi tại field — `@if` + `p-message` (người dùng chốt 2026-10-28)

- Lỗi validation tại field dùng PrimeNG `Message`: `<p-message severity="error" variant="simple" size="small" class="mt-1 inline-block">`,
  không dùng `<small>` hoặc tự tô màu chữ thay component. Tra public API/import đúng PrimeNG 21; dùng theme của Message,
  không rải palette/SCSS hoặc tạo shared wrapper chỉ để bọc thông báo lỗi.
- Dùng control flow `@if` của Angular: điều kiện ngoài là `control.invalid && (control.touched || control.dirty)`;
  bên trong kiểm từng error key (`required`, lỗi định dạng, `server`…) và render thông báo tương ứng. Dùng typed control
  theo conventions của form hiện có, không bắt đổi sang `form.get(...)` chỉ để chép ví dụ. Không hiện lỗi khi đồng thời pristine và untouched;
  không thêm validator/loại lỗi không tồn tại hoặc thay thuật toán auth/server-error mapping trong task trình bày.

```html
@if (form.controls.email.invalid && (form.controls.email.touched || form.controls.email.dirty)) {
  @if (form.controls.email.errors?.['required']) {
    <p-message id="email-required-error" severity="error" variant="simple" size="small" class="mt-1 inline-block">
      {{ 'Email is required.' | translate }}
    </p-message>
  }
  @if (form.controls.email.errors?.['email']) {
    <p-message id="email-format-error" severity="error" variant="simple" size="small" class="mt-1 inline-block">
      {{ 'Please enter a valid email.' | translate }}
    </p-message>
  }
}
```

- Ví dụ chỉ minh họa pattern, không yêu cầu thêm field Email. Giữ quy tắc i18n và phân biệt error code/message;
  server error tiếp tục đi qua cơ chế mapping/dịch hiện hữu, không dịch message tùy ý như mã lỗi.
- Đồng bộ `[invalid]`, `aria-invalid` và `aria-describedby` với điều kiện hiển thị lỗi. Mỗi message có ID duy nhất;
  `aria-describedby` chỉ tham chiếu message đang render, giữ cả ID helper text hợp lệ nếu có và xử lý đúng khi nhiều lỗi
  cùng hiển thị. Với control PrimeNG bọc input (như Password), dùng public API/PT để liên kết tới native input thật.
  Kiểm DOM/accessible semantics của Message, không thêm `role="alert"` lồng nhau gây thông báo trùng.
- Không đổi `<small>` chỉ dùng làm helper text hoặc toast theo rule field này. Lỗi cấp form theo mục riêng bên dưới, không
  áp điều kiện touched/dirty của field. Form cũ chuyển đổi theo danh sách file/plan được duyệt, không tự mở migration toàn app hoặc hồi tố DONE.
- Kiểm thử pristine/untouched, touched-invalid, dirty-invalid, valid; từng loại lỗi và liên kết ARIA/render thực.
  Khi đổi điều kiện touched-only sang touched-or-dirty phải kiểm cả invalid styling và Password PT, không chỉ thay thẻ.

## Báo lỗi cấp form / banner — `p-message` (người dùng chốt 2026-10-28)

- Lỗi chung cấp form (như đăng nhập thất bại, `errorMessage()`) dùng `<p-message severity="error" size="small">`,
  **không đặt `variant`** để dùng giao diện mặc định có nền/viền của PrimeNG. Không dùng div tự tô palette lỗi thay Message.
- Phân biệt với lỗi dưới field: field vẫn dùng `variant="simple" size="small" severity="error"` theo mục trên.
- Giữ điều kiện `@if` và nội dung/mapping/i18n/traceId hiện hữu; không áp touched/dirty của field cho lỗi chung,
  không đổi logic auth, retry hoặc phân loại lỗi. Giữ thông báo nhiều dòng và ngắt dòng dài; dùng utility layout khi cần,
  không chép bộ class màu nền/viền/chữ của div cũ sang Message.
- Kiểm public API/import đúng PrimeNG đang cài; giữ live announcement của Message, không bọc thêm `role="alert"`
  gây thông báo lặp. Bảo toàn ID/ARIA liên kết và nút thao tác hiện có nếu có; không đổi toast/helper text theo rule này.
- Khi chuyển banner đã có: test render/ẩn theo error state, nội dung/traceId và Message severity/size/không variant override;
  kiểm giao diện light/dark/mobile. Chỉ migrate inventory trong plan được duyệt, không tự sửa toàn app hoặc hồi tố task DONE.

```html
@if (errorMessage()) {
  <p-message severity="error" size="small" class="mb-5">
    {{ errorMessage() }}
  </p-message>
}
```

## Bố cục

- Tailwind utility cho layout (`flex`, `grid`, `gap-*`, `p-*`), mobile-first (`sm:` `md:` `lg:`).
- Không `style="..."`. Binding `[style.x]` chỉ cho giá trị tính lúc chạy (vd. độ rộng %), và phải có lý do rõ ràng.
- Icon: PrimeIcons 7 (`<i class="pi pi-users"></i>`, hoặc thuộc tính `icon="pi pi-check"` của component).
- Trợ năng: nút chỉ có icon phải có `aria-label` (qua key i18n); ảnh có `alt`.
