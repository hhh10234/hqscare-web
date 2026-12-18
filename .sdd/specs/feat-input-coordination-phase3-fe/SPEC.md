# SPEC — FE-01 giai đoạn 3: Tổng hợp nhu cầu, chốt mua và phân bổ

- **Status:** APPROVED — revision1, người dùng duyệt trực tiếp bằng “duyệt nhé” ngày 2026-11-12; chưa duyệt execution plan/implementation, chưa nghiệm thu AC hoặc runtime.
- **Ngày:** 2026-11-12.
- **Người soạn:** agent FE, theo quyền người dùng cấp trực tiếp qua câu trả lời “Cho phép soạn SPEC giai đoạn 3”. Quyền này cho phép tạo bản DRAFT này; không sửa SPEC khác, governance hoặc tự đặt APPROVED.
- **Người duyệt:** người dùng trực tiếp, duyệt toàn bộ revision1 sau khi được trình SPEC. Kế thừa ngoại lệ issue/Navigator/snapshot riêng cho FE-01; không giả lập Navigator review.
- **Liên quan:** roadmap `.sdd/plans/2026-11-10-fe01-frontend.md`; giai đoạn2 `.sdd/specs/feat-input-coordination-phase2-fe/SPEC.md` APPROVED; phần tương thích login `.sdd/plans/2026-11-12-login-identifier-compatibility.md` REVIEW.

Các SHALL là yêu cầu chuẩn tắc revision1 đã được người dùng duyệt. SPEC được duyệt chưa cấp quyền code: execution plan phải được duyệt riêng. Không có quyền Git hoặc nghiệm thu từ tài liệu này.

## 1. Mục tiêu và phạm vi

Đại diện HTX xem nhu cầu theo vật tư/vườn, ghi nhận số lượng và đơn giá mua thực tế sau hạn đăng ký, rồi điều chỉnh phân bổ cho các nhu cầu đang hoạt động. UI phải phân biệt rõ nhu cầu, lượng mua, phân bổ, giao nhận và giá ước tính/giá chốt; mọi ghi dựa trên snapshot campaign do server cung cấp.

Trong phạm vi có năm operation mới đối với consumer FE:

| Operation                            | Phương thức / route                                       | Thành công            | Quyền                     |
| ------------------------------------ | --------------------------------------------------------- | --------------------- | ------------------------- |
| InputDemands_GetPaged                | GET `/api/input-campaigns/{campaignId}/demands`           | 200, items + metadata | CooperativeRepresentative |
| InputCampaigns_GetDemandSummaryPaged | GET `/api/input-campaigns/{campaignId}/demand-summary`    | 200, items + metadata | CooperativeRepresentative |
| InputDemands_GetAllocationsPaged     | GET `/api/input-campaigns/{campaignId}/allocations`       | 200, items + metadata | CooperativeRepresentative |
| InputCampaigns_ConfirmPurchase       | POST `/api/input-campaigns/{campaignId}/confirm-purchase` | 200, body rỗng        | CooperativeRepresentative |
| InputDemands_SetAllocations          | PUT `/api/input-campaigns/{campaignId}/allocations`       | 200, body rỗng        | CooperativeRepresentative |

Tái sử dụng campaign detail/items và nguồn lookups đã có khi cần. Không tự thêm endpoint đóng đăng ký sớm, GET demand-by-id hoặc command sửa giá chốt sau Purchased.

Ngoài phạm vi:

- NCC giao hàng, lập/xác nhận bàn giao, chọn/tạo inventory item, movements/tăng tồn/giá vốn/WAC. Các số giao nhận có trong summary chỉ được đọc.
- Thanh toán, hóa đơn, công nợ, VAT/phụ phí, tỷ giá, đa tiền tệ, tính tổng tiền phải trả hoặc quy đổi đơn vị/quy cách đóng gói.
- Sửa/xóa campaign hoặc item; hủy, trả hàng/giao bù, Completed/Cancelled; command không có trong contract.
- HTX đăng ký nhu cầu thay owner, sửa requestedQuantity bằng allocation hoặc suy quyền Admin kế thừa.
- Thay auth/session/refresh/cookie/role inheritance/menu policy toàn app, forced-password flow, BE/database/migration.
- Sửa test infrastructure ở boundary/pagination hoặc nới timeout/concurrency/budget để làm xanh regression.

## 2. Nguồn sự thật và giới hạn tin cậy

Evidence khảo sát chỉ đọc: `.sdd/evidence/fe01-phase3-spec/01-contract-survey.txt`, exit0. Log ghi hashes của schema, handoff và các source dưới đây; không phải bằng chứng runtime hoặc API acceptance.

- `openapi/openapi.json` và BE `../hqscare-server/src/Api/openapi.json` cùng SHA256 `fefa7b8aaaf4d1f686f16f9bc3083ae24dd39ebab65ddb4e379dd324f919d4ea` tại khảo sát. Đây là candidate đã được người dùng chọn trong delta login; không đổi nguồn về attachment cũ hoặc tự nhận publication hash đã khớp.
- BE `docs/fe01-api-handoff.md`: SHA256 `70633cafd21d92626f33580b260156a0b55c4467b9cc98ef143b55fcd3ca45e5`; mô tả25 operations nhưng chưa nghiệm thu SQL/concurrency/rollback/FE E2E.
- BE source chỉ đọc: `Application/Features/InputCoordination/InputCoordinationCommandService.cs`, validators `ConfirmPurchaseInputValidator.cs`, `PurchaseItemInputValidator.cs`, `SetAllocationsInputValidator.cs`, `AllocationInputValidator.cs`; `Infrastructure/Persistence/Repositories/InputCoordinationQueries.cs`; `Domain/Entities/InputCampaign.cs`, `InputDemand.cs`, `CampaignItem.cs`; hai controllers InputCampaigns/InputDemands.
- Generated models hiện có: ConfirmPurchaseInput, PurchaseItemInput, SetAllocationsInput, AllocationInput, InputDemandDto, CampaignItemBalanceDto, CampaignDetailDto, CampaignItemDto và paginated counterparts. Không viết DTO/enum tay hoặc sửa input schema để thêm giới hạn thiếu.

Source có thể hỗ trợ giải thích constraint chưa có trong schema, không thay OpenAPI hoặc chứng nhận deploy. Source bytes thay đổi phải đối chiếu delta trước triển khai; không dùng đọc code BE để gọi backend runtime PASS.

## 3. Chính sách được trình duyệt cùng revision1

| Mục             | Đề xuất                                                                                                                                                                                                  | Trạng thái                                  |
| --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- |
| P1 tiền         | Giá chốt dùng VND thống nhất, tối đa2 số lẻ; kế thừa hướng VND người dùng đã chốt cho giai đoạn2, không thêm currency vào DTO                                                                            | APPROVED cùng revision1                     |
| P2 số           | Tái sử dụng nguyên tắc chặn decimal mất giá trị khi chuyển number/JSON, không làm tròn ngầm; quantity mua/phân bổ cho phép0                                                                              | APPROVED cùng revision1; giữ precision gate |
| P3 phân bổ      | Không tự đặt cap allocatedQuantity<=requestedQuantity vì BE không có cap đó. Hiển thị nhu cầu để đối chiếu và nhấn mạnh dòng phân bổ vượt nhu cầu trong review; BE kiểm tổng<=mua và mức sàn đã bàn giao | APPROVED cùng revision1                     |
| P4 số tiền tổng | Không tính tiền dòng/tổng tiền hoặc preview WAC; hiển thị đơn giá chốt, đơn vị và các tổng số lượng từ BE                                                                                                | APPROVED cùng revision1                     |
| P5 bản nháp     | Chỉ trong memory, giữ các dòng đã sửa qua phân trang/filter; không tự lưu thông tin mua vào local/sessionStorage; có review và cảnh báo rời trang                                                        | APPROVED cùng revision1                     |

Không tự chọn quy tắc chia tỷ lệ, ưu tiên thành viên, giới hạn mua theo offeredQuantity hoặc giới hạn allocatedQuantity theo requestedQuantity. Nếu HTX cần những quy tắc đó phải chốt thành delta và phối hợp BE; không áp âm thầm ở FE.

## 4. Yêu cầu chuẩn tắc — revision1 APPROVED

### Quyền, dữ liệu đọc và trạng thái

**FE-IC3-001 — Quyền.** Chỉ CooperativeRepresentative được mở consumer UI và thực hiện năm operations§1; tái sử dụng guard/role hiện hành. OrchardOwner giữ luồng giai đoạn2, không được truy cập summary/all-demands/allocations hoặc command HTX. Admin không được suy rộng quyền. Ẩn nút không thay backend authorization.

**FE-IC3-002 — Các vùng đọc.** Campaign detail, items, summary, all-demands và allocations có loading/error/empty/retry và ownership độc lập. Không dùng data một vùng làm giả GET của vùng khác, không biến lỗi thành empty success. Tổng bản ghi từ metadata; không items.length thay totalCount.

**FE-IC3-003 — Filter và nguồn tổng.** Demands/allocations chỉ gửi campaignId, paging và CampaignItemId/TargetOrchardId khi lọc; summary chỉ thêm CampaignItemId với paging. Không gửi các filter chung vô nghĩa chỉ vì generated params có chúng. Summary là nguồn requestedTotal/allocatedTotal/purchasedQuantity/supplierReceivedTotal/handedOverTotal/confirmedReceivedTotal/unallocatedQuantity/remainingSupplierStock theo từng item/unit. Không cộng một trang để suy tổng toàn campaign hoặc cộng khác đơn vị.

**FE-IC3-004 — Null và zero.** purchasedQuantity/allocatedQuantity/unitPrice null là chưa có giá trị;0 là giá trị hợp lệ đã ghi. Allocations API hiện trả mọi demand đang hoạt động requestedQuantity>0, gồm allocatedQuantity null/0; UI không tự lọc mất chúng. Không biểu diễn0 thành “chưa chốt/chưa phân bổ”, không biến ô trống thành0. Draft/Open/RegistrationClosed/Purchased và effectiveStatus/storedStatus lấy từ server.

**FE-IC3-005 — Định danh dòng.** Summary.id là campaign item ID; demand.id là demand ID; demand.campaignItemId nối với item tương ứng. Form mua dùng campaignItemId, form phân bổ dùng demandId; không thay bằng productId/orchardId/index. Hiển thị tên vật tư/đơn vị/vườn từ nguồn có thật; không suy tên vật tư từ UUID. Khi cần ghép tên ở trang demand, đọc items đúng campaign; lỗi lookup không làm mất raw record hoặc cho sửa nhầm.

### Chốt mua và giá chốt

**FE-IC3-006 — Điều kiện mở.** Chốt mua chỉ sau ngày hạn: registrationDeadline<serverBusinessDate và effectiveStatus RegistrationClosed, với storedStatus Open hoặc RegistrationClosed. Deadline bằng hôm nay không đủ điều kiện. Khi storedStatus Open nhưng đã quá hạn, BE tự close trong command; FE không POST đóng sớm hoặc đổi status cục bộ. Draft/Purchased và thiếu server context không cho gửi.

**FE-IC3-007 — Tập vật tư đầy đủ.** Trước review chốt mua, GET detail, tải đủ mọi trang items và summary cần dùng, rồi GET detail đối chiếu campaign/version không đổi trong lúc đọc. Kiểm metadata/trang, ID trùng, thiếu dòng và tổng item count; khi bất nhất hoặc request lỗi phải dừng, không chốt từ phần đã tải. Payload phải chứa đúng mọi campaignItemId, mỗi ID một lần. Một command1–100items; số items vượt100 hoặc không khớp không được chunk thành nhiều POST hoặc bỏ dòng.

**FE-IC3-008 — Trường bắt buộc mỗi item.** purchasedQuantity và unitPrice required>=0, cả0 hợp lệ; supplierReference trim required<=100; expectedDeliveryDate required calendar YYYY-MM-DD có thật. Các nullable generated fields không làm mất requirement nghiệp vụ. Không tự bắt delivery date phải ở tương lai hoặc sau deadline vì validator hiện chỉ yêu cầu có ngày hợp lệ. Không đồng nhất supplierReference với supplierArrangement/campaign note.

**FE-IC3-009 — Đơn giá thực tế.** unitPrice là giá chốt theo cùng UnitId của campaign item, khác estimatedUnitPrice. Không tự xác nhận estimatedUnitPrice thành giá chốt hoặc tự điền giá/số lượng đã mua khi người dùng chưa chọn. Trước xác nhận phải thấy rõ vật tư, đơn vị, tổng nhu cầu server, số mua, giá chốt VND, tham chiếu nhà cung cấp và ngày giao của mọi dòng. Mua ít hơn/nhiều hơn nhu cầu hoặc offeredQuantity không bị FE cấm bằng quy tắc tự đặt; BE là authority của constraint hiện hữu.

**FE-IC3-010 — Một lần chốt.** Review thông báo thao tác chuyển campaign sang Purchased; API hiện chưa có sửa giá/mua sau chốt. Nút xác nhận gửi duy nhất một POST cùng expectedVersion campaign đã review. 200body rỗng là thành công; không đòi response DTO/id. Không tự gửi lệnh phân bổ hoặc tăng kho sau confirm-purchase.

**FE-IC3-011 — Auto-allocation theo từng item.** BE tự phân bổ đúng requestedQuantity cho từng active demand của item nếu purchasedQuantity bằng requestedTotal của item đó; item mua khác tổng không được FE tự chia tỷ lệ/điền allocation. Campaign có thể có item auto-allocated và item cần xử lý riêng. Sau chốt, GET detail/items/summary/allocations để hiển thị kết quả BE; không tuyên bố mọi nhu cầu đã phân bổ từ một so sánh tổng campaign.

### Phân bổ thủ công

**FE-IC3-012 — Điều kiện và patch.** Chỉ mở ghi phân bổ khi campaign Purchased. SetAllocations gửi expectedVersion campaign, reason trim required<=500 và1–100 allocations; mỗi demandId một lần, thuộc active demands đúng campaign. Chỉ gửi các dòng người dùng chủ động sửa/chọn; dòng omit giữ nguyên BE, không serialize mọi row trên trang thành0 hoặc null. Không dùng demand.version làm expectedVersion của command này.

**FE-IC3-013 — Số lượng phân bổ.** allocatedQuantity required>=0, cho phép explicit0. RequestedQuantity chỉ để đối chiếu, không phải cap do FE đặt. Review thể hiện rõ các dòng vượt nhu cầu. BE kiểm tổng cuối theo item không vượt purchasedQuantity, gồm cả các dòng không gửi; FE không kết luận tổng hợp lệ từ một trang hoặc chỉ từ các dòng dirty. Không tự tính/sửa tổng allocation hay thay requestedQuantity để làm hợp lệ.

**FE-IC3-014 — Mức sàn đã bàn giao.** Tổng HandoverQuantity đã lập, kể cả WaitingForConfirmation, hạn chế việc giảm phân bổ. GetPaged/GetAllocations không có số đã bàn giao theo demand/vườn; summary chỉ có số theo item nên không đủ suy mức sàn riêng của vườn. FE không suy sai floor từ summary hoặc giả đã precheck đầy đủ. Hiển thị quy tắc rõ, để server kiểm và xử lý lỗi AllocationBelowHandedOverQuantity an toàn; không tự giảm/xóa/điều chỉnh handover hoặc allocation khác.

**FE-IC3-015 — Bản nháp xuyên trang.** Dirty allocation rows giữ bằng demandId và snapshot gốc qua filter/paging; thay đổi bộ lọc không được gửi, xóa hoặc thay đổi giá trị draft âm thầm. Review liệt kê toàn bộ dòng sẽ gửi, gồm dòng không còn trên trang hiện tại. Vượt100 dòng được chọn phải báo rõ và yêu cầu người dùng quyết định phạm vi; không auto split/evict hoặc gọi nhiều PUT như một giao dịch. Mọi trao đổi allocation cần atomic ở một patch không bị chia ngầm.

**FE-IC3-016 — Snapshot trước review.** Trước review patch, đọc campaign mới và xác minh các demandId cần sửa bằng GET có thật/filtered paging. Không có GET demand-by-id; phải kiểm exact ID trong kết quả hợp lệ, không chọn dòng đầu theo item/vườn rồi gắn token/ID khác. Kiểm version campaign trước/sau tập reads để tránh ghép snapshot khác nhau. Record mất/không còn active hoặc trạng thái thay đổi thì giải thích và giữ draft để người dùng chọn, không POST/PUT tự động.

### Độ chính xác, review và concurrency

**FE-IC3-017 — Decimal.** unitPrice VND trong0..9999999999999999.99, tối đa2 số lẻ có nghĩa. purchasedQuantity/allocatedQuantity trong0..99999999999999.9999, tối đa4 số lẻ có nghĩa. Raw text dùng separator locale, không grouping/exponent/mơ hồ. Validate bounds/scale bằng biểu diễn decimal chuẩn trước Number; so canonical decimal sau number→JSON; mất giá trị thì chặn và giải thích, không làm tròn ngầm/gửi chuỗi. Quantity0 của giai đoạn3 không làm nới register/update demand giai đoạn2 vốn phải>0.

**FE-IC3-018 — Hiển thị và giới hạn response.** Giá hiển thị VND với tối đa2 số lẻ, quantity tối đa4; giữ giá0 và giá trị null riêng, không CurrencyPipe mặc định0fraction che số lẻ VND. JSON number đã parse từ BE không khôi phục decimal gốc; không hứa chính xác toàn miền SQL decimal hoặc dùng số hiển thị đã format để suy tổng/round-trip proof. Không tính q×giá/tổng tiền/giá vốn trong giai đoạn này.

**FE-IC3-019 — Review và pending.** Review là snapshot bất biến của đúng payload và row IDs đã validate; thay input làm review cũ hết hiệu lực. Người dùng xác nhận riêng trước mỗi confirm-purchase/patch. Một write tại một thời điểm, cả handler và controls chống double click; khóa chỉnh/reorder dữ liệu pending. Validation items[index]/allocations[index] map theo thứ tự snapshot đã gửi, không theo trang/order mới.

**FE-IC3-020 — Token và409.** ExpectedVersion là opaque campaign token đã review. Không decode/tạo/sửa token, dùng demand/inventory token thay thế hoặc GET ngầm ngay trước gửi để đổi token sau lưng người dùng.409 giữ nguyên draft/reason/token gốc, GET latest vào vùng so sánh riêng; hiển thị các dòng/status đã đổi và cho người dùng chủ động chấp nhận version mới rồi review lại. Không tự replay, kể cả sau auth refresh-once đã có. Version format sai400 không giả thành stale409.

**FE-IC3-021 — Đã ghi và reload lỗi.** Sau200body rỗng, trạng thái “đã lưu, chờ tải lại” tách khỏi write failure. Chỉ retry GET khi reload lỗi, không gửi command thành công lần nữa. Sau confirm-purchase chỉ mở bước tiếp theo khi detail/items/summary/allocations liên quan đã xác minh; sau allocation tải lại summary và các rows liên quan. Không giả số cũ là đã đồng bộ hoặc nói rollback vì GET fail.

**FE-IC3-022 — Kết quả chưa rõ.** Network/timeout/5xx/mất response không được auto retry write. Confirm-purchase tra detail/items để đối chiếu Purchased và các giá trị thực; allocation tra version/summary/exact demands liên quan. Không suy “chưa ghi” chỉ vì một GET chưa thấy thay đổi, hoặc gắn thành công của request mình chỉ vì số liệu trùng. Khi chưa xác minh được vẫn giữ outcome-unknown, chỉ quyết định gửi lại sau thông báo và review chủ động. Không hứa exactly-once/idempotency hoặc dùng supplierReference/reason làm idempotency key.

**FE-IC3-023 — Lỗi an toàn.** Lỗi theo generated error codes/HTTP semantics, traceId giữ nếu có; không dùng title/detail/message BE làm UI text.400 map fields/index theo snapshot; field rỗng/lạ/model binding lên form.404 không làm mất draft;403 giữ auth UX hiện hữu;409 theo020;429 giữ Retry-After0 và cooldown hiện hữu;5xx/network giữ global ownership và outcome notice, không toast lặp. Chỉ diễn giải mã có thật trong catalog, mã lạ fallback an toàn.

**FE-IC3-024 — Lifecycle và draft.** Mọi read/write/comparison/toast gắn mounted record, generation, session epoch và role. Kết quả về sau đóng/rời/đổi campaign/logout/đổi identity không cập nhật UI, điều hướng hoặc thông báo của phiên mới. Dữ liệu phiên cũ bị che đồng bộ; draft memory không tự phục hồi/gửi cho tài khoản khác. Điều hướng/đóng/refresh bỏ draft cần xác nhận dịch được; beforeunload theo browser native khi dirty/pending/unknown, có teardown. Không dùng timer/render hacks vá zoneless.

**FE-IC3-025 — i18n, a11y và hồi quy.** Labels/status/validation/review/trace/aria đầy đủ vi và English fallback theo catalog hiện tại. Kiểm responsive320/375/1280,light/dark,keyboard/focus, native link một Tab stop, loading/error/empty và cập nhật signal trên browser thật. Reuse nền PrimeNG21/OnPush/reactive forms hiện hữu. Không nâng package hoặc đổi shell/theme/auth để hoàn thành phần này. Source/test giai đoạn1–2 được hồi quy; full regression FAIL không được đổi thành PASS bằng focused tests.

## 5. Contract chi tiết cần giữ

- ConfirmPurchaseInput: expectedVersion + items[]; PurchaseItemInput: campaignItemId,purchasedQuantity,unitPrice,supplierReference,expectedDeliveryDate. Version base64 string vận chuyển nhưng BE kiểm đúng8bytes; FE giữ nguyên chuỗi đã nhận.
- SetAllocationsInput: expectedVersion,reason,allocations[]; AllocationInput: demandId,allocatedQuantity. Không thêm requestedQuantity/version riêng vào entry.
- Mọi list items + metadata pageNumber/pageSize/totalCount/totalPages/hasPreviousPage/hasNextPage. Default BE20 không bắt FE dùng20; UI kế thừa12/25/50. Không clamp input sai/overflow offset hoặc bỏ qua metadata bất nhất khi tải đủ snapshot.
- Demands/allocations chỉ active requestedQuantity>0,sortIdASC; summary/items theoIdASC. Status/Mode/SearchTerm/TargetOrchardId không phải mọi endpoint đều hỗ trợ dù kiểu params dùng chung rộng.
- Summary không kèm giá và không có mức handed-over theo demand. Tên vườn/mã vườn nằm trong InputDemandDto; tên vật tư/đơn vị phải nối từ nguồn item có thật. Nếu thiếu dữ liệu cần thiết thì ghi contract gap, không thêm field tay.
- API trả lỗi state/aggregate theo BE; không tự chuyển mọi400 thành409 hoặc mọi404 thành chưa đăng ký. Không triển khai rule rollback/transaction FE thay BE.

## 6. Tiêu chí nghiệm thu đề xuất — chưa tick

- [ ] AC1: Năm operations/role/filter/metadata/ID mapping đúng001–005; Owner/Admin không gọi command HTX.
- [ ] AC2: Chốt đủ mọi items, snapshot nhất quán, đúng ngày server, required fields/zero và không chốt lặp theo006–011.
- [ ] AC3: Allocation patch giữ omitted/null/zero riêng, đúng campaign version/reason, xuyên trang và không tự đặt cap theo requested theo012–016.
- [ ] AC4: VND/decimal/round-trip/display theo017–018; không tính tổng tiền hoặc mở WAC.
- [ ] AC5: Review, pending, stable index errors, stale409, unknown outcome và reload sau thành công đúng019–024; không auto retry/replay.
- [ ] AC6: i18n/keyboard/mobile/light-dark/browser thật và kiểm thử hồi quy theo025.
- [ ] AC7: Build0warning,lint/format/types/api-check/licenses/scripts/full tests; coverage business logic mới>=80%, behavioral RED→restore→GREEN, evidence create-only. Navigator/người nghiệm thu đánh giá; UNVERIFIED/FAIL không đủ tick.

## 7. Ma trận kiểm chứng phải đưa vào execution plan sau approval

| Nhóm                | Ca bắt buộc / mutation hành vi                                                                                                                                                                                                            |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Quyền/đọc           | HTX/owner/Admin/anonymous, metadata khác item count, filter subset, null/0, lỗi vùng độc lập; phá role/filter/ID join phải đỏ                                                                                                             |
| Ngày/snapshot       | Ngày hôm nay/ngày mai theo server, storedOpen nhưng effectiveClosed, Purchased/Draft, items nhiều trang/thiếu/trùng/mixed version/>100; bỏ all-items hoặc so ngày sai phải đỏ                                                             |
| Chốt mua            | Giá0/số mua0 nhưng đủ supplier/date, mua hơn/kém nhu cầu, mixed item auto-allocation; payload đủ IDs và đúng campaign token; không POST lần hai khi GET fail                                                                              |
| Allocation          | Omit giữ cũ,0 rõ,blank không0, vượt requested vẫn qua local validation nhưng cần review, vượt tổng mua do dòng không gửi bị BE chặn, floor đã bàn giao, chọn nhiều trang/100 limit; dùng demand token hoặc gửi chỉ trang hiện tại phải đỏ |
| Decimal             | vi/en,2/4digits,meaningful trailing zero,bounds,0 khácnull,9007199254740993 và giá trị round-trip mất chính xác bị chặn; bỏ check/rounding phải đỏ                                                                                        |
| Concurrency/outcome | Hai tab409, giữ draft/token gốc, record mất, GET latest lỗi, network sau commit,200rỗng rồi GETfail; auto replay/token replacement phải đỏ                                                                                                |
| Lifecycle/UI        | Đổi record/role/epoch/destroy khi pending và i18n chậm, leave confirm, keyboard/dialog/focus/links/light-dark/mobile; bỏ ownership/aria/i18n phải đỏ                                                                                      |

Mutation đúng file production đang chạy test, không phá provider chép trong spec. Không phục vụ source mutation qua dev server của người dùng; harness nếu cần phải là bản sao thật, không links vào repo, có kiểm hash/restore và cleanup vùng sở hữu. Compile failure/timeout không tính behavioral RED. Không sửa BE để dựng bằng chứng.

## 8. Rủi ro, phụ thuộc và cổng tiếp theo

1. Revision1 đã APPROVED qua lời “duyệt nhé” của người dùng ngày2026-11-12, gồm P1–P5 và25SHALL. Quyền soạn DRAFT đã được bổ sung bằng approval yêu cầu; chưa có approval execution plan/implementation. AC vẫn chưa nghiệm thu.
2. VND/precision ởP1/P2 được trình để áp cho giá chốt; không tự coi lựa chọn giá ước tính là nghiệm thu giá chốt/WAC. Chưa mở SPEC giá vốn giai đoạn5.
3. Latest full regression của delta login còn FAIL: log24 tại `.sdd/evidence/login-identifier-compatibility/` có1937pass/32fail trên1969 (matchMedia/cleanup boundary/pagination); full coverage log18 có1960pass/9fail. Chưa kết luận nguyên nhân do baseline hay delta; không tăng timeout/sửa test ngoài scope hoặc gọi feature mới đủ nghiệm thu khi gate chưa đạt.
4. Phase3 chưa có runtime hai role,SQL/concurrency/rollback/date/mapping fixtures được kiểm qua FE. Login tương thích identifier đã có source nhưng browser login thật chưa được chứng minh. Build/types/generated client không thay deployment/HTTP proof.
5. Summary/version có thể đổi do demand,allocation,delivery,handover; nhiều GET không là snapshot database chung. Version envelope phát hiện thay đổi để yêu cầu reload, không bảo đảm transaction read ở FE. BE write/version check vẫn quyết định cuối.
6. GET demand/allocation chưa có handover floor theo vườn/demand; thiếu này được giải quyết bằng server validation và thông báo, không phát sinh endpoint/DTO fake. Nếu yêu cầu UX bắt buộc precheck floor chính xác thì phải yêu cầu BE bổ sung contract trước code phần đó.
7. GAP-01/GAP-07/Q12 chưa có nguồn gốc đối chiếu trực tiếp. SPEC này không chứng nhận hoàn tất toàn FE-01, payment hoặc financial accounting.
8. Sau approval SPEC mới lập execution plan với exact files/packages/config/validation/UI design và được duyệt trước code. Không có issue/Navigator giả; giữ ngoại lệ đã cấp. Agent không tick AC/DoD/DONE.

Lịch sử:

- 2026-11-12: Người dùng yêu cầu “tiếp tục triển khai”; agent khảo sát phần tiếp theo theo roadmap, chưa sửa application.
- 2026-11-12: Người dùng trả lời “Cho phép soạn SPEC giai đoạn 3”; tạo DRAFT revision1 này từ nguồn§2. Chưa có approval SPEC hoặc execution plan.

- 2026-11-12: Người dùng trả lời “duyệt nhé” sau khi trình SPEC revision1; ghi nhận APPROVED và P1–P5, giữ nguyên25SHALL và các AC chưa tick. Bước tiếp theo là lập execution plan, chưa viết code.
