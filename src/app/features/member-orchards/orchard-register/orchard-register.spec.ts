import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { HttpErrorResponse } from '@angular/common/http';
import { OrchardRegister } from './orchard-register';
import { MemberOrchardsService } from '../services/member-orchards.service';

class RegistrationHarness extends OrchardRegister {
  readonly testing = {
    form: this.form,
    submit: this.submit.bind(this),
    saving: this.saving,
    error: this.error,
  };
}

describe('Orchard registration', () => {
  const service = { register: vi.fn() };
  const router = { navigate: vi.fn() };
  beforeEach(() => {
    vi.resetAllMocks();
    TestBed.configureTestingModule({
      providers: [
        { provide: MemberOrchardsService, useValue: service },
        { provide: Router, useValue: router },
      ],
    });
  });
  it('blocks invalid forms and normalizes required-nullable fields before navigation', async () => {
    const view = TestBed.runInInjectionContext(() => new RegistrationHarness()).testing;
    await view.submit();
    expect(service.register).not.toHaveBeenCalled();
    view.form.patchValue({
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
        orchardCode: 'CODE',
        orchardName: 'Name',
        address: 'Address',
        approximateArea: null,
        contactInformation: null,
      },
    });
    expect(router.navigate).toHaveBeenCalledWith(
      ['/member-orchards/11111111-1111-4111-8111-111111111111'],
      { queryParamsHandling: 'preserve' },
    );
  });
  it('keeps a duplicate-code draft and unlocks submission after failure', async () => {
    const view = TestBed.runInInjectionContext(() => new RegistrationHarness()).testing;
    view.form.patchValue({ orchardCode: 'CODE', orchardName: 'Name', address: 'Address' });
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

describe('Registration field accessibility', () => {
  it('renders visible touched errors and associates them with the invalid native input', async () => {
    TestBed.configureTestingModule({
      imports: [OrchardRegister],
      providers: [
        provideRouter([]),
        provideTranslateService({ lang: 'en' }),
        { provide: MemberOrchardsService, useValue: { register: vi.fn() } },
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
