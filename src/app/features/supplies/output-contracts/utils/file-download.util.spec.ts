import {
  attachmentKindLabel,
  formatFileSize,
  isViewable,
  saveBlob,
  viewFile,
} from './file-download.util';

describe('file-download util', () => {
  it('formats sizes in bytes, kilobytes and megabytes', () => {
    expect(formatFileSize(512)).toBe('512 B');
    expect(formatFileSize(2048)).toBe('2.0 KB');
    expect(formatFileSize(3 * 1024 * 1024)).toBe('3.0 MB');
  });

  it('labels the two contract attachment kinds', () => {
    expect(attachmentKindLabel('Commercial')).toBe('Commercial contract');
    expect(attachmentKindLabel('FinalDeliveryReceipt')).toBe('Final delivery receipt');
  });

  it('saves a blob under the given file name and releases the object URL', async () => {
    const create = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:test');
    const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    const saved: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      saved.push(this.download);
    });
    const blob = new Blob(['x']);

    saveBlob(blob, 'Hợp đồng.pdf');

    expect(create).toHaveBeenCalledWith(blob);
    expect(saved).toEqual(['Hợp đồng.pdf']);
    await vi.waitFor(() => expect(revoke).toHaveBeenCalledWith('blob:test'));
    vi.restoreAllMocks();
  });

  it('views PDF and image files only', () => {
    expect(['a.pdf', 'Biên bản.PDF', 'b.jpg', 'c.jpeg', 'd.png'].every(isViewable)).toBe(true);
    expect(['a.docx', 'b.xlsx', 'c.html', 'd.svg', 'pdf', ''].some(isViewable)).toBe(false);
    expect(isViewable(null)).toBe(false);
  });

  describe('viewFile', () => {
    const tab = {
      opener: 'app',
      document: { title: '', body: { textContent: '' } },
      location: { replace: vi.fn() },
      close: vi.fn(),
    };

    const open = vi.fn<() => typeof tab | null>();

    beforeEach(() => {
      vi.clearAllMocks();
      open.mockReturnValue(tab);
      vi.stubGlobal('open', open);
    });

    afterEach(() => {
      vi.unstubAllGlobals();
      vi.restoreAllMocks();
    });

    it('opens the tab before loading and shows the bytes with the type of the extension', async () => {
      const create = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:view');
      const load = vi.fn(() => {
        expect(open).toHaveBeenCalledOnce();
        expect(tab.document.title).toBe('Biên bản.pdf');
        expect(tab.document.body.textContent).toBe('Loading…');
        return Promise.resolve(new Blob(['x'], { type: 'text/html' }));
      });
      await expect(viewFile('Biên bản.pdf', 'Loading…', load)).resolves.toBe(true);
      const shown = create.mock.calls[0]?.[0];
      expect(shown instanceof Blob ? shown.type : null).toBe('application/pdf');
      expect(tab.opener).toBeNull();
      expect(tab.location.replace).toHaveBeenCalledWith('blob:view');
    });

    it('closes the tab when the file cannot be loaded', async () => {
      const failure = new Error('gone');
      await expect(viewFile('a.png', '', () => Promise.reject(failure))).rejects.toBe(failure);
      expect(tab.close).toHaveBeenCalledOnce();
    });

    it('loads nothing when the browser blocks the tab or the type cannot be shown', async () => {
      const load = vi.fn<() => Promise<Blob>>();
      await expect(viewFile('a.docx', '', load)).resolves.toBe(false);
      expect(open).not.toHaveBeenCalled();
      open.mockReturnValue(null);
      await expect(viewFile('a.pdf', '', load)).resolves.toBe(false);
      expect(load).not.toHaveBeenCalled();
    });
  });
});
