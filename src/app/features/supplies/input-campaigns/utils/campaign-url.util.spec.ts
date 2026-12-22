import { campaignDetailUrl } from './campaign-url.util';
describe('campaign detail URLs', () => {
  it('uses the registry with a valid identifier', () => {
    expect(campaignDetailUrl('11111111-1111-4111-8111-111111111111')).toBe(
      '/supplies/input-campaigns/11111111-1111-4111-8111-111111111111',
    );
  });
  it.each(['', '../create', 'a/b', '?x', '%2f', 'https://evil.test'])(
    'rejects malformed identifier %s',
    (id) => {
      expect(campaignDetailUrl(id)).toBeNull();
    },
  );
});
