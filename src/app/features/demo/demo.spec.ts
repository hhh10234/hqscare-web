import { DATE_PIPE_DEFAULT_OPTIONS, registerLocaleData } from '@angular/common';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import localeVi from '@angular/common/locales/vi';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { AppMissingTranslationHandler } from '@core/i18n/app-missing-translation.handler';
import { LanguageService } from '@core/i18n/language.service';
import { MissingTranslationHandler, provideTranslateService } from '@ngx-translate/core';
import { provideTranslateHttpLoader } from '@ngx-translate/http-loader';
import { AppPaginationComponent } from '@shared/components/app-pagination/app-pagination';
import { MessageService } from 'primeng/api';
import { providePrimeNG } from 'primeng/config';

import { Demo } from './demo';

registerLocaleData(localeVi, 'vi');

describe('Demo', () => {
  let httpTesting: HttpTestingController;

  const mockTranslations: Record<string, string> = {
    HQSCare: 'HQSCare',
    '{{page}} - {{brand}}': '{{page}} - {{brand}}',
    Theme: 'Giao diện',
    Light: 'Sáng',
    Dark: 'Tối',
    System: 'Hệ thống',
    Language: 'Ngôn ngữ',
    Vietnamese: 'Tiếng Việt',
    English: 'English',
    VI: 'VI',
    EN: 'EN',
    Close: 'Đóng',
    'PrimeNG Component Showcase': 'Trình diễn Component PrimeNG',
    'Zoneless, Theme, and i18n Verification': 'Kiểm chứng Zoneless, Theme và i18n',
    'Select a city': 'Chọn thành phố',
    'Enable feature': 'Kích hoạt tính năng',
    'Show Notification': 'Hiển thị thông báo',
    Success: 'Thành công',
    'System operates normally': 'Hệ thống hoạt động bình thường',
    'Select city': 'Chọn thành phố',
    'Toggle feature on or off': 'Bật hoặc tắt tính năng',
    Hanoi: 'Hà Nội',
    'Ho Chi Minh City': 'Hồ Chí Minh',
    'Da Nang': 'Đà Nẵng',
    'Layer Test': 'Kiểm thử Layer',
    'Layer Control': 'Đối chứng Layer',
    'Today is: {{date}}': 'Hôm nay là: {{date}}',
    'Number format: {{val}}': 'Định dạng số: {{val}}',
    'Click count: {{count}}': 'Số lần bấm: {{count}}',
    Increment: 'Tăng',
    'Brand Identity & Component Showcase': 'Hệ thống Nhận diện & Component Showcase',
    'HQSCare Design Foundation (Design Tokens, WCAG AA, Density & State)':
      'Trình diễn nền tảng thiết kế HQSCare (Design Tokens, WCAG AA, Density & State)',
    'Mock UI Data': 'Dữ liệu minh họa giao diện',
    '1. Typography & Scale': '1. Kiểu chữ & Thang tỷ lệ',
    '2. Palette & Semantic Tokens': '2. Bảng màu & Token ngữ nghĩa',
    '3. Controls & Interactive Elements': '3. Nút bấm & Phần tử tương tác',
    '4. Forms & Validation': '4. Biểu mẫu & Kiểm tra hợp lệ',
    '5. Data Table & Tabular Numbers': '5. Bảng dữ liệu & Số liệu Tabular',
    '6. Dialog & Destructive Confirmation': '6. Hộp thoại & Xác nhận hủy bỏ',
    '7. Feedback & 7 UI States': '7. Phản hồi & 7 Trạng thái giao diện',
    '8. Layout & Density Demonstration': '8. Bố cục & Mật độ hiển thị',
    '9. Shared Filter (app-filter)': '9. Bộ lọc dùng chung (app-filter)',
    '10. Shared Table (app-table)': '10. Bảng Dữ liệu Dùng chung (app-table)',
    '11. Shared Pagination (app-pagination)':
      '11. Thành phần phân trang dùng chung (app-pagination)',
    'Page Title (24-28px / 600):': 'Tiêu đề trang (24-28px / 600):',
    'Page Title (24-28px / 600)': 'Tiêu đề trang (24-28px / 600)',
    'Section Title (18-20px / 600):': 'Tiêu đề mục (18-20px / 600):',
    'Section Title (18-20px / 600)': 'Tiêu đề mục (18-20px / 600)',
    'Body Text / Forms / Buttons (16px / line-height 1.5):':
      'Nội dung / Biểu mẫu / Nút bấm (16px / line-height 1.5):',
    'Standard body text, forms, and buttons (16px / line-height 1.5). Meets minimum 4.5:1 contrast on standard surface.':
      'Văn bản nội dung, biểu mẫu và nút bấm tiêu chuẩn (16px / line-height 1.5). Đạt độ tương phản tối thiểu 4.5:1 trên nền chuẩn.',
    'Caption / Metadata (12-14px):': 'Siêu dữ liệu / Chú thích (12-14px):',
    'Notes, captions, and metadata (12-14px).': 'Ghi chú, chú thích và siêu dữ liệu (12-14px).',
    'Important Hint / Error (>= 14px):': 'Thông báo quan trọng / Gợi ý / Lỗi (≥ 14px):',
    'Important notice, hint, or warning (minimum 14px).':
      'Thông báo quan trọng, gợi ý hoặc cảnh báo (tối thiểu 14px).',
    'Agricultural Tabular Metrics (>= 14px):': 'Số liệu đo đạc nông nghiệp (≥ 14px):',
    'Agricultural tabular measurement: {{val}} kg (right aligned, font-variant-numeric: tabular-nums).':
      'Số liệu đo đạc nông nghiệp: {{val}} kg (căn lề phải, font-variant-numeric: tabular-nums).',
    Primary: 'Primary',
    'Primary Hover': 'Primary Hover',
    'Primary Contrast': 'Primary Contrast',
    Surface: 'Surface',
    'Surface Raised': 'Surface Raised',
    'Text Color': 'Text Color',
    'Text Muted': 'Text Muted',
    Divider: 'Divider',
    'Control Border': 'Control Border',
    'Status Badges:': 'Huy hiệu trạng thái:',
    Warning: 'Warning',
    Danger: 'Danger',
    Info: 'Info',
    'Primary Button': 'Nút chính (Primary)',
    'Secondary Button': 'Nút phụ (Secondary)',
    'Outlined Button': 'Nút viền (Outlined)',
    'Text Button': 'Nút chữ (Text)',
    'Delete Data (Danger)': 'Xóa dữ liệu (Danger)',
    'Disabled Button': 'Vô hiệu hóa (Disabled)',
    'Loading...': 'Đang xử lý...',
    'Settings action': 'Hành động cài đặt',
    'Crop Name': 'Tên loại cây trồng',
    'Enter crop variety name...': 'Nhập tên giống cây...',
    'Common name used for plot classification.': 'Tên phổ thông dùng để phân loại vùng trồng.',
    'Crop name is required and must be at least 3 characters.':
      'Tên loại cây trồng là bắt buộc và tối thiểu 3 ký tự.',
    'Planting Density': 'Mật độ canh tác',
    'Select planting density...': 'Chọn mật độ canh tác...',
    'Sparse (2.5m x 2.5m)': 'Thưa (2.5m x 2.5m)',
    'Standard (2.0m x 2.0m)': 'Tiêu chuẩn (2.0m x 2.0m)',
    'Dense (1.5m x 1.5m)': 'Dày (1.5m x 1.5m)',
    'Auto-enable humidity sensors': 'Tự động kích hoạt cảm biến độ ẩm',
    'Plot Identifier (Read-only)': 'Mã định danh lô đất (Chỉ đọc)',
    'LO-DAT-2026-X99': 'LO-DAT-2026-X99',
    'Harvest yield list by sample planting area':
      'Danh mục sản lượng thu hoạch theo vùng trồng mẫu',
    'Plot Code': 'Mã lô',
    'Plot Name': 'Tên vườn trồng',
    'Yield (kg)': 'Sản lượng (kg)',
    Revenue: 'Doanh thu',
    Status: 'Trạng thái',
    Action: 'Thao tác',
    Harvesting: 'Đang thu hoạch',
    Verified: 'Đã kiểm định',
    Pending: 'Chờ nghiệm thu',
    Canceled: 'Đã hủy',
    'View Details': 'Chi tiết',
    'Cat Chu Mango - East Garden': 'Xoài Cát Chu - Vườn Đông',
    'Red Dragon Fruit - West Garden': 'Thanh long ruột đỏ - Vườn Tây',
    'Da Xanh Pomelo - Block B1': 'Bưởi da xanh - Khu B1',
    'Ri6 Durian - South Garden': 'Sầu riêng Ri6 - Vườn Nam',
    'Organic King Orange - Block C': 'Cam sành hữu cơ - Lô C',
    'Open Cancel Confirmation Dialog': 'Mở hộp thoại xác nhận hủy bỏ',
    'Confirm Plan Cancellation': 'Xác nhận hủy kế hoạch thu hoạch',
    'Are you sure you want to cancel harvest plan for Plot LO-DAT-2026-X99? This action cannot be undone.':
      'Bạn có chắc chắn muốn hủy kế hoạch thu hoạch của Lô đất LO-DAT-2026-X99? Hành động này không thể hoàn tác.',
    'Keep Plan': 'Giữ lại kế hoạch',
    'Cancel Plan': 'Hủy kế hoạch',
    'Loading Skeleton State': 'Trạng thái tải (Loading Skeleton)',
    'Empty State': 'Trạng thái rỗng (Empty State)',
    'No farming logs recorded for this cultivation cycle.':
      'Chưa có nhật ký canh tác nào được ghi nhận cho chu kỳ này.',
    'Create New Log': 'Tạo nhật ký mới',
    'Error & Retry Flow State': 'Trạng thái lỗi / Thử lại (Error & Retry Flow)',
    'Lost connection to monitoring station telemetry server.':
      'Mất kết nối tới máy chủ thu thập số liệu trạm quan trắc.',
    'Retry Connection': 'Thử lại kết nối',
    'Reconnecting...': 'Đang kết nối lại...',
    'Connection restored successfully!': 'Đã khôi phục kết nối thành công!',
    'Read-Only State': 'Trạng thái chỉ đọc (Read-only State)',
    'Audit figures have been locked and cannot be edited.':
      'Số liệu đã chốt sổ kiểm toán, không thể chỉnh sửa.',
    'Certificate Code:': 'Mã chứng thư:',
    'Disabled State': 'Trạng thái vô hiệu hóa (Disabled State)',
    'Feature temporarily locked according to maintenance schedule.':
      'Tính năng tạm khóa theo lịch bảo trì hệ thống.',
    'Permission Denied State (403)': 'Trạng thái từ chối quyền (403 Permission Denied)',
    'Your account does not have permission to approve inspection reports.':
      'Tài khoản của bạn không có quyền phê duyệt biên bản nghiệm thu.',
    'Destructive Confirmation State': 'Trạng thái xác nhận hủy (Destructive Confirmation)',
    'Operations with permanent impact require modal dialog confirmation.':
      'Thao tác ảnh hưởng vĩnh viễn tới dữ liệu yêu cầu xác thực qua hộp thoại phương thức (Modal Dialog).',
    'Management Shell Demonstration (44px min-height)':
      'Minh họa Bố cục Quản lý (Management Shell - 44px min-height)',
    'Optimized for desktop display, high interaction frequency, and dense data tables.':
      'Tối ưu cho màn hình máy tính để bàn, tần suất thao tác cao, hiển thị bảng biểu chi tiết.',
    'Search management records': 'Tìm kiếm bản ghi quản lý',
    'Management search input (min-height 44px)...':
      'Ô tìm kiếm quản lý (chiều cao tối thiểu 44px)...',
    'Worker Portal Mobile Card (48px min-height)':
      'Minh họa Thẻ Tác vụ Di động (Worker Portal - 48px min-height)',
    'Optimized for field mobile touch interactions (Touch target >= 44x44px).':
      'Tối ưu hóa thao tác chạm ngoài hiện trường (Touch target >= 44x44px).',
    'Harvest Cat Chu Mango - Plot A12': 'Thu hoạch xoài Cát Chu - Lô A12',
    'East Garden - Tan Thuan Agricultural Cooperative, Binh Hang Trung, Cao Lanh, Dong Thap':
      'Vườn Đông - HTX Nông nghiệp Tân Thuận, Xã Bình Hàng Trung, Huyện Cao Lãnh, Đồng Tháp',
    'Deadline: 16:30 today': 'Hạn chót: 16:30 hôm nay',
    Start: 'Bắt đầu',
    'Update Progress': 'Cập nhật tiến độ',
    'Report Completed': 'Báo hoàn thành',
    'Shared Filter Component Showcase (app-filter)': 'Minh họa Bộ lọc Dùng chung (app-filter)',
    'Demonstrates 7 data type configurations, form validation, WCAG AA accessibility, and event stream.':
      'Trình diễn cấu hình 7 kiểu dữ liệu, xác thực form, trợ năng WCAG AA và luồng sự kiện.',
    'Loading State': 'Trạng thái tải (Loading)',
    'Disabled State Toggle': 'Trạng thái vô hiệu hóa (Disabled)',
    'Plot Code Filter': 'Mã lô đất',
    'Enter plot code (e.g. LO-2026)...': 'Nhập mã lô (VD: LO-2026)...',
    'Minimum Yield (tons)': 'Sản lượng tối thiểu (tấn)',
    'Enter minimum yield...': 'Nhập số lượng tối thiểu...',
    'Plot Status': 'Trạng thái lô',
    'Select status...': 'Chọn trạng thái...',
    'Garden Regions': 'Khu vực vườn',
    'Select regions...': 'Chọn các khu vực...',
    'Inspection Date': 'Ngày kiểm định',
    'Harvest Date Range': 'Khoảng ngày thu hoạch',
    'Sensor Monitoring': 'Giám sát cảm biến',
    'North Garden': 'Vườn Bắc',
    'South Garden': 'Vườn Nam',
    'East Garden': 'Vườn Đông',
    'West Garden': 'Vườn Tây',
    'Draft Values (valuesChange):': 'Giá trị nháp (valuesChange):',
    'Applied Values (filterApply):': 'Giá trị đã áp dụng (filterApply):',
    'Reset Values (filterReset):': 'Giá trị đặt lại (filterReset):',
    Valid: 'Hợp lệ',
    Invalid: 'Không hợp lệ',
    Dirty: 'Đã chỉnh sửa',
    Pristine: 'Chưa chỉnh sửa',
    'Shared Data Table (app-table)': 'Bảng Dữ liệu Dùng chung (app-table)',
    'Demonstrates diverse column data types (text, number, date, boolean, custom template), WCAG AA accessibility, and identity preservation.':
      'Trình diễn cấu hình kiểu dữ liệu đa dạng (text, number, date, boolean, custom template), trợ năng WCAG AA và bảo toàn identity.',
    'Agricultural Produce Harvest Plot List': 'Danh sách lô thu hoạch nông sản',
    'Harvest plots data table': 'Bảng danh sách các lô thu hoạch',
    'Empty State Toggle': 'Trạng thái rỗng (Empty)',
    'Produce Name': 'Tên nông sản',
    'Yield (tons)': 'Sản lượng (tấn)',
    Monitoring: 'Giám sát',
    Active: 'Đang theo dõi',
    Inactive: 'Tạm dừng',
    'Harvest Date': 'Ngày thu hoạch',
    Actions: 'Thao tác',
    View: 'Xem chi tiết',
    'Last selected plot:': 'Lô được chọn gần nhất:',
    'No matching harvest plots found.': 'Không tìm thấy lô thu hoạch nào phù hợp.',
    'Shared Pagination Component (app-pagination)':
      'Thành phần phân trang dùng chung (app-pagination)',
    'Demonstrates controlled navigation, page size selection (12, 25, 50), responsive 375px layout, and zero-record auto-hide.':
      'Minh họa điều hướng kiểm soát, chọn kích thước trang (12, 25, 50), bố cục co giãn 375px và ẩn khi không có bản ghi.',
    products: 'sản phẩm',
    'Total Records': 'Tổng số bản ghi',
    'Page Size': 'Kích thước trang',
    '120 records': '120 bản ghi',
    '25 records': '25 bản ghi',
    '0 records (Hidden)': '0 bản ghi (Ẩn)',
    'Negative (-10)': 'Số âm (-10)',
    'Page 1 (Index 0)': 'Trang 1 (Chỉ số 0)',
    'Page 2 (Index 1)': 'Trang 2 (Chỉ số 1)',
    'Last Page': 'Trang cuối',
    'Page Navigation Event Monitor': 'Theo dõi sự kiện chuyển trang',
    'Total events received: {{count}}': 'Tổng số sự kiện đã nhận: {{count}}',
    'Latest event payload:': 'Payload sự kiện gần nhất:',
    'pageIndex: {{pageIndex}}': 'pageIndex: {{pageIndex}}',
    'pageSize: {{pageSize}}': 'pageSize: {{pageSize}}',
    'first (offset): {{first}}': 'first (offset): {{first}}',
    'No events emitted yet.': 'Chưa có sự kiện nào được phát.',
    'Showing from {{from}} to {{to}} of {{total}} {{listName}}':
      'Hiển thị từ {{from}} đến {{to}} trong số {{total}} {{listName}}',
    'Rows per page': 'Số hàng mỗi trang',
    Apply: 'Áp dụng',
    Reset: 'Đặt lại',
    'Filtering...': 'Đang lọc...',
    All: 'Tất cả',
    Yes: 'Có',
    No: 'Không',
    'dd/mm/yyyy': 'dd/mm/yyyy',
    'Start date - End date': 'Từ ngày - Đến ngày',
    Sort: 'Sắp xếp',
    'Sort Options': 'Tùy chọn sắp xếp',
    'Sort Field': 'Trường sắp xếp',
    'Select sort field': 'Chọn trường sắp xếp',
    'Sort Direction': 'Thứ tự sắp xếp',
    'Ascending (A-Z, Oldest)': 'Tăng dần (A-Z, Cũ nhất)',
    'Descending (Z-A, Newest)': 'Giảm dần (Z-A, Mới nhất)',
    'Clear sort': 'Bỏ sắp xếp',
    'This field is required.': 'Trường này là bắt buộc.',
    'Please enter at least {{min}} characters.': 'Vui lòng nhập tối thiểu {{min}} ký tự.',
    'Please enter at most {{max}} characters.': 'Vui lòng nhập tối đa {{max}} ký tự.',
    'Minimum value is {{min}}.': 'Giá trị tối thiểu là {{min}}.',
    'Maximum value is {{max}}.': 'Giá trị tối đa là {{max}}.',
    'Value must be an integer.': 'Giá trị phải là số nguyên.',
    'Invalid date.': 'Ngày không hợp lệ.',
    'Date must be on or after {{min}}.': 'Ngày phải từ {{min}} trở đi.',
    'Date must be on or before {{max}}.': 'Ngày phải trước hoặc đúng {{max}}.',
    'Please select both start date and end date.':
      'Vui lòng chọn đầy đủ cả ngày bắt đầu và ngày kết thúc.',
    'End date must be on or after start date.':
      'Ngày kết thúc phải sau hoặc cùng ngày với ngày bắt đầu.',
  };

  const mockTranslationsEn: Record<string, string> = {};

  beforeEach(async () => {
    localStorage.clear();
    document.documentElement.lang = 'vi';

    await TestBed.configureTestingModule({
      imports: [Demo],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        providePrimeNG(),
        MessageService,
        LanguageService,
        provideTranslateService({
          missingTranslationHandler: {
            provide: MissingTranslationHandler,
            useClass: AppMissingTranslationHandler,
          },
          loader: provideTranslateHttpLoader({
            prefix: '/i18n/',
            suffix: '.json',
            failOnError: true,
          }),
        }),
        {
          provide: DATE_PIPE_DEFAULT_OPTIONS,
          useValue: { timezone: '+0700', dateFormat: 'dd/MM/yyyy HH:mm' },
        },
      ],
    }).compileComponents();

    httpTesting = TestBed.inject(HttpTestingController);
    TestBed.inject(LanguageService).init();

    const reqs = httpTesting.match('/i18n/vi.json');
    for (const r of reqs) {
      r.flush(mockTranslations);
    }
  });

  afterEach(() => {
    try {
      const reqs = httpTesting.match('/i18n/vi.json');
      for (const r of reqs) {
        r.flush(mockTranslations);
      }
      httpTesting.verify();
    } finally {
      TestBed.resetTestingModule();
      vi.unstubAllGlobals();
    }
  });

  it('should create the demo component', () => {
    const fixture = TestBed.createComponent(Demo);
    const demo = fixture.componentInstance;
    expect(demo).toBeTruthy();
    fixture.destroy();
  });

  it('should render initial count as 0 zoneless', async () => {
    const fixture = TestBed.createComponent(Demo);
    fixture.detectChanges();
    await fixture.whenStable();
    const compiled: HTMLElement = fixture.nativeElement;
    const countDisplay = compiled.querySelector('.count-display');
    expect(countDisplay?.textContent).toContain('Số lần bấm: 0');
  });

  it('should increment count on button click zoneless', async () => {
    const fixture = TestBed.createComponent(Demo);
    await fixture.whenStable();
    const compiled: HTMLElement = fixture.nativeElement;

    const incrementBtn = compiled.querySelector<HTMLButtonElement>('#increment-button button');
    expect(incrementBtn).toBeTruthy();

    incrementBtn?.click();
    await fixture.whenStable();

    const countDisplay = compiled.querySelector('.count-display');
    expect(countDisplay?.textContent).toContain('Số lần bấm: 1');
  });

  it('should format date and number correctly', async () => {
    const fixture = TestBed.createComponent(Demo);
    await fixture.whenStable();
    const compiled: HTMLElement = fixture.nativeElement;

    const dateDisplay = compiled.querySelector('.date-sample');
    expect(dateDisplay?.textContent).toContain('02/10/2026 14:30');

    const numberDisplay = compiled.querySelector('.number-sample');
    expect(numberDisplay?.textContent).toContain('1.234.567,89');
  });

  it('should forward styleClass "rounded-none border-dashed" to internal .p-button on layer test button', async () => {
    const fixture = TestBed.createComponent(Demo);
    await fixture.whenStable();
    const compiled: HTMLElement = fixture.nativeElement;

    const testButton = compiled.querySelector('#layer-test-button button.p-button');
    expect(testButton).toBeTruthy();
    expect(testButton?.classList.contains('rounded-none')).toBe(true);
    expect(testButton?.classList.contains('border-dashed')).toBe(true);

    const controlButton = compiled.querySelector('#layer-control-button button.p-button');
    expect(controlButton).toBeTruthy();
    expect(controlButton?.classList.contains('rounded-none')).toBe(false);
    expect(controlButton?.classList.contains('border-dashed')).toBe(false);
  });

  it('should call MessageService.add on toast button click', async () => {
    const fixture = TestBed.createComponent(Demo);
    await fixture.whenStable();
    const messageService = TestBed.inject(MessageService);
    let toastAdded = false;

    messageService.messageObserver.subscribe((msg) => {
      if (msg) {
        toastAdded = true;
      }
    });

    const compiled: HTMLElement = fixture.nativeElement;
    const toastBtn = compiled.querySelector<HTMLButtonElement>('#show-toast-button button');
    expect(toastBtn).toBeTruthy();
    toastBtn?.click();
    await fixture.whenStable();

    expect(toastAdded).toBe(true);
  });

  it('should re-render demo DOM texts when language changes without recreating component', async () => {
    const fixture = TestBed.createComponent(Demo);
    await fixture.whenStable();
    const compiled: HTMLElement = fixture.nativeElement;
    const languageService = TestBed.inject(LanguageService);

    // Initial language is 'vi'
    expect(compiled.querySelector('.p-card-title')?.textContent?.trim()).toBe(
      'Trình diễn Component PrimeNG',
    );
    expect(compiled.querySelector('.count-display')?.textContent?.trim()).toBe('Số lần bấm: 0');
    expect(compiled.querySelector('#layer-test-button button')?.textContent?.trim()).toBe(
      'Kiểm thử Layer',
    );
    expect(compiled.querySelector('#layer-control-button button')?.textContent?.trim()).toBe(
      'Đối chứng Layer',
    );
    expect(fixture.componentInstance['cities']()[0].name).toBe('Hà Nội');

    // Switch to 'en'
    languageService.setLanguage('en');
    const reqEn = httpTesting.expectOne('/i18n/en.json');
    reqEn.flush(mockTranslationsEn);
    await fixture.whenStable();

    // Assert DOM updated to English
    expect(compiled.querySelector('.p-card-title')?.textContent?.trim()).toBe(
      'PrimeNG Component Showcase',
    );
    expect(compiled.querySelector('.count-display')?.textContent?.trim()).toBe('Click count: 0');
    expect(compiled.querySelector('#layer-test-button button')?.textContent?.trim()).toBe(
      'Layer Test',
    );
    expect(compiled.querySelector('#layer-control-button button')?.textContent?.trim()).toBe(
      'Layer Control',
    );
    expect(fixture.componentInstance['cities']()[0].name).toBe('Hanoi');

    // Switch back to 'vi'
    languageService.setLanguage('vi');
    await fixture.whenStable();

    // Assert DOM updated back to Vietnamese
    expect(compiled.querySelector('.p-card-title')?.textContent?.trim()).toBe(
      'Trình diễn Component PrimeNG',
    );
    expect(compiled.querySelector('.count-display')?.textContent?.trim()).toBe('Số lần bấm: 0');
    expect(compiled.querySelector('#layer-test-button button')?.textContent?.trim()).toBe(
      'Kiểm thử Layer',
    );
    expect(compiled.querySelector('#layer-control-button button')?.textContent?.trim()).toBe(
      'Đối chứng Layer',
    );
    expect(fixture.componentInstance['cities']()[0].name).toBe('Hà Nội');
  });

  it('should display translated city options on initial load without missing translation warnings', async () => {
    TestBed.resetTestingModule();
    localStorage.clear();
    const warnSpy = vi.spyOn(console, 'warn');

    await TestBed.configureTestingModule({
      imports: [Demo],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        providePrimeNG(),
        MessageService,
        LanguageService,
        provideTranslateService({
          missingTranslationHandler: {
            provide: MissingTranslationHandler,
            useClass: AppMissingTranslationHandler,
          },
          loader: provideTranslateHttpLoader({
            prefix: '/i18n/',
            suffix: '.json',
            failOnError: true,
          }),
        }),
        {
          provide: DATE_PIPE_DEFAULT_OPTIONS,
          useValue: { timezone: '+0700', dateFormat: 'dd/MM/yyyy HH:mm' },
        },
      ],
    }).compileComponents();

    const http = TestBed.inject(HttpTestingController);
    httpTesting = http;
    TestBed.inject(LanguageService).init();

    // Create Demo while translations are still in flight (matching initial page load)
    const fixture = TestBed.createComponent(Demo);
    fixture.detectChanges();

    // Flush initial translations
    const req = http.expectOne('/i18n/vi.json');
    req.flush(mockTranslations);
    await fixture.whenStable();

    expect(fixture.componentInstance['cities']()[0].name).toBe('Hà Nội');
    expect(fixture.componentInstance['cities']()[1].name).toBe('Hồ Chí Minh');
    expect(fixture.componentInstance['cities']()[2].name).toBe('Đà Nẵng');

    const missingTranslationCalls = warnSpy.mock.calls.filter((args) =>
      args.some((arg) => typeof arg === 'string' && arg.includes('Missing translation')),
    );
    expect(missingTranslationCalls).toHaveLength(0);
    warnSpy.mockRestore();
  });

  describe('showToast settlement boundaries', () => {
    beforeEach(() => {
      vi.useRealTimers();
      localStorage.clear();
      TestBed.resetTestingModule();
    });

    afterEach(() => {
      vi.useRealTimers();
      localStorage.clear();
      TestBed.resetTestingModule();
    });

    it('suppresses toast on timeout and late dictionary success does not emit toast', async () => {
      await TestBed.configureTestingModule({
        imports: [Demo],
        providers: [
          provideHttpClient(),
          provideHttpClientTesting(),
          providePrimeNG(),
          MessageService,
          LanguageService,
          provideTranslateService({
            missingTranslationHandler: {
              provide: MissingTranslationHandler,
              useClass: AppMissingTranslationHandler,
            },
            loader: provideTranslateHttpLoader({
              prefix: '/i18n/',
              suffix: '.json',
              failOnError: true,
            }),
          }),
        ],
      }).compileComponents();

      const http = TestBed.inject(HttpTestingController);
      const language = TestBed.inject(LanguageService);
      const messageService = TestBed.inject(MessageService);
      const messageSpy = vi.spyOn(messageService, 'add');

      language.setLanguage('en');

      const fixture = TestBed.createComponent(Demo);
      const component = fixture.componentInstance;

      vi.useFakeTimers();
      try {
        component['showToast']();

        vi.advanceTimersByTime(2000);
        expect(messageSpy).not.toHaveBeenCalled();

        vi.advanceTimersByTime(1001);
        expect(messageSpy).not.toHaveBeenCalled();

        http.expectOne('/i18n/en.json').flush(mockTranslationsEn);

        expect(messageSpy).not.toHaveBeenCalled();
      } finally {
        vi.useRealTimers();
      }

      http.verify();
    });

    it('suppresses toast when dictionary settlement reaches all-failed and late explicit recovery does not revive it', async () => {
      await TestBed.configureTestingModule({
        imports: [Demo],
        providers: [
          provideHttpClient(),
          provideHttpClientTesting(),
          providePrimeNG(),
          MessageService,
          LanguageService,
          provideTranslateService({
            missingTranslationHandler: {
              provide: MissingTranslationHandler,
              useClass: AppMissingTranslationHandler,
            },
            loader: provideTranslateHttpLoader({
              prefix: '/i18n/',
              suffix: '.json',
              failOnError: true,
            }),
          }),
        ],
      }).compileComponents();

      const http = TestBed.inject(HttpTestingController);
      const language = TestBed.inject(LanguageService);
      const messageService = TestBed.inject(MessageService);
      const messageSpy = vi.spyOn(messageService, 'add');

      language.setLanguage('en');

      const fixture = TestBed.createComponent(Demo);
      const component = fixture.componentInstance;

      component['showToast']();

      http.expectOne('/i18n/en.json').flush('Failed', { status: 500, statusText: 'Server Error' });
      http.expectOne('/i18n/vi.json').flush('Failed', { status: 500, statusText: 'Server Error' });
      for (const req of http.match('/i18n/vi.json')) {
        req.flush('Failed', { status: 500, statusText: 'Server Error' });
      }

      expect(language.lastSettlement()?.status).toBe('all-failed');
      const demoToastCalls = messageSpy.mock.calls.filter(
        ([arg]) => arg && typeof arg === 'object' && 'summary' in arg && arg.summary === 'Success',
      );
      expect(demoToastCalls).toHaveLength(0);

      // Late explicit recovery must not revive the old callback
      language.setLanguage('en');
      http.expectOne('/i18n/en.json').flush(mockTranslationsEn);

      const demoToastCallsAfter = messageSpy.mock.calls.filter(
        ([arg]) => arg && typeof arg === 'object' && 'summary' in arg && arg.summary === 'Success',
      );
      expect(demoToastCallsAfter).toHaveLength(0);

      http.verify();
    });

    it('emits toast successfully when dictionary settles within deadline', async () => {
      await TestBed.configureTestingModule({
        imports: [Demo],
        providers: [
          provideHttpClient(),
          provideHttpClientTesting(),
          providePrimeNG(),
          MessageService,
          LanguageService,
          provideTranslateService({
            missingTranslationHandler: {
              provide: MissingTranslationHandler,
              useClass: AppMissingTranslationHandler,
            },
            loader: provideTranslateHttpLoader({
              prefix: '/i18n/',
              suffix: '.json',
              failOnError: true,
            }),
          }),
        ],
      }).compileComponents();

      const http = TestBed.inject(HttpTestingController);
      const language = TestBed.inject(LanguageService);
      const messageService = TestBed.inject(MessageService);
      const messageSpy = vi.spyOn(messageService, 'add');

      language.setLanguage('en');

      const fixture = TestBed.createComponent(Demo);
      const component = fixture.componentInstance;

      component['showToast']();

      http.expectOne('/i18n/en.json').flush(mockTranslationsEn);

      expect(messageSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          severity: 'success',
          summary: 'Success',
          detail: 'System operates normally',
        }),
      );

      http.verify();
    });
  });

  describe('Showcase UI Interactions & Accessibility', () => {
    it('should render harvest table with sortable columns and pagination', async () => {
      const fixture = TestBed.createComponent(Demo);
      await fixture.whenStable();
      const compiled: HTMLElement = fixture.nativeElement;

      const getVisibleCodes = (): string[] =>
        Array.from(
          compiled.querySelectorAll<HTMLElement>('.p-datatable-tbody tr .plot-code-cell'),
        ).map((td) => td.textContent?.trim() ?? '');

      // Rows per page is 3; verify initial natural ordering on page 1
      expect(getVisibleCodes()).toEqual(['LO-A01', 'LO-A02', 'LO-B01']);

      // Sorting test: Click sortable quantity header (#th-plot-quantity)
      // Natural quantities: LO-A01 (12500), LO-A02 (8400), LO-B01 (15200), LO-B02 (6300), LO-C01 (9800)
      // Sorted ascending: LO-B02 (6300), LO-A02 (8400), LO-C01 (9800), LO-A01 (12500), LO-B01 (15200)
      const qtyHeader = compiled.querySelector<HTMLElement>('#th-plot-quantity');
      expect(qtyHeader).toBeTruthy();
      qtyHeader?.click();
      await fixture.whenStable();

      // Verify exact row order after ascending sort on page 1
      expect(getVisibleCodes()).toEqual(['LO-B02', 'LO-A02', 'LO-C01']);

      // Pagination test: Navigate to page 2 and verify exact remaining rows
      const pageButtons = compiled.querySelectorAll<HTMLButtonElement>('.p-paginator-pages button');
      expect(pageButtons.length).toBeGreaterThanOrEqual(2);
      pageButtons[1]?.click();
      await fixture.whenStable();

      // On page 2 (ascending order): LO-A01 (12500), LO-B01 (15200)
      expect(getVisibleCodes()).toEqual(['LO-A01', 'LO-B01']);
    });

    it('should display inline validation error and associate via aria-describedby and aria-invalid', async () => {
      const fixture = TestBed.createComponent(Demo);
      await fixture.whenStable();
      const compiled: HTMLElement = fixture.nativeElement;

      const input = compiled.querySelector<HTMLInputElement>('#crop-name-input');
      expect(input).toBeTruthy();
      expect(input?.getAttribute('aria-invalid')).toBe('false');
      expect(input?.getAttribute('aria-describedby')).toBe('crop-name-hint');
      expect(compiled.querySelector('#crop-name-error')).toBeNull();

      // Type short value (< 3 chars) and blur to trigger validation
      if (input) {
        input.value = 'AB';
        input.dispatchEvent(new Event('input'));
        input.dispatchEvent(new Event('blur'));
      }
      await fixture.whenStable();

      expect(fixture.componentInstance['cropNameInvalid']()).toBe(true);
      expect(input?.getAttribute('aria-invalid')).toBe('true');
      expect(input?.getAttribute('aria-describedby')).toBe('crop-name-error');
      expect(input?.classList.contains('p-invalid')).toBe(true);

      const errorEl = compiled.querySelector('#crop-name-error');
      expect(errorEl).toBeTruthy();
      expect(errorEl?.getAttribute('role')).toBe('alert');
    });

    it('should suppress click events on disabled and loading buttons', async () => {
      const fixture = TestBed.createComponent(Demo);
      await fixture.whenStable();
      const compiled: HTMLElement = fixture.nativeElement;

      const disabledBtn = compiled.querySelector<HTMLButtonElement>('#disabled-test-button button');
      expect(disabledBtn).toBeTruthy();
      expect(disabledBtn?.disabled).toBe(true);

      let disabledClicked = false;
      disabledBtn?.addEventListener('click', () => {
        disabledClicked = true;
      });
      disabledBtn?.click();
      expect(disabledClicked).toBe(false);

      const loadingBtn = compiled.querySelector<HTMLButtonElement>('#loading-test-button button');
      expect(loadingBtn).toBeTruthy();
      expect(loadingBtn?.classList.contains('p-button-loading') || loadingBtn?.disabled).toBe(true);

      let loadingClicked = false;
      loadingBtn?.addEventListener('click', () => {
        loadingClicked = true;
      });
      loadingBtn?.click();
      expect(loadingClicked).toBe(false);
    });

    it('should transition from error state to loading and success on retry click', async () => {
      const fixture = TestBed.createComponent(Demo);
      await fixture.whenStable();
      const compiled: HTMLElement = fixture.nativeElement;

      expect(fixture.componentInstance['retryState']()).toBe('error');
      expect(compiled.querySelector('p-message[severity="error"]')).toBeTruthy();
      const retryBtn = compiled.querySelector<HTMLButtonElement>('#retry-button button');
      expect(retryBtn).toBeTruthy();

      retryBtn?.click();
      await fixture.whenStable();

      expect(fixture.componentInstance['retryState']()).toBe('loading');
      expect(compiled.querySelector('.pi-spinner')).toBeTruthy();
      expect(compiled.querySelector('#retry-button')).toBeNull();

      await new Promise((resolve) => setTimeout(resolve, 150));
      await fixture.whenStable();

      expect(fixture.componentInstance['retryState']()).toBe('success');
      expect(compiled.querySelector('p-message[severity="success"]')).toBeTruthy();
      expect(compiled.querySelector('.pi-spinner')).toBeNull();
    });

    it('should open and close confirmation dialog via native action buttons', async () => {
      vi.stubGlobal(
        'matchMedia',
        vi.fn().mockImplementation((query: string) => ({
          matches: query.includes('prefers-reduced-motion'),
          media: query,
          onchange: null,
          addListener: vi.fn(),
          removeListener: vi.fn(),
          addEventListener: vi.fn(),
          removeEventListener: vi.fn(),
          dispatchEvent: vi.fn(),
        })),
      );

      let fixture: ComponentFixture<Demo> | undefined;
      try {
        fixture = TestBed.createComponent(Demo);
        fixture.detectChanges();
        await fixture.whenStable();
        const compiled: HTMLElement = fixture.nativeElement;

        expect(fixture.componentInstance['dialogVisible']()).toBe(false);
        expect(document.querySelector('.p-dialog')).toBeNull();

        const openBtn = compiled.querySelector<HTMLButtonElement>('#open-dialog-button button');
        expect(openBtn).toBeTruthy();
        openBtn?.click();
        fixture.detectChanges();
        await fixture.whenStable();

        expect(fixture.componentInstance['dialogVisible']()).toBe(true);
        const dialogEl = document.querySelector('.p-dialog');
        expect(dialogEl).toBeTruthy();

        // Close dialog via native cancel button inside dialog footer
        const cancelBtn = document.querySelector<HTMLButtonElement>('#dialog-cancel-button button');
        expect(cancelBtn).toBeTruthy();
        cancelBtn?.click();
        fixture.detectChanges();
        await fixture.whenStable();

        expect(fixture.componentInstance['dialogVisible']()).toBe(false);
        expect(document.querySelector('.p-dialog')).toBeNull();
        expect(document.activeElement).toBe(openBtn);

        // Open again and close via native confirm button inside dialog footer
        openBtn?.click();
        fixture.detectChanges();
        await fixture.whenStable();
        expect(fixture.componentInstance['dialogVisible']()).toBe(true);
        expect(document.querySelector('.p-dialog')).toBeTruthy();

        const confirmBtn = document.querySelector<HTMLButtonElement>(
          '#dialog-confirm-button button',
        );
        expect(confirmBtn).toBeTruthy();
        confirmBtn?.click();
        fixture.detectChanges();
        await fixture.whenStable();

        expect(fixture.componentInstance['dialogVisible']()).toBe(false);
        expect(document.querySelector('.p-dialog')).toBeNull();
        expect(document.activeElement).toBe(openBtn);

        // Open again and close via header close 'X' button
        openBtn?.click();
        fixture.detectChanges();
        await fixture.whenStable();
        expect(fixture.componentInstance['dialogVisible']()).toBe(true);
        expect(document.querySelector('.p-dialog')).toBeTruthy();

        const closeXBtn = document.querySelector<HTMLButtonElement>('.p-dialog-close-button');
        expect(closeXBtn).toBeTruthy();
        closeXBtn?.click();
        fixture.detectChanges();
        await fixture.whenStable();

        expect(fixture.componentInstance['dialogVisible']()).toBe(false);
        expect(document.querySelector('.p-dialog')).toBeNull();
        expect(document.activeElement).toBe(openBtn);

        // Open again and close via Escape key press
        openBtn?.click();
        fixture.detectChanges();
        await fixture.whenStable();
        expect(fixture.componentInstance['dialogVisible']()).toBe(true);
        expect(document.querySelector('.p-dialog')).toBeTruthy();

        document.dispatchEvent(
          new KeyboardEvent('keydown', {
            key: 'Escape',
            code: 'Escape',
            bubbles: true,
            cancelable: true,
          }),
        );
        fixture.detectChanges();
        await fixture.whenStable();

        expect(fixture.componentInstance['dialogVisible']()).toBe(false);
        expect(document.querySelector('.p-dialog')).toBeNull();
        expect(document.activeElement).toBe(openBtn);
      } finally {
        fixture?.destroy();
        vi.unstubAllGlobals();
      }
    });

    it('should apply tabular-nums class to numerical and currency data cells across all rows', async () => {
      const fixture = TestBed.createComponent(Demo);
      await fixture.whenStable();
      const compiled: HTMLElement = fixture.nativeElement;

      const rows = compiled.querySelectorAll(
        'section[aria-labelledby="section-table"] .p-datatable-tbody > tr',
      );
      expect(rows.length).toBe(3);

      rows.forEach((row, idx) => {
        const qtyCell = row.querySelector('.plot-quantity-cell');
        const revCell = row.querySelector('.plot-revenue-cell');
        expect(qtyCell).toBeTruthy();
        expect(revCell).toBeTruthy();
        expect(
          qtyCell?.classList.contains('tabular-nums'),
          `Row ${idx} quantity missing tabular-nums`,
        ).toBe(true);
        expect(
          revCell?.classList.contains('tabular-nums'),
          `Row ${idx} revenue missing tabular-nums`,
        ).toBe(true);
      });

      const typographyTabular = compiled.querySelector('.tabular-nums.text-right');
      expect(typographyTabular).toBeTruthy();
      expect(typographyTabular?.classList.contains('tabular-nums')).toBe(true);
    });

    it('should display worker task details with action CTA buttons and no approval CTA', async () => {
      const fixture = TestBed.createComponent(Demo);
      await fixture.whenStable();
      const compiled: HTMLElement = fixture.nativeElement;

      const startBtn = compiled.querySelector<HTMLButtonElement>('#worker-btn-start button');
      const progressBtn = compiled.querySelector<HTMLButtonElement>('#worker-btn-progress button');
      const finishBtn = compiled.querySelector<HTMLButtonElement>('#worker-btn-finish button');

      expect(startBtn).toBeTruthy();
      expect(progressBtn).toBeTruthy();
      expect(finishBtn).toBeTruthy();

      // Verify worker touch target class is applied
      const workerHost = compiled.querySelector('#worker-btn-start');
      expect(
        workerHost?.classList.contains('control-worker') ||
          startBtn?.classList.contains('control-worker'),
      ).toBe(true);

      // Verify there is NO approval CTA
      const allButtonsText = Array.from(compiled.querySelectorAll('button')).map(
        (b) => b.textContent?.toLowerCase() || '',
      );
      const hasApproval = allButtonsText.some(
        (text) =>
          text.includes('nghiệm thu') || text.includes('approval') || text.includes('approve'),
      );
      expect(hasApproval).toBe(false);

      // Test action events
      startBtn?.click();
      expect(fixture.componentInstance['workerTaskState']()).toBe('started');

      progressBtn?.click();
      expect(fixture.componentInstance['workerTaskState']()).toBe('updated');

      finishBtn?.click();
      expect(fixture.componentInstance['workerTaskState']()).toBe('completed');
    });

    it('should localize showcase headers and plot names in both Vietnamese and English', async () => {
      const http = TestBed.inject(HttpTestingController);
      const fixture = TestBed.createComponent(Demo);
      await fixture.whenStable();
      const compiled: HTMLElement = fixture.nativeElement;
      const language = TestBed.inject(LanguageService);

      // Default language is 'vi'
      expect(language.currentLang()).toBe('vi');
      const titleEl = compiled.querySelector('header h2');
      expect(titleEl?.textContent?.trim()).toBe('Hệ thống Nhận diện & Component Showcase');

      const firstPlotName = compiled.querySelector('.plot-name-cell');
      expect(firstPlotName?.textContent?.trim()).toBe('Xoài Cát Chu - Vườn Đông');

      // Switch language to 'en'
      language.setLanguage('en');
      http.expectOne('/i18n/en.json').flush(mockTranslationsEn);
      await fixture.whenStable();

      expect(titleEl?.textContent?.trim()).toBe('Brand Identity & Component Showcase');
      expect(firstPlotName?.textContent?.trim()).toBe('Cat Chu Mango - East Garden');
    });

    it('should render section 9 shared filter showcase with all 7 field types and handle apply/reset', async () => {
      const fixture = TestBed.createComponent(Demo);
      await fixture.whenStable();
      const compiled: HTMLElement = fixture.nativeElement;

      const filterSection = compiled.querySelector(
        'section[aria-labelledby="section-filter-heading"]',
      );
      expect(filterSection).toBeTruthy();

      const appFilter = filterSection?.querySelector('app-filter');
      expect(appFilter).toBeTruthy();

      // Check toggles for loading and disabled
      const loadingToggle = compiled.querySelector('#filter-loading-toggle');
      const disabledToggle = compiled.querySelector('#filter-disabled-toggle');
      expect(loadingToggle).toBeTruthy();
      expect(disabledToggle).toBeTruthy();

      // Test apply button in app-filter
      const applyBtn = appFilter?.querySelector<HTMLButtonElement>('button[type="submit"]');
      expect(applyBtn).toBeTruthy();
      applyBtn?.click();
      await fixture.whenStable();

      expect(fixture.componentInstance['applyCount']()).toBe(1);
      expect(fixture.componentInstance['lastAppliedFilter']()).not.toBeNull();

      // Test reset button in app-filter (second button after Sort button)
      const pButtons = appFilter?.querySelectorAll('p-button');
      const resetBtn =
        pButtons?.[1]?.querySelector<HTMLButtonElement>('button') ??
        pButtons?.[1]?.querySelector<HTMLElement>('*');
      expect(resetBtn).toBeTruthy();
      resetBtn?.click();
      await fixture.whenStable();

      expect(fixture.componentInstance['resetCount']()).toBe(1);
      expect(fixture.componentInstance['lastResetFilter']()).not.toBeNull();
    });

    it('should render section 10 shared app-table showcase with columns, formatted cells, and action clicks', async () => {
      const fixture = TestBed.createComponent(Demo);
      await fixture.whenStable();
      const compiled: HTMLElement = fixture.nativeElement;

      const tableSection = compiled.querySelector(
        'section[aria-labelledby="section-table-showcase-heading"]',
      );
      expect(tableSection).toBeTruthy();

      const appTable = tableSection?.querySelector('app-table');
      expect(appTable).toBeTruthy();

      // Check native table accessible name
      const nativeTable = appTable?.querySelector('table');
      expect(nativeTable?.getAttribute('aria-label')).toBe('Bảng danh sách các lô thu hoạch');

      // Check all 7 column headers
      const headers = appTable?.querySelectorAll('th');
      expect(headers?.length).toBe(7);
      for (const th of Array.from(headers ?? [])) {
        expect(th.getAttribute('scope')).toBe('col');
      }

      // Check formatted data cells for 3 initial rows
      const rows = appTable?.querySelectorAll('tbody tr');
      expect(rows?.length).toBe(3);

      // Row 1: PL-01, Xoài Cát Chu Lô A1, 12.500, Đang theo dõi, 26/10/2026
      const r1Cells = rows?.[0].querySelectorAll('td');
      expect(r1Cells?.[0].textContent?.trim()).toBe('PL-01');
      expect(r1Cells?.[1].textContent?.trim()).toBe('Xoài Cát Chu Lô A1');
      expect(r1Cells?.[2].textContent?.trim()).toBe('12.500');
      expect(r1Cells?.[2].className).toContain('tabular-nums');
      expect(r1Cells?.[2].className).toContain('text-end');
      expect(r1Cells?.[3].textContent?.trim()).toBe('Đang theo dõi');
      expect(r1Cells?.[4].textContent?.trim()).toBe('26/10/2026');

      // Row 2: PL-02, active=false -> 'Tạm dừng'
      const r2Cells = rows?.[1].querySelectorAll('td');
      expect(r2Cells?.[3].textContent?.trim()).toBe('Tạm dừng');

      // Row 3: PL-03, yield=0 -> '0'
      const r3Cells = rows?.[2].querySelectorAll('td');
      expect(r3Cells?.[2].textContent?.trim()).toBe('0');

      // Test custom action button click on Row 1
      const actionBtns = appTable?.querySelectorAll<HTMLButtonElement>(
        '.demo-plot-view-btn button, .demo-plot-view-btn',
      );
      expect(actionBtns?.length).toBeGreaterThan(0);
      const firstBtn =
        actionBtns?.[0].tagName === 'BUTTON'
          ? actionBtns[0]
          : actionBtns?.[0].querySelector('button');
      firstBtn?.click();
      await fixture.whenStable();

      expect(fixture.componentInstance['lastSelectedPlot']()?.code).toBe('PL-01');
      const lastSelectedEl = compiled.querySelector('#table-last-selected-plot');
      expect(lastSelectedEl?.textContent).toContain('PL-01 - Xoài Cát Chu Lô A1');

      // Test Empty toggle
      fixture.componentInstance['toggleDemoTableEmpty']();
      await fixture.whenStable();
      expect(fixture.componentInstance['demoTableEmpty']()).toBe(true);

      const emptyTd = appTable?.querySelector('tbody td[colspan]');
      expect(emptyTd).toBeTruthy();
      expect(emptyTd?.textContent?.trim()).toBe('Không tìm thấy lô thu hoạch nào phù hợp.');
    });

    it('should render section 11 shared pagination showcase and handle totalRecords/page changes', async () => {
      const fixture = TestBed.createComponent(Demo);
      await fixture.whenStable();
      const compiled: HTMLElement = fixture.nativeElement;

      const paginationSection = compiled.querySelector(
        'section[aria-labelledby="section-pagination-showcase-heading"]',
      );
      expect(paginationSection).toBeTruthy();

      const appPagination = paginationSection?.querySelector('app-pagination');
      expect(appPagination).toBeTruthy();

      // Check initial render
      const stats = appPagination?.querySelector('.app-pagination-stats');
      expect(stats?.textContent?.trim()).toBe('Hiển thị từ 1 đến 12 trong số 120 sản phẩm');
      expect(compiled.querySelector('#demo-pagination-event-count')?.textContent).toContain('0');

      // Test changing total to 0 records (component hidden, no layout footprint)
      const btnTotal0 = compiled.querySelector<HTMLButtonElement>(
        '#btn-pagination-total-0 button, #btn-pagination-total-0',
      );
      const nativeBtn0 =
        btnTotal0?.tagName === 'BUTTON' ? btnTotal0 : btnTotal0?.querySelector('button');
      nativeBtn0?.click();
      await fixture.whenStable();

      expect(fixture.componentInstance['demoPaginationTotalRecords']()).toBe(0);
      const hiddenPagination = paginationSection?.querySelector<HTMLElement>('app-pagination');
      expect(hiddenPagination?.hidden).toBe(true);
      expect(hiddenPagination?.style.display).toBe('none');

      // Test changing total back to 120
      const btnTotal120 = compiled.querySelector<HTMLButtonElement>(
        '#btn-pagination-total-120 button, #btn-pagination-total-120',
      );
      const nativeBtn120 =
        btnTotal120?.tagName === 'BUTTON' ? btnTotal120 : btnTotal120?.querySelector('button');
      nativeBtn120?.click();
      await fixture.whenStable();

      expect(fixture.componentInstance['demoPaginationTotalRecords']()).toBe(120);
      expect(hiddenPagination?.hidden).toBe(false);

      // Test pagination pageChange emission via Next button
      const nextBtn = appPagination?.querySelector<HTMLButtonElement>(
        '.p-paginator-next, button[aria-label="Next Page"]',
      );
      nextBtn?.click();
      await fixture.whenStable();

      expect(fixture.componentInstance['demoPaginationEventCount']()).toBe(1);
      expect(fixture.componentInstance['demoPaginationPageIndex']()).toBe(1);
      const lastEventEl = compiled.querySelector('#demo-pagination-last-event');
      expect(lastEventEl?.textContent).toContain('pageIndex: 1');
      expect(lastEventEl?.textContent).toContain('pageSize: 12');
      expect(lastEventEl?.textContent).toContain('first (offset): 12');

      // Test page size change to 25
      const paginationDebugEl = fixture.debugElement.query(By.directive(AppPaginationComponent));
      if (paginationDebugEl?.componentInstance instanceof AppPaginationComponent) {
        paginationDebugEl.componentInstance.onPageSizeChange(25);
      }
      await fixture.whenStable();

      expect(fixture.componentInstance['demoPaginationEventCount']()).toBe(2);
      expect(fixture.componentInstance['demoPaginationPageSize']()).toBe(25);
      expect(fixture.componentInstance['demoPaginationPageIndex']()).toBe(0);
      expect(lastEventEl?.textContent).toContain('pageIndex: 0');
      expect(lastEventEl?.textContent).toContain('pageSize: 25');
      expect(lastEventEl?.textContent).toContain('first (offset): 0');
      expect(appPagination?.querySelector('.app-pagination-stats')?.textContent?.trim()).toBe(
        'Hiển thị từ 1 đến 25 trong số 120 sản phẩm',
      );
    });
  });
});
