import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { components } from '../../api/schema';
import { ApiProblem, problemOf, type UiProblem } from '../../app/problems';
import { createSessionApi } from '../auth/session-api';
import { DataRegion, LoadMore } from '../../ui';
import type { ReactNode } from 'react';

export type Unit = components['schemas']['UnitDto'];
export type Person = components['schemas']['PersonDto'];
export type Residency = components['schemas']['ResidencyDto'];
export const TYPES = { owner: 'Chủ sở hữu', tenant: 'Người thuê', cohabitant: 'Ở cùng' };
export const STATUS = {
  pending: 'Chờ duyệt',
  active: 'Đã duyệt',
  ended: 'Kết thúc',
  rejected: 'Từ chối',
};
export const day = (value: string | null) =>
  value ? value.split('-').reverse().join('/') : 'Chưa xác định';
export function useResApi() {
  return useMemo(() => createSessionApi(() => window.location.assign('/login')).client, []);
}

type Client = ReturnType<typeof useResApi>;
const distinct = (ids: string[]) => [...new Set(ids)].sort().join(',');
const NONE: ReadonlyMap<string, string> = new Map();

/**
 * Unit id → printed code, from the units the server lets the caller read (`GET /units`). An id that
 * is not found (or a failed read) is left out: the screen then shows the number.
 */
export function useUnitCodes(api: Client, unitIds: string[]) {
  const key = distinct(unitIds);
  const [codes, setCodes] = useState(NONE);
  useEffect(() => {
    if (!key) return;
    const abort = new AbortController();
    const missing = new Set(key.split(','));
    const found = new Map<string, string>();
    const seen = new Set<string>();
    async function load() {
      let cursor: string | undefined;
      do {
        const { data } = await api.GET('/units', {
          params: { query: { limit: 100, ...(cursor ? { cursor } : {}) } },
          signal: abort.signal,
        });
        for (const u of data?.items ?? []) if (missing.delete(u.id)) found.set(u.id, u.code);
        cursor = data?.next_cursor ?? undefined;
        if (cursor !== undefined && seen.has(cursor)) return;
        if (cursor !== undefined) seen.add(cursor);
      } while (cursor !== undefined && missing.size > 0 && !abort.signal.aborted);
    }
    load()
      .catch(() => undefined)
      .finally(() => {
        if (!abort.signal.aborted) setCodes(found);
      });
    return () => abort.abort();
  }, [api, key]);
  return codes;
}

/**
 * Person id → full name as the server presents it to the caller (`GET /persons/{id}`, only the ids
 * on screen). Only for roles that hold `person.read`; a refused or failed read is left out.
 *
 * An answer is remembered, so "load more" only reads the new ids. `scope` names the signed-in
 * account (and anything that makes names stale): a new scope forgets everything, and the memory
 * goes with the screen.
 */
export function usePersonNames(api: Client, scope: string, personIds: string[]) {
  const key = distinct(personIds);
  const memory = useRef({ scope, answers: new Map<string, string | null>() });
  const [shown, setShown] = useState({ scope, names: NONE });
  useEffect(() => {
    if (memory.current.scope !== scope) memory.current = { scope, answers: new Map() };
    if (!key) return;
    const { answers } = memory.current;
    const ids = key.split(',');
    const abort = new AbortController();
    void Promise.allSettled(
      ids
        .filter((id) => !answers.has(id))
        .map(async (id) => {
          try {
            const { data } = await api.GET('/persons/{id}', {
              params: { path: { id } },
              signal: abort.signal,
            });
            if (data?.full_name) answers.set(id, data.full_name);
          } catch (error) {
            // A refusal is an answer; a network or server failure is asked again next time.
            if (error instanceof ApiProblem && (error.status === 403 || error.status === 404))
              answers.set(id, null);
          }
        }),
    ).then(() => {
      if (abort.signal.aborted) return;
      const names = new Map<string, string>();
      for (const id of ids) {
        const name = answers.get(id);
        if (name) names.set(id, name);
      }
      setShown({ scope, names });
    });
    return () => abort.abort();
  }, [api, scope, key]);
  // Names read for another account are never shown.
  return shown.scope === scope ? shown.names : NONE;
}

/** Requests are cancelled on filter changes; an old response cannot replace the new scope. */
export function usePage<T>(
  load: (
    cursor?: string,
    signal?: AbortSignal,
  ) => Promise<{ items: T[]; next_cursor: string | null }>,
) {
  const [rows, setRows] = useState<T[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [problem, setProblem] = useState<UiProblem | null>(null);
  const [revision, setRevision] = useState(0);
  const generation = useRef(0);
  const moreBusy = useRef(false);
  const reload = useCallback(() => setRevision((n) => n + 1), []);
  useEffect(() => {
    const controller = new AbortController();
    generation.current++;
    moreBusy.current = false;
    let active = true;
    Promise.resolve().then(async () => {
      if (!active) return;
      setRows([]);
      setNext(null);
      setLoading(true);
      setProblem(null);
      try {
        const data = await load(undefined, controller.signal);
        if (active) {
          setRows(data.items);
          setNext(data.next_cursor);
        }
      } catch (e) {
        if (active) setProblem(problemOf(e, 'GET'));
      } finally {
        if (active) setLoading(false);
      }
    });
    return () => {
      active = false;
      generation.current++;
      controller.abort();
    };
  }, [load, revision]);
  async function more(cursor: string) {
    if (loading || moreBusy.current) return;
    moreBusy.current = true;
    const current = generation.current;
    setLoading(true);
    setProblem(null);
    try {
      const data = await load(cursor);
      if (current === generation.current) {
        setRows((old) => [...old, ...data.items]);
        setNext(data.next_cursor);
      }
    } catch (e) {
      if (current === generation.current) setProblem(problemOf(e, 'GET'));
    } finally {
      if (current === generation.current) {
        moreBusy.current = false;
        setLoading(false);
      }
    }
  }
  return { rows, next, loading, problem, reload, more };
}

export function PageData<T>({
  page,
  children,
}: {
  page: ReturnType<typeof usePage<T>>;
  children: ReactNode;
}) {
  return (
    <>
      <DataRegion
        state={
          page.rows.length
            ? { kind: 'ready' }
            : page.loading
              ? { kind: 'loading' }
              : page.problem
                ? { kind: 'error', ...page.problem, onRetry: page.reload }
                : { kind: 'empty', message: 'Chưa có dữ liệu phù hợp.' }
        }
      >
        {children}
      </DataRegion>
      {page.rows.length > 0 && (
        <LoadMore
          nextCursor={page.next}
          loading={page.loading}
          onLoad={page.more}
          error={page.problem?.message}
        />
      )}
    </>
  );
}
