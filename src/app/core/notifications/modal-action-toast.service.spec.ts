import { TestBed } from '@angular/core/testing';
import { TranslateService } from '@ngx-translate/core';
import { MessageService } from 'primeng/api';
import { Subject } from 'rxjs';
import type { MockInstance } from 'vitest';

import { LanguageService } from '@core/i18n/language.service';
import { SettlementState } from '@core/i18n/models/language.model';
import { ModalActionToastService } from './modal-action-toast.service';

describe('ModalActionToastService', () => {
  let service: ModalActionToastService;
  let settlement: Subject<SettlementState>;
  let add: MockInstance<MessageService['add']>;
  const waitForSettlement = vi.fn<LanguageService['waitForSettlement']>();
  const ready: SettlementState = { status: 'target-success', lang: 'vi', requestId: 1 };

  beforeEach(() => {
    settlement = new Subject<SettlementState>();
    waitForSettlement.mockReset().mockReturnValue(settlement);
    TestBed.configureTestingModule({
      providers: [
        MessageService,
        { provide: LanguageService, useValue: { waitForSettlement } },
        {
          provide: TranslateService,
          useValue: {
            instant: (key: string, params?: Record<string, unknown>) =>
              key === 'Trace ID: {{traceId}}' ? `Mã tra cứu: ${params?.['traceId']}` : key,
          },
        },
      ],
    });
    service = TestBed.inject(ModalActionToastService);
    add = vi.spyOn(TestBed.inject(MessageService), 'add');
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('publishes once after settlement without publishing diagnostic metadata', () => {
    service.show({ key: 'Could not save.', traceId: 'fixture-1', owns: () => true });
    expect(add).not.toHaveBeenCalled();
    settlement.next(ready);
    settlement.next(ready);
    expect(add).toHaveBeenCalledExactlyOnceWith({
      severity: 'error',
      summary: 'Could not save.',
    });
  });

  it('uses the caller instance when provided', () => {
    const messages = new MessageService();
    const localAdd = vi.spyOn(messages, 'add');
    service.show({ key: 'Saved.', owns: () => true, messages, severity: 'success' });
    settlement.next(ready);
    expect(add).not.toHaveBeenCalled();
    expect(localAdd).toHaveBeenCalledExactlyOnceWith({
      severity: 'success',
      summary: 'Saved.',
    });
  });

  it('drops a result when ownership changes while waiting', () => {
    let owns = true;
    service.show({ key: 'Could not save.', owns: () => owns });
    owns = false;
    settlement.next(ready);
    expect(add).not.toHaveBeenCalled();
  });

  it('stays silent if both dictionaries fail', () => {
    service.show({ key: 'Could not save.', owns: () => true });
    settlement.next({ ...ready, status: 'all-failed' });
    expect(add).not.toHaveBeenCalled();
  });

  it('skips settlement when ownership is already lost', () => {
    service.show({ key: 'Could not save.', owns: () => false });
    expect(waitForSettlement).not.toHaveBeenCalled();
    expect(add).not.toHaveBeenCalled();
  });

  it('passes summary parameters to translation without adding a detail', () => {
    const instant = vi.spyOn(TestBed.inject(TranslateService), 'instant');
    instant.mockReturnValueOnce('Đã lưu Táo.');
    const key = 'Saved {{name}}.';
    const params = { name: 'Táo' };
    service.show({ key, params, owns: () => true, severity: 'success' });
    settlement.next(ready);
    expect(instant).toHaveBeenCalledExactlyOnceWith(key, params);
    expect(add).toHaveBeenCalledExactlyOnceWith({
      severity: 'success',
      summary: 'Đã lưu Táo.',
    });
  });

  it('falls back to the summary key when translation is empty', () => {
    vi.spyOn(TestBed.inject(TranslateService), 'instant').mockReturnValueOnce('');
    service.show({ key: 'Could not save.', owns: () => true });
    settlement.next(ready);
    expect(add).toHaveBeenCalledExactlyOnceWith({
      severity: 'error',
      summary: 'Could not save.',
    });
  });

  it('stays silent when the settlement observable errors', () => {
    service.show({ key: 'Could not save.', owns: () => true });
    settlement.error(new Error('Settlement failed.'));
    expect(add).not.toHaveBeenCalled();
  });

  it('drops settlement arriving after the three-second deadline', () => {
    vi.useFakeTimers();
    service.show({ key: 'Could not save.', owns: () => true });
    vi.advanceTimersByTime(2999);
    expect(settlement.observed).toBe(true);
    vi.advanceTimersByTime(1);
    expect(settlement.observed).toBe(false);
    settlement.next(ready);
    expect(add).not.toHaveBeenCalled();
  });
});
