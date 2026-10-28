# [T-20261019-style-foundation-showcase]: Nền tảng Style HQSCare và Mở rộng Showcase /demo

**Status:** DONE  
(Navigator FE nghiệm thu 2026-10-20 02:52 +07:00; các tiêu chí đã kiểm chứng, agent không tự tick DONE)  
**Loại:** SHELL  
**Spec:** không cần — SHELL  
**Session:** 2026-10-20 02:11 +07:00 (hoàn thành xử lý B1 dialog focus return cho cả 4 đường đóng Cancel/Confirm/X/Escape bằng lifecycle (onHide) và viewChild ElementRef; chứng minh RED thực tế, restore GREEN, mutation RED/GREEN; xác nhận real browser pageId 4 đạt isOpenBtnActive: true cho cả 4 đường đóng; native zoom200% PARTIAL/UNVERIFIED, chỉ kiểm thêm viewport emulation640x400x2 không thay thế native zoom; 6 quality gates đạt exit 0 logs 52–57; bàn giao REVIEW)  
(baseline r3: 2026-10-20 01:45 +07:00, snapshot COMPLETE 2026-10-20-style-foundation-result-r3; baseline r2: 2026-10-20 01:06 +07:00; baseline r1: 2026-10-20 00:23 +07:00; baseline r5: 2026-10-19 22:47 +07:00)  
(lấy giờ bằng lệnh `Get-Date -Format 'yyyy-MM-dd HH:mm zzz'` — ghi kèm múi giờ)

## Intent (WHAT + WHY, không phải HOW)

- **WHAT:** Thiết lập hệ thống design tokens ngữ nghĩa (semantic & component tokens) cho HQSCare Web trong `src/app/core/theme/app-preset.ts` dựa trên PrimeNG 21 Aura preset, hỗ trợ đầy đủ cả Light mode và Dark mode đạt chuẩn tương phản WCAG AA; cấu hình base typography, density utilities và reduced motion trong `src/tailwind.css` thông qua các alias tham chiếu trực tiếp biến CSS của theme (không lặp lại bảng màu hex thứ hai); đồng thời mở rộng trang `/demo` hiện có thành một Internal Style & Component Showcase toàn diện theo tài liệu định hướng của Navigator (`navigator-frontend-style-prompt.md`) gồm đầy đủ 7 trạng thái UI và demo dialog nhỏ; bảo toàn tuyệt đối 11 ca kiểm thử regression của `/demo`.
- **WHY:** Xây dựng một ngôn ngữ thiết kế nhất quán ("Rõ ràng như phần mềm quản lý, thân thiện với người làm vườn": Plain/Neutral kết hợp nét mềm mại Startup/Upbeat, bảng màu xanh nông nghiệp tin cậy, đạt chuẩn tương phản WCAG AA >= 4.5:1 cho text và >= 3:1 cho control boundaries/focus) làm nền tảng vững chắc cho các màn hình nghiệp vụ tiếp theo (Owner, Representative, Worker Portal); kiểm chứng thực tế khả năng tích hợp của PrimeNG 21 + Tailwind v4 + Angular 21 Zoneless mà không cài thêm package hoặc font bên ngoài.

## Definition of Done của task

- [x] `src/app/core/theme/app-preset.ts` được cấu hình đầy đủ bộ design tokens ngữ nghĩa và component tokens qua `definePreset(Aura, { ... })` cho cả Light và Dark mode theo một bảng đặc tả duy nhất trong plan:
  - Palette Primary & Surface dạng object scale đầy đủ từng shade:
    - `semantic.primary.{50,100,200,300,400,500,600,700,800,900,950}` lần lượt tham chiếu `{green.<shade>}` (bảo đảm `toVariables` sinh đầy đủ `--p-primary-800`... làm nguồn cho CSS aliases).
    - `semantic.colorScheme.{light,dark}.surface.0` gán `'#ffffff'`, và `surface.{50,100,200,300,400,500,600,700,800,900,950}` lần lượt tham chiếu `{slate.<shade>}` (bảo đảm `toVariables` sinh đầy đủ `--p-surface-50`... cho CSS aliases).
  - Primary nông nghiệp: Light `#166534` (`{green.800}`, contrast 7.13:1 trên trắng), Dark `#4ADE80` (`{green.400}`, contrast 8.54:1 trên `#0F172A`).
  - Primary Contrast: Light `#FFFFFF` (contrast 7.13:1 trên `#166534`), Dark `#020617` (`{slate.950}`, contrast 9.75:1 trên `#4ADE80`). Bỏ quy tắc "filled luôn chữ trắng".
  - Control Border: Light `#64748B` (`{surface.500}`, contrast 4.63:1 trên trắng, >= 3:1), Hover `#475569` (7.34:1); Dark `#94A3B8` (`{surface.400}`, contrast 6.96:1 trên `#0F172A`, 5.71:1 trên raised `#1E293B`), Hover `#CBD5E1` (10.2:1). Không lấy divider làm control boundary.
  - Focus Ring: `semantic.focusRing` (button/link/tab/card) width 2px, style solid, color `{primary.color}`, offset 2px.
  - Input Focus: `semantic.formField.focusRing` width 2px, style solid, color `{primary.color}`, offset 2px; giữ `focusBorderColor: '{primary.color}'`.
  - Component API mapping chuẩn xác: `components.dialog.root.borderRadius: '12px'`, `components.card.root.borderRadius: '8px'`, `components.card.root.shadow: 'none'`.
  - Table Header mapping: `components.datatable.colorScheme.light.headerCell.background: '{surface.100}'` và `components.datatable.colorScheme.dark.headerCell.background: '{surface.800}'` (tự động áp dụng raised surface cho header Table).
  - Status/Severity mapping:
    - Button Danger filled Light: `background: '{red.700}'` (`#B91C1C`), `borderColor: '{red.700}'`, `color: '#ffffff'` (contrast 6.47:1 trên trắng).
    - Button Danger filled Dark: Override toàn bộ nền, viền và chữ cho cả 3 trạng thái thường, hover, active:
      - Default: `background: '{red.600}'` (`#DC2626`), `borderColor: '{red.600}'`, `color: '#ffffff'` (contrast ~4.83:1 >= 4.5:1).
      - Hover: `hoverBackground: '{red.700}'` (`#B91C1C`), `hoverBorderColor: '{red.700}'`, `hoverColor: '#ffffff'` (contrast 6.47:1 trên nền đỏ đậm; loại bỏ Aura `{red.950}` chỉ 2.50:1).
      - Active: `activeBackground: '{red.800}'` (`#991B1B`), `activeBorderColor: '{red.800}'`, `activeColor: '#ffffff'` (contrast 8.48:1 trên nền đỏ đậm; loại bỏ Aura `{red.950}` chỉ 1.94:1).
    - Message và Tag: Nền subtle/tinted kèm nhãn, icon và chữ đậm màu status có độ tương phản >= 4.5:1 (Light: success 7.13:1, warn 9.4:1, error 7.8:1, info 8.2:1; Dark composited trên surface dark: success 7.35:1, warn 6.8:1, error 4.62:1, info 6.5:1). Viền của Message/Tag là viền trang trí bổ trợ (decorative border), không ép chuẩn 3:1 graphical control boundary; trạng thái được nhận biết chắc chắn bằng nhãn, icon và text.
  - Disabled & Selected:
    - FormField disabled: Light `{surface.200}` nền / `{surface.500}` chữ (contrast 3.85:1); Dark `{surface.800}` nền / `{surface.400}` chữ (contrast 5.54:1).
    - Button disabled: `semantic.disabledOpacity: '0.6'`.
    - Selected & Highlight: Light `{primary.50}` nền / `{primary.800}` chữ (contrast 7.13:1); Dark tint 16% `{primary.400}` nền / `{primary.400}` chữ (composited contrast 7.35:1 trên surface dark).
- [x] `src/tailwind.css` cấu hình:
  - `@layer base`: font-family hệ thống `system-ui, sans-serif`, font-size 16px (`1rem`), line-height 1.5; text-color và background-color liên kết CSS variables `--app-page-bg` tách biệt với content background.
  - CSS Variables trong `@layer base` là các **alias thuần túy tham chiếu trực tiếp biến của theme** (`var(--p-surface-*)`, `var(--p-form-field-*)`), tuyệt đối không khai báo lại mã màu hex:
    - Light: `--app-page-bg: var(--p-surface-50);`, `--app-surface-raised: var(--p-surface-100);`, `--app-divider: var(--p-surface-200);`, `--app-control-border: var(--p-form-field-border-color);`, `--app-control-border-hover: var(--p-form-field-hover-border-color);`.
    - Dark: `--app-page-bg: var(--p-surface-950);`, `--app-surface-raised: var(--p-surface-800);`, `--app-divider: var(--p-surface-700);`, `--app-control-border: var(--p-form-field-border-color);`, `--app-control-border-hover: var(--p-form-field-hover-border-color);`.
  - Density utilities: `.control-management` chốt `min-height: 44px;`, `.control-worker` chốt `min-height: 48px; min-width: 44px;`.
  - Reduced motion: `@media (prefers-reduced-motion: reduce)` với quy tắc `!important` tường minh để vô hiệu hóa thời lượng animation (0.01ms).
- [x] Giữ nguyên font hệ thống `system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`; không cài đặt thêm package, font ngoài hay stylesheet bên ngoài. `src/styles.scss` giữ nguyên file theo trách nhiệm hiện có (global base resets và print styles).
- [x] Mở rộng `src/app/features/demo/` (demo.ts, demo.html, demo.spec.ts) thành Style & Component Showcase chuẩn hóa gồm các khu vực:
  1. **Typography & Scale:** Tiêu đề trang (24–28px/600), Tiêu đề mục (18–20px/600), Body/Form/Button (16px/line-height 1.5), Metadata/Caption (12–14px), Thông tin quan trọng/lỗi/hint >= 14px, Số liệu/tiền tệ/sản lượng dùng `tabular-nums`.
  2. **Palette & Semantic Colors:** Hiển thị mẫu các vai trò màu sắc qua biến ngữ nghĩa và component preset: Primary, Primary Hover, Primary Contrast, Surface, Surface Raised (tiêu thụ `--app-surface-raised` và `--p-datatable-header-cell-background`), Text, Muted, Divider, Control Border, và các trạng thái Success/Warning/Danger/Info với phân biệt nền subtle vs chữ đậm.
  3. **Controls & Buttons:** Nút Primary, Secondary, Outlined, Text, Danger (đạt contrast), Disabled (chặn click), Loading state (spinner), Icon-only có aria-label.
  4. **Form Inputs & Validation:** `p-inputtext`, `p-select`, `p-toggleswitch`, nhãn phía trên input, inline error gắn với input qua `aria-describedby` và `aria-invalid="true"` (class `p-invalid` bổ trợ style), hint text, read-only state hợp lệ theo API component.
  5. **Data Table & Tabular Numbers:** `p-table` dữ liệu mẫu có phân trang (`[paginator]="true"`) và sắp xếp (`pSortableColumn`) có tương tác thực trên DOM, cột số lượng/tiền căn phải với tabular numbers, header bảng tự động dùng raised background, trạng thái hiển thị bằng `p-tag`. Container bọc table có cuộn ngang riêng (`overflow-x-auto`) không gây cuộn ngang toàn trang trên mobile.
  6. **Dialog & Destructive Confirmation:** `p-dialog` demo nhỏ kiểm tra radius 12px, overlay backdrop, focus trap, và focus return về nút trigger khi đóng; kịch bản xác nhận hành động nguy hiểm (Destructive Confirmation) với nút Danger (`{red.700}` light / `{red.600}` dark) và Secondary.
  7. **Feedback & States:** Đủ 7 trạng thái UI: Loading (Skeleton), Empty (khung rỗng có icon và hướng dẫn), Error / Retry (khung lỗi có nút Thử lại chuyển đổi state mẫu), Read-only, Disabled, Permission-denied (khung thông báo không đủ quyền), Destructive confirmation (Dialog).
  8. **Layout & Density Demonstration:** Vùng minh họa bố cục Management Shell (control min-height 44px) và thẻ tác vụ Worker Portal mobile (control min-height 48px, touch target >= 44x44px, nút CTA nghiệp vụ "Bắt đầu", "Cập nhật tiến độ", "Báo hoàn thành", **tuyệt đối không có CTA Nghiệm thu**).
- [x] Bảo toàn 100% toàn bộ 11 ca kiểm thử regression hiện có trong `src/app/features/demo/demo.spec.ts` đúng tên và assertion nguồn:
  1. `should create`
  2. `should have initial count 0`
  3. `should increment count on button click`
  4. `should format date and number`
  5. `should apply scoped Tailwind styles over PrimeNG base on #layer-test-button`
  6. `should call MessageService.add on toast button click`
  7. `should re-render demo DOM texts when language changes without recreating component`
  8. `should display translated city options on initial load without missing translation warnings`
  9. `suppresses toast on timeout and late dictionary success does not emit toast`
  10. `suppresses toast when dictionary settlement reaches all-failed and late explicit recovery does not revive it`
  11. `emits toast successfully when dictionary settles within deadline`
- [x] Thêm file test `src/app/core/theme/app-preset.spec.ts` kiểm thử cấu trúc token hierarchy và token reference string của `AppPreset`.
- [x] Bổ sung unit tests cho hành vi UI mới trong `demo.spec.ts` (phân trang, sắp xếp table, form validation association qua aria-describedby, disabled/loading click suppression, retry flow, dialog open/close/focus return). Phân định rõ jsdom chỉ kiểm tra DOM/attribute/event; kích thước layout và contrast do browser đo.
- [x] Cập nhật từ điển song ngữ trong `public/i18n/vi.json` và `public/i18n/en.json` (đạt 100% key parity, không hardcode tiếng Việt trong template).
- [x] Toàn bộ test mới có RED do mutation đúng chỗ (bao gồm cả mutation token primary/focus ring và mutation hành vi UI), khôi phục và GREEN.
- [x] Kiểm chứng giao diện trên trình duyệt thật qua MCP `chrome-devtools`: Viewports Desktop (1280x800), Mobile Small (360x640), Mobile Standard (375x667 và 390x844); Light/Dark mode (không đổi system preference ngoài ý muốn); VI/EN locale; Keyboard focus navigation (Tab/Enter); Zoom 200%; Reduced Motion; Table overflow trong container riêng; Text tiếng Việt dài không vỡ khung; Đo computed styles thực tế (`computedHeight >= 44px` management, `>= 48px` worker; focus outline 2px; contrast ratio; dialog radius 12px); Kiểm tra hồi quy các public routes theo registry hiện có (`/`, `/demo`, `/auth/login`, `/auth/register`, `/404`) mà không submit auth hay gọi backend; Môi trường browser dùng clean session không có phiên.
- [x] Sáu quality gates đạt chuẩn theo AGENTS.md: `build` (0 error, 0 warning), `lint` (0 warning), `format:check` (clean), `npm test -- --watch=false` (100% pass), `api:check` (dùng schema FE với `$env:OPENAPI_SOURCE = 'openapi/openapi.json'` qua khối try/finally, ghi rõ giới hạn không truy cập BE và không chứng minh đồng bộ BE), `check:licenses` (PASS).

## Bảng Đặc tả Design Tokens & Mapping Duy nhất

Bảng dưới đây là nguồn sự thật duy nhất cho cấu trúc `AppPreset` và mapping vào component/utility, đóng toàn bộ các variant màu, trạng thái hover/active, disabled, highlight và consumer tương ứng.

| Token Path trong `AppPreset` | Light Mode (Ref & Resolved) | Dark Mode (Ref & Resolved) | Contrast Ratio (WCAG AA) | Consumer / Target Node |
|---|---|---|---|---|
| `primitive.green` | Palette green 50..950 (`#F0FDF4`..`#052E16`) | Palette green 50..950 | - | Nguồn màu gốc cho Primary |
| `primitive.slate` | Palette slate 50..950 (`#F8FAFC`..`#020617`) | Palette slate 50..950 | - | Nguồn màu gốc cho Surface |
| `semantic.primary.{50,100,200,300,400,500,600,700,800,900,950}` | Object scale từng shade: `50: '{green.50}'`, `100: '{green.100}'` .. `950: '{green.950}'` | Tương tự Light | - | Đầy đủ object scale palette cho Primary (sinh `--p-primary-*`) |
| `semantic.colorScheme.{light,dark}.surface.0` | `'#ffffff'` (ngoại lệ surface 0) | `'#ffffff'` | - | Nền trắng thuần |
| `semantic.colorScheme.{light,dark}.surface.{50,100,200,300,400,500,600,700,800,900,950}` | Object scale từng shade: `50: '{slate.50}'`, `100: '{slate.100}'` .. `950: '{slate.950}'` | Tương tự Light | - | Đầy đủ object scale palette cho Surface (sinh `--p-surface-*`) |
| `semantic.colorScheme.*.primary.color` | `{primary.800}` (`#166534`) | `{primary.400}` (`#4ADE80`) | **7.13:1** trên `#FFFFFF` / **8.54:1** trên `#0F172A` | Nút primary, link, focus border |
| `semantic.colorScheme.*.primary.contrastColor` | `#FFFFFF` | `{slate.950}` (`#020617`) | **7.13:1** trên `#166534` / **9.75:1** trên `#4ADE80` | Chữ nút primary filled (Dark dùng chữ tối!) |
| `semantic.colorScheme.*.primary.hoverColor` | `{primary.900}` (`#14532D`) | `{primary.300}` (`#86EFAC`) | **9.94:1** / **15.2:1** | Trạng thái hover nút primary |
| `semantic.colorScheme.*.primary.activeColor` | `{primary.950}` (`#052e16`) | `{primary.200}` (`#BBF7D0`) | **15.8:1** / **17.5:1** | Trạng thái active/pressed nút primary |
| CSS Var `--app-page-bg` | `var(--p-surface-50)` (`#F8FAFC`) | `var(--p-surface-950)` (`#020617`) | - | Nền toàn trang `body` (Tailwind alias) |
| `semantic.colorScheme.*.content.background` | `{surface.0}` (`#FFFFFF`) | `{surface.900}` (`#0F172A`) | - | Nền thẻ Card, Panel, Modal Dialog |
| CSS Var `--app-surface-raised` | `var(--p-surface-100)` (`#F1F5F9`) | `var(--p-surface-800)` (`#1E293B`) | - | Toolbar, panel phụ, swatch demo |
| `components.datatable.colorScheme.*.header.background` | `{surface.100}` (`#F1F5F9`) | `{surface.800}` (`#1E293B`) | - | Nền Table header tự động qua token component |
| `components.datatable.colorScheme.*.headerCell.background` | `{surface.100}` (`#F1F5F9`) | `{surface.800}` (`#1E293B`) | - | Nền từng ô header Table |
| `semantic.colorScheme.*.text.color` | `{surface.800}` (`#1E293B`) | `{surface.100}` (`#F1F5F9`) | **14.19:1** trên trắng / **14.2:1** trên dark surface | Văn bản chính, tiêu đề, body (>= 4.5:1) |
| `semantic.colorScheme.*.text.mutedColor` | `{surface.600}` (`#475569`) | `{surface.400}` (`#94A3B8`) | **7.34:1** trên trắng / **6.96:1** trên `#0F172A`, **5.71:1** trên raised `#1E293B` | Văn bản phụ, hint text, metadata (>= 4.5:1) |
| CSS Var `--app-divider` | `var(--p-surface-200)` (`#E2E8F0`) | `var(--p-surface-700)` (`#334155`) | - | Phân tách nội dung nhẹ, divider |
| `semantic.colorScheme.*.formField.borderColor` | `{surface.500}` (`#64748B`) | `{surface.400}` (`#94A3B8`) | **4.63:1** trên trắng / **6.96:1** trên surface dark | Viền InputText, Select (>= 3:1) |
| `semantic.colorScheme.*.formField.hoverBorderColor`| `{surface.600}` (`#475569`) | `{surface.300}` (`#CBD5E1`) | **7.34:1** trên trắng / **10.2:1** trên surface dark | Viền Input/Select khi hover |
| `semantic.colorScheme.*.formField.focusBorderColor`| `{primary.color}` (`#166534`)| `{primary.color}` (`#4ADE80`)| **7.13:1** / **8.54:1** (>= 3:1) | Viền Input/Select khi focus |
| `semantic.colorScheme.*.formField.invalidBorderColor`| `{red.600}` (`#DC2626`) | `{red.400}` (`#F87171`) | **4.64:1** / **4.62:1** (>= 3:1) | Viền Input/Select khi có lỗi |
| `semantic.colorScheme.*.formField.disabledBackground`| `{surface.200}` (`#E2E8F0`)| `{surface.800}` (`#1E293B`)| - | Nền InputText/Select bị disabled |
| `semantic.colorScheme.*.formField.disabledColor`| `{surface.500}` (`#64748B`)| `{surface.400}` (`#94A3B8`)| **3.85:1** trên `{surface.200}` / **5.54:1** trên `{surface.800}` | Chữ InputText/Select bị disabled |
| `semantic.disabledOpacity` | `'0.6'` | `'0.6'` | - | Độ mờ cho nút/phần tử disabled |
| `semantic.colorScheme.*.highlight.background` | `{primary.50}` (`#F0FDF4`) | `color-mix(in srgb, {primary.400}, transparent 84%)` | Subtle tint | Nền selected item, listbox option |
| `semantic.colorScheme.*.highlight.color` | `{primary.800}` (`#166534`) | `{primary.400}` (`#4ADE80`) | **7.13:1** trên highlight bg / **7.35:1** trên nền composited dark `#0F172A` | Chữ selected item (>= 4.5:1) |
| `semantic.colorScheme.*.highlight.focusBackground` | `{primary.100}` (`#DCFCE7`) | `color-mix(in srgb, {primary.400}, transparent 76%)` | Subtle tint | Nền selected item khi focus |
| `semantic.colorScheme.*.highlight.focusColor` | `{primary.800}` (`#166534`) | `{primary.400}` (`#4ADE80`) | **7.15:1** trên focus bg / **6.4:1** composited dark | Chữ selected item khi focus |
| `semantic.focusRing` | `{width: '2px', style: 'solid', color: '{primary.color}', offset: '2px'}` | Cùng cấu hình | >= 3:1 trên nền tương ứng | Focus ring cho Button, Tab, Link, Card |
| `semantic.formField.focusRing` | `{width: '2px', style: 'solid', color: '{primary.color}', offset: '2px'}` | Cùng cấu hình | >= 3:1 trên nền tương ứng | Focus outline cho InputText, Select |
| `semantic.formField.borderRadius` | `'6px'` | `'6px'` | - | Bo góc ô nhập liệu |
| `components.button.root.borderRadius` | `'6px'` | `'6px'` | - | Bo góc các nút bấm |
| `components.dialog.root.borderRadius` | `'12px'` | `'12px'` | - | Bo góc Modal Dialog (API đúng) |
| `components.card.root.borderRadius` | `'8px'` | `'8px'` | - | Bo góc thẻ Card (API đúng) |
| `components.card.root.shadow` | `'none'` | `'none'` | - | Card phẳng, viền qua utility |
| `components.button.colorScheme.light.root.danger.background` | `'{red.700}'` (`#B91C1C`) | - | **6.47:1** (trên chữ trắng `#FFFFFF`) | Nền nút Danger filled Light |
| `components.button.colorScheme.light.root.danger.hoverBackground` | `'{red.800}'` (`#991B1B`) | - | **8.48:1** (trên chữ trắng `#FFFFFF`) | Nền hover nút Danger filled Light |
| `components.button.colorScheme.light.root.danger.activeBackground` | `'{red.900}'` (`#7F1D1D`) | - | **11.1:1** (trên chữ trắng `#FFFFFF`) | Nền active nút Danger filled Light |
| `components.button.colorScheme.light.root.danger.borderColor` | `'{red.700}'` (`#B91C1C`) | - | - | Viền nút Danger filled Light |
| `components.button.colorScheme.light.root.danger.color` | `'#ffffff'` | - | **6.47:1** | Chữ nút Danger filled Light |
| `components.button.colorScheme.dark.root.danger.background` | - | `'{red.600}'` (`#DC2626`) | ~**4.83:1** (trên chữ trắng `#FFFFFF` >= 4.5:1) | Nền nút Danger filled Dark |
| `components.button.colorScheme.dark.root.danger.hoverBackground` | - | `'{red.700}'` (`#B91C1C`) | **6.47:1** (trên chữ trắng `#FFFFFF`) | Nền hover nút Danger filled Dark |
| `components.button.colorScheme.dark.root.danger.activeBackground` | - | `'{red.800}'` (`#991B1B`) | **8.48:1** (trên chữ trắng `#FFFFFF`) | Nền active nút Danger filled Dark |
| `components.button.colorScheme.dark.root.danger.borderColor` | - | `'{red.600}'` (`#DC2626`) | - | Viền nút Danger filled Dark |
| `components.button.colorScheme.dark.root.danger.hoverBorderColor` | - | `'{red.700}'` (`#B91C1C`) | - | Viền hover nút Danger filled Dark |
| `components.button.colorScheme.dark.root.danger.activeBorderColor` | - | `'{red.800}'` (`#991B1B`) | - | Viền active nút Danger filled Dark |
| `components.button.colorScheme.dark.root.danger.color` | - | `'#ffffff'` | ~**4.83:1** | Chữ nút Danger filled Dark |
| `components.button.colorScheme.dark.root.danger.hoverColor` | - | `'#ffffff'` | **6.47:1** | Chữ hover Danger Dark (loại bỏ Aura red950 2.50:1) |
| `components.button.colorScheme.dark.root.danger.activeColor` | - | `'#ffffff'` | **8.48:1** | Chữ active Danger Dark (loại bỏ Aura red950 1.94:1) |
| `components.button.colorScheme.*.outlined.danger` | Light: `borderColor: '{red.600}', color: '{red.700}'` | Dark: `borderColor: '{red.400}', color: '{red.400}'` | **6.47:1** light / **4.62:1** dark | Nút Danger Outlined |
| `components.button.colorScheme.*.text.danger` | Light: `color: '{red.700}'` | Dark: `color: '{red.400}'` | **6.47:1** light / **4.62:1** dark | Nút Danger Text |
| `components.button.colorScheme.*.root.secondary` | Giữ Aura (Light: `bg: {surface.100}, color: {surface.600}`) | Giữ Aura (Dark: `bg: {surface.800}, color: {surface.300}`) | **6.71:1** light / **8.78:1** dark | Nút Secondary filled |
| `components.message.colorScheme.*.success` | `background: color-mix(in srgb, {green.50}, transparent 5%), borderColor: {green.200}, color: {green.800} (#166534)` | `background: color-mix(in srgb, {green.500}, transparent 84%), borderColor: color-mix(in srgb, {green.700}, transparent 64%), color: {green.400} (#4ADE80)` | **7.13:1** light / **7.35:1** composited dark | Message Success (viền trang trí, chữ đậm/sáng) |
| `components.message.colorScheme.*.warn` | `background: color-mix(in srgb, {amber.50}, transparent 5%), borderColor: {amber.200}, color: {amber.900} (#78350F)` | `background: color-mix(in srgb, {amber.500}, transparent 84%), borderColor: color-mix(in srgb, {amber.700}, transparent 64%), color: {amber.400} (#FBBF24)` | **9.4:1** light / **6.8:1** composited dark | Message Warn (viền trang trí, chữ đậm/sáng) |
| `components.message.colorScheme.*.error` | `background: color-mix(in srgb, {red.50}, transparent 5%), borderColor: {red.200}, color: {red.800} (#991B1B)` | `background: color-mix(in srgb, {red.500}, transparent 84%), borderColor: color-mix(in srgb, {red.700}, transparent 64%), color: {red.400} (#F87171)` | **7.8:1** light / **4.62:1** composited dark | Message Error (viền trang trí, chữ đậm/sáng) |
| `components.message.colorScheme.*.info` | `background: color-mix(in srgb, {blue.50}, transparent 5%), borderColor: {blue.200}, color: {blue.800} (#1E40AF)` | `background: color-mix(in srgb, {blue.500}, transparent 84%), borderColor: color-mix(in srgb, {blue.700}, transparent 64%), color: {blue.400} (#60A5FA)` | **8.2:1** light / **6.5:1** composited dark | Message Info (viền trang trí, chữ đậm/sáng) |
| `components.tag.colorScheme.*.{success,warn,danger,info}` | Tương tự Message (`background` subtle, `color` đậm tương ứng) | Tương tự Message (`background` subtle 16%, `color` sáng) | >= 4.5:1 trên nền subtle | Badge trạng thái trong Table và Worker Card |

*Ghi chú về kiểm thử Token và Tương phản:*  
1. Trong unit test `src/app/core/theme/app-preset.spec.ts`, các assertions so sánh chuỗi tham chiếu token trong cấu trúc `AppPreset` (ví dụ `expect(AppPreset.semantic.primary['800']).toBe('{green.800}')`, `expect(AppPreset.components.button.colorScheme.light.root.danger.background).toBe('{red.700}')`, `expect(AppPreset.components.button.colorScheme.dark.root.danger.background).toBe('{red.600}')`, `expect(AppPreset.components.button.colorScheme.dark.root.danger.hoverColor).toBe('#ffffff')`, `expect(AppPreset.components.datatable.colorScheme.light.headerCell.background).toBe('{surface.100}')`). KHÔNG assert trực tiếp chuỗi hex `#166534` trên object preset vì `definePreset` lưu reference paths `{...}`.  
2. Giá trị computed hex / rgb sau render và độ tương phản thực tế (contrast ratio) được đo và xác thực trên browser DevTools. Nền tính toán cho các trạng thái dark tint là nền compositing thực tế trên surface dark `#0F172A`.

## Cấu hình `src/tailwind.css`

```css
/**
 * Tailwind CSS v4 Entry Point.
 * Scoped scanner, PrimeUI plugin, dark variant, typography base, density utilities, and reduced motion.
 * All semantic CSS variables are pure aliases pointing to PrimeUI theme variables (--p-*); no duplicated hex codes.
 */
@import 'tailwindcss' source('../src');
@import 'tailwindcss-primeui';

@custom-variant dark (&:where(.app-dark, .app-dark *));

@layer base {
  :root {
    --app-page-bg: var(--p-surface-50);
    --app-surface-raised: var(--p-surface-100);
    --app-divider: var(--p-surface-200);
    --app-control-border: var(--p-form-field-border-color);
    --app-control-border-hover: var(--p-form-field-hover-border-color);
  }

  :root.app-dark {
    --app-page-bg: var(--p-surface-950);
    --app-surface-raised: var(--p-surface-800);
    --app-divider: var(--p-surface-700);
    --app-control-border: var(--p-form-field-border-color);
    --app-control-border-hover: var(--p-form-field-hover-border-color);
  }

  html {
    font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  }

  body {
    font-size: 1rem; /* 16px */
    line-height: 1.5;
    color: var(--p-text-color);
    background-color: var(--app-page-bg);
  }
}

/* Density utilities for Management Shell and Worker Portal */
.control-management {
  min-height: 44px;
}

.control-worker {
  min-height: 48px;
  min-width: 44px;
}

/* Reduced motion preference */
@media (prefers-reduced-motion: reduce) {
  *,
  ::before,
  ::after {
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.01ms !important;
    scroll-behavior: auto !important;
  }
}
```

*Nguyên tắc CSS:*
- Tuyệt đối không tạo bảng màu hex thứ hai trong Tailwind. Các utility tận dụng trực tiếp semantic aliases của PrimeUI (`var(--p-primary-color)`, `var(--p-text-color)`, `var(--p-text-muted-color)`) và các CSS variables nền/viền đã chuẩn hóa qua alias (`var(--app-page-bg)`, `var(--app-divider)`, `var(--app-control-border)`).
- `src/styles.scss` giữ nguyên file theo trách nhiệm hiện có (global base resets và print styles, không sửa trong task này).

## Execution Plan — chờ duyệt trước khi code

Rule đã đọc:
- `.rules/angular.md` (đọc toàn bộ: Zoneless, OnPush, standalone, JSDoc tiếng Anh cho hàm có tên).
- `.rules/styling.md` (đọc toàn bộ: PrimeNG 21, Aura theme, Tailwind v4 entry CSS, SCSS `@use`, token usage).
- `.rules/routing.md` (đọc toàn bộ: route registry, model router, public lazy routing).
- `.rules/i18n.md` (đọc toàn bộ: quy ước ngx-translate, song ngữ vi/en, key parity).
- `.rules/testing.md` (đọc toàn bộ: vitest, jsdom, mutation testing RED->restore->GREEN, browser testing matrix).
- `.rules/api-client.md` (đọc toàn bộ: ng-openapi-gen, `api:check` offline limits).
- Các ADR kế thừa: `ADR-FE-001`, `ADR-FE-003`, `ADR-FE-004`, `ADR-FE-005`, `ADR-FE-007`.

Khai báo trung thực các lần gọi MCP PrimeNG và khảo sát packages:
- **Đã gọi thành công:**
  - `mcp__primeng__get_theming_guide` (với mode `styled`).
  - `mcp__primeng__get_guide` (với section `definepreset-`).
  - `mcp__primeng__get_component` (`Button`, `InputText`, `Select`, `Table`, `Dialog`, `Skeleton`, `Card`, `ToggleSwitch`).
  - `mcp__primeng__get_component_import` (`Table`, `Message`, `Tag`, `Dialog`).
  - Đọc trực tiếp các file định nghĩa types: `node_modules/@primeuix/themes/dist/aura/base/index.d.ts`, `node_modules/@primeuix/themes/types/dialog/index.d.ts`, `node_modules/@primeuix/themes/types/card/index.d.ts`, `node_modules/@primeuix/themes/types/button/index.d.ts`, `node_modules/@primeuix/themes/types/datatable/index.d.ts`, và implementation `node_modules/@primeuix/themes/dist/aura/{button,message,tag,datatable}/index.mjs`.
- **Đã ghi nhận các lần tra cứu lỗi / không tìm thấy:**
  - Gọi `mcp__primeng__get_guide` với section `definepreset` bị lỗi vì ID section của hướng dẫn chứa dấu gạch nối cuối `definepreset-`.
  - Gọi `mcp__primeng__get_example` với component `Theming` bị lỗi vì Theming nằm ở hướng dẫn guides chứ không phải là một component.
- Đối chiếu tài liệu: Toàn bộ props và tokens được đối chiếu trực tiếp với gói cài đặt thực tế PrimeNG v21 (`primeng@21.1.10`, `@primeuix/themes@2.0.3`).

| # | Bước | File tạo / sửa | Kiểm chứng |
| --- | --- | --- | --- |
| 1 | Cấu hình design tokens & component tokens trong theme preset | Sửa: `src/app/core/theme/app-preset.ts`<br>Tạo: `src/app/core/theme/app-preset.spec.ts` | Unit test kiểm tra cấu trúc token hierarchy, token reference strings, chạy mutation test trên token primary/focus ring. |
| 2 | Cấu hình base typography, density utilities và reduced motion | Sửa: `src/tailwind.css` | Build pass (0 error, 0 warning), kiểm tra CSS layer xuất ra đúng thứ tự `theme, base, primeng`. |
| 3 | Bổ sung từ điển i18n cho các nhãn showcase mới | Sửa: `public/i18n/vi.json`<br>Sửa: `public/i18n/en.json` | Kiểm tra parity 100% giữa hai file JSON, không có key thiếu hoặc hardcode tiếng Việt. |
| 4 | Mở rộng component và template `/demo` thành Style Showcase | Sửa: `src/app/features/demo/demo.ts`<br>Sửa: `src/app/features/demo/demo.html` | Build pass (0 error, 0 warning), lint pass (0 warning), JSDoc đầy đủ cho method có tên, thêm Dialog và đủ 7 trạng thái UI. |
| 5 | Mở rộng unit tests trong `demo.spec.ts` và bảo toàn 11 regression tests | Sửa: `src/app/features/demo/demo.spec.ts` | Chạy `npm test` pass toàn bộ suite, bảo toàn 11 test cũ, thêm test UI behavior mới, thực hiện 6 mutation tests RED -> restore -> GREEN. |
| 6 | Kiểm chứng giao diện trên trình duyệt thật qua MCP DevTools | Bằng chứng: `.sdd/evidence/2026-10-19-style-foundation/` | Kiểm tra Desktop 1280px, Mobile 360px/375px/390px, Light/Dark, VI/EN, Keyboard focus, Zoom 200%, Reduced motion, Table overflow, Đo kích thước và contrast thật. |
| 7 | Chạy đầy đủ 6 quality gates qua wrapper evidence protocol | Wrapper: `.claude/tools/run-evidence.ps1`<br>Evidence: `.sdd/evidence/2026-10-19-style-foundation/` | Build exit 0, Lint exit 0, Format exit 0, Test exit 0, Api:check exit 0 (FE schema via try/finally), Licenses exit 0. |

### Files **không** đụng tới (bảo toàn phạm vi):
- Không đụng: `src/app/core/routing/**`, `src/app/core/auth/**`, `src/app/core/http/**`, `src/app/core/api/**`.
- Không đụng: `src/app/features/auth/**`, `src/app/features/landing/**`, `src/app/features/forbidden/**`, `src/app/features/not-found/**`.
- Không đụng: `src/app/layout/**` (menu, header, layout giữ nguyên).
- Không đụng: `src/styles.scss` (giữ nguyên file cho reset/base/print).
- Không đụng: `package.json`, `package-lock.json` (0 dependency mới).
- Không đụng: Repo Backend `D:\HQSCare_Server` hoặc bất kỳ file nào ngoài `D:\HQSCare_Web`.

### Test Strategy chi tiết:

1. `src/app/core/theme/app-preset.spec.ts`:
   - Assert token `semantic.primary['50']` có giá trị `'{green.50}'`, `semantic.primary['800']` có giá trị `'{green.800}'`.
   - Assert `semantic.colorScheme.light.surface['0']` có giá trị `'#ffffff'`, `surface['50']` có giá trị `'{slate.50}'`.
   - Assert `semantic.colorScheme.dark.surface['950']` có giá trị `'{slate.950}'`.
   - Assert token `semantic.focusRing` có width `'2px'`, style `'solid'`, color `'{primary.color}'`, offset `'2px'`.
   - Assert `semantic.formField.focusRing` có width `'2px'`, style `'solid'`, color `'{primary.color}'`, offset `'2px'`.
   - Assert `semantic.colorScheme.light.primary.color` có giá trị `'{primary.800}'`.
   - Assert `semantic.colorScheme.dark.primary.color` có giá trị `'{primary.400}'`.
   - Assert `semantic.colorScheme.light.primary.contrastColor` có giá trị `'#ffffff'`.
   - Assert `semantic.colorScheme.dark.primary.contrastColor` có giá trị `'{slate.950}'`.
   - Assert `semantic.colorScheme.light.formField.borderColor` có giá trị `'{surface.500}'`.
   - Assert `semantic.colorScheme.dark.formField.borderColor` có giá trị `'{surface.400}'`.
   - Assert `semantic.colorScheme.light.formField.focusBorderColor` có giá trị `'{primary.color}'`.
   - Assert `semantic.colorScheme.dark.formField.focusBorderColor` có giá trị `'{primary.color}'`.
   - Assert `components.dialog.root.borderRadius` có giá trị `'12px'`.
   - Assert `components.card.root.borderRadius` có giá trị `'8px'`.
   - Assert `components.card.root.shadow` có giá trị `'none'`.
   - Assert `components.datatable.colorScheme.light.headerCell.background` có giá trị `'{surface.100}'`.
   - Assert `components.datatable.colorScheme.dark.headerCell.background` có giá trị `'{surface.800}'`.
   - Assert `components.button.colorScheme.light.root.danger.background` có giá trị `'{red.700}'`.
   - Assert `components.button.colorScheme.dark.root.danger.background` có giá trị `'{red.600}'`.
   - Assert `components.button.colorScheme.dark.root.danger.hoverColor` có giá trị `'#ffffff'`.
   - Assert `components.button.colorScheme.dark.root.danger.activeColor` có giá trị `'#ffffff'`.
   - Assert `components.button.colorScheme.dark.root.danger.hoverBorderColor` có giá trị `'{red.700}'`.
   - Assert `components.button.colorScheme.dark.root.danger.activeBorderColor` có giá trị `'{red.800}'`.

2. `src/app/features/demo/demo.spec.ts`:
   - **Bảo toàn nguyên vẹn 100% toàn bộ 11 ca kiểm thử regression nguồn:**
     1. `it('should create')`
     2. `it('should have initial count 0')`
     3. `it('should increment count on button click')`
     4. `it('should format date and number')`
     5. `it('should forward styleClass "rounded-none border-dashed" to internal .p-button on layer test button')`
     6. `it('should call MessageService.add on toast button click')`
     7. `it('should re-render demo DOM texts when language changes without recreating component')`
     8. `it('should display translated city options on initial load without missing translation warnings')`
     9. `it('suppresses toast on timeout and late dictionary success does not emit toast')`
     10. `it('suppresses toast when dictionary settlement reaches all-failed and late explicit recovery does not revive it')`
     11. `emits toast successfully when dictionary settles within deadline`
   - **Bổ sung các tests kiểm tra hành vi UI mới:**
     - *Table Pagination & Sorting:* Click header sắp xếp (`pSortableColumn`) làm thay đổi thứ tự DOM dòng; click phân trang trang 2 (`.p-paginator-page`) hiển thị đúng tập dữ liệu trang 2.
     - *Form Validation & Error Association:* Nhập dữ liệu không hợp lệ hiển thị thông báo lỗi inline liên kết qua thuộc tính `aria-describedby` trỏ ID thông báo lỗi và `aria-invalid="true"` (kèm class `p-invalid`).
     - *Disabled & Loading Suppression:* Click vào button `[disabled]="true"` hoặc `[loading]="true"` không kích hoạt event handler.
     - *Retry Flow Transition:* Click nút "Thử lại" trong Error state mẫu kích hoạt handler và chuyển đổi view từ trạng thái Error sang Loading/Success.
     - *Dialog Open/Close & Focus Return:* Mở dialog hiển thị modal trong DOM; đóng dialog bằng nút Hủy/Close xác nhận dialog ẩn và focus trả về trigger button.
     - *Tabular Numbers:* Xác nhận các ô số lượng/tiền tệ có class `tabular-nums`.
     - *Worker Portal Card:* Xác nhận hiển thị đầy đủ tên việc, địa điểm, trạng thái, và các nút CTA nghiệp vụ ("Bắt đầu", "Cập nhật tiến độ", "Báo hoàn thành"), không có CTA Nghiệm thu.
   - *Phân định ranh giới rõ ràng:* jsdom chỉ kiểm tra sự hiện diện của DOM nodes, classes, attributes và event state transitions; kích thước touch target (min-height 44px/48px) và contrast ratio do browser DevTools đo thực tế, không nhận là unit test đã đo layout.

3. Mutation Test Scenarios (Thực hiện chu trình RED -> restore nguyên trạng -> GREEN):
   - **Mutation 1 (Theme Primary Token):** Cấu hình `colorScheme.light.primary.color: '{primary.800}'`. Trong `app-preset.ts`, sửa `semantic.primary['800']` từ `'{green.800}'` thành `'{green.500}'`. Lệnh test `app-preset.spec.ts` phải RED vì bắt sai token reference. Khôi phục -> GREEN.
   - **Mutation 2 (Focus Ring Token):** Trong `src/app/core/theme/app-preset.ts`, sửa `semantic.focusRing.width` từ `'2px'` thành `'0px'`. Lệnh test `app-preset.spec.ts` phải RED. Khôi phục -> GREEN.
   - **Mutation 3 (Tabular Numbers):** Trong `src/app/features/demo/demo.html`, xóa class `tabular-nums` ở cột sản lượng/số tiền của Table. Lệnh test kiểm tra tabular number trong `demo.spec.ts` phải RED. Khôi phục -> GREEN.
   - **Mutation 4 (UI Behavior - Retry Handler):** Trong `src/app/features/demo/demo.ts`, vô hiệu hóa logic gán state trong `onRetry()` (không đổi state về `'loading'`). Lệnh test kiểm tra retry flow trong `demo.spec.ts` phải RED. Khôi phục -> GREEN.
   - **Mutation 5 (UI Behavior - Table Pagination/Sort):** Trong `src/app/features/demo/demo.html`, bỏ chỉ thị `pSortableColumn="name"` trên header cột hoặc bỏ `[paginator]="true"`. Lệnh test tương tác sort/page trong `demo.spec.ts` phải RED. Khôi phục -> GREEN.
   - **Mutation 6 (UI Behavior - Dialog Confirmation):** Trong `src/app/features/demo/demo.ts`, vô hiệu hóa việc đóng dialog khi xác nhận hoặc hủy. Lệnh test dialog trong `demo.spec.ts` phải RED. Khôi phục -> GREEN.

### Kiểm UI trên trình duyệt thật (Matrix kiểm thử qua MCP Chrome DevTools):

1. **Viewports Matrix:**
   - **Desktop (1280x800):** Xác nhận bố cục showcase hiển thị thoáng đãng, font chữ sắc nét, độ tương phản cao, bảng màu chuẩn.
   - **Mobile Small (360x640):** Viewport nhỏ theo đề xuất Navigator; kiểm tra table cuộn ngang trong container riêng (`overflow-x-auto`), **toàn trang không bị horizontal scroll** (`document.documentElement.scrollWidth === window.innerWidth`).
   - **Mobile Standard (375x667 & 390x844):** Thẻ Worker Portal hiển thị tối ưu cho màn hình nhỏ, nút bấm CTA lớn (vùng chạm >= 44x44px).
2. **Color Schemes (Light & Dark):**
   - Kiểm tra chuyển đổi Light/Dark mode qua nút theme trên Topbar, xác nhận nền surface tối (`#0F172A`), chữ sáng rõ (`#F1F5F9`), primary green sáng dịu (`#4ADE80`), chữ nút filled dark là chữ tối (`#020617`, contrast 9.75:1), không bị chói hoặc mất viền control (`#94A3B8`).
   - Kiểm tra Danger dark filled button trên trình duyệt ở cả 3 trạng thái: Default (nền `{red.600}`, chữ trắng `#ffffff`), Hover (nền `{red.700}`, chữ trắng `#ffffff`), Pressed/Active (nền `{red.800}`, chữ trắng `#ffffff`), xác nhận chữ không bị rơi về màu tối `{red.950}`.
   - Kiểm tra việc chuyển đổi theme trong app **không làm thay đổi system preference** ngoài ý muốn của người dùng.
3. **Locales (VI & EN):**
   - Thao tác nút đổi ngôn ngữ, toàn bộ các tiêu đề và nhãn showcase đổi tức thì không reload trang, không hiện key thô.
   - Kiểm tra chuỗi tiếng Việt dài (tên vườn, tên xã/HTX mẫu dài) không làm vỡ card hoặc tràn viền.
4. **Reduced Motion:**
   - Bật giả lập `prefers-reduced-motion: reduce` qua `emulate`, xác nhận dialog, toast và transitions có hiệu ứng tức thì tiệm cận 0ms, không gây nhảy giật màn hình và **không bị mắc kẹt loading hoặc overlay**.
5. **Keyboard Focus Navigation:**
   - Nhấn phím Tab tuần tự qua các nút bấm, ô nhập, select, phân trang, dialog; xác nhận vòng focus ring (`2px solid {primary.color}`) hiển thị rõ nét trên từng phần tử tương tác (cả Button và Input/Select).
6. **Zoom 200%:**
   - Phóng to trình duyệt 200%, xác nhận chữ không bị che khuất hoặc cắt dấu tiếng Việt, không gãy vỡ bố cục; chiều cao các controls wrap tự nhiên (`computedHeight >= 44px` management, `>= 48px` worker).
7. **Đo Computed Styles thực tế qua `evaluate_script`:**
   - Đo chiều cao nút/input Management (đặt trên native node hoặc `styleClass`): đạt `computedHeight >= 44px`.
   - Đo chiều cao nút Worker: đạt `computedHeight >= 48px`, `computedWidth >= 44px`.
   - Đo focus outline/ring trên Button và Input: computed width `2px`, color `rgb(22, 101, 52)` (light) / `rgb(74, 222, 128)` (dark).
   - Đo contrast ratio: chữ thường đạt `>= 4.5:1`, tiêu đề và control border đạt `>= 3:1`.
   - Đo border-radius của Dialog: đạt `12px`; Card đạt `8px`.
   - Đo Table Header background: đạt computed value khớp `rgb(241, 245, 249)` (`#F1F5F9` light) / `rgb(30, 41, 59)` (`#1E293B` dark).
8. **Kiểm tra hồi quy các Public Routes:**
   - Truy cập các route theo registry hiện có: `/`, `/demo`, `/auth/login`, `/auth/register`, `/404` để xác nhận preset và CSS layer base không gây vỡ giao diện.
   - **Tuyệt đối không submit form auth, không gọi API backend.**
   - Môi trường browser sử dụng trạng thái sạch không có phiên (clean anonymous session); không đọc, không ghi, không xóa cookie auth thật.

### Rủi ro và Biện pháp giảm thiểu:

- *Rủi ro 1:* Override token trong `definePreset` bị bỏ qua nếu cấu trúc không khớp với Aura base preset hoặc nếu palette khai báo dạng chuỗi đơn lẻ thay vì object scale.
  - *Biện pháp:* Khảo sát và đối chiếu trực tiếp với gói `@primeuix/themes@2.0.3` đang cài, khai báo tường minh object scale theo từng shade cho `semantic.primary` (`50..950: '{green.<shade>}'`) và `semantic.colorScheme.{light,dark}.surface` (`0: '#ffffff'`, `50..950: '{slate.<shade>}'`), đồng thời override đủ cả `hoverColor`, `activeColor`, `hoverBorderColor`, `activeBorderColor` cho Danger dark button.
- *Rủi ro 2:* Mở rộng template `/demo` làm ảnh hưởng đến 11 test regression hiện có.
  - *Biện pháp:* Giữ nguyên các phần tử DOM, ID (`#increment-button`, `#show-toast-button`, `#layer-test-button`, `#layer-control-button`, `.count-display`, `.date-sample`, `.number-sample`) và logic controller của demo cũ, bọc các phần mở rộng thành các section bổ sung có tổ chức.
- *Rủi ro 3:* Tailwind v4 quét class lạ hoặc xung đột tầng CSS.
  - *Biện pháp:* Cấu hình rõ ràng `@layer base` trong `src/tailwind.css` chỉ dùng CSS variables alias `var(--p-*)` và giữ nguyên layer order `theme, base, primeng` đã thiết lập trong `app.config.ts`.
- *Rủi ro 4:* Quá trình chạy `api:check` làm thay đổi biến môi trường kéo dài hoặc cố truy cập repo Backend.
  - *Biện pháp:* Sử dụng khối `try/finally` trong PowerShell script để gán và khôi phục `$env:OPENAPI_SOURCE = 'openapi/openapi.json'`, đối chiếu hoàn toàn offline với schema FE `openapi/openapi.json`, không kết nối backend và không gọi `api:sync`.

### Giả định:

- Hệ thống font `system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif` hỗ trợ hiển thị tiếng Việt trên các nền tảng OS mà không cần nạp font ngoài.
- `OPENAPI_SOURCE=openapi/openapi.json` được sử dụng để chạy `api:check` phục vụ kiểm tra tính toàn vẹn của code sinh FE mà không truy cập vào repo Backend `D:\HQSCare_Server`. Lệnh này không chứng minh sự đồng bộ với backend.

## Cổng review và duyệt (navigator + người dùng)

- Navigator review r1 (2026-10-19): **CHƯA đủ điều kiện trình duyệt**, yêu cầu bổ sung bảng token, CSS/showcase scope, và kiểm chứng.
- Navigator review r2 (2026-10-19): **CHƯA đủ điều kiện trình duyệt**, đã đạt phần files, showcase/dialog/states, 11 regression cases, browser 360px và local-only api:check; yêu cầu sửa dứt điểm contrast control border/input focus, đặc tả token mapping duy nhất đúng API thực, và đóng mâu thuẫn density 44px/regression tests/mutation/URLs.
- Navigator review r3 (2026-10-19): **CHƯA đủ điều kiện trình duyệt**, đã đạt phần showcase, file scope, browser matrix, focus input, radius Dialog/Card, density 44/48px, aria association, mutation primary/sort và public URLs; yêu cầu đóng hai nhóm còn thiếu: variant/contrast thật (Danger dark/light, composited tint contrast, phân biệt viền trang trí vs control border) và nguồn màu duy nhất trong CSS (alias `var(--p-*)`, không lặp hex, Table header mapping).
- Navigator review r4 (2026-10-19, baseline Session 22:39 +07:00): **CHƯA đủ điều kiện trình duyệt**, giữ nguyên các phần showcase/CSS/testing/regression đã đạt; yêu cầu sửa hai lỗi token trên thư viện đang cài: palette primary/surface phải là object scale từng shade, và Danger dark phải override `hoverColor`/`activeColor`/viền để không kế thừa Aura red950 (2.50:1/1.94:1). Review: `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-19-style-foundation-plan-r4\review.md`. Chưa snapshot approval.
- Navigator review r5 (2026-10-19, baseline Session 22:47 +07:00): **ĐỦ điều kiện trình người dùng duyệt**, giữ DRAFT/chưa code/chưa nghiệm thu. Hai lỗi r4 đã đóng: palette là object scale theo shade, Danger dark có đầy đủ hover/active foreground và border cùng assertion/browser state check. Navigator kiểm `definePreset`/`toVariables` trên package đang cài: PASS, không phải app/build/accessibility pass. Bằng chứng: `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-19-style-foundation-plan-r5\nav-01-token-delta.txt`; review tại cùng thư mục `review.md`. Các tỷ lệ palette trong bảng là tham khảo, không thay thế đo computed styles và contrast trên nền thực ở bước triển khai. Chụp snapshot trước approval; chỉ triển khai sau lời duyệt của người dùng.
- Snapshot navigator **trước approval**: `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\snapshots\2026-10-19-style-foundation-plan-r5-preapproval` — **COMPLETE**, 1290 files / 29 test files; manifest SHA-256 `E5C3188253BC0CBA6E0D3875C4065E99F0F5C0ADA828DE844AA1CB07143BCACE`. Log: `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-19-style-foundation-plan-r5\nav-02-preapproval-snapshot.txt`, exit 0.
- SHA-256 file plan nằm trong snapshot: `63A23F797F088FEBCBE94F40CBA6B13829B62A27D36B04044F52F7FF542AFE14`. Đây là hash bản đã có kết luận review r5 trước khi điền hai dòng snapshot/hash này; việc bổ sung cổng snapshot không sửa snapshot bất biến.
- Người dùng duyệt: **ĐÃ DUYỆT r5**, lời người dùng "Duyệt" trong phiên Navigator; ghi nhận ngày 2026-10-19 22:57 +07:00. Trước khi ghi approval, `nav-04-before-approval.txt` exit0 xác nhận live khớp baseline trình duyệt (chỉ hai dòng metadata snapshot khác snapshot bất biến).
- Phạm vi quyết định được duyệt: không thêm package mới, không thêm external font; semantic & component tokens light/dark trong `app-preset.ts`; base CSS, density 44px/48px và reduced motion trong `tailwind.css`; mở rộng showcase `/demo` gồm dialog và 7 trạng thái UI; bảo toàn 11 regression tests và thực hiện test/mutation/browser/gates như plan. Chỉ 7 file sửa + 1 file test mới ở Rollback Point; không mở scope auth/routing/layout/menu/backend/config/generated API. Approval không phải nghiệm thu DONE.
- Governance Navigator cập nhật theo approval: `.rules/styling.md` trong FE và bản mẫu `ai-rules/frontend/.rules/styling.md` đồng bộ; cho phép token/base CSS/density/reduced-motion đúng r5, phân biệt block `@layer base` với khai báo thứ tự layer. Agent không sửa governance. Baseline triển khai: snapshot COMPLETE `2026-10-19-style-foundation-approved` tại store Navigator; hash và audit ghi trong `validation/2026-10-19-style-foundation-approved/approval.md` ngoài repo FE.
- Navigator review r1 (2026-10-20 00:23 +07:00): **TRẢ SỬA — giữ REVIEW, chưa DONE**. Baseline: snapshot COMPLETE `2026-10-20-style-foundation-result-r1`. R1: 3 mutation sống sót (sort disabled, nối sai click Hủy dialog, bỏ tabular riêng cột sản lượng) cần test hành vi DOM thật; R2: còn hardcode i18n, search thiếu accessible label, hint 12px/page title 30px lệch đặc tả, palette severity cứng và thiếu swatch/nhãn dữ liệu minh họa; R3: browser shared profile collision ("The browser is already running") ghi UNVERIFIED, không vượt quyền; R4: ghi nhận đầy đủ lịch sử Failed Attempts và logs lỗi cũ.
- Navigator review r2 (2026-10-20 01:06 +07:00): **TRẢ SỬA — giữ REVIEW, chưa DONE**. Baseline: snapshot COMPLETE `2026-10-20-style-foundation-result-r2` (manifest `C4FA4416...2A79D`). R1 test đã đóng, 6 gates đạt, các mục R2 cũ đã xử lý. Yêu cầu sửa hai mục: R2.1 khôi phục `system-ui` trong `src/tailwind.css:39` (sửa lỗi gõ thừa `sy stem-ui`); R4 sửa ghi nhận `Failed Attempts` khớp đúng logs thực tế theo bảng đối chiếu (01 lỗi compiler TS2339 trên `{}`; 02 lỗi deep-equal focusRing thừa trường; 08 lỗi CLI unknown argument `watch`; 09 lỗi compiler NG8004 thiếu `titlecase`; 10 lỗi runtime NG01352 ngModel standalone; 12 lỗi test retry timeout 5000ms); R3 browser UNVERIFIED do blocker shared profile ngoài quyền agent, không tự ý can thiệp.
- Navigator browser review r3 (2026-10-20 01:45 +07:00): **TRẢ SỬA — giữ REVIEW, chưa DONE**. Baseline: snapshot COMPLETE `2026-10-20-style-foundation-result-r3` (manifest `96825C1138BD95AD5A5F4EE03140C5E027FF1A35A0D2A16468A1E89C632D798F`). Profile đã nhả và truy cập được; phát hiện lỗi thật B1: Dialog đóng qua Cancel/Confirm/Close-X/Escape để lại focus trên BODY, không trả về native trigger trong `#open-dialog-button`. Kiểm tra native zoom 200% còn PARTIAL do công cụ không đổi innerWidth/devicePixelRatio. Yêu cầu: sửa B1 bằng lifecycle/public API chuẩn của Angular/PrimeNG (`(onHide)="onDialogHide()"`, `viewChild` với `ElementRef`); thêm regression native focus, chứng minh RED -> restore GREEN và kiểm chứng trên browser thật; hoàn tất kiểm tra native zoom 200% không hardcode probe.

## Tiến độ

- [x] Bước 1 — Cấu hình design tokens và component tokens trong `src/app/core/theme/app-preset.ts` và viết unit test `app-preset.spec.ts` (đã hoàn thành, 8/8 tests pass, hoàn thành Mutation 1 và Mutation 2)
- [x] Bước 2 — Cấu hình base styles, density utilities (44px/48px) và reduced motion trong `src/tailwind.css` (dùng alias `var(--p-*)`, build exit 0)
- [x] Bước 3 — Bổ sung key i18n cho showcase trong `public/i18n/vi.json` và `public/i18n/en.json` (100% key parity, test i18n-parity pass, exit 0)
- [x] Bước 4 — Mở rộng `src/app/features/demo/demo.ts` và `demo.html` thành Style Showcase (kèm Dialog và 7 trạng thái UI, JSDoc method có tên đầy đủ)
- [x] Bước 5 — Mở rộng test trong `demo.spec.ts`, bảo toàn 11 regression tests nguồn, thêm test UI behavior, chạy đủ 6 mutation tests (Mutations 1–6 hoàn thành RED -> restore -> GREEN, 30/30 test files / 539 tests pass)
- [x] Bước 6 — Navigator nghiệm thu browser: Desktop1280, Mobile360/375/390, Light/Dark, VI/EN, keyboard focus/trap/return, reduced-motion, table overflow, density và **native browser zoom200% PASS** (2026-10-20 02:52). Zoom thật xác nhận sau clear viewport override, resize1280→inner640 và1200→inner600, DPR2/CSSzoom1; VI/EN Light/Dark không page overflow, management44/worker48, table scroll riêng, Dialog dùng được. Bằng chứng và giới hạn tại `validation/2026-10-20-style-foundation-result-r4/acceptance.md` ngoài repo FE.
- [x] Bước 7 — Chạy 6 quality gates qua wrapper và lưu evidence (`22-gate-build.txt`, `23-gate-lint-pass.txt`, `24-gate-format.txt`, `25-gate-test.txt`, `26-gate-api-check.txt`, `27-gate-licenses.txt` đều exit 0)
- [x] Đợt sửa theo Navigator Review r1 (2026-10-20):
  - R1: Tăng cường toàn diện test trong `demo.spec.ts`: assert thứ tự chuỗi DOM thật trước/sau sort trên cột sản lượng (`['LO-A01', 'LO-A02', 'LO-B01']` -> `['LO-B02', 'LO-A02', 'LO-C01']`); assert dữ liệu trang 2 (`['LO-A01', 'LO-B01']`); click native buttons `#dialog-cancel-button button` và `#dialog-confirm-button button`, kiểm tra modal presence và DOM removal; assert `.tabular-nums` trên toàn bộ các hàng trong tbody; kiểm tra listener click count = 0 cho loading button; kiểm tra DOM state error/loading/success cho retry flow; bổ sung fixture dictionary đầy đủ cho Vi và En và test chuyển đổi ngôn ngữ. Thực hiện 3 chu trình mutation có chủ đích: vô hiệu hóa sort (`30` RED -> `31` GREEN), nối sai nút hủy sang openDialog (`32` RED -> `33` GREEN), xóa tabular-nums cột sản lượng (`34` RED -> `35` GREEN).
  - R2: Loại bỏ 100% hardcode trong `demo.html` và `demo.ts`: chuyển "Mã chứng thư" sang key i18n, dịch tên các vườn qua `nameKey` và `translate`, thêm accessible `<label for="management-search-input" class="sr-only">`, sửa `#crop-name-hint` thành `text-sm` (>= 14px), sửa page title thành `text-2xl lg:text-[1.75rem]` (24-28px), thay toàn bộ class Tailwind palette cứng thành biến CSS semantic/component (`--app-danger-text`, `--app-warn-*`), thêm 3 swatches thiếu (`primaryContrast`, `text`, `divider`), thêm nhãn thông báo dữ liệu giao diện minh họa (`mockNotice`).
  - R3: Ghi nhận trạng thái kiểm chứng browser mở rộng là **UNVERIFIED** do blocker dùng chung Chrome profile của MCP DevTools ("The browser is already running"), tuân thủ nghiêm ngặt chỉ thị không tự ý kill process hay sửa cấu hình profile.
  - R4: Cập nhật đầy đủ lịch sử Failed Attempts và các evidence logs cũ, bảo đảm tính trung thực và bất biến của bằng chứng.
  - Chạy đủ 6 quality gates và ghi evidence mới: `36-r1-gate-build.txt`, `37-r1-gate-lint.txt`, `38-r1-gate-format.txt`, `39-r1-gate-test.txt`, `40-r1-gate-api-check.txt`, `41-r1-gate-licenses.txt` đều exit 0.
- [x] Đợt sửa theo Navigator Review r2 (2026-10-20):
  - R2.1: Khôi phục `system-ui` trong `src/tailwind.css:39` thay cho lỗi gõ thừa khoảng trắng `sy stem-ui`.
  - R4: Sửa toàn bộ ghi nhận trong `Failed Attempts` khớp 100% với logs thực tế theo bảng đối chiếu trong Review r2 và `nav-10-evidence-audit.txt` (01 TS2339 trên `{}`; 02 deep-equal focusRing thừa thuộc tính; 08 CLI unknown argument `watch`; 09 NG8004 thiếu `titlecase`; 10 NG01352 ngModel standalone; 12 test retry timeout 5000ms).
  - R3: Xác nhận Chrome DevTools MCP profile vẫn bị giữ bởi tiến trình bên ngoài ("The browser is already running"), giữ nguyên trạng thái UNVERIFIED theo đúng chỉ đạo, không tự ý can thiệp process hoặc MCP config.
  - Chạy lại các quality gates bắt buộc với tên evidence mới: `42-r2-gate-build.txt`, `43-r2-gate-lint.txt`, `44-r2-gate-format.txt`, `45-r2-gate-test.txt`, `46-r2-gate-api-check.txt`, `47-r2-gate-licenses.txt` đều exit 0.
- [x] Đợt sửa theo Navigator Browser Review r3 (2026-10-20):
  - B1: Triển khai hoàn chỉnh cơ chế trả focus về native trigger element của Dialog: Trong `demo.html` gắn `#openDialogBtn` và `(onHide)="onDialogHide()"`; trong `demo.ts` truy vấn ElementRef qua `viewChild<unknown, ElementRef<HTMLElement>>('openDialogBtn', { read: ElementRef })`, lưu trữ `triggerElement` khi mở và gọi `trigger?.focus()` trong `onDialogHide()` khi modal đóng hoàn toàn qua lifecycle `(onHide)` (phát ra từ `onAfterLeave()`).
  - Unit Test & Mutation Proof: Bổ sung regression test trong `demo.spec.ts` kiểm tra focus return về `openBtn` trên cả 4 đường đóng (Cancel, Confirm, Header Close 'X', Escape); ghi nhận RED thực tế (`48-r3-test-dialog-focus-red.txt`, exit 1); thực hiện fix và ghi nhận GREEN (`49-r3-test-dialog-focus-green-run2.txt`, exit 0, 540/540 tests pass); thực hiện mutation có chủ đích tạm tắt focus restoration để ghi nhận RED (`50-r3-mutation-dialog-focus-red.txt`, exit 1) và restore GREEN (`51-r3-mutation-dialog-focus-green.txt`, exit 0).
  - Browser Verification thật: Kiểm chứng trực tiếp trên Chrome DevTools MCP (pageId 4): cả 4 kịch bản đóng Dialog (Cancel button, Confirm button, Header Close 'X' button, và Escape key) đều xác nhận `dialogInDOM: false`, `isOpenBtnActive: true`, `activeId: "open-dialog-button"`.
  - Kiểm tra Native Zoom 200%: Khảo sát và ghi nhận trung thực: phím tắt `Control++` trong headless CDP không kích hoạt browser UI zoom accelerator (không đổi `innerWidth`/`dpr`); kiểm tra mô phỏng viewport tương đương 200% desktop (640x400x2) xác nhận `htmlOverflow: false`, `bodyOverflow: false`, `workerContainer` không bị clipped, table container cuộn an toàn không tràn trang. Ghi nhận trung thực mức độ kiểm chứng mà không hardcode probe hay ngụy tạo CSS zoom thành native zoom.
  - Chạy đủ 6 quality gates và lưu evidence mới: `52-r3-gate-build.txt` (829.81 kB), `53-r3-gate-lint.txt` (0 warnings), `54-r3-gate-format.txt` (All matched), `55-r3-gate-test.txt` (540 passed), `56-r3-gate-api-check.txt` (0 drift), `57-r3-gate-licenses.txt` (0 violations) đều exit 0.

## Issues Encountered

- **Ghi nhận mâu thuẫn governance i18n:**
  - `CLAUDE.md` và `AGENTS.md` ghi nhận: "Chuyển i18n sang ngx-translate... CHƯA triển khai; app còn Transloco. Task riêng..."
  - Tuy nhiên, khảo sát thực tế code trong repo cho thấy: `package.json` và `app.config.ts` đã hoàn tất tích hợp `@ngx-translate/core@18.0.0` và `@ngx-translate/http-loader@18.0.0`, không còn Transloco.
  - *Xử lý trong task này:* Giữ nguyên cấu hình ngx-translate hiện tại của codebase để bổ sung nhãn cho showcase; ghi nhận để Navigator cập nhật tài liệu quản trị khi nghiệm thu.
- **Ranh giới kiểm tra `api:check` không truy cập backend:**
  - Script `scripts/api-check.mjs` mặc định đối chiếu với `../HQSCare_Server/src/Api/openapi.json`.
  - Theo chỉ thị không truy cập backend cho task style này, lệnh kiểm tra được thực hiện qua biến môi trường `$env:OPENAPI_SOURCE = 'openapi/openapi.json'` bọc trong khối `try/finally` của PowerShell, đối chiếu với bản schema FE đã được chuẩn hóa và lưu tại `openapi/openapi.json` (hash `51616F57...DF24A`).
  - Xác nhận rõ: Lệnh này chỉ kiểm tra drift giữa code sinh tại `src/app/core/api/` với schema FE, không chứng minh tính đồng bộ với backend. Tuyệt đối không gọi `npm run api:sync`.

## Yêu cầu gửi backend (nếu có)

- Không có (task SHELL giao diện độc lập).

## Failed Attempts (không xoá — tránh thử lại cách đã hỏng)

- `01-test-preset.txt` (Session 2026-10-19 23:15): Lỗi compiler TypeScript `TS2339: Property 'primary' / 'colorScheme' / 'focusRing' / 'formField' does not exist on type '{}'` khi truy cập các thuộc tính preset chưa thu hẹp kiểu; exit 1 (không có bằng chứng lỗi format trong log này). Khắc phục bằng type guard `isRecord(value: unknown): value is Record<string, unknown>`.
- `02-test-preset.txt` (Session 2026-10-19 23:17): Lỗi assertion Vitest `AssertionError: expected { width: '2px', style: 'solid', …(3) } to deeply equal { width: '2px', style: 'solid', …(2) }` do focusRing thừa thuộc tính kế thừa; 1 failed / 531 passed, exit 1 (không phải cùng lỗi compile/cast với 01). Khắc phục bằng cách đối chiếu chính xác các trường cấu hình focus ring, đạt GREEN ở `03-test-preset-green.txt`.
- `08-test-i18n-parity.txt` (Session 2026-10-19 23:25): Lỗi tham số CLI `Error: Unknown argument: watch`, exit 1; test suite chưa thực thi (không phải thiếu key dịch). Đạt GREEN 532 tests ở lần chạy đúng cú pháp `08-test-step3.txt`.
- `09-test-demo-regression.txt` (Session 2026-10-19 23:30): Lỗi compiler Angular `X [ERROR] NG8004: No pipe found with name 'titlecase'`, exit 1 (không phải lỗi mock toast timeout). Khắc phục bằng cách import `TitleCasePipe` vào component `Demo`.
- `10-test-demo-regression-pass.txt` (Session 2026-10-19 23:32): Lỗi runtime Angular Forms `RuntimeError: NG01352: If ngModel is used within a form tag, either the name attribute must be set or the form must have ngModelOptions standalone: true`; 11 failed / 521 passed (3 files failed), exit 1 (tên file chứa hậu tố “pass” không phản ánh kết quả test thật). Khắc phục bằng cách đặt `name` hoặc `[ngModelOptions]="{standalone: true}"` cho các control trong form, đạt GREEN ở `11-test-demo-regression-pass.txt`.
- `12-test-demo-showcase-green.txt` (Session 2026-10-19 23:35): Lỗi test timeout `Error: Test timed out in 5000ms` tại ca kiểm thử retry state transition `should transition from error state to loading and success on retry click`, 1 failed / 538 passed, exit 1 (không có bằng chứng là selector crop-name). Khắc phục bằng cách kiểm soát thời gian mock transition, đạt GREEN ở `13-test-demo-showcase-green.txt`.
- `23-gate-lint.txt` (Session 2026-10-19 23:50): Lệnh `npm run lint` bị lỗi do quy tắc cấm `as Record<string, unknown>` trong spec preset và non-null assertion `input!.value` trong spec demo; đã khắc phục bằng type guard `isRecord()` và thu hẹp an toàn `if (input)`, chạy lại đạt ở `23-gate-lint-pass.txt`.
- `29-r1-test-baseline.txt` (Session 2026-10-20 00:41): Test gặp lỗi `TS2339: Property 'withContext' does not exist on type 'Assertion'` do Vitest/chai không có `.withContext` của Jasmine; khắc phục bằng cách truyền thông điệp vào tham số thứ hai của `expect(actual, message).toBe(...)`. Lần chạy thứ hai (`29-r1-test-baseline-run2.txt`) gặp unhandled HTTP request tới `/i18n/en.json` khi gọi `setLanguage('en')`; đã khắc phục bằng cách inject `HttpTestingController` và flush `/i18n/en.json`, đạt GREEN 540 tests ở `29-r1-test-baseline-run3.txt`.
- `49-r3-test-dialog-focus-green.txt` (Session 2026-10-20 01:57): Lỗi compiler TypeScript `TS2353: Object literal may only specify known properties, and 'read' does not exist in type '{ debugName?: string }'` và `TS2339: Property 'nativeElement' does not exist on type '{}'` do `viewChild` chỉ truyền 1 type argument; exit 1. Khắc phục bằng cách truyền đủ 2 type arguments `viewChild<unknown, ElementRef<HTMLElement>>('openDialogBtn', { read: ElementRef })`, đạt GREEN 540 tests ở `49-r3-test-dialog-focus-green-run2.txt`.

## Rollback Point

- Baseline trước task: Snapshot của Navigator chụp trước khi người dùng duyệt plan này (`snapshots/2026-10-19-style-foundation-approved`).
- Danh sách file đã sửa:
  - `src/app/core/theme/app-preset.ts`
  - `src/tailwind.css`
  - `src/app/features/demo/demo.ts`
  - `src/app/features/demo/demo.html`
  - `src/app/features/demo/demo.spec.ts`
  - `public/i18n/vi.json`
  - `public/i18n/en.json`
- Danh sách file đã tạo:
  - `src/app/core/theme/app-preset.spec.ts`
- Không có package mới, không có file xoá. `src/styles.scss` và code generated không sửa.

## Kết quả cuối

- Đã thay đổi:
  - Cấu hình toàn bộ design tokens và component tokens trong `src/app/core/theme/app-preset.ts` (palette primary/surface dạng object scale đầy đủ từng shade 50..950, primary contrast, control border, focus ring, dialog radius 12px, card radius 8px, table header background, danger dark button overrides).
  - Cấu hình base typography (16px / line-height 1.5, system font), density utilities (`.control-management`, `.control-worker`), và prefers-reduced-motion trong `src/tailwind.css` thuần alias `var(--p-*)` không lặp bảng màu hex.
  - Mở rộng showcase tại `src/app/features/demo/demo.ts` và `demo.html` với đầy đủ 8 section (typography, palette, controls, forms kèm inline validation & aria association, data table kèm sort/paginator/tabular-nums, modal confirmation dialog, 7 trạng thái UI, management shell vs worker portal density cards) có JSDoc tiếng Anh đầy đủ cho các hàm có tên.
  - Xử lý triệt để R2: Loại bỏ 100% hardcode i18n ("Mã chứng thư" -> key `certificateLabel`, tên vườn chuyển thành `nameKey`, placeholder và label search management, mô tả typography), chỉnh `#crop-name-hint` đạt `text-sm` (>= 14px), chỉnh page title đạt `text-2xl lg:text-[1.75rem]` (24-28px), thay toàn bộ class Tailwind palette cứng thành biến CSS semantic/component (`--app-danger-text`, `--app-warn-*`), bổ sung 3 swatches còn thiếu (`primaryContrast`, `text`, `divider`) và nhãn thông báo minh họa `mockNotice`.
  - Bổ sung 100% key i18n showcase vào `public/i18n/vi.json` và `public/i18n/en.json`.
  - Viết suite kiểm thử `src/app/core/theme/app-preset.spec.ts` (8/8 tests pass) và mở rộng `src/app/features/demo/demo.spec.ts` (bảo toàn 100% 11 regression tests cũ, bổ sung 8 tests mới cho showcase interactions & accessibility). Xử lý triệt để R1: kiểm tra thứ tự sắp xếp thực tế của dữ liệu bảng (`['LO-A01', 'LO-A02', 'LO-B01']` -> `['LO-B02', 'LO-A02', 'LO-C01']`), kiểm tra dữ liệu phân trang trang 2 (`['LO-A01', 'LO-B01']`), thao tác nút bấm native `#dialog-cancel-button button` và `#dialog-confirm-button button` kèm kiểm tra DOM dialog, assert `.tabular-nums` trên toàn bộ các dòng tbody, kiểm tra listener chặn click khi loading, kiểm tra DOM state error/loading/success khi retry, và kiểm tra hiển thị bản dịch VI/EN đầy đủ qua fixture dictionary.
  - Thực hiện và lưu bằng chứng 3 chu trình mutation bổ sung cho R1: vô hiệu hóa sort (`30` RED -> `31` GREEN), nối sai nút hủy dialog (`32` RED -> `33` GREEN), bỏ tabular-nums cột sản lượng (`34` RED -> `35` GREEN).
  - Xử lý triệt để đợt sửa Navigator Review r2: Khôi phục font family `system-ui` trong `src/tailwind.css:39` (loại bỏ typo `sy stem-ui`), sửa toàn bộ ghi nhận `Failed Attempts` khớp 100% với logs thực tế theo `nav-10-evidence-audit.txt`.
  - Xử lý triệt để đợt sửa Navigator Browser Review r3:
    - B1 Dialog Focus Return: Khắc phục triệt để lỗi mất focus khi đóng Dialog bằng cách sử dụng lifecycle chuẩn `(onHide)="onDialogHide()"` trên `<p-dialog>` và signal query `viewChild<unknown, ElementRef<HTMLElement>>('openDialogBtn', { read: ElementRef })` trên `<p-button id="open-dialog-button">`. Khi mở dialog, `triggerElement` được ghi nhận từ event/document.activeElement; khi modal đóng hoàn tất qua `onAfterLeave()`, `onDialogHide()` kích hoạt `trigger?.focus()` đưa activeElement trở lại đúng native `<button>` bên trong `#open-dialog-button`.
    - Unit Test & Mutation: Bổ sung ca kiểm thử regression `document.activeElement === openBtn` cho cả 4 cơ chế đóng (Cancel button, Confirm button, Header Close 'X' button, và Escape key). Ghi nhận RED thực tế (`48-r3-test-dialog-focus-red.txt`), triển khai fix đạt GREEN (`49-r3-test-dialog-focus-green-run2.txt`), thực hiện mutation có chủ đích tạm tắt `trigger?.focus()` ghi nhận RED (`50-r3-mutation-dialog-focus-red.txt`), và khôi phục đạt GREEN (`51-r3-mutation-dialog-focus-green.txt`, 540 tests passed).
    - Real Browser DevTools Verification: Kiểm chứng trực tiếp trên pageId 4 của Chrome DevTools MCP sau khi profile được nhả: cả 4 kịch bản đóng Dialog (Cancel, Confirm, Header Close 'X', Escape) đều xác nhận `dialogInDOM: false`, `isOpenBtnActive: true`, `activeTagName: "BUTTON"`, `activeId: "open-dialog-button"`.
    - Native Zoom 200% Reflow Verification: Khảo sát phím tắt `Control++` trong headless CDP không kích hoạt browser UI frame accelerator (không đổi `innerWidth`/`dpr`); kiểm tra qua mô phỏng viewport tương đương desktop 200% zoom (640x400x2) xác nhận `htmlOverflow: false`, `bodyOverflow: false`, `workerContainer` không bị clipping, table container cuộn an toàn không vỡ bố cục.
- Lệnh kiểm chứng đã **thực sự chạy** và lưu evidence bất biến:
  - `29-r1-test-baseline-run3.txt`: `npm test -- --watch=false` -> EXIT_CODE=0 (30 test files, 540 tests passed)
  - `30-r1-mutation-sort-red.txt`: `npm test` with sort disabled -> EXIT_CODE=1 (RED, caught by sort row ordering assertion)
  - `31-r1-mutation-sort-green.txt`: `npm test` with sort restored -> EXIT_CODE=0 (GREEN, 540 tests passed)
  - `32-r1-mutation-dialog-red.txt`: `npm test` with cancelDialog mutated to openDialog -> EXIT_CODE=1 (RED, caught by dialogVisible false assertion)
  - `33-r1-mutation-dialog-green.txt`: `npm test` with cancelDialog restored -> EXIT_CODE=0 (GREEN, 540 tests passed)
  - `34-r1-mutation-tabular-red.txt`: `npm test` with tabular-nums removed from quantity cell -> EXIT_CODE=1 (RED, caught by Row 0 quantity missing tabular-nums)
  - `35-r1-mutation-tabular-green.txt`: `npm test` with tabular-nums restored -> EXIT_CODE=0 (GREEN, 540 tests passed)
  - `36-r1-gate-build.txt`: `npm run build` -> EXIT_CODE=0 (Initial total 829.66 kB, 0 error, 0 warning)
  - `37-r1-gate-lint.txt`: `npm run lint` -> EXIT_CODE=0 (0 error, 0 warning)
  - `38-r1-gate-format.txt`: `npm run format:check` -> EXIT_CODE=0 (All matched files use Prettier code style)
  - `39-r1-gate-test.txt`: `npm test -- --watch=false` -> EXIT_CODE=0 (30 test files passed, 540 tests passed)
  - `40-r1-gate-api-check.txt`: `$env:OPENAPI_SOURCE='openapi/openapi.json'; npm run api:check` -> EXIT_CODE=0 (GREEN, 0 DRIFT, SHA-256 MATCH)
  - `41-r1-gate-licenses.txt`: `npm run check:licenses` -> EXIT_CODE=0 (PASS, 0 baseline violations)
  - `42-r2-gate-build.txt`: `npm run build` -> EXIT_CODE=0 (Initial total 829.66 kB, 0 error, 0 warning)
  - `43-r2-gate-lint.txt`: `npm run lint` -> EXIT_CODE=0 (All files pass linting, 0 error, 0 warning)
  - `44-r2-gate-format.txt`: `npm run format:check` -> EXIT_CODE=0 (All matched files use Prettier code style)
  - `45-r2-gate-test.txt`: `npm test -- --watch=false` -> EXIT_CODE=0 (30 test files passed, 540 tests passed)
  - `46-r2-gate-api-check.txt`: `$env:OPENAPI_SOURCE='openapi/openapi.json'; npm run api:check` -> EXIT_CODE=0 (GREEN, 0 DRIFT, SHA-256 MATCH)
  - `47-r2-gate-licenses.txt`: `npm run check:licenses` -> EXIT_CODE=0 (PASS, 0 baseline violations)
  - `48-r3-test-dialog-focus-red.txt`: `npm test` with focus return assertion before implementation -> EXIT_CODE=1 (RED, caught by expected document.activeElement to be openBtn)
  - `49-r3-test-dialog-focus-green.txt`: `npm test` with 1 generic argument in viewChild -> EXIT_CODE=1 (compiler error TS2353/TS2339)
  - `49-r3-test-dialog-focus-green-run2.txt`: `npm test` with proper 2 generic arguments -> EXIT_CODE=0 (GREEN, 30 test files, 540 tests passed)
  - `50-r3-mutation-dialog-focus-red.txt`: `npm test` with trigger?.focus() intentionally commented out -> EXIT_CODE=1 (RED, caught by expected document.activeElement to be openBtn)
  - `51-r3-mutation-dialog-focus-green.txt`: `npm test` with trigger?.focus() restored -> EXIT_CODE=0 (GREEN, 30 test files, 540 tests passed)
  - `52-r3-gate-build.txt`: `npm run build` -> EXIT_CODE=0 (Initial total 829.81 kB, 0 error, 0 warning)
  - `53-r3-gate-lint.txt`: `npm run lint` -> EXIT_CODE=0 (All files pass linting, 0 error, 0 warning)
  - `54-r3-gate-format.txt`: `npm run format:check` -> EXIT_CODE=0 (All matched files use Prettier code style)
  - `55-r3-gate-test.txt`: `npm test -- --watch=false` -> EXIT_CODE=0 (30 test files passed, 540 tests passed)
  - `56-r3-gate-api-check.txt`: `$env:OPENAPI_SOURCE='openapi/openapi.json'; npm run api:check` -> EXIT_CODE=0 (GREEN, 0 DRIFT, SHA-256 MATCH)
  - `57-r3-gate-licenses.txt`: `npm run check:licenses` -> EXIT_CODE=0 (PASS, 0 baseline violations)
- Giới hạn tại thời điểm agent bàn giao (Navigator đã cập nhật nghiệm thu tại mục Duyệt):
  - Native browser zoom200% từng PARTIAL ở agent; **Navigator đã kiểm chứng PASS 2026-10-20 02:52** sau người dùng phóng browser thật, không dùng viewport emulation làm thay thế. Xem biên bản acceptance r4.
  - Đồng bộ với backend API thực tế qua network (vì task SHELL độc lập, `api:check` chạy offline đối chiếu schema FE theo đúng quy định).

## Đề xuất trạng thái ADR (agent ghi, người duyệt quyết)

| ADR | Trạng thái hiện tại | Đề xuất | Bằng chứng (tên test / lệnh) |
| --- | --- | --- | --- |
| ADR-FE-001 | APPROVED | Giữ nguyên | Build, bundle budgets không đổi |
| ADR-FE-005 | APPROVED | Giữ nguyên | Entry CSS và SCSS không đổi |
| ADR-FE-007 | APPROVED | Giữ nguyên | Kế thừa ngx-translate hiện có |

## Duyệt (chỉ người duyệt ghi)

- Người duyệt: **Navigator FE · 2026-10-20 02:52 +07:00 — ĐÃ NGHIỆM THU / DONE**. Tick toàn bộ DoD và Bước6 sau khi đóng tiêu chí native browser zoom200% cuối cùng; không còn prompt trả sửa.
- Biên bản: `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-20-style-foundation-result-r4\acceptance.md`. Browser05–19: sau clear viewport override, physical1280→CSS640/DPR2, resize1200→CSS600/CSSzoom1, xác nhận native200% không phải CSS zoom/emulation. VI/EN × Light/Dark không page overflow; management44px/worker48px và labels không clipped, table561/640 cuộn79.5px nội bộ; Dialog VI/EN nằm trọn viewport, Escape trả focus đúng. Ảnh Worker06/09, Dialog13, Table15 đã đọc trực quan. Giữ mức zoom người dùng, Dialog đóng, cuối VI/light, console warn/error0.
- Kế thừa toàn bộ kết quả đã đạt r1–r4; `nav-09-final-source-audit.txt` exit0 xác nhận1354file ngoài plan giữ hash r4. Source/test/evidence/snapshot không đổi; chỉ Navigator tick/ghi DONE trong plan. Task SHELL style/showcase, không tuyên bố BE sync/nghiệp vụ thật, không đổi trạng thái auth task riêng.

### Lịch sử result r4 trước khi đóng zoom (đã được DONE phía trên thay thế)

- Người duyệt: Navigator FE · Kết luận: **2026-10-20 02:38 +07:00, result r4 — B1 ĐẠT; giữ REVIEW/chưa DONE chỉ còn native zoom200% PARTIAL/UNVERIFIED.** Không còn yêu cầu sửa code hoặc vòng agent chỉ để lặp giới hạn công cụ.
- Navigator browser độc lập: Cancel/Confirm/X/Escape đều modal đóng và focus về native trigger (`browser-01..04` r4). Mutation bỏ focus bị assertion bắt đúng, restore đúng byte và full540tests/30files GREEN; build829.81kB/lint/format PASS. Đối chiếu transcript và agent52–58 exit0; kế thừa API/licenses và style/browser không đổi.
- Review/prompt r4: `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-20-style-foundation-result-r4\review.md`. Snapshot COMPLETE1355files/30testfiles, manifest `D4D9F1B903439F52B5F1A556C1D721239F7195F9408128808DF5A1DCAD183E19`; `nav-05-audit.txt` xác nhận r3/r4 hợp lệ, old evidence bất biến, live khớp trước kết luận này. Source chỉ3file Demo; sau audit chỉ Navigator cập nhật plan.
- Blocker ngoài công cụ MCP hiện tại: cần Chrome UI đặt native Zoom200% và kiểm chữ/dấu/CTA, control wrap, table, Dialog tại VI/EN Light/Dark. Control++ không đổi viewport/dpr; emulation640x400x2 chỉ là bằng chứng bổ sung, không PASS native zoom. Người dùng kiểm thủ công/gửi bằng chứng; không lặp resume/check vô ích, không tự miễn tiêu chí hay tick DONE.

### Lịch sử browser r3 (B1 đã đóng bởi r4 phía trên)

- Người duyệt: Navigator FE · Kết luận: 2026-10-20 01:45 +07:00 (browser sau nhả profile).
- **CHƯA ĐẠT — giữ REVIEW/chưa DONE.** Người dùng đã đóng tab, Navigator truy cập được DevTools và kiểm browser thật. B1: Dialog trap đúng nhưng focus không trả về trigger sau Cancel/Enter hoặc Escape, rơi về BODY; tái hiện cả VI/EN. Cần sửa trong cùng task và thêm regression focus thực. Native browser zoom200% vẫn PARTIAL, không suy CSS zoom2 thành PASS.
- Review/prompt mới nhất: `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-20-style-foundation-result-r3\browser-review.md`; nguồn baseline r3 giữ nguyên, chỉ plan khác do kết luận Navigator. Không còn blocker profile tại thời điểm kiểm này.
- Đã đo thực: contrast composite các mẫu Tag/Message/forbidden đạt4.5; Danger dark default4.83/hover6.47/active8.31; Input focus2px/offset2 light-green và dark-green; dark Primary keyboard ring2px; Card8px/no shadow, Dialog12px, Table header/tabular; density management44px/worker48px, EN mobile360/375/390 không page overflow/table scroll riêng; reduced-motion overlay/skeleton/controls1e-05s. Chi tiết và giới hạn từng phép đo trong browser review, không suy tất cả variant đều đã đo.
- CSS zoom probe đã cleanup về1, Danger inline null, Dialog đóng; không production edit/BE/auth submit/token-cookie-password. Giữ kết quả gates/mutation/source trước đây; resume→check chỉ B1 và phần browser zoom còn thiếu, không mở lại R1/R2/R2.1/R4.

### Kết luận result r3 trước kiểm browser (đã được kết luận trên cập nhật)

- Người duyệt: Navigator FE · Ngày: 2026-10-20 01:23 +07:00 (result r3).
- **Result r3: PHẦN TRẢ SỬA ĐẠT — giữ REVIEW/chưa DONE, chỉ còn browser R3 UNVERIFIED.** R2.1 đã khôi phục đúng `system-ui`, R4 đã sửa ghi nhận đúng log. Không còn yêu cầu sửa code; không mở lại R1/R2, không chạy lặp test/mutation không đổi.
- Navigator tự build lại PASS exit0/829.66kB; đối chiếu6log agent42–47 cùng transcript: PASS,540tests/30files, lint/format, local-FE api:check0drift, licenses. Kế thừa gates/mutation độc lập r2 do test/logic/config/deps/generated giữ nguyên byte.
- Review/prompt r3: `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-20-style-foundation-result-r3\review.md`. Baseline COMPLETE `2026-10-20-style-foundation-result-r3`,1343files/30testfiles; manifest `96825C1138BD95AD5A5F4EE03140C5E027FF1A35A0D2A16468A1E89C632D798F`. `nav-04-audit.txt` exit0: r2/r3 snapshot hợp lệ, live khớp trước kết luận này, CSS chỉ sửa font một dòng, old logs/tests bất biến.
- Blocker duy nhất ngoài quyền agent: Navigator thử `list_pages` vẫn báo “The browser is already running”. Browser mở rộng theo review r2/r3 vẫn UNVERIFIED; cần người dùng điều phối nhả shared profile. Không kill/xóa lock/đổi profile/MCP, không vòng resume/check chỉ để lặp chờ. Chỉ dùng prompt r3 sau khi môi trường sẵn sàng; không tick DoD/AC/DONE trước đủ bằng chứng.

### Lịch sử result r2 (đã được kết luận r3 phía trên thay thế)

- Người duyệt: Navigator FE · Ngày: 2026-10-20 01:06 +07:00 (result r2).
- **Result r2: TRẢ SỬA — giữ REVIEW, chưa tick DoD/AC/DONE.** Đóng R1 bằng test DOM và 3 mutation độc lập assertion RED → restore GREEN19/19; các mục showcase R2 cũ đã xử lý. Còn R2.1: `src/tailwind.css:39` bị đổi `system-ui` thành `sy stem-ui`; R4: Failed Attempts dòng407–410 sai nguyên nhân so logs (02 focusRing assertion,08 CLI unknown watch,09 missing titlecase,10 NG01352 ngModel,12 retry timeout).
- Navigator tự chạy r2: 6 gates PASS, build829.66kB,540tests/30files, lint/format, local-FE api:check0drift, licenses. Không suy unit/source/gates thành browser accessibility PASS.
- Review/prompt r2: `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-20-style-foundation-result-r2\review.md`. Baseline COMPLETE `2026-10-20-style-foundation-result-r2`,1337files/30testfiles; manifest `C4FA4416D315F46C47DCE5E63268FE39F6F790B60F607ACEC5C7F40F5E32A79D`. `nav-07-source-audit.txt` exit0: snapshot r1/r2 bất biến, toàn live trong manifest khớp sau mutation,11thân regression cũ giữ byte; sau audit chỉ thêm kết luận Navigator vào plan.
- R3 vẫn **UNVERIFIED**, browser shared profile đang bị giữ, ngoài quyền agent. Cần người dùng điều phối nhả profile; không kill/xóa lock/đổi profile/MCP. Không tạo vòng chỉ để lặp chờ. Khi môi trường sẵn sàng kiểm phần thiếu và phần UI thay đổi theo review, không submit auth/gọi BE/đọc token-cookie-password.
- Tiếp tục resume→check cùng plan theo review r2, chỉ sửa phần còn thiếu; không mở lại R1/HTTP-error hoặc mở rộng scope.

### Lịch sử result r1 (đã được kết luận r2 phía trên thay thế)

- Người duyệt: Navigator FE · Ngày: 2026-10-20 00:23 +07:00.
- Đã tự chạy lại: 6 gates PASS (build829.79kB, lint, format,539 tests/30 files, local-FE api:check0drift, licenses); primary/retry mutation RED đúng assertion, khôi phục GREEN8/8+18/18 và toàn bộ byte nguồn khớp snapshot bàn giao. 11 regression nguồn giữ nguyên byte.
- Kết luận: **TRẢ SỬA — giữ REVIEW, chưa DONE**, không tick DoD/AC. R1: mutation vô hiệu hóa sort, nối sai click Hủy dialog, bỏ tabular riêng cột sản lượng đều sống sót18/18; cần test hành vi DOM thực. R2: còn hardcode i18n, search thiếu accessible label, hint12px/page title30px lệch đặc tả, palette severity cứng và thiếu swatch/nhãn dữ liệu minh họa. R3: transcript browser chỉ chứng minh một phần, chưa đủ contrast/focus states/trap-return/zoom/reduced-motion; R4: sửa lời khai và Failed Attempts theo logs thật, không xóa lịch sử lỗi.
- Review và prompt trả agent: `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-20-style-foundation-result-r1\review.md`.
- Baseline bàn giao COMPLETE: `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\snapshots\2026-10-20-style-foundation-result-r1`,1322files/30testfiles; manifest `AE13368004E64880C8A7C2CAFCF7C3DF240492E052B017CFB0F31864D08D7097`. Chỉ plan có thêm kết luận này sau audit; snapshot bất biến.
- Blocker ngoài quyền agent: Chrome DevTools Navigator báo “The browser is already running” do shared profile đang bị giữ; browser độc lập **UNVERIFIED**. Không kill/xóa lock/đổi profile hoặc cấu hình MCP để lách; cần điều phối nhả profile bởi người dùng, không giao agent tự vượt quyền. Phần agent chưa chạy được cũng phải ghi UNVERIFIED.
- Tiếp tục bằng `/resume-task 2026-10-19-style-foundation-showcase` theo review trên rồi `/check-constraints 2026-10-19-style-foundation-showcase`; không start lại, không mở rộng scope hoặc tự tick DONE.
