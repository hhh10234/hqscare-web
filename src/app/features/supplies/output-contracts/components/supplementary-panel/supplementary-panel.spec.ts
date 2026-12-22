import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { LanguageService } from '@core/i18n/language.service';
import { provideTranslateService } from '@ngx-translate/core';
import { MessageService } from 'primeng/api';
import { of } from 'rxjs';
import { OutputContractsService } from '@app/features/supplies/output-contracts/services/output-contracts.service';
import { SupplementaryPanel } from './supplementary-panel';

describe('SupplementaryPanel modal result', () => {
  it('keeps recipient validation and emits one error toast for a rejected draft', async () => {
    const create = vi
      .fn()
      .mockRejectedValue(
        new HttpErrorResponse({ status: 404, error: { traceId: 'supplementary-trace' } }),
      );
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        MessageService,
        {
          provide: LanguageService,
          useValue: {
            waitForSettlement: () => of({ status: 'target-success', lang: 'en', requestId: 1 }),
          },
        },
        {
          provide: OutputContractsService,
          useValue: {
            listSupplementaryRequests: vi.fn().mockResolvedValue({
              items: [],
              metadata: { hasNextPage: false },
            }),
            createSupplementaryRequests: create,
          },
        },
      ],
    });
    const add = vi.spyOn(TestBed.inject(MessageService), 'add');
    const fixture = TestBed.createComponent(SupplementaryPanel);
    fixture.componentRef.setInput('context', {
      contractId: 'contract-1',
      open: true,
      items: [],
      lookups: { units: [], fruitTypes: [], varieties: [], orchards: [] },
    });
    await fixture.whenStable();
    const panel = fixture.componentInstance;
    panel['open']('item-1');
    panel['form'].patchValue({
      deliveryDeadline: new Date(2099, 0, 1),
      responseInformation: 'Call the cooperative',
    });
    const recipients = panel['form'].controls.recipients;
    recipients.at(0).setValue({ memberOrchardId: 'orchard-1', additionalQuantity: '2' });
    panel['addRecipient']();
    recipients.at(1).setValue({ memberOrchardId: 'orchard-1', additionalQuantity: '3' });

    await panel['save']();
    expect(create).not.toHaveBeenCalled();
    expect(add).not.toHaveBeenCalled();

    recipients.at(1).controls.memberOrchardId.setValue('orchard-2');
    await panel['save']();

    expect(create).toHaveBeenCalledTimes(1);
    expect(add).toHaveBeenCalledExactlyOnceWith({
      severity: 'error',
      summary: 'Requested resource not found.',
    });
    expect(panel['target']()).toBe('item-1');
    expect(recipients.at(1).controls.additionalQuantity.value).toBe('3');
  });
});
