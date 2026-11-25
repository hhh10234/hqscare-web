import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { MonitoringDevSampleService } from './monitoring-dev-sample.service';

describe('MonitoringDevSampleService', () => {
  let service: MonitoringDevSampleService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [MonitoringDevSampleService],
    });
    service = TestBed.inject(MonitoringDevSampleService);
    service.disableSampleMode();
  });

  it('initializes with sample mode disabled', () => {
    expect(service.isSampleModeActive()).toBe(false);
  });

  it('enables and disables sample mode', () => {
    service.enableSampleMode();
    if (service.isDev) {
      expect(service.isSampleModeActive()).toBe(true);
    }

    service.disableSampleMode();
    expect(service.isSampleModeActive()).toBe(false);
  });

  it('toggles sample mode correctly', () => {
    if (service.isDev) {
      service.toggleSampleMode();
      expect(service.isSampleModeActive()).toBe(true);

      service.toggleSampleMode();
      expect(service.isSampleModeActive()).toBe(false);
    }
  });
});
