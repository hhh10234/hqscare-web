# HQSCare Web (Frontend)

Hệ thống frontend của giải pháp HQSCare, xây dựng trên nền tảng **Angular 21** kết hợp **PrimeNG 21**, **Tailwind CSS v4**, kiến trúc **Zoneless change detection**, định dạng kiểu dáng **SCSS**, đa ngôn ngữ **ngx-translate** (vi/en) và client API sinh tự động từ OpenAPI qua **ng-openapi-gen**.

Dự án được phát triển theo quy trình **Spec-Driven Development (SDD)**, phân tách vai trò triển khai (Agent) và nghiệm thu độc lập (Navigator).

---

## 1. Yêu cầu môi trường & Runtime

- **Runtime khuyến nghị & đã kiểm chứng trực tiếp:** Node.js `24.20.0`, npm `12.0.2` (khai báo cố định tại `packageManager: "npm@12.0.2"`).
- **Khoảng phiên bản Node.js công bố bởi Angular 21 (Engine):** `^20.19.0 || ^22.12.0 || >=24.0.0`. _Lưu ý: Đây là khai báo engine riêng của Angular 21; không phải cam kết tương thích cho toàn bộ cây phụ thuộc toolchain (ví dụ: ESLint 10.11.0 trong lockfile yêu cầu Node 22.13+ ở nhánh 22) hoặc mọi nền tảng hệ điều hành cross-platform. Khuyến nghị sử dụng đúng runtime đã kiểm chứng ở trên._
- **OpenAPI Code Generator:** `ng-openapi-gen@1.1.0` đã được tích hợp sẵn dưới dạng `devDependency` exact trong `package.json` để phục vụ các script nội bộ (`npm run api:sync`, `npm run api:check`). Nếu muốn sử dụng CLI thủ công độc lập từ terminal, có thể cài đặt global:
  ```bash
  npm install --global ng-openapi-gen@1.1.0
  ```

---

## 2. Cài đặt phụ thuộc

Khi thiết lập mã nguồn lần đầu trên máy mới:

```bash
npm ci
```

**Ràng buộc nghiêm ngặt:**

- Tuyệt đối **không** dùng cờ `--force` hoặc `--legacy-peer-deps`.
- Toàn bộ cây phụ thuộc đã được chốt phiên bản cố định trong `package-lock.json` để đảm bảo tính nhất quán tuyệt đối.
- _Lưu ý:_ Lệnh `npm ci` là chỉ dẫn thiết lập chuẩn cho bản sao clone mới trên máy khác; trong task chuẩn bị này chưa thực hiện clean clone hoặc cài đặt lại `npm ci` thực tế trên môi trường hiện có để tránh làm xáo trộn `node_modules` ổn định.

---

## 3. Môi trường phát triển & Kết nối Backend

### Khởi chạy Frontend Dev Server

```bash
npm start
# hoặc: ng serve
```

Ứng dụng phục vụ tại `http://localhost:4200/`. Máy chủ phát triển hỗ trợ tự động tải lại (hot-reload) khi có thay đổi trong mã nguồn.

### Cấu hình Backend API

- **Địa chỉ Backend cục bộ (HTTPS):** `https://localhost:54021` (Cổng HTTP `54022` tự động chuyển hướng sang HTTPS).
- **Chứng chỉ TLS phát triển (.NET Dev Certificate):**
  Nếu trình duyệt cảnh báo chứng chỉ SSL tự ký của backend không an toàn, người phát triển cần tự kích hoạt tin cậy chứng chỉ trên máy bằng lệnh:
  ```bash
  dotnet dev-certs https --trust
  ```
  Tuyệt đối không tắt cơ chế xác thực TLS trong mã nguồn ứng dụng frontend.
- **Production API:** Cấu hình `apiBaseUrl: ''` (`src/environments/environment.ts`) để gọi API qua cùng origin (thông qua reverse proxy hoặc API gateway). Gói build production không chứa địa chỉ localhost.

---

## 4. OpenAPI Contract & Ngoại lệ API Drift trên máy khác

### Vị trí hợp đồng API

- Hợp đồng chuẩn FE hiện giữ: `openapi/openapi.json` (SHA-256 đầy đủ: `254557809BFC9C204465C2938DE20181D3357D9B1339C07588A348C6F0583621`)
- Mã băm kiểm tra sidecar: `openapi/openapi.json.sha256` (khớp chính xác: `254557809BFC9C204465C2938DE20181D3357D9B1339C07588A348C6F0583621`)
- Client mã sinh tự động: `src/app/core/api/`
- Danh mục mã lỗi sinh tự động: `src/app/core/http/api-error-codes.ts`

### Kiểm tra tính toàn vẹn (API Check)

```bash
npm run api:check
```

### Ngoại lệ kiểm tra API Drift trên máy khác

1. **Đường dẫn nguồn mặc định:** Script `scripts/api-check.mjs` mặc định đối chiếu với tập tin nguồn backend tại đường dẫn tương đối `../HQSCare_Server/src/Api/openapi.json`.
2. **Hành vi khi clone trên máy độc lập (không có mã nguồn Backend):**
   Khi thư mục `../HQSCare_Server/` không tồn tại trên máy hiện tại, script sẽ xuất thông báo:
   ```text
   [api:check] BE source check: SKIPPED (BE source file not found)
   ```
   và **vẫn hoàn thành thành công (exit code 0)** nếu bản sao hợp đồng đã commit (`openapi/openapi.json`), sidecar `.sha256`, client mã sinh `src/app/core/api/` và danh mục mã lỗi `src/app/core/http/api-error-codes.ts` hoàn toàn khớp nhau và không có mã drift.
3. **Ý nghĩa kỹ thuật:** Việc `SKIPPED source check` chứng minh tính toàn vẹn nội bộ của repo frontend; điều này **không có nghĩa** là mã nguồn frontend đã đồng bộ với phiên bản backend mới nhất trên máy chủ.
4. **Trạng thái tại môi trường dev hiện tại (Known BE Drift):** Tại máy phát triển có chứa cả backend server cục bộ (`D:\HQSCare_Server\src\Api\openapi.json`), nguồn BE hiện có mã băm `EFAD10A3C2372CAAB66F1FF32B1ADF2DF9A6280AE59342F4B66256E6B4C96E87` khác với bản sao FE đang giữ (`25455780...`). Do đó, lệnh `npm run api:check` trên máy này báo `BE source check: DRIFT` và thoát với mã lỗi `1`. Đây là trạng thái drift đã biết (known drift) và được ghi nhận trung thực, không tự ý chạy `api:sync` hoặc sửa đổi đường dẫn/biến môi trường để ép xanh khi chưa có phê duyệt nhiệm vụ đồng bộ hợp đồng mới.
5. **Nguồn tùy chỉnh:** Nếu muốn chỉ định nguồn OpenAPI khác, truyền biến môi trường `OPENAPI_SOURCE` (ví dụ: `OPENAPI_SOURCE=/path/to/openapi.json npm run api:check`). Khi `OPENAPI_SOURCE` được truyền tường minh nhưng đường dẫn không tồn tại, script sẽ báo FAIL.

---

## 5. Bằng chứng kiểm chứng lịch sử & Lưu ý về bản sao phân tán

- **Bằng chứng kiểm chứng cục bộ:** Toàn bộ bằng chứng chạy lệnh (`.sdd/evidence/`) và chẩn đoán cục bộ (`.sdd/diagnostics/`) được giữ nguyên vẹn trên máy phát triển và nằm trong danh mục loại trừ Git (`.gitignore`). Khi clone repo sang máy khác, các thư mục này sẽ **không đi cùng**; các đường dẫn tham chiếu lịch sử trong tài liệu kế hoạch `.sdd/plans/*.md` có thể chỉ tra cứu được trên máy review cục bộ.
- **Snapshots của Navigator:** Các mốc snapshot nghiệm thu của Navigator được lưu trữ hoàn toàn **bên ngoài repo** (tại thư mục workspace của Navigator), không nằm trong cây thư mục frontend và không chịu sự quản lý của `.gitignore`.
- **Hồ sơ SDD Local Plans & Quy ước Gitignore:** Đồng bộ với backend (`HQSCare_Server`), thư mục `/.sdd/plans/*` được loại trừ trên Git nhằm giữ cây mã nguồn remote sạch sẽ, chỉ duy nhất mẫu kế hoạch `!/.sdd/plans/_template.md` được theo dõi. Các tài liệu đặc tả kiến trúc (`.sdd/specs/`), quyết định thiết kế (`.sdd/rfcs/`) và quy tắc phát triển (`.rules/`) vẫn được theo dõi 100% trên Git.
- **Cảnh báo chuyển đổi nhánh & Clone khác:** Khi chuyển đổi nhánh (`git checkout`) giữa các commit cũ từng theo dõi file plan và commit mới, hoặc khi thực hiện `git pull`/`checkout` tại bản sao clone khác, Git có thể gỡ bỏ các file untracked nếu thao tác không thận trọng. Tuyệt đối **không** sử dụng `git reset --hard` hoặc `git clean -fd` vì có nguy cơ xóa mất các file plan đang làm việc cục bộ.
- **Quy trình Sao lưu & Phục hồi (SDD Plans Backup & Restore):**
  - Toàn bộ các file plan làm việc cục bộ được bảo toàn trong thư mục sao lưu độc lập ngoài repository (mặc định tại `$env:USERPROFILE\.claude\backups\sdd-plans-backup-20261029` kèm tập tin chỉ mục `manifest.json` ghi nhận mã băm SHA-256).
  - Khi cần phục hồi lại các file plan bị mất do thao tác Git giữa các nhánh cũ: Người phát triển sao chép các file từ thư mục sao lưu vào `.sdd/plans/` dựa theo `manifest.json`.
  - Nguyên tắc an toàn: Luôn đối chiếu mã băm SHA-256, tuyệt đối không ghi đè mù quáng lên các file plan cục bộ đang có nội dung mới hơn khi chưa so sánh đối chiếu mã băm.

---

## 6. Danh mục lệnh kiểm chuẩn chất lượng (Scripts)

Dự án cung cấp bộ lệnh hoàn chỉnh phục vụ kiểm tra chất lượng và tuân thủ quy tắc:

| Lệnh                          | Mục đích                                                 | Tiêu chuẩn đạt                                                                                                                                                                                                        |
| ----------------------------- | -------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm start`                   | Chạy dev server tại `http://localhost:4200`              | Server sẵn sàng, hot-reload hoạt động                                                                                                                                                                                 |
| `npm run build`               | Build ứng dụng production vào `dist/hqscare-web/browser` | 0 error, 0 warning, zoneless                                                                                                                                                                                          |
| `npm test -- --watch=false`   | Chạy bộ kiểm thử đơn vị qua Vitest                       | 100% test suites pass, không chạy ngầm                                                                                                                                                                                |
| `npm run lint`                | Kiểm tra quy tắc mã nguồn qua ESLint                     | 0 error, 0 warning (`--max-warnings 0`)                                                                                                                                                                               |
| `npm run format:check`        | Kiểm tra định dạng mã nguồn qua Prettier                 | 100% files đúng chuẩn                                                                                                                                                                                                 |
| `npm run format`              | Tự động định dạng lại mã nguồn                           | Ghi lại file theo chuẩn `.prettierrc`                                                                                                                                                                                 |
| `npm run api:check`           | Kiểm tra toàn vẹn hợp đồng OpenAPI                       | 0 code drift nội bộ                                                                                                                                                                                                   |
| `npm run check:licenses`      | Kiểm tra chính sách giấy phép cơ sở                      | Thống kê phân bổ license và tự động chặn `primeng >= 22`, `@primeuix/themes >= 3`, `primeicons >= 8`, `@primeui/license-manager` (hàng rào bảo vệ nội bộ, không phải chứng nhận pháp lý hay allowlist SPDX toàn diện) |
| `npm run test:scripts`        | Chạy kiểm thử đơn vị cho các script CLI                  | 100% script tests pass                                                                                                                                                                                                |
| `npm run check:site-identity` | Kiểm tra nhất quán thương hiệu (title, logo, favicon)    | `src/index.html` khớp với `SITE_IDENTITY`                                                                                                                                                                             |

---

## 7. Tài liệu quản trị & Quy tắc phát triển

- `CONSTITUTION.md`: Hiến pháp và luật bất biến áp dụng chung giữa Frontend và Backend.
- `CLAUDE.md`: Ngữ cảnh kỹ thuật dự án, quyết định kiến trúc (ADR) và lịch sử nghiệm thu.
- `AGENTS.md`: Hướng dẫn nguyên tắc làm việc, ranh giới quyền hạn giữa Agent và Navigator.
- `.rules/`: Các quy chuẩn kỹ thuật bắt buộc:
  - `.rules/angular.md`: Quy tắc component OnPush, signal, service, zoneless, comment hàm.
  - `.rules/styling.md`: Quy tắc Tailwind v4, PrimeNG Aura, SCSS, token màu, dark mode.
  - `.rules/api-client.md`: Quy tắc client OpenAPI, `api:sync`, `api:check`, environment.
  - `.rules/i18n.md`: Quy tắc đa ngôn ngữ ngx-translate, cấu trúc key dịch vi/en.
  - `.rules/routing.md`: Quy tắc Registry route tập trung, menu, breadcrumb, guard.
  - `.rules/http-auth.md`: Quy tắc xử lý xác thực, token trong bộ nhớ, Web Locks, interceptor.
  - `.rules/testing.md`: Quy tắc kiểm thử zoneless, mutation RED-GREEN, lưu trữ bằng chứng thật.

---

## 8. Build image Docker (deploy)

`Dockerfile` ở gốc repo build bản production rồi đóng vào image Caddy 2 alpine, nội dung web nằm tại `/srv`:

```bash
docker build -t hqscare-web:local .
```

- Stage build dùng Node `24.20.0` và npm `12.0.2`, cùng version với CI. Image nền được ghim cả tag lẫn digest.
- Image **không** chứa Caddyfile. Khi deploy, `docker-compose.yml` của backend mount Caddyfile vào: `/api/*` chuyển
  sang API, các đường dẫn còn lại trả file tĩnh, có fallback `index.html`. Bản production gọi `/api` trên cùng origin
  (`apiBaseUrl: ''`).
- Hướng dẫn deploy (VPS, `.env`, khởi động, backup) xem `code_be/docs/deploy-docker.md`. Repo này không chép lại.
