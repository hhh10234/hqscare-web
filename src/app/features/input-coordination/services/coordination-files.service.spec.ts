import { TestBed } from '@angular/core/testing';
import { HttpHeaders, HttpResponse } from '@angular/common/http';
import { CoordinationFilesService } from './coordination-files.service';

describe('coordination browser file IO', () => {
  let service: CoordinationFilesService;
  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(CoordinationFilesService);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });
  it('reads a real File into JSON base64 without the data URL prefix', async () => {
    expect(
      await service.encode(new File(['%PDF'], 'proof.pdf', { type: 'application/pdf' })),
    ).toEqual({ fileName: 'proof.pdf', content: 'JVBERg==' });
    await expect(service.encode(new File([], 'proof.pdf'))).rejects.toThrow(
      'Choose a non-empty file no larger than 10 MiB.',
    );
  });
  it('handles FileReader rejection, abort and malformed results', async () => {
    let mode: 'error' | 'abort' | 'invalid' = 'error';
    class Reader {
      onerror: (() => void) | null = null;
      onabort: (() => void) | null = null;
      onload: (() => void) | null = null;
      result = 'not-a-base64-data-url';
      /** Dispatches the selected reader failure without reading an external file. */
      readAsDataURL(): void {
        if (mode === 'error') this.onerror?.();
        else if (mode === 'abort') this.onabort?.();
        else this.onload?.();
      }
    }
    vi.stubGlobal('FileReader', Reader);
    for (const next of ['error', 'abort', 'invalid'] satisfies ('error' | 'abort' | 'invalid')[]) {
      mode = next;
      await expect(service.encode(new File(['x'], 'proof.pdf'))).rejects.toThrow(
        'The file could not be read.',
      );
    }
  });
  it('validates file MIME before activation, preserves bytes and revokes URLs after native activation', () => {
    vi.useFakeTimers();
    const create = vi.fn(() => 'blob:synthetic'),
      revoke = vi.fn();
    vi.stubGlobal(
      'URL',
      class extends URL {
        static override createObjectURL = create;
        static override revokeObjectURL = revoke;
      },
    );
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      expect(this.download).toBe('tên.csv');
      expect(document.body.contains(this)).toBe(true);
      expect(revoke).not.toHaveBeenCalled();
    });
    const blob = new Blob(['\ufeffa,b\n1,2'], { type: 'text/csv' });
    const response = Object.assign(new HttpResponse({ body: blob }), { body: blob });
    const named = Object.assign(
      new HttpResponse({
        body: blob,
        headers: new HttpHeaders({
          'Content-Disposition': "attachment; filename*=UTF-8''t%C3%AAn.csv",
        }),
      }),
      { body: blob },
    );
    service.download(named, 'text/csv', 'campaign-demand-summary.csv', () => true);
    expect(create).toHaveBeenCalledWith(blob);
    expect(click).toHaveBeenCalledTimes(1);
    expect(document.querySelector('a[download]')).toBeNull();
    vi.runOnlyPendingTimers();
    expect(revoke).toHaveBeenCalledWith('blob:synthetic');
    const problem = new Blob(['problem'], { type: 'application/problem+json' });
    const error = Object.assign(new HttpResponse({ body: problem }), { body: problem });
    expect(() => service.download(error, 'text/csv', 'fallback.csv', () => true)).toThrow();
    expect(() => service.download(response, 'text/csv', 'fallback.csv', () => false)).toThrow();
    expect(create).toHaveBeenCalledTimes(1);
  });
  it('uses a safe extension fallback and cleans pending URLs when its injector is destroyed', () => {
    vi.useFakeTimers();
    const revoke = vi.fn();
    vi.stubGlobal(
      'URL',
      class extends URL {
        static override createObjectURL = vi.fn(() => 'blob:pending');
        static override revokeObjectURL = revoke;
      },
    );
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      expect(this.download).toBe('coordination-document.png');
    });
    const body = new Blob(['png'], { type: 'image/png' });
    service.download(
      Object.assign(new HttpResponse({ body }), { body }),
      'image/png',
      '../bad.exe',
      () => true,
    );
    TestBed.resetTestingModule();
    expect(revoke).toHaveBeenCalledWith('blob:pending');
  });
  it.each([
    ['application/pdf', 'proof.pdf'],
    ['image/png', 'proof.png'],
    ['image/jpeg', 'proof.jpeg'],
  ])('accepts %s with a safe native filename and blocks empty bodies', (mime, name) => {
    vi.useFakeTimers();
    const create = vi.fn(() => 'blob:typed');
    vi.stubGlobal(
      'URL',
      class extends URL {
        static override createObjectURL = create;
        static override revokeObjectURL = vi.fn();
      },
    );
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      expect(this.download).toBe(name);
    });
    const body = new Blob(['bytes'], { type: mime });
    service.download(Object.assign(new HttpResponse({ body }), { body }), mime, name, () => true);
    vi.runOnlyPendingTimers();
    const empty = new Blob([], { type: mime });
    expect(() =>
      service.download(
        Object.assign(new HttpResponse({ body: empty }), { body: empty }),
        mime,
        name,
        () => true,
      ),
    ).toThrow();
    expect(create).toHaveBeenCalledTimes(1);
  });
  it('rejects unsupported MIME and ownership lost immediately before activation', () => {
    const create = vi.fn();
    vi.stubGlobal(
      'URL',
      class extends URL {
        static override createObjectURL = create;
        static override revokeObjectURL = vi.fn();
      },
    );
    const body = new Blob(['bytes'], { type: 'text/html' });
    const response = Object.assign(new HttpResponse({ body }), { body });
    expect(() => service.download(response, 'text/html', 'x.html', () => true)).toThrow();
    const pdf = new Blob(['pdf'], { type: 'application/pdf' });
    expect(() =>
      service.download(
        Object.assign(new HttpResponse({ body: pdf }), { body: pdf }),
        'text/csv',
        'x.csv',
        () => true,
      ),
    ).toThrow();
    let checks = 0;
    /** @returns {boolean} Ownership valid only for the first guard. */
    const owns = () => ++checks === 1;
    expect(() =>
      service.download(
        Object.assign(new HttpResponse({ body: pdf }), { body: pdf }),
        'application/pdf',
        'x.exe',
        owns,
      ),
    ).toThrow();
    expect(create).not.toHaveBeenCalled();
  });
});
