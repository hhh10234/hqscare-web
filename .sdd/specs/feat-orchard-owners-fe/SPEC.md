# SPEC FE — Quản lý tài khoản Chủ vườn (UC-006 → UC-009)

> Version: 1.0.0 | Status: **DRAFT — Chờ Navigator & Người dùng duyệt**
> Ngày: 2026-11-16
> Nguồn Figma: `https://www.figma.com/design/rPK5kPOkDGYZ99X4NyTpJE/Orchard-Owner-Management` (node `0-1`, `5:205`, `6:1890`, `10:15`, `5:823`, `5:927`)
> Nguồn Backend: `..\HQSCare\.sdd\specs\feat-srs-account-onboarding\SPEC.md` v1.0.3, `Controllers/UsersController.cs` (Commit `4c33797`)
> ADR liên quan: ADR-FE-001 (Angular 21 + PrimeNG 21), ADR-FE-002 (ng-openapi-gen), ADR-FE-004 (Route Registry), ADR-FE-005 (SCSS + Tailwind v4)

---

## 1. Mục tiêu và phạm vi

### 1.1 Mục tiêu
Cho phép người dùng có vai trò **Đại diện Hợp tác xã (`CooperativeRepresentative`)** quản lý toàn diện vòng đời tài khoản của các **Chủ vườn (`OrchardOwner`)** liên kết với Hợp tác xã:
1. Xem danh mục tài khoản chủ vườn có phân trang, tìm kiếm, lọc trạng thái và thống kê tổng quan (Directory).
2. Tạo mới tài khoản chủ vườn và gán liên kết cố định với một vườn thành viên khả dụng (UC-006).
3. Cập nhật thông tin liên hệ của chủ vườn có bảo vệ chống xung đột đồng thời (`rowVersion`) (UC-007).
4. Kích hoạt hoặc vô hiệu hóa tài khoản chủ vườn kèm lý do bắt buộc (UC-008).
5. Mở khóa tài khoản bị khóa tạm do đăng nhập sai và cấp lại quyền truy cập (UC-009).

### 1.2 Out of Scope
- Không bao gồm tài khoản `Worker` (Worker tham gia theo phiên tạm của Care Task).
- Không cho phép chuyển nhượng vườn giữa các chủ vườn (liên kết 1 vườn - 1 chủ là bất biến sau khi tạo).
- Không cho phép chỉnh sửa `username`, `role` hoặc `orchardId` sau khi tài khoản đã tạo.
- Không cho phép Đại diện thao tác trên tài khoản của chính mình hoặc tài khoản không phải `OrchardOwner` qua màn hình này.
- Màn hình Hồ sơ cá nhân của chính mình (UC-005) tách thành route riêng (`/profile`), dùng API `/api/account/me`.

---

## 2. Hợp đồng API Backend và Trạng thái sẵn sàng

Toàn bộ các endpoint backend đã được hiện thực trong `HQSCare_Server` (`UsersController`, `MemberOrchardsController`) và đã sinh code sẵn tại `@api/fn/*`:

| STT | Use Case | Endpoint Backend | Client Function sinh sẵn | Request Body / Params | Response DTO |
| :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | **Directory** | `GET /api/orchard-owners` | `usersGetOrchardOwnersPaged` | `PageNumber`, `PageSize`, `SearchTerm`, `Status` | `PaginatedListOfOrchardOwnerDto` |
| 2 | **UC-006** | `POST /api/orchard-owners` | `usersCreateOrchardOwner` | `CreateOrchardOwnerCommand` | `CreateOrchardOwnerResponseDto` |
| 3 | **Detail** | `GET /api/orchard-owners/{id}` | `usersGetOrchardOwnerById` | `id: string` | `OrchardOwnerDto` |
| 4 | **UC-007** | `PUT /api/orchard-owners/{id}` | `usersUpdateOrchardOwner` | `UpdateOrchardOwnerRequest` (`rowVersion`) | `200 OK` (void) |
| 5 | **UC-008** | `PUT /api/orchard-owners/{id}/status` | `usersToggleOrchardOwnerStatus` | `ToggleOrchardOwnerStatusRequest` (`reason`, `rowVersion`) | `200 OK` (void) |
| 6 | **UC-009** | `POST /api/orchard-owners/{id}/unlock` | `usersUnlockOrchardOwner` | `UnlockOrchardOwnerRequest` (`reason`) | `200 OK` (void) |
| 7 | **UC-009** | `POST /api/orchard-owners/{id}/reset-access`| `usersResetOrchardOwnerAccess` | `ResetOrchardOwnerAccessRequest` (`dispatchMethod`, `reason`) | `ResetOrchardOwnerAccessResponseDto` |
| 8 | **Dropdown** | `GET /api/member-orchards/available` | `memberOrchardsGetAvailable` | Không | `MemberOrchardDto[]` |

*Ghi chú*: Hợp đồng đã có đủ 100% trường, schema và error codes trong `src/app/core/http/api-error-codes.ts`.

---

## 3. Điều hướng, Phân quyền & Route Registry

- **Mã route**: `orchardOwners`
- **Path**: `cooperative/orchard-owners` (hoặc `orchard-owners`)
- **Router**: `/cooperative/orchard-owners`
- **Icon**: `pi pi-users`
- **Protected**: `true`
- **Role**: `['CooperativeRepresentative']`
- **DisplayInNav**: `true` (hiển thị trên Sidebar khi user đăng nhập với vai trò Đại diện HTX)
- **Lazy loading**: `loadComponent: () => import('@features/orchard-owners/orchard-owners').then(m => m.OrchardOwners)`

---

## 4. Yêu cầu chuẩn tắc (Normative Requirements)

### FE-OWNER-001: Bảo vệ truy cập & Quyền hạn
- Hệ thống **SHALL** chỉ cho phép người dùng có vai trò `CooperativeRepresentative` truy cập vào route Quản lý Chủ vườn.
- Người dùng chưa đăng nhập **SHALL** được chuyển hướng về trang Đăng nhập kèm `returnUrl`.
- Người dùng có vai trò khác (ví dụ: `OrchardOwner`) **SHALL** nhận lỗi `403 - Forbidden`.

### FE-OWNER-002: Danh mục tài khoản & Thống kê tổng quan (Figma `5:205`)
- Hệ thống **SHALL** tải và hiển thị danh sách chủ vườn phân trang (`PageNumber`, `PageSize`) từ `usersGetOrchardOwnersPaged`.
- Bảng hiển thị 7 cột theo thiết kế:
  1. *Tên đăng nhập*: Badge bo tròn, nền xanh nhạt (`bg-[#f0fdf4] text-[#15803d]`).
  2. *Họ và tên*: Kèm avatar hiển thị viết tắt chữ cái đầu hoặc ảnh nếu có.
  3. *Email liên hệ*: Định dạng nghiêng, màu phụ (`#475569`).
  4. *Số điện thoại*: Định dạng dễ đọc (ví dụ: `0912 345 678`).
  5. *Vườn thành viên*: Tên vườn (`orchardName`) và địa chỉ kèm theo (`orchardAddress`).
  6. *Trạng thái*: Badge trạng thái hiệu lực có chấm tròn (dot):
     - `Active` (Đang hoạt động): Xanh lá (`#d1fae5`, text `#047857`).
     - `Inactive` (Ngừng hoạt động): Xám (`#f1f5f9`, text `#64748b`).
     - `Locked` (Bị khóa): Đỏ (`#fee2e2`, text `#b91c1c`).
  7. *Thao tác*: Bộ nút icon thao tác (Chỉnh sửa, Đổi trạng thái, Khóa/Mở khóa, Cấp lại quyền).
- Ô tìm kiếm **SHALL** hỗ trợ tìm theo tên chủ vườn hoặc tên đăng nhập, áp dụng debounce 300ms trước khi gọi API.
- Dropdown bộ lọc trạng thái **SHALL** hỗ trợ: *Tất cả*, *Đang hoạt động*, *Ngừng hoạt động*, *Đã bị khóa*.
- 4 Thẻ KPI tổng quan **SHALL** hiển thị:
  - Tổng số tài khoản (`totalCount`).
  - Số tài khoản Đang hoạt động (`activeCount`).
  - Số tài khoản Ngừng hoạt động (`inactiveCount`).
  - Số tài khoản Đã bị khóa (`lockedCount`).

### FE-OWNER-003: Tạo mới tài khoản Chủ vườn — UC-006 (Figma `6:1890`)
- Khi người dùng nhấn nút *"Thêm Chủ vườn"*, hệ thống **SHALL** mở Dialog modal rộng 600px.
- Hệ thống **SHALL** tải danh sách vườn chưa có chủ từ `memberOrchardsGetAvailable` vào dropdown *Thành viên vườn*.
- Form tạo mới gồm 6 trường bắt buộc:
  1. `username`: Tên đăng nhập (chữ cái/số, không chứa ký tự `@`).
  2. `password`: Mật khẩu tạm thời (có nút toggle xem/ẩn mật khẩu, tuân thủ chính sách độ phức tạp).
  3. `fullName`: Họ và tên chủ vườn.
  4. `email`: Email liên hệ (kiểm tra định dạng email chuẩn).
  5. `phoneNumber`: Số điện thoại liên hệ (10 chữ số).
  6. `orchardId`: ID vườn được chọn từ dropdown danh sách vườn khả dụng.
- Banner hệ thống: Hiển thị lưu ý *"Tài khoản sẽ được tạo ở trạng thái hoạt động và liên kết với vườn đã chọn. Chủ vườn phải đổi mật khẩu tạm thời khi đăng nhập lần đầu."*
- Xử lý lỗi API:
  - Nếu `errorCode === 'User.UsernameAlreadyExists'`: Hiển thị lỗi trường username: *"Tên đăng nhập đã tồn tại trong hệ thống."*
  - Nếu `errorCode === 'User.EmailAlreadyExists'`: Hiển thị lỗi trường email: *"Email đã được sử dụng."*
  - Nếu `errorCode === 'User.PhoneNumberAlreadyExists'`: Hiển thị lỗi trường phoneNumber: *"Số điện thoại đã được sử dụng."*
  - Nếu `errorCode === 'MemberOrchard.AlreadyHasOwner'`: Hiển thị lỗi: *"Vườn đã có chủ quản lý hoặc không còn khả dụng. Vui lòng chọn vườn khác."*
- Khi tạo thành công: Đóng dialog, hiển thị Toast xanh lá, tải lại danh sách tài khoản và cập nhật thẻ thống kê.

### FE-OWNER-004: Cập nhật thông tin Chủ vườn — UC-007 (Figma `10:15`)
- Cho phép chỉnh sửa: `fullName`, `phoneNumber`, `email` của chủ vườn.
- Các trường `username`, `role` và `orchardName` **SHALL** hiển thị dạng read-only (không được sửa).
- Request **SHALL** gửi kèm `rowVersion` lấy từ DTO đọc mới nhất.
- Xử lý xung đột đồng thời (Concurrency Control):
  - Khi backend trả về lỗi HTTP 409 (`Common_ConcurrencyConflict` hoặc `User_RowVersion_Required`), hệ thống **SHALL** hiển thị Banner cảnh báo lỗi màu đỏ theo đúng Figma `10:27`:
    *"Thông tin tài khoản đã được thay đổi bởi phiên làm việc khác. Vui lòng tải lại dữ liệu trước khi cập nhật."*
  - Kèm nút hành động **"Tải lại thông tin"**: Khi click, gọi lại `usersGetOrchardOwnerById`, nạp dữ liệu và `rowVersion` mới nhất vào form.
- Khi cập nhật thành công: Đóng modal, hiển thị Toast thành công *"Cập nhật thông tin Chủ vườn thành công."*, refresh bảng.

### FE-OWNER-005: Kích hoạt / Vô hiệu hóa tài khoản — UC-008 (Figma `5:823`)
- Khi người dùng click nút đổi trạng thái, hệ thống **SHALL** mở Dialog xác nhận modal rộng 450px.
- Dialog hiển thị rõ: Tên tài khoản (`username`), chuyển đổi trạng thái (Ví dụ: `Đang hoạt động` ➔ `Ngừng hoạt động`).
- Hệ thống **SHALL** yêu cầu bắt buộc nhập **Lý do vô hiệu hóa / kích hoạt** (`reason`):
  - Textarea tối đa 500 ký tự.
  - Hiển thị validation lỗi nếu để trống: *"Bắt buộc nhập lý do"*.
- Request gửi tới `usersToggleOrchardOwnerStatus` kèm `reason` và `rowVersion`.
- Khi thành công: Đóng dialog, hiển thị Toast phản hồi và cập nhật trạng thái dòng trong bảng.

### FE-OWNER-006: Mở khóa và Cấp lại quyền truy cập — UC-009 (Figma `5:927`)
- **Mở khóa tài khoản (`unlock`)**:
  - Dành riêng cho tài khoản có trạng thái hiệu lực là `Locked`.
  - Mở Dialog xác nhận, yêu cầu nhập trường `reason` bắt buộc.
  - Gửi request tới `usersUnlockOrchardOwner`. Thành công: Xóa trạng thái Locked, chuyển về Active.
- **Cấp lại quyền truy cập (`reset-access`)**:
  - Mở Dialog xác nhận cấp lại thông tin truy cập.
  - Yêu cầu nhập trường `reason` bắt buộc.
  - Cảnh báo: *"Thông tin khôi phục sẽ được gửi trực tiếp đến thông tin liên hệ của Chủ vườn. Vui lòng kiểm tra kỹ trước khi xác nhận."*
  - Gửi request tới `usersResetOrchardOwnerAccess` với `dispatchMethod: 'Email'`.
  - Thành công: Hiển thị thông báo đã gửi link khôi phục qua email cho chủ vườn.

---

## 5. Ma trận Xử lý Lỗi & Kịch bản Kiểm thử

| Given | When | Then | Mã Yêu cầu | Test Dự kiến |
| :--- | :--- | :--- | :--- | :--- |
| Đại diện HTX đang ở trang Quản lý | Tải trang lần đầu | Gọi `usersGetOrchardOwnersPaged`, hiển thị danh sách và 4 thẻ thống kê | `FE-OWNER-002` | `orchard-owners-list.spec.ts` |
| Người dùng mở modal Thêm mới | Nhập username trùng đã có trong hệ thống và submit | Hiển thị lỗi inline `User.UsernameAlreadyExists` ngay dưới ô username | `FE-OWNER-003` | `create-owner.spec.ts` |
| Người dùng mở modal Thêm mới | Chọn vườn đã có người khác gán | Hiển thị lỗi inline `MemberOrchard.AlreadyHasOwner`, không cho submit | `FE-OWNER-003` | `create-owner.spec.ts` |
| Người dùng sửa chủ vườn | Dữ liệu bị thay đổi bởi tab/user khác (`rowVersion` cũ) | Backend trả 409; UI hiện Banner báo lỗi xung đột kèm nút "Tải lại thông tin" | `FE-OWNER-004` | `update-owner-concurrency.spec.ts` |
| Người dùng mở Dialog đổi trạng thái | Bấm Xác nhận nhưng ô lý do để trống | Form chặn submit, hiện thông báo lỗi đỏ "Bắt buộc nhập lý do" | `FE-OWNER-005` | `toggle-status.spec.ts` |
| Tài khoản đang ở trạng thái `Locked` | Đại diện mở dialog Mở khóa và nhập lý do | Gửi `usersUnlockOrchardOwner`, toast thành công, dòng đổi sang `Active` | `FE-OWNER-006` | `unlock-owner.spec.ts` |
| Tài khoản đang `Active` | Đại diện nhấn Cấp lại quyền và nhập lý do | Gửi `usersResetOrchardOwnerAccess`, toast báo đã gửi email | `FE-OWNER-006` | `reset-access.spec.ts` |
| User chưa đăng nhập hoặc là OrchardOwner | Cố truy cập `/cooperative/orchard-owners` | Auth guard chặn, chuyển hướng về Login hoặc 403 Forbidden | `FE-OWNER-001` | `orchard-owners-guard.spec.ts` |

---

## 6. Thiết kế Giao diện & Thành phần UI (PrimeNG + Tailwind v4)

Các component dự kiến xây dựng trong thư mục `src/app/features/orchard-owners/`:

```text
src/app/features/orchard-owners/
├── orchard-owners.ts                     // Smart container component (Routes entry)
├── orchard-owners.html                   // Template chính kết hợp Table & KPI cards
├── orchard-owners.scss                   // Styles cục bộ
├── orchard-owners.spec.ts                // Integration tests
├── components/
│   ├── owner-create-dialog/              // Modal UC-006 Thêm mới Chủ vườn
│   ├── owner-edit-dialog/                // Modal UC-007 Chỉnh sửa & Xử lý Concurrency
│   ├── owner-status-dialog/              // Modal UC-008 Kích hoạt / Vô hiệu hóa
│   ├── owner-unlock-dialog/              // Modal UC-009 Mở khóa / Cấp lại quyền
│   └── owner-kpi-cards/                  // 4 Thẻ thống kê KPI tổng quan
├── models/
│   └── orchard-owner-ui.model.ts         // UI State models, filter state
└── services/
    ├── orchard-owners.service.ts         // State management & API coordinator
    └── orchard-owners.service.spec.ts    // Unit tests cho service
```

- **Thư viện UI tái sử dụng**:
  - `p-table` (PrimeNG Table cho danh sách phân trang)
  - `p-dialog` (PrimeNG Dialog cho modal tạo/sửa/đổi trạng thái)
  - `p-select` (PrimeNG Select cho dropdown trạng thái và chọn vườn)
  - `p-tag` (Hiển thị badge trạng thái màu xanh lá / xám / đỏ)
  - `p-message` (Hiển thị banner cảnh báo Concurrency và lưu ý hệ thống)
  - `p-button` & `ButtonDirective` (Buttons với màu chuẩn brand `#16a34a`)

---

## 7. Tiêu chí Nghiệm thu (Acceptance Criteria — Navigator-only)

- [ ] **AC01**: SPEC FE được Navigator review, snapshot và duyệt trước khi thực thi plan code.
- [ ] **AC02**: Route `/cooperative/orchard-owners` khai báo trong Route Registry; Auth Guard chặn đúng các vai trò không phải `CooperativeRepresentative`.
- [ ] **AC03**: Màn hình danh sách hiển thị đúng 7 cột, phân trang server-side, tìm kiếm debounce, lọc trạng thái và 4 thẻ thống kê KPI khớp Figma `5:205`.
- [ ] **AC04**: UC-006 Modal thêm mới hiển thị đúng 6 trường, validate client và hiển thị chính xác lỗi backend (`UsernameAlreadyExists`, `AlreadyHasOwner`).
- [ ] **AC05**: UC-007 Cập nhật thông tin xử lý chuẩn xác xung đột đồng thời (`rowVersion` 409), hiển thị banner cảnh báo và nút reload.
- [ ] **AC06**: UC-008 & UC-009 Modal chuyển trạng thái, mở khóa và cấp lại quyền bắt buộc nhập lý do (`reason`), tích hợp đúng các API tương ứng.
- [ ] **AC07**: Đầy đủ tài nguyên đa ngôn ngữ (`vi.json`, `en.json`) cho toàn bộ nhãn, thông báo và tiêu đề trang.
- [ ] **AC08**: Bộ unit tests đạt 100% kịch bản kiểm thử; `npm run build`, `npm run lint`, `npm run format:check` sạch 0 cảnh báo; initial bundle duy trì dưới 950 kB.
