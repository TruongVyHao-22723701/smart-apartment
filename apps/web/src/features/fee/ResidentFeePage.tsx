import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { ProblemNotice, problemOf, type UiProblem } from '../../app/problems';
import { Button, DataRegion, StatusBadge, formatVnd } from '../../ui';
import { useSession } from '../auth/session';
import { createSessionApi } from '../auth/session-api';
import { NOTICE_LABEL, NOTICE_STATUS, type Notice, type NoticeSummary } from './fee-common';

/** `2026-11` → `11/2026`; a notice without a month falls back to the period number. */
const periodLabel = (n: Pick<NoticeSummary, 'period_id' | 'period_month'>) =>
  n.period_month ? n.period_month.split('-').reverse().join('/') : `#${n.period_id}`;

/** UF-R2 (RS-04, RS-05): own issued notices. The server scopes the list to the caller's units. */
export function ResidentFeePage() {
  const { user } = useSession();
  if (!user?.roles.some((r) => r.role_code === 'RESIDENT')) {
    return (
      <main className="p-6">
        <h1 className="text-4xl">Không có quyền xem thông báo phí</h1>
        <Link
          to="/"
          className="kicker inline-flex min-h-12 items-center underline-offset-4 hover:underline"
        >
          Về trang chủ
        </Link>
      </main>
    );
  }
  return <Fees key={user.id} />;
}

function Fees() {
  const api = useMemo(() => createSessionApi(() => window.location.assign('/login')), []);
  const [items, setItems] = useState<NoticeSummary[]>();
  const [problem, setProblem] = useState<UiProblem | null>(null);
  const [selected, setSelected] = useState('');
  const [notice, setNotice] = useState<Notice>();

  useEffect(() => {
    const abort = new AbortController();
    api.client
      .GET('/fee-notices', {
        params: { query: { status: 'issued', limit: 50 } },
        signal: abort.signal,
      })
      .then(({ data }) => !abort.signal.aborted && setItems(data?.items ?? []))
      .catch((e: unknown) => {
        if (!abort.signal.aborted) setProblem(problemOf(e, 'GET'));
      });
    return () => abort.abort();
  }, [api]);

  useEffect(() => {
    if (!selected) return;
    const abort = new AbortController();
    setNotice(undefined);
    api.client
      .GET('/fee-notices/{id}', { params: { path: { id: selected } }, signal: abort.signal })
      .then(({ data }) => !abort.signal.aborted && setNotice(data))
      .catch((e: unknown) => {
        if (!abort.signal.aborted) setProblem(problemOf(e, 'GET'));
      });
    return () => abort.abort();
  }, [api, selected]);

  return (
    <main className="mx-auto max-w-2xl space-y-6 p-4">
      <header>
        <Link
          to="/"
          className="kicker inline-flex min-h-12 items-center underline-offset-4 hover:underline"
        >
          Về trang chủ
        </Link>
        <h1 className="mt-2 text-4xl">Thông báo phí của tôi</h1>
        <p className="text-muted">Thông báo phí {NOTICE_LABEL}.</p>
      </header>
      <ProblemNotice problem={problem} />
      <DataRegion
        state={
          !items
            ? problem
              ? { kind: 'error', message: problem.message }
              : { kind: 'loading' }
            : items.length === 0
              ? { kind: 'empty', message: 'Chưa có thông báo phí nào được phát hành.' }
              : { kind: 'ready' }
        }
      >
        <ul className="divide-y divide-line rounded-control border border-line">
          {items?.map((n) => (
            <li key={n.id} className="flex flex-wrap items-center justify-between gap-3 p-3">
              <div>
                <p className="font-medium">{formatVnd(n.total_vnd)}</p>
                <p className="text-sm text-muted">
                  Kỳ {periodLabel(n)}
                  {n.due_date ? ` · hạn ${n.due_date}` : ''}
                </p>
              </div>
              <div className="flex items-center gap-3">
                <StatusBadge>{NOTICE_STATUS[n.status]}</StatusBadge>
                <Button
                  variant="secondary"
                  aria-pressed={selected === n.id}
                  onClick={() => setSelected(n.id)}
                >
                  Xem chi tiết kỳ {periodLabel(n)}
                </Button>
              </div>
            </li>
          ))}
        </ul>
      </DataRegion>
      {selected && notice && (
        <section
          aria-label="Chi tiết thông báo phí"
          className="space-y-3 rounded-control border border-line p-4"
        >
          <h2 className="text-2xl">Chi tiết thông báo phí</h2>
          <p className="font-medium">{notice.label || `Thông báo phí ${NOTICE_LABEL}`}</p>
          <p>Kỳ {periodLabel(notice)}</p>
          {notice.missing_reading && (
            <p role="status" className="rounded-control bg-warning-soft p-3">
              Chưa có chỉ số nước kỳ này nên chưa tính tiền nước.
            </p>
          )}
          <ul className="divide-y divide-line">
            {notice.lines.map((l) => (
              <li key={l.id} className="flex justify-between gap-3 py-2">
                <span>{l.fee_type_name}</span>
                <span>{formatVnd(l.amount_vnd)}</span>
              </li>
            ))}
          </ul>
          <p className="font-semibold">Tổng cộng: {formatVnd(notice.total_vnd)}</p>
          {notice.due_date && <p>Hạn thanh toán: {notice.due_date}</p>}
        </section>
      )}
    </main>
  );
}
