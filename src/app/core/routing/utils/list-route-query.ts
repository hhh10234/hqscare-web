import { inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, convertToParamMap, ParamMap, Params, Router } from '@angular/router';
import { BehaviorSubject } from 'rxjs';

interface ListRouteQuery {
  watch: (callback: (params: ParamMap) => void) => void;
  update: (params: Params, replaceUrl?: boolean) => void;
}

/**
 * Reads an unambiguous query value.
 *
 * @param params - Query parameters for the active route.
 * @param key - Query parameter name.
 * @returns Its single value, or null when missing or repeated.
 */
export function readSingleListParam(params: ParamMap, key: string): string | null {
  const values = params.getAll(key);
  return values.length === 1 ? values[0] : null;
}

/**
 * Parses a single decimal page number within the API's signed integer offset range.
 *
 * @param value - Untrusted query value.
 * @param pageSize - Validated number of rows per page.
 * @returns The zero-based page index, or zero for an invalid value.
 */
export function readListPageIndex(value: string | null, pageSize: number): number {
  const page = value && /^[1-9]\d*$/.test(value) ? Number(value) : 1;
  return Number.isSafeInteger(page) && page <= Math.floor(2_147_483_647 / pageSize) ? page - 1 : 0;
}

/**
 * Connects a list's applied state to its current route query. A standalone list uses local state.
 *
 * @returns The subscription and merge operations for the active list route.
 */
export function injectListRouteQuery(): ListRouteQuery {
  const router = inject(Router, { optional: true });
  const route = inject(ActivatedRoute, { optional: true });
  const untilDestroyed = takeUntilDestroyed<ParamMap>();

  if (router && route?.queryParamMap && route !== router.routerState.root) {
    return {
      watch: (callback) => route.queryParamMap.pipe(untilDestroyed).subscribe(callback),
      update: (params, replaceUrl) => {
        const next = router.createUrlTree([], {
          relativeTo: route,
          queryParams: params,
          queryParamsHandling: 'merge',
          preserveFragment: true,
        });
        if (router.serializeUrl(next) !== router.url) {
          void router.navigateByUrl(next, { replaceUrl });
        }
      },
    };
  }

  const standalone = new BehaviorSubject<ParamMap>(
    route?.snapshot?.queryParamMap ?? convertToParamMap({}),
  );
  return {
    watch: (callback) => standalone.pipe(untilDestroyed).subscribe(callback),
    update: (params) => {
      const previous = standalone.value;
      const next: Params = Object.fromEntries(
        previous.keys.map((key) => [key, previous.getAll(key)]),
      );
      for (const [key, value] of Object.entries(params)) {
        if (value == null) {
          delete next[key];
        } else {
          next[key] = Array.isArray(value) ? value.map(String) : String(value);
        }
      }
      const mapped = convertToParamMap(next);
      if (
        mapped.keys.length !== previous.keys.length ||
        mapped.keys.some((key) => {
          const updated = mapped.getAll(key);
          const current = previous.getAll(key);
          return (
            updated.length !== current.length ||
            updated.some((value, index) => value !== current[index])
          );
        })
      ) {
        standalone.next(mapped);
      }
    },
  };
}
