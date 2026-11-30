import { ChangeDetectionStrategy, Component } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { AttachmentMetadataDto } from '@api/models';
import { OutputContractsService } from '@app/features/output-contracts/services/output-contracts.service';
import { ContractContext } from '@app/features/output-contracts/models/contract-context.model';
import { AttachmentPanel } from './attachment-panel';

@Component({
  selector: 'app-attachment-panel-harness',
  template: '',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class AttachmentPanelHarness extends AttachmentPanel {
  readonly testing = {
    rows: this.rows,
    error: this.error,
    downloading: this.downloading,
    download: this.download.bind(this),
  };
}

const row: AttachmentMetadataDto = {
  id: '11111111-1111-4111-8111-111111111111',
  documentKind: 'Commercial',
  fileName: 'Hợp đồng.pdf',
  contentType: 'application/pdf',
  fileSize: 2048,
  uploadedAt: '2026-11-20T02:00:00Z',
  isPrimary: false,
};

const context: ContractContext = {
  contractId: '66666666-6666-4666-8666-666666666666',
  open: true,
  items: [],
  lookups: { units: [], fruitTypes: [], varieties: [], orchards: [] },
};

describe('AttachmentPanel', () => {
  let service: {
    listAttachments: ReturnType<typeof vi.fn>;
    downloadAttachment: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    service = {
      listAttachments: vi.fn().mockResolvedValue({
        items: [row],
        metadata: {
          pageNumber: 1,
          pageSize: 100,
          totalCount: 1,
          totalPages: 1,
          hasPreviousPage: false,
          hasNextPage: false,
        },
      }),
      downloadAttachment: vi.fn().mockResolvedValue(new Blob(['%PDF'])),
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: OutputContractsService, useValue: service },
        provideTranslateService(),
      ],
    });
  });

  afterEach(() => vi.restoreAllMocks());

  /**
   * Stubs the browser save and records the file names offered by anchor clicks.
   * @returns {string[]} File names saved so far.
   */
  function stubSave(): string[] {
    const saved: string[] = [];
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:test');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      saved.push(this.download);
    });
    return saved;
  }

  /**
   * Creates the panel and waits for the first list load.
   * @returns {Promise<AttachmentPanelHarness['testing']>} Exposed protected members.
   */
  async function create(): Promise<AttachmentPanelHarness['testing']> {
    const fixture = TestBed.createComponent(AttachmentPanelHarness);
    fixture.componentRef.setInput('context', context);
    fixture.detectChanges();
    await vi.waitFor(() => expect(service.listAttachments).toHaveBeenCalled());
    await fixture.whenStable();
    return fixture.componentInstance.testing;
  }

  it('lists the attachments of the contract', async () => {
    const panel = await create();
    expect(service.listAttachments).toHaveBeenCalledWith({
      id: context.contractId,
      pageNumber: 1,
      pageSize: 100,
    });
    await vi.waitFor(() => expect(panel.rows().map((r) => r.fileName)).toEqual(['Hợp đồng.pdf']));
  });

  it('downloads by contract and attachment id and saves under the original name', async () => {
    const save = stubSave();
    const panel = await create();
    await panel.download(row);
    expect(service.downloadAttachment).toHaveBeenCalledWith({
      id: context.contractId,
      attachmentId: row.id,
    });
    expect(save).toEqual(['Hợp đồng.pdf']);
    expect(panel.downloading()).toBeNull();
  });

  it('shows a file-unavailable message when the download returns 404', async () => {
    const save = stubSave();
    service.downloadAttachment.mockRejectedValue(new HttpErrorResponse({ status: 404 }));
    const panel = await create();
    await panel.download(row);
    expect(save).toEqual([]);
    expect(panel.error()?.key).toBe('This file is no longer available.');
  });
});
