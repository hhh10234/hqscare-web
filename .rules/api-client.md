# .rules/api-client.md — Client sinh từ OpenAPI

> Generator ng-openapi-gen và cài global đã được người dùng yêu cầu. Người dùng chốt 2026-10-01: thêm bản local exact
> cho script, client Promise (mặc định 1.1.0), `shared` không import `@api/*`, production gọi API cùng origin.
> Pipeline `api:sync`/`api:check` đã tích hợp và nghiệm thu ở Bước 3 (DONE 2026-10-02).
> Không tự viết kiểu API, không sửa JSON của BE. Scaffold chỉ sinh/compile/kiểm drift, chưa gọi endpoint nghiệp vụ.

## Cài generator

- Bước 3 kiểm trước `npm list -g ng-openapi-gen --depth=0` và vị trí binary. Không gỡ/ghi đè bản global đang có khác
  version mà không báo trong plan. Global ảnh hưởng cả máy, không nằm trong snapshot repo.
- Cài global `npm install --global ng-openapi-gen@1.1.0` đúng yêu cầu; global dùng khi người dùng chạy tay.
- Thêm `ng-openapi-gen@1.1.0` devDependency exact (người dùng chốt 2026-10-01) để `npm run api:sync`/`api:check` dùng
  binary **local** ghim version, không phụ thuộc PATH/global. Script gọi `process.execPath` với file bin của gói local
  (`node_modules/ng-openapi-gen/lib/index.js`), không `shell: true`, không `npx`.
- Không dùng `npx` cho phép tải bản mới ngoài lock trong script kiểm chứng. Kiểm bản global bằng `npm list -g` và chạy
  thẳng shim global `ng-openapi-gen.cmd --version`; `npx` không chứng minh bản global và có thể tải bản mới.

## Luồng đề xuất

```text
D:/HQSCare_Server/src/Api/openapi.json  (read-only; OPENAPI_SOURCE may override)
             | api:sync: byte copy + SHA-256 + local generator
             v
openapi/openapi.json
openapi/openapi.json.sha256
             |
             v
src/app/core/api/  (generated models, functions, Api, ApiConfiguration)
```

- Nguồn mặc định từ gốc FE: `../HQSCare_Server/src/Api/openapi.json`. `OPENAPI_SOURCE` hỗ trợ path tuyệt đối/tương đối;
  script resolve từ repo root, không phụ thuộc cwd vô tình. Source thiếu → lỗi rõ, không dựng schema giả.
- `api:sync` in text: nguồn, hash SHA-256 đầy đủ, generator version, số file model/function **đếm thật**. Không dump JSON.
- Đọc source **một lần** vào buffer; hash và bản sao lấy từ cùng buffer; generator sinh từ bản sao trong vùng tạm.
  Chỉ khi generator thành công mới thay **cả ba**: `openapi/openapi.json`, sidecar, `src/app/core/api/`. Lỗi ở bất kỳ
  bước nào → cả ba giữ nguyên bản cũ, exit khác 0. Kiểm đường đích resolve đúng các path trên trước khi xoá/thay;
  `removeStaleFiles` không được trỏ sai path.
- Chỉ chạy `api:sync` khi SHA-256 nguồn BE trùng hash của mục **mới nhất** trong `D:\HQSCare_Server\API-CHANGELOG.md`.
  Lấy hash bằng chương trình từ file, không gõ tay hay dùng prefix. Không trùng (BE đang đổi, changelog chưa ghi) →
  **DỪNG**, báo navigator; không sync bản hợp đồng chưa công bố.
- Kiểm cú pháp bằng `JSON.parse` trên buffer trước khi gọi generator; không tin exit code của generator. Lý do:
  ng-openapi-gen 1.1.0 thử đọc YAML khi JSON hỏng, có thể sinh client 0 model mà vẫn exit 0. `api:check` kiểm cú
  pháp bản sao và nguồn BE tương tự. Sửa script không được bỏ bước này.
- Thay thế lỗi giữa chừng → khôi phục **từng đích** độc lập từ bản lưu.
  - Không khôi phục đủ: giữ `node_modules/.tmp-api-sync/backup`, in đích lỗi và đường cứu hộ, exit 1. Lần chạy sau
    từ chối cho tới khi xử lý xong.
  - Gặp tình huống này: **DỪNG**, báo navigator. Không tự xoá thư mục backup để chạy tiếp.
- Vùng tạm không nằm ở chỗ ESLint/Prettier/build quét (vd. không đặt thư mục tạm ở gốc repo), dọn trong `finally`
  (trừ backup cứu hộ khi khôi phục chưa đủ).
  Windows không có thay thư mục nguyên tử: ghi rõ cách thay (sao lưu → thay → xoá bản lưu; lỗi thì trả bản lưu).
- Snapshot navigator chụp trước task; mỗi lần sync log hash thật của bản sao và đối chiếu nguồn ở thời điểm đọc.
- Đề xuất giữ output trong repo, không gitignore; không có nghĩa được `git init`/commit ngay. Prettier/ESLint bỏ qua
  đúng generated và bản sao schema; không format bản sao nguyên byte của BE.
- `api:check` chỉ đọc output chính: sinh từ bản sao vào temp rồi so nội dung, file thiếu/thừa; kiểm hash sidecar.
  Nếu source BE có thì so hash source. Source mặc định không có trên máy khác: báo SKIPPED source drift, vẫn kiểm bản sao
  và generated; `OPENAPI_SOURCE` được đặt nhưng không đọc được phải FAIL. Không gọi `api:sync` để tự chữa rồi báo xanh.
- Hash sidecar không chứng minh tương tác HTTP hay schema đầy đủ. Không gán việc generate/compile thành test API thật.

Cấu hình đề xuất cho ng-openapi-gen 1.1.0:

```json
{
  "$schema": "node_modules/ng-openapi-gen/ng-openapi-gen-schema.json",
  "input": "openapi/openapi.json",
  "output": "src/app/core/api",
  "removeStaleFiles": true,
  "endOfLineStyle": "lf"
}
```

Defaults được khảo sát: `services: false`, `apiService: "Api"`, `promises: true`, `enumStyle: "alias"`,
`enumArray: true`, `module: false`. Giữ nguyên bằng exact version, không tự chuyển per-tag service/RxJS.
Script kiểm drift phải override output sang temp thực sự, không tái sinh vào folder chính khi kiểm.

## Tích hợp và gọi API (task feature sau scaffold)

- Cấu hình root URL một chỗ qua `provideApiConfiguration(environment.apiBaseUrl)`; `provideHttpClient` đã có từ
  Bước 4 để tải i18n. Interceptor bearer/refresh/ProblemDetails chỉ thêm ở task HTTP/auth sau SPEC APPROVED.
  Environment là thông tin công khai, theo quy ước Angular 21 (`ng generate environments`):
  `environment.ts` cho production, `environment.development.ts` thay vào qua `fileReplacements` của cấu hình development.
  Dev HTTPS `https://localhost:54021`, cổng HTTP 54022 bị redirect.
- Production (người dùng chốt 2026-10-01): `apiBaseUrl: ''` — gọi `/api/...` cùng origin. Khi deploy, API phải chung
  origin (reverse proxy) hoặc đổi cách cấu hình khi chốt hạ tầng. Không đoán host; bundle production không chứa localhost.
- Feature service gọi `Api.invoke` với hàm sinh, component dùng service. Promise client (người dùng chốt 2026-10-01; đi
  qua HttpClient nên interceptor vẫn chạy, nhưng không huỷ được request đang chạy):

```ts
@Injectable({ providedIn: 'root' })
export class UserAdminService {
  private readonly api = inject(Api);

  list(params: UsersGetUsers$Params): Promise<PaginatedListOfUserDto> {
    return this.api.invoke(usersGetUsers, params);
  }
}
```

- Tên hàm sinh theo operationId `{Controller}_{Action}` (vd. `Users_GetUsers` → `usersGetUsers`, kiểu tham số
  `UsersGetUsers$Params`). Đọc output thật, không sửa file sinh. Code viết tay chỉ import `@api/*`; `shared` không import
  `@api/*` (xem `.rules/angular.md`).
- Model/params từ `@api/models`, `@api/functions`. View model suy ra bằng Pick/Omit được phép; không dùng intersection
  để tự thêm field mà BE chưa khai. Response thiếu field → yêu cầu BE.
- Pattern đọc dùng signal và client sinh; `resource()` chỉ khi plan duyệt rủi ro experimental, xem `.rules/angular.md`.
- Ngày giờ giữ chuỗi ISO, pipe hiển thị. Số nguyên khai `integer` (TS `number`, đã xác nhận ở Bước 3). Nếu một lần sync
  sau lại sinh `number | string` thì báo navigator, không `as number`.
- Số trong body JSON gửi đi phải là `number`, kể cả khi lấy từ ô nhập: sau C-3 BE từ chối số dạng chuỗi.

## Hợp đồng sau C-3/C-4 (FE xác nhận ở Bước 3, 2026-10-02)

- Mốc BE: C-3 DONE 2026-09-30 22:17 (`74CF22C0…`); C-4 DONE 2026-10-01 17:51
  (`51616F57AAA2425C301199B7C0939F53378A23F44C173E05A5A02427932DF24A`, khớp mục mới nhất API-CHANGELOG).
- Bước 3 sinh từ bản C-4. Code sinh có:
  - `ProblemDetails` với `errorCode`, `traceId`, `errors` (field → mảng message), `validationErrors[]`
    (`field`/`code`/`message`);
  - hàm sinh chỉ dùng `application/json`;
  - tên hàm theo operationId;
  - số nguyên là `number`.
- Chưa kiểm ở runtime: `application/problem+json` của response lỗi và `Retry-After` (task HTTP/auth).
- C-5a, C-5b (BE, 2026-10-03/04): `openapi.json` không đổi (`51616F57…`), không sync. Thay đổi hành vi (`type` của lỗi 415,
  `phoneNumber` rỗng thành `null`) ghi ở `.sdd/requests/backend-contract.md`.

Bảng dưới là hiện trạng **trước C-3**, giữ làm lịch sử.

| Hiện trạng | Phạm vi ảnh hưởng / xử lý |
| --- | --- |
| Media types request có `application/*+json`; response có plain/json/text-json | Probe sinh `$Json` nhưng Content-Type wildcard, Accept text/json. **Chưa chứng minh gọi API thật được**. Không vá output/interceptor để đổi headers. **BE sửa trong Task C-3**: DTO JSON dùng `application/json`, mọi response lỗi `application/problem+json`. Không cản bước generate. |
| ProblemDetails thiếu `errorCode`, `traceId`, `errors`, `validationErrors` | Chặn xử lý lỗi HTTP theo kiểu sinh. Không viết interface/ép kiểu để bổ sung. **BE khai trong Task C-3.** |
| Không operationId | Tên hàm suy từ path/method (`apiAuthLoginPost$Json`). **BE thêm `{Controller}_{Action}` trong Task C-3** → toàn bộ tên hàm sinh đổi khi sync lại; sửa import theo tên mới, không giữ alias tên cũ. |
| Số nguyên khai `integer\|string` (metadata phân trang, `PageNumber`/`PageSize`, `status`) | Kiểu TS `number \| string`. **BE chốt `NumberHandling = Strict` trong Task C-3**: 7 schema số nguyên chỉ còn `integer` (TS `number`), BE từ chối số gửi dạng chuỗi trong body JSON; query string không đổi (theo BE). Trước C-3: dùng kiểu sinh + kiểm số nguyên hữu hạn trước khi tính, không `as number`. |

Đã thống nhất: phân trang `{ items, metadata: { pageNumber, pageSize, totalCount, totalPages, hasPreviousPage,
hasNextPage } }` theo CONSTITUTION 1.1 Điều 3, khớp schema hiện tại. Query dùng tên sinh (`PageNumber`, `PageSize`,
`SearchTerm`).

Mỗi lần BE đổi `openapi.json`, BE ghi `API-CHANGELOG.md` kèm hash mới. FE chỉ sync khi hash nguồn trùng mục mới nhất,
ghi hash đầy đủ và review diff code sinh. Yêu cầu và phản hồi của BE ở `.sdd/requests/backend-contract.md`. Người dùng chuyển tin; không agent nào ở FE tự
sửa BE.

## Kiểm chứng Bước 3

1. Global version thật, local version/lock đúng plan; build compile được client.
2. Sync hash nguồn = bản sao = sidecar; log mới mỗi lần sync.
3. api:check sạch, không thay output chính hay schema.
4. Fixture temp: sửa một file sinh, thêm/xoá file, sửa hash → check phải đỏ đúng lý do. Source BE đổi (`OPENAPI_SOURCE`
   trỏ bản sửa ngoài repo) → check đỏ vì source drift. Source sai path/generator nonzero → sync đỏ, không để lại output
   thành công giả; cả bản sao, sidecar và `core/api` giữ bản trước. Không sửa byte BE thật để mutation.
5. Khôi phục fixture/code đã mutation (chép lại bản lưu, không chạy sync để chữa) rồi chạy lại xanh. Bước này không gọi
   login/refresh/users, không cần token.
6. Test đơn vị chứng minh app cấp `ApiConfiguration.rootUrl` bằng `environment.apiBaseUrl`, có mutation đỏ; bundle
   production không chứa `localhost:54021`; fixture `shared` import `@api/*` bị lint chặn.
