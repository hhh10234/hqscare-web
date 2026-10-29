## Thay đổi gì

<!-- 1–3 câu. Chỉ tạo PR khi có quyền Git trong giao việc/approval; nhánh riêng vào develop, không tự merge. -->

Issue: Refs #____
<!-- Chỉ Navigator chuyển sang Closes #N sau nghiệm thu và khi PR hoàn tất toàn issue. Task cũ không bắt tạo issue hồi tố. -->
Estimate: ____ · Confidence: ____ · Đối chiếu/chênh lệch đã chốt: ____
Navigator acceptance: Pending
<!-- Chỉ ghi tên plan và metadata an toàn; không upload plan/log/transcript thô. -->

Plan: `.sdd/plans/____.md` · SPEC: `____` hoặc N/A (SHELL)
Snapshot trước duyệt: `____` · Approval đúng phiên bản plan: `____`

Agent báo PASS/FAIL/N/A/UNVERIFIED với evidence, **không tick các ô nghiệm thu dưới đây**. Chỉ navigator tick sau review.
Generated output được miễn style/lint code viết tay, không miễn kiểm drift hoặc build.

## Checklist

### Phạm vi và quyết định
- [ ] Chỉ sửa file/package/config trong plan được duyệt; không tự init git
- [ ] Không biến đề xuất Transloco/Aura/helper/resource thành quyết định đã duyệt khi chưa có approval
- [ ] Task scaffold không có login/token/guard/role session; CORE có SPEC FE APPROVED

### Angular và cấu trúc
- [ ] Component OnPush, state UI signal/computed; không vá zoneless bằng NgZone/detectChanges/timer
- [ ] Không tự viết NgModule/CommonModule tổng hợp; module PrimeNG import đúng v21 được phép
- [ ] Control flow mới, track ổn định; inject ở injection context; không decorator/constructor pattern cũ
- [ ] Nếu dùng resource: plan đã duyệt experimental, đọc value sau hasValue; không dùng cho mutation
- [ ] Alias/chiều phụ thuộc đúng, test detector có fixture vi phạm thật
- [ ] Tên file theo `.rules/angular.md`: không `*.component.ts`/`*.directive.ts`, service `*.service.ts`; sinh bằng `ng generate`
- [ ] Component gọi API qua service; không HttpClient/URL nghiệp vụ viết tay

### API
- [ ] Không sửa tay output sinh/schema; api:check xanh từ Bước 3
- [ ] Mỗi sync có SHA-256 đầy đủ thật và version generator thực tế
- [ ] Global generator đã xử lý đúng plan; script dùng local pin nếu đề xuất đó được duyệt
- [ ] Schema thiếu field/header/shape → ghi yêu cầu BE, không DTO tay hoặc cast để vá
- [ ] Không lấy generate/compile/drift pass làm bằng chứng gọi API thật thành công

### UI/i18n/routing
- [ ] Từ Bước 4: key đủ vi/en, runtime locale/theme cập nhật; storage lỗi vẫn dùng được
- [ ] PrimeNG/Tailwind layer, light/dark và responsive đã kiểm browser/computed styles, không chỉ build
- [ ] Entry Tailwind `src/tailwind.css` vẫn là CSS; file `.scss` không `@apply`/`@reference`/`theme()`, không `@import` (dùng `@use`), không file `.scss` rỗng
- [ ] Route/menu/title theo registry nếu ADR-FE-004 được duyệt, không nguồn URL trùng lặp
- [ ] Scaffold từ chối route protected khi guard chưa có; không silently bỏ protected
- [ ] Task HTTP sau này: dịch errorCode, traceId khi có, status0 dùng lỗi mạng, validation không map vẫn có fallback

### Bảo mật (N/A nếu chưa làm lớp tương ứng)
- [ ] Không token/password/secret trong code/log/plan/evidence; environment không chứa secret
- [ ] Không bypassSecurityTrust/innerHTML dữ liệu ngoài/eval/new Function
- [ ] Bearer chỉ cho origin API chính xác và path dưới `/api/`; không URL prefix match, không gửi asset/i18n/domain khác
- [ ] Request public auth không bearer/refresh; interceptor không đệ quy, không toast 401 đã khôi phục
- [ ] returnUrl kiểm nội bộ, từ chối URL ngoài và dạng mơ hồ

### Kiểm chứng
- [ ] Build 0 error/0 warning; lint/format xanh đối với code viết tay
- [ ] Test hiện có xanh; mỗi nhóm test mới RED đúng nguyên nhân qua mutation, restore và GREEN
- [ ] Không skip/only/todo/expect(true) hoặc sửa test để hợp thức hoá code sai
- [ ] check:licenses từ Bước 2 xanh; không package ngoài phạm vi/force/legacy-peer-deps
- [ ] Log do lệnh tạo, không ghi đè, giữ exit code gốc; UI đổi có browser evidence thật
- [ ] Thiếu script chỉ N/A trước bước sở hữu; UNVERIFIED không được coi là đạt

### SPEC và review
- [ ] CORE: SHALL có code/test, Out of Scope không xuất hiện, mỗi AC có kiểm chứng
- [ ] Navigator đối chiếu transcript agent với evidence, tự chạy lại và mutation kiểm test mới
- [ ] Quyết định mới đã gửi navigator cập nhật ADR, agent không tự sửa ADR
- [ ] Người duyệt giải thích được code cho thành viên khác (CONSTITUTION Điều 6)
