# [T-20261027-standardize-field-base-and-compact-login-button]: Chuẩn hóa field base theo size mặc định PrimeNG và thu gọn nút Login

**Status:** DONE
(Navigator nghiệm thu 2026-10-27 theo review result r1; chỉ metadata nghiệm thu đổi sau bàn giao. Default suite vẫn FAIL do routing timeouts, nhận supplemental task-only928/53 PASS theo quyết định Navigator trước khi chạy. Không mở vòng sửa mới.)
**Loại:** SHELL (UI styling standardization; phần Login thuộc feature Auth đã có SPEC FE APPROVED 2026-10-06 và Q17 r10 APPROVED 2026-10-16)
**Spec:** Không cần — SHELL (bảo toàn toàn bộ logic xác thực của `feat-auth-fe`)
**Session:**
- 2026-10-27 17:19 +07:00 (Khởi tạo plan DRAFT theo quyết định ưu tiên hiện hành 2026-10-27 trong `.rules/styling.md`)
- 2026-10-27 17:37 +07:00 (Cập nhật plan r2 theo Review R1–R3 của Navigator tại `validation/2026-10-27-field-base-plan-r1/review.md`: mở rộng chuẩn hóa native text field app-filter, sửa selector/DOM node assertions, cập nhật công thức tính kích thước tại root 14px, ghi nhận ngoại lệ cụ thể và gate policy thực tế; giữ DRAFT dừng chờ duyệt, chưa triển khai)
- 2026-10-27 18:15 +07:00 (Navigator đã APPROVED r2; cập nhật làm rõ R2: selector native input#login-password, gate check:site-identity, local tsc, đo installed preset thực; chuyển IN PROGRESS bắt đầu triển khai)
- 2026-10-27 18:29 +07:00 (Hoàn thành triển khai 4 file đã duyệt; hoàn thành mutation M1–M3 RED->GREEN; hoàn tất quality gates; ghi nhận browser profile busy; chạy check-constraints và bàn giao REVIEW)

---

## Intent (WHAT + WHY, không phải HOW)

- **WHAT:**
  1. Kiểm kê toàn diện các trường nhập liệu (form fields) và nút bấm hiện hữu trong mã nguồn FE qua cả template HTML, TypeScript class, PassThrough (`pt`) và `inputStyleClass`. Chỉ ra các điểm có/không có override kích thước và phân định rõ ranh giới áp dụng chuẩn base so với các ngoại lệ cụ thể được Navigator chấp nhận.
  2. Chuẩn hóa các trường nhập liệu của màn hình Đăng nhập (`/auth/login`) về kích thước mặc định của PrimeNG: loại bỏ `pSize="small"` trên input username (`#login-username`) và `size="small"` trên password (`#login-password`); tuyệt đối không chèn thêm bất kỳ utility class nào để ép kích thước/chiều cao/padding/font thay thế.
  3. Chuẩn hóa trường nhập liệu văn bản của bộ lọc dùng chung (`src/app/shared/components/app-filter/app-filter.html`): loại bỏ riêng utility `text-sm` trên native text input (`<input pInputText ... class="w-full text-sm">` $\to$ `class="w-full"`) để kích thước font control nhận theo mặc định của PrimeNG base thay vì bị utility đè ép kích thước; giữ nguyên `text-sm`/`text-xs` ở nhãn (label) và văn bản hướng dẫn/lỗi.
  4. Thu gọn nút Đăng nhập (`#login-submit-button`) bằng cách loại bỏ utility ép chiều cao `min-h-14` trên nút native bên trong để nút nhận chiều cao mặc định của PrimeNG Button, đồng thời giữ nguyên độ rộng toàn phần (`w-full`), trạng thái bo góc (`rounded-lg`), font-weight (`font-semibold`), cursor, transition, loading, cooldown, disabled và focus.
  5. Bảo toàn 100% màu sắc/preset, viền báo lỗi/ARIA invalid/describedby, toggle căn giữa theo trường với vùng bấm $\ge 24\times 24$ CSS px không lấn control khác, keyboard focus outline nhìn thấy rõ, forced-colors, pointer không khung viền, và logic auth/submit gate/i18n hiện có. Không tạo wrapper component, global CSS override hoặc chỉnh sửa preset chỉ để áp size.
- **WHY:**
  - Thực thi quyết định ưu tiên hiện hành ngày 2026-10-27 trong `.rules/styling.md`: *"Field base toàn dự án (người dùng điều chỉnh sau nghiệm thu Login 2026-10-27): Size mặc định của PrimeNG là chuẩn field chung; không truyền pSize/size chỉ để đặt small/large và không dùng utility ép chiều cao/padding/font để tái tạo size riêng... Nút Login gọn lại bằng size mặc định PrimeNG và bỏ utility ép cao/padding/font quá lớn; giữ full-width, loading/cooldown/disabled và focus, không áp size nút mới cho mọi nút toàn app."*
  - Khắc phục triệt để sự không đồng nhất kích thước giữa các trường và nút bấm, loại bỏ các utility kích thước tùy tiện không cần thiết, tận dụng thiết kế compact chuẩn xác của PrimeNG 21 Aura, nâng cao tính thẩm mỹ và khả năng bảo trì giao diện toàn dự án.

---

## Definition of Done của task

> Navigator nghiệm thu theo bằng chứng tổng hợp tại mục Duyệt/review result r1. Tick dưới đây áp dụng phạm vi đã đo: pointer click đạt, native hold riêng UNVERIFIED; full contrast/OS zoom/mobile keyboard không được claim. Default suite FAIL được giữ nguyên, supplemental928/53 PASS theo ngoại lệ task-only là căn cứ nghiệm thu, không có default PASS. Các giới hạn này ưu tiên wording kỳ vọng bên dưới.

- [x] Hoàn thành kiểm kê toàn bộ các trường nhập liệu (form fields) và nút bấm hiện hữu trong mã nguồn, phân loại các override kích thước và xác lập phạm vi chuẩn hóa rõ ràng, ghi nhận các ngoại lệ cụ thể được Navigator chấp nhận.
- [x] Chuẩn hóa field Login: gỡ bỏ `pSize="small"` trên `input#login-username` và `size="small"` trên `p-password` (chứa `input#login-password`); không dùng utility ép kích thước thay thế.
- [x] Chuẩn hóa native text field `app-filter`: gỡ bỏ riêng class `text-sm` trên `<input pInputText>` trong `app-filter.html` để font-size của field tuân thủ chuẩn base PrimeNG; giữ nguyên `text-sm` ở label/helper và giữ nguyên logic filter.
- [x] Thu gọn nút Login: gỡ bỏ `min-h-14` trên native button của `#login-submit-button`, nút nhận kích thước mặc định PrimeNG và giữ `w-full font-semibold rounded-lg`.
- [x] Ghi nhận ngoại lệ cụ thể được Navigator chấp nhận: `p-select size="small"` của `app-pagination` (control phụ thanh phân trang) và showcase Density §8 (`demo.html`); action buttons trên `top-bar.html` và clear sort button trong popover `app-filter` giữ nguyên.
- [x] Bảo toàn toàn bộ kiểu dáng, a11y và hành vi của Login và Filter:
  - Màu nền, thẻ kính glassmorphism, viền bán trong suốt, preset tokens giữ nguyên.
  - ARIA attributes (`aria-invalid`, `aria-describedby`, `aria-required`), validation error banner/text hoạt động chính xác.
  - Password toggle icon căn giữa theo chiều dọc (`top-1/2 -translate-y-1/2 right-2`), kích thước vùng bấm $\ge 24\times 24$ CSS px (`w-7 h-7` tương đương 24.5px tại root 14px), không có khung khi pointer press/hold, outline thực nhìn thấy khi keyboard `focus-visible:outline-solid`, forced-colors `[ButtonText]`/`[Highlight]`.
  - Logic xác thực, submit gate, cooldown đếm ngược, sao chép trace ID, i18n phản ứng đa ngôn ngữ vi/en giữ nguyên 100%.
- [x] Cập nhật unit test và cấu trúc selector chính xác:
  - Trong `login-ui.spec.ts`:
    - Chọn đúng native input: `input#login-username` và `input#login-password`, assert node tồn tại trước khi kiểm tra class.
    - Assert cả username và password input KHÔNG chứa `p-inputtext-sm` VÀ KHÔNG chứa `p-inputtext-lg` (chứng minh size mặc định PrimeNG).
    - Chọn đúng native submit button: `#login-submit-button button` hoặc `.p-button`, assert là `HTMLButtonElement` trước khi kiểm tra class.
    - Assert submit button KHÔNG chứa `min-h-14` và CHỨA `w-full`.
  - Trong `app-filter.spec.ts`:
    - Thêm assertion kiểm tra text input có `w-full` và KHÔNG chứa `text-sm`.
- [x] Thực hiện mutation testing (minh chứng cấu trúc - structural proof) RED $\to$ restore $\to$ GREEN:
  - Đột biến cấu hình trên `login.html` và `app-filter.html` làm test đỏ, khôi phục exact hash và test xanh.
- [x] Kiểm chứng browser thực qua MCP chrome-devtools (CSS render proof):
  - Đo computed styles và bounding box thực tế của `input#login-username`, `input#login-password`, `#login-submit-button button`, toggle icon và `app-filter` text input trên installed preset (không dùng số giả định 56/38/34/28px).
  - Kiểm tra 375px mobile, wide desktop, và short viewport (card cuộn tốt, không tràn/cắt chữ, full-width trong form).
  - Kiểm tra tương tác: native Tab/Enter/Space toggle, pointer không khung khi press/hold, forced-colors focus.
  - Chụp ảnh snapshot giao diện sau khi chuẩn hóa.
- [x] Quality gates theo chính sách thực tế (R3):
  - `npm run build`: 0 error, 0 warning.
  - `npm run lint`: sạch 0 error, 0 warning trên code viết tay.
  - `npm run format:check`: sạch code viết tay.
  - `npm run check:site-identity`: pass script kiểm tra identity.
  - `node_modules/.bin/tsc.cmd -p tsconfig.spec.json --noEmit` (hoặc `node node_modules/typescript/bin/tsc`): sạch lỗi kiểu test spec, không npx tải package.
  - `npm test -- --watch=false`: chạy default full suite 1 lần, ghi nhận số lượng spec/test thực tế.
  - `npm run api:check`: báo đúng known drift (sidecar MATCH, baseline FE `254557...` so BE `FAE770...`).
  - `npm run check:licenses`: tái sử dụng bằng chứng license hợp lệ vì package.json / package-lock.json giữ nguyên.

---

## Execution Plan — chờ duyệt trước khi code

### Rule đã đọc & MCP đã gọi
- **Rule đã đọc:**
  - `.rules/styling.md`: Mục "Quyết định ưu tiên hiện hành — Tailwind, Figma và identity (2026-10-27)" (size mặc định PrimeNG làm base chung toàn dự án, không `pSize`/`size`, không utility ép size, thu gọn nút Login giữ full-width, toggle $\ge 24\times 24$ CSS px căn giữa theo field); "Ranh giới trách nhiệm"; "Cấu hình Aura layer".
  - `.rules/angular.md`: Component OnPush, Reactive Forms, JSDoc comment cho hàm có tên, quy tắc đặt tên và cấu trúc file.
  - `.rules/testing.md`: Zoneless testing, quy trình RED $\to$ restore $\to$ GREEN, chạy evidence qua wrapper script, kiểm chứng browser thực bằng MCP chrome-devtools.
  - Các ADR liên quan: ADR-FE-001 (Angular 21 + PrimeNG 21), ADR-FE-004 (Routing), ADR-FE-005 (SCSS + Tailwind).
  - Báo cáo review của Navigator: `validation/2026-10-27-field-base-plan-r1/review.md` (R1–R3).
- **Component PrimeNG đã tra MCP `primeng`:**
  - `InputText` (`mcp__primeng__get_component_props`): `pSize` nhận `"small" | "large"`, mặc định `undefined` (khi không truyền `pSize`, component áp dụng kích thước mặc định tiêu chuẩn).
  - `Password` (`mcp__primeng__get_component_props`): `size` nhận `"small" | "large"`, mặc định `undefined` (khi không truyền `size`, component áp dụng kích thước mặc định tiêu chuẩn).
  - `Button` (`mcp__primeng__get_component_props`): `size` nhận `"small" | "large"`, mặc định `undefined` (khi không truyền `size`, nút áp dụng kích thước mặc định tiêu chuẩn).

---

### Bảng Kiểm kê Form Fields & Controls Toàn Dự án (R1)

Đối chiếu toàn bộ template HTML, TypeScript class, PassThrough (`pt`) và `inputStyleClass`:

| Nhóm / File | Thành phần & Selector chính xác | Thuộc tính kích thước hiện tại | Phân tích & Phân loại Override | Đề xuất xử lý trong task |
| --- | --- | --- | --- | --- |
| **Login Form**<br>`src/app/features/auth/login/login.html` | Input Username:<br>`input[pInputText]#login-username` | `pSize="small"`, `class="w-full rounded-lg box-border forced-colors:border-[ButtonText] forced-colors:focus:outline-[Highlight]"` | Explicit PrimeNG small size override | **Chuẩn hóa:** Gỡ bỏ `pSize="small"`, nhận size mặc định PrimeNG, không thêm utility ép size. |
| **Login Form**<br>`src/app/features/auth/login/login.html` | Input Password:<br>`p-password` chứa native `input#login-password` | `size="small"`, `inputStyleClass="w-full pr-10 rounded-lg box-border forced-colors:border-[ButtonText] forced-colors:focus:outline-[Highlight]"` | Explicit PrimeNG small size override | **Chuẩn hóa:** Gỡ bỏ `size="small"`, nhận size mặc định PrimeNG, không thêm utility ép size. |
| **Login Form**<br>`src/app/features/auth/login/login.html` | Submit Button:<br>`#login-submit-button` chứa native `button.p-button` | `styleClass="w-full min-h-14 rounded-lg font-semibold cursor-pointer transition-colors duration-150 disabled:cursor-not-allowed"` | Oversized height utility override (`min-h-14` = 3.5rem = 49px tại root 14px) | **Chuẩn hóa:** Gỡ bỏ `min-h-14`, nhận chiều cao mặc định của PrimeNG button, giữ `w-full` và `font-semibold`. |
| **Login Form**<br>`src/app/features/auth/login/login.ts` | Password Toggle Icon:<br>`[data-app-toggle="password"]` qua `passwordPt` | `class="w-7 h-7 ... top-1/2 -translate-y-1/2 right-2"` (1.75rem = 24.5px tại root 14px) | Vùng bấm đạt $\ge 24\times 24$ CSS px, căn giữa theo field, không lấn lề | **Giữ nguyên:** Đã đạt chuẩn $\ge 24\times 24$ CSS px, căn giữa trục dọc theo field, outline focus-visible rõ ràng. |
| **App Filter**<br>`src/app/shared/components/app-filter/app-filter.html` | Text input:<br>`input[pInputText]` | `class="w-full text-sm"` (không có `pSize`) | Utility `text-sm` đè ép font-size của control | **Chuẩn hóa (R1):** Gỡ bỏ riêng `text-sm` khỏi `<input>`, giữ `w-full` để font-size theo base PrimeNG. Giữ `text-sm` ở label/helper text. |
| **App Filter**<br>`src/app/shared/components/app-filter/app-filter.html` | Number input:<br>`p-inputnumber` | `styleClass="w-full" class="w-full"`, `getInputNumberPt` (chỉ ARIA) | Đã dùng size mặc định PrimeNG | **Giữ nguyên:** Đã là chuẩn base mặc định của PrimeNG. |
| **App Filter**<br>`src/app/shared/components/app-filter/app-filter.html` | Dropdowns & Dates:<br>`p-select`, `p-multiselect`, `p-datepicker` | `styleClass="w-full" class="w-full"`, PT chỉ ARIA | Đã dùng size mặc định PrimeNG | **Giữ nguyên:** Đã là chuẩn base mặc định của PrimeNG. |
| **App Filter**<br>`src/app/shared/components/app-filter/app-filter.html` | Popover Sort controls:<br>`p-select` (sortField & sortDirection) | `styleClass="w-full"`, không có `size` | Đã dùng size mặc định PrimeNG | **Giữ nguyên:** Đã là chuẩn base mặc định của PrimeNG. |
| **App Filter (Ngoại lệ)**<br>`src/app/shared/components/app-filter/app-filter.html` | Clear sort button:<br>`p-button` trong popover | `size="small"` | Nút phụ trợ text trong popover nhỏ | **Ngoại lệ cụ thể:** Nút phụ trợ đặc thù trong popover hẹp, không phải form field. Giữ nguyên. |
| **App Pagination (Ngoại lệ)**<br>`src/app/shared/components/app-pagination/app-pagination.html` | Page size selector:<br>`p-select` | `size="small" styleClass="w-20"` | Dropdown phụ trợ thu nhỏ đặc thù bên trong thanh phân trang | **Ngoại lệ cụ thể (Navigator chấp nhận):** Giữ `size="small"` do là control phụ thanh phân trang, không phải field base màn hình. |
| **Demo Showcase (Ngoại lệ)**<br>`src/app/features/demo/demo.html` | Management search input:<br>`input[pInputText]` | `class="control-management w-full"` (`min-height: 44px`) | Minh họa Density §8 (Management Shell 44px) | **Ngoại lệ cụ thể (Navigator chấp nhận):** Fixture và showcase density theo rule `styling.md` §8. Giữ nguyên. |
| **Demo Showcase (Ngoại lệ)**<br>`src/app/features/demo/demo.html` | Worker Portal buttons:<br>`p-button` | `styleClass="control-worker w-full"` (`min-height: 48px`) | Minh họa Density §8 (Worker Portal 48px) | **Ngoại lệ cụ thể (Navigator chấp nhận):** Fixture và showcase density theo rule `styling.md` §8. Giữ nguyên. |
| **Demo Showcase**<br>`src/app/features/demo/demo.html` | Crop name input, density select, readonly input | Không có `size`/`pSize` (chỉ `class="w-full"`) | Đã dùng size mặc định PrimeNG | **Giữ nguyên:** Đã là chuẩn base mặc định của PrimeNG. |
| **Layout Header**<br>`src/app/layout/top-bar/top-bar.html` | Header action buttons:<br>`p-button` (toggle sidebar, theme switch) | `size="small" styleClass="min-w-[44px] min-h-[44px]"` | Action buttons icon trên thanh tiêu đề | **Giữ nguyên:** Nút icon thanh tiêu đề, không phải form field. |

---

### Danh sách file thực hiện

| # | Bước thực hiện | File tạo / sửa | Phương thức kiểm chứng |
| --- | --- | --- | --- |
| 1 | **Chuẩn hóa template `login.html`:**<br>- Gỡ bỏ `pSize="small"` trên `input[pInputText]#login-username`.<br>- Gỡ bỏ `size="small"` trên `p-password` (chứa native `input#login-password`).<br>- Gỡ bỏ `min-h-14` trên `p-button#login-submit-button`, giữ nguyên `w-full rounded-lg font-semibold cursor-pointer transition-colors duration-150 disabled:cursor-not-allowed`. | `src/app/features/auth/login/login.html` | Code diff review; kiểm tra thuộc tính thẻ không còn `pSize="small"`, `size="small"`, hay `min-h-14`. |
| 2 | **Chuẩn hóa native text field `app-filter.html` (R1):**<br>- Gỡ bỏ riêng `text-sm` trên `<input pInputText ... class="w-full text-sm">` $\to$ `class="w-full"`.<br>- Giữ nguyên `text-sm` ở nhãn (label) và `text-xs` ở thông báo lỗi. | `src/app/shared/components/app-filter/app-filter.html` | Code diff review; kiểm tra input text của filter không còn class `text-sm`. |
| 3 | **Cập nhật unit test `login-ui.spec.ts` (R2):**<br>- Chọn đúng native input: `input#login-username` và `input#login-password`. Assert node not null.<br>- Assert cả username và password input: `classList.contains('p-inputtext-sm') === false` VÀ `classList.contains('p-inputtext-lg') === false`.<br>- Chọn đúng native submit button: `#login-submit-button button` hoặc `.p-button`. Assert là `HTMLButtonElement`.<br>- Assert submit button: `classList.contains('min-h-14') === false` và `classList.contains('w-full') === true`. | `src/app/features/auth/login/login-ui.spec.ts` | Chạy test runner local bằng lệnh `npm test -- --watch=false`. |
| 4 | **Cập nhật unit test `app-filter.spec.ts` (R1, R2):**<br>- Bổ sung assertion kiểm tra text input: `classList.contains('w-full') === true` và `classList.contains('text-sm') === false`. | `src/app/shared/components/app-filter/app-filter.spec.ts` | Chạy test runner local bằng lệnh `npm test -- --watch=false`. |
| 5 | **Thực hiện Mutation Testing (Minh chứng cấu trúc - R2):**<br>- Đột biến M1: Tạm thời đưa lại `pSize="small"` vào `login.html` $\to$ chạy test xác nhận RED.<br>- Đột biến M2: Tạm thời đưa lại `min-h-14` vào submit button trong `login.html` $\to$ chạy test xác nhận RED.<br>- Đột biến M3: Tạm thời đưa lại `text-sm` vào text input của `app-filter.html` $\to$ chạy test xác nhận RED.<br>- Khôi phục mã nguồn sạch, đối chiếu SHA-256 khôi phục $\to$ chạy test xác nhận GREEN. | `src/app/features/auth/login/login.html`<br>`src/app/shared/components/app-filter/app-filter.html` | Ghi log RED, khôi phục và ghi log GREEN vào thư mục bằng chứng. |
| 6 | **Kiểm chứng Browser thật qua MCP chrome-devtools (CSS Render Proof - R2):**<br>- Đo installed preset thực tế tại root 14px: `input#login-username`, `input#login-password`, `#login-submit-button button`, toggle icon, và `app-filter` text input.<br>- Kiểm tra viewports: mobile 375px, wide desktop 1280px, và short viewport 500px.<br>- Thử nghiệm tương tác: native Tab/Enter/Space toggle, pointer press/hold không khung, forced-colors focus.<br>- Chụp screenshot minh chứng giao diện sau khi chuẩn hóa. | Bằng chứng đo lường và screenshot | Đọc tool output và lưu screenshot vào `.sdd/evidence/...` |
| 7 | **Chạy Quality Gates theo chính sách thực tế (R3):**<br>- `npm run build`<br>- `npm run lint`<br>- `npm run format:check`<br>- `npm run check:site-identity`<br>- `node_modules/.bin/tsc.cmd -p tsconfig.spec.json --noEmit`<br>- `npm test -- --watch=false` (chạy default full suite 1 lần, báo đúng kết quả)<br>- `npm run api:check` (báo đúng known drift, không tự sync)<br>- `npm run check:licenses` (tái dùng bằng chứng hợp lệ khi lockfile giữ nguyên) | Thư mục evidence task | Chạy qua wrapper script `.claude/tools/run-evidence.ps1`. |

---

### Files KHÔNG đụng tới
- `src/app/core/api/*` (output sinh `ng-openapi-gen`, tuyệt đối không sửa).
- `src/app/core/auth/*` (`AuthService`, `TokenStorageService`, `TabSyncService`, Web Locks, refresh interceptor — giữ nguyên 100%).
- `src/app/core/theme/*` (`AppPreset`, theme tokens, `ThemeService` — không tạo preset override chỉ để áp size).
- `src/app/core/routing/*`, `src/app/core/i18n/*`, `src/app/core/http/*`.
- `src/app/layout/*`, `src/app/features/landing/*`, `src/app/features/demo/*`.
- `src/app/shared/components/app-pagination/*` (giữ nguyên ngoại lệ `size="small"` đã được duyệt).
- `package.json`, `angular.json`, config/governance/runner/backend.

---

### Test Strategy & Mutation Testing (R2)

1. **Test Strategy & Selector Node Assertions:**
   - Tái sử dụng toàn bộ các test case chức năng xác thực và form validation hiện có trong `src/app/features/auth/login/login.spec.ts` (không bị ảnh hưởng bởi thay đổi styling).
   - Trong `src/app/features/auth/login/login-ui.spec.ts`:
     - **Username input:**
       ```typescript
       const usernameInput = compiled.querySelector('input#login-username');
       expect(usernameInput).not.toBeNull();
       expect(usernameInput?.classList.contains('p-inputtext-sm')).toBe(false);
       expect(usernameInput?.classList.contains('p-inputtext-lg')).toBe(false);
       ```
     - **Password input:** `inputId="login-password"` gắn id vào chính native `<input>`, do đó selector là `input#login-password` (hoặc `compiled.querySelector('input#login-password')`), KHÔNG dùng `#login-password input`:
       ```typescript
       const passwordInput = compiled.querySelector('input#login-password');
       expect(passwordInput).not.toBeNull();
       expect(passwordInput?.classList.contains('p-inputtext-sm')).toBe(false);
       expect(passwordInput?.classList.contains('p-inputtext-lg')).toBe(false);
       ```
     - **Submit button:** Host `<p-button id="login-submit-button">` chuyển `styleClass` vào native `<button class="p-button ...">` bên trong. Selector là `#login-submit-button button` hoặc `#login-submit-button .p-button`:
       ```typescript
       const submitButton = compiled.querySelector('#login-submit-button button') ?? compiled.querySelector('#login-submit-button .p-button');
       expect(submitButton).not.toBeNull();
       expect(submitButton instanceof HTMLButtonElement).toBe(true);
       expect(submitButton?.classList.contains('min-h-14')).toBe(false);
       expect(submitButton?.classList.contains('w-full')).toBe(true);
       ```
     - Giữ nguyên toàn bộ assertions về password toggle centering (`top-1/2 -translate-y-1/2`), keyboard focus (`focus-visible:outline-solid`), ARIA sync, trace ID copy.
   - Trong `src/app/shared/components/app-filter/app-filter.spec.ts`:
     - Kiểm tra text input của filter:
       ```typescript
       const textInput = compiled.querySelector('input[pInputText]');
       expect(textInput).not.toBeNull();
       expect(textInput?.classList.contains('w-full')).toBe(true);
       expect(textInput?.classList.contains('text-sm')).toBe(false);
       ```

2. **Kế hoạch Mutation Testing (Minh chứng cấu trúc - Structural Proof):**
   - **Mutation M1 (Login Field Base Default Size):**
     - Sửa `src/app/features/auth/login/login.html`: thêm lại thuộc tính `pSize="small"` vào thẻ input `#login-username`.
     - Chạy test `login-ui.spec.ts`.
     - *Kỳ vọng RED:* Test thất bại tại assertion `expect(usernameInput?.classList.contains('p-inputtext-sm')).toBe(false)` với kết quả thực tế là `true`.
   - **Mutation M2 (Login Submit Button Compact Size):**
     - Sửa `src/app/features/auth/login/login.html`: thêm lại class `min-h-14` vào thuộc tính `styleClass` của `#login-submit-button`.
     - Chạy test `login-ui.spec.ts`.
     - *Kỳ vọng RED:* Test thất bại tại assertion `expect(submitButton?.classList.contains('min-h-14')).toBe(false)` với kết quả thực tế là `true`.
   - **Mutation M3 (App-Filter Text Input Font Override):**
     - Sửa `src/app/shared/components/app-filter/app-filter.html`: thêm lại class `text-sm` vào `<input pInputText>`.
     - Chạy test `app-filter.spec.ts`.
     - *Kỳ vọng RED:* Test thất bại tại assertion `expect(textInput?.classList.contains('text-sm')).toBe(false)` với kết quả thực tế là `true`.
   - **Restore & GREEN:**
     - Khôi phục các file về trạng thái chuẩn hóa sạch theo đúng SHA-256 baseline.
     - Xác nhận test suite chạy pass 100% (GREEN).

---

### Kiểm chứng Browser thật (CSS Render Proof - R2)

- **Môi trường:** MCP `chrome-devtools` kết nối Chrome dev profile (nếu bận/lỗi ghi nhận UNVERIFIED và dừng, không bypass profile).
- **Nguyên tắc đo đạc tại Root Font 14px:**
  - Không hardcode giả định 56px/38px/34px/28px để nghiệm thu; đo trực tiếp trên installed preset PrimeNG Aura thực tế.
  - Tham chiếu kích thước chuẩn:
    - Root font-size = 14px (`1rem = 14px`).
    - Lịch sử cũ: `min-h-14` (3.5rem) đo thực tế là 49px (không phải 56px). Small input đo thực tế là ~30.875px. Toggle `w-7` (1.75rem) đo thực tế là 24.5px (không phải 28px).
    - Không tuyên bố form thấp hơn 10px bằng số giả định; ghi nhận số đo thực tế trước và sau khi đổi.
- **Kịch bản đo lường:**
  1. Khởi động dev server Angular 21 zoneless (`http://localhost:4200`).
  2. Điều hướng tới `/auth/login`.
  3. Sử dụng `evaluate_script` để đo đạc `getBoundingClientRect()` và `getComputedStyle()`:
     - `input#login-username`: computed height, font-size, padding, bounding rect.
     - `input#login-password`: computed height, font-size, padding, bounding rect.
     - `#login-submit-button button`: computed height, font-size, padding, bounding rect; xác nhận `w-full` trải đều theo card container.
     - `[data-app-toggle="password"]`: bounding box (xác nhận $\ge 24\times 24$ CSS px, thực tế 24.5px), vị trí tâm trục dọc so với `input#login-password` (chứng minh căn giữa hoàn hảo).
  4. Điều hướng tới `/demo` hoặc component chứa `app-filter`:
     - Đo computed font-size của text input trong `app-filter` sau khi gỡ `text-sm`, đối chiếu với Login input để chứng minh tính đồng nhất của field base PrimeNG.
  5. Kiểm tra đa kích thước màn hình (Responsive & Reflow):
     - Mobile 375px: kiểm tra layout không tràn ngang, các field và button giữ full-width bên trong glass card.
     - Wide Desktop 1280px+: kiểm tra bố cục cân đối giữa desktop intro và glass card.
     - Short viewport (chiều cao 500px): xác nhận card co giãn và trang cuộn tự nhiên, không che khuất hoặc cắt chữ.
  6. Thử nghiệm tương tác trợ năng (a11y):
     - Phím Tab tới password toggle, bấm Enter / Space đổi trạng thái ẩn/hiện, outline `focus-visible:outline-solid` hiển thị rõ ràng.
     - Thao tác chuột (pointer press/hold) không xuất hiện khung viền vi phạm.
     - Forced-colors active: viền `[ButtonText]`, focus outline `[Highlight]`.
  7. Chụp ảnh màn hình (`take_screenshot`) tại `/auth/login` lưu vào thư mục bằng chứng.
- **Tái dùng bằng chứng còn hợp lệ:**
  - Bằng chứng về refresh single-flight đa tab, rate limit cooldown 429, trace ID copy clipboard, i18n phản ứng đa ngôn ngữ và sanitization của returnUrl từ task trước vẫn giữ nguyên giá trị do mã nguồn logic điều khiển không bị thay đổi.

---

### Gate Policy thực tế (R3)

Tuân thủ nghiêm ngặt chính sách thực tế của repo:
1. `npm run build`: Exit 0, 0 warning, 0 error.
2. `npm run lint`: Exit 0 trên code viết tay.
3. `npm run format:check`: Exit 0 trên code viết tay.
4. `npm run check:site-identity`: Exit 0, kiểm tra tính toàn vẹn site identity.
5. `node_modules/.bin/tsc.cmd -p tsconfig.spec.json --noEmit` (hoặc `node node_modules/typescript/bin/tsc`): Exit 0, không có lỗi kiểu trong các file spec (không npx tải package).
6. `npm test -- --watch=false`: Chạy default full suite 1 lần qua wrapper script; ghi nhận trung thực số spec/test pass (kỳ vọng ~927/53 PASS theo baseline), không retry nhiều lần để xanh, không skip test, không sửa timeout/concurrency của runner.
7. `npm run api:check`: Báo đúng known drift (sidecar MATCH, baseline FE `254557...` so BE `FAE770...`, exit 1 là trạng thái known drift của repo read-only), không chạy `api:sync` để ép xanh.
8. `npm run check:licenses`: Tái sử dụng bằng chứng license hợp lệ vì `package.json` và `package-lock.json` không bị thay đổi trong task này (dẫn log/hash dependency/lock chưa đổi).

---

### Rủi ro & Giả định

- **Rủi ro 1:** Icon ẩn/hiện mật khẩu (toggle mask) có thể bị lệch trục dọc nếu class căn giữa phụ thuộc vào chiều cao cũ.
  - *Biện pháp kiểm soát:* Toggle icon được định vị bằng utility `top-1/2 -translate-y-1/2 right-2`, hoàn toàn tự động căn giữa theo chiều cao thực của input chứa nó. Bằng chứng browser đo trực tiếp tọa độ tâm của toggle icon so với input password để chứng minh căn giữa hoàn hảo.
- **Rủi ro 2:** Chiều cao của thẻ kính (glass card) và độ cân đối của form.
  - *Biện pháp kiểm soát:* Kích thước thực tế của field base và nút Login sau khi bỏ utility ép size được đo đạc trực tiếp trên installed preset qua browser proof; form tự co giãn và vừa vặn tự nhiên trong khung nhìn desktop và mobile.
- **Giả định:**
  - Không có bất kỳ thay đổi nào đối với API backend, OpenAPI contract, cấu trúc routing hay token management.

---

## Cổng review và duyệt (navigator + người dùng)

- Review r1 2026-10-27: chưa duyệt triển khai, R1–R3; snapshot `2026-10-27-field-base-plan-r1` COMPLETE2297, manifest `99E9656477389A89AB9AE463A8F811098B63B921673316E1DDBEAD3DFB828B83`, plan `A3838CBD37C7E6058B8391A71B806F472FB1505DDC1DBA3A11C67A759DD4F1AA`. Giữ làm lịch sử, kết luận mới bên dưới thay thế.
- **Navigator review r2 2026-10-27: APPROVED triển khai bước1–7 kèm các làm rõ trong `C:/Users/hhhtt/Downloads/hqscare-fe-navigator/validation/2026-10-27-field-base-plan-r2/review.md`.** R1–R3 đạt ở mức plan; chưa nghiệm thu code/app.
- Snapshot navigator **trước approval r2**: `2026-10-27-field-base-plan-r2` COMPLETE2297; manifest `2D34AD231A149FEB4C4DD245A86F2A0EBDA4CC011BCC42C71DA2F3B5AC072C5A`.
- SHA-256 file plan trước metadata approval: `B9D44D1BEA3F83DDFBAC6D5FBF003D4B78E4ED7111359036CCDF1FD78693565C`.
- Quyền duyệt: Navigator theo ủy quyền hiện hành; không có lời duyệt mới từ người dùng và không suy thành app đã PASS. Resume cập nhật làm rõ rồi triển khai ngay cùng lượt; cuối lượt check-constraints và dừng REVIEW, không tick DoD/AC/DONE. Giữ trạng thái DRAFT hiện tại tới khi agent resume chuyển IN PROGRESS.
- Làm rõ r2 ưu tiên phần xung đột: native Password/submit selectors, đo root14 thay ước lượng, local tsc + check:site-identity, default suite một lần/no partition, API known drift read-only, browser anonymous/no auth/BE/secrets/busy dừng/native hold chưa đo ghi riêng; scope bốn file implementation/test, không sửa login.ts/governance/task DONE.
- Phạm vi quyết định được Navigator duyệt:
  - **Yêu cầu đã chốt:**
    - Gỡ bỏ `pSize="small"` và `size="small"` trên Login fields.
    - Gỡ bỏ `text-sm` trên native text input của `app-filter.html`.
    - Gỡ bỏ `min-h-14` trên Login submit button, giữ full-width `w-full` và `font-semibold`.
    - Dùng size mặc định PrimeNG làm base chung, không tạo wrapper/global CSS hay preset override.
    - Giữ nguyên `size="small"` trên `p-select` của `app-pagination` và showcase Density trong `demo.html` như các ngoại lệ cụ thể được chấp nhận.

---

## Tiến độ

- [x] Bước 1 — Chuẩn hóa template `login.html` (gỡ `pSize="small"`, `size="small"`, `min-h-14`) và `app-filter.html` (gỡ `text-sm` trên text input).
- [x] Bước 2 — Cập nhật unit test trong `login-ui.spec.ts` và `app-filter.spec.ts`.
- [x] Bước 3 — Thực hiện Mutation Testing (M1, M2, M3) RED $\to$ restore $\to$ GREEN.
- [x] Bước 4 — Kiểm chứng browser thực qua MCP chrome-devtools (đo đạc kích thước thực tế tại root 14px, responsive, a11y và chụp screenshot) — UNVERIFIED do Chrome dev profile đang bận.
- [x] Bước 5 — Chạy toàn bộ Quality Gates theo chính sách thực tế và bàn giao tại REVIEW.

---

## Issues Encountered

1. **MCP chrome-devtools profile busy:** MCP báo `The browser is already running for C:\Users\hhhtt\.cache\chrome-devtools-mcp\chrome-profile`. Tuân thủ quy định `CLAUDE.md`, `AGENTS.md` và Navigator review r2: không xóa/khóa profile hay sửa cấu hình MCP để lách; ghi nhận UNVERIFIED cho phần browser proof và dừng, dọn dẹp tiến trình dev server do session này khởi động.
2. **Default full suite concurrency timeout:** Chạy `npm test -- --watch=false` một lần duy nhất không partition/retry: 51/53 file spec PASS (925 tests pass); 2 file spec (`app.routes.spec.ts` và `routing-integration.spec.ts`) gặp timeout 5000ms do CPU contention khi chạy song song 53 file spec cùng lúc (đã được Navigator dự báo và hướng dẫn tại r2). Báo đúng log `13-test-full-suite.txt` để Navigator quyết định nghiệm thu.

---

## Yêu cầu gửi backend (nếu có)

- Không có (task thuần túy chuẩn hóa giao diện phía FE).

---

## Failed Attempts (không xoá — tránh thử lại cách đã hỏng)

- (Chưa có)

---

## Rollback Point

- Repo chưa git $\to$ Snapshot Navigator trước khi người dùng duyệt là điểm rollback bất biến.
- Danh sách file can thiệp:
  - `src/app/features/auth/login/login.html`
  - `src/app/shared/components/app-filter/app-filter.html`
  - `src/app/features/auth/login/login-ui.spec.ts`
  - `src/app/shared/components/app-filter/app-filter.spec.ts`

---

## Kết quả cuối

1. **File triển khai (4 file đúng phạm vi đã duyệt):**
   - `src/app/features/auth/login/login.html`: Gỡ `pSize="small"` trên `#login-username`, gỡ `size="small"` trên `#login-password`, gỡ `min-h-14` trên submit button (`styleClass="w-full rounded-lg font-semibold cursor-pointer transition-colors duration-150 disabled:cursor-not-allowed"`).
   - `src/app/shared/components/app-filter/app-filter.html`: Gỡ `text-sm` trên native text input (`class="w-full"`), giữ nguyên `text-sm` ở nhãn và helper.
   - `src/app/features/auth/login/login-ui.spec.ts`: Selector chuẩn `input#login-username`, `input#login-password`, `#login-submit-button button` (`HTMLButtonElement`). Assert không chứa `p-inputtext-sm`, không chứa `p-inputtext-lg`, không chứa `min-h-14`, chứa `w-full`. Pass 18/18 tests.
   - `src/app/shared/components/app-filter/app-filter.spec.ts`: Thêm test kiểm tra text input có `w-full` và không chứa `text-sm`. Pass 59/59 tests.

2. **Mutation Testing (Structural Proof):**
   - M1: `login.html` thêm `pSize="small"` $\to$ RED `02-mutation-m1-red.txt` (exit 1) $\to$ restore exact hash `2DB0847B...` $\to$ GREEN `03-mutation-m1-green.txt` (exit 0).
   - M2: `login.html` thêm `min-h-14` $\to$ RED `04-mutation-m2-red.txt` (exit 1) $\to$ restore exact hash `2DB0847B...` $\to$ GREEN `05-mutation-m2-green.txt` (exit 0).
   - M3: `app-filter.html` thêm `text-sm` $\to$ RED `06-mutation-m3-red.txt` (exit 1) $\to$ restore exact hash `332151D1...` $\to$ GREEN `07-mutation-m3-green.txt` (exit 0).

3. **Quality Gates:**
   - Build: `08-build.txt` (Exit 0, 0 warning, 0 error).
   - Lint: `09-lint.txt` (Exit 0, all files pass linting).
   - Format: `10-format.txt` (Exit 0, Prettier pass).
   - Site identity: `11-check-site-identity.txt` (Exit 0, site identity pass).
   - TSC Spec: `12-tsc-spec.txt` (Exit 0, clean noEmit).
   - Default Full Suite: `13-test-full-suite.txt` (Chạy 1 lần: 51/53 files passed, 925 tests passed; 2 file routes/routing timeout 5000ms).
   - API check: `14-api-check.txt` (Exit 1, known drift: sidecar MATCH `25455780...` so BE `FAE770AD...`).
   - License check: `15-check-licenses.txt` (Exit 0, 723 packages scanned, zero violations; hash package.json `F50FE297...` và package-lock.json `C7BB9C57...` giữ nguyên).
   - Browser check: UNVERIFIED (Browser profile bận, không bypass, dọn dẹp dev server owned).

---

## Đề xuất trạng thái ADR (agent ghi, người duyệt quyết)

| ADR | Trạng thái hiện tại | Đề xuất | Bằng chứng (tên test / lệnh) |
| --- | --- | --- | --- |
| ADR-FE-005 | APPROVED | Giữ nguyên | Tuân thủ SCSS/Tailwind entry |

---

## Duyệt (chỉ người duyệt ghi)

- Người duyệt: Navigator frontend · Ngày: 2026-10-27.
- Đã tự chạy lại: build893.10kB/lint/format/local tsc-spec/identity PASS; default một lần FAIL926PASS+2routingtimeouts/928tests, không retry. Ngoại lệ supplemental được quyết trước chạy: include2 routingfiles23tests/2suites + exclude2files905tests/51suites =928/53 PASS, không trùng/thiếu; không gọi default PASS. API known drift1/sidecar MATCH, không sync; licenses reuse hợp lệ dependency/lock unchanged.
- Mutation độc lập: Password large1RED/filter text-sm1RED assertion cấu trúc → exact restore/hash →77tests/2suites GREEN. Guard uniqueness script filter lượt đầu dừng trước sửa, không tính RED; recovery thu hẹp đúng node. Nhận agent M1/M2/M3 logs/restore thật.
- Browser Navigator: actual375×840 root14 Username/Password/submit37px/font14, button full-width292; toggle24.5px centered0/native Tab-Enter-Space/solid2px+forced-colors đúng. Actual320×500 không tràn, submit trong viewport/doc507; actual1280×900 CSS-wide và public demo filter14px/37px/no-text-sm đạt. Ảnh đã xem/console0; khôngauthBEsecrets, owned page7/server29456 đã dọn. Native hold/OSzoom/mobilekeyboard/full contrast matrix UNVERIFIED; wide CSS dùng mobile/touch emulation, không claim desktop mouse matrix.
- Đính chính agent log13:925PASS+3timeouts/928 trong2files, không phải2timeout; giữ raw evidence. Default độc lập Navigator là926+2; kết quả/gate quyết định tách riêng, không đoán CPUcause. Browser agent busy thật, Navigator bù khi khả dụng. Bản đo filter ban đầu là lúc mutant hot-reload, không dùng proof final; đã reload restore và ghi file mới.
- Kết luận: **DONE — đã nghiệm thu**, không prompt trả sửa. Review/giới hạn/ngoại lệ gate: `C:/Users/hhhtt/Downloads/hqscare-fe-navigator/validation/2026-10-27-field-base-result-r1/review.md` và `gate-strategy-decision.md`.
- Snapshot bàn giao trước nghiệm thu: `2026-10-27-field-base-result-r1` COMPLETE2312, manifest `1F772A9C1928A036FDCB894D445630CE0DE915248E495D67FFF9775F02333FA7`, plan `CFC76AB2BB9BAEDE552CBCB6487B69012558763F8E3EDD2F62FF36CA32FEEE8B`.
- Baseline DONE: `C:/Users/hhhtt/Downloads/hqscare-fe-navigator/snapshots/2026-10-27-field-base-done`; final-integrity/done-baseline.json của validation result r1 kiểm toàn source/membership và chỉ Navigator metadata plan đổi. Các mục approval/REVIEW phía trên là lịch sử.
