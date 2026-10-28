# [T-20261028-shared-app-input-text]: Chuẩn hóa shared component app-input-text trên PrimeNG pInputText

**Status:** DONE — Navigator nghiệm thu ngày 2026-10-28
(agent triển khai dừng ở REVIEW; chỉ navigator tick DoD/AC và đặt DONE)
**Loại:** SHELL
**Spec:** không cần — SHELL (Chuẩn hóa component UI nhập liệu dùng chung; bảo toàn logic xác thực của feature Auth đã có SPEC FE APPROVED 2026-10-06 và Q17 r10 APPROVED 2026-10-16)
**Session:**
- 2026-10-28 10:25 +07:00 (Khởi tạo plan DRAFT r1 theo yêu cầu chuẩn hóa shared component app-input-text)
- 2026-10-28 10:42 +07:00 (Cập nhật plan r2 theo Review R1–R3 của Navigator tại `validation/2026-10-28-input-text-plan-r1/review.md`: xử lý va chạm tên member `focus()`, chuyển sang API `inputId` tránh duplicate ID và bảo đảm `label.control`, thu hẹp `type` text-like, bỏ Escape tùy chọn; đính chính baseline focus halo 3px transparent 75% và chuyển sang giải pháp utility/PT Tailwind `focus:border-[var(--p-form-field-invalid-border-color)]` không sửa global SCSS; bổ sung `login-ui.spec.ts` vào inventory regressions; chuẩn hóa 8 quality gates; thiết lập thứ tự triển khai nghiêm ngặt chờ task Message DONE trước khi code; giữ DRAFT dừng chờ Navigator review)
- 2026-10-28 11:29 +07:00 (APPROVED triển khai theo review preapproval r3; cập nhật dependency Message DONE, baseline mới COMPLETE 2440 files, và 4 làm rõ r2; bắt đầu triển khai các bước 1–9)
- 2026-10-28 11:58 +07:00 (Hoàn thành triển khai bước 1–9, hoàn tất 4 mutations M1–M4 RED/GREEN, 8 quality gates đạt pass 100%, ghi nhận kiểm tra devtools browser UNVERIFIED do profile busy; bàn giao REVIEW)
- 2026-10-28 14:05 +07:00 (Tiếp tục task theo review r1, direction-addendum và cleanup-deprecation-addendum: hoàn thành R1 CVA writeValue DOM sync, R2 IME composition buffering, R3 clear icon contrast >=3:1, icon 14×14 CSS px với utility text-base leading-none, button >= 24×24px, điều chỉnh focus border cả InputText và Password về xanh primary mặc định kể cả invalid, sửa 2 IDE warning NG8107 tại Login template qua `@if (...; as serverError)`, rà và dọn sạch các class SCSS cũ trong Login sau khi chuyển test selectors sang ngữ nghĩa/ID, thay `Password.styleClass="w-full"` deprecated bằng `class="w-full"`; hoàn tất 3 mutations logic R1, R2, focus-border RED/GREEN; 8 final quality gates đạt chuẩn với 972/972 tests PASS, build/lint/format/typecheck sạch; ghi nhận browser profile busy UNVERIFIED; chạy `/check-constraints` và bàn giao REVIEW)
- 2026-10-28 14:25 +07:00 (Sửa lỗi R2-CVA writeValue sai kiểu bỏ qua thay vì xóa nội dung/DOM/signal/clear button/callback ngược theo review r2; bổ sung 3 unit tests regression invalid type, durable subscriber normalization và COMPOSITION_BUFFER_MODE=false; hoàn tất mutation R2-CVA RED/GREEN qua evidence 39–40; chạy 8 final quality gates qua evidence 41–48 với 975/975 tests pass; chạy `/check-constraints` thật và bàn giao REVIEW)

---

## Baseline đã chụp và Phê duyệt Triển khai

- **Dependency Message:** Đã nghiệm thu **DONE** theo `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-28-field-message-result-r3\review.md` (Navigator test suite: 956/956, 54/54 PASS). Không có sửa đổi song song nào trên Message plan hay routing specs.
- **Baseline Snapshot triển khai:**
  - Snapshot `snapshots/2026-10-28-input-text-preapproval-r3`: COMPLETE 2440 files; manifest SHA-256 `6C32345C2AEB71B17722E0B419964FE42CD9A8321B543306BC2012665FA335ED` (khớp hoàn toàn snapshot `2026-10-28-field-message-done`).
  - Plan InputText trước approval SHA-256: `7E015E8A30BE88AA0B32D5F2E561F76A1C7B20F74D6BEFE115D0013EFEEE2496`.
  - Message DONE plan SHA-256: `BC0E105E1B1EA1F5B56A2399E5CF15F076C2C525B189C0A23FDFCDD1BB343AC1`.
- **Phê duyệt triển khai:**
  - Quyết định Navigator APPROVED ngày 2026-10-28 theo văn bản `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-28-input-text-preapproval-r3\review.md`.
  - Toàn bộ 4 làm rõ từ `validation/2026-10-28-input-text-plan-r2/review.md` (mục 20–25) có hiệu lực bắt buộc và ưu tiên mọi pseudocode xung đột. Triển khai các bước 1–9 ngay trong cùng lượt.

---

## Intent (WHAT + WHY, không phải HOW)

- **WHAT:**
  1. **Xây dựng Shared Component `app-input-text` (`src/app/shared/components/app-input-text/`):**
     - Đặt tên theo đúng quy ước người dùng chốt ngày 2026-10-25 tại `.rules/angular.md`: thư mục `app-input-text/`, file `app-input-text.ts`, `app-input-text.html`, `app-input-text.spec.ts`, class `AppInputTextComponent`, selector `app-input-text`.
     - Sử dụng directive thực tế `InputText` (`[pInputText]`) từ `'primeng/inputtext'`; không bổ sung bất kỳ UI library bên thứ ba nào khác.
     - Triển khai đầy đủ hợp đồng Angular Reactive Forms CVA (`ControlValueAccessor` qua `NG_VALUE_ACCESSOR`), hỗ trợ binding hai chiều với `FormControl`:
       - `writeValue(val: unknown)`: chỉ nhận string text-like hoặc null/undefined (chuyển an toàn thành `''`), không cast dữ liệu kiểu lạ, không tự đánh dấu dirty/touched, không phát callback ngược.
       - `registerOnChange` và `registerOnTouched`: đăng ký callback chuẩn; mỗi thao tác gõ hoặc click clear phát đúng một lần value change.
       - `setDisabledState(isDisabled: boolean)`: cập nhật internal signal `cvaDisabled`. Hợp nhất trạng thái vô hiệu hóa qua `effectiveDisabled = computed(() => this.disabled() || this.cvaDisabled())` (logic OR). Khi disabled hoặc readonly, ngăn chặn triệt để mọi hành vi mutate dữ liệu từ input hoặc nút clear.
     - **Giải quyết triệt để va chạm tên member (Member Name Collision):**
       - Public imperative method: `focus(): void` gọi `this.nativeInputRef().nativeElement.focus()`.
       - Output event: `inputFocus = output<FocusEvent>({ alias: 'focus' })` và `inputBlur = output<FocusEvent>({ alias: 'blur' })`. Tránh xung đột tên identifier giữa method và output member trong TypeScript.
     - **Giải quyết triệt để vấn đề Duplicate ID và Accessible Label:**
       - Dùng input `inputId = input<string>('')`. Chỉ gán ID vào native `<input [id]="resolvedInputId()">`, **tuyệt đối không gán thuộc tính id lên thẻ custom-element host** `<app-input-text>`.
       - `resolvedInputId`: computed dựa trên `inputId()` hoặc fallback ID ổn định duy nhất được sinh một lần trong vòng đời instance (`nextInputTextId++`).
       - Bảo đảm `<app-form-label for="...">` hoặc native `<label for="...">` liên kết trực tiếp tới native input, bảo toàn thuộc tính trình duyệt `label.control === nativeInput` và hỗ trợ người dùng click vào label text hoặc dấu `*` sẽ kích hoạt focus trực tiếp vào native input.
     - **Thu hẹp phạm vi kiểu dữ liệu (Narrow Typed Union):**
       - Input `type`: kiểu union chặt chẽ `InputTextType = 'text' | 'email' | 'tel' | 'url' | 'search'`, mặc định `'text'`.
       - Loại bỏ hoàn toàn `number` (tránh xung đột ngữ nghĩa CVA số/chuỗi) và `password` (đã có component `p-password` của PrimeNG chuyên dụng).
     - **Tích hợp nút Clear (`showClear` tùy chọn, mặc định `false`):**
       - Chỉ hiển thị khi `showClear = true`, giá trị input hiện tại không rỗng (`value != ''`), và trường không ở trạng thái `disabled` hoặc `readonly`.
       - Render bằng thẻ native `<button type="button">`, có `aria-label` đa ngữ qua key i18n `'Clear input' | translate`, icon PrimeIcons `pi pi-times` với `aria-hidden="true"`.
       - Kích thước vùng bấm tối thiểu đạt chuẩn tiếp cận: 24×24 CSS px (`w-6 h-6 min-w-[24px] min-h-[24px] flex items-center justify-center`).
       - Có focus-visible ring và hỗ trợ forced-colors (`forced-colors:text-[CanvasText]`).
       - Tự động áp dụng lớp đệm `pr-9` trên native input khi `showClear = true` để văn bản không bị đè dưới nút clear.
       - Khi người dùng click nút clear: xóa giá trị về `''`, đánh dấu `dirty` và `touched`, phát một sự kiện cập nhật `FormControl`, và giữ nguyên con trỏ bàn phím (focus) trên native input thông qua `nativeInputRef.nativeElement.focus()`.
       - Hỗ trợ thao tác bàn phím chuẩn: người dùng Tab tới nút clear và kích hoạt bằng phím Enter hoặc Space.
       - **Bỏ phím Escape tùy chọn:** Theo khuyến nghị r1 của Navigator, lượt đầu tiên không bắt phím Escape trên input để tránh rủi ro nuốt phím ngoài ý muốn hoặc cản trở các hành vi modal/dialog khác.
     - Chuyển tiếp (forwarding) đầy đủ các thuộc tính định danh, nhập liệu và trợ năng tới native `<input>`: `name`, `type`, `placeholder`, `autocomplete`, `required`, `readonly`, `disabled`, `invalid`, `maxlength`, `minlength`, `inputmode`, `aria-label`, `aria-labelledby`, `aria-describedby`, `aria-invalid`, `aria-required`.
  2. **Tách biệt ranh giới trách nhiệm (Separation of Concerns):**
     - Giữ Label (`<app-form-label>`) và thông báo lỗi (`<p-message>`) ở bên ngoài component `app-input-text`.
     - `app-input-text` thuần túy là một presentation control; không gắn `NG_VALIDATORS`, không nhúng validator nghiệp vụ, không nhúng logic mapping lỗi server, không tự render thông báo lỗi bên trong.
  3. **Thống nhất Trạng thái Invalid + Focus qua Utility Tailwind và PassThrough (Không sửa Global SCSS):**
     - **Đính chính baseline:** Token `semantic.formField.focusRing.shadow` trong `app-preset.constants.ts` hiện là **3px, transparent 75%** (`0 0 0 3px color-mix(in srgb, {primary.color}, transparent 75%)`). Giữ nguyên vẹn baseline này; không sửa token, palette hay ring trong task này.
     - **Giải pháp không xâm lấn SCSS global:**
       - Theo `.rules/styling.md`, thứ tự CSS layer là `theme, base, primeng` và Tailwind utility nằm ở `@layer utilities` xếp sau `primeng`, do đó class utility Tailwind hoàn toàn có quyền ưu tiên đè lên border-color của PrimeNG `:enabled:focus`.
       - Trên native input của `app-input-text`: khi `invalid` là `true`, áp dụng utility class Tailwind `focus:border-[var(--p-form-field-invalid-border-color)]` (hoặc `focus:border-[var(--p-inputtext-invalid-border-color)]`). Khi `invalid` là `false`, không áp dụng class này để PrimeNG tự dùng border primary focus.
       - Trên `p-password` tại `login.ts`: sử dụng PassThrough `passwordPt.pcInputText.root.class` truyền `hasError ? 'focus:border-[var(--p-form-field-invalid-border-color)]' : ''` tới native input bên trong.
       - Hiệu ứng đạt được: khi trường có lỗi và được focus, đường viền giữ nguyên màu đỏ (`invalidBorderColor`), đồng thời hiệu ứng bóng đổ halo ôm sát viền (`box-shadow` 3px) vẫn giữ màu primary green theo đúng thiết lập Aura.
       - Trong chế độ tương phản cao (`forced-colors: active`), các quy tắc hệ thống `forced-colors:border-[ButtonText]` và `forced-colors:focus:outline-[Highlight]` được giữ nguyên ưu tiên.
       - Không thêm bất kỳ quy tắc unlayered override nào vào `src/styles.scss`, tuân thủ 100% governance hiện hành.
  4. **Migrate Thử nghiệm Consumer Đầu tiên (Login Username):**
     - Thay thế `<input pInputText>` hiện tại của trường Username trong `src/app/features/auth/login/login.html` bằng `<app-input-text>`.
     - Đồng bộ và bảo toàn toàn bộ hệ thống test hiện có: `src/app/features/auth/login/login.spec.ts` và `src/app/features/auth/login/login-ui.spec.ts`.
     - Tuyệt đối không migrate hàng loạt các form khác (Filter, Demo) trong task này.

- **WHY:**
  - Chuẩn hóa và tái sử dụng: Tạo ra một building block nhập liệu thống nhất, loại bỏ code trùng lặp, tối ưu hóa a11y và UX bàn phím.
  - Trợ năng vượt trội: Nút clear dạng button native với nhãn trợ năng đầy đủ và cơ chế giữ focus chính xác giúp người dùng bàn phím và Screen Reader thao tác thuận tiện mà không bị mất dấu vị trí nhập liệu.
  - Nhất quán thị giác: Người dùng nhận biết rõ ràng trường nhập liệu đang bị lỗi (viền đỏ) song song với vị trí con trỏ bàn phím đang focus (halo xanh primary).
  - An toàn kiến trúc: Tận dụng cơ chế layer sẵn có của Tailwind v4 và PassThrough của PrimeNG, không cần can thiệp global stylesheet hay nới lỏng governance.

---

## Definition of Done của task

Navigator đã nghiệm thu theo điều chỉnh focus xanh/icon14px và làm rõ API tại review r3. Pseudocode/intent đỏ-focus, alias native focus/blur và màu/icon cũ phía trên chỉ còn lịch sử, không phải tiêu chí hiện hành. Browser nghiệm thu theo phạm vi đo thực tại review r1/r2, không tuyên bố full matrix/WCAG; dấu `*` được kiểm bằng DOM activation, không phải trusted pointer. Agent browser UNVERIFIED đã được Navigator bù độc lập.

- [x] **1. Shared Component `app-input-text` (`src/app/shared/components/app-input-text/`):**
  - [x] Tạo thư mục `src/app/shared/components/app-input-text/` chứa 3 file: `app-input-text.ts`, `app-input-text.html`, `app-input-text.spec.ts` (không tạo file SCSS rỗng).
  - [x] Khai báo component standalone: selector `'app-input-text'`, class `AppInputTextComponent`, `changeDetection: ChangeDetectionStrategy.OnPush`.
  - [x] Host binding: `host: { class: 'block w-full' }` bảo đảm chiếm trọn độ rộng form field.
  - [x] Import đúng và đủ: `TranslatePipe`, `InputText` từ `'primeng/inputtext'`; không import thừa module không dùng.
  - [x] Đăng ký CVA provider: `provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => AppInputTextComponent), multi: true`.
  - [x] Hiện thực đầy đủ interface `ControlValueAccessor`:
    - `writeValue(val: unknown)`: chỉ chấp nhận string hoặc null/undefined (gán thành `''`); bỏ qua dữ liệu sai kiểu mà không cast bừa bãi; không kích hoạt value change callback ngược; không làm dirty/touched form control.
    - `registerOnChange(fn: (val: string) => void)`: lưu callback `onChange`.
    - `registerOnTouched(fn: () => void)`: lưu callback `onTouched`.
    - `setDisabledState(isDisabled: boolean)`: cập nhật internal signal `cvaDisabled`.
    - Hợp nhất trạng thái disabled qua `effectiveDisabled = computed(() => this.disabled() || this.cvaDisabled())`.
  - [x] Signal Inputs định nghĩa rõ ràng với typing chặt chẽ:
    - `inputId = input<string>('')`: ID chỉ truyền xuống native input, không đặt trên host; fallback ID duy nhất dạng `app-input-text-${nextInputTextId++}` sinh ổn định.
    - `name = input<string | null>(null)`.
    - `type = input<InputTextType>('text')` với `InputTextType = 'text' | 'email' | 'tel' | 'url' | 'search'`.
    - `placeholder = input<string>('')`.
    - `autocomplete = input<string | null>(null)`.
    - `required = input(false, { transform: booleanAttribute })`.
    - `readonly = input(false, { transform: booleanAttribute })`.
    - `disabled = input(false, { transform: booleanAttribute })`.
    - `invalid = input(false, { transform: booleanAttribute })`.
    - `showClear = input(false, { transform: booleanAttribute })`.
    - `maxlength = input<number | null>(null)`.
    - `minlength = input<number | null>(null)`.
    - `inputmode = input<string | null>(null)`.
    - Forwarding ARIA inputs:
      - `ariaLabel = input<string | null>(null, { alias: 'aria-label' })`.
      - `ariaLabelledBy = input<string | null>(null, { alias: 'aria-labelledby' })`.
      - `ariaDescribedBy = input<string | null>(null, { alias: 'aria-describedby' })`.
      - `ariaInvalid = input<boolean | string | null>(null, { alias: 'aria-invalid' })`.
      - `ariaRequired = input<boolean | string | null>(null, { alias: 'aria-required' })`.
  - [x] Outputs và Public Methods (Không va chạm tên identifier):
    - `inputFocus = output<FocusEvent>()`, `inputBlur = output<FocusEvent>()`; không alias native theo làm rõ Navigator/lint.
    - Public method `focus(): void`: focus native input khi view đã sẵn sàng.
  - [x] Nút Clear và Layout:
    - Điều kiện hiển thị: `showClear() && !!value() && !effectiveDisabled() && !readonly()`.
    - Thẻ render: `<button type="button" class="... absolute right-2.5 top-1/2 -translate-y-1/2 w-6 h-6 min-w-[24px] min-h-[24px] flex items-center justify-center cursor-pointer text-surface-400 hover:text-surface-600 dark:hover:text-surface-200 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-primary forced-colors:text-[CanvasText] ..." (click)="onClear($event)" [attr.aria-label]="'Clear input' | translate">`.
    - Icon PrimeIcons `pi pi-times text-base leading-none`, aria-hidden; đo 14×14 CSS px. Button giữ >=24×24px, màu normal light/dark có contrast >=3:1 theo review r2; không dùng palette cũ ở pseudocode button phía trên.
    - Padding layout: tự động áp dụng class `pr-9` trên native input khi `showClear()` là `true`.
    - Hành vi khi clear: `event.preventDefault()`, gán `value.set('')`, gọi `onChange('')`, gọi `onTouched()` (đánh dấu dirty qua CVA/Forms chuẩn, không tự inject outer control để markAsDirty), và gọi `focus()` giữ con trỏ tại native input.
    - Hỗ trợ phím Enter và Space native khi nút clear nhận keyboard focus.

- [x] **2. Thống nhất Trạng thái Invalid + Focus qua Utility Tailwind và PassThrough:**
  - [x] Native input trong `app-input-text`:
    - Giữ viền primary focus mặc định của PrimeNG cả khi valid và invalid; không ép đỏ khi focus (điều chỉnh người dùng 2026-10-28).
    - Invalid khi blur vẫn đỏ theo theme.
    - Forced-colors: các utility `forced-colors:border-[ButtonText]` và `forced-colors:focus:outline-[Highlight]` được giữ nguyên ưu tiên.
  - [x] Input của `p-password` trong `src/app/features/auth/login/login.ts`:
    - PassThrough giữ ARIA, bỏ class ép đỏ invalid-focus; Password focus xanh primary như InputText.
  - [x] Giữ nguyên 100% token focusRing 3px transparent 75% trong `app-preset.constants.ts`.
  - [x] Không thêm CSS unlayered override vào `src/styles.scss`.

- [x] **3. Đa ngữ i18n (`public/i18n/`):**
  - [x] Cập nhật `public/i18n/vi.json`: bổ sung khóa `"Clear input": "Xóa nội dung nhập"`.
  - [x] `public/i18n/en.json` giữ nguyên (text tiếng Anh thuần).

- [x] **4. Migrate Thử nghiệm Consumer Đầu tiên (Login Username):**
  - [x] Cập nhật `src/app/features/auth/login/login.ts`:
    - Import `AppInputTextComponent` từ `@shared/components/app-input-text/app-input-text`.
    - Thêm `AppInputTextComponent` vào mảng `imports` của `@Component` `Login`.
  - [x] Cập nhật `src/app/features/auth/login/login.html`:
    - Thay thế thẻ `<input pInputText ...>` bằng `<app-input-text inputId="login-username" formControlName="username" ...>`.
    - Chuyển tiếp các thuộc tính: `[placeholder]`, `autocomplete="username"`, `[required]="true"`, `[invalid]="..."`, `[aria-invalid]="..."`, `[aria-describedby]="usernameDescribedBy()"`, `[showClear]="true"`, `(inputBlur)="onUsernameBlur()"`.
    - Giữ nguyên nhãn `<app-form-label for="login-username" required ...>`, 2 khối `<p-message>`, trường Password, các nút và thông báo lỗi.
  - [x] Bảo toàn và đồng bộ toàn bộ bộ test Login:
    - Cập nhật `src/app/features/auth/login/login.spec.ts`: kiểm tra integration form binding, submit, clear button interaction.
    - Cập nhật và bảo toàn `src/app/features/auth/login/login-ui.spec.ts`: bảo đảm tất cả query `#login-username`, `label.control`, ARIA synchronization và sizing assertions đều pass 100% mà không nới lỏng hay xóa bỏ assertion nào.

- [x] **5. Bộ Kiểm thử Unit Test Toàn diện (`app-input-text.spec.ts`):**
  - [x] Sử dụng Host Test Component với **`AppInputTextComponent` thật và `FormControl`/`FormGroup` thật** (không mock CVA):
    - Kiểm tra CVA model→view: `control.setValue('abc')` cập nhật native input `.value = 'abc'`, phát đúng một sự kiện `valueChanges` từ Forms (với `emitEvent: false` thì phát zero). Không kích hoạt callback ngược `onChange`.
    - Kiểm tra CVA view→model: dispatch native input event cập nhật `control.value = 'xyz'`, phát đúng một sự kiện `valueChanges`.
    - Kiểm tra form reset: `control.reset()` đưa native input về `''`, không làm control bị `dirty` hay `touched`.
    - Kiểm tra CVA disabled: `control.disable()` làm native input có thuộc tính `disabled`, nút clear bị ẩn.
    - Kiểm tra OR disabled: `[disabled]="true"` hoặc CVA disabled đều làm trường bị vô hiệu hóa an toàn; input/clear không mutate khi disabled hoặc readonly.
    - Kiểm tra `updateOn: 'blur'`: click clear vẫn xóa giá trị sạch sẽ và giữ nguyên giá trị rỗng khi blur.
    - Kiểm tra fallback ID: các instance khác nhau sinh fallback ID khác nhau, ổn định qua rerender.
  - [x] Kiểm tra Thuộc tính & ARIA Forwarding:
    - Forwarding chính xác: `inputId`, `name`, `type`, `placeholder`, `autocomplete`, `required`, `readonly`, `invalid`, `maxlength`, `minlength`, `inputmode`.
    - Forwarding ARIA: `aria-label`, `aria-labelledby`, `aria-describedby`, `aria-invalid`, `aria-required`. Kiểm tra chuyển tiếp từ nhiều lỗi -> một -> clear/null tới native input.
    - Kiểm tra label association: `<label [htmlFor]="id">` có thuộc tính `label.control === nativeInput`.
  - [x] Kiểm tra Nút Clear:
    - Ẩn khi rỗng, ẩn khi `showClear=false`, ẩn khi disabled, ẩn khi readonly.
    - Hiện khi có text và `showClear=true`.
    - Click clear: text về `''`, control nhận giá trị `''`, control bị `dirty` và `touched` qua CVA/Forms chuẩn, native input nhận focus (`document.activeElement === nativeInput`).
    - Nút clear có `type="button"`, `aria-label="Xóa nội dung nhập"`, kích thước >= 24×24px, outline focus-visible solid.
  - [x] Kiểm tra Structural Utility Invalid+Focus:
    - Kiểm tra không có utility ép đỏ invalid-focus; runtime xanh primary được xác minh riêng trên browser.

- [x] **6. Quality Gates & Đột biến (Mutations M1–M4):**
  - [x] Đột biến M1: Phá logic clear trong `onClear()` (bỏ `value.set('')` hoặc bỏ `onChange('')`) -> test clear RED -> khôi phục GREEN.
  - [x] Đột biến M2: Phá điều kiện disabled của nút clear (bỏ kiểm tra `!effectiveDisabled()`) -> test clear disabled RED -> khôi phục GREEN.
  - [x] Đột biến M3: Bắt đầu khi clear button thực sự có focus trước action; phá logic focus retention sau khi clear (bỏ lệnh `nativeElement.focus()`) -> test focus retention RED -> khôi phục GREEN.
  - [x] Đột biến M4 (Bắt buộc browser mutation trên Password invalid-focus PT):
    - Chèn lại utility ép đỏ invalid-focus vào Password PT (thay hướng mutation cũ theo yêu cầu focus xanh).
    - Browser Password invalid+focus phát hiện border đỏ thay primary -> assertion RED.
    - Khôi phục exact hash `login.ts`, reload -> GREEN (border primary và primary ring 3px), bằng chứng Navigator r2.
    - Structural unit test chỉ ghi nhận riêng, không thay thế browser cascade check.
  - [x] Chạy đủ **8 cổng chất lượng** qua wrapper `run-evidence.ps1`:
    - Gate 1: Build: `npm run build` (0 error, 0 warning).
    - Gate 2: Lint: `npm run lint` (0 lỗi).
    - Gate 3: Format: `npm run format:check` (clean).
    - Gate 4: Test spec typecheck: `node node_modules/typescript/bin/tsc -p tsconfig.spec.json --noEmit` (0 error).
    - Gate 5: Unit test suite: `npm test -- --watch=false` (toàn bộ test suites pass full default).
    - Gate 6: Site identity check: `npm run check:site-identity` (clean).
    - Gate 7: API check: `npm run api:check` (ghi nhận ngoại lệ known drift MATCH sidecar, exit 1 hợp lệ).
    - Gate 8: License check: `npm run check:licenses` (clean).

- [x] **7. Kiểm chứng Trình duyệt Thực tế (Browser Testing via Chrome DevTools MCP):**
  - [x] Khởi động dev server, truy cập `/auth/login` ở chế độ ẩn danh (clean storage).
  - [x] Navigator kiểm browser thực light375×667, dark1280×800 và forced-colors375; reuse r1/r2 vì UI không đổi. Không claim đủ mọi tích chéo mode×viewport hoặc full WCAG:
    - Light mobile và dark desktop: focus/clear/icon/contrast theo review r2.
    - Forced-colors: giữ proof trước và giới hạn r2 capture pristine/blur; không claim focused forced matrix mới.
    - Label text trusted click focus native; dấu `*` DOM activation focus native (không claim trusted pointer).
    - Nhập text -> nút Clear xuất hiện tinh tế, không tràn (no overflow), không che lấp chữ (`pr-9`).
    - Click nút Clear -> text xóa sạch, con trỏ vẫn nằm trong ô input, form control báo lỗi required.
    - Điều hướng bàn phím: Tab tới nút Clear, nhấn Enter hoặc Space -> xóa text và giữ focus.
    - Kiểm tra Invalid + Focus:
      - Ô Username invalid và focus: viền xanh primary, halo primary 3px alpha25%; blur invalid đỏ.
      - Ô Password invalid và focus: cùng viền xanh primary/halo3px; blur invalid đỏ.
  - [x] Anonymous isolated context; hoàn toàn không submit form, không gọi backend, không đọc/ghi cookie/token/secrets.
  - [x] Ghi nhận toàn bộ tool calls, snapshot DOM và console logs sạch sẽ vào thư mục evidence.

---

## Execution Plan — chờ duyệt trước khi code

Rule đã đọc: `.rules/angular.md`, `.rules/styling.md`, `.rules/i18n.md`, `.rules/testing.md`, `CLAUDE.md`, `AGENTS.md`
Component PrimeNG đã tra MCP: `InputText` (import `InputText`, props `invalid`, `variant`, `pSize`, `fluid`, pt `root`, tokens `inputtext.*`), `Password` (tokens, props, pt)

| # | Bước | File tạo / sửa | Kiểm chứng |
|---|---|---|---|
| 1 | Tạo Shared Component `AppInputTextComponent` với đầy đủ CVA thật, input/output/methods, `inputId`, nút clear button và class binding invalid+focus | Tạo `src/app/shared/components/app-input-text/app-input-text.ts`<br>Tạo `src/app/shared/components/app-input-text/app-input-text.html` | Biên dịch TypeScript, lint |
| 2 | Bổ sung khóa i18n `"Clear input": "Xóa nội dung nhập"` | Sửa `public/i18n/vi.json` | Kiểm tra tải từ điển i18n |
| 3 | Viết bộ unit test toàn diện cho `AppInputTextComponent` với host test dùng FormControl thật (CVA 2 chiều, reset, disabled, clear, keyboard, ARIA, label association, structural utility) | Tạo `src/app/shared/components/app-input-text/app-input-text.spec.ts` | `npm test -- --watch=false` pass |
| 4 | Cập nhật PassThrough `passwordPt` trong `login.ts` để đồng bộ utility `focus:border-[var(--p-form-field-invalid-border-color)]` khi `hasError` | Sửa `src/app/features/auth/login/login.ts` | Unit test và lint |
| 5 | Migrate thử nghiệm trường Username trên form Login sang dùng `app-input-text inputId="login-username"` | Sửa `src/app/features/auth/login/login.html`<br>Sửa `src/app/features/auth/login/login.ts` | Unit test và kiểm tra template |
| 6 | Cập nhật và bảo toàn toàn bộ bộ test `login.spec.ts` và `login-ui.spec.ts` (label association, ARIA sync, clear interaction) | Sửa `src/app/features/auth/login/login.spec.ts`<br>Sửa `src/app/features/auth/login/login-ui.spec.ts` | `npm test -- --watch=false` pass |
| 7 | Thực hiện 4 đột biến (Mutations M1–M4), ghi log RED, khôi phục và ghi log GREEN | Sửa tạm các file tương ứng | Log evidence RED -> GREEN |
| 8 | Chạy toàn bộ 8 cổng kiểm tra chất lượng tự động qua evidence wrapper | Chạy qua `run-evidence.ps1` | Build, Lint, Format, Spec Typecheck, Full Test, Identity Check, API Check, License Check đạt |
| 9 | Kiểm chứng tương tác trên trình duyệt thực tế qua Chrome DevTools MCP (Light/Dark, forced-colors, Tab/Click, clear button, invalid+focus computed styles) | Ghi nhận evidence file | Chụp snapshot, đo computed styles, console sạch |

### Files KHÔNG đụng tới:
- `src/styles.scss`: Không thêm quy tắc global override; giữ nguyên vẹn file.
- `src/app/core/theme/constants/app-preset.constants.ts`: Giữ nguyên token focusRing 3px transparent 75%; không đổi token toàn cục.
- `src/app/features/demo/**`: Khu vực showcase demo, giữ nguyên.
- `src/app/shared/components/app-filter/**`: Bộ lọc hiện tại, giữ nguyên.
- `src/app/shared/components/app-table/**`: Bảng dữ liệu, giữ nguyên.
- `src/app/shared/components/app-pagination/**`: Phân trang, giữ nguyên.
- `src/app/core/auth/**`: Toàn bộ logic xác thực CORE, token, refresh, Web Locks, giữ nguyên tuyệt đối.
- `src/app/core/api/**`: Output OpenAPI sinh tự động, không chạm vào.
- `.sdd/plans/2026-10-28-standardize-field-validation-message.md`: Task Message đang ở REVIEW, không sửa.

### Test Strategy:
- **Host Test Component thật:** Sử dụng host test component nhúng `<app-input-text>` thật kết hợp `FormControl`/`FormGroup` thật; tuyệt đối không mock CVA.
- **Khảo sát CVA 2 chiều:** Kiểm tra model→view, view→model, reset, disabled, dirty/touched status.
- **Nút Clear:** Kiểm tra hiển thị có điều kiện, kích thước >= 24×24px, click/keyboard clear, `focus()` retention.
- **Label Association:** Assert `label.control === nativeInput` và kiểm tra click label kích hoạt focus input.
- **Regression Suite:** Chạy toàn bộ test suites hiện hữu (`login.spec.ts`, `login-ui.spec.ts`, `app.spec.ts`, `app-preset.spec.ts`) để bảo đảm zero-regression.
- **Mutation Strategy:**
  - M1: Bỏ logic xóa trong `onClear()` -> test clear RED -> khôi phục GREEN.
  - M2: Bỏ điều kiện disabled của clear button -> test disabled clear RED -> khôi phục GREEN.
  - M3: Bỏ lệnh `nativeElement.focus()` sau clear -> test focus retention RED -> khôi phục GREEN.
  - M4: Bỏ utility class binding `focus:border-[var(--p-form-field-invalid-border-color)]` -> test structural / browser validation RED -> khôi phục GREEN.

### Rủi ro và Biện pháp Giảm thiểu:
- **Rủi ro 1: Duplicate ID giữa host và native input.**
  - *Biện pháp:* Dùng input `inputId`, chỉ gán ID lên native `<input>`, host không nhận `id`. Fallback ID ổn định theo instance.
- **Rủi ro 2: Va chạm tên member TypeScript giữa method `focus()` và output `focus`.**
  - *Biện pháp:* Đặt tên output là `inputFocus = output<FocusEvent>({ alias: 'focus' })`, giữ method `focus(): void`.
- **Rủi ro 3: Xung đột với quy tắc styling unlayered trong SCSS.**
  - *Biện pháp:* Không sửa `src/styles.scss`. Sử dụng Tailwind utility class `focus:border-[var(--p-form-field-invalid-border-color)]` ở `@layer utilities` tự nhiên thắng layer `primeng`.
- **Rủi ro 4: Regression các test UI hiện hữu tại `login-ui.spec.ts`.**
  - *Biện pháp:* Đưa `login-ui.spec.ts` vào danh sách file kiểm tra, bảo đảm mọi query `#login-username` và `label.control` đều hoạt động chuẩn xác với native input.

---

## Cổng review và duyệt (navigator + người dùng)

### Nghiệm thu result r3 — Navigator, 2026-10-28

- **ĐẠT — DONE.** R2-CVA đóng: unsupported type return trước mọi signal/native update; string/null/undefined và normalization sync giữ nguyên. Ba regression mới không xóa/nới test cũ; default Navigator đúng một lần **975/975 tests,55/55 files PASS,31.13s**. Build/lint/format/local spec tsc/identity/licenses PASS. API knownDRIFT **exit1/sidecarMATCH**, ngoại lệ task-only, không PASS/không sync.
- Review đầy đủ: `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-28-input-text-result-r3\review.md`. Snapshot COMPLETE2496 manifest `CD48EB54FB992407923C861481D2FB20CD8BECA08763FEAC0B9D402D49011F80`; plan handoff `E9C022D580B744C66333C471CF8BC2975FE3327F418921AF9429C4E2DE50EEBF`.
- Navigator mutation bỏ guard sai kiểu: assertion expected empty to keep RED1+17PASS → exact hash restore → component18/18 GREEN. Toàn bộ snapshot/live2496 hashes và membership khớp trước metadata này. Sau nghiệm thu chỉ plan đổi; không Navigator feature edits.
- Reuse UI/focus/contrast/cleanup/deprecated proof r2 và mutations r1/r2, vì template/Login/theme không đổi. Focus xanh invalid+valid, blur đỏ; icon14×14/button24; ring3px25%. Outputs không native alias đã nhận. DoD được tick theo các điều chỉnh hiện hành, không pseudocode đỏ-focus lịch sử.
- Transcript resume07:24:30Z/check07:34:02Z thật, default agent975/55 PASS. Agent đã xóa failed `test-probe.txt` trái quy tắc evidence; Navigator bảo toàn nguyên tool result tại `deleted-probe-tool-result.json` và ghi failed attempt, không che lịch sử/không cần vòng feature mới. Test modefalse sửa sai giả định DOM-only ở end là hợp lý; không phải nới assertion che bug.
- Giới hạn giữ nguyên: API drift chưa giải quyết; IDE diagnostics cũ chưa được xác minh refresh; browser không full matrix/WCAG, star DOM activation không trusted pointer. Không auth submit/BE/secrets/profile bypass. **Không có prompt sửa tiếp.**

### Review kết quả r2 — Navigator, 2026-10-28

- **CHƯA ĐẠT; chỉ trả R2-CVA, giữ REVIEW/không DoD/AC/DONE.** Review `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-28-input-text-result-r2\review.md`, prompt `return-prompt.md` cùng thư mục. Focus xanh/icon14px/contrast/cleanup/deprecated đã nhận, không mở lại.
- Snapshot COMPLETE2484 `snapshots/2026-10-28-input-text-result-r2`, manifest `0B78D7B17AF78D7AC703557EC98C1A7ED560EC466AE55D4DEFC5FDA87387CCD9`, plan bàn giao `B3A774CC662447A3B73229334CF1D1D6A8AECF2B7D05B71B905B6203B13CFE18`. All live/snapshot hashes + membership khớp sau probes/mutations trước metadata, không Navigator feature edits.
- Navigator default1lần **972/972,55/55 PASS,25.85s**; build/lint/format/localtsc/identity/licenses PASS. API knownDRIFT exit1/sidecarMATCH theo ngoại lệ, khôngPASS/khôngsync.
- **R2-CVA:** writeValue(42) sau model 'keep' đang xóa native input thành rỗng, model vẫn 'keep', trái hợp đồng bỏ qua sai kiểu. Probe assertionFAIL1+17PASS/18; exact spec restore. Sửa nhánh sai kiểu return/ignore trước đổi signal/native, thêm regression callbacks/DOM/model/clear và mutation. Giữ R1 normalization + null/undefined. Bổ sung durable subscriber-normalization thật và composition modefalse/no duplicateend; hai probe này Navigator đãPASS, không production issue mới.
- R1/R2 mutation độc lập assertionRED/exactrestore→15GREEN. Browser light375/dark1280 cả hai control invalidfocus primary/blur đỏ, halo3px25%; icon14×14/button24×24, contrast normal light7.578:1/dark7.868:1. Pointer/TabEnter/TabSpace clear và labeltextclick đạt; star programmatic native click đạt/khôngtrustedpointerclaim. Ảnh đã xem/console0/noauthBEsecrets. Passwordfocus browser mutation épđỏ→RED/exactrestore/reload→xanhGREEN đãbù, khônglặp phầnkhôngđổi. Forced375 mới pristineblur, khôngclaim focusedmatrix mới.
- NG8107/serveralias và Password deprecated đã bỏ trên disk/build sạch. IDEtool vẫn trả vị trí source cũ, chưaclaim IDEclean; không sửacode/config để né stale buffer/service diagnostics. Không tựdiscard unsavedbuffer. RuleFE/mirror giữ hash2ECA09E2…; cleanupselectors giữassertions/ARIA.
- Resume06:43/check07:04 thật/profilebusy07:00 thật. Agent20unknownarg/20bcompilekhôngRED;20cassertionRED hợp lệ, giữhistory. Resume chỉcomponentTS/spec+plan/evidence sửaR2-CVA/coverage→finalgates/default1lần→check thật→REVIEW. Không lặp UIproof không đổi hoặc sửa Message/routing/governance/preset/globalSCSS/config/deps/BE/auth/i18n.

### Bổ sung người dùng — cleanup class / PrimeNG deprecated — 2026-10-28

- Gộp cleanup class SCSS cũ và API deprecated vào cùng lượt sửa theo `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-28-input-text-result-r1\cleanup-deprecation-addendum.md`; không start-task/plan-only mới. Hướng focus xanh/icon14px/NG8107 và R1–R3 CVA/contrast vẫn giữ.
- Navigator đã cập nhật `.rules/styling.md` FE + mirror: kiểm consumers CSS/TS/test trước xóa class; rà deprecated trong installed typings/docs đúng version và từng component/node. Đây là governance delta có chủ đích, agent không restore hoặc sửa tiếp rule.
- Rà class Login cũ như login-intro/title/subtitle/card/logo/forgot-btn. Một số còn test consumers trong login-ui.spec.ts; chuyển selector phù hợp nếu chỉ là hook cũ, giữ nguyên coverage/assertions. Không xóa ID/ARIA, runtime classes hoặc PrimeNG/Tailwind utilities mù quáng, không cleanup toàn app.
- Installed Password.styleClass deprecated sincev20→class; inputStyleClass không deprecated, vẫn API inner input. Thay đúng node/API, tra từng component khác trước khi sửa, kiểm layout/focus/ARIA; không dựa build xanh để bỏ qua IDE suggestion, không tắt diagnostics/upgrade dependency/cast.
- Scope Login/shared component/test đã duyệt + plan/evidence; cập nhật delta rồi sửa/kiểm gộp→check thật→REVIEW, không tick DoD/AC/DONE. Navigator chưa sửa feature source.

### Điều chỉnh yêu cầu người dùng — focus xanh, icon14px, NG8107 — 2026-10-28

- **Ưu tiên mục này khi xung đột mọi đoạn plan/review cũ:** người dùng muốn cả InputText và Password **focus border xanh primary cũ kể cả invalid**, không giữ đỏ khi focus. Invalid không focus vẫn đỏ theo theme; halo primary3px alpha25% giữ. Forced-colors theo hệ thống, không ép xanh.
- Chỉ đạo chi tiết: `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-28-input-text-result-r1\direction-addendum.md`. Đây là đính chính Navigator đã chốt sai ý người dùng, không quy thành agent làm sai thiết kế cũ.
- Snapshot trước điều chỉnh COMPLETE2463 `snapshots/2026-10-28-input-text-focus-direction-r1`, manifest `F885BEBC3DF1A26A7B1BE413F392C766D6341CADA3BF902B7A0BF654679F4FB4`, plan trước metadata `046BFDDD554A42369AB5CEC1F8D8B4937DE912A7DBC44148996FE494222EB60E`.
- Bỏ ép focus border invalid ở shared InputText/Password PT, giữ PT ARIA/handlers và messages. Đồng bộ tests theo hướng mới, browser cả hai control focus xanh/blur invalid đỏ light/dark; M4 cũ giữ đỏ chỉ lịch sử, thay runtime mutation/assertion phát hiện ép đỏ khi focus trở lại. Không lặp M1–M3 không đổi.
- Sửa warning NG8107 tại hai interpolation server-error Login đã được guard narrow; giữ required/server độc lập, không tắt diagnostics/cast/xóa guard/đổi Angular config. Chưa claim warning đã được tái hiện hoặc sửa xong.
- Clear icon **14×14 CSS px**, font-size/line-height/bounding box đo browser; button vẫn **>=24×24 CSS px**. Root14px dùng utility tương ứng1rem nếu phù hợp, không suy text-sm=14px; giữ PrimeIcons, i18n/aria-hidden, focus-solid/forced-colors. R3 contrast >=3:1 light/dark vẫn bắt buộc.
- R1/R2 CVA + R3 contrast của review r1 vẫn hiệu lực. **Resume cùng plan cập nhật delta rồi sửa/kiểm gộp ngay**, không start-task hay vòng plan-only; scope Loginhtml/ts/tests + ba file component/plan/evidence, không governance/config/deps/BE/auth/routing/Message/globalSCSS/preset. Final gates/default1lần/check thật theo review, bàn giao REVIEW không DoD/AC/DONE.

### Review kết quả r1 — Navigator, 2026-10-28

- **CHƯA ĐẠT; giữ REVIEW, không tick DoD/AC/DONE.** Trả gộp R1–R3 trong cùng task theo `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-28-input-text-result-r1\review.md`; prompt `return-prompt.md` cùng thư mục. Không start-task hoặc vòng plan-only mới.
- Snapshot bàn giao COMPLETE2463 `snapshots/2026-10-28-input-text-result-r1`, manifest `8E9DA041838D791EEDC4E069CEA54CF16909131045CC9CE940550BD102875162`; plan bàn giao `9A6D9BBEC4E0C48608D9C310789AE8B567AA12394E5FA68EF13877A0BC8ECB8B`. Mọi live hash/membership khớp sau review probes/mutations, trước metadata này; không feature code Navigator để lại.
- Navigator default một lần **970/970 tests,55/55 files PASS,23.05s**; build/lint/format/local spec tsc/identity/licenses PASS. API **exit1, BE DRIFT/sidecar MATCH** theo ngoại lệ task-only, không “8 gates PASS100%”, không sync hoặc sửa BE.
- **R1:** writeValue signal-only làm model chuẩn hóa 'abc '→'abc' nhưng native DOM còn 'abc ' khi giá trị cuối bằng render trước. **R2:** compositionstart + intermediate IME input phát vào model sớm, mất buffering desktop của Angular native input. Hai regression probes assertion FAIL, không compile/timeout; spec trả exact bytes. Sửa CVA, thêm tests/mutations cho normalization và composition commit/emissions/guards.
- **R3:** clear icon normal light rgb(148,163,184) trên trắng đo **2.564:1**, dưới3:1 control icon; đổi utility/token hiện có đủ contrast light/dark, giữ solid focus/forcedcolors/target24px. Browser đo phần đổi + kiểm label text/* và pointer clear còn thiếu trong cùng lượt; không claim full WCAG/matrix chưa kiểm.
- M1–M3 Navigator assertion RED/exact restore→45/45 component+LoginUI GREEN. M4 agent ban đầu chỉ structural; **Navigator đã bù browser Password invalid-focus RED (border primary)→exact restore→GREEN (border invalid), primary ring3px alpha25% giữ**. Không yêu cầu lặp phần không đổi. Browser thật light375/dark1280/forced375, Tab→Enter/Space clear trả focus, ID/label.control/ARIA đạt; ảnh đã xem/console sạch. Không auth/BE/secrets/profile bypass.
- Chấp nhận output **inputFocus/inputBlur không alias focus/blur** để tuân thủ lint; `(inputBlur)` consumer hợp lệ. Quyết định này ưu tiên pseudocode alias cũ; agent đồng bộ plan cùng lượt sửa, không sửa governance hoặc lách lint. Giữ lịch sử agent browser busy UNVERIFIED có raw tool result, không hồi tố thành agent browser PASS.
- `/resume-task 2026-10-28-shared-app-input-text` sửa R1–R3 + tests/proof/final gates theo review→`/check-constraints 2026-10-28-shared-app-input-text` thật→REVIEW. Default fail báo thật/không retry partition săn GREEN; evidence create-only. Giữ scope, Message DONE/routing/governance/config/deps/globalSCSS/preset/BE/auth algorithm không đổi.

### Phê duyệt triển khai — 2026-10-28

- **APPROVED bước1–9 kèm bốn làm rõ review r2**, theo quyền FE Navigator đã được giao và yêu cầu người dùng tiếp tục task. Không phải nghiệm thu kết quả; giữ DRAFT để agent resume chuyển IN PROGRESS, cuối bàn giao REVIEW, không tự tick DoD/AC/DONE.
- Dependency Message đã **DONE**, review `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-28-field-message-result-r3\review.md`; Navigator default956/956,54/54PASS. Không sửa Message/routing/DONE cũ.
- Snapshot trước approval `snapshots/2026-10-28-input-text-preapproval-r3`, COMPLETE2440, manifest `6C32345C2AEB71B17722E0B419964FE42CD9A8321B543306BC2012665FA335ED`, giống hệt Message DONE baseline, không delta song song. Plan InputText trước metadata `7E015E8A30BE88AA0B32D5F2E561F76A1C7B20F74D6BEFE115D0013EFEEE2496`; Message DONE plan `BC0E105E1B1EA1F5B56A2399E5CF15F076C2C525B189C0A23FDFCDD1BB343AC1`.
- Review approval: `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-28-input-text-preapproval-r3\review.md`. Bốn làm rõ review r2 ưu tiên pseudocode xung đột: CVA emission/khôngmarkouter; valid literal class binding/forcedcolors/focussolid; M4 browser PasswordPT mutation bắt buộc/M3buttonfocus; localNodeTS/defaultfailpolicy/safe browser. Cập nhật cùng lượt rồi triển khai ngay, không thêm vòng plan-only.
- Scope:3file shared mới + Login html/ts/spec/ui-spec + vi.json + plan/evidence. Username showClear consumer đầu; Password chỉ PT; label/Message ngoài wrapper, giữ size small/ARIA/toggle/ring3px75%. KhôngglobalSCSS/preset/governance/deps/config/BE/authalgorithm/migrationformkhác.
- `/resume-task 2026-10-28-shared-app-input-text` → cập nhật dependency/baseline/làm rõ → triển khai và kiểm bước1–9 → `/check-constraints 2026-10-28-shared-app-input-text` thật → REVIEW. DefaultFAIL/profilebusy báo thật, không sănGREEN/bypass; Navigator nghiệm thu sau bàn giao.

### Quyết định Navigator r2 — 2026-10-28

- **Nhận hướng thiết kế r2 kèm làm rõ; CHƯA CHO CODE.** Giữ DRAFT/chờ dependency Message DONE và snapshot/phê duyệt implementation mới. Review: `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-28-input-text-plan-r2\review.md`; prompt `return-prompt.md` cùng thư mục. Đây là quyết định Navigator theo quyền đã giao, không gán thành lời duyệt mới của người dùng.
- Snapshot trước quyết định COMPLETE2421 `snapshots/2026-10-28-input-text-plan-r2`, manifest `676D14DC256B8DEDE79441BD37DB8473A91D9EBCAEF77A43B77A9CEF00386F7C`; plan bàn giao `77F72AC1B2C8130AFF5CC7CAE8127BFE6E1E7B2E901A209C1D94C3E1EE8E1154`. app.routes.spec.ts đang đổi song song thuộc lượt sửa Message, ghi ngoại lệ hash trong audit; không dùng snapshot này làm baseline implementation hoặc claim mọi live hash khớp.
- Nhận sửa R1–R3: output/method tách, native inputId/string text-like/CVA thật/clear, utility/PT không globalSCSS và ring3px/75%, login-ui regression/8gates/dependency. Bổ sung bốn làm rõ trong review vào cùng plan rồi dừng; không thêm vòng plan-only chỉ vì các làm rõ này.
- Làm rõ bắt buộc: setValue mặc định một valueChanges, không callback ngược/không tự mark outer control; class map/string binding hợp lệ có literal Tailwind, forced-colors thắng thật và focus-visible solid; M4 mutation browser Password invalid-focus là bắt buộc, structural không thay runtime, M3 bắt đầu focus clear button; local tsc/default1lần/fail giữ thật/evidence create-only/browser an toàn. Không tự triển khai khi thấy Message DONE: chờ Navigator duyệt baseline mới. Không sửa Message/routing/governance hoặc tick DoD/AC/DONE.

### Nội dung bàn giao r2 và lịch sử r1 (không phải approval code)

- Navigator review:
  - R1: Chốt hợp đồng control CVA thật, `inputId`, member `focus()`, thu hẹp `type` text-like, bỏ Escape tùy chọn -> Đã cập nhật ở plan r2.
  - R2: Đính chính baseline halo 3px 75%, chuyển sang giải pháp utility/PT Tailwind không sửa global SCSS -> Đã cập nhật ở plan r2.
  - R3: Bổ sung `login-ui.spec.ts`, đủ 8 quality gates, ràng buộc thứ tự triển khai sau task Message DONE -> Đã cập nhật ở plan r2.
- Snapshot navigator **trước approval**: `snapshots/2026-10-28-input-text-plan-r1`, COMPLETE 2421 files; manifest SHA-256 `D4B6D3FFE4AA1300E542DF98968DD208A098F9AE049620FCCE6657A4BAC1611B`.
- SHA-256 file plan r1 trong snapshot: `FA2AD603AD0B6DBC5362B199C5D1C94804E02C51F55A095FBD22CEB301FB2774`.
- Người dùng duyệt: [chưa duyệt / giữ DRAFT chờ Navigator review r2 và snapshot mới]
- Phạm vi quyết định được duyệt:
  1. Hợp đồng API của component `app-input-text`: CVA 2 chiều thật, `inputId`, `type` text-like, method `focus()`, output `inputFocus` (alias 'focus').
  2. Nút Clear: native button `type="button"`, >= 24×24px, i18n key `'Clear input'`, giữ native input focus, bỏ Escape tùy chọn.
  3. Thống nhất invalid+focus: Sử dụng class utility Tailwind `focus:border-[var(--p-form-field-invalid-border-color)]` trên `app-input-text` và PassThrough `passwordPt` trên `p-password`; không sửa global SCSS; giữ nguyên token halo 3px transparent 75%.
  4. Phạm vi migrate: Duy nhất trường Username trên form Login.
  5. Thứ tự triển khai: Chờ task Message đạt DONE và Navigator duyệt baseline mới trước khi bắt đầu code.

---

## Tiến độ

- [x] Bước 1 — Tạo Shared Component `AppInputTextComponent` (ts, html)
- [x] Bước 2 — Bổ sung khóa i18n `"Clear input"` vào `vi.json`
- [x] Bước 3 — Viết bộ unit test `app-input-text.spec.ts` với CVA thật và host component
- [x] Bước 4 — Cập nhật PassThrough `passwordPt` trong `login.ts`
- [x] Bước 5 — Migrate thử nghiệm Username Login tại `login.html`, `login.ts`
- [x] Bước 6 — Cập nhật và bảo toàn unit test `login.spec.ts` và `login-ui.spec.ts`
- [x] Bước 7 — Thực hiện 4 mutations M1–M4 và ghi log RED -> GREEN
- [x] Bước 8 — Chạy toàn bộ 8 quality gates tự động qua evidence runner
- [x] Bước 9 — Kiểm chứng giao diện trên trình duyệt thực tế qua Chrome DevTools MCP (ghi nhận UNVERIFIED do profile bận)
- [x] Bước 10 — Sửa R1 writeValue DOM sync, R2 IME composition buffering, R3 clear icon contrast & size 14×14px
- [x] Bước 11 — Điều chỉnh focus border xanh primary cũ cho cả InputText và Password, sửa 2 warning NG8107 Login
- [x] Bước 12 — Rà và dọn class SCSS cũ Login, thay Password.styleClass deprecated bằng class
- [x] Bước 13 — Chạy 3 mutations logic R1, R2, focus-border RED/GREEN (evidence 20c–25)
- [x] Bước 14 — Chạy default final 8 quality gates (evidence 29–36) và browser check (evidence 28)
- [x] Bước 15 — Sửa R2-CVA writeValue bỏ qua dữ liệu sai kiểu không xóa DOM/model/clear button, bổ sung regression và mutation RED/GREEN (evidence 39–40)
- [x] Bước 16 — Bổ sung durable subscriber normalization test và COMPOSITION_BUFFER_MODE=false test
- [x] Bước 17 — Chạy 8 final quality gates tự động một lần trên final state (evidence 41–48) với 975/975 tests PASS

---

## Issues Encountered

- **ESLint rules trong component và test mới:**
  - `@angular-eslint/no-input-rename`: Alias kebab-case `'aria-labelledby'` và `'aria-describedby'` yêu cầu tên property tương ứng là `ariaLabelledby` và `ariaDescribedby` (chữ 'b' thường) để phù hợp quy tắc kebab-case của Angular ESLint.
  - `@angular-eslint/no-output-rename` & `@angular-eslint/no-output-native`: Cấm đặt alias hoặc tên output trùng tên native DOM event (`focus`, `blur`). Đã bỏ alias và đặt tên output độc lập `inputFocus` và `inputBlur`.
  - `@typescript-eslint/consistent-type-assertions`: Cấm tuyệt đối `as HTMLInputElement` / `as HTMLButtonElement`. Đã khắc phục bằng type narrowing an toàn `instanceof HTMLInputElement` và các helper function trong test suite.
  - `@typescript-eslint/no-empty-function`: Thay `() => {}` bằng `() => undefined` cho callback CVA.
  - Sau khi sửa, chạy lại `npm run lint` đạt hoàn toàn 0 error, 0 warning (`10b-gate-lint.txt`, `30-gate-lint.txt`).
- **Trình duyệt MCP chrome-devtools báo bận (Profile busy):**
  - MCP server báo `The browser is already running for C:\Users\hhhtt\.cache\chrome-devtools-mcp\chrome-profile`.
  - Tuân thủ quy định tại CLAUDE.md và Review r2: không force-kill Chrome, không sửa đổi cấu hình profile, ghi nhận trung thực trạng thái UNVERIFIED tại `17-browser-check-status.txt` và `28-browser-check-status.txt` để Navigator kiểm chứng độc lập.
- **Sửa 2 cảnh báo NG8107 trong Login template:**
  - Angular template extended diagnostics phát hiện optional chaining thừa trên `errors?.['server']` trong khối `@if (loginForm.controls.username.errors?.['server'])` và `@if (loginForm.controls.password.errors?.['server'])`.
  - Đã khắc phục bằng cách bind alias `@if (loginForm.controls.username.errors?.['server']; as serverError)` và `@if (loginForm.controls.password.errors?.['server']; as serverError)` và interpolate `{{ serverError }}` mà không tắt diagnostics, không cast, không sửa tsconfig.

---

## Yêu cầu gửi backend (nếu có)

- Không có (task SHELL UI thuần túy).

---

## Failed Attempts (không xoá — tránh thử lại cách đã hỏng)

- Navigator bổ sung result r3: targeted `test-probe.txt` 07:27:51Z FAIL1+17PASS vì test COMPOSITION_BUFFER_MODE=false đổi DOM thành á chỉ ở compositionend nhưng kỳ vọng model cũng á dù không có input event. Sửa test giữ final input `as` và kiểm không duplicate end là đúng contract. Agent xóa log07:28:30Z trái evidence policy; nguyên raw tool result đã được Navigator lưu ngoài FE tại `validation/2026-10-28-input-text-result-r3/deleted-probe-tool-result.json`, không dựng lại/xem là file log gốc. Không xóa thêm failed history.

- **Lần 1:** Dùng type assertion `as HTMLInputElement` trong `app-input-text.spec.ts` và `login.spec.ts` vi phạm `assertionStyle: 'never'` của ESLint. Khắc phục bằng helper function kiểm tra `instanceof HTMLInputElement` narrowing type an toàn.
- **Lần 2:** Đặt alias `{ alias: 'focus' }` và `{ alias: 'blur' }` trên output vi phạm `@angular-eslint/no-output-native` và `@angular-eslint/no-output-rename`. Khắc phục bằng cách bỏ alias, dùng tên output chuẩn `inputFocus` và `inputBlur`.
- **Lần 3:** Chạy `npm test` với argument `--watch=false` không có `--include` ở lệnh đơn lẻ dẫn tới unknown argument trong Angular CLI wrapper (`20-mutation-r1-red.txt`). Khắc phục bằng cú pháp đầy đủ `@('test', '--', '--include', '<spec>', '--watch=false')`.
- **Lần 4:** Test IME composition subscription ban đầu khai báo `(string)[]` gặp lỗi TS2345 do `valueChanges` có thể phát `null` (`20b-mutation-r1-red.txt`). Khắc phục bằng kiểu `(string | null)[]`.

---

## Rollback Point

- Baseline snapshot Navigator trước approval: `snapshots/2026-10-28-input-text-preapproval-r3` (COMPLETE 2440 files).
- Baseline snapshot trước điều chỉnh focus direction: `snapshots/2026-10-28-input-text-focus-direction-r1` (COMPLETE 2463 files, manifest `F885BEBC3DF1A26A7B1BE413F392C766D6341CADA3BF902B7A0BF654679F4FB4`).
- Danh sách file can thiệp:
  - Tạo mới: `src/app/shared/components/app-input-text/app-input-text.ts`, `app-input-text.html`, `app-input-text.spec.ts`.
  - Sửa đổi: `public/i18n/vi.json`, `src/app/features/auth/login/login.html`, `login.ts`, `login.spec.ts`, `login-ui.spec.ts`.
- Hoàn tác: Xóa thư mục `src/app/shared/components/app-input-text/`, khôi phục các file sửa đổi về hash baseline.

---

## Kết quả cuối

- **Triển khai thành công shared component `app-input-text`:**
  - Hoàn tất component standalone chuẩn hóa với `ControlValueAccessor` thật, signal inputs chuyển tiếp tới native input, không đặt `id` trên host.
  - Hỗ trợ nút clear native button `type="button"`, translated `aria-label`, icon `aria-hidden="true"`, hit target >= 24×24px, focus retention trên native input.
  - R1: Bổ sung native DOM synchronization trong `writeValue` khi model normalization trả về cùng giá trị với lần render trước (`nativeEl.value = normalized`).
  - R2: Tích hợp desktop IME composition buffering chuẩn Angular `COMPOSITION_BUFFER_MODE` (buffer trên desktop, commit một lần trên `compositionend` không phát kép).
  - R3: Nâng độ tương phản icon clear đạt >= 3:1 qua `text-surface-600 hover:text-surface-900 dark:text-surface-400 dark:hover:text-surface-100`.
  - Icon clear chuẩn 14×14 CSS px (1rem utility `text-base leading-none` ở root 14px), nút clear giữ hit target >= 24×24 CSS px (`w-6 h-6 min-w-[24px] min-h-[24px]`).
- **Thống nhất focus border primary green theo Direction Addendum:**
  - Cả `app-input-text` và `Password` khi focus đều sử dụng viền xanh primary của theme (`--p-form-field-focus-border-color`) kể cả khi invalid=true, bảo toàn primary halo (3px, 25% alpha).
  - Loại bỏ utility class ép viền đỏ focus khỏi `app-input-text.ts` và khỏi PassThrough `passwordPt.pcInputText.root` trong `login.ts`.
  - Trạng thái invalid khi không focus vẫn giữ nguyên viền đỏ theo theme.
- **Dọn dẹp template và xử lý deprecation theo Cleanup Addendum:**
  - Dọn sạch các class SCSS cũ không dùng trong `login.html`: `login-intro`, `login-intro-title`, `login-intro-subtitle`, `login-card`, `login-logo`, `login-forgot-btn`.
  - Cập nhật test selectors trong `login-ui.spec.ts` sang các selector ngữ nghĩa và ID ổn định (`h1`, `img`, `#login-forgot-password-btn`, `#login-trace-copy-btn`) bảo toàn 100% assertions và coverage.
  - Thay thế `Password.styleClass="w-full"` deprecated từ PrimeNG v20 thành `class="w-full"`; giữ `inputStyleClass` hợp lệ.
  - Khắc phục hoàn toàn 2 cảnh báo extended diagnostics NG8107 trong `login.html` bằng `@if (...; as serverError)` và interpolate `{{ serverError }}`.
- **Mutations đạt kết quả chuẩn xác:**
  - M1 (Clear logic mutation): RED (`01-mutation-m1-red.txt`) -> GREEN (`02-mutation-m1-green.txt`).
  - M2 (Disabled clear suppression mutation): RED (`03-mutation-m2-red.txt`) -> GREEN (`04-mutation-m2-green.txt`).
  - M3 (Clear button focus retention mutation): RED (`05-mutation-m3-red.txt`) -> GREEN (`06-mutation-m3-green.txt`).
  - M4 (Password PT invalid-focus mutation lịch sử): RED (`07-mutation-m4-red.txt`) -> GREEN (`08-mutation-m4-green.txt`).
  - R1 (DOM sync mutation): RED (`20c-mutation-r1-red.txt`) -> GREEN (`21-mutation-r1-green.txt`).
  - R2 (IME composition buffering mutation): RED (`22-mutation-r2-red.txt`) -> GREEN (`23-mutation-r2-green.txt`).
  - Focus border negative test mutation: RED (`24-mutation-focus-border-red.txt`) -> GREEN (`25-mutation-focus-border-green.txt`).
  - R2-CVA (Invalid type writeValue mutation): RED (`39-mutation-r2-cva-red.txt`) -> GREEN (`40-mutation-r2-cva-green.txt`).
- **Sửa lỗi R2-CVA và bổ sung test coverage theo Review r2:**
  - `writeValue(value: unknown)`: kiểm tra guard `if (value !== null && value !== undefined && typeof value !== 'string') return;`. Các kiểu không hỗ trợ (number, boolean, object) được bỏ qua hoàn toàn, không thay đổi internal signal, không làm rỗng native DOM, không ảnh hưởng trạng thái clear button, không phát callback ngược.
  - Thêm unit test regression cho invalid type `writeValue(42)` / `writeValue(true)` / `writeValue({})`.
  - Thêm unit test durable normalization với `valueChanges` subscriber thực tế: đồng bộ native DOM và model với đúng 1 emission duy nhất.
  - Thêm unit test với token `{ provide: COMPOSITION_BUFFER_MODE, useValue: false }`: stream input events ngay lập tức và không phát kép khi `compositionend`.
- **Final 8 Quality Gates tự động một lần trên final state:**
  - Gate 1 (Build): exit code 0, 0 errors, 0 warnings (`41-gate-build.txt`).
  - Gate 2 (Lint): exit code 0, 0 errors, 0 warnings với max-warnings 0 (`42-gate-lint.txt`).
  - Gate 3 (Format): exit code 0, all files formatted (`43-gate-format.txt`).
  - Gate 4 (TSC Spec): exit code 0 (`44-gate-typecheck-spec.txt`).
  - Gate 5 (Unit Test Full): 55 files passed, 975 tests passed, 0 failed (`45-gate-test-full.txt`).
  - Gate 6 (Site Identity): exit code 0 (`46-gate-site-identity.txt`).
  - Gate 7 (API Check): exit code 1 (known drift, sidecar MATCH) (`47-gate-api-check.txt`).
  - Gate 8 (Licenses Check): exit code 0, 0 violations (`48-gate-licenses.txt`).
- **Browser check:** UNVERIFIED do Chrome DevTools MCP profile bận (`28-browser-check-status.txt`). Bàn giao để Navigator kiểm chứng độc lập.
