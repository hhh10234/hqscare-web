import { OrchardOwnerDto, PaginatedListOfOrchardOwnerDto } from '@api/models';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { HttpErrorResponse } from '@angular/common/http';
import { OrchardRegister } from './orchard-register';
import { MemberOrchardsService } from '../services/member-orchards.service';

const ownerId = '22222222-2222-4222-8222-222222222222';
const owner: OrchardOwnerDto = {
  id: ownerId,
  username: 'owner_01',
  fullName: 'Example Owner',
  email: 'owner@example.com',
  emailVerified: false,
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
  const router = { navigate: vi.fn() };
  beforeEach(() => {
    vi.resetAllMocks();
    service.owners.mockResolvedValue(available);
    TestBed.configureTestingModule({
      providers: [
        { provide: MemberOrchardsService, useValue: service },
        { provide: Router, useValue: router },
      ],
    });
  });
  it('blocks invalid forms and normalizes required-nullable fields before navigation', async () => {
    const view = TestBed.runInInjectionContext(() => new RegistrationHarness()).testing;
    await view.loadOwners();
    await view.submit();
    expect(service.register).not.toHaveBeenCalled();
    view.form.patchValue({
      targetOwnerId: ownerId,
      orchardCode: ' CODE ',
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
        orchardCode: 'CODE',
        orchardName: 'Name',
        address: 'Address',
        approximateArea: null,
        contactInformation: null,
      },
    });
    expect(router.navigate).toHaveBeenCalledWith(['/member-orchards'], {
      queryParamsHandling: 'preserve',
    });
  });
  it('keeps a duplicate-code draft and unlocks submission after failure', async () => {
    const view = TestBed.runInInjectionContext(() => new RegistrationHarness()).testing;
    await view.loadOwners();
    view.form.patchValue({
      targetOwnerId: ownerId,
      orchardCode: 'CODE',
      orchardName: 'Name',
      address: 'Address',
    });
    service.register.mockRejectedValue(
      new HttpErrorResponse({
        status: 409,
        error: { errorCode: 'MemberOrchard.CodeAlreadyExists', traceId: 'trace' },
      }),
    );
    await view.submit();
    expect(view.error()?.fields['orchardCode']).toBe('This code is already in use.');
    expect(view.form.controls.orchardCode.value).toBe('CODE');
    expect(view.saving()).toBe(false);
    expect(router.navigate).not.toHaveBeenCalled();
  });
});

describe('Owner selection lifecycle', () => {
  const service = { register: vi.fn(), owners: vi.fn() };
  const router = { navigate: vi.fn() };
  beforeEach(() => {
    vi.resetAllMocks();
    service.owners.mockResolvedValue(available);
    TestBed.configureTestingModule({
      providers: [
        { provide: MemberOrchardsService, useValue: service },
        { provide: Router, useValue: router },
      ],
    });
  });
  it('queries later pages and ignores superseded responses', async () => {
    const view = TestBed.runInInjectionContext(() => new RegistrationHarness()).testing;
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
  it.each([
    'User.NotFound',
    'MemberOrchard.OwnerInactive',
    'MemberOrchard.OwnerAlreadyAssigned',
    'Common.UniqueConstraintViolation',
  ])('refreshes on %s, keeps the draft and trace, and never replays POST', async (errorCode) => {
    const view = TestBed.runInInjectionContext(() => new RegistrationHarness()).testing;
    await view.loadOwners();
    view.form.patchValue({
      targetOwnerId: ownerId,
      orchardCode: 'CODE',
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
    expect(view.form.controls.orchardCode.value).toBe('CODE');
    expect(view.error()?.traceId).toBe('safe-trace');
    expect(view.error()?.key).not.toBe('The request could not be completed. Please try again.');
    await view.submit();
    expect(service.register).toHaveBeenCalledTimes(1);
    expect(router.navigate).not.toHaveBeenCalled();
  });
  it('blocks a forged account ID and reports lookup failures separately from an empty directory', async () => {
    const view = TestBed.runInInjectionContext(() => new RegistrationHarness()).testing;
    await view.loadOwners();
    view.form.patchValue({
      targetOwnerId: 'another-id',
      orchardCode: 'CODE',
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
    expect(root.querySelector('#orchardCode-error')).toBeNull();
    const submit = root.querySelector('button[type="submit"]');
    if (!(submit instanceof HTMLButtonElement)) throw new Error('Missing submit button');
    await vi.waitFor(() => expect(submit.disabled).toBe(false));
    submit.click();
    await fixture.whenStable();
    expect(root.querySelector('#orchardCode-error')?.textContent).toContain(
      'This field is required.',
    );
    expect(root.querySelector('#orchardCode')?.getAttribute('aria-invalid')).toBe('true');
    expect(root.querySelector('#orchardCode')?.getAttribute('aria-describedby')).toBe(
      'orchardCode-error',
    );
  });
});
