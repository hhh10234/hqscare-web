import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { StagedContractUploadReceipt } from '@api/models';
import { ModalActionToastService } from '@core/notifications/modal-action-toast.service';
import { OutputContractsService } from '@app/features/supplies/output-contracts/services/output-contracts.service';
import { RemovableDocument, RemoveDocumentDialog } from './remove-document-dialog';

const receipt: StagedContractUploadReceipt = {
  id: 'upload',
  purpose: 'Commercial',
  targetContractId: null,
  originalFileName: 'right.pdf',
  contentType: 'application/pdf',
  fileSize: 10,
  expiresAt: '2026-12-25T00:00:00Z',
  status: 'Staged',
  rowVersion: 'AAAAAAAAB9E=',
};
const document: RemovableDocument = {
  attachmentId: 'attachment',
  fileName: 'wrong.pdf',
  kind: 'Commercial',
};

describe('RemoveDocumentDialog', () => {
  const toast = vi.fn();
  const service = {
    removeDocument: vi.fn<OutputContractsService['removeDocument']>(),
    uploadCommercialDocument: vi.fn<OutputContractsService['uploadCommercialDocument']>(),
    uploadAmendmentAppendix: vi.fn<OutputContractsService['uploadAmendmentAppendix']>(),
    uploadShipmentDocument: vi.fn<OutputContractsService['uploadShipmentDocument']>(),
  };

  beforeEach(() => {
    vi.resetAllMocks();
    service.removeDocument.mockResolvedValue(undefined);
    service.uploadCommercialDocument.mockResolvedValue(receipt);
    service.uploadAmendmentAppendix.mockResolvedValue(receipt);
    service.uploadShipmentDocument.mockResolvedValue(receipt);
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService({ lang: 'en' }),
        { provide: OutputContractsService, useValue: service },
        { provide: ModalActionToastService, useValue: { show: toast } },
      ],
    });
  });

  /**
   * Opens the dialog for a document.
   * @param kind - Kind of the document.
   * @returns {Promise<ComponentFixture<RemoveDocumentDialog>>} Stable fixture.
   */
  async function open(
    kind: RemovableDocument['kind'] = 'Commercial',
  ): Promise<ComponentFixture<RemoveDocumentDialog>> {
    const fixture = TestBed.createComponent(RemoveDocumentDialog);
    fixture.componentRef.setInput('contractId', 'contract');
    fixture.componentRef.setInput('document', { ...document, kind });
    await fixture.whenStable();
    return fixture;
  }

  /**
   * Picks a file the way the browser does.
   * @param dialog - Open dialog.
   * @param file - Selected file.
   * @returns {Promise<void>} Completion of the upload.
   */
  async function pick(dialog: RemoveDocumentDialog, file: File): Promise<void> {
    const input = globalThis.document.createElement('input');
    input.type = 'file';
    Object.defineProperty(input, 'files', { value: [file] });
    const event = new Event('change');
    Object.defineProperty(event, 'target', { value: input });
    await dialog['upload'](event);
  }

  it('sends the form through Angular, not through the browser', async () => {
    const fixture = await open();
    const form = globalThis.document.querySelector('form');
    const event = new Event('submit', { cancelable: true, bubbles: true });
    form?.dispatchEvent(event);
    await fixture.whenStable();
    expect(event.defaultPrevented).toBe(true);
    expect(globalThis.document.body.textContent).toContain(
      'Enter a reason of at most 500 characters.',
    );
    expect(service.removeDocument).not.toHaveBeenCalled();
  });

  it('needs a reason, then takes the document out', async () => {
    const dialog = (await open()).componentInstance;
    const changed = vi.fn();
    dialog.changed.subscribe(changed);
    dialog['form'].controls.reason.setValue('   ');
    await dialog['submit']();
    expect(service.removeDocument).not.toHaveBeenCalled();
    dialog['form'].controls.reason.setValue(' Wrong buyer ');
    await dialog['submit']();
    expect(service.removeDocument).toHaveBeenCalledWith({
      id: 'contract',
      attachmentId: 'attachment',
      body: {
        reason: 'Wrong buyer',
        replacementUploadId: null,
        replacementUploadRowVersion: null,
      },
    });
    expect(dialog.document()).toBeNull();
    expect(changed).toHaveBeenCalledTimes(1);
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ key: 'Document taken out.' }));
  });

  it.each([
    ['Commercial', service.uploadCommercialDocument],
    ['Amendment', service.uploadAmendmentAppendix],
    ['BuyerShipment', service.uploadShipmentDocument],
  ] as const)('puts the right file in the place of a %s document', async (kind, upload) => {
    const dialog = (await open(kind)).componentInstance;
    await pick(dialog, new File(['%PDF'], 'right.pdf', { type: 'application/pdf' }));
    expect(upload).toHaveBeenCalledTimes(1);
    dialog['form'].controls.reason.setValue('Wrong file');
    await dialog['submit']();
    expect(service.removeDocument.mock.lastCall?.[0].body).toEqual({
      reason: 'Wrong file',
      replacementUploadId: 'upload',
      replacementUploadRowVersion: receipt.rowVersion,
    });
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ key: 'Document replaced.' }));
  });

  it('does not upload an empty file', async () => {
    const dialog = (await open()).componentInstance;
    await pick(dialog, new File([], 'empty.pdf'));
    expect(service.uploadCommercialDocument).not.toHaveBeenCalled();
    expect(dialog['uploadError']()).toBe('Each document must be between 1 byte and 10 MB.');
  });

  it('keeps the dialog open and refreshes the list when someone else was faster', async () => {
    service.removeDocument.mockRejectedValue(
      new HttpErrorResponse({
        status: 409,
        error: { errorCode: 'Attachment.AlreadyRemoved', status: 409 },
      }),
    );
    const dialog = (await open()).componentInstance;
    const changed = vi.fn();
    dialog.changed.subscribe(changed);
    dialog['form'].controls.reason.setValue('Wrong file');
    await dialog['submit']();
    expect(dialog['error']()?.key).toBe('This file was already taken out.');
    expect(dialog.document()).not.toBeNull();
    expect(changed).toHaveBeenCalledTimes(1);
  });
});
