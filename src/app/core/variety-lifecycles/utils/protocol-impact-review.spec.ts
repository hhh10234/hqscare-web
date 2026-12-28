import { ProtocolImpactRequest } from '@api/models/protocol-impact-request';
import { ProtocolImpactResponse } from '@api/models/protocol-impact-response';
import { describe, expect, it, vi } from 'vitest';
import { ProtocolImpactReview } from './protocol-impact-review';

const createInput = { varietyId: 'variety', effectiveDate: '2026-12-23', stages: [] };
const proposal: ProtocolImpactRequest = {
  targetLifecycleId: null,
  create: createInput,
  update: null,
};
const impact: ProtocolImpactResponse = {
  orchardScopesEnabled: true,
  impactToken: 'preview-token',
  orchards: [],
  conflictingOrchardIds: [],
};

describe('ProtocolImpactReview', () => {
  it('requires an additional confirmation for the same reviewed payload', async () => {
    const review = new ProtocolImpactReview();
    const preview = vi.fn().mockResolvedValue({ ok: true, value: impact });
    expect(await review.confirm(proposal, preview)).toEqual({ ready: false });
    expect(review.result()).toEqual(impact);
    expect(await review.confirm(proposal, preview)).toEqual({
      ready: true,
      impactToken: 'preview-token',
    });
    expect(preview).toHaveBeenCalledTimes(1);
    expect(
      await review.confirm(
        { ...proposal, create: { ...createInput, reviewOn: '2026-12-24' } },
        preview,
      ),
    ).toEqual({ ready: false });
    expect(preview).toHaveBeenCalledTimes(2);
  });

  it('discards a late preview after the editor changes', async () => {
    const review = new ProtocolImpactReview();
    const preview = async (): Promise<{ ok: true; value: ProtocolImpactResponse }> => {
      await Promise.resolve();
      return { ok: true, value: impact };
    };
    const pending = review.confirm(proposal, preview);
    review.clear();
    expect(await pending).toEqual({ ready: false });
    expect(review.result()).toBeNull();
  });

  it('blocks confirmation when the server reports an orchard conflict', async () => {
    const review = new ProtocolImpactReview();
    const preview = vi.fn().mockResolvedValue({
      ok: true,
      value: { ...impact, conflictingOrchardIds: ['orchard'] },
    });
    expect(await review.confirm(proposal, preview)).toEqual({ ready: false });
    expect(await review.confirm(proposal, preview)).toEqual({ ready: false });
    expect(preview).toHaveBeenCalledTimes(1);
  });
});
