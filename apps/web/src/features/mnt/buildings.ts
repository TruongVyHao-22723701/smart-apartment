import { useEffect, useState } from 'react';
import type { createSessionApi } from '../auth/session-api';

type Api = ReturnType<typeof createSessionApi>;
export interface BuildingOption {
  id: string;
  label: string;
}
interface Found {
  options: BuildingOption[];
  /** False when there may be more buildings than the ones found. */
  complete: boolean;
  failed: boolean;
}

/** Buildings that own an active asset, from every page; stops if the server repeats a cursor. */
async function assetBuildings(api: Api): Promise<string[]> {
  const ids = new Set<string>();
  const seen = new Set<string>();
  let cursor: string | undefined;
  do {
    const { data } = await api.client.GET('/assets', {
      params: { query: { limit: 100, active: true, ...(cursor ? { cursor } : {}) } },
    });
    for (const asset of data?.items ?? []) ids.add(asset.building_id);
    cursor = data?.next_cursor ?? undefined;
    if (cursor !== undefined && seen.has(cursor)) break;
    if (cursor !== undefined) seen.add(cursor);
  } while (cursor !== undefined);
  return [...ids];
}

/**
 * A project-wide assignment names no building. `/buildings` names them for roles that may read them;
 * Kỹ thuật may not, so the active assets are read instead. That list can miss a building with no
 * asset, so it is never treated as complete.
 */
async function discover(api: Api): Promise<Found> {
  const named = await api.client
    .GET('/buildings')
    .then(({ data }) => data?.items ?? [])
    .catch(() => []);
  if (named.length > 0)
    return {
      options: named.map((b) => ({ id: b.id, label: b.name })),
      complete: true,
      failed: false,
    };
  try {
    const ids = await assetBuildings(api);
    return {
      options: ids.map((id) => ({ id, label: `Tòa #${id}` })),
      complete: false,
      failed: false,
    };
  } catch {
    return { options: [], complete: false, failed: true };
  }
}

/** Buildings the maintenance screens can be narrowed to; `selected` is '' for all of them. */
export function useMaintenanceBuildings(
  api: Api,
  assigned: (string | null | undefined)[],
): {
  options: BuildingOption[];
  selected: string;
  select: (id: string) => void;
  choosable: boolean;
  failed: boolean;
} {
  const own = [...new Set(assigned.filter((id): id is string => Boolean(id)))];
  const global = assigned.some((id) => id === null);
  const [found, setFound] = useState<Found>();
  const [chosen, setChosen] = useState<string>();
  useEffect(() => {
    if (!global) return;
    let active = true;
    void discover(api).then((result) => active && setFound(result));
    return () => {
      active = false;
    };
  }, [api, global]);

  const options = new Map((found?.options ?? []).map((o) => [o.id, o.label]));
  for (const id of own) if (!options.has(id)) options.set(id, `Tòa #${id}`);
  const list = [...options]
    .map(([id, label]) => ({ id, label }))
    .sort((a, b) => a.label.localeCompare(b.label, 'vi', { numeric: true }));
  const complete = !global || found?.complete === true;
  const only = complete && list.length === 1 ? list[0]?.id : undefined;
  return {
    options: list,
    selected: chosen ?? only ?? '',
    select: setChosen,
    choosable: list.length > 1 || (global && found?.complete === false && list.length > 0),
    failed: found?.failed === true,
  };
}
