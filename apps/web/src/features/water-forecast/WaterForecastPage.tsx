import { useEffect, useMemo, useState } from 'react';
import type { components } from '../../api/schema';
import { AiExplain } from '../ai-explain/AiExplain';
import { useSession } from '../auth/session';
import { createSessionApi } from '../auth/session-api';

// STANDOUT-01: theo dõi tiêu thụ nước từng căn so với mức thường dùng (tính ở backend). Trang dành cho nhân viên:
// chỉ hiện m³, mức thường và lời giải thích thường; không hiện tên mô hình, điểm thống kê hay mã luật.
type Result = components['schemas']['WaterForecastDto'];
type Unit = components['schemas']['WaterForecastUnitDto'];

const ROLES = ['BQL_HEAD', 'ACCOUNTANT', 'TECH'];
const n1 = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 });
const STATUS: Record<Unit['status'], { text: string; cls: string }> = {
  high: { text: 'Cao bất thường · cần kiểm tra', cls: 'bg-red-100 text-red-800' },
  low: { text: 'Thấp bất thường · cần kiểm tra', cls: 'bg-amber-100 text-amber-900' },
  normal: { text: 'Bình thường', cls: 'bg-emerald-100 text-emerald-800' },
  insufficient_history: { text: 'Chưa đủ dữ liệu', cls: 'bg-slate-100 text-slate-700' },
  no_reading: { text: 'Chưa có chỉ số', cls: 'bg-slate-100 text-slate-700' },
  irregular: { text: 'Không so sánh kỳ này', cls: 'bg-slate-100 text-slate-700' },
};
/** A unit flagged by another warning sign while its level stays in the usual range. */
const CHECK_ONLY = { text: 'Cần kiểm tra', cls: 'bg-amber-100 text-amber-900' };
const badge = (u: Unit) => (u.check && u.status === 'normal' ? CHECK_ONLY : STATUS[u.status]);
const m3 = (v: number | null) => (v === null ? '—' : `${n1.format(v)} m³`);

/** Lịch sử ≤ 12 kỳ, điểm cuối tô đậm. */
function Spark({ values, check }: { values: (number | null)[]; check: boolean }) {
  const pts = values
    .map((v, i) => [i, v] as const)
    .filter((p): p is readonly [number, number] => p[1] !== null);
  if (pts.length < 2) return <span className="text-muted">—</span>;
  const max = Math.max(...pts.map((p) => p[1]), 1);
  const w = 96;
  const h = 28;
  const x = (i: number) => (i / Math.max(1, values.length - 1)) * (w - 4) + 2;
  const y = (v: number) => h - 2 - (v / max) * (h - 4);
  const last = pts[pts.length - 1]!;
  return (
    <svg width={w} height={h} role="img" aria-label="Tiêu thụ 12 kỳ gần nhất">
      <polyline
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        className="text-slate-400"
        points={pts.map(([i, v]) => `${x(i)},${y(v)}`).join(' ')}
      />
      <circle
        cx={x(last[0])}
        cy={y(last[1])}
        r="3"
        className={check ? 'fill-red-600' : 'fill-emerald-600'}
      />
    </svg>
  );
}

export function WaterForecastPage() {
  const { user } = useSession();
  const allowed = (user?.roles ?? []).some((r) => ROLES.includes(r.role_code));
  const api = useMemo(() => createSessionApi(() => window.location.assign('/login')), []);
  const [buildings, setBuildings] = useState<{ id: string; name: string }[]>([]);
  const [buildingId, setBuildingId] = useState<string>('');
  // '' = kỳ mặc định (kỳ đã chốt gần nhất có chỉ số).
  const [period, setPeriod] = useState<string>('');
  const [data, setData] = useState<Result | null>(null);
  const [error, setError] = useState<string | null>(null);
  // F6 (D-176, quyền hẹp ticket.create_leak_check cho Trưởng BQL): phiếu kiểm tra rò rỉ một chạm vào hàng đợi điều phối.
  const canLeakCheck = (user?.roles ?? []).some((r) => r.role_code === 'BQL_HEAD');
  const [leak, setLeak] = useState<Record<string, string>>({});
  const [onlyCheck, setOnlyCheck] = useState(false);

  useEffect(() => {
    if (!allowed) return;
    const abort = new AbortController();
    api.client
      .GET('/buildings', { signal: abort.signal })
      .then(({ data: d }) => {
        const items = (d?.items ?? []).map((b) => ({ id: b.id, name: b.name }));
        setBuildings(items);
        if (items[0]) setBuildingId((cur) => cur || items[0]!.id);
      })
      .catch(() => setError('Không tải được danh sách tòa.'));
    return () => abort.abort();
  }, [api, allowed]);

  useEffect(() => {
    if (!buildingId) return;
    const abort = new AbortController();
    setData(null);
    setError(null);
    api.client
      .GET('/ai/water-forecast', {
        params: { query: { building_id: buildingId, ...(period ? { period_code: period } : {}) } },
        signal: abort.signal,
      })
      .then(({ data: d, error: e }) => {
        if (abort.signal.aborted) return;
        if (e || !d) setError('Không tải được số liệu nước.');
        else setData(d);
      })
      .catch(() => !abort.signal.aborted && setError('Không tải được số liệu nước.'));
    return () => abort.abort();
  }, [api, buildingId, period]);

  if (!allowed)
    return (
      <main className="p-4">
        <p>Trang này dành cho Trưởng BQL, Kế toán và Kỹ thuật.</p>
      </main>
    );

  const items = (data?.items ?? []).filter((u) => !onlyCheck || u.check);
  const flagged = (data?.items ?? []).filter((u) => u.check).length;
  const unitName = (u: Unit) => u.unit_code ?? `Căn #${u.unit_id}`;
  // Phiếu rò rỉ chỉ cho kỳ mới nhất có chỉ số: máy chủ kiểm lại đúng kỳ đó.
  const latest = !!data && data.period_code !== null && data.periods[0] === data.period_code;

  return (
    <main className="mx-auto max-w-6xl space-y-4 p-4">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold">Theo dõi tiêu thụ nước</h1>
        <p className="text-sm text-muted">
          So sánh lượng nước mỗi căn dùng trong kỳ với mức thường dùng của chính căn đó. Căn dùng
          cao hoặc thấp bất thường được đánh dấu “Cần kiểm tra”: đây là gợi ý để kiểm tra, chưa phải
          kết luận rò rỉ.
        </p>
      </header>

      <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col text-sm">
          Tòa
          <select
            className="rounded border px-2 py-1"
            value={buildingId}
            onChange={(e) => {
              setBuildingId(e.target.value);
              setPeriod('');
            }}
          >
            {buildings.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        </label>
        {data && data.periods.length > 0 && (
          <label className="flex flex-col text-sm">
            Kỳ
            <select
              className="rounded border px-2 py-1"
              value={period || (data.period_code ?? '')}
              onChange={(e) => setPeriod(e.target.value)}
            >
              {data.periods.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={onlyCheck}
            onChange={(e) => setOnlyCheck(e.target.checked)}
          />
          Chỉ căn cần kiểm tra
        </label>
        {data && data.status === 'ok' && data.period_code && (
          <p className="text-sm">
            Kỳ {data.period_code} · {flagged}/{data.items.length} căn cần kiểm tra
          </p>
        )}
      </div>

      {error && (
        <p role="alert" className="text-red-700">
          {error}
        </p>
      )}
      {data?.status === 'stopped' && (
        <p role="status">
          Tính năng AI đang tạm dừng. Cảnh báo tiêu thụ bất thường vẫn xem được ở trang Cảnh báo bất
          thường nước.
        </p>
      )}
      {data?.status === 'disabled' && (
        <p role="status">Tính năng theo dõi tiêu thụ nước đang tắt.</p>
      )}
      {!data && !error && <p role="status">Đang tải…</p>}
      {data?.status === 'ok' && data.pending_period_code && !period && (
        <p role="status" className="rounded bg-amber-50 p-2 text-sm text-amber-900">
          Kỳ {data.pending_period_code} đã chốt nhưng chưa có chỉ số nước nào được ghi, nên đang
          hiển thị kỳ {data.period_code ?? 'gần nhất'}.
        </p>
      )}
      {data?.status === 'ok' && data.period_code === null && (
        <p role="status">Chưa có kỳ nào đã chốt chỉ số nước cho tòa này.</p>
      )}

      {data && data.status === 'ok' && data.period_code !== null && (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left">
                <th className="p-2">Căn</th>
                <th className="p-2">12 kỳ gần nhất</th>
                <th className="p-2">Kỳ này</th>
                <th className="p-2">Mức thường</th>
                <th className="p-2">Đánh giá</th>
                <th className="p-2">Ghi chú</th>
                <th className="p-2">Dự kiến kỳ tới</th>
                {canLeakCheck && latest && <th className="p-2">Phiếu</th>}
              </tr>
            </thead>
            <tbody>
              {items.map((u) => (
                <tr key={u.unit_id} className="border-b align-top">
                  <td className="p-2 font-medium">{unitName(u)}</td>
                  <td className="p-2">
                    <Spark values={u.history} check={u.check} />
                  </td>
                  <td className="p-2">{m3(u.actual_m3)}</td>
                  <td className="p-2">
                    {u.low_m3 === null || u.high_m3 === null
                      ? '—'
                      : `${n1.format(u.low_m3)}–${n1.format(u.high_m3)} m³`}
                  </td>
                  <td className="p-2">
                    <span className={`whitespace-nowrap rounded px-2 py-0.5 ${badge(u).cls}`}>
                      {badge(u).text}
                    </span>
                  </td>
                  <td className="p-2">
                    <ul className="list-disc pl-4">
                      {u.reasons.map((r) => (
                        <li key={r}>{r}</li>
                      ))}
                    </ul>
                    {u.check && (
                      <AiExplain
                        key={`${buildingId}:${data.period_code ?? ''}:${u.unit_id}`}
                        load={() =>
                          api.client.POST('/ai/water-forecast/explain', {
                            body: {
                              building_id: buildingId,
                              unit_id: u.unit_id,
                              ...(data.period_code ? { period_code: data.period_code } : {}),
                            },
                          })
                        }
                      />
                    )}
                  </td>
                  <td className="p-2">{m3(u.next_forecast_m3)}</td>
                  {canLeakCheck && latest && (
                    <td className="p-2">
                      {leak[u.unit_id] ? (
                        <span role="status">{leak[u.unit_id]}</span>
                      ) : u.check ? (
                        <button
                          type="button"
                          className="min-h-12 rounded-control bg-accent px-3 font-semibold text-white"
                          onClick={() => {
                            setLeak((m) => ({ ...m, [u.unit_id]: 'Đang tạo…' }));
                            void api.client
                              .POST('/ai/water-forecast/leak-check', {
                                body: { building_id: buildingId, unit_id: u.unit_id },
                                headers: { 'Idempotency-Key': crypto.randomUUID() },
                              })
                              .then(({ data: d }) =>
                                setLeak((m) => ({
                                  ...m,
                                  [u.unit_id]: d
                                    ? d.created
                                      ? `Đã tạo phiếu #${d.ticket_id}`
                                      : `Đã có phiếu #${d.ticket_id} đang mở`
                                    : 'Không tạo được phiếu',
                                })),
                              )
                              .catch(() =>
                                setLeak((m) => ({ ...m, [u.unit_id]: 'Không tạo được phiếu' })),
                              );
                          }}
                        >
                          Tạo phiếu kiểm tra rò rỉ
                        </button>
                      ) : null}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </main>
  );
}
