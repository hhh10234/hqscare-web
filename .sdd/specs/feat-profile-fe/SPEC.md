# SPEC FE — Quản lý Hồ sơ cá nhân (UC-005)

> Version: 1.0.0 | Status: **DRAFT — Chờ Navigator & Người dùng duyệt**
> Ngày: 2026-11-16
> Nguồn Figma: `https://www.figma.com/design/rPK5kPOkDGYZ99X4NyTpJE/Orchard-Owner-Management` (node `6:1404` Đại diện HTX, `6:1618` Chủ vườn, `6:1208` Error/Validation State)
> Nguồn Backend: `..\HQSCare\.sdd\specs\feat-srs-account-onboarding\DELTA-UC005-BASIC-PROFILE.md` v1.0.0 & `SPEC.md` v1.0.3, `Controllers/AccountController.cs`
> ADR liên quan: ADR-FE-001 (Angular 21 + PrimeNG 21), ADR-FE-002 (ng-openapi-gen), ADR-FE-004 (Route Registry), ADR-FE-005 (SCSS + Tailwind v4)

---

## 1. Mục tiêu và phạm vi

### 1.1 Mục tiêu
Cho phép người dùng đã xác thực (bao gồm cả hai vai trò: **Đại diện Hợp tác xã `CooperativeRepresentative`** và **Chủ vườn `OrchardOwner`**) quản lý thông tin cá nhân của chính mình:
1. Xem thông tin tài khoản, vai trò, email định danh, tổ chức / vườn liên kết (`GET /api/account/me`).
2. Chỉnh sửa và cập nhật họ tên, số điện thoại liên lạc (`PUT /api/account/me`).
3. Bảo vệ chống ghi đè và xung đột đa phiên (`rowVersion` Concurrency Control).
4. Phân biệt giao diện và logic theo vai trò người dùng (Chủ vườn bắt buộc số điện thoại; địa chỉ vườn liên kết là chỉ đọc).

### 1.2 Out of Scope
- **Đổi email liên hệ có xác minh**: Hoãn sang task riêng (theo phê duyệt tại `DELTA-UC005-BASIC-PROFILE.md`). Email hiện tại hiển thị ở dạng chỉ đọc kèm lưu ý hệ thống.
- **Không có địa chỉ liên hệ cá nhân độc lập**: Địa chỉ hiển thị được lấy từ vườn thành viên liên kết và là chỉ đọc.
- **Không cho phép đổi `username`, `role` hay `orchardId`**: Các trường định danh hệ thống là bất biến.
- **Không áp dụng cho `Worker`**: Worker hoạt động theo phiên làm việc tạm gắn với Care Task.

---

## 2. Hợp đồng API Backend và Trạng thái sẵn sàng

Các endpoint thuộc `AccountController` đã sẵn sàng và đã được sinh code client trong `@api/fn/account/*`:

| STT | Hành động | Endpoint Backend | Client Function | Request Body / Params | Response |
| :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | **Xem hồ sơ** | `GET /api/account/me` | `accountGetMyProfile` | Không | `UserProfileDto` |
| 2 | **Cập nhật hồ sơ** | `PUT /api/account/me` | `accountUpdateProfile` | `UpdateProfileCommand` (`fullName`, `phoneNumber`, `rowVersion`) | `200 OK` (void) |
| 3 | **Đổi mật khẩu** | `POST /api/account/change-password` | `accountChangePassword`| `ChangePasswordCommand` (`currentPassword`, `newPassword`) | `200 OK` (void) |

### Chi tiết DTO:
- `UserProfileDto`:
  ```typescript
  export interface UserProfileDto {
    id: string;
    username: string;
    email: string;
    fullName: string;
    phoneNumber: string | null;
    role: string;
    rowVersion: string;
    mustChangePassword?: boolean;
    orchardId?: string | null;
    orchardName?: string | null;
    orchardAddress?: string | null;
  }
  ```
- `UpdateProfileCommand`:
  ```typescript
  export interface UpdateProfileCommand {
    fullName: string;
    phoneNumber?: string | null;
    contactAddress?: string | null;
    rowVersion: string;
  }
  ```

---

## 3. Điều hướng, Phân quyền & Route Registry

- **Mã route**: `profile`
- **Path**: `profile`
- **Router**: `/profile`
- **Icon**: `pi pi-user`
- **Protected**: `true`
- **Role**: `['CooperativeRepresentative', 'OrchardOwner']`
- **DisplayInNav**: `true` (Hiển thị ở mục "Hồ sơ cá nhân" / "Hồ sơ của tôi" trên Sidebar)
- **Title**: `Profile` (i18n key: `nav.profile`)
- **Lazy loading**: `loadComponent: () => import('@features/profile/profile').then(m => m.ProfileComponent)`

---

## 4. Yêu cầu chuẩn tắc (Normative Requirements)

### FE-PROF-001: Bảo vệ truy cập & Khởi tạo dữ liệu
- Route `/profile` **SHALL** yêu cầu đăng nhập (`protected: true`). Người dùng ẩn danh được điều hướng về `/auth/login`.
- Khi vào trang, hệ thống **SHALL** sử dụng `ProfileService` để lấy dữ liệu `UserProfileDto` mới nhất từ `accountGetMyProfile`.
- Trạng thái tải (`isLoading`) và lỗi mạng (`hasError`) **SHALL** được hiển thị rõ ràng bằng skeleton / spinner và nút thử lại (Retry).

### FE-PROF-002: Hiển thị Thẻ thông tin cá nhân (Profile Banner — Figma `6:1493` & `6:1716`)
- Banner trên cùng hiển thị:
  - Avatar đại diện: Khung tròn 128px bo góc 16px, icon máy ảnh xanh lá (`#16a34a`) cho phép đổi avatar trong tương lai (placeholder).
  - Họ và tên (`fullName`) dạng chữ đậm tiêu đề (font Inter Bold 24px, `#1e293b`).
  - Mô tả vai trò & tổ chức:
    - Với `CooperativeRepresentative`: *"Quản lý trực tiếp tại [Tên HTX]"*.
    - Với `OrchardOwner`: *"Quản lý trực tiếp tại [Tên Vườn - Khu vực]"*.
  - Badge trạng thái tài khoản: Tag xanh lá `HOẠT ĐỘNG` / `CHỦ VƯỜN` (`bg-[#dcfce7] text-[#15803d]`).
  - Badge vai trò hệ thống: Tag xám bo tròn hiển thị rõ vai trò (`Đại diện HTX` hoặc tên vườn liên kết).

### FE-PROF-003: Cột Thông tin hệ thống (Read-Only — Cột trái)
- Khung thông tin chỉ đọc (background `#f8fafc`, border `#e2e8f0`):
  1. *Tên đăng nhập / Mã tài khoản*: Hiển thị `username`, không cho phép chỉnh sửa.
  2. *Vai trò hệ thống*: Hiển thị `role` dưới nhãn thân thiện (Đại diện Hợp tác xã hoặc Chủ vườn).
  3. *Tổ chức / Vườn liên kết*: Hiển thị `orchardName` (với Chủ vườn) hoặc tên Hợp tác xã (với Đại diện HTX).
  4. *Email định danh*: Hiển thị `email`, kèm ghi chú bên dưới: *"Thông tin email được quản lý bởi HTX / hệ thống chủ quản."*

### FE-PROF-004: Cột Thông tin liên hệ & Biểu mẫu chỉnh sửa (Cột phải)
- Form Reactive Form chỉnh sửa:
  1. `fullName`: Họ và tên * (bắt buộc, trim khoảng trắng, từ 2 đến 100 ký tự).
  2. `phoneNumber`: Số điện thoại liên lạc:
     - Với `OrchardOwner`: **Bắt buộc** (`User.PhoneNumber.Required`), 10 chữ số hợp lệ.
     - Với `CooperativeRepresentative`: **Tùy chọn**, nếu nhập thì phải đúng định dạng số điện thoại.
  3. `orchardAddress`: Địa chỉ hiển thị lấy từ vườn liên kết (nếu là Chủ vườn), hiển thị dạng read-only.
- Nút liên kết *"Thiết lập bảo mật & Mật khẩu"*: Mở modal hoặc chuyển hướng tới chức năng Đổi mật khẩu.

### FE-PROF-005: Xử lý cập nhật & Xung đột đồng thời (Concurrency Control — `rowVersion`)
- Khi người dùng nhấn nút **"Cập nhật hồ sơ"**:
  - Kiểm tra tính hợp lệ của Form (client validation). Nếu có lỗi, đánh dấu viền đỏ ô input và hiển thị lỗi inline (khớp Figma `6:1318`).
  - Gửi lệnh `accountUpdateProfile` với body gồm: `fullName`, `phoneNumber`, `rowVersion`.
- Xử lý kết quả:
  - **Thành công (200 OK)**:
    - Hiển thị Banner thành công màu xanh lá ở đầu trang: *"Cập nhật hồ sơ thành công! Thông tin của bạn đã được lưu lại."* (khớp Figma `6:1487`).
    - Nạp lại dữ liệu hồ sơ mới để cập nhật `rowVersion` và đồng bộ Header/Sidebar.
  - **Xung đột phiên làm việc (HTTP 409)**:
    - Khi backend trả về lỗi Concurrency (`Common_ConcurrencyConflict`), hiển thị Banner cảnh báo màu đỏ: *"Thông tin tài khoản đã được thay đổi bởi phiên làm việc khác. Vui lòng tải lại dữ liệu trước khi cập nhật."*
    - Hiển thị nút **"Tải lại thông tin"** để nạp lại dữ liệu mới nhất mà không mất phiên làm việc.
  - **Không có thay đổi (No-op)**:
    - Nếu họ tên và số điện thoại không thay đổi so với dữ liệu gốc, hệ thống trả về thông báo đã cập nhật mà không kích hoạt request thừa.

### FE-PROF-006: Các tiện ích bổ trợ ở chân trang (Footer Utilities)
- Nút **"Đăng xuất tất cả thiết bị"** (Viền đỏ, text đỏ `#dc2626`): Cho phép đăng xuất các phiên đăng nhập khác khi nghi ngờ lộ thông tin.
- 3 Thẻ tiện ích chân trang (khớp Figma `6:1811`):
  - *Bảo vệ dữ liệu*: Tuân thủ tiêu chuẩn VietGAP.
  - *Trợ giúp nhanh*: Kỹ thuật viên khu vực 24/7.
  - *Sổ tay canh tác*: Tài liệu số cho chủ vườn.

---

## 5. Ma trận Xử lý Lỗi & Kịch bản Kiểm thử

| Given | When | Then | Mã Yêu cầu | Test Dự kiến |
| :--- | :--- | :--- | :--- | :--- |
| User đã đăng nhập | Truy cập `/profile` | Nạp `UserProfileDto`, hiển thị đúng dữ liệu tương ứng theo vai trò | `FE-PROF-001` | `profile.spec.ts` |
| Chủ vườn đang ở trang Profile | Xóa trống ô SĐT và bấm "Cập nhật hồ sơ" | Form chặn submit, hiện lỗi "Số điện thoại là bắt buộc" | `FE-PROF-004` | `profile-form.spec.ts` |
| Đại diện HTX đang ở trang Profile | Để trống ô SĐT và bấm "Cập nhật hồ sơ" | Cho phép submit hợp lệ, lưu `phoneNumber: null` | `FE-PROF-004` | `profile-form.spec.ts` |
| User bấm Cập nhật hồ sơ | Dữ liệu bị cập nhật ở tab khác (`rowVersion` cũ) | Backend trả 409; UI hiển thị Banner xung đột kèm nút "Tải lại thông tin" | `FE-PROF-005` | `profile-concurrency.spec.ts` |
| User cập nhật thành công | Nhận phản hồi 200 từ `accountUpdateProfile` | Banner xanh thành công xuất hiện, header/sidebar cập nhật tên mới | `FE-PROF-005` | `profile-update.spec.ts` |
| User chưa đăng nhập | Cố truy cập `/profile` | AuthGuard chặn, chuyển hướng về `/auth/login?returnUrl=/profile` | `FE-PROF-001` | `profile-guard.spec.ts` |

---

## 6. Kiến trúc Thành phần Component (PrimeNG 21 + Tailwind v4 + SCSS)

Cấu trúc module đặt tại `src/app/features/profile/`:

```text
src/app/features/profile/
├── profile.ts                           // Standalone Container Component (OnPush)
├── profile.html                         // Template chính hiển thị bố cục 2 cột & banner
├── profile.scss                         // Styles tùy biến theo Figma tokens
├── profile.spec.ts                      // Integration tests (Vitest)
├── components/
│   ├── profile-banner/                  // Avatar, tên, role badge, trạng thái hoạt động
│   ├── profile-system-info/             // Cột trái: Thông tin hệ thống chỉ đọc
│   ├── profile-edit-form/               // Cột phải: Form cập nhật họ tên, SĐT, địa chỉ
│   └── profile-password-dialog/         // Modal đổi mật khẩu tự nguyện / bắt buộc
└── models/
    └── profile-form.model.ts            // Form interface & validation state
```

---

## 7. Tiêu chí Nghiệm thu (Acceptance Criteria — Navigator-only)

- [ ] **AC01**: SPEC FE cho UC-005 được duyệt, snapshot được xác nhận trước khi lập plan và code.
- [ ] **AC02**: Route `/profile` được cấu hình trong `ROUTES_REGISTRY`, bảo vệ bởi `authGuard` cho cả hai vai trò `CooperativeRepresentative` và `OrchardOwner`.
- [ ] **AC03**: Giao diện hiển thị chuẩn xác hai biến thể vai trò (Đại diện HTX & Chủ vườn) khớp với Figma `6:1404` và `6:1618`.
- [ ] **AC04**: Chức năng cập nhật hồ sơ (`PUT /api/account/me`) hoạt động chính xác, validate đúng quy tắc SĐT bắt buộc của Chủ vườn và tùy chọn của Đại diện HTX.
- [ ] **AC05**: Xử lý xung đột đồng thời `rowVersion` (HTTP 409) hiển thị banner thông báo lỗi và cho phép nạp lại dữ liệu đúng thiết kế.
- [ ] **AC06**: Tên hiển thị trên Header và Sidebar được cập nhật phản ánh đồng bộ sau khi cập nhật hồ sơ thành công.
- [ ] **AC07**: Đầy đủ tài nguyên đa ngôn ngữ (`vi.json`, `en.json`) cho toàn bộ nhãn, thông báo và tooltip.
- [ ] **AC08**: 100% unit tests và integration tests pass; build đạt 0 cảnh báo; initial bundle duy trì dưới ngưỡng 950 kB.
