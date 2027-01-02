import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { PaginatedListOfOwnedOrchardResponse } from '@api/models/paginated-list-of-owned-orchard-response';
import { AuthService } from '@core/auth/auth.service';
import { SelectedOrchardContextService as OrchardContextService } from '@core/orchard-context/services/selected-orchard-context.service';
import { provideTranslateService } from '@ngx-translate/core';
import { Dialog } from 'primeng/dialog';
import { OrchardPicker } from './orchard-picker';

const firstId = '11111111-1111-1111-1111-111111111111';
const secondId = '22222222-2222-2222-2222-222222222222';
const page: PaginatedListOfOwnedOrchardResponse = {
  items: [
    { id: firstId, orchardName: 'Bac Giang', address: 'BG', status: 'Active', hasBoundary: true },
    {
      id: secondId,
      orchardName: 'Bac Ninh',
      address: 'BN',
      status: 'Inactive',
      hasBoundary: false,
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
};

/**
 * Creates an externally settled page response to test stale completions.
 * @returns Deferred page promise with its completion callbacks.
 */
function deferredPage(): {
  promise: Promise<PaginatedListOfOwnedOrchardResponse>;
  resolve: (value: PaginatedListOfOwnedOrchardResponse) => void;
  reject: (reason: Error) => void;
} {
  let resolve: (value: PaginatedListOfOwnedOrchardResponse) => void = () => undefined;
  let reject: (reason: Error) => void = () => undefined;
  const promise = new Promise<PaginatedListOfOwnedOrchardResponse>((accept, fail) => {
    resolve = accept;
    reject = fail;
  });
  return { promise, resolve, reject };
}

describe('OrchardPicker', () => {
  const epoch = signal(1);
  const pendingWrites = signal(false);
  const switching = signal(false);
  const context = {
    data: signal({ orchardName: 'Current A' }),
    orchardId: signal(firstId),
    hasPendingWrites: pendingWrites,
    switching,
    isError: signal(false),
    getOwnedOrchardsPage:
      vi.fn<
        (pageNumber: number, search?: string) => Promise<PaginatedListOfOwnedOrchardResponse>
      >(),
    selectOrchard: vi.fn<(id: string) => Promise<boolean>>(),
  };
  let fixture: ComponentFixture<OrchardPicker>;

  beforeEach(async () => {
    epoch.set(1);
    pendingWrites.set(false);
    switching.set(false);
    context.getOwnedOrchardsPage.mockReset().mockResolvedValue(page);
    context.selectOrchard.mockReset().mockResolvedValue(false);
    context.isError.set(false);
    TestBed.configureTestingModule({
      imports: [OrchardPicker],
      providers: [
        provideTranslateService(),
        { provide: OrchardContextService, useValue: context },
        {
          provide: AuthService,
          useValue: {
            sessionEpoch: epoch,
            currentRole: signal('OrchardOwner'),
            sessionState: signal('authenticated'),
          },
        },
      ],
    });
    fixture = TestBed.createComponent(OrchardPicker);
    await fixture.whenStable();
  });

  afterEach(() => TestBed.resetTestingModule());

  /**
   * Clicks a rendered native button by its English i18n fallback label.
   * @param text - Accessible visible button text.
   * @returns Void.
   */
  function click(text: string): void {
    const root: HTMLElement = fixture.nativeElement;
    const button = [...root.querySelectorAll('button')].find(
      (candidate) => candidate.textContent?.trim() === text,
    );
    if (!button) {
      throw new Error(`Button not found: ${text}`);
    }
    button.click();
  }

  /**
   * Opens the selector using its actual rendered trigger.
   * @returns Resolves after the selected page renders.
   */
  async function open(): Promise<void> {
    click('Switch orchard');
    await fixture.whenStable();
  }

  it('loads one page only, includes inactive orchards, searches and paginates on the server', async () => {
    await open();
    expect(context.getOwnedOrchardsPage).toHaveBeenCalledExactlyOnceWith(1, '');
    const root: HTMLElement = fixture.nativeElement;
    expect(root.textContent).toContain('Bac Giang');
    expect(root.textContent).toContain('Bac Ninh');
    expect(root.textContent).toContain('Inactive');
    expect(context.selectOrchard).not.toHaveBeenCalled();
    click('Next');
    await fixture.whenStable();
    expect(context.getOwnedOrchardsPage).toHaveBeenLastCalledWith(2, '');
    const input = root.querySelector('input');
    if (!(input instanceof HTMLInputElement)) {
      throw new Error('Search input not found.');
    }
    input.value = 'Bac Ninh';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    root
      .querySelector('form')
      ?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await fixture.whenStable();
    expect(context.getOwnedOrchardsPage).toHaveBeenLastCalledWith(1, 'Bac Ninh');
  });

  it('keeps A on discard rejection and closes only when selection succeeds', async () => {
    await open();
    click('Select');
    await fixture.whenStable();
    expect(context.selectOrchard).toHaveBeenCalledWith(secondId);
    const dialog = fixture.debugElement.query(By.directive(Dialog)).componentInstance;
    expect(dialog).toBeInstanceOf(Dialog);
    if (!(dialog instanceof Dialog)) {
      throw new Error('Dialog not found.');
    }
    expect(dialog.visible).toBe(true);
    context.selectOrchard.mockResolvedValue(true);
    click('Select');
    await fixture.whenStable();
    expect(dialog.visible).toBe(false);
  });

  it('routes the dialog X/Escape visibility output to close without selecting', async () => {
    const response = deferredPage();
    context.getOwnedOrchardsPage.mockReturnValue(response.promise);
    await open();
    const dialog = fixture.debugElement.query(By.directive(Dialog)).componentInstance;
    if (!(dialog instanceof Dialog)) {
      throw new Error('Dialog not found.');
    }
    dialog.visibleChange.emit(false);
    await fixture.whenStable();
    response.resolve(page);
    await fixture.whenStable();
    expect(dialog.visible).toBe(false);
    expect(context.selectOrchard).not.toHaveBeenCalled();
    expect(fixture.nativeElement.textContent).not.toContain('Bac Ninh');
  });

  it('ignores a prior page failure and finally while the reopened page remains pending', async () => {
    const old = deferredPage();
    const current = deferredPage();
    context.getOwnedOrchardsPage
      .mockReturnValueOnce(old.promise)
      .mockReturnValueOnce(current.promise);
    await open();
    const dialog = fixture.debugElement.query(By.directive(Dialog)).componentInstance;
    if (!(dialog instanceof Dialog)) {
      throw new Error('Dialog not found.');
    }
    dialog.visibleChange.emit(false);
    await fixture.whenStable();
    await open();
    old.reject(new Error('Old failure'));
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain('Loading orchards...');
    expect(fixture.nativeElement.textContent).not.toContain(
      'Unable to load your orchards. Please try again.',
    );
    current.resolve(page);
    await current.promise;
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain('Bac Ninh');
  });

  it('closes on session change and never renders the old session page', async () => {
    const old = deferredPage();
    context.getOwnedOrchardsPage.mockReturnValue(old.promise);
    await open();
    epoch.set(2);
    await fixture.whenStable();
    old.resolve(page);
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).not.toContain('Bac Ninh');
    expect(context.selectOrchard).not.toHaveBeenCalled();
  });

  it('blocks opening while a write or switch is pending', async () => {
    pendingWrites.set(true);
    await fixture.whenStable();
    click('Switch orchard');
    expect(context.getOwnedOrchardsPage).not.toHaveBeenCalled();
    pendingWrites.set(false);
    switching.set(true);
    await fixture.whenStable();
    click('Switch orchard');
    expect(context.getOwnedOrchardsPage).not.toHaveBeenCalled();
  });

  it('shows a current list error and recovers on a new search', async () => {
    context.getOwnedOrchardsPage.mockRejectedValueOnce(new Error('List unavailable'));
    await open();
    expect(fixture.nativeElement.textContent).toContain(
      'Unable to load your orchards. Please try again.',
    );
    expect(fixture.nativeElement.textContent).not.toContain('Loading orchards...');
    const root: HTMLElement = fixture.nativeElement;
    root
      .querySelector('form')
      ?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await fixture.whenStable();
    expect(root.textContent).toContain('Bac Ninh');
    expect(root.textContent).not.toContain('Unable to load your orchards. Please try again.');
  });

  it.each(['rejected', 'exception'])(
    'shows a current switch %s without closing the selector',
    async (failure) => {
      await open();
      if (failure === 'exception') {
        context.selectOrchard.mockRejectedValueOnce(new Error('Guard unavailable'));
      } else {
        context.isError.set(true);
      }
      click('Select');
      await fixture.whenStable();
      expect(fixture.nativeElement.textContent).toContain(
        'Unable to switch orchards. Please try again.',
      );
      expect(fixture.nativeElement.textContent).toContain('Bac Ninh');
      expect(context.orchardId()).toBe(firstId);
    },
  );

  it('ignores a selection failure from the previous session', async () => {
    let rejectSelection: (reason: Error) => void = () => undefined;
    context.selectOrchard.mockReturnValueOnce(
      new Promise<boolean>((_resolve, reject) => {
        rejectSelection = reject;
      }),
    );
    await open();
    click('Select');
    epoch.set(2);
    await fixture.whenStable();
    rejectSelection(new Error('Old selection failure'));
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).not.toContain(
      'Unable to switch orchards. Please try again.',
    );
    expect(context.orchardId()).toBe(firstId);
  });

  it('shows an empty result without changing the selected orchard', async () => {
    context.getOwnedOrchardsPage.mockResolvedValue({
      items: [],
      metadata: {
        pageNumber: 1,
        pageSize: 20,
        totalCount: 0,
        totalPages: 0,
        hasNextPage: false,
        hasPreviousPage: false,
      },
    });
    await open();
    expect(fixture.nativeElement.textContent).toContain('No orchards found.');
    expect(context.orchardId()).toBe(firstId);
    expect(context.selectOrchard).not.toHaveBeenCalled();
  });
});
