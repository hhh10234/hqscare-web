import {
  informationPayload,
  orchardForm,
  parseArea,
  registrationPayload,
} from './orchard-form.util';

describe('Orchard contract validation', () => {
  it('preserves nullable area, decimal precision and valid boundary values', () => {
    expect(parseArea('')).toBeNull();
    expect(parseArea(' 0012500.5000 ')).toBe(12500.5);
    expect(parseArea('0.0001')).toBe(0.0001);
    expect(parseArea('99999999999999')).toBe(99999999999999);
    for (const value of [
      '-1',
      '1.23456',
      '1e2',
      'NaN',
      'Infinity',
      '1,5',
      '100000000000000',
      '99999999999999.9999',
      '99999999999999.0001',
    ]) {
      expect(parseArea(value)).toBeUndefined();
    }
  });

  it('trims before required/length checks and preserves explicit null keys', () => {
    const form = orchardForm();
    form.setValue({
      orchardCode: '  ORCH-1  ',
      orchardName: ' Same name ',
      address: ' A ',
      approximateArea: '',
      contactInformation: '  ',
    });
    expect(form.valid).toBe(true);
    expect(registrationPayload(form, 'owner-id')).toEqual({
      targetOwnerId: 'owner-id',
      orchardCode: 'ORCH-1',
      orchardName: 'Same name',
      address: 'A',
      approximateArea: null,
      contactInformation: null,
    });
    form.controls.orchardCode.setValue(' '.repeat(2));
    expect(form.controls.orchardCode.hasError('required')).toBe(true);
    form.controls.orchardCode.setValue('x'.repeat(51));
    expect(form.controls.orchardCode.hasError('maxlength')).toBe(true);
    form.controls.orchardName.setValue('x'.repeat(151));
    form.controls.address.setValue('x'.repeat(251));
    form.controls.contactInformation.setValue('x'.repeat(251));
    expect(form.controls.orchardName.invalid).toBe(true);
    expect(form.controls.address.invalid).toBe(true);
    expect(form.controls.contactInformation.invalid).toBe(true);
  });

  it('sends an explicit update without registration-only fields and rejects lossy area', () => {
    const form = orchardForm();
    form.setValue({
      orchardCode: 'READONLY',
      orchardName: ' Name ',
      address: ' Address ',
      approximateArea: '12.3456',
      contactInformation: ' Contact ',
    });
    expect(informationPayload(form, 'AAAAAAAAAAE=')).toEqual({
      orchardName: 'Name',
      address: 'Address',
      approximateArea: 12.3456,
      contactInformation: 'Contact',
      rowVersion: 'AAAAAAAAAAE=',
    });
    form.controls.approximateArea.setValue('1.23456');
    expect(form.controls.approximateArea.hasError('area')).toBe(true);
    expect(() => registrationPayload(form, 'owner-id')).toThrow('Invalid area');
  });
});
