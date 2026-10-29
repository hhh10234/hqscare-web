# .rules/task-management.md — Issue → Plan → PR

Áp dụng cho task mới từ 2026-10-29. Không bắt tạo lại issue/plan cho task cũ; task đang sửa sau review tiếp tục cùng hồ sơ.

## Vai trò và nguồn sự thật

- **Issue GitHub:** mục tiêu, trong/ngoài phạm vi, AC kiểm chứng được, phụ thuộc, estimate và trạng thái công việc.
- **Plan local:** cách triển khai, file/package/config, test strategy, snapshot/approval và bằng chứng. Issue không thay plan hoặc SPEC CORE APPROVED.
- **PR:** diff, liên kết issue, kiểm chứng và kết luận review. CI xanh, merge hay issue đóng không thay nghiệm thu của Navigator.
- Navigator tạo/chọn issue và estimate sơ bộ trước khi gửi `/start-task`. Thiếu issue: agent báo Navigator, không tự tạo issue hoặc bắt đầu triển khai.
- Agent đọc issue và plan; nếu mâu thuẫn phạm vi/AC thì báo, dừng phần bị ảnh hưởng. Issue edit không tự cấp quyền mở rộng plan đã duyệt.
- Agent chỉ báo PASS/FAIL/N/A/UNVERIFIED; chỉ Navigator tick AC/DoD và đánh dấu plan DONE. Người dùng quyết định merge trừ khi có ủy quyền tường minh riêng.

## Label

- Tiêu đề issue mô tả công việc, không cần tiền tố `docs:`, `ci:` hoặc `chore(api):`; quy ước commit là chuyện riêng.
- Task triển khai có ít nhất một label đúng loại: `bug` (lỗi), `enhancement` (cải tiến/tính năng/CI), hoặc `documentation` (tài liệu/quy tắc). Chỉ gắn label phản ánh nội dung thật, không dùng `bug` cho mọi task.
- Dùng 10 label hiện có: `accessibility`, `bug`, `documentation`, `duplicate`, `enhancement`, `good first issue`, `help wanted`, `invalid`, `question`, `wontfix`. Không tạo thêm `ci`/`api` trong đợt chuẩn hóa này. Issue đã đóng vẫn có thể chỉnh tiêu đề/label, không cần mở lại và không đổi kết luận nghiệm thu.
- Navigator chọn label khi tạo/chỉnh issue. Thiếu label cần thiết: dùng label phù hợp đang có hoặc trình bổ sung; agent không tự tạo/đổi taxonomy repo ngoài phạm vi được giao.
- Không thêm label trạng thái `done`/`in-progress` hoặc size chỉ để trùng trạng thái issue/plan và estimate trong nội dung. Không gắn `good first issue`/`help wanted` nếu chưa có chủ đích mời đóng góp.

## Milestone (tùy chọn)

- Gom các issue cùng mục tiêu bàn giao, không tạo một milestone cho mỗi task hoặc bắt mọi issue phải có milestone.
- Chỉ tạo/gắn khi Navigator và người dùng đã chốt mục tiêu, phạm vi và tiêu chí hoàn thành của mốc. Ngày mục tiêu tùy chọn, không suy từ estimate.
- Đợt chuẩn hóa này không gom các issue hiện tại vào milestone. Tỷ lệ issue đóng không thay nghiệm thu; chỉ đóng mốc khi các việc bắt buộc đã nghiệm thu và merge.

## Estimate tương đối

| Size | Ý nghĩa |
| --- | --- |
| S | Phạm vi hẹp, ít phụ thuộc, cách làm đã rõ |
| M | Nhiều file hoặc một luồng hoàn chỉnh, cần kiểm chứng nhiều phần |
| L | Nhiều tầng, quyết định kiến trúc hoặc phụ thuộc lớn |
| XL | Quá lớn hoặc chưa rõ; khảo sát/tách issue trước khi duyệt triển khai |

- Ghi size **S/M/L/XL**, lý do và confidence **High/Medium/Low** trong issue. Không suy size chỉ từ số file hoặc số dòng.
- Tính cả triển khai, test/mutation khi cần, review và kiểm chứng. Tách thời gian chờ BE/reviewer/CI khỏi công sức; ngày mục tiêu là trường riêng tùy chọn.
- Không quy đổi size thành cam kết giờ hoặc tốc độ agent. Không cắt scope/AC/test, nới gate hay approval để vừa estimate.
- Agent đối chiếu estimate khi lập plan. Giữ estimate sơ bộ và đề xuất điều chỉnh kèm lý do; Navigator cập nhật issue trước approval nếu khác đáng kể. Chưa thống nhất thì ghi chờ duyệt.
- Khi có thông tin mới làm đổi estimate/phụ thuộc, ghi rõ trong plan và báo Navigator; đổi scope cần review/snapshot/approval mới, không chỉ sửa size.

## Luồng làm việc

1. Navigator tạo/chọn issue bằng `.github/ISSUE_TEMPLATE/task.md`; tránh trùng. Lỗi nhỏ thuộc task hiện tại ghi cùng issue/plan, không tách issue máy móc.
2. `/start-task <yêu cầu + link issue>`: đọc issue và rule, lập plan DRAFT có link issue + estimate đối chiếu; dừng chờ review/snapshot/approval như hiện hành.
3. Sau approval, triển khai đúng scope. Sửa sau REVIEW dùng `/resume-task <tên-plan>` với review và baseline cụ thể, rồi `/check-constraints <tên-plan>`; giữ cùng issue/plan. Thiếu approval sửa hoặc blocker chưa gỡ thì dừng phần đó.
4. Khi được phép commit/push/PR: nhánh riêng từ `origin/develop` đã fetch/kiểm baseline; commit tiếng Anh, PR vào `develop`. Không tự init lại Git, push thẳng `main`/`develop` hoặc merge. Quyền Git phải nằm trong giao việc/approval, không mặc định do có issue.
5. PR đang chờ nghiệm thu hoặc chỉ đóng góp một phần dùng `Refs #N`. **Chỉ sau Navigator nghiệm thu và PR giải quyết trọn issue** mới dùng `Closes #N`.
6. Người dùng merge PR. Issue hoàn tất khi vừa có Navigator nghiệm thu vừa có merge; GitHub tự đóng với closing keyword khi merge vào default branch (`develop` hiện tại). Merge vào nhánh không-default không đảm bảo tự đóng; Navigator kiểm và chỉ đóng thủ công khi đủ hai điều kiện.
7. Nếu issue bị đóng/PR bị merge sớm, không coi DONE: báo người dùng và đề xuất khôi phục theo quyền được giao. Nếu còn việc chưa hoàn tất, giữ issue mở hoặc tách phần còn lại có scope/AC rõ sau khi được duyệt; không `Closes` toàn issue chỉ vì một phần đã xanh.

## Lưu trữ và quyền sửa

- Plan, log, transcript, snapshot và evidence vẫn local/ngoài Git theo `.gitignore`; không force-add để liên kết issue. Trên GitHub chỉ ghi tên plan, tóm tắt kết quả, commit/PR/CI và metadata an toàn cần thiết; không upload log/transcript thô, token hoặc dữ liệu riêng.
- Navigator sửa rule/template và đồng bộ phần tương ứng sang bộ mẫu `ai-rules/frontend/`; không chép đè lịch sử khác nhau của hai bộ. Không tự sửa bộ mẫu backend/CONSTITUTION.
- Áp dụng ba command hiện hữu, không thêm command hoặc automation/project board chỉ để quản lý issue. Việc hồi cứu phải ghi rõ tạo sau hoàn tất, không giả ngày lập kế hoạch.
