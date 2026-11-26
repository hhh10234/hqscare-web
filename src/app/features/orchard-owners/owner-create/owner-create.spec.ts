import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { Router, provideRouter } from '@angular/router';
import { MemberOrchardDto } from '@api/models';
import { OrchardOwnersService } from '../services/orchard-owners.service';
import { OwnerCreate } from './owner-create';

class CreateHarness extends OwnerCreate {
  readonly testing = {
    form: this.form,
    orchards: this.orchards,
    orchardsFailed: this.orchardsFailed,
    error: this.error,
    passwordRules: this.passwordRules,
    loadOrchards: this.loadOrchards.bind(this),
    submit: this.submit.bind(this),
    fieldError: this.fieldError.bind(this),
  };
}

/**
 * Builds an available orchard fixture.
 * @param n - Distinguishing number.
 * @returns {MemberOrchardDto} Orchard without owner.
 */
function orchard(n: number): MemberOrchardDto {
  return {
    id: `00000000-0000-4000-8000-00000000000${n}`,
    orchardCode: `ORCH-${n}`,
    orchardName: `Vuon ${n}`,
    address: 'Xa A',
    approximateArea: null,
    contactInformation: null,
    ownerId: null,
    status: 'Active',
  };
}

/**
 * Wraps orchards in a page result.
 * @param items - Page items.
 * @param hasNextPage - Whether another page exists.
 * @returns {object} Paginated list.
 */
function page(items: MemberOrchardDto[], hasNextPage: boolean) {
  return {
    items,
    metadata: {
      pageNumber: 1,
      pageSize: 50,
      totalCount: items.length,
      totalPages: hasNextPage ? 2 : 1,
      hasPreviousPage: false,
      hasNextPage,
    },
  };
}

describe('OwnerCreate (UC-006)', () => {
  const service = { availableOrchards: vi.fn(), create: vi.fn() };
  let router: Router;

  beforeEach(() => {
    vi.resetAllMocks();
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: OrchardOwnersService, useValue: service }],
    });
    router = TestBed.inject(Router);
    vi.spyOn(router, 'navigate').mockResolvedValue(true);
  });

  /**
   * Fills the form with a valid draft.
   * @param view - Harness members.
   */
  function fill(view: CreateHarness['testing']): void {
    view.form.setValue({
      username: 'owner01',
      fullName: 'Nguyen Van A',
      email: 'A@Example.com',
      phoneNumber: '0912345678',
      initialPassword: 'Temp#1234',
      orchardId: orchard(1).id,
    });
  }

  it('collects every page of available orchards', async () => {
    service.availableOrchards
      .mockResolvedValueOnce(page([orchard(1)], true))
      .mockResolvedValueOnce(page([orchard(2)], false));
    const view = TestBed.runInInjectionContext(() => new CreateHarness()).testing;
    await vi.waitFor(() =>
      expect(view.orchards().map((o) => o.orchardCode)).toEqual(['ORCH-1', 'ORCH-2']),
    );
    expect(service.availableOrchards).toHaveBeenCalledTimes(2);
    expect(service.availableOrchards).toHaveBeenLastCalledWith({ PageNumber: 2, PageSize: 50 });
  });

  it('flags a failed orchard load for retry', async () => {
    service.availableOrchards.mockRejectedValue(new HttpErrorResponse({ status: 500 }));
    const view = TestBed.runInInjectionContext(() => new CreateHarness()).testing;
    await view.loadOrchards();
    expect(view.orchardsFailed()).toBe(true);
  });

  it('blocks submission while the form is invalid', async () => {
    service.availableOrchards.mockResolvedValue(page([], false));
    const view = TestBed.runInInjectionContext(() => new CreateHarness()).testing;
    await view.submit();
    expect(service.create).not.toHaveBeenCalled();
    expect(view.fieldError('orchardId')).toBe('This field is required.');
  });

  it('creates the account and opens its detail page', async () => {
    service.availableOrchards.mockResolvedValue(page([orchard(1)], false));
    service.create.mockResolvedValue({
      id: '11111111-1111-4111-8111-111111111111',
      username: 'owner01',
      fullName: 'Nguyen Van A',
      email: 'a@example.com',
      phoneNumber: '0912345678',
      role: 'OrchardOwner',
      orchardId: orchard(1).id,
    });
    const view = TestBed.runInInjectionContext(() => new CreateHarness()).testing;
    fill(view);
    await view.submit();
    expect(service.create).toHaveBeenCalledWith({
      body: {
        username: 'owner01',
        fullName: 'Nguyen Van A',
        email: 'a@example.com',
        phoneNumber: '0912345678',
        initialPassword: 'Temp#1234',
        orchardId: orchard(1).id,
      },
    });
    expect(router.navigate).toHaveBeenCalledWith(
      ['/orchard-owners/11111111-1111-4111-8111-111111111111'],
      { queryParams: { created: 1 } },
    );
  });

  it('maps an orchard that already has an owner to the orchard field', async () => {
    service.availableOrchards.mockResolvedValue(page([orchard(1)], false));
    service.create.mockRejectedValue(
      new HttpErrorResponse({
        status: 409,
        error: { status: 409, errorCode: 'MemberOrchard.AlreadyHasOwner' },
      }),
    );
    const view = TestBed.runInInjectionContext(() => new CreateHarness()).testing;
    fill(view);
    await view.submit();
    expect(view.fieldError('orchardId')).toBe(
      'This orchard already has an owner. Choose another orchard.',
    );
    expect(router.navigate).not.toHaveBeenCalled();
  });

  it('updates the password checklist as the user types', () => {
    service.availableOrchards.mockResolvedValue(page([], false));
    const view = TestBed.runInInjectionContext(() => new CreateHarness()).testing;
    view.form.controls.initialPassword.setValue('Abc');
    const met = view
      .passwordRules()
      .filter((rule) => rule.met)
      .map((rule) => rule.key);
    expect(met).toEqual(['uppercase', 'lowercase']);
  });
});
