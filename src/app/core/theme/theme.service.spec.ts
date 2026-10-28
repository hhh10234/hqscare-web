import { TestBed } from '@angular/core/testing';
import { ThemeService } from './theme.service';

describe('ThemeService', () => {
  let service: ThemeService;
  let originalMatchMedia: typeof window.matchMedia | undefined;

  beforeEach(() => {
    localStorage.clear();
    document.documentElement.classList.remove('app-dark');
    originalMatchMedia = window.matchMedia;

    TestBed.configureTestingModule({
      providers: [ThemeService],
    });
    service = TestBed.inject(ThemeService);
  });

  afterEach(() => {
    localStorage.clear();
    document.documentElement.classList.remove('app-dark');
    if (originalMatchMedia) {
      window.matchMedia = originalMatchMedia;
    }
  });

  it('should initialize with system theme by default when storage is empty', () => {
    service.init();
    expect(service.theme()).toBe('system');
  });

  it('should load saved theme mode from localStorage on init', () => {
    localStorage.setItem('app.theme', 'dark');
    service.init();
    expect(service.theme()).toBe('dark');
    expect(service.isDark()).toBe(true);
    expect(document.documentElement.classList.contains('app-dark')).toBe(true);
  });

  it('should fallback to system when localStorage has an invalid value', () => {
    localStorage.setItem('app.theme', 'invalid-theme-value');
    service.init();
    expect(service.theme()).toBe('system');
  });

  it('should switch to dark mode, update DOM class, and persist to storage', () => {
    service.setTheme('dark');
    expect(service.theme()).toBe('dark');
    expect(service.isDark()).toBe(true);
    expect(document.documentElement.classList.contains('app-dark')).toBe(true);
    expect(localStorage.getItem('app.theme')).toBe('dark');
  });

  it('should switch to light mode, remove DOM class, and persist to storage', () => {
    service.setTheme('dark');
    service.setTheme('light');
    expect(service.theme()).toBe('light');
    expect(service.isDark()).toBe(false);
    expect(document.documentElement.classList.contains('app-dark')).toBe(false);
    expect(localStorage.getItem('app.theme')).toBe('light');
  });

  it('should toggle theme between light and dark', () => {
    service.setTheme('light');
    service.toggleTheme();
    expect(service.theme()).toBe('dark');
    expect(service.isDark()).toBe(true);

    service.toggleTheme();
    expect(service.theme()).toBe('light');
    expect(service.isDark()).toBe(false);
  });

  it('should handle system mode when prefers-color-scheme is dark', () => {
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: query === '(prefers-color-scheme: dark)',
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));

    service.setTheme('system');
    expect(service.theme()).toBe('system');
    expect(service.isDark()).toBe(true);
    expect(document.documentElement.classList.contains('app-dark')).toBe(true);
  });

  it('should safely handle localStorage throwing an exception without crashing', () => {
    const originalSetItem = localStorage.setItem;
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
    });

    expect(() => service.setTheme('dark')).not.toThrow();
    expect(service.theme()).toBe('dark');
    expect(service.isDark()).toBe(true);
    expect(document.documentElement.classList.contains('app-dark')).toBe(true);

    Storage.prototype.setItem = originalSetItem;
  });
});
