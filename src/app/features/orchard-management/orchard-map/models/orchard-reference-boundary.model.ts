import { PolygonCoordinates } from './orchard-geo.model';

/** Read-only outline of another orchard owned by the authenticated account. */
export interface OrchardReferenceBoundary {
  readonly orchardId: string;
  readonly orchardName: string;
  readonly coordinates: PolygonCoordinates;
}
