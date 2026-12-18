# Phạm vi hook frontend

Hooks là hỗ trợ tác vụ, không phải hàng rào an ninh hoặc bằng chứng nghiệm thu.

- PostToolUse hiện nghe Edit/Write (matcher MultiEdit dư không bảo đảm tool đó tồn tại).
  Formatter xử lý TS/HTML/CSS/JSON/JS/MJS trong src/scripts/public; không format output sinh hoặc OpenAPI.
  Marker đánh dấu thay đổi source và config build liên quan; chưa có dependency thì giữ marker, không tự install.
- Stop chạy build rồi lint khi có config và CLI. Build warning/error hoặc lint warning/error chặn lần đầu.
- stop_hook_active cho phép kết thúc vòng stop tiếp theo để tránh lặp vô hạn, **giữ marker và báo lỗi**.
  Vì vậy không nói hook bảo đảm agent không bao giờ dừng với code lỗi.
- Không có CLI/angular.json thì chưa chạy được, marker còn. Marker còn không tự chứng minh code hỏng,
  marker mất cũng không chứng minh cả repo sạch: edit qua Bash hoặc công cụ khác không nhất thiết phát sinh hook.
- Hook không chạy test, api:check, check:licenses hoặc browser. `/check-constraints` và navigator phải tự chạy.
- Hook output chỉ chẩn đoán, không thay file evidence bất biến và transcript. Không dùng hook để tick AC/DONE.
- Hook này dành Windows PowerShell5.1, Node từ PATH, file PS giữ ASCII. Configuration không nới permission.

Kiểm chứng: test harness ngoài repo của navigator kiểm relative path, config/generated dirty marker,
format skip, build/lint fail, warning, vòng stop lặp. Stub CLI chỉ kiểm logic wrapper,
**không thay** việc chạy thật Angular/Prettier/ESLint sau khi cài ở Bước1–2.
