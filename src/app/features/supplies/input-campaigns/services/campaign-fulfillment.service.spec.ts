import { TestBed } from '@angular/core/testing';
import { Api } from '@api/api';
import { CampaignFulfillmentService } from './campaign-fulfillment.service';

describe('CampaignFulfillmentService.collect', () => {
  const page = (pageNumber: number, totalCount: number) => ({
    items: Array.from({ length: Math.min(25, totalCount - (pageNumber - 1) * 25) }, (_, index) => ({
      id: String((pageNumber - 1) * 25 + index),
    })),
    metadata: {
      pageNumber,
      pageSize: 25,
      totalCount,
      totalPages: Math.ceil(totalCount / 25),
      hasNextPage: pageNumber * 25 < totalCount,
      hasPreviousPage: pageNumber > 1,
    },
  });

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [{ provide: Api, useValue: { invoke: vi.fn() } }],
    });
  });

  it.each([0, 1, 25, 26, 50, 51])('reads all %i records in order', async (total) => {
    const service = TestBed.inject(CampaignFulfillmentService);
    const result = await service.collect(
      async (n) => page(n, total),
      () => true,
    );
    expect(result.map((row) => row.id)).toEqual(Array.from({ length: total }, (_, i) => String(i)));
  });

  it.each([
    { totalCount: -1 },
    { totalCount: 1.5 },
    { pageSize: 24 },
    { totalPages: 3 },
    { pageNumber: 2 },
    { hasNextPage: true },
  ])('rejects inconsistent metadata %o', async (delta) => {
    const service = TestBed.inject(CampaignFulfillmentService);
    const data = page(1, 1);
    Object.assign(data.metadata, delta);
    await expect(
      service.collect(
        async () => data,
        () => true,
      ),
    ).rejects.toThrow('Inconsistent fulfillment page');
  });

  it('rejects a changing count, short page or duplicate identifier across pages', async () => {
    const service = TestBed.inject(CampaignFulfillmentService);
    await expect(
      service.collect(
        async (n) => page(n, n === 1 ? 26 : 27),
        () => true,
      ),
    ).rejects.toThrow('Inconsistent fulfillment page');
    await expect(
      service.collect(
        async () => ({ ...page(1, 1), items: [] }),
        () => true,
      ),
    ).rejects.toThrow('Inconsistent fulfillment page');
    for (const id of ['', '0']) {
      await expect(
        service.collect(
          async (n) => (n === 1 ? page(1, 26) : { ...page(2, 26), items: [{ id }] }),
          () => true,
        ),
      ).rejects.toThrow('Invalid fulfillment row');
    }
  });

  it('discards a stale response and avoids fetching after a session change', async () => {
    const service = TestBed.inject(CampaignFulfillmentService);
    let active = true;
    const read = vi.fn(async () => {
      active = false;
      return page(1, 1);
    });
    await expect(service.collect(read, () => active)).rejects.toThrow(
      'Inconsistent fulfillment page',
    );
    await expect(service.collect(read, () => active)).rejects.toThrow('View changed');
    expect(read).toHaveBeenCalledTimes(1);
  });
});
