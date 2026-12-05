import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { GeometryErrorFormatPipe } from './geometry-error-format.pipe';

function isStringRecord(val: unknown): val is Record<string, string> {
  if (typeof val !== 'object' || val === null || Array.isArray(val)) {
    return false;
  }
  for (const [k, v] of Object.entries(val)) {
    if (typeof k !== 'string' || typeof v !== 'string') {
      return false;
    }
  }
  return true;
}

let viCatalog: Record<string, string> = {};

@Component({
  standalone: true,
  imports: [GeometryErrorFormatPipe],
  template: `<div id="error-output">{{ error() | formatGeometryError }}</div>`,
})
class TestHostComponent {
  public readonly error = signal(
    'Hole #1: Hole ring must contain at least 4 positions (at least 3 distinct vertices plus closing vertex).',
  );
}

describe('GeometryErrorFormatPipe', () => {
  let pipe: GeometryErrorFormatPipe;
  let translate: TranslateService;
  let hostFixture: ComponentFixture<TestHostComponent>;

  beforeAll(async () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const res = await fetch('/i18n/vi.json', { signal: controller.signal });
      if (!res.ok) {
        throw new Error(`Failed to load /i18n/vi.json: status ${res.status}`);
      }
      const data: unknown = await res.json();
      if (!isStringRecord(data)) {
        throw new Error('Parsed /i18n/vi.json is not a valid Record<string, string>');
      }
      viCatalog = data;
    } finally {
      clearTimeout(timer);
    }
  });

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [TestHostComponent],
      providers: [provideTranslateService(), GeometryErrorFormatPipe],
    }).compileComponents();

    translate = TestBed.inject(TranslateService);
    pipe = TestBed.inject(GeometryErrorFormatPipe);

    translate.setTranslation('vi', viCatalog, true);
    translate.setTranslation('en', {});
    translate.use('vi');

    hostFixture = TestBed.createComponent(TestHostComponent);
    hostFixture.detectChanges();
  });

  it('should format indexed hole error with >= 4 positions into catalog-based Vietnamese message', () => {
    const rawError =
      'Hole #1: Hole ring must contain at least 4 positions (at least 3 distinct vertices plus closing vertex).';
    const formatted = pipe.transform(rawError);
    expect(formatted).toBe('Vùng loại trừ #1 cần ít nhất 3 đỉnh khác nhau và phải khép kín.');
  });

  it('should format indexed hole unclosed error into catalog-based Vietnamese message', () => {
    const rawError =
      'Hole #2: Hole ring must be closed: the first and last positions must be identical.';
    const formatted = pipe.transform(rawError);
    expect(formatted).toBe('Vùng loại trừ #2 phải khép kín (tọa độ đầu và cuối phải trùng nhau).');
  });

  it('should format exterior ring error with >= 4 positions into catalog-based Vietnamese message', () => {
    const rawError =
      'Exterior ring must contain at least 4 positions (at least 3 distinct vertices plus closing vertex).';
    const formatted = pipe.transform(rawError);
    expect(formatted).toBe('Đường biên ranh giới cần ít nhất 3 đỉnh khác nhau và phải khép kín.');
  });

  it('should format direct empty exterior and hole ring errors from orchard-geo.util into Vietnamese and English', () => {
    expect(pipe.transform('Exterior ring must not be empty.')).toBe(
      'Đường biên ranh giới không được để trống.',
    );
    expect(pipe.transform('Hole #1: Hole ring must not be empty.')).toBe(
      'Vùng loại trừ #1 không được để trống.',
    );

    translate.use('en');
    expect(pipe.transform('Exterior ring must not be empty.')).toBe(
      'Exterior ring must not be empty.',
    );
    expect(pipe.transform('Hole #1: Hole ring must not be empty.')).toBe(
      'Hole #1 must not be empty.',
    );
  });

  it('should format self-intersection errors for exterior and indexed hole rings in Vietnamese and English', () => {
    expect(pipe.transform('Exterior ring must not self-intersect.')).toBe(
      'Đường biên ranh giới không được có các cạnh tự cắt nhau.',
    );
    expect(pipe.transform('Hole #2: Hole ring must not self-intersect.')).toBe(
      'Vùng loại trừ #2 không được có các cạnh tự cắt nhau.',
    );
    expect(viCatalog['Exterior ring must not self-intersect.']).toBe(
      'Đường biên ranh giới không được có các cạnh tự cắt nhau.',
    );
    expect(viCatalog['Hole #{{ringIndex}} must not self-intersect.']).toBe(
      'Vùng loại trừ #{{ringIndex}} không được có các cạnh tự cắt nhau.',
    );

    translate.use('en');
    expect(pipe.transform('Exterior ring must not self-intersect.')).toBe(
      'Exterior ring must not self-intersect.',
    );
    expect(pipe.transform('Hole #2: Hole ring must not self-intersect.')).toBe(
      'Hole #2 must not self-intersect.',
    );
  });

  it('should format planting row self-intersection and row-overlap errors in Vietnamese and English', () => {
    expect(
      pipe.transform('Planting row line must not self-intersect or fold back on itself.'),
    ).toBe('Đường luống cây không được tự cắt nhau hoặc gập đè lên chính nó.');
    expect(pipe.transform('Planting row intersects or overlaps another row in this zone.')).toBe(
      'Đường luống cây đang cắt hoặc chồng lên luống khác trong phân vùng này.',
    );
    expect(pipe.transform('Planting row intersects or overlaps existing row "Cam lóa 1".')).toBe(
      'Đường luống cây đang cắt hoặc chồng lên luống "Cam lóa 1".',
    );

    translate.use('en');
    expect(
      pipe.transform('Planting row line must not self-intersect or fold back on itself.'),
    ).toBe('Planting row line must not self-intersect or fold back on itself.');
    expect(pipe.transform('Planting row intersects or overlaps existing row "Cam lóa 1".')).toBe(
      'Planting row intersects or overlaps existing row "Cam lóa 1".',
    );
  });

  it('should include all R58 Vietnamese catalog translations without untranslated fallback', () => {
    const requiredKeys = [
      'Creating',
      'Legend controls',
      'Cannot reconcile boundary with server state.',
      'Failed to load zone detail',
      'Failed to reconcile zones',
      'Reconcile Error',
    ];

    for (const key of requiredKeys) {
      const catalogValue = viCatalog[key];
      expect(typeof catalogValue).toBe('string');
      expect(catalogValue.trim().length).toBeGreaterThan(0);
      expect(catalogValue).not.toBe(key);
      expect(translate.instant(key)).toBe(catalogValue);
    }
  });

  it('should switch to English when language is set to English', () => {
    translate.use('en');
    const rawError =
      'Hole #1: Hole ring must contain at least 4 positions (at least 3 distinct vertices plus closing vertex).';
    const formatted = pipe.transform(rawError);
    expect(formatted).toBe('Hole #1 requires at least 3 distinct vertices and must be closed.');
  });

  it('keeps range errors specific to the position without disclosing geometry values', () => {
    const cases = [
      [
        'Exterior ring position at index 3 longitude 181.123456 is outside valid WGS84 range [-180, 180].',
        'Đường biên ranh giới tại vị trí 3 có kinh độ ngoài phạm vi hợp lệ.',
      ],
      [
        'Hole #2: Hole ring position at index 1 latitude -92.654321 is outside valid WGS84 range [-90, 90].',
        'Vùng loại trừ #2 tại vị trí 1 có vĩ độ ngoài phạm vi hợp lệ.',
      ],
      [
        'LineString position at index 4 latitude -92.654321 is outside valid WGS84 range [-90, 90].',
        'Đường luống tại vị trí 4 có vĩ độ ngoài phạm vi hợp lệ.',
      ],
    ];
    const host: HTMLElement = hostFixture.nativeElement;
    for (const [error, expected] of cases) {
      hostFixture.componentInstance.error.set(error);
      hostFixture.detectChanges();
      expect(host.textContent?.trim()).toBe(expected);
      expect(host.innerHTML).not.toMatch(/181\.123456|-92\.654321/);
    }
    translate.use('en');
    expect(pipe.transform(cases[0][0])).toBe(
      'Exterior ring position at index 3 has an out-of-range longitude.',
    );
  });

  it('uses a generic message when an unmapped validator error could include geometry values', () => {
    expect(pipe.transform('Unexpected pair: [106.123456, 10.654321]')).toBe(
      'Không thể xác thực hình học.',
    );
  });

  it('should return empty string for null or undefined', () => {
    expect(pipe.transform(null)).toBe('');
    expect(pipe.transform(undefined)).toBe('');
  });

  it('should update bound component template render when language changes dynamically', () => {
    const outputEl = hostFixture.nativeElement.querySelector('#error-output');
    expect(outputEl.textContent.trim()).toBe(
      'Vùng loại trừ #1 cần ít nhất 3 đỉnh khác nhau và phải khép kín.',
    );

    translate.use('en');
    hostFixture.detectChanges();

    expect(outputEl.textContent.trim()).toBe(
      'Hole #1 requires at least 3 distinct vertices and must be closed.',
    );

    translate.use('vi');
    hostFixture.detectChanges();

    expect(outputEl.textContent.trim()).toBe(
      'Vùng loại trừ #1 cần ít nhất 3 đỉnh khác nhau và phải khép kín.',
    );
  });
});
