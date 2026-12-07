import { useEffect, useState } from 'react';
import { problemOf } from '../../app/problems';
import type { DataState } from '../../ui';

/** Loads once per `deps`, aborts on change, and maps a failure to the shared error state with retry. */
export function useLoad<T>(
  load: (signal: AbortSignal) => Promise<T>,
  deps: readonly unknown[],
  isEmpty: (data: T) => string | null = () => null,
): { state: DataState; data: T | null; reload: () => void } {
  const [data, setData] = useState<T | null>(null);
  const [state, setState] = useState<DataState>({ kind: 'loading' });
  const [rev, setRev] = useState(0);
  const reload = () => setRev((n) => n + 1);
  useEffect(() => {
    const abort = new AbortController();
    setState({ kind: 'loading' });
    load(abort.signal)
      .then((d) => {
        if (abort.signal.aborted) return;
        setData(d);
        const empty = isEmpty(d);
        setState(empty ? { kind: 'empty', message: empty } : { kind: 'ready' });
      })
      .catch((error: unknown) => {
        if (abort.signal.aborted) return;
        const p = problemOf(error, 'GET');
        setState({ kind: 'error', message: p.message, requestId: p.requestId, onRetry: reload });
      });
    return () => abort.abort();
  }, [...deps, rev]);
  return { state, data, reload };
}
