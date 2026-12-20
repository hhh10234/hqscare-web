import { attachmentKindLabel, formatFileSize, saveBlob } from './file-download.util';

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
});
