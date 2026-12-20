import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { Select } from 'primeng/select';
import { provideTranslateService } from '@ngx-translate/core';
import { FruitTypePicker } from './fruit-type-picker';
import { FruitTypesGetPaged$Params } from '@api/fn/fruit-types/fruit-types-get-paged';
import {
  FruitTypeResponse as FruitTypeDto,
  PaginatedListOfFruitTypeResponse as PaginatedListOfFruitTypeDto,
} from '@api/models';

describe('Fruit type picker remote pagination', () => {
  it('loads subsequent backend pages rather than assuming the first page contains every parent', async () => {
    const id = '11111111-1111-4111-8111-111111111111';
    const first = {
      items: [
        {
          id,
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

  it('keeps the chosen ID and latest name when a duplicate label is renamed and leaves the results', async () => {
    const firstId = '11111111-1111-4111-8111-111111111111';
    const selectedId = '22222222-2222-4222-8222-222222222222';
    const firstItem = {
      id: firstId,
      name: 'Apple',
      description: null,
      status: 'Active',
      rowVersion: 'AAAAAAAAAAE=',
    } satisfies FruitTypeDto;
    const secondItem = { ...firstItem, id: selectedId };
    const freshFirstItem = { ...firstItem, name: 'Apricot' };
    const thirdItem = {
      ...firstItem,
      id: '33333333-3333-4333-8333-333333333333',
      name: 'Cherry',
    };
    const page = {
      items: [firstItem, secondItem],
      metadata: {
        pageNumber: 1,
        pageSize: 20,
        totalCount: 21,
        totalPages: 2,
        hasNextPage: true,
        hasPreviousPage: false,
      },
    } satisfies PaginatedListOfFruitTypeDto;
    const load = vi
      .fn<(params: FruitTypesGetPaged$Params) => Promise<PaginatedListOfFruitTypeDto>>()
      .mockResolvedValueOnce(page)
      .mockResolvedValueOnce({
        items: [thirdItem, { ...secondItem, name: 'Pear' }, freshFirstItem],
        metadata: { ...page.metadata, pageNumber: 2, hasNextPage: false, hasPreviousPage: true },
      })
      .mockResolvedValueOnce({
        items: [{ ...secondItem, name: 'Plum' }],
        metadata: { ...page.metadata, totalCount: 1, totalPages: 1, hasNextPage: false },
      })
      .mockResolvedValueOnce({
        items: [firstItem],
        metadata: { ...page.metadata, totalCount: 1, totalPages: 1, hasNextPage: false },
      });
    TestBed.configureTestingModule({
      imports: [FruitTypePicker],
      providers: [provideTranslateService({ lang: 'en' })],
    });
    const fixture = TestBed.createComponent(FruitTypePicker);
    const changes: string[] = [];
    fixture.componentInstance.valueChange.subscribe((value) => {
      changes.push(value);
      fixture.componentRef.setInput('value', value);
    });
    fixture.componentRef.setInput('inputId', 'duplicate-parent');
    fixture.componentRef.setInput('loadPage', load);
    await fixture.whenStable();

    const root: unknown = fixture.nativeElement;
    if (!(root instanceof HTMLElement)) throw new Error('Missing picker element');
    const select = root.querySelector<HTMLElement>('#duplicate-parent');
    const search = root.querySelector<HTMLInputElement>('#duplicate-parent-search');
    const submit = root.querySelector<HTMLButtonElement>('button');
    if (!select || !search || !submit) throw new Error('Missing fruit type picker controls');
    select.click();
    await fixture.whenStable();
    const options = Array.from(document.querySelectorAll<HTMLElement>('[role="option"]'));
    expect(options.map((option) => option.textContent?.trim())).toEqual(['Apple', 'Apple']);
    options[1]?.click();
    await fixture.whenStable();
    expect(changes).toEqual([selectedId]);
    expect(select.textContent?.trim()).toBe('Apple');

    const more = Array.from(root.querySelectorAll('button')).find((button) =>
      button.textContent?.includes('Load more fruit types'),
    );
    if (!more) throw new Error('Missing fruit type pagination control');
    more.click();
    await fixture.whenStable();
    expect(load).toHaveBeenLastCalledWith({ PageNumber: 2, PageSize: 20 });
    expect(select.textContent?.trim()).toBe('Pear');
    expect(changes).toEqual([selectedId]);
    expect(root.textContent).not.toContain('Load more fruit types');
    const renderedSelect = fixture.debugElement.query(By.directive(Select)).injector.get(Select);
    expect(renderedSelect.options).toEqual([
      freshFirstItem,
      { ...secondItem, name: 'Pear' },
      thirdItem,
    ]);

    search.value = 'Plum';
    search.dispatchEvent(new Event('input'));
    submit.click();
    await fixture.whenStable();
    expect(load).toHaveBeenLastCalledWith({ PageNumber: 1, PageSize: 20, SearchTerm: 'Plum' });
    expect(select.textContent?.trim()).toBe('Plum');
    expect(changes).toEqual([selectedId]);

    search.value = 'Apple';
    search.dispatchEvent(new Event('input'));
    submit.click();
    await fixture.whenStable();
    expect(load).toHaveBeenLastCalledWith({ PageNumber: 1, PageSize: 20, SearchTerm: 'Apple' });
    expect(select.textContent?.trim()).toBe('Plum');
    expect(fixture.componentInstance.value()).toBe(selectedId);
    expect(changes).toEqual([selectedId]);
  });
});
