# SPEC FE — Quản lý luống cây trong phân vùng (UC-035)

> Version: 0.2.0 | Status: **APPROVED — SPEC/UX; chỉ cho phép lập plan, chưa execution/code**
> Navigator duyệt 2026-11-05 sau snapshot `2026-11-05-uc035-spec-v020-preapproval` COMPLETE, manifest SHA-256 `65BE55F5C2D20D47AC4B62648C3DB1BDFC508DF8DD4B402C77F4893D875BC631`. Nội dung yêu cầu đã snapshot; dòng trạng thái/approval này ghi sau snapshot. PR12 integration và plan execution approval vẫn là gate trước code.
> Owner: Navigator FE | Ngày: 2026-11-05
> Issue: https://github.com/hhh10234/hqscare-web/issues/14
> Task tiếp sau issue11; không mở lại hoặc sửa scope UC-033/034 đã nghiệm thu. BE SPEC APPROVED/publication không thay approval FE.

## 1. Mục tiêu và phạm vi

OrchardOwner quản lý luống cây trong Zone đã tồn tại của vườn hiện tại: danh sách phân trang, xem chi tiết, tạo, sửa tên/LineString, xoá có guard và xem chỉ báo vị trí xa do BE trả sau cập nhật.

Không triển khai UC-036 generate/append/correction, UC-037/038 Plants, UC-041+ bản đồ tổng hợp; không tạo/gán vườn, quyền HTX, đổi auth/storage, provider, package, sidebar refactor tổng thể, BE/DB/schema hay handwritten API DTO. Chỉ báo FarPositions không cấp quyền di chuyển hoặc sửa PlantPosition.

## 2. Cơ sở và trạng thái prerequisite

- Nghiệp vụ: PRD `uc-specifications.md` §5.3 UC-035 (443–453): Owner đã đăng nhập, Zone tồn tại, LineString có ít nhất hai điểm và nằm trong Zone, code duy nhất, cập nhật giữ membership, chỉ báo vị trí xa, xoá luống không còn Positions. Contract BE bổ sung guard lịch sử chuyên môn như dưới.
- BE SPEC: `D:/HQSCare_Server/.sdd/specs/feat-planting-row-api/SPEC.md`, header APPROVED/v1.0.0, thân có chuẩn hoá v1.0.1; dùng để hiểu hành vi, không thay schema công bố. Đường dẫn local BE chỉ đọc, có thể đang khác checkout publication.
- Immutable schema source: `0da1eb85cfbeaa03abce6ade1634586ddf7982e1`, merge/publication PR23 `a4b63d355d5830ab1c7c74ea3447fe360424b73f`; SHA-256 `2D1C338BA67535620A3500D1033A242517A93843E953D2312A90655212AE3B1A`. Publication/impact đã được Navigator FE kiểm trong task issue11; metadata CHANGELOG immutable `8f4bff0295c56cd074f93c98cbfa9ef1ddd113d1` vẫn có nhãn UNPUBLISHED lịch sử nhưng điều kiện publication khi merge đã đạt. Không suy đã deploy/runtime pass.
- FE generated output hiện có đủ 5 functions/models trong PR12 commit `8c0c76a2cde32e8cbdc1fb8cf6e889970e1abad1`; không cần sync lại chỉ để bắt đầu UC035. Pin thay đổi cần kiểm publication/diff và approval riêng.
- FE issue11 đã nghiệm thu phần triển khai/AC09, PR12 còn OPEN; code UC035 phải trên nhánh riêng từ origin/develop đã xác minh sau khi prerequisite được tích hợp qua human merge gate. Không tự merge, hidden cherry-pick, đổi nhánh/restore dirty hoặc phát triển feature mới trên nhánh issue11.
- UC036 BE còn thiết kế, chưa publication mới: không dependency để triển khai CRUD Row trên positions đang có; không dùng draft budgets/codes/DTO UC036 vào UC035.

## 3. Actor, context, navigation

- FE-ROW-001: SHALL giữ guard/menu OrchardOwner của app; role khác không có entry và route không mở nội dung nhạy cảm. BE là nguồn phân quyền cuối.
- FE-ROW-002: Đề xuất route ID-less `/orchard/rows`; orchardId lấy từ owner context đã nghiệm thu, chọn Zone rõ ràng bằng danh sách thật, row selection trong bộ nhớ của feature. Không orchardId/zoneId/rowId trong frontend path/query/hash/storage; không UUID mặc định, không auto chọn vườn hoặc role mới.
- FE-ROW-003: Không có vườn/Boundary/Zone: trạng thái prerequisite riêng, liên kết đúng route Boundary/Zone hiện có; không request Rows với ID giả. Trang reload phải nạp lại context và yêu cầu chọn Zone nếu chưa có selection trong bộ nhớ.
- FE-ROW-004: Selection Zone, page, row, session epoch và identity phải cô lập. Response cũ không ghi vào context mới; logout/role/session change xoá dữ liệu đang xem/draft/cảnh báo. Draft chưa lưu cần discard confirmation trước chuyển Zone/row/route; pending write không bị duplicate hoặc bị response gán sang đối tượng khác.

## 4. Hợp đồng API đang công bố

Tất cả endpoint nested dưới `/api/orchards/{orchardId}/zones/{zoneId}/rows`; chỉ gọi qua generated functions/service feature. URL API là nội bộ transport, khác chính sách URL frontend ID-less.

| Operation | Request | Thành công | Nội dung FE |
| --- | --- | --- | --- |
| PlantingRows_GetRows | orchardId, zoneId, pageNumber/pageSize | 200 PaginatedListOfPlantingRowDto | items + metadata, không dùng page local giả |
| PlantingRows_GetRow | orchardId, zoneId, rowId | 200 PlantingRowDto | nạp detail/token để thao tác |
| PlantingRows_CreateRow | rowCode, rowName, rowLineGeometry | 201 PlantingRowDto | dùng object/token sau commit |
| PlantingRows_UpdateRow | rowName, rowLineGeometry, rowVersion | 200 UpdatePlantingRowResponseDto | không gửi rowCode; giữ token mới và FarPositions |
| PlantingRows_DeleteRow | rowId, rowVersion query cùng parent IDs | 200 body rỗng | không đòi JSON/token mới, generated URI encoding |

- GET list order BE RowCode rồi Id; pageSize tối đa100, pageNumber≥1 và không gây overflow offset. UI mặc định20; không load toàn bộ pages chỉ để map trông đầy đủ, không dùng payload một page như toàn bộ Rows của Zone.
- Code required, trimmed/uppercase bởi BE, tối đa50; không tự thêm regex hoặc cho đổi code qua PUT. Name required≤100. Zone/Row IDs và code/parent bất biến khi edit.
- Generated DTO có field optional vẫn phải runtime-check dữ liệu cần cho hành vi/token/geometry; không cast/`!` để bỏ gate. Metadata không hợp lệ không hiển thị như danh sách rỗng hợp lệ.
- RowVersion dùng đúng token của Row đang thao tác, không parent Zone/Orchard hoặc Position. Missing/malformed là validation400, stale409. Không decode/rewrite token để đoán state.

## 5. Geometry và bản đồ

- FE-ROW-010: Canonical LineString WGS84 `[longitude, latitude]`, finite/range đúng, ít nhất hai điểm phân biệt. Polyline mở, không thêm closure như Polygon; không ring/hole tools cho Row. Không spline hoặc short-arc/geodesic conversion âm thầm thay geometry BE.
- FE-ROW-011: View dùng projection OpenLayers nhưng canonical source tách riêng. No-op và chỉ sửa tên giữ nguyên bit-exact coordinates/order; edit chỉ thay đúng đỉnh bị tác động, không global rounding/simplify/reproject tất cả đỉnh. Không epsilon merge xoá đỉnh cũ ngoài thao tác được chọn.
- FE-ROW-012: Có draw/finish, chỉnh/thêm/xoá đỉnh, undo/cancel và keyboard longitude/latitude draft có apply/cancel. Không fabricate `[0,0]`, không gửi draft<2points, không xoá endpoint làm invalid rồi lưu. Structural validation FE; BE quyết topology/containment, kể cả Zone holes và đường nằm trên boundary theo Covers. Không thêm package geometry/solver.
- FE-ROW-013: Map context gồm Boundary và Zone đang chọn cùng holes nếu dữ liệu có. Fit đúng Zone/Row khi dữ liệu thật + positive viewport ready; không snap-back sau user pan/zoom. Không lấy vị trí trình duyệt làm orchard centre. Inactive orchard vẫn xem được, không mở write để lách409.
- FE-ROW-014: Reuse OpenLayers10.11.0/map lifecycle và opt-in OpenTopoMap hiện hữu: defaultOFF, consent/privacy/credit/zoom clamp/network cleanup giữ nguyên. Không engine/provider/harness mới, không copy một MapEditor khác nguyên khối. Plan phải đề xuất biên tái sử dụng gọn giữa polygon và line mà không kéo refactor toàn feature; thay đổi shared map phải có regression UC033034.
- FE-ROW-015: Mặc định view không mở panel chi tiết khi chưa chọn; chọn Row có thể mở panel, không auto-edit. Form tạo/sửa chủ động được mở khi người dùng chọn action dù chưa có line; đóng/chuyển mode có guard draft. Preserve focus/inert/reduced-motion/resize. Map read-only parent polygon không thành đối tượng edit khi chọn đường luống.

## 6. FarPositions sau PUT

- FE-ROW-020: Response thành công có hasFarPositions/farPositions là warning sau save, không validation chặn save và không giả rollback. Cập nhật row/token thành công trước khi trình bày warning; giữ phân biệt saved/dirty.
- FE-ROW-021: List/map hiển thị positionCode, distanceMeters từ server, point và ID để selection nội bộ. Không phân loại lại bằng distance đã làm tròn4chữ số: strict >2m được BE thực thi trước round, distance hiển thị2.0000 vẫn có thể trong danh sách Far. Không tự tính mét từ SRID4326 hoặc ngưỡng/tolerance mới.
- FE-ROW-022: Không move/regenerate/correct position, không viết DTO/helper giả cho UC036. Missing/malformed response là contract/unknown-result state có reconcile, không silently coi hasFarPositions=false. Warning gắn đúng row/context/version; đổi selection hoặc session không giữ nhầm warning.
- FE-ROW-023: FarPositions từ PUT là chỉ báo tại thời điểm save, không được nói GET Row đã trả lịch sử hoặc danh sách đầy đủ Positions. Reload/list/get không có FarPositions thì không bịa warning còn tươi hoặc dấu đã xử lý. Plan thiết kế cách diễn đạt và khả năng xem cảnh báo trong phiên sau save, không persist dữ liệu toạ độ.

## 7. Errors, confirm, concurrency, unknown outcome

- FE-ROW-030: Business errors toast một owner qua actual app p-toast, code-first/i18n/status fallback/trace đúng1lần; không dùng p-message cho business error hoặc blanket HandledHttpError suppress. Cancellation/session discard không toast. Inline field validation theo validationErrors[].code/field, `errors` messages không phải error codes; lỗi chung form/array/model binding theo rule hiện hành.
- FE-ROW-031: Ownership404 theo cấp: MemberOrchard.NotFound, Zone.NotFound, PlantingRow.NotFound. Không coi mọi404 là empty list hoặc cho create để lách ownership. Không lộ khác biệt tài nguyên người khác và không tồn tại.
- FE-ROW-032:409Concurrency không overwrite/blind replay. Giữ draft, cho đọc state/token mới và owner quyết định trước submit mới; code duplicate phản hồi field/toast đúng context.409Inactive chặn write; delete Positions/History giữ item, giải thích rõ. Audit ChangeHistory Create/Update của Row không tự chặn xoá: không dùng quy tắc Zone.CannotDeleteWithHistory thay cho Row.
- FE-ROW-033:500PlantingRow.DistanceCalculationFailed có toast code-first/trace, draft giữ, không success hay optimistic geometry. Không thêm client timeout10s theo BE cooperative timebox; đó không SLA. Network loss/timeout/abort sau gửi write không chứng minh BE chưa commit; đánh dấu outcome unknown, reconcile GET theo context, không auto retry hoặc đảm bảo exactly-once. Create mất response không thể chứng minh actor/request đã tạo bằng code trùng, list chỉ hỗ trợ đối chiếu state; yêu cầu owner xác nhận trước write mới.
- FE-ROW-034: PrimeNG ConfirmDialog cho delete/discard và action cần xác nhận; API action loading/pending, không native alert/confirm, duplicate-submit. Toast không thay field feedback hoặc warning FarPositions.

## 8. UX reference và state matrix

### 8.1 Reference có layer chỉnh sửa được

Navigator tạo riêng page `98:2 UC-035 Rows — Draft` trong file `LTPu9fC0G9xRnnkKm08QRj`, không sửa các frame Boundary/Zone đã nghiệm thu. Các frame sau là reference bố cục/chức năng cho UC035, không phải app/runtime hoặc proof API:

| Trạng thái | Desktop 1440px | Mobile 390px |
| --- | --- | --- |
| Duyệt danh sách, panel đóng | [98:3](https://www.figma.com/design/LTPu9fC0G9xRnnkKm08QRj?node-id=98-3) | [98:130](https://www.figma.com/design/LTPu9fC0G9xRnnkKm08QRj?node-id=98-130) |
| Tạo luống, map + keyboard | [98:37](https://www.figma.com/design/LTPu9fC0G9xRnnkKm08QRj?node-id=98-37) | [98:163](https://www.figma.com/design/LTPu9fC0G9xRnnkKm08QRj?node-id=98-163) |
| Lưu thành công, FarPositions | [98:84](https://www.figma.com/design/LTPu9fC0G9xRnnkKm08QRj?node-id=98-84) | [98:209](https://www.figma.com/design/LTPu9fC0G9xRnnkKm08QRj?node-id=98-209) |

Đã xem screenshot từng bố cục/trạng thái; readback xác nhận text Inter, vector/layer/instances chỉnh sửa được, không image-fill flatten UI, không overflow ngang sau sửa. Geometry và số liệu đều synthetic. Chưa có app UC035 nên đây không thay browser acceptance. Không có component/token library áp dụng trong file: search/read frame hiện hữu không tìm component/variable phù hợp; reference dùng palette/font hiện hữu, local action instances. Không đưa library cộng đồng không liên quan vào app hoặc thêm dependency.

Shell/sidebar/topbar, PrimeNG controls, base fields, map title nối viền, dock zoom/fit, tooltip và opt-in provider giữ implementation đã nghiệm thu. Phần shell trong Figma chỉ định vị, không phải yêu cầu thay shell thật bằng nhãn chữ. SVG map chỉ minh họa, không mang vào app; không copy text “Bản thiết kế”, synthetic rows hoặc simulated pagination vào production. Table dùng cột/code/name/action thật, không chuỗi cách trắng. Mặc định chưa chọn Row không tô selected giả; reference highlight chỉ mô tả một row có thể chọn, selection phải khớp panel/map state.

### 8.2 Bố cục và tương tác đã chọn

- Route `/orchard/rows`, nav Luống cây trong nhóm Quản lý vườn; reuse shell, không refactor sidebar. Zone select thật, không mặc định chọn Zone; chưa chọn có hướng dẫn, chưa gọi Rows. Zone options phân trang/virtual/lazy theo contract hiện hữu, không âm thầm bỏ các Zone ở trang sau.
- Desktop: Zone select → action Tạo luống → map toàn vùng nội dung khi panel đóng → table phân trang server. Chọn đường trên map hoặc row/table action Xem mở panel read-only bên phải, không vào edit. Form tạo/sửa mở chủ động; map co chiều ngang, panel fade/resize/focus/inert/reduced-motion theo pattern hiện hữu. Chỉ row trên trang hiện tại hiển thị; có chú thích phạm vi, không gọi là toàn bộ luống.
- Mobile: cùng thứ tự control; contextual panel ở dưới map trong document scroll, table dưới panel. Không drawer/nested scroll khóa nút Lưu/Hủy. Target≈49px tại root14px, gutter16px, không horizontal page scroll; kiểm 320/390/768/1440 thực tế khi code. Focus vào heading/control liên quan sau open; đóng trả launcher; dirty/keyboard draft không mất vì click nền/Escape.
- Tạo: code/name required; hai field Kinh độ/Vĩ độ tách biệt, nhãn/unit rõ; chọn đỉnh hiện hành, thêm/chỉnh/xóa có guard tối thiểu2điểm. Apply/Cancel chỉ tác động buffer tọa độ; Kết thúc vẽ không tự submit API. Undo cho geometry; Hủy form cần confirm khi dirty. Edit giữ code/Zone bất biến và name-only canonical exact.
- Nhóm editor actions: Apply/Cancel tọa độ, Kết thúc, Hoàn tác, Xóa đỉnh; nhóm form actions Lưu/Hủy riêng, cùng thứ tự desktop/mobile. Có control add/select vertex bằng keyboard, không chỉ pointer. Không biến nhãn hướng dẫn map thành control giả; reuse icon-only dock và tooltip hiện hữu.
- Warning FarPositions: chỉ response PUT thành công, commit row/token trước; panel thông tin màu warning + list positionCode/distance/selection map, không error p-message. Nhãn “Chỉ báo tại lần lưu này”, kể cả distance2.0000. Đóng warning xóa overlay/list trong phiên; đổi Row/Zone/page/session, bắt đầu edit mới hoặc explicit reload làm hết chỉ báo. Không khôi phục từ storage/GET, không có action sửa Position. Read-only detail từ GET có nút Edit/Delete, không giả server warning.
- Reuse map: plan ưu tiên tách hẹp viewport/provider lifecycle hiện hữu và canonical geometry adapter; polygon/ring tools vẫn dành UC033034, line feature có adapter/controller riêng. Không copy cả editor, không generic geometry framework/solver mới. Agent phải chỉ rõ seam/file/symbol thật và regression cho consumer cũ; nếu không có phương án gọn trong scope, nêu blocker trước execution. Giữ budget950kB warning/1.2MB error, không nới config; lazy route/import boundary cho UC035 là phương án cần đánh giá.

### 8.3 State matrix bắt buộc

| State | UI và hành vi |
| --- | --- |
| Context/Zone đang tải | Loading/skeleton, write disabled; epoch/identity guards, không ID giả |
| Thiếu vườn/Boundary/Zone | Prerequisite riêng + link đúng trang; không biến ownership404 thành empty/create |
| Chưa chọn Zone | Select + hướng dẫn; map/Rows request chưa chạy với Zone rỗng |
| List pending / empty / error | Loading / empty của đúng trang hợp lệ / toast + Retry do người dùng; không nút Reload thường trực |
| Browse page | Rows trang hiện tại + pagination metadata; chưa selection panel đóng |
| Selected read-only | Row detail/token thật, map highlight đúng, Edit/Delete/Close rõ ràng |
| Create/edit dirty | Local draft, keyboard buffer, Save structural-valid, giữ canonical; navigation discard confirm |
| Save/delete pending | Loading đúng action, khóa duplicate/conflicting actions; không toast success trước response |
| PUT saved no Far | Row/token mới, draft clean, success; không warning giả |
| PUT saved có Far | Saved + warning thuộc response/version, selection chỉ đọc, lifetime như §8.2 |
| Delete confirmed | PrimeNG ConfirmDialog, token đúng; 200empty xóa selection/refresh page, nếu trang cuối rỗng về trang hợp lệ |
| 400field / business error | Field code mapping + toast owner/trace khi phù hợp; giữ draft/item |
| 409stale | Giữ draft, chủ động đọc mới/hiện thông tin xung đột; owner xác nhận dự thảo và token mới trước submit khác, không auto replay |
| 409inactive / guarded delete | Read-only/action blocked thích hợp, toast không xóa item; không tự retry |
| Unknown create | Khóa replay; chủ động đối chiếu list/code sau read; match không chứng minh request trước đã commit. Owner mở detail hoặc xác nhận thao tác mới riêng, không tự POST lại |
| Unknown update/delete | Giữ pending intent/draft, explicit read/reconcile; state match/missing chỉ là quan sát hiện tại, không chứng minh actor/request. Nếu chưa xác định thì vẫn unknown, không success giả |
| Session/context discard | Dữ liệu/draft/warning/overlay xóa đúng scope; late result và cancellation silent |

### 8.4 Gate triển khai

Snapshot thành công trước Navigator approval SPEC FE. Sau đó được `/start-task` lập plan DRAFT và `/check-constraints` cuối để bàn giao; fresh snapshot/review execution approval riêng. Plan-only được phép trên baseline hiện tại nhưng không code/build/test/package/API sync/runtime/Git. Trước code cần PR12 được human merge và branch mới từ verified origin/develop; không auto merge/cherry-pick hoặc chuyển nhánh khi còn dirty chưa bảo toàn. SPEC approval không phải execution/Git/runtime approval và không tick AC/DoD/DONE.

## 9. Acceptance criteria (Navigator-only)

- [x] AC01: FE SPEC/UX/plan có snapshot và approval đúng version; Git baseline/prerequisite được xác minh, không tự merge.
- [x] AC02: Role/context/ID-less route/zone-row selection đúng; stale response/session cancellation không leak dữ liệu, thiếu prerequisite không gửi IDs giả.
- [x] AC03: Generated GET list/detail phân trang thật đúng parent, loading/empty/error, runtime data guards và row token hiện hành.
- [x] AC04: Create/edit LineString qua map và keyboard, canonical/no-op/name-only exact, code/parent edit bất biến, BE-authoritative containment/holes/errors, không ảnh hưởng polygon flow.
- [x] AC05: PUT success/token/warning FarPositions đúng row/version, no client threshold reclassification/no position mutation/no fabricated GET warning.
- [x] AC06: DELETE token query/200emptybody và guards Positions/History/audit exception đúng; dialog/loading/discard/duplicate prevention.
- [x] AC07: Field/code/toast trace/dedup/cancellation,409/404/500/unknown-outcome/reconcile giữ draft, không blind replay/success giả.
- [x] AC08: Browser desktop/mobile thực tế xác minh layout/buttons/state/i18n/focus/touch/scroll/resize/reduced motion/provider policy, không preview thay runtime.
- [x] AC09: Independent full tests/build0warnings/lint/format/immutableAPI/license guards; production-copy assertion mutation RED→byte restore GREEN, UC033034 regression; không skip/timeout-worker-budget nới để pass.

Navigator nghiệm thu triển khai ngày 2026-11-06 sau snapshot R48. Full độc lập 73 suites/1505 tests PASS; build 0 warnings/949968 bytes; lint/format PASS; API/license inputs và production-copy mutation proof được đối chiếu. Browser có CRUD/cleanup bản ghi thử, viewport thực 320/390/768/1440, focus/scroll/reduced-motion/consent/dirty navigation. FarPositions actual runtime chưa phát sinh: chỉ nhận response-contract integration/mutation, không Far-browser claim và không tạo Position ngoài scope. EN nhận integration/DOM VI→EN→VI theo quyết định bỏ language switcher; không EN-browser claim. Tile provider giữ OFF, consent Cancel được kiểm; offline reuse regression hiện hữu, không gửi request ngoài để thử. Các state Row/page/loading/errors không thao tác đủ mọi permutation browser được nhận qua integration/mutation; không mô tả là toàn bộ browser matrix PASS. Historical timeout rootcause vẫn UNKNOWN; current PASS không causal proof. Issue chỉ completed sau merge; không phải deploy acceptance.

## 10. Estimate và câu hỏi cần chốt

Size L / Confidence Medium: polyline editing + zone/page/context state + canonical mapping + warnings + safe writes + responsive/browser/mutation review; reuse existing infrastructure, không solver mới. Chờ human merge PR12, UX/SPEC/plan approvals và quyền runtime cần thiết tách effort. Không cam kết giờ/ngày.

UX/reference/state matrix, warning lifetime và unknown-outcome policy đã chốt ở §8. Plan cần chứng minh seam reuse map/geometry không regression và bundle950kB (baseline949.98kB), file allowlist, test/mutation/browser coverage và prerequisite Git an toàn. Navigator tự review snapshot và duyệt plan trong phạm vi đã giao, không để agent tự vượt CORE gate. **Chưa có execution approval; chưa được viết code, build/test/runtime/package/API sync/Git cho issue14.**
