# ADR-FE-001 — Angular 21 và PrimeNG 21

- Ngày: 2026-09-29
- Quyết định: **major đã được người dùng chọn; các pin bên dưới đã duyệt cùng plan từng bước**
- Phê duyệt: người dùng chọn Angular21 + PrimeNG21 trong phiên navigator. Pin phần Angular/tooling duyệt cùng plan
  Bước 1 (2026-09-30 02:42): Angular 21.2.24, TS 5.9.3, Vitest 4.1.11, jsdom 28.1.0, Tailwind 4.3.3, PostCSS 8.5.28,
  Prettier 3.9.9. Pin lint duyệt cùng plan Bước 2 (2026-09-30 12:20): ESLint 9.39.5, @eslint/js 9.39.5,
  typescript-eslint 8.71.0, angular-eslint 21.4.0. Pin ESLint 10.11.0 + @eslint/js 10.0.1 (thay 9.39.5) duyệt cùng plan
  Bước 2b (2026-09-30 20:23). Pin PrimeNG 21.1.10, @angular/cdk 21.2.14, @primeuix/themes 2.0.3, primeicons 7.0.0,
  tailwindcss-primeui 0.6.1 (dev) duyệt cùng plan Bước 4 r4 (2026-10-02 21:29); Aura giữ màu mặc định. Budget initial
  cảnh báo 900 kB / lỗi 1.2 MB người dùng duyệt 2026-10-03 19:44.
- Kiểm chứng repo: Angular **ĐÃ CHẠY ĐẠT** ở Bước 1; lint/format/`check:licenses` **ĐÃ CHẠY ĐẠT** ở Bước 2
  (2026-09-30); ESLint 10 **ĐÃ CHẠY ĐẠT** ở Bước 2b (2026-09-30); PrimeNG + Aura + dark mode **ĐÃ CHẠY ĐẠT** ở Bước 4
  (2026-10-04)
- Phạm vi: scaffold Bước 1, 2, 2b, 4

## Bối cảnh

Yêu cầu Angular, Tailwind v4, i18n, PrimeNG và MCP. Khảo sát npm ngày 2026-09-29 thấy Angular22/PrimeNG22 là latest,
nhưng user chọn cặp21. LICENSE trong tarball PrimeNG21.1.10 và MCP21.1.10 có Community MIT; bản22.1.1 theo PrimeUI,
không coi latest là thay thế tương đương về license. Nguồn license chung: https://primeui.dev/licenses/community .
Không suy diễn mọi package mới cùng hãng có cùng giấy phép khi chưa đọc LICENSE cụ thể.

## Đề xuất triển khai

- Angular/CLI/build21.2.24, CDK21.2.14, TypeScript5.9.3; Node đáp ứng engine ở AGENTS.
- PrimeNG21.1.10 exact, themes2.0.3 exact, primeicons7.0.0 exact. Aura giữ màu mặc định (`definePreset(Aura, {})`).
- Tailwind/postcss plugin4.3.3, PostCSS8.5.28, tailwindcss-primeui0.6.1 theo plan.
- Zoneless mặc định, standalone, OnPush; không thêm zone.js hoặc animation provider cũ.
- MCP21.1.10 + SDK1.25.2 + Zod3.25.76 là workaround probe đã khởi động, cần approval project và kiểm `/mcp` thật.
- Lockfile ghi versions thực tế. Không ép peer bằng force/legacy-peer-deps.

## License guard (Bước 2, đã chạy)

`npm run check:licenses` (`scripts/check-licenses.mjs`) đọc mọi entry trong `package-lock.json`, direct lẫn transitive,
không chỉ package.json. Chặn PrimeNG>=22, themes>=3, primeicons>=8 và @primeui/license-manager theo baseline bảo thủ
hiện tại; nhận ra npm alias qua `name`, prerelease tính theo major; lockfile v1 hoặc `packages` rỗng → exit 1. Không gắn
nhãn “license thương mại” cho mọi entry bị chặn. Package/license chưa rõ → cần người dùng duyệt, không tự vượt allowlist
hoặc bỏ audit; allowlist theo loại license **chưa chốt** (người dùng quyết sau).
Đây là guard baseline có phạm vi, không phải chứng nhận pháp lý cho toàn bộ cây dependency. Package mới vẫn phải đọc
LICENSE cụ thể trong plan; thêm fixture lockfile ngoài repo khi đổi luật chặn.

## Budget bundle (Bước 4)

Thêm PrimeNG + Aura + Transloco đẩy initial lên 775.34 kB raw (≈163 kB nén), vượt ngưỡng cảnh báo mặc định 500 kB.
Navigator phân tích `--stats-json` của `main.js` (752.80 kB): PrimeNG ≈236 kB (riêng `Select` + bộ cuộn ảo ≈72 kB), phần
Angular ≈280 kB, preset Aura ≈109 kB (preset chứa token của mọi component nên không tree-shake được), `@primeuix/styles`
≈52 kB, Forms ≈21 kB, Transloco ≈14 kB, primelocale ≈8 kB, code app ≈9 kB; không có import thừa. Người dùng duyệt
(2026-10-03 19:44) budget `initial`: cảnh báo 900 kB / lỗi 1.2 MB; giữ `anyComponentStyle` 4 kB / 8 kB. Component nặng
cho page cụ thể nên nằm trong route lazy (Bước 5 chuyển trang mẫu sang route). Không tự nâng budget khi vượt: dừng hỏi.

### Điều chỉnh ngưỡng initial — Navigator duyệt 2026-10-28

Theo quyền quyết định FE người dùng đã giao ngày 2026-10-22, Navigator duyệt thay `initial.maximumWarning`
từ **900kB thành 950kB** cho task `2026-10-28-standardize-theme-toggle-and-hqscare-identity`.
Giữ `maximumError: 1.2MB`, `anyComponentStyle: 4kB/8kB`, gate Build 0 warning và hook hiện hành.
Đây là quyết định Navigator, không gán thành lời duyệt mới của người dùng; mốc900kB phía trên là lịch sử.

Căn cứ: baseline cùng task894.22kB; source cuối939.31kB, tăng45.09kB khi ToggleSwitch/Forms đi vào shell;
bản build Navigator có estimated transfer209.04kB. Ngưỡng950kB chỉ thêm10.69kB headroom ở bản hiện tại,
không chọn1MB hoặc miễn cảnh báo. Không kết luận mọi tối ưu khác đều bất khả thi chỉ từ kích thước chunk;
chunk có thể chứa code dùng chung, chưa có attribution đầy đủ từ stats để phân bổ từng module.

Snapshot trước quyết định COMPLETE2560 `2026-10-28-theme-identity-blocked-r3`, manifest
`E7D8278CA5FD8EA9F592CB3DE6924A04B3528C479BBE66E247B9689EDFEE826D`.
Review: `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-28-theme-identity-blocked-r3\review.md`.
Agent chỉ được sửa đúng ngưỡng này trong `angular.json`; chưa áp dụng/chưa nghiệm thu tại thời điểm duyệt.
Vượt950kB về sau vẫn phải dừng trình duyệt, không tự tăng tiếp. Không mở quyền đổi routing/dependencies/hook.

## Giới hạn

- PrimeNG21 mới có hỗ trợ zoneless ban đầu; phải browser-test component thật. Bước 4 đã kiểm Button, Card, Select
  (overlay), ToggleSwitch, Toast trên trình duyệt thật.
- MCP `@primeng/mcp` 21.1.10 tự báo "version 1.0.0 / Angular 17+", có lúc trả tên sai (vd. `ToggleswitchModule`; đúng là
  `ToggleSwitch` / `ToggleSwitchModule`) và link `primeng.org` (v22). Import phải đối chiếu `.d.ts` trong `node_modules`.
- `npm audit` ngày 2026-10-03 báo 14 lỗ hổng (12 high, 2 critical), toàn bộ trong toolchain dev (`@angular/build` →
  `piscina`, `@angular/cli`, `angular-eslint`); không có lỗ hổng nào từ gói runtime của Bước 4. npm chỉ có bản sửa ở
  Angular 22 (major) → chờ người dùng quyết; không chạy `npm audit fix`.
- LTS không làm resource experimental thành stable. Resource chưa mặc nhiên được duyệt.
- Pin giữ ổn định nhưng cần theo dõi security fix. Nâng major là quyết định mới, không do npm update tự chọn.
- `eslint@9.39.5` bị npm đánh dấu "no longer supported" (ESLint 9 hết hỗ trợ ngày 2026-08-06 theo
  https://eslint.org/version-support). angular-eslint 21.4.0, @angular-eslint/builder 21.4.0 và typescript-eslint 8.71.0
  đều nhận `eslint ^8.57.0 || ^9.0.0 || ^10.0.0`; plan Bước 2 ghi thiếu `^10` nên đã chọn 9, rồi nâng ở Bước 2b. Bài học:
  kiểm peer bằng `npm view <pkg>@<ver> peerDependencies` và lưu output vào log, không chép từ trí nhớ hay tài liệu.
- `@eslint/js` 10 khai báo peer `eslint ^10`, còn `eslint` 10 không còn kéo theo `@eslint/js`: hai gói phải nâng cùng nhau
  và `@eslint/js` phải là devDependency trực tiếp.
- `eslint:recommended` của ESLint 10 thêm `no-unassigned-vars`, `no-useless-assignment`, `preserve-caught-error`, áp cho
  cả `.ts` trong `src/` lẫn `.mjs` trong `scripts/`. Hệ quả: `throw new Error(...)` trong `catch` phải kèm `{ cause: error }`.

## Bằng chứng và trạng thái

Bước 1 (plan `.sdd/plans/2026-09-30-scaffold-step-1-angular-tailwind.md`, DONE 2026-09-30): `npm ls --depth=0` ra đúng
18 version đã duyệt, không có `zone.js`; navigator tự chạy lại build (0 warning), test (3/3), mutation và kiểm trình duyệt
(`typeof Zone` = `undefined`) — log `nav-01`…`nav-07` trong thư mục evidence của plan.
Bước 2 (plan `.sdd/plans/2026-09-30-scaffold-step-2-lint-format-alias-license-guard.md`, DONE 2026-09-30): lockfile
ghi đúng 5 pin lint/format; `check:licenses` quét 713 package, 0 vi phạm. Fixture license 9 ca của agent + 4 ca của
navigator (cho qua version hợp lệ và file có BOM; chặn scoped lồng nhiều cấp và package dev) đỏ/xanh đúng; navigator tự
chạy lại build/lint/format/test/license — log `nav-01`…`nav-15`.
Bước 2b (plan `.sdd/plans/2026-09-30-scaffold-step-2b-upgrade-eslint-10.md`, DONE 2026-09-30): lockfile ghi
`eslint@10.11.0`, `@eslint/js@10.0.1`; `npm ls` chỉ một bản mỗi gói; `eslint.config.mjs` không đổi. Probe
`no-unassigned-vars` xanh trước khi cài, đỏ sau khi cài (chứng minh `ng lint` chạy ESLint 10); fixture Bước 2 cho ra lỗi
trùng từng dòng với log cũ. `check:licenses` quét 694 package, 0 vi phạm, không có loại license mới. Navigator tự chạy lại
build/lint/format/test/license, `npm ls --all` và bộ probe riêng — log `nav-01`…`nav-11`.
Bước 4 (plan `.sdd/plans/2026-10-02-scaffold-step-4-primeng-theme-i18n.md`, DONE 2026-10-04): cài exact 6 dependency +
1 devDependency đã duyệt; đọc LICENSE thật trong `node_modules` (primeng: Community MIT; themes, primeicons, các gói
`@primeuix/*` mới, Transloco, primelocale: MIT); `check:licenses` 0 vi phạm. Navigator tự chạy lại 6 lệnh, phân tích
bundle, mutation và kiểm trình duyệt (thứ tự layer: utility Tailwind thắng `.p-button`; dark mode; overlay; console 0).
