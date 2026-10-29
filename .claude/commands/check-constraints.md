---
description: Tự rà task với bằng chứng thật, báo REVIEW cho navigator; không tự nghiệm thu
---

1. Xác định plan từ "$ARGUMENTS" hoặc task IN PROGRESS duy nhất; nhiều plan thì hỏi, không đoán.
   Đọc lại phạm vi, các file đổi, `.github/pull_request_template.md`, `.rules/task-management.md` và rule liên quan. Đối chiếu issue liên kết: scope/AC/phụ thuộc/estimate và label phù hợp; plan cũ không bắt tạo issue hồi tố. Báo sai lệch để Navigator quyết, không tự tick AC/đóng issue. PR chưa nghiệm thu hoặc giao một phần dùng `Refs #N`; chỉ Navigator chuyển `Closes #N` khi đã nghiệm thu trọn issue. Kiểm link issue/plan/PR không thay kiểm chứng kỹ thuật.
2. Báo từng mục PASS/FAIL/N/A/UNVERIFIED kèm bằng chứng/lý do. Checklist là mức tối thiểu; SPEC/plan có tiêu chí
   riêng vẫn phải kiểm. Mục dành navigator/người dùng ghi N/A (chưa review), không giả đã tự xác nhận thay.
3. CORE: đối chiếu SHALL, Out of Scope và AC; không sửa SPEC/ADR/checkbox nghiệm thu.
4. Thực sự chạy build, lint(max warnings0), format:check, test nonwatch, api:check, check:licenses khi đã tới bước
   sở hữu. Dùng evidence protocol trong AGENTS/.rules/testing: log do lệnh sinh, giữ exit code gốc, tên file mới,
   không `tee` xong lấy $? làm pass. Kiểm log warnings kể cả process exit0.
5. Missing script chỉ N/A **trước** bước tạo nó (tooling2, API3). Đến bước sở hữu thiếu là FAIL.
   Chưa app ở Bước0 thì không build/lint/test, không tự cài để kiểm. Required check không chạy được là UNVERIFIED.
6. Test mới có RED do mutation đúng code path, restore GREEN; không count-red lỗi compiler làm bằng chứng test logic.
7. UI đổi: browser thật theo testing rule, ghi snapshot/screenshot/tool reference. Console tool không có filePath thì
   tham chiếu transcript thật, không dùng Write để tạo log giả. Không biết pageId thì lấy từ new_page/list_pages.
8. `.claude/.state/build-dirty` nếu còn là kiểm chưa sạch hoặc chưa chạy; không chứng minh riêng rằng build hỏng.
   Hook không bắt mọi Bash edit và không là hàng rào nghiệm thu. Rerun các lệnh đầy đủ, không xoá marker để qua review.

Kết quả:
- Có FAIL → sửa đúng scope hoặc BLOCKED; chạy lại với evidence mới. Không đổi rule để hợp thức hoá.
- Có UNVERIFIED bắt buộc → ghi blocker rõ. Có thể gửi REVIEW để navigator xem blocker, nhưng không nói đã hoàn thành
  hay đạt DoD. Navigator quyết việc kiểm bổ sung, không acceptance khi còn thiếu.
- Ghi kết quả thực vào plan, Status REVIEW; không DONE, không tick DoD/AC. Agent chỉ tick checkbox tiến độ.
- Đề xuất ADR/lesson learned trong plan, không sửa rule hoặc verification status. Navigator đối chiếu transcript,
  tự rerun và mutation rồi mới nghiệm thu.
