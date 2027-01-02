import { HttpClient } from '@angular/common/http';
import { inject, Injectable, Injector } from '@angular/core';
import { Api } from '@api/api';
import { orchardMapGetMap } from '@api/fn/orchard-map/orchard-map-get-map';
import { OrchardMapResponse as OrchardMapDto } from '@api/models/orchard-map-response';
import { AuthService } from '@core/auth/auth.service';
import { SessionDiscardedError } from '@core/auth/utils/auth-errors.util';
import { getBackendErrorMessageKey } from '@core/http/constants/http-error.constants';
import { extractProblemDetails, HandledHttpError } from '@core/http/utils/http-error.util';
import {
  ZoneMapLoadResult,
  ZoneMapSatelliteTiles,
  ZoneMapSnapshot,
  ZoneMapSnapshotLoader,
  ZoneMapSnapshotZone,
} from '@shared/components/app-zone-map-picker/models/zone-map-picker.model';
import { firstValueFrom } from 'rxjs';

const DEFAULT_LOAD_ERROR_KEY = 'Could not load orchard map zones.';
const SATELLITE_METADATA_TIMEOUT_MS = 5000;
const SATELLITE_METADATA_MAX_CHARS = 65536;

/**
 * Normalizes an `OrchardMapDto` response into a shared `ZoneMapSnapshot`.
 *
 * @param dto - Orchard map payload from `orchardMapGetMap`.
 * @returns {ZoneMapSnapshot} Session-cacheable boundary and zone polygons snapshot.
 */
function toZoneMapSnapshot(dto: OrchardMapDto): ZoneMapSnapshot {
  const zones: ZoneMapSnapshotZone[] = (dto.zones ?? []).map((zone) => ({
    id: zone.id,
    zoneName: zone.zoneName,
    polygon: zone.polygon ?? null,
    careAttentionCount: zone.careAttentionCount,
    unresolvedFindingCount: zone.unresolvedFindingCount,
  }));

  return {
    orchardName: dto.orchardName?.trim() ?? '',
    boundary: dto.boundary ?? null,
    zones,
  };
}

/**
 * Core-layer `ZoneMapSnapshotLoader` implementation fetching orchard boundary & zone polygons
 * (`orchardMapGetMap({ Layers: ['Boundary', 'Zones'] })`) with epoch-scoped in-memory caching.
 */
@Injectable({ providedIn: 'root' })
export class ZoneMapSnapshotLoaderService implements ZoneMapSnapshotLoader {
  private readonly injector = inject(Injector);
  private readonly http = inject(HttpClient, { optional: true });
  private readonly api = inject(Api, { optional: true });
  private readonly authService = inject(AuthService, { optional: true });

  private snapshotGeneration = 0;
  private cached: {
    readonly epoch: number | null;
    readonly orchardId: string;
    readonly revision: number;
    readonly snapshot: ZoneMapSnapshot;
  } | null = null;
  private cachedSatellite: {
    readonly configEpoch: number;
    readonly tiles: ZoneMapSatelliteTiles;
  } | null = null;

  /**
   * Loads the orchard boundary and zone polygon snapshot, reusing an epoch-matching cached snapshot
   * unless `forceRefresh` is requested.
   *
   * @param forceRefresh - True when user explicitly retries or refreshes after a failure.
   * @returns {Promise<ZoneMapLoadResult>} Normalized map snapshot or safe i18n error key.
   */
  async loadSnapshot(forceRefresh = false): Promise<ZoneMapLoadResult> {
    if (!this.http || !this.api) {
      return { ok: false, errorKey: DEFAULT_LOAD_ERROR_KEY };
    }

    const startEpoch = this.authService?.sessionEpoch() ?? null;
    // Keep the map/context graph lazy because this loader is registered by the application shell.
    const { OrchardContextService } =
      await import('@core/orchard-context/services/orchard-context.service');
    const context = this.injector.get(OrchardContextService);
    const revision = context.selectionRevision();
    const selected = await context.ensureInitialized();
    if (
      (this.authService?.sessionEpoch() ?? null) !== startEpoch ||
      revision !== context.selectionRevision()
    ) {
      return { ok: false, errorKey: DEFAULT_LOAD_ERROR_KEY, discarded: true };
    }
    if (!selected) {
      return { ok: false, errorKey: DEFAULT_LOAD_ERROR_KEY };
    }
    if (context.orchardId() !== selected.orchardId) {
      return { ok: false, errorKey: DEFAULT_LOAD_ERROR_KEY, discarded: true };
    }
    const orchardId = selected.orchardId;
    if (
      !forceRefresh &&
      this.cached?.epoch === startEpoch &&
      this.cached.orchardId === orchardId &&
      this.cached.revision === revision
    ) {
      return { ok: true, value: this.cached.snapshot };
    }

    const generation = ++this.snapshotGeneration;
    try {
      const res = await firstValueFrom(
        orchardMapGetMap(this.http, this.api.rootUrl, {
          Layers: ['Boundary', 'Zones'],
          OrchardId: orchardId,
        }),
      );
      if (
        (this.authService?.sessionEpoch() ?? null) !== startEpoch ||
        context.orchardId() !== orchardId ||
        context.selectionRevision() !== revision ||
        generation !== this.snapshotGeneration
      ) {
        return { ok: false, errorKey: DEFAULT_LOAD_ERROR_KEY, discarded: true };
      }

      const body = res.body;
      if (!body || body.orchardId !== orchardId) {
        return { ok: false, errorKey: DEFAULT_LOAD_ERROR_KEY };
      }

      const snapshot = toZoneMapSnapshot(body);
      this.cached = { epoch: startEpoch, orchardId, revision, snapshot };
      return { ok: true, value: snapshot };
    } catch (err: unknown) {
      if (
        (this.authService?.sessionEpoch() ?? null) !== startEpoch ||
        context.orchardId() !== orchardId ||
        context.selectionRevision() !== revision ||
        generation !== this.snapshotGeneration
      ) {
        return { ok: false, errorKey: DEFAULT_LOAD_ERROR_KEY, discarded: true };
      }
      if (
        err instanceof SessionDiscardedError ||
        (err instanceof Error && err.name === 'SessionDiscardedError')
      ) {
        return { ok: false, errorKey: DEFAULT_LOAD_ERROR_KEY, discarded: true };
      }

      const problem =
        err instanceof HandledHttpError ? (err.problem ?? null) : extractProblemDetails(err);
      const mapped = getBackendErrorMessageKey(problem?.errorCode);
      return { ok: false, errorKey: mapped ?? DEFAULT_LOAD_ERROR_KEY };
    }
  }

  /**
   * Resolves runtime-validated MapTiler Satellite-v2 tile configuration and copyright attribution
   * when local `map-config.json` provides a valid key; returns `null` when unconfigured or offline.
   *
   * @param signal - Optional caller abort signal cancelling metadata loading on dialog close.
   * @returns {Promise<ZoneMapSatelliteTiles | null>} Validated tile configuration or null.
   */
  async loadSatelliteTiles(signal?: AbortSignal): Promise<ZoneMapSatelliteTiles | null> {
    if (signal?.aborted) return null;
    // The care-task map can show vector zones without loading satellite support.
    const satellite = await Promise.all([
      import('@core/config/map-config.service'),
      import('@shared/components/app-zone-map-picker/utils/zone-map-satellite.util'),
    ]).catch(() => null);
    if (!satellite || signal?.aborted) return null;
    const [{ MapConfigService }, { buildZoneMapTilerMetadataUrl, parseZoneMapSatelliteTileJson }] =
      satellite;
    const mapConfig = this.injector.get(MapConfigService, null);
    if (!mapConfig) return null;

    const cfg = await mapConfig.ensureLoaded();
    if (signal?.aborted || cfg.state !== 'loaded' || !cfg.apiKey) {
      return null;
    }

    if (this.cachedSatellite && this.cachedSatellite.configEpoch === cfg.epoch) {
      return this.cachedSatellite.tiles;
    }

    const controller = new AbortController();
    const onExternalAbort = (): void => {
      controller.abort();
    };
    signal?.addEventListener('abort', onExternalAbort, { once: true });
    const timeoutId = setTimeout(() => {
      controller.abort();
    }, SATELLITE_METADATA_TIMEOUT_MS);

    try {
      if (controller.signal.aborted || signal?.aborted) return null;
      const response = await fetch(buildZoneMapTilerMetadataUrl(cfg.apiKey), {
        method: 'GET',
        credentials: 'omit',
        referrerPolicy: 'origin',
        mode: 'cors',
        redirect: 'error',
        signal: controller.signal,
      });
      if (!response.ok || controller.signal.aborted || signal?.aborted) {
        return null;
      }

      const rawText = await response.text();
      if (
        rawText.length > SATELLITE_METADATA_MAX_CHARS ||
        controller.signal.aborted ||
        signal?.aborted
      ) {
        return null;
      }

      const parsed: unknown = JSON.parse(rawText);
      const tiles = parseZoneMapSatelliteTileJson(parsed, cfg.apiKey);
      if (!tiles) {
        return null;
      }

      if (mapConfig.getSnapshot().epoch === cfg.epoch) {
        this.cachedSatellite = { configEpoch: cfg.epoch, tiles };
      }
      return tiles;
    } catch {
      return null;
    } finally {
      clearTimeout(timeoutId);
      signal?.removeEventListener('abort', onExternalAbort);
    }
  }
}
