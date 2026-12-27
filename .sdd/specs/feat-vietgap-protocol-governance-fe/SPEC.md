# SPEC — Quản trị Quy trình VietGAP cấp HTX và kiểm soát thực thi 3 cấp

## VietGAP #99 · Bổ sung 1B · VG-01

**Status:** APPROVED · Người dùng duyệt triển khai VietGAP 1B, cho phép FE thực hiện trước khi có issue và trực tiếp giao cập nhật SPEC FE. Đây là phê duyệt triển khai thiết kế, chưa nghiệm thu.

- HTX tiếp tục dùng danh sách, chi tiết và editor hiện có. Tách lưu nháp và phát hành ở chế độ 1B. Nháp sửa đổi mở bằng ID mới từ API. Phạm vi gồm toàn bộ vườn có giống hoặc danh sách chỉ định, hạn theo ngày lịch, ngày rà soát riêng và vườn loại có lý do. Dùng canRevise và quyền từ BE.
- Trước phát hành, gọi preview với cùng dữ liệu đề xuất và rowVersion. Hiện vườn giữ, thay, loại, chuẩn bị, phiên bản trước/sau, vụ liên quan và xung đột. Yêu cầu preview mới khi sửa payload hoặc đổi ngữ cảnh. Chặn gửi kép và bỏ phản hồi cũ. Với 409, giữ dữ liệu hợp lệ và xem lại tác động; không retry ghi tự động.
- Owner chỉ đọc bản giao và lịch sử được phép theo orchardId, gồm bản tương lai và bản đã ghim. Hiện nguồn tiếp nhận riêng với áp kế hoạch. UI dựa vào canSelectForNewSeason từ BE để tạo hoặc đổi thiết lập vụ. Giữ GBR-12, một chủ tối đa một vườn.
- Sinh lại client từ OpenAPI BE đã đối chiếu SHA-256. BE tương thích lên trước, FE lên sau và chỉ bật phát hành 1B sau đối soát dữ liệu. Giữ trạng thái tải/rỗng/lỗi/quyền, responsive, khả năng dùng bàn phím và i18n Việt/Anh.

## VietGAP #99 · Bổ sung ngày 21/12/2026 · VG-01

**Phạm vi được người dùng duyệt** — Thiết kế UC045–048 và hợp đồng 1A theo hồ sơ Navigator 20261221-r1, mục A–E. Người dùng chốt “chốt, thực hiện đi” trong phiên 21/12/2026, ghi nhận lúc 20:37 +07:00. Mô hình áp dụng là một HTX trên một database, mỗi chủ tối đa một vườn theo GBR-12. Không mở quyền xuyên HTX.

### Điều chỉnh FE-VG-01/03/04/09

Các yêu cầu dưới đây ưu tiên hơn cách chọn theo Published, isCurrent hay hash lịch sử trong bản 05/12. Giữ FE-VG-05–08, phân quyền xác thực hiện có và các điều kiện nghiệm thu còn mở.

- Chỉ đại diện HTX quản trị và phát hành. Owner xem, xác nhận đúng vườn và áp cho vụ của mình. Worker không có quyền quản trị. Giữ route quản trị dùng chung trang catalogs, không tạo editor thứ hai. Menu và guard hỗ trợ UX, BE kiểm quyền.
- Chỉ sinh client từ OpenAPI mới đã công bố và đối chiếu SHA-256 với changelog. Owner gửi orchardId cho list, current, detail kể cả bản ghim và versions. POST acknowledge-adoption vẫn dùng memberOrchardId. Không truyền actor. HTX không tự chọn vườn đầu tiên khi kết quả mơ hồ.
- Tạo mới chỉ chọn khi GET current cho đúng giống và vườn trả canSelectForNewSeason === true. Thiếu cờ thì khóa chọn mới và cho tải lại. Không suy từ đồng hồ trình duyệt, Published, số version hay vị trí trong danh sách. Bản tương lai chỉ xem trước nếu được giao. Cho xem bản đã ghim dù cờ chọn mới false.
- Khi sửa, đọc đúng baselineLifecycleId. Chỉ đổi tên không yêu cầu chọn lại. Đổi baseline phải bỏ stage phụ thuộc và yêu cầu chọn lại. Sau lỗi 409 tải lại trạng thái và rowVersion theo thao tác, giữ dữ liệu nhập hợp lệ. Không tự retry ghi, tự chuyển pin hoặc yêu cầu xóa hồ sơ để qua khóa. Loại phản hồi trễ khi đổi tài khoản, vườn hoặc giống.
- Kiểm thử trước, đúng và sau 00:00 VN, worker trễ, bản ghim V1 khi V2 hiện hành, 404 ngoài quyền, 403 sai vai trò, 409 CropSeason.ProtocolNotEffective, CropSeason.ProtocolNotPublished, CropSeason.ProtocolScopeExcluded, VarietyLifecycle.ScopeConflict và Common.ConcurrencyConflict. Kiểm một lần gửi khi double click, lỗi theo field, không hiện dữ liệu của vườn khác.
- Đích 1B tách lưu nháp, xem tác động, phát hành, hiệu lực theo vườn và nguồn xác nhận. V2 chỉ thay A không loại B. Quy trình, tiếp nhận, hoàn thành công việc và giấy chứng nhận là các thông tin riêng. Không khẳng định đạt chứng nhận hoặc tự mở lô bị giữ từ trạng thái quy trình.

**Hiệu lực tài liệu** — Bổ sung này ưu tiên trong phạm vi nêu trên. Giữ nguyên các điều khoản khác và lịch sử duyệt bên dưới. Các dấu kiểm cũ không nghiệm thu thay đổi mới. 1B chỉ chốt hướng thiết kế, chưa cho phép migration hoặc triển khai. Các đợt sau chỉ nêu ranh giới nghiệp vụ.

---

- **Status:** APPROVED
- **Ngày:** 2026-12-05
- **Quyết định 05/12/2026:** Navigator duyệt SPEC FE cho #99 theo yêu cầu tiếp tục sau khi Sol gọi thành công cả hai MCP. Quy trình mới dùng VietGAP 2026. PHI tính tại ngày hái thực tế và HTX không được duyệt rút ngắn PHI. Các tiêu chí phụ thuộc quyết định an toàn của BE vẫn chờ hợp đồng và bằng chứng runtime.
- **Issue:** [HQSCare Web #99](https://github.com/hhh10234/hqscare-web/issues/99)
- **Phân loại:** CORE cho thay đổi quyền theo role và ngữ cảnh vườn. Dùng nền auth FE hiện hành.
- **Estimate:** XL, confidence Medium. Cần phân đợt trước khi duyệt plan. Thời gian chờ duyệt, MCP và môi trường BE tính riêng.

## Phạm vi

Đại diện HTX quản trị quy trình, tiếp nhận phản hồi, duyệt ngoại lệ và theo dõi tuân thủ kỹ thuật. Chủ vườn xem và xác nhận quy trình áp dụng, chọn quy trình khi tạo mùa vụ và theo dõi nghĩa vụ chăm sóc. Cập nhật danh mục vật tư, cảnh báo PHI và các bề mặt điều phối đã nêu trong yêu cầu.

Ngoài phạm vi gồm sửa BE, thay cơ chế đăng nhập/refresh, mở quyền giữa các HTX, hiển thị tài chính hoặc tồn kho riêng của hộ trong báo cáo, và triển khai nghiệp vụ khác phát sinh khi sync schema.

## Hợp đồng và nguồn

- Nguồn người dùng chỉ định là `D:\HQSCare_Server\src\Api\openapi.json`, đối chiếu cùng `API-CHANGELOG.md`. Tệp đo được 4.243.140 byte, SHA-256 `33EACF6A3EFC34327E8F31231FE34018EE65334CB97E5E99FA3D604D639F5FB6`, 265 operation, 130 operation có đối tượng `requestBody` và cả 130 đều có `required: true`. Số 129 trong handoff lệch 1. Dùng byte và SHA-256 đã chỉ định làm định danh nguồn.
- Schema và changelog đang có thay đổi trong checkout BE. Commit gần nhất chạm schema là `b97ba3e04bbbaae3782248c2fec63e78d778e066`, không gán hash file hiện tại cho commit này. Plan ghi provenance của bản local theo chỉ định, rồi kiểm lại hash tại thời điểm sync.
- Mục VietGAP ở phần Chưa phát hành của changelog liệt kê `PhiStatus`, `HasPhiViolation` và các chi tiết khác. Trong schema đúng hash ở trên, HarvestRecordDto, RecordHarvestResponseDto và DeliveryLotDetailDto chỉ có `hasPhiWarning` và `phiWarningDetails` cho PHI. Hiển thị cảnh báo khi cờ bật, kể cả khi chi tiết trống. Cờ tắt hoặc chi tiết trống không xác nhận lô đạt. Quyết định đạt/vi phạm/chờ xác minh, mở giao lô và xác định ngoại lệ rút PHI cần hợp đồng BE. Giữ các tiêu chí này mở trong plan. Trạng thái runtime của các thao tác chưa được xác minh.
- Nguồn nghiệp vụ: UC-045–051, UC-058, UC-067, UC-079, UC-028/029, UC-088/089 và GBR-77, 79, 119–125. [TCVN 11892-1:2026](https://files.thuvienphapluat.vn/uploads/DOC2HTM/TC_922472.htm), §5.2.6.1 về PHI, §5.1.3 về nhật ký và lưu hồ sơ, §5.1.4 về truy xuất và xử lý sản phẩm. Hash trên nhận diện hợp đồng cũ. Sau merge FE, đối chiếu bản hợp đồng BE đã công bố trước khi sync các thay đổi bên dưới.

## Yêu cầu và nghiệm thu

- [x] **FE-VG-01 — Sync trước tính năng.** Bước triển khai đầu tiên là regenerate toàn bộ bằng pipeline hiện hành từ nguồn đã ghim. Sửa các consumer bị breaking trước khi làm màn hình. Xuất bằng chứng SHA đầy đủ, drift, typecheck, lint và production build. Client/type API lấy từ generator.
- [x] **FE-VG-02 — Danh mục vật tư.** Form, bảng và chi tiết dùng các trường `registrationCode`, `activeIngredient`, `vietGapPermittedStatus`, `preHarvestIntervalDays`, `reEntryIntervalHours`, `usageRestrictionNote`. Hiển thị đủ ba trạng thái bằng nhãn, giữ giá trị 0 hợp lệ và kiểm ngưỡng không âm. Bộ chọn mặc định của CareAction dùng `defaultInputProductId` từ danh mục chuẩn, bỏ mapping sang inventory item. Hiển thị tên/mã/trạng thái/PHI/liều lượng mặc định khi có, khóa vật tư bị cấm và xử lý `VarietyLifecycle.ProhibitedInputProduct`. PHI lấy theo nhãn/quy định đúng vật tư, cây và mục đích sử dụng. REI áp dụng cho người quay lại vườn. Phân biệt giá trị 0 có căn cứ với thiếu dữ liệu.
- [x] **FE-VG-03 — Quản trị HTX.** Đại diện HTX xem danh sách quy trình và lọc giống/trạng thái, thấy phiên bản, chuẩn, phạm vi và tỷ lệ tiếp nhận. Form POST/PUT có mã/tên/ngày hiệu lực/chuẩn/tham chiếu kỹ thuật, phạm vi toàn bộ vườn cùng giống hoặc danh sách vườn chỉ định, nháp hoặc phát hành, chức danh/chứng chỉ phê duyệt khi phát hành, lý do/tóm tắt thay đổi. Giữ cấu trúc lifecycle stage, seasonal stage và care action. Bổ sung tham chiếu điều khoản, số ngày giai đoạn, mức bắt buộc, mã tiêu chí, mặc định dung sai 3 ngày và cấu hình vật tư/liều lượng/thời hạn trước thu hoạch. Chi tiết hiển thị người phê duyệt và bảng vườn tiếp nhận, các mốc phân phối/xác nhận và mùa vụ áp dụng đầu tiên. Quy trình phát hành mới ghi TCVN 11892-1:2026 và điều khoản bản 2026. Khi xem phiên bản cũ, hiển thị phiên bản chuẩn đã lưu. Mốc sinh trưởng lấy từ tài liệu kỹ thuật của cây, ghi rõ nguồn và mục/trang.
- [x] **FE-VG-04 — Chủ vườn.** Cổng chủ vườn có danh sách, hiện hành, chi tiết và lịch sử bản áp dụng. Chỉ dùng `orchardId` ở operation hỗ trợ. Khi vườn đang `PendingAcknowledgment`, gọi POST acknowledge với `memberOrchardId` đã đối chiếu đúng ngữ cảnh. Sau thành công, cập nhật trạng thái từ BE. Cổng chủ vườn không có hành động tạo/phát hành/duyệt ngoại lệ. Khi tạo mùa vụ, bộ chọn chỉ hiển thị quy trình Published áp dụng cho vườn, xử lý `CropSeason.ProtocolNotPublished` và `CropSeason.ProtocolScopeExcluded`.
- [x] **FE-VG-05 — Nghĩa vụ và điều chỉnh.** Kế hoạch chăm sóc hiển thị ba mức bắt buộc/khuyến nghị/tham khảo, khung hạn, người phụ trách và đủ trạng thái tuân thủ từ `ExpectedCareDto`. Khi BE trả 409 `CropSeason.UnresolvedMandatoryObligations`, giữ trạng thái hiện tại và giải thích điều kiện mở chặn. Hiển thị phân loại lệch chuẩn, trạng thái tự duyệt/chờ HTX/đã duyệt/từ chối và dữ liệu quyết định từ BE. Điều chỉnh chờ duyệt giữ lịch gốc cho đến khi BE xác nhận hiệu lực. Áp dụng cho cả ba mức: từ chối đề xuất rút ngắn PHI, kể cả khi đổi ngày/vật tư tạo ra lịch hái sớm hơn ngày an toàn. Hiển thị lý do BE trả về và giữ nguyên lịch gốc.
- [x] **FE-VG-06 — Hàng đợi ngoại lệ.** Đại diện HTX lọc trạng thái/giống/vườn và phân trang. So sánh snapshot/quy tắc chuẩn với nội dung đề xuất, ngày/chu kỳ mới, lý do, tên vườn/chủ vườn. Gửi Approve hoặc Reject cùng ghi chú và mã chứng chỉ qua endpoint review. Đồng bộ danh sách và giữ lỗi tại ngữ cảnh thao tác nếu BE từ chối. HTX không được duyệt ngoại lệ để rút ngắn PHI. Với yêu cầu cũ đang chờ, chỉ cho từ chối khi BE xác định vi phạm. Nếu điều kiện an toàn thay đổi giữa lúc mở và gửi, hiển thị lỗi BE và tải lại bản ghi.
- [x] **FE-VG-07 — PHI.** Khi `hasPhiWarning` bật, hiển thị cảnh báo nổi bật có nhãn và nội dung `phiWarningDetails` nếu có trên kết quả ghi thu hoạch, phiếu/danh sách thu hoạch và chi tiết lô giao. Với cờ bật và chi tiết null, vẫn hiển thị nhãn cảnh báo. Đánh giá tại ngày hái thực tế theo ngày nghiệp vụ Việt Nam. Ngày sớm nhất đủ PHI là mốc muộn nhất trong các ngày thực dùng thuốc cộng PHI áp dụng của từng lần trên nguồn lô, tính cả ngày vừa đủ. Thu hoạch đã xảy ra vẫn ghi nhận. Hiển thị giữ lô khi vi phạm, chờ xác minh khi thiếu bằng chứng và chỉ mở giao/nhận đạt theo quyết định BE. Xem cùng kết quả ở phiếu hái, lô giao và màn hình kiểm chất lượng. Ngày giao muộn hơn, thời điểm nghiệm thu và việc bấm xác nhận cảnh báo đều không giải phóng lô. Hai trường cảnh báo hiện tại chưa phân biệt được ba trường hợp; FE chờ hợp đồng BE cho các hành động phụ thuộc.
- [ ] **FE-VG-08 — Điều phối và báo cáo.** Dashboard HTX hiển thị sáu chỉ số `protocolGovernance` và liên kết Quy trình, Ngoại lệ, Báo cáo. Báo cáo có bộ lọc hợp đồng và mặc định lookahead 7 ngày, KPI cùng các bảng vườn, nghĩa vụ sắp tới/quá hạn, tiếp nhận, lệch chuẩn và PHI. Hỗ trợ drill-down vườn theo endpoint và đánh dấu quá hạn bằng nhãn có nghĩa. Chỉ render dữ liệu kỹ thuật và tuân thủ theo phạm vi HTX. Đặt tên KPI là tỷ lệ hoàn thành nghĩa vụ chăm sóc bắt buộc của HTX. Tiếp nhận quy trình và hoàn thành công việc là chỉ số vận hành. Chứng nhận và đánh giá nội bộ có hồ sơ riêng. Hồ sơ nguồn phục vụ truy xuất VietGAP 2026 cần lưu tối thiểu 24 tháng từ ngày thu hoạch hoặc lâu hơn khi có yêu cầu.
- [x] **FE-VG-09 — Trạng thái và quyền.** Menu, guard và hành động theo đúng hai vai trò. Kiểm direct URL, 403, đổi vườn và phản hồi đến trễ. Mỗi trang có loading, empty, error; form map `ProblemDetails.errorCode` và `validationErrors` theo rule repo. Giữ i18n vi/en, nhãn đọc được và kiểm trình duyệt thật theo role.

## Đề xuất phân đợt

1. Sync client toàn bộ và sửa breaking. Đóng cổng API drift, TypeScript, lint, build trước khi mở UI mới.
2. Danh mục vật tư, cổng HTX và cổng Chủ vườn cho quy trình, tiếp nhận và chọn khi tạo mùa vụ.
3. Nghĩa vụ chăm sóc, luồng ngoại lệ và cảnh báo PHI.
4. Dashboard, báo cáo, drill-down và hồi quy xuyên luồng hai vai trò.

## Kiểm chứng và điều kiện mở vòng triển khai

- Đã đồng bộ PR #100 vào worktree của #99 bằng pull --ff-only. Baseline develop: d8ff22a8cd1d7d87f8c8f739eb2c4cf9c2fe47a7. Preflight trong phiên GPT-6.2-Sol đã đạt ngày 05/12/2026. `chrome-devtools.list_pages` trả một tab cô lập. `primeng.get_component_props` với `Badge` trả metadata, gồm `value: InputSignal<string | number>`.
- Ca PHI: nhiều lần dùng có ngày an toàn khác nhau, ngày hái vừa đủ hoặc sớm một ngày nhưng giao muộn, sự kiện dùng trước ngày hái được nghiệm thu sau đó, lô thiếu phiếu hái và bằng chứng thay thế, yêu cầu cũ xin rút PHI, tự duyệt trong dung sai và gọi duyệt trực tiếp. Đối chiếu trạng thái thu hoạch, giao lô, kiểm lô và báo cáo theo cùng kết quả BE.

- GPT-6.2-Sol lập plan bằng `/start-task` cho #99. Navigator review và chụp snapshot thành công trước khi duyệt execution plan.
- Repo FE chính đang có thay đổi từ công việc khác. Plan xác định baseline cách ly và đối chiếu `CONSTITUTION.md` hiện khác BE. Khác biệt đã thấy nằm ở ngoại lệ bootstrap Worker và phân loại actor ICurrentUser. Giữ thay đổi đang có và giữ luồng Worker ngoài phạm vi. Xác minh baseline phù hợp trước khi phát sinh diff triển khai.
- Test FE theo các tiêu chí trên: role và tenant, request/response với API mock, form validation, xử lý 409 và lỗi PHI, regression theo từng nhóm. Chạy test, kiểm trình duyệt, causal mutation có phục hồi theo rule repo. Báo riêng bằng chứng mock và BE thật. Chỉ Navigator nghiệm thu.

Nghiệm thu kỹ thuật ngày 06/12/2026. Phần giao diện, báo cáo và KPI của FE-VG-08 đã đạt. Dấu kiểm của toàn tiêu chí còn chờ hồ sơ lưu trữ và thử khôi phục của DBA/vận hành. [Đối chiếu AC và bằng chứng](../../evidence/vietgap-protocol-governance-fe/N13-nghiem-thu-ky-thuat.md)
