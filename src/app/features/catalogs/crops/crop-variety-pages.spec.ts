import { HttpErrorResponse } from '@angular/common/http';
import { API_ERROR_CODES } from '@core/http/api-error-codes';
import { HandledHttpError } from '@core/http/utils/http-error.util';
import { CropVarietyBatch, CropVarietyPages } from './crop-variety-pages';

interface Row {
  readonly id: string;
}

/**
 * Allows a test to settle a page after changing the list context.
 * @returns Pending batch and its settlement callbacks.
 */
function pendingBatch() {
  let resolve: (value: CropVarietyBatch<Row>) => void = () => undefined;
  let reject: (reason: unknown) => void = () => undefined;
  const promise = new Promise<CropVarietyBatch<Row>>((complete, fail) => {
    resolve = complete;
    reject = fail;
  });
  return { promise, resolve, reject };
}

/**
 * Recreates the structured HTTP 400 that the catalog client passes through to the group loader.
 * @returns {HttpErrorResponse} Validation failure for a rejected continuation.
 */
function rejectedCursor(): HttpErrorResponse {
  return new HttpErrorResponse({
    status: 400,
    error: {
      errorCode: API_ERROR_CODES.Common_ValidationFailed,
      traceId: 'cursor-failure',
      validationErrors: [
        { field: 'cursor', code: API_ERROR_CODES.CropCatalog_Cursor_InvalidValue },
      ],
    },
  });
}

describe('CropVarietyPages', () => {
  it('opens two parents independently and loads each opaque cursor only on demand', async () => {
    const pages = new CropVarietyPages<Row>();
    const fetch = vi.fn(
      async (id: string, cursor: string | undefined): Promise<CropVarietyBatch<Row>> => ({
        rows: [{ id: cursor ?? id }],
        nextCursor: cursor === undefined ? id + ' +/%' : undefined,
      }),
    );
    pages.setFilter('applied-filter');
    expect(fetch).not.toHaveBeenCalled();
    await Promise.all([pages.open('A', fetch), pages.open('A', fetch), pages.open('B', fetch)]);
    pages.setFilter('applied-filter');
    await pages.open('A', fetch);
    await pages.loadMore('B', fetch);
    await pages.loadMore('A', fetch);
    await pages.loadMore('A', fetch);
    expect(fetch.mock.calls).toEqual([
      ['A', undefined],
      ['B', undefined],
      ['B', 'B +/%'],
      ['A', 'A +/%'],
    ]);
    expect(pages.group('A').rows).toEqual([{ id: 'A' }, { id: 'A +/%' }]);
    expect(pages.group('B').rows).toEqual([{ id: 'B' }, { id: 'B +/%' }]);
    expect(pages.group('A').canLoadMore).toBe(false);
  });

  it.each([
    ['temporary failure', new HandledHttpError({ status: 503 })],
    [
      'unrelated validation failure',
      new HttpErrorResponse({
        status: 400,
        error: {
          errorCode: API_ERROR_CODES.CropCatalog_Cursor_InvalidValue,
          validationErrors: [
            { field: 'status', code: API_ERROR_CODES.CropCatalog_Status_InvalidValue },
          ],
        },
      }),
    ],
  ])(
    'retries the same batch after an initial failure and a %s on continuation',
    async (_, error) => {
      const pages = new CropVarietyPages<Row>();
      const fetch =
        vi.fn<(id: string, cursor: string | undefined) => Promise<CropVarietyBatch<Row>>>();
      fetch
        .mockRejectedValueOnce(new Error('initial'))
        .mockResolvedValueOnce({ rows: [{ id: 'first' }], nextCursor: 'opaque' })
        .mockRejectedValueOnce(error)
        .mockResolvedValueOnce({ rows: [] });
      await pages.open('A', fetch);
      expect(pages.group('A')).toMatchObject({ loaded: false, loading: false, error: {} });
      await pages.loadMore('A', fetch);
      await pages.loadMore('A', fetch);
      expect(pages.group('A')).toMatchObject({ loaded: true, rows: [{ id: 'first' }], error: {} });
      await pages.loadMore('A', fetch);
      expect(fetch.mock.calls).toEqual([
        ['A', undefined],
        ['A', undefined],
        ['A', 'opaque'],
        ['A', 'opaque'],
      ]);
      expect(pages.group('A')).toMatchObject({ canLoadMore: false, error: null });
    },
  );

  it('restarts only the rejected group, including when the first retry fails', async () => {
    const pages = new CropVarietyPages<Row>();
    const fetch =
      vi.fn<(id: string, cursor: string | undefined) => Promise<CropVarietyBatch<Row>>>();
    fetch
      .mockResolvedValueOnce({ rows: [{ id: 'kept-id' }], nextCursor: 'reusable' })
      .mockResolvedValueOnce({ rows: [{ id: 'B-first' }], nextCursor: 'B-next' })
      .mockResolvedValueOnce({ rows: [{ id: 'old' }], nextCursor: 'expired' })
      .mockRejectedValueOnce(rejectedCursor())
      .mockRejectedValueOnce(new HandledHttpError({ status: 503 }))
      .mockResolvedValueOnce({
        rows: [{ id: 'kept-id' }, { id: 'fresh-first' }],
        nextCursor: 'reusable',
      })
      .mockResolvedValueOnce({ rows: [{ id: 'fresh-next' }] })
      .mockResolvedValueOnce({ rows: [{ id: 'B-last' }] });

    await pages.open('A', fetch);
    await pages.open('B', fetch);
    const cachedB = pages.group('B');
    await pages.loadMore('A', fetch);
    await pages.loadMore('A', fetch);
    expect(pages.group('A')).toMatchObject({
      rows: [],
      loaded: false,
      loading: false,
      error: { traceId: 'cursor-failure' },
    });
    await pages.open('A', fetch);
    expect(fetch).toHaveBeenCalledTimes(4);
    await pages.loadMore('A', fetch);
    expect(pages.group('A')).toMatchObject({
      rows: [],
      loaded: false,
      loading: false,
      error: {},
    });
    await pages.loadMore('A', fetch);
    expect(pages.group('A')).toMatchObject({
      rows: [{ id: 'kept-id' }, { id: 'fresh-first' }],
      canLoadMore: true,
      error: null,
    });
    expect(pages.group('B')).toBe(cachedB);
    await pages.loadMore('A', fetch);
    await pages.loadMore('B', fetch);
    expect(fetch.mock.calls).toEqual([
      ['A', undefined],
      ['B', undefined],
      ['A', 'reusable'],
      ['A', 'expired'],
      ['A', undefined],
      ['A', undefined],
      ['A', 'reusable'],
      ['B', 'B-next'],
    ]);
    expect(pages.group('A').rows).toEqual([
      { id: 'kept-id' },
      { id: 'fresh-first' },
      { id: 'fresh-next' },
    ]);
    expect(pages.group('B').rows).toEqual([{ id: 'B-first' }, { id: 'B-last' }]);
  });

  it('deduplicates IDs within and between batches and stops a cycle of reused cursors', async () => {
    const pages = new CropVarietyPages<Row>();
    const fetch =
      vi.fn<(id: string, cursor: string | undefined) => Promise<CropVarietyBatch<Row>>>();
    fetch
      .mockResolvedValueOnce({ rows: [{ id: '1' }, { id: '1' }], nextCursor: 'first' })
      .mockResolvedValueOnce({ rows: [{ id: '1' }, { id: '2' }], nextCursor: 'second' })
      .mockResolvedValueOnce({ rows: [], nextCursor: 'first' });
    await pages.open('A', fetch);
    await pages.loadMore('A', fetch);
    await pages.loadMore('A', fetch);
    await pages.loadMore('A', fetch);
    expect(fetch).toHaveBeenCalledTimes(3);
    expect(pages.group('A')).toMatchObject({
      rows: [{ id: '1' }, { id: '2' }],
      canLoadMore: false,
    });
  });

  it.each(['success', 'cursor rejection'])(
    'ignores late %s after the filter changes',
    async (outcome) => {
      const pages = new CropVarietyPages<Row>();
      const old = pendingBatch();
      const current = pendingBatch();
      pages.setFilter('first');
      await pages.open('A', async () => ({ rows: [{ id: 'old-first' }], nextCursor: 'old-next' }));
      const oldLoad = pages.loadMore('A', () => old.promise);
      pages.setFilter('second');
      const currentLoad = pages.open('A', () => current.promise);
      if (outcome === 'success') old.resolve({ rows: [{ id: 'old' }], nextCursor: 'old' });
      else old.reject(rejectedCursor());
      await oldLoad;
      expect(pages.group('A')).toMatchObject({ rows: [], loading: true, error: null });
      current.resolve({ rows: [{ id: 'new' }] });
      await currentLoad;
      expect(pages.group('A')).toMatchObject({ rows: [{ id: 'new' }], loading: false });
    },
  );

  it('expires exactly one written group, rejects its in-flight result, and disposes on exit', async () => {
    const pages = new CropVarietyPages<Row>();
    const old = pendingBatch();
    const pending = pages.open('A', () => old.promise);
    const fetch = vi.fn(async (id: string) => ({ rows: [{ id }] }));
    await pages.open('B', fetch);
    const cached = pages.group('B');
    pages.invalidate('A');
    await pages.open('A', fetch);
    old.resolve({ rows: [{ id: 'stale' }] });
    await pending;
    expect(pages.group('A').rows).toEqual([{ id: 'A' }]);
    expect(pages.group('B')).toBe(cached);
    pages.dispose();
    await pages.open('B', fetch);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(pages.group('B').loaded).toBe(false);
  });
});
