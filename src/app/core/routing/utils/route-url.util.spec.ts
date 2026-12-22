import { isRecordId, orchardUrl } from './route-url.util';

describe('Orchard detail links', () => {
  it('creates a canonical detail link from a nonempty UUID', () => {
    expect(orchardUrl('11111111-1111-4111-8111-111111111111')).toBe(
      '/member-management/member-orchards/11111111-1111-4111-8111-111111111111',
    );
  });
  it('rejects empty and malformed identifiers instead of treating them as URL fragments', () => {
    for (const id of [
      '',
      '../auth/login',
      'id?admin=true',
      'id/other',
      '00000000-0000-0000-0000-000000000000',
    ]) {
      expect(isRecordId(id)).toBe(false);
      expect(() => orchardUrl(id)).toThrow('Invalid orchard ID');
    }
  });
});
