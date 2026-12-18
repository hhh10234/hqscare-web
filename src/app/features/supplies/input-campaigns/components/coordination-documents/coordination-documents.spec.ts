import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpErrorResponse, HttpResponse } from '@angular/common/http';
import { CoordinationDocumentResponse as CoordinationDocumentDto } from '@api/models/coordination-document-response';
import { AuthService } from '@core/auth/auth.service';
import { LanguageService } from '@core/i18n/language.service';
import { provideTranslateService } from '@ngx-translate/core';
import { CoordinationDocumentsService } from '@app/features/supplies/input-campaigns/services/coordination-documents.service';
import { CoordinationFilesService } from '@app/features/supplies/input-campaigns/services/coordination-files.service';
import { CoordinationDocuments } from './coordination-documents';

@Component({
  selector: 'app-document-harness',
  template: '',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class Harness extends CoordinationDocuments {
  readonly t = {
    rows: this.rows,
    page: this.page,
    size: this.size,
    queue: this.queue,
    failure: this.failure,
    downloadFailure: this.downloadFailure,
    loading: this.loading,
    uploading: this.uploading,
    downloading: this.downloading,
    active: this.active,
    canWrite: this.canWrite,
    canUpload: this.canUpload,
    load: this.load.bind(this),
    paginate: this.paginate.bind(this),
    choose: this.choose.bind(this),
    upload: this.uploadSelected.bind(this),
    retry: this.retry.bind(this),
    download: this.download.bind(this),
  };
}
const targetId = '11111111-1111-4111-8111-111111111111';
const document: CoordinationDocumentDto = {
  id: '22222222-2222-4222-8222-222222222222',
  targetType: 'InputCampaign',
  targetId,
  fileName: 'proof.pdf',
  fileSize: 4,
  contentType: 'application/pdf',
};
const metadata = {
  pageNumber: 1,
  pageSize: 25,
  totalCount: 1,
  totalPages: 1,
  hasPreviousPage: false,
  hasNextPage: false,
};

/**
 * Creates a native picker event carrying safe local test files.
 * @param files - Files selected by the synthetic user.
 * @returns {Event} Native change event bound to the picker.
 */
function selection(files: File[]): Event {
  const input = globalThis.document.createElement('input');
  input.type = 'file';
  Object.defineProperty(input, 'files', { value: files });
  const event = new Event('change');
  Object.defineProperty(event, 'target', { value: input });
  return event;
}

describe('document panel ownership, file results and role controls', () => {
  const role = signal<string | null>('CooperativeRepresentative'),
    epoch = signal(1),
    owned = signal(true);
  const service = {
    list: vi.fn<CoordinationDocumentsService['list']>(),
    upload: vi.fn<CoordinationDocumentsService['upload']>(),
    download: vi.fn<CoordinationDocumentsService['download']>(),
  };
  const files = {
    encode: vi.fn<CoordinationFilesService['encode']>(),
    download: vi.fn<CoordinationFilesService['download']>(),
  };
  let fixture: ComponentFixture<Harness>;
  beforeEach(() => {
    vi.resetAllMocks();
    role.set('CooperativeRepresentative');
    epoch.set(1);
    owned.set(true);
    service.list.mockResolvedValue({ items: [document], metadata });
    service.upload.mockResolvedValue(document);
    const body = new Blob(['file'], { type: 'application/pdf' });
    service.download.mockResolvedValue(Object.assign(new HttpResponse({ body }), { body }));
    files.encode.mockResolvedValue({ fileName: 'proof.pdf', content: 'JVBERg==' });
    TestBed.configureTestingModule({
      imports: [Harness],
      providers: [
        provideTranslateService(),
        {
          provide: AuthService,
          useValue: { role, sessionEpoch: epoch, sessionState: signal('authenticated') },
        },
        { provide: LanguageService, useValue: { currentLang: signal('en') } },
        { provide: CoordinationDocumentsService, useValue: service },
        { provide: CoordinationFilesService, useValue: files },
      ],
    });
    fixture = TestBed.createComponent(Harness);
    fixture.componentRef.setInput('targetType', 'InputCampaign');
    fixture.componentRef.setInput('targetId', targetId);
    fixture.componentRef.setInput('owner', () => owned());
  });
  it('loads generated metadata with shared pagination and rejects incoherent target rows', async () => {
    await fixture.whenStable();
    const v = fixture.componentInstance.t;
    expect(service.list).toHaveBeenCalledWith(
      'InputCampaign',
      targetId,
      1,
      25,
      expect.any(Function),
    );
    expect(v.rows()).toEqual([document]);
    service.list.mockResolvedValue({
      items: [],
      metadata: { ...metadata, pageNumber: 2, totalCount: 0, totalPages: 0, hasPreviousPage: true },
    });
    await v.paginate({ pageIndex: 1, pageSize: 25, first: 25 });
    expect(v.page()).toBe(2);
    await v.paginate({ pageIndex: 3, pageSize: 12, first: 36 });
    expect(v.page()).toBe(1);
    const count = service.list.mock.calls.length;
    await v.paginate({ pageIndex: -1, pageSize: 25, first: -25 });
    expect(service.list).toHaveBeenCalledTimes(count);
    service.list.mockResolvedValue({ items: [{ ...document, targetId: 'other' }], metadata });
    await v.load();
    expect(v.failure()).not.toBeNull();
  });
  it('retries only metadata after a failed read or an ambiguous upload', async () => {
    fixture.destroy();
    service.list.mockRejectedValueOnce(new HttpErrorResponse({ status: 503 }));
    const panel = TestBed.createComponent(CoordinationDocuments);
    panel.componentRef.setInput('targetType', 'InputCampaign');
    panel.componentRef.setInput('targetId', targetId);
    panel.componentRef.setInput('owner', () => owned());
    await panel.whenStable();
    const root: HTMLElement = panel.nativeElement;
    expect(root.textContent).not.toContain('No supporting documents yet.');
    const retry = Array.from(root.querySelectorAll('button')).find(
      (button) => button.textContent?.trim() === 'Retry',
    );
    expect(retry).toBeDefined();
    retry?.click();
    await panel.whenStable();
    expect(service.list).toHaveBeenCalledTimes(2);
    expect(root.textContent).toContain('proof.pdf');
    expect(
      root.querySelector(
        'button .pi-refresh, button.pi-refresh, [aria-label*="Refresh" i], [title*="Refresh" i], [aria-label="Reload record"], [title="Reload record"]',
      ),
    ).toBeNull();
    expect(
      Array.from(root.querySelectorAll('button'), (button) => button.textContent?.trim()),
    ).not.toContainEqual(expect.stringMatching(/^(?:Refresh|Reload documents|Retry)$/i));
    const picker = root.querySelector<HTMLInputElement>('input[type=file]');
    if (!picker) throw new Error('Missing document picker');
    Object.defineProperty(picker, 'files', { value: [new File(['x'], 'new.pdf')] });
    picker.dispatchEvent(new Event('change', { bubbles: true }));
    await panel.whenStable();
    service.upload.mockRejectedValueOnce(new HttpErrorResponse({ status: 0 }));
    const upload = Array.from(root.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Upload selected files',
    );
    upload?.click();
    await vi.waitFor(() => expect(root.textContent).toContain('The upload result is unknown.'));
    await panel.whenStable();
    const check = Array.from(root.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Reload documents',
    );
    expect(check?.disabled).toBe(false);
    const reads = service.list.mock.calls.length;
    check?.click();
    await panel.whenStable();
    expect(service.list).toHaveBeenCalledTimes(reads + 1);
    expect(service.list).toHaveBeenLastCalledWith(
      'InputCampaign',
      targetId,
      1,
      25,
      expect.any(Function),
    );
    expect(service.upload).toHaveBeenCalledTimes(1);
    expect(root.textContent).toContain('The upload result is unknown.');
    expect(root.textContent).not.toContain('Retry upload');
  });

  it('does not turn a failed read into empty success and permits explicit retry', async () => {
    service.list.mockRejectedValueOnce(new HttpErrorResponse({ status: 404 }));
    await fixture.whenStable();
    const v = fixture.componentInstance.t;
    expect(v.failure()).not.toBeNull();
    await v.load();
    expect(v.failure()).toBeNull();
    expect(v.rows()).toHaveLength(1);
  });
  it('validates files before encoding, uploads sequentially and keeps individual outcomes', async () => {
    await fixture.whenStable();
    const v = fixture.componentInstance.t;
    v.choose(
      selection([
        new File([], 'empty.pdf'),
        new File(['a'], 'one.pdf'),
        new File(['b'], 'two.png'),
      ]),
    );
    service.upload.mockRejectedValueOnce(
      new HttpErrorResponse({
        status: 400,
        error: { errorCode: 'CoordinationDocument.InvalidFile' },
      }),
    );
    await v.upload();
    expect(files.encode).toHaveBeenCalledTimes(2);
    expect(service.upload).toHaveBeenCalledTimes(2);
    expect(v.queue().map((row) => row.state)).toEqual(['failed', 'failed', 'uploaded']);
    expect(v.queue()[0]?.localError).toBeTruthy();
    expect(service.list).toHaveBeenCalledTimes(2);
    const rejected = v.queue()[1];
    if (!rejected) throw new Error('Expected rejected file result');
    await v.retry(rejected.key);
    expect(service.upload).toHaveBeenCalledTimes(3);
    expect(v.queue()[1]?.state).toBe('uploaded');
  });
  it('blocks duplicate uploads while encoding and preserves unknown outcomes without auto retry', async () => {
    await fixture.whenStable();
    const v = fixture.componentInstance.t;
    /** Completes the deferred encoding. @param value - Encoded file body. */
    let release: (value: { fileName: string; content: string }) => void = () => undefined;
    files.encode.mockReturnValueOnce(
      new Promise((resolve) => {
        release = resolve;
      }),
    );
    v.choose(selection([new File(['x'], 'proof.pdf')]));
    const pending = v.upload();
    await v.upload();
    expect(v.uploading()).toBe(true);
    service.upload.mockRejectedValueOnce(new HttpErrorResponse({ status: 0 }));
    release({ fileName: 'proof.pdf', content: 'x' });
    await pending;
    expect(service.upload).toHaveBeenCalledTimes(1);
    expect(v.queue()[0]?.state).toBe('unknown');
    await v.retry(v.queue()[0]?.key ?? 0);
    expect(service.upload).toHaveBeenCalledTimes(1);
  });
  it('reports file read failures without creating an upload request', async () => {
    await fixture.whenStable();
    const v = fixture.componentInstance.t;
    v.choose(selection([new File(['x'], 'proof.pdf')]));
    files.encode.mockRejectedValueOnce(new Error('Reader failed'));
    await v.upload();
    expect(service.upload).not.toHaveBeenCalled();
    expect(v.queue()[0]?.localError).toBe('The file could not be read.');
  });
  it('suppresses upload and read completions after the target or session changes', async () => {
    await fixture.whenStable();
    const v = fixture.componentInstance.t;
    /** Completes the deferred encoding. @param value - Encoded file body. */
    let release: (value: { fileName: string; content: string }) => void = () => undefined;
    files.encode.mockReturnValueOnce(
      new Promise((resolve) => {
        release = resolve;
      }),
    );
    v.choose(selection([new File(['x'], 'proof.pdf')]));
    const pending = v.upload();
    fixture.componentRef.setInput('targetId', '33333333-3333-4333-8333-333333333333');
    service.list.mockResolvedValue({
      items: [],
      metadata: { ...metadata, totalCount: 0, totalPages: 0 },
    });
    await fixture.whenStable();
    release({ fileName: 'proof.pdf', content: 'x' });
    await pending;
    expect(service.upload).not.toHaveBeenCalled();
    expect(v.queue()).toEqual([]);
    epoch.set(2);
    await v.load();
    expect(v.active()).toBe(false);
  });
  it('downloads only current metadata once and rejects late file activation', async () => {
    await fixture.whenStable();
    const v = fixture.componentInstance.t;
    await v.download(document);
    expect(files.download).toHaveBeenCalledWith(
      expect.any(HttpResponse),
      'application/pdf',
      'proof.pdf',
      expect.any(Function),
    );
    await v.download({ ...document });
    expect(service.download).toHaveBeenCalledTimes(1);
    service.download.mockRejectedValueOnce(new HttpErrorResponse({ status: 403 }));
    await v.download(document);
    expect(v.downloadFailure()).not.toBeNull();
    owned.set(false);
    await v.download(document);
    expect(service.download).toHaveBeenCalledTimes(2);
  });
  it('renders an owner handover list with no upload controls and blocks campaign reads', async () => {
    role.set('OrchardOwner');
    fixture.destroy();
    const real = TestBed.createComponent(CoordinationDocuments);
    real.componentRef.setInput('targetType', 'InputHandover');
    real.componentRef.setInput('targetId', targetId);
    real.componentRef.setInput('owner', () => true);
    service.list.mockResolvedValue({
      items: [{ ...document, targetType: 'InputHandover' }],
      metadata,
    });
    await real.whenStable();
    const element: HTMLElement = real.nativeElement;
    expect(element.querySelector('input[type=file]')).toBeNull();
    expect(element.textContent).toContain('Download document');
    real.componentRef.setInput('targetType', 'InputCampaign');
    await real.whenStable();
    expect(element.querySelector('section')).toBeNull();
    expect(service.upload).not.toHaveBeenCalled();
  });
  it('ignores a late download after ownership is lost and blocks a duplicate pending download', async () => {
    await fixture.whenStable();
    const v = fixture.componentInstance.t;
    const body = new Blob(['file'], { type: 'application/pdf' });
    const response = Object.assign(new HttpResponse({ body }), { body });
    /** Completes a deferred file read. @param value - Generated file response. */
    let release: (value: typeof response) => void = () => undefined;
    service.download.mockReturnValueOnce(
      new Promise((resolve) => {
        release = resolve;
      }),
    );
    const pending = v.download(document);
    await v.download(document);
    expect(service.download).toHaveBeenCalledTimes(1);
    owned.set(false);
    release(response);
    await pending;
    expect(files.download).not.toHaveBeenCalled();
    expect(v.active()).toBe(false);
  });
  it('keeps the latest metadata when an older read completes last', async () => {
    await fixture.whenStable();
    const v = fixture.componentInstance.t;
    /** Completes a deferred metadata read. @param value - Generated metadata page. */
    let release: (value: Awaited<ReturnType<CoordinationDocumentsService['list']>>) => void = () =>
      undefined;
    service.list.mockReturnValueOnce(
      new Promise((resolve) => {
        release = resolve;
      }),
    );
    const old = v.load();
    service.list.mockResolvedValueOnce({
      items: [],
      metadata: { ...metadata, totalCount: 0, totalPages: 0 },
    });
    await v.load();
    release({ items: [document], metadata });
    await old;
    expect(v.rows()).toEqual([]);
    expect(v.loading()).toBe(false);
  });
  it('does not refresh metadata or retry a pending write after its session changes', async () => {
    await fixture.whenStable();
    const v = fixture.componentInstance.t;
    /** Completes a deferred upload. @param value - Created document metadata. */
    let release: (value: CoordinationDocumentDto) => void = () => undefined;
    service.upload.mockReturnValueOnce(
      new Promise((resolve) => {
        release = resolve;
      }),
    );
    v.choose(selection([new File(['x'], 'proof.pdf')]));
    const pending = v.upload();
    await vi.waitFor(() => expect(service.upload).toHaveBeenCalledTimes(1));
    epoch.set(2);
    release(document);
    await pending;
    expect(service.list).toHaveBeenCalledTimes(1);
    expect(v.active()).toBe(false);
    await v.upload();
    expect(service.upload).toHaveBeenCalledTimes(1);
  });
});
