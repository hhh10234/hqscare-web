import {
  coordinationDownloadName,
  coordinationFileError,
  coordinationMime,
  validCoordinationFileName,
  validCoordinationTarget,
} from './coordination-file.util';

describe('coordination file boundaries and filenames', () => {
  it.each(['', '.', '..', 'x/y.pdf', 'x\\y.pdf', 'bad\u0000.pdf', 'a'.repeat(256)])(
    'rejects unsafe filename %s',
    (name) => {
      expect(validCoordinationFileName(name)).toBe(false);
    },
  );
  it('checks the original byte size and extension without treating an extension as a signature check', () => {
    expect(coordinationFileError(new File([], 'file.pdf'))).toBe(
      'Choose a non-empty file no larger than 10 MiB.',
    );
    expect(coordinationFileError(new File(['x'], 'file.exe'))).toBe(
      'Choose a PDF, PNG or JPEG file.',
    );
    expect(coordinationFileError(new File(['x'], 'bad/path.pdf'))).toBe(
      'Choose a file with a valid name of at most 255 characters.',
    );
    const file = new File(['x'], 'Ảnh.JPEG');
    Object.defineProperty(file, 'size', { value: 10_485_760 });
    expect(coordinationFileError(file)).toBeNull();
    const large = new File(['x'], 'x.png');
    Object.defineProperty(large, 'size', { value: 10_485_761 });
    expect(coordinationFileError(large)).toBe('Choose a non-empty file no larger than 10 MiB.');
    expect(coordinationFileError(new File(['%PDF'], 'file.PDF'))).toBeNull();
    expect(coordinationFileError(new File(['image'], 'file.jpg'))).toBeNull();
  });
  it('prefers UTF-8 filenames, preserves punctuation and falls back on unsafe or malformed headers', () => {
    expect(
      coordinationDownloadName(
        "attachment; filename=old.csv; filename*=UTF-8''t%C3%AAn.csv",
        'fallback.csv',
      ),
    ).toBe('tên.csv');
    expect(
      coordinationDownloadName('attachment; filename="round, (one).csv"', 'fallback.csv'),
    ).toBe('round, (one).csv');
    expect(coordinationDownloadName('attachment; filename="say\\"hi.pdf"', 'fallback.pdf')).toBe(
      'say"hi.pdf',
    );
    expect(coordinationDownloadName('attachment; filename=safe.png', 'fallback.png')).toBe(
      'safe.png',
    );
    expect(
      coordinationDownloadName(
        "attachment; filename*=UTF-8''bad%ZZ; filename=safe.csv",
        'fallback.csv',
      ),
    ).toBe('safe.csv');
    expect(
      coordinationDownloadName("attachment; filename*=UTF-8''..%2Fbad.csv", 'fallback.csv'),
    ).toBe('fallback.csv');
    expect(coordinationDownloadName('attachment; filename="../bad.pdf"', 'fallback.pdf')).toBe(
      'fallback.pdf',
    );
    expect(coordinationDownloadName(null, 'fallback.csv')).toBe('fallback.csv');
  });
  it('accepts only published targets and normalizes MIME parameters', () => {
    for (const type of ['InputCampaign', 'SupplierDelivery', 'InputHandover'])
      expect(validCoordinationTarget(type)).toBe(true);
    expect(validCoordinationTarget('inputcampaign')).toBe(false);
    expect(validCoordinationTarget('Unknown')).toBe(false);
    expect(coordinationMime('Text/CSV; charset=utf-8')).toBe('text/csv');
    expect(coordinationMime(null)).toBe('');
  });
});
