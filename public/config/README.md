# Cấu hình Runtime Cục bộ cho Bản đồ Vệ tinh MapTiler

Thư mục này chứa tệp mẫu cấu hình runtime cục bộ và tài liệu hướng dẫn cho lớp bản đồ nền **MapTiler Satellite Free** phục vụ môi trường phát triển cục bộ (local development) và chạy thử nghiệm / PoC / demo phi thương mại.

---

## 1. Các bước thiết lập

1. Sao chép tệp `public/config/map-config.json.example` thành `public/config/map-config.json` (tệp đã được cấu hình trong `.gitignore`, tuyệt đối không commit lên Git).
2. Tạo khóa API **MapTiler Cloud Free** và cấu hình **giới hạn HTTP referrer / origin** cho `localhost` (không cần ghi số port).
3. Dán khóa API vào `public/config/map-config.json`:

   ```json
   {
     "maptilerApiKey": "..."
   }
   ```

4. Quy tắc định dạng do `MapConfigService` kiểm tra khi khởi chạy:
   - Dung lượng tối đa: `4096` bytes.
   - Phải là plain JSON object chứa **duy nhất 1 khóa** `maptilerApiKey` (kiểu `string`).
   - Chuỗi sau `trim()` có độ dài `1..128` ký tự và khớp biểu thức chính quy `/^[A-Za-z0-9_-]+$/`.
   - Để trống `""` (`{ "maptilerApiKey": "" }`) hoặc không tạo tệp `public/config/map-config.json` sẽ giữ ứng dụng ở chế độ **chỉ vector** với `0` request mạng ngoài.

---

## 2. Hạn mức gói Free & Ghi nhận bản quyền

- Gói **MapTiler Cloud Free** cung cấp hạn mức **100,000 API requests / 5,000 standard sessions mỗi tháng** cho mục đích phi thương mại.
- Khi vượt quá hạn mức tháng, dịch vụ sẽ tự động tạm dừng (pause) mà **không tự động thu phí**.
- Chỉ nên bật lớp ảnh vệ tinh khi cần đối chiếu trực quan để căn chỉnh ranh giới vườn hoặc phân khu.
- Ứng dụng tự động hiển thị thông tin bản quyền bắt buộc kèm logo MapTiler tĩnh (`/assets/maptiler/maptiler-logo.svg`) khi lớp bản đồ nền vệ tinh đang bật.

---

## 3. Cảnh báo Build Artifact (`dist/`)

- Khi chạy `npm run build`, Angular sẽ sao chép toàn bộ thư mục `public/` (bao gồm cả tệp `public/config/map-config.json` nếu tệp này đang tồn tại trên máy của bạn) vào thư mục kết xuất `dist/`.
- Việc đưa `/public/config/map-config.json` vào `.gitignore` **chỉ ngăn commit tệp vào Git**, **KHÔNG** ngăn tệp bị đóng gói lọt vào thư mục `dist/`.
- Cơ chế này chỉ dùng cho **phát triển cục bộ (local development) và PoC/demo phi thương mại** — tuyệt đối **không triển khai** thư mục `dist/` có chứa khóa cá nhân lên máy chủ công cộng.
