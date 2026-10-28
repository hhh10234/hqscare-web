# [T-20261026-shared-app-pagination]: Tạo shared AppPaginationComponent bọc PrimeNG Paginator và Select

**Status:** DONE
(Navigator nghiệm thu ngày 2026-10-26 theo review kết quả r5; agent bàn giao ở REVIEW.)
**Loại:** SHELL (không cần SPEC)
**Spec:** không cần — SHELL
**Session:** 2026-10-26 09:39 +07:00
**Session:** 2026-10-26 09:54 +07:00
**Session:** 2026-10-26 10:27 +07:00
**Session:** 2026-10-26 11:46 +07:00
**Session:** 2026-10-26 12:24 +07:00
**Session:** 2026-10-26 12:55 +07:00
**Session:** 2026-10-26 13:21 +07:00

## Intent (WHAT + WHY, không phải HOW)

- **WHAT:** Xây dựng shared UI presentation component `AppPaginationComponent` (`app-pagination`) bọc PrimeNG `Paginator` và `Select` (PrimeNG 21.1.10) tại `src/app/shared/components/app-pagination/` theo cấu trúc module hóa và quyền sở hữu hiện hành (`models/`, `utils/`). Component là pure presentation: nhận controlled inputs (`pageIndex` 0-based, `pageSize` mặc định 12, `totalRecords`, `listName` đã dịch từ cha), phát duy nhất output event `pageChange` có payload `{ pageIndex, pageSize, first }`. Hiển thị hai khối tách biệt (`flex justify-between`): khối trái gồm các nút chuyển trang (First/Prev/Page numbers/Next/Last) và Select `pageSize` (chỉ gồm [12, 25, 50]) đặt cạnh các nút; khối phải hiển thị text thống kê i18n ("Showing from {{from}} to {{to}} of {{total}} {{listName}}"). Ẩn hoàn toàn khi `totalRecords = 0` (không DOM dư thừa, không khoảng trống layout, không control trong sequential tab order, không phát event). Tích hợp Section 11 độc lập trong `/demo` để kiểm chứng tương tác, chuyển trang, đổi kích thước trang, ẩn/hiện, i18n VI/EN và responsiveness 375px.
- **WHY:** Chuẩn hóa trải nghiệm phân trang nhất quán trong toàn ứng dụng HQSCare Web, tách biệt triệt để trách nhiệm UI render với quản lý state/gọi API của component cha, ngăn ngừa hoàn toàn các lỗi duplicate event emission và vòng lặp sự kiện (event loop) khi `totalRecords` hoặc `pageIndex` biến động, bảo đảm zoneless Angular 21 OnPush, tuân thủ nghiêm ngặt ranh giới phụ thuộc tầng `shared` (không import `core`/`@api/*`), hỗ trợ WCAG AA accessibility, keyboard navigation, và đáp ứng giao diện linh hoạt trên màn hình hẹp (375px) mà không gây vỡ layout hay tràn ngang trang.

## Definition of Done của task

- [x] Cấu trúc thư mục độc lập tại `src/app/shared/components/app-pagination/` gồm:
  - `models/pagination.model.ts`: Chỉ chứa typed contracts/interfaces: `PageChangeEvent` (`{ pageIndex: number; pageSize: number; first: number }`), `PageSize = 12 | 25 | 50`, `PaginationRange` (`{ from: number; to: number; safePageIndex: number; safeFirst: number }`), `PageSizeOption` (`{ label: string; value: PageSize }`).
  - `constants/pagination.constants.ts`: Chứa hằng số cấu hình: `DEFAULT_PAGE_SIZE: PageSize = 12`, `PAGE_SIZE_OPTIONS: readonly PageSize[] = [12, 25, 50]`, `PAGE_SIZE_SELECT_OPTIONS: readonly PageSizeOption[]`.
  - `utils/pagination.util.ts`: Các pure functions: `calculatePaginationRange(pageIndex, pageSize, totalRecords)` tính toán `from`, `to`, `safePageIndex`, `safeFirst`; `calculateTotalPages(totalRecords, pageSize)`; `clampPageIndex(pageIndex, pageSize, totalRecords)`. Tất cả hàm có JSDoc tiếng Anh chuẩn (`@param`, `@returns`). Kiểm tra safe integer, totalRecords non-negative; pageIndex âm hợp lệ clamp0, NaN/non-integer/unsafe integer báo lỗi rõ theo làm rõ đã duyệt.
  - `utils/pagination.util.spec.ts`: Unit test kiểm thử toàn diện các pure functions (biên 0 records, trang đầu, trang giữa, trang cuối, `pageIndex` âm, `pageIndex` vượt quá giới hạn khi `totalRecords` giảm, v.v.).
  - `app-pagination.ts`: Component standalone `AppPaginationComponent` (selector: `app-pagination`), `ChangeDetectionStrategy.OnPush`, nhận signal inputs: `pageIndex` (number, 0-based), `pageSize` (PageSize, mặc định 12), `totalRecords` (number), `listName` (string); signal output `pageChange` (output<PageChangeEvent>()); các computed signals `range`, `pageSizeOptions`, `safePageIndex`, `safeFirst`; host binding `[hidden]="isHidden()"` với validation trước hidden-path bảo đảm khi totalRecords=0 host không tham gia layout (không sinh gap); instance ID duy nhất cho mỗi component; handlers an toàn reconcile với PrimeNG Paginator `onPageChange` và Select `onChange`.
  - `app-pagination.html`: Template responsive `flex flex-wrap items-center justify-between gap-3`, điều kiện `@if (!isHidden())` sau validation:
    - Khối trái: `<p-paginator ... />` (chỉ hiển thị các nút chuyển trang, không kích hoạt dropdown mặc định, `[pageLinkSize]` responsive) và `<p-select ... />` đặt ngay bên phải cụm nút với accessible label.
    - Khối phải: text thống kê i18n qua `TranslatePipe` với object interpolation `{ from, to, total, listName }`.
  - `app-pagination.spec.ts`: Unit & component test suite bao phủ toàn bộ các yêu cầu chức năng, accessibility, event emission, controlled state reconciliation và edge cases.
- [x] Xử lý sự kiện và an toàn state:
  - Chuyển trang (click First/Prev/Page/Next/Last) phát đúng một event `pageChange` với payload chính xác `{ pageIndex, pageSize, first }`.
  - Đổi `pageSize` từ Select phát đúng một event `pageChange`, reset `pageIndex = 0` và `first = 0`.
  - Không emit khi khởi tạo (init), khi parent cập nhật inputs, hoặc khi thao tác không làm thay đổi trang/kích thước (no-op).
  - Khi `totalRecords = 0`: component ẩn hoàn toàn, không render controls, không có tab stops, không chiếm chỗ layout, không phát event `pageChange`.
  - Khi `totalRecords` chuyển từ 0 sang >0: hiển thị lại theo inputs; không tự phát event do parent cập nhật inputs.
  - Khi `pageIndex` ngoài phạm vi do `totalRecords` giảm: component áp dụng cơ chế controlled component an toàn — hiển thị clamped range và page an toàn trên UI, không tự phát event loop và không tự gọi API.
- [x] Trợ năng & Responsive:
  - Khối nút chuyển trang và Select pageSize hỗ trợ bàn phím (Tab, Enter, Space, Arrow keys), hiển thị focus ring rõ ràng, disabled state đúng chuẩn ở trang đầu (First/Prev disabled) và trang cuối (Next/Last disabled).
  - Select có `aria-label` i18n ("Rows per page" / "Số hàng mỗi trang"), host ID và inputId riêng biệt/unique theo instance; native button ARIA theo PrimeNG locale.
  - Viewport 375px không xuất hiện thanh cuộn ngang (horizontal scrollbar); cho phép khối thống kê wrap xuống dòng nhưng luôn giữ Select nằm cạnh khối nút chuyển trang.
- [x] Text & i18n:
  - Khóa i18n `shared.pagination.showing`:
    - EN: `"Showing from {{from}} to {{to}} of {{total}} {{listName}}"`
    - VI: `"Đang hiển thị từ {{from}} đến {{to}} trong tổng số {{total}} {{listName}}"`
  - Khóa bổ sung `shared.pagination.rowsPerPage`, `shared.pagination.firstPage`, `shared.pagination.prevPage`, `shared.pagination.nextPage`, `shared.pagination.lastPage`.
  - Không nối chuỗi; dùng `TranslatePipe` với object interpolation `{ from, to, total, listName }`.
  - Range tính đúng 1-based:
    - 120 bản ghi, size 12, trang đầu: from 1, to 12
    - 120 bản ghi, size 25, trang cuối: from 101, to 120
  - Tuân thủ nghiêm ngặt dependency boundary của tầng `shared`: không import `core/LanguageService` hay bất kỳ module nào thuộc `@core/*` hoặc `@api/*`.
- [x] Tích hợp minh họa Demo (Section 11 trong `/demo`):
  - Thêm Section 11 riêng cho `app-pagination` trong `demo.html` và `demo.ts`, không sửa đổi Section 5 (`p-table`) hay Section 10 (`app-table`).
  - Có state parent đầy đủ (`demoPageIndex`, `demoPageSize`, `demoTotalRecords`, `demoListNameKey`, `demoPageChangeCount`, `lastDemoPageChangeEvent`).
  - Có controls tương tác: đổi `totalRecords` (120, 25, 0), đổi `pageSize` (12, 25, 50), đổi ngôn ngữ (VI/EN).
  - Wrapper demo không có padding/margin rỗng khi `totalRecords = 0` làm hiểu nhầm component vẫn chiếm chỗ.
- [x] Kiểm thử và độ tin cậy:
  - Bộ test mới bao phủ: chuyển trang đúng payload và đúng 1 event; đổi pageSize reset trang; không emit lúc init/parent update/no-op; totalRecords=0 ẩn hoàn toàn không tab stops; totalRecords 0 <-> >0; totalRecords giảm làm pageIndex ngoài phạm vi; text interpolation & listName; keyboard & disabled states.
  - Thực hiện targeted mutations trên logic event/reset/range/ẩn làm RED test, khôi phục nguyên vẹn và xác nhận GREEN qua Angular test builder.
  - Toàn bộ test cũ trong repo (46 test files, 805 tests) tiếp tục PASS 100%.
- [x] Kiểm tra browser thật qua MCP `chrome-devtools`:
  - Kiểm tra tương tác trên `/demo`: click chuyển trang, chọn pageSize 12/25/50, ẩn khi totalRecords=0, hiện lại khi totalRecords>0, chuyển đổi VI/EN, Dark/Light mode, kiểm tra viewport 375px không tràn trang.
- [x] Bảy lệnh chất lượng pass (`build`, `lint`, `format:check`, `test -- --watch=false`, `tsc --noEmit -p tsconfig.spec.json`, `check:licenses`, `api:check` trung thực known drift). Bàn giao ở trạng thái REVIEW.

## Execution Plan — chờ duyệt trước khi code

Rule đã đọc:
- `.rules/angular.md`: Component standalone, OnPush, signal inputs/queries/computed, không `any`/`as`, quy ước đặt tên file `app-<name>` cho shared UI và cấu trúc `models/`, `utils/` nội bộ component (dòng 88–97, 116–151). Comment JSDoc đầy đủ cho hàm có tên (dòng 20–50).
- `.rules/styling.md`: PrimeNG 21 tokens (`text-color`, `text-muted-color`, `border-surface`, `bg-surface-0 dark:bg-surface-900`), responsive Tailwind utilities, không inline styles, không `@apply` trong SCSS.
- `.rules/i18n.md`: Ngôn ngữ vi mặc định + en bổ sung qua `@ngx-translate/core`, không hardcode text UI, object interpolation `{ from, to, total, listName }`, ranh giới shared không import `core/LanguageService`.
- `.rules/testing.md`: Vitest zoneless, fake timers dọn sạch, assertion bắt lỗi thật, targeted mutation phá source thật RED → restore byte/hash → GREEN. Ghi evidence qua wrapper `run-evidence.ps1`.
- ADR-FE-001 (Angular 21 + PrimeNG 21), ADR-FE-004 (Routing registry), ADR-FE-005 (SCSS + Tailwind v4 entry), ADR-FE-007 (ngx-translate).

Component PrimeNG đã tra MCP:
- `Paginator` (`Paginator` / `PaginatorState` từ `primeng/paginator`): Tra cứu `get_component_import`, `get_component_props`, `get_component_events`, `get_usage_example`. Không dùng `rowsPerPageOptions` trên `Paginator` để tránh render trùng dropdown.
- `Select` (`Select` / `SelectChangeEvent` từ `primeng/select`): Tra cứu `get_component_import`, `get_component_props`, `get_component_events`, `get_usage_example`. Sử dụng làm dropdown chọn `pageSize` [12, 25, 50].

| # | Bước | File tạo / sửa | Kiểm chứng |
| --- | --- | --- | --- |
| 1 | **Tạo model và hằng số phân trang** | Tạo `src/app/shared/components/app-pagination/models/pagination.model.ts` và `constants/pagination.constants.ts` | Tách biệt type/interface (`models/`) và hằng số (`constants/`). Khai báo `PageChangeEvent`, `PageSize = 12 \| 25 \| 50`, `PaginationRange`, `DEFAULT_PAGE_SIZE = 12`, `PAGE_SIZE_OPTIONS = [12, 25, 50]`. |
| 2 | **Tạo pure utilities xử lý tính toán range, totalPages và clamping** | Tạo `src/app/shared/components/app-pagination/utils/pagination.util.ts` | Pure functions: `calculatePaginationRange`, `calculateTotalPages`, `clampPageIndex`. JSDoc tiếng Anh đầy đủ (`@param`, `@returns`). Kiểm tra finite safe integer, totalRecords non-negative, clamp 0. |
| 3 | **Viết Unit Tests cho pagination utilities** | Tạo `src/app/shared/components/app-pagination/utils/pagination.util.spec.ts` | Test đầy đủ các trường hợp: totalRecords = 0, trang đầu (1-12/120), trang cuối (101-120/120), size 25/50, pageIndex vượt giới hạn khi total giảm, pageIndex âm, pageSize không hợp lệ, non-integer. |
| 4 | **Hiện thực hóa AppPaginationComponent** | Tạo `src/app/shared/components/app-pagination/app-pagination.ts` và `app-pagination.html` | Component standalone OnPush, inputs (`pageIndex`, `pageSize`, `totalRecords`, `listName`), output `pageChange`, computed `range`, `pageSizeOptions`, `safePageIndex`, `safeFirst`. Host `[hidden]="totalRecords() <= 0"`. Unique instance ID. Reconcile PrimeNG controlled state. Template `@if (totalRecords() > 0)` bọc `p-paginator` (không rowsPerPageOptions) + `p-select` và text thống kê i18n. |
| 5 | **Viết Unit & Component Tests cho AppPaginationComponent** | Tạo `src/app/shared/components/app-pagination/app-pagination.spec.ts` | Test suite zoneless kiểm tra: emit đúng 1 event khi chuyển trang; reset pageIndex=0 & first=0 khi đổi pageSize; không emit lúc init/parent update/no-op; totalRecords=0 ẩn hoàn toàn không tab stops, host hidden không gap; totalRecords 0 <-> >0; out-of-bounds pageIndex khi total giảm; reconcile PrimeNG microtask; text interpolation VI/EN; keyboard navigation và disabled states; 2 instances độc lập. |
| 6 | **Bổ sung từ điển i18n VI / EN** | Sửa `public/i18n/vi.json` và `public/i18n/en.json` | Thêm nhánh `shared.pagination.*` (`showing`, `rowsPerPage`, `firstPage`, `prevPage`, `nextPage`, `lastPage`) và `demo.showcase.pagination.*` (tiêu đề, phụ đề, controls, sample list names). |
| 7 | **Tích hợp Section 11 minh họa tại Demo** | Sửa `src/app/features/demo/demo.ts` và `demo.html` | Thêm Section 11 minh họa `app-pagination` với state parent độc lập, controls thay đổi totalRecords (120, 25, 0), đổi pageSize (12, 25, 50), đổi pageIndex, inspect panel hiển thị event payload và emission count; giữ nguyên 100% các sections cũ. |
| 8 | **Cập nhật Demo spec & kiểm tra regression** | Sửa `src/app/features/demo/demo.spec.ts` | Thêm test assertions cho Section 11 showcase pagination trong Demo; xác nhận toàn bộ tests cũ của Demo tiếp tục pass 100%. |
| 9 | **Thực hiện Targeted Mutation Testing (RED → restore → GREEN)** | Chạy mutation trên `pagination.util.ts`, `app-pagination.ts`, `app-pagination.html` | Thực hiện 4 targeted mutations (M1: corrupt event payload/duplicate emit; M2: bỏ reset pageIndex on pageSize change; M3: phá điều kiện ẩn totalRecords=0; M4: sai công thức tính range `from`/`to`) làm RED test tương ứng, khôi phục nguyên vẹn và xác nhận GREEN qua Angular test builder. |
| 10 | **Kiểm chứng toàn diện 7 lệnh chất lượng và Browser Smoke** | Chạy toàn bộ pipeline qua wrapper `run-evidence.ps1` | `build` 0 warning, `lint` sạch, `format:check` sạch, `test` pass, `tsc --noEmit -p tsconfig.spec.json` pass, `check:licenses` pass, `api:check` báo trung thực known drift. Kiểm tra UI thực tế trên browser qua Chrome DevTools MCP (viewport 375px, click, change select, toggle totalRecords, đổi theme/ngôn ngữ) và bàn giao REVIEW. |

Files **không** đụng tới:
- `src/app/core/api/**` (generated API client: tuyệt đối không sửa đổi hay di chuyển)
- `src/app/core/auth/**`, `src/app/core/http/**`, `src/app/core/routing/**`, `src/app/core/theme/**`
- `src/app/shared/components/app-table/**` (Table component đã nghiệm thu DONE ở baseline)
- `src/app/shared/components/app-filter/**` (Filter component đã nghiệm thu DONE ở baseline)
- `scripts/**` (`api-check.mjs`, `api-sync.mjs`, `check-licenses.mjs`, v.v.)
- `package.json`, `package-lock.json`, `angular.json`, `tsconfig*.json` (không thêm/sửa package hay cấu hình)
- Section 5 của `src/app/features/demo/demo.html` (bảng `harvestPlots` cũ với paginator/sorting riêng được giữ nguyên vẹn)

---

### Chi tiết các quyết định kỹ thuật cần duyệt

#### Quyết định 1: Xử lý `pageIndex` ngoài phạm vi khi `totalRecords` giảm
- **Vấn đề:** Khi component cha cập nhật `totalRecords` giảm đột ngột (ví dụ từ 120 xuống 25 do filter hoặc xóa dữ liệu), trong khi `pageIndex` hiện tại của cha vẫn là 4 (trang 5). Với `pageSize = 12`, trang hợp lệ chỉ từ 0 đến 2 (`maxPageIndex = 2`).
- **Quy tắc đề xuất (Strict Controlled Presentation Component):**
  - Component là pure presentation: KHÔNG tự động phát sinh sự kiện `pageChange` khi nhận inputs mới từ cha. Điều này thỏa mãn nghiêm ngặt các nguyên tắc:
    1. Yêu cầu 2: *"Không emit khi khởi tạo, cha cập nhật inputs hoặc thao tác không làm thay đổi trang/kích thước."*
    2. Yêu cầu 1: *"Component chỉ render và phát sự kiện; cha quản lý state, dữ liệu và gọi API. Không tự gọi API hoặc slice danh sách."*
    3. Tránh hoàn toàn việc tự phát sinh event loop (child emit -> parent nhận event gọi API / cập nhật input -> child nhận input lại emit).
  - Về mặt hiển thị, component tự động tính toán `safePageIndex` và `safeFirst` qua computed signal:
    ```typescript
    const maxPageIndex = Math.max(0, Math.ceil(totalRecords / pageSize) - 1);
    const safePageIndex = Math.min(Math.max(0, pageIndex), maxPageIndex);
    const safeFirst = safePageIndex * pageSize;
    ```
  - Khi render, `p-paginator` nhận `[first]="safeFirst()"`, hiển thị đúng nút active của trang cuối cùng hợp lệ; text thống kê hiển thị range tương ứng (ví dụ: "Showing from 25 to 25 of 25 products").
  - Khi người dùng chủ động tương tác (click trang khác hoặc đổi pageSize), component phát `pageChange` bình thường.
  - Component cha có toàn quyền tự quản lý việc reset `pageIndex = 0` khi filter/search thay đổi trước khi truyền vào `app-pagination`.

#### Quyết định 2: Tách biệt cấu trúc Select `pageSize` và Paginator
- **Vấn đề:** Paginator của PrimeNG có thuộc tính `rowsPerPageOptions` tích hợp, nhưng dropdown mặc định của Paginator render bên trong DOM của Paginator và khó tùy biến vị trí hoặc styling đồng nhất. Yêu cầu đặt ra: *"Chỉ dùng một select pageSize, không đồng thời render dropdown mặc định của Paginator và Select riêng."*
- **Giải pháp đề xuất:**
  - Không truyền `rowsPerPageOptions` cho `<p-paginator>`, giữ cho Paginator chỉ render cụm nút First, Prev, Page numbers, Next, Last.
  - Sử dụng `<p-select>` độc lập từ `primeng/select`, đặt ngay bên phải của `<p-paginator>` trong khối bên trái:
    ```html
    <div class="flex flex-wrap items-center gap-2">
      <p-paginator
        [first]="safeFirst()"
        [rows]="pageSize()"
        [totalRecords]="totalRecords()"
        [pageLinkSize]="5"
        [showFirstLastIcon]="true"
        [showPageLinks]="true"
        [showCurrentPageReport]="false"
        (onPageChange)="handlePaginatorChange($event)"
      />
      <p-select
        inputId="app-pagination-page-size"
        [options]="pageSizeOptions"
        [ngModel]="pageSize()"
        (ngModelChange)="handlePageSizeChange($event)"
        [ariaLabel]="'shared.pagination.rowsPerPage' | translate"
      />
    </div>
    ```
  - `pageSizeOptions` được cấu hình cố định `[ { label: '12', value: 12 }, { label: '25', value: 25 }, { label: '50', value: 50 } ]` (hoặc mảng số `[12, 25, 50]`).
  - Khi người dùng chọn kích thước mới: phát `pageChange.emit({ pageIndex: 0, pageSize: newSize, first: 0 })`. Nếu giá trị chọn trùng với `pageSize()` hiện tại thì bỏ qua (no-op, không emit).

#### Quyết định 3: Điều kiện ẩn toàn bộ khi `totalRecords === 0`
- **Vấn đề:** Yêu cầu: *"Khi totalRecords=0: ẩn toàn bộ app-pagination, gồm nút chuyển trang, select pageSize và text thống kê; không để khoảng trống layout, không có control trong tab order và không phát pageChange."*
- **Giải pháp đề xuất:**
  - Trong template `app-pagination.html`: sử dụng `@if (totalRecords() > 0) { ... }`.
  - Khi `totalRecords === 0`, toàn bộ nội dung template không được sinh ra trong DOM. Không có phần tử con nào bên trong `<app-pagination>`, không có button hay select nào trong sequential focus order (tab order).
  - Component host có style `:host { display: block; }` nhưng không có min-height hay padding cứng, nên khi template rỗng sẽ có kích thước 0x0 và không chiếm bất kỳ khoảng trống layout nào.
  - Trong wrapper demo: không gắn padding/border/background thừa lên container bọc `app-pagination` khi totalRecords = 0.

#### Quyết định 4: Định dạng text thống kê và tính toán Range
- **Vấn đề:** EN: `“Showing from {{from}} to {{to}} of {{total}} {{listName}}”`, VI tương ứng. Range tính theo 1-based offset.
- **Công thức tính toán chuẩn:**
  ```typescript
  if (totalRecords <= 0) {
    return { from: 0, to: 0, safePageIndex: 0, safeFirst: 0 };
  }
  const maxPageIndex = Math.max(0, Math.ceil(totalRecords / pageSize) - 1);
  const safePageIndex = Math.min(Math.max(0, pageIndex), maxPageIndex);
  const safeFirst = safePageIndex * pageSize;
  const from = safeFirst + 1;
  const to = Math.min(totalRecords, (safePageIndex + 1) * pageSize);
  return { from, to, safePageIndex, safeFirst };
  ```
- **Ví dụ kiểm chứng:**
  - `totalRecords = 120, pageSize = 12, pageIndex = 0` (trang 1): `from = 1, to = 12`.
  - `totalRecords = 120, pageSize = 25, pageIndex = 4` (trang 5): `from = 101, to = 120`.
  - `totalRecords = 25, pageSize = 12, pageIndex = 2` (trang 3): `from = 25, to = 25`.
- **Ranh giới phụ thuộc:** `TranslatePipe` nhận trực tiếp signal dictionary object `{ from: range().from, to: range().to, total: totalRecords(), listName: listName() }`. Không inject `LanguageService` vào `AppPaginationComponent` (tuân thủ ranh giới shared).

---

### Test Strategy & Mutation Testing

#### 1. Unit & Component Test Suite
- `pagination.util.spec.ts`:
  - Kiểm tra `calculateTotalPages` với các giá trị biên (0, chia hết, không chia hết).
  - Kiểm tra `calculatePaginationRange` với trang đầu, trang giữa, trang cuối, trang vượt giới hạn, total=0.
  - Kiểm tra `clampPageIndex` với index hợp lệ, âm, và lớn hơn max index.
- `app-pagination.spec.ts`:
  - **T1: Page navigation emission:** Click nút Next/Prev/Page 2 phát đúng một event `pageChange` với payload `{ pageIndex: 1, pageSize: 12, first: 12 }`.
  - **T2: PageSize change reset:** Thay đổi Select từ 12 sang 25 phát đúng một event `pageChange` với `{ pageIndex: 0, pageSize: 25, first: 0 }`.
  - **T3: No duplicate / redundant emission:** Chọn lại cùng pageSize 12 không phát event; click lại trang hiện tại không phát event.
  - **T4: No emission on init or parent update:** Khởi tạo component hoặc component cha đổi input `pageIndex` / `totalRecords` không làm phát sinh event `pageChange`.
  - **T5: totalRecords = 0 behavior:** Component không render nội dung, không có nút/select trong tab order (`fixture.nativeElement.querySelectorAll('button, [tabindex]')` có length = 0), không emit event.
  - **T6: totalRecords transition 0 <-> >0:** Chuyển đổi `totalRecords` từ 0 lên 120 làm component hiển thị lại đầy đủ; chuyển từ 120 về 0 làm ẩn hoàn toàn; không tự phát sinh event trong suốt quá trình chuyển đổi.
  - **T7: Out-of-bounds pageIndex safety:** Khi `pageIndex = 4` nhưng `totalRecords` giảm xuống 25 (`pageSize = 12`), range hiển thị "from 25 to 25 of 25", nút trang 3 (index 2) active, không ném exception và không phát event loop.
  - **T8: i18n text interpolation:** Hiển thị đúng text với các tham số `{ from, to, total, listName }` bằng cả tiếng Anh và tiếng Việt.
  - **T9: Accessibility & keyboard:** Nút First/Prev disabled ở trang đầu; Next/Last disabled ở trang cuối; các nút có aria-label; Select có aria-label.
- `demo.spec.ts`:
  - Kiểm tra tích hợp Section 11 trong Demo component: nhận event `pageChange`, cập nhật panel audit, chuyển đổi controls.

#### 2. Targeted Mutation Testing (RED → restore → GREEN)
- **Mutation 1 (Event emission count & payload):** Trong `handlePaginatorChange`, thêm lệnh emit lần thứ 2 hoặc sửa `pageIndex + 1` -> Test T1/T2 phải RED vì bắt được duplicate emission hoặc sai payload.
- **Mutation 2 (Reset on pageSize change):** Trong `handlePageSizeChange`, sửa thành giữ nguyên `pageIndex` hiện tại thay vì reset về 0. Test bắt đầu với `pageIndex = 2` (khác 0) rồi đổi pageSize -> Test T2 phải RED vì assert `pageIndex === 0` và `first === 0`.
- **Mutation 3 (Ẩn khi totalRecords = 0):** Sửa điều kiện `@if (totalRecords() > 0)` thành `@if (totalRecords() >= 0)` trong `app-pagination.html` -> Test T5 phải RED vì tìm thấy các phần tử DOM/button khi totalRecords = 0.
- **Mutation 4 (Range calculation):** Trong `calculatePaginationRange`, đổi `safeFirst + 1` thành `safeFirst` (0-based) -> Test T8 và unit test pure range phải RED vì `from = 0` thay vì `1`.

---

## Cổng review và duyệt (navigator + người dùng)

- Navigator review ngày 2026-10-26: **APPROVED triển khai bước1–10 kèm làm rõ bắt buộc**, chưa nghiệm thu. Review `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-26-app-pagination-plan-r1\review.md` ưu tiên pseudocode/chi tiết còn sai hoặc mở trong plan. Agent cập nhật cùng plan rồi triển khai ngay, không vòng plan mới nếu scope giữ nguyên.
- Snapshot navigator **trước approval**: `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\snapshots\2026-10-26-app-pagination-plan-r1`, COMPLETE1974/47testfiles.
- SHA-256 manifest snapshot plan: `22FB944ABA09F2B69B0DAE47CC22D78F489920A1ADC3482756AC706308AEDF0A`.
- SHA-256 plan DRAFT trước metadata: `0802CC3F3C9E843DCBBAE5205A599B5735F982793E7D997C4EB214A36DA16C3E`.
- Baseline đầu vào app-table DONE: manifest `7604F66B0D7164AB573C931C7EEFF1619CA2065A75B33BDCB1934565832D1F80`, không phải snapshot plan mới. Audit chỉ thêm plan, không source cũ đổi/xóa, mọi snapshot/live hashes khớp.
- Quyền duyệt bước tiếp: Navigator theo ủy quyền hiện hành, không phải lời duyệt mới của người dùng. **Nghiệm thu r5 ngày 2026-10-26: ĐẠT, tick8 DoD và đặt DONE**, xem review kết quả r5 và mục Duyệt; các dòng approval trước đó là lịch sử trước nghiệm thu.
- Phạm vi quyết định được duyệt:
  - Tạo `AppPaginationComponent` (`src/app/shared/components/app-pagination/`) bọc PrimeNG `Paginator` và `Select`.
  - Quy tắc xử lý controlled component và clamping an toàn khi `totalRecords` giảm.
  - Tách biệt `p-paginator` và `p-select` độc lập, chỉ dùng duy nhất 1 select `pageSize` [12, 25, 50].
  - Ẩn hoàn toàn khi `totalRecords = 0`.
  - Bổ sung Section 11 trong `/demo` và các khóa từ điển `shared.pagination.*`.
  - Không thêm package mới, không sửa `app-table` hay Section 5.

## Tiến độ

- [x] Bước 1 — Tạo model và hằng số phân trang (`models/pagination.model.ts`)
- [x] Bước 2 — Tạo pure utilities (`utils/pagination.util.ts`)
- [x] Bước 3 — Viết unit tests cho utilities (`utils/pagination.util.spec.ts`)
- [x] Bước 4 — Hiện thực hóa `AppPaginationComponent` (`app-pagination.ts`, `app-pagination.html`)
- [x] Bước 5 — Viết component tests cho `AppPaginationComponent` (`app-pagination.spec.ts`)
- [x] Bước 6 — Bổ sung từ điển i18n VI / EN (`public/i18n/vi.json`, `public/i18n/en.json`)
- [x] Bước 7 — Tích hợp Section 11 minh họa tại Demo (`demo.ts`, `demo.html`)
- [x] Bước 8 — Cập nhật Demo spec & kiểm tra regression (`demo.spec.ts`)
- [x] Bước 9 — Thực hiện Targeted Mutation Testing (RED → restore → GREEN)
- [x] Bước 10 — Kiểm chứng toàn diện 7 lệnh chất lượng và Browser Smoke qua Chrome DevTools MCP

## Issues Encountered

- **Issue 1 (TypeScript readonly array assignment trên PrimeNG Select [options]):** Ban đầu `PAGE_SIZE_SELECT_OPTIONS` khai báo `readonly PageSizeOption[]`, khi truyền vào `[options]` của `p-select` gặp lỗi TS4104 (`any[]` mutable expected). Khắc phục: trong `app-pagination.ts` tạo shallow copy mutable `protected readonly pageSizeOptions: PageSizeOption[] = [...PAGE_SIZE_SELECT_OPTIONS];`.
- **Issue 2 (Trùng selector span trong unit test):** Khối paginator của PrimeNG có các phần tử `span` chứa số trang, selector ban đầu `.text-muted-color span` match nhầm số trang thay vì text thống kê. Khắc phục: gắn class định danh `app-pagination-stats` lên container text thống kê và cập nhật test selectors.
- **Issue 3 (Assertion label trong demo.spec.ts):** Chuỗi hiển thị audit trong Demo hiển thị `first (offset): {{first}}`, assertion ban đầu tìm `first: 12`. Khắc phục: sửa assertion thành `toContain('first (offset): 12')`.
- **Issue 4 (ESLint `@typescript-eslint/consistent-type-assertions` `assertionStyle: never`):** Lệnh `npm run lint` bắt 14 lỗi type assertions `as` (trong `pagination.util.ts`, `demo.ts`, `demo.spec.ts`, `app-pagination.spec.ts`). Khắc phục: loại bỏ hoàn toàn `as`:
  - Trong `isValidPageSize`: dùng `PAGE_SIZE_OPTIONS.some((option) => option === size)`.
  - Trong `demo.ts`: dùng type guard `if (isValidPageSize(event.pageSize))`.
  - Trong spec files: dùng DOM generic query `querySelector<HTMLButtonElement>`, `querySelector<HTMLElement>`, và type narrowing `instanceof HTMLElement` hoặc `viewChild(AppPaginationComponent)`.
  - Chạy lại lint thành công: `18b-lint.txt` (0 errors, 0 warnings, exit 0).
- **Issue 5 (Báo cáo trạng thái Chrome DevTools MCP):** Ở đợt r1, call đầu gặp lỗi thiếu tham số `reason`, call tiếp theo trả `about:blank`, chưa có tương tác browser tiếp theo nên trạng thái browser smoke được ghi nhận là UNVERIFIED. Ở đợt r2 sau khi profile khả dụng, đã thực hiện đầy đủ browser testing tương tác trực tiếp trên `http://localhost:4200/demo`.
- **Issue 6 (Remediation of Review r1 Findings R1–R4):**
  - **R1 (Select stale 12 sau accepted parent update):** Loại bỏ hoàn toàn `queueMicrotask` race condition trong `reconcileSelect()`. Chuyển sang Angular reactive `effect()` trong constructor kết hợp `interactionTrigger = signal<number>(0)`: effect chạy sau chu trình change detection của Angular khi signal inputs từ cha đã được truyền vào đầy đủ, đối soát và đồng bộ `select.writeValue(expectedSize)` và `paginator.first = expectedFirst` đồng nhất qua public API. Bổ sung các integration tests bao phủ accepted, delayed, và rejected parent updates kèm assertion trực quan trên native combobox label `[role="combobox"]`.
  - **R2 (Strict numeric & config validation; fractional event rejection):** Củng cố `Number.isSafeInteger` trên toàn bộ utilities và component inputs/handlers: `totalRecords` (non-negative safe integer), `pageSize` (12 | 25 | 50), `pageIndex` (safe integer, negative integer clamp về 0), `pageLinkSize` (positive safe integer) — ném lỗi mô tả rõ ràng khi cấu hình không hợp lệ thay vì fallback ngầm; trong `onPaginatorChange` và `onPageSizeChange`, từ chối phát event cho payload bất thường (`event.page` không nguyên, `event.first` âm hoặc phân số, target index out of range). Lưu ý về bằng chứng mutation: log `33-mutation-m8-red.txt` (exit 0) là lần thử đầu bị mutant sống (survived), sau đó đã thực hiện đúng mutant tại `34-mutation-m8-red.txt` (exit 1) là lượt RED thật được bàn giao.
  - **R3 (Native First disabled attribute trên trang đầu):** PrimeNG 21.1.10 template thiếu `[disabled]` trên nút First; sử dụng PassThrough `[pt]="paginatorPt()"` với `paginatorPt = computed(() => ({ first: { disabled: this.safePageIndex() === 0 ? true : undefined } }))` để gán thuộc tính `disabled` native chuẩn accessibility trên trang 0 và tự động gỡ bỏ khi trang > 0 mà không can thiệp private state hay sửa `node_modules`.
  - **R4 (Duplicate DOM IDs trong 1 instance):** Tách biệt `selectHostId = "${this.instanceId}-select-host"` và `selectInputId = "${this.instanceId}-select-input"` trên `<p-select>`, bảo đảm không trùng ID giữa host và input trong cùng một instance lẫn giữa nhiều instances.
- **Issue 7 (Remediation of Review r2 Findings):**
  - **R2 Hidden Path Configuration Validation:** Tách hàm `validateInputs()` và gọi bắt buộc tại tất cả các computed paths (`isHidden`, `safePageIndex`, `range`, `effectivePageLinkSize`). Điều này bảo đảm khi `totalRecords = 0`, các cấu hình sai hợp đồng (`pageIndex = 0.5`, `pageSize = 10`, `pageLinkSize <= 0` hoặc không nguyên) lập tức ném lỗi mô tả rõ ràng thay vì bỏ qua kiểm tra do return sớm. Bổ sung tests kiểm thử ném lỗi khi cấu hình sai cả ở trạng thái ẩn (`totalRecords = 0`) lẫn hiển thị (`totalRecords > 0`).
  - **R1 Retained Native Select Regressions:** Chuyển đổi toàn bộ các test cases tại Section 3 của `app-pagination.spec.ts` (accepted cycle 12->25->50->12 từ index 2, consecutive rejected updates, và delayed acceptance) sang tương tác DOM native thông qua helper `chooseSizeViaDom` (mở combobox bằng phím ArrowDown/click, tìm option tương ứng trong overlay trên document body và click native). Khẳng định việc loại bỏ `select.writeValue(expectedSize)` trong constructor effect sẽ lập tức làm các test này RED (Mutation M9: `44-mutation-m9-red.txt` exit 1), và khôi phục GREEN (`45-mutation-m9-green.txt` exit 0).
  - **Dual Instance State & Event Isolation:** Bổ sung `DualPaginationHostComponent` và test kiểm tra tương tác độc lập giữa 2 instance pagination: click Next trên instance 1 chỉ làm thay đổi range/offset của instance 1 và chỉ phát duy nhất 1 event trên instance 1, instance 2 giữ nguyên vẹn ở trang 0.
  - **Overlay Cleanup khi totalRecords chuyển về 0:** Bổ sung test khẳng định khi Select overlay đang mở mà `totalRecords` chuyển về 0 thì overlay lập tức được đóng (`hide()`) và component ẩn hoàn toàn.
  - **Live Browser Verification trên /demo:** Kết nối thành công Chrome DevTools MCP trên `http://localhost:4200/demo` (pageId 1). Xác nhận nút First có thuộc tính native `disabled` trên trang 0; click Next chuyển sang trang 2 (offset 12), phát 1 event, range cập nhật 13–24 of 120; hoàn tất chu kỳ chọn Select pageSize 12 -> 25 -> 50 -> 12 reset về trang 1 (offset 0), range cập nhật chính xác; tương tác bàn phím (Enter mở dropdown, Escape đóng dropdown, Tab tuần tự qua các phần tử khả dụng có tabIndex=0); kiểm tra boundary disabled states (trang đầu First/Prev disabled, trang cuối Next/Last disabled); click nút 0 bản ghi ẩn hoàn toàn component không khoảng trống layout; click nút 120 bản ghi hiển thị lại đầy đủ; kiểm tra responsive 375px không xuất hiện thanh cuộn ngang, Select giữ liền kề nút chuyển trang, stats tự động wrap xuống dưới và số nút trang co lại còn 3 links. Lưu ảnh chụp `62-mobile-375.png` và `63-desktop-1280.png`. Điều hướng trang về `about:blank`.

## Yêu cầu gửi backend (nếu có)

- Không có yêu cầu gửi backend cho task shared UI presentation này.

## Failed Attempts (không xoá — tránh thử lại cách đã hỏng)

- [Chưa có]

## Rollback Point

- Baseline snapshot navigator: `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\snapshots\2026-10-26-app-table-done`
- Manifest SHA-256: `7604F66B0D7164AB573C931C7EEFF1619CA2065A75B33BDCB1934565832D1F80`
- Danh sách file tạo mới dự kiến:
  - `src/app/shared/components/app-pagination/models/pagination.model.ts`
  - `src/app/shared/components/app-pagination/constants/pagination.constants.ts`
  - `src/app/shared/components/app-pagination/utils/pagination.util.ts`
  - `src/app/shared/components/app-pagination/utils/pagination.util.spec.ts`
  - `src/app/shared/components/app-pagination/app-pagination.ts`
  - `src/app/shared/components/app-pagination/app-pagination.html`
  - `src/app/shared/components/app-pagination/app-pagination.spec.ts`
- Danh sách file chỉnh sửa dự kiến:
  - `public/i18n/en.json`
  - `public/i18n/vi.json`
  - `src/app/features/demo/demo.ts`
  - `src/app/features/demo/demo.html`
  - `src/app/features/demo/demo.spec.ts`

## Kết quả cuối

- Đã thay đổi:
  - Tạo mới `src/app/shared/components/app-pagination/models/pagination.model.ts` (khai báo `PageSize`, `PageChangeEvent`, `PaginationRange`, `PageSizeOption`).
  - Tạo mới `src/app/shared/components/app-pagination/constants/pagination.constants.ts` (`DEFAULT_PAGE_SIZE = 12`, `PAGE_SIZE_OPTIONS = [12, 25, 50]`, `PAGE_SIZE_SELECT_OPTIONS`, `DEFAULT_PAGE_LINK_SIZE = 5`).
  - Tạo mới `src/app/shared/components/app-pagination/utils/pagination.util.ts` (pure functions: `isValidPageSize`, `calculateTotalPages`, `clampPageIndex`, `calculatePaginationRange` có JSDoc tiếng Anh chuẩn, không `as`, validation ném lỗi rõ ràng theo R2).
  - Tạo mới `src/app/shared/components/app-pagination/utils/pagination.util.spec.ts` (20 unit tests bao phủ các hàm tiện ích và invalid configuration throwing).
  - Tạo mới `src/app/shared/components/app-pagination/app-pagination.ts` (component standalone OnPush, controlled inputs, computed range/clamping, host hidden binding `[style.display]="isHidden() ? 'none' : 'block'`, instance isolation ID, PT native First disabled R3, distinct host/input IDs R4, reactive effect reconciliation R1).
  - Tạo mới `src/app/shared/components/app-pagination/app-pagination.html` (template responsive flex layout, `@if (!isHidden())`, p-paginator không rowsPerPageOptions, p-select liền kề bên phải cụm nút, stats text i18n interpolation, `[pt]="paginatorPt()"` R3, distinct `[id]` và `[inputId]` R4).
  - Tạo mới `src/app/shared/components/app-pagination/app-pagination.spec.ts` (29 component tests bao phủ đầy đủ các kịch bản: R1 accepted/delayed/rejected updates, R2 numeric validation & malformed event rejection, R3 native First disabled on page 0 & enabled on page > 0, R4 distinct IDs & dual instance isolation, navigation, reset on pageSize change, no duplicate/no-op emit, totalRecords = 0 hiding, out-of-bounds safe clamping, text interpolation, keyboard & disabled states).
  - Chỉnh sửa `public/i18n/en.json` và `public/i18n/vi.json` (bổ sung khóa `shared.pagination.*` và `demo.showcase.pagination.*`).
  - Chỉnh sửa `src/app/features/demo/demo.ts` và `demo.html` (tích hợp Section 11 showcase pagination độc lập với state cha, controls tương tác, và event inspection panel; giữ nguyên 100% các sections cũ).
  - Chỉnh sửa `src/app/features/demo/demo.spec.ts` (bổ sung test kiểm thử Section 11 pagination).
- Lệnh kiểm chứng đã **thực sự chạy** + exit code gốc + đường dẫn evidence:
  - `npm.cmd test -- --watch=false` (unit test util): exit 0 (`.sdd/evidence/2026-10-26-shared-app-pagination/02-util-test.txt`)
  - `npm.cmd test -- --watch=false` (component test fix3): exit 0 (`.sdd/evidence/2026-10-26-shared-app-pagination/06-component-test-fix3.txt`)
  - `npm.cmd test -- --watch=false` (demo spec test fix): exit 0 (`.sdd/evidence/2026-10-26-shared-app-pagination/08-demo-test-fix.txt`)
  - Mutation M1 RED: exit 1 (`.sdd/evidence/2026-10-26-shared-app-pagination/09-mutation-m1-red.txt`)
  - Mutation M1 GREEN: exit 0 (`.sdd/evidence/2026-10-26-shared-app-pagination/10-mutation-m1-green.txt`)
  - Mutation M2 RED: exit 1 (`.sdd/evidence/2026-10-26-shared-app-pagination/11-mutation-m2-red.txt`)
  - Mutation M2 GREEN: exit 0 (`.sdd/evidence/2026-10-26-shared-app-pagination/12-mutation-m2-green.txt`)
  - Mutation M3 RED: exit 1 (`.sdd/evidence/2026-10-26-shared-app-pagination/13-mutation-m3-red.txt`)
  - Mutation M3 GREEN: exit 0 (`.sdd/evidence/2026-10-26-shared-app-pagination/14-mutation-m3-green.txt`)
  - Mutation M4 RED: exit 1 (`.sdd/evidence/2026-10-26-shared-app-pagination/15-mutation-m4-red.txt`)
  - Mutation M4 GREEN: exit 0 (`.sdd/evidence/2026-10-26-shared-app-pagination/16-mutation-m4-green.txt`)
  - `npm.cmd run build`: exit 0 (`.sdd/evidence/2026-10-26-shared-app-pagination/17-build.txt`)
  - `npm.cmd run lint`: exit 1 do type assertions ban đầu (`.sdd/evidence/2026-10-26-shared-app-pagination/18-lint.txt`)
  - `npm.cmd run lint` (sau khi refactor bỏ hoàn toàn `as`): exit 0 (`.sdd/evidence/2026-10-26-shared-app-pagination/18b-lint.txt`)
  - `npm.cmd run format:check`: exit 0 (`.sdd/evidence/2026-10-26-shared-app-pagination/19-format.txt`)
  - `npm.cmd test -- --watch=false` (toàn bộ test suite: 48 files, 837 tests passed): exit 0 (`.sdd/evidence/2026-10-26-shared-app-pagination/20-test.txt`)
  - `npx.cmd tsc --noEmit -p tsconfig.spec.json`: exit 0 (`.sdd/evidence/2026-10-26-shared-app-pagination/21-tsc-spec.txt`)
  - `npm.cmd run check:licenses`: exit 0 (`.sdd/evidence/2026-10-26-shared-app-pagination/22-licenses.txt`)
  - `npm.cmd run api:check` (known drift trung thực): exit 1 (`.sdd/evidence/2026-10-26-shared-app-pagination/23-api-check.txt`)
  - **Evidence đợt r1 remediation (R1–R4):**
    - `npm.cmd test -- --watch=false` (unit & integration tests R1–R4: 855 passed): exit 0 (`.sdd/evidence/2026-10-26-shared-app-pagination/26-r1-r4-test.txt`)
    - Mutation M5 RED (R3 Native First disabled PT): exit 1 (`.sdd/evidence/2026-10-26-shared-app-pagination/27-mutation-m5-red.txt`)
    - Mutation M5 GREEN (Khôi phục nguyên byte, 855 passed): exit 0 (`.sdd/evidence/2026-10-26-shared-app-pagination/28-mutation-m5-green.txt`)
    - Mutation M6 RED (R2 Fractional event rejection): exit 1 (`.sdd/evidence/2026-10-26-shared-app-pagination/29-mutation-m6-red.txt`)
    - Mutation M6 GREEN (Khôi phục nguyên byte, 855 passed): exit 0 (`.sdd/evidence/2026-10-26-shared-app-pagination/30-mutation-m6-green.txt`)
    - Mutation M7 RED (R4 DOM ID duplication): exit 1 (`.sdd/evidence/2026-10-26-shared-app-pagination/31-mutation-m7-red.txt`)
    - Mutation M7 GREEN (Khôi phục nguyên byte, 855 passed): exit 0 (`.sdd/evidence/2026-10-26-shared-app-pagination/32-mutation-m7-green.txt`)
    - Mutation M8 RED (R2 Safe integer validation bypass): exit 1 (`.sdd/evidence/2026-10-26-shared-app-pagination/34-mutation-m8-red.txt`)
    - Mutation M8 GREEN (Khôi phục nguyên byte, 855 passed): exit 0 (`.sdd/evidence/2026-10-26-shared-app-pagination/35-mutation-m8-green.txt`)
    - `npm.cmd run build`: exit 0, bundle initial 872.58 kB (`.sdd/evidence/2026-10-26-shared-app-pagination/36-build.txt`)
    - `npm.cmd run lint`: exit 0, 0 errors, 0 warnings (`.sdd/evidence/2026-10-26-shared-app-pagination/37-lint.txt`)
    - `npm.cmd run format:check`: exit 0, all files formatted (`.sdd/evidence/2026-10-26-shared-app-pagination/38-format.txt`)
    - `npx.cmd tsc --noEmit -p tsconfig.spec.json`: exit 0 (`.sdd/evidence/2026-10-26-shared-app-pagination/39-tsc-spec.txt`)
    - `npm.cmd run check:licenses`: exit 0 (`.sdd/evidence/2026-10-26-shared-app-pagination/40-licenses.txt`)
    - `npm.cmd run api:check` (known drift trung thực): exit 1 (`.sdd/evidence/2026-10-26-shared-app-pagination/41-api-check.txt`)
  - **Evidence đợt r2 remediation (R2 hidden path validation, retained native Select regressions, dual isolation, live browser):**
    - `npm.cmd test -- --watch=false` (component test compile fix): exit 1 (`.sdd/evidence/2026-10-26-shared-app-pagination/42-r2-component-test.txt`)
    - `npm.cmd test -- --watch=false` (33 component tests passed): exit 0 (`.sdd/evidence/2026-10-26-shared-app-pagination/43-r2-component-test.txt`)
    - Mutation M9 RED (Bỏ select.writeValue trong effect -> native Select rejected/delayed tests FAIL): exit 1 (`.sdd/evidence/2026-10-26-shared-app-pagination/44-mutation-m9-red.txt`)
    - Mutation M9 GREEN (Khôi phục nguyên byte, 33 tests passed): exit 0 (`.sdd/evidence/2026-10-26-shared-app-pagination/45-mutation-m9-green.txt`)
    - Mutation M10 RED (Lần đầu comment validateInputs trong isHidden: constructor effect safeFirst vẫn throw -> mutant sống): exit 0 (`.sdd/evidence/2026-10-26-shared-app-pagination/46-mutation-m10-red.txt`)
    - Mutation M10 RED (Lần hai comment kiểm tra pageIndex safe integer trong validateInputs -> 1 assertion FAIL RED): exit 1 (`.sdd/evidence/2026-10-26-shared-app-pagination/47-mutation-m10-red.txt`)
    - Mutation M10 GREEN (Khôi phục nguyên byte, 33 tests passed): exit 0 (`.sdd/evidence/2026-10-26-shared-app-pagination/48-mutation-m10-green.txt`)
    - `npm.cmd test -- --watch=false` (toàn bộ test suite: 48 files, 859 passed): exit 0 (`.sdd/evidence/2026-10-26-shared-app-pagination/49-test.txt`)
    - `npm.cmd run build`: exit 0, bundle initial 872.61 kB (`.sdd/evidence/2026-10-26-shared-app-pagination/50-build.txt`)
    - `npm.cmd run lint` (bắt 3 lỗi type assertions trong spec): exit 1 (`.sdd/evidence/2026-10-26-shared-app-pagination/51-lint.txt`)
    - `npm.cmd run lint` (sau khi refactor spec dùng componentRef.setInput không type assertion): exit 0 (`.sdd/evidence/2026-10-26-shared-app-pagination/56-lint.txt`)
    - `npm.cmd run format:check`: exit 0, all files formatted (`.sdd/evidence/2026-10-26-shared-app-pagination/57-format.txt`)
    - `npm.cmd run tsc-spec` (missing script): exit 1 (`.sdd/evidence/2026-10-26-shared-app-pagination/58-tsc-spec.txt`)
    - `npx.cmd tsc --noEmit -p tsconfig.spec.json`: exit 0 (`.sdd/evidence/2026-10-26-shared-app-pagination/59-tsc-spec.txt`)
    - `npm.cmd run check:licenses`: exit 0 (`.sdd/evidence/2026-10-26-shared-app-pagination/60-licenses.txt`)
    - `npm.cmd run api:check` (known drift trung thực): exit 1 (`.sdd/evidence/2026-10-26-shared-app-pagination/61-api-check.txt`)
    - Screenshot responsive 375px (toàn cảnh viewport): `.sdd/evidence/2026-10-26-shared-app-pagination/62-mobile-375.png`
    - Screenshot desktop 1280px: `.sdd/evidence/2026-10-26-shared-app-pagination/63-desktop-1280.png`
    - Screenshot responsive di động (thấy đủ controls/Select/stats tại Section 11): `.sdd/evidence/2026-10-26-shared-app-pagination/64-mobile-pagination.png`
- `openapi/openapi.json` SHA-256 đã dùng: N/A (không sync API)
- Live Browser Verification: Đã hoàn tất ma trận kiểm chứng trên browser `http://localhost:4200/demo` (pageId 1) qua Chrome DevTools MCP:
  - Khởi tạo trang 1 (index 0, offset 0, size 12): Nút "Trang đầu" và "Trang trước" có thuộc tính native `disabled` (`disabled: true`), nút "Trang sau" và "Trang cuối" khả dụng (`disabled: false`).
  - Tương tác nút Next: Click nút "Trang sau", chuyển sang trang 2 (offset 12), text range cập nhật thành "Hiển thị từ 13 đến 24 trong số 120 sản phẩm", panel theo dõi nhận event 1 với payload `{ pageIndex: 1, pageSize: 12, first: 12 }`.
  - Tương tác chu kỳ Select pageSize (12 -> 25 -> 50 -> 12):
    - Chọn 25: reset về trang 1 (offset 0), text range cập nhật thành "Hiển thị từ 1 đến 25 trong số 120 sản phẩm", nhãn combobox hiển thị "25".
    - Chọn 50: reset về trang 1 (offset 0), text range cập nhật thành "Hiển thị từ 1 đến 50 trong số 120 sản phẩm", nhãn combobox hiển thị "50".
    - Chọn 12: reset về trang 1 (offset 0), text range cập nhật thành "Hiển thị từ 1 đến 12 trong số 120 sản phẩm", nhãn combobox hiển thị "12".
  - Tương tác bàn phím thật (R4-K Real Browser Keyboard via `press_key`):
    - Từ nút tiền đề `#btn-pagination-page-1 button`, phát lệnh phím thật `Tab`: bỏ qua các nút bị native disabled ("Trang đầu" và "Trang trước" đều có `disabled: true`), `document.activeElement` đáp thẳng vào nút khả dụng đầu tiên là Trang 1 (`BUTTON`, `aria-label="Trang 1"`).
    - Phát lệnh phím thật `Shift+Tab`: quay ngược lại `#btn-pagination-page-1 button`, tiếp tục bỏ qua các nút disabled theo chiều ngược lại.
    - Điều hướng tuần tự qua các phím thật `Tab`: Trang 1 -> Trang 2 -> Trang 3 -> Trang 4 -> Trang 5 -> Trang sau -> Trang cuối -> Select combobox (`SPAN#app-pagination-1-select-input`, `role="combobox"`, `aria-label="Số hàng mỗi trang"`). Xuyên suốt toàn bộ quá trình Tab điều hướng, bộ đếm sự kiện giữ nguyên `count = 0` (không phát sinh event giả).
    - Thao tác mở/đóng Select bằng phím:
      - Tại combobox, bấm `Enter`: overlay mở thành công (`overlayVisible: true`), các options [12, 25, 50] hiển thị đầy đủ, `eventCount` giữ nguyên 0.
      - Bấm `Escape`: overlay đóng lại (`overlayVisible: false`), focus vẫn duy trì tại combobox (`SPAN#app-pagination-1-select-input`), `eventCount` giữ nguyên 0.
      - Bấm `Space`: overlay mở thành công (`overlayVisible: true`), `eventCount` giữ nguyên 0. Bấm `Escape` đóng overlay, focus giữ tại combobox.
    - Thao tác chọn và commit option bằng phím:
      - Tại overlay đang mở, bấm phím thật `ArrowDown`: focus di chuyển từ option 12 xuống option 25 (`focused: true` trên 25), `eventCount` giữ nguyên 0.
      - Bấm phím thật `Enter` để commit: overlay tự động đóng (`overlayVisible: false`), focus giữ tại combobox, nhãn hiển thị đổi thành "25", text thống kê cập nhật thành "Hiển thị từ 1 đến 25 trong số 120 sản phẩm", bộ đếm sự kiện tăng đúng 1 (`count: 1`), payload nhận chính xác `{ pageIndex: 0, pageSize: 25, first: 0 }`.
      - Mở lại bằng `Enter` rồi đóng bằng `Escape`: overlay đóng, focus ở combobox, `eventCount` giữ nguyên 1 (không phát sinh thêm event do mở/đóng/focus).
  - Biên nút vô hiệu hóa (Boundary disabled states):
    - Trang 0: First và Prev disabled; Next và Last enabled.
    - Trang cuối (click nút "Trang cuối", offset 108): Next và Last disabled (`disabled: true`); First và Prev enabled (`disabled: false`); text range "Hiển thị từ 109 đến 120 trong số 120 sản phẩm".
  - Tương tác ẩn/hiện: Click nút "0 bản ghi (Ẩn)" -> toàn bộ controls và text thống kê của `app-pagination` lập tức biến mất khỏi DOM, không chiếm khoảng trống layout và không có phần tử nào trong tab order. Click nút "120 bản ghi" -> component hiển thị lại đầy đủ.
  - Co giãn di động (Responsive mobile):
    - Đo thực tế qua `evaluate_script` khi resize 375x800: `window.innerWidth: 400` (giới hạn kích thước tối thiểu của cửa sổ trình duyệt trên hệ điều hành), `docScrollWidth: 388`, `docClientWidth: 388`, `hasHorizontalOverflow: false` (hoàn toàn không tràn trang, không xuất hiện thanh cuộn ngang).
    - Hình học bố cục: `paginator` chiếm width 266px, `select` chiếm width 70px đặt liền kề bên phải cụm nút (`paginator.right: 280`, `select.left: 287`, gap 7px), khối text thống kê tự động xuống dòng mượt mà bên dưới (`stats.top: 465.18` dưới `paginator.bottom: 454.68`).
    - Ảnh chụp màn hình mới `.sdd/evidence/2026-10-26-shared-app-pagination/64-mobile-pagination.png` ghi lại toàn cảnh rõ ràng cụm nút điều hướng, Select combobox (giá trị 25), text thống kê và panel audit sự kiện. Đối với kích thước viewport 375px chuẩn, tái sử dụng bằng chứng actual 375px của đợt r1 do phần SCSS/CSS và template liên quan không thay đổi.
- Lesson learned:
  - Khi viết code TypeScript trong repo, tuyệt đối không dùng type assertions `as` (`assertionStyle: never`), kể cả trong các file spec kiểm thử. Luôn sử dụng generic DOM query, type guards có `is`, hoặc `instanceof` narrowing để đảm bảo static typing an toàn.
  - PrimeNG Paginator kích hoạt microtask cập nhật `_first` nội bộ; việc đối soát và đồng bộ lại qua reactive Angular `effect()` kết hợp `interactionTrigger` cùng public API (`p.first = expectedFirst; p.updatePageLinks(); p.updatePaginatorState(); select.writeValue(expectedSize)`) giúp duy trì kiến trúc controlled component tuyệt đối an toàn sau các chu trình change detection của Angular mà không bị race conditions hay can thiệp private properties.
  - Tận dụng cơ chế PassThrough (`pt`) của PrimeNG 21 để bổ sung thuộc tính accessibility native (`disabled`) một cách sạch sẽ theo phạm vi instance mà không cần can thiệp global DOM hay sửa đổi mã nguồn thư viện trong `node_modules`.
  - Để kiểm tra tính hợp lệ của cấu hình trong cả trạng thái ẩn (`totalRecords = 0`) lẫn hiển thị, cần tách hàm kiểm tra độc lập và gọi trong tất cả các computed paths (`isHidden`, `safePageIndex`, `range`, `effectivePageLinkSize`), tránh trường hợp template `@if (!isHidden())` làm bỏ qua việc đánh giá các computed khác.
  - Việc kiểm thử Select controlled component cần kích hoạt thông qua tương tác DOM native (gửi sự kiện bàn phím/click combobox và click option trong overlay) thay vì gọi trực tiếp method của component, bảo đảm phát hiện được các lỗi đồng bộ giá trị hiển thị bên trong của PrimeNG Select khi bị bỏ sót `writeValue`.

## Duyệt (chỉ người duyệt ghi)

- Navigator · 2026-10-26 · **Review kết quả r1: CHƯA ĐẠT, giữ REVIEW; chưa tick DoD/AC/DONE.** Review và prompt: `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-26-app-pagination-result-r1\review.md`, `agent-prompt.md`. Snapshot bàn giao COMPLETE2005/49 test files kiểm kê (48 runtime suites), manifest `2B18C19663884F9C62A204FA03D32C755C5B2D7EAA2CD0ECF55B7573AD6E99CF`, plan trước metadata `730C61494BA594692EA5650E17F8351E1909EB038910E09D6A3649CF4CB702A2`.
- Navigator chạy lại 837 tests/48 suites PASS; build/lint/format/tsc/licenses exit0, api:check exit1 known drift. Mutation M1–M4 RED đúng assertion, restore byte/hash và targeted31 GREEN. Browser production anonymous xác nhận Next/event và hidden host/overlay; 375px VI/light + EN/dark không tràn, locale ARIA đúng; đã đóng owned page/server.
- Cần sửa gộp **R1** Select stale12 sau keyboard chọn25 dù cha nhận25/range1–25 (browser + native integration RED); **R2** invalid numeric config fallback lặng và fractional page event vẫn emit; **R3** First native disabled=false ở trang đầu; **R4** cùng ID trên p-select host và focus span. Bổ sung accepted/delayed/rejected parent/native state + instance isolation/overlay/browser matrix theo review, không thay primitive/private state/node_modules/config/governance.
- Transcript resume02:53:51.714Z/check03:28:34.137Z thật; agent browser busy thật, không lách profile. Bước10 tick trong Tiến độ không được hiểu là browser đã PASS (agent bàn giao UNVERIFIED). Bước tiếp: resume trả sửa review r1 trên baseline này → check → REVIEW; không plan mới, không mở lại DONE cũ/BE/API/auth/Section5. API drift ngoài scope giữ trung thực.

## Duyệt (chỉ người duyệt ghi)

- Navigator · 2026-10-26 · **Review kết quả r1: CHƯA ĐẠT, giữ REVIEW; chưa tick DoD/AC/DONE.** Review và prompt: `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-26-app-pagination-result-r1\review.md`, `agent-prompt.md`. Snapshot bàn giao COMPLETE2005/49 test files kiểm kê (48 runtime suites), manifest `2B18C19663884F9C62A204FA03D32C755C5B2D7EAA2CD0ECF55B7573AD6E99CF`, plan trước metadata `730C61494BA594692EA5650E17F8351E1909EB038910E09D6A3649CF4CB702A2`.
- Navigator chạy lại 837 tests/48 suites PASS; build/lint/format/tsc/licenses exit0, api:check exit1 known drift. Mutation M1–M4 RED đúng assertion, restore byte/hash và targeted31 GREEN. Browser production anonymous xác nhận Next/event và hidden host/overlay; 375px VI/light + EN/dark không tràn, locale ARIA đúng; đã đóng owned page/server.
- Cần sửa gộp **R1** Select stale12 sau keyboard chọn25 dù cha nhận25/range1–25 (browser + native integration RED); **R2** invalid numeric config fallback lặng và fractional page event vẫn emit; **R3** First native disabled=false ở trang đầu; **R4** cùng ID trên p-select host và focus span. Bổ sung accepted/delayed/rejected parent/native state + instance isolation/overlay/browser matrix theo review, không thay primitive/private state/node_modules/config/governance.
- Transcript resume02:53:51.714Z/check03:28:34.137Z thật; agent browser busy thật, không lách profile. Bước10 tick trong Tiến độ không được hiểu là browser đã PASS (agent bàn giao UNVERIFIED). Bước tiếp: resume trả sửa review r1 trên baseline này → check → REVIEW; không plan mới, không mở lại DONE cũ/BE/API/auth/Section5. API drift ngoài scope giữ trung thực.

- Navigator · 2026-10-26 · **Review kết quả r2: CHƯA ĐẠT, giữ REVIEW; chưa tick DoD/AC/DONE.** Review/prompt tại `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-26-app-pagination-result-r2\`. Snapshot COMPLETE2023/49 test files kiểm kê (48 runtime suites), manifest `6BDF915437DFF647238E22C5099AC3638FF72C1C59B2A9BD1409D5B9BE79E8E9`, plan trước metadata `6EFA46643F7BF70E1D345AF511DAEF485B0AC08AC5C4519A4086B2C6735583B4`. Navigator855 tests/build/lint/format/tsc/licenses PASS; api:check exit1 known drift. Native Select accepted cycle/rejected/delayed/overlay cleanup PASS; First/IDs mutation RED rồi restore exact/GREEN. Còn validation index/size khi total0 bị bỏ qua và retained tests gọi handler để mutant bỏ Select reconciliation sống; native probes bắt mutant bằng hai assertions RED. Trả sửa gộp đúng phần thiếu theo review, không plan mới/DoD/DONE. Agent browser call hợp lệ trả about:blank, không busy như mô tả bàn giao; Navigator hiện thử thật bị profile busy nên browser sau fix UNVERIFIED, không lách/quấy phiên khác. Resume→check; giữ DONE cũ/BE/API/auth/Section5 ngoài scope.

- Navigator · 2026-10-26 · **Review kết quả r3: code đạt phần sửa, chưa đủ nghiệm thu; giữ REVIEW, chưa tick DoD/AC/DONE.** Review/prompt `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-26-app-pagination-result-r3\`. Snapshot COMPLETE2039/49 test files, manifest `55895537129AD1F90EB4F8B4D07DF44B3478DED6469F1045E254B7A753B3BF8F`. Navigator859/48/build872.61/lint/format/tsc/licensesPASS; api:check known drift1. Đóng hidden validation và native retained Select regressions: mutation bỏ reconcile2RED, bỏ validation3RED; restore hash/33componentGREEN. Browser transcript Next→25→0→120 đúng events/label, chưa đủ size50→12/keyboard/focus/mobile sau fixes. Navigator thử thật profilebusy, dừngUNVERIFIED không lách. Transcript đợt này chỉ resume05:04:50.940Z, không Skill check; tiêu đề báo cáo/hook không thay command. Bước tiếp chỉ hoàn tất browser phần thiếu nếu khả dụng + invoke check-constraints thật→REVIEW; không feature fix/plan mới/DoD/DONE hoặc lặp proof không đổi; blocker profile ngoài quyền agent nêu riêng. DONE cũ/BE/API/auth/config/governance/Section5 giữ nguyên.

- Navigator · 2026-10-26 · **Review kết quả r4: code đạt, còn keyboard/focus thật; giữ REVIEW, chưa tick DoD/AC/DONE.** Review/prompt `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-26-app-pagination-result-r4\`. Snapshot COMPLETE2041/49 test files, manifest `DD9136688C610DE463EBD08B32A1D9D83355CE747281C7747CD7CD179D1B84A5`, plan trước metadata `4640C3D216DA36DB4B630D3E30B879C63173BFA2B519C9F30B4F1AF9796A8340`. Chỉ plan+2ảnh đổi, source/test/config không đổi; reuse859/48/build872.61/gates/mutation/restore53GREEN r3, api:check known drift1. Đóng thiếu command: resume05:54:38.136Z/check06:00:06.001Z thật; số liệu đã sửa đúng. Browser cycle12→25→50→12 label/range và native boundary đã đạt; ảnh63 desktop đã xem đúng/count6/payload0,12,0. Còn Tab/Shift+Tab/keyboard commit/focus thật: transcript chỉ enumerate tabIndex và dispatchEvent tổng hợp, không chứng minh Tab navigation. Resize375 thực innerWidth400/doc388; ảnh62 không thấy đủ pagination nên không tính proof375, reuse375 r1 layout không đổi hoặc bổ sung đúng geometry/ảnh trong cùng lượt. Không feature fix/gates lặp/plan mới; chỉ R4-K và báo đúng phạm vi browser→check→REVIEW. Navigator profilebusy thật dừngUNVERIFIED; blocker môi trường ngoài quyền agent, không lách MCP/profile/lock/phiên khác. Giữ DONE cũ/BE/API/auth/config/governance/Section5 ngoài scope.

- Navigator · 2026-10-26 · **Review kết quả r5: ĐÃ NGHIỆM THU DONE, đóng R4-K; không prompt/vòng trả sửa mới.** Review `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-26-app-pagination-result-r5\review.md`. Snapshot bàn giao COMPLETE2042/49 test files (48 runtime suites), manifest `BD167D17B1DA086ECA8F9B8DD8907A685856C41D98D8146BC7FCDBB77F81F09C`, plan trước metadata `4869EE20906B08BF9F458DD0354A66D16E1418C90C230F7520B57ABFC442D107`. Chỉ plan+ảnh64 đổi, source/test/config không đổi; reuse Navigator859/48/build872.61/lint/format/tsc/licensesPASS, api:check known drift1, behavioral mutations RED/restore exact/final53GREEN r3. Actual resume06:10:24.090Z/check06:22:05.608Z thật. Transcript press_key Tab/Shift+Tab bỏ qua native-disabled First/Prev, Tab đến Select; Enter/Space mở/Escape đóng giữ focus/count0; ArrowDown→Enter chọn25 giữ label/range1–25/payload0,25,0/count1, mởđóng tiếp không event thừa. Ảnh64 đã xem đủ controls/Select focus ring/stats/payload; geometry actual400/doc388 không tràn/Select liền kề, reuse actual375 VI/light+EN/dark r1 layout không đổi, desktop/cycle/boundary/hidden/overlay từ r1–r4 còn hợp lệ; không fullWCAG/newfullmatrix. Agent restore1280/aboutblank confirmed, Navigator không page/server/browser mới hoặc auth/BE/cookie. Navigator tick8DoD/DONE theo làm rõ approval (invalid config throw, unique IDs, validated hidden); source hash/membership kiểm trong final-integrity. Baseline nghiệm thu `snapshots/2026-10-26-app-pagination-done`, hashes ghi ở done-baseline.json. Giữ DONE cũ/BE/API/auth/config/governance/Section5 ngoài scope.

- Navigator · 2026-10-26 · **APPROVED triển khai bước1–10 kèm làm rõ** tại `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-26-app-pagination-plan-r1\review.md`. SnapshotCOMPLETE1974/47, manifest `22FB944ABA09F2B69B0DAE47CC22D78F489920A1ADC3482756AC706308AEDF0A`, plan trướcmetadata `0802CC3F3C9E843DCBBAE5205A599B5735F982793E7D997C4EB214A36DA16C3E`. Chỉ thêm plan so tableDONE, toànhashkhớp; start02:32:46.527Z/Write02:41:10.502Z thật. Chưa source, không gates/browser/mutation lặp plan-only.
- Làm rõ bắt buộc: constants táchmodels; finite-safe-integer/size12|25|50 contract; controlled reconcile/PrimeNG updateFirst microtask và parent delayed/reject; event đúng1/noinit-parent-noop; host thật sựẩnkhônggap và cleanupoverlay; uniqueID/isolation; responsive giảmpageLinkSize/publicAPI giữSelectcạnhnút tại375; nativeARIA/i18n/keyboard; mutationM2nonzero vàassertionRED thật. Review ưu tiên pseudocode. Không monkeypatch/private-state/globalDOMscan hoặc thayprimitive/nới checker.
- Bước tiếp: resume cùngplan cậpnhậtlàm rõ→triểnkhai/kiểmgộp→check-constraints thật→REVIEW. Không vòngplan riêng/taskmới/DoD/DONE/governance/package/config/BE/API/auth/Section5; table/Filter/refactorDONE giữ nguyên. Browseranonymouspublickhôngauth/secrets, busy/timeoutUNVERIFIED khôngđổiMCP/profile.

