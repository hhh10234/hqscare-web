import {
  createOwnerForm,
  createOwnerPayload,
  editOwnerForm,
  initials,
  ownerFieldError,
  ownerStatusLabel,
  ownerStatusSeverity,
  updateOwnerPayload,
} from './owner-form.util';

describe('owner form utilities', () => {
  it('builds a trimmed create command with lowercase email and the untouched password', () => {
    const form = createOwnerForm();
    form.setValue({
      username: ' owner.01 ',
      fullName: ' Nguyen Van A ',
      email: ' Owner@Example.COM ',
      phoneNumber: ' 0912345678 ',
      initialPassword: ' Temp#123',
      orchardId: '11111111-1111-4111-8111-111111111111',
    });
    expect(form.valid).toBe(true);
    expect(createOwnerPayload(form)).toEqual({
      username: 'owner.01',
      fullName: 'Nguyen Van A',
      email: 'owner@example.com',
      phoneNumber: '0912345678',
      initialPassword: ' Temp#123',
      orchardId: '11111111-1111-4111-8111-111111111111',
    });
  });

  it('rejects usernames with @, short usernames and malformed phones', () => {
    const form = createOwnerForm();
    form.controls.username.setValue('a@b');
    form.controls.phoneNumber.setValue('12-34');
    form.markAllAsTouched();
    expect(ownerFieldError(form.controls.username, 'username')).toBe(
      'Use letters, digits, dots, hyphens or underscores only.',
    );
    form.controls.username.setValue('ab');
    expect(ownerFieldError(form.controls.username, 'username')).toBe(
      'Username must be 3 to 50 characters.',
    );
    expect(ownerFieldError(form.controls.phoneNumber, 'phoneNumber')).toBe(
      'Enter 8 to 15 digits, optionally starting with +.',
    );
    expect(ownerFieldError(form.controls.initialPassword, 'initialPassword')).toBe(
      'This field is required.',
    );
  });

  it('hides errors until the control is touched or dirty', () => {
    const form = createOwnerForm();
    expect(ownerFieldError(form.controls.fullName, 'fullName')).toBeNull();
  });

  it('sends only editable fields with the row version on update', () => {
    const form = editOwnerForm();
    form.setValue({ fullName: ' B ', email: ' B@X.VN ', phoneNumber: ' +84912345678 ' });
    expect(updateOwnerPayload(form, 'AAAAAAAAAAE=')).toEqual({
      fullName: 'B',
      email: 'b@x.vn',
      phoneNumber: '+84912345678',
      rowVersion: 'AAAAAAAAAAE=',
    });
  });

  it('maps effective status to account-specific labels and severities', () => {
    expect(ownerStatusLabel('Active')).toBe('Account active');
    expect(ownerStatusLabel('Locked')).toBe('Account locked');
    expect(ownerStatusLabel('Inactive')).toBe('Account inactive');
    expect(ownerStatusSeverity('Active')).toBe('success');
    expect(ownerStatusSeverity('Locked')).toBe('warn');
    expect(ownerStatusSeverity('Inactive')).toBe('secondary');
  });

  it('builds avatar initials from the first and last words', () => {
    expect(initials('  nguyen van an ')).toBe('NA');
    expect(initials('Lan')).toBe('L');
    expect(initials(' ')).toBe('');
  });
});
