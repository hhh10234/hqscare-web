import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { MissingTranslationHandler, provideTranslateService } from '@ngx-translate/core';
import { BehaviorSubject } from 'rxjs';
import { Tooltip } from 'primeng/tooltip';
import { OrchardOwnerResponse as OrchardOwnerDto } from '@api/models';
import { AppMissingTranslationHandler } from '@core/i18n/app-missing-translation.handler';
import { OrchardOwnersService } from './services/orchard-owners.service';
import { OwnerList } from './owner-list';

class ListHarness extends OwnerList {
  readonly testing = {
    rows: this.rows,
    error: this.error,
    loadFailed: this.loadFailed,
    pageSize: this.pageSize,
    load: this.load.bind(this),
    paginate: this.paginate.bind(this),
    retry: this.retry.bind(this),
  };
}

const metadata = {
  pageNumber: 1,
  pageSize: 25,
  totalCount: 0,
  totalPages: 0,
  hasPreviousPage: false,
  hasNextPage: false,
};

describe('OwnerList', () => {
  const service = { list: vi.fn(), create: vi.fn() };
  let query: BehaviorSubject<ReturnType<typeof convertToParamMap>>;
  let router: Router;

  beforeEach(() => {
    vi.resetAllMocks();
    service.list.mockResolvedValue({ items: [], metadata });
    query = new BehaviorSubject(convertToParamMap({}));
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: OrchardOwnersService, useValue: service },
        { provide: ActivatedRoute, useValue: { queryParamMap: query } },
        provideTranslateService({
          lang: 'en',
          missingTranslationHandler: {
            provide: MissingTranslationHandler,
            useClass: AppMissingTranslationHandler,
          },
        }),
      ],
    });
    router = TestBed.inject(Router);
    vi.spyOn(router, 'navigate').mockResolvedValue(true);
  });

  it('retries the failed owner directory page once, without refreshing in the empty state', async () => {
    query.next(convertToParamMap({ PageNumber: '3', PageSize: '25' }));
    service.list.mockRejectedValueOnce(new Error('Offline'));
    const fixture = TestBed.createComponent(OwnerList);
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    const retry = Array.from(root.querySelectorAll('button')).find(
      (button) => button.textContent?.trim() === 'Retry',
    );
    expect(retry).toBeDefined();
    retry?.click();
    await fixture.whenStable();
    expect(service.list).toHaveBeenCalledTimes(2);
    expect(service.list).toHaveBeenLastCalledWith({ PageNumber: 3, PageSize: 25 });
    expect(service.create).not.toHaveBeenCalled();
    expect(
      root.querySelector(
        'button .pi-refresh, button.pi-refresh, [aria-label*="Refresh" i], [title*="Refresh" i], [aria-label="Reload record"], [title="Reload record"]',
      ),
    ).toBeNull();
    expect(
      Array.from(root.querySelectorAll('button'), (button) => button.textContent?.trim()),
    ).not.toContainEqual(expect.stringMatching(/^(?:Refresh|Reload record|Retry)$/i));
  });

  it('loads page one with the default size', async () => {
    const view = TestBed.runInInjectionContext(() => new ListHarness()).testing;
    await view.load();
    expect(service.list).toHaveBeenCalledWith({ PageNumber: 1, PageSize: 25 });
  });

  it('rejects an invalid page query without calling the API, and retry resets it', async () => {
    query.next(convertToParamMap({ PageNumber: '0', PageSize: '7' }));
    const view = TestBed.runInInjectionContext(() => new ListHarness()).testing;
    expect(service.list).not.toHaveBeenCalled();
    expect(view.loadFailed()).toBe(true);
    await view.retry();
    expect(router.navigate).toHaveBeenCalledWith(
      [],
      expect.objectContaining({
        queryParams: { PageNumber: null, PageSize: null },
        queryParamsHandling: 'merge',
        preserveFragment: true,
      }),
    );
  });

  it('keeps the page index when only paging and restarts at page one when the size changes', async () => {
    const view = TestBed.runInInjectionContext(() => new ListHarness()).testing;
    await view.paginate({ pageIndex: 2, pageSize: 25, first: 50 });
    expect(router.navigate).toHaveBeenLastCalledWith(
      [],
      expect.objectContaining({ queryParams: { PageNumber: 3, PageSize: 25 } }),
    );
    await view.paginate({ pageIndex: 2, pageSize: 50, first: 100 });
    expect(router.navigate).toHaveBeenLastCalledWith(
      [],
      expect.objectContaining({ queryParams: { PageNumber: 1, PageSize: 50 } }),
    );
  });

  it('lists owners without an orchard and links only linked orchards to their detail page', async () => {
    const orchardId = '22222222-2222-4222-8222-222222222222';
    const orchardName = 'Vuon A '.repeat(12).trim();
    const owner: OrchardOwnerDto = {
      id: '11111111-1111-4111-8111-111111111111',
      username: 'owner01',
      fullName: 'Nguyen Van A',
      email: 'a@example.com',
      emailVerified: false,
      phoneNumber: '0912345678',
      role: 'OrchardOwner',
      isActive: true,
      effectiveStatus: 'Active',
      orchardId: null,
      orchardName: null,
      orchardAddress: null,
      createdAt: '2026-11-26T00:00:00Z',
      rowVersion: 'AAAAAAAAB9E=',
    };
    service.list.mockResolvedValue({
      items: [
        owner,
        { ...owner, id: '33333333-3333-4333-8333-333333333333', orchardId, orchardName },
      ],
      metadata: { ...metadata, totalCount: 2, totalPages: 1 },
    });
    const fixture = TestBed.createComponent(OwnerList);
    await fixture.whenStable();
    const root: unknown = fixture.nativeElement;
    if (!(root instanceof HTMLElement)) throw new Error('Missing owner list');
    await vi.waitFor(() => expect(root.querySelectorAll('tbody tr')).toHaveLength(2));
    const links = Array.from(root.querySelectorAll('a')).filter((a) =>
      a.getAttribute('href')?.startsWith('/member-management/member-orchards/'),
    );
    expect(links.map((a) => a.getAttribute('href'))).toEqual([
      `/member-management/member-orchards/${orchardId}`,
    ]);
    const linkedOrchard = links[0];
    expect(linkedOrchard?.textContent?.trim()).toBe(orchardName);
    expect(linkedOrchard?.tabIndex).toBe(0);
    expect(linkedOrchard?.querySelector('[tabindex], button, a, app-table-text')).toBeNull();
    const anchorTooltip = fixture.debugElement
      .queryAll(By.directive(Tooltip))
      .find((element) => element.nativeElement === linkedOrchard)
      ?.injector.get(Tooltip);
    expect(anchorTooltip?.content).toBe(orchardName);
    expect(anchorTooltip?.tooltipEvent).toBe('both');
    expect(anchorTooltip?.showOnEllipsis).toBe(true);
    expect(root.textContent).toContain('No linked orchard');
  });

  it('keeps the typed owner draft on Escape when discard is declined, then closes and returns focus', async () => {
    const fixture = TestBed.createComponent(OwnerList);
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    const trigger = [...root.querySelectorAll('button')].find(
      (button) => button.textContent?.trim() === 'Create owner account',
    );
    if (!trigger) throw new Error('Missing owner list creation button');
    trigger.click();
    await fixture.whenStable();
    const username = root.querySelector<HTMLInputElement>('app-owner-create #owner-username');
    if (!username) throw new Error('Missing owner form input');
    username.value = 'draft_owner';
    username.dispatchEvent(new Event('input', { bubbles: true }));
    expect(fixture.componentInstance.hasUnsavedChanges()).toBe(true);
    username.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await vi.waitFor(() => {
      const stay = [...document.querySelectorAll('button')].find(
        (button) => button.textContent?.trim() === 'Stay on page',
      );
      if (!stay) throw new Error('Missing owner draft confirmation');
      stay.click();
    });
    await fixture.whenStable();
    expect(username.value).toBe('draft_owner');
    expect(username.isConnected).toBe(true);
    const cancel = [...root.querySelectorAll('app-owner-create button')].find(
      (button) => button.textContent?.trim() === 'Cancel',
    );
    if (!cancel || !(cancel instanceof HTMLButtonElement))
      throw new Error('Missing owner draft cancel button');
    cancel.click();
    await vi.waitFor(() => {
      const discard = [...document.querySelectorAll('button')].find(
        (button) => button.textContent?.trim() === 'Discard and leave',
      );
      if (!discard) throw new Error('Missing owner discard action');
      discard.click();
    });
    await vi.waitFor(() => {
      expect(root.querySelector('app-owner-create')).toBeNull();
      expect(document.activeElement).toBe(trigger);
    });
    expect(fixture.componentInstance.hasUnsavedChanges()).toBe(false);
    expect(service.create).not.toHaveBeenCalled();
  });
});
