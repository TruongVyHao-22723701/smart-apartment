import { useEffect, useMemo, useState } from 'react';
import { analytics } from '../analytics/api';
import type { Api } from '../analytics/shared';
import type { AnomalyRowDto } from '../analytics/types';

/**
 * For the flags on screen: which ticket was opened from each (`anomaly_flag_ticket`) and the unit-level
 * suggestions that have not become flags (`vacant_usage`, `peer_outlier`). Best effort: if the analytics
 * endpoint is unavailable the table works as before, with no ticket column content and no suggestions.
 */
export function useLinkedTickets(
  api: Api,
  buildingIds: readonly string[],
  status: 'open' | 'closed' | '',
  enabled: boolean,
  revision: number,
) {
  const [rows, setRows] = useState<AnomalyRowDto[]>([]);
  const key = [...new Set(buildingIds)].sort().join(',');
  const a = useMemo(() => analytics(api), [api]);
  useEffect(() => {
    if (!enabled || !key) {
      setRows([]);
      return;
    }
    const abort = new AbortController();
    Promise.all(
      key.split(',').map((building_id) =>
        a
          .anomalies({ building_id, ...(status ? { status } : {}) }, abort.signal)
          .then((d) => d.items ?? [])
          .catch(() => [] as AnomalyRowDto[]),
      ),
    ).then((all) => !abort.signal.aborted && setRows(all.flat()));
    return () => abort.abort();
  }, [a, key, status, enabled, revision]);
  const ticketOf = useMemo(() => {
    const m = new Map<string, string>();
    for (const r of rows)
      if (r.kind === 'flag' && r.flag_id && r.ticket_id) m.set(r.flag_id, r.ticket_id);
    return m;
  }, [rows]);
  const suggestions = useMemo(() => rows.filter((r) => r.kind === 'suggestion'), [rows]);
  return { ticketOf, suggestions };
}
