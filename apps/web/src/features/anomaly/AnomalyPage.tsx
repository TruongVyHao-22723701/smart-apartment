import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import type { components } from '../../api/schema';
import { ApiProblem, ProblemNotice, problemOf, type UiProblem } from '../../app/problems';
import {
  Button,
  DataRegion,
  DataTable,
  Dialog,
  SelectField,
  StatusBadge,
  formatVietnamDate,
  type DataState,
} from '../../ui';
import { useSession } from '../auth/session';
import { createSessionApi } from '../auth/session-api';
import { RunPanel } from './RunPanel';
import { RULE_TEXT, longPeriod } from '../analytics/format';
import { anomalyTableHelp } from '../analytics/help';
import { describeRow } from '../analytics/insights';
import { DataNotice, Explainer } from '../analytics/shared';
import { useLinkedTickets } from './useLinkedTickets';

type Api = ReturnType<typeof createSessionApi>;
type Flag = components['schemas']['AnomalyFlagDto'];
type Conclusion = components['schemas']['CloseFlagDto']['conclusion'];

const DETAIL_ROLES = ['BQL_HEAD', 'ACCOUNTANT', 'TECH'];
/** The same plain sentences as the analytics screens, so a rule is never named two ways. */
const RULE_LABEL: Record<string, string> = RULE_TEXT;
const CONCLUSION_LABEL: Record<Conclusion, string> = {
  confirmed: 'Đúng là bất thường',
  false_alarm: 'Cảnh báo sai',
  unknown: 'Không rõ',
};
const number = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 3 });

/** The figures stored with a flag, as one readable line. Nothing here is a verdict (BR-773). */
function evidence(params: Flag['params_snapshot']): string {
  const p = params as Record<string, unknown>;
  const parts: string[] = [];
  if (typeof p.period_code === 'string') parts.push(`Tháng ${longPeriod(p.period_code)}`);
  if (typeof p.consumption_m3_x1000 === 'number')
    parts.push(`tiêu thụ ${number.format(p.consumption_m3_x1000 / 1000)} m³`);
  if (typeof p.master_m3_x1000 === 'number')
    parts.push(`đồng hồ tổng ${number.format(p.master_m3_x1000 / 1000)} m³`);
  if (typeof p.loss_pct === 'number')
    parts.push(`đồng hồ tổng lệch ${number.format(p.loss_pct)}% so với tổng các căn`);
  if (typeof p.history_periods === 'number')
    parts.push(`dựa trên ${p.history_periods} tháng trước`);
  return parts.join(' · ');
}

/**
 * A flag carries ids only. Names come from lists the viewer may already read (the meter of a flat says
 * which flat to check); if a list cannot be read the id stays.
 */
function useNames(api: Api, full: boolean) {
  const [buildings, setBuildings] = useState<ReadonlyMap<string, string>>(new Map());
  const [meters, setMeters] = useState<ReadonlyMap<string, string>>(new Map());
  // Unit codes for roles that may read units but not meters (BQL): `Căn A-0306` instead of `Căn 21`.
  const [units, setUnits] = useState<ReadonlyMap<string, string>>(new Map());

  useEffect(() => {
    const abort = new AbortController();
    api.client
      .GET('/buildings', { signal: abort.signal })
      .then(({ data }) => {
        if (!abort.signal.aborted)
          setBuildings(new Map((data?.items ?? []).map((b) => [b.id, b.name])));
      })
      .catch(() => undefined);
    return () => abort.abort();
  }, [api]);

  useEffect(() => {
    if (!full) return;
    const abort = new AbortController();
    const load = async () => {
      const found = new Map<string, string>();
      let cursor: string | undefined;
      do {
        const { data } = await api.client.GET('/meters', {
          params: { query: { limit: 100, cursor } },
          signal: abort.signal,
        });
        for (const m of data?.items ?? [])
          if (m.active && m.unit_id && m.serial_no) found.set(m.unit_id, m.serial_no);
        cursor = data?.next_cursor ?? undefined;
      } while (cursor);
      if (found.size === 0) throw new Error('no meters readable');
      if (!abort.signal.aborted) setMeters(found);
    };
    load().catch(async () => {
      // No right to list meters: fall back to the unit codes, still without any extra permission.
      const codes = new Map<string, string>();
      let cursor: string | undefined;
      try {
        do {
          const { data } = await api.client.GET('/units', {
            params: { query: { limit: 100, cursor } },
            signal: abort.signal,
          });
          for (const u of data?.items ?? []) codes.set(u.id, u.code);
          cursor = data?.next_cursor ?? undefined;
        } while (cursor);
      } catch {
        return;
      }
      if (!abort.signal.aborted) setUnits(codes);
    });
    return () => abort.abort();
  }, [api, full]);

  return {
    building: (id: string) => buildings.get(id) ?? `Tòa ${id}`,
    unit: (id: string | null) => {
      if (!id) return 'Cấp tòa';
      const serial = meters.get(id);
      const code = units.get(id);
      return serial ? `Đồng hồ ${serial}` : `Căn ${code ?? id}`;
    },
  };
}

/** UF-Y4 / DEMO-08 (A3): water flags to check. Technicians close them; BQT sees the summary the API returns. */
export function AnomalyPage() {
  const { user } = useSession();
  const roles = user?.roles.map((r) => r.role_code) ?? [];
  const list = roles.some((r) => DETAIL_ROLES.includes(r) || r === 'BQT_REP');
  const run = roles.includes('SYSADMIN');
  const api = useMemo(() => createSessionApi(() => window.location.assign('/login')), []);
  return (
    <main
      className={`mx-auto max-w-6xl space-y-6 p-4 lg:p-8 ${roles.includes('TECH') ? 'text-lg' : ''}`}
    >
      <header>
        <Link
          to="/"
          className="kicker inline-flex min-h-12 items-center underline-offset-4 hover:underline"
        >
          Về trang chủ
        </Link>
        <h1 className="mt-2 text-4xl">Cảnh báo bất thường nước</h1>
        <p className="text-muted">
          Mỗi cảnh báo chỉ có nghĩa “Cần kiểm tra”, không phải kết luận rò rỉ hay gian lận. Kỹ thuật
          kiểm tra tại chỗ rồi ghi kết quả “đúng” hoặc “cảnh báo sai”, để biết hệ thống phát hiện
          đúng đến đâu.
        </p>
        <div className="mt-2">
          <DataNotice />
        </div>
        <Explainer explain={anomalyTableHelp()} label="Cảnh báo này là gì?" />
      </header>
      {!list && !run && <p role="alert">Bạn không có quyền xem khu vực này.</p>}
      {run && <RunPanel key={`run-${user?.id}`} api={api} />}
      {list && <Flags key={user?.id} api={api} technician={roles.includes('TECH')} />}
    </main>
  );
}

function Flags({ api, technician }: { api: Api; technician: boolean }) {
  const [status, setStatus] = useState<'open' | 'closed' | ''>('open');
  const [items, setItems] = useState<Flag[]>([]);
  const [detail, setDetail] = useState<'full' | 'summary'>('summary');
  const [state, setState] = useState<DataState>({ kind: 'loading' });
  const [revision, setRevision] = useState(0);
  const [closing, setClosing] = useState<{ flag: Flag; key: string } | null>(null);
  const [conclusion, setConclusion] = useState<Conclusion | ''>('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<UiProblem | null>(null);
  const [message, setMessage] = useState('');
  const reload = () => setRevision((n) => n + 1);

  useEffect(() => {
    const abort = new AbortController();
    setState({ kind: 'loading' });
    api.client
      .GET('/anomaly-flags', {
        params: { query: { status: status || undefined } },
        signal: abort.signal,
      })
      .then(({ data }) => {
        if (abort.signal.aborted) return;
        setItems(data?.items ?? []);
        setDetail(data?.detail ?? 'summary');
        setState(
          data?.items.length
            ? { kind: 'ready' }
            : { kind: 'empty', message: 'Không có cảnh báo nào.' },
        );
      })
      .catch((error: unknown) => {
        if (abort.signal.aborted) return;
        const p = problemOf(error, 'GET');
        setState({ kind: 'error', message: p.message, requestId: p.requestId, onRetry: reload });
      });
    return () => abort.abort();
  }, [api, status, revision]);

  const close = async () => {
    if (!closing || !conclusion || busy) return;
    setBusy(true);
    setProblem(null);
    setMessage('');
    try {
      await api.client.POST('/anomaly-flags/{id}/close', {
        params: { path: { id: closing.flag.id }, header: { 'Idempotency-Key': closing.key } },
        body: { conclusion },
      });
      setMessage('Đã đóng cảnh báo kèm kết luận.');
      setClosing(null);
      reload();
    } catch (error) {
      setProblem(problemOf(error));
      // Unknown result: keep the dialog so the retry reuses the same key.
      if (error instanceof ApiProblem && error.status < 500) {
        setClosing(null);
        reload();
      }
    } finally {
      setBusy(false);
    }
  };

  const full = detail === 'full';
  const names = useNames(api, full);
  const { ticketOf, suggestions } = useLinkedTickets(
    api,
    items.map((f) => f.building_id),
    status,
    full && state.kind === 'ready',
    revision,
  );
  return (
    <section aria-labelledby="flags-h" className="space-y-4">
      <h2 id="flags-h" className="text-2xl">
        Danh sách cảnh báo
      </h2>
      <div className="max-w-xs">
        <SelectField
          label="Trạng thái"
          value={status}
          onChange={(e) => setStatus(e.target.value as 'open' | 'closed' | '')}
        >
          <option value="open">Đang mở</option>
          <option value="closed">Đã đóng</option>
          <option value="">Tất cả</option>
        </SelectField>
      </div>
      {!closing && <ProblemNotice problem={problem} />}
      {message && (
        <p role="status" className="rounded-control bg-accent-soft p-3 text-accent-strong">
          {message}
        </p>
      )}
      {state.kind === 'ready' && !full && (
        <p className="text-muted">Chỉ hiển thị theo tòa: không hiện căn hộ hay chỉ số.</p>
      )}
      <DataRegion state={state}>
        <DataTable<Flag>
          caption="Cảnh báo cần kiểm tra (tối đa 200 cảnh báo mới nhất)"
          rows={items}
          rowKey={(f) => f.id}
          columns={[
            {
              key: 'label',
              header: 'Cảnh báo',
              render: (f) => <StatusBadge tone="warning">{f.label}</StatusBadge>,
            },
            { key: 'rule', header: 'Dấu hiệu', render: (f) => RULE_LABEL[f.rule_code] },
            { key: 'building', header: 'Tòa', render: (f) => names.building(f.building_id) },
            ...(full
              ? [
                  {
                    key: 'unit',
                    header: 'Căn',
                    render: (f: Flag) => names.unit(f.unit_id),
                  },
                  {
                    key: 'evidence',
                    header: 'Số đo được',
                    render: (f: Flag) => evidence(f.params_snapshot),
                  },
                ]
              : []),
            {
              key: 'created',
              header: 'Ngày phát hiện',
              render: (f) => formatVietnamDate(f.created_at),
            },
            {
              key: 'status',
              header: 'Trạng thái',
              render: (f) =>
                f.status === 'open'
                  ? 'Đang mở'
                  : `Đã đóng: ${CONCLUSION_LABEL[f.conclusion as Conclusion] ?? 'không rõ'}`,
            },
            ...(full
              ? [
                  {
                    key: 'ticket',
                    header: 'Phiếu liên kết',
                    render: (f: Flag) =>
                      ticketOf.get(f.id) ? (
                        <Link
                          className="underline underline-offset-4"
                          to={`/tickets/${ticketOf.get(f.id)}`}
                        >
                          Phiếu #{ticketOf.get(f.id)}
                        </Link>
                      ) : (
                        'Chưa có'
                      ),
                  },
                ]
              : []),
            ...(technician && full
              ? [
                  {
                    key: 'act',
                    header: 'Thao tác',
                    render: (f: Flag) =>
                      f.status === 'open' ? (
                        <Button
                          onClick={() => {
                            setConclusion('');
                            setProblem(null);
                            setClosing({ flag: f, key: crypto.randomUUID() });
                          }}
                        >
                          Đóng cảnh báo
                        </Button>
                      ) : null,
                  },
                ]
              : []),
          ]}
        />
      </DataRegion>
      {full && suggestions.length > 0 && (
        <section aria-labelledby="sug-h" className="space-y-3">
          <h2 id="sug-h" className="text-2xl">
            Gợi ý kiểm tra
          </h2>
          <p className="text-muted">
            Dấu hiệu tham khảo, chưa thành cảnh báo: không có nút đóng và không lưu kết luận.
          </p>
          <DataTable<(typeof suggestions)[number]>
            caption="Gợi ý kiểm tra"
            rows={suggestions}
            rowKey={(r) => `${r.unit_id}:${r.rule}:${r.period_code}`}
            columns={[
              { key: 'unit', header: 'Căn', render: (r) => r.unit_code ?? 'Cả tòa' },
              {
                key: 'rule',
                header: 'Vì sao nên kiểm tra',
                render: (r) => (
                  <StatusBadge tone="neutral">Gợi ý · {RULE_TEXT[r.rule] ?? r.rule}</StatusBadge>
                ),
              },
              {
                key: 'val',
                header: 'Số đo được',
                render: (r) => describeRow(r) || '—',
              },
              { key: 'period', header: 'Tháng', render: (r) => longPeriod(r.period_code) },
            ]}
          />
        </section>
      )}
      <Dialog
        open={closing !== null}
        title="Đóng cảnh báo kèm kết luận"
        busy={busy}
        onClose={() => setClosing(null)}
      >
        {closing && (
          <form
            noValidate
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              void close();
            }}
          >
            <p>
              {RULE_LABEL[closing.flag.rule_code] ?? closing.flag.rule_code} ·{' '}
              {names.building(closing.flag.building_id)} · {names.unit(closing.flag.unit_id)}
            </p>
            <SelectField
              label="Kết luận sau kiểm tra"
              value={conclusion}
              disabled={busy}
              onChange={(e) => {
                setConclusion(e.target.value as Conclusion | '');
                // A different conclusion is different content, so it needs its own key.
                setClosing({ ...closing, key: crypto.randomUUID() });
              }}
            >
              <option value="">Chọn kết luận</option>
              {Object.entries(CONCLUSION_LABEL).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </SelectField>
            <ProblemNotice problem={problem} />
            <div className="flex flex-wrap justify-end gap-3">
              <Button variant="secondary" disabled={busy} onClick={() => setClosing(null)}>
                Quay lại
              </Button>
              <Button type="submit" disabled={busy || !conclusion}>
                {busy ? 'Đang gửi…' : 'Xác nhận đóng'}
              </Button>
            </div>
          </form>
        )}
      </Dialog>
    </section>
  );
}
