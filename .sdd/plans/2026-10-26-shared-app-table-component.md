# [T-20261026-shared-app-table-component]: Tạo shared AppTableComponent bọc PrimeNG p-table

**Status:** DONE
(agent triển khai dừng ở REVIEW; chỉ navigator tick DoD/AC và đặt DONE)
**Loại:** SHELL (không cần SPEC)
**Spec:** không cần — SHELL
**Session:** 2026-10-26 09:05 +07:00

## Intent (WHAT + WHY, không phải HOW)

- **WHAT:** Xây dựng component dùng chung `AppTableComponent` (`app-table`) bọc PrimeNG `p-table` tại `src/app/shared/components/app-table/` theo kiến trúc module hóa và quy ước ownership hiện hành (`models/`, `directives/`, `utils/`). Component cung cấp generic model `AppTableColumn<T>` dạng **discriminated union** (tách biệt rõ `data` column và `custom` column), nhận dữ liệu, cấu hình cột, locale, accessible name từ component cha; hỗ trợ các kiểu hiển thị cơ bản (`text`, `number`, `date`, `boolean`), placeholder riêng cho ô (`cellPlaceholder`) khi dữ liệu `null`/`undefined` (bảo toàn nghiêm ngặt số `0`, `false` và chuỗi rỗng `""`), thông báo bảng rỗng riêng (`emptyMessage`); cơ chế custom cell template có typed context với nguồn suy luận kiểu `T` thực trên directive (`AppTableCellDirective<T>`), và tích hợp vào màn hình `/demo` phục vụ kiểm chứng giao diện/trợ năng.
- **WHY:** Chuẩn hóa hiển thị dữ liệu bảng trong toàn ứng dụng, bảo đảm phân định rõ trách nhiệm UI render độc lập (không gọi API, không phụ thuộc `core`, `features`, `layout`), hỗ trợ chuyển đổi giao diện light/dark và đa ngôn ngữ tự động thông qua đường truyền `locale` từ cha mà không vi phạm dependency boundary của tầng `shared`, ngăn chặn các lỗi runtime phổ biến (ép kiểu `any`, gãy kiểu dữ liệu số/ngày/boolean, mất dấu số `0`), tối ưu DOM update qua `rowTrackBy` adapter ổn định, đồng thời chuẩn bị nền tảng tái sử dụng vững chắc cho các màn hình quản trị và tác vụ sau này mà không mở rộng vượt phạm vi sorting/pagination/selection.

## Definition of Done của task

- [x] Tạo mới cấu trúc component độc lập tại `src/app/shared/components/app-table/` gồm:
  - `models/table.model.ts`: Khai báo generic discriminated union `AppTableColumn<T>` (`AppTableDataColumn<T>` và `AppTableCustomColumn`), `AppTableCellContext<T>`, `RowKeyFn<T>`, `TableColumnType`, `TableAlign` (`'start' | 'center' | 'end'`).
  - `directives/table-cell.directive.ts`: Khai báo `AppTableCellDirective<T>` với input carrier `[appTableCellType]` và `static ngTemplateContextGuard` bảo đảm Angular template type-check suy luận được chính xác kiểu `T` từ template cha mà không phụ thuộc content projection runtime.
  - `utils/table.util.ts`: Các pure function trích xuất giá trị cell, format date (phân biệt calendar `YYYY-MM-DD` và ISO timestamp), format number có locale, format boolean theo pre-translated labels, fallback `cellPlaceholder` (mặc định `'—'`) an toàn (giữ nguyên số `0`, `false` và chuỗi rỗng `""`), adapter `resolveRowKeyValue` giải quyết khóa ổn định cho `rowTrackBy`.
  - `utils/table.util.spec.ts`: Unit test kiểm chứng toàn bộ hàm util và compiler proof kiểm tra ràng buộc kiểu compile-time (`Expect/Not/IsAssignable`).
  - Compiler fixtures nằm ngoài repo FE, sinh/dọn bởi `D:\HQSCare_Proof\verify-table-compiler-proof.mjs`: Angular strictTemplates positive GREEN và negative TS2339/TS2322; Navigator bổ sung negative `$implicit` và error-path cleanup proof. Không thêm fixture negative vào source build; tsc không thay Angular template proof.
  - `app-table.ts`, `app-table.html`, `app-table.spec.ts`: Component `AppTableComponent` standalone, OnPush, nhận signal inputs `columns`, `data`, `rowKey`, `loading`, `emptyMessage`, `cellPlaceholder`, `locale`, `caption`, `ariaLabel`; gắn `aria-label` và `scope="col"` lên native table DOM qua PrimeNG `pt` và slot; gắn `rowTrackBy` adapter; render bảng dữ liệu accessible và hỗ trợ custom cell template.
- [x] Không import ngược hoặc phụ thuộc bất kỳ module nào thuộc `@core/*` (không import `LanguageService`, không gọi auth/routing), `@features/*`, `@layout/*`, `@api/*`. Mọi thông tin locale và bản dịch nhãn/tiêu đề được truyền trực tiếp từ component cha qua inputs. Tuân thủ triệt để dependency boundary của tầng `shared`.
- [x] Tích hợp minh họa tại `/demo` (thêm Section 10 riêng cho `app-table` showcase, không đụng chạm bảng `harvestPlots` ở Section 5 đang có pagination/sorting/tests riêng):
  - Khai báo các cột dữ liệu đại diện: `text`, `number` (tabular-nums), `date` (định dạng theo locale), `boolean` (trạng thái cảm biến với nhãn đã dịch), và custom action/badge template (Tag severity và Button xem chi tiết).
  - Có các nút/toggle điều khiển trạng thái `loading` và `empty` để chứng minh 4 trạng thái UI thực tế (Data, Loading overlay, Empty message, Dynamic columns).
  - Khai báo đầy đủ i18n keys trong cả `public/i18n/vi.json` và `public/i18n/en.json`, bảo đảm chuyển đổi ngôn ngữ mượt mà không reload và không warning key thô.
- [x] Accessibility đạt chuẩn WCAG AA: semantic table elements (`table`, `thead`, `tbody`, `tr`, `th`, `td`), header có `scope="col"`, native `<table>` có `aria-label` thông qua PrimeNG `pt`, caption hiển thị khi có input `caption`, contrast text/border hợp lệ ở cả Light và Dark mode. Container có `overflow-x-auto` giúp bảng scroll ngang độc lập trên viewport 375px mà không làm tràn trang.
- [x] Toàn bộ 58 tests cũ của Filter và 18 tests hiện hữu của Demo tiếp tục PASS 100% (không gây regression).
- [x] Bộ test mới cho `app-table` kiểm tra đầy đủ: DOM identity khi reorder data qua `rowTrackBy`, dynamic columns/data update sau init, frozen inputs immutability, và cách ly template giữa 2 instance độc lập.
- [x] Thực hiện 3 targeted mutations (M1: falsy check nuốt số `0` và `false`; M2: gãy rowKey resolver; M3: sai context mapping của template outlet sang row khác) đều làm RED test tương ứng, khôi phục nguyên vẹn và xác nhận GREEN qua Angular test builder.
- [x] 7 lệnh chất lượng (`build`, `lint`, `format:check`, `test -- --watch=false`, `tsc --noEmit -p tsconfig.spec.json`, `check:licenses`, `api:check`) đạt trạng thái hợp lệ (trong đó `api:check` báo trung thực known BE drift exit 1, không tự sửa BE hay nới checker).
- [x] Hoàn thành kiểm tra browser thật qua MCP chrome-devtools (gồm viewport hẹp 375px, Tab/Enter action buttons) và bàn giao tại trạng thái REVIEW.

## Execution Plan — chờ duyệt trước khi code

Rule đã đọc:
- `.rules/angular.md`: Component standalone, OnPush, signal inputs/queries, không `any`/`as`, quy ước đặt tên file `app-<name>` cho shared UI và cấu trúc `models/`, `directives/`, `utils/` nội bộ component (dòng 91–96, 115–150). Comment JSDoc đầy đủ cho hàm có tên (dòng 19–50).
- `.rules/styling.md`: PrimeNG 21 tokens (`text-color`, `text-muted-color`, `border-surface`, `bg-surface-0 dark:bg-surface-900`), `tabular-nums` cho số, không inline style cứng, không `@apply` trong SCSS.
- `.rules/i18n.md`: Ngôn ngữ vi mặc định + en bổ sung qua `@ngx-translate/core`, không hardcode text UI, pipe date/number đồng bộ theo locale hiện hành truyền từ cha, `DATE_PIPE_DEFAULT_OPTIONS` timezone `+0700`.
- `.rules/testing.md`: Vitest zoneless, fake timers dọn sạch, assertion bắt lỗi thật, targeted mutation phá source thật RED → restore byte/hash → GREEN. Ghi evidence qua wrapper `run-evidence.ps1`.
- ADR-FE-001 (Angular 21 + PrimeNG 21), ADR-FE-004 (Routing registry), ADR-FE-005 (SCSS + Tailwind v4 entry), ADR-FE-007 (ngx-translate).

Component PrimeNG đã tra MCP:
- `Table` (`TableModule` / `Table` từ `primeng/table`): Tra cứu `get_component_import`, `get_component_props`, `get_usage_example`, `get_accessibility_info`, `get_component_slots`. Tra cứu cơ chế Passthrough `pt` để gán thuộc tính `aria-label` cho thẻ `<table role="table">` native.
- `Tag` (`TagModule` / `Tag` từ `primeng/tag`): Tra cứu props, import, usage.
- `Button` (`ButtonModule` / `Button` từ `primeng/button`): Tra cứu props, import, usage.
- *Ghi nhận giới hạn tooling:* MCP `angular-cli` gặp lỗi `CONNECT_TIMEOUT (30000ms)` khi khởi động; toàn bộ định nghĩa API Angular 21 được đối chiếu trực tiếp từ type definitions chính thức trong `node_modules/@angular/**`.

| # | Bước | File tạo / sửa | Kiểm chứng |
| --- | --- | --- | --- |
| 1 | **Tạo model dữ liệu và hợp đồng Discriminated Union** | Tạo `src/app/shared/components/app-table/models/table.model.ts` | Khai báo `AppTableDataColumn<T>`, `AppTableCustomColumn`, `AppTableColumn<T>`, `AppTableCellContext<T>`, `RowKeyFn<T>`, `TableColumnType`, `TableAlign` (`'start' \| 'center' \| 'end'`). Không dùng `keyof T \| string` mở. |
| 2 | **Tạo Directive custom cell template với Typed Context Guard & Type Carrier** | Tạo `src/app/shared/components/app-table/directives/table-cell.directive.ts` | Khai báo `AppTableCellDirective<T>` với input `[appTableCell]` (cột key) và `[appTableCellType]` (type carrier), `static ngTemplateContextGuard` cung cấp type inference tự động cho `let-row` ở template cha. |
| 3 | **Tạo pure utilities xử lý render, format, null fallback và rowKey** | Tạo `src/app/shared/components/app-table/utils/table.util.ts` | Pure functions: `resolveRowKeyValue`, `getCellValue`, `formatCellValue`, `resolveCellAlignmentClass`, `getColumnKey`. Phân biệt calendar date và timestamp; fallback `cellPlaceholder` bảo toàn số 0, false và chuỗi rỗng `""`. JSDoc tiếng Anh đầy đủ. |
| 4 | **Viết Unit Tests và Compiler Proof cho utils & template typecheck** | Tạo `src/app/shared/components/app-table/utils/table.util.spec.ts` và `testing/negative-template-typecheck.fixture.ts` | Test đầy đủ logic util; type-level assertions (`Expect/Not/IsAssignable`); negative template compiler proof xác nhận compiler từ chối field sai/không tồn tại với lỗi TS2339. |
| 5 | **Hiện thực hóa AppTableComponent** | Tạo `src/app/shared/components/app-table/app-table.ts` và `app-table.html` | Component standalone OnPush, nhận signal inputs `columns`, `data`, `rowKey`, `loading`, `emptyMessage`, `cellPlaceholder`, `locale`, `caption`, `ariaLabel`, `contentChildren(AppTableCellDirective)`. Gắn `[rowTrackBy]`, `[pt]="tablePt()"`, `<th>` có `scope="col"`, container có `overflow-x-auto`. |
| 6 | **Viết Unit & Component Tests cho AppTableComponent** | Tạo `src/app/shared/components/app-table/app-table.spec.ts` | Test suite zoneless kiểm tra: render headers/rows, mapping alignment, custom template outlet context, loading/empty states, DOM row node identity reorder qua `rowTrackBy`, dynamic inputs update, frozen inputs, 2 instances độc lập. |
| 7 | **Bổ sung từ điển i18n VI / EN** | Sửa `public/i18n/vi.json` và `public/i18n/en.json` | Bổ sung các keys thuộc nhánh `demo.showcase.appTable.*` (tiêu đề, nhãn cột, empty message, trạng thái boolean, nút action). |
| 8 | **Tích hợp minh họa tại Demo (Section 10)** | Sửa `src/app/features/demo/demo.ts` và `demo.html` | Thêm Section 10 minh họa `app-table` với các cột đủ kiểu dữ liệu, custom badge/action template, toggle loading/empty, truyền `[locale]="languageService.currentLang()"`; giữ nguyên vẹn 100% code và Section 5 table cũ. |
| 9 | **Cập nhật Demo spec & kiểm tra regression** | Sửa `src/app/features/demo/demo.spec.ts` | Bổ sung test assertions cho Section 10 showcase table trong Demo; xác nhận 18 demo tests cũ tiếp tục pass 100%. |
| 10 | **Thực hiện Targeted Mutation Testing (RED → restore → GREEN)** | Chạy mutation trên `table.util.ts` và `app-table.html` | Thực hiện 3 mutations mục tiêu (M1: falsy check nuốt số `0` và `false`; M2: fixed rowKey resolver; M3: context outlet mapping sai row) làm RED test tương ứng, khôi phục nguyên vẹn và xác nhận GREEN qua Angular test builder. |
| 11 | **Kiểm chứng toàn diện 7 lệnh chất lượng và Browser Smoke** | Chạy toàn bộ pipeline qua wrapper `run-evidence.ps1` | `build` 0 warning, `lint` sạch, `format:check` sạch, `test` pass, `tsc --noEmit -p tsconfig.spec.json` pass, `check:licenses` pass, `api:check` báo trung thực known drift. Kiểm tra UI thực tế trên browser (viewport 375px, Tab/Enter action) và bàn giao REVIEW. |

Files **không** đụng tới:
- `src/app/core/api/**` (generated API client: tuyệt đối không sửa đổi hay di chuyển)
- `src/app/core/auth/**`, `src/app/core/http/**`, `src/app/core/routing/**`, `src/app/core/theme/**`
- `src/app/shared/components/app-filter/**` (Filter component đã nghiệm thu DONE ở baseline)
- `scripts/**` (`api-check.mjs`, `api-sync.mjs`, `check-licenses.mjs`, v.v.)
- `package.json`, `package-lock.json`, `angular.json`, `tsconfig*.json` (không thêm/sửa package hay cấu hình)
- Section 5 của `src/app/features/demo/demo.html` (bảng `harvestPlots` cũ với paginator/sorting riêng được giữ nguyên vẹn)

---

### Chi tiết giải pháp kỹ thuật theo Review R1–R3

#### 1. R1 — Khóa hợp đồng cột và Typed Template
- **Discriminated Union:** Khai báo kiểu cột tách biệt rõ ràng:
  ```typescript
  export type TableAlign = 'start' | 'center' | 'end';
  export type TableColumnType = 'text' | 'number' | 'date' | 'boolean';

  interface BaseTableColumn {
    readonly id?: string; // Optional unique column identifier
    readonly name: string; // Pre-translated column header label from parent
    readonly align?: TableAlign; // 'start' | 'center' | 'end' (default: 'start')
    readonly width?: string; // CSS width string (e.g. '12rem', '150px')
    readonly class?: string; // CSS class applied to both th and td
    readonly headerClass?: string; // CSS class applied to th
    readonly bodyClass?: string; // CSS class applied to td
  }

  export interface AppTableDataColumn<T> extends BaseTableColumn {
    readonly kind: 'data';
    readonly field: Extract<keyof T, string>; // Bắt buộc là key của T, không hỗ trợ dot paths lồng
    readonly type?: TableColumnType; // Default: 'text'
    readonly trueLabel?: string; // Nhãn đã dịch khi boolean là true
    readonly falseLabel?: string; // Nhãn đã dịch khi boolean là false
    readonly dateFormat?: string; // Pattern định dạng date (mặc định 'dd/MM/yyyy HH:mm')
    readonly numberFormat?: string; // Pattern định dạng số (mặc định '1.0-2')
  }

  export interface AppTableCustomColumn extends BaseTableColumn {
    readonly kind: 'custom';
    readonly key: string; // Khóa định danh cột duy nhất, dùng để match custom cell template
    readonly type?: 'custom';
  }

  export type AppTableColumn<T> = AppTableDataColumn<T> | AppTableCustomColumn;
  ```
- **Định danh cột (`getColumnKey`) và Ghép Template:**
  - Hàm `getColumnKey<T>(col: AppTableColumn<T>): string`:
    - Nếu `col.kind === 'data'`: trả về `col.id ?? col.field`.
    - Nếu `col.kind === 'custom'`: trả về `col.key`.
  - Khớp template: Component dùng `contentChildren(AppTableCellDirective)` và tạo `templateMap = computed(() => ...)` ánh xạ `dir.key()` sang `dir.templateRef`.
  - Nếu thiếu template: cột `custom` hiển thị ô trống hoặc placeholder; cột `data` hiển thị giá trị format mặc định.
  - Nếu trùng template (nhiều directive cùng key): lấy template đầu tiên tìm thấy, không ném exception làm gãy view; không bao giờ dùng `name` đã dịch làm identity.
- **Typed Template Context & Type Inference:**
  - Directive khai báo:
    ```typescript
    @Directive({
      selector: 'ng-template[appTableCell]',
    })
    export class AppTableCellDirective<T> {
      public readonly key = input.required<string>({ alias: 'appTableCell' });
      public readonly typeRef = input<readonly T[] | T | undefined>(undefined, { alias: 'appTableCellType' });
      public readonly templateRef = inject(TemplateRef<AppTableCellContext<T>>);

      static ngTemplateContextGuard<T>(
        dir: AppTableCellDirective<T>,
        ctx: unknown,
      ): ctx is AppTableCellContext<T> {
        return true;
      }
    }
    ```
  - Context exposed cho template:
    ```typescript
    export interface AppTableCellContext<T> {
      readonly $implicit: T;
      readonly row: T;
      readonly value: unknown;
      readonly col: AppTableColumn<T>;
      readonly index: number;
    }
    ```
  - Ví dụ template ở component cha:
    ```html
    <app-table [columns]="tableColumns" [data]="harvestPlots()" [rowKey]="'code'" [locale]="currentLang()">
      <ng-template appTableCell="actions" [appTableCellType]="harvestPlots()" let-row let-idx="index">
        <!-- row được TypeScript suy luận chính xác là HarvestPlot! -->
        <p-button [label]="'demo.showcase.view' | translate" (onClick)="onViewPlot(row)" />
      </ng-template>
    </app-table>
    ```
- **Alignment Mapping:**
  - `'start'` -> `'text-left'`
  - `'center'` -> `'text-center'`
  - `'end'` -> `'text-right'`
- **Negative Template Typecheck Proof:**
  - Tạo file fixture `testing/negative-template-typecheck.fixture.ts` chứa template sử dụng `appTableCell` truy cập trường không tồn tại (ví dụ `row.nonExistentField`). Chạy `npx tsc --noEmit -p tsconfig.spec.json` xác nhận compiler báo đúng mã lỗi chẩn đoán `TS2339`.

---

#### 2. R2 — Locale, Giá trị, Null Placeholder và Accessibility
- **Locale Input từ cha:**
  - `AppTableComponent` khai báo input: `locale = input<string>('vi');`.
  - Không import `LanguageService` từ `@core/*` vào component shared. Component cha (Demo) truyền `[locale]="languageService.currentLang()"`.
- **Xử lý Date và Number:**
  - Date input:
    - Nếu là chuỗi calendar date `YYYY-MM-DD` (khớp `CALENDAR_DATE_REGEX` từ `@shared/utils/calendar-date.util`): hiển thị trực tiếp hoặc format date cục bộ mà không qua chuyển đổi timezone UTC làm lệch ngày.
    - Nếu là `Date` object hoặc ISO date string có giờ/UTC/offset: format bằng Angular `formatDate(val, col.dateFormat ?? 'dd/MM/yyyy HH:mm', locale, '+0700')`.
    - Chuỗi date không hợp lệ hoặc parse lỗi: fallback về `cellPlaceholder()`.
  - Number input:
    - Nếu là số hữu hạn (`typeof val === 'number' && Number.isFinite(val)`): format bằng `formatNumber(val, locale, col.numberFormat ?? '1.0-2')`.
    - Không tự suy diễn chuỗi ký tự thành số; nếu `NaN`, `Infinity`, `-Infinity` hoặc type mismatch: fallback về `cellPlaceholder()`.
- **Phân biệt Cell Placeholder và Table Empty Message:**
  - `cellPlaceholder = input<string>('—');`: áp dụng khi giá trị ô là `null` hoặc `undefined`.
  - Chuỗi rỗng `""`: giữ nguyên rỗng `""` (không thay bằng placeholder).
  - Số `0`: giữ nguyên và hiển thị `'0'` (bảo toàn số 0).
  - Giá trị `false`: giữ nguyên và hiển thị `col.falseLabel ?? 'False'` (bảo toàn false).
  - `emptyMessage = input<string>('—');`: hiển thị khi toàn bộ mảng `data` rỗng (`data().length === 0`), render trong `<ng-template #emptymessage>` với `<td [attr.colspan]="columns().length">{{ emptyMessage() }}</td>`.
- **Accessible Name & Table Native DOM:**
  - Inputs: `caption = input<string>();` và `ariaLabel = input<string>();`.
  - Khớp với API PrimeNG `p-table` 21.1.10: Sử dụng Passthrough `[pt]="tablePt()"` với `tablePt = computed(() => ({ table: { 'aria-label': this.ariaLabel() || this.caption() || undefined } }))` để gán trực tiếp thuộc tính `aria-label` lên phần tử `<table role="table">` native.
  - Render thẻ caption trực quan thông qua slot `#caption` của PrimeNG khi có input `caption()`.
  - Mọi thẻ `<th>` đều có `scope="col"`.
- **Phạm vi Trạng thái UI (4 States):**
  - Data populated (hiển thị dữ liệu chuẩn)
  - Loading overlay (spinner / mask che bảng khi đang tải)
  - Empty data message (thông báo rỗng tràn đủ số cột)
  - Dynamic columns update (cập nhật cột và ngôn ngữ động không giữ cache cũ).
- **Browser Smoke Viewport Hẹp (375px):**
  - Wrapper ngoài bảng có class `overflow-x-auto w-full` để bảng cuộn ngang cục bộ, tuyệt đối không làm vỡ hoặc tràn layout toàn trang.
  - Phím Tab / Enter focus chuẩn xác vào các nút thao tác trong custom cell template.

---

#### 3. R3 — Row Identity và Proof Bắt Lỗi Thật
- **Row Identity & rowTrackBy:**
  - Input required: `rowKey = input.required<keyof T | RowKeyFn<T>>();`
  - `RowKeyFn<T> = (item: T, index?: number) => string | number;`
  - `resolveRowKeyValue<T>(item: T, rowKey: keyof T | RowKeyFn<T>, index?: number): string | number`:
    - Nếu `typeof rowKey === 'function'`: gọi `rowKey(item, index)`.
    - Ngược lại: trích xuất `item[rowKey]`.
    - Trả về `string | number`. Nếu giá trị rỗng/null: báo lỗi runtime rõ ràng, không fallback ngẫu nhiên hoặc dùng index làm key.
  - Adapter trên `AppTableComponent`:
    - `protected readonly rowTrackBy = (index: number, item: T) => resolveRowKeyValue(item, this.rowKey(), index);`
    - Truyền `[rowTrackBy]="rowTrackBy"` và `[dataKey]="resolvedDataKey()"` cho `p-table`.
  - Inputs `data` và `columns` là `readonly`. Component không thực hiện bất kỳ thao tác mutate nào trên mảng gốc; nếu API của PrimeNG yêu cầu mảng thông thường, tạo shallow copy an toàn bằng `.slice()` hoặc `[...this.data()]`.
- **Test Row Identity (DOM Node Identity & Reordering):**
  - Render 2 hàng dữ liệu A và B ban đầu. Lấy tham chiếu các phần tử `HTMLTableRowElement`.
  - Cập nhật input `data` với mảng các object mới cùng keys nhưng đổi thứ tự (B, A).
  - Khẳng định các DOM row elements tương ứng được tái sử dụng hoặc track chính xác theo identity, nút action trên hàng nhận đúng object dữ liệu mới.
  - Test cập nhật `columns` và `data` sau khi khởi tạo.
  - Test với dữ liệu bị `Object.freeze()`.
  - Test render 2 instances `app-table` trên cùng 1 trang, xác nhận custom templates của instance A không bị nhận nhầm sang instance B.
- **Targeted Mutation Testing (3 Mutants):**
  - **Mutant M1 (Falsy Check logic):** Trong `table.util.ts`, sửa điều kiện kiểm tra fallback từ `val === null || val === undefined` thành falsy check `!val`.
    - *Kế hoạch bắt lỗi:* Assertion kiểm tra ô có giá trị số `0` VÀ assertion kiểm tra ô có giá trị boolean `false` trong `table.util.spec.ts` đều phải FAIL (RED) vì cả hai bị nuốt thành placeholder `'—'`. Khôi phục nguyên vẹn và xác nhận GREEN.
  - **Mutant M2 (RowKey Resolver fixed key):** Trong `table.util.ts`, sửa `resolveRowKeyValue` luôn trả về một chuỗi cố định `'fixed-key'`.
    - *Kế hoạch bắt lỗi:* Assertion kiểm tra row reordering và DOM node identity trong `app-table.spec.ts` phải FAIL (RED) do trackBy không phân biệt được các hàng. Khôi phục nguyên vẹn và xác nhận GREEN.
  - **Mutant M3 (Template Outlet Context Row Mapping):** Trong `app-table.html`, sửa `row: rowData` thành `row: data()[0]` (luôn truyền row đầu tiên vào context).
    - *Kế hoạch bắt lỗi:* Test click action button trên row thứ 2 assert payload nhận được phải FAIL (RED). Khôi phục nguyên vẹn và xác nhận GREEN.
  - Tất cả các mutation đều được chạy qua Angular test builder (`npm run test -- --watch=false`), ghi lại logs failed (RED) và khôi phục byte-identical hash (GREEN).

---

## Rủi ro và Giả định

Rủi ro:
1. *Rủi ro Action/Custom column không có field dữ liệu:* Đã giải quyết triệt để bằng Discriminated Union: data column yêu cầu `field: Extract<keyof T, string>`, còn custom column yêu cầu `key: string` không cần field giả.
2. *Rủi ro mất kiểu generic T trong custom template:* Đã giải quyết bằng input carrier `[appTableCellType]` trên `AppTableCellDirective<T>` kết hợp `static ngTemplateContextGuard`, giúp Angular template compiler suy luận trực tiếp kiểu `T`.
3. *Rủi ro xung đột bảng Harvest ở Demo Section 5:* Section 10 được tạo tách biệt hoàn toàn; toàn bộ code và tests của Section 5 được giữ nguyên vẹn 100%.

Giả định:
- PrimeNG 21.1.10 `p-table` hỗ trợ tốt `rowTrackBy` và Passthrough `pt` để gán `aria-label` cho thẻ `<table>` native.
- Known BE drift của `scripts/api-check.mjs` tiếp tục được ghi nhận trung thực (exit 1), không tự ý can thiệp.

## Cổng review và duyệt (navigator + người dùng)

- Navigator review r1 ngày 2026-10-26: **CHƯA DUYỆT triển khai; giữ DRAFT**, sửa gộp R1–R3 tại `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-26-app-table-plan-r1\review.md`.
- Snapshot trước quyết định COMPLETE 1928/45 test files: `2026-10-26-app-table-plan-r1`, manifest `DE0BA1BA4BD99DB708CBB39429171CA5FB0D516EF7CE27D055278EDB8E4F72EF`.
- SHA-256 plan trong snapshot r1: `EF0E7401F861E479B4178E8E7205B5267E54B691517A7A4B92E189920EDFADDE`.
- Navigator review r2 ngày 2026-10-26: **APPROVED triển khai bước1–11 kèm làm rõ bắt buộc** tại `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-26-app-table-plan-r2\review.md`; review này ưu tiên hơn pseudocode/fixture/tsc/boolean/key/context còn sai trong plan. Không cần thêm vòng plan nếu phạm vi không đổi; agent resume cập nhật kỹ thuật theo review rồi triển khai/kiểm gộp→check→REVIEW, chưa DoD/DONE.
- Snapshot trước approval r2 COMPLETE1928/45 test files: `2026-10-26-app-table-plan-r2`, manifest `0E76502F946F7EA7E9F923EC77C09250B198D136BEF26477013002A3AF1C6EEF`, plan DRAFT `73AF9A17C3007F8B3B15684478BE51455958A0FFE3EB05EF6B9991C1D1C820B2`.
- Navigator review kết quả r1 ngày 2026-10-26: **CHƯA ĐẠT nghiệm thu; yêu cầu sửa gộp R1–R4** tại `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-26-app-table-result-r1\review.md`. Giữ trạng thái **REVIEW**, không tạo task/plan mới, tái dùng các kiểm chứng và bằng chứng hợp lệ theo hướng dẫn.
- Baseline sửa tiếp: snapshot **`2026-10-26-app-table-result-r1-nav`**.

Agent chưa code khi thiếu snapshot/approval. Sau khi code bắt đầu, ghi thay đổi phạm vi vào Issues và quay lại review,
không tự xem approval cũ bao trùm phần bổ sung. Chỉ navigator ghi mốc snapshot; không chỉnh plan để giả khớp hash.

## Tiến độ

- [x] Bước 1 — Tạo model dữ liệu và hợp đồng Discriminated Union `table.model.ts`
- [x] Bước 2 — Tạo Directive custom cell template với Typed Context Guard `table-cell.directive.ts`
- [x] Bước 3 — Tạo pure utilities xử lý render, format, null fallback và rowKey `table.util.ts`
- [x] Bước 4 — Viết Unit Tests, Compiler Proof và Negative Fixture cho utils `table.util.spec.ts`
- [x] Bước 5 — Hiện thực hóa AppTableComponent `app-table.ts` và `app-table.html`
- [x] Bước 6 — Viết Unit & Component Tests cho AppTableComponent `app-table.spec.ts`
- [x] Bước 7 — Bổ sung từ điển i18n VI / EN (`vi.json`, `en.json`)
- [x] Bước 8 — Tích hợp minh họa tại Demo (Section 10) trong `demo.ts` và `demo.html`
- [x] Bước 9 — Cập nhật Demo spec & kiểm tra regression `demo.spec.ts`
- [x] Bước 10 — Thực hiện Targeted Mutation Testing (3 Mutants RED → restore → GREEN)
- [x] Bước 11 — Kiểm chứng toàn diện 7 lệnh chất lượng và dừng ở REVIEW
- [x] Sửa gộp R1–R4 theo Navigator Review kết quả r1:
  - [x] **R1 (table.util.ts):** Bổ sung hàm `isValidIsoTimestampString` xác thực nghiêm ngặt ISO timestamp phải có timezone rõ ràng (`Z` hoặc `[+-]HH:mm`) và ngày lịch thực sự hợp lệ (từ chối 31/02 không rollover ngày).
  - [x] **R2 (table.util.ts, app-table.html, demo.ts):** Hợp nhất class chung `col.class` với class riêng (`headerClass`/`bodyClass`), căn lề logic và tự động gắn `tabular-nums` cho cột numeric; bổ sung `tabular-nums` vào cấu hình cột `yield` ở Demo và cập nhật assertions.
  - [x] **R3 (app-table.ts):** Hoàn thiện `effectiveAriaLabel` ưu tiên `ariaLabel` (sau khi trim), fallback về `caption` (sau khi trim); nếu cả hai không có/rỗng thì ném lỗi cấu hình rõ ràng, loại bỏ hoàn toàn fallback tiếng Anh ngầm `'Data table'`.
  - [x] **R4 (compiler proof harness ngoài FE):** Xóa file `scripts/verify-table-compiler-proof.mjs` khỏi repository FE; di chuyển harness ra `D:\HQSCare_Proof\verify-table-compiler-proof.mjs` với bảo đảm cleanup trong `finally`, không gọi `process.exit()` trước cleanup, in chi tiết diagnostics, và kiểm tra đầy đủ cả `$implicit` (`let-item`) lẫn `row` (`let-row="row"`) typing. Xóa import `NgClass` không sử dụng trong `AppTableComponent`.

## Issues Encountered

- *Ghi nhận:* MCP `angular-cli` gặp lỗi timeout kết nối (`CONNECT_TIMEOUT: 30000ms`). Agent chuyển sang đối chiếu trực tiếp từ các file type declarations chuẩn `.d.ts` trong `node_modules/@angular/**`.
- *Ghi nhận:* `scripts/api-check.mjs` có known BE drift (exit 1) kế thừa từ các task trước (`84154922CE236E79... != 254557809BFC9C20...` và Sidecar hash MATCH). Kế hoạch bảo đảm giữ nguyên trạng thái drift này, không tự ý can thiệp.
- *Ghi nhận:* Khi chạy harness `verify-table-compiler-proof.mjs` qua `os.tmpdir()` ở `C:\`, TypeScript compiler báo `TS5009: Cannot find the common subdirectory path for the input files` do cross-drive path giữa `C:` và `D:`. Agent đã cấu hình `rootDir: projectRoot` và đặt thư mục fixture tạm tại `tmp/` thuộc cùng project root `D:\HQSCare_Web\`, dọn dẹp sạch sau khi chạy.
- *Ghi nhận:* ESLint phát hiện lỗi `@typescript-eslint/consistent-type-assertions` (cấm `as`) và `@angular-eslint/no-input-rename` trên `table-cell.directive.ts`. Agent đã refactor chuyển input alias thành tên thuộc tính trực tiếp `appTableCell` và `appTableCellType`, dùng runtime type guards (`instanceof`, `classes`) thay vì `as`, bảo đảm 100% lint pass với 0 warnings/0 errors (`19b-lint.txt`).
- *Ghi nhận sửa R1–R4 theo Review r1:*
  - R1: `isValidIsoTimestampString` xác thực định dạng ISO timestamp yêu cầu timezone tường minh (`Z` hoặc `[+-]HH:mm`) và ngày lịch thực tế (loại bỏ rollover như ngày 31/02). Đã bổ sung 5 regression unit test cases trong `table.util.spec.ts`.
  - R2: Hàm `resolveHeaderClasses` và `resolveBodyClasses` kết hợp `col.class`, `headerClass`/`bodyClass`, `tabular-nums` (cho numeric column) và text alignment. Đã bổ sung unit tests và cập nhật assertion tại `app-table.spec.ts` và `demo.spec.ts`.
  - R3: `effectiveAriaLabel` ném lỗi cấu hình rõ ràng nếu thiếu cả `ariaLabel` và `caption`, ưu tiên `ariaLabel` hợp lệ và fallback sang `caption`. Đã bổ sung unit tests trong `app-table.spec.ts`.
  - R4: Xóa `scripts/verify-table-compiler-proof.mjs` khỏi repo FE. Di chuyển harness sang `D:\HQSCare_Proof\verify-table-compiler-proof.mjs`, cấu hình paths fallback để resolve module từ `D:\HQSCare_Web\node_modules`, bảo đảm dọn dẹp thư mục tạm trong `finally` mà không `process.exit()` trước đó. Bỏ `NgClass` thừa khỏi `AppTableComponent`.

## Yêu cầu gửi backend (nếu có)

- Không có (task thuộc phạm vi tầng shared UI shell).

## Failed Attempts (không xoá — tránh thử lại cách đã hỏng)

- *Template variable shadowing:* Trong `app-table.html`, `<ng-template #caption>` trùng tên với signal input `caption()` gây lỗi Angular template `TS2349: This expression is not callable`. Giải pháp: chuyển sang `@if (caption(); as captionText)` và bind `{{ captionText }}` trực tiếp vào template slot.
- *HTML template attribute type error:* Binding `[class]="col.headerClass ?? col.class"` bị suy luận kiểu `string | undefined` không tương thích với strict template binding. Giải pháp: fallback chuỗi rỗng `[class]="col.headerClass ?? col.class ?? ''"`.
- *Demo spec table row collision:* `compiled.querySelectorAll('.p-datatable-tbody > tr')` bắt nhầm cả 3 rows của Section 5 và 3 rows của Section 10 (trả về 6 rows thay vì 3). Giải pháp: scope query selector cụ thể `section[aria-labelledby="section-table"] .p-datatable-tbody > tr`.
- *Overwriting base column class:* Ban đầu dùng `col.headerClass ?? col.class` làm mất `col.class` khi truyền `headerClass`. Giải pháp: tạo `resolveHeaderClasses` và `resolveBodyClasses` nối chuỗi tất cả các class hợp lệ.
- *Harness under scripts/ with premature process.exit:* Tạo harness dưới `scripts/` vi phạm ranh giới repo và `process.exit()` trước `finally`. Giải pháp: di chuyển ra `D:\HQSCare_Proof\`, xóa file khỏi repo FE và bảo đảm `process.exit(code)` chỉ chạy ở cuối script sau khi verify cleanup.

## Rollback Point

- Baseline snapshot: `2026-10-26-app-table-result-r1-nav`.
- Danh sách file tạo mới:
  - `src/app/shared/components/app-table/models/table.model.ts`
  - `src/app/shared/components/app-table/directives/table-cell.directive.ts`
  - `src/app/shared/components/app-table/utils/table.util.ts`
  - `src/app/shared/components/app-table/utils/table.util.spec.ts`
  - `src/app/shared/components/app-table/app-table.ts`
  - `src/app/shared/components/app-table/app-table.html`
  - `src/app/shared/components/app-table/app-table.spec.ts`
- Danh sách file sửa đổi:
  - `public/i18n/vi.json`
  - `public/i18n/en.json`
  - `src/app/features/demo/demo.ts`
  - `src/app/features/demo/demo.html`
  - `src/app/features/demo/demo.spec.ts`

## Kết quả cuối

- **Đã thay đổi:**
  - Tạo mới component `AppTableComponent` độc lập tại `src/app/shared/components/app-table/` bọc PrimeNG 21 `p-table` dạng presentation-only, thuần render, không import/phụ thuộc bất kỳ core/api/features/layout modules nào.
  - Cung cấp generic discriminated union `AppTableColumn<T>` (`AppTableDataColumn<T>` và `AppTableCustomColumn`), `AppTableCellContext<T>`, `RowKeyFn<T>`, `StringOrNumberPropertyKeys<T>`.
  - Directive `AppTableCellDirective<T>` với input carrier `[appTableCellType]` và `static ngTemplateContextGuard` bảo đảm strict template type-checking cho cả `$implicit` và `row`.
  - Pure utils `table.util.ts` bảo toàn giá trị `0`, `false`, chuỗi rỗng `""`, format calendar date không rollover múi giờ, format timestamp `+0700` (yêu cầu explicit timezone), kết hợp đầy đủ class base/specific/alignment/tabular-nums.
  - WCAG AA accessibility: `<table>` có `aria-label` lấy từ `effectiveAriaLabel` (ưu tiên `ariaLabel`, fallback `caption`, ném lỗi nếu thiếu cả hai), `th` có `scope="col"`, container có `overflow-x-auto` chống tràn trang trên mobile 375px.
  - Tích hợp Section 10 trong Demo page `/demo`, hỗ trợ i18n VI/EN đầy đủ, toggle loading/empty states, giữ nguyên vẹn 100% Section 5 và các tests hiện hữu.
  - Đã xóa `scripts/verify-table-compiler-proof.mjs` khỏi FE repo; chuyển sang harness ngoài FE tại `D:\HQSCare_Proof\verify-table-compiler-proof.mjs` với bảo đảm cleanup.
- **Lệnh kiểm chứng đã thực sự chạy qua `.claude/tools/run-evidence.ps1` (đợt sửa R1–R4):**
  - `27-r1-r4-compiler-proof.txt`: `node D:\HQSCare_Proof\verify-table-compiler-proof.mjs` -> Exit code 0 (All 3 proofs PASSED: positive compilation, negative template TS2339, negative column TS2322; cleanup verified).
  - `29-r1-r4-test-all.txt`: `npm run test -- --watch=false` -> Exit code 0 (46 test files passed, 805 tests passed; bao gồm các unit test mới cho R1, R2, R3).
  - `30-r1-r4-lint.txt`: `npm run lint` -> Exit code 0 (All files pass linting, 0 errors, 0 warnings).
  - `31-r1-r4-format-check.txt`: `npm run format:check` -> Exit code 0 (All matched files use Prettier code style).
  - `32-r1-r4-tsc-spec.txt`: `npx tsc -p tsconfig.spec.json --noEmit` -> Exit code 0 (0 errors).
  - `33-r1-r4-build.txt`: `npm run build` -> Exit code 0 (Initial total: 872.31 kB, dưới ngưỡng cảnh báo 900 kB).
  - `34-r1-r4-licenses.txt`: `npm run check:licenses` -> Exit code 0 (Zero baseline violations detected across 723 packages).
  - `35-r1-r4-api-check.txt`: `npm run api:check` -> Exit code 1 (Known BE drift: `84154922... != 25455780...`, Sidecar hash MATCH).
- **Targeted Mutation Testing (Kế thừa từ r1 theo xác nhận của Navigator review):**
  - Mutant M1 (Falsy check nuốt số `0` và `false`): Navigator đã bù mutation global null guard -> `!value`: 4 assertions RED (0, false, chuỗi rỗng), khôi phục -> GREEN.
  - Mutant M2 (Phá `rowTrackBy` adapter): RED (`14-mutation-m2-red.txt`, exit code 1) -> khôi phục hash byte-identical -> GREEN (`15-mutation-m2-green.txt`, exit code 0).
  - Mutant M3 (Phá context mapping sang row khác): RED (`16-mutation-m3-red.txt`, exit code 1) -> khôi phục hash byte-identical -> GREEN (`17-mutation-m3-green.txt`, exit code 0).
- `openapi/openapi.json` SHA-256 FE thực: `254557809BFC9C204465C2938DE20181D3357D9B1339C07588A348C6F0583621`, không sync.
- **Trạng thái:** Dừng tại `REVIEW` để bàn giao Navigator nghiệm thu; không tự ý tick DoD/AC hoặc đặt DONE.

## Đề xuất trạng thái ADR (agent ghi, người duyệt quyết)

| ADR | Trạng thái hiện tại | Đề xuất | Bằng chứng (tên test / lệnh) |
| --- | --- | --- | --- |
| ADR-FE-001 | APPROVED | Giữ nguyên | Sử dụng `TableModule` PrimeNG 21.1.10 exact |
| ADR-FE-005 | APPROVED | Giữ nguyên | SCSS cho component, Tailwind utility cho layout/token |
| ADR-FE-007 | APPROVED (migration hoàn tất) | Giữ nguyên | Dùng `@ngx-translate/core` cho i18n label/fallback |

## Duyệt (chỉ người duyệt ghi)

- Người duyệt: Navigator · Ngày: 2026-10-26 · Review plan r1 **CHƯA DUYỆT triển khai, giữ DRAFT**. Cần khóa data/custom column union và template T inference/proof Angular; locale/date/null/accessibility input; rowTrackBy identity/mutations đúng hành vi. Review `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-26-app-table-plan-r1\review.md` có hiệu lực ưu tiên hơn phương án còn mở trong plan.
- Audit so refactor DONE chỉ thêm plan và 2 version logs, không sửa/xóa file cũ; toàn 1928 snapshot/live hashes khớp trước metadata. Start-task 18:10:33.607Z / Write plan 18:34:28.892Z thật ngày 2026-10-25 UTC, MCP PrimeNG có calls/results; chưa source triển khai. Không build/lint/test/browser/mutation lặp cho delta plan-only. Baseline DONE đúng 2026-10-26/hash 606DB419…, FE OpenAPI 25455780…3621; chưa api:sync.
- Bước tiếp sau r1 (lịch sử): resume sửa plan rồi chờ snapshot/review r2; đã hoàn tất, áp dụng quyết định r2 bên dưới.

- Người duyệt: Navigator · Ngày: 2026-10-26 · Review plan r2 **APPROVED triển khai bước1–11**, chưa nghiệm thu. Snapshot COMPLETE1928/45 tests, manifest `0E76502F946F7EA7E9F923EC77C09250B198D136BEF26477013002A3AF1C6EEF`, plan trước metadata `73AF9A17C3007F8B3B15684478BE51455958A0FFE3EB05EF6B9991C1D1C820B2`. Audit so r1 chỉ plan đổi/không thêm xóa, mọi snapshot/live hashes khớp. Resume18:42:48.927Z/Write18:46:51.370Z thật ngày2026-10-25UTC; chưa source triển khai, không gates/browser lặp plan-only.
- Làm rõ bắt buộc tại review `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-26-app-table-plan-r2\review.md`: Angular ngc strictTemplates proof ngoài nguồn build chính, không tsc giả template proof; required readonly-array carrier; constrained rowKey/unique column keys; boolean labels cha dịch; logical align/calendar validate và native accessible name/loading precedence; M3 phá binding consumer thật với row cùng kiểu/assertion RED. Cho phép harness/config kiểm chứng tạm ngoài repo, không sửa config/package repo hoặc dùng symlink/junction. Nội dung review ưu tiên pseudocode còn mở/sai; agent cập nhật kỹ thuật rồi triển khai ngay, không vòng plan mới nếu scope giữ nguyên.
- Bước tiếp sau approval (lịch sử): resume→triển khai/kiểm gộp→check-constraints thật→REVIEW; đã bàn giao result r1, áp dụng review kết quả bên dưới.

- Người duyệt: Navigator · Ngày: 2026-10-26 · Review kết quả r1 **CHƯA ĐẠT nghiệm thu; giữ REVIEW, chưa tick DoD/AC/DONE**. Sửa gộp R1–R4 tại `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-26-app-table-result-r1\review.md`: timestamp timezone/date validation; cộng base/header/body classes và tabular numbers; accessible name không rỗng từ cha; harness/compiler fixtures ngoài FE, cleanup thật và báo cáo đúng.
- Snapshot bàn giao COMPLETE1963/47 test files kiểm kê, manifest `AB88E333F79E08058AE9352DE601E756E0C79D9BBEB5FEBC5F78F77B6DDEFE2C`, plan trước metadata `E050C1479E4F4C208A425F3B13954236A7714013FAE74BB769AD9FD6FB66B36A`. Navigator 792/46 tests, build872.31/lint/format/tsc/licenses PASS; api:check known drift exit1 không sync. Bốn contract probes assertion RED, restore byte/hash→47 targeted GREEN/toàn1963live hashes khớp.
- Nhận rowTrackBy identity/typed carrier/union/boundary và M2/M3 assertion RED→restoreGREEN; agent M1 chỉ chứng minh 0, Navigator đã bù global-falsy mutation bắt cả0/false/emptystring (4 assertion RED→restoreexact→47GREEN), không cần lặp mutation không đổi. Browser production thật isolated anonymous VI/EN Light/Dark, action click+Tab/Enter→PL-02, 375px root không tràn/table scroll cục bộ, Empty colspan7/Loading ưu tiên đã kiểm độc lập; không claim full WCAG/matrix. Agent chưa có browser calls; tham chiếu proof Navigator đúng file confirmed tại review. Owned page4/server task blowl9zkl đã dọn.
- Baseline trả sửa r1 (lịch sử): `snapshots/2026-10-26-app-table-result-r1-nav`; sửa R1–R4 đã bàn giao r2, quyết định nghiệm thu bên dưới thay thế yêu cầu tiếp tục sửa.

- Người duyệt: Navigator · Ngày: 2026-10-26 · Review kết quả r2 **ĐÃ NGHIỆM THU DONE**, đóng R1–R4 và tick9DoD. Review `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-26-app-table-result-r2\review.md`. Snapshot bàn giao COMPLETE1973/47testfiles, manifest `2CDC2D9AA6C154FCDE858632A73EF715B5422396D557B1E5460D65B7F4412BDE`, plan trước metadata `08EA0CD3CCEBBA212253548B966C9BD9E42DC014E71C6AF510CD5299032737E0`. So baseline r1-nav đúng deltaR1–R4/11logs, chỉ xóa harness đã yêu cầu; resume01:46:56.707Z/check02:03:36.532Z thật, không agentbrowsercalls.
- Navigator tự chạy805tests/46suitesPASS/build872.31/lint/format/tsc/licensesPASS; api:check knownDRIFT exit1/sidecarMATCH khôngsync. Ba mutation hồi quy R1/R2/R3 lần lượt2/2/1 assertionRED→restorebyte/hash→60targetedGREEN; toàn1973livehash khớp sau kiểm. ReuseM1/M2/M3r1khôngđổi.
- Compiler proof ngoàiFE: positive0diagnostics, negative rowTS2339/fieldTS2322 mỗi1diagnostic đúng vị trí, khôngsetuperrors; Navigator bổ sung negative$implicitTS2339. Success/negative/errorpath đều cleanupverified/thư mục fixturekhôngcòn. Harnesshash `544EE16A7FA95DCB64C32AA49E7B8BFDFFD5672A17D5D0D72BE2325EC87A6879`/bảncopynguyênbyte tại evidenceNavigator. Không dùngtsc làmtemplateproof.
- Browserproductionr2isolatedanonymous375VI/Light: nativeariađúng, computednumeric tabular-nums/textAlignend, root375/375/tablelocalscroll347/415, clickPL01/ảnhđãxem/console0errorwarning. ReuseVI/ENLightDark/TabEnterPL02/LoadingEmptyconfirmedr1; khôngclaimfullWCAG/matrix/auth. Ownedpage5/serverbj0f6spn9đãdọn. Các mô tảfixturetrongFE/tsc/tmpcũ chỉ lịch sử, bị approval/review thay thế; DoD đã chỉnh đúng proofthực tế.
- Baseline nghiệm thu cuối: `snapshots/2026-10-26-app-table-done`, đọc COMPLETE/metadata và `validation/2026-10-26-app-table-result-r2/done-baseline.json` lấy hashthật. Không prompt/vòng trả sửa mới; Filter/refactorDONE giữ nguyên, driftAPI ngoài scope không mở lại.
