import { signal } from '@angular/core';
import { ProtocolImpactRequest } from '@api/models/protocol-impact-request';
import { ProtocolImpactResponse } from '@api/models/protocol-impact-response';
import { VarietyLifecycleFailure, VarietyLifecycleResult } from '../models/variety-lifecycle.model';

type PublicationReviewOutcome =
  { ready: true; impactToken?: string } | { ready: false; error?: VarietyLifecycleFailure };

export class ProtocolImpactReview {
  readonly result = signal<ProtocolImpactResponse | null>(null);
  private revision = 0;
  private requestKey: string | null = null;

  clear(): void {
    this.revision++;
    this.result.set(null);
    this.requestKey = null;
  }

  async confirm(
    request: ProtocolImpactRequest,
    preview: () => Promise<VarietyLifecycleResult<ProtocolImpactResponse>>,
  ): Promise<PublicationReviewOutcome> {
    const key = JSON.stringify(request);
    const review = this.result();
    if (this.requestKey === key && review?.impactToken) {
      return review.conflictingOrchardIds.length > 0
        ? { ready: false }
        : { ready: true, impactToken: review.impactToken };
    }

    this.clear();
    const revision = this.revision;
    const response = await preview();
    if (revision !== this.revision) return { ready: false };
    if (!response.ok) {
      return response.error.kind === 'discarded'
        ? { ready: false }
        : { ready: false, error: response.error };
    }
    if (!response.value.orchardScopesEnabled) return { ready: true };

    this.requestKey = key;
    this.result.set(response.value);
    return { ready: false };
  }
}
