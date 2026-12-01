import { useEffect, useState } from 'react';
import { problemOf, type UiProblem } from '../../app/problems';
import { DataRegion, SelectField, type DataState } from '../../ui';
import type { createSessionApi } from '../auth/session-api';
import type { Unit } from './shared';

type Api = ReturnType<typeof createSessionApi>;
type Building = { id: string; code: string; name: string };

/** Every unit of one building: follows the cursor and stops if the server repeats one. */
async function allUnits(api: Api, buildingId: string, signal: AbortSignal): Promise<Unit[]> {
  const units: Unit[] = [];
  const seen = new Set<string>();
  let cursor: string | undefined;
  do {
    const { data } = await api.client.GET('/units', {
      params: { query: { building_id: buildingId, limit: 100, ...(cursor ? { cursor } : {}) } },
      signal,
    });
    if (!data) throw new Error('Missing units');
    units.push(...data.items);
    cursor = data.next_cursor ?? undefined;
    if (cursor !== undefined && seen.has(cursor)) throw new Error('Repeated cursor');
    if (cursor !== undefined) seen.add(cursor);
  } while (cursor !== undefined);
  return units;
}

/** Loads once per `load` identity; a late answer for an older building is dropped. */
function useLoad<T>(load: (signal: AbortSignal) => Promise<T[]>) {
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<{
    load: typeof load;
    revision: number;
    rows: T[];
    problem: UiProblem | null;
  }>();
  useEffect(() => {
    const abort = new AbortController();
    load(abort.signal)
      .then((rows) => {
        if (!abort.signal.aborted) setResult({ load, revision, rows, problem: null });
      })
      .catch((error: unknown) => {
        if (!abort.signal.aborted)
          setResult({ load, revision, rows: [], problem: problemOf(error, 'GET') });
      });
    return () => abort.abort();
  }, [load, revision]);
  const current = result?.load === load && result.revision === revision ? result : undefined;
  return {
    rows: current?.rows ?? [],
    loading: !current,
    problem: current?.problem ?? null,
    retry: () => setRevision((n) => n + 1),
  };
}

function stateOf(list: ReturnType<typeof useLoad>, empty: string): DataState {
  if (list.loading) return { kind: 'loading' };
  if (list.problem) return { kind: 'error', ...list.problem, onRetry: list.retry };
  return list.rows.length ? { kind: 'ready' } : { kind: 'empty', message: empty };
}

/** Building then unit, for staff acting for a resident. Changing the building clears the unit. */
export function UnitPicker({
  api,
  value,
  onChange,
  disabled,
}: {
  api: Api;
  value: string;
  onChange: (unitId: string) => void;
  disabled?: boolean;
}) {
  const [building, setBuilding] = useState('');
  const [loadBuildings] = useState(() => async (signal: AbortSignal): Promise<Building[]> => {
    const { data } = await api.client.GET('/buildings', { signal });
    if (!data) throw new Error('Missing buildings');
    return data.items;
  });
  const buildings = useLoad(loadBuildings);
  return (
    <DataRegion state={stateOf(buildings, 'Không có tòa nhà nào trong phạm vi của bạn.')}>
      <div className="space-y-4">
        <SelectField
          label="Tòa nhà"
          value={building}
          disabled={disabled}
          onChange={(e) => {
            setBuilding(e.target.value);
            onChange('');
          }}
        >
          <option value="">Chọn tòa nhà</option>
          {buildings.rows.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </SelectField>
        {building && (
          <Units
            key={building}
            api={api}
            buildingId={building}
            value={value}
            onChange={onChange}
            disabled={disabled}
          />
        )}
      </div>
    </DataRegion>
  );
}

function Units({
  api,
  buildingId,
  value,
  onChange,
  disabled,
}: {
  api: Api;
  buildingId: string;
  value: string;
  onChange: (unitId: string) => void;
  disabled?: boolean;
}) {
  const [load] = useState(() => (signal: AbortSignal) => allUnits(api, buildingId, signal));
  const units = useLoad(load);
  return (
    <DataRegion state={stateOf(units, 'Tòa này chưa có căn hộ.')}>
      <SelectField
        label="Căn hộ"
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
      >
        <option value="">Chọn căn hộ</option>
        {units.rows.map((u) => (
          <option key={u.id} value={u.id}>
            {u.code} · tầng {u.floor}
          </option>
        ))}
      </SelectField>
    </DataRegion>
  );
}
