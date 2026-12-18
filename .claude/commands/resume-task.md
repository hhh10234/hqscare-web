---
description: Tiếp tục một task dở trong session mới, dựa vào file plan thay vì lịch sử chat
---

Tiếp tục task đang dở. Không dựa vào trí nhớ của session trước; nguồn sự thật là file plan.

1. Xác định file plan:
   - Nếu có tham số: dùng `.sdd/plans/` file khớp với "$ARGUMENTS".
   - Nếu không: tìm trong `.sdd/plans/` (bỏ `_template.md`) các file có Status `IN PROGRESS` hoặc `BLOCKED`. Có đúng
     một thì dùng nó. Có nhiều thì liệt kê và hỏi, rồi dừng. Không có thì báo và dừng.
2. Đọc toàn bộ file plan, đặc biệt: Execution Plan, Issues Encountered, Failed Attempts. Đọc `.rules/task-management.md` và issue liên kết nếu có. Sửa sau REVIEW giữ cùng issue/plan, nêu review đang trả sửa và baseline cụ thể; không chạy `/start-task` hoặc tạo plan mới nếu scope không đổi. Plan cũ thiếu issue không bắt hồi tố. Nếu scope/AC/estimate/phụ thuộc thay đổi, báo Navigator và dừng phần chưa duyệt, không sửa issue để lách approval.
3. Đọc lại `AGENTS.md`, đặc biệt bảng "ĐỌC GÌ TRƯỚC KHI LÀM GÌ", và các `.rules/*.md` được ghi ở dòng "Rule đã đọc" trong plan.
   - Trước khi gen/sửa code, đối chiếu phạm vi thực tế của lượt tiếp tục (kể cả các yêu cầu trả sửa/bổ sung đã duyệt) với bảng này; đọc đầy đủ các rule liên quan còn thiếu, không coi danh sách cũ trong plan là danh sách đóng.
   - Cập nhật "Rule đã đọc" bằng đúng file thực sự đã đọc trong lượt này; không chỉ ghi tên hoặc suy đã đọc từ lịch sử/summary. Nếu trong lúc làm phát sinh loại việc khác, đối chiếu và đọc bổ sung trước khi sửa phần đó; không cần đọc lặp rule không đổi sau mỗi edit.
   - Không đọc được rule bắt buộc hoặc gặp mâu thuẫn chưa được giải quyết: báo và dừng phần liên quan. Đọc thêm rule không cấp quyền mở rộng scope/file/package hoặc thay approval; vẫn kiểm cổng ở bước 4.
4. Kiểm plan đã có snapshot navigator + approval đúng phạm vi. Nếu DRAFT/APPROVED chưa đủ mốc, BLOCKED,
   hoặc có quyết định đang chờ người dùng: báo trạng thái và DỪNG, không tự install/build/code.
   Plan REVIEW chỉ được trả sửa khi có chỉ dẫn review + approval đúng phần sửa và baseline; giữ issue/plan, không tự coi mọi REVIEW là quyền code tiếp.
   Plan APPROVED đủ mốc (hoặc REVIEW được giao trả sửa hợp lệ): đổi Status sang IN PROGRESS rồi làm tiếp từ bước 5. Không sửa mục "Cổng review".
5. Task IN PROGRESS được phép tiếp tục: chạy `npm run build` với evidence giữ exit code thật. Chưa có package.json
   (vd. plan scaffold chưa chạy `ng new`) thì ghi N/A chưa scaffold, không build; có package nhưng thiếu dependency
   thì báo, không tự chạy npx tải latest.
6. Thêm dòng Session mới từ `Get-Date -Format 'yyyy-MM-dd HH:mm zzz'`, không đoán giờ. Báo bước tiếp theo và issue mở.
7. Làm từ checkbox **tiến độ** chưa hoàn tất, không dựa vào DoD/AC (chỉ navigator tick). Cập nhật plan sau mỗi bước.
8. Không lặp Failed Attempts trừ khi giải thích điều đã khác. Xong dừng REVIEW, không tự DONE.
