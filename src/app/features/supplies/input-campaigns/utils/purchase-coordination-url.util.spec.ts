import { purchaseCoordinationUrl } from './purchase-coordination-url.util';
const id = '11111111-1111-4111-8111-111111111111';
describe('cooperative registry links', () => {
  it.each(['coordination', 'purchase', 'allocations'] satisfies (
    'coordination' | 'purchase' | 'allocations'
  )[])('resolves %s only with a valid segment', (page) => {
    expect(purchaseCoordinationUrl(id, page)).toBe(`/supplies/input-campaigns/${id}/${page}`);
    for (const invalid of ['', 'x/y', '../x', '?q', 'not-a-guid'])
      expect(purchaseCoordinationUrl(invalid, page)).toBeNull();
  });
});
