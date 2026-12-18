# ADR-FE-006 — Q17 reconcile đa tab và commit T9

- Ngày: 2026-10-16
- Quyết định: **APPROVED**
- Phê duyệt: người dùng xác nhận “Duyệt phụ lục Q17 r10, gồm LOGIN_IN_PROGRESS và điểm commit 6a.”; navigator ghi 2026-10-16 09:07:11 +07:00.
- Kiểm chứng: **CHƯA TÍCH HỢP Q17**; mô hình review plan đạt, chưa typecheck/app/browser/BE runtime của Q17. Phần code/test auth r8 trước Q17 đã đạt review riêng, task chưa DONE.
- Phạm vi: auth CORE; mở rộng SPEC feat-auth-fe FE-AUTH-001/004/006/010 bằng FE-AUTH-012..015; bổ sung ADR-FE-004 về guard settlement. Không thay quyết định public routing đã duyệt.
- Căn cứ: Phụ lục Q17 r10 của .sdd/plans/2026-10-06-feat-auth-fe-foundation.md; snapshot trước approval 2026-10-16-auth-q17-plan-review-r10, manifest 7BBD217899F4FB0936E9A11D8595C16A60180F7A192B1C3DD94B584134F5AC55, plan SHA-256 7723BC1489C150387B0B170D732BBF6FBCAC4A4925F9DCC6512EE466B075F3F9.

## Bối cảnh

Broadcast mất hoặc đến chậm có thể để tab giữ trạng thái cũ; bootstrap await ngược owner gây self-wait. Snapshot có thể cũ sau await, dirty từ sự kiện trước có thể gây retry sai khi I/O lỗi, continuation refresh cũ có thể xóa local login mới. T9 ghi cookie trước dấu chuẩn bị có thể để lại dữ liệu ghép phiên khi crash. Người dùng chọn tự phục hồi phương án B ngày 2026-10-15 và duyệt thiết kế r10 ngày 2026-10-16.

## Quyết định

1. Giữ BroadcastChannel fast path và wire schema hiện có; thêm storage/focus/visibility làm trigger. Metadata storage không chứa token. Snapshot dưới state lock, xử lý/await ngoài lock. Owner drain dùng chung promise caller; worker không await reconcile/owner. Budget 5 iteration, 1 detached recovery, cancel timer/listener khi destroy.
2. So snapshot với memory/disk trước side effect; giữ monotonic epoch, reread khi superseded. Hydrate token thiếu; gỡ orphan pill epoch cũ khi phiên mới sạch, giữ pill cùng epoch/unknown. Poison setter dùng WritableSignal.set và epoch nguồn do caller truyền, không đọc disk trong setter.
3. Completion đánh giá 5 outcome có kiểu. Guard memory/generation trước storage tại answer và cả refresh resolve/reject. Phiên mới authenticated được bảo toàn, checking được handoff. IO_ERROR/fatal-query phiên hiện tại terminal anonymous + dirty=false, không tự retry query/HTTP; HTTP đã gửi không bị mô tả thành 0 tổng. Chỉ timeout query resolve null mới fallback refresh.
4. Giữ Flight Lock -> State Lock; state lock không giữ qua network/query/timer/owner/flight-lock wait, không re-entrant. Reconcile/login/logout chỉ dùng state lock. executeRefresh đã giữ flight lock thì recoverFromCrash chỉ lấy state lock, không xin flight lock lại.
5. T9 dưới state lock: pre-write shared epoch + validateAttempt; stale/cancel abort trước ghi. Bước0 LOGIN_IN_PROGRESS; bước1 cookie; bước2 verify; bước3 nextEpoch; bước4 version1; bước5 xóa revoke cũ; bước6a clearTombstone là điểm commit duy nhất; bước6b clearInflightMarker; bước7 reset local pill/nạp memory. Lỗi trước/ở 6a phải abort an toàn, không memory/broadcast; reader không nhận partial commit. Sau6a phiên đã commit, orphan marker E1 không được làm mất phiên E2 sạch khi cleanup lỗi/crash. Không tạo marker mới cho E2 trong T9; giữ comparator recovery CLEAN/ROTATED_CLEANED/FAIL_CLOSED và schema marker gốc.
6. Giữ session-bound request epoch isolation: request E1 không replay bằng token E2. Giữ REFRESH_SUCCESS predicate, LOGOUT_COMMITTED.newEpoch, SESSION_TERMINATED optional epoch/cảnh báo reuse/điều hướng. Không thêm TOKEN_ROTATED hay thay hợp đồng API.

## Hệ quả và kiểm chứng

Thiết kế thêm listener/owner/outcome và pre-commit marker; không đổi backend. Thực thi chi tiết/crash matrix theo phụ lục đã chụp, không coi các đoạn mô tả ngắn trong ADR thay thế thuật toán. §6 giới hạn file, §8 R24–R41/mutations là phạm vi kiểm; M23 equivalent trên integration, synthetic unit phải ghi đúng nhãn. Kiểm stale completion dùng local login/commit và cả refresh resolve/reject, I/O từng completion getter; đo caller state/token và số query/HTTP. M29/M30 đã phân biệt trong model review, còn phải kiểm implementation production.

Approval cho phép triển khai và cập nhật hồ sơ, không tick nghiệm thu. Sau implementation review code/test, thực hiện browser/BE thật §9 với quyền local/test account đã cấp. Giữ lịch sử review và kết quả thất bại; không in token/cookie/mật khẩu; không dùng lỗi compile làm mutation RED.
