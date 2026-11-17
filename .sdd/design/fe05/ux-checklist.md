# FE-05 UX checklist (từ skill ui-ux-pro-max, 2026-11-06 — đã lọc theo `.rules/styling.md`)

Nguồn: kết quả tìm thật trong `ux-guidelines.csv`/`icons.csv`/`stacks/angular.csv` của skill (query: "error summary
validation", "focus return modal drawer", "destructive action confirmation", "empty state table", "icon button accessible label",
"status color not only", stack angular "form validation signals accessibility"). Dữ liệu Angular của skill ghi 22.x — chỉ lấy phần
khớp Angular 21. Màu/khoảng cách luôn qua token PrimeNG/Tailwind theo token, không lấy mã màu từ skill.

## Form trong drawer

- Lỗi **dưới từng ô**, nối bằng `aria-describedby` tới id phần tử lỗi; ô lỗi có `aria-invalid="true"` và class `ng-invalid ng-dirty`
  (PrimeNG tự tô viền theo token). Không chỉ đổi màu viền.
- Chỉ hiện lỗi client sau khi ô `touched` hoặc sau lần bấm Lưu đầu tiên (không hiện hết lỗi khi mới mở form).
- Lỗi nhiều ô sau khi bấm Lưu: banner tóm tắt đầu form (`p-message severity="error"`, container `role="alert"`, `tabindex="-1"`), đưa
  focus vào banner hoặc ô lỗi đầu tiên; vẫn giữ lỗi inline.
- Nhãn luôn hiện (dùng `app-form-label`), không dùng placeholder thay nhãn; ô bắt buộc có dấu `*` + `required`.
- Nút Lưu: `[loading]="saving()"` và disable khi đang lưu (chống bấm 2 lần); không disable chỉ vì form invalid — bấm Lưu để hiện lỗi.

## Bảng, lọc, phân trang

- Trạng thái rỗng có thông điệp + hành động (vd. "Thêm sản phẩm" / "Xoá lọc"), không để vùng trắng.
- Loading giữ chỗ bằng `p-skeleton` cùng kích thước vùng bảng (tránh nhảy layout).
- Trạng thái không chỉ bằng màu: `p-tag` luôn có chữ ("Đang áp dụng"/"Ngưng dùng").
- Nút chỉ có icon (Xem/Sửa/…): bắt buộc `aria-label` dịch i18n + `pTooltip`; icon trang trí `aria-hidden="true"`.

## Dialog/overlay

- Xoá và ngưng dùng luôn có xác nhận (`p-confirmdialog`); nút nguy hiểm dùng severity danger, nút Huỷ là lựa chọn an toàn.
- Overlay giữ focus ring hiển thị cho mọi control; đóng overlay thì focus quay về nút đã mở (PrimeNG Drawer/Dialog tự trả focus —
  không ghi đè cơ chế này).
- Thành công có toast ngắn; lỗi API do interceptor toast sẵn (I-5) — không bắn trùng.
