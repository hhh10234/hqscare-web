import { HttpClient } from '@angular/common/http';
import { computed, DestroyRef, effect, inject, Injectable, signal, untracked } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { Api } from '@api/api';
import { orchardMapGetMap } from '@api/fn/orchard-map/orchard-map-get-map';
import { ownedOrchardsGetPaged } from '@api/fn/owned-orchards/owned-orchards-get-paged';
import { AuthService } from '@core/auth/auth.service';
import { SelectedOrchardContextService } from '@core/orchard-context/services/selected-orchard-context.service';
import { isValidUuid } from '@core/routing/utils/route-param.util';
import { OrchardReferenceBoundary } from '../models/orchard-reference-boundary.model';
import {
  hasExtremeWebMercatorCoordinates,
  isStructurallyValidPolygon,
} from '../utils/orchard-geo.util';

/** Workspace-local, boundary-only reads; never changes either orchard context. */
@Injectable()
export class OrchardReferenceBoundariesService {
  private readonly http = inject(HttpClient);
  private readonly api = inject(Api);
  private readonly auth = inject(AuthService);
  private readonly selected = inject(SelectedOrchardContextService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly snapshot = signal<{
    epoch: number;
    orchardId: string;
    boundaries: readonly OrchardReferenceBoundary[];
    loading: boolean;
    failed: boolean;
  } | null>(null);
  private generation = 0;
  private destroyed = false;
  private readonly current = computed(() => {
    const value = this.snapshot();
    return this.auth.sessionState() === 'authenticated' &&
      this.auth.currentRole() === 'OrchardOwner' &&
      value?.epoch === this.auth.sessionEpoch() &&
      value.orchardId === this.selected.orchardId()
      ? value
      : null;
  });
  readonly boundaries = computed(() => this.current()?.boundaries ?? []);
  readonly loading = computed(() => this.current()?.loading ?? false);
  readonly failed = computed(() => this.current()?.failed ?? false);

  constructor() {
    effect(() => {
      const epoch = this.auth.sessionEpoch();
      const role = this.auth.currentRole();
      const state = this.auth.sessionState();
      const orchardId = this.selected.orchardId();
      untracked(() => {
        const generation = ++this.generation;
        this.snapshot.set(null);
        if (
          state === 'authenticated' &&
          role === 'OrchardOwner' &&
          orchardId &&
          isValidUuid(orchardId)
        ) {
          void this.load(orchardId, epoch, generation);
        }
      });
    });
    this.destroyRef.onDestroy(() => {
      this.destroyed = true;
      ++this.generation;
      this.snapshot.set(null);
    });
  }

  /**
   * Rejects late continuations before dispatch and before publishing any result.
   * @param orchardId - Selected orchard excluded from reference reads.
   * @param epoch - Captured authentication epoch.
   * @param generation - Captured workspace request generation.
   * @returns {boolean} Whether this load still belongs to the current workspace.
   */
  private isCurrent(orchardId: string, epoch: number, generation: number): boolean {
    return (
      !this.destroyed &&
      generation === this.generation &&
      this.auth.sessionState() === 'authenticated' &&
      this.auth.currentRole() === 'OrchardOwner' &&
      epoch === this.auth.sessionEpoch() &&
      orchardId === this.selected.orchardId()
    );
  }

  /**
   * Reads owned pages, then at most three boundary-only requests concurrently.
   * Partial failures retain successful outlines and expose a warning, never an empty success.
   * @param orchardId - Selected orchard, which must not be fetched as a reference.
   * @param epoch - Captured session epoch.
   * @param generation - Captured request generation.
   * @returns {Promise<void>} Resolves after loading settles or the workspace becomes stale.
   */
  private async load(orchardId: string, epoch: number, generation: number): Promise<void> {
    this.snapshot.set({ epoch, orchardId, boundaries: [], loading: true, failed: false });
    const boundaries: OrchardReferenceBoundary[] = [];
    let failed = false;
    try {
      const ids = new Set<string>();
      let pageNumber = 1;
      let hasNextPage = true;
      while (hasNextPage && this.isCurrent(orchardId, epoch, generation)) {
        const { body } = await firstValueFrom(
          ownedOrchardsGetPaged(this.http, this.api.rootUrl, {
            PageNumber: pageNumber,
            PageSize: 100,
          }),
        );
        if (!this.isCurrent(orchardId, epoch, generation)) return;
        if (
          body.metadata.pageNumber !== pageNumber ||
          (body.metadata.hasNextPage && body.items.length === 0)
        ) {
          throw new Error('Invalid owned orchard pagination.');
        }
        for (const item of body.items) {
          if (item.id !== orchardId && item.hasBoundary && isValidUuid(item.id)) ids.add(item.id);
        }
        hasNextPage = body.metadata.hasNextPage;
        ++pageNumber;
      }
      const pending = [...ids];
      let index = 0;
      const workers = Array.from({ length: Math.min(3, pending.length) }, async () => {
        while (index < pending.length && this.isCurrent(orchardId, epoch, generation)) {
          const id = pending[index++];
          try {
            const { body } = await firstValueFrom(
              orchardMapGetMap(this.http, this.api.rootUrl, {
                OrchardId: id,
                Layers: ['Boundary'],
              }),
            );
            if (!this.isCurrent(orchardId, epoch, generation)) return;
            if (body.orchardId !== id) throw new Error('Unexpected reference orchard.');
            if (!body.hasBoundary && body.boundary === null) continue;
            const coordinates = body.boundary?.coordinates;
            if (
              body.boundary?.type !== 'Polygon' ||
              !coordinates ||
              !isStructurallyValidPolygon(coordinates) ||
              coordinates.some((ring) => ring.length < 4) ||
              hasExtremeWebMercatorCoordinates(coordinates)
            ) {
              throw new Error('Invalid reference boundary.');
            }
            boundaries.push({ orchardId: id, orchardName: body.orchardName, coordinates });
          } catch {
            failed = true;
          }
        }
      });
      await Promise.all(workers);
    } catch {
      failed = true;
    } finally {
      if (this.isCurrent(orchardId, epoch, generation)) {
        this.snapshot.set({ epoch, orchardId, boundaries, loading: false, failed });
      }
    }
  }
}
