import { ChangeDetectionStrategy, Component } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import {
  OutputContractDetailResponse as OutputContractDetailDto,
  StagedContractUploadReceipt,
} from '@api/models';
import { OutputContractsService } from '@app/features/supplies/output-contracts/services/output-contracts.service';
import { CompletionLine } from '../complete-contract-dialog/complete-contract-dialog';
import { CloseContractDialog, CloseContractMode } from './close-contract-dialog';

@Component({
  selector: 'app-close-contract-dialog-harness',
  template: '',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class CloseContractDialogHarness extends CloseContractDialog {
  readonly testing = {
    reason: this.reason,
    quantity: this.quantity.bind(this),
    primaryId: this.primaryId,
    error: this.error,
    upload: this.upload.bind(this),
    submit: this.submit.bind(this),
    hasPending: this.hasPending,
  };
}

const contractId = '66666666-6666-4666-8666-666666666666';
const firstId = '11111111-1111-4111-8111-111111111111';
const secondId = '22222222-2222-4222-8222-222222222222';
const uploadId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const lines: CompletionLine[] = [
  { contractItemId: firstId, label: 'Pomelo', unit: 'kg', required: 100, accepted: 60, pending: 0 },
  { contractItemId: secondId, label: 'Mango', unit: 'kg', required: 50, accepted: 50, pending: 0 },
];

/**
 * Builds a staging receipt for a selected file.
 * @param id - Upload ID.
 * @returns {StagedContractUploadReceipt} Receipt.
 */
function receipt(id: string): StagedContractUploadReceipt {
  return {
    id,
    originalFileName: 'bien-ban.pdf',
    contentType: 'application/pdf',
    fileSize: 1000,
    expiresAt: '2026-12-01T00:00:00Z',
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

describe('CloseContractDialog', () => {
  let service: {
    uploadFinalReceipt: ReturnType<typeof vi.fn>;
    closeShortContract: ReturnType<typeof vi.fn>;
    cancelContract: ReturnType<typeof vi.fn>;
  };
  const closed: OutputContractDetailDto[] = [];

  beforeEach(() => {
    closed.length = 0;
    service = {
      uploadFinalReceipt: vi.fn().mockResolvedValue(receipt(uploadId)),
      closeShortContract: vi.fn().mockResolvedValue({ id: contractId, status: 'ClosedShort' }),
      cancelContract: vi.fn().mockResolvedValue({ id: contractId, status: 'Cancelled' }),
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: OutputContractsService, useValue: service },
        provideTranslateService(),
      ],
    });
  });

  /**
   * Opens the dialog in the given mode with the shared lines.
   * @param mode - Close short or cancel.
   * @returns {CloseContractDialogHarness['testing']} Exposed protected members.
   */
  function open(
    mode: CloseContractMode,
    rows: CompletionLine[] = lines,
  ): CloseContractDialogHarness['testing'] {
    const fixture = TestBed.createComponent(CloseContractDialogHarness);
    fixture.componentRef.setInput('mode', mode);
    fixture.componentRef.setInput('contractId', contractId);
    fixture.componentRef.setInput('rowVersion', 'AAAAAAAAB9E=');
    fixture.componentRef.setInput('lines', rows);
    fixture.componentInstance.closed.subscribe((detail) => closed.push(detail));
    fixture.detectChanges();
    fixture.componentInstance.visible.set(true);
    fixture.detectChanges();
    return fixture.componentInstance.testing;
  }

  it('constrains the document group while retaining the full uploaded filename', async () => {
    const name = 'proof-of-final-delivery-'.repeat(10) + '.pdf';
    service.uploadFinalReceipt
      .mockReset()
      .mockResolvedValue({ ...receipt(uploadId), originalFileName: name });
    const fixture = TestBed.createComponent(CloseContractDialog);
    fixture.componentRef.setInput('mode', 'closeShort');
    fixture.componentRef.setInput('contractId', contractId);
    fixture.componentRef.setInput('rowVersion', 'AAAAAAAAB9E=');
    fixture.componentRef.setInput('lines', lines);
    fixture.componentInstance.visible.set(true);
    await fixture.whenStable();
    const host: HTMLElement = fixture.nativeElement;
    const input = host.querySelector<HTMLInputElement>('#close-receipt-input');
    if (!input) throw new Error('Receipt file input is missing');
    Object.defineProperty(input, 'files', {
      value: [new File(['receipt'], name, { type: 'application/pdf' })],
    });
    input.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    const fieldset = host.querySelector('fieldset');
    expect(fieldset?.classList.contains('min-w-0')).toBe(true);
    expect(fieldset?.querySelector('legend')?.textContent).toContain('Primary document');
    const label = fieldset?.querySelector('label');
    expect(label?.textContent).toContain(name);
    expect(label?.querySelector('.truncate')?.getAttribute('title')).toBe(name);
  });

  it('prefills each buyer quantity with the accepted quantity', () => {
    const dialog = open('closeShort');
    expect(dialog.quantity(firstId).value).toBe('60');
    expect(dialog.quantity(secondId).value).toBe('50');
  });

  it('requires a reason of at most 500 characters before sending', async () => {
    const dialog = open('closeShort');
    dialog.reason.setValue('   ');
    await dialog.submit();
    expect(dialog.reason.hasError('required')).toBe(true);
    dialog.reason.setValue('x'.repeat(501));
    await dialog.submit();
    expect(dialog.reason.hasError('maxlength')).toBe(true);
    expect(service.closeShortContract).not.toHaveBeenCalled();
  });

  it('does not send a buyer quantity above the accepted quantity', async () => {
    const dialog = open('closeShort');
    dialog.reason.setValue('Buyer reduced the agreement');
    dialog.quantity(firstId).setValue('61');
    await dialog.submit();
    expect(dialog.quantity(firstId).hasError('exceedsAccepted')).toBe(true);
    expect(service.closeShortContract).not.toHaveBeenCalled();
  });

  it('warns up front and does not send while a lot is still awaiting inspection', async () => {
    const dialog = open(
      'closeShort',
      lines.map((line) => (line.contractItemId === firstId ? { ...line, pending: 20 } : line)),
    );
    expect(dialog.hasPending()).toBe(true);
    dialog.reason.setValue('Buyer reduced the agreement');
    await dialog.submit();
    expect(service.closeShortContract).not.toHaveBeenCalled();
  });

  it('closes short without documents', async () => {
    const dialog = open('closeShort');
    dialog.reason.setValue('  Buyer reduced the agreement  ');
    dialog.quantity(firstId).setValue('0');

    await dialog.submit();

    expect(service.closeShortContract).toHaveBeenCalledWith({
      id: contractId,
      body: expect.objectContaining({
        rowVersion: 'AAAAAAAAB9E=',
        reason: 'Buyer reduced the agreement',
        buyerDeliveries: [
          { contractItemId: firstId, quantity: 0 },
          { contractItemId: secondId, quantity: 50 },
        ],
        finalUploadIds: [],
        primaryFinalUploadId: null,
        uploadRowVersions: {},
      }),
    });
    expect(closed.map((detail) => detail.status)).toEqual(['ClosedShort']);
  });

  it('closes short with an uploaded receipt as primary document', async () => {
    const dialog = open('closeShort');
    dialog.reason.setValue('Orchards cannot supply the rest');
    await dialog.upload(
      fileEvent([new File(['%PDF'], 'bien-ban.pdf', { type: 'application/pdf' })]),
    );
    expect(service.uploadFinalReceipt).toHaveBeenCalledWith(expect.any(File), contractId);
    expect(dialog.primaryId()).toBe(uploadId);

    await dialog.submit();

    expect(service.closeShortContract).toHaveBeenCalledWith({
      id: contractId,
      body: expect.objectContaining({
        finalUploadIds: [uploadId],
        primaryFinalUploadId: uploadId,
        uploadRowVersions: { [uploadId]: `ROW-${uploadId}` },
      }),
    });
  });

  it('cancels with the reason only', async () => {
    const dialog = open('cancel');
    dialog.reason.setValue('The buyer withdrew');

    await dialog.submit();

    expect(service.cancelContract).toHaveBeenCalledWith({
      id: contractId,
      body: { rowVersion: 'AAAAAAAAB9E=', reason: 'The buyer withdrew' },
    });
    expect(service.closeShortContract).not.toHaveBeenCalled();
    expect(closed.map((detail) => detail.status)).toEqual(['Cancelled']);
  });

  it('shows the server error and stays open when cancelling is rejected', async () => {
    service.cancelContract.mockRejectedValue(
      new HttpErrorResponse({
        status: 409,
        error: { errorCode: 'OutputContract.ContractHasDeliveryLots' },
      }),
    );
    const dialog = open('cancel');
    dialog.reason.setValue('The buyer withdrew');

    await dialog.submit();

    expect(closed).toEqual([]);
    expect(dialog.error()?.key).toBe(
      'This contract already has delivery lots. Close it short instead of cancelling.',
    );
  });
});
