import { FormControl } from '@angular/forms';
import { passwordPolicyValidator, passwordRuleStatus } from './password-policy.util';

describe('password policy', () => {
  it('requires a value and accepts only passwords meeting every backend rule', () => {
    expect(passwordPolicyValidator(new FormControl(''))).toEqual({ required: true });
    expect(passwordPolicyValidator(new FormControl('Abcdefg1'))).toEqual({ passwordPolicy: true });
    expect(passwordPolicyValidator(new FormControl('abcdef1!'))).toEqual({ passwordPolicy: true });
    expect(passwordPolicyValidator(new FormControl('Abcdef1!'))).toBeNull();
  });

  it('does not trim, so surrounding spaces count as characters', () => {
    expect(passwordPolicyValidator(new FormControl(' Ab1!xyz'))).toBeNull();
  });

  it('reports each rule for the live checklist', () => {
    const status = passwordRuleStatus('Ab1');
    expect(status.map((rule) => [rule.key, rule.met])).toEqual([
      ['minLength', false],
      ['uppercase', true],
      ['lowercase', true],
      ['digit', true],
      ['special', false],
    ]);
  });
});
