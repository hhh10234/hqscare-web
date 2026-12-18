import { ChangeDetectionStrategy, Component } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { OutputContractDetailDto, StagedContractUploadReceipt } from '@api/models';
import { OutputContractsService } from '@app/features/output-contracts/services/output-contracts.service';
import { CompleteContractDialog, CompletionLine } from './complete-contract-dialog';

@Component({
  selector: 'app-complete-contract-dialog-harness',
  template: '',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class CompleteContractDialogHarness extends CompleteContractDialog {
  readonly testing = {
    quantity: this.quantity.bind(this),
    uploads: this.uploads,
    primaryId: this.primaryId,
    uploadError: this.uploadError,
    error: this.error,
    upload: this.upload.bind(this),
    submit: this.submit.bind(this),
  };
}

const contractId = '66666666-6666-4666-8666-666666666666';
const firstId = '11111111-1111-4111-8111-111111111111';
const secondId = '22222222-2222-4222-8222-222222222222';
const lines: CompletionLine[] = [
  {
    contractItemId: '11111111-1111-4111-8111-111111111111',
    label: 'Pomelo',
    unit: 'kg',
    required: 100,
    accepted: 100,
    pending: 0,
  },
  {
    contractItemId: '22222222-2222-4222-8222-222222222222',
    label: 'Mango',
    unit: 'kg',
    required: 50,
    accepted: 60,
    pending: 0,
  },
];

/**
 * Builds a staging receipt for a selected file.
 * @param id - Upload ID.
 * @param name - Original file name.
 * @returns {StagedContractUploadReceipt} Receipt.
 */
function receipt(id: string, name: string): StagedContractUploadReceipt {
  return {
    id,
    originalFileName: name,
    contentType: 'application/pdf',
    fileSize: 1000,
    expiresAt: '2026-11-27T00:00:00Z',
    purpose: 'FinalDeliveryReceipt',
    rowVersion: `ROW-${id}`,
    status: 'Staged',
    targetContractId: contractId,
  };
}

/**
 * Builds a file input change event carrying the given files.
 * @param files - Selected files.
 * @returns {Event} Change event whose target lists the files.
 */
function fileEvent(files: File[]): Event {
  const input = document.createElement('input');
  input.type = 'file';
  Object.defineProperty(input, 'files', { value: files });
  const event = new Event('change');
  Object.defineProperty(event, 'target', { value: input });
  return event;
}

describe('CompleteContractDialog', () => {
  let service: {
    uploadFinalReceipt: ReturnType<typeof vi.fn>;
    completeContract: ReturnType<typeof vi.fn>;
  };
  const completed: OutputContractDetailDto[] = [];

  beforeEach(() => {
    completed.length = 0;
    service = {
      uploadFinalReceipt: vi
        .fn()
        .mockResolvedValueOnce(receipt('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'bien-ban-1.pdf'))
        .mockResolvedValueOnce(receipt('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'bien-ban-2.pdf')),
      completeContract: vi.fn().mockResolvedValue({ id: contractId, status: 'Completed' }),
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: OutputContractsService, useValue: service },
        provideTranslateService(),
      ],
    });
  });

  /**
   * Opens the dialog with the shared lines.
   * @returns {CompleteContractDialogHarness['testing']} Exposed protected members.
   */
  function open(): CompleteContractDialogHarness['testing'] {
    const fixture = TestBed.createComponent(CompleteContractDialogHarness);
    fixture.componentRef.setInput('contractId', contractId);
    fixture.componentRef.setInput('rowVersion', 'AAAAAAAAB9E=');
    fixture.componentRef.setInput('lines', lines);
    fixture.componentInstance.completed.subscribe((detail) => completed.push(detail));
    fixture.componentInstance.visible.set(true);
    fixture.detectChanges();
    return fixture.componentInstance.testing;
  }

  it('prefills each buyer quantity with the accepted quantity capped at the contract quantity', () => {
    const dialog = open();
    expect(dialog.quantity(firstId).value).toBe('100');
    expect(dialog.quantity(secondId).value).toBe('50');
  });

  it('does not submit without a final delivery receipt', async () => {
    const dialog = open();
    await dialog.submit();
    expect(service.completeContract).not.toHaveBeenCalled();
    expect(dialog.uploadError()).toBe('Attach at least one final delivery receipt.');
  });

  it('does not submit a buyer quantity above the accepted quantity', async () => {
    const dialog = open();
    await dialog.upload(
      fileEvent([new File(['%PDF'], 'bien-ban-1.pdf', { type: 'application/pdf' })]),
    );
    dialog.quantity(secondId).setValue('61');
    await dialog.submit();
    expect(dialog.quantity(secondId).hasError('exceedsAccepted')).toBe(true);
    expect(service.completeContract).not.toHaveBeenCalled();
  });

  it('uploads receipts for this contract and completes with the chosen primary document', async () => {
    const dialog = open();
    await dialog.upload(
      fileEvent([
        new File(['%PDF'], 'bien-ban-1.pdf', { type: 'application/pdf' }),
        new File(['%PDF'], 'bien-ban-2.pdf', { type: 'application/pdf' }),
      ]),
    );
    expect(service.uploadFinalReceipt).toHaveBeenCalledWith(expect.any(File), contractId);
    expect(dialog.primaryId()).toBe('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
    dialog.primaryId.set('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
    dialog.quantity(secondId).setValue('55.5');

    await dialog.submit();

    expect(service.completeContract).toHaveBeenCalledWith({
      id: contractId,
      body: expect.objectContaining({
        rowVersion: 'AAAAAAAAB9E=',
        buyerDeliveries: [
          { contractItemId: firstId, quantity: 100 },
          { contractItemId: secondId, quantity: 55.5 },
        ],
        finalUploadIds: [
          'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
          'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
        ],
        primaryFinalUploadId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
        uploadRowVersions: {
          'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa': 'ROW-aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
          'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb': 'ROW-bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
        },
      }),
    });
    expect(completed.map((detail) => detail.status)).toEqual(['Completed']);
  });

  it('shows the server error and stays open when completion is rejected', async () => {
    service.completeContract.mockRejectedValue(
      new HttpErrorResponse({
        status: 409,
        error: { errorCode: 'OutputContract.ContractAlreadyCompleted' },
      }),
    );
    const dialog = open();
    await dialog.upload(
      fileEvent([new File(['%PDF'], 'bien-ban-1.pdf', { type: 'application/pdf' })]),
    );
    await dialog.submit();
    expect(completed).toEqual([]);
    expect(dialog.error()?.key).toBe(
      'This contract is already completed and can no longer change.',
    );
  });

  it('mounts with real template while closed without throwing Unknown contract item and renders inputs when opened', () => {
    const fixture = TestBed.createComponent(CompleteContractDialog);
    fixture.componentRef.setInput('contractId', contractId);
    fixture.componentRef.setInput('rowVersion', 'AAAAAAAAB9E=');
    fixture.componentRef.setInput('lines', lines);

    expect(() => fixture.detectChanges()).not.toThrow();
    const hostEl: unknown = fixture.nativeElement;
    if (!(hostEl instanceof HTMLElement)) throw new Error('Expected HTMLElement');
    expect(hostEl.querySelector(`#buyer-qty-${firstId}`)).toBeNull();

    fixture.componentInstance.visible.set(true);
    fixture.detectChanges();

    const firstInput = hostEl.querySelector(`#buyer-qty-${firstId}`);
    const secondInput = hostEl.querySelector(`#buyer-qty-${secondId}`);
    expect(firstInput).toBeInstanceOf(HTMLInputElement);
    expect(secondInput).toBeInstanceOf(HTMLInputElement);
    if (firstInput instanceof HTMLInputElement && secondInput instanceof HTMLInputElement) {
      expect(firstInput.value).toBe('100');
      expect(secondInput.value).toBe('50');
    }
    expect(hostEl.textContent).not.toContain('Above the contract quantity');

    if (!(secondInput instanceof HTMLInputElement)) throw new Error('Expected input');
    secondInput.value = '60';
    secondInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(hostEl.textContent).toContain(
      'Above the contract quantity. Check that the buyer takes the surplus.',
    );
  });

  it('still throws Unknown contract item when requesting a contractItemId absent from lines', () => {
    const dialog = open();
    expect(() => dialog.quantity('99999999-9999-4999-8999-999999999999')).toThrow(
      'Unknown contract item.',
    );
  });
});
