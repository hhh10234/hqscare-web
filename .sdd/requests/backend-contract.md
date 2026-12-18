# Hợp đồng API — yêu cầu của frontend và phản hồi của backend

> Gửi navigator backend ngày 2026-09-29 (qua người dùng). Phân tích trên `openapi.json` SHA-256
> `558D9EEF67642F56FBE92C2447CE2AE787989DC8DE8C48C7E357B5C108D3EFB7`. Hash của mỗi lần FE sync vẫn ghi riêng trong plan.

> 2026-10-01: BE báo Task C-3 DONE (plan BE 2026-09-30 22:17); `openapi.json` SHA-256
> `74CF22C08F3BF2FC6B75F1657CA78DFA2166030CA6FAE5808C32EE0CFEAA085F` khớp API-CHANGELOG. FE xác nhận từng mục bảng dưới
> khi review code sinh ở Bước 3, rồi navigator cập nhật cột "FE làm gì".

> 2026-10-02: Bước 3 DONE.
> - FE sync từ `openapi.json` BE C-4 SHA-256 `51616F57AAA2425C301199B7C0939F53378A23F44C173E05A5A02427932DF24A`
>   (C-4 DONE 2026-10-01 17:51, khớp mục mới nhất API-CHANGELOG).
> - Đã đối chiếu code sinh cho mục 1, 2 (phía code sinh), operationId và số nguyên.
> - `application/problem+json` của response lỗi và `Retry-After` chưa kiểm ở runtime (task HTTP/auth).

> 2026-10-04: BE báo Task C-5a, C-5b, ứng với 3 mục đầu phần `[Chưa phát hành]` của `API-CHANGELOG.md`.
> `openapi.json` không đổi: SHA-256 `51616F57…` trùng `openapi/openapi.json` và sidecar của FE (navigator tính lại
> 2026-10-04), nên không chạy `api:sync`.
> - **Lỗi 415:** `type` của ProblemDetails nay là `https://datatracker.ietf.org/doc/html/rfc9457`, như mọi lỗi khác.
>   FE không rẽ nhánh theo `type`; dùng `status` và `errorCode` (`.rules/http-auth.md`).
> - **`phoneNumber` rỗng hoặc toàn khoảng trắng** khi `POST /api/auth/register` hoặc `PUT /api/account/me`: BE lưu `null`,
>   `GET /api/account/me` trả `null`.
>   - Rule BE (`UserValidationExtensions.cs`): `^(\+?[0-9]{8,15})?$`, tối đa 20 ký tự, chỉ áp khi có giá trị.
>   - Số có khoảng trắng ở đầu hoặc cuối vẫn bị 400 `User.PhoneNumber.InvalidFormat`.
>   - Form đăng ký và form hồ sơ: trim trước khi gửi; rỗng thì gửi `null` (kiểu sinh `phoneNumber: string | null`);
>     `null` hiển thị là ô trống. Ghi vào SPEC auth/account FE.
> - **BE dừng ngay khi khởi động nếu cấu hình rate limit hoặc `ForwardedHeaders:KnownProxies` sai:** chỉ ảnh hưởng vận
>   hành, FE không cần làm gì.

## Tiếp nhận FE04-5 (Issue #87) — 2026-11-27

- **Bổ sung 14 mã `CareTask.PhotoAttachment.*` vào `x-error-catalog`:** Trên OpenAPI `CareTasks_UploadPhoto` và `CareTasks_Complete` đã tài liệu hóa 14 mã sau nhưng chưa xuất hiện trong `x-error-catalog.codes` (`src/app/core/http/api-error-codes.ts`): `CareTask.PhotoAttachment.AnimatedImagesNotAllowed`, `DecodeFailed`, `DecodeTimeout`, `DimensionsExceeded`, `IdempotencyKeyPayloadMismatch`, `InvalidAttachment`, `InvalidBinaryFormat`, `InvalidImageEnvelope`, `LeaseExpired`, `LeaseFencedOut`, `ReusedHistoricPhoto`, `StagingQuotaExceeded`, `UnexpectedMultipartSection`, `UploadInProgress`. Đề nghị BE đưa đủ 14 mã này vào `x-error-catalog` ở lần phát hành hợp đồng kế tiếp; tạm thời FE định nghĩa tập hằng số nội bộ giới hạn đúng 14 mã tại `CARE_TASK_UNCATALOGED_PHOTO_ERROR_CODES`.
- **Endpoint danh bạ worker toàn vườn cho `UC-056 O6` (`CareTasks_ApproveWorkerRejoinRequest`):** Hiện tại OpenAPI chưa có endpoint liệt kê worker thuộc vườn (chỉ có `CareTasks_GetLaborCost` trả `workers[]` đã tham gia riêng công việc đó). Đề nghị BE bổ sung endpoint read-only (ví dụ `GET /api/orchards/{orchardId}/workers`) trả danh sách `{ workerId, name, phone?, status }` để Chủ vườn chọn `selectedWorkerId` thuận tiện cho thợ chưa xuất hiện trong `TaskLaborCostDto.workers[]` mà không phải nhập UUID thủ công.
- **CORS `Access-Control-Expose-Headers: X-Task-RowVersion` trên `GET /api/care-tasks/{id}/worker-rejoin-requests`:** `CareTasks_GetWorkerRejoinRequests` trả concurrency token bắt buộc qua header phản hồi `X-Task-RowVersion`. Cần bảo đảm backend cấu hình `Access-Control-Expose-Headers: X-Task-RowVersion` để trình duyệt cross-origin đọc được header này ngay cả khi `items` rỗng `[]` trước khi gọi `CareTasks_ReserveWorkerRejoinAdmission`.

## Tiếp nhận CLEAN-01 — 2026-10-10

- Đã đọc entry **BREAKING** trong `D:/HQSCare_Server/API-CHANGELOG.md` mục `[Chưa phát hành]` và mục
  **Duyệt kết quả vòng 2 — Navigator, 2026-10-10** của plan BE
  `.sdd/plans/2026-10-06-task-clean-01-chan-tran-so-offset-phan-trang.md`: task **DONE**.
  Build 0 warning/error và hai full suite 513/513, 0 skipped là kết quả được ghi trong nghiệm thu BE;
  navigator FE không chạy lại BE, không coi đó là xác nhận deploy hoặc FE tương thích.
- **Hành vi:** `GET /api/users`, với `pageNumber >= 1`, `pageSize` trong `1..100`, offset toán học
  `(pageNumber - 1) * pageSize > 2_147_483_647` trả HTTP 400, `application/problem+json`, root
  `errorCode: Common.ValidationFailed`, `validationErrors` có `field: pageNumber`,
  `code: Common.PageNumber.OutOfRange`. Message BE: `Page number is too large for the specified page size.`
  FE không dùng message tiếng Anh làm điều kiện phân nhánh.
- Ví dụ cần giữ trong hồi quy: `(21474838,100)` và `(42949674,100)` bị 400;
  `(21474837,100)`, `(1,1)`, `(1,100)` hợp lệ với quyền truy cập phù hợp, có thể trả `items: []`.
  `Common.PageNumber.OutOfRange` cũng dùng cho `pageNumber < 1`; bản dịch phải trung tính
  (đề xuất **Số trang không hợp lệ.**), không đổi nghĩa toàn cục thành **Số trang quá lớn**.
- **Schema:** đã tính lại SHA-256 nguồn BE, bản FE và sidecar, đối chiếu entry CLEAN-01; cùng
  `51616F57AAA2425C301199B7C0939F53378A23F44C173E05A5A02427932DF24A`, bản schema giống byte.
  **Không chạy `api:sync`, không regenerate hoặc sửa generated files chỉ vì CLEAN-01.**
- **Hiện trạng FE kiểm ngày 2026-10-10:** `usersGetUsers` và model `ProblemDetails`/pagination đã được sinh;
  chưa có caller viết tay, trang users/paginator, parser ProblemDetails hoặc interceptor auth nghiệp vụ.
  Hai từ điển chưa có mã pagination/root validation; test i18n hiện chỉ kiểm parity/placeholder và key scaffold.
  Vì vậy **type hiện tại đủ biểu diễn lỗi, nhưng xử lý/hiển thị và hồi quy CLEAN-01 chưa triển khai**, không kết luận
  tương thích runtime. Không có bug UI đã tái hiện để vá vào luồng hiện hữu.
- **Việc FE còn làm:** plan DRAFT `.sdd/plans/2026-10-10-clean01-users-pagination-errors.md` giới hạn vào lỗi pagination,
  chờ nền HTTP và luồng danh sách users thực tồn tại; không dựng các feature đó trong task tiếp nhận này.
  Map theo status/root errorCode và validationErrors field/code; không có control pageNumber thì hiện lỗi cấp danh sách
  hoặc vùng báo lỗi chung. Không nuốt lỗi, không coi 400 là success-empty hoặc auth failure, không refresh/logout/retry,
  không clamp/đổi trang tự động. Chỉ người dùng duyệt plan sau khi giải quyết phụ thuộc mới được triển khai.
- **Bằng chứng navigator:** ngoài repo FE tại
  `C:/Users/hhhtt/Downloads/hqscare-fe-navigator/validation/2026-10-10-clean01-intake/01-static-intake.txt`.
  Script chỉ đọc/hash/kiểm inventory, exit 0; **không** phải build/test app hoặc HTTP runtime, không gọi API thật.
- Không có yêu cầu đổi BE; giữ CLEAN-01 DONE. Không sửa SPEC/ADR/rules chung hoặc mở rộng nghiệp vụ.

## Trạng thái sau phản hồi của backend (2026-09-29)

Backend xác nhận cả 4 điểm đúng trên bản `558D9EEF…`.

| Mục | Backend quyết định | FE làm gì |
| --- | --- | --- |
| 1. ProblemDetails thiếu `errorCode`, `traceId`, `errors`, `validationErrors` | Khai trong **Task C-3** (chạy sau C-2) | Đã có trong code sinh (Bước 3); xử lý lỗi HTTP ở task HTTP/auth |
| 2. Media type `application/*+json`, `text/plain`, `text/json` | **C-3**: DTO JSON dùng `application/json`; mọi response lỗi `application/problem+json` | Hàm sinh chỉ dùng `application/json` (Bước 3); lỗi `problem+json` kiểm ở task HTTP/auth; không vá header |
| 3. Phân trang | **Đã chốt** giữ `{ items, metadata: { pageNumber, pageSize, totalCount, totalPages, hasPreviousPage, hasNextPage } }`; CONSTITUTION lên 1.1, schema không đổi | Đã chép CONSTITUTION 1.1 giống hệt byte (SHA-256 `9F84BD8E989B1F238365A45D8E8B71DE19B2F3AE6D2468F3EBAF908358762BBE`) |
| operationId | **C-3**: dạng `{Controller}_{Action}` | Đã xác nhận: tên hàm theo operationId (vd. `usersGetUsers`) |
| `Retry-After` qua CORS | **C-3** | Thông báo 429 dùng header sau C-3, kiểm trên trình duyệt |
| Cookie / `AllowCredentials` | BE chưa đổi, vẫn trả/nhận refresh token qua JSON | SPEC auth FE APPROVED 2026-10-06: FE tự ghi cookie không HttpOnly từ JSON, BE không đọc cookie; kiểm CORS/credentials trên browser trong task auth, nếu cần BE đổi thì chuyển yêu cầu riêng |
| Số nguyên `integer\|string` (đề nghị bổ sung) | **C-3**: `NumberHandling = Strict` — 7 schema số nguyên chỉ còn `integer`; từ chối số dạng chuỗi trong body JSON; query string không đổi | Đã xác nhận: kiểu TS `number` (Bước 3); body JSON gửi `number` |

Task C-2 (DONE 2026-09-30, schema không đổi) chuẩn hoá lỗi model binding theo BE ADR-016 §4:
- `field` camelCase có chỉ số mảng, bỏ tiền tố `$.`;
- `field` bằng `""` là lỗi của cả form;
- mã model binding là `Common.*` 2 đoạn.

Mỗi lần BE đổi `openapi.json`, BE ghi `API-CHANGELOG.md` kèm hash mới. FE chỉ sync khi hash nguồn trùng mục mới nhất,
ghi SHA-256 đầy đủ, review diff code sinh (`.rules/api-client.md`).

## Đề nghị bổ sung (đã gửi; BE chốt làm trong C-3 — xem bảng trên)

- Số nguyên đang khai `"type": ["integer", "string"]` (metadata phân trang, `PageNumber`/`PageSize`,
  `ProblemDetails.status`), nên kiểu TS là `number | string`. Nhiều khả năng do cấu hình System.Text.Json cho phép đọc
  số từ chuỗi (mặc định kiểu web). Nếu BE chuyển sang Strict thì schema chỉ còn `integer`, nhưng BE cũng sẽ từ chối
  số gửi dạng chuỗi — BE tự cân nhắc trong C-3. FE vẫn chạy được với `number | string` (kiểm số trước khi tính), nên
  mục này không chặn việc gì.

## Yêu cầu gốc (lịch sử)

Frontend dùng Angular21 + ng-openapi-gen1.1.0. Xin phía backend rà các mục sau, không yêu cầu FE vá type/output sinh:

### Cần trước task HTTP/lỗi

1. Khai schema ProblemDetails có `errorCode`, `traceId`, `errors` và `validationErrors` (field/code/message), cùng
   các response lỗi thực tế dùng schema đó. Hiện generator chỉ sinh type/title/status/detail/instance.
   Xin giữ semantics ADR-016: errors là messages, validationErrors có code để FE dịch.
2. Rà media types endpoint JSON: OpenAPI có `application/*+json` ở request và nhiều plain/json response.
   Probe generator chọn Content-Type wildcard và Accept text/json. Xin khai media types đúng runtime, ưu tiên
   application/json cho DTO JSON; **không yêu cầu xoá problem+json hoặc endpoint text thực sự** nếu có.
   Chưa có HTTP integration chứng minh wildcard được chấp nhận; FE không sửa interceptor/generated header để vá.
3. Thống nhất format phân trang: schema hiện `{ items, metadata }` còn CONSTITUTION Điều3 ghi flat.
   Xin nhóm quyết định sửa hợp đồng hay luật chung, cập nhật đồng bộ hai repo khi được duyệt. FE không tự quyết.

### Có thể xử lý sau / cần quyết định thêm

- operationId ổn định giúp tên function client rõ và ít đổi; không bắt buộc để scaffold generate.
- CORS expose Retry-After để FE đọc khi429; kiểm response rate limit thật và header visibility trên browser.
- Lịch sử 2026-09-29: khi đó FE chưa chốt storage/cookie. Cập nhật 2026-10-06: người dùng chọn FE tự ghi
  cookie không HttpOnly từ JSON BE, SPEC auth FE APPROVED; chưa yêu cầu BE chuyển sang Set-Cookie hoặc đổi
  `AllowCredentials`. Trình chi tiết CORS/credentials trong plan, kiểm browser runtime trước khi yêu cầu BE thay đổi.

## Tiếp nhận FE04-6 (Issue #88) — 2026-11-27

- Đề xuất bổ sung endpoint tra cứu danh mục hoạt động chăm sóc dự kiến theo vườn (ví dụ `GET /api/orchards/{orchardId}/care-actions`) trả về tối thiểu `{ careActionId, careActionName, scheduledDate?, stageName? }` độc lập với lịch tổng hợp `Orchards_GetCareSchedule` (có thể có `503`), giúp `Inspections_Create` (`plannedCareActionId`) chọn trực tiếp thay vì phụ thuộc ứng viên lọc trùng từ `care-schedule` hoặc nhập UUID thủ công.
