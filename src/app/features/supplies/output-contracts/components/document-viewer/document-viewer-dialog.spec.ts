import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import { OutputContractsService } from '@app/features/supplies/output-contracts/services/output-contracts.service';
import {
  OpenPdf,
  PdfRenderer,
} from '@app/features/supplies/output-contracts/services/pdf-renderer.service';
import { DocumentViewerDialog, ViewedFile } from './document-viewer-dialog';

const pdfFile: ViewedFile = {
  attachmentId: 'pdf',
  fileName: 'hop-dong.pdf',
  kind: 'Commercial contract',
  size: 2048,
  uploadedAt: '2026-12-23T00:45:00+07:00',
};
const picture: ViewedFile = {
  attachmentId: 'jpg',
  fileName: 'uy-nhiem-chi.JPG',
  kind: 'Payment receipt',
};

describe('DocumentViewerDialog', () => {
  const downloadAttachment = vi.fn<OutputContractsService['downloadAttachment']>();
  const open = vi.fn<PdfRenderer['open']>();
  const renderPage = vi.fn<OpenPdf['renderPage']>();
  const closePdf = vi.fn<OpenPdf['close']>();
  const createUrl = vi.fn<typeof URL.createObjectURL>();
  const revokeUrl = vi.fn<typeof URL.revokeObjectURL>();

  beforeEach(() => {
    vi.resetAllMocks();
    downloadAttachment.mockResolvedValue(new Blob(['x'], { type: 'application/octet-stream' }));
    renderPage.mockImplementation((page) => {
      const canvas = document.createElement('canvas');
      canvas.dataset['page'] = String(page);
      return Promise.resolve(canvas);
    });
    open.mockResolvedValue({ pages: 3, renderPage, close: closePdf });
    createUrl.mockReturnValue('blob:picture');
    vi.spyOn(URL, 'createObjectURL').mockImplementation(createUrl);
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(revokeUrl);
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService({ lang: 'en' }),
        { provide: OutputContractsService, useValue: { downloadAttachment } },
        { provide: PdfRenderer, useValue: { open } },
      ],
    });
    TestBed.inject(TranslateService).setTranslation('en', {
      'Uploaded {{time}}': 'Uploaded {{time}}',
      'Page {{page}} of {{total}}': 'Page {{page}} of {{total}}',
    });
  });

  afterEach(() => vi.restoreAllMocks());

  /**
   * Opens the viewer with a file and waits until it is shown.
   * @param file - File to show.
   * @returns {Promise<ComponentFixture<DocumentViewerDialog>>} Stable fixture.
   */
  async function show(file: ViewedFile): Promise<ComponentFixture<DocumentViewerDialog>> {
    const fixture = TestBed.createComponent(DocumentViewerDialog);
    fixture.componentRef.setInput('contractId', 'contract');
    fixture.componentRef.setInput('file', file);
    await vi.waitFor(async () => {
      await fixture.whenStable();
      expect(fixture.componentInstance['loading']()).toBe(false);
    });
    await fixture.whenStable();
    return fixture;
  }

  /**
   * Clicks a button of the dialog.
   * @param name - Accessible name or label.
   * @returns {void}
   */
  function click(name: string): void {
    const button = Array.from(document.querySelectorAll('button')).find(
      (item) => item.ariaLabel === name || item.textContent?.trim() === name,
    );
    if (!button) throw new Error(`Missing button ${name}`);
    button.click();
  }

  it('shows the first page of a PDF, turns pages and zooms', async () => {
    const fixture = await show(pdfFile);
    expect(downloadAttachment).toHaveBeenCalledExactlyOnceWith({
      id: 'contract',
      attachmentId: 'pdf',
    });
    expect(open.mock.calls[0]?.[0].type).toBe('application/pdf');
    expect(document.body.textContent).toContain('hop-dong.pdf');
    expect(document.body.textContent).toContain('2.0 KB');
    expect(document.body.textContent).toMatch(/Uploaded \d\d\/12\/2026 \d\d:45/);
    expect(document.body.textContent).toContain('Page 1 of 3');
    expect(renderPage).toHaveBeenLastCalledWith(1, 794);

    click('Next page');
    await fixture.whenStable();
    expect(renderPage).toHaveBeenLastCalledWith(2, 794);
    expect(document.querySelector('canvas')?.dataset['page']).toBe('2');

    click('Zoom in');
    await fixture.whenStable();
    expect(renderPage).toHaveBeenLastCalledWith(2, Math.round(794 * 1.25));
    expect(document.querySelectorAll('canvas')).toHaveLength(1);
  });

  it('keeps the newest page when an older drawing finishes later', async () => {
    const fixture = await show(pdfFile);
    let finish: (canvas: HTMLCanvasElement) => void = () => undefined;
    renderPage.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    click('Next page');
    await fixture.whenStable();
    click('Next page');
    await fixture.whenStable();
    const late = document.createElement('canvas');
    late.dataset['page'] = '2';
    finish(late);
    await fixture.whenStable();
    expect(document.querySelector('canvas')?.dataset['page']).toBe('3');
  });

  it('shows a picture with the type of its extension and releases it on close', async () => {
    const fixture = await show(picture);
    expect(open).not.toHaveBeenCalled();
    const shown = createUrl.mock.calls[0]?.[0];
    expect(shown instanceof Blob ? shown.type : null).toBe('image/jpeg');
    expect(document.querySelector('p-dialog img')?.getAttribute('src')).toBe('blob:picture');
    expect(document.body.textContent).not.toContain('Page 1');

    click('Close');
    await fixture.whenStable();
    expect(fixture.componentInstance.file()).toBeNull();
    expect(revokeUrl).toHaveBeenCalledWith('blob:picture');
  });

  it('downloads the file that is already open', async () => {
    const saved: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      saved.push(this.download);
    });
    await show(pdfFile);
    click('Download');
    expect(saved).toEqual(['hop-dong.pdf']);
    expect(downloadAttachment).toHaveBeenCalledOnce();
  });

  it('keeps the download when the PDF is damaged or needs a password', async () => {
    open.mockRejectedValue(new Error('PasswordException'));
    const fixture = await show(pdfFile);
    expect(fixture.componentInstance['errorKey']()).toContain('This file cannot be shown here.');
    expect(fixture.componentInstance['downloadable']()).toBe(true);
  });

  it('explains a file that is gone and offers no download', async () => {
    downloadAttachment.mockRejectedValue(new HttpErrorResponse({ status: 404 }));
    const fixture = await show(pdfFile);
    expect(fixture.componentInstance['errorKey']()).toBe('This file is no longer available.');
    expect(fixture.componentInstance['downloadable']()).toBe(false);
  });

  it('ignores a file that arrives after the viewer was closed', async () => {
    let finish: (file: Blob) => void = () => undefined;
    downloadAttachment.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    const fixture = TestBed.createComponent(DocumentViewerDialog);
    fixture.componentRef.setInput('contractId', 'contract');
    fixture.componentRef.setInput('file', pdfFile);
    await fixture.whenStable();
    fixture.componentInstance['close'](false);
    await fixture.whenStable();
    finish(new Blob(['x']));
    await fixture.whenStable();
    expect(open).not.toHaveBeenCalled();
    expect(fixture.componentInstance['loading']()).toBe(false);
  });

  it('closes the PDF when the page is left', async () => {
    const fixture = await show(pdfFile);
    fixture.destroy();
    expect(closePdf).toHaveBeenCalledOnce();
  });
});
