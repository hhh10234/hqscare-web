import { ROUTES_REGISTRY } from '../constants/routes.constants';

/**
 * Accepts UUID identifiers without permitting path/query injection or the empty UUID.
 * @param value - Candidate identifier supplied by the user or route.
 * @returns {boolean} Whether the identifier is a nonempty UUID.
 */
export function isRecordId(value: string): boolean {
  return (
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value) &&
    !/^0{8}-0{4}-0{4}-0{4}-0{12}$/.test(value)
  );
}

/**
 * Creates an output contract detail URL from the registry and a validated ID.
 * @param id - Output contract UUID returned by the backend.
 * @returns {string} Encoded internal detail URL.
 */
export function outputContractUrl(id: string): string {
  if (!isRecordId(id)) throw new Error('Invalid output contract ID');
  return ROUTES_REGISTRY.outputContractDetail.router.replace(':id', encodeURIComponent(id));
}

/**
 * Creates an orchard owner account detail URL from the registry and a validated ID.
 * @param id - Owner user UUID returned by the backend.
 * @returns {string} Encoded internal detail URL.
 */
export function orchardOwnerUrl(id: string): string {
  if (!isRecordId(id)) throw new Error('Invalid orchard owner ID');
  return ROUTES_REGISTRY.orchardOwnerDetail.router.replace(':id', encodeURIComponent(id));
}

/**
 * Creates an orchard detail URL from the authoritative registry and a validated ID.
 * @param id - Orchard UUID returned by the backend or supplied by the user.
 * @returns {string} Encoded internal detail URL.
 */
export function orchardUrl(id: string): string {
  if (!isRecordId(id)) throw new Error('Invalid orchard ID');
  return ROUTES_REGISTRY.orchardDetail.router.replace(':id', encodeURIComponent(id));
}
