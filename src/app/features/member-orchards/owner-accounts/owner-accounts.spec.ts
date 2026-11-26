import { By } from '@angular/platform-browser';
import { AppPaginationComponent } from '@shared/components/app-pagination/app-pagination';
import { AppMissingTranslationHandler } from '@core/i18n/app-missing-translation.handler';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { MissingTranslationHandler, provideTranslateService } from '@ngx-translate/core';
import { HttpErrorResponse } from '@angular/common/http';
import {
  CreateOrchardOwnerCommand,
  OrchardOwnerDto,
  PaginatedListOfOrchardOwnerDto,
} from '@api/models';
import { MemberOrchardsService } from '../services/member-orchards.service';
import { OwnerAccounts } from './owner-accounts';

const draft: CreateOrchardOwnerCommand = {
  username: 'owner_01',
  email: 'owner@example.com',
  fullName: ' Example Owner ',
  phoneNumber: '0912345678',
  initialPassword: 'Example123!',
};
const owner: OrchardOwnerDto = {
  id: '22222222-2222-4222-8222-222222222222',
  username: 'owner_01',
  fullName: 'Example Owner',
  email: 'owner@example.com',
  emailVerified: true,
  phoneNumber: '0912345678',
  role: 'OrchardOwner',
  orchardId: null,
  orchardName: null,
  orchardAddress: null,
  isActive: true,
  effectiveStatus: 'Active',
  createdAt: '2026-11-24T00:00:00Z',
  rowVersion: 'version',
};
const page: PaginatedListOfOrchardOwnerDto = {
  items: [owner],
  metadata: {
    pageNumber: 1,
    pageSize: 25,
    totalCount: 1,
    totalPages: 1,
    hasNextPage: false,
    hasPreviousPage: false,
  },
};
class AccountsHarness extends OwnerAccounts {
  readonly testing = {
    form: this.form,
    submit: this.submit.bind(this),
    load: this.load.bind(this),
    error: this.error,
    saving: this.saving,
    created: this.created,
    rows: this.rows,
    paginate: this.paginate.bind(this),
    pageSize: this.pageSize,
    loadFailed: this.loadFailed,
  };
}

describe('Independent owner accounts', () => {
  const service = { owners: vi.fn(), createOwner: vi.fn() };
  beforeEach(() => {
    vi.resetAllMocks();
    service.owners.mockResolvedValue(page);
    service.createOwner.mockResolvedValue({ ...owner, orchardId: null });
    TestBed.configureTestingModule({
      providers: [{ provide: MemberOrchardsService, useValue: service }],
    });
  });
  it('creates exactly five fields without orchardId or actor and reloads all accounts', async () => {
    const view = TestBed.runInInjectionContext(() => new AccountsHarness()).testing;
    await view.submit();
    expect(service.createOwner).not.toHaveBeenCalled();
    view.form.setValue(draft);
    await view.submit();
    expect(service.createOwner).toHaveBeenCalledExactlyOnceWith({
      body: { ...draft, fullName: 'Example Owner' },
    });
    expect(service.owners).toHaveBeenCalledWith({ PageNumber: 1, PageSize: 25 });
    expect(view.form.controls.initialPassword.value).toBe('');
    expect(view.created()).toBe(true);
    expect(view.rows()[0].orchardId).toBeNull();
    expect(view.saving()).toBe(false);
    await view.load(2);
    expect(service.owners).toHaveBeenLastCalledWith({ PageNumber: 2, PageSize: 25 });
  });
  it.each([
    ['username', 'ab'],
    ['username', 'bad user'],
    ['email', 'not-email'],
    ['phoneNumber', '123'],
    ['phoneNumber', 'abcdefgh'],
    ['initialPassword', 'short'],
    ['initialPassword', 'lowercase123!'],
    ['initialPassword', 'UPPERCASE123!'],
    ['initialPassword', 'Exampleabc!'],
    ['initialPassword', 'Example123_'],
    ['fullName', ' '.repeat(4)],
  ])('rejects invalid %s input', async (field, value) => {
    const view = TestBed.runInInjectionContext(() => new AccountsHarness()).testing;
    view.form.setValue({ ...draft, [field]: value });
    await view.submit();
    expect(view.form.invalid).toBe(true);
    expect(service.createOwner).not.toHaveBeenCalled();
  });
  it.each([
    ['User.UsernameAlreadyExists', 'username'],
    ['User.EmailAlreadyExists', 'email'],
    ['User.PhoneNumberAlreadyExists', 'phoneNumber'],
  ])('maps %s to its field and preserves trace and draft', async (errorCode, field) => {
    const view = TestBed.runInInjectionContext(() => new AccountsHarness()).testing;
    view.form.setValue(draft);
    service.createOwner.mockRejectedValue(
      new HttpErrorResponse({ status: 409, error: { errorCode, traceId: 'safe-trace' } }),
    );
    await view.submit();
    expect(view.error()?.fields[field]).toBeTruthy();
    expect(view.error()?.traceId).toBe('safe-trace');
    expect(view.form.getRawValue()).toEqual(draft);
    expect(view.saving()).toBe(false);
    expect(service.owners).not.toHaveBeenCalled();
  });
  it('uses shared pagination with server pages and resets to the first page after changing size', async () => {
    const view = TestBed.runInInjectionContext(() => new AccountsHarness()).testing;
    await view.paginate({ pageIndex: 2, pageSize: 25, first: 50 });
    expect(service.owners).toHaveBeenLastCalledWith({ PageNumber: 3, PageSize: 25 });
    await view.paginate({ pageIndex: 2, pageSize: 50, first: 100 });
    expect(view.pageSize()).toBe(50);
    expect(service.owners).toHaveBeenLastCalledWith({ PageNumber: 1, PageSize: 50 });
    service.owners.mockClear();
    await view.paginate({ pageIndex: -1, pageSize: 25, first: 0 });
    await view.paginate({ pageIndex: 0, pageSize: 200, first: 0 });
    expect(service.owners).not.toHaveBeenCalled();
  });
  it('distinguishes loading failure from an empty owner directory and recovers on refresh', async () => {
    TestBed.configureTestingModule({
      imports: [OwnerAccounts],
      providers: [
        provideRouter([]),
        provideTranslateService({
          lang: 'en',
          missingTranslationHandler: {
            provide: MissingTranslationHandler,
            useClass: AppMissingTranslationHandler,
          },
        }),
      ],
    });
    service.owners.mockRejectedValueOnce(
      new HttpErrorResponse({ status: 500, error: { traceId: 'safe-trace' } }),
    );
    const fixture = TestBed.createComponent(OwnerAccounts);
    await fixture.whenStable();
    const root: unknown = fixture.nativeElement;
    if (!(root instanceof HTMLElement)) throw new Error('Missing account page');
    await vi.waitFor(() => expect(root.textContent).toContain('The list could not be loaded.'));
    expect(root.textContent).not.toContain('No owner accounts found.');
    expect(root.textContent).toContain('safe-trace');
    service.owners.mockResolvedValueOnce({
      ...page,
      items: [],
      metadata: { ...page.metadata, totalCount: 0, totalPages: 0 },
    });
    const refresh = root.querySelector(
      'section[aria-labelledby="owner-directory-heading"] header button',
    );
    if (!(refresh instanceof HTMLButtonElement)) throw new Error('Missing refresh button');
    refresh.click();
    await fixture.whenStable();
    await vi.waitFor(() => expect(root.textContent).toContain('No owner accounts found.'));
    expect(root.textContent).not.toContain('The list could not be loaded.');
    expect(root.querySelector('app-pagination')?.getAttribute('hidden')).not.toBeNull();
  });
  it('renders the shared directory table with linked orchards, account statuses and a native registration action', async () => {
    const orchardId = '11111111-1111-4111-8111-111111111111';
    service.owners.mockResolvedValueOnce({
      ...page,
      items: [
        owner,
        {
          ...owner,
          id: '33333333-3333-4333-8333-333333333333',
          username: 'owner_02',
          orchardId,
          orchardName: 'Example Orchard',
          isActive: false,
        },
      ],
    });
    TestBed.configureTestingModule({
      imports: [OwnerAccounts],
      providers: [
        provideRouter([]),
        provideTranslateService({
          lang: 'en',
          missingTranslationHandler: {
            provide: MissingTranslationHandler,
            useClass: AppMissingTranslationHandler,
          },
        }),
      ],
    });
    const fixture = TestBed.createComponent(OwnerAccounts);
    await fixture.whenStable();
    const root: unknown = fixture.nativeElement;
    if (!(root instanceof HTMLElement)) throw new Error('Missing account page');
    await vi.waitFor(() => expect(root.querySelectorAll('tbody tr')).toHaveLength(2));
    expect(root.querySelector('table')?.getAttribute('aria-label')).toBe('Owner account directory');
    expect(root.querySelectorAll('th')).toHaveLength(4);
    expect(root.querySelector('h1')?.textContent).toContain('Orchard owner accounts');
    expect(root.querySelector('#owner-create-heading')?.textContent).toContain(
      'Create owner account',
    );
    expect(root.querySelector('#owner-flow-heading')?.textContent).toContain(
      'Set up an owner and orchard',
    );
    const rows = root.querySelectorAll('tbody tr');
    expect(rows[0]?.textContent).toContain('No orchard assigned');
    expect(rows[0]?.textContent).toContain('Active');
    expect(rows[1]?.textContent).toContain('Inactive');
    const detail = root.querySelector(`a[href="/member-orchards/${orchardId}"]`);
    if (!(detail instanceof HTMLAnchorElement)) throw new Error('Missing orchard link');
    expect(detail.textContent).toContain('Example Orchard');
    expect(detail.tabIndex).toBe(0);
    const registration = root.querySelector('a[href="/member-orchards/register"]');
    if (!(registration instanceof HTMLAnchorElement)) throw new Error('Missing registration link');
    expect(registration.tabIndex).toBe(0);
    expect(registration.querySelector('button')).toBeNull();
    expect(root.querySelector('a[href*="null"]')).toBeNull();
    const pagination: unknown = fixture.debugElement.query(
      By.directive(AppPaginationComponent),
    ).componentInstance;
    if (!(pagination instanceof AppPaginationComponent))
      throw new Error('Missing shared pagination');
    pagination.pageChange.emit({ pageIndex: 1, pageSize: 25, first: 25 });
    await fixture.whenStable();
    expect(service.owners).toHaveBeenLastCalledWith({ PageNumber: 2, PageSize: 25 });
  });
  it('renders an unassigned account without a null orchard link and wires native password errors', async () => {
    TestBed.configureTestingModule({
      imports: [OwnerAccounts],
      providers: [
        provideRouter([]),
        provideTranslateService({
          lang: 'en',
          missingTranslationHandler: {
            provide: MissingTranslationHandler,
            useClass: AppMissingTranslationHandler,
          },
        }),
      ],
    });
    const fixture = TestBed.createComponent(OwnerAccounts);
    await fixture.whenStable();
    const root: unknown = fixture.nativeElement;
    if (!(root instanceof HTMLElement)) throw new Error('Missing account page');
    expect(root.textContent).toContain('No orchard assigned');
    expect(root.querySelector('a[href*="null"]')).toBeNull();
    expect(root.querySelector('#owner-password-error')).toBeNull();
    const button = root.querySelector('button[type="submit"]');
    if (!(button instanceof HTMLButtonElement)) throw new Error('Missing submit');
    button.click();
    await fixture.whenStable();
    expect(root.querySelector('#owner-password-error')?.textContent).toContain(
      'This field is required.',
    );
    expect(
      root.querySelector('#owner-initial-password')?.getAttribute('aria-describedby'),
    ).toContain('owner-password-error');
    expect(root.querySelector('#owner-initial-password')?.getAttribute('aria-invalid')).toBe(
      'true',
    );
  });
});
