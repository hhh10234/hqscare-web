import { By } from '@angular/platform-browser';
import { Dialog } from 'primeng/dialog';
import { HttpErrorResponse } from '@angular/common/http';
import { LanguageService } from '@core/i18n/language.service';
import { MessageService } from 'primeng/api';
import { of } from 'rxjs';
import { ChangeDetectionStrategy, Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import {
  OutputContractDetailResponse as OutputContractDetailDto,
  OutputContractItemResponse as OutputContractItemDto,
} from '@api/models';
import { OutputContractsService } from '@app/features/supplies/output-contracts/services/output-contracts.service';
import { HandledHttpError } from '@core/http/utils/http-error.util';
import { SessionDiscardedError } from '@core/auth/utils/auth-errors.util';
import { AmendContractDialog } from './amend-contract-dialog';

@Component({
  selector: 'app-amend-contract-dialog-harness',
  template: '',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class AmendContractDialogHarness extends AmendContractDialog {
  readonly testing = {
    form: this.form,
    inUse: this.inUse,
    locked: this.locked.bind(this),
    removeItem: this.removeItem.bind(this),
    save: this.save.bind(this),
  };
}

const contractId = '66666666-6666-4666-8666-666666666666';
const usedId = '11111111-1111-4111-8111-111111111111';
const freeId = '22222222-2222-4222-8222-222222222222';

/**
 * Builds a contract item.
 * @param id - Item ID.
 * @param required - Required quantity.
 * @returns {OutputContractItemDto} Item.
 */
function item(id: string, required: number): OutputContractItemDto {
  return {
    id,
    fruitTypeId: 'f0000000-0000-4000-8000-00000000000f',
    varietyId: null,
    unitId: 'u0000000-0000-4000-8000-00000000000a',
    qualityCriteria: 'Grade A',
    requiredQuantity: required,
    agreedUnitPrice: 50000,
    deliveryDeadline: '2099-12-31',
    quantityDeliveredToBuyer: 0,
    tolerancePercent: 0,
    deliveryTranches: [],
  };
}

const contract: OutputContractDetailDto = {
  id: contractId,
  contractCode: 'HD-01',
  buyerName: 'Buyer A',
  signingDate: '2026-11-01',
  expiryDate: '2099-12-31',
  notes: null,
  status: 'Open',
  rowVersion: 'AAAAAAAAB9E=',
  items: [item(usedId, 100), item(freeId, 20)],
};
const page = <T>(items: T[]) => ({ items, metadata: { hasNextPage: false } });

describe('AmendContractDialog', () => {
  let service: Record<string, ReturnType<typeof vi.fn>>;

  beforeEach(() => {
    service = {
      listSupplyRequests: vi
        .fn()
        .mockResolvedValue(
          page([{ outputContractId: contractId, items: [{ contractItemId: usedId }] }]),
        ),
      listSupplementaryRequests: vi.fn().mockResolvedValue(page([])),
      amendContract: vi.fn().mockResolvedValue(contract),
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: OutputContractsService, useValue: service },
        provideTranslateService(),
        MessageService,
        {
          provide: LanguageService,
          useValue: {
            waitForSettlement: () => of({ status: 'target-success', lang: 'en', requestId: 1 }),
          },
        },
      ],
    });
  });

  /**
   * Opens the dialog for the shared contract with 80 accepted on the used item.
   * @returns {Promise<AmendContractDialogHarness['testing']>} Exposed protected members.
   */
  async function open(): Promise<AmendContractDialogHarness['testing']> {
    const fixture = TestBed.createComponent(AmendContractDialogHarness);
    fixture.componentRef.setInput('contract', contract);
    fixture.componentRef.setInput('lookups', {
      units: [],
      fruitTypes: [],
      varieties: [],
      orchards: [],
    });
    fixture.componentRef.setInput('accepted', { [usedId]: 80 });
    fixture.componentInstance.visible.set(true);
    fixture.detectChanges();
    const dialog = fixture.componentInstance.testing;
    await vi.waitFor(() => expect(dialog.inUse().has(usedId)).toBe(true));
    return dialog;
  }

  it('locks the product of an item used by a supply request and keeps it on the contract', async () => {
    const dialog = await open();
    const used = dialog.form.controls.items.at(0);
    expect(dialog.locked(used)).toBe(true);
    expect(used.controls.fruitTypeId.disabled).toBe(true);
    expect(used.controls.unitId.disabled).toBe(true);
    dialog.removeItem(0);
    expect(dialog.form.controls.items.length).toBe(2);
  });

  it('does not allow a required quantity below the accepted quantity (MSG-96)', async () => {
    const dialog = await open();
    dialog.form.controls.items.at(0).controls.requiredQuantity.setValue('79');
    dialog.form.controls.reason.setValue('Buyer reduced');
    await dialog.save();
    expect(
      dialog.form.controls.items.at(0).controls.requiredQuantity.hasError('belowAccepted'),
    ).toBe(true);
    expect(service['amendContract']).not.toHaveBeenCalled();
  });

  it('keeps the amendment open on pending Escape and retains the draft with one safe conflict toast', async () => {
    let rejectSave: (error: unknown) => void = () => undefined;
    service['amendContract']?.mockReturnValueOnce(
      new Promise<OutputContractDetailDto>((_resolve, reject) => {
        rejectSave = reject;
      }),
    );
    const messages = vi.spyOn(TestBed.inject(MessageService), 'add');
    const fixture = TestBed.createComponent(AmendContractDialog);
    fixture.componentRef.setInput('contract', contract);
    fixture.componentRef.setInput('lookups', {
      units: [],
      fruitTypes: [],
      varieties: [],
      orchards: [],
    });
    fixture.componentRef.setInput('accepted', { [usedId]: 80 });
    fixture.componentInstance.visible.set(true);
    await fixture.whenStable();
    const host: HTMLElement = fixture.nativeElement;
    const reason = host.querySelector<HTMLTextAreaElement>('#amend-reason');
    if (!reason) throw new Error('Amendment reason is missing');
    reason.value = 'Keep this buyer change';
    reason.dispatchEvent(new Event('input', { bubbles: true }));
    const submission = fixture.componentInstance['save']();
    await fixture.whenStable();
    expect(service['amendContract']).toHaveBeenCalledOnce();

    document.body.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
    );
    await fixture.whenStable();
    expect(host.querySelector('[role="dialog"]')).not.toBeNull();
    expect(fixture.debugElement.query(By.directive(Dialog)).injector.get(Dialog).visible).toBe(
      true,
    );
    expect(host.querySelector('#amend-reason')).toBe(reason);
    expect(reason.value).toBe('Keep this buyer change');

    rejectSave(
      new HttpErrorResponse({
        status: 409,
        error: {
          errorCode: 'Common.ConcurrencyConflict',
          detail: 'raw detail',
          traceId: 'raw trace',
        },
      }),
    );
    await submission;
    await fixture.whenStable();
    expect(messages.mock.calls).toEqual([[{ severity: 'error', summary: 'Data conflict.' }]]);
    expect(host.textContent).toContain('Your draft has been kept');
    expect(host.textContent).not.toContain('raw trace');
    expect(reason.value).toBe('Keep this buyer change');

    reason.addEventListener('keydown', (event) => event.preventDefault(), { once: true });
    reason.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
    );
    expect(fixture.componentInstance.visible()).toBe(true);
    document.body.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
    );
    expect(fixture.componentInstance.visible()).toBe(false);
  });

  it('sends the amendment with the removed item and the mandatory reason', async () => {
    const dialog = await open();
    dialog.removeItem(1);
    dialog.form.controls.items.at(0).controls.requiredQuantity.setValue('120');
    await dialog.save();
    expect(service['amendContract']).not.toHaveBeenCalled();
    dialog.form.controls.reason.setValue(' Buyer raised the order ');
    await dialog.save();
    const call = service['amendContract']?.mock.calls[0]?.[0];
    expect(call.id).toBe(contractId);
    expect(call.body).toEqual(
      expect.objectContaining({
        rowVersion: contract.rowVersion,
        reason: 'Buyer raised the order',
        removedItemIds: [freeId],
        appendixUploadId: null,
        uploadRowVersions: {},
      }),
    );
    expect(call.body.items).toEqual([
      expect.objectContaining({
        id: usedId,
        requiredQuantity: 120,
        unitId: contract.items?.[0]?.unitId,
      }),
    ]);
  });

  /**
   * Opens the rendered dialog and enters a valid reason.
   * @returns {Promise<ComponentFixture<AmendContractDialog>>} The rendered dialog fixture.
   */
  async function openForm(): Promise<ComponentFixture<AmendContractDialog>> {
    const fixture = TestBed.createComponent(AmendContractDialog);
    fixture.componentRef.setInput('contract', contract);
    fixture.componentRef.setInput('lookups', {
      units: [],
      fruitTypes: [],
      varieties: [],
      orchards: [],
    });
    fixture.componentRef.setInput('accepted', { [usedId]: 80 });
    fixture.componentInstance.visible.set(true);
    await fixture.whenStable();
    const host: HTMLElement = fixture.nativeElement;
    editField(host, '#amend-reason', 'Buyer requested a change');
    return fixture;
  }

  /**
   * Edits a rendered text field through its native value accessor.
   * @param host - Fixture host containing the form.
   * @param selector - Exact selector for the text field.
   * @param value - New field value.
   */
  function editField(host: HTMLElement, selector: string, value: string): void {
    const field = host.querySelector<HTMLInputElement | HTMLTextAreaElement>(selector);
    if (!field) throw new Error(`Missing amendment field: ${selector}`);
    field.value = value;
    field.dispatchEvent(new Event('input', { bubbles: true }));
  }

  /**
   * Submits the real form through Angular's submit listener.
   * @param fixture - The rendered dialog fixture.
   * @returns {Promise<void>} Completion of Angular synchronization.
   */
  async function submitForm(fixture: ComponentFixture<AmendContractDialog>): Promise<void> {
    const host: HTMLElement = fixture.nativeElement;
    const form = host.querySelector('form');
    if (!form) throw new Error('Missing amendment form');
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await fixture.whenStable();
  }

  /**
   * Creates a validation response with safe codes and raw sentinels.
   * @param paths - Exact validation paths returned by the server.
   * @returns {HttpErrorResponse} The mock validation failure.
   */
  function validationFailure(...paths: string[]): HttpErrorResponse {
    return new HttpErrorResponse({
      status: 400,
      error: {
        errorCode: 'Common.ValidationFailed',
        detail: 'raw server detail',
        traceId: 'raw validation trace',
        validationErrors: paths.map((field) => ({
          field,
          code: 'Common.InvalidInput',
          message: 'raw field message',
        })),
      },
    });
  }

  it.each([
    ['', 'Invalid input data.'],
    ['items[9].qualityCriteria', 'Submitted data is invalid.'],
    ['items[1].id', 'Submitted data is invalid.'],
    ['items[0].unitId', 'Submitted data is invalid.'],
    ['items[1]', 'Submitted data is invalid.'],
  ])('projects editable fields and toasts once for the unmapped path %j', async (path, summary) => {
    service['amendContract']?.mockRejectedValueOnce(
      validationFailure('buyerName', 'items[1].requiredQuantity', path),
    );
    const messages = vi.spyOn(TestBed.inject(MessageService), 'add');
    const fixture = await openForm();
    const host: HTMLElement = fixture.nativeElement;
    await submitForm(fixture);

    expect(host.querySelector('#amend-buyer-server-error')?.textContent).toContain(
      'Invalid input data.',
    );
    expect(host.querySelector('#amend-qty-1-server-error')?.textContent).toContain(
      'Invalid input data.',
    );
    expect(host.querySelector('#amend-qty-1')?.getAttribute('aria-describedby')).toBe(
      'amend-qty-1-server-error',
    );
    expect(host.querySelector('#amend-qty-0-server-error')).toBeNull();
    expect(host.textContent).not.toMatch(
      /raw server detail|raw validation trace|raw field message/,
    );
    expect(messages.mock.calls).toEqual([[{ severity: 'error', summary }]]);

    editField(host, '#amend-buyer', 'Corrected buyer');
    await fixture.whenStable();
    expect(host.querySelector('#amend-buyer-server-error')).toBeNull();
    expect(host.querySelector('#amend-buyer')?.getAttribute('aria-describedby')).toBeNull();
    expect(host.querySelector('#amend-qty-1-server-error')).not.toBeNull();

    editField(host, '#amend-buyer', '');
    await submitForm(fixture);
    expect(host.textContent).toContain('Enter the buyer name (at most 200 characters).');
    expect(host.querySelector('#amend-qty-1-server-error')).not.toBeNull();
    expect(service['amendContract']).toHaveBeenCalledOnce();
    expect(messages).toHaveBeenCalledOnce();
  });

  it('keeps mapped-only validation inline and clears it on reopening', async () => {
    service['amendContract']?.mockRejectedValueOnce(validationFailure('items[0].requiredQuantity'));
    const messages = vi.spyOn(TestBed.inject(MessageService), 'add');
    const fixture = await openForm();
    const host: HTMLElement = fixture.nativeElement;
    await submitForm(fixture);
    expect(host.querySelector('#amend-qty-0-server-error')).not.toBeNull();
    expect(messages).not.toHaveBeenCalled();

    fixture.componentInstance.visible.set(false);
    await fixture.whenStable();
    fixture.componentInstance.visible.set(true);
    await fixture.whenStable();
    expect(host.querySelector('#amend-qty-0-server-error')).toBeNull();
  });

  it('drops late validation after an edit even when the submitted value is restored', async () => {
    let rejectSave: (error: unknown) => void = () => undefined;
    service['amendContract']?.mockReturnValueOnce(
      new Promise<OutputContractDetailDto>((_resolve, reject) => {
        rejectSave = reject;
      }),
    );
    const messages = vi.spyOn(TestBed.inject(MessageService), 'add');
    const fixture = await openForm();
    const host: HTMLElement = fixture.nativeElement;
    await submitForm(fixture);
    expect(service['amendContract']).toHaveBeenCalledOnce();

    editField(host, '#amend-qty-1', '21');
    editField(host, '#amend-qty-1', '20');
    rejectSave(validationFailure('items[1].requiredQuantity', 'items[8].qualityCriteria'));
    await fixture.whenStable();
    expect(host.querySelector('#amend-qty-1-server-error')).toBeNull();
    expect(messages).not.toHaveBeenCalled();
    await submitForm(fixture);
    expect(service['amendContract']).toHaveBeenCalledTimes(2);
  });

  it('drops validation after the mutation scope loses the session', async () => {
    const scope = vi.fn().mockReturnValue(true);
    service['captureMutationScope'] = vi.fn().mockReturnValue(scope);
    service['amendContract']?.mockImplementationOnce(async () => {
      scope.mockReturnValue(false);
      throw validationFailure('buyerName', '');
    });
    const messages = vi.spyOn(TestBed.inject(MessageService), 'add');
    const fixture = await openForm();
    const host: HTMLElement = fixture.nativeElement;
    await submitForm(fixture);
    expect(service['amendContract']).toHaveBeenCalledOnce();
    expect(host.querySelector('#amend-buyer-server-error')).toBeNull();
    expect(messages).not.toHaveBeenCalled();
  });

  it.each([
    [400, 'The request could not be completed. Please try again.'],
    [500, 'The request could not be completed. Please try again.'],
    [409, 'Data conflict.'],
  ])('shows one ordinary HTTP %i toast without a recovery banner', async (status, summary) => {
    service['amendContract']?.mockRejectedValueOnce(new HttpErrorResponse({ status }));
    const messages = vi.spyOn(TestBed.inject(MessageService), 'add');
    const fixture = await openForm();
    const host: HTMLElement = fixture.nativeElement;
    await submitForm(fixture);
    expect(messages.mock.calls).toEqual([[{ severity: 'error', summary }]]);
    expect(host.textContent).not.toContain('Your draft has been kept');
    expect(host.querySelector<HTMLTextAreaElement>('#amend-reason')?.value).toBe(
      'Buyer requested a change',
    );
    expect(fixture.componentInstance.visible()).toBe(true);
  });

  it.each([new HandledHttpError({ status: 409 }), new SessionDiscardedError()])(
    'does not notify again for %s',
    async (failure) => {
      service['amendContract']?.mockRejectedValueOnce(failure);
      const messages = vi.spyOn(TestBed.inject(MessageService), 'add');
      const fixture = await openForm();
      const host: HTMLElement = fixture.nativeElement;
      await submitForm(fixture);
      expect(service['amendContract']).toHaveBeenCalledOnce();
      expect(messages).not.toHaveBeenCalled();
      expect(host.textContent).not.toContain('Your draft has been kept');
      expect(fixture.componentInstance.visible()).toBe(true);
    },
  );

  it('leaves an idle amendment open when Escape comes from a separate control', async () => {
    const fixture = await openForm();
    const outside = document.createElement('button');
    document.body.append(outside);
    try {
      outside.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
      );
      await fixture.whenStable();
      expect(fixture.componentInstance.visible()).toBe(true);
    } finally {
      outside.remove();
    }
  });
});
