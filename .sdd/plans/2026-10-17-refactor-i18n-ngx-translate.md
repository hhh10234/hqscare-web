# [T-20261017-refactor-i18n-ngx-translate]: Chuyển toàn bộ runtime i18n từ Transloco sang ngx-translate

**Status:** DONE
(Navigator nghiệm thu ngày 2026-10-18; task auth foundation vẫn REVIEW với blocker môi trường riêng)
**Loại:** SHELL
**Spec:** không cần — SHELL (theo ADR-FE-007 đã APPROVED lựa chọn thư viện)
**Session:** 2026-10-18 06:16 +07:00

## Intent (WHAT + WHY, không phải HOW)

Chuyển toàn bộ runtime i18n từ `@jsverse/transloco` 8.4.0 sang `@ngx-translate/core` 18.0.0 và `@ngx-translate/http-loader` 18.0.0 theo quyết định ADR-FE-007 và hướng dẫn trong `.rules/i18n.md` mới. Loại bỏ hoàn toàn Transloco khỏi dependencies, configuration, core services, utilities, UI templates và test suites. Bảo toàn 100% hành vi i18n hiện có: song ngữ vi (mặc định/fallback) và en bổ sung; đồng bộ `<html lang>`, PrimeNG locale (`primelocale` 2.5.0), dynamic tab title (`AppTitleStrategy`), responsive menu labels (`AppLayout`), client/server validation errors và API error toasts; xử lý fallback cache lạnh/ấm, latest-selection-wins khi đổi ngôn ngữ liên tiếp, và try/catch localStorage an toàn trong Angular 21 zoneless mà không làm thay đổi hay hồi quy thuật toán auth/token/lock/epoch.

## Definition of Done của task

- [x] Gỡ bỏ `@jsverse/transloco: 8.4.0`, cài đặt exact `@ngx-translate/core: 18.0.0` và `@ngx-translate/http-loader: 18.0.0`. Không còn bất kỳ reference hay import `@jsverse/transloco` nào trong toàn bộ mã nguồn và tests.
- [x] `app.config.ts` cung cấp `provideTranslateService` với cấu hình chuẩn declaration core v18 (`fallbackLang: 'vi'`), loader HTTP cấu hình prefix `/i18n/`, suffix `.json`, `failOnError: true`, chạy qua `HttpClient` thật (không bypass interceptor, không gắn token cho request `/i18n/*.json`).
- [x] `LanguageService` là điều phối viên duy nhất (coordinator) quản lý `currentLang` signal ('vi' | 'en'), đọc/ghi localStorage `app.lang` (try/catch an toàn), đồng bộ `<html lang>`, gọi PrimeNG `setTranslation` từ `primelocale/js/{vi,en}.js`. Quản lý trạng thái settlement (`target-success`, `fallback-success`, `all-failed`). Phân biệt rạch ròi pending và settled theo generation hiện hành (`activeRequestId`): không cho phép nhận settlement cũ của generation trước khi một generation mới đang pending. Tự động bám sát generation đang có hiệu lực mới nhất nếu người dùng tiếp tục đổi ngôn ngữ trong lúc chờ. Guard generation trước khi bắt đầu fallback và trước mọi side effect để callback lỗi cũ không kích hoạt `use()` mới hoặc hiển thị warn sai. Xử lý đúng nhánh pending/failure của `fallbackLang: 'vi'`. Khi cả hai ngôn ngữ lỗi, hiển thị duy nhất thông báo dự phòng đã duyệt.
- [x] `AppTitleStrategy` kế thừa `TitleStrategy`, phản ứng với route và ngôn ngữ, dùng `switchMap` hủy luồng route cũ, format `common.title.withPage` (`{{page}} - {{brand}}`).
- [x] Xử lý translation bất đồng bộ có bảo đảm readiness boundary qua coordinator: `error.interceptor.ts` và `http-error.util.ts` chờ `LanguageService.waitForSettlement()` với thời gian hữu hạn (bounded completion), không dựa vào `translate.get()` tự fallback (vì get v18 nối pending loader sẽ error ngay khi target lỗi). Xử lý khép kín các nhánh timeout/null và boundary error: kết thúc subscription an toàn, không dereference null, không unhandled error, không toast mang key thô hay toast API hardcode mới. Khi settlement hoàn tất, format toast từ dictionary đã settle với đầy đủ missing key check và nối `errors.traceIdSuffix`. Tuyệt đối không nuốt hay làm nghẽn lỗi HTTP gốc (rethrow ngay lập tức).
- [x] Quản lý subscription và bảo vệ session epoch trong `error.interceptor.ts`: Tái kiểm tra session theo đúng semantics từng nhánh: giữ nguyên vẹn ngoại lệ Logout error (`isLogoutReq` tại dòng 82–100) để không làm mất toast cảnh báo logout lỗi hợp lệ; đối với lỗi API thông thường, kiểm tra `checkSessionEpochDiscard()` và so khớp `originEpoch` sau settlement để hủy bỏ toast nếu phiên đã bị discard/logout trong lúc chờ dictionary. Khi cả dictionary lỗi (`all-failed`), chỉ sử dụng thông báo dự phòng đã duyệt ở `LanguageService`, không thêm toast API hardcode mới.
- [x] Toàn bộ UI templates chuyển từ `transloco` pipe sang `translate` pipe (`'key' | translate`). Các nhãn object (`nav`, `demo.cities`) chuyển từ `translateObjectSignal` sang reactive stream/signal tương thích zoneless (`toSignal(translate.stream(...))`).
- [x] Cập nhật 100% test files liên quan sang ngx-translate providers/mocks. Đạt độ bao phủ cho cold load, delayed dictionary (dictionary về sau lỗi API), target error fallback (lạnh/ấm) hiển thị đúng toast dịch tiếng Việt, stale target error không phát sinh fallback/commit/warn mới, all-failed không crash/unhandled, rapid switching, storage throw, title race condition, và session epoch protection giữ đúng ngoại lệ logout.
- [x] Toàn bộ 419 unit tests của toàn app tại baseline (bao gồm cả suite auth regression) giữ nguyên độ bao phủ behavior, không giảm assertion.
- [x] Có test mutation có mục tiêu chứng minh test bắt được lỗi (RED) rồi khôi phục (GREEN).
- [x] 6/6 lệnh kiểm tra chất lượng đạt qua wrapper repo: build 0 error 0 warning, lint sạch, format:check sạch, test --watch=false pass 100%, api:check pass, check:licenses pass (zero violations).
- [x] Kiểm chứng trên trình duyệt thật (Chrome DevTools MCP / headless CDP) không reload, đổi vi/en, dynamic title, PrimeNG controls, dark mode, console sạch.

## Execution Plan — chờ duyệt trước khi code

Rule đã đọc:
- `.rules/i18n.md`
- `.rules/angular.md`
- `.rules/routing.md`
- `.rules/http-auth.md`
- `.rules/testing.md`
- `.rules/styling.md`
- `.rules/api-client.md`
- `ADR-FE-007-chuyen-sang-ngx-translate.md`
- `ADR-FE-003-i18n-runtime-bang-transloco.md` (tham khảo lịch sử)
- Component PrimeNG đã tra MCP: `Toast`, `Menubar` (dữ liệu PrimeNG v21).

### Đề xuất package/version và cấu hình cần duyệt

1. **Package & Versions (exact)**:
   - Gỡ bỏ: `@jsverse/transloco@8.4.0`
   - Cài đặt: `@ngx-translate/core@18.0.0` (dependencies)
   - Cài đặt: `@ngx-translate/http-loader@18.0.0` (dependencies)
   - Metadata & License:
     + `@ngx-translate/core@18.0.0`: Peer `@angular/core: >=18.0.0`, `@angular/common: >=18.0.0`, `rxjs: >=7.0.0`. License MIT.
     + `@ngx-translate/http-loader@18.0.0`: Peer `@angular/common: >=18.0.0`, `@angular/core: >=18.0.0`, `@ngx-translate/core: >=18.0.0`. License MIT.
     + Phù hợp hoàn toàn chính sách baseline license của repo (MIT, không dính PrimeUI license manager hay packages cấm).
   - **Đánh giá Peer Dependencies & Zoneless**: Peer metadata nhận Angular 21 về mặt phân giải npm, nhưng **chưa chứng minh đã chạy zoneless ổn định hoàn toàn**. Đây là giả định kỹ thuật bắt buộc phải kiểm chứng thực nghiệm bằng test suite và trình duyệt thật (Chrome DevTools MCP / CDP), không thêm Zone.js hay lách change detection.

2. **Cấu hình Loader & RootTranslateServiceConfig chuẩn v18**:
   - Khai báo theo declaration exact v18:
     ```typescript
     provideTranslateService({
       fallbackLang: 'vi',
       loader: provideTranslateHttpLoader({
         prefix: '/i18n/',
         suffix: '.json',
         failOnError: true,
       }),
     })
     ```
   - **Tuân thủ declaration core 18.0.0**: `RootTranslateServiceConfig` nhận `fallbackLang` và `lang`, KHÔNG có `defaultLanguage`.
   - **Cơ chế `fallbackLang: 'vi'` của core 18**: Trong core 18.0.0, thiết lập `fallbackLang: 'vi'` sẽ gọi `setFallbackLang('vi')`, kích hoạt khởi tạo pending loader cho 'vi'. `LanguageService` phối hợp chặt chẽ với trạng thái này, không cấu hình tĩnh `lang: 'vi'` trong provider để tránh nạp trùng hoặc race condition với giá trị đã lưu trong `localStorage`.
   - **Trách nhiệm điều phối locale & Generation Guard của `LanguageService`**:
     `LanguageService` là coordinator duy nhất. Cung cấp trạng thái settlement:
     ```typescript
     export type SettlementStatus = 'target-success' | 'fallback-success' | 'all-failed';
     export interface SettlementState {
       status: SettlementStatus;
       lang: AppLang;
       requestId: number;
     }
     ```
     `LanguageService` duy trì:
     - `private activeRequestId = 0;` (generation ID của request ngôn ngữ mới nhất).
     - `private lastSettledRequestId = 0;` (generation ID của request đã settle hoàn tất gần nhất).
     - `private isPending = false;` (cờ đánh dấu generation hiện tại đang trong quá trình tải/chờ kết quả).
     - `private currentSettlement: SettlementState | null = null;` (lưu kết quả settlement của generation đã settle gần nhất).
     - `private readonly settlementSubject = new Subject<SettlementState>();`
     - `readonly settlement$ = this.settlementSubject.asObservable();`
     - **Hợp đồng và hành vi của `waitForSettlement(): Observable<SettlementState>`**:
       + **Phân biệt rạch ròi pending và settled theo generation hiện hành**:
         * Nếu hiện tại không có generation nào đang pending (`!this.isPending` và `this.currentSettlement && this.currentSettlement.requestId === this.activeRequestId`): Generation hiện tại đã settled hoàn tất -> phát ngay `of(this.currentSettlement)`.
         * Nếu đang có generation mới pending (`this.isPending === true` hoặc `this.currentSettlement?.requestId !== this.activeRequestId`): **TUYỆT ĐỐI KHÔNG nhận hay phát ra bản settlement cũ của generation trước (`requestId < this.activeRequestId`)**. Điều này ngăn chặn triệt để lỗi: `vi` đã settle -> chuyển sang `en` đang pending -> API lỗi -> `waitForSettlement()` không được nhả settlement `vi` cũ để toast thoát readiness sớm khi `en` chưa xong, hoặc bỏ qua toast nếu settlement cũ là `all-failed`. Luồng bắt buộc phải đợi cho đến khi generation hiện hành hoàn tất settlement.
       + **Theo sát lựa chọn mới nhất nếu người dùng đổi tiếp trong lúc chờ (Dynamic generation follow)**:
         Không chụp tĩnh `activeRequestId` một lần lúc gọi `waitForSettlement()` rồi `filter(s => s.requestId === capturedId)` vì nếu người dùng tiếp tục đổi ngôn ngữ thì generation cũ bị drop dẫn đến luồng chờ bị treo vô hạn! Thay vào đó, bộ lọc kiểm tra động tại thời điểm emit: `settlement.requestId === this.activeRequestId`. Bất kể người dùng đổi ngôn ngữ tiếp bao nhiêu lần trong lúc đang chờ, luồng luôn theo sát và hoàn tất khi generation đang có hiệu lực cuối cùng settle (thành công hoặc fallback xong).
       + **Minh họa hợp đồng RxJS**:
         ```typescript
         waitForSettlement(): Observable<SettlementState> {
           if (!this.isPending && this.currentSettlement && this.currentSettlement.requestId === this.activeRequestId) {
             return of(this.currentSettlement);
           }
           return this.settlementSubject.pipe(
             filter(s => s.requestId === this.activeRequestId),
             take(1)
           );
         }
         ```
   - **Quy trình nạp và Generation Guard chống Stale Fallback**:
     Khi `setLanguage(targetLang)` hoặc `init()`:
     1. `const requestId = ++this.activeRequestId;`
     2. `this.isPending = true;` (Bắt đầu generation mới -> vô hiệu hóa ngay tính ready của settlement cũ đối với subscriber mới).
     3. Đọc localStorage `app.lang` (trong try/catch). Nếu hợp lệ ('vi' | 'en') thì đó là targetLang; nếu không thì targetLang là 'vi'.
     4. Kích hoạt `translateService.use(targetLang)`.
     5. Trong nhánh `next`:
        - Guard: `if (requestId !== this.activeRequestId) return;` (nếu không còn là generation mới nhất -> drop, vẫn giữ `isPending = true` chờ generation mới hơn kết thúc).
        - Commit side-effects: `applyLanguage(targetLang)`, `saveStorage(targetLang)`.
        - Cập nhật settled state:
          `this.isPending = false;`
          `this.lastSettledRequestId = requestId;`
          `this.currentSettlement = { status: 'target-success', lang: targetLang, requestId };`
          `this.settlementSubject.next(this.currentSettlement);`
     6. Trong nhánh `error`:
        - **Guard generation trước khi bắt đầu fallback**: `if (requestId !== this.activeRequestId) return;`
          (Nếu request cũ lỗi sau khi người dùng đã chuyển sang ngôn ngữ khác, callback lỗi này bị DROP ngay lập tức: KHÔNG gọi `use('vi')` mới, KHÔNG commit state, KHÔNG hiển thị toast warn fallback).
        - Nếu vẫn là request mới nhất và `targetLang !== 'vi'`:
          Thực hiện fallback sang 'vi': gọi `this.translateService.use('vi')` (vẫn duy trì `isPending = true`).
          Trong callback của fallback 'vi':
          + `next`:
            `if (requestId !== this.activeRequestId) return;`
            Commit side-effects: `applyLanguage('vi')`, `saveStorage('vi')`.
            Bắn toast warn: `errors.i18n.fallbackToViSummary`.
            `this.isPending = false;`
            `this.lastSettledRequestId = requestId;`
            `this.currentSettlement = { status: 'fallback-success', lang: 'vi', requestId };`
            `this.settlementSubject.next(this.currentSettlement);`
          + `error`:
            `if (requestId !== this.activeRequestId) return;`
            Commit 'vi' trong memory, save storage 'vi'.
            Kích hoạt `handleAllFailed()`: hiển thị duy nhất toast error dự phòng đã duyệt (`"Lỗi tải ngôn ngữ"`, `"Không thể tải tệp ngôn ngữ từ máy chủ."`).
            `this.isPending = false;`
            `this.lastSettledRequestId = requestId;`
            `this.currentSettlement = { status: 'all-failed', lang: 'vi', requestId };`
            `this.settlementSubject.next(this.currentSettlement);`
        - Nếu `targetLang === 'vi'` mà bị lỗi:
          `handleAllFailed()`, commit 'vi' memory.
          `this.isPending = false;`
          `this.lastSettledRequestId = requestId;`
          `this.currentSettlement = { status: 'all-failed', lang: 'vi', requestId };`
          `this.settlementSubject.next(this.currentSettlement);`
   - Loader đảm bảo `failOnError: true` để khi request HTTP tải dictionary lỗi, loader phát ra Observable error thay vì emit empty object `{}` hoặc swallow lỗi, giúp `LanguageService` nhận diện chính xác lỗi HTTP để kích hoạt luồng fallback.
   - Loader sử dụng `HttpClient` đã cấu hình trong `appConfig`, không sử dụng `HttpBackend` tách rời, đảm bảo interceptor được áp dụng (đồng thời interceptor không gắn token cho URL ngoài `/api/`).

3. **Readiness Boundary & Async Resolution cho Toast, Error và Validation**:
   - **Vấn đề phát hiện từ source code exact v18**:
     Source core 18.0.0 cho thấy `translate.get(key)` nối trực tiếp pending loader bằng `pending.pipe(concatMap(...))`. Khi pending loader lỗi (HTTP 500), `pending` phát ra error khiến `translate.get()` error NGAY LẬP TỨC, **hoàn toàn không tự chờ `LanguageService` fallback**. Nếu toast gọi `get()` trần trụi hoặc catch sang hardcode ngay, toast sẽ mất hoặc bị thay bằng text hardcode dù `vi` hoàn toàn có thể fallback thành công.
   - **Giải pháp: Điều phối qua `LanguageService.waitForSettlement()` với Bounded Completion & Teardown an toàn**:
     + **Không làm nghẽn hoặc nuốt lỗi HTTP gốc (Rethrow lập tức)**:
       Trong `errorInterceptor`, khối `catchError` luôn rethrow lỗi HTTP gốc ngay lập tức (`return throwError(() => err);`) cho downstream caller, độc lập hoàn toàn với việc hiển thị toast hay trạng thái nạp dictionary.
     + **Side-effect hiển thị Toast có bounded completion**:
       Luồng hiển thị toast chạy bất đồng bộ với subscription hữu hạn: `languageService.waitForSettlement().pipe(take(1), timeout({ first: 3000, with: () => of(null) }), catchError(() => of(null)))`.
     + **Xử lý toàn diện và khép kín mọi nhánh kết quả (Timeout, Null, Error, và Settlement)**:
       - **Nhánh `timeout` trả về `null` hoặc boundary bị `error`**:
         Khi quá deadline hữu hạn mà settlement chưa hoàn tất HOẶC boundary phát sinh lỗi/complete rỗng:
         * Kết thúc subscription an toàn (graceful teardown).
         * Kiểm tra bảo vệ `if (!settlement) return;` trước khi truy cập bất kỳ thuộc tính nào -> **Tuyệt đối không dereference null**, loại trừ hoàn toàn nguy cơ `TypeError: Cannot read properties of null`.
         * **Tuyệt đối không hiển thị toast mang key thô** (không bao giờ hiển thị raw key như `errors.User.InvalidCredentials`, `errors.http.403` ra màn hình).
         * **Tuyệt đối không phát sinh toast API hardcode mới** (tuân thủ nguyên tắc không hardcode text UI).
         * **Không ném unhandled error hay exception trôi nổi** ra console.
         * Caller downstream vẫn nhận trọn vẹn lỗi HTTP gốc đã được rethrow ngay từ đầu.
       - **Nhánh `isLogoutReq` (Ngoại lệ Logout Error)**:
         Giữ nguyên vẹn semantics hiện có tại `error.interceptor.ts:82–100` (xử lý TRƯỚC `checkSessionEpochDiscard()`, không áp dụng blanket check revoked để không làm mất toast cảnh báo logout lỗi hợp lệ).
         Khi có settlement:
         * Nếu `settlement.status === 'target-success' || settlement.status === 'fallback-success'`: Dictionary đã sẵn sàng trong bộ nhớ. Lấy bản dịch `errors.auth.logoutErrorSummary` và `detailWithTrace` (nếu có traceId) hoặc `detail`. Gọi `messageService.add({ severity: 'warn', summary, detail })`.
         * Nếu `settlement.status === 'all-failed'`: `LanguageService` đã hiển thị thông báo lỗi tải ngôn ngữ duy nhất; bỏ qua toast auth logout, không thêm hardcode mới.
       - **Nhánh lỗi API thông thường (non-logout)**:
         Ghi nhận `originEpoch = req.context.get(ORIGIN_SESSION_EPOCH)` hoặc `tokenStorage.getSharedEpoch()`.
         Khi có settlement:
         * **Tái kiểm tra Session Epoch**: Gọi `checkSessionEpochDiscard()` và kiểm tra `originEpoch !== tokenStorage.getSharedEpoch()`. Nếu phiên đã bị huỷ / revoked / logout trong thời gian chờ dictionary -> HỦY BỎ toast, kết thúc an toàn, tuyệt đối không để callback trễ hiển thị toast lỗi của phiên cũ vào phiên mới!
         * Nếu phiên vẫn hợp lệ:
           - Nếu `settlement.status === 'all-failed'`: BỎ QUA toast API (vì coordinator đã hiển thị thông báo dự phòng duy nhất đã duyệt; không thêm hardcoded API-error fallback mới).
           - Nếu `settlement.status === 'target-success' || settlement.status === 'fallback-success'`:
             Dictionary của ngôn ngữ hiện hành đã nạp xong 100%. Gọi `resolveErrorMessage(problem, status, translate)` với missing key check `translated && translated !== key`, fallback tuần tự `errorCode` -> `status` -> `networkError` -> `unknown`, nối `traceIdSuffix`. Hiển thị toast tương ứng (`403 AccountLocked`, `403 Forbidden`, `429 RateLimit`, hoặc API generic error).
     + **Client Validation trong Login / Register**:
       Không lưu string thông báo lỗi vào property class thông qua `instant()` lúc khởi tạo.
       Trong template: Sử dụng trực tiếp `translate` pipe: `{{ 'validation.required' | translate }}` hoặc bind error key thông qua pipe trong template. `TranslatePipe` tự động lắng nghe stream ngôn ngữ và tự động re-render view khi dictionary sẵn sàng hoặc khi đổi ngôn ngữ.
       Đối với lỗi validation từ BE: hiển thị qua template binding hoặc async translation stream.

4. **Reactive Pattern cho Object Translations trong Zoneless**:
   - Thay thế `translateObjectSignal('nav')` và `translateObjectSignal('demo.cities')` bằng pattern phản ứng chuẩn của ngx-translate trong Angular 21:
     `toSignal(this.translateService.stream('nav'), { initialValue: {} })`
     và `toSignal(this.translateService.stream('demo.cities'), { initialValue: {} })`.
   - `translateService.stream()` phát ra giá trị mỗi khi dictionary tải xong hoặc ngôn ngữ thay đổi. `toSignal` tự động chuyển đổi sang Signal readonly tương thích OnPush zoneless và tự động hủy subscription theo lifecycle của component/context.

---

### Danh sách các bước triển khai chi tiết

| # | Bước | File tạo / sửa / xoá | Kiểm chứng |
| --- | --- | --- | --- |
| 1 | Khảo sát chi tiết package, API, peer dependencies, license và rà soát inventory toàn bộ 36 file | Kế hoạch plan này | Bảng inventory chi tiết trong plan |
| 2 | Cập nhật `package.json`, gỡ `@jsverse/transloco` và cài `@ngx-translate/core@18.0.0`, `@ngx-translate/http-loader@18.0.0` | `package.json`, `package-lock.json` | `node scripts/check-licenses.mjs` pass (zero violations); `npm ls` sạch |
| 3 | Xoá file loader cũ của Transloco | Xoá `src/app/core/i18n/transloco-http.loader.ts`, `src/app/core/i18n/transloco-http.loader.spec.ts` | File không còn tồn tại trên disk |
| 4 | Cập nhật `LanguageService` sang `TranslateService` với Settlement State & Generation Guard | Sửa `src/app/core/i18n/language.service.ts` | Quản lý settlement, activeRequestId chống stale fallback, fallbackToVi, handleAllFailed |
| 5 | Cập nhật `AppTitleStrategy` sang `TranslateService` | Sửa `src/app/core/i18n/app-title-strategy.ts` | Stream title phản ứng ngôn ngữ & route, switchMap hủy request cũ |
| 6 | Cập nhật `app.config.ts` cung cấp `provideTranslateService` & loader | Sửa `src/app/app.config.ts` | Providers app config chuẩn hóa declaration v18, không còn Transloco |
| 7 | Cập nhật tiện ích lỗi HTTP `http-error.util.ts` | Sửa `src/app/core/http/http-error.util.ts` | Nhận `TranslateService`, missing key fallback chuẩn xác tuần tự |
| 8 | Cập nhật `error.interceptor.ts` và `auth.service.ts` với Settlement Readiness & Epoch Protection | Sửa `src/app/core/http/error.interceptor.ts`, `src/app/core/auth/auth.service.ts` | Chờ settlement hữu hạn, rethrow lỗi HTTP ngay, bảo vệ session epoch, giữ ngoại lệ logout |
| 9 | Cập nhật Layout & Navigation: `AppLayout` | Sửa `src/app/layout/app-layout.ts`, `src/app/layout/app-layout.html` | Template dùng `translate` pipe, menuItems computed từ `toSignal(stream('nav'))` |
| 10 | Cập nhật Feature Demo | Sửa `src/app/features/demo/demo.ts`, `src/app/features/demo/demo.html` | Template dùng `translate` pipe, cities computed từ `toSignal(stream('demo.cities'))`, toast qua settlement |
| 11 | Cập nhật các Feature công khai: Landing, NotFound, Forbidden | Sửa `landing.ts`, `landing.html`, `not-found.ts`, `not-found.html`, `forbidden.ts`, `forbidden.html` | Thay `TranslocoPipe` bằng `TranslatePipe` |
| 12 | Cập nhật các Feature Auth: Login, Register | Sửa `login.ts`, `login.html`, `register.ts`, `register.html` | Thay `TranslocoPipe` bằng `TranslatePipe`, validation error mapping dùng template pipe |
| 13 | Cập nhật Unit Tests cho Core i18n (`language.service.spec.ts`, `app-title-strategy.spec.ts`, `app.config.spec.ts`) | Sửa 3 spec files | Tests pass 100%, bao phủ settlement, stale fallback guard, target error fallback, all-failed |
| 14 | Cập nhật Unit Tests cho HTTP & Error handling (`error.interceptor.spec.ts`, `http-error.util` testing) | Sửa `src/app/core/http/error.interceptor.spec.ts` | Tests pass 100%, bao phủ delayed dictionary với fallback vi thành công, session epoch protection, logout error exception |
| 15 | Cập nhật Unit Tests cho Layout, Routing và các Features (`app-layout.spec.ts`, `app.routes.spec.ts`, `app.spec.ts`, `demo.spec.ts`, `landing.spec.ts`, `not-found.spec.ts`, `forbidden.spec.ts`, `login.spec.ts`, `register.spec.ts`) | Sửa 9 spec files | Tests pass 100%, mock/provide ngx-translate |
| 16 | Cập nhật Auth Regression Suite (`auth-regression.spec.ts`) | Sửa `src/app/core/auth/auth-regression.spec.ts` | Bảo toàn trọn vẹn test behaviors auth |
| 17 | Thực hiện Test Mutation có mục tiêu (M1–M5) | Sửa có chủ đích -> test RED -> khôi phục -> test GREEN | Ghi nhận log RED và GREEN với hash nguyên bản |
| 18 | Chạy toàn bộ 6 lệnh kiểm tra chất lượng qua wrapper `.claude/tools/run-evidence.ps1` | Không sửa mã | 6 log evidence mới trong `.sdd/evidence/refactor-i18n-ngx-translate/` |
| 19 | Kiểm chứng ứng dụng trên trình duyệt thật | Dev server + Chrome DevTools MCP / headless CDP | Chụp ảnh / log kiểm chứng UI, đổi ngôn ngữ, dark mode, console sạch |
| 20 | Tổng kết báo cáo và chuyển trạng thái sang REVIEW | Cập nhật plan | Dừng chờ Navigator nghiệm thu |

---

### Files KHÔNG đụng tới

- `public/i18n/vi.json`, `public/i18n/en.json`: Giữ nguyên nội dung và cấu trúc JSON lồng đã chuẩn hoá.
- `src/app/core/auth/token-storage.service.ts`: Giữ nguyên toàn bộ logic lưu trữ token, epoch, tombstone, cookie.
- `src/app/core/auth/tab-sync.service.ts`: Giữ nguyên Web Locks mutex, BroadcastChannel synchronization, message protocol.
- `src/app/core/auth/auth.guard.ts`: Giữ nguyên logic settlement promise và bảo vệ route.
- `src/app/core/http/bearer.interceptor.ts`, `src/app/core/http/refresh.interceptor.ts`: Giữ nguyên logic gắn bearer và single-flight refresh.
- `src/app/core/api/*`: Code sinh từ OpenAPI giữ nguyên, không sửa tay.
- `scripts/api-sync.mjs`, `scripts/api-check.mjs`: Giữ nguyên pipeline kiểm tra hợp đồng API.
- `src/styles.scss`, `src/tailwind.css`, `src/app/core/theme/*`: Giữ nguyên CSS, Tailwind v4 và PrimeNG Aura theme.
- Backend repo, `openapi/openapi.json`, `.rules/*`, `CONSTITUTION.md`, `CLAUDE.md`, `AGENTS.md`, `ADR-*`, `.mcp.json`.

---

### Test Strategy & Mutation Testing

#### Test Strategy:
1. **LanguageService Suite**:
   - `should initialize with 'vi' when storage is empty`: Flush `/i18n/vi.json` -> activeLang 'vi', `<html lang="vi">`, PrimeNG `setTranslation` vi, settlement 'target-success'.
   - `should initialize with saved lang from storage`: Storage có 'en' -> Flush `/i18n/en.json` -> activeLang 'en', `<html lang="en">`, settlement 'target-success'.
   - `should fallback to 'vi' on invalid storage value`: Storage có 'fr' -> Fallback về 'vi'.
   - `should synchronize storage, html lang, and PrimeNG on language switch`: Switch 'en' -> HTTP `/i18n/en.json` -> verify PrimeNG spy, storage, document lang.
   - `should fallback to 'vi' when target language fails to load (cold cache)`: Switch 'en' -> HTTP 500 -> Flush vi fallback -> verify toast warn `errors.i18n.fallbackToViSummary`, settlement 'fallback-success'.
   - `should fallback to cached 'vi' when target language fails to load (warm cache)`: vi đã tải -> Switch 'en' lỗi -> dùng lại vi, toast warn, không crash, settlement 'fallback-success'.
   - `should show hardcoded error when all language files fail to load`: Cả en và vi đều lỗi -> toast error `Lỗi tải ngôn ngữ`, settlement 'all-failed'.
   - `should guarantee latest-selection-wins under rapid switching`: Switch 'en' (req 1) -> Switch 'vi' (req 2) -> Flush req 2 trước, req 1 sau -> trạng thái cuối cùng phải là 'vi', không bị 'en' ghi đè side-effects.
   - `should drop stale target error callback and prevent stale fallback`: Đang ở 'vi' -> Switch 'en' (req 1) -> Switch 'vi' (req 2) thành công -> sau đó req 1 trả về HTTP 500: Coordinator kiểm tra `req1 !== activeRequestId` -> KHÔNG gọi `use('vi')`, KHÔNG ghi đè storage, KHÔNG bắn toast warn fallback.
   - `should survive localStorage throwing exceptions`: Mock localStorage ném lỗi -> Service vẫn hoạt động trong memory.

2. **AppTitleStrategy Suite**:
   - `should update title accurately after dictionary flushes`: Route có title key `nav.home` -> tiêu đề `Trang chủ - HQSCare Web`.
   - `should update title when language changes`: Đổi ngôn ngữ -> title cập nhật sang `Home - HQSCare Web`.
   - `should handle rapid navigation without stale title overwrite`: Navigate A -> B nhanh; response A đến muộn bị switchMap hủy, title giữ trang B.
   - `should fallback to brand name for routes without title`: Route không title -> tiêu đề `HQSCare Web`.

3. **HTTP Error Utilities & Interceptor Suite (Readiness & Async)**:
   - `resolveErrorMessage`:
     + Trả đúng message theo `problem.errorCode` sau khi dictionary nạp xong.
     + Missing errorCode -> fallback sang `errors.http.<status>`.
     + Status 0 -> fallback sang `errors.http.networkError`.
     + Status lạ -> fallback sang `errors.unknown`.
     + Nối `errors.traceIdSuffix` khi có traceId.
   - `translateValidationErrorMessage`:
     + Trả đúng message theo `validationError.code`.
     + Missing code -> fallback `errors.Common.ValidationFailed` -> `errors.unknown`.
   - `error.interceptor.spec.ts`:
     + Rethrow HTTP error ngay lập tức, không làm nghẽn caller (`catchError` phát ra error ngay).
     + **Ca kiểm chứng 1 (Stale settlement rejection & dynamic follow bằng service/loader thật)**:
       * Khởi lập trạng thái ban đầu: Service/loader thật đã settle 'vi' trước đó (`lastSettledRequestId = 1`, settlement 'target-success' của 'vi' đã có trong bộ nhớ, không chỉ cold-start).
       * Người dùng kích hoạt đổi sang 'en' (`activeRequestId = 2`, `en.json` đang pending trên HTTP loader thật, `isPending = true`).
       * Tại thời điểm `en.json` đang pending, API phát sinh lỗi 403 (kèm traceId).
       * Verify: Bản settlement 'vi' cũ (generation 1) KHÔNG được tiêu thụ bởi interceptor; toast lỗi 403 KHÔNG xuất hiện sớm khi `en.json` còn pending.
       * Cho dù có đổi lựa chọn tiếp trong lúc chờ, luồng vẫn bám sát generation đang có hiệu lực mới nhất.
       * Loader trả về HTTP 500 cho `en.json` -> coordinator kích hoạt fallback `vi.json` (generation 2).
       * Loader flush thành công `vi.json` -> fallback thành công và settle (`status: 'fallback-success'`, generation 2).
       * Verify: Toast API error 403 lúc này mới xuất hiện với bản dịch tiếng Việt chuẩn xác từ dictionary đã settle và giữ nguyên vẹn `traceId`.
     + **Ca kiểm chứng 2 (Safe boundary completion under timeout deadline / boundary failure bằng service/loader thật)**:
       * Khởi lập request API gặp lỗi; mock/kịch bản loader hoặc coordinator không có settlement trước deadline hữu hạn (timeout) hoặc boundary phát sinh lỗi / complete rỗng.
       * Verify:
         - Lỗi HTTP gốc vẫn về caller downstream ngay lập tức (không bị nuốt lỗi, không bị nghẽn).
         - Subscription hiển thị toast kết thúc an toàn (graceful teardown), không ném unhandled error hay exception trôi nổi ra console.
         - `messageService.add` KHÔNG được gọi với bất kỳ key thô nào (không xuất hiện text `errors.User.InvalidCredentials`, `errors.http.403`...).
         - KHÔNG phát sinh bất kỳ toast API hardcode mới nào.
         - Không xảy ra lỗi dereference `null` (không crash `TypeError`).
     + **Session epoch discard test**: Request lỗi xảy ra lúc epoch = 1; trong lúc dictionary đang chờ settlement, user logout / epoch đổi sang 2 -> interceptor hủy toast API thông thường, `messageService.add` không được gọi.
     + **Logout error exception test**: Request logout (`isLogoutReq`) gặp lỗi -> toast cảnh báo logout error VẪN ĐƯỢC hiển thị đầy đủ ngay cả khi session đã revoked / epoch mismatch.
     + **all-failed test**: Cả hai dictionary lỗi -> interceptor không phát thêm toast API hardcode mới (chỉ toast lỗi ngôn ngữ của coordinator).
     + Bỏ qua request `/i18n/*.json` (không can thiệp, không gắn Bearer, không toast).

4. **Loader & AppConfig Suite (chuyển từ spec cũ sang)**:
   - Cung cấp test cho loader HTTP ngx-translate trong `app.config.spec.ts`:
     + Loader fetch đúng prefix `/i18n/` và suffix `.json`.
     + Loader với `failOnError: true` phát ra error khi HTTP 404/500 chứ không nuốt lỗi thành `{}`.
     + Kiểm tra chuỗi interceptor: Request `/i18n/*.json` không bị gắn Bearer token, không kích hoạt refresh token interceptor, không kích hoạt error interceptor API toast.

5. **Auth Regression Suite**:
   - Cung cấp provider/mock `TranslateService` vào suite test trong `auth-regression.spec.ts`.
   - Giữ nguyên 100% assertions về token rotation, multi-tab locks, epoch discard, tombstone, validateAttempt và error toasts.
   - Báo cáo số lượng test thực tế sau khi cập nhật (baseline app có 419 unit tests trên toàn bộ 29 spec files; không khóa cứng số lượng riêng của một file nhưng bảo đảm tổng số test và assertions không bị giảm bớt).

#### Mutation Testing (RED -> Restore -> GREEN):
- **Mutant 1 (Loader prefix URL assertion)**: Đổi prefix trong `app.config.ts` từ `/i18n/` thành `/assets/i18n/`.
  -> Kỳ vọng RED: Assertion URL trong test loader/config fail vì request phát đi không khớp `/i18n/` (dựa trên assertion URL mong đợi, không dựa vào network 404 thật).
- **Mutant 2 (Stale fallback guard)**: Bỏ kiểm tra `requestId !== this.activeRequestId` trong error callback của `LanguageService.setLanguage()` trước khi gọi fallback `use('vi')`.
  -> Kỳ vọng RED: Test stale target error fail vì callback cũ phát sinh lời gọi fallback `use('vi')` mới và bắn toast warn không mong muốn.
- **Mutant 3 (Readiness boundary / delayed fallback resolution)**: Trong `error.interceptor.ts`, không chờ `waitForSettlement()` mà gọi trực tiếp `instant()` lúc dictionary đang pending.
  -> Kỳ vọng RED: Test delayed dictionary fail vì toast hiển thị key thô hoặc mất traceIdSuffix do dictionary chưa settle.
- **Mutant 4 (Title Strategy route race cancellation)**: Trong `AppTitleStrategy`, thay `switchMap` bằng `mergeMap`.
  -> Kỳ vọng RED: Test assertion rapid route change bị title cũ ghi đè fail.
- **Mutant 5 (Missing key detection)**: Trong `resolveErrorMessage`, bỏ điều kiện kiểm tra `translated && translated !== key`.
  -> Kỳ vọng RED: Test assertion missing errorCode fail vì phát ra key thô thay vì fallback tuần tự.

---

### Kiểm UI trên trình duyệt

- URL kiểm tra: `http://localhost:4200/` và `http://localhost:4200/demo`.
- Các kịch bản thao tác:
  1. Tải trang lần đầu (storage rỗng): Kiểm tra giao diện hiển thị tiếng Việt, `<html lang="vi">`, title tab `Trang chủ - HQSCare Web`.
  2. Chuyển sang tiếng Anh bằng nút đổi ngôn ngữ trong header: Giao diện chuyển sang tiếng Anh không reload trang, `<html lang="en">`, title tab `Home - HQSCare Web`, menu labels cập nhật.
  3. Thao tác trên trang `/demo`: Kiểm tra Select component (các thành phố Hà Nội, TP. Hồ Chí Minh, Đà Nẵng đổi tên theo ngôn ngữ), nút bấm hiện Toast thông báo, format ngày giờ (`+0700`) và số tiền.
  4. Đổi theme Dark/Light mode: Kiểm tra tương thích giao diện song song với ngôn ngữ.
  5. Kiểm tra Form Validation & Toast dưới chế độ Network Throttling (Slow 3G): Không bao giờ xuất hiện key thô hay nháy text sai ngôn ngữ trên màn hình login/register và demo.
  6. Kiểm tra Console: 0 error, 0 warning (ngoại trừ các ca cố ý test lỗi mạng nếu có).

---

### Rủi ro và Giả định

- **Giả định**: `@ngx-translate/core@18.0.0` và `@ngx-translate/http-loader@18.0.0` chạy hoàn toàn ổn định trong môi trường Angular 21 zoneless vì thư viện thuần dựa trên RxJS và Signal tương thích tốt.
  -> **Biện pháp**: Phải được chứng minh bằng test suite chạy qua Vitest và kiểm chứng trên browser thật với Console 0 error, không thêm Zone.js.
- **Rủi ro 1**: ngx-translate trả về chính key khi key không tìm thấy thay vì undefined.
  -> **Giải pháp**: Mọi vị trí kiểm tra key tồn tại phải đối chiếu `translated && translated !== key`.
- **Rủi ro 2**: Nguy cơ hiển thị key thô khi component render hoặc toast bắn ra trước khi dictionary được nạp (cold load / delayed dictionary).
  -> **Giải pháp**:
  + Trong component computed/signal: Tuyệt đối không dùng `instant()` lúc khởi tạo. Sử dụng `toSignal(this.translate.stream(...))` để giá trị tự động cập nhật khi dictionary sẵn sàng.
  + Trong template: Sử dụng trực tiếp `translate` pipe.
  + Trong error toast / async events: Chờ `LanguageService.waitForSettlement()` để đảm bảo dictionary (target hoặc fallback) đã settle hoàn tất trước khi format toast, kèm kiểm tra session epoch discard để tránh toast phiên cũ rò rỉ vào phiên mới.

## Cổng review và duyệt (navigator + người dùng)

- Navigator review r1 (2026-10-17): **Chưa đủ điều kiện trình duyệt**. Sửa API config18 và readiness cho error/toast trước dictionary; gom các làm rõ test/mutation/rollback trong một lần sửa. Review: `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-17-ngx-translate-plan-r1\review.md`. Snapshot r1: `snapshots/2026-10-17-ngx-translate-plan-r1` (manifest `B5105CFE28B13A479B077FFED3513C462279D559FFABC4B69E296671DAD90686`, plan SHA `605981DB2C2FA86142485AEE318E3BECF3B6E4001FCEBD38730F5D5C2259D36C`).
- Navigator review r2 (2026-10-17): **Chưa đủ điều kiện duyệt**. Nhận API18/test/mutation/rollback; còn readiness/fallback: get18 propagate loader error, cần settlement coordinator và guard stale fallback, giữ lỗi HTTP/logout và fallback đã duyệt. Review/prompt: `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-17-ngx-translate-plan-r2\review.md`. Snapshot r2: `snapshots/2026-10-17-ngx-translate-plan-r2` (manifest `576EFFAD9D042D5E0DEA76A0D618452F4EF7253DD5347B52563DA682C65E6E7D`, plan SHA `26C0C43E3B2B759DE6E2EEF6852A4FB7BB4DB37504F84566B8B2DD5C41A2BDA7`).
- Plan r3 (2026-10-17 23:27 +07:00): Đã sửa toàn diện điểm readiness/fallback còn thiếu:
  1. Chuyển cơ chế readiness/settlement về `LanguageService` coordinator với 3 trạng thái rõ ràng (`target-success`, `fallback-success`, `all-failed`). Không dựa vào `translate.get()` tự fallback (vì core v18 propagate error trực tiếp từ pending loader).
  2. Bổ sung Generation Guard (`activeRequestId`) trước khi bắt đầu fallback và trước mọi side effect: callback lỗi cũ bị drop ngay lập tức, không gọi `use('vi')` mới, không ghi đè storage, không hiển thị toast warn sai. Tính toán đầy đủ nhánh pending của `fallbackLang: 'vi'`.
  3. Quản lý subscription và error trong `error.interceptor.ts`: Lỗi HTTP gốc rethrow ngay lập tức, không nghẽn caller. Toast chờ settlement hữu hạn (`take(1)`, timeout an toàn). Tái kiểm session theo đúng semantics: giữ nguyên ngoại lệ logout error (`isLogoutReq` tại dòng 82–100); lỗi API thông thường kiểm tra `checkSessionEpochDiscard()` và `originEpoch` sau settlement để ngăn toast rò rỉ giữa các phiên. Khi cả dictionary lỗi (`all-failed`), chỉ dùng thông báo dự phòng duy nhất đã duyệt ở `LanguageService`, không thêm hardcoded API-error fallback mới.
  4. Bổ sung 4 kịch bản test cụ thể: API error lúc en pending -> en lỗi 500 -> vi fallback trả chậm thành công; stale target error không phát sinh fallback/commit/warn; all-failed không crash/unhandled; và session đổi trong lúc chờ settlement vẫn giữ đúng ngoại lệ logout error.
- Navigator review r3 (2026-10-17): **Chưa đủ điều kiện duyệt**. Nhận coordinator/guard/HTTP/logout/fallback; còn waitForSettlement nhận replay generation cũ khi lựa chọn mới pending và nhánh timeout/null/error chưa khép kín. Chỉ sửa boundary và hai test trong `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-17-ngx-translate-plan-r3\review.md`; giữ DRAFT, chưa cài-code.
- Snapshot navigator r3 **trước approval**: `snapshots/2026-10-17-ngx-translate-plan-r3`, COMPLETE1064file/29testfile; manifest `DB51B82BBC3AE2BE17E24D50F9A7EA2A27E755D03003D74F6670A0EBE0903D63`.
- SHA-256 file plan nằm trong snapshot r3: `216C6ED6874EECC836FE7C077DE6FC590E39F8DE66DC84E39E8DDE6EFF4C594B` (Navigator ghi cổng review sau snapshot).
- Plan r4 (2026-10-17 23:37 +07:00): Đã sửa tập trung boundary `waitForSettlement()` và hai test theo review r3:
  1. Chốt boundary phân biệt pending/settled theo generation hiện hành: `waitForSettlement()` không nhận settlement cũ khi đang có generation mới pending (`isPending = true` hoặc `requestId < activeRequestId`). Tự động theo sát generation đang có hiệu lực mới nhất (`settlement.requestId === this.activeRequestId`) nếu người dùng tiếp tục đổi ngôn ngữ trong lúc chờ, không filter tĩnh gây treo vô hạn.
  2. Khép kín xử lý nhánh timeout/null và error trong `error.interceptor.ts`: Bounded completion (`take(1)`, timeout, catchError), kết thúc subscription an toàn, kiểm tra null trước khi xử lý, tuyệt đối không dereference null, không unhandled error, không toast mang key thô và không thêm toast API hardcode mới; giữ nguyên vẹn rethrow lỗi HTTP gốc ngay lập tức cho caller.
  3. Cập nhật chính xác 2 ca test kiểm chứng bằng service/loader thật:
     (1) Settle cũ 'vi' -> 'en' pending -> API lỗi: settlement 'vi' cũ không làm toast xuất hiện sớm; 'en' lỗi rồi 'vi' fallback settle mới hiện bản dịch + traceId; có đổi lựa chọn tiếp vẫn theo generation hợp lệ;
     (2) Không có settlement trước deadline (timeout) hoặc boundary lỗi: subscription kết thúc an toàn, lỗi HTTP gốc đã về caller, không toast key thô / ngoại lệ trôi nổi / crash dereference.
  Giữ nguyên trạng thái DRAFT, chưa cài package, chưa sửa app code.
- Navigator review r4 (2026-10-17): **Đủ điều kiện trình người dùng duyệt triển khai**, không còn blocker trả sửa r3. Nhận boundary theo generation mới nhất, timeout/null/error hữu hạn và hai ca test. Review: `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-17-ngx-translate-plan-r4\review.md`. Test phải theo cache thật: warm vi không ép request tải lại; biến thể delayed fallback kiểm riêng. Chưa approval, chưa triển khai, chưa DONE.
- Snapshot navigator r4 **trước approval**: `snapshots/2026-10-17-ngx-translate-plan-r4`, COMPLETE1064file/29testfile; manifest `68F89B3D265FE9D448856FB6F63DFDEEE77A25443EC3676099C50ACAB6C4BC7A`; plan SHA `D07DE2B7B19F8188D3F96EA89ECFE7D6399114336D6BEFCB653A855113E0EE57`. Navigator ghi cổng review sau snapshot.
- Người dùng duyệt: **“Duyệt” — 2026-10-17**, trong phiên Navigator, sau kết luận review r4 đủ điều kiện trình duyệt và phạm vi package/migration đã nêu. Đây là approval triển khai, không phải nghiệm thu DONE.
- Phạm vi quyết định được duyệt: gỡ `@jsverse/transloco@8.4.0`; cài **local dependencies exact** `@ngx-translate/core@18.0.0` và `@ngx-translate/http-loader@18.0.0`; migrate provider/loader, LanguageService, UI/title/error/validation và tests theo plan r4 + ghi chú cache thật trong review r4. Không đổi thuật toán auth/token/lock/epoch, backend, generated API hoặc governance; không thêm Zone.js, không miễn DoD auth429/Retry-After0. Agent tiếp tục bằng resume-task, chuyển IN PROGRESS theo command, kiểm cuối check-constraints và bàn giao REVIEW; chỉ Navigator tick DoD/AC/DONE sau kiểm chứng.

## Tiến độ

- [x] Bước 1 — Khảo sát chi tiết package, API, peer dependencies, license và rà soát inventory
- [x] Bước 2 — Cập nhật `package.json`, gỡ Transloco và cài `@ngx-translate/core@18.0.0`, `@ngx-translate/http-loader@18.0.0`
- [x] Bước 3 — Xoá file loader cũ `transloco-http.loader.ts` và spec
- [x] Bước 4 — Cập nhật `LanguageService` sang `TranslateService` với Settlement State & Generation Guard
- [x] Bước 5 — Cập nhật `AppTitleStrategy` sang `TranslateService`
- [x] Bước 6 — Cập nhật `app.config.ts` cung cấp `provideTranslateService` & loader
- [x] Bước 7 — Cập nhật tiện ích lỗi HTTP `http-error.util.ts`
- [x] Bước 8 — Cập nhật `error.interceptor.ts` và `auth.service.ts` với Settlement Readiness & Epoch Protection
- [x] Bước 9 — Cập nhật Layout & Navigation: `AppLayout`
- [x] Bước 10 — Cập nhật Feature Demo
- [x] Bước 11 — Cập nhật các Feature công khai: Landing, NotFound, Forbidden
- [x] Bước 12 — Cập nhật các Feature Auth: Login, Register
- [x] Bước 13 — Cập nhật Unit Tests cho Core i18n
- [x] Bước 14 — Cập nhật Unit Tests cho HTTP & Error handling
- [x] Bước 15 — Cập nhật Unit Tests cho Layout, Routing và các Features
- [x] Bước 16 — Cập nhật Auth Regression Suite
- [x] Bước 17 — Thực hiện Test Mutation có mục tiêu (M1–M5)
- [x] Bước 18 — Chạy toàn bộ 6 lệnh kiểm tra chất lượng qua wrapper
- [x] Bước 19 — Kiểm chứng ứng dụng trên trình duyệt thật
- [x] Bước 20 — Tổng kết báo cáo và bàn giao dừng ở REVIEW

## Issues Encountered

- Đã nhận review r2 từ Navigator (2026-10-17) về cơ chế readiness/settlement của coordinator, guard stale fallback, bảo toàn ngoại lệ logout error và giữ nguyên thông báo dự phòng đã duyệt. Đã xử lý toàn bộ các điểm trong bản plan r3.
- Đã nhận review r3 từ Navigator (2026-10-17) về boundary waitForSettlement phân biệt pending/settled theo generation hiện hành, xử lý khép kín timeout/null/error và hai ca test service/loader thật. Đã xử lý toàn bộ các điểm trong bản plan r4.
- Đã nhận review r2 kết quả từ Navigator (2026-10-18) với 5 điểm trả sửa R1–R5:
  + **R1**: Khắc phục toast phát muộn sau timeout/error/all-failed; kiểm tra epoch và session ownership ngay trước khi gọi `messageService.add(...)` trong `auth.service.ts` (bảo toàn ngoại lệ logout error và hết hạn phiên hợp lệ); bỏ hardcoded fallback `'Đăng ký thành công'` trong `register.ts`; không làm nghẽn register navigation, auth cleanup, hoặc HTTP error propagation.
  + **R2**: Gate các computed field server errors và form errorMessage bằng `isSettlementReady()` (ngăn render key thô khi pending hoặc all-failed); bổ sung lắng nghe `valueChanges` trên các form controls để invalidate server error descriptors khi người dùng thay đổi dữ liệu nhập, ngăn lỗi cũ hồi sinh khi đổi ngôn ngữ.
  + **R3**: Chuyển `AppTitleStrategy` sang stream phản ứng `switchMap` kết hợp `onLangChange` và `settlement$`, hủy luồng resolve tiêu đề của ngôn ngữ cũ khi người dùng đổi ngôn ngữ nhanh.
  + **R4**: Invalidate cache ngx-translate qua `resetLang(lang)` trong `LanguageService` khi nhận từ điển rỗng `{}` hoặc error, cho phép người dùng retry lựa chọn ngôn ngữ tường minh tiếp theo mà không tạo vòng lặp vô hạn.
  + **R5**: Bổ sung đầy đủ regression tests cho R1–R4 với HTTP loader và testing controller thật; test loader bypass khi authenticated; đối chiếu chính xác bảng bằng chứng và mutation testing M1–M5 theo đúng các file thực tế trong `.sdd/evidence/2026-10-17-refactor-i18n-ngx-translate/`.
- Đã nhận review r3 kết quả từ Navigator (2026-10-18): Phần sửa hành vi R1–R4 đã được nhận. Cần bổ sung regression test cho 3 mutant sống sót trong repo suite theo R5:
  + `title-cold-race`: `AppTitleStrategy` inner `switchMap` -> `mergeMap`. Đã bổ sung ca test cold race `keeps latest vi title when initial cold en completes late` trong `app-title-strategy.spec.ts`.
  + `auth-deadline`: `auth.service.ts` timeout deadline 3000ms -> 30000ms. Đã bổ sung ca test virtual time `real pending loader timeout terminates toast before late success` trong `auth-regression.spec.ts`.
  + `auth-callsite-epoch`: Bỏ `{ originEpoch: reqEpoch }` tại refresh error handler. Đã bổ sung ca test call-site epoch wiring `discards delayed E1 expired toast after E2 epoch is established during real handleRefreshError` trong `auth-regression.spec.ts`.
  + Consumer regression tests: Đã bổ sung suite `showToast settlement boundaries` trong `demo.spec.ts` và `Toast settlement readiness on submit` trong `register.spec.ts` cho các điều kiện pending, timeout, và all-failed, đảm bảo immediate navigation mà không làm lộ raw key hoặc nghẽn router.
  + Đã thực hiện mutation testing xác nhận RED cho cả 3 mutants, khôi phục đúng byte-for-byte SHA256 (`5B821231...` và `69183FAE...`), và đạt GREEN.
  + Đã chạy đủ 6/6 lệnh kiểm tra chất lượng qua wrapper `run-evidence.ps1` (01 đến 06 r3).

## Yêu cầu gửi backend (nếu có)

- Không có.

## Failed Attempts (không xoá — tránh thử lại cách đã hỏng)

- **Index signature `translateLoader['prefix']` trong `app.config.spec.ts`**: Bị trình biên dịch TypeScript báo lỗi TS7053 do interface `TranslateLoader` không chứa các property này. Đã khắc phục bằng cách inject `TRANSLATE_HTTP_LOADER_CONFIG` để assert `resources[0].prefix`, `resources[0].suffix`, và `failOnError`.
- **Ràng buộc `waitForSettlement` trong `AppTitleStrategy`**: Việc gọi `waitForSettlement` khi `LanguageService` chưa khởi chạy trong các unit test router biệt lập gây timeout hoặc rỗng title. Đã khắc phục bằng cách lắng nghe trực tiếp `translateService.onLangChange` và cô lập lỗi inner loader bằng `catchError(() => of('HQSCare Web'))` bên trong `switchMap`, đảm bảo pipeline tiêu đề không bao giờ bị đứt gãy.
- **Dùng static `translate.instant()` trong `catch` block của Login & Register**: Khiến thông báo lỗi server hoặc validation bị đóng băng ở `errors.unknown` nếu dictionary đang pending hoặc chưa settle. Đã khắc phục toàn diện bằng reactive error descriptors kết hợp `computed()` và dynamic `setErrors()` trên form controls.

## Rollback Point

- Baseline bất biến: `snapshots/2026-10-17-ngx-translate-decision` (manifest `A1323BC6892D152BFBE3D32194CF9C051B30396A0A0981F186347B3D6129493A`).
- Danh sách file tạo/sửa/xoá dự kiến đã được liệt kê chi tiết trong Execution Plan.
- **Phạm vi hoàn tác**: Khi cần hoàn tác, chỉ khôi phục các file do chính task này tạo/sửa/xoá từ baseline snapshot của Navigator. Giữ nguyên file plan và các log evidence thất bại trong `.sdd/evidence/`, tuyệt đối không ghi đè toàn bộ repo hay các thay đổi bên ngoài phạm vi task.

## Kết quả cuối

- **Đã thay đổi**:
  + `package.json`: Gỡ `@jsverse/transloco`, thêm `@ngx-translate/core: 18.0.0` và `@ngx-translate/http-loader: 18.0.0`.
  + `src/app/app.config.ts`: Cung cấp `provideTranslateService` với HTTP loader và `fallbackLang: 'vi'`.
  + `src/app/core/i18n/language.service.ts`: Chuyển sang `TranslateService`, điều phối settlement state (`target-success`, `fallback-success`, `all-failed`), generation guard (`activeRequestId`), dynamic generation follow, loại bỏ hardcoded unapproved strings, kiểm tra dictionary không rỗng `isNonEmptyDictionary`, và đồng bộ `primelocale`.
  + `src/app/core/i18n/app-title-strategy.ts`: Chuyển sang `TranslateService` với `switchMap` và `catchError` cô lập inner loader errors.
  + `src/app/core/http/http-error.util.ts`: Cập nhật `resolveErrorMessage` và `translateValidationErrorMessage` sử dụng `TranslateService`.
  + `src/app/core/http/error.interceptor.ts`: Quản lý readiness boundary qua `LanguageService.waitForSettlement()` với thời gian hữu hạn (bounded completion), rethrow HTTP error ngay lập tức, kiểm tra session epoch discard và bảo toàn ngoại lệ logout error.
  + `src/app/layout/app-layout.ts` & `src/app/layout/app-layout.html`: Dùng `TranslatePipe` và `toSignal(translate.stream('nav'))`.
  + `src/app/features/demo/demo.ts` & `src/app/features/demo/demo.html`: Dùng `TranslatePipe` và `toSignal(translate.stream('demo.cities'))`.
  + `src/app/features/auth/login/login.ts` & `register.ts`: Chuyển sang reactive error descriptors, dynamic form validation retranslation, và computed `errorMessage`.
  + Các templates và components: `landing.html`, `not-found.html`, `forbidden.html`, `login.html`, `register.html`.
  + Các test specs: `language.service.spec.ts`, `app-title-strategy.spec.ts`, `app.config.spec.ts`, `http-error.util.spec.ts`, `error.interceptor.spec.ts`, `app-layout.spec.ts`, `auth-regression.spec.ts`, `demo.spec.ts`, `landing.spec.ts`, `not-found.spec.ts`, `forbidden.spec.ts`, `login.spec.ts`, `register.spec.ts`.
  + Xoá: `transloco-http.loader.ts` và `transloco-http.loader.spec.ts`.
- **Lệnh kiểm chứng đã thực sự chạy (qua wrapper run-evidence.ps1 - r3 update)**:
  1. Build: `01-build-r3.txt` (EXIT_CODE=0, Initial total: 793.29 kB <= budget 900 kB).
  2. Lint: `02-lint-r3-pass.txt` (EXIT_CODE=0, All files pass linting; có `02-lint-r3.txt` ghi nhận lỗi ban đầu đã sửa).
  3. Format: `03-format-r3.txt` (EXIT_CODE=0, All matched files use Prettier code style).
  4. Test: `04-test-r3.txt` (EXIT_CODE=0, 28 passed files, 461 passed tests).
  5. Api check: `05-api-check-r3.txt` (EXIT_CODE=0, MATCH 51616F57AAA2425C301199B7C0939F53378A23F44C173E05A5A02427932DF24A, 0 DRIFT).
  6. Licenses: `06-licenses-r3.txt` (EXIT_CODE=0, PASS: Zero baseline violations across 723 packages).
- **Mutation testing bổ sung R5 theo review r3 (RED -> Restore -> GREEN)**:
  + Mutant 1 (`title-cold-race`): `m-title-cold-race-red.txt` (EXIT_CODE=1, `AssertionError: expected 'Home - HQSCare Web' to be 'Trang chủ - HQSCare Web'`) -> Khôi phục SHA256 `5B8212310DB86E0D83C336CFF460DF35AF45289BFBD714BFD1FD3CCEE3082D21` -> `m-title-cold-race-green.txt` (EXIT_CODE=0, 7 passed tests).
  + Mutant 2 (`auth-deadline`): `m-auth-deadline-red.txt` (EXIT_CODE=1, `AssertionError: expected "vi.fn()" to not be called at all, but actually been called 1 times`) -> Khôi phục SHA256 `69183FAE35A3B0A641D5BB7EC0483A5A12D537A930737674B12447BB8911C2EE` -> `m-auth-deadline-green.txt` (EXIT_CODE=0, 149 passed tests).
  + Mutant 3 (`auth-callsite-epoch`): `m-auth-callsite-epoch-red.txt` (EXIT_CODE=1, `AssertionError: expected "vi.fn()" to not be called at all, but actually been called 1 times`) -> Khôi phục SHA256 `69183FAE35A3B0A641D5BB7EC0483A5A12D537A930737674B12447BB8911C2EE` -> `m-auth-callsite-epoch-green.txt` (EXIT_CODE=0, 149 passed tests).
- **Mutation testing M1–M5 ban đầu (được Navigator r3 kế thừa)**:
  + M1 (Loader prefix URL assertion): `m1-red.txt` (RED, URL assertion fail) -> `m1-green.txt` (GREEN, exit 0).
  + M2 (Stale fallback guard): `m2-red-2.txt` (RED, stale target error fallback assertion fail, có `m2-red.txt` thử nghiệm trước) -> `m2-green.txt` (GREEN, exit 0).
  + M3 (Readiness boundary / delayed fallback resolution): `m3-red-2.txt` (RED, instant resolution fail, có `m3-red.txt` thử nghiệm trước) -> `m3-green.txt` (GREEN, exit 0).
  + M4 (Title Strategy route race cancellation): `m4-red.txt` (RED, title race overwrite assertion fail) -> `m4-green.txt` (GREEN, exit 0).
  + M5 (Missing key detection): `m5-red.txt` (RED, raw key leak assertion fail) -> `m5-green.txt` (GREEN, exit 0).
- **Kiểm chứng Browser thật (Chrome DevTools MCP / port 4200 - được Navigator r3 kế thừa)**:
  + Ảnh chụp: `07-browser-demo-vi.png`, `08-browser-demo-en.png`.
  + Trang chủ `http://localhost:4200/`: Title tiếng Việt "Trang chủ - HQSCare Web", menu tiếng Việt, nội dung tiếng Việt. Chuyển sang tiếng Anh: Title "Home - HQSCare Web", menu và nội dung tiếng Anh cập nhật reactive, không reload trang.
  + Theme switch: Chuyển đổi Light/Dark mode hoạt động mượt mà, class `.app-dark` gán chính xác trên `<html>`.
  + Trang `/demo` `http://localhost:4200/demo`: Dropdown PrimeNG Select hiển thị danh sách các thành phố (`["Hà Nội", "Hồ Chí Minh", "Đà Nẵng"]` khi chọn tiếng Việt, đổi sang `["Hanoi", "Ho Chi Minh City", "Da Nang"]` khi chọn tiếng Anh).
  + Form validation `/login` và `/register`: Các lỗi validation hiển thị và tự động chuyển ngữ động khi đổi ngôn ngữ (vd. `Vui lòng nhập email` <-> `Please enter your email`), không có hiện tượng giật/nháy key thô.
  + Console logs: 0 error, 0 warning.
- **Chưa kiểm chứng được**: Chưa kiểm chứng được live auth foundation 429/Retry-After0 (thuộc blocker môi trường backend task auth riêng, không thử ép 429 lên backend đang dùng). Mọi tiêu chí thuộc phạm vi task i18n migration đã được kiểm chứng hoàn tất. Bàn giao ở trạng thái REVIEW chờ Navigator nghiệm thu.

## Đề xuất trạng thái ADR (agent ghi, người duyệt quyết)

| ADR | Trạng thái hiện tại | Đề xuất | Bằng chứng (tên test / lệnh) |
| --- | --- | --- | --- |
| ADR-FE-007 | APPROVED (lựa chọn thư viện) | Giữ APPROVED, cập nhật trạng thái kiểm chứng sau khi hoàn tất migration | Chờ thực thi |
| ADR-FE-003 | Thay thế bởi ADR-FE-007 | SUPERSEDED (về phần runtime library) | Chờ thực thi |

## Duyệt (chỉ người duyệt ghi)

- Navigator review kết quả r1 — 2026-10-18: **TRẢ SỬA, giữ REVIEW; chưa tick DoD/AC/DONE.** Độc lập chạy 6/6 kiểm tra exit0, 28 files/432 tests; nhận package/provider migration và mutation generation RED → restore đúng byte → GREEN. Đã tái hiện lỗi cold login giữ raw key sau khi dictionary về, title subscription chết sau target loader error dù fallback vi thành công, và dictionary `{}` bị coi là ready-success. Còn consumer readiness/validation/toast, test boundary service/loader thật, browser/evidence theo review tổng hợp; không đổi phạm vi đã duyệt.
- Review/prompt: `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-18-ngx-translate-result-r1\review.md` và `agent-prompt.md`. Bàn giao bất biến `snapshots/2026-10-18-ngx-translate-result-r1`, manifest `EAFE0B08B05371264167801F7362C42C7F02ED604EC7D2A4A5C67D09FB5DBE96`; Navigator ghi mục này sau snapshot. Hash bàn giao đã kiểm lại sau probe (`nav-15` exit0), không để lại fixture/mutation. Browser độc lập Navigator UNVERIFIED do shared Chrome profile đang dùng; không lách profile. Auth429/Retry-After0 vẫn là blocker task auth riêng, không giao agent ép429.
- Bước tiếp: resume task này → sửa gộp theo review → check-constraints → bàn giao REVIEW; không lập plan mới.

- Navigator review kết quả r2 — 2026-10-18: **TRẢ SỬA, giữ REVIEW; chưa tick DoD/AC/DONE.** Độc lập chạy 6/6 kiểm tra exit0, 28 files/441 tests; nhận integration loader thật, title recovery sau error và reactive retranslation. Mutation readiness hợp lệ có 7 assertion fail → restore đúng byte → 21/21 GREEN; lượt TS2367 không tính RED. Năm observation probe xác nhận còn lỗi terminal readiness/auth toast E1 sang E2, title locale cũ ghi đè, cache dictionary rỗng không retry và descriptor field cũ hồi sinh sau sửa input/đổi locale. Pending/all-failed vẫn có thể lộ key; register success thêm hardcode chưa duyệt. Sửa gộp R1–R5 và regression/evidence theo review, không đổi phạm vi.
- Review/prompt r2: `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-18-ngx-translate-result-r2\review.md` và `agent-prompt.md`. Bàn giao bất biến `snapshots/2026-10-18-ngx-translate-result-r2`, manifest `B437B003DC528E6E6F662015918BC28FF034EF168961086409D0794E18E7DC04`; hash live khớp sau probe/mutation/browser (`nav-20` exit0), fixture đã dọn. Browser Navigator hiện chạy được: nhận toast Việt/Anh, title/number không reload và client validation; không dùng warm-cache Slow3G làm bằng chứng cold server-error. Auth429/Retry-After0 vẫn blocker task auth riêng.
- Baseline trả sửa r2: `snapshots/2026-10-18-ngx-translate-result-r2-nav` (chỉ nối review vào mục Duyệt; hash tại metadata và tools/README.md). Resume task hiện tại → sửa một đợt theo review r2 → check-constraints → bàn giao REVIEW; không plan mới.

- Navigator review kết quả r3 — 2026-10-18: **ĐẠT phần sửa hành vi R1–R4; chưa DONE, giữ REVIEW do regression R5 còn thiếu.** Tự chạy 6/6 kiểm tra exit0, 28 files/449 tests; probe độc lập 9/9 GREEN xác nhận cold title, terminal readiness, E1→E2/current-epoch/logout, empty-cache retry và input descriptor. Bốn mutation trên probe bị giết bằng assertion rồi restore đúng byte/GREEN. Tuy nhiên ba mutation trên suite lưu trong repo đều sống sót: title inner switchMap→mergeMap (6/6), deadline auth 3000→30000 và bỏ originEpoch tại refresh call site (144/144 mỗi lượt). Không kết luận production hiện tại hỏng vì mutant; chỉ yêu cầu thêm regression/evidence tích hợp theo R5, không viết lại code không cần thiết.
- Review/prompt r3: `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-18-ngx-translate-result-r3\review.md` và `agent-prompt.md`. Bàn giao `snapshots/2026-10-18-ngx-translate-result-r3` manifest `5F091913170B792DC57F49317628EB9DC569EE0FCD1BB278FC9AD6A75528EEAC`; hash nguồn khớp sau mutation (`nav-15`), fixture đã dọn. Nhận lại browser r2 và M1–M5 cũ còn hợp lệ, không coi là lượt chạy mới; auth429 vẫn blocker riêng.
- Baseline trả sửa r3: `snapshots/2026-10-18-ngx-translate-result-r3-nav` (chỉ nối mục Duyệt). Resume → bổ sung gộp regression/evidence R5 → check-constraints → REVIEW; không plan mới, không tự tick DoD/AC/DONE.

- Navigator review kết quả r4 — 2026-10-18: **ĐẠT, đã nghiệm thu DONE và tick toàn bộ DoD migration.** Đóng R5: production không đổi so với r3; thêm regression trên loader thật, virtual time, cold title race và refresh-error call site, có đối chứng current-epoch/logout và navigation tức thời. Tự chạy 6/6 kiểm tra exit0, 28 files/461 tests; build 793.29 kB không warning, API hash giữ nguyên. Năm mutation độc lập trên suite trong repo (cold title, auth deadline, auth call-site epoch, demo deadline, register deadline) đều RED đúng assertion → khôi phục byte/hash → GREEN. Hash toàn bộ nguồn khớp bàn giao sau mutation (`nav-11`), không còn probe.
- Review r4: `C:\Users\hhhtt\Downloads\hqscare-fe-navigator\validation\2026-10-18-ngx-translate-result-r4\review.md`. Bàn giao bất biến `snapshots/2026-10-18-ngx-translate-result-r4`, manifest `832ADE64FFB707FBC3AF5DC60613993C85F969649EE35B3742E03B883DA069C1`; transcript đối chiếu ở `nav-10`. Kế thừa browser r2 và bằng chứng hành vi/M1–M5 đã nhận ở r3, không ghi là lượt chạy mới. Mốc sau nghiệm thu: `snapshots/2026-10-18-ngx-translate-done` (hash trong metadata và tools/README.md); chỉ đổi status/checklist và nối Duyệt so với bàn giao.
- **Task auth foundation không được nghiệm thu cùng migration:** vẫn REVIEW, giữ nguyên DoD môi trường thật 429/Retry-After0/CORS; không ép 429 vào backend đang dùng. Không còn việc trả agent trong task migration này.
