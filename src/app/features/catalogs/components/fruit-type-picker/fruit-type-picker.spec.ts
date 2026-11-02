import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { FruitTypePicker } from './fruit-type-picker';
import { FruitTypesGetPaged$Params } from '@api/fn/fruit-types/fruit-types-get-paged';
import { PaginatedListOfFruitTypeDto } from '@api/models';

describe('Fruit type picker remote pagination', () => {
  it('loads subsequent backend pages rather than assuming the first page contains every parent', async () => {
    const id = '11111111-1111-4111-8111-111111111111';
    const first = {
      items: [
        {
          id,
          code: 'A',
          name: 'Apple',
          description: null,
          status: 'Active',
          rowVersion: 'AAAAAAAAAAE=',
        },
      ],
      metadata: {
        pageNumber: 1,
        pageSize: 20,
        totalCount: 21,
        totalPages: 2,
        hasNextPage: true,
        hasPreviousPage: false,
      },
    } satisfies PaginatedListOfFruitTypeDto;
    const second = {
      ...first,
      items: [],
      metadata: { ...first.metadata, pageNumber: 2, hasNextPage: false, hasPreviousPage: true },
    } satisfies PaginatedListOfFruitTypeDto;
    const load = vi
      .fn<(params: FruitTypesGetPaged$Params) => Promise<PaginatedListOfFruitTypeDto>>()
      .mockResolvedValueOnce(first)
      .mockResolvedValueOnce(second);
    TestBed.configureTestingModule({
      imports: [FruitTypePicker],
      providers: [provideTranslateService({ lang: 'en' })],
    });
    const fixture = TestBed.createComponent(FruitTypePicker);
    fixture.componentRef.setInput('inputId', 'parent');
    fixture.componentRef.setInput('loadPage', load);
    fixture.detectChanges();
    await load.mock.results[0]?.value;
    await fixture.whenStable();
    expect(load).toHaveBeenCalledWith({ PageNumber: 1, PageSize: 20 });
    const root: unknown = fixture.nativeElement;
    if (!(root instanceof HTMLElement)) throw new Error('Missing picker element');
    const more = Array.from(root.querySelectorAll('button')).find((button) =>
      button.textContent?.includes('Load more fruit types'),
    );
    expect(root.textContent).toContain('Load more fruit types');
    expect(more).toBeDefined();
    more?.click();
    await fixture.whenStable();
    expect(load).toHaveBeenLastCalledWith({ PageNumber: 2, PageSize: 20 });
    expect(root.textContent).not.toContain('Load more fruit types');
  });
});
