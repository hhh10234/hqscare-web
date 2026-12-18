import { CampaignDetailResponse as CampaignDetailDto } from '@api/models/campaign-detail-response';
import { isRecordId } from '@core/routing/utils/route-url.util';
import { CoordinationPage } from '../models/purchase-coordination.model';

/**
 * Rejects partial, duplicated or incoherent server pages before a review can use them.
 * @param page - Generated response with authoritative metadata.
 * @param pageNumber - Requested one-based page.
 * @param pageSize - Requested size.
 * @param seen - Identifiers already loaded from earlier pages.
 * @param expectedTotal - First page total, when traversing a collection.
 * @returns {boolean} Whether the page is complete and internally consistent.
 */
export function validCoordinationPage<T extends { id: string }>(
  page: CoordinationPage<T>,
  pageNumber: number,
  pageSize: number,
  seen: ReadonlySet<string> = new Set(),
  expectedTotal?: number,
): boolean {
  const m = page.metadata;
  const pages = Math.ceil(m.totalCount / pageSize);
  const remaining = Math.max(0, m.totalCount - (pageNumber - 1) * pageSize);
  return (
    Number.isSafeInteger(m.totalCount) &&
    m.totalCount >= 0 &&
    m.pageNumber === pageNumber &&
    m.pageSize === pageSize &&
    m.totalPages === pages &&
    (expectedTotal === undefined || m.totalCount === expectedTotal) &&
    m.hasPreviousPage === pageNumber > 1 &&
    m.hasNextPage === pageNumber < pages &&
    page.items.length === Math.min(pageSize, remaining) &&
    new Set(page.items.map((row) => row.id)).size === page.items.length &&
    page.items.every((row) => isRecordId(row.id) && !seen.has(row.id))
  );
}

/**
 * Compares the authority envelope around multiple reads without claiming database isolation.
 * @param before - Campaign read before traversing pages.
 * @param after - Campaign read after traversing pages.
 * @returns {boolean} Whether the reviewed authority fields remained unchanged.
 */
export function sameCoordinationSnapshot(
  before: CampaignDetailDto,
  after: CampaignDetailDto,
): boolean {
  return (
    before.id === after.id &&
    before.version === after.version &&
    before.storedStatus === after.storedStatus &&
    before.effectiveStatus === after.effectiveStatus &&
    before.registrationDeadline === after.registrationDeadline &&
    before.registrationStartDate === after.registrationStartDate &&
    before.serverBusinessDate === after.serverBusinessDate
  );
}
