# Theo dõi task của agent triển khai

Áp dụng task mới từ 2026-10-29; task cũ không bắt tạo issue hồi tố.

## Issue được giao và plan

- Đọc issue Navigator giao để hiểu mục tiêu, scope, AC, phụ thuộc và estimate. Thiếu issue cho task mới: báo Navigator và dừng; không tự tạo issue.
- Agent không quản lý assignee, label, milestone hoặc taxonomy GitHub. Đó là việc điều phối của Navigator, không thuộc task triển khai mặc định.
- Issue giữ yêu cầu; plan local giữ cách triển khai, file/package/config, test strategy, snapshot/approval và bằng chứng. Issue không thay SPEC CORE APPROVED hoặc approval.
- Plan ghi link issue và estimate sơ bộ S/M/L/XL, rationale, confidence High/Medium/Low. Đối chiếu với công sức triển khai, test, kiểm chứng và review; thời gian chờ/ngày mục tiêu tách riêng.
- Đề xuất điều chỉnh estimate kèm lý do để Navigator chốt trước approval nếu khác đáng kể. XL cần khảo sát/tách trước triển khai. Không giảm AC/test, nới gate hoặc mở scope để khớp size.
- Nếu issue/plan mâu thuẫn hoặc scope/AC/phụ thuộc thay đổi, báo và dừng phần chưa được duyệt. Sửa issue không tự mở rộng approval.

## Thực hiện và trả sửa

- Dùng ba command hiện có: `/start-task` cho task mới; `/resume-task` rồi `/check-constraints` khi sửa sau REVIEW.
- Trả sửa giữ cùng issue/plan nếu scope không đổi, nêu review và baseline cụ thể; chỉ làm phần sửa đã được giao/duyệt.
- Phải có snapshot Navigator trước approval và approval đúng phạm vi. Agent không tự xác nhận các mốc này.
- Chỉ tick tiến độ, báo PASS/FAIL/N/A/UNVERIFIED, kết thúc REVIEW. Không tick AC/DoD, đánh dấu DONE hoặc đóng issue; CI xanh/merge không thay nghiệm thu.

## Git và bàn giao khi được giao quyền

- Repo đã có Git, default branch develop. Chỉ commit/push/PR khi có quyền trong giao việc/approval.
- Dùng nhánh riêng từ baseline origin/develop đã fetch/kiểm; commit và PR tiếng Anh. Không tự init lại, push thẳng main/develop hoặc merge.
- PR tham chiếu issue bằng Refs #N khi chưa nghiệm thu hoặc chỉ hoàn tất một phần. Không tự dùng Closes #N; Navigator quyết sau nghiệm thu trọn issue. Quyền Git không bao gồm quyền nghiệm thu.
- Giữ plan/log/transcript/snapshot/evidence local theo quy tắc hiện hành; không force-add hoặc upload raw hồ sơ. Chỉ bàn giao tên plan, metadata an toàn, commit/PR/CI và tóm tắt cần thiết; không bí mật/dữ liệu riêng.
- Quy trình điều phối nội bộ của Navigator không nằm trong repo FE hoặc bộ mẫu agent triển khai.
