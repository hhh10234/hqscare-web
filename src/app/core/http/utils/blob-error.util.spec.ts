import { HttpErrorResponse, HttpHeaders } from '@angular/common/http';
import { normalizeBlobError } from './blob-error.util';

describe('file ProblemDetails normalization', () => {
  it('parses JSON while preserving transport status, URL and headers', async () => {
    const text = vi.fn().mockResolvedValue(
      JSON.stringify({
        status: 999,
        errorCode: 'CoordinationDocument.NotFound',
        traceId: 'safe-trace',
        validationErrors: [
          { field: 'fileName', code: 'CoordinationDocument.FileName.InvalidFormat' },
        ],
      }),
    );
    const body = new Blob(['problem']);
    Object.defineProperty(body, 'text', { value: text });
    const error = new HttpErrorResponse({
      error: body,
      status: 404,
      statusText: 'Not Found',
      url: '/api/input-documents/InputCampaign/id/doc',
      headers: new HttpHeaders({ 'Retry-After': '0' }),
    });
    const result = await normalizeBlobError(error);
    expect(result).toBeInstanceOf(HttpErrorResponse);
    if (!(result instanceof HttpErrorResponse)) throw new Error('Expected normalized HTTP error');
    expect(result.status).toBe(404);
    expect(result.statusText).toBe('Not Found');
    expect(result.url).toBe(error.url);
    expect(result.headers.get('Retry-After')).toBe('0');
    expect(result.error).toEqual(
      expect.objectContaining({
        errorCode: 'CoordinationDocument.NotFound',
        traceId: 'safe-trace',
      }),
    );
    expect(text).toHaveBeenCalledTimes(1);
  });
  it.each(['not JSON', 'null', '[]', '3'])(
    'preserves the original error for unsupported body %s',
    async (value) => {
      const body = new Blob([value]);
      Object.defineProperty(body, 'text', { value: () => Promise.resolve(value) });
      const error = new HttpErrorResponse({ status: 500, error: body });
      expect(await normalizeBlobError(error)).toBe(error);
    },
  );
  it('preserves read failures and non-file/session errors', async () => {
    const body = new Blob(['x']);
    Object.defineProperty(body, 'text', { value: () => Promise.reject(new Error('Read failed')) });
    const error = new HttpErrorResponse({ status: 400, error: body });
    expect(await normalizeBlobError(error)).toBe(error);
    const json = new HttpErrorResponse({
      status: 400,
      error: { errorCode: 'Common.ValidationFailed' },
    });
    expect(await normalizeBlobError(json)).toBe(json);
    const discarded = new Error('discarded');
    expect(await normalizeBlobError(discarded)).toBe(discarded);
  });
});
