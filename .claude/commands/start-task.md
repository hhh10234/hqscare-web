---
description: Bắt đầu một task mới theo ADD — nạp rule, viết Execution Plan, dừng chờ duyệt
---

Bắt đầu task dưới đây theo quy trình ADD. Làm đúng thứ tự:

1. Nếu `AGENTS.md` chưa có trong context, đọc nó ở thư mục gốc repo. Đọc `.rules/task-management.md` và issue Navigator đã giao trong yêu cầu; thiếu link/số issue thì báo Navigator và dừng, không tự tạo issue. Đối chiếu mục tiêu, phạm vi, AC, phụ thuộc và estimate S/M/L/XL (lý do + confidence). Ghi issue/estimate vào plan; khác đáng kể thì đề xuất kèm lý do để Navigator cập nhật trước approval, không tự giảm AC/test hoặc mở scope.
2. Tra bảng "ĐỌC GÌ TRƯỚC KHI LÀM GÌ" trong `AGENTS.md`, xác định các file `.rules/*.md` liên quan. Đọc TOÀN BỘ các
   file đó, không đọc lướt. Task dùng component PrimeNG: tra MCP `primeng` cho từng component sẽ dùng.
3. Phân loại task là CORE hay SHELL (ranh giới ở `CLAUDE.md` › "HÀNH VI MONG ĐỢI").
   CORE mà không có `.sdd/specs/feat-*/SPEC.md` được duyệt: DỪNG, báo thiếu spec, không viết plan.
4. Nếu yêu cầu còn mơ hồ ở điểm ảnh hưởng thiết kế (không phải chi tiết HOW): hỏi trước, tối đa 3 câu, rồi dừng.
5. Copy `.sdd/plans/_template.md` thành `.sdd/plans/YYYY-MM-DD-<slug>.md`, điền đủ Intent, Definition of Done,
   Execution Plan (file tạo/sửa/không đụng, test strategy, rủi ro, giả định), Status = DRAFT. Dòng Session: chạy
   `Get-Date -Format 'yyyy-MM-dd HH:mm zzz'` rồi chép kết quả — không tự điền giờ.
6. Nếu phát hiện mâu thuẫn giữa rule/ADR/code hiện có ảnh hưởng tới task: ghi vào plan và báo rõ. Không tự chọn một
   cách hiểu rồi âm thầm làm theo. Giữ nguyên các ADR trong `.sdd/rfcs/`.
7. Trong plan phân biệt yêu cầu đã chốt và đề xuất cần duyệt; liệt kê package/version và tác động global nếu có.
   Việc template có một cấu hình không chứng minh người dùng đã duyệt cấu hình đó.
8. Trả lời ngắn: đường dẫn plan, rule đã đọc, MCP đã gọi thật, tóm tắt bước và các quyết định cần duyệt.
   **DỪNG.** Người dùng gửi plan cho navigator review. Navigator chụp snapshot trước khi người dùng duyệt.
   Agent không tự chụp thay rồi gọi đó là snapshot navigator, không tự đánh dấu plan APPROVED.

Chỉ bắt đầu code khi plan có mốc snapshot navigator thành công và người dùng duyệt đúng phiên bản plan đó.
Đổi nội dung thực hiện/phạm vi sau snapshot → navigator review và chụp mốc mới; không tái dùng mốc cũ cho phạm vi mới.
Điền mốc snapshot/approval hoặc cập nhật tiến độ không làm đổi Execution Plan; hash tham chiếu **bản plan trong snapshot**,
không phải hash file đang tiếp tục ghi tiến độ. Bản được duyệt phải xác định được từ snapshot đó.
Sau khi được duyệt: đổi Status = IN PROGRESS, làm từng bước, cập nhật checkbox **tiến độ**, ghi Issues/Failed Attempts
trước khi đổi hướng. Xong chạy `/check-constraints`, dừng ở REVIEW. DoD/AC và DONE dành riêng navigator.

Task: $ARGUMENTS
