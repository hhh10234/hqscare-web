# [T-20261010-clean01-users-pagination-errors]: Tiếp nhận lỗi offset phân trang GET /api/users

**Status:** DRAFT — chưa duyệt; chưa đủ điều kiện triển khai do thiếu nền HTTP và luồng danh sách users
(agent triển khai dừng ở REVIEW; chỉ navigator tick DoD/AC và đặt DONE)
**Loại:** CORE — thay đổi xử lý lỗi trên API users đã có trong mục tiêu khung
**Spec:** `.sdd/specs/feat-auth-fe/SPEC.md` APPROVED 2026-10-06, FE-AUTH-007/008/010; không sửa SPEC
**Session:** 2026-10-10 17:21 +07:00 (output thật từ `Get-Date -Format 'yyyy-MM-dd HH:mm zzz'`)
**Session tiếp nhận tiếp:** 2026-10-11 22:33 +07:00 — hoàn tất đồng bộ tài liệu, không triển khai code.
**Người soạn:** Navigator FE; đây là plan bổ sung nhỏ, không phải quyền triển khai auth hoặc trang admin users.

## Intent

Tiếp nhận CLEAN-01 của BE: phân biệt HTTP 400 do số trang không hợp lệ với HTTP 200 có danh sách rỗng; hiện lỗi đã dịch mà không refresh/logout/retry hoặc tự đổi trang. Giữ pagination bình thường, không sửa schema/type và không mở rộng nghiệp vụ.

## Nguồn và kết quả rà soát hiện tại

- Đã đọc `D:/HQSCare_Server/API-CHANGELOG.md` dòng 17–21 và mục **Duyệt kết quả vòng 2 — Navigator, 2026-10-10** trong plan `.sdd/plans/2026-10-06-task-clean-01-chan-tran-so-offset-phan-trang.md` dòng 857–964: CLEAN-01 DONE. Build 0 warning/error và hai lần 513/513, 0 skip là bằng chứng nghiệm thu **BE**, không phải lần chạy của FE hay xác nhận deploy.
- SHA-256 BE OpenAPI, FE copy, sidecar và entry CLEAN-01 cùng `51616F57AAA2425C301199B7C0939F53378A23F44C173E05A5A02427932DF24A`; schema giống byte. Không chạy `api:sync`/regenerate vì CLEAN-01.
- Hành vi mới: `pageNumber >= 1`, `pageSize` trong `1..100`, offset toán học `(pageNumber - 1) * pageSize > 2_147_483_647` → 400 `application/problem+json`, root `Common.ValidationFailed`, `validationErrors` có `field: pageNumber`, `code: Common.PageNumber.OutOfRange`. Đây là BREAKING hành vi dù schema không đổi.
- BE dùng cùng code cho `pageNumber < 1` (`GetUsersPagedQueryValidator.cs:10–19`). Không suy nguyên nhân từ message tiếng Anh hoặc thay toàn bộ bản dịch thành “Số trang quá lớn”.

| File/test FE đã đọc | Hiện trạng thật |
| --- | --- |
| `src/app/core/api/fn/users/users-get-users.ts:12–36` | Hàm sinh GET `/api/users`, params `PageNumber?`, `PageSize?`, `SearchTerm?`; chưa có caller viết tay. Không có catch đổi lỗi thành danh sách rỗng trong hàm này. |
| `src/app/core/api/models/problem-details.ts:4–19` | Đã có errorCode/traceId/errors/validationErrors; là type, không phải parser hoặc UI. |
| `src/app/core/api/models/paginated-list-of-user-dto.ts:4–9`, `pagination-metadata.ts:4–11` | Có items + metadata đúng hợp đồng; không cần đổi. |
| `src/app/app.config.ts:28–34`, `app.routes.ts:5–19` | provideHttpClient chưa gắn interceptor nghiệp vụ; chỉ Home/Demo/404, chưa auth/users/paginator. |
| `public/i18n/vi.json:66–71`, `en.json:66–71` | Nhóm errors chỉ có i18n fallback; chưa có Common.ValidationFailed/PageNumber.OutOfRange. |
| `src/app/core/i18n/i18n-parity.spec.ts:63–115` | Kiểm parity, placeholder và key scaffold; không assert mã pagination. |
| `src/app/app.config.spec.ts:39–58`, `app.routes.spec.ts:94–165` | Kiểm API config, HTTP mock `/test-endpoint`, routing công khai; không kiểm users validation. |

**Kết luận:** generated types đủ biểu diễn hợp đồng; hành vi FE **chưa triển khai/chưa được chứng minh tương thích**. Có 15 file test hiện hữu trong source, không có test CLEAN-01. Không tạo test giả cho một tính năng chưa có để báo tương thích. Plan auth foundation hiện là DRAFT r4 và loại trừ users; lượt tiếp nhận này không review/duyệt r4.

## Phụ thuộc và phạm vi

- **Điểm chặn trước approval:** nền HTTP/ProblemDetails/auth và luồng GET users/pagination phải có implementation được duyệt riêng. Hiện cả hai chưa có. Không tạo chúng dưới danh nghĩa sửa CLEAN-01.
- Khi các phụ thuộc có thật, rà lại source/tests; nếu đã bao phủ đầy đủ thì xác minh và đóng việc theo bằng chứng, không tạo diff dư thừa. Nếu còn thiếu, chốt lại danh sách file thực trong bảng dưới, review/snapshot mới rồi trình người dùng.
- Trong phạm vi: mapping/i18n lỗi pageNumber, trạng thái error khác success-empty, test hồi quy đúng pipeline có thật. Giữ lỗi tại control nếu có; nếu không, hiển thị tại vùng lỗi cấp danh sách/form/toast hiện hữu theo cơ chế chung; không bỏ lỗi.
- Ngoài phạm vi: tạo trang/list service/auth/guard/interceptor framework, nâng package, thêm route, client-side overflow validator, clamp/reset trang/retry tự động, sửa chức năng quản trị khác, đổi schema/API/BE, SPEC/ADR/rules chung hoặc Git.

## Definition of Done (navigator-only)

- [ ] Phụ thuộc hiện hữu được xác minh; danh sách file sửa chính xác được snapshot và người dùng duyệt. Không coi plan này là approval.
- [ ] Nhận diện 400 theo HTTP status + root errorCode và validationErrors field/code; dịch qua key hiện hữu, không so message tiếng Anh. Giữ traceId nếu có; errors là messages, không mã dịch.
- [ ] Code `Common.PageNumber.OutOfRange` có bản dịch đúng cả dưới cận và tràn offset; không có control vẫn có thông báo nhìn thấy.
- [ ] 400 giữ trạng thái lỗi, không success-empty; không refresh/logout, retry, clamp hoặc tự điều hướng sang trang khác. 200 items rỗng và pagination bình thường vẫn thành công.
- [ ] Test mới chạy trên production source, các mutation hành vi RED → khôi phục đúng hash → GREEN; không test-only implementation.
- [ ] Build/lint/format/test/api:check/licenses đạt theo quy trình FE; UI có bằng chứng browser thật. Mock và API thật ghi tách riêng; mục chưa chạy giữ UNVERIFIED.

## Execution Plan — chờ phụ thuộc và duyệt trước code

Đã đọc: AGENTS/CLAUDE, `.rules/api-client.md`, `.rules/http-auth.md`, `.rules/i18n.md`, `.rules/testing.md`, template plan và source/tests nêu trên. Không thêm component PrimeNG; chưa tra MCP trong lượt tiếp nhận vì chưa có UI users để sửa. Nếu cần thêm component thì vượt phạm vi và phải trình lại.

**Các đường dẫn sau là dự kiến, không phải tuyên bố file đã có.** Những file nền chưa tồn tại phải do task chủ quản tạo; task này chỉ sửa hoặc bổ sung test cho file thực sau khi rà lại.

| Bước | File dự kiến sửa | Thay đổi tối thiểu / kiểm chứng |
| --- | --- | --- |
| 1 | `public/i18n/vi.json`, `public/i18n/en.json`; `src/app/core/i18n/i18n-parity.spec.ts` | Nếu còn thiếu, thêm `errors.Common.PageNumber.OutOfRange`: đề xuất vi “Số trang không hợp lệ.” / en “Page number is invalid.”; root Common.ValidationFailed dùng thông báo validation chung. Test key và ý nghĩa dùng được cho cả hai trường hợp, không đổi thành chỉ quá lớn. |
| 2 | `src/app/core/http/http-error.util.ts`, `.spec.ts`; `error.interceptor.ts`, `.spec.ts` | Đường dẫn được đề xuất trong plan auth, **chưa tồn tại**. Tái sử dụng parser và code-to-key mapping sau khi có; bổ sung regression unmapped pageNumber → lỗi chung nhìn thấy, không dispatch theo message hoặc số đoạn code. Không tạo parser riêng cho CLEAN-01. |
| 3 | `src/app/core/http/refresh.interceptor.spec.ts` | Khi interceptor thật tồn tại: flush 400 users qua pipeline thật; assert không gọi refresh/logout và không request thứ hai. Chỉ sửa production `refresh.interceptor.ts` nếu test chứng minh bug và được bổ sung vào scope trước approval; không viết auth mới. |
| 4 | Dự kiến `src/app/features/admin-users/user-admin.service.ts`, `.spec.ts`, `user-list.ts`, `user-list.html`, `user-list.spec.ts` | **Chưa có file hoặc plan users**. Tên cần thay bằng path implementation thật trước approval. Khi có: bảo toàn rejection/error state, không catch → items rỗng; map vào control hoặc vùng lỗi cấp danh sách, giữ params. Chỉ sửa nếu thật sự thiếu, không dựng trang này trong task CLEAN-01. |
| 5 | Test cạnh các source đã xác minh; không thêm package/test route | Chạy ma trận bên dưới; kiểm UI trình duyệt khi môi trường được cho phép, mutation nguồn thật, độc lập navigator. |

Không đụng: `src/app/core/api/**`, `openapi/**`, `scripts/**`, package/lock/config, routes, plan auth, `.rules/**`, AGENTS/CLAUDE/CONSTITUTION, `.sdd/specs/**`, `.sdd/rfcs/**`, toàn bộ repo BE. Tài liệu tiếp nhận `.sdd/requests/backend-contract.md` do navigator cập nhật, không thuộc scope source của agent.

## Ma trận test hồi quy dự kiến

Các response dưới đây là **fixture theo hợp đồng**, không phải response đã đo. Dùng generated params/models, HttpTestingController + Api.invoke thật qua service/chain được duyệt, không viết DTO tay, không mock toàn bộ implementation rồi tuyên bố đã kiểm integration.

| Ca | Đầu vào / response kiểm soát | Assert bắt buộc |
| --- | --- | --- |
| T1 | `(21474838,100)`, `(42949674,100)` → 400 với root/field/code CLEAN-01, media type problem+json | Promise/service ở nhánh lỗi; thông báo vi từ code, traceId fixture nếu có; không đổi items/metadata thành success-empty; đúng một GET, không refresh/logout/auto retry/đổi params. |
| T2 | `(0,100)` → 400 cùng code, message cũ “Page number must be at least 1.”; đổi message thành câu khác | Vẫn cùng bản dịch trung tính; không rẽ nhánh theo message, không nói mọi lỗi là “quá lớn”. |
| T3 | `(21474837,100)` → 200 `items: []`, metadata hợp lệ | Nhánh success-empty, không toast validation, không refresh/retry; giữ pageNumber/pageSize server trả. Đây là mock cho phép rỗng, không khẳng định dữ liệu BE hiện tại. |
| T4 | `(1,1)` và `(1,100)` → 200; thêm chuyển trang bình thường `(2,20)` với metadata/fixture đúng | Gửi đúng params sinh PageNumber/PageSize, hiển thị dữ liệu/phân trang bình thường, không áp upper clamp mới hoặc auto reset. |
| T5 | validationErrors.pageNumber có / không có control tương ứng | Có control → field error; không có → vùng lỗi chung nhìn thấy. Root validation không làm mất child error. Locale vi/en lấy từ từ điển thật, không dùng message BE làm UI. |
| T6 | 400 users qua interceptor chain thật; đối chứng 401 theo test auth đã có | 400 không kích hoạt bất kỳ refresh/logout/replay nào. Không thay semantics 401 để làm T1 xanh. Assert request count/auth spy phù hợp, không tạo mock auth production. |
| T7 | Success danh sách trước đó → request trang invalid → 400; sau đó người dùng tự chọn trang hợp lệ → 200 | Phân biệt lỗi request hiện tại với dữ liệu cũ và empty state; không tự đổi trang. Chỉ request mới do thao tác người dùng mới thay trạng thái thành công. |

**Mutation dự kiến (chỉ sau approval, không thực hiện lúc intake):**
- M1: bỏ nhánh hiện validation khi không có control → T5 đỏ vì thiếu thông báo nhìn thấy.
- M2: đổi catch 400 thành kết quả success-empty → T1/T7 đỏ; T3 vẫn phải nhận success-empty thật.
- M3: cho nhánh auth xử lý 400 như 401 → T6 đỏ vì refresh/logout/request phát sinh.
- M4: đổi bản dịch code thành chỉ “Số trang quá lớn” → T2 đỏ theo expectation ngữ nghĩa đã duyệt. Không chỉ test key parity.
- Lưu hash gốc trước mutation, khôi phục chính file đó, xác minh hash và chạy GREEN; không mutation BE, không sửa expectation để hợp thức hóa.

## Kiểm chứng và bằng chứng

- **Đã chạy lúc intake:** navigator `tools/inspect-clean01-fe.mjs` qua `tools/run-evidence.ps1`, exit 0. Log ngoài FE:
  `C:/Users/hhhtt/Downloads/hqscare-fe-navigator/validation/2026-10-10-clean01-intake/01-static-intake.txt`.
  Chỉ xác nhận hash, schema surface và inventory source; phép tính ví dụ là số học BigInt, **không là API response/test app**.
- **Chưa chạy:** build/lint/test/mutation/browser/API thật cho CLEAN-01; không dùng số 75 test scaffold hay 513 test BE để nhận coverage này.
- **Sau triển khai đã duyệt:** chạy tuần tự `npm run build`, `npm run lint`, `npm run format:check`, `npm test -- --watch=false`, `npm run api:check`, `npm run check:licenses`, kèm các lượt RED/restore/GREEN qua wrapper FE. Mỗi lần log mới, giữ exit code gốc; evidence agent theo AGENTS, navigator riêng ngoài repo. `api:check` sinh vào temp để so drift, không sync hay sửa output chính.
- **Browser mock:** chỉ chứng minh FE render/không retry bằng response điều khiển, gắn nhãn rõ mock. Không chụp user data/token; không dựng route giả trong app để báo nghiệp vụ đã có.
- **BE thật:** UNVERIFIED. Chỉ thử khi người dùng cho phép môi trường đang chạy và có quyền Admin/test account phù hợp. Không tự bật BE/FE, lấy/in secrets hoặc tạo account; thiếu điều kiện thì dừng. Kết quả BE nghiệm thu không thay thế browser integration FE.

## Cổng review và duyệt

- Navigator: xác nhận thiếu nền triển khai; DRAFT có phụ thuộc, **chưa đủ điều kiện trình duyệt code**. Không yêu cầu người dùng duyệt những file chưa tồn tại.
- Snapshot intake trước sửa tài liệu: `C:/Users/hhhtt/Downloads/hqscare-fe-navigator/snapshots/2026-10-10-clean01-before`, COMPLETE; manifest `6865F7614A70CB8406513423D2EC70497F81D84F373C268F189C385AFF87ED87`. Đây không phải snapshot approval plan này.
- Snapshot approval + SHA-256 plan: chưa có; chụp mới sau khi giải quyết phụ thuộc/chốt file thực, trước lời duyệt triển khai.
- Người dùng duyệt: **chưa duyệt**. Không package/version/route/UX tự động nào được phê duyệt qua tiếp nhận này.

## Tiến độ

- [ ] Chốt file thực sau nền HTTP và users; rà xem còn thiếu hay đã được bao phủ.
- [ ] Navigator review/snapshot, người dùng duyệt phạm vi nhỏ.
- [ ] Agent bổ sung phần thiếu và hồi quy, dừng REVIEW.
- [ ] Navigator đối chiếu diff/transcript, tự kiểm chứng/mutation và quyết định nghiệm thu.

## Issues / Failed Attempts

- Lookup agent kết thúc do API/proxy malformed response; không có kết quả để làm bằng chứng. Navigator tự đọc source/test/rules.
- Lần chụp snapshot qua powershell.exe dùng Store mặc định lỗi `$PSScriptRoot` rỗng, exit 1: `02-snapshot-before.txt`; chưa copy source. Chạy lại với Root/Store tường minh đạt COMPLETE, exit 0: `03-snapshot-before-explicit-store.txt`. Không sửa script chung hoặc log cũ.
- Thiếu parser/auth/users là phụ thuộc, không phải lý do mở rộng task. Rà lại trước approval nếu implementation thay đổi.

## Yêu cầu backend / rollback / kết quả

- Không yêu cầu BE đổi hợp đồng, không mở lại CLEAN-01.
- Repo chưa Git; dùng snapshot navigator, không tự restore/xóa file hoặc init/commit/push.
- Lượt này chỉ cập nhật tài liệu tiếp nhận + plan DRAFT, không sửa tính năng/generated code. Không thay trạng thái SPEC/ADR/rules chung hay task BE.
- Chưa triển khai/chưa nghiệm thu FE. Chỉ navigator được tick DoD và đặt DONE sau khi kiểm chứng đúng phạm vi.
