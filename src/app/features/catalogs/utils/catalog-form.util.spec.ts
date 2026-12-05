import { catalogForm, fruitTypeForm, unitForm, varietyForm } from './catalog-form.util';

describe('Catalog forms', () => {
  it('uses resource-specific name limits and trims all text validation', () => {
    const fruit = fruitTypeForm();
    fruit.setValue({ name: 'x'.repeat(150), description: ' ' });
    expect(fruit.valid).toBe(true);
    expect(fruit.getRawValue()).toEqual({ name: 'x'.repeat(150), description: ' ' });
    const unit = catalogForm(100);
    unit.patchValue(fruit.getRawValue());
    expect(unit.controls.name.hasError('maxlength')).toBe(true);
    unit.controls.code.setValue(' ');
    expect(unit.controls.code.hasError('required')).toBe(true);
    fruit.controls.description.setValue('x'.repeat(501));
    expect(fruit.controls.description.hasError('maxlength')).toBe(true);
  });

  it('creates unitForm with no code control and a 100-char required name limit', () => {
    const unit = unitForm();
    expect('code' in unit.controls).toBe(false);
    unit.setValue({ name: '   ', description: '' });
    expect(unit.controls.name.hasError('required')).toBe(true);
    unit.setValue({ name: 'x'.repeat(101), description: '' });
    expect(unit.controls.name.hasError('maxlength')).toBe(true);
    unit.setValue({ name: 'Kilogram', description: '   ' });
    expect(unit.valid).toBe(true);
  });

  it('requires a real parent UUID for a new variety but accepts disabled immutable parents on edit', () => {
    const form = varietyForm();
    form.setValue({
      name: 'Name',
      description: '',
      fruitTypeId: '00000000-0000-0000-0000-000000000000',
    });
    expect(form.controls.fruitTypeId.hasError('uuid')).toBe(true);
    form.controls.fruitTypeId.setValue('11111111-1111-4111-8111-111111111111');
    expect(form.valid).toBe(true);
    form.controls.fruitTypeId.disable();
    expect(form.valid).toBe(true);
  });
});
