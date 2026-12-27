import { ChangeDetectionStrategy, Component, getDebugNode, PendingTasks } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { AttachmentMetadataResponse as AttachmentMetadataDto } from '@api/models';
import { OutputContractsService } from '@app/features/supplies/output-contracts/services/output-contracts.service';
import { ContractContext } from '@app/features/supplies/output-contracts/models/contract-context.model';
import { AppTableTextComponent } from '@shared/components/app-table/app-table-text';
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
    viewed: this.viewed,
    download: this.download.bind(this),
    view: this.view.bind(this),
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

  it('offers removal only for working documents of an open contract', async () => {
    const rows: AttachmentMetadataDto[] = [
      row,
      { ...row, id: 'appendix', documentKind: 'Amendment', fileName: 'phu-luc.pdf' },
      { ...row, id: 'handover', documentKind: 'FinalDeliveryReceipt', fileName: 'ban-giao.pdf' },
      {
        ...row,
        id: 'gone',
        fileName: 'nham.pdf',
        removedAt: '2026-12-24T02:00:00Z',
        removedByName: 'Nguyễn Thanh Hải',
        removalReason: 'Nhầm hợp đồng của người mua khác',
      },
    ];
    service.listAttachments.mockResolvedValue({ items: rows, metadata: { hasNextPage: false } });
    const fixture = TestBed.createComponent(AttachmentPanel);
    fixture.componentRef.setInput('context', context);
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    await vi.waitFor(() => expect(root.textContent).toContain('Nhầm hợp đồng của người mua khác'));
    expect(root.textContent).toContain('Nguyễn Thanh Hải');
    expect(root.querySelectorAll('button .pi-trash')).toHaveLength(2);
    expect(root.querySelectorAll('button .pi-download')).toHaveLength(3);
    fixture.componentRef.setInput('context', { ...context, open: false });
    await fixture.whenStable();
    await vi.waitFor(() => expect(root.querySelectorAll('button .pi-trash')).toHaveLength(0));
  });

  it('lists the attachments of the contract', async () => {
    const panel = await create();
    expect(service.listAttachments).toHaveBeenCalledWith({
      id: context.contractId,
      pageNumber: 1,
      pageSize: 100,
    });
    await vi.waitFor(() => expect(panel.rows().map((r) => r.fileName)).toEqual(['Hợp đồng.pdf']));
  });

  it('keeps the full long filename in the table renderer and downloads it from a separate action', async () => {
    const fileName = `Contract-${'supporting-document-'.repeat(10)}.pdf`;
    const attachment = { ...row, fileName, isPrimary: true };
    const save = stubSave();
    const page = {
      items: [attachment],
      metadata: {
        pageNumber: 1,
        pageSize: 100,
        totalCount: 1,
        totalPages: 1,
        hasPreviousPage: false,
        hasNextPage: false,
      },
    } satisfies Awaited<ReturnType<OutputContractsService['listAttachments']>>;
    const pendingTasks = TestBed.inject(PendingTasks);
    service.listAttachments.mockImplementationOnce(() => {
      const finish = pendingTasks.add();
      return Promise.resolve(page).finally(finish);
    });
    const fixture = TestBed.createComponent(AttachmentPanel);
    fixture.componentRef.setInput('context', context);
    TestBed.tick();
    await fixture.whenStable();

    expect(service.listAttachments).toHaveBeenCalledExactlyOnceWith({
      id: context.contractId,
      pageNumber: 1,
      pageSize: 100,
    });
    const root: unknown = fixture.nativeElement;
    if (!(root instanceof HTMLElement)) throw new Error('Missing attachment panel');
    expect(
      root.querySelector(
        'button .pi-refresh, button.pi-refresh, [aria-label*="Refresh" i], [title*="Refresh" i], [aria-label="Reload record"], [title="Reload record"]',
      ),
    ).toBeNull();
    expect(
      Array.from(root.querySelectorAll('button'), (button) => button.textContent?.trim()),
    ).not.toContainEqual(expect.stringMatching(/^(?:Refresh|Reload record|Retry)$/i));
    const tableRow = root.querySelector('app-table tbody tr');
    const preview = tableRow?.querySelector('app-table-text');
    if (!preview) throw new Error('Missing filename renderer in the attachment row');
    const renderer = getDebugNode(preview)?.injector.get(AppTableTextComponent, null, {
      self: true,
    });
    expect(renderer?.value()).toBe(fileName);
    expect(preview.textContent?.trim()).toBe(fileName);
    expect(preview.parentElement?.querySelector('p-tag')?.textContent).toContain('Primary');
    expect(tableRow?.querySelector('[title]')).toBeNull();
    const downloadButton = tableRow?.querySelector<HTMLButtonElement>('button:has(.pi-download)');
    expect(downloadButton?.disabled).toBe(false);
    expect(downloadButton?.closest('td')).not.toBe(preview.closest('td'));
    downloadButton?.click();
    await fixture.whenStable();

    expect(service.downloadAttachment).toHaveBeenCalledExactlyOnceWith({
      id: context.contractId,
      attachmentId: attachment.id,
    });
    expect(save).toEqual([fileName]);
  });

  it('keeps the file action instead of offering a list retry for a failed download', async () => {
    service.downloadAttachment.mockRejectedValueOnce(new HttpErrorResponse({ status: 404 }));
    const fixture = TestBed.createComponent(AttachmentPanel);
    fixture.componentRef.setInput('context', context);
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    const action = 'app-table tbody button:has(.pi-download)';
    await vi.waitFor(() => expect(root.querySelector(action)).not.toBeNull());
    root.querySelector<HTMLButtonElement>(action)?.click();
    await fixture.whenStable();
    expect(service.downloadAttachment).toHaveBeenCalledTimes(1);
    expect(service.listAttachments).toHaveBeenCalledTimes(1);
    expect(root.querySelector('p-message')).not.toBeNull();
    expect(root.textContent).not.toContain('Retry');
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

  it('offers a view for PDF and image files and only a download for Word files', async () => {
    service.listAttachments.mockResolvedValue({
      items: [row, { ...row, id: 'word', fileName: 'Phụ lục.docx' }],
      metadata: {
        pageNumber: 1,
        pageSize: 100,
        totalCount: 2,
        totalPages: 1,
        hasPreviousPage: false,
        hasNextPage: false,
      },
    });
    const fixture = TestBed.createComponent(AttachmentPanel);
    fixture.componentRef.setInput('context', context);
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    await vi.waitFor(() => expect(root.querySelectorAll('tbody .pi-download')).toHaveLength(2));
    expect(root.querySelectorAll('tbody .pi-eye')).toHaveLength(1);
  });

  it('opens the viewer with what the list knows about the file', async () => {
    const panel = await create();
    panel.view(row);
    expect(panel.viewed()).toEqual({
      attachmentId: row.id,
      fileName: 'Hợp đồng.pdf',
      kind: 'Commercial contract',
      size: 2048,
      uploadedAt: '2026-11-20T02:00:00Z',
    });
  });
});
