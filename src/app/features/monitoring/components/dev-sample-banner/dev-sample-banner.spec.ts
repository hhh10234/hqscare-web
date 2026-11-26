import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  MissingTranslationHandler,
  MissingTranslationHandlerParams,
  provideTranslateService,
} from '@ngx-translate/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MonitoringDevSampleService } from '@app/features/monitoring/services/monitoring-dev-sample.service';
import { DevSampleBanner } from './dev-sample-banner';

class TestMissingTranslationHandler implements MissingTranslationHandler {
  /**
   * Fallback handler returning the translation key when a translation is missing.
   *
   * @param {MissingTranslationHandlerParams} params - Translation lookup parameters.
   * @returns {string} The raw translation key.
   */
  handle(params: MissingTranslationHandlerParams): string {
    return params.key;
  }
}

describe('DevSampleBanner', () => {
  let fixture: ComponentFixture<DevSampleBanner>;
  let component: DevSampleBanner;

  const isSampleModeActiveSignal = signal<boolean>(false);

  const mockDevSampleService = {
    isDev: true,
    isSampleModeActive: isSampleModeActiveSignal,
    toggleSampleMode: vi.fn(),
    disableSampleMode: vi.fn(),
  };

  beforeEach(async () => {
    isSampleModeActiveSignal.set(false);
    vi.clearAllMocks();

    await TestBed.configureTestingModule({
      imports: [DevSampleBanner],
      providers: [
        provideTranslateService({
          missingTranslationHandler: {
            provide: MissingTranslationHandler,
            useClass: TestMissingTranslationHandler,
          },
        }),
        { provide: MonitoringDevSampleService, useValue: mockDevSampleService },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(DevSampleBanner);
    component = fixture.componentInstance;
  });

  it('renders preview trigger button when sample mode is inactive', () => {
    expect(component).toBeTruthy();
    fixture.detectChanges();

    const compiled = fixture.nativeElement;
    expect(compiled.querySelector('.data-sample-trigger')).toBeTruthy();
    expect(compiled.querySelector('.data-sample-active-banner')).toBeFalsy();
  });

  it('renders active sample mode banner when sample mode is active', () => {
    isSampleModeActiveSignal.set(true);
    fixture.detectChanges();

    const compiled = fixture.nativeElement;
    expect(compiled.querySelector('.data-sample-active-banner')).toBeTruthy();
    expect(compiled.textContent).toContain('DEV-ONLY SAMPLE MODE');
  });

  it('triggers toggleSampleMode on clicking trigger button', () => {
    fixture.detectChanges();

    const triggerBtn = fixture.nativeElement.querySelector('.data-sample-trigger button');
    expect(triggerBtn).toBeTruthy();
    triggerBtn?.click();

    expect(mockDevSampleService.toggleSampleMode).toHaveBeenCalled();
  });

  it('triggers disableSampleMode on clicking exit button', () => {
    isSampleModeActiveSignal.set(true);
    fixture.detectChanges();

    const exitBtn = fixture.nativeElement.querySelector('.data-exit-sample-btn');
    expect(exitBtn).toBeTruthy();
    exitBtn?.click();

    expect(mockDevSampleService.disableSampleMode).toHaveBeenCalled();
  });
});
