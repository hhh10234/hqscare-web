# SPEC — FE-01 giai đoạn 2: Đợt mua và nhu cầu vật tư

- **Status:** APPROVED — revision 1, người dùng duyệt trực tiếp trong chat bằng “duyệt” ngày 2026-11-10. Execution plan revision 1 sau đó được người dùng duyệt và yêu cầu triển khai ngày 2026-11-12; chưa nghiệm thu runtime hoặc AC.
- **Ngày:** 2026-11-10.
- **Người soạn:** agent FE, theo ngoại lệ người dùng cấp trong chat bằng “oke làm đi”, trả lời đề nghị soạn dự thảo SPEC giai đoạn 2. Quyền này áp dụng tài liệu này; không sửa quy tắc, SPEC khác hoặc tự đặt APPROVED.
- **Người duyệt:** người dùng trực tiếp, đã duyệt toàn bộ revision 1 bằng “duyệt” sau khi được trình bản SPEC. Giữ ngoại lệ issue/Navigator/snapshot đã được cấp cho FE-01; không giả lập Navigator review hoặc nghiệm thu.
- **Nguồn:** handoff FE-01, changelog BE, OpenAPI đã chọn và source BE chỉ đọc ở §2. Các lựa chọn đã được người dùng chốt riêng nằm tại §3.
- **Liên quan:** plan `.sdd/plans/2026-11-10-fe01-frontend.md`; ADR-FE-002 (client sinh), ADR-FE-004 (registry), ADR-FE-006/SPEC auth hiện hành (tái sử dụng), ADR-FE-007/008 và `.rules/i18n.md` hiện hành.

Các từ SHALL dưới đây là yêu cầu revision 1 đã được người dùng duyệt; chỉ triển khai sau khi execution plan tương ứng được duyệt. Approval SPEC không đồng nghĩa approval implementation, quyền Git hoặc nghiệm thu runtime.

## 1. Mục tiêu và phạm vi

Đại diện HTX xem, tạo và công bố đợt mua vật tư; chủ vườn xem đợt khả dụng và đăng ký, sửa, rút nhu cầu của vườn mình trước hạn. Người dùng phải phân biệt rõ giá ước tính, lượng chào bán và lượng đã đăng ký; thao tác dựa trên trạng thái và phiên bản do BE trả.

Trong phạm vi:

- Danh sách/chi tiết đợt mua và danh sách vật tư của đợt.
- HTX tạo Draft có 1–100 dòng vật tư và publish Draft thành Open.
- Owner xem nhu cầu của mình, đăng ký từng vật tư, sửa số lượng có lý do, rút có xác nhận và lý do, đăng ký lại trước hạn.
- Chọn vật tư/đơn vị đang hoạt động từ API thật; nhận diện vườn owner qua API theo JWT.
- Giá ước tính VND; chính sách độ chính xác và trạng thái kết quả ghi chưa rõ.
- Phân quyền, validation, lỗi, stale response, concurrency, i18n và tiêu chí nghiệm thu tương ứng.

Ngoài phạm vi:

- Chốt mua, giá chốt thực tế, phân bổ, HTX tổng hợp nhu cầu/summary; các đợt 3 trở đi.
- NCC giao hàng, bàn giao, xác nhận nhận hàng, tồn kho, movements, quy đổi đơn vị hoặc giá vốn/WAC.
- Thanh toán, hóa đơn, VAT/phí, đa tiền tệ, tỷ giá, tổng tiền phải trả hoặc cam kết mua theo giá ước tính.
- Sửa/xóa Draft, sửa vật tư sau tạo, đóng sớm, hủy hoặc Completed: contract không có command cho các việc này.
- Quản trị danh mục vật tư/đơn vị, gán owner cho vườn, đăng ký thay owner, lịch sử nhu cầu đã rút nếu chưa có API.
- Thay auth/refresh/guard protocol, kế thừa role Admin, thay menu policy toàn app hoặc mở rộng quyền BE.

## 2. Nguồn contract và độ tin cậy

OpenAPI FE đã chọn: `openapi/openapi.json`, SHA-256 đầy đủ:

```text
EE1457FAE0813ABB32C6E80315A751AFFB25E690EBD7453F8BB867B3AAE69515
```

Đã đọc/kiểm nguồn tại `.sdd/evidence/fe01-phase2-spec/01-source-survey.txt`, exit0, session `2026-11-10 16:22:24 +07:00`. Log ghi hash thật của schema, handoff/changelog và các file BE tham khảo. Không nhận thời gian/source hash là bằng chứng runtime.

Handoff đính kèm và `../hqscare-server/docs/fe01-api-handoff.md` có cùng hash đã bàn giao; changelog có mục 2026-11-10 trong Chưa phát hành. BE chưa được nghiệm thu SQL/concurrency/rollback/deploy trong đợt bàn giao này. Người dùng báo BE đã sẵn sàng nhưng đó chưa phải kết quả kiểm thử FE.

| Operation                      | Request / response từ schema sinh                                                                       | Quyền và hành vi                                        |
| ------------------------------ | ------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| `InputCampaigns_GetPaged`      | GET `/api/input-campaigns` → `PaginatedListOfCampaignSummaryDto`                                        | Hai role; owner không thấy Draft                        |
| `InputCampaigns_GetById`       | GET `/api/input-campaigns/{id}` → `CampaignDetailDto`                                                   | Theo scope; Draft ngoài quyền trả 404                   |
| `InputCampaigns_GetItemsPaged` | GET `/api/input-campaigns/{campaignId}/items` → `PaginatedListOfCampaignItemDto`                        | Phân trang vật tư của đợt                               |
| `InputCampaigns_Create`        | POST `/api/input-campaigns`, `CreateCampaignInput` → 201 `CoordinationResourceDto` + Location           | HTX; tạo header/items atomic theo handoff               |
| `InputCampaigns_Publish`       | POST `/api/input-campaigns/{campaignId}/publish`, `CampaignVersionInput` → 200 body rỗng                | HTX; expectedVersion của campaign                       |
| `InputDemands_GetMinePaged`    | GET `/api/input-campaigns/{campaignId}/my-demands` → `PaginatedListOfInputDemandDto`                    | Owner; chỉ nhu cầu hoạt động trong scope                |
| `InputDemands_Register`        | POST `/api/input-campaigns/{campaignId}/demands`, `RegisterDemandInput` → 201 `CoordinationResourceDto` | Owner; targetOrchardId/campaignItemId/requestedQuantity |
| `InputDemands_Update`          | PUT `/api/input-campaigns/{campaignId}/demands/{id}`, `UpdateDemandInput` → 200 body rỗng               | Owner; requestedQuantity/reason/expectedVersion         |
| `InputDemands_Withdraw`        | POST `/api/input-campaigns/{campaignId}/demands/{id}/withdraw`, `WithdrawDemandInput` → 200 body rỗng   | Owner; reason/expectedVersion                           |

Lookup dùng lại: `InputProducts_GetPaged/GetById`, `Units_GetPaged`, `OrchardMap_GetMap`. Đây không phải endpoint mới do FE định nghĩa. Model/params/enum lấy từ generator; OpenAPI có required-nullable không có nghĩa FE cho bỏ trống field nghiệp vụ required.

Đối chiếu source BE chỉ đọc bổ sung:

- `CreateCampaignInputValidator`, `CampaignItemInputValidator`, `RegisterDemandInputValidator`, `UpdateDemandInputValidator`, `WithdrawDemandInputValidator` cho giới hạn chuỗi/số/dòng.
- `InputCoordinationCommandService` và `InputCampaign.AddItem/Publish` cho reference Active, QLO, version và hành vi ghi.
- `OrchardMapController`, `GetOrchardMapQueryHandler`, `ZoneRepository.GetOrchardByOwnerIdAsync`, `MemberOrchardConfiguration`: API lấy vườn theo JWT, hiện có filtered unique OwnerId nên tối đa một vườn/owner. Khi chưa có boundary, API vẫn trả metadata vườn. `MemberOrchardsController` chỉ cho HTX; owner không dùng GET member-orchards để tìm vườn.

Các kết luận source chỉ mô tả working tree được đọc, không tự sửa contract hoặc bảo đảm DB deployed đã có unique index. Nếu runtime khác tài liệu/schema, dừng phần ảnh hưởng và gửi yêu cầu BE qua người dùng.

## 3. Quyết định và đề xuất để duyệt

| ID  | Quyết định                                                                                                                                                         | Trạng thái                                                              |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------- |
| Q1  | Giá ước tính dùng VND thống nhất, tối đa 2 số lẻ; không thêm currency vào payload không có trong schema                                                            | Người dùng chốt qua câu trả lời async: “VND thống nhất, tối đa 2 số lẻ” |
| Q2  | Chặn giá/số lượng không giữ nguyên giá trị decimal qua chuyển number/JSON; báo lỗi rõ, không làm tròn ngầm                                                         | Người dùng chốt: “Duyệt chặn giá trị mất chính xác”                     |
| Q3  | Owner dùng vườn do `OrchardMap_GetMap` trả theo JWT; hiển thị tên/mã chỉ đọc; không nhập ID hoặc gọi danh sách HTX                                                 | APPROVED cùng toàn bộ SPEC revision1 qua lời “duyệt”                    |
| Q4  | Không tự lưu draft nhạy cảm vào local/sessionStorage. Giữ draft trong phiên trang, cảnh báo trước rời khi có thay đổi; mất phiên không tự khôi phục/gửi lại        | APPROVED cùng toàn bộ SPEC revision1 qua lời “duyệt”                    |
| Q5  | Có bước xem lại trước create/publish/withdraw; nói rõ chưa có sửa/xóa Draft. Giữ trạng thái Draft không publish được nếu deadline không hợp lệ thay vì tự đổi ngày | APPROVED cùng toàn bộ SPEC revision1 qua lời “duyệt”                    |

Không còn yêu cầu chọn tiền tệ/chính sách số chờ trả lời. Q3–Q5 đã được duyệt cùng toàn bộ revision1. Giai đoạn 2 chỉ mở cổng SPEC cho giá ước tính; SPEC tiền chốt mua/giá vốn của các giai đoạn sau vẫn cần riêng.

## 4. Vai trò và trạng thái

| Hành vi                                  | CooperativeRepresentative     | OrchardOwner                                               |
| ---------------------------------------- | ----------------------------- | ---------------------------------------------------------- |
| List/detail/items                        | Được trong scope BE           | Được trong scope BE, không Draft                           |
| Tạo Draft/publish                        | Được                          | Không được                                                 |
| Đọc my-demands, register/update/withdraw | Không có quyền làm thay owner | Được với vườn/nhu cầu của chính mình và điều kiện thời hạn |

Campaign enum: Draft → Open → RegistrationClosed → Purchased. Có cả `storedStatus` và `effectiveStatus`; list filter Status dựa effectiveStatus. GET không ghi trạng thái. Quyền đăng ký/sửa/rút yêu cầu Open và ngày VN hiện tại không vượt deadline. Publish yêu cầu Draft có items và deadline **sau** ngày VN hiện tại; đúng ngày deadline vẫn không được publish nhưng owner của đợt đã Open vẫn đăng ký trong ngày đó.

## 5. Yêu cầu chuẩn tắc

### Đọc dữ liệu và quyền

- **FE-IC2-001:** Khi vào chức năng, FE SHALL dùng route/guard với đúng hai role hiện hữu; route tạo/publish và thao tác tương ứng chỉ dành HTX. Role sai SHALL bị chặn cả deep link lẫn handler; backend vẫn là nơi quyết định quyền thật. Không suy quyền Admin hoặc dùng targetOrchardId làm actor.
- **FE-IC2-002:** List SHALL hỗ trợ searchTerm/status/mode/pageNumber/pageSize theo subset handoff có ý nghĩa, giữ sort CreatedAt DESC/Id DESC của BE. Items/my-demands SHALL dùng pagination và filter được operation hỗ trợ. Query trống SHALL omit; query sai SHALL báo lỗi, không clamp hoặc gửi NaN. PageNumber BE bắt đầu1, pageSize1–100 và offset≤int.MaxValue. UI chỉ dùng choices shared đang có, default lựa chọn sẽ ghi trong execution plan.
- **FE-IC2-003:** FE SHALL dùng metadata để hiển thị tổng/phân trang, không lấy items.length làm tổng. Các phần list/detail/items/nhu cầu SHALL có loading/error/empty/retry riêng; request fail không thành empty success. Không suy tổng nhu cầu hoặc lượng chào còn lại từ một trang nhu cầu của owner.
- **FE-IC2-004:** Chi tiết SHALL hiển thị mode, effectiveStatus, deadline, supplierArrangement, notes/deliveryWindowNote khi có và đơn vị/giá ước tính theo từng item. storedStatus SHALL chỉ là dữ liệu bổ sung khi cần giải thích chênh lệch; không hiển thị Open quá hạn như còn nhận đăng ký. Null offeredQuantity SHALL không hiển thị thành0; giá0 SHALL hiển thị0.
- **FE-IC2-005:** Mỗi lần mở thao tác ghi trên campaign đã có, FE SHALL lấy detail mới để làm rõ trạng thái, serverBusinessDate và version trước cho người dùng xem/xác nhận. Lỗi tải SHALL khóa command và có retry đọc. Server từ chối do hết hạn sau thời điểm tải SHALL được hiển thị và refresh; không dựa đồng hồ trình duyệt để bảo đảm được phép ghi.
- **FE-IC2-006:** Khi cần đăng ký nhu cầu, FE SHALL lấy vườn theo API JWT ở Q3, hiển thị tên/mã/status chỉ đọc. Không có vườn với mã NotFoundForOwner SHALL hiện hướng dẫn liên hệ HTX và khóa đăng ký. Vườn Inactive SHALL không đăng ký; lỗi khác/404 khác SHALL là lỗi tải, không giả thành chưa có vườn. Vườn chưa boundary SHALL vẫn dùng được metadata, không bắt vẽ bản đồ để đăng ký. ID từ URL/form SHALL không được thay vườn API trả.

### Tạo và công bố đợt

- **FE-IC2-007:** Create SHALL gửi campaignName/supplierArrangement/date/mode/items theo model sinh. Tên required trim≤200, supplierArrangement required trim≤250; deliveryWindowNote nullable trim≤500, notes nullable trim≤1000. Trường ngày SHALL là lịch hợp lệ YYYY-MM-DD, không chuyển sang UTC timestamp. Chuỗi optional rỗng SHALL gửi null hoặc omit đúng schema, không tạo chuỗi “null”.
- **FE-IC2-008:** Form create SHALL có1–100 dòng, không null và không trùng **inputProductId**, kể cả khác unitId. Mỗi dòng SHALL chọn inputProduct/unit Active qua picker API thật có search/phân trang; không chỉ tải trang1 rồi gọi đó là toàn danh mục. Reference biến mất/Inactive lúc gửi SHALL giữ form và yêu cầu chọn lại; không dùng DTO hoặc option giả.
- **FE-IC2-009:** Mỗi dòng SHALL có estimatedUnitPrice hợp lệ theo §6. QuantityLimitedOffer SHALL bắt offeredQuantity>0 cho **từng dòng**; DemandCollection SHALL gửi offeredQuantity=null trong luồng UI này. Khi đổi mode làm mất dữ liệu đã nhập, FE SHALL cảnh báo và để người dùng quyết định, không âm thầm bỏ số lượng.
- **FE-IC2-010:** Trước create, FE SHALL cho xem lại tên, mode, deadline, danh sách vật tư/unit, giá và offeredQuantity, kèm thông tin API chưa cho sửa/xóa Draft. Create thành công201 SHALL dùng ID trả về để mở detail và GET items. FE SHALL không tự publish sau create hoặc gọi create lại khi GET sau201 lỗi. Người dùng có thể chủ động publish từ detail hợp lệ.
- **FE-IC2-011:** Publish SHALL chỉ gửi expectedVersion của campaign đã tải cho người dùng xem, đúng opaque token, không gửi items hoặc tự tạo version. Đủ điều kiện: Draft, có ít nhất một item và deadline>serverBusinessDate. Không đủ điều kiện SHALL giải thích và không gửi command. FE SHALL không đổi deadline giúp người dùng, không tạo nút sửa/xóa/đóng sớm chưa có API.
- **FE-IC2-012:** Publish200 body rỗng SHALL được coi là command thành công, sau đó GET detail/items để cập nhật trạng thái/version. Reload fail SHALL hiện “đã công bố nhưng chưa tải lại được”, chỉ retry GET; không giả command thất bại hoặc bấm publish lại với token cũ.

### Nhu cầu của owner

- **FE-IC2-013:** Owner SHALL đọc my-demands trong cùng campaign/vườn, liên kết bằng campaignItemId và targetOrchardId, không dùng index dòng. Item chưa xác minh có/không có demand do chưa tải đủ dữ liệu liên quan SHALL không mở luồng đăng ký trùng. Có thể đọc theo filter chính xác hoặc đọc đủ các trang, không suy từ trang đang nhìn.
- **FE-IC2-014:** Register SHALL gửi đúng targetOrchardId, campaignItemId và requestedQuantity>0 theo §6. Mỗi lần người dùng xác nhận chỉ gửi một demand cho item đã chọn; không tự gửi bulk nhiều POST hoặc ngầm tạo nhu cầu cho mọi item. Không thêm expectedVersion campaign vì request register không có field đó.
- **FE-IC2-015:** Update SHALL giữ nguyên demandId/campaign/item/vườn, bắt requestedQuantity>0, reason sau trim required≤500 và expectedVersion demand từ my-demands. Không dùng update quantity0 để rút. FE SHALL không thay expectedVersion bằng campaign token.
- **FE-IC2-016:** Withdraw SHALL có xác nhận chỉ rõ vật tư/số lượng đang đăng ký, reason required trim≤500 và expectedVersion demand. Thành công SHALL GET lại my-demands và campaign; demand đã rút không còn trong danh sách hoạt động. Không gọi DELETE, không dựng dòng lịch sử0 từ cache như dữ liệu server.
- **FE-IC2-017:** Trước hạn, register lại sau rút SHALL dùng API Register; FE SHALL chấp nhận BE khôi phục cùng demandId và không giả mọi201 là ID mới. DemandAlreadySubmitted400 SHALL hiện thông báo và cho tải nhu cầu hiện tại để sửa, không tự chuyển thành PUT hoặc đổi mã lỗi thành409.
- **FE-IC2-018:** Khi QuantityLimitedOffer, FE SHALL hiển thị offeredQuantity theo đơn vị item và để BE kiểm tổng tất cả owner. FE SHALL không nói “còn lại” bằng offered trừ my-demands hoặc cho rằng input nhỏ hơn offered bảo đảm được chấp nhận. Lỗi vượt offered SHALL giữ số người dùng nhập, refresh dữ liệu cần thiết và yêu cầu chủ động điều chỉnh.

### Độ chính xác, lỗi và concurrency

- **FE-IC2-019:** FE SHALL thực thi §6 cho mọi giá/số lượng nhập, bao gồm review và payload cuối. Không biến blank/null/NaN/Infinity thành0, không tự làm tròn, clamp hoặc gửi chuỗi số để qua schema. Thông báo mất chính xác SHALL nêu rõ giá trị chưa được gửi và yêu cầu nhập giá trị phù hợp.
- **FE-IC2-020:** Khi đang gửi command, FE SHALL chặn submit lặp cả handler và control. Thành công200/201 SHALL dẫn tới đọc lại tài nguyên liên quan và token mới. GET sau ghi lỗi SHALL tách trạng thái đã ghi thành công với trạng thái chưa đồng bộ; không cho ghi tiếp dựa snapshot chưa xác minh.
- **FE-IC2-021:** Khi409 ConcurrencyConflict của publish/update/withdraw, FE SHALL giữ draft/reason và version gốc, cho GET dữ liệu mới để so sánh. Chỉ sau khi người dùng chấp nhận dữ liệu mới hoặc chủ động gửi lại bản đã xem xét mới dùng token mới. Không tự thay version trong draft rồi replay; không tự retry command khi tab khác vừa ghi.
- **FE-IC2-022:** Khi create/register bị network/5xx hoặc mất response mà kết quả chưa rõ, FE SHALL không tự gửi lại. Create SHALL cho tra cứu danh sách theo tên và mở record để đối chiếu, không coi trùng tên là bằng chứng cùng request. Register SHALL đọc lại my-demands theo đúng campaign/item/vườn để đối chiếu; chưa xác minh được SHALL giữ trạng thái không chắc chắn. Chỉ gửi lại sau quyết định chủ động và cảnh báo khả năng trùng. Không hứa exactly-once từ saving flag hoặc201.
- **FE-IC2-023:** Lỗi SHALL dùng ProblemDetails/errorCode/validationErrors/traceId. Field items[index].field SHALL map đúng dòng người dùng đã gửi; không map lại sang dòng khác sau reorder. Field rỗng/không map/mã lạ SHALL có fallback chung; không hiện raw English description/title/detail/message BE. Validation400/state400/404scope/409 conflict SHALL giữ đúng semantics; malformed version400 khác stale version409.
- **FE-IC2-024:** FE SHALL tái sử dụng auth401/403/429 hiện hữu, không thêm retry nghiệp vụ riêng hoặc thay protocol. Sau đổi epoch/role/logout/destroy, kết quả request cũ SHALL không cập nhật form/dữ liệu/toast/điều hướng của phiên mới. Request đọc cũ trả trễ SHALL không thay kết quả filter/record mới; Promise không hủy mạng SHALL được mô tả trung thực.
- **FE-IC2-025:** Draft SHALL chỉ tồn tại trong bộ nhớ trang của đúng phiên, cảnh báo khi rời có thay đổi theo Q4. Khi mất phiên SHALL không giữ reference hoặc payload nhạy cảm để tự gửi ở phiên sau. Không log token, nội dung supplierArrangement/notes hoặc dữ liệu cá nhân vào evidence; fixture kiểm thử dùng dữ liệu an toàn.

### Giao diện và nội dung

- **FE-IC2-026:** UI SHALL dùng hệ thống theme/PrimeNG21 hiện có, bố cục responsive và typography nhất quán với đợt1. List SHALL có filter/status/mode rõ; detail SHALL phân nhóm thông tin và hành động theo role/state. Form nhiều dòng SHALL có label/error riêng, review đọc được trên mobile. Không dùng màu làm tín hiệu duy nhất hoặc dựng bước tiến trình như nút nhảy trạng thái.
- **FE-IC2-027:** Text/aria/title/confirm/error SHALL dùng i18n theo English-text keys và vi translations; en thiếu key text dùng cơ chế fallback hiện hữu. Giá VND SHALL thể hiện “ước tính”, không ngụ ý số tiền đã chốt/phải trả. Ngày nghiệp vụ hiển thị theo lịch VN và giữ nguyên ngày; audit UTC nếu hiển thị chuyển timezone qua cơ chế i18n hiện hành. Keyboard/focus/dialog, light/dark và320/375px SHALL có bằng chứng browser thật.

## 6. Chính sách giá và số lượng

| Trường                            | Miền nghiệp vụ từ source BE đã đọc             | Yêu cầu FE                                                   |
| --------------------------------- | ---------------------------------------------- | ------------------------------------------------------------ |
| estimatedUnitPrice                | Required,0..9999999999999999.99; tối đa2 số lẻ | VND;0 hợp lệ; không suy giá từ quy cách hoặc coi là giá chốt |
| offeredQuantity khi QLO           | >0..99999999999999.9999; tối đa4 số lẻ         | Required theo mode; đơn vị do item.unitId quyết định         |
| requestedQuantity register/update | >0..99999999999999.9999; tối đa4 số lẻ         | Không cho0; rút qua Withdraw                                 |

Các giới hạn trên không bảo đảm mọi giá trị decimal đều round-trip được qua JavaScript/JSON number. Theo Q2, miền nhập thực tế SHALL là giao của miền BE và các giá trị giữ nguyên giá trị decimal sau serialization JSON number.

- So sánh biểu diễn decimal chuẩn hóa (có thể bỏ số0 tận cùng không đổi giá trị), không yêu cầu số như0.1 phải có biểu diễn nhị phân IEEE chính xác.
- Ví dụ giá0,0.01 và số lượng0.0001 hợp lệ nếu round-trip giữ nguyên; số lượng0.00001 không hợp lệ. Giá9007199254740993 bị chặn nếu serialize thành9007199254740992. Đây là ví dụ test chính sách, không phải kết quả runtime đã chạy.
- Hiển thị VND tối đa2 số lẻ, không dùng mặc định currency rounding0 chữ số để che phần thập phân hợp lệ. Input phân tách số SHALL theo locale và không diễn giải chuỗi mơ hồ thành giá trị khác; execution plan mô tả control/parser cụ thể và kiểm vi/en.
- Không tính tổng tiền, đơn giá quy đổi, giá vốn hoặc phụ phí trong giai đoạn2. purchasePackage là mô tả text, không phải conversionFactor.
- Cần hỗ trợ toàn miền decimal trong tương lai SHALL yêu cầu BE thống nhất transport riêng và SPEC thay đổi; không đổi DTO/schema hoặc lén thêm decimal package/serializer trong triển khai này.

## 7. Ma trận tình huống nghiệm thu dự kiến

| Given / When                                               | Then                                                                                  | SHALL       |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------- | ----------- |
| Owner mở direct URL Draft hoặc ID ngoài scope              | 404 an toàn; không lộ dữ liệu, không biến thành record rỗng                           | 001,004,023 |
| HTX tạo2 dòng cùng product nhưng khác unit                 | Chặn duplicate trước POST; lỗi BE nếu cạnh tranh vẫn giữ form                         | 008         |
| Chọn QLO, một dòng chưa offeredQuantity                    | Chặn review/submit; không tự đặt0                                                     | 009,019     |
| Giá0 hoặc số hợp lệ có phần lẻ; giá mất chính xác          | Hiển thị/gửi0 và phần lẻ đúng; chặn giá mất chính xác, không POST                     | 019,027     |
| Publish hôm nay chính là deadline                          | Giải thích không đủ điều kiện; không tự đổi ngày                                      | 005,011     |
| Đợt đã Open, hôm nay đúng deadline                         | Owner được đăng ký nếu BE chấp nhận, không chặn nhầm theo điều kiện publish           | 005,014     |
| Owner có vườn nhưng hasBoundary=false                      | Vẫn nhận diện vườn và đăng ký nếu Active; không yêu cầu vẽ bản đồ                     | 006         |
| Vườn không có / Inactive / lookup network fail             | Ba trạng thái phân biệt; không cho nhập vườn khác hoặc gửi request không xác minh     | 006         |
| Demand tồn tại ở trang khác/filter khác                    | Không mở đăng ký trùng do chỉ nhìn trang1                                             | 013,017     |
| Hai owner cạnh tranh chào bán giới hạn                     | FE giữ input bị từ chối; không hiển thị lượng còn lại tự tính sai                     | 018,023     |
| Hai tab sửa cùng demand version                            | Tab sau thấy409, draft/reason giữ nguyên, đọc/so sánh và chủ động gửi lại             | 021         |
| Withdraw thành công rồi đăng ký lại trước hạn              | Refresh trạng thái, chấp nhận cùng ID được khôi phục; không tạo lịch sử giả           | 016,017     |
| POST thành công nhưng response mất; hoặc201 rồi GET fail   | Không tự create/register lại; trạng thái không chắc chắn/đã tạo nhưng tải lỗi rõ ràng | 010,020,022 |
| Validation items[2].estimatedUnitPrice, field lạ và mã mới | Lỗi đúng dòng hoặc fallback có traceId; không hiển thị raw message                    | 023         |
| Request cũ resolve/reject sau filter/record/phiên đổi      | Không đổi UI/toast/navigation của ngữ cảnh mới                                        | 024         |
| Mobile/light-dark/keyboard/locale                          | Bố cục đọc được, focus/label/error đúng; giáước tính không thành giáchốt              | 026,027     |

## 8. Tiêu chí nghiệm thu — không tự tick

- [ ] AC1: List/detail/items/paging/filter và role/scope đúng FE-IC2-001..006.
- [ ] AC2: Create review/reference/mode/limits/201 và publish version/state/date đúng007..012.
- [ ] AC3: My-demands/register/update/withdraw/restore và cạnh tranh offered đúng013..018.
- [ ] AC4: VND/decimal precision/0/null/round-trip đúng019 và§6; không mở nghiệp vụ giá chốt/giá vốn.
- [ ] AC5: Duplicate-submit, uncertain outcome, reload failure,409draft và session/stale isolation đúng020..025.
- [ ] AC6: i18n/UI/keyboard/light-dark/mobile đạt026..027, có bằng chứng browser thật và BE integration hai role.
- [ ] AC7: Build0warning, lint/format/types/api:check/licenses/test/scripts đạt; coverage business logic mới≥80%, behavioral RED→restore→GREEN có log thật theo execution plan được duyệt.

## 9. Chiến lược kiểm chứng và trạng thái

Hiện chỉ khảo sát tài liệu/source; chưa chạy kiểm chứng các SHALL giai đoạn2. Build/test đợt1 không thay bằng chứng giai đoạn2; các blocker regression/coverage/browser đợt1 vẫn giữ nguyên cho tới khi có xử lý riêng.

Execution plan sau approval SPEC SHALL nêu file/package/config/UI cụ thể, exact operations, test mocks từ model sinh và mutation đích thực: đảo page offset/reset; bỏ duplicate-product/mode required; làm tròn hoặc mất giá0; bỏ draft/version guard; auto replay; sai map index; bỏ epoch/stale checks. RED phải là assertion hành vi, không compile/CLI failure.

BE/browser integration SHALL gồm hai role, vườn có/không boundary, Active/Inactive/no-orchard, deadline theo ngày VN, conflict hai tab, network sau ghi và POST không tự gửi lại. Không truy vấn/sửa DB/migration hoặc can thiệp TLS/profile để tạo chứng cứ. Thiếu fixture/khả năng điều khiển lỗi SHALL ghi UNVERIFIED, không tick AC.

## 10. Điểm còn mở, giới hạn và lịch sử duyệt

1. **Toàn bộ SPEC revision1 đã APPROVED** theo lời “duyệt” của người dùng; gồm Q1–Q5 và toàn bộ SHALL/AC. AC vẫn chưa nghiệm thu và không tick. Bước tiếp theo là lập execution plan giai đoạn2 để duyệt trước code.
2. Không có API sửa/xóa Draft. Create nhận ngày quá hạn không tự bảo đảm publish được; dùng serverBusinessDate ở detail để giải thích điều kiện. Nếu sản phẩm cần sửa Draft hoặc nguồn serverBusinessDate trước create thì yêu cầu BE riêng, không giả endpoint.
3. Giá VND không có currency trong schema: đây là quy ước nghiệp vụ người dùng đã chốt, không phải field API hoặc cam kết BE lưu đa tiền tệ. Cần BE biết và duy trì cùng quy ước; nếu BE dùng quy ước khác phải dừng phần ảnh hưởng.
4. Schema không khai đủ maxLength/decimal bounds; SPEC ghi từ source BE đã đọc và handoff. Nếu BE thay validator, cần thông báo/update contract trước khi FE thay gate. Không sửa JSON đầu vào để thêm constraints.
5. GAP-01/GAP-07 và bản gốc Q12 chưa đối chiếu trực tiếp. Approval SPEC chỉ bao phủ giai đoạn2 mô tả ở đây, không chứng nhận hoàn tất toàn GAP/FE-01 hoặc concurrency BE runtime.
6. Không có endpoint chỉ trả metadata vườn owner; OrchardMap_GetMap là nguồn hiện hữu cho Q3. Chỉ lấy layers tối thiểu được API hỗ trợ, không mount bản đồ/đưa thư viện bản đồ vào màn hình điều phối. Đề xuất kỹ thuật tái dùng service hoặc tách hạ tầng chung thuộc execution plan, không import chéo feature.
7. Date boundary, lọc ownership, rollback, locks và numeric SQL runtime chưa kiểm trong lượt soạn SPEC. Nguồn code không thay bằng chứng deployment/database tương ứng.

Lịch sử:

- 2026-11-10: Người dùng yêu cầu tiếp tục giai đoạn2; đồng ý cho agent soạn DRAFT SPEC bằng “oke làm đi”. Chưa cấp quyền code.
- 2026-11-10: Người dùng chốt Q1 VND2số lẻ và Q2 chặn round-trip mất chính xác qua async. Chưa phải duyệt toàn SPEC.
- Revision1: Soạn từ nguồn§2, chưa có dấu nghiệm thu và không sửa trạng thái quy tắc/SPEC khác.
- 2026-11-10: Người dùng trả lời “duyệt” sau khi trình revision1, phê duyệt toàn bộ SPEC. Chỉ cập nhật metadata/lịch sử approval, không đổi yêu cầu chuẩn tắc hoặc đánh dấu AC đạt.
