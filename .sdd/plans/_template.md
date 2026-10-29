# [T-YYYYMMDD-slug]: [Tên task ngắn]

<!-- HƯỚNG DẪN — XOÁ KHỐI NÀY KHI TẠO PLAN.
Mẫu plan cho một task (Plan-Act-Check). Copy thành .sdd/plans/YYYY-MM-DD-<slug>.md. Agent cập nhật file
sau mỗi bước; đây là bộ nhớ ngoài của task, để session mới đọc là làm tiếp được mà không cần lịch sử chat.
Agent triển khai KHÔNG sửa SPEC/ADR và KHÔNG tick tiêu chí nghiệm thu — chỉ đề xuất trong plan. -->


**Status:** DRAFT | APPROVED | IN PROGRESS | BLOCKED | REVIEW | DONE
(agent triển khai dừng ở REVIEW; chỉ navigator tick DoD/AC và đặt DONE)
**Loại:** CORE (cần SPEC) | SHELL
**Spec:** `.sdd/specs/feat-*/SPEC.md` hoặc "không cần — SHELL"
**Issue:** [URL/số issue Navigator giao; task cũ không bắt hồi tố]
**Estimate sơ bộ trong issue:** [S/M/L/XL · High/Medium/Low · lý do]
**Agent đối chiếu estimate:** [giữ nguyên / đề xuất size + confidence + lý do; Navigator chốt trước approval nếu khác đáng kể]
**Phụ thuộc / thời gian chờ:** [đã đáp ứng / blocker; tách khỏi công sức triển khai, test và review]
**Ngày mục tiêu (tùy chọn):** [chưa chốt / ngày được duyệt]
**Session:** [YYYY-MM-DD HH:mm +07:00] (thêm dòng mới mỗi lần mở session tiếp tục)
(lấy giờ bằng lệnh `Get-Date -Format 'yyyy-MM-dd HH:mm zzz'` — **không đoán giờ**; ghi kèm múi giờ)

## Intent (WHAT + WHY, không phải HOW)

[1–3 câu: muốn đạt được gì, vì sao.]

## Definition of Done của task

- [ ] [Tiêu chí nghiệm thu cụ thể, kiểm chứng được]
- [ ] DoD chung trong `AGENTS.md` (build 0 warning, lint, test, api:check, check:licenses, kiểm UI thật…)

## Execution Plan — chờ duyệt trước khi code

Rule đã đọc: [`.rules/...`, ADR-FE-...] · Component PrimeNG đã tra MCP: [...]

| # | Bước | File tạo / sửa | Kiểm chứng |
| --- | --- | --- | --- |
| 1 | | | |

Files **không** đụng tới: [xác nhận phạm vi]
Test strategy: [test gì; mỗi nhóm test đỏ khi phá chỗ nào]
Kiểm UI trên trình duyệt: [trang nào, thao tác nào, file bằng chứng dự kiến]
Rủi ro: [...]
Giả định: [...]

## Cổng review và duyệt (navigator + người dùng)

- Navigator review: [chưa review / vấn đề còn mở / đủ điều kiện trình duyệt]
- Snapshot navigator **trước approval**: [đường dẫn; trạng thái COMPLETE; hash manifest]
- SHA-256 file plan nằm trong snapshot: [output thật từ công cụ, không điền đoán]
- Người dùng duyệt: [chưa duyệt / tham chiếu lời duyệt và thời điểm]
- Phạm vi quyết định được duyệt: [package/version; local/global; cấu hình; phần đề xuất còn để sau]

Agent chưa code khi thiếu snapshot/approval. Sau khi code bắt đầu, ghi thay đổi phạm vi vào Issues và quay lại review,
không tự xem approval cũ bao trùm phần bổ sung. Chỉ navigator ghi mốc snapshot; không chỉnh plan để giả khớp hash.

## Tiến độ

- [ ] Bước 1 — …

## Issues Encountered

- [Bước N: mô tả. Giả định đã dùng. → cần người duyệt?]

## Yêu cầu gửi backend (nếu có)

- [Field/kiểu/header còn thiếu trong `openapi.json`, lý do FE cần, ảnh hưởng nếu chưa có]

## Failed Attempts (không xoá — tránh thử lại cách đã hỏng)

- Cách đã thử: … · Kết quả: … · Quyết định: …

## Rollback Point

[Nhánh + commit hash nền đã kiểm; snapshot navigator bất biến + manifest; danh sách file tạo/sửa/xoá thực tế.
Global package và file local không được Git track không nằm trong commit: ghi trạng thái/version trước/sau và cách hoàn tác cần người dùng duyệt.
Không tự restore/xoá file để rollback; không ghi đè thay đổi có sẵn của người dùng.]

## Kết quả cuối

- Đã thay đổi: …
- Lệnh kiểm chứng đã **thực sự chạy** + exit code gốc + đường dẫn evidence (protocol trong AGENTS.md) + đoạn chép từ
  file (dán, không tóm tắt, không gõ lại): …
- `openapi/openapi.json` SHA-256 đã dùng (nếu có sync): …
- Chưa kiểm chứng được: …
- Lesson learned cần đưa vào `CLAUDE.md` (nếu mất > 1 giờ vì một lỗi): …

## Đề xuất trạng thái ADR (agent ghi, người duyệt quyết)

| ADR | Trạng thái hiện tại | Đề xuất | Bằng chứng (tên test / lệnh) |
| --- | --- | --- | --- |

## Duyệt (chỉ người duyệt ghi)

- Người duyệt: … · Ngày: …
- Đã tự chạy lại: …
- Kết luận: DONE / trả lại (lý do)
