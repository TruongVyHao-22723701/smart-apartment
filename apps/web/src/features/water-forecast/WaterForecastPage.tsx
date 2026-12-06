import { useEffect, useMemo, useState } from 'react';
import type { components } from '../../api/schema';
import { AiExplain } from '../ai-explain/AiExplain';
import { useSession } from '../auth/session';
import { createSessionApi } from '../auth/session-api';

// STANDOUT-01 (nguồn cảnh báo nước của trung tâm điều phối sự cố): dự báo nước theo tháng + mức lệch từng căn, mô hình học chạy trong backend.
type Result = components['schemas']['WaterForecastDto'];
type Unit = components['schemas']['WaterForecastUnitDto'];

const ROLES = ['BQL_HEAD', 'ACCOUNTANT', 'TECH'];
const n1 = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 });
const STATUS: Record<Unit['status'], { text: string; cls: string }> = {
  high: { text: 'Cao bất thường · cần kiểm tra', cls: 'bg-red-100 text-red-800' },
  low: { text: 'Thấp bất thường · cần kiểm tra', cls: 'bg-amber-100 text-amber-900' },
  normal: { text: 'Trong khoảng thường', cls: 'bg-emerald-100 text-emerald-800' },
  insufficient_history: { text: 'Chưa đủ lịch sử', cls: 'bg-slate-100 text-slate-700' },
  no_reading: { text: 'Chưa có chỉ số', cls: 'bg-slate-100 text-slate-700' },
  irregular: { text: 'Kỳ không thường lệ', cls: 'bg-slate-100 text-slate-700' },
};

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
  const [meters, setMeters] = useState<ReadonlyMap<string, string>>(new Map());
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
    // Mã căn: số seri đồng hồ của căn (như trang cảnh báo A3); thiếu thì giữ mã id.
    (async () => {
      const found = new Map<string, string>();
      let cursor: string | undefined;
      do {
        const { data: d } = await api.client.GET('/meters', {
          params: { query: { limit: 100, cursor } },
          signal: abort.signal,
        });
        for (const m of d?.items ?? [])
          if (m.active && m.unit_id && m.serial_no) found.set(m.unit_id, m.serial_no);
        cursor = d?.next_cursor ?? undefined;
      } while (cursor);
      if (!abort.signal.aborted) setMeters(found);
    })().catch(() => undefined);
    return () => abort.abort();
  }, [api, allowed]);

  useEffect(() => {
    if (!buildingId) return;
    const abort = new AbortController();
    setData(null);
    setError(null);
    api.client
      .GET('/ai/water-forecast', {
        params: { query: { building_id: buildingId } },
        signal: abort.signal,
      })
      .then(({ data: d, error: e }) => {
        if (abort.signal.aborted) return;
        if (e || !d) setError('Không tải được dự báo.');
        else setData(d);
      })
      .catch(() => !abort.signal.aborted && setError('Không tải được dự báo.'));
    return () => abort.abort();
  }, [api, buildingId]);

  if (!allowed)
    return (
      <main className="p-4">
        <p>Trang này dành cho Trưởng BQL, Kế toán và Kỹ thuật.</p>
      </main>
    );

  const items = (data?.items ?? []).filter((u) => !onlyCheck || u.check);
  const flagged = (data?.items ?? []).filter((u) => u.check).length;
  const unitName = (id: string) => (meters.get(id) ? `Đồng hồ ${meters.get(id)}` : `Căn ${id}`);

  return (
    <main className="mx-auto max-w-6xl space-y-4 p-4">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold">Dự báo và mức lệch tiêu thụ nước</h1>
        <p className="text-sm text-muted">
          Mô hình học (hồi quy Huber trên đặc trưng tỷ lệ, học từ 120 đồng hồ nước thật của BDG2) dự
          báo kỳ này cho từng căn, so với chính căn đó và với các căn cùng tòa. Lệch xa khoảng
          thường thì gắn “cần kiểm tra”, không phải kết luận rò rỉ. Luật A3 vẫn chạy song song và là
          đường lùi khi tắt AI.
        </p>
      </header>

      <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col text-sm">
          Tòa
          <select
            className="rounded border px-2 py-1"
            value={buildingId}
            onChange={(e) => setBuildingId(e.target.value)}
          >
            {buildings.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={onlyCheck}
            onChange={(e) => setOnlyCheck(e.target.checked)}
          />
          Chỉ căn cần kiểm tra
        </label>
        {data && (
          <p className="text-sm">
            Kỳ {data.period_code ?? '—'} · {flagged}/{data.items.length} căn cần kiểm tra · ngưỡng
            |z| ≥ {n1.format(data.model.z_threshold)} · mô hình {data.model.name}{' '}
            {data.model.version}
          </p>
        )}
      </div>

      {error && (
        <p role="alert" className="text-red-700">
          {error}
        </p>
      )}
      {data?.status === 'stopped' && (
        <p role="status">AI đang tạm dừng (kill switch): chỉ còn luật A3.</p>
      )}
      {data?.status === 'disabled' && <p role="status">Tính năng A3 đang tắt.</p>}
      {!data && !error && <p role="status">Đang tính…</p>}

      {data && data.status === 'ok' && (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left">
                <th className="p-2">Căn</th>
                <th className="p-2">12 kỳ</th>
                <th className="p-2">Dùng</th>
                <th className="p-2">Dự báo (khoảng thường)</th>
                <th className="p-2">Mức lệch z</th>
                <th className="p-2">Đánh giá</th>
                <th className="p-2">Lý do</th>
                <th className="p-2">Dự báo kỳ tới</th>
                {canLeakCheck && <th className="p-2">Phiếu</th>}
              </tr>
            </thead>
            <tbody>
              {items.map((u) => (
                <tr key={u.unit_id} className="border-b align-top">
                  <td className="p-2 font-medium">{unitName(u.unit_id)}</td>
                  <td className="p-2">
                    <Spark values={u.history} check={u.check} />
                  </td>
                  <td className="p-2">
                    {u.actual_m3 === null ? '—' : `${n1.format(u.actual_m3)} m³`}
                  </td>
                  <td className="p-2">
                    {u.forecast_m3 === null
                      ? '—'
                      : `${n1.format(u.forecast_m3)} m³ (${n1.format(u.low_m3 ?? 0)}–${n1.format(u.high_m3 ?? 0)})`}
                  </td>
                  <td className="p-2">{u.z === null ? '—' : n1.format(u.z)}</td>
                  <td className="p-2">
                    <span className={`rounded px-2 py-0.5 ${STATUS[u.status].cls}`}>
                      {STATUS[u.status].text}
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
                  <td className="p-2">
                    {u.next_forecast_m3 === null ? '—' : `${n1.format(u.next_forecast_m3)} m³`}
                  </td>
                  {canLeakCheck && (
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

      <footer className="text-xs text-muted">
        Kiểm chứng phương pháp trên dữ liệu thật có nhãn chuyên gia (LEAD1.0, 200 tòa, theo ngày):
        PR-AUC 0,27 so với 0,06 của luật A3 hiện tại. Áp dụng cho nước theo tháng là chuyển giao
        chưa kiểm chứng trên chung cư thật; dữ liệu ở đây là dữ liệu tổng hợp. Nguồn:{' '}
        {data?.model.attribution ?? 'BDG2, LEAD1.0'}.
      </footer>
    </main>
  );
}
