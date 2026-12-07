import { useEffect, useMemo, useState } from 'react';
import { createSessionApi } from '../auth/session-api';
import { StatusBadge } from '../../ui';
import { UTILITY_TEXT } from './format';
import type { Utility } from './types';

export type Api = ReturnType<typeof createSessionApi>;

export function useApi(): Api {
  return useMemo(() => createSessionApi(() => window.location.assign('/login')), []);
}

/** Every analytics screen shows this: the figures come from the synthetic data set (D-116). */
export function SimBadge() {
  return <StatusBadge tone="neutral">Dữ liệu giả lập</StatusBadge>;
}

export function ProvisionalBadge() {
  return <StatusBadge tone="warning">Tạm tính</StatusBadge>;
}

export function useBuildings(api: Api, enabled: boolean) {
  const [buildings, setBuildings] = useState<{ id: string; name: string }[]>([]);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!enabled) return;
    const abort = new AbortController();
    api.client
      .GET('/buildings', { signal: abort.signal })
      .then(({ data }) => {
        if (!abort.signal.aborted)
          setBuildings((data?.items ?? []).map((b) => ({ id: b.id, name: b.name })));
      })
      .catch(() => !abort.signal.aborted && setFailed(true));
    return () => abort.abort();
  }, [api, enabled]);
  return { buildings, failed };
}

export function UtilityToggle({
  value,
  onChange,
  label = 'Loại số liệu',
}: {
  value: Utility;
  onChange: (u: Utility) => void;
  label?: string;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="inline-flex overflow-hidden rounded-control border border-line-strong"
    >
      {(['water', 'elec'] as const).map((u) => (
        <button
          key={u}
          type="button"
          aria-pressed={value === u}
          onClick={() => onChange(u)}
          className={`min-h-12 px-5 text-base font-semibold ${
            value === u ? 'bg-ink text-canvas' : 'bg-surface text-ink hover:bg-wash'
          }`}
        >
          {value === u ? '✓ ' : ''}
          {UTILITY_TEXT[u]}
        </button>
      ))}
    </div>
  );
}

export function ElecNote() {
  return (
    <p className="text-sm text-muted">Điện: số liệu giả lập, chỉ để phân tích, không tính phí.</p>
  );
}
