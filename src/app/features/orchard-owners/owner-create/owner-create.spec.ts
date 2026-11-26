import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { Router, provideRouter } from '@angular/router';
import { OrchardOwnersService } from '../services/orchard-owners.service';
import { OwnerCreate } from './owner-create';

class CreateHarness extends OwnerCreate {
  readonly testing = {
    form: this.form,
    error: this.error,
    passwordRules: this.passwordRules,
    submit: this.submit.bind(this),
    fieldError: this.fieldError.bind(this),
  };
}

const createdId = '11111111-1111-4111-8111-111111111111';

describe('OwnerCreate (UC-006, owner first)', () => {
  const service = { create: vi.fn() };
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
   * Creates the page inside the test injector.
   * @returns {CreateHarness['testing']} Exposed protected members.
   */
  function open(): CreateHarness['testing'] {
    return TestBed.runInInjectionContext(() => new CreateHarness()).testing;
  }

  /**
   * Fills the form with a valid draft.
   * @param view - Harness members.
   * @returns {void}
   */
  function fill(view: CreateHarness['testing']): void {
    view.form.setValue({
      username: ' owner01 ',
      fullName: ' Nguyen Van A ',
      email: ' A@Example.com ',
      phoneNumber: ' 0912345678 ',
      initialPassword: 'Temp#1234',
    });
  }

  it('has exactly the five account fields and no orchard selection', () => {
    const view = open();
    expect(Object.keys(view.form.controls).sort()).toEqual(
      ['email', 'fullName', 'initialPassword', 'phoneNumber', 'username'].sort(),
    );
  });

  it('blocks submission while the form is invalid', async () => {
    const view = open();
    await view.submit();
    expect(service.create).not.toHaveBeenCalled();
    expect(view.fieldError('username')).toBe('This field is required.');
  });

  it('sends the five trimmed fields without orchardId and opens the new account', async () => {
    service.create.mockResolvedValue({ id: createdId, orchardId: null });
    const view = open();
    fill(view);
    await view.submit();
    expect(service.create).toHaveBeenCalledWith({
      body: {
        username: 'owner01',
        fullName: 'Nguyen Van A',
        email: 'a@example.com',
        phoneNumber: '0912345678',
        initialPassword: 'Temp#1234',
      },
    });
    const body: unknown = service.create.mock.calls[0]?.[0];
    expect(JSON.stringify(body)).not.toContain('orchardId');
    expect(router.navigate).toHaveBeenCalledWith([`/orchard-owners/${createdId}`], {
      queryParams: { created: 1 },
    });
  });

  it.each([
    ['User.UsernameAlreadyExists', 'username'],
    ['User.EmailAlreadyExists', 'email'],
    ['User.PhoneNumberAlreadyExists', 'phoneNumber'],
  ] as const)('maps the duplicate %s to the %s field', async (errorCode, field) => {
    service.create.mockRejectedValue(
      new HttpErrorResponse({ status: 409, error: { status: 409, errorCode } }),
    );
    const view = open();
    fill(view);
    await view.submit();
    expect(view.fieldError(field)).toBeTruthy();
    expect(router.navigate).not.toHaveBeenCalled();
  });

  it('updates the password checklist as the user types', () => {
    const view = open();
    view.form.controls.initialPassword.setValue('Abc');
    const met = view
      .passwordRules()
      .filter((rule) => rule.met)
      .map((rule) => rule.key);
    expect(met).toEqual(['uppercase', 'lowercase']);
  });
});
