# SPEC — Workspace bản đồ vườn thống nhất UC-033/034/035/036/037/040/043

- Version: 0.4.0 (2026-11-30 — delta người dùng chốt `A1`/`A2`/`A3`: tích hợp nền Side Panel `#64`, hợp nhất `UC-036` vị trí cây + `UC-037` đăng ký cây vào vị trí + `UC-043`/`UC-040` lịch sử/thay thế tại vị trí vào Side Panel của `/orchard/map`, bỏ trang đăng ký/lịch sử vị trí riêng & mục kiểm tra vị trí trùng ở `/orchard/plants`, và nút `Hủy` ở panel đóng panel kèm hỏi xác nhận nếu đang dirty)
- Status: **APPROVED** — Người dùng phê duyệt trực tiếp phạm vi mở rộng ngày 2026-11-30 (`A1`, `A2`, `A3`) và Execution Plan trước triển khai. Pre-approval snapshot `2026-11-30-map-positions-panel-preapproval`, COMPLETE `2498E3494787A426FF3BAA93CD6E4B2139F7E9B747019AD516791D4BCBAFBC16` (`2,150` files / `332` test files).
- Làm rõ nghiệm thu UI (2026-11-14): người dùng xác nhận **“Chỉ nghiệm thu UI tiếng việt, cái này có trong rule rồi mà”**. Áp dụng `.rules/i18n.md`: app thường khởi tạo VI/không language controls; chỉ nghiệm thu browser/UI tiếng Việt cho task này. Giữ English-as-key, catalog/fallback và programmatic EN/integration regressions; không thêm language UI hoặc biến browser EN thành blocker. Snapshot trước cập nhật COMPLETE `1ED9DBD0AB342B6900517BB92807A2E2708EFF45969E7AEA5078E4F6261A9B1A` (`2026-11-14-issue15-vi-ui-before-clarification`,4093files/87testfiles). Không đổi phạm vi nghiệp vụ, runtimewrite hoặc tự tick AC/DONE.
- Issue FE: https://github.com/hhh10234/hqscare-web/issues/15 · https://github.com/hhh10234/hqscare-web/issues/64 · https://github.com/hhh10234/hqscare-web/issues/71 · Assignee: hhh10234

## Delta người dùng chốt ngày 2026-11-30 (`A1`, `A2`, `A3` — hợp nhất Vị trí cây & Đăng ký cây vào Panel Bản đồ vườn + Đóng panel khi Hủy)

- **`A1` — Chuyển luồng Vị trí cây & Đăng ký cây vào Side Panel `/orchard/map`:**
  - Kế thừa bố cục Side Panel thống nhất của `#64` (gom `Boundary`, `Zones`, `Rows`, và chế độ/lớp **`Positions` (`Vị trí cây`)** vào 1 Side Panel duy nhất trong `MapEditorComponent`, không tách panel/table dưới map).
  - Trong Side Panel `/orchard/map` (chế độ `positions`), Chủ vườn thao tác trực tiếp **trên bối cảnh bản đồ thực**:
    1. Chọn Phân vùng & Luống cây (qua selector trong panel hoặc click trực tiếp luống/vị trí trên map / nút `Quản lý vị trí cây` từ panel Luống) để xem danh sách & marker vị trí cây của luống (`PlantPositions_GetPositions`).
    2. **Cấu hình vị trí cây (`UC-036`):** chọn `Generate` (sinh mới khi chưa có cây) hoặc `Append` (bổ sung khi đã có vị trí), nhập số lượng `1..500`, bấm Xem trước (`PlantPositions_PreviewPositions`) để thấy marker xem trước trên bản đồ, và Xác nhận (`PlantPositions_ConfigurePositions` kèm `layoutSnapshotToken`).
    3. **Chỉnh tọa độ từng vị trí (`UC-036`):** chọn vị trí -> kéo marker trên bản đồ hoặc nhập Kinh độ/Vĩ độ trong panel -> Lưu (`PlantPositions_CorrectPositionCoordinates` kèm `rowVersion`, `409` reload recovery).
    4. **Đăng ký cây vào vị trí (`UC-037`):** chế độ `AllEmptyInRow` hoặc `SelectedPositions` (`1..500`, hỗ trợ click chọn các vị trí trống trực tiếp trên map hoặc checkbox trong panel), chọn Giống, Ngày trồng (`<= hôm nay` giờ VN), Trạng thái ban đầu + lý do/ngày hiệu lực nếu kết thúc, Ghi chú, xử lý `409 Plant.OccupiedPositionsConfirmationRequired` (dialog) & `409 Plant.PositionRequiresReplacement` (chuyển sang thay thế ở vị trí), và hiện tóm tắt `201` ngay trong panel + làm mới marker trên map.
    5. **Lịch sử vị trí & Trồng thay thế (`UC-043` / `UC-040`):** chọn vị trí trên map hoặc danh sách để xem lịch sử các đời cây ở vị trí và form `Thay thế cây` (kèm `PlantOpenTasksDialog` cho `409 Plant.OpenTasksNotConfirmed`).
  - Route `/orchard/plants/register` và `/orchard/plants/positions/:positionId` được đổi thành route điều hướng bảo vệ `OrchardOwner` sang `/orchard/map?mode=positions` thông qua ý định tạm trong bộ nhớ (`OrchardMapDeepLinkService`), **xóa bỏ hai trang tách rời `PlantRegister` & `PlantPositionHistory`**.
  - Trang `/orchard/plants` (`PlantWorkspace`) **bỏ phần `Inspect row positions` trùng lặp**, giữ lại tìm kiếm/danh sách cây toàn vườn và `/orchard/plants/:id` (`PlantDetail`); các nút/link đăng ký cây & lịch sử vị trí trỏ vào `/orchard/map?mode=positions`.
- **`A2` — Nhấn nút `Hủy` (`Cancel`) ở Side Panel sẽ đóng panel (kèm hỏi xác nhận nếu đang dirty):**
  - Áp dụng đồng nhất cho nút `Hủy` tại `[editor-footer]` ở tất cả các panel (`Ranh giới`, `Phân vùng`, `Luống cây`, `Vị trí cây / Cấu hình / Chỉnh tọa độ / Đăng ký cây / Thay thế cây`):
    - **Chưa sửa gì / sạch (`!isCurrentPanelDirty()`):** hủy trạng thái đang chỉnh/thao tác con và **đóng panel ngay** (`isPanelOpen.set(false)`), không bật popup xác nhận.
    - **Đang có thay đổi chưa lưu (`isCurrentPanelDirty() === true`):** bật dialog `workspace-discard-dialog`; nếu bấm `Đồng ý`, hủy bản nháp **và đóng panel (`isPanelOpen.set(false)`)**; nếu bấm `Hủy` trên dialog, giữ nguyên bản nháp và giữ panel mở.
- **`A3` — Nền mã nguồn:**
  - Kết hợp `origin/develop` (`2757a90`) với toàn bộ thay đổi Side Panel thống nhất & bảng màu `#64` trên nhánh tính năng riêng `feat/issue-71-map-positions-plant-panel`. Không chỉnh `openapi/openapi.json` hay code sinh `src/app/core/api/**`.
- **Acceptance Criteria bổ sung (`AC-P01..AC-P05`):**
  - `[x] AC-P01`: Không còn trang riêng `PlantRegister` / `PlantPositionHistory` hay khối `Inspect row positions` ở `/orchard/plants`; các link/route cũ chuyển sạch vào `/orchard/map?mode=positions` qua `OrchardMapDeepLinkService`.
  - `[x] AC-P02`: Toàn bộ `UC-036`, `UC-037`, `UC-043`, `UC-040` hoạt động đầy đủ trong Side Panel & OpenLayers layer `positions` của `/orchard/map` với bảo vệ `sessionEpoch`/`orchardId`/concurrency/ProblemDetails + `traceId`.
  - `[x] AC-P03`: Nhấn `Hủy` ở panel đóng panel ngay khi sạch, và hỏi `workspace-discard-dialog` trước khi hủy + đóng panel khi dirty ở mọi chế độ (`boundary`, `zones`, `rows`, `positions`).
  - `[x] AC-P04`: Dual-lane Vitest (`jsdom` `323/4,493` + `ChromiumHeadless` `9/475` = `332/4,968`, cộng `9/9` `ChromiumHeadless` `141/141` spec vị trí/cây/luống), `format:check`, `lint` (`0`w), `build` (`872.23 kB`, `0`w <= `950 kB`, `DIST_KEY_EMBEDDED_IN_JS_OR_CSS=false`), `api:check` (`0 DRIFT`, `693E4ABB…`), `check:licenses` (`768`p), `test:scripts` (`61/61`), `check:site-identity`, `vi.json` (`3,727` keys, `0` duplicate keys) và `6/6` causal mutations trên `r4-candidate` đều PASS.
  - `[x] AC-P05`: Kiểm chứng trình duyệt Chrome thật trên UI tiếng Việt (`http://localhost:4200` <-> `https://localhost:54021`, `hoanghh27104` / `Vườn Huy Hoàng`, `0` ghi DB) qua 3 lượt đều đạt trọn vẹn: `/orchard/plants` `200 OK` bỏ khối kiểm tra trùng & CTA `/orchard/map?mode=positions`, redirect bảo vệ `/orchard/plants/register` & `/orchard/plants/positions/:id` `0 NG0203`, tải zone `"Trồng cam"` & luống thật `"Cam lọa 1"` không lỗi (`0 MALFORMED_ROW_LIST_RESPONSE`), `UC-036` preview 5 điểm xem trước tím dọc luống, `A2` nút `Hủy` đóng panel sạch & qua `workspace-discard-dialog` khi dirty, bảng tọa độ không tràn `1280px`/`375px`, và `0` lỗi console/`i18n`/`DevTools` *(ghi nhận trung thực `Cam lọa 1` chưa bấm `Xác nhận cấu hình` ghi DB thật nên tạo/chọn/thay thế cây đã có dữ liệu trên `positions` giữ nguyên ở mức phủ `ChromiumHeadless`/`jsdom`)*.
- Baseline: `develop` tại `1c699a7c221bf53e0eae97fa2e00f938f7d034c8` (PR13). UC033/034 issue11 đã nghiệm thu/merge PR12; UC035 issue14 đã nghiệm thu/merge PR18 `1ebd3f278d95e657949b39d6b7082ab0ee45c717`, issue14 CLOSED COMPLETED. Không hồi tố hoặc mở lại hai issue này. Giới hạn nghiệm thu recovery issue10 không đổi bởi issue15.
- Thay hướng sửa riêng trang Zone trong `feat-orchard-boundary-zones-fe/DELTA-map-first.md` bằng workspace thống nhất; giữ các yêu cầu map-first, màu layer/legend/vertices còn phù hợp. Không thay các quy tắc nghiệp vụ/geometry/auth/concurrency của SPEC nguồn.

## Delta trình bày người dùng chốt ngày 2026-11-17 — planning trước code

User yêu cầu qua ảnh; WHAT được chốt, chưa approval HOW/file edits. Snapshot trước delta `2026-11-17-r39-result` COMPLETE4172/87, manifest `A2B630879FC29F9EF5CE7E9FA7F3836D66C4BB0AE2E182700237F6BD0C272EC2`. Hồ sơ `C:/Users/hhhtt/Downloads/hqscare-fe-navigator/validation/2026-11-17-workspace-header-legend-ui-request.json`.

- Bỏ header cục bộ workspace: tiêu đề lặp, nút Ranh giới vườn, selector phân vùng và spacing/separator thừa; giữ topbar/title chung. Không thay bằng thanh chuyển mode mới. Giữ keyboard alternative, chọn cha để tải rows và entry cấu hình boundary khi chưa có geometry; plan phải chỉ rõ entry trong panel/actions hiện có trước code.
- Giữ MultiSelect visibility độc lập selection. Icon mở/đóng chú giải xuống góc dưới-phải bên trong map; không đè attribution/control/panel toggle. Giữ legend content, keyboard/focus/close/Escape và placement mobile/desktop, không di chuyển nhóm controls khác ngoài yêu cầu.
- Panel phải rộng hơn trên desktop; mobile không ép chiều rộng desktop hoặc gây tràn trang. Tăng cỡ tiêu đề Chi tiết… nhất quán panel liên quan; giữ form/business semantics.
- Bỏ summary tên+badge mã bị lặp phía trên card detail. Card giữ tên một lần, ẩn mã/code trong trạng thái xem. Không xóa stored code hoặc đưa code trở lại tooltip.
- Text một dòng có khả năng tràn dùng ellipsis và PrimeNG `pTooltip` đầy đủ, keyboard/touch phù hợp; không truncate validation/instructions/toạ độ quan trọng hoặc chỉ dựa hover cho thông tin thiết yếu. Giữ accessible names/i18n.
- Boundary không có code/name entity riêng. Zone BE tự gen code khi omit/null; RowCode create vẫn REQUIREDclient. Không bỏ required rowCode, đổi payload/generatedAPI hoặc giả unique-name bằng FE. Auto-code Row và unique tên theo cha cần scope/SPEC/contract BE riêng; normalization/error/concurrency chưa chốt. Giữ publicationPR33, không api:sync.

Cùng Issue15/plan, resume cập nhật HOW/file ceiling/test strategy rồi Navigator snapshot/review trước execution approval hữu hạn. Chưa tick AC/DoD/DONE hoặc nghiệm thu toàn Issue15.

## Delta tương tác người dùng chốt ngày 2026-11-14 — ưu tiên hơn mô tả mode dock bên dưới

Người dùng yêu cầu gộp thanh ba tab và dock ba icon mắt thành **một MultiSelect lớp bản đồ**, bỏ ba icon mắt. Sau đó chốt: thao tác trên đối tượng bản đồ mở panel lớp tương ứng; hover đường viền chuyển cam và khi từ diện tích Boundary đi vào Zone thì ưu tiên Zone, không giữ highlight Boundary phía dưới.

- MultiSelect có đúng ba lớp Ranh giới / Phân vùng / Luống cây, chỉ điều khiển visibility; không phải chọn nhiều mode chỉnh sửa. Bỏ thanh tab chuyển mode cũ và ba nút mắt trùng chức năng. Giữ thông tin/chú giải; không tự đổi các nhóm controls khác.
- Hover chỉ phản hồi thị giác, không mở panel, đổi active target, fit/pan/zoom, tạo draft hoặc gọi API. Chỉ một đối tượng thắng hit-test nhận viền cam; polygon không đổi màu toàn diện tích. Thứ tự ưu tiên mặc định: Row line trong tolerance hợp lý → Zone polygon/biên → Boundary polygon/biên. Trong phần Boundary ngoài các Zone, Boundary được highlight; đi vào Zone thì Zone cam và Boundary trở về style bình thường. Tôn trọng holes và lớp ẩn, không highlight geometry nằm ngoài scope dữ liệu.
- Click/tap/select đối tượng đang hiển thị mở panel read-only đúng lớp/đối tượng qua unified guarded transition, không auto-edit. Active editing mode trở thành state nội bộ theo selection, không giới hạn hit-test browse vào mode cũ. Dirty/reject/pending/unknown/conflict/session-epoch protections vẫn giữ; hover/click không lấy ownership của draft hoặc bypass guards. Trong edit, không để hover che handles/selected/error cues; HOW phải chốt interaction priority rõ.
- Pointer leave, ẩn lớp, thay dữ liệu/selection context, invalidation và dispose phải clear hover đúng; không stale ID/callback, thêm map/listener vòng đời hoặc serialize hover vào payload. Click không phụ thuộc đã có pointermove trước đó; touch/keyboard không đòi hover.
- Giữ một Map/View và viewport khi đổi lớp/target. Tắt lớp đang edit vẫn theo guard/lock hiện hành, không draft vô hình. Rows giữ scope Zone được chọn và current server page; không tải toàn bộ Rows/vườn hoặc tự chọn Zone đầu tiên để hover.
- Người dùng bổ sung trong cùng lượt: **khi lớp chưa có con, chọn đối tượng cha mở panel có action tạo con**. Boundary chưa có Zone → panel Boundary có nút Tạo phân vùng; Zone chưa có Row → panel Zone có nút Tạo luống cây. Action chỉ bắt đầu create draft đúng parent qua guards, không auto submit hoặc gọi mutation ngay. Xác định chưa có con từ dữ liệu authoritative loaded-empty: không suy từ layer ẩn/loading/error/stale hoặc current Row page rỗng trong khi total còn dữ liệu. Cần giải quyết việc tải/kiểm Row scope của Zone được chọn qua contract hiện có; không prefetch toàn vườn. Giữ action tạo mới vốn có khi đã có con, không tự thu hẹp nghiệp vụ thành chỉ tạo được con đầu tiên.
- Bỏ tab không được làm mất lối cấu hình Boundary khi chưa có geometry, chọn Zone để tải Rows hoặc keyboard alternative. Plan phải đề xuất entry gọn vào panel/actions hiện có, không tự tạo một thanh tab thay thế hay mở rộng business/API. Row là cấp cuối của delta này, không suy từ “tương tự các layer khác” thành approval Position/Plant/UC036+. Chưa chọn một thiết kế chi tiết trước khi đọc source.
- UI tiếng Việt, strings English-as-key, dùng PrimeNG hiện cài; giữ 49px targets, responsive, accessibility/non-color cues, dark/light và legend đồng nhất. Cam hover phân biệt được với selected/edit/conflict; cần tests hình học/hit priority và kiểm browser thực, không coi input hover ID hoặc fake CSS là bằng chứng renderer.

**Trạng thái:** yêu cầu delta được duyệt theo chỉ đạo trực tiếp của người dùng; chưa duyệt HOW/code/package/Git/runtime. Snapshot trước cập nhật `2026-11-14-issue15-map-interaction-before-delta`, COMPLETE `B0FE2238B1531E262C12AAEBCEEABDFE520C0A40821F28AEB24851C842DBAD9F`, 4.093 files/87 source test files, plan `7083C68AAB882A2E78A50A07270C1CB20D39FD5805A5ED930F341A6D5613FA6F`. Nghiệm thu baseline `aabe217` là lịch sử còn hợp lệ cho phần không đổi, không chứng minh delta mới đạt. Contract drift PR26 vẫn blocked riêng; delta này không cấp quyền api:sync hoặc triển khai auth/UC mới.

## 1. Mục tiêu và phạm vi

Một entry “Bản đồ vườn” trong sidebar của OrchardOwner, một workspace với ba chế độ **Ranh giới / Phân vùng / Luống**. Người dùng giữ ngữ cảnh không gian khi chuyển việc, không phải chuyển ba màn độc lập và tìm lại vị trí.

Một Map/View sống trong lifetime workspace, một panel chi tiết theo đối tượng, một draft editable tại mỗi thời điểm. Tái sử dụng feature services/controllers/utilities đã được nghiệm thu, không gom mọi nghiệp vụ vào một component lớn hoặc xây generic map framework.

Được thay navigation/routing/composition của ba chức năng sau approval riêng. Giữ contract CRUD, validation, delete/history guards, provider/privacy, precision và owner/session protections hiện hành. Không mở UC036+, vị trí/cây/QR/HTX hoặc toàn UC041–044 chỉ vì gọi màn này là bản đồ chung. Không backend writes từ bước thiết kế, không package mới/sidebar refactor tổng thể.

## 2. Entry, chế độ và lựa chọn

- Đề xuất canonical entry `/orchard/map`, ba chế độ là state nội bộ; orchardId/zoneId/rowId không lên URL path/query/hash hoặc storage. Chưa thay registry/routes thật; tên route là quyết định DRAFT cần chốt trong plan.
- Một mục sidebar “Bản đồ vườn” thay ba entry feature sau migration. Không duplicate entry cũ vô thời hạn; cần mapping route cũ và kiểm back/forward/deep links rõ.
- Đề xuất các URL ID-less cũ `/orchard/boundary`, `/orchard/zones`, `/orchard/rows` làm compatibility entry vào workspace đúng mode, không giữ ba MapEditor riêng. Plan phải chốt cơ chế router/mode và dirty guards; URL có ID cũ vẫn không được dùng chọn context. Không triển khai redirect tự phát hoặc thay URL/browser history khi pending/dirty mà chưa kiểm guard.
- Vào canonical entry mới mặc định chế độ Ranh giới ở trạng thái xem, không tự vào edit. Không tự chọn Zone/Row đầu tiên. Các action tạo/sửa hiển thị theo context/contract hiện hành.
- Đổi mode khi sạch giữ Map/View, center/zoom/provider consent trong workspace, không remount map hoặc fit lại vô cớ. Chọn đối tượng mới/explicit Fit có thể fit chủ đích; initial fit chờ geometry và viewport thật, không giật sau pan/zoom.

| Chế độ | Đối tượng thao tác | Lớp tham chiếu |
| --- | --- | --- |
| Ranh giới | Xem/cấu hình/sửa Boundary và holes theo UC033 | Zones đã được phép tải và có scope rõ, chỉ đọc |
| Phân vùng | Xem/chọn/tạo/sửa/xóa Zone theo UC034 | Boundary và các Zone không active chỉ đọc |
| Luống | Chọn Zone rõ ràng rồi xem/tạo/sửa/xóa Row theo UC035 | Boundary/Zone chỉ đọc, các Row không active không chỉnh đồng thời |

Mode quyết định feature nào nhận pointer/keyboard hit-test. Layer visibility không cấp quyền edit hoặc tự đổi mode. Không click tham chiếu để sửa nhầm lớp khác; multiple hits/hole/boundary-line/row-line hit priority phải có thiết kế và tests trước execution.

## 3. Composition và tương tác

- Mặc định panel đóng, map full-width trong workspace. Click/select mở detail read-only của đối tượng phù hợp mode; bấm Chỉnh sửa mới tạo draft và tương tác edit. Không click-save hoặc auto submit khi finish draw.
- Desktop contextual panel bên phải có fade/reduced motion; mobile/tablet panel dưới map, document scroll, không nested drawer hoặc scroll trap. Map title/dock/actions giữ hệ thống đã nghiệm thu; style theo PrimeNG/Tailwind/base-field và reference, không tự đổi nhóm/vị trí nút.
- Một active draft: Boundary hoặc Zone hoặc Row. Đổi mode/đối tượng/Zone, chuyển trang Row, đóng panel hoặc rời route khi dirty phải xác nhận; reject/X/Escape giữ nguyên mode/selection/geometry/viewport/draft. Không âm thầm giữ ba draft độc lập rồi submit nhầm ngữ cảnh.
- Pending khóa gửi lặp và chuyển target theo rule hiện hành; unknown outcome không auto replay, có explicit read/reconcile/confirm phù hợp. Không dùng unmount UI làm bằng chứng request chưa commit. Session invalidation ưu tiên mask/clear trước callback, không giữ draft người cũ.
- Vertex handles chỉ trong create/edit của active geometry; outer/holes của polygon hoặc vertices của line đồng bộ editor tọa độ/keyboard/undo. View/selected-only không hiện handles. Không Modify lớp tham chiếu, không serialize overlay vào API. Save thành công/Cancel/exit edit/dispose cleanup đúng; lỗi giữ draft theo rule hiện hành.
- Search/select gọn là keyboard alternative cho Zone/Row phù hợp scope dữ liệu, không khôi phục bảng Zone dưới tên khác. Labels/mã/tên được dịch phần UI, không dịch code dữ liệu.

## 4. Lớp, dữ liệu và độ đầy đủ

**Một map không đồng nghĩa tải tất cả dữ liệu hoặc một endpoint aggregate mới.**

- Boundary dùng generated detail có authoritative geometry/RowVersion; bootstrap context không thay detail/token.
- Zones: polygon đầy đủ của vườn qua generated `Orchards_GetAllZones` (`GET /api/orchards/{orchardId}/zones/all`), response `ZoneMapListDto.items: ZoneDto[]`, bỏ bảng và pagination controls Zone. `items: []` là loaded-empty; 409 `Zone.MapReadLimitExceeded` là failure rõ, không giả rỗng/truncate/loop pages hoặc mượn aggregate map để lách limits. Mỗi Zone giữ geometry đầy đủ/holes/closure và rowVersion riêng. Không bỏ paginated endpoint/generated API hiện hữu hoặc đổi UC035 Row pagination chỉ vì chuyển caller Zone.
- Rows: giữ scope Zone người dùng chọn và server pagination của UC035; map chỉ render current page Rows, có nhãn rõ phạm vi/trang/số lượng. Bảng/danh sách phân trang luống vẫn giữ dưới map/panel; không suy bỏ bảng Zone thành bỏ bảng Row. Không claim toàn vườn/toàn Zone đã có đầy đủ Rows.
- Chỉ đọc lớp cần cho mode và các tham chiếu được duyệt; bật layer không tự mở API chưa công bố. Khi dữ liệu layer chưa tải/loading/error/stale phải phân biệt với loaded-empty, không hidden failure hoặc empty giả.
- Layer controls đề xuất bật/tắt các lớp Boundary/Zone/Row thực có trong scope, không Position/Plant. Tắt active-edit layer phải bị ngăn với giải thích hoặc đi qua flow thoát edit/confirm được duyệt; không draft vô hình nhưng còn nhận pointer. Bật/tắt không đổi geometry/selection/payload hoặc tự fit.
- Màu/nét theo loại lớp bám reference, không random từng Zone; selected khác editing và không chỉ dựa màu. Legend tiếng Việt giải thích các lớp/state thực hiện diện; giữ hạ tầng i18n theo `.rules/i18n.md`, không yêu cầu browser EN để nghiệm thu UI task này; không che credits/dock/panel/49px targets. Legend/control responsive, keyboard accessible; exact palette/layout cần đối chiếu Figma trước approval.
- Provider OpenTopoMap hiện hành, defaultOFF/consent/credentialsomit/origin-referrer/credits/maxzoom/lifecycle không đổi. Giữ consent chỉ trong lifetime phù hợp, không persistence hoặc tự bật khi vào/chuyển mode. Không tăng traffic/auto prefetch từ việc map chung.

## 5. Contract và phụ thuộc

Pin FE hiện hành đã sync trong PR13: schema1,056,474 raw bytes, SHA-256 `6ef9d8a7e24e9adb453c328857927df9a0ca0ef8f8d47bdd07cbc34b5c62ff3c`; BE source `55c79bae2f0516efcca10829c4f1ed3c0c70f338`, publication `d4edaeaeae9831c2a1975bf51fd49b26d9d681b0`, mergePR33 `e6b0ed577e9ea8dc526837d13d308a13b8dac968`. API-CHANGELOG publication154,772 raw bytes SHA-256 `534e2675c2f52dcba6b4b0c24d62b11d22f7773463824b83af65a52c1ba37753`. Không api:sync từ checkout BE local/candidate hoặc chỉ vì có publication mới ngoài scope.

AllZones/auto-code đã công bố qua BE PR28 MERGED `a7ad3edba4ccc0df4398515ce42083ad9e36773b`, source `fa9ab9b56515fa018df52ab8fdd8f348ed54a07d`, và được giữ trong schema FE hiện tại. AllZones sắp theo ZoneCode rồi Id; không pagination/metadata. Ba giới hạn độc lập: tối đa250Zones,20,000cặp tọa độ gồm holes/closure,1,572,864byte JSON UTF-8. Vượt bất kỳ giới hạn trả409 `Zone.MapReadLimitExceeded`, không trả subset. Đây là contract budget, không chứng nhận performance FE; plan phải kiểm bound/render với fixture tổng hợp trong scope, không nâng limits hoặc flood runtime.

Publication từng là blocker ở DRAFT0.1.2, nay không còn blocker thiết kế do thiếu API. Plan phải đối chiếu mọi caller Zone/selector UC035 và cache invalidation sau mutation; reuse generated types/functions, không handwritten API shapes hoặc sync lại vô ích. Contract/generated client không chứng minh backend đã deploy hay runtime pass.

Không thay row CRUD/FarPositions semantics: warning chỉ từ validated PUT success/version, không fabricated từ GET hoặc storage; mode/selection/context/session lifecycle phải clear theo SPEC UC035. RowCode immutable, Positions không bị đổi, >2m do BE quyết; unknown/concurrency/version guards giữ nguyên.

### 5.1 Mã phân vùng do backend sinh — áp dụng contract đã công bố

Người dùng đính chính trực tiếp ngày 2026-11-05: **“À nhầm be xong UC 36”**. Mốc hiện hành là **BE hoàn tất UC036 và FE hoàn tất UC035 rồi thống nhất cập nhật**, thay lời nhắc UC034 trước đó. Đây là gate phối hợp, không lệnh ngắt task hiện tại, mở FE UC036 hoặc approval code contract mới ngay.

- UX đích tạo Zone chỉ yêu cầu tên và geometry; bỏ nhập mã. Backend sinh `zoneCode` duy nhất trong vườn, an toàn khi tạo đồng thời; format/uniqueness/error/transaction/migration cụ thể cần BE chốt và công bố. FE không sinh mã bằng tên/thời gian/count và không gửi mã giả để vượt validation hiện hành.
- Giữ mã nội bộ, bất biến khi sửa tên; mã Zone cũ không bị đổi từ delta FE này. Tên làm nhãn chính trên map/selector/panel, mã read-only là thông tin phụ để phân biệt/đối chiếu. Không tự áp uniqueness tên hoặc loại bỏ mã khỏi response trước quyết định contract.
- Contract hiện hành: CreateZone chỉ bắt buộc `zoneName`/`zonePolygon`; `zoneCode` optional nullable. Form mới bỏ input mã và OMIT thuộc tính khi tạo (không gửi chuỗi rỗng/whitespace vốn trả400). Server trả mã `ZN-` +32hex in hoa; FE hiển thị giá trị response, không tự cấp phát/đoán mã. Giữ mã cũ khi edit; xử lý409 `Zone.ZoneCodeAllocationFailed` qua errorCode/traceId, không tự retry mutation.
- Mốc chờ BE UC036/FE UC035 là lịch sử: FE UC035 đã nghiệm thu/merge PR18, published contract hợp nhất đã chứa UC036 cùng Zone PR28, nên không dùng note cũ để HOLD planning. Không suy thành approval UI UC036 hoặc backend runtime.
- Đợt issue15 bao gồm allZones/completeness/limits, auto-code, caller UC035, reference workspace và migration. Dùng pin hiện hành §5, không sửa backend; runtime/deploy và UX/HOW execution kiểm/duyệt riêng.

## 6. Kiến trúc và migration cần chốt trong plan

- Workspace shell sở hữu Map/View và điều phối mode/layer/selection; Boundary/Zone/Row vẫn có service/controller/util hẹp, không copy map lifecycle, không đưa hàng nghìn dòng logic vào template host.
- Map interaction ownership rõ: mode switch detach/attach listeners/interactions qua public OL API, không duplicate layers/listeners/map instances. Canonical saved/draft/projected baselines tách biệt; không reproject untouched geometry để đồng nhất lớp.
- Public data phải synchronous mask theo authenticated/role/session epoch/owner context, all callbacks success/error/finally guards theo operation/selection/context generation. Không sửa auth API/decode token lấy ownerId hoặc generic global store mới để gộp UI.
- Mỗi slice có exact allowlist, import graph/lazy budget hiện hành, plan/snapshot/approval và regression/mutation riêng; không tự nới budget/package/config. Router/menu changes nằm initial nên không hứa delta0kB.
- UC035 đã ổn định/nghiệm thu/merge; lập migration plan dựa source thật tại baseline §đầu. Agent không được sửa4dirty Navigator (CONSTITUTION, SPEC boundary/zone, DELTA-map-first, SPEC workspace), không mang quy trình Navigator vào repo/bộ mẫu. Navigator sửa SPEC; agent chỉ lập plan trong lượt đầu.
- Size tổng thể **XL / Low confidence**, cần khảo sát/tách slices trước approval. Đề xuất thứ tự: (1) UX/state/contract decisions; (2) workspace lifecycle+entry+mode migration; (3) allZones contract/client+map selection/table removal; (4) shared legend/vertices/layer controls+responsive/regression. Đây là phân kỳ DRAFT, không phải bốn task đã giao; phải điều chỉnh seams để mỗi slice có kết quả kiểm chứng và không trộn dirty/runtime/Git.

## 7. Acceptance criteria — Navigator tick sau triển khai

- [ ] AC-W01: Reference/state/routing/migration/contract và exact plan được snapshot/approval; không mở rộng UC036/041+ hoặc bypass contract.
- [ ] AC-W02: Một entry/workspace/Map/View cho ba modes; chuyển mode sạch giữ viewport và không duplicate listeners/API; route cũ ID-less đúng migration, back/forward/dirty guard không mất draft.
- [ ] AC-W03: Zone đầy đủ theo contract mới, không bảng/pagination Zone; Row vẫn scope selected Zone/server page/table và labels completeness trung thực.
- [ ] AC-W04: Select mở đúng read-only detail, edit explicit; chỉ một active draft/interaction, vertices active-only và keyboard đồng bộ; layer hiding không để edit vô hình.
- [ ] AC-W05: Existing CRUD/geometry/holes/canonical/Far/RowVersion/delete rules, unknown/pending/dirty/error-toast và session invalidation giữ đúng; stale callback không hồi sinh state.
- [ ] AC-W06: Layer palette/nét/legend/control match reference, non-color cues, tilesOFF/ON, credits/provider/privacy giữ; không load thêm scope ngoài modes.
- [ ] AC-W07: App thường desktop1440/tablet768/mobile390/320, UI tiếng Việt, focus/keyboard/touch49px/fade/reduced motion và no-overflow được kiểm; reference không thay runtime proof. Browser EN không là điều kiện nghiệm thu UI task này; giữ hạ tầng i18n và các regression programmatic EN theo `.rules/i18n.md`.
- [ ] AC-W08: Independent gates/API immutable/license/budget/regression và copied assertion mutations có RED→byteRestore→GREEN; không skip/nới workers/timeout/budget. Chỉ Navigator nghiệm thu; issue hoàn tất khi acceptance + merge thật.
- [ ] AC-W09: Sau mốc phối hợp đã xác nhận, contract sinh mã Zone có publication/approval; form tạo chỉ tên+geometry, mã do BE trả/duy nhất theo scope đã chốt, tên là nhãn chính và mã phụ read-only. Mã cũ/rename/concurrent creation được kiểm theo migration contract; FE không tự sinh mã hoặc đoán uniqueness tên.

## 8. Trạng thái kế tiếp

Người dùng giao làm issue15 ngày2026-11-08. Navigator cho phép `/start-task` lập DRAFT plan và khảo sát source/reference read-only, dừng chờ Navigator duyệt trước code. Cần mapping reference cũ Orchard-Map file `LTPu9fC0G9xRnnkKm08QRj` (SPEC nguồn §4.2/4.3) với layout mới theo §§2–4; reference cũ không tự chứng minh workspace mới đã visual-approved. Plan phải nêu concrete desktop/mobile state/control layout, reuse seams, migration/interaction ownership và slices có kết quả kiểm chứng; không yêu cầu người dùng duyệt lại các lựa chọn đã chốt. Chưa tạo/sửa Figma workspace hoặc code/sync/package/Git/runtime từ bước lập plan này. Issue11/14 không mở lại, không tạo issue trùng hoặc chuyển sang UC036+ trong execution issue15.
