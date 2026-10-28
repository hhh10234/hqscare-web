# ADR-FE-004 — Route registry chung

- Ngày: 2026-09-29; cập nhật 2026-10-05
- Quyết định: **APPROVED — phần public routing/layout/menu/title**
- Phê duyệt: người dùng duyệt plan Bước 5 r4 ngày 2026-10-04 16:54 +07:00; chấp nhận cú pháp model
  `Record<string, RouterItemModel>` và `role?: string[]` ngày 2026-10-04 20:47 +07:00.
- Kiểm chứng: **ĐÃ TÍCH HỢP, CHẠY ĐẠT** — Bước 5 DONE ngày 2026-10-05, navigator review r3.
- Auth/guard/role inheritance: **chưa được duyệt triển khai**, cần SPEC auth FE riêng.

## Bối cảnh

Người dùng cung cấp RouterChildModel/RouterItemModel với title/router/path/displayInNav/icon/protected/role/child optional.
Model hiện hành ở `.rules/routing.md`: dùng Record và string[] tương đương kiểu gốc để phù hợp lint có sẵn.
Backend roles sẽ thay, không thiết kế guard chỉ cho Admin/Customer. Approval scaffold không cấp quyền triển khai auth.

## Quyết định Bước 5

- Registry là nguồn path/link/menu/title duy nhất. Path tương đối, router nội bộ tuyệt đối, title là key i18n `nav.*`.
- Registry typed bằng `satisfies RouterChildModel`; ba route Home `/`, Demo `/demo`, NotFound `/404` đều ghi
  `protected: false`, không role. Home/Demo hiện trong menu; NotFound ẩn menu; URL lạ redirect về NotFound qua registry.
- `routeFor` giữ path/title/`data.routeItem` nhất quán; options chỉ cho `loadComponent`, không spread options.
  Từ chối protected thiếu/true, có role kể cả mảng rỗng, thiếu path/title, child không rỗng; không âm thầm bỏ cờ bảo vệ.
- Cả ba page lazy. Chưa đăng ký route lồng; invariant cấu trúc metadata được kiểm đệ quy qua fixture cha/con.
- Không tạo `toUrl` hoặc bật `withComponentInputBinding` khi chưa có route params.
- Public menu dùng PrimeNG Menubar, nhãn từ `translateObjectSignal('nav')`; home active exact.
  Phân biệt link và group: chỉ bỏ group không có router khi không còn con hiển thị; link có router vẫn giữ.
- `AppTitleStrategy` dùng `switchMap` + `selectTranslate`, template `common.title.withPage` và `common.brand.name`.
  Không dịch đồng bộ trước khi từ điển nạp. Toast và outlet ngoài điều kiện chờ dịch.
- Link Landing/404 là native anchor dùng RouterLink và PrimeNG ButtonDirective, đúng một Tab stop.
- Header 375px cho phép fallback flex-wrap; toast breakpoints co trong viewport. Không đổi budget initial 900 kB / 1.2 MB.

## Phần không được triển khai trong scaffold

Guard, auth state, role thật, menu theo session, returnUrl sau login. Cần SPEC auth FE APPROVED.
Lúc đó mới chốt role rỗng/inheritance/filter/guards; test từ chối protected metadata không đồng nghĩa đã có security guard.
Không tạo fake AuthService chỉ để cho test/menu guard xanh.

## Kiểm chứng và bằng chứng

Plan `.sdd/plans/2026-10-04-scaffold-step-5-public-routing.md` giữ approval, các vòng review, sai lệch và nghiệm thu r3:

- Invariant path/router/title, routes thật ↔ registry, reject protected/role/options override, lazy navigation/404.
- Menu group/link, home exact; title VI/EN và huỷ luồng route cũ; toast/outlet trước khi dịch nạp; theme click DOM thật.
- Navigator chạy lại 6 lệnh: build/lint/format/test/api:check/licenses đạt, 15 spec / 75 test.
- Mutation độc lập r2 bắt 7/7 ca; r3 bắt thêm tabindex âm ở cả Landing/404; restore đúng SHA-256 rồi test xanh.
- Browser navigator CDP `nav-20` r2: profile sạch, Tab/Enter/click không reload, locale/theme, deep link/404,
  header/toast 375px, console 0 error/warning. Không gán bằng chứng này thành MCP của agent; ngoại lệ ghi trong plan.
- Initial bundle 723.59 kB (baseline Bước 4: 776.41 kB); Demo 148.28 kB, NotFound 1.16 kB, Landing 1.06 kB lazy.

Các test role/guard/returnUrl vẫn thuộc task CORE về sau; không báo auth đã DONE chỉ vì registry pass.

## Bổ sung đã duyệt — guard settlement theo Q17, 2026-10-16

Phần public Bước5 và bằng chứng trên giữ nguyên theo thời điểm nghiệm thu. Auth plan chính r10 đã được người dùng duyệt ngày 2026-10-13; ngày 2026-10-16 người dùng duyệt phụ lục Q17 r10 gồm LOGIN_IN_PROGRESS/6a. Vì vậy các câu “auth chưa duyệt” ở lịch sử Bước5 không ngăn triển khai đúng plan auth hiện hành; không mở rộng sang tính năng/role mới.

Guard protected/guest phải await bootstrap/reconcile settlement dùng chung; không tự đọc storage hoặc quyết định từ checking, không redirect giả khi worker cũ nhường owner xử lý epoch mới. Owner không await ngược worker/worker không await owner; request E1 không replay bằng token E2. Thiết kế đồng bộ/commit được ghi ở ADR-FE-006 và SPEC FE-AUTH-012..015, không thay registry/path/role đã duyệt trong plan chính. Q17 hiện APPROVED chờ triển khai, runtime UNVERIFIED, không kế thừa bằng chứng browser Bước5 thành nghiệm thu auth.

## Bổ sung đã duyệt — routing/layout shell r2, 2026-10-18

- **APPROVED bởi người dùng:** “Duyệt” sau review plan r2, snapshot trước approval
  `2026-10-18-routing-plan-r2` (manifest `B1E6EDB5D2DCA4E6B04C438DDE3CA35153923DDA8184F2E89C6586D6F8A04205`).
  Đây là approval triển khai, **chưa có bằng chứng runtime của refactor**. Lịch sử nghiệm thu Bước 5 giữ nguyên.
- Root App chuyển thành outlet gốc và một toast toàn cục; AppLayout là shell route rỗng có outlet trong body.
  Home/demo thuộc shell; auth login/register, 403/404 là nhánh ngoài layout. Giữ URL, menu/title và bootstrap cấp app.
- Feature landing/demo/auth có route config lazy qua loadChildren và page lazy qua loadComponent. Các mount rỗng là
  route kỹ thuật không title/data/guard, cùng wildcard 404 được whitelist. Không đặt auth ngầm trên layout.
- Registry vẫn là nguồn page path/link/title/metadata. `routeFor` giữ leaf-only và reference `data.routeItem`, roles/guard
  hiện hành; không mở rộng generic helper hoặc clone item để override path. Leaf giữ path từ registry dưới mount rỗng.
- Chấp nhận trade-off có thể tải nhiều route-config chunk khi match delegate rỗng, không hứa mỗi URL chỉ tải một chunk.
  Cấu trúc lồng sâu/prefix khác sau này cần quyết định riêng, không tự mở rộng model ở task hiện tại.
- Kiểm invariant đệ quy lazy tree và fixture App thật cho root toast/outlet, shell mount–unmount, title/i18n. Guard thật
  có test deferred settlement, mutation assertion RED → restore byte/hash → GREEN; browser desktop/375px qua UI có sẵn.
- Không đổi auth/token/lock/epoch, API, packages hoặc thêm page chức năng mới. Task auth foundation giữ REVIEW do blocker
  môi trường thật 429/Retry-After0/CORS; approval này không miễn hoặc nghiệm thu thay task auth.
- Plan: `.sdd/plans/2026-10-18-refactor-routing-layout-shell.md`; review Navigator:
  `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-18-routing-plan-r2\review.md`.

## Đường dẫn sau refactor core/shared — nghiệm thu 2026-10-26

- Registry hiện ở `src/app/core/routing/constants/routes.constants.ts`; model ở
  `src/app/core/routing/models/router-item.model.ts`, options ở `models/route-for.model.ts`.
- `routeFor` và guards giữ tại module root `src/app/core/routing/`; consumers import trực tiếp owner files,
  không compatibility re-export. Không đổi quyết định routing, role, URL hoặc trạng thái APPROVED của ADR này.
- Plan `2026-10-25-refactor-core-shared-structure` đã được Navigator nghiệm thu DONE; review
  `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-25-refactor-core-shared-result-r2\review.md`.
  Đây không phải nghiệm thu lại auth hoặc bằng chứng browser multi-tab.

## Bổ sung đã duyệt — auth URL prefix r2, 2026-10-18

- Người dùng “Duyệt” plan `2026-10-18-refactor-auth-url-auth-prefix` r2 kèm hai làm rõ của Navigator; snapshot trước
  approval `2026-10-18-auth-url-plan-r2`, manifest `B7BB42CE46CB9B6E36470821CB36D0C59649C5316F66B291C47BA0A023126B0A`,
  plan SHA `E60B92E1766DA7FBB30EAB0E39F246D70C1C51FC9816476DD8835038BE3B3C0C`. **APPROVED triển khai, runtime chưa nghiệm thu.**
- Chọn prefix trong registry leaf: `auth/login` và `auth/register`, router tuyệt đối tương ứng; không thêm group/helper
  hoặc đổi empty auth delegate ngoài AppLayout. Metadata/guards/menu/title giữ nguyên.
- Chấp nhận ba redirect technical full-match `/auth` và `/login` tới login mới, `/register` tới register mới.
  Dùng RedirectFunction trả UrlTree giữ snapshot queryParams/fragment; không ghép chuỗi query. Alias cũ chỉ phục vụ
  tương thích link bên ngoài, không là đích navigation nội bộ. AuthService/error interceptor chỉ đổi target/import
  sang registry; không đổi token/storage/lock/epoch/HTTP algorithm. ReturnUrl không được quay vào primary segment `auth`.
- Invariant whitelist exact vị trí/path duy nhất/count/target/metadata, giữ wildcard riêng và các whitelist đã duyệt.
  Router tests giữ query/fragment lồng/encoded; canonical URL assertions độc lập, cập nhật cả negative assertions chống
  stale redirect. App fixture/guard settlement và mutation RED → restore/hash → GREEN giữ yêu cầu hiện hành.
- Không package/config/API/BE, không POST auth hoặc lặp Ca B/refresh hai tab. Auth foundation vẫn REVIEW, Ca A/Q17-P2
  là cổng riêng; không dùng approval này để nghiệm thu hoặc miễn tiêu chí của task khác.
- Review: `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-18-auth-url-plan-r2\review.md`.

