import { Location } from '@angular/common';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { filter, firstValueFrom } from 'rxjs';
import {
  ActivatedRoute,
  convertToParamMap,
  NavigationEnd,
  provideRouter,
  Router,
} from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { injectListRouteQuery, readListPageIndex, readSingleListParam } from './list-route-query';

@Component({ template: '' })
class RouteQueryTestList {
  readonly query = injectListRouteQuery();
  readonly page = signal<string | null>(null);

  constructor() {
    this.query.watch((params) => this.page.set(readSingleListParam(params, 'PageNumber')));
  }
}

describe('injectListRouteQuery', () => {
  it('merges owned keys, preserves unrelated keys and fragments, and restores browser history', async () => {
    TestBed.configureTestingModule({
      providers: [provideRouter([{ path: 'list', component: RouteQueryTestList }])],
    });
    const harness = await RouterTestingHarness.create();
    const list = await harness.navigateByUrl(
      '/list?PageNumber=2&Other=one&Other=two#rows',
      RouteQueryTestList,
    );
    const router = TestBed.inject(Router);
    const location = TestBed.inject(Location);
    router.setUpLocationChangeListener();
    const navigate = vi.spyOn(router, 'navigateByUrl');
    expect(list.page()).toBe('2');
    list.query.update({ PageNumber: 2 });
    expect(navigate).not.toHaveBeenCalled();

    let end = firstValueFrom(router.events.pipe(filter((event) => event instanceof NavigationEnd)));
    list.query.update({ PageNumber: 4, PageSize: 25 });
    await end;
    expect(router.parseUrl(router.url).queryParamMap.getAll('Other')).toEqual(['one', 'two']);
    expect(router.parseUrl(router.url).fragment).toBe('rows');
    expect(list.page()).toBe('4');

    end = firstValueFrom(router.events.pipe(filter((event) => event instanceof NavigationEnd)));
    location.back();
    await end;
    expect(list.page()).toBe('2');

    end = firstValueFrom(router.events.pipe(filter((event) => event instanceof NavigationEnd)));
    location.forward();
    await end;
    expect(list.page()).toBe('4');
  });

  it('seeds standalone lists from an available snapshot and applies updates locally', () => {
    TestBed.configureTestingModule({
      providers: [
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { queryParamMap: convertToParamMap({ PageNumber: '3' }) } },
        },
      ],
    });
    const fixture = TestBed.createComponent(RouteQueryTestList);
    expect(fixture.componentInstance.page()).toBe('3');
    fixture.componentInstance.query.update({ PageNumber: 4 });
    expect(fixture.componentInstance.page()).toBe('4');
  });

  it('ignores invalid page numbers and keeps a safe API offset', () => {
    expect(readListPageIndex('10', 25)).toBe(9);
    for (const input of ['-1', '0x10', '9e2', '1.5', '0', '99999999']) {
      expect(readListPageIndex(input, 25)).toBe(0);
    }
  });
});
