# [T-20261024-shared-app-filter]: Xây dựng shared component app-filter và filter model dùng chung theo cấu hình (r5 — Delta Plan: Chỉ sửa Focus R3 & Regression/Proof R4 trên đường dẫn/class hiện hành; chuyển Refactor sang task riêng)

**Status:** DONE
(Đợt 3 — Triển khai gộp R3–R4 và bổ sung R4 regression/proof Navigator review r4 hoàn tất: cancellation/cleanup, counts-draft khi khóa, exact native selection counts, M7 post-init separation; dừng ở REVIEW, bàn giao Navigator nghiệm thu; agent không tick DoD/AC/DONE)
**Loại:** SHELL
**Spec:** không cần — SHELL
**Session:** 2026-10-24 16:04 +07:00
**Session:** 2026-10-24 16:30 +07:00
**Session:** 2026-10-24 16:41 +07:00
**Session:** 2026-10-24 17:21 +07:00
**Session:** 2026-10-24 18:02 +07:00
**Session:** 2026-10-24 18:26 +07:00
**Session:** 2026-10-24 19:19 +07:00
**Session:** 2026-10-24 20:15 +07:00
**Session:** 2026-10-25 06:56 +07:00
**Session:** 2026-10-25 07:05 +07:00
**Session:** 2026-10-25 07:12 +07:00
**Session:** 2026-10-25 11:22 +07:00
**Session:** 2026-10-25 14:02 +07:00

## Intent (WHAT + WHY, không phải HOW)

- **WHAT:**
  1. Xây dựng model cấu hình bộ lọc UI dùng chung (`FilterField`, `FilterValues`, `FilterOption`) dựa trên TypeScript discriminated union theo 7 kiểu dữ liệu: `text`, `number`, `select`, `multi-select`, `date`, `date-range`, `boolean`.
     - Phân định rõ mức độ bảo đảm kiểu: ràng buộc compile-time cho khai báo schema/defaults/options, đi kèm bộ tiện ích kiểm tra và chuẩn hóa runtime (`normalizeFilterValues`) cho dữ liệu ngoài (query params/storage/parent state) để loại trừ sai lệch kiểu, ngày không hợp lệ hoặc trùng khóa.
     - Phân biệt rõ string ID và number ID trong `FilterOption`, tuyệt đối không ép kiểu tự động (coercion), không dùng `any`, không ép kiểu `as`, không non-null assertion `!`.
     - Ngày theo lịch tuân thủ hợp đồng công khai chuẩn chuỗi `YYYY-MM-DD` theo giờ địa phương, không tự ý chuyển đổi sang UTC.
     - Boolean tri-state dùng PrimeNG `Select` (3 trạng thái: Tất cả (`null`) / Có (`true`) / Không (`false`)), không dùng Checkbox/ToggleSwitch nhị phân vì làm mất giá trị `null` (không lọc).
  2. Bổ sung tính năng Sắp xếp tùy chọn (Optional Sorting) qua hợp đồng tách bạch:
     - Định nghĩa model `FilterSort`: gồm `sortBy: string` (bắt buộc là `key` của một trường hiện hành trong `fields`) và `sortType: 'ASC' | 'DESC'`.
     - Trạng thái không có sắp xếp (`null`) là trạng thái hợp lệ tuyệt đối; không tự động gán sắp xếp mặc định khi người dùng không chọn.
     - Giao diện người dùng (UI): Thêm nút "Sắp xếp" (`p-button`, `type="button"`, severity="secondary", outlined="true", icon="pi pi-sort-alt") mở PrimeNG Popover (`p-popover`). Bên trong popover cho phép:
       - Chọn trường cần sắp xếp từ toàn bộ danh sách `fields` hiện hành qua `labelKey` (bản dịch i18n).
       - Chọn chiều sắp xếp Tăng dần (`ASC`) hoặc Giảm dần (`DESC`).
       - Nút "Bỏ sắp xếp" (Clear sort) để đưa về trạng thái `null`.
     - Tách bạch hợp đồng, chống đụng độ khóa (Key Collision): Tuyệt đối không nhét `sortBy` và `sortType` vào dictionary `FilterValues`. `FilterValues` giữ nguyên bản chất là từ điển giá trị các trường lọc (`Record<string, FilterFieldValue>`), tách biệt hoàn toàn với đối tượng `FilterSort | null`.
     - Quy tắc Draft và Apply: Các thay đổi sắp xếp trong popover cập nhật trạng thái nháp (`draftSort`) và phát sự kiện `valuesChange`, nhưng **tuyệt đối không tự động kích hoạt `filterApply`** ("draft change không tự Apply"). Chỉ khi người dùng bấm "Áp dụng" (hoặc submit form hợp lệ), `filterApply` mới phát ra payload thống nhất chứa cả `{ values, sort }`.
     - Đặt lại (Reset): Khi người dùng bấm "Đặt lại", cả `values` và `sort` đều được khôi phục về baseline ban đầu (`initialValues` và `initialSort`), phát sự kiện `filterReset` và `valuesChange` với các bản sao độc lập (independent deep clone).
  3. Xây dựng standalone shared component `Filter` (`app-filter`) đặt tại `src/app/shared/filter/`:
     - **Inputs:** `fields` (danh sách cấu hình các trường lọc), `initialValues` (giá trị khởi tạo hoặc khôi phục từ ngoài), `initialSort` (trạng thái sắp xếp ban đầu, tùy chọn), `loading` (trạng thái đang xử lý), `disabled` (vô hiệu hóa toàn bộ bộ lọc).
     - **Outputs:** Dùng `output()` của Angular:
       - `valuesChange`: phát payload `{ values: FilterValues, valid: boolean, dirty: boolean, sort: FilterSort | null }` mỗi khi người dùng thay đổi giá trị lọc hoặc trạng thái sắp xếp nháp.
       - `filterApply`: chỉ phát khi người dùng chủ động nhấn nút "Áp dụng" hoặc submit hợp lệ, mang payload `{ values: FilterValues, sort: FilterSort | null }`.
       - `filterReset`: phát khi người dùng bấm "Đặt lại", mang payload `{ values: FilterValues, sort: FilterSort | null }` đã khôi phục về baseline.
     - **Hành vi cốt lõi & Giải quyết triệt để R1–R4 từ Navigator Review r1:**
       - **R1 (Single submit & overlay isolation):** Thống nhất một đường dẫn submit duy nhất qua form; Enter trong input text/number chỉ kích hoạt đúng 1 lần `filterApply` (Apply count 0 -> 1 thay vì 0 -> 2); cách ly toàn bộ sự kiện phím Enter/Space từ các overlay PrimeNG (Select, MultiSelect, DatePicker, Popover) để việc chọn option / ngày không kích hoạt form Apply ngoài ý muốn.
       - **R2 (Reconciliation & independent reset payload):**
         - Khi cùng một `key` thay đổi `type`: theo dõi kiểu cũ, chuyển đổi giá trị nháp qua ranh giới công khai, chuẩn hóa sang internal adapter của kiểu mới, bảo toàn dirty/touched, không phát emit giả.
         - Khi thêm trường mới lúc form đang dirty: kiểm tra sự hiện diện của key trong `initialValues` hiện hành trước khi fallback về `defaultValue`. Dọn dẹp các option dropdown bị mất hiệu lực.
         - Nhân bản độc lập (`deepCloneValues` + `cloneFilterSort` riêng biệt) cho `filterReset` và `valuesChange` để việc thay đổi dữ liệu ở một subscriber không ảnh hưởng tới subscriber khác hay trạng thái nội bộ.
       - **R3 (Native a11y & semantic tokens):**
         - Truyền thuộc tính trợ năng native ARIA (`aria-describedby`, `aria-invalid`) tới tận phần tử `<input>` native (đặc biệt là `p-inputnumber input`) thông qua PassThrough (`pt`).
         - Thay thế các class màu cố định (`text-red-500`) bằng token ngữ nghĩa (`text-[var(--p-message-error-color)]`).
         - Sửa độ tương phản cho 3 bảng JSON inspection tại Demo trong chế độ Dark mode, bảo đảm dễ đọc và tuân thủ semantic tokens.
       - **R4 (Typed forms & negative compile-time checks):**
         - Định kiểu chặt chẽ cho `FormGroup<Record<string, FormControl<FilterControlValue>>>`, loại bỏ hoàn toàn `AbstractControl` ngầm định `any`.
         - Bổ sung kiểm chứng compile-time negative types thực sự qua `npx tsc --noEmit -p tsconfig.spec.json` với fixture chứa `@ts-expect-error` cho các cấu hình sai kiểu, sai options hoặc sai defaultValue.
  4. Minh họa trực quan toàn diện bộ lọc với đầy đủ 7 kiểu dữ liệu và tính năng sắp xếp tại trang `/demo` hiện có (`src/app/features/demo/`), tích hợp hiển thị trạng thái phát sự kiện (`valuesChange`, `filterApply`, `filterReset`) và các công tắc kiểm thử `loading`/`disabled`.
- **WHY:**
  - Ứng dụng HQSCare Web sắp tới cần phục vụ nhiều màn hình danh sách nghiệp vụ (quản lý người dùng, quản trị nhà vườn, quản lý lô thu hoạch, nhật ký canh tác...). Mỗi màn hình đều cần bộ lọc tìm kiếm với các tiêu chí đa dạng nhưng có chung quy tắc tương tác (áp dụng, đặt lại, validate dữ liệu, định dạng ngày chuẩn lịch).
  - Việc xây dựng một shared component `app-filter` cấu hình theo model giúp tái sử dụng mã nguồn tối đa, nhất quán trải nghiệm người dùng (UX) trên toàn hệ thống, tách biệt hoàn toàn tầng hiển thị và điều khiển UI với logic gọi API cụ thể, tuân thủ nghiêm ngặt ranh giới kiến trúc: tầng `shared` độc lập, không phụ thuộc vào `@api/*`, `@core/*`, `@features/*`, hay `@layout/*`.
  - Giữ vững toàn bộ ranh giới và kết quả đã nghiệm thu: layout sidebar/topbar (`AppLayout`) giữ nguyên 100% DONE; không tạo route mới, không cài package mới, không tạo mock API hay can thiệp vào auth/routing.

## Definition of Done của task

- [x] **Filter Model & Type Safety (R1):**
  - Định nghĩa discriminated union `FilterField` theo thuộc tính `type`: `'text' | 'number' | 'select' | 'multi-select' | 'date' | 'date-range' | 'boolean'`.
  - `BaseFilterField`: gồm `key` (chuỗi duy nhất), `labelKey`, `placeholderKey?`, `disabled?`, `required?`, `gridColSpan?`.
  - Mỗi kiểu trường có cấu hình kiểu dữ liệu chặt chẽ tương ứng, không dùng `any`:
    - `text`: giá trị `string | null`, `defaultValue?: string | null`, tùy chọn `minLength`, `maxLength`. Empty chuẩn là `null` (chuỗi rỗng trim thành `null`).
    - `number`: giá trị `number | null`, `defaultValue?: number | null`, tùy chọn `min`, `max`, `step` (UI spin increment, mặc định 1), `integerOnly?` (validator kiểm tra số nguyên), `useGrouping`. Empty chuẩn là `null`.
    - `select`: giá trị `string | number | null`, `defaultValue?: string | number | null`, danh sách `options: readonly FilterOption<string | number>[]`, tùy chọn `showClear`. Empty chuẩn là `null`. String ID khác number ID, không coercion.
    - `multi-select`: giá trị `readonly (string | number)[]`, `defaultValue?: readonly (string | number)[]`, danh sách `options: readonly FilterOption<string | number>[]`, tùy chọn `showClear`, `maxSelectedLabels`. Empty chuẩn là `[]`.
    - `date`: giá trị `string | null` định dạng `YYYY-MM-DD`, `defaultValue?: string | null`, tùy chọn `minDate`, `maxDate`, `showClear`. Empty chuẩn là `null`.
    - `date-range`: giá trị `readonly [string | null, string | null] | null` định dạng `YYYY-MM-DD`, `defaultValue?: readonly [string | null, string | null] | null`, tùy chọn `minDate`, `maxDate`, `showClear`, `allowPartial` (mặc định: `false`). Empty chuẩn là `null`.
    - `boolean`: giá trị `boolean | null` (tri-state hỗ trợ lọc "Tất cả" khi null), điều khiển bằng `Select` với 3 tùy chọn: Tất cả (`null`) / Có (`true`) / Không (`false`). Bỏ tùy chọn Checkbox/ToggleSwitch nhị phân vì làm mất trạng thái `null` (không lọc). Empty chuẩn là `null`.
  - `FilterOption<T = string | number>`: gồm `labelKey: string`, `value: T`, `disabled?: boolean`.
  - Giá trị `FilterValues` được định kiểu `Record<string, FilterFieldValue>`, trong đó `FilterFieldValue` là union các kiểu giá trị cụ thể, tuyệt đối không dùng `any` hay cast kiểu `as`.
  - Cung cấp tiện ích kiểm tra và chuẩn hóa runtime `normalizeFilterValues(fields, rawValues)`: ném lỗi nếu trùng `key` trong `fields`; validate ngày calendar thực tế; loại bỏ/chuẩn hóa dữ liệu sai kiểu từ ngoài.
- [x] **Sắp xếp Tùy chọn (Optional Sort) & Tách bạch Hợp đồng (Phần mới):**
  - Khai báo model `FilterSort`:
    - `export type SortDirection = 'ASC' | 'DESC';`
    - `export interface FilterSort { readonly sortBy: string; readonly sortType: SortDirection; }`
  - `sortBy` bắt buộc là `key` của một field hiện hành trong danh sách `fields`.
  - Trạng thái không có sắp xếp (`null`) là trạng thái hợp lệ tuyệt đối; không tự động sort mặc định khi người dùng không chọn.
  - Hợp đồng inputs & outputs thống nhất:
    - Input: `initialSort = input<FilterSort | null | undefined>(null)`.
    - Outputs:
      - `valuesChange = output<FilterChangePayload>()`: payload `{ values: FilterValues, valid: boolean, dirty: boolean, sort: FilterSort | null }`.
      - `filterApply = output<FilterApplyPayload>()`: payload `{ values: FilterValues, sort: FilterSort | null }`.
      - `filterReset = output<FilterResetPayload>()`: payload `{ values: FilterValues, sort: FilterSort | null }`.
    - Tuyệt đối không nhồi `sortBy` / `sortType` vào dictionary `FilterValues` để loại trừ triệt để nguy cơ trùng lặp khóa (key collision) với các trường lọc.
  - Giao diện người dùng Popover:
    - Nút "Sắp xếp" (`p-button`, `type="button"`, severity="secondary", `[outlined]="true"`, `icon="pi pi-sort-alt"`) mở `<p-popover #sortPopover>`.
    - Trong popover:
      - Dropdown `<p-select>` chọn field từ toàn bộ `fields` hiện hành (hiển thị `labelKey` dịch i18n, value là `field.key`).
      - Dropdown `<p-select>` chọn chiều: Tăng dần (`ASC`) hoặc Giảm dần (`DESC`).
      - Nút "Bỏ sắp xếp": xóa `draftSort` về `null`.
    - Thay đổi sort trong popover cập nhật `draftSort`, đánh dấu form dirty, phát `valuesChange` (với `sort: draftSort`), nhưng **KHÔNG tự động kích hoạt `filterApply`** ("draft change không tự Apply").
    - Nhấn "Áp dụng" (Apply) hoặc submit Enter hợp lệ: phát `filterApply` với cả `{ values, sort }`.
    - Nhấn "Đặt lại" (Reset): khôi phục cả values và sort về baseline (`initialValues` và `initialSort`), phát `filterReset` và `valuesChange` với các bản sao độc lập (independent deep clone).
    - Dung hòa khi `fields` thay đổi: nếu field đang chọn trong `draftSort.sortBy` bị gỡ khỏi `fields`, tự động làm sạch `draftSort` về `null` mà không phát emit giả.
    - Loading & Disabled: khi `loading()` hoặc `disabled()` là true, nút Sắp xếp bị vô hiệu hóa; nếu popover đang mở thì đóng ngay.
    - A11y & Phím: nút Popover là `type="button"`; phím Enter/Space trong Popover không kích hoạt form submit (`filterApply`); phím Escape đóng popover.
    - i18n: đầy đủ các key `common.filter.sort.*` tại cả `vi.json` và `en.json`.
- [x] **Chỉ submit một lần & Cách ly sự kiện bàn phím Overlay (Giải quyết R1):**
  - Thống nhất một đường dẫn submit duy nhất qua form: `<form (ngSubmit)="onApply($event)">`.
  - Enter trong input text/number chỉ kích hoạt đúng 1 lần `filterApply` (Apply count 0 -> 1, loại bỏ hoàn toàn lỗi đếm count 0 -> 2).
  - Ngăn chặn triệt để sự kiện Enter từ các overlay PrimeNG (Select, MultiSelect, DatePicker, Popover) kích hoạt submit ngoài ý muốn khi người dùng chỉ muốn chọn option hoặc ngày (Apply count không tăng khi chọn option).
  - Bổ sung regression unit tests native thực cho Enter submit và Select option Enter, assert count trước và sau.
- [x] **Dung hòa Type/Fields & Nhân bản Reset Payload độc lập (Giải quyết R2):**
  - Cùng key đổi type: theo dõi `previousFieldTypes`, chuyển đổi draft value qua ranh giới công khai sang adapter mới, chuẩn hóa theo type mới, giữ dirty/touched, không phát emit giả; kiểm thử chuyển đổi bao gồm cả date <-> non-date.
  - Thêm field lúc dirty: kiểm tra sự hiện diện của key trong `initialValues` hiện hành qua `hasOwnProperty` trước khi fallback về `defaultValue`; dọn dẹp các option dropdown bị mất hiệu lực; giữ nguyên draft khi thêm field.
  - Độc lập payload khi Reset: `filterReset` và `valuesChange` phát 2 bản sao độc lập (`deepCloneValues` và `cloneFilterSort` riêng biệt); kiểm thử mutate mảng/tuple của payload phát ra chứng minh không làm biến đổi payload kia hoặc form state nội bộ.
- [x] **Trợ năng Native ARIA & Màu Ngữ nghĩa Semantic Tokens (Giải quyết R3):**
  - Truyền thuộc tính `aria-describedby` và `aria-invalid` tới tận phần tử `<input>` native của `p-inputnumber` thông qua PrimeNG PassThrough (`pt`).
  - Thay thế các class màu cứng như `text-red-500` bằng semantic token `text-[var(--p-message-error-color)]`, đảm bảo thông báo lỗi dễ đọc ở font size chuẩn.
  - Sửa các bảng JSON inspection tại Demo trên nền Dark mode sử dụng semantic tokens (`bg-[var(--p-surface-100)] dark:bg-[var(--p-surface-800)] text-[var(--p-text-color)]`), đảm bảo tương phản rõ ràng ở cả Light và Dark mode.
- [x] **Typed Reactive Forms & Compile-time Negative Type Verification (Giải quyết R4):**
  - Định kiểu chặt chẽ cho form: `FormGroup<Record<string, FormControl<FilterControlValue>>>` với `FilterControlValue` union đầy đủ, loại bỏ hoàn toàn `AbstractControl` ngầm định `any`.
  - Kiểm chứng compile-time negative types thực sự qua `npx tsc --noEmit -p tsconfig.spec.json` với fixture kiểm tra compile error cho sai config / options / default value.
  - Hoàn thiện bản đồ Mutation testing M1–M9 chi tiết, ghi nhận kết quả và failed attempts trung thực.
- [x] **Xử lý ngày lịch YYYY-MM-DD & Không chuyển UTC (R2):**
  - Xây dựng tiện ích thuần xử lý ngày lịch `filter-date.util.ts`:
    - Chuyển từ PrimeNG DatePicker `Date` sang chuỗi `YYYY-MM-DD` hoàn toàn dựa trên giờ địa phương (`getFullYear()`, `getMonth() + 1`, `getDate()`), đệm `0` chuẩn 2 chữ số.
    - Tuyệt đối không dùng `toISOString()`, `toUTCString()` hay các phương thức UTC làm lệch ngày lịch đối với các múi giờ khác UTC (như Việt Nam `+0700`).
    - Chuyển từ chuỗi `YYYY-MM-DD` sang `Date` khởi tạo theo `new Date(year, monthIndex, day, 0, 0, 0, 0)` giờ địa phương, kiểm tra tính hợp lệ của ngày lịch thực tế (từ chối ngày không tồn tại như 31/02).
- [x] **Quy tắc Nạp ban đầu, Đặt lại & Validation (R2):**
  - **Quy tắc hiện diện của key (Key Presence):**
    - Xác định giá trị áp dụng bằng cách kiểm tra sự hiện diện của key trong `initialValues` (`Object.prototype.hasOwnProperty.call(initialValues, key)`).
    - Nếu key có mặt trong `initialValues`: giữ nguyên giá trị đó (kể cả khi là `null`, `false`, `0`, hoặc chuỗi rỗng), tuyệt đối không để fallback `defaultValue` ghi đè `null` có chủ đích của parent.
    - Nếu key không có mặt trong `initialValues`: mới lấy `field.defaultValue` nếu được định nghĩa.
    - Nếu cả hai đều không có: dùng giá trị empty chuẩn của loại trường tương ứng.
  - **Reset Form:**
    - Khôi phục form về đúng baseline giá trị ban đầu xác định theo quy tắc trên.
    - Không hardcode `valid: true`: đánh giá tính hợp lệ thực tế `const valid = this.form.valid`.
    - Đánh dấu form `pristine` và `untouched`.
    - Thứ tự emit: phát `filterReset.emit(clonedResetValues)` trước, sau đó phát `valuesChange.emit({ values: clonedResetValues, valid, dirty: false })`. Đúng một lần mỗi output. Không phát `filterApply`.
    - Toàn bộ payload emit ra ngoài đều là bản sao bất biến (defensive clone), không để parent hay component mutate chéo dữ liệu.
  - **Validation chặt chẽ theo loại:**
    - `boolean`: `false` là giá trị có mặt hợp lệ; validator `required` chỉ báo lỗi khi `value === null || value === undefined`.
    - `number`: `0` là giá trị có mặt hợp lệ; validator `required` chỉ báo lỗi khi không phải số hoặc NaN; hỗ trợ `min`, `max`, `integerOnly`.
    - `text`: `required` kiểm tra chuỗi không rỗng sau trim; hỗ trợ `minLength`, `maxLength`.
    - `select`: `required` kiểm tra `value !== null && value !== undefined && value !== ''`.
    - `multi-select`: `required` kiểm tra mảng có độ dài > 0.
    - `date`: `required` kiểm tra có ngày hợp lệ; kiểm tra biên `minDate`, `maxDate`.
    - `date-range`:
      - Khi `allowPartial === false` (mặc định): nếu người dùng chỉ chọn một mốc ngày (ví dụ chỉ chọn ngày bắt đầu `[YYYY-MM-DD, null]`), trường bị đánh dấu `invalid` với lỗi `partialDateRange: true`. Dải ngày chỉ hợp lệ khi cả 2 mốc đều có giá trị hoặc cả 2 mốc đều trống (`null`).
      - Khi `allowPartial === true`: cho phép chọn mốc dở `[YYYY-MM-DD, null]` hoặc `[null, YYYY-MM-DD]`.
      - Tự động kiểm tra điều kiện `from <= to` và biên `minDate`/`maxDate`.
    - Hiển thị thông báo lỗi rõ ràng dưới trường điều khiển khi trường `invalid && (touched || dirty)`.
    - Khi người dùng nhấn nút "Áp dụng": nếu form không hợp lệ, tự động đánh dấu `markAllAsTouched()` để hiển thị toàn bộ lỗi, và **không phát emit `filterApply`**.
- [x] **Thứ tự và số lần phát sự kiện & Trạng thái Disabled / Loading (R2):**
  - **Khởi tạo (Init):** Tuyệt đối không phát `valuesChange`, `filterApply`, hay `filterReset` (`0` emit).
  - **Thay đổi giá trị nháp (Draft Change):** Mỗi thao tác nhập liệu của người dùng phát duy nhất một lần `valuesChange({ values, valid, dirty: true })`. Không phát `filterApply`.
  - **Nhấn "Áp dụng" (Apply):** Chỉ khi form hợp lệ (`valid === true`), phát duy nhất một lần `filterApply(values)`. Nếu form không hợp lệ, không phát.
  - **Phím Enter:** Hỗ trợ phím `Enter` trong ô input để kích hoạt submit tương đương nút Áp dụng; tuy nhiên khi người dùng đang mở overlay PrimeNG (Select hoặc DatePicker) và bấm Enter để chọn mục, phải ngăn không kích hoạt `onApply()` đồng thời.
  - **Trạng thái Disabled & Loading:**
    - Khi `disabled === true` hoặc `loading === true`: các handler `onApply`, `onReset`, và Enter submit bị chặn hoàn toàn.
    - Nút "Áp dụng" hiển thị spinner khi `loading === true`.
    - Gọi `form.disable({ emitEvent: false })` / `form.enable({ emitEvent: false })` để không phát sinh event giả khi toggle trạng thái.
    - Thu hoạch giá trị xuất ra ngoài bằng `this.form.getRawValue()` để không làm mất các trường đang bị disabled (tránh nhược điểm của `form.value` trong Angular).
- [x] **Bảng quy tắc dung hòa (Reconciliation Matrix) khi Inputs / Options thay đổi (R3):**
  - Tuân thủ bảng quy tắc dung hòa chi tiết trong Execution Plan:
    - Khi `fields` hoặc `options` chỉ thay đổi tham chiếu hoặc khi chuyển đổi ngôn ngữ: giữ nguyên giá trị nháp, dirty, touched; không reset form, không phát emit.
    - Khi thêm trường: tạo `FormControl` mới với giá trị khởi tạo; không emit.
    - Khi bớt trường: gỡ `FormControl` tương ứng; không emit.
    - Khi `options` của dropdown nạp xong bất đồng bộ: giữ nguyên giá trị nếu ID đang chọn tồn tại trong danh sách mới; nếu ID không còn tồn tại trong options mới đã nạp, xóa trắng giá trị trường đó về `null`.
    - Khi `initialValues` thay đổi từ ngoài: nếu form đang `pristine`, cập nhật form theo baseline mới với `{ emitEvent: false }` và không emit; nếu form đang `dirty`, bảo toàn giá trị nháp của người dùng và chỉ cập nhật baseline cho lần Reset tiếp theo.
    - Quản lý hủy subscription an toàn bằng `takeUntilDestroyed(this.destroyRef)`, đảm bảo không nhân bản subscription khi cập nhật nhiều lần.
- [x] **Đa ngôn ngữ i18n & Trợ năng A11y (R2, R6):**
  - Tất cả nhãn, placeholder, nút hành động và thông báo validation đều sử dụng key i18n qua `TranslatePipe` / `TranslateService`.
  - Bổ sung đồng bộ các key mới tại cả `public/i18n/vi.json` và `public/i18n/en.json`, bảo đảm test parity `i18n-parity.spec.ts` 100% PASS.
  - Trợ năng WCAG AA:
    - Mỗi instance của `app-filter` sinh một `instanceId` duy nhất (ví dụ qua counter tĩnh), bảo đảm ID HTML dạng `filter-${instanceId}-${key}` không bao giờ trùng lặp kể cả khi có 2 bộ lọc trên cùng một trang.
    - Mỗi control có `<label [for]>` trỏ thẳng vào native interactive element (`<input>`, `<p-select [inputId]>`, `<p-datepicker [inputId]>`).
    - Các trường lỗi có `[attr.aria-invalid]="true"` và `[attr.aria-describedby]="errorId"`.
    - Thông báo lỗi validation có `role="alert"`.
    - Phím Tab di chuyển tuần tự hợp lý; phím Escape đóng overlay DatePicker/Select của PrimeNG mà không ảnh hưởng form.
- [x] **Bố cục Responsive & Tuân thủ Thiết kế (R7):**
  - Bố cục responsive dạng lưới Tailwind CSS: `grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4`.
  - Hàng nút hành động căn phải linh hoạt (`flex justify-end gap-3`), trên màn hình nhỏ di động (320px, 375px) tự động co giãn vừa vặn không tràn ngang.
  - Tuân thủ nghiêm ngặt quy tắc style: không `::ng-deep`, không inline `style="..."`, không màu palette cứng Tailwind, sử dụng token PrimeNG (`bg-surface-0`, `border-surface`, `text-color`, `text-muted-color`, `p-button`).
- [x] **Minh họa Showcase trên `/demo` (R8):**
  - Bổ sung Mục 9 tại `/demo` trình diễn đầy đủ 7 kiểu trường lọc với dữ liệu mẫu mang ngữ cảnh nông nghiệp HQSCare (mã lô, sản lượng tối thiểu, trạng thái, khu vực vườn, ngày kiểm định, khoảng ngày thu hoạch, giám sát cảm biến).
  - Hiển thị trực quan dữ liệu sự kiện phát ra: khối JSON của `valuesChange`, `filterApply`, `filterReset`.
  - Bổ sung 2 công tắc để thử nghiệm trạng thái `loading` và `disabled` ngay trên giao diện.
  - Bảo toàn 100% các mục demo hiện có và không gây hồi quy kiểm thử của Demo.
- [x] **DoD chung trong `AGENTS.md`:**
  - Build 0 error, 0 warning; `npm run lint` và `npm run format:check` sạch trên toàn bộ code viết tay.
  - `npm test -- --watch=false` đạt 100% PASS; có kiểm chứng Mutation testing (7 kịch bản RED -> restore byte-exact -> GREEN) cho các nhánh nghiệp vụ của Filter.
  - `npm run api:check` báo cáo trung thực known contract drift hiện hành (FE `25455780...` / BE `5A3E1710...`, exit 1); `npm run check:licenses` đạt chuẩn 723 packages.
  - Kiểm chứng giao diện trên trình duyệt thật (Chrome DevTools) tại `/demo` ở desktop và mobile, ghi log trung thực.
  - Dừng ở trạng thái `REVIEW`, không tự ý tick DoD/AC và không tự đặt `DONE`.

## Execution Plan — chờ duyệt trước khi code

Rule đã đọc:
- `.rules/angular.md`: Component standalone zoneless OnPush, typed Reactive Forms, JSDoc tiếng Anh cho hàm viết tay, field inject context, quy ước đặt tên style guide 2025 (`filter.ts`, class `Filter`, selector `app-filter`).
- `.rules/styling.md`: PrimeNG 21 + Tailwind v4 + SCSS, token `--p-*`, typography Inter 14px, không `::ng-deep`, PassThrough (`pt`), touch target >= 44px, không palette cứng.
- `.rules/i18n.md`: Ngôn ngữ vi/en, key parity giữa `vi.json` và `en.json`, `TranslatePipe`, interpolation `{{ min }}`, không hardcode text UI.
- `.rules/testing.md`: Vitest 4, `@angular/build:unit-test`, zoneless `await fixture.whenStable()`, mutation RED -> restore -> GREEN, evidence logging qua `run-evidence.ps1`.
- `AGENTS.md`, `CLAUDE.md`, ADR-FE-001, ADR-FE-004, ADR-FE-005, ADR-FE-007.

Component PrimeNG đã tra cứu MCP & mã nguồn `.d.ts` v21:
- `InputText` (`primeng/inputtext`): directive `[pInputText]`, sử dụng cho trường `text`.
- `InputNumber` (`primeng/inputnumber`): component `<p-inputnumber>`, nhận `[min]`, `[max]`, `[step]`, `[useGrouping]`, `[showClear]`, sử dụng cho trường `number`.
- `Select` (`primeng/select`): component `<p-select>`, nhận `[options]`, `optionLabel`, `optionValue`, `[showClear]`, `[placeholder]`, sử dụng cho trường `select` và trường `boolean` tri-state (Tất cả / Có / Không).
- `MultiSelect` (`primeng/multiselect`): component `<p-multiselect>`, nhận `[options]`, `optionLabel`, `optionValue`, `[showClear]`, `[maxSelectedLabels]`, sử dụng cho trường `multi-select`.
- `DatePicker` (`primeng/datepicker`): component `<p-datepicker>`, nhận `dateFormat="dd/mm/yy"`, `[minDate]`, `[maxDate]`, `[showClear]`, `[showIcon]="true"`; khi trường là `date-range` thì cấu hình `selectionMode="range"`, sử dụng cho trường `date` và `date-range`.
- `Popover` (`primeng/popover`): component `<p-popover>`, nhận `[dismissable]="true"`, `[appendTo]="'body'"`, có methods `toggle(event)`, `hide()`, `show()`, template content chứa giao diện cấu hình sắp xếp (dropdown field, dropdown sort direction, nút bỏ sắp xếp).
- `Button` (`primeng/button`): component `<p-button>`, sử dụng cho nút "Áp dụng" (`severity="primary"`, `[loading]="loading()"`, `type="submit"`), nút "Đặt lại" (`severity="secondary"`, `[outlined]="true"`, `type="button"`), và nút "Sắp xếp" (`severity="secondary"`, `[outlined]="true"`, `type="button"`, `icon="pi pi-sort-alt"`).

### Thiết kế Chi tiết R1 — Public Model & Type Sketch (Kèm Sort Optional & Typed Form)

```ts
/**
 * Generic option item for select and multi-select filters.
 */
export interface FilterOption<T extends string | number = string | number> {
  readonly labelKey: string;
  readonly value: T;
  readonly disabled?: boolean;
}

/**
 * Base properties shared across all filter field configurations.
 */
export interface BaseFilterField<TValue> {
  readonly key: string;
  readonly labelKey: string;
  readonly placeholderKey?: string;
  readonly disabled?: boolean;
  readonly required?: boolean;
  readonly defaultValue?: TValue;
}

export interface FilterTextField extends BaseFilterField<string | null> {
  readonly type: 'text';
  readonly minLength?: number;
  readonly maxLength?: number;
}

export interface FilterNumberField extends BaseFilterField<number | null> {
  readonly type: 'number';
  readonly min?: number;
  readonly max?: number;
  readonly step?: number; // UI spin increment for InputNumber buttons
  readonly integerOnly?: boolean; // Validator checking Number.isInteger
  readonly useGrouping?: boolean;
}

export interface FilterSelectField<T extends string | number = string | number>
  extends BaseFilterField<T | null> {
  readonly type: 'select';
  readonly options: readonly FilterOption<T>[];
  readonly showClear?: boolean;
}

export interface FilterMultiSelectField<T extends string | number = string | number>
  extends BaseFilterField<readonly T[]> {
  readonly type: 'multi-select';
  readonly options: readonly FilterOption<T>[];
  readonly showClear?: boolean;
  readonly maxSelectedLabels?: number;
}

export interface FilterDateField extends BaseFilterField<string | null> {
  readonly type: 'date';
  readonly minDate?: string; // YYYY-MM-DD
  readonly maxDate?: string; // YYYY-MM-DD
  readonly showClear?: boolean;
}

export interface FilterDateRangeField
  extends BaseFilterField<readonly [string | null, string | null] | null> {
  readonly type: 'date-range';
  readonly minDate?: string; // YYYY-MM-DD
  readonly maxDate?: string; // YYYY-MM-DD
  readonly showClear?: boolean;
  readonly allowPartial?: boolean; // default: false
}

export interface FilterBooleanField extends BaseFilterField<boolean | null> {
  readonly type: 'boolean';
  readonly trueLabelKey?: string;
  readonly falseLabelKey?: string;
  readonly allLabelKey?: string;
  readonly showClear?: boolean;
}

/**
 * Discriminated union of all supported filter field configurations.
 */
export type FilterField =
  | FilterTextField
  | FilterNumberField
  | FilterSelectField
  | FilterMultiSelectField
  | FilterDateField
  | FilterDateRangeField
  | FilterBooleanField;

/**
 * Primitive and composite values allowed in filter values map.
 */
export type FilterFieldValue =
  | string
  | number
  | readonly (string | number)[]
  | readonly [string | null, string | null]
  | boolean
  | null;

/**
 * Output values dictionary emitted by app-filter.
 * Strictly decoupled from sorting: never contains sortBy or sortType keys.
 */
export type FilterValues = Record<string, FilterFieldValue>;

/**
 * Sorting direction allowed in filter sort configuration.
 */
export type SortDirection = 'ASC' | 'DESC';

/**
 * Filter sorting contract.
 */
export interface FilterSort {
  readonly sortBy: string;
  readonly sortType: SortDirection;
}

/**
 * Composite payload emitted on valuesChange output.
 */
export interface FilterChangePayload {
  readonly values: FilterValues;
  readonly valid: boolean;
  readonly dirty: boolean;
  readonly sort: FilterSort | null;
}

/**
 * Composite payload emitted on filterApply output.
 */
export interface FilterApplyPayload {
  readonly values: FilterValues;
  readonly sort: FilterSort | null;
}

/**
 * Composite payload emitted on filterReset output.
 */
export interface FilterResetPayload {
  readonly values: FilterValues;
  readonly sort: FilterSort | null;
}

/**
 * Internal strongly-typed form control value union (eliminates implicit any from AbstractControl).
 */
export type FilterControlValue =
  | string
  | number
  | boolean
  | readonly (string | number)[]
  | readonly [Date | null, Date | null]
  | Date
  | null;
```

**Mức độ bảo đảm kiểu (Type Safety Guarantees):**
1. **Compile-time checks:**
   - Compiler chặn ngay lập tức nếu khai báo `type: 'number'` nhưng gán `defaultValue: 'abc'` hoặc `defaultValue: true`.
   - `FilterOption` phân biệt rạch ròi giữa `string` ID và `number` ID; không ép kiểu ngầm định.
   - Kiểm chứng compile-time negative types thực sự qua fixture `filter.model.spec.ts` với `@ts-expect-error` và `npx tsc --noEmit -p tsconfig.spec.json` (chặn sai kiểu defaultValue, sai options ID, sai sortType).
   - `FormGroup<Record<string, FormControl<FilterControlValue>>>` đảm bảo 100% typed forms, không dùng `AbstractControl` (implicit any).
2. **Runtime validation & Normalization:**
   - Hàm `normalizeFilterValues(fields, rawValues)` duyệt qua từng field cấu hình:
     - Kiểm tra trùng lặp `key`: ném `Error('Duplicate filter field key: ...')` nếu phát hiện.
     - Kiểm tra kiểu dữ liệu của `rawValues[key]`: nếu kiểu không khớp loại trường (ví dụ nhận boolean vào number field), tự động fallback về empty representation `null`.
     - Kiểm tra chuỗi ngày tháng: kiểm tra định dạng `^\d{4}-\d{2}-\d{2}$` và kiểm tra ngày hợp lệ theo lịch (`2026-02-31` bị từ chối và đưa về `null`).
   - Hàm `normalizeFilterSort(fields, rawSort)`: kiểm tra `rawSort.sortBy` có tồn tại trong danh sách `fields` hay không; kiểm tra `sortType` thuộc `'ASC' | 'DESC'`. Nếu không hợp lệ, trả về `null`.
   - Tuyệt đối không dùng `any`, `as`, `!` trong toàn bộ code xử lý của Filter.

### Thiết kế Chi tiết R2 — Bảng Quy tắc Nạp ban đầu, Đặt lại & Validation

1. **Quy tắc Hiện diện Key (Key Presence) vs Nullish Coalescing:**
   - Khi tính toán giá trị khởi tạo hoặc khi Reset form, component kiểm tra:
     ```ts
     const hasKey = Object.prototype.hasOwnProperty.call(initialValues, field.key);
     const resolvedValue = hasKey ? initialValues[field.key] : (field.defaultValue ?? getEmptyValue(field));
     ```
   - Điều này bảo đảm: nếu parent cố tình truyền `{ status: null }` (để chọn "Tất cả"), giá trị này được tôn trọng 100%, không bị `defaultValue: 'active'` ghi đè.
2. **Quy tắc Kiểm tra Hợp lệ (Validation) theo Loại:**
   - `boolean`: `false` là giá trị hợp lệ. Validator `required` kiểm tra `value !== null && value !== undefined`.
   - `number`: `0` là giá trị hợp lệ. Validator `required` kiểm tra `typeof value === 'number' && !isNaN(value)`.
   - `text`: Validator `required` kiểm tra `typeof value === 'string' && value.trim().length > 0`.
   - `select`: Validator `required` kiểm tra `value !== null && value !== undefined && value !== ''`.
   - `multi-select`: Validator `required` kiểm tra `Array.isArray(value) && value.length > 0`.
   - `date`: Validator `required` kiểm tra chuỗi ngày hợp lệ. Kiểm tra biên `minDate <= date <= maxDate`.
   - `date-range`:
     - Nếu `allowPartial === false`: nếu một mốc có giá trị còn mốc kia rỗng (`[YYYY-MM-DD, null]`), báo lỗi `partialDateRange: true`. Chỉ hợp lệ khi cả hai mốc đều có giá trị hoặc cả hai đều rỗng.
     - Nếu `allowPartial === true`: cho phép chọn 1 mốc.
     - Luôn kiểm tra `from <= to` khi cả 2 mốc đều có giá trị.
3. **Thứ tự và Tính Bất biến khi Reset (Kèm Sắp xếp & Độc lập Payload — Giải quyết R2):**
   - Form được reset về baseline ban đầu của `initialValues` (theo quy tắc sự hiện diện của key).
   - Trạng thái sắp xếp `draftSort` được reset về baseline ban đầu của `initialSort`.
   - Đánh dấu form `pristine: true`, `untouched: true`, và `sortDirty: false`.
   - Đánh giá tính hợp lệ thực tế `const valid = this.isFormPracticallyValid()`.
   - **Độc lập tuyệt đối giữa 2 payload (Giải quyết R2):**
     - Thực hiện deep clone độc lập 2 lần riêng biệt:
       ```ts
       const resetPayloadValues = deepCloneValues(resolvedBaselineValues);
       const resetPayloadSort = cloneFilterSort(resolvedBaselineSort);
       const changePayloadValues = deepCloneValues(resolvedBaselineValues);
       const changePayloadSort = cloneFilterSort(resolvedBaselineSort);
       ```
     - Phát sự kiện theo đúng thứ tự:
       1. `this.filterReset.emit({ values: resetPayloadValues, sort: resetPayloadSort });`
       2. `this.valuesChange.emit({ values: changePayloadValues, valid, dirty: false, sort: changePayloadSort });`
     - Không bao giờ phát `filterApply` khi reset.
     - Kiểm thử chứng minh: can thiệp mutate mảng trong subscriber của `filterReset` (ví dụ `payload.values['regions'].push('tampered')`) hoàn toàn không làm biến đổi payload của `valuesChange` hoặc form controls nội bộ.

4. **Phím Enter & Trợ năng A11y (Giải quyết R1 & R3):**
   - **Thống nhất một đường dẫn submit duy nhất (Giải quyết R1):**
     - Template sử dụng `<form (ngSubmit)="onApply($event)">`.
     - Loại bỏ việc lắng nghe `(keydown.enter)` thừa trên thẻ `<form>`, tránh việc cùng một cú nhấn Enter kích hoạt cả `ngSubmit` và keydown listener dẫn đến Apply count tăng 0 -> 2.
     - Xử lý Enter tại cấp form hoặc input: Kiểm tra nếu `event.target` nằm bên trong bất kỳ PrimeNG overlay nào (`.p-select-overlay`, `.p-datepicker`, `.p-popover`, `.p-multiselect-overlay`) hoặc là button, sự kiện Enter chỉ phục vụ việc chọn option hoặc đóng overlay, tuyệt đối không kích hoạt `onApply()` (Apply count giữ nguyên).
     - Chỉ khi Enter được gõ trong native `<input>` của trường text hoặc number, form mới kích hoạt submit đúng 1 lần (count 0 -> 1).
   - **Truyền thuộc tính ARIA tới native input (Giải quyết R3):**
     - Đối với `p-inputnumber`, sử dụng PassThrough (`pt`) của PrimeNG 21:
       ```html
       <p-inputnumber
         ...
         [pt]="{
           pcInputText: {
             root: {
               'aria-describedby': hasError(field.key) ? errorId(field.key) : null,
               'aria-invalid': hasError(field.key)
             }
           }
         }"
       />
       ```
     - Bảo đảm thuộc tính `aria-describedby` và `aria-invalid` gắn trực tiếp vào native `<input>` bên trong, đáp ứng kiểm tra của screen readers và accessibility probes.
   - **Màu sắc ngữ nghĩa (Semantic Tokens — Giải quyết R3):**
     - Thay thế toàn bộ class màu cứng `text-red-500` tại `filter.html` bằng semantic token `text-[var(--p-message-error-color)]` (hoặc `text-red-600 dark:text-red-400`), bảo đảm thông báo lỗi có độ tương phản chuẩn WCAG AA và dễ đọc ở cỡ chữ Inter 14px.
   - Mỗi instance của `Filter` sinh một `instanceId` riêng biệt (`idPrefix = 'filter-' + (++instanceCounter) + '-'`). Nhãn `<label [for]>` và `<input [id]>` / `[inputId]` dùng chung ID này, bảo đảm không bao giờ trùng ID HTML kể cả khi có 2 component `app-filter` trên cùng trang.

5. **Thiết kế Chi tiết Tính năng Sắp xếp Popover (Phần mới):**
   - **Vị trí và Nút kích hoạt:**
     - Đặt tại hàng nút hành động của bộ lọc: `<p-button type="button" severity="secondary" [outlined]="true" icon="pi pi-sort-alt" [label]="'common.filter.sort.button' | translate" (click)="sortPopover.toggle($event)" [disabled]="effectiveDisabled()" />`.
     - Nút có `type="button"` ngăn ngừa kích hoạt submit form ngầm định.
   - **Cấu trúc Popover (`<p-popover #sortPopover [dismissable]="true" [appendTo]="'body'">`):**
     - Tiêu đề: `{{ 'common.filter.sort.title' | translate }}`
     - Chọn trường sắp xếp:
       - Component: `<p-select [options]="sortFieldOptions()" [(ngModel)]="popoverSortBy" (onChange)="onSortFieldChange($event.value)" [placeholder]="'common.filter.sort.fieldPlaceholder' | translate" />`
       - Danh sách options được sinh tự động từ `fields()`: mỗi option có `label` là bản dịch từ `field.labelKey` và `value` là `field.key`.
     - Chọn chiều sắp xếp:
       - Component: `<p-select [options]="sortDirectionOptions" [(ngModel)]="popoverSortType" (onChange)="onSortDirectionChange($event.value)" />`
       - Hai tùy chọn: Tăng dần (`ASC` — `'common.filter.sort.asc'`) và Giảm dần (`DESC` — `'common.filter.sort.desc'`).
     - Nút "Bỏ sắp xếp":
       - Component: `<p-button type="button" severity="danger" [text]="true" [label]="'common.filter.sort.clear' | translate" (click)="clearSort()" />`
       - Khi nhấn: đưa `draftSort` về `null`, đánh dấu `sortDirty = true`, phát `valuesChange` (với `sort: null`), không tự động Apply.
   - **Quy tắc Trạng thái & Draft Change:**
     - Trạng thái sắp xếp nháp được quản lý bởi signal: `draftSort = signal<FilterSort | null>(null)`.
     - Theo dõi cờ dirty của sắp xếp: `sortDirty = signal<boolean>(false)`.
     - Độ dirty tổng thể của bộ lọc: `isDirty = computed(() => this.form.dirty || this.sortDirty())`.
     - Khi người dùng thay đổi trường hoặc chiều sắp xếp trong popover:
       - Cập nhật `draftSort`.
       - Đánh dấu `sortDirty.set(true)`.
       - Phát `valuesChange.emit({ values: this.getPublicValues(), valid: this.isFormPracticallyValid(), dirty: true, sort: cloneFilterSort(this.draftSort()) })`.
       - **Tuyệt đối KHÔNG phát `filterApply`** ("draft change không tự Apply").
   - **Áp dụng (Apply):**
     - Khi người dùng nhấn nút "Áp dụng" hoặc submit Enter hợp lệ:
       - Kiểm tra form hợp lệ: nếu hợp lệ, phát `filterApply.emit({ values: this.getPublicValues(), sort: cloneFilterSort(this.draftSort()) })`.
       - Đồng bộ baseline cho lần reset tiếp theo và đánh dấu `sortDirty.set(false)`.
   - **Dung hòa (Reconciliation) cho Sắp xếp:**
     - Khi danh sách `fields` thay đổi từ ngoài: kiểm tra nếu `draftSort()?.sortBy` không còn tồn tại trong danh sách key mới (`fields().map(f => f.key)`), tự động dọn dẹp `draftSort` về `null` mà không phát emit giả.
     - Khi `initialSort` thay đổi từ ngoài:
       - Nếu `sortDirty()` là `false`: cập nhật `draftSort` theo baseline mới, không emit.
       - Nếu `sortDirty()` là `true`: giữ nguyên giá trị `draftSort` nháp của người dùng, chỉ cập nhật baseline cho lần Reset tiếp theo.
   - **Vô hiệu hóa & Đang tải (Disabled & Loading):**
     - Khi `effectiveDisabled()` là `true`: nút Sắp xếp bị vô hiệu hóa; nếu popover đang mở thì gọi `sortPopover.hide()` đóng ngay lập tức.
   - **Trợ năng & Phím bấm Popover:**
     - Enter/Space trong Popover chỉ phục vụ tương tác với dropdown hoặc nút bỏ sắp xếp bên trong popover, được cách ly hoàn toàn khỏi form submit.
     - Phím Escape đóng popover mà không làm thay đổi giá trị hay kích hoạt submit.

6. **Giải quyết R2 — Dung hòa khi Type thay đổi & Thêm trường lúc Dirty:**
   - **Cùng key đổi type:** Lưu trữ bản đồ `previousFieldTypes: Map<string, FilterField['type']>`. Khi phát hiện trường có key `k` đổi từ `oldType` sang `newType`:
     - Lấy giá trị draft hiện tại của control cũ.
     - Chuyển đổi và chuẩn hóa giá trị sang kiểu mới qua hàm tiện ích `convertDraftValueForType(oldVal, newType)` (ví dụ string 'draft' sang boolean sẽ trở thành `null`, date sang non-date trở thành empty).
     - Cập nhật `FormControl` adapter và validators của kiểu mới với `{ emitEvent: false }`.
     - Bảo toàn cờ `dirty` và `touched` của control, không phát sinh emit giả.
   - **Thêm trường mới lúc form đang dirty:**
     - Khi thêm trường `newField` vào `fields` trong khi form đang dirty:
       - Kiểm tra sự hiện diện của key trong `initialValues` hiện hành: `Object.prototype.hasOwnProperty.call(this.latestInitialValues, newField.key)`.
       - Nếu có mặt: gán giá trị từ `initialValues[newField.key]`.
       - Nếu không có mặt: mới lấy `newField.defaultValue ?? getEmptyValue(newField)`.
       - Bảo đảm không bỏ qua `initialValues` của parent khi thêm trường động.
   - **Dọn dẹp options rác (Stale options cleanup):**
     - Nếu options của dropdown thay đổi và giá trị hiện tại không còn nằm trong danh sách options mới, tự động xóa giá trị về `null` (Select) hoặc lọc bỏ ID mất (MultiSelect) với `{ emitEvent: false }`.

7. **Giải quyết R4 — Typed Reactive Forms & Negative Compile-time Tests:**
   - Khai báo kiểu `FilterControlValue` union đầy đủ 7 kiểu dữ liệu nội bộ.
   - Thay thế `FormGroup<Record<string, AbstractControl>>` bằng:
     `readonly form = new FormGroup<Record<string, FormControl<FilterControlValue>>>({});`
     Bảo đảm 100% typed forms, loại bỏ nguy cơ implicit `any` từ `AbstractControl`.
   - Xây dựng fixture kiểm chứng compile-time negative types thực sự tại `src/app/shared/filter/filter.model.spec.ts`:
     - Sử dụng comment `@ts-expect-error` đúng cú pháp TypeScript để xác minh trình biên dịch bắt được các lỗi sai cấu hình (sai `defaultValue` cho type, sai options value type, sai `sortType`).
     - Kiểm chứng bằng lệnh `npx tsc --noEmit -p tsconfig.spec.json` xác nhận compiler thực sự chạy qua file spec và báo lỗi nếu bỏ comment suppression.

### Thiết kế Chi tiết R3 — Bảng Quy tắc Dung hòa (Reconciliation Matrix)

| Tình huống thay đổi | Hành vi của FormGroup / FormControls / Sort State | Trạng thái Form (Dirty / Touched) | Phát sinh Event? | Ghi chú & Phòng ngừa lỗi |
| --- | --- | --- | --- | --- |
| Reference của `fields` hoặc `options` đổi (nhưng danh sách key & options không đổi giá trị) | Giữ nguyên toàn bộ controls, sort và giá trị hiện có | Giữ nguyên dirty / touched | **KHÔNG** phát emit | Tránh re-render thừa khi parent truyền array mới hoặc khi chuyển đổi ngôn ngữ i18n |
| Thêm trường mới vào `fields` khi form đang `pristine` | Bổ sung `FormControl` mới cho key mới với initial/default/empty value | Trường mới `pristine`/`untouched` | **KHÔNG** phát emit | Khởi tạo control mới với `{ emitEvent: false }` |
| Thêm trường mới vào `fields` khi form đang `dirty` (Giải quyết R2) | Kiểm tra `initialValues` trước: nếu có key thì lấy từ `initialValues`, nếu không mới lấy `defaultValue` | Giữ nguyên trạng thái dirty của form | **KHÔNG** phát emit | Không bỏ qua initialValues của parent lúc form dirty |
| Bớt trường khỏi `fields` | Gọi `removeControl(removedKey)` | Giữ nguyên các trường còn lại | **KHÔNG** phát emit | Dọn dẹp sạch sẽ control thừa |
| Cùng key đổi `type` (Giải quyết R2) | Chuyển đổi draft value qua ranh giới công khai sang adapter mới, gán validators mới | Giữ dirty/touched nếu cùng key | **KHÔNG** phát emit | Tránh giữ giá trị sai kiểu (như string 'draft' trong boolean control) |
| `options` của dropdown nạp xong bất đồng bộ (từ rỗng -> có data) | Kiểm tra giá trị hiện tại có trong `options` mới không; nếu có thì giữ nguyên | Giữ nguyên | **KHÔNG** phát emit | Hỗ trợ tải options bất đồng bộ không làm mất dữ liệu |
| `options` thay đổi và giá trị hiện tại KHÔNG CÒN trong `options` mới | Reset control đó về `null` (Select) hoặc lọc bỏ item mất (MultiSelect) | Đánh dấu control modified | **KHÔNG** phát emit | Tự động làm sạch giá trị không còn hợp lệ |
| Trường đang chọn trong `draftSort.sortBy` bị gỡ khỏi `fields` | Tự động xóa `draftSort` về `null` | Đánh dấu `sortDirty` tương ứng | **KHÔNG** phát emit | Dọn dẹp stale sort khi field lọc bị xóa |
| `initialSort` đổi khi sort đang `pristine` | Cập nhật `draftSort` theo baseline mới | Vẫn `pristine` | **KHÔNG** phát emit | Cập nhật baseline sắp xếp an toàn |
| `initialSort` đổi khi sort đang `dirty` | Giữ nguyên `draftSort` nháp của người dùng; chỉ lưu baseline mới cho lần Reset | Vẫn `dirty` | **KHÔNG** phát emit | Bảo vệ lựa chọn sắp xếp nháp của người dùng |
| `initialValues` đổi khi form đang `pristine` | Cập nhật form values theo baseline mới qua `patchValue(..., { emitEvent: false })` | Vẫn `pristine` và `untouched` | **KHÔNG** phát emit | Cập nhật baseline ngầm định an toàn |
| `initialValues` đổi khi form đang `dirty` (người dùng đang nhập dở) | **KHÔNG** ghi đè giá trị nháp của người dùng; chỉ lưu baseline mới để dùng khi bấm "Đặt lại" | Vẫn `dirty` | **KHÔNG** phát emit | Bảo vệ tuyệt đối dữ liệu người dùng đang nhập dở |
| Toggle `disabled` hoặc `loading` | Gọi `disable({ emitEvent: false })` hoặc `enable({ emitEvent: false })`; đóng Popover nếu đang mở | Giữ nguyên | **KHÔNG** phát emit | Tránh phát event giả khi parent toggle trạng thái mạng |

### Bảng các bước triển khai Đợt Gộp (Sort Optional + Gói Sửa R1–R4)

| # | Bước | File tạo / sửa | Kiểm chứng |
| --- | --- | --- | --- |
| 1 | Bổ sung các key i18n cho Filter Sort (`common.filter.sort.*`) tại `public/i18n/vi.json` và `public/i18n/en.json`. | `public/i18n/vi.json`, `public/i18n/en.json` | `npm test -- --watch=false --include=src/app/core/i18n/i18n-parity.spec.ts` qua wrapper |
| 2 | Cập nhật `filter.model.ts`: bổ sung `FilterSort`, `SortDirection`, `FilterApplyPayload`, `FilterResetPayload`, `FilterControlValue`, chuẩn hóa payload `FilterChangePayload`, hàm `cloneFilterSort`, `normalizeFilterSort`. Xây dựng negative compile-time test tại `filter.model.spec.ts`. | `src/app/shared/filter/filter.model.ts`, `src/app/shared/filter/filter.model.spec.ts` | `npx tsc --noEmit -p tsconfig.spec.json` |
| 3 | Cập nhật component `Filter` (`filter.ts`, `filter.html`):<br>- Thêm UI Popover sắp xếp (`p-popover`, `p-select`, sort toggle, clear button).<br>- Giải quyết R1: Thống nhất single submit path, ngăn chặn triệt để Enter overlay kích hoạt Apply.<br>- Giải quyết R2: Dung hòa khi type đổi, tra cứu initialValues khi thêm field lúc dirty, nhân bản độc lập payload cho `filterReset` và `valuesChange`.<br>- Giải quyết R3: PassThrough truyền native ARIA (`aria-describedby`, `aria-invalid`) cho `p-inputnumber`, semantic error token.<br>- Giải quyết R4: Typed `FormGroup<Record<string, FormControl<FilterControlValue>>>`. | `src/app/shared/filter/filter.ts`, `src/app/shared/filter/filter.html` | `npm run build` và `npm run lint` |
| 4 | Cập nhật bộ test `filter.spec.ts` bao phủ toàn diện:<br>- Sort selection, ASC/DESC toggle, clear sort, không auto-apply khi thay đổi draft sort.<br>- Sort được emit trong `filterApply` và `filterReset`.<br>- Dọn dẹp stale `sortBy` khi field bị gỡ khỏi `fields`.<br>- Regression R1: Enter trong input text count tăng đúng 1; Enter chọn option trong Select count giữ nguyên.<br>- Regression R2: Chuyển đổi type draft value; thêm field lúc dirty tôn trọng initialValues; mutation payload reset không làm thay đổi valuesChange.<br>- Regression R3: Native `<input>` của `p-inputnumber` có `aria-describedby` trỏ tới error alert. | `src/app/shared/filter/filter.spec.ts` | `npm test -- --watch=false --include=src/app/shared/filter/filter.spec.ts` qua wrapper |
| 5 | Tích hợp minh họa Sort tại Section 9 Demo (`demo.ts`, `demo.html`, `demo.spec.ts`):<br>- Hiển thị applied sort và draft sort trong các bảng JSON inspection.<br>- Sửa độ tương phản cho các bảng JSON trong Dark mode bằng semantic surface tokens.<br>- Cập nhật mock translations và unit tests của Demo. | `src/app/features/demo/demo.ts`, `src/app/features/demo/demo.html`, `src/app/features/demo/demo.spec.ts` | `npm test -- --watch=false --include=src/app/features/demo/demo.spec.ts` qua wrapper |
| 6 | Thực hiện Mutation Testing (M1–M9) ghi nhận kết quả RED -> restore byte-exact -> GREEN: bổ sung M8 cho Sort contract và M9 cho Overlay Enter isolation. | `src/app/shared/filter/filter.ts` | `npm test -- --watch=false --include=src/app/shared/filter/*.spec.ts` qua wrapper |
| 7 | Chạy toàn bộ các lệnh kiểm chứng chất lượng mã nguồn: `build`, `lint`, `format:check`, `test -- --watch=false`, `api:check` (known drift report), `check:licenses`. | Không sửa file | Ghi log evidence mới tại `.sdd/evidence/2026-10-24-shared-app-filter/` |
| 8 | Kiểm chứng trình duyệt thật qua MCP Chrome DevTools / Navigator CDP: thao tác 7 trường lọc + Sort popover, chọn field, chọn ASC/DESC, bấm Bỏ sắp xếp, bấm Áp dụng, kiểm tra Dark mode JSON panels, kiểm tra responsive mobile 320px/375px. | Không sửa file | Lưu ảnh và log evidence tại `.sdd/evidence/2026-10-24-shared-app-filter/` |

Files **không** đụng tới:
- `src/app/layout/*` (`app-layout.ts`, `app-layout.html`, `menu-builder.ts`, `app-layout.spec.ts`...): Giữ nguyên vẹn 100% trạng thái DONE của task sidebar/topbar.
- `src/app/core/auth/*`, `src/app/core/http/*`, `src/app/core/routing/*`, `src/app/core/theme/*`: Không can thiệp vào auth protocol, guards, interceptors, routing registry, theme preset.
- `src/app/core/api/*`: Code sinh từ openapi.json chỉ đọc, không sửa tay.
- `src/environments/*`, `angular.json`, `package.json`, `package-lock.json`, `tsconfig.json`, `eslint.config.mjs`: Không thay đổi cấu hình dự án hoặc cài thêm package.

Test strategy:
1. **Unit tests tiện ích ngày (`filter-date.util.spec.ts`):**
   - Chuyển `Date` -> `YYYY-MM-DD` tại môi trường thực tế (ghi nhận múi giờ UTC+7 của process): đảm bảo giữ đúng ngày lịch hiển thị.
   - Chuyển chuỗi `YYYY-MM-DD` -> `Date`: đảm bảo giờ phút giây là 00:00:00 địa phương.
   - Xử lý các giá trị biên: `null`, `undefined`, chuỗi rỗng, chuỗi sai định dạng (`2026-13-45`), ngày nhuận 29/02/2024 vs 29/02/2025 (từ chối 31/02).
2. **Unit tests component Filter (`filter.spec.ts`):**
   - **Render & Controls:** Tạo đủ 7 loại control tương ứng 7 trường dữ liệu trong template và các nút hành động (Áp dụng, Đặt lại, Sắp xếp).
   - **Lifecycle & 0 Init Emit:** Kiểm tra sau khi khởi tạo, `valuesChange`, `filterApply`, `filterReset` đều có số lần emit bằng 0.
   - **Key Presence Reset:** Truyền `{ status: null }` trong khi field có `defaultValue: 'active'` -> khi init và reset, form giữ `status: null` ("Tất cả"), không bị `'active'` ghi đè.
   - **Live Draft Change (`valuesChange`):** Nhập text / chọn dropdown -> `valuesChange` phát đúng 1 lần với `{ values, valid, dirty: true, sort }`.
   - **Explicit Apply (`filterApply`):**
     - Khi form hợp lệ: nhấn nút "Áp dụng" -> `filterApply` phát đúng 1 lần với `{ values, sort }`.
     - Khi form không hợp lệ (ví dụ thiếu trường bắt buộc, hoặc partial date range): nhấn nút "Áp dụng" -> không phát `filterApply`, các trường lỗi được đánh dấu touched và hiển thị thông báo lỗi `role="alert"`.
   - **Chỉ submit 1 lần & Cách ly sự kiện Overlay (Giải quyết R1):**
     - Gõ phím Enter trong ô input text/number -> kích hoạt `filterApply` đúng 1 lần (Apply count 0 -> 1, assertion count trước/sau).
     - Khi mở PrimeNG Select overlay (`.p-select-overlay`), dùng phím ArrowDown rồi Enter để chọn option -> chỉ chọn option và đóng dropdown, tuyệt đối không kích hoạt `filterApply` (Apply count giữ nguyên).
     - Thao tác phím Enter/Space trong Popover sắp xếp -> chỉ tương tác với controls trong popover, không kích hoạt form Apply.
   - **Reset & Độc lập Payload (Giải quyết R2):**
     - Nhập giá trị khác đi, chọn sắp xếp khác đi -> nhấn nút "Đặt lại" -> form và sort trở về giá trị mặc định/baseline, `pristine` và `untouched`.
     - Phát `filterReset` với `{ values, sort }` sau reset, phát `valuesChange` với `valid: form.valid, dirty: false, sort`. Không phát `filterApply`.
     - Cả 2 payload đều được deep clone độc lập: can thiệp mutate mảng trong `filterReset` payload không làm biến đổi `valuesChange` payload hay form controls nội bộ.
   - **Dung hòa Type đổi & Thêm trường lúc Dirty (Giải quyết R2):**
     - Cùng key thay đổi type (ví dụ text -> boolean, date <-> non-date): draft value được chuyển đổi sang kiểu mới, adapter & validators cập nhật, giữ dirty/touched, không phát emit giả.
     - Thêm trường mới khi form đang dirty: kiểm tra `initialValues` qua `hasOwnProperty` trước khi fallback defaultValue; dọn dẹp stale options khi options thay đổi.
   - **Sắp xếp Tùy chọn (Optional Sort):**
     - Mở Popover sắp xếp qua nút "Sắp xếp", hiển thị đủ danh sách trường từ `fields()` qua bản dịch `labelKey` và 2 chiều Tăng dần / Giảm dần.
     - Thay đổi trường hoặc chiều sắp xếp trong popover: cập nhật `draftSort`, phát `valuesChange` (với `sort: draftSort`, `dirty: true`), **KHÔNG phát `filterApply`**.
     - Nhấn nút "Bỏ sắp xếp": xóa `draftSort` về `null`, phát `valuesChange`, không phát `filterApply`.
     - Nhấn nút "Áp dụng": phát `filterApply` chứa `{ values, sort: draftSort }`.
     - Gỡ trường khỏi `fields` mà trường đó đang là `draftSort.sortBy`: tự động xóa `draftSort` về `null` mà không emit giả.
     - Khi `disabled` hoặc `loading`: nút Sắp xếp bị disabled, popover tự động đóng.
   - **Trợ năng Native ARIA & Unique IDs (Giải quyết R3):**
     - Native `<input>` bên trong `p-inputnumber` có thuộc tính `aria-describedby` trỏ tới ID của error alert khi trường bị lỗi.
     - Tạo 2 instance `app-filter` trên cùng fixture -> xác minh toàn bộ ID của 2 instance không trùng nhau.
     - Toàn bộ thông báo lỗi sử dụng semantic token class `text-[var(--p-message-error-color)]`.
   - **Partial Date Range Validation:**
     - `allowPartial: false` (mặc định): chọn chỉ ngày bắt đầu `[YYYY-MM-DD, null]` -> form invalid, lỗi `partialDateRange`. Chọn đủ 2 ngày -> form valid.
     - `allowPartial: true`: chọn chỉ ngày bắt đầu -> form valid.
3. **Showcase Demo Tests (`demo.spec.ts`):**
   - Kiểm tra Mục 9 tại Demo render thành công `app-filter` và nút Sắp xếp.
   - Tương tác với filter và sort trên Demo cập nhật đúng khối hiển thị JSON kết quả emit (Draft, Applied, Reset).
   - Kiểm tra 3 bảng JSON inspection tại Demo hiển thị tương phản rõ ràng ở cả Light và Dark mode.
   - Bảo toàn 100% các ca kiểm thử hiện hữu của Demo.
4. **Compile-time Negative Type Verification (`filter.model.spec.ts` — Giải quyết R4):**
   - Sử dụng comment `@ts-expect-error` kiểm tra compiler chặn các cấu hình sai kiểu: sai defaultValue cho type, sai options ID type, sai sortType.
   - Kiểm chứng bằng lệnh `npx tsc --noEmit -p tsconfig.spec.json` xác nhận compiler thực sự chạy qua file spec.
5. **Mutation testing plan (9 kịch bản có mục tiêu):**
   - **M1 (Date conversion):** Sửa hàm `formatLocalDate` dùng `date.toISOString().slice(0, 10)` -> `filter-date.util.spec.ts` bắt được lỗi lệch ngày lịch do UTC shift ở múi giờ UTC+7 (RED).
   - **M2 (Partial range check):** Xóa bỏ validator `partialDateRangeValidator` -> `filter.spec.ts` ca kiểm chọn dở ngày bị fail assertion invalid (RED).
   - **M3 (Invalid submit guard):** Bỏ điều kiện `if (!this.isFormPracticallyValid()) return;` trong handler `onApply()` -> `filter.spec.ts` ca kiểm submit khi form lỗi bắt được sự kiện emit sai trái (RED).
   - **M4 (Init emit isolation):** Thêm phát `this.valuesChange.emit(...)` vào `ngOnInit` -> `filter.spec.ts` ca kiểm 0 init emit bắt được lỗi số lần emit > 0 (RED).
   - **M5 (Disabled propagation):** Bỏ câu lệnh `this.form.disable()` khi input `disabled === true` -> `filter.spec.ts` ca kiểm form controls disabled bị fail (RED).
   - **M6 (Key presence vs nullish coalescing):** Sửa logic nạp baseline từ `field.key in initialValues` thành `initialValues[field.key] ?? field.defaultValue` -> `filter.spec.ts` ca kiểm `select: null` bị `'active'` ghi đè sẽ fail (RED).
   - **M7 (Reconciliation emit isolation):** Bỏ `{ emitEvent: false }` khi enable/disable hoặc patchValue từ inputs ngoài -> `filter.spec.ts` ca kiểm đếm số lần emit sau khi đổi inputs sẽ fail (RED).
   - **M8 (Sort baseline/reset/cleanup — Phần mới):** Bỏ logic reset `draftSort` về `initialSort` baseline hoặc bỏ logic dọn dẹp stale `draftSort` khi gỡ field -> `filter.spec.ts` ca kiểm reset sort hoặc stale sort cleanup bị fail (RED).
   - **M9 (Overlay Enter isolation — Giải quyết R1):** Bỏ điều kiện kiểm tra overlay target trong keydown Enter handler -> `filter.spec.ts` ca kiểm Enter trong PrimeNG Select overlay bị fail assertion apply count (RED).

Kiểm UI trên trình duyệt:
- Trang: `http://localhost:4200/demo` (Mục 9: Shared Filter Showcase).
- Thao tác:
  1. Kiểm tra hiển thị đầy đủ 7 control của bộ lọc và nút "Sắp xếp" với nhãn tiếng Việt và tiếng Anh.
  2. Nhập từ khóa tìm kiếm, chọn trạng thái, chọn khoảng ngày thu hoạch. Quan sát khối JSON Draft values cập nhật.
  3. Bấm nút "Sắp xếp", mở Popover: chọn trường "Mã lô", chọn chiều "Giảm dần (DESC)". Quan sát khối JSON Draft sort cập nhật `draftSort: { sortBy: 'code', sortType: 'DESC' }` trong khi Apply count chưa tăng.
  4. Bấm "Áp dụng" -> quan sát khối JSON Applied values & sort cập nhật đúng giá trị.
  5. Bấm "Đặt lại" -> quan sát form và sort trở về trạng thái rỗng/mặc định (`sort: null`), khối JSON Reset values cập nhật.
  6. Thử chọn chỉ ngày bắt đầu của date-range (partial range) rồi bấm Áp dụng -> quan sát hiển thị viền đỏ và câu cảnh báo lỗi `role="alert"`.
  7. Thử đổi ngôn ngữ VI <-> EN trong lúc đang có dữ liệu nháp và sắp xếp nháp -> xác minh dữ liệu nháp và sort nháp được giữ nguyên, nhãn dịch chuyển đổi chính xác.
  8. Kiểm tra thao tác bàn phím: Enter trong input text kích hoạt Apply đúng 1 lần; mở dropdown Select dùng ArrowDown + Enter chọn option chỉ chọn option và không kích hoạt Apply; Enter trong popover sắp xếp không kích hoạt Apply; Escape đóng popover/dropdown overlay.
  9. Bật công tắc `loading` -> quan sát nút Áp dụng xoay spinner, nút Sắp xếp bị khóa và popover (nếu đang mở) tự động đóng.
  10. Bật công tắc `disabled` -> quan sát toàn bộ bộ lọc và nút Sắp xếp chuyển sang trạng thái vô hiệu hóa.
  11. Kiểm tra responsive ở 4 viewport: Desktop (1280px), Tablet (768px), Mobile (375px), Mobile nhỏ (320px) đảm bảo không có thanh cuộn ngang ngoài ý muốn (`overflow-x`).
  12. Kiểm tra giao diện ở cả hai chế độ Sáng (Light) và Tối (Dark): đặc biệt xác nhận 3 bảng JSON inspection tại Section 9 có độ tương phản tốt, chữ rõ nét, đọc được dễ dàng trên nền tối.
- File bằng chứng dự kiến: `.sdd/evidence/2026-10-24-shared-app-filter/` (screenshots + logs).

Rủi ro:
- PrimeNG DatePicker khi gán `selectionMode="range"` trả về mảng `(Date | null)[]`. Nếu người dùng click ngày đầu tiên, DatePicker emit mảng 1 phần tử hoặc `[Date, null]`. Cần chuẩn hóa an toàn kiểu dữ liệu đầu vào/ra để không bị crash hoặc cast sai kiểu.
- Trong môi trường Angular Zoneless OnPush, việc cập nhật giá trị form Reactive Forms từ ngoài vào cần đảm bảo view cập nhật đồng bộ (`await fixture.whenStable()` trong test).
- Xung đột z-index hoặc overlay của PrimeNG Select / DatePicker / Popover khi đặt trong lưới layout: sử dụng `[appendTo]="'body'"` mặc định trên các dropdown/popover overlay để không bị cắt bởi `overflow` của container cha.

Giả định:
- Ứng dụng hiện đang dùng ngx-translate với 2 ngôn ngữ `vi` và `en`.
- Dải ngày theo lịch chỉ quan tâm đến giá trị ngày (`YYYY-MM-DD`), không chứa thông tin giờ/phút/giây.
- Trang cha sử dụng `app-filter` chịu trách nhiệm debounce nếu muốn lắng nghe `valuesChange` để live filter; component `app-filter` không tự động debounce để giữ tính thuần túy và linh hoạt.

## Làm rõ bắt buộc của Navigator r2 — ưu tiên hơn pseudocode phía trên

Review đầy đủ và ràng buộc triển khai: `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-24-app-filter-plan-r2\review.md`. Các điểm dưới chốt chi tiết còn mơ hồ, không thêm feature; agent thực hiện cùng đợt, không cần vòng sửa plan mới.

1. `FilterValues` là dictionary union động, không infer key→type compile-time. Config/defaults chặn theo discriminant; generic select/multi-select có thể chặn ID theo kiểu khi khai cụ thể, union mặc định không bảo đảm mọi schema đồng nhất ID. Dùng strict equality cho 1 và '1'. Accessor cho parent phải có kiểm kiểu thật (typed accessor theo loại hoặc predicate), không `getFilterValue<T>` đoán theo T/fallback. Boundary raw unknown, typed dynamic form/adapters DatePicker, không any/as/!.
2. Có positive parent usage ở Demo và negative type checks thực cho defaults/options qua local `tsc --noEmit -p tsconfig.spec.json` có evidence (negative fixture trong spec, không sửa config; theo review nếu suppression bị rule cấm). Vitest runtime không thay type-check. Bỏ `gridColSpan` khỏi đợt đầu vì chưa có nhu cầu.
3. Own key thắng default, rồi normalize theo loại: text whitespace-only/empty→null, nonempty giữ nguyên; multi empty→[]; range [null,null]→null; sai kiểu/undefined/ngày không thực/số không hữu hạn→empty đúng loại, không quay lại default. Required boolean=false/number=0 hợp lệ. Required partial range cần ít nhất một đầu khi allowPartial=true, đủ hai đầu khi false; bounds kiểm mọi đầu có mặt. Config duplicate keys/option IDs, empty select option ID '' hoặc invalid bounds phải fail rõ.
4. Clone cả map và từng array/tuple; không dùng shallow spread như một deep clone. Không alias input/internal/baseline/hai payload. Reset dựng đủ keys theo initialValues hiện hành (kể cả đã cập nhật khi dirty), normalize/options lại; valid thật, pristine/untouched, filterReset→valuesChange đúng một lần mỗi output, không Apply.
5. Options là authoritative snapshot kể cả []; ID vắng thì clear/filter, không tự đoán pending hoặc tự hồi sinh ID. Async parent cấp options trước/cùng initialValues hoặc trì hoãn mount; không thêm input optionsLoading. Type đổi normalize draft theo nhánh mới, incompatible→empty. Programmatic cleanup/reference/i18n/validator/status update giữ dirty/touched, không emit. Add pristine/remove bỏ key; pristine initialValues cập nhật đủ baseline nhưng giữ touched; chỉ explicit Reset xóa touched.
6. Effective disabled = global disabled OR loading OR field.disabled; unlock không enable nhầm field disabled. Output đủ raw normalized values. Global/loading chặn Apply/Reset/Enter; validity loại field-disabled theo Angular. All-fields-disabled không coi là invalid chỉ vì form.status=DISABLED: valid nghĩa là không có enabled invalid controls. Không nhân subscription sau rebuild; takeUntilDestroyed không thay unsubscribe subscription cũ lúc rebuild.
7. Test các nhánh trên (invalid reset, null/false/0, deep clone, type/options đổi, nhiều update không nhân emit, field-disabled sau unlock/all-disabled), native real PrimeNG Enter/overlay, ID/ARIA và i18n giữ draft. Giữ 7 mutation assertion RED→byte/hash restore→GREEN; type-check/gates/browser gộp một đợt. Browser thao tác đủ 7 types tại public Demo/clean anonymous, 320/375/768/1280, VI/EN và Light/Dark không cần full Cartesian matrix; không auth/BE/secrets. Busy/timeout→UNVERIFIED, không đổi MCP/kill phiên khác; server qua wrapper, dọn đúng PID sở hữu. Evidence create-only; API known drift exit1 không sync/nới checker/claim GREEN.

## Làm rõ bắt buộc của Navigator r3 — ưu tiên hơn pseudocode và chỗ mâu thuẫn phía trên

**APPROVED triển khai sort + sửa R1–R4 trong một đợt, chưa nghiệm thu.** Review đầy đủ: `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-24-app-filter-plan-r3\review.md`. Phần làm rõ r2 và review kết quả r1 vẫn có hiệu lực; không cần vòng sửa plan riêng.

1. Apply chỉ kiểm valid/emit đúng1; **không cập nhật baseline, không reset sortDirty hoặc dirty/touched**. Reset về latest initialValues/initialSort từ parent, không về lần Apply gần nhất. initialSort đổi lúc sort dirty chỉ đổi baseline Reset.
2. Sort null khi chưa chọn field; direction disabled (có thể hiển thị ASC làm hướng chờ, không emit/tạo sort). Chọn field lần đầu tạo sort ASC; đổi field giữ direction hiện tại; đổi direction emit đúng1. Clear đưa sort về null và hướng chờ ASC. Open/close/Escape/chọn lại giá trị/clear-null không đổi state/emit. Không public partial sort, không chọn field đầu tiên; fields rỗng không bật sort. Dictionary values vẫn cho phép field key sortBy/sortType; metadata sort ở envelope riêng.
3. Public dirty = filter form dirty OR sortDirty trong mọi valuesChange; dùng reactive bridge đúng, không computed đọc form.dirty không reactive. Reconcile initialValues/initialSort theo dirty riêng; Reset xóa cả hai. Programmatic cleanup giữ flags/không emit. Xóa field đang sort → null; reference/i18n/type-change cùng key giữ sort, thêm lại không hồi sinh. Reset normalize latest initialSort theo current fields; sortBy lạ/direction sai → null. Clone sort độc lập input/internal/baseline/từng output.
4. Hai sort Select dùng **Typed Reactive Forms riêng**, không ngModel hoặc thêm metadata sort vào filter values. Sync programmatic không emit; unknown boundary không any/as/!. Loading/disabled khóa controls/handlers và đóng popover; unlock giữ draft/field-disabled. Sort options lấy toàn bộ fields kể cả field-disabled (chỉ editor lọc bị khóa).
5. Sửa đầy đủ R1/R3: không chỉ closest overlay trên event.target, vì PrimeNG keyboard owner có thể vẫn trong form. Một submit path; native text/number Enter và Apply button đúng1; Reset/sort/overlay không Apply; không phá native keyboard. NgSubmit target không thay keyboard owner. Native labels/name/ARIA/error association cho InputNumber, Select, MultiSelect, DatePicker/boolean và sort selects; ID độc lập instances, trigger expanded/controls/focus return/nested Escape. Kiểm public API/PT bản21 cài thực, không xem snippet là proof.
6. Bỏ fallback palette text-red-600/dark:text-red-400 và surfaces100/800 cố định. Dùng semantic tokens thực tồn tại, khớp Dark selector hiện hành; xác minh readability Light/Dark, không ép mọi text-xs/sm lên14px.
7. Tests/proof gộp: non-null initialSort, Apply→Reset, dirty parent update, removed-field Reset/no revival, key collision, sort clone/no-op/event counts/disabled/i18n; typed negatives trong compiler include + positive accessor usage. Tái dùng proof hợp lệ, mapping mutation theo hành vi thực/giữ failed/survived; bổ sung mục thiếu và sort/native keyboard bằng assertion RED→byte/hash restore→GREEN. Browser thật cho implicit submit/Popover và matrix public Demo, không gọi synthetic jsdom là browser proof. Result-r1 **CHƯA ĐẠT**, không suy profile lock từ schema error. API known drift exit1 không sync/nới checker; chỉ Navigator tick DoD/AC/DONE.

## Làm rõ bắt buộc của Navigator — duyệt delta r5 ngày 2026-10-25

**APPROVED triển khai delta r5 cùng phần làm rõ này; ưu tiên hơn pseudocode, không phải nghiệm thu/DONE.**
Review `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-25-app-filter-plan-r5\review.md`.

- Chỉ sửa `src/app/shared/filter/filter.ts/html/spec.ts` cho R3–R4, giữ path/class/model/date/Demo và contract;
  refactor thuộc task riêng sau nghiệm thu Filter. Không đổi negative type proof đã nhận hoặc accessor names.
- Outside detector phải nhận nested Select overlay appendTo body của đúng instance là tương tác nội bộ;
  không dùng global selector nhận overlay instance khác. Nested option/focus/Escape không đóng nhầm parent.
  Dùng public API/PT/reference; không custom trap/override cleanup/timer cố định.
- Kiểm lại focus ở onHide; outside focus/pointer trong animation hủy restore cũ. Cleanup listeners hide/destroy/reopen;
  focus đúng native trigger connected/enabled sau đóng thật, không giành focus target ngoài. Kiểm native labels/boolean,
  keyboard selection/output, nested Field/Direction khi khóa, hai instances và Escape→trigger→Tab browser phù hợp.
- M5b tách parent-close/nested-close mutations nếu độc lập. Nếu PrimeNG teardown child làm bỏ child hide là equivalent,
  ghi survived/equivalent cùng quan sát thật, không ép RED giả. M5a theo source thực, không tạo helper chỉ để khớp tên plan.
  Mỗi mutant đúng hành vi/assertion→byte/hash restore→GREEN, giữ failed/survived; không lặp mọi mutation cũ.
- Evidence create-only; browser đúng schema, blocked UNVERIFIED không bypass. Source cuối gates/kiểm gộp→check thật→REVIEW,
  không tick DoD/AC/DONE/package/config/governance/API/auth/layout/refactor.

## Delta Plan r5 — Chỉ sửa lỗi Focus R3 & Regression/Proof R4 trên đường dẫn/class hiện hành (ACTIVE — APPROVED cùng phần làm rõ Navigator)

- **Trạng thái Delta Plan r5:** **DRAFT / CHỜ DUYỆT** (chỉ cập nhật plan theo `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-25-app-filter-plan-r4\review.md`, chưa sửa code, chưa chạy `/check-constraints`).
- **Baseline:**
  - Snapshot pre-review r4: `2026-10-25-app-filter-plan-r4` (1793 files / 35 test files; manifest `A00AFBAEA074E3B87570A99B5867D7278B7D81266CEC7B45ADA5D1D59DF549F2`, plan `CCEBB6D85644992EEDC64889AA8E142E28E8393016AEDE31B191FEBC89EB13DE`).
  - Baseline source/test thực thi: khớp 100% với `2026-10-24-app-filter-result-r3` (manifest `0E90BCD707E838AFB445472A3FF76B7D6F1BB33AEAE5136C9A57C778CCD6EB4F`).

### 1. Phạm vi & Thứ tự thực hiện giữa Task Filter và Task Refactor riêng (Điểm 1 & 2 của Review r4)

1. **Phạm vi duy nhất đang hiệu lực (Active Scope) của task này:**
   - Task Filter (`2026-10-24-shared-app-filter-component`) **chỉ** sửa lỗi focus R3, bổ sung native regression / ARIA / nested-overlay lifecycle và hoàn thiện mutation / proof R4 còn thiếu theo `validation/2026-10-24-app-filter-result-r3/review.md`.
   - **Giữ nguyên 100% đường dẫn, tên file và tên class hiện hành:**
     - `src/app/shared/filter/filter.ts` (class `Filter`, selector `app-filter`)
     - `src/app/shared/filter/filter.html`
     - `src/app/shared/filter/filter.spec.ts`
     - Giữ nguyên không đổi: `src/app/shared/filter/filter.model.ts`, `src/app/shared/filter/filter.model.spec.ts`, `src/app/shared/filter/filter-date.util.ts`, `src/app/shared/filter/filter-date.util.spec.ts`, và `src/app/features/demo/*`.
   - **Tách hoàn toàn phần Refactor sang task riêng:** Toàn bộ việc di chuyển thư mục (`src/app/shared/components/app-filter/`), đổi tên class sang `AppFilterComponent`, tách `models/`, `constants/`, `utils/` và di chuyển `calendar-date.util.ts` được chuyển sang **task refactor riêng**. Mục *"Delta Plan r4"* bên dưới chỉ được giữ lại để lưu lịch sử và đã được đánh dấu **SUPERSEDED** (không còn hiệu lực thi hành trong task này).
2. **Thứ tự tuần tự bắt buộc (Không chạy song song trên cùng file Filter):**
   - Hoàn tất sửa R3–R4 và nghiệm thu DONE task Filter này trước.
   - Task refactor riêng (nếu khảo sát/lập plan trước) tuyệt đối chưa sửa các file của Filter khi task Filter chưa nghiệm thu. Khi bắt đầu triển khai task refactor, phải lấy baseline từ **source mới sau khi task Filter đã nghiệm thu**, mang theo đầy đủ các bản sửa R3–R4, unit tests và bảng mapping mutation mới, tuyệt đối không dùng snapshot cũ `result-r3` đè mất bản sửa của Filter.

### 2. Giải quyết R3 [P2] — Lý do đóng Popover tường minh & Trả focus an toàn không giành focus ngoài (Điểm 3 của Review r4)

- **Nguyên nhân gốc (`src/app/shared/filter/filter.html:238–245`, `src/app/shared/filter/filter.ts`):**
  - `<p-popover #sortPopover>` đang gắn `(keydown.escape)="$event.stopPropagation()"` và không có cơ chế trả focus khi đóng.
  - Khi người dùng mở Sort Popover, focus vào combobox bên trong (các dropdown con đang đóng) rồi nhấn `Escape`, `Popover.onEscapeKeydown` (`@HostListener('document:keydown.escape')`) gọi `hide()`. Sau khi animation kết thúc, `Popover.onAnimationEnd()` gỡ container khỏi DOM rồi mới phát `onHide.emit({})`, làm `document.activeElement` rơi về `document.body` (`activeTag=BODY, focusedTrigger=false`).
- **Cơ chế sửa qua Public API PrimeNG 21 (Không dùng fallback `|| activeElement === BODY` vô điều kiện):**
  1. **Template (`src/app/shared/filter/filter.html`):**
     - Gắn `#sortTriggerButton` lên `<p-button>` mở Sort Popover để lấy đúng native `<button>` của instance hiện hành.
     - Gắn `#sortFieldSelect` và `#sortDirectionSelect` lên 2 thẻ `<p-select>` bên trong Popover.
     - Trên `<p-popover #sortPopover>`:
       - **Xóa bỏ** `(keydown.escape)="$event.stopPropagation()"`. (PrimeNG 21 `Select.onEscapeKey` đã tự gọi `event.stopPropagation()` khi `overlayVisible === true` để chỉ đóng dropdown con; khi dropdown con đã đóng, `Escape` phải đi tới `Popover` để đóng Popover cha).
       - Lắng nghe `(onShow)="onSortPopoverShow()"` và `(onHide)="onSortPopoverHide()"`.
       - Trên container nội dung Popover: lắng nghe `(keydown.escape)="onSortPopoverEscapeKeydown($event)"`.
  2. **Máy trạng thái lý do đóng Popover rõ ràng trong `Filter` (`src/app/shared/filter/filter.ts`):**
     - Định nghĩa kiểu lý do đóng tường minh:
       `type SortPopoverCloseReason = 'escape' | 'outside' | 'programmatic-lock' | null;`
       và biến trạng thái `private sortPopoverCloseReason: SortPopoverCloseReason = null;`.
     - **Khi Popover mở (`onSortPopoverShow()`):**
       - Reset `this.sortPopoverCloseReason = null;`.
       - Đăng ký listener tạm thời trên `document` trong suốt thời gian Popover đang mở (và dọn dẹp ngay tại `onSortPopoverHide()` / `ngOnDestroy()`):
         - `focusin` và `pointerdown` (capture phase): nếu target sự kiện nằm **ngoài** Popover container (`!this.isElementInsideSortPopover(event.target)`) và **ngoài** nút Sort trigger của instance (`!this.isElementInsideSortTrigger(event.target)`), lập tức đặt `this.sortPopoverCloseReason = 'outside'`. Điều này xóa bỏ ngay mọi cờ `'escape'` cũ nếu có và ghi nhận rằng người dùng đã chủ động chuyển tương tác/focus ra một phần tử bên ngoài.
     - **Khi nhấn phím `Escape` (`onSortPopoverEscapeKeydown(event: KeyboardEvent)`):**
       - Nếu bất kỳ nested `Select` nào đang mở (`this.sortFieldSelect()?.overlayVisible === true || this.sortDirectionSelect()?.overlayVisible === true`), **không** đặt `'escape'` (vì phím `Escape` này thuộc về `Select` con để đóng dropdown con, Popover cha vẫn mở).
       - Chỉ khi cả 2 nested `Select` đều đang đóng (`!overlayVisible`) và Popover đang mở, mới đặt `this.sortPopoverCloseReason = 'escape'`.
     - **Khi đóng cưỡng bức do `loading()` / `disabled()` / `fields().length === 0`:**
       - Đặt `this.sortPopoverCloseReason = 'programmatic-lock'` trước khi gọi `this.sortFieldSelect()?.hide()`, `this.sortDirectionSelect()?.hide()`, và `this.sortPopover()?.hide()`.
     - **Tại thời điểm `(onHide)="onSortPopoverHide()"` (chạy trong `Popover.onAnimationEnd()` sau khi container đã gỡ khỏi DOM):**
       - Đọc và xóa ngay cờ:
         ```ts
         const closeReason = this.sortPopoverCloseReason;
         this.sortPopoverCloseReason = null;
         this.cleanupSortPopoverDocumentListeners();
         ```
       - **Kiểm tra nghiêm ngặt điều kiện trả focus (Tuyệt đối KHÔNG dùng `shouldRestore || activeElement === BODY`):**
         1. Chỉ xét trả focus khi `closeReason === 'escape'`. Nếu `closeReason === 'outside'` hoặc `'programmatic-lock'` hoặc `null`, dừng ngay (`return;`).
         2. Kiểm tra trạng thái component & bộ lọc: `!this.isDestroyed && !this.disabled() && !this.loading() && this.fields().length > 0`.
         3. Kiểm tra lại `document.activeElement` ngay tại thời điểm `onHide`:
            - Gọi `const activeEl = this.document.activeElement;`.
            - Nếu người dùng đã focus vào bất kỳ phần tử hợp lệ nào bên ngoài Popover (`activeEl !== null && activeEl !== this.document.body && activeEl !== this.document.documentElement && !this.isElementInsideSortTrigger(activeEl)`), **tuyệt đối không giành focus** (`return;`).
         4. Truy xuất phần tử `<button>` native từ `#sortTriggerButton` của đúng instance (`const triggerBtn = this.getSortTriggerNativeButton()`), xác nhận `triggerBtn !== null && triggerBtn.isConnected && !triggerBtn.disabled`, rồi gọi `triggerBtn.focus()`.
       - Không dùng `setTimeout` hay delay cố định, không can thiệp/override motion cleanup nội bộ của PrimeNG.

### 3. Giải quyết R4 [P2] — Native Regressions, Label Association, Mutation Tách Biệt & Đính chính MCP (Điểm 4 của Review r4)

1. **Thay thế test spy `stopPropagation` trên host bằng Regression chọn option & kiểm tra Output thực tế (`src/app/shared/filter/filter.spec.ts:242–299`):**
   - Xóa bỏ việc dùng `vi.spyOn(enterEvent, 'stopPropagation')` trên host `<p-select>` / `<p-popover>`.
   - Thay bằng regression thao tác trên keyboard owner native của PrimeNG `Select` (`[role="combobox"]` / option):
     - Mở dropdown `Select` của trường `status`, chọn option qua tương tác bàn phím/selection của PrimeNG `Select`, assert:
       - Giá trị control `form.get('status')?.value` đổi sang `'active'`.
       - `valuesChange` phát đúng 1 lần với `values['status'] === 'active'` và `dirty === true`.
       - `filterApply` không phát (`applyEvents.length === 0`).
     - Mở Sort Popover, chọn trường sắp xếp qua `sortFieldSelect` và nhấn `Enter` trên combobox trong Popover → `draftSort` cập nhật `{ sortBy: 'keyword', sortType: 'ASC' }`, `valuesChange` phát đúng 1 lần, `applyEvents.length === 0`.
   - Ghi rõ ranh giới môi trường: jsdom không tự cài đặt HTML implicit form submission khi nhấn Enter trong `<input>`; unit test kiểm chứng single-submit path + cách ly overlay trên component, còn implicit submit thật trên trình duyệt được kiểm chứng bằng browser thật (Navigator CUA browser proof tại Result r3 đã xác nhận `text Enter 0→1`, `number Enter 1→2`, `Select keyboard giữ nguyên 2`).
2. **Bổ sung Regression cho Sort Native Label Association, Boolean Native Required Error, Nested Select Loading & Escape Focus Return (`src/app/shared/filter/filter.spec.ts:724–758`):**
   - **Sort Native Combobox → Label Association thực (Không bắt buộc lặp `aria-label` khi `aria-labelledby` đã đúng):**
     - Trên `<p-select>` của Sort Field và Sort Direction trong `filter.html`: dùng `[ariaLabelledBy]="getSortFieldLabelId()"` và `[ariaLabelledBy]="getSortDirectionLabelId()"` liên kết trực tiếp với `<label [id]="...">` hiển thị trong Popover (bỏ `[ariaLabel]` dư thừa để nguồn accessible name đến từ đúng `<label>` thực).
     - Trong `filter.spec.ts`: mở Sort Popover, truy vấn trực tiếp phần tử native `[role="combobox"]` của Sort Field và Sort Direction; assert `combobox.getAttribute('aria-labelledby')` khớp chính xác với `label.id`, phần tử `<label>` đó tồn tại trong DOM và có text dịch không rỗng (`common.filter.sort.fieldLabel`, `common.filter.sort.directionLabel`).
   - **Boolean Native Required Error Association:**
     - Cấu hình trường `boolean` có `required: true`, giá trị `null` → nhấn Apply → assert không phát `filterApply`, phần tử `[id]="getErrorId(boolField)"` với `role="alert"` tồn tại trong DOM, và phần tử native `[role="combobox"]` của `boolean` `p-select` có `aria-invalid="true"` và `aria-describedby` trỏ đúng tới `getErrorId(boolField)`.
   - **Sort Loading / Disabled khi Nested `Select` đang mở:**
     - Mở Sort Popover → mở tiếp dropdown con của `sortFieldSelect` (`sortFieldSelect.overlayVisible === true`) → bật `loading = true` (và kiểm tương tự với `disabled = true`) → assert cả `sortFieldSelect.overlayVisible` lẫn `sortPopover.overlayVisible` đều về `false`, `draftSort` giữ nguyên và không phát `valuesChange` hay `filterApply` giả.
   - **Bộ Regressions cho R3 Focus Return:**
     - **Escape đóng Popover trả focus:** Mở Sort Popover → focus vào native `[role="combobox"]` của Sort Field (dropdown con đang đóng) → nhấn `Escape` → sau khi Popover đóng hoàn tất (`onHide`), assert `document.activeElement` chính là native `<button>` của nút Sắp xếp trong đúng instance.
     - **Nested Escape không đóng nhầm Popover cha:** Mở Sort Popover → mở dropdown con của Sort Field (`sortFieldSelect.overlayVisible === true`) → nhấn `Escape` lần 1: chỉ đóng dropdown con (`sortFieldSelect.overlayVisible === false`), Sort Popover vẫn mở (`sortPopover.overlayVisible === true`); nhấn `Escape` lần 2: đóng Sort Popover và trả focus về native `<button>` của nút Sắp xếp.
     - **Không giành focus khi người dùng focus target hợp lệ bên ngoài (kể cả sau khi từng nhấn Escape đóng nested Select):** Mở Sort Popover → mở dropdown con → nhấn `Escape` đóng dropdown con → sau đó người dùng click / `.focus()` vào ô `<input>` của trường `keyword` bên ngoài Popover làm Popover đóng → assert tại `onHide`, `document.activeElement` vẫn là `<input>` của trường `keyword`, tuyệt đối không bị kéo về nút Sắp xếp.
     - **Khóa (`loading`/`disabled`) / Destroy / Reopen:** Khi Popover đóng do chuyển sang `loading = true` hoặc `disabled = true` hoặc component destroy → không focus vào nút Sắp xếp đã disabled; sau khi `loading = false`, mở lại Popover và nhấn `Escape` vẫn trả focus về nút Sắp xếp bình thường.
3. **Bảng Mapping Mutation Lịch sử Chuẩn xác & Các Mutation Bổ sung Tách Biệt Từng Hành Vi (1 Mutant = 1 Hành vi):**
   - **Bảng đối chiếu trung thực toàn bộ các file log lịch sử đã chạy tại `.sdd/evidence/2026-10-24-shared-app-filter-component/`:**

| Mã Log Lịch sử | Tệp & Hàm Đột biến | Hành vi Đột biến Thực tế | Assertion Bị Đỏ (RED) | Log RED & Restore GREEN | Đối chiếu với M1–M9 trong Plan |
| --- | --- | --- | --- | --- | --- |
| `06-mutation-M1` | `filter.model.ts` (`validateFilterFields`) | Bỏ `throw new Error` khi trùng `field.key` | `throws Error if duplicate keys are detected` (1 failed) | `06-mutation-M1-red.txt` → `06-mutation-M1-restored-green.txt` | Kiểm chứng Duplicate Key Guard |
| `06-mutation-M2` | `filter.model.ts` (`normalizeFilterValues`) | Thay `hasOwnProperty` bằng `rawValues?.[key] ?? field.defaultValue` | 3 tests failed (`enforces key presence...`, `converts present undefined...`, `preserves intentional null/false/0...`) | `06-mutation-M2-red.txt` → `06-mutation-M2-restored-green.txt` | **Khớp Planned M6** (Key presence vs nullish coalescing) |
| `06-mutation-M3` | `filter.ts` (`onReset`) | Gán cứng `valid: true` thay vì `this.isFormPracticallyValid()` | `evaluates real validity on reset (does not hardcode valid: true)` (1 failed) | `06-mutation-M3-red.txt` → `06-mutation-M3-restored-green.txt` | Kiểm chứng Real Validity on Reset |
| `06-mutation-M4` | `filter.ts` (`createDateRangeValidator`) | Bỏ nhánh kiểm tra `partialDateRange` khi `allowPartial === false` | `validates partial date range when allowPartial is false` (1 failed) | `06-mutation-M4-red.txt` → `06-mutation-M4-restored-green.txt` | **Khớp Planned M2** (Partial range check) |
| `06-mutation-M5` | `filter.ts` (`onReset`) | Bỏ phát `this.filterReset.emit(...)` khi bấm Đặt lại | 2 tests failed (`restores baseline values...`, `evaluates real validity on reset`) | `06-mutation-M5-red.txt` → `06-mutation-M5-restored-green.txt` | Kiểm chứng `filterReset` output *(chưa phải Planned M5 disabled propagation)* |
| `06-mutation-M6` | `filter.ts` (`onFormKeydownEnter`) | Bỏ điều kiện chặn Enter khi target nằm trong overlay PrimeNG *(lần 1 `06-mutation-M6-red.txt` survived, lần 2 `-retry.txt` RED)* | `submits on Enter key press in input but does not submit when overlay is active` (1 failed) | `06-mutation-M6-red-retry.txt` → `06-mutation-M6-restored-green.txt` | **Khớp Planned M9** (Overlay Enter isolation) |
| `06-mutation-M7` | `filter-date.util.ts` (`formatLocalDate`) | Dùng `date.toISOString().slice(0, 10)` thay vì local `getFullYear/getMonth/getDate` *(lần 1 `06-mutation-M7-red.txt` survived ở 12:00 trưa, lần 2 `-local-midnight.txt` RED ở 00:30)* | `formats local midnight Date without UTC timezone drift` (1 failed) | `06-mutation-M7-red-local-midnight.txt` → `06-mutation-M7-restored-green.txt` | **Khớp Planned M1** (Date conversion UTC drift) |
| `10-mutation-sort-reset` | `filter.ts` (`onReset`) | Bỏ khôi phục `draftSort` về `baselineSort` trong `onReset()` | `restores initialSort baseline on reset and clears sortDirty` (1 failed) | `10-mutation-sort-reset-red.txt` → `10-mutation-sort-reset-restored-green.txt` | **Khớp Planned M8** (Sort baseline reset) |
| `11-mutation-sort-disabled-guard` | `filter.ts` (`onSortFieldChange`) | Bỏ guard `if (this.disabled() || this.loading()) return;` | `ignores sort interactions when disabled or loading` (1 failed) | `11-mutation-sort-disabled-guard-red.txt` → `11-mutation-sort-disabled-guard-restored-green.txt` | Kiểm chứng Sort Disabled Handler Guard *(đính chính: trước đây ghi nhầm là M9 Overlay Enter)* |
| `31-mutation-r1-resurrection` | `filter.ts` (`reconcileFields`) | Bỏ xóa `draftSort` khi field đang sort bị gỡ khỏi `fields()` | `does NOT resurrect draftSort when a field is removed from fields() and re-added` (1 failed) | `31-mutation-r1-resurrection-red.txt` → `31-mutation-r1-resurrection-restored-green.txt` | **Khớp Planned M8** (Stale sort cleanup & no revival) |
| `32-mutation-r2-direction-disable` | `filter.ts` (`syncSortControlStates`) | Bỏ disable `sortDirectionControl` khi `draftSort() === null` | 4 tests failed (disabled state của Sort Direction khi sort null) | `32-mutation-r2-direction-disable-red.txt` → `32-mutation-r2-direction-disable-restored-green.txt` | Kiểm chứng R2 Sort Direction Disabled State |
| `33-mutation-r3-select-pt-aria` | `filter.ts` (`getSelectPt`) | Bỏ truyền `aria-invalid` / `aria-describedby` vào `pt.label` của `p-select` | 2 tests failed (native combobox error ARIA cho Select) | `33-mutation-r3-select-pt-aria-red.txt` → `33-mutation-r3-select-pt-aria-restored-green.txt` | Kiểm chứng R3 Native Combobox ARIA |
| Navigator Result-r1 Mutation | `filter.ts` (`onApply` / `onFormSubmit`) | Navigator đột biến bỏ guard kiểm tra valid trong `onApply` | 1 assertion RED (`does not emit filterApply when form is invalid`) | Xác nhận tại `validation/2026-10-24-app-filter-result-r1/review.md` | **Khớp Planned M3** (Invalid submit guard) |

   - **Kế hoạch chạy các Mutation còn thiếu — Tách riêng từng Mutant đơn lẻ (1 Mutant = 1 Lỗi độc lập, chỉ chạy `filter.spec.ts`, không gộp chung):**

| Mã Mutant Mới | Tệp & Vị trí Đột biến Đơn lẻ | Hành vi Đột biến Cụ thể (Không gộp lỗi khác) | Ca Test & Assertion Mục tiêu Phải Đỏ (RED) | Quy trình Khôi phục |
| --- | --- | --- | --- | --- |
| **Mutant M4-InitEmit** (Planned M4) | `src/app/shared/filter/filter.ts` (`ngOnInit`) | Chỉ thêm phát `this.emitValuesChange()` ở cuối `ngOnInit()` (giữ nguyên `{ emitEvent: false }` ở toàn bộ các hàm reconciliation sau init). | Ca kiểm `does not emit valuesChange, filterApply, or filterReset on initialization`: đỏ tại assertion `expect(host.valuesChangeEvents.length).toBe(0)`. | Khôi phục byte-exact `filter.ts` (kiểm SHA-256) → chạy lại `filter.spec.ts` GREEN. |
| **Mutant M7-ReconcileSilent** (Planned M7) | `src/app/shared/filter/filter.ts` (`reconcileInitialValues`) | Chỉ đổi `{ emitEvent: false }` thành `{ emitEvent: true }` khi cập nhật control từ `initialValues` mới sau khi component đã khởi tạo (`this.isInitialized === true`), không đụng tới `ngOnInit`. | Ca kiểm reconciliation khi parent đổi `initialValues` trên form pristine sau init: đỏ tại assertion `expect(host.valuesChangeEvents.length).toBe(0)` (trong khi test 0 init emit vẫn xanh). | Khôi phục byte-exact `filter.ts` (kiểm SHA-256) → chạy lại `filter.spec.ts` GREEN. |
| **Mutant M5a-ControlDisable** (Planned M5 — phần control) | `src/app/shared/filter/filter.ts` (`syncControlDisabledStates`) | Chỉ bỏ lệnh `control.disable({ emitEvent: false })` khi `shouldDisable` là `true` (giữ nguyên logic đóng Popover/nested Select). | Ca kiểm `disables all form controls when disabled or loading is true`: đỏ tại assertion `expect(control.disabled).toBe(true)`. | Khôi phục byte-exact `filter.ts` (kiểm SHA-256) → chạy lại `filter.spec.ts` GREEN. |
| **Mutant M5b-OverlayLockClose** (Planned M5/R4 — phần đóng overlay khi khóa) | `src/app/shared/filter/filter.ts` (effect đóng Sort Popover & nested `Select` khi `loading`/`disabled` bật) | Chỉ bỏ lệnh đóng `sortFieldSelect()?.hide()` và `sortPopover()?.hide()` khi `disabled() || loading()` chuyển sang `true` (giữ nguyên `syncControlDisabledStates`). | Ca kiểm đóng Sort Popover & nested `Select` khi chuyển sang `loading = true` / `disabled = true`: đỏ tại assertion kiểm tra `overlayVisible` đóng. | Khôi phục byte-exact `filter.ts` (kiểm SHA-256) → chạy lại `filter.spec.ts` GREEN. |
| **Mutant M-R3-FocusReturn** (R3 Focus Return) | `src/app/shared/filter/filter.ts` (`onSortPopoverHide`) | Chỉ bỏ lệnh `triggerBtn.focus()` khi `closeReason === 'escape'`. | Ca kiểm `restores focus to the instance native sort trigger button after Escape closes the sort popover`: đỏ tại assertion `expect(document.activeElement).toBe(nativeTriggerButton)`. | Khôi phục byte-exact `filter.ts` (kiểm SHA-256) → chạy lại `filter.spec.ts` GREEN. |

4. **Đính chính báo cáo lỗi MCP `chrome-devtools` ở lượt r3:**
   - Lượt r3 (`13:15:07Z`): Lệnh gọi `mcp__chrome-devtools__list_pages` truyền `{ reason: "Check open browser pages for Section 9 filter verification" }` bị từ chối bởi schema validation `Input validation error: Invalid arguments for tool list_pages: Unrecognized key: "reason"` và không có lần gọi `{}` tiếp theo trong lượt đó.
   - Lỗi Chrome profile lock (`The browser is already running for C:\Users\hhhtt\.cache\chrome-devtools-mcp\chrome-profile`) là bằng chứng lịch sử hợp lệ của lượt r2 (`12:15:39Z`). Giữ nguyên toàn bộ raw logs lịch sử và đính chính rõ nguyên nhân của từng lượt.

### 4. Các bước thực hiện của Đợt 3 (Chỉ sửa trên đường dẫn/class hiện hành sau khi Navigator duyệt Delta Plan r5)

| # | Bước thực hiện | File tác động | Cách kiểm chứng |
| --- | --- | --- | --- |
| 1 | Sửa R3 trong `src/app/shared/filter/filter.html` và `src/app/shared/filter/filter.ts`:<br>- Gỡ `(keydown.escape)="$event.stopPropagation()"` khỏi `<p-popover #sortPopover>`, bỏ `[ariaLabel]` dư thừa trên 2 Sort `<p-select>` (giữ `[ariaLabelledBy]` trỏ tới `<label>` thực).<br>- Thêm `#sortTriggerButton`, `#sortFieldSelect`, `#sortDirectionSelect`, `(onShow)`, `(onHide)`.<br>- Cài đặt `sortPopoverCloseReason` (`'escape' | 'outside' | 'programmatic-lock' | null`), kiểm tra lại `document.activeElement` tại `onHide` để trả focus về đúng native `<button>` của instance khi đóng bằng `Escape` và tuyệt đối không giành focus từ target hợp lệ bên ngoài.<br>- Đóng cả `sortFieldSelect` / `sortDirectionSelect` lẫn `sortPopover` khi `loading` hoặc `disabled` chuyển sang `true`. | `src/app/shared/filter/filter.html`, `src/app/shared/filter/filter.ts` | `npm run build` và `npm run lint` qua `run-evidence.ps1` |
| 2 | Cập nhật `src/app/shared/filter/filter.spec.ts` (Giải quyết R4):<br>- Thay test spy `stopPropagation` bằng regression chọn option thực trên native keyboard owner của `Select` / `Popover` và assert state selection + `valuesChange` + `applyEvents.length === 0`.<br>- Bổ sung test native `[role="combobox"]` → `<label>` association (`aria-labelledby`) cho Sort Field & Sort Direction.<br>- Bổ sung test `boolean` `required: true` render `role="alert"` tại `errorId` và gắn `aria-invalid="true"` + `aria-describedby` trên native `[role="combobox"]`.<br>- Bổ sung test đóng cả nested `Select` lẫn `Sort Popover` khi `loading`/`disabled` bật.<br>- Bổ sung các test R3 focus return (Escape đóng Popover trả focus về native trigger; nested Escape chỉ đóng dropdown con; focus/click ra ngoài không bị giành focus; khóa/destroy/reopen). | `src/app/shared/filter/filter.spec.ts` | `npm test -- --watch=false --include=src/app/shared/filter/filter.spec.ts` qua `run-evidence.ps1` |
| 3 | Chạy 5 kịch bản Mutation đơn lẻ tách biệt (`Mutant M4-InitEmit`, `Mutant M7-ReconcileSilent`, `Mutant M5a-ControlDisable`, `Mutant M5b-OverlayLockClose`, `Mutant M-R3-FocusReturn`) trên `src/app/shared/filter/filter.ts` với `filter.spec.ts`: chứng minh từng assertion tương ứng RED → restore byte-exact (kiểm SHA-256) → GREEN. | `src/app/shared/filter/filter.ts` | Ghi log evidence mới tại `.sdd/evidence/2026-10-24-shared-app-filter-component/` qua `run-evidence.ps1` |
| 4 | Chạy đầy đủ 6 cổng chất lượng (`build`, `lint`, `format:check`, `test -- --watch=false`, `api:check`, `check:licenses`) + `npx tsc --noEmit -p tsconfig.spec.json` và thử kiểm chứng trình duyệt thật cho R3 focus return & Tab tiếp tục từ trigger. | Không sửa file | Ghi log evidence mới qua `run-evidence.ps1` và dừng ở trạng thái `REVIEW` |
| 5 | Bổ sung R4 theo Navigator review r4 (`src/app/shared/filter/filter.spec.ts`):<br>- Native selection asserts delta count đúng 1 cho từng selection.<br>- Lock/empty fields test asserts draft sort preservation và 0 unwanted emits khi khóa.<br>- Lifecycle regression tests: late outside pointerdown/focusin hủy pending restore; cleanup khi hide/destroy/reopen; cô lập giữa nhiều instances.<br>- Chạy 2 mutation bổ sung tách biệt: `Mutant M-R4-Cancellation` (pointerdown omit -> RED target assertion `expect(document.activeElement).not.toBe(sortBtn)` -> restore exact GREEN) và `Mutant M7-Reconcile-PostInit` (omit `control.setValue` in `reconcileInitialValues` -> init GREEN, line 691 RED after parent update -> restore exact GREEN). | `src/app/shared/filter/filter.spec.ts` | Ghi log evidence 71–79 qua `run-evidence.ps1`, `npm run build`, `npm run lint`, `npm run format:check`, `npx tsc --noEmit -p tsconfig.spec.json`, dừng ở `REVIEW`. |

- **Lệnh kiểm chứng bổ sung R4 đã chạy (sau Navigator review r4):**
  - `npm test -- --watch=false --include=src/app/shared/filter/filter.spec.ts`: EXIT_CODE=0, `.sdd/evidence/2026-10-24-shared-app-filter-component/72-filter-spec-r4-all-green.txt` và `79-filter-spec-final.txt` (58/58 tests passed).
  - `Mutant M-R4-Cancellation` (Cancellation on outside pointerdown): RED (`73-mutation-M-R4-Cancellation-red.txt`, 3 failed, target assertion `expect(document.activeElement).not.toBe(sortBtn)` line 1733 RED) -> restore byte-exact (SHA-256 `C84A4FE27B2354D2C2EE047CE85AD5904A4512560278643135F7CC4E3229BB55`) -> GREEN (`73-mutation-M-R4-Cancellation-restored-green.txt`, 58 passed).
  - `Mutant M7-Reconcile-PostInit` (Reconciliation after init separated from M4): RED (`74-mutation-M7-Reconcile-PostInit-red.txt`, 2 failed; init tests & line 678 GREEN, target assertion line 691 `expect(filterComp.form.get('keyword')?.value).toBe('serverProvidedKeyword')` RED after parent update) -> restore byte-exact -> GREEN (`74-mutation-M7-Reconcile-PostInit-restored-green.txt`, 58 passed).
  - `npm run lint`: EXIT_CODE=0, `.sdd/evidence/2026-10-24-shared-app-filter-component/75-lint-final-2.txt` (0 errors, 0 warnings dưới `--max-warnings 0`).
  - `npm run format:check`: EXIT_CODE=0, `.sdd/evidence/2026-10-24-shared-app-filter-component/76-format-check-final.txt` (All matched files use Prettier code style).
  - `npx tsc --noEmit -p tsconfig.spec.json`: EXIT_CODE=0, `.sdd/evidence/2026-10-24-shared-app-filter-component/77-type-check-spec.txt` (0 type errors).
  - `npm run build`: EXIT_CODE=0, `.sdd/evidence/2026-10-24-shared-app-filter-component/78-build-final.txt` (Initial total 872.28 kB, dưới ngưỡng 900 kB cảnh báo).
  - `.claude/.state/build-dirty` check qua `build-check.ps1`: sạch (`Test-Path` = False).

---

## [SUPERSEDED bởi Delta Plan r5 ngày 2026-10-25] Delta Plan r4 — Giải quyết R3–R4 từ Result r3 & Refactor cấu trúc theo phạm vi sở hữu

> **Ghi chú lịch sử (SUPERSEDED):** Mục Delta Plan r4 dưới đây được giữ lại để bảo toàn lịch sử review snapshot `2026-10-25-app-filter-plan-r4`. Theo quyết định tại `validation/2026-10-25-app-filter-plan-r4/review.md`, phần di chuyển/đổi tên/tách `models/`, `constants/`, `utils/`, `calendar-date.util.ts` trong mục này **đã bị hủy bỏ khỏi task hiện tại và chuyển sang task refactor riêng** sau khi Filter được nghiệm thu. Chỉ mục **Delta Plan r5** phía trên là có hiệu lực thực thi cho task này.

- **Trạng thái Delta Plan r4:** **DRAFT / CHỜ DUYỆT** (chỉ cập nhật plan, chưa sửa code, chưa chạy `/check-constraints`).
- **Baseline:** Snapshot COMPLETE `2026-10-24-app-filter-result-r3` (1793 files / 35 test files; manifest SHA-256 `0E90BCD707E838AFB445472A3FF76B7D6F1BB33AEAE5136C9A57C778CCD6EB4F`, plan SHA-256 `0F719819F8746F7221FF1161EAA3E84C2A9CFF036A6DF8A088E83A0CA030FCBD`).
- **Căn cứ review:** `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-24-app-filter-result-r3\review.md` và quy tắc tổ chức theo phạm vi sở hữu tại `.rules/angular.md` (người dùng chốt 2026-10-25).
- **Bảo toàn các phần đã được Navigator chấp nhận tại Result r3:**
  - **R1 (Đã nhận):** Remove → re-add field không tự hồi sinh `initialSort` pristine; Reset chủ động khôi phục baseline `initialValues`/`initialSort`; dirty parent `initialSort` → Apply → Reset; chuyển đổi `date` ↔ `text` giữ nguyên `dirty`/`touched`; tách bạch envelope `{ values, sort }` chống đụng độ khóa `sortBy`/`sortType`; nhân bản độc lập payload (`cloneFilterValues` + `cloneFilterSort`).
  - **R2 (Đã nhận):** Typed sort controls (`sortFieldControl`, `sortDirectionControl`) tự động disable khi `draftSort === null` (đối với direction), `fields` rỗng, `loading` hoặc global `disabled`; unlock giữ nguyên draft; `loading` đóng Popover và giữ nguyên draft/count.
  - **R3 (Phần đã nhận):** Native `Select`, `MultiSelect`, `InputNumber`, `DatePicker` truyền đúng `aria-invalid` và `aria-describedby` vào phần tử tương tác native qua PassThrough (`pt`); 3 bảng JSON inspection tại Demo dùng semantic tokens đọc rõ trên cả Light và Dark mode; responsive 1280/768/375/320 không tràn ngang.
  - **Ranh giới bất biến:** Không mở lại các task đã DONE (`AppLayout` sidebar/topbar, typography Inter 14px, auth, routing, i18n), không tự refactor lan sang `core/*` hoặc `features/*` khác, không sửa file governance (`AGENTS.md`, `CLAUDE.md`, `.rules/*`, ADR/SPEC, `CONSTITUTION.md`), không thay đổi `package.json`, `tsconfig.json`, `eslint.config.mjs`.

### 1. Giải quyết R3 [P2] — Escape đóng Sort Popover mất focus về `BODY`

- **Hiện trạng & Nguyên nhân gốc (`filter.html:238–245`, `filter.ts`):**
  - Template `<p-popover #sortPopover>` đang đặt `(keydown.escape)="$event.stopPropagation()"` và không quản lý trả focus sau khi đóng.
  - Trong PrimeNG 21 (`primeng-popover.mjs` & `primeng-select.mjs`):
    - Khi một `p-select` con bên trong Popover đang mở (`overlayVisible === true`), `Select.onEscapeKey(event)` đã tự gọi `this.hide(true); event.preventDefault(); event.stopPropagation();` — tức là nhấn `Escape` lần 1 chỉ đóng dropdown con và trả focus về combobox của `p-select` đó mà không lan tới `document`.
    - Khi các dropdown con đã đóng và focus đang nằm trong Popover, nhấn `Escape` kích hoạt `Popover.onEscapeKeydown` (`@HostListener('document:keydown.escape')` → `this.hide()`). Khi animation đóng kết thúc (`(pMotionOnAfterLeave)="onAnimationEnd()"`), `Popover.onAnimationEnd()` hủy container khỏi DOM (`this.onContainerDestroy()`) rồi phát `this.onHide.emit({})`. Vì phần tử đang giữ focus bị gỡ khỏi DOM và Popover không tự trả focus, `document.activeElement` bị rơi về `document.body` (`activeTag=BODY, focusedTrigger=false` trong `browser-focus-return.json`).
- **Giải pháp kỹ thuật qua Public API PrimeNG 21:**
  1. **Template (`app-filter.html`):**
     - Gắn template reference `#sortTriggerButton` lên `<p-button>` mở Sort Popover để truy xuất phần tử `<button>` native đúng của instance hiện hành.
     - Gắn `#sortFieldSelect` và `#sortDirectionSelect` lên 2 thẻ `<p-select>` bên trong Popover để kiểm tra `overlayVisible` và đóng đồng bộ khi khóa.
     - Trên `<p-popover #sortPopover>`:
       - **Gỡ bỏ** `(keydown.escape)="$event.stopPropagation()"` phản tác dụng.
       - Lắng nghe `(onShow)="onSortPopoverShow()"` và `(onHide)="onSortPopoverHide()"`.
       - Lắng nghe `(keydown.escape)="onSortPopoverEscapeKeydown($event)"` trên vùng nội dung Popover để ghi nhận ý định đóng bằng phím `Escape` khi không có nested `Select` nào đang mở.
  2. **Logic quản lý Focus Return & Lifecycle trong `AppFilterComponent` (`app-filter.ts`):**
     - Khai báo `viewChild` cho `#sortPopover` (`Popover`), `#sortTriggerButton` (`ElementRef<HTMLElement>`), `#sortFieldSelect` (`Select`), và `#sortDirectionSelect` (`Select`).
     - Theo dõi cờ `private shouldRestoreSortTriggerFocus = false`:
       - Khi nhấn `Escape` bên trong Popover (và cả `sortFieldSelect()?.overlayVisible` lẫn `sortDirectionSelect()?.overlayVisible` đều là `false`), hoặc khi bắt đầu đóng Popover mà `document.activeElement` đang nằm bên trong Popover container, đặt `this.shouldRestoreSortTriggerFocus = true`.
       - Nếu người dùng đóng Popover bằng cách click/focus vào một phần tử hợp lệ bên ngoài Popover (tại thời điểm đóng, `document.activeElement` là một phần tử cụ thể ngoài Popover container và khác `document.body` / `document.documentElement`), đặt `this.shouldRestoreSortTriggerFocus = false` để **không giành focus** khỏi phần tử mà người dùng vừa chọn.
       - Khi đóng cưỡng bức do `disabled()` hoặc `loading()` chuyển sang `true` (hoặc `fields().length === 0`), đặt `this.shouldRestoreSortTriggerFocus = false` trước khi gọi `hide()`.
     - Trong handler `onSortPopoverHide()` (được PrimeNG 21 gọi ngay trong `onAnimationEnd()` sau khi overlay thực sự đóng và gỡ khỏi DOM):
       - Kiểm tra: nếu `(this.shouldRestoreSortTriggerFocus || document.activeElement === document.body)` (khi việc mở/đóng xuất phát từ tương tác bàn phím/nội bộ Popover), component chưa bị destroy (`!this.isDestroyed`), và bộ lọc không bị khóa (`!this.disabled() && !this.loading() && this.fields().length > 0`):
       - Truy xuất native `<button>` của đúng instance (`const triggerBtn = this.getSortTriggerNativeButton()`), kiểm tra `triggerBtn !== null && triggerBtn.isConnected && !triggerBtn.disabled`, rồi gọi `triggerBtn.focus()`.
       - Đặt lại `this.shouldRestoreSortTriggerFocus = false`.
       - Tuyệt đối không override motion cleanup nội bộ của PrimeNG, không tạo custom focus trap, và không dùng `setTimeout` delay cố định.
  3. **Đóng sạch Nested Select khi chuyển sang `loading` / `disabled`:**
     - Trong effect theo dõi `disabled()` / `loading()` / `fields().length === 0`: trước khi gọi `this.sortPopover()?.hide()`, gọi `this.sortFieldSelect()?.hide()` và `this.sortDirectionSelect()?.hide()` để đảm bảo nếu người dùng đang mở dở dropdown Sort Field hoặc Sort Direction bên trong Popover mà bộ lọc bị khóa, cả dropdown con lẫn Popover cha đều đóng sạch sẽ, giữ nguyên `draftSort` và không phát emit giả.

### 2. Giải quyết R4 [P2] — Native Regressions, Sort/Boolean/Overlay Lifecycle Tests, Chuẩn hóa Mapping Mutation M1–M9 & Đính chính Báo cáo MCP

1. **Thay thế test spy `stopPropagation` trên host bằng Regression chọn option & kiểm tra Output thực tế (`app-filter.spec.ts`):**
   - Loại bỏ các bài test chỉ `vi.spyOn(enterEvent, 'stopPropagation')` và dispatch sự kiện giả lên thẻ host `<p-select>` / `<p-popover>` (trước đây tại `filter.spec.ts:242–299`).
   - Thay bằng regression tương tác trên phần tử native keyboard owner của PrimeNG `Select` (`[role="combobox"]` / option trong overlay):
     - Mở dropdown `Select` của trường `status`, điều hướng/chọn option bằng tương tác bàn phím/selection của PrimeNG `Select`, xác minh:
       - Giá trị của `form.get('status')?.value` cập nhật sang option vừa chọn (`'active'`).
       - `valuesChange` phát đúng 1 lần với `values['status'] === 'active'` và `dirty === true`.
       - `filterApply` **không** phát (`applyEvents.length === 0`).
     - Tương tự trong Sort Popover: mở Popover, chọn trường sắp xếp qua `sortFieldSelect` và nhấn `Enter` trên combobox/nút bên trong Popover → `draftSort` cập nhật sang `{ sortBy: 'keyword', sortType: 'ASC' }`, `valuesChange` phát đúng 1 lần, và `applyEvents.length === 0`.
   - Ghi chú rõ ràng trong spec và plan: jsdom không tự cài đặt cơ chế HTML implicit form submission khi nhấn phím Enter trong `<input>`; do đó ở tầng unit test Vitest/jsdom, ta kiểm chứng handler `onFormKeydownEnter` + `(ngSubmit)` phát đúng 1 lần `filterApply` cho `<input>` text/number và `0` lần khi sự kiện xuất phát từ overlay/combobox, còn cơ chế implicit submit của trình duyệt thật được kiểm chứng bằng browser thật (Navigator CUA browser proof đã xác nhận `text Enter 0→1`, `number Enter 1→2`, `Select keyboard giữ nguyên 2`).
2. **Bổ sung Regression cho Sort Native Labels, Boolean Native Required Error & Nested Select Loading (`app-filter.spec.ts`):**
   - **Sort Native Combobox → Label Association:** Mở Sort Popover, truy vấn trực tiếp 2 phần tử native `[role="combobox"]` của Sort Field và Sort Direction bên trong Popover DOM; assert:
     - `aria-labelledby` của từng combobox khớp chính xác với `id` của thẻ `<label>` tương ứng (`getSortFieldLabelId()`, `getSortDirectionLabelId()`).
     - Thẻ `<label>` có `id` đó thực sự tồn tại trong DOM với nội dung dịch đúng (`'common.filter.sort.fieldLabel'`, `'common.filter.sort.directionLabel'`), và combobox có `aria-label` hợp lệ.
   - **Boolean Native Required Error Association:** Cấu hình trường `boolean` với `required: true`, giá trị khởi tạo `null` → nhấn Apply → assert:
     - Không phát `filterApply`.
     - Phần tử thông báo lỗi `[id]="getErrorId(boolField)"` với `role="alert"` tồn tại trong DOM.
     - Phần tử native `[role="combobox"]` của `boolean` `p-select` có `aria-invalid="true"` và `aria-describedby` khớp chính xác với `getErrorId(boolField)`.
   - **Sort Loading/Disabled khi Nested `Select` đang mở:** Mở Sort Popover → mở tiếp dropdown của `sortFieldSelect` (`sortFieldSelect.overlayVisible === true`) → chuyển input `loading` sang `true` (và kiểm tương tự với `disabled = true`) → assert cả `sortFieldSelect.overlayVisible` lẫn `sortPopover.overlayVisible` đều về `false`, `draftSort` giữ nguyên và không phát `valuesChange` hay `filterApply` giả.
   - **Escape Focus Return & Lifecycle Regressions (R3):**
     - Mở Sort Popover → đặt focus vào native `[role="combobox"]` của Sort Field (khi dropdown con đã đóng) → nhấn `Escape` → khi Popover đóng hoàn tất (`onHide`), assert `document.activeElement` chính là phần tử `<button>` native của nút Sắp xếp trong đúng instance.
     - Mở Sort Popover → mở dropdown con của Sort Field (`overlayVisible === true`) → nhấn `Escape` lần 1: chỉ đóng dropdown con (`sortFieldSelect.overlayVisible === false`), Sort Popover vẫn mở (`sortPopover.overlayVisible === true`); nhấn `Escape` lần 2: đóng Sort Popover và trả focus về native `<button>` của nút Sắp xếp.
     - Mở Sort Popover → người dùng chuyển focus / click sang ô `<input>` của trường `keyword` bên ngoài Popover rồi Popover đóng → assert `document.activeElement` vẫn là `<input>` của trường `keyword` (không cướp focus về nút Sắp xếp).
     - Mở Sort Popover → chuyển `loading = true` (hoặc `disabled = true`, hoặc destroy component) làm Popover đóng → không focus vào nút Sắp xếp đang bị disabled; sau khi mở khóa (`loading = false`) có thể mở lại Popover và đóng bằng `Escape` trả focus bình thường.
3. **Bảng Mapping Mutation Lịch sử Chuẩn xác & Kế hoạch Bổ sung các Mutation còn thiếu:**
   - **Đối chiếu chính xác các file log lịch sử đã chạy tại `.sdd/evidence/2026-10-24-shared-app-filter-component/`:**

| Mã Log Lịch sử | Tệp Đột biến (Trước Refactor) | Hành vi Đột biến Thực tế | Assertion Bị Đỏ (RED) | Log RED & Restore GREEN | Đối chiếu với M1–M9 trong Plan |
| --- | --- | --- | --- | --- | --- |
| `06-mutation-M1` | `filter.model.ts` (`validateFilterFields`) | Bỏ `throw new Error` khi trùng `field.key` | `throws Error if duplicate keys are detected` (1 failed) | `06-mutation-M1-red.txt` → `06-mutation-M1-restored-green.txt` | Kiểm chứng Duplicate Key Guard |
| `06-mutation-M2` | `filter.model.ts` (`normalizeFilterValues`) | Thay `hasOwnProperty` bằng `rawValues?.[key] ?? field.defaultValue` | 3 tests failed (`enforces key presence...`, `converts present undefined...`, `preserves intentional null/false/0...`) | `06-mutation-M2-red.txt` → `06-mutation-M2-restored-green.txt` | **Khớp Planned M6** (Key presence vs nullish coalescing) |
| `06-mutation-M3` | `filter.ts` (`onReset`) | Gán cứng `valid: true` thay vì `this.isFormPracticallyValid()` | `evaluates real validity on reset (does not hardcode valid: true)` (1 failed) | `06-mutation-M3-red.txt` → `06-mutation-M3-restored-green.txt` | Kiểm chứng Real Validity on Reset |
| `06-mutation-M4` | `filter.ts` (`createDateRangeValidator`) | Bỏ nhánh kiểm tra `partialDateRange` khi `allowPartial === false` | `validates partial date range when allowPartial is false` (1 failed) | `06-mutation-M4-red.txt` → `06-mutation-M4-restored-green.txt` | **Khớp Planned M2** (Partial range check) |
| `06-mutation-M5` | `filter.ts` (`onReset`) | Bỏ phát `this.filterReset.emit(...)` khi bấm Đặt lại | 2 tests failed (`restores baseline values...`, `evaluates real validity on reset`) | `06-mutation-M5-red.txt` → `06-mutation-M5-restored-green.txt` | Kiểm chứng `filterReset` output *(chưa phải Planned M5 disabled propagation)* |
| `06-mutation-M6` | `filter.ts` (`onFormKeydownEnter`) | Bỏ điều kiện chặn Enter khi target nằm trong overlay PrimeNG *(lần 1 `06-mutation-M6-red.txt` survived, lần 2 `-retry.txt` RED)* | `submits on Enter key press in input but does not submit when overlay is active` (1 failed) | `06-mutation-M6-red-retry.txt` → `06-mutation-M6-restored-green.txt` | **Khớp Planned M9** (Overlay Enter isolation) |
| `06-mutation-M7` | `filter-date.util.ts` (`formatLocalDate`) | Dùng `date.toISOString().slice(0, 10)` thay vì local `getFullYear/getMonth/getDate` *(lần 1 `06-mutation-M7-red.txt` survived ở 12:00 trưa, lần 2 `-local-midnight.txt` RED ở 00:30)* | `formats local midnight Date without UTC timezone drift` (1 failed) | `06-mutation-M7-red-local-midnight.txt` → `06-mutation-M7-restored-green.txt` | **Khớp Planned M1** (Date conversion UTC drift) |
| `10-mutation-sort-reset` | `filter.ts` (`onReset`) | Bỏ khôi phục `draftSort` về `baselineSort` trong `onReset()` | `restores initialSort baseline on reset and clears sortDirty` (1 failed) | `10-mutation-sort-reset-red.txt` → `10-mutation-sort-reset-restored-green.txt` | **Khớp Planned M8** (Sort baseline reset) |
| `11-mutation-sort-disabled-guard` | `filter.ts` (`onSortFieldChange`) | Bỏ guard `if (this.disabled() || this.loading()) return;` | `ignores sort interactions when disabled or loading` (1 failed) | `11-mutation-sort-disabled-guard-red.txt` → `11-mutation-sort-disabled-guard-restored-green.txt` | Kiểm chứng Sort Disabled Guard *(đính chính: trước đây ghi nhầm là M9 Overlay Enter)* |
| `31-mutation-r1-resurrection` | `filter.ts` (`reconcileFields`) | Bỏ xóa `draftSort` khi field đang sort bị gỡ khỏi `fields()` | `does NOT resurrect draftSort when a field is removed from fields() and re-added` (1 failed) | `31-mutation-r1-resurrection-red.txt` → `31-mutation-r1-resurrection-restored-green.txt` | **Khớp Planned M8** (Stale sort cleanup & no revival) |
| `32-mutation-r2-direction-disable` | `filter.ts` (`syncSortControlStates`) | Bỏ disable `sortDirectionControl` khi `draftSort() === null` | 4 tests failed (disabled state của Sort Direction khi sort null) | `32-mutation-r2-direction-disable-red.txt` → `32-mutation-r2-direction-disable-restored-green.txt` | Kiểm chứng R2 Sort Direction Disabled State |
| `33-mutation-r3-select-pt-aria` | `filter.ts` (`getSelectPt`) | Bỏ truyền `aria-invalid` / `aria-describedby` vào `pt.label` của `p-select` | 2 tests failed (native combobox error ARIA cho Select) | `33-mutation-r3-select-pt-aria-red.txt` → `33-mutation-r3-select-pt-aria-restored-green.txt` | Kiểm chứng R3 Native Combobox ARIA |
| Navigator Result-r1 Mutation | `filter.ts` (`onApply` / `onFormSubmit`) | Navigator đột biến bỏ guard kiểm tra valid trong `onApply` | 1 assertion RED (`does not emit filterApply when form is invalid`) | Xác nhận tại `validation/2026-10-24-app-filter-result-r1/review.md` | **Khớp Planned M3** (Invalid submit guard) |

   - **Các kịch bản Mutation còn thiếu sẽ chạy bổ sung trên code sau Refactor (chỉ chạy spec mục tiêu `app-filter.spec.ts`, kiểm chứng RED → restore byte/hash exact → GREEN, không chạy lại các mutation cũ):**
     - **Bổ sung Planned M4 (Init emit isolation) & Planned M7 (Reconciliation `{ emitEvent: false }` isolation):** Trong `src/app/shared/components/app-filter/app-filter.ts`, đột biến đổi `{ emitEvent: false }` thành `{ emitEvent: true }` khi đồng bộ giá trị từ `reconcileValues` / `syncControlDisabledStates` → chạy `app-filter.spec.ts` chứng minh các ca kiểm `emits 0 events on initialization` và `does not emit valuesChange when initialValues or fields change programmatically` bị FAIL (assertion RED) → khôi phục byte-exact kèm kiểm SHA-256 → chạy lại GREEN.
     - **Bổ sung Planned M5 (Disabled / Loading propagation to controls & nested overlays):** Trong `src/app/shared/components/app-filter/app-filter.ts`, đột biến bỏ `control.disable({ emitEvent: false })` trong `syncControlDisabledStates()` và bỏ đóng Popover/nested Select khi `loading`/`disabled` bật → chạy `app-filter.spec.ts` chứng minh các ca kiểm `disables all controls when disabled or loading is true` và `closes sort popover and nested select when loading becomes true` bị FAIL (assertion RED) → khôi phục byte-exact kèm kiểm SHA-256 → chạy lại GREEN.
     - **Bổ sung Planned M-R3-Focus (Escape Popover Focus Return):** Trong `src/app/shared/components/app-filter/app-filter.ts`, đột biến bỏ lời gọi `triggerBtn.focus()` trong `onSortPopoverHide()` → chạy `app-filter.spec.ts` chứng minh ca kiểm `restores focus to the instance native sort trigger button after Escape closes the sort popover` bị FAIL (assertion RED) → khôi phục byte-exact kèm kiểm SHA-256 → chạy lại GREEN.
4. **Đính chính báo cáo lỗi MCP `chrome-devtools` của lượt r3:**
   - Lượt r3 (`13:15:07Z`): Lệnh gọi `mcp__chrome-devtools__list_pages` truyền `{ reason: "Check open browser pages for Section 9 filter verification" }` đã trả về lỗi kiểm tra schema `Input validation error: Invalid arguments for tool list_pages: Unrecognized key: "reason"` và không có lệnh gọi `{}` không tham số nào trong lượt r3 đó. Do đó nguyên nhân thất bại của tool call ở lượt r3 là **schema validation error do truyền key `reason`**, không phải Chrome profile lock; còn lỗi Chrome profile lock (`The browser is already running for C:\Users\hhhtt\.cache\chrome-devtools-mcp\chrome-profile`) là bằng chứng lịch sử thật của lượt r2 (`12:15:39Z`).
   - Trong đợt triển khai tới, khi kiểm tra MCP browser sẽ gọi đúng chữ ký thực tế và giữ nguyên raw output; nếu gặp profile busy/timeout thật thì ghi nhận trung thực `UNVERIFIED` mà không đổi cấu hình MCP hay can thiệp tiến trình khác.

### 3. Thiết kế Refactor cấu trúc theo phạm vi sở hữu (`src/app/shared/components/app-filter/` & `src/app/shared/utils/`)

Tuân thủ quy tắc tại `.rules/angular.md` › *"Đặt tên file"* và *"Cấu trúc theo phạm vi sở hữu và refactor (người dùng chốt 2026-10-25)"*:

- **Cây thư mục sau khi Refactor:**
  ```text
  src/app/shared/
    utils/
      calendar-date.util.ts            # Tiện ích ngày lịch YYYY-MM-DD độc lập (từ filter-date.util.ts)
      calendar-date.util.spec.ts       # Unit tests cho calendar-date.util.ts (từ filter-date.util.spec.ts)
    components/
      app-filter/
        models/
          app-filter.model.ts          # CHỈ chứa interfaces & types của Filter (tách từ filter.model.ts)
        constants/
          app-filter.constants.ts      # Hằng số cấu hình thực tế của AppFilterComponent (không tạo file rỗng)
        utils/
          app-filter.util.ts           # Runtime helpers & typed accessors của Filter (tách từ filter.model.ts)
          app-filter.util.spec.ts      # Compile-time negative checks & runtime tests (từ filter.model.spec.ts)
        app-filter.ts                  # Class AppFilterComponent, selector 'app-filter' (từ filter.ts)
        app-filter.html                # Template của AppFilterComponent (từ filter.html)
        app-filter.spec.ts             # Unit tests của AppFilterComponent (từ filter.spec.ts)
  ```
- **Bảng chi tiết các file di chuyển / tách / xóa / cập nhật:**

| Thao tác | File Nguồn (Baseline Result r3) | File Đích (Delta Plan r4) | Nội dung & Quy tắc Ranh giới |
| --- | --- | --- | --- |
| **Di chuyển & Đổi tên** | `src/app/shared/filter/filter-date.util.ts`<br>`src/app/shared/filter/filter-date.util.spec.ts` | `src/app/shared/utils/calendar-date.util.ts`<br>`src/app/shared/utils/calendar-date.util.spec.ts` | Giữ nguyên 4 hàm thuần xử lý ngày lịch local `YYYY-MM-DD` (`isValidCalendarDateString`, `formatLocalDate`, `parseLocalDate`, `compareCalendarDates`) và toàn bộ unit tests. Độc lập 100%, không import ngược component, feature, layout, core hay model riêng của Filter. |
| **Tách Models (Pure Types)** | `src/app/shared/filter/filter.model.ts` (lines 1–164) | `src/app/shared/components/app-filter/models/app-filter.model.ts` | **Chỉ chứa types và interfaces**: `FilterOption`, `BaseFilterField`, 7 interfaces trường (`FilterTextField`..`FilterBooleanField`), `FilterField`, `FilterFieldValue`, `FilterValues`, `SortDirection`, `FilterSort`, `FilterChangePayload`, `FilterApplyPayload`, `FilterResetPayload`, `FilterControlValue`, `TranslatedFilterOption`. Tuyệt đối không chứa hàm runtime hay import ngược. |
| **Tách Constants thực tế** | Các hằng số cố định trong `filter.ts` / `filter.html` / `filter.model.ts` | `src/app/shared/components/app-filter/constants/app-filter.constants.ts` | Chứa các hằng số cấu hình có nhu cầu thật của Filter: `DEFAULT_SORT_DIRECTION` (`'ASC'`), `SORT_DIRECTIONS` (`['ASC', 'DESC']`), `DEFAULT_MAX_SELECTED_LABELS` (`2`), `DEFAULT_NUMBER_STEP` (`1`), `FILTER_DATE_PICKER_FORMAT` (`'dd/mm/yy'`), `OVERLAY_ENTER_ISOLATION_SELECTOR`. Chỉ `import type { SortDirection } from '../models/app-filter.model'`. |
| **Tách Runtime Utils & Spec** | `src/app/shared/filter/filter.model.ts` (lines 171–594)<br>`src/app/shared/filter/filter.model.spec.ts` | `src/app/shared/components/app-filter/utils/app-filter.util.ts`<br>`src/app/shared/components/app-filter/utils/app-filter.util.spec.ts` | Chứa các hàm runtime thuần của Filter: `validateFilterFields`, `getEmptyFilterValue`, `normalizeFilterValues`, `normalizeSingleFieldValue`, `cloneFilterValues`, `cloneFilterSort`, `normalizeFilterSort`, và 9 hàm typed accessors (`getTextFilterValue`, `getNumberFilterValue`, `getSelectStringFilterValue`, `getSelectNumberFilterValue`, `getMultiSelectStringFilterValue`, `getMultiSelectNumberFilterValue`, `getDateFilterValue`, `getDateRangeFilterValue`, `getBooleanFilterValue`). Import types từ `../models/app-filter.model`, constants từ `../constants/app-filter.constants`, và date helpers từ `@shared/utils/calendar-date.util`. Giữ nguyên toàn bộ compile-time negative tests (`@ts-expect-error`) và runtime unit tests trong `app-filter.util.spec.ts`. |
| **Di chuyển, Đổi tên Class & Sửa R3–R4** | `src/app/shared/filter/filter.ts`<br>`src/app/shared/filter/filter.html`<br>`src/app/shared/filter/filter.spec.ts` | `src/app/shared/components/app-filter/app-filter.ts`<br>`src/app/shared/components/app-filter/app-filter.html`<br>`src/app/shared/components/app-filter/app-filter.spec.ts` | Đổi tên class từ `Filter` sang `AppFilterComponent`; giữ nguyên `selector: 'app-filter'` và không dùng đuôi `.component`. Cập nhật imports nội bộ (`./models/app-filter.model`, `./constants/app-filter.constants`, `./utils/app-filter.util`) và `@shared/utils/calendar-date.util`. Tích hợp sửa R3 (Escape Popover focus return & đóng nested Select khi khóa) và R4 (native keyboard selection regression, Sort/Boolean native ARIA, lifecycle tests). |
| **Xóa thư mục cũ** | `src/app/shared/filter/*` | *(Đã xóa sau khi chuyển)* | Xóa sạch thư mục `src/app/shared/filter/` để không còn file trùng lặp. |
| **Cập nhật Consumer** | `src/app/features/demo/demo.ts` | `src/app/features/demo/demo.ts` | Cập nhật import `AppFilterComponent` từ `@shared/components/app-filter/app-filter`, import types từ `@shared/components/app-filter/models/app-filter.model`, và import typed accessors từ `@shared/components/app-filter/utils/app-filter.util`. Giữ nguyên `demo.html` và `demo.spec.ts` (vì selector `<app-filter>` không đổi). |

- **Kiểm soát chiều phụ thuộc và quy tắc Alias:**
  - Giữ nguyên `@shared/*` trong `tsconfig.json`; **không** thêm `@utils/*`, **không** tạo `src/utils/`.
  - Chiều phụ thuộc nội bộ một chiều, không tạo vòng lặp:
    - `app-filter.ts` → `./models/app-filter.model`, `./constants/app-filter.constants`, `./utils/app-filter.util`, `@shared/utils/calendar-date.util`.
    - `utils/app-filter.util.ts` → `../models/app-filter.model`, `../constants/app-filter.constants`, `@shared/utils/calendar-date.util`.
    - `constants/app-filter.constants.ts` → `../models/app-filter.model` (`import type`).
    - `models/app-filter.model.ts` → không import ngược `utils`, `constants`, hay `app-filter.ts`.
    - `shared/utils/calendar-date.util.ts` → không import bất kỳ module nào khác.
  - Mọi đường dẫn tương đối nội bộ chỉ tối đa một cấp `../`; liên phạm vi giữa `shared/components/app-filter/` và `shared/utils/` dùng alias `@shared/utils/calendar-date.util`.

### 4. Các bước thực hiện và kiểm chứng của Đợt 3 (Sau khi Navigator duyệt Delta Plan r4)

| # | Bước thực hiện | File tác động | Cách kiểm chứng |
| --- | --- | --- | --- |
| 1 | Di chuyển tiện ích ngày lịch độc lập sang `src/app/shared/utils/calendar-date.util.ts` và `calendar-date.util.spec.ts`. | Tạo `src/app/shared/utils/calendar-date.util.ts`, `src/app/shared/utils/calendar-date.util.spec.ts` | `npm test -- --watch=false --include=src/app/shared/utils/calendar-date.util.spec.ts` qua `run-evidence.ps1` |
| 2 | Tách `models/app-filter.model.ts` (chỉ types/interfaces), `constants/app-filter.constants.ts` (hằng số thực), và `utils/app-filter.util.ts` + `app-filter.util.spec.ts` (runtime helpers + compile-time negative tests). | Tạo các file trong `src/app/shared/components/app-filter/{models,constants,utils}/` | `npx tsc --noEmit -p tsconfig.spec.json` và `npm test -- --watch=false --include=src/app/shared/components/app-filter/utils/app-filter.util.spec.ts` qua `run-evidence.ps1` |
| 3 | Di chuyển component sang `src/app/shared/components/app-filter/app-filter.{ts,html,spec.ts}`, đổi class thành `AppFilterComponent`, xóa thư mục cũ `src/app/shared/filter/`, cập nhật imports tại `src/app/features/demo/demo.ts`, và tích hợp bản sửa R3 (Escape Popover focus return + nested Select close on lock) cùng R4 (native keyboard selection regression, Sort/Boolean native ARIA, focus return & lifecycle regressions). | Tạo `src/app/shared/components/app-filter/app-filter.{ts,html,spec.ts}`, xóa `src/app/shared/filter/*`, sửa `src/app/features/demo/demo.ts` | `npm test -- --watch=false --include=src/app/shared/components/app-filter/app-filter.spec.ts` và `npm test -- --watch=false --include=src/app/features/demo/demo.spec.ts` qua `run-evidence.ps1` |
| 4 | Chạy 3 kịch bản Mutation bổ sung trên file đích sau Refactor (`Planned M4/M7` reconciliation silent emit, `Planned M5` disabled/loading propagation & nested Select close, `Planned M-R3-Focus` Popover Escape focus return): xác nhận assertion RED → restore byte-exact (kiểm SHA-256) → GREEN. | `src/app/shared/components/app-filter/app-filter.ts` | Ghi log evidence mới tại `.sdd/evidence/2026-10-24-shared-app-filter-component/40..45-*.txt` qua `run-evidence.ps1` |
| 5 | Chạy đầy đủ 6 cổng chất lượng (`build`, `lint`, `format:check`, `test -- --watch=false`, `api:check`, `check:licenses`) + `tsc --noEmit -p tsconfig.spec.json` và kiểm chứng trình duyệt thật cho R3 focus return (mở Sort → focus Sort Field → Escape → focus trở về native `<button>` Sort trigger → Tab tiếp tục tuần tự). | Không sửa file | Ghi log evidence mới qua `run-evidence.ps1` và bàn giao trạng thái `REVIEW` |

## Cổng review và duyệt (navigator + người dùng)

- Navigator review plan r3 ngày 2026-10-24: **APPROVED triển khai cùng phần làm rõ r3**, sau snapshot COMPLETE1761files/35testfiles `2026-10-24-app-filter-plan-r3`; manifest `FBD7347C36C9CA6A0D11E2A989B26F01CA70DCF6B0BF76E7455FD38F4B566B7E`, plan trước metadata `1FA84E22E0AE6535A45FFAE74927C3C2D89C69E3779256E540A4C8BAA383DC6E`. Audit live hashes khớp, so implementation result-r1 chỉ plan đổi, resume Skill11:00:31Z/sửa plan11:05:43Z–11:10:16Z thật. Không source mới trước approval; không chạy lại gates/browser ở review plan. Các dòng CHỜ DUYỆT bên dưới là trạng thái trước quyết định này. Resume triển khai sort+sửa R1–R4→kiểm gộp→check-constraints thật→REVIEW, không DONE.

- Người dùng bổ sung scope Sort optional & Gói sửa R1–R4 ngày 2026-10-24:
  - Bản sửa plan hiện hành: **DRAFT / CHỜ DUYỆT**.
  - Baseline implementation: snapshot COMPLETE `2026-10-24-app-filter-result-r1`, manifest `C8B42EA03236DD5B6A625FD53175BA2428A08E254748F7175A49D63AEC03EC3D`.
  - Giữ nguyên trạng thái `REVIEW`; không tự coi approval r2 bao gồm scope mới; không tick DoD/AC/DONE.
  - Sau khi Navigator review, chụp snapshot và phê duyệt bản plan r3 này, agent sẽ triển khai toàn bộ Sort optional và gói sửa R1–R4 trong một đợt duy nhất.
- Navigator review kết quả r1 ngày 2026-10-24: **CHƯA ĐẠT nghiệm thu, giữ REVIEW; trả sửa gộp R1–R4**. Review chi tiết: `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-24-app-filter-result-r1\review.md`.
- Navigator review plan r2 ngày 2026-10-24: **ĐẠT, APPROVED triển khai** theo quyền người dùng đã giao, cùng phần “Làm rõ bắt buộc của Navigator r2”.
- Snapshot navigator **trước quyết định r1**: `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\snapshots\2026-10-24-app-filter-plan-r1`, COMPLETE, 1716 files / 32 test files; manifest SHA-256 `7FEB22812916FEA93C988ABE6211F1D8495F1414A44AD2ECD8AC55E9394DD848`.
- SHA-256 file plan r1 nằm trong snapshot: `E1F94102EAA13F6C36EE6AE7F659FAF6A263D32A567FD6F6306264662DCD312F`.
- Snapshot r2 **trước approval**: `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\snapshots\2026-10-24-app-filter-plan-r2`, COMPLETE1716files / 32testfiles, manifest `FCDED6F7761398DB25427AD88C7207BF69F8CBC7826BBE6A0540096F9E7C56CA`, plan SHA-256 `6A5BE422199897C91567632B7C93BB92382EA40ECB6FDFCBF99FADC7795F4930` trước làm rõ/metadata Navigator. Audit toàn bộ live hashes khớp; so r1 chỉ plan này đổi.
- Approval triển khai: **Navigator APPROVED r2**, sau snapshot COMPLETE; không cần vòng sửa plan thêm. Agent dùng resume để triển khai theo plan và phần làm rõ, kiểm chứng gộp rồi check-constraints và bàn giao REVIEW.
- Phạm vi duyệt: shared UI + Demo, 7 loại field, explicit Apply/output/calendar date, typed config và runtime boundary/reconciliation theo phần làm rõ. Không API/route/package/config/auth/governance mới; không mở lại layout/Inter/focus/auth DONE. Chỉ Navigator tick DoD/AC/DONE sau nghiệm thu.

Agent chưa code khi thiếu snapshot/approval. Sau khi code bắt đầu, ghi thay đổi phạm vi vào Issues và quay lại review,
không tự xem approval cũ bao trùm phần bổ sung. Chỉ navigator ghi mốc snapshot; không chỉnh plan để giả khớp hash.

## Tiến độ

### Đợt 1 — Triển khai Cơ bản (Đã đạt review kết quả r1, baseline snapshot `2026-10-24-app-filter-result-r1`)

- [x] Bước 1 — Bổ sung key i18n cho Filter và Validation tại `vi.json` và `en.json`.
- [x] Bước 2 — Xây dựng Filter model tại `src/app/shared/filter/filter.model.ts`.
- [x] Bước 3 — Xây dựng tiện ích ngày `filter-date.util.ts` và test `filter-date.util.spec.ts`.
- [x] Bước 4 — Xây dựng component `Filter` (`app-filter`) tại `filter.ts` và `filter.html`.
- [x] Bước 5 — Xây dựng unit test toàn diện cho `Filter` tại `filter.spec.ts`.
- [x] Bước 6 — Thực hiện Mutation testing (7 kịch bản RED -> restore -> GREEN).
- [x] Bước 7 — Tích hợp minh họa showcase tại `/demo` và cập nhật `demo.spec.ts`.
- [x] Bước 8 — Chạy các lệnh kiểm chứng chất lượng mã nguồn qua wrapper PowerShell.
- [ ] Bước 9 — Kiểm chứng trình duyệt thật qua MCP Chrome DevTools (UNVERIFIED phía agent do MCP connection/profile busy, bàn giao Navigator CDP kiểm chứng độc lập).

### Đợt 2 — Triển khai Bổ sung (Sort Optional & Gói Sửa R1–R4 — ĐÃ HOÀN TẤT)

- [x] Bước 1 — Bổ sung key i18n cho Filter Sort (`common.filter.sort.*`) tại `vi.json` và `en.json`.
- [x] Bước 2 — Cập nhật `filter.model.ts` (FilterSort, FilterApplyPayload, FilterResetPayload, FilterControlValue, chuẩn hóa FilterChangePayload, cloneFilterSort, normalizeFilterSort) và bổ sung compile-time type tests tại `filter.model.spec.ts`.
- [x] Bước 3 — Cập nhật component `Filter` (`filter.ts`, `filter.html`): UI Popover sắp xếp, R1 single submit/overlay enter isolation, R2 type reconciliation & add field initialValues, R3 PassThrough native ARIA & semantic error tokens, R4 typed form (`FormRecord<FormControl<FilterControlValue>>`).
- [x] Bước 4 — Cập nhật unit tests tại `filter.spec.ts`: test Sort popover/clear/reconciliation, regression R1 (submit count 1, overlay Enter), regression R2 (type change, add field while dirty, independent reset clone), regression R3 (native input ARIA).
- [x] Bước 5 — Cập nhật Section 9 tại Demo (`demo.ts`, `demo.html`, `demo.spec.ts`): hiển thị applied/draft sort, Dark mode JSON contrast fix, update demo tests.
- [x] Bước 6 — Kiểm chứng compile-time types (`npx tsc --noEmit -p tsconfig.spec.json`) và chạy Mutation testing (RED -> restore byte-exact -> GREEN) gồm Sort reset (M8) và Sort disabled guard (M9).
- [x] Bước 7 — Chạy toàn bộ các lệnh kiểm chứng chất lượng mã nguồn: `build`, `lint`, `format:check`, `test -- --watch=false`, `api:check`, `check:licenses`.
- [ ] Bước 8 — Kiểm chứng trình duyệt thật qua MCP Chrome DevTools / Navigator CDP (UNVERIFIED phía agent do profile lock "The browser is already running", bàn giao Navigator CDP kiểm chứng độc lập).

### Đợt 3 — Chỉ sửa lỗi Focus R3 & Regression/Proof R4 trên đường dẫn/class hiện hành (Hoàn thành theo approval Delta Plan r5)

- [x] Bước 1 — Sửa R3 tại `src/app/shared/filter/filter.html` và `src/app/shared/filter/filter.ts` (gỡ `stopPropagation` Escape trên Popover, bỏ `ariaLabel` dư thừa khi đã có `ariaLabelledBy`, quản lý `sortPopoverCloseReason` trả focus an toàn về native trigger `<button>` khi đóng bằng Escape mà không giành focus từ target hợp lệ bên ngoài, đóng cả nested `Select` lẫn `Popover` khi `loading`/`disabled` bật).
- [x] Bước 2 — Cập nhật `src/app/shared/filter/filter.spec.ts` giải quyết R4 (thay spy `stopPropagation` bằng native selection/output regression, assert Sort native combobox `aria-labelledby` → `<label>`, assert `boolean` required error `role="alert"` & native combobox ARIA, test đóng nested `Select` khi `loading`/`disabled`, và bộ regressions cho Escape focus return / outside focus non-interference).
- [x] Bước 3 — Chạy 5 kịch bản Mutation đơn lẻ tách biệt (`Mutant M4-InitEmit`, `Mutant M7-ReconcileSilent`, `Mutant M5a-ControlDisable`, `Mutant M5b-OverlayLockClose`, `Mutant M-R3-FocusReturn`) trên `src/app/shared/filter/filter.ts` theo quy trình RED -> restore byte-exact -> GREEN.
- [x] Bước 4 — Chạy đầy đủ 6 cổng chất lượng (`build`, `lint`, `format:check`, `test -- --watch=false`, `api:check`, `check:licenses`) + `npx tsc --noEmit -p tsconfig.spec.json` và kiểm chứng trình duyệt thật cho R3 focus return & sequential Tab.
- [x] Bước 5 — Bổ sung R4 theo Navigator review r4 (`src/app/shared/filter/filter.spec.ts`):
  - Native selection asserts delta count đúng 1 cho từng selection.
  - Lock/empty fields test asserts draft sort preservation và 0 unwanted emits khi khóa.
  - Lifecycle regression tests: late outside pointerdown/focusin hủy pending restore; cleanup khi hide/destroy/reopen; cô lập giữa nhiều instances.
  - Chạy 2 mutation bổ sung tách biệt: `Mutant M-R4-Cancellation` (pointerdown omit -> RED target assertion `expect(document.activeElement).not.toBe(sortBtn)` -> restore exact GREEN) và `Mutant M7-Reconcile-PostInit` (omit `control.setValue` in `reconcileInitialValues` -> init GREEN, line 691 RED after parent update -> restore exact GREEN).
  - Tái chạy toàn bộ gates: `npm test` toàn bộ 34 suites (675 tests passed, `.sdd/evidence/2026-10-24-shared-app-filter-component/80-test-full-all.txt`), `npm run api:check` (DRIFT exit 1 thật, `81-api-check-final.txt`), `npm run check:licenses` (0 violations, `82-check-licenses-final.txt`), `npm run build` (872.28 kB, `78-build-final.txt`), `npm run lint` (0 errors, 0 warnings, `75-lint-final-2.txt`), `npm run format:check` (clean, `76-format-check-final.txt`), `npx tsc -p tsconfig.spec.json` (0 errors, `77-type-check-spec.txt`), kiểm tra build-dirty marker (`False`). Trạng thái: `REVIEW`.

## Issues Encountered

- Ở lượt r2 (`12:15:39Z`), MCP `chrome-devtools` trả lỗi profile lock `The browser is already running for C:\Users\hhhtt\.cache\chrome-devtools-mcp\chrome-profile`. Ở lượt r3 (`13:15:07Z`), lệnh gọi `mcp__chrome-devtools__list_pages` truyền `{ reason: "..." }` bị từ chối ở tầng kiểm tra schema (`Input validation error: Invalid arguments for tool list_pages: Unrecognized key: "reason"`), không có lần gọi `{}` tiếp theo trong lượt r3 đó. Đã đính chính rõ nguyên nhân từng lượt theo R4.
- `api:check` ghi nhận BE source drift đã biết (`5A3E1710E9EB5CB6582F74441DCE4288FC0EE2D098028846C3385CEC0DE14E20 != 254557809BFC9C204465C2938DE20181D3357D9B1339C07588A348C6F0583621`), sidecar MATCH (`254557809BFC9C204465C2938DE20181D3357D9B1339C07588A348C6F0583621`), exit code 1 là known drift từ các task trước.

## Yêu cầu gửi backend (nếu có)

- [Không có — task thuần UI shared component]

## Failed Attempts (không xoá — tránh thử lại cách đã hỏng)

- Dùng `as` type assertions trong test spec bị rule `@typescript-eslint/consistent-type-assertions` chặn; đã chuyển hoàn toàn sang generic `querySelector<T>()` và Angular DI `injector.get(Filter)` để loại bỏ 100% type assertion.
- Dùng `fixture.nativeElement.querySelector<HTMLElement>()` bị compiler lỗi `TS2347: Untyped function calls may not accept type arguments` vì `nativeElement` là `any`; đã chuyển sang gán biến typed `HTMLElement | null` mà không dùng type argument.

## Rollback Point

- Trạng thái trước khi thực hiện task:
  - Chưa tồn tại thư mục `src/app/shared/`.
  - Layout sidebar + topbar đã nghiệm thu DONE ngày 2026-10-24 (`2026-10-24-applayout-sidebar-topbar.md`).
  - Danh sách file dự kiến tạo mới:
    - `src/app/shared/filter/filter.model.ts`
    - `src/app/shared/filter/filter-date.util.ts`
    - `src/app/shared/filter/filter-date.util.spec.ts`
    - `src/app/shared/filter/filter.ts`
    - `src/app/shared/filter/filter.html`
    - `src/app/shared/filter/filter.spec.ts`
  - Danh sách file dự kiến sửa:
    - `public/i18n/vi.json`
    - `public/i18n/en.json`
    - `src/app/features/demo/demo.ts`
    - `src/app/features/demo/demo.html`
    - `src/app/features/demo/demo.spec.ts`
  - Hoàn tác nếu có sự cố: Xóa thư mục `src/app/shared/filter/`, khôi phục 5 file đã sửa về bản gốc trước task.

## Kết quả cuối

- Đã thay đổi và hoàn thiện (Đợt gộp r3 & Đợt sửa kết quả r2 R1–R4):
  - Tạo mới 7 file:
    - `src/app/shared/filter/filter.model.ts` (discriminated union 7 types, `FilterSort`, envelopes `{ values, sort }`, `normalizeFilterValues`, `normalizeFilterSort`, `cloneFilterSort`, typed accessors).
    - `src/app/shared/filter/filter.model.spec.ts` (kiểm chứng compile-time negative types qua ràng buộc type-level Type-Challenges pattern + runtime assertions, static config validation, option strict ID).
    - `src/app/shared/filter/filter-date.util.ts` (xử lý ngày lịch YYYY-MM-DD không UTC drift theo giờ địa phương).
    - `src/app/shared/filter/filter-date.util.spec.ts` (unit tests ngày lịch, leap year, local midnight).
    - `src/app/shared/filter/filter.ts` (standalone component OnPush zoneless, typed Reactive Forms `FormRecord<FormControl<FilterControlValue>>`, Popover sort controls, R1 no-sort-revival & preserve dirty/touched across type transitions, R2 sort direction/field programmatic disable sync, R3 PassThrough native combobox ARIA & sort popover unique IDs/labels, R4 typed form).
    - `src/app/shared/filter/filter.html` (template PrimeNG 21: inputtext, inputnumber, select, multiselect, datepicker, popover, button, messages/role="alert", semantic tokens `text-[var(--app-danger-text)]`, PassThrough bindings cho combobox a11y và sort popover dialog trigger).
    - `src/app/shared/filter/filter.spec.ts` (46 unit tests bao phủ 12 nhóm hành vi, Popover sort, R1 single submit/overlay enter/no-revival, R2 reconciliation/sync sort control states/independent reset clone, R3 PassThrough native combobox ARIA/dialog attributes).
  - Cập nhật 5 file:
    - `public/i18n/vi.json` & `public/i18n/en.json` (bổ sung key i18n cho Filter demo showcase và `common.filter.sort.*`).
    - `src/app/features/demo/demo.ts` (tích hợp Section 9 showcase với signal state, applied/reset sort, apply/reset counters, methods có JSDoc).
    - `src/app/features/demo/demo.html` (thêm Section 9 markup với controls, app-filter, và 3 inspection panels sửa tương phản Dark mode với semantic tokens `bg-[var(--app-surface-raised)] border border-[var(--app-divider)]`).
    - `src/app/features/demo/demo.spec.ts` (bổ sung mock translations và test render/apply/reset Section 9).
- Lệnh kiểm chứng đã **thực sự chạy** + exit code gốc + đường dẫn evidence (Đợt sửa r2):
  - `npm run build`: EXIT_CODE=0, `.sdd/evidence/2026-10-24-shared-app-filter-component/34-build.txt` (Initial total: 872.28 kB, trong budget 900 kB / 1.2 MB).
  - `npm run lint`: EXIT_CODE=0, `.sdd/evidence/2026-10-24-shared-app-filter-component/35-lint-2.txt` (0 errors, 0 warnings; log ban đầu bắt type assertion tại `35-lint.txt`).
  - `npm run format:check`: EXIT_CODE=0, `.sdd/evidence/2026-10-24-shared-app-filter-component/36-format-check.txt` (All matched files use Prettier code style).
  - `npm test -- --watch=false`: EXIT_CODE=0, `.sdd/evidence/2026-10-24-shared-app-filter-component/37-test.txt` (663/663 passed, 34/34 test files).
  - `npm run api:check`: EXIT_CODE=1, `.sdd/evidence/2026-10-24-shared-app-filter-component/38-api-check.txt` (Known BE source drift: `5A3E1710E9EB5CB6582F74441DCE4288FC0EE2D098028846C3385CEC0DE14E20 != 254557809BFC9C204465C2938DE20181D3357D9B1339C07588A348C6F0583621`, sidecar MATCH).
  - `npm run check:licenses`: EXIT_CODE=0, `.sdd/evidence/2026-10-24-shared-app-filter-component/39-check-licenses.txt` (Zero baseline violations).
  - Mutations kiểm chứng hành vi R1–R3 (RED -> restore byte-exact -> GREEN):
    - R1 mutant (Sort resurrection on field re-add): RED (`31-mutation-r1-resurrection-red.txt`) -> restore byte-exact -> GREEN (`31-mutation-r1-resurrection-restored-green.txt`).
    - R2 mutant (Sort direction control disable): RED (`32-mutation-r2-direction-disable-red.txt`) -> restore byte-exact -> GREEN (`32-mutation-r2-direction-disable-restored-green.txt`).
    - R3 mutant (Native combobox ARIA attributes): RED (`33-mutation-r3-select-pt-aria-red.txt`) -> restore byte-exact -> GREEN (`33-mutation-r3-select-pt-aria-restored-green.txt`).
- `openapi/openapi.json` SHA-256 đã dùng: `254557809BFC9C204465C2938DE20181D3357D9B1339C07588A348C6F0583621` (không đổi).
- Chưa kiểm chứng được: Browser UI proof qua MCP phía agent (ở lượt r2 `12:15:39Z` bị Chrome profile lock `"The browser is already running for C:\Users\hhhtt\.cache\chrome-devtools-mcp\chrome-profile"`; ở lượt r3 `13:15:07Z` lệnh gọi `list_pages` truyền `{ reason: "..." }` bị lỗi schema `Unrecognized key: "reason"`, không có lệnh gọi `{}` chứng minh profile busy ở lượt r3); bàn giao Navigator kiểm chứng độc lập.
- Lesson learned:
  - Khi dynamic fields được cập nhật, cần dùng `untracked(() => this.fields())` bên trong effect theo dõi `initialSort` để tránh việc thay đổi fields vô tình kích hoạt lại reconcileInitialSort và hồi sinh draftSort đã bị xóa.
  - PrimeNG 21 PassThrough (`pt`) cho `p-select` và `p-multiselect` cho phép truyền trực tiếp các thuộc tính a11y (`aria-invalid`, `aria-describedby`) vào các internal elements mang `role="combobox"` (`label` của Select và `hiddenInput`/`label` của MultiSelect).
  - Đối với các composite button như Popover trigger, PassThrough `pt.root` gắn trực tiếp `aria-haspopup="dialog"`, `aria-expanded`, và `aria-controls` vào native `<button>` element thay vì chỉ tồn tại ở host component.

- **Lệnh kiểm chứng đã thực sự chạy + exit code gốc + đường dẫn evidence (Đợt 3 — R3 & R4 hoàn tất):**
  - `npm run build`: EXIT_CODE=0, `.sdd/evidence/2026-10-24-shared-app-filter-component/60-build-final.txt` (Initial total: 872.28 kB, trong budget 900 kB / 1.2 MB).
  - `npm run lint`: EXIT_CODE=0, `.sdd/evidence/2026-10-24-shared-app-filter-component/61-lint-final.txt` (0 errors, 0 warnings với `--max-warnings 0`).
  - `npm run format:check`: EXIT_CODE=0, `.sdd/evidence/2026-10-24-shared-app-filter-component/62-format-check-final.txt` (All matched files use Prettier code style).
  - `npm test -- --watch=false --include=src/app/shared/filter/filter.spec.ts`: EXIT_CODE=0, `.sdd/evidence/2026-10-24-shared-app-filter-component/46-filter-spec-all-green.txt` (53/53 tests passed).
  - `npm test -- --watch=false` (Toàn bộ test suite repo): EXIT_CODE=0, `.sdd/evidence/2026-10-24-shared-app-filter-component/63-test-full-final-4.txt` (670/670 passed, 34/34 test files).
  - `npm run api:check`: EXIT_CODE=1, `.sdd/evidence/2026-10-24-shared-app-filter-component/64-api-check-final.txt` (Known BE source drift: `84154922CE236E79E0A7B0B2F1DA34788BC7AF046B81185FC96B3F61A6E5E66A != 254557809BFC9C204465C2938DE20181D3357D9B1339C07588A348C6F0583621`, sidecar MATCH).
  - `npm run check:licenses`: EXIT_CODE=0, `.sdd/evidence/2026-10-24-shared-app-filter-component/65-check-licenses-final.txt` (Zero baseline violations across 723 packages).
  - `npx tsc --noEmit -p tsconfig.spec.json`: EXIT_CODE=0, `.sdd/evidence/2026-10-24-shared-app-filter-component/66-type-check-spec.txt` (0 type errors).
  - Clean build hook check: EXIT_CODE=0, `.sdd/evidence/2026-10-24-shared-app-filter-component/70-build-clean.txt` (build-dirty marker cleared).
  - **Mutation Testing Đợt 3 (RED -> restore byte-exact -> GREEN):**
    - `Mutant M4-InitEmit` (Planned M4): RED (`50-mutation-M4-InitEmit-red.txt`, 7 failed, mục tiêu `emits exactly 0 times on component initialization`) -> restore byte-exact (SHA-256 `C84A4FE27B2354D2C2EE047CE85AD5904A4512560278643135F7CC4E3229BB55`) -> GREEN (`50-mutation-M4-InitEmit-restored-green.txt`, 53 passed).
    - `Mutant M7-ReconcileSilent` (Planned M7): RED (`51-mutation-M7-ReconcileSilent-red.txt`, 10 failed, mục tiêu `reconciles initialValues update on pristine controls silently without emitting valuesChange`) -> restore byte-exact -> GREEN (`51-mutation-M7-ReconcileSilent-restored-green-2.txt`, 53 passed).
    - `Mutant M5a-ControlDisable` (Planned M5): RED (`52-mutation-M5a-ControlDisable-red.txt`, 1 failed: `preserves field-level disabled when global loading toggles on and off`) -> restore byte-exact -> GREEN (`52-mutation-M5a-ControlDisable-restored-green.txt`, 53 passed).
    - `Mutant M5b-ParentClose` (Planned M5): RED (`53-mutation-M5b-ParentClose-red.txt`, 1 failed: `closes open Sort Popover and open nested Select overlays when loading, disabled, or empty fields lock occurs without stealing focus`) -> restore byte-exact -> GREEN (`53-mutation-M5b-ParentClose-restored-green.txt`, 53 passed).
    - `Mutant M5b-NestedClose` (Planned M5): Survived/Equivalent teardown (`54-mutation-M5b-NestedClose-observation.txt`, 53 passed) — do PrimeNG Popover teardown và `onSortPopoverHide` tự động cascade việc đóng các nested controls khi Popover cha đóng; ghi nhận quan sát teardown thật đúng theo hướng dẫn Navigator review r5 item 3, không ép RED giả.
    - `Mutant M-R3-FocusReturn` (R3 Focus Return): RED (`55-mutation-M-R3-FocusReturn-red.txt`, 3 failed: `restores focus to native Sort trigger button when Sort Popover is closed via Escape`, `closes only open nested Select on first Escape...`, `restores focus to the correct instance trigger when two Filter instances exist...`) -> restore byte-exact -> GREEN (`55-mutation-M-R3-FocusReturn-restored-green.txt`, 53 passed).

## Đề xuất trạng thái ADR (agent ghi, người duyệt quyết)

| ADR | Trạng thái hiện tại | Đề xuất | Bằng chứng (tên test / lệnh) |
| --- | --- | --- | --- |
| Không có ADR mới | N/A | N/A | N/A |

## Duyệt (chỉ người duyệt ghi)

- Người duyệt: Navigator · Ngày: 2026-10-25 · Review kết quả r5: **ĐẠT — ĐÃ NGHIỆM THU DONE**, đóng R4; Navigator tick DoD theo phần làm rõ r2/r3/r5 ưu tiên hơn pseudocode lịch sử. Review C:/Users/hhhtt/Downloads/hqscare-fe-navigator/validation/2026-10-25-app-filter-result-r5/review.md. Không prompt/vòng trả sửa Filter mới; các Status REVIEW/chưa DONE bên dưới là lịch sử.
- Snapshot COMPLETE1840files/35testfiles 2026-10-25-app-filter-result-r5, manifest 3B734FB47FCBBA9A6178057EB8A3F55733152EDA1292FC989B85FAC38F59399B, plan trước metadata 404D6AC878456842B3DF1195A5EC698EA29611D5C055664DBB88570F85713FA7. Chỉ plan+filter.spec.ts đổi, thêm16logs; toàn1840 livehash khớp sau kiểm, production/hash C84A4FE2…29BB55 giữ nguyên r4. Transcript resume06:47:33Z/check07:04:32Z thật; Navigator675/34/lint/format/tsc PASS, build872.28/browser r4 và proof r1–r3 còn hợp lệ reuse theo diff. Không server/browser mới; agent MCP lịch sử UNVERIFIED giữ đúng attribution.
- Nhận lifecycle cancellation/cleanup/destroy/reopen/instances, exact selection counts, lock draft/no-emit và post-init proof mới. Mutation Navigator cancellation race assertionRED→restore exact→GREEN58; hai structural count failures không tính thêm RED hành vi. Agent74 bỏ control.setValue: initGREEN/parentupdate xong assertionvalue:691RED→restoreGREEN58, nhận mapping kiểm nhận parent values sau init, không gọi là pure-emission mutant. Log51 vẫn là lịch sử có init ảnh hưởng; giữ failed/survived nguyên trạng.
- API knownDRIFT exit1/sidecarMATCH khôngsync/nới checker/claimGREEN; license82 PASS723. Chỉ metadata Navigator thay sau baseline; không feature/API/auth/layout/package/config/governance/refactor. Task refactor riêng phải lấy baseline source nghiệm thu mới, đối chiếu inventory/consumers/proof rồi chờ xác nhận triển khai; DONE Filter không cấp quyền code refactor. Baseline COMPLETE sau metadata và hash ghi tại review/done-baseline.json.


- Người duyệt: Navigator · Ngày: 2026-10-25 · Review kết quả r4: **NHẬN production/R3; CHƯA DONE, chỉ trả R4 regression/proof, giữ REVIEW**. Review `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-25-app-filter-result-r4\review.md`; prompt cùng thư mục. Không sửa lại feature đã đạt nếu regression đúng không phát hiện bug; refactor vẫn chờ nghiệm thu Filter.
- Snapshot COMPLETE1824files/35testfiles `2026-10-25-app-filter-result-r4`, manifest `B254C4209C33ECECF3E2B5C2B409CF56992D51BD5A6530AD7FD50F9A55FC2BD8`, plan trước metadata `8FDD2F924DE2D92D82AE6FBC85FCCA4E4986CF1FAD312EBAE14DEB5E8F6E7B91`. So approvalr5 chỉ planFilter+3files, thêm30logs+planrefactor, khôngsource refactor. Snapshot/live1824hash khớp cả sau kiểm. Transcript resume00:12:33Z/check04:25:15Z thật. Reuse Navigator670/34/build872.28/lint/format/tscPASS trên source không đổi. Mutation focus mới3assertionRED→byte/hashrestore→GREEN53.
- Browser Navigator CUA publicDemo: parentEscape→Sort trigger/Tab→Reset; nested Field/DirectionEscape giữparent; native selection/pointer DirectionDESC draft khôngApply0; outsideclick giữPlotCode; loading/unlock/reopen giữdraft vàEscape returnfocus đạt; console=[]; khôngclaim coldstorage/fullmatrix/twoinstancesbrowser. Agent04:20:48Z vẫnreason-schemaerror, khôngcall{} chứngminhbusy; đínhchínhđợtmới/khôngtickbrowsergiả, dùng đúng attribution Navigator. Owned4202 PID2868+18396cleanup exit0/tabclosed/backgroundexit1 do intentionalstop.
- R4 còn thiếu regression late outside cancellation/cleanup hide-destroy-reopen/instance và eventcounts-draft khi khóa. Hai probe Navigator trên code thậtGREEN55; bỏ outsidepointerdown registration thì53tests cũ vẫnPASS, probe race assertionREDfocusstolen (probe cleanup fail prereq count không tínhREDhànhvi); restore exact source/spec→GREEN53. Probe đã tháo khỏi repo, giữ mã/log ngoài. M7log51 zero-init nhận14, M7fail:677 trướcparentset:679, chưa chứngminh initGREEN/reconcileRED táchbiệt; sửa mapping và bổ sung proof đúng. Nhận mutant khác hợp lệ/nested-close equivalent theo đườngteardown, giữfailed/survived. APIknownDRIFT BE84154922…5E66Aexit1/sidecarMATCH/license723PASS; khôngsync/nới checker. Resume baseline result-r4 bổsungtest/proofgộp→checkthật→REVIEW; khôngtaskmới/package/config/API/auth/layout/governance/refactor/tickDoD. Navigator không sửa feature.

- Người duyệt: Navigator · Ngày: 2026-10-25 · Delta plan r5: **ĐẠT — APPROVED triển khai cùng phần làm rõ Navigator; chưa nghiệm thu, giữ REVIEW**. Review `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-25-app-filter-plan-r5\review.md`. Chỉ R3–R4 trên filter.ts/html/spec.ts hiện hành; refactor riêng sau baseline nghiệm thu mới. Nhận scope tách/focus close reason/native regressions/mapping; làm rõ owned nested overlays appendTo body, focus race/listener cleanup và mutant parent/child/equivalent như section Navigator.
- Snapshot preapproval COMPLETE1793/35tests `2026-10-25-app-filter-plan-r5`; manifest `B9975E1F142BB2727806A33ACCD73DD7D459CDCA4F8E396257F9E1A4EBCB9C77`, plan `FDA354B83D4CDE607916DA1B306ECAF9598278F400A9C3813DC50BFE21597117`. Chỉ plan đổi so r4, toàn live hashes match, resume00:05:39Z/edits00:07:50Z thật. Không gates/browser lặp plan-only. Resume sửa/kiểm gộp→check thật→REVIEW; không tickDONE/taskmới/refactor song song/governance/package/config/API/auth/layout.

- Người duyệt: Navigator · Ngày: 2026-10-25 · Delta plan r4: **CHƯA DUYỆT; giữ REVIEW, chưa triển khai**. Review `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-25-app-filter-plan-r4\review.md`. Người dùng đã chọn task refactor riêng: task Filter chỉ sửa focus R3 + regression/proof R4 trên đường dẫn/class hiện hành; phần move/rename/split trong delta r4 chưa được cấp phép ở task này. Sửa/nghiệm thu Filter trước, refactor sau trên baseline bàn giao mới; không hai task sửa cùng file song song.
- Snapshot COMPLETE1793/35tests `2026-10-25-app-filter-plan-r4`; manifest `A00AFBAEA074E3B87570A99B5867D7278B7D81266CEC7B45ADA5D1D59DF549F2`, plan trước metadata `CCEBB6D85644992EEDC64889AA8E142E28E8393016AEDE31B191FEBC89EB13DE`. Diff so result-r3 chỉ plan + ba governance do Navigator; source/test/package/API không đổi, all live hashes match. Resume23:48:58Z/plan edits00:00–00:01Z thật; không chạy lại gates/browser vì plan-only. Chỉnh delta gộp phạm vi/focus an toàn/regression/mutation theo review rồi dừng chờ duyệt, chưa code/check/tickDoD.

- Người duyệt: Navigator · Ngày: 2026-10-24 · Review kết quả r3: **CHƯA ĐẠT nghiệm thu; giữ REVIEW, trả sửa gộp focus R3 và regression/proof R4**. Review `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-24-app-filter-result-r3\review.md`; prompt cùng thư mục. Nhận sửa no-sort-revival/typed disabled/native error ARIA/semantic panels và regression mới đã chứng minh, không mở lại DONE.
- Snapshot COMPLETE1793files/35testfiles `2026-10-24-app-filter-result-r3`; manifest `0E90BCD707E838AFB445472A3FF76B7D6F1BB33AEAE5136C9A57C778CCD6EB4F`, plan trước metadata `0F719819F8746F7221FF1161EAA3E84C2A9CFF036A6DF8A088E83A0CA030FCBD`. Chỉplan+4source/test,thêm15logs; toàn1793livehashkhớp sau kiểm. Transcript resume12:44:13Z/check13:16:29Z thật. Navigator663/34/build872.28/lint/format/tsc PASS; direction-disable mutation4assertionRED→byte/hashrestore→GREEN46. Runner powershell.exe bị chặn trước wrapper không tínhPASS; bằng chứng chạy lại pwsh tại gates-verified.json.
- Browser Navigator CUA publicDemo: textEnter0→1/numberEnter1→2/Selectkeyboard khôngApply; đủ7types gồm booleanfalse/date/range partial-invalid rồi full→Apply3; VI→EN giữdraft/sort; Reset1/pristine/Apply3. Native sort labels+null direction disabled đạt. EN/Light override1280/768/375/320: client widths1265/753/360/305 do scrollbar, scrollWidth bằngclientWidth; Dark320 Popover x0..276.703/root305, ảnh đọcđược; khôngclaim fullmatrix. **Escape đóng Popover xong focus vềBODY**, trigger connected/expandedfalse/dialog0 (`browser-focus-return.json`): còn lỗi R3. R4 native selection/output regression, native sort-label/boolean/overlay lifecycle tests và M1–M9 mapping/missing proof còn thiếu.
- Browser agent lượt mới chỉschema-error Unrecognized key reason, khôngcócall{} chứngminhbusy; profilelockr2 làlịchsử, đínhchínhclaim lượt mới/giữraw. APIknownDRIFTexit1/licensePASS giữ nguyên. Owned4202 PID5680+19352 cleanup exit0 sau sandbox-denied attempt; backgroundexit1 do intentionalstop; tabclosed/viewportreset. Resume baseline result-r3 sửa/kiểmgộp→checkthật→REVIEW, khôngtaskmới/package/config/API/auth/layout/governance/tickDoD. Navigator không sửa feature.

- Người duyệt: Navigator · Ngày: 2026-10-24 · Review kết quả r2: **CHƯA ĐẠT nghiệm thu; giữ REVIEW, trả sửa gộp R1–R4 còn thiếu**. Review `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-24-app-filter-result-r2\review.md`. Các câu “đã hoàn tất/triệt để” phía trên là report agent, không phải nghiệm thu.
- Snapshot COMPLETE1778files/35tests `2026-10-24-app-filter-result-r2`; manifest `DD15CCD205D3016848D638FD106B96A20336422DD1EC0C5C705898DB708679AE`, plan trước metadata `639A75AC3FC0694291BAB9714D1A0FA45337AAFA94982206D12E1296BEECE821`. Diff đúng phạm vi; resume11:25:51Z/check12:22:32Z thật. Navigator654/34/build872.43/lint/format/tsc PASS; sort-reset mutation assertionRED1→restore exact→GREEN37. Năm probes:3assertionRED (sort tự hồi sinh re-add, direction chưa disabled khi null, Select native thiếu error association),2PASS (native InputNumber/DatePicker); khôi phục exact spec→GREEN37/toàn1778hashkhớp trước metadata.
- Nhận browser Navigator textEnterApply0→1, Selectkeyboard giữcount1, sortASC/DESC draft khôngApply/clickApplycount2 payloadDESC, Resetnull/pristine; DarkJSON đọcđược/actual320root320 và Popover khôngtràn. Khôngclaim full7types/locale/viewportmatrix. Agent browserprofilelock lần này có rawerror thật, giữUNVERIFIED/blockerngoàiquyền. Ownedserver15828+18216cleanup exit0/pageaboutblank; backgroundexit1docleanup khônglaunchfailure. KhôngAPI/auth/secrets/serverkhác.
- Cần R1 no-sort-revival; R2 typed sort disabled/no-field/loading+overlay; R3 native Select/MultiSelect/boolean ARIA và sort labels; R4 native regression/missing cases/mutation mapping+proof. Nhận negative-type constraints/TS2322proof, không bắt suppression. Tái dùng proof hợp lệ, APIknownDRIFTexit1/licenseproofreuse; sửa/kiểmgộp→check→REVIEW trên baseline result-r2, không taskmới/mởlạiDONE/tickDoD. Navigator không sửa feature. Chi tiết ưu tiên tại review kết quả r2.

- Người duyệt: Navigator · Ngày: 2026-10-24 · Plan r3 Sort optional: **APPROVED triển khai theo phần làm rõ r3; chưa nghiệm thu, giữ REVIEW**. Review `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-24-app-filter-plan-r3\review.md`.
- Snapshot preapproval COMPLETE1761/35tests `2026-10-24-app-filter-plan-r3`, manifest `FBD7347C36C9CA6A0D11E2A989B26F01CA70DCF6B0BF76E7455FD38F4B566B7E`, plan `1FA84E22E0AE6535A45FFAE74927C3C2D89C69E3779256E540A4C8BAA383DC6E`. So result-r1 chỉ plan đổi, toàn bộ live hashes khớp; resume-task11:00:31Z thật. Không feature trước duyệt; không chạy gates/browser lặp ở review plan. Sort+R1–R4 triển khai/kiểm gộp rồi check→REVIEW; chỉ Navigator nghiệm thu. Chốt Apply không đổi baseline, sort null/ASC khi chọn field, Typed Reactive Forms riêng, dirty/reconcile/no-op/clone/native keyboard/a11y/semantic tokens theo phần làm rõ. Không task mới/mở lại DONE/API/package/config/governance.

- Người duyệt: Navigator · Ngày: 2026-10-24 · Review kết quả r1: **CHƯA ĐẠT nghiệm thu, giữ REVIEW; trả sửa gộp R1–R4**. Review `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-24-app-filter-result-r1\review.md`.
- Snapshot COMPLETE1761files/35testfiles `2026-10-24-app-filter-result-r1`, manifest `C8B42EA03236DD5B6A625FD53175BA2428A08E254748F7175A49D63AEC03EC3D`, plan trước metadata `43B9A202A2B13118206CE9808703ED767C75142D0D0B2E1C4AF741156B9331C7`. Audit diff đúng phạm vi, resume/check Skill thật. Sau probes/mutation, toàn1761livehashkhớp snapshot (`post-probe-integrity.json`), không sửa feature bởi Navigator.
- Navigator full631/34 PASS, build872.18kB/lint/format/local tsc PASS; invalidApply mutation assertion RED1→byte/hashrestore→GREEN21. 4 contract probes assertionRED→restore exact test→GREEN21: type đổi giữ sai internal value, add field lúcdirty bỏ initialValues, reset haioutput alias, numeric native aria-describedby thiếu.
- Browser native Enter valid làm Apply0→2, Select ArrowDown/Enter chọnoption làm Apply2→3 ngoài ý muốn. Actual320/root320 render khôngtràn nhưng Dark JSON khôngđọcđược; khôngclaim full browser matrix. Raw resize “mobile320” đầu thựcwidth2000 khôngđược tínhPASS. Owned4201server PID20188/child13320cleanup exit0/browseraboutblank; backgroundexit1docleanup không phải launchfailure. Khôngauth/BE/secrets.
- Cần R1 native submit/overlay events đúngcounts; R2 reconciliation/type/addinitial và resetpayload độc lập; R3 nativeARIA/semanticerrorcolors/DarkJSON; R4 form implicitany + negative typeproof/mutationmapping/proofmissing. Giữ failed/survivedraw, APIknownDRIFTexit1 khôngsync, license/packageproofreuse. Resume cùngplan sửa/kiểmgộp→check thật→REVIEW; khôngtickDoD/AC/DONE/taskmới hoặc mởlạitaskDONE. Mốcapprovalbêndưới giữlịchsử.

- Người duyệt: Navigator · Ngày: 2026-10-24 · Review plan r2: **ĐẠT, APPROVED triển khai; chưa DONE**. Review `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-24-app-filter-plan-r2\review.md`; phần làm rõ bắt buộc ghi vào plan trước code và ưu tiên hơn pseudocode cũ. Không cần vòng sửa plan thêm.
- Snapshot preapproval COMPLETE1716files/32testfiles `2026-10-24-app-filter-plan-r2`, manifest `FCDED6F7761398DB25427AD88C7207BF69F8CBC7826BBE6A0540096F9E7C56CA`, plan `6A5BE422199897C91567632B7C93BB92382EA40ECB6FDFCBF99FADC7795F4930`. Audit live hashes khớp; chỉ plan thay so r1, không feature/package/governance. Transcript resume Skill09:30:34Z/Write09:32:48Z; không build/test/browser, chưa claim implementation PASS.
- Duyệt shared Filter/model/date utility/Demo/i18n/tests trong phạm vi, không API/routes/packages/auth/core/layout mới. Chốt runtime typing thay phantom generic, normalization/clone nested, authoritative options, dirty/touched/disabled/all-disabled và type-check thật. Resume triển khai/kiểm gộp→check-constraints thật→REVIEW; Navigator mới nghiệm thu. Các mốc r1 dưới đây là lịch sử.

- Người duyệt: Navigator · Ngày: 2026-10-24 · Review plan r1: **CHƯA DUYỆT triển khai; giữ DRAFT, chỉ sửa plan**.
- Review chi tiết: `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-24-app-filter-plan-r1\review.md`.
- Snapshot COMPLETE1716files, manifest `7FEB22812916FEA93C988ABE6211F1D8495F1414A44AD2ECD8AC55E9394DD848`, plan trước metadata `E1F94102EAA13F6C36EE6AE7F659FAF6A263D32A567FD6F6306264662DCD312F`; audit live hash khớp. Chỉ thêm plan mới, source/test/package/governance chưa đổi; khác biệt plan sidebar là metadata DONE do Navigator, không mở lại task đó. Transcript có start-task thật và chỉ Write plan, đã tra MCP/declarations.
- Cần sửa gộp R1 field–value–options/type safety và empty/tri-state; R2 reset presence thay nullish fallback, validity thật, required false/0, disabled/loading/raw values và native Enter; R3 bảng reconciliation inputs/options/dirty/removed/type-change và event isolation, kèm test/mutation/browser proof như review.
- Không chạy build/lint/test/mutation/browser ở lượt review plan vì source chưa đổi. API known drift exit1 giữ trung thực, không sync/nới checker. Agent resume cùng plan, chưa code; Navigator snapshot bản sửa trước approval, không tick DoD/AC/DONE.
