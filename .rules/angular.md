# .rules/angular.md — Component, service, state, form, cấu trúc

> Áp dụng khi viết/sửa component, service, template, form, hoặc thêm file/thư mục.
> Tra MCP Angular, đối chiếu version 21; không lấy API chỉ có ở Angular 22.
> Quy ước dưới là đầu vào để duyệt plan scaffold, không phải xác nhận cấu hình đã tồn tại.

## Component

- `changeDetection: ChangeDetectionStrategy.OnPush` cho code viết tay; Bước 1 cấu hình mặc định trong schematics.
- Standalone mặc định; không ghi `standalone: true`. Không tự viết `NgModule`, không gom `CommonModule`.
  Được import `TableModule`, `ButtonModule`… của thư viện theo tài liệu PrimeNG 21.
- Template riêng khi quá khoảng 10 dòng. Style component viết SCSS, chỉ tạo khi cần; không để file `.scss` rỗng
  (`.rules/styling.md`).
- Thành viên chỉ dùng trong template: `protected`. Input/output: `readonly`; dùng signal input/output/query.
- UI state thay đổi dùng signal, giá trị suy ra dùng computed. Template không chứa logic nghiệp vụ.
- `@for` có `track` theo khoá ổn định, chỉ `track $index` cho danh sách tĩnh không có id.
- Đề xuất Bước 5 bật `withComponentInputBinding()` để nhận tham số route qua input cùng tên; chưa bật thì không
  tuyên bố đã có. Không ép mọi nhu cầu router (query, event, navigation) vào input component.

## Comment cho hàm (người dùng chốt 2026-10-19)

- Hàm/method viết tay có tên phải có JSDoc `/** ... */` ngay trên khai báo, kể cả `private`, `protected`,
  helper, guard/interceptor và arrow function gán tên. Comment dùng tiếng Anh, mô tả đúng mục đích/hành vi,
  không chỉ diễn đạt lại tên hàm một cách máy móc.
- Ghi `@param <name> - <description>` cho từng tham số có trong chữ ký, theo đúng tên và thứ tự;
  không có tham số thì bỏ `@param`.
- Ghi `@returns {Type} <description>` nếu có giá trị trả về; kiểu phải khớp chữ ký thực tế, phân biệt
  `Promise<T>`, `Observable<T>` và `T`. Hàm `void` không cần `@returns`;
  `Promise<void>` vẫn mô tả thời điểm hoàn tất. Không sao chép kiểu trong ví dụ vào hàm khác.
- **Ngoại lệ constructor:** không bắt buộc cả block JSDoc, kể cả constructor có tham số DI; không thêm
  `@param` chỉ để lặp lại dependency. Nếu có logic đặc biệt, comment giải thích lý do, tác dụng phụ hoặc
  điều kiện cần giữ khi cần; không bắt buộc dùng JSDoc cho phần giải thích này.
- **Ngoại lệ lifecycle:** không bắt buộc JSDoc cho lifecycle hook Angular: `ngOnChanges`, `ngOnInit`, `ngDoCheck`,
  `ngAfterContentInit`, `ngAfterContentChecked`, `ngAfterViewInit`, `ngAfterViewChecked`, `ngOnDestroy`.
  Vẫn được comment giải thích logic đặc biệt khi cần. Không miễn một helper chỉ vì được gọi từ lifecycle hook.
- Callback inline/anonymous không cần block JSDoc riêng; helper có tên trong test vẫn theo quy tắc trên.
  Không sửa output sinh trong `src/app/core/api/` để thêm comment.
- Khi thêm/sửa hàm phải thêm/cập nhật JSDoc tương ứng; comment không được sai lệch khi đổi chữ ký/hành vi.
  Bổ sung hàng loạt cho code hiện có là task riêng có plan được duyệt, không tự mở rộng task đang làm.

Mẫu định dạng (chỉ dùng kiểu trả về này nếu đúng chữ ký hàm thực):

```ts
/**
 * Register an account.
 * @param params - Registration command.
 * @returns {Promise<UserResponseApiSuccessResponse>} The registration response.
 */
```

Đây là quy tắc review code; chưa có nghĩa ESLint đã tự kiểm JSDoc. Thêm detector/package/config cần plan và approval riêng.

## State và dữ liệu

| Nhu cầu | Dùng |
| --- | --- |
| State cục bộ | `signal()` |
| Giá trị suy ra | `computed()` |
| State sửa được và reset theo nguồn | `linkedSignal()` |
| Đọc API theo tham số | plan chọn cách nối client sinh với signal; `resource()` là đề xuất experimental, không mặc nhiên bắt buộc |
| Side-effect storage/DOM/PrimeNG | `effect()`; không dùng để sao chép signal |
| Sau render | `afterNextRender()` / `afterRenderEffect()` |

### Nếu plan được duyệt dùng `resource()`

`resource`, `rxResource`, `httpResource` của Angular 21.2 còn experimental. LTS là chính sách vá lỗi,
không phải cam kết biến API experimental thành ổn định. Scaffold chưa có request nghiệp vụ không cần dùng chúng.

- `value()` ném `ResourceValueError` khi lỗi; kiểm `hasValue()` trước khi đọc.
- Có trạng thái loading/error/empty/data riêng; không biến lỗi thành empty success.
- `params` trả `undefined` thì không chạy loader. Dùng khi thiếu id/điều kiện.
- Promise từ `Api.invoke` không tự nối `abortSignal`: params đổi bỏ kết quả cũ nhưng **không huỷ HTTP đang chạy**.
- Không dùng resource cho POST/PUT/DELETE; thao tác ghi dùng `await` trong handler, `saving` đặt/khôi phục bằng `finally`.
- Lựa chọn RxJS phải nối state bằng cách tương thích zoneless, xử lý teardown; không `subscribe` rồi gán property thường.

## Service và form

- `inject()` ở field initializer hoặc injection context hợp lệ, không gọi tuỳ tiện trong handler/method.
- Singleton `providedIn: 'root'`; service cần instance riêng theo route khai provider ở route và giải thích trong plan.
- State chia sẻ: signal private, expose `asReadonly()`/computed; không expose writable signal tuỳ tiện.
- Component không inject `Api`/`HttpClient`; service của feature gọi hàm sinh, ví dụ xem `.rules/api-client.md`.
- Reactive Forms có kiểu, ưu tiên `NonNullableFormBuilder` khi dữ liệu thật không nullable; không loại bỏ null hợp lệ của API.
- Không Signal Forms (`@angular/forms/signals`) experimental.
- Giá trị gửi đi khớp request model sinh sẵn; không khai DTO trùng. Helper map `validationErrors` làm ở task HTTP sau
  này: `field` là đường dẫn camelCase có chỉ số mảng (`items[0].name`), `""` là lỗi của cả form (BE ADR-016 §4).
- Client validation cho phản hồi nhanh, backend là nơi quyết định.

## Đặt tên file (người dùng chốt 2026-09-30)

Mặc định theo style guide Angular 2025 / CLI 21: không đuôi `.component` / `.directive`, class không hậu tố
`Component` / `Directive`. Service giữ `.service.ts` và hậu tố `Service`.
**Ngoại lệ người dùng chốt 2026-10-25:** shared component viết mới hoặc refactor được duyệt dùng folder `app-<name>`,
file `app-<name>.ts/html/spec.ts`, class `App<Name>Component`, selector `app-<name>`; ví dụ
`shared/components/app-filter/app-filter.ts` / `AppFilterComponent`. Giữ file không đuôi `.component`.
Ngoại lệ này thay quy tắc không hậu tố class cho shared components; không áp dụng tiền tố/hậu tố UI cho core services,
utils, models hoặc tự đổi các page/layout đã DONE.

| Loại | File | Class/hàm |
| --- | --- | --- |
| Component/page | `user-list.ts`, `.html`, `.spec.ts` (`.scss` khi cần) | `UserList` |
| Directive | `highlight.ts` | `Highlight` |
| Service | `user-admin.service.ts` | `UserAdminService` |
| Pipe | `date-format-pipe.ts` | `DateFormatPipe` |
| Guard | `auth-guard.ts` | `authGuard` |
| Interceptor | `auth-interceptor.ts` | `authInterceptor` |
| Route feature | `admin-users.routes.ts` | `ADMIN_USERS_ROUTES` |
| Selector | `app-` + kebab-case | |

- Sinh file bằng `ng generate`; schematics trong `angular.json` quyết định tên. Service cần
  `"@schematics/angular:service": {"type": "service"}` (thêm ở Bước 2); trước đó `ng generate service` phải kèm
  `--type service`. Không tạo tay hay đổi tên theo thói quen `*.component.ts`.
- Không dùng `--file-name-style-guide 2016`; không bật `@angular-eslint/component-class-suffix` /
  `directive-class-suffix` (angular-eslint 21.4.0 chỉ có hai luật này trong config `all`, `recommended` không bật).
- Guard và interceptor trong bảng chỉ là quy ước tên, không phải phạm vi scaffold. Chiều phụ thuộc ở `CLAUDE.md`.

## Cấu trúc theo phạm vi sở hữu và refactor (người dùng chốt 2026-10-25)

- Shared UI đặt tại `src/app/shared/components/app-<name>/`. `models/`, `constants/`, `utils/` riêng của component
  nằm ngay trong folder component, không đưa lên cấp `shared` chỉ vì cùng loại file.
- Áp dụng cùng nguyên tắc cho code viết tay trong `core`: mỗi module giữ phần riêng tại `core/<module>/models/`,
  `core/<module>/constants/`, `core/<module>/utils/`; ví dụ auth, http, routing, i18n, theme.
  Service/guard/interceptor vẫn nằm trong module sở hữu.
- Khi có nhu cầu dùng chung thực tế giữa nhiều module/tính năng, được nâng lên `core/models/`, `core/constants/`,
  `core/utils/` hoặc `shared/models/`, `shared/constants/`, `shared/utils/` theo trách nhiệm và chiều phụ thuộc:
  - `core/*`: hợp đồng/hằng số/helper hạ tầng ứng dụng dùng chung, không thuộc riêng một module core.
  - `shared/*`: hợp đồng/hằng số/helper dùng chung độc lập core/feature/component, có thể được core và UI sử dụng.
  Không gom mọi file cùng loại lên cấp chung; không nhân bản cùng một định nghĩa ở cả core và shared.
  Plan phải chỉ rõ consumers thực tế và lý do chọn tầng; nhiều nơi sử dụng không tự động đồng nghĩa đưa vào core.
  `shared` vẫn không import core/API/features/layout; không tạo dependency vòng giữa các module core hoặc từ tầng
  chung xuống module/component cụ thể. Nếu shared cần định nghĩa đang ở core, tách phần độc lập xuống shared
  hoặc truyền dữ liệu phù hợp, không nới biên import để lách.
- `models/*.model.ts` chứa interface/type của phạm vi đó; không chứa hàm runtime. Không khai DTO API trùng output sinh.
- `constants/*.constants.ts` chứa hằng số cấu hình/giá trị cố định có ý nghĩa dùng chung trong phạm vi sở hữu.
  Không chứa state thay đổi, DI hoặc side effect; không trích mọi literal thành constant cho đủ cấu trúc.
- `utils/*.util.ts` chứa helper thuần, tách theo nhóm hành vi, kèm `*.util.spec.ts`. Helper có DI/state/side effect
  không được chuyển thành util chỉ để giảm kích thước component/service.
- Chỉ đưa helper độc lập component/module/nghiệp vụ lên `src/app/shared/utils/`; không import ngược component,
  feature, layout, core hoặc model riêng của Filter. Ví dụ `calendar-date.util.ts` xử lý ngày lịch local
  `YYYY-MM-DD`, không đổi sang timestamp/UTC hoặc format hiển thị i18n khi di chuyển.
- Utils riêng Filter vẫn ở `shared/components/app-filter/utils/` và được import model cùng component.
  Chiều phụ thuộc nội bộ: component/service → utils/models/constants; utils → models/constants;
  models/constants không import ngược component/service/utils, không tạo vòng phụ thuộc.
- Không tạo thư mục/file rỗng dự phòng; chỉ tạo `models`, `constants`, `utils`, `directives`, `pipes` khi có nội dung thật.
- Giữ alias `@shared/*`, `@core/*` hiện có. **Không thêm `@utils/*`, không tạo `src/utils/`.**
  Import liên phạm vi qua alias; nội bộ tương đối tối đa một `../`, sâu hơn dùng alias hiện có.
- Refactor phải có delta plan được duyệt: kê file di chuyển/tách, consumers/imports, tests và mapping mutation.
  Giữ public contract/hành vi trừ thay đổi đã duyệt; không làm mất regression hoặc sửa bằng chứng lịch sử.
- Rule áp dụng cho code mới/phần được duyệt refactor; không cấp quyền tự di chuyển toàn bộ core hoặc mở lại task DONE.
  `core/api/` là output sinh: tuyệt đối không di chuyển/sửa tay để theo cấu trúc này. Không đổi package/config/lint
  hoặc auth/HTTP semantics ngoài phạm vi plan. Rule review không có nghĩa detector đã được triển khai.

## Import và alias (Bước 2)

| Alias | Trỏ tới |
| --- | --- |
| `@core/*` | `src/app/core/*` |
| `@shared/*` | `src/app/shared/*` |
| `@features/*` | `src/app/features/*` |
| `@layout/*` | `src/app/layout/*` |
| `@api/*` | `src/app/core/api/*` |
| `@env/*` | `src/environments/*` |

- Import liên tầng qua alias; tương đối chỉ trong cùng feature/thư mục, tối đa một `../`.
- Code viết tay import output sinh qua `@api`, không qua `@core/api`.
- `shared` không import `@api/*` (người dùng chốt 2026-10-01): code dùng chung nhận dữ liệu qua input, không gọi API
  hay phụ thuộc model sinh. ESLint chặn từ Bước 3.
- ESLint chặn cả đường alias lẫn tương đối có thể vượt biên; `features/a` không được import `features/b`.
- Detector phải có fixture vi phạm thật làm lint đỏ rồi khôi phục. Generated output được loại trừ đúng phạm vi,
  không bỏ lint cả `core` hoặc toàn bộ app.

## Lỗi và log

- App không `console.*`. Script CLI được in tiến trình và lỗi an toàn; không tắt `no-console` cả app vì script.
- Lỗi HTTP xử lý ở task `.rules/http-auth.md` sau scaffold. Không biến raw error thành log chứa token.
- `provideBrowserGlobalErrorListeners()` nối lỗi trình duyệt vào Angular ErrorHandler; nó **không tự tạo** UX lỗi/toast
  hay hệ thống telemetry. Không tuyên bố đã xử lý tất cả lỗi chỉ vì scaffold có provider này.
