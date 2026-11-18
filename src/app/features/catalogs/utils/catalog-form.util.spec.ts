import { catalogForm } from './catalog-form.util';

describe('Catalog forms', () => {
  it('uses resource-specific name limits and trims all text validation', () => {
    const fruit = catalogForm(150);
    fruit.setValue({ code: ' A ', name: 'x'.repeat(150), description: ' ', fruitTypeId: '' });
    expect(fruit.valid).toBe(true);
    const unit = catalogForm(100);
    unit.setValue(fruit.getRawValue());
    expect(unit.controls.name.hasError('maxlength')).toBe(true);
    fruit.controls.code.setValue(' ');
    expect(fruit.controls.code.hasError('required')).toBe(true);
    fruit.controls.description.setValue('x'.repeat(501));
    expect(fruit.controls.description.hasError('maxlength')).toBe(true);
  });

  it('requires a real parent UUID for a new variety but accepts disabled immutable parents on edit', () => {
    const form = catalogForm(150, true);
    form.setValue({
      code: 'A',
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
