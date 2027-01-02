import {
  OrchardOwnerResponse as OrchardOwnerDto,
  PaginatedListOfOrchardOwnerResponse as PaginatedListOfOrchardOwnerDto,
} from '@api/models';
import { ChangeDetectionStrategy, Component } from '@angular/core';
import { ComponentFixtureAutoDetect, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { HttpErrorResponse } from '@angular/common/http';
import { OrchardRegister } from './orchard-register';
import { MemberOrchardsService } from '@app/features/member-management/member-orchards/services/member-orchards.service';

const ownerId = '22222222-2222-4222-8222-222222222222';
const owner: OrchardOwnerDto = {
  id: ownerId,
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
const available: PaginatedListOfOrchardOwnerDto = {
  items: [owner],
  metadata: {
    pageNumber: 1,
    pageSize: 20,
    totalCount: 21,
    totalPages: 2,
    hasNextPage: true,
    hasPreviousPage: false,
  },
};
@Component({ template: '', changeDetection: ChangeDetectionStrategy.OnPush })
class RegistrationHarness extends OrchardRegister {
  readonly testing = {
    form: this.form,
    submit: this.submit.bind(this),
    saving: this.saving,
    error: this.error,
    owners: this.owners,
    ownersError: this.ownersError,
    ownerPage: this.ownerPage,
    loadOwners: this.loadOwners.bind(this),
  };
}

describe('Orchard registration', () => {
  const service = { register: vi.fn(), owners: vi.fn() };
  beforeEach(() => {
    vi.resetAllMocks();
    service.owners.mockResolvedValue(available);
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService({ lang: 'en' }),
        // These tests drive owner loads explicitly, including the order of overlapping requests.
        { provide: ComponentFixtureAutoDetect, useValue: false },
        { provide: MemberOrchardsService, useValue: service },
      ],
    });
  });
  it('allows an active owner who already has an orchard to register another orchard', async () => {
    service.owners.mockResolvedValueOnce({
      ...available,
      items: [
        {
          ...owner,
          orchardId: '33333333-3333-4333-8333-333333333333',
          orchardName: 'Existing',
          orchardCount: 1,
        },
      ],
    });
    const view = TestBed.createComponent(RegistrationHarness).componentInstance.testing;
    await view.loadOwners(1, [ownerId]);
    expect(view.form.controls.targetOwnerId.value).toBe(ownerId);
    view.form.patchValue({ orchardName: 'Second orchard', address: 'Another province' });
    service.register.mockResolvedValueOnce(undefined);
    await view.submit();
    expect(service.register).toHaveBeenCalledWith({
      body: {
        targetOwnerId: ownerId,
        orchardName: 'Second orchard',
        address: 'Another province',
        approximateArea: null,
        contactInformation: null,
      },
    });
  });

  it('blocks invalid drafts and emits completion only after saving normalized fields', async () => {
    const registration = TestBed.createComponent(RegistrationHarness).componentInstance;
    const view = registration.testing;
    const completed = vi.fn();
    registration.completed.subscribe(completed);
    await view.loadOwners();
    await view.submit();
    expect(service.register).not.toHaveBeenCalled();
    expect(completed).not.toHaveBeenCalled();
    view.form.patchValue({
      targetOwnerId: ownerId,
      orchardName: ' Name ',
      address: ' Address ',
      approximateArea: '',
      contactInformation: '',
    });
    service.register.mockResolvedValue({ id: '11111111-1111-4111-8111-111111111111' });
    await view.submit();
    expect(service.register).toHaveBeenCalledWith({
      body: {
        targetOwnerId: ownerId,
        orchardName: 'Name',
        address: 'Address',
        approximateArea: null,
        contactInformation: null,
      },
    });
    expect(completed).toHaveBeenCalledTimes(1);
  });
  it('keeps a duplicate-name draft and unlocks submission after failure', async () => {
    const view = TestBed.createComponent(RegistrationHarness).componentInstance.testing;
    await view.loadOwners();
    view.form.patchValue({
      targetOwnerId: ownerId,
      orchardName: 'Name',
      address: 'Address',
    });
    service.register.mockRejectedValue(
      new HttpErrorResponse({
        status: 409,
        error: { errorCode: 'MemberOrchard.NameAlreadyExists', traceId: 'trace' },
      }),
    );
    await view.submit();
    expect(view.error()?.fields['orchardName']).toBe('This name is already in use.');
    expect(view.form.controls.orchardName.value).toBe('Name');
    expect(view.saving()).toBe(false);
  });
});

describe('Owner selection lifecycle', () => {
  const service = { register: vi.fn(), owners: vi.fn() };
  beforeEach(() => {
    vi.resetAllMocks();
    service.owners.mockResolvedValue(available);
    TestBed.configureTestingModule({
      providers: [
        // These tests drive owner loads explicitly, including the order of overlapping requests.
        { provide: ComponentFixtureAutoDetect, useValue: false },
        { provide: MemberOrchardsService, useValue: service },
      ],
    });
  });
  it('queries later pages and ignores superseded responses', async () => {
    const view = TestBed.createComponent(RegistrationHarness).componentInstance.testing;
    let finish: (value: PaginatedListOfOrchardOwnerDto) => void = () => {
      throw new Error('Missing resolver');
    };
    service.owners.mockImplementationOnce(
      () =>
        new Promise<PaginatedListOfOrchardOwnerDto>((resolve) => {
          finish = resolve;
        }),
    );
    const first = view.loadOwners();
    service.owners.mockResolvedValueOnce({
      ...available,
      items: [],
      metadata: { ...available.metadata, pageNumber: 2 },
    });
    await view.loadOwners(2);
    finish(available);
    await first;
    expect(service.owners).toHaveBeenLastCalledWith({
      AvailableOnly: true,
      PageNumber: 2,
      PageSize: 20,
    });
    expect(view.owners()).toEqual([]);
    expect(view.ownerPage()?.pageNumber).toBe(2);
  });
  it.each(['User.NotFound', 'MemberOrchard.OwnerInactive', 'Common.UniqueConstraintViolation'])(
    'refreshes on %s, keeps the draft and trace, and never replays POST',
    async (errorCode) => {
      const view = TestBed.createComponent(RegistrationHarness).componentInstance.testing;
      await view.loadOwners();
      view.form.patchValue({
        targetOwnerId: ownerId,
        orchardName: 'Name',
        address: 'Address',
      });
      service.register.mockRejectedValue(
        new HttpErrorResponse({
          status: errorCode === 'User.NotFound' ? 404 : 409,
          error: { errorCode, traceId: 'safe-trace' },
        }),
      );
      service.owners.mockResolvedValue({
        ...available,
        items: [],
        metadata: { ...available.metadata, totalCount: 0 },
      });
      await view.submit();
      expect(service.register).toHaveBeenCalledTimes(1);
      expect(service.owners).toHaveBeenCalledTimes(2);
      expect(view.form.controls.targetOwnerId.value).toBe('');
      expect(view.form.controls.orchardName.value).toBe('Name');
      expect(view.error()?.traceId).toBe('safe-trace');
      expect(view.error()?.key).not.toBe('The request could not be completed. Please try again.');
      await view.submit();
      expect(service.register).toHaveBeenCalledTimes(1);
    },
  );
  it('blocks a forged account ID and reports lookup failures separately from an empty directory', async () => {
    const view = TestBed.createComponent(RegistrationHarness).componentInstance.testing;
    await view.loadOwners();
    view.form.patchValue({
      targetOwnerId: 'another-id',
      orchardName: 'Name',
      address: 'Address',
    });
    await view.submit();
    expect(service.register).not.toHaveBeenCalled();
    service.owners.mockRejectedValue(new HttpErrorResponse({ status: 500 }));
    await view.loadOwners();
    expect(view.ownersError()).not.toBeNull();
    expect(view.ownerPage()).toBeNull();
  });
});

describe('Registration field accessibility', () => {
  it('retries owner lookup on the failed page without submitting the orchard', async () => {
    const service = {
      owners: vi
        .fn()
        .mockResolvedValueOnce(available)
        .mockRejectedValueOnce(new HttpErrorResponse({ status: 503 }))
        .mockResolvedValueOnce({
          ...available,
          items: [],
          metadata: {
            ...available.metadata,
            pageNumber: 2,
            totalCount: 0,
            hasNextPage: false,
            hasPreviousPage: true,
          },
        }),
      register: vi.fn(),
    };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideTranslateService({ lang: 'en' }),
        { provide: MemberOrchardsService, useValue: service },
      ],
    });
    const fixture = TestBed.createComponent(OrchardRegister);
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    expect(
      root.querySelector(
        'button .pi-refresh, button.pi-refresh, [aria-label*="Refresh" i], [title*="Refresh" i], [aria-label="Reload record"], [title="Reload record"]',
      ),
    ).toBeNull();
    expect(
      Array.from(root.querySelectorAll('button'), (button) => button.textContent?.trim()),
    ).not.toContainEqual(expect.stringMatching(/^(?:Refresh owner accounts|Retry)$/i));
    const next = Array.from(root.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Next page',
    );
    next?.click();
    await fixture.whenStable();
    const retry = Array.from(root.querySelectorAll('button')).find(
      (button) => button.textContent?.trim() === 'Retry',
    );
    expect(retry).toBeDefined();
    retry?.click();
    await fixture.whenStable();
    expect(service.owners).toHaveBeenCalledTimes(3);
    expect(service.owners).toHaveBeenLastCalledWith({
      AvailableOnly: true,
      PageNumber: 2,
      PageSize: 20,
    });
    expect(service.register).not.toHaveBeenCalled();
    expect(root.textContent).toContain('No available owner accounts.');
    expect(root.textContent).not.toContain('Retry');
  });
  it('renders visible touched errors and associates them with the invalid native input', async () => {
    TestBed.configureTestingModule({
      imports: [OrchardRegister],
      providers: [
        provideRouter([]),
        provideTranslateService({ lang: 'en' }),
        {
          provide: MemberOrchardsService,
          useValue: { register: vi.fn(), owners: vi.fn().mockResolvedValue(available) },
        },
      ],
    });
    const fixture = TestBed.createComponent(OrchardRegister);
    fixture.detectChanges();
    await fixture.whenStable();
    const root: unknown = fixture.nativeElement;
    if (!(root instanceof HTMLElement)) throw new Error('Missing registration root');
    expect(root.querySelector('#orchardName-error')).toBeNull();
    const submit = root.querySelector('button[type="submit"]');
    if (!(submit instanceof HTMLButtonElement)) throw new Error('Missing submit button');
    await vi.waitFor(() => expect(submit.disabled).toBe(false));
    submit.click();
    await fixture.whenStable();
    expect(root.querySelector('#orchardName-error')?.textContent).toContain(
      'This field is required.',
    );
    expect(root.querySelector('#orchardName')?.getAttribute('aria-invalid')).toBe('true');
    expect(root.querySelector('#orchardName')?.getAttribute('aria-describedby')).toBe(
      'orchardName-error',
    );
  });
});
