import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { components } from '../../api/schema';
import { problemOf, type UiProblem } from '../../app/problems';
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
