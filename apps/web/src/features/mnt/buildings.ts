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

/**
 * A project-wide assignment names no building: `/buildings` gives names to roles that may read them,
 * and the active assets cover Kỹ thuật, who gets an empty building list.
 */
async function discover(api: Api): Promise<Found> {
  const [buildings, assets] = await Promise.allSettled([
    api.client.GET('/buildings'),
    api.client.GET('/assets', { params: { query: { limit: 100, active: true } } }),
  ]);
  const named = buildings.status === 'fulfilled' ? (buildings.value.data?.items ?? []) : [];
  const page = assets.status === 'fulfilled' ? assets.value.data : undefined;
  const options = new Map(named.map((b) => [b.id, b.name]));
  for (const asset of page?.items ?? [])
    if (!options.has(asset.building_id))
      options.set(asset.building_id, `Tòa #${asset.building_id}`);
  return {
    options: [...options].map(([id, label]) => ({ id, label })),
    complete: named.length > 0 || (page !== undefined && !page.next_cursor),
    failed: buildings.status === 'rejected' && assets.status === 'rejected',
  };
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
