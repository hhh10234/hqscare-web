# .rules/testing.md — Test, browser và bằng chứng

> Test không chỉ cần xanh; phải chứng minh bắt được lỗi thật. Navigator nghiệm thu riêng.

## Runner và lệnh

- Vitest 4 qua `@angular/build:unit-test`, jsdom đã dùng từ Bước 1; kiểm package lock để biết version thật, không tự nâng.
- Test cạnh source; `npm test -- --watch=false` dùng local CLI, không npx tự tải thiếu dependency.
- Mỗi lệnh kiểm chứng chạy qua `.claude/tools/run-evidence.ps1` từ tool PowerShell (cú pháp ở AGENTS › BẰNG CHỨNG
  THẬT). Wrapper ghi stdout/stderr và `EXIT_CODE` thật, từ chối ghi đè; path tương đối tính từ vị trí PowerShell hiện tại.
- Tham số truyền dạng mảng, vd. `-CommandArgs @('test', '--', '--watch=false')`; dùng `npm.cmd`, không `npm.ps1`.
  Không sửa wrapper, không tự viết/sửa log bằng Write/Edit. Navigator giữ bản gốc riêng để tự chạy lại.
- Dòng summary count chép từ runner, không tự tính theo số `it(` rồi gọi là test đã pass.

## Zoneless

- Không `fakeAsync`, standalone `tick()` từ core/testing, `waitForAsync`, `flush` phụ thuộc Zone.
- `TestBed.tick()` của Angular21 là API khác với standalone fakeAsync tick; dùng khi cần flush Angular synchronization,
  không mô tả là timer clock. Sau state/input dùng `await fixture.whenStable()`, setInput qua componentRef.
- Fake timer Vitest chỉ khi test thời gian thật cần, restore trong afterEach; không tạo timer để ép UI render.
- provideHttpClient trước provideHttpClientTesting; HttpTestingController verify afterEach, không gọi mạng thật.
- Mock service khớp return type: Api.invoke Promise dùng mockResolvedValue; nếu abstraction được duyệt trả Observable
  thì mock Observable, không trộn. Fixture `satisfies` model sinh, không any/cast để che sai schema.
- Test provider/interceptor wiring khi thứ tự ảnh hưởng auth/lỗi; không miễn toàn bộ app.config chỉ vì là config.

## RED → restore → GREEN

- Plan nêu mutation cụ thể cho từng nhóm test mới. Thực hiện trong scope đã duyệt, log lần RED rồi restore và log GREEN.
- RED phải là assertion liên quan hành vi bị phá, không syntax/build error, timeout không rõ nguyên nhân hoặc test chưa chạy.
- Detector convention/license/drift cần fixture vi phạm, không chỉ pass trên code đúng.
- Không sửa BE thật để mutation; dùng fixture temp, không xoá file người dùng hoặc dùng git reset khi repo chưa git.
- Harness/fixture ngoài repo phải là bản chép thật.
  - Không dùng junction/symlink trỏ vào repo (kể cả `node_modules`): script tưởng chạy cô lập nhưng thật ra ghi vào repo.
  - Trước khi xoá thư mục tạm, xác minh path nằm trong vùng tạm được sở hữu; kiểm reparse point ở cả root và mục con
    bằng cách duyệt không đi theo link. Kiểm `(Get-Item $path).Attributes` ở root **không đủ** nếu bên trong có junction.
    Không `Remove-Item -Recurse` thư mục có thể chứa junction (PowerShell 5.1 có thể xoá luôn thư mục đích).
    Gặp link thì dừng; chỉ gỡ chính junction đã xác minh bằng `[System.IO.Directory]::Delete(path)` không đệ quy,
    không duyệt vào đích. Không xoá snapshot/validation/evidence để làm sạch báo cáo.
  - Liệt kê và dọn mọi file/thư mục tạm đã tạo, kể cả ngoài repo.
- Script kiểm tự in PASS/SUCCESS phải dựa trên assertion của đúng nhánh cần thử (vd. thấy thông báo của nhánh đó và
  trạng thái file sau khi chạy), không chỉ dựa exit code hay thư mục tồn tại.
- Không ghi fixture đè lên file thật trong repo khi ca kiểm làm được trong harness. Nếu buộc phải làm: lưu bản gốc
  trước, khôi phục bằng lệnh có log evidence, rồi đối chiếu hash.
- Navigator tự mutation lại để kiểm chất lượng test, không lấy tuyên bố agent làm nghiệm thu.
- Mutation phải phá file chạy thật (vd. `app.config.ts`), không phá bản provider chép trong spec. Test cấu hình dùng
  `appConfig.providers` thật; spec tự dựng provider riêng không bảo vệ được cấu hình app (bài học Bước 4).
- Không skip/only/todo/expect(true), snapshot toàn DOM hoặc sửa expectation để hợp thức hoá bug.
- Link điều hướng cần assert href lấy từ registry, `tabIndex === 0`, và chỉ một điểm dừng Tab.
  Selector `a, button, [tabindex]:not([tabindex="-1"])` vẫn đếm anchor tabindex âm: điều kiện cuối không áp dụng
  cho các nhánh trước. Với link fixture đang hiển thị, lọc bằng `HTMLElement.tabIndex >= 0` và assert link cụ thể.
  Lọc này không chứng minh đầy đủ khả năng focus của mọi DOM (hidden/disabled/inert phải xét riêng khi có).
  `.focus()` thành công không chứng minh Tab tới được; browser phải thử Tab/Enter/click thật. Mutation thêm
  `tabindex="-1"` vào template thật của mỗi link phải làm assertion tương ứng đỏ.

## Browser thật

Dùng MCP `chrome-devtools` (cấu hình ở phạm vi user, kiểm bằng `/mcp`). Không có server này → ghi UNVERIFIED,
không thay bằng mô tả suông. Báo lỗi "The browser is already running" nghĩa là phiên khác đang giữ profile Chrome dùng
chung: ghi UNVERIFIED và báo; không xoá/khoá profile, không sửa cấu hình MCP để lách.
Chạy lại một lệnh MCP có `filePath` thì dùng tên file mới, không ghi đè file bằng chứng cũ.

1. Chạy dev server nền, quan sát ready **và** terminal error/exit; không thấy log không có nghĩa thành công.
2. Lấy pageId từ new_page/list_pages; dùng pageId đúng cho navigate/click/fill/snapshot/evaluate.
3. Thao tác thật rồi take_snapshot hoặc screenshot với filePath mới trong evidence. Kiểm UI đổi khi dùng signal,
   không chỉ screenshot trạng thái đầu. Theme/layer cần computed styles, locale cần html lang/label/title.
4. list_console_messages(error/warn) trả inline, không có filePath: plan ghi tool call/pageId và tham chiếu transcript
   thật. Không chép thành file evidence bằng Write; navigator có thể đối chiếu transcript hoặc tự gọi lại.
5. evaluate_script nên trả chuỗi khi dùng Gemini9router; filePath lưu trực tiếp tool output nếu tool hỗ trợ.
   Không read/dump auth state/token/cookie. Screenshot/a11y có dữ liệu cá nhân phải dùng fixture an toàn.
6. Mỗi evidence ghi trang, thao tác, expected/observed, tool reference. Không tự bịa pageId hoặc kết quả khi MCP lỗi.
7. Chỉ mô tả ảnh/snapshot đúng những gì file thể hiện; navigator mở từng file để đối chiếu. UI thoáng qua (toast tự đóng
   sau 3 s) không chụp kịp qua MCP vì mỗi lệnh mất vài giây: bấm rồi đọc DOM trong cùng một `evaluate_script`, hoặc dùng
   snapshot trả về ngay trong lệnh click. Overlay có motion: đợi `opacity` bằng 1 rồi mới chụp.
8. Kiểm cả lần tải đầu với storage trống, trước khi đổi ngôn ngữ/theme: lỗi nạp dịch chỉ lộ ra ở lần render đầu.
9. Chờ Angular cập nhật DOM và animation kết thúc trước khi click/đo/chụp; root dark class đổi chưa chứng minh label
   hoặc outlined của button đã render xong. Ghi cùng một frame/trạng thái khi đối chiếu số đo với ảnh toast.
10. Bằng chứng do navigator tự kiểm (vd. CDP bằng profile tạm riêng) phải ghi đúng người thực hiện, driver và log.
    Không gán thành tool MCP của agent hay xoá trạng thái UNVERIFIED của lần MCP thất bại. Đây không phải quyền cho
    agent tự thay driver/sửa cấu hình MCP khi bị chặn; ngoại lệ nghiệm thu phải được navigator ghi rõ trong plan.

## Phạm vi

- Generated code không viết unit test tay cho mọi file; api:check kiểm drift, build kiểm kiểu.
  Hai việc này **không chứng minh** endpoint chạy đúng hoặc contract đủ field.
- Coverage>=80% business logic mới theo CONSTITUTION; package coverage cần duyệt ở plan khi có logic nghiệp vụ.
- Scaffold chưa có auth/user API thì không dựng test giả cho nghiệp vụ chưa làm để tăng count.

## Kiểm chứng bổ sung Q17 r10 — đã được duyệt 2026-10-16

- Thực hiện §8 R24–R41 và mutation theo đích/assertion của phụ lục, giữ các regression trước. Lỗi compile/harness không tính RED hành vi. M23 equivalent/N/A trên integration; synthetic branch test có nhãn, không gán private dirty rồi tuyên bố hồi quy production.
- I/O từng getter/boundary answer/refresh resolve/reject: kiểm caller anonymous, query/HTTP không thừa, dirty terminal. Local login thật qua lock/commit khi bootstrap refresh cũ pending: cả success/error đến muộn và getter tốt/lỗi phải giữ phiên/token mới; không dùng gán private memory thay login integration. Phiên mới checking phải handoff và caller chờ hydrate.
- T9 test pre-write stale/cancel không ghi; crash từng bước trước/ở/sau6a, lỗi clearTombstone abort, lỗi6b/orphan marker cũ giữ phiên đã commit; validateAttempt và nguồn pill. Nối M29/M30 với guard/outcome thật; M30 có thể cleanup ngay catch, ghi đúng failure quan sát thay vì mặc định owner rerun.
- Browser/BE §9 sau review code/test; quyền local/BE/test account đã cấp, không hỏi lại. Dùng hook hai chiều có teardown; thử mất từng chiều/tất cả broadcast và wake-up, logout/reuse/request epoch isolation. Không in cookie/token/password kể cả fixture runtime. Thiếu khả năng browser thật ghi UNVERIFIED, không thay bằng model.
- Trước khi trả REVIEW: chạy 6 lệnh build, lint, format:check, test --watch=false, api:check, check:licenses qua wrapper; log tên mới, khôi phục đúng hash sau mutation, không sửa log cũ. Navigator nghiệm thu độc lập, agent không tick DoD/AC/DONE.
