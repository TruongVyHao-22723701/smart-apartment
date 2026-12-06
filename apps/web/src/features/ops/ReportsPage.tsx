import { useEffect, useMemo, useRef, useState } from 'react';
import { problemOf, ProblemNotice, type UiProblem } from '../../app/problems';
import { Button, DataRegion, DataTable, SelectField, TextField, formatVnd } from '../../ui';
import { createOpsApi, downloadCsv, type Report, type ReportName } from './ops-api';
import { OpsGate, OpsLayout, type OpsAccess } from './shared';

const NAMES: Record<ReportName, string> = {
  'debt-aging-summary': 'Công nợ theo tuổi nợ',
  'overdue-tickets': 'Phản ánh quá hạn',
  'overdue-maintenance': 'Bảo trì quá hạn',
  'meter-anomalies': 'Chỉ số nước bất thường',
  'water-loss': 'Thất thoát nước',
  'qr-scans': 'Lượt quét QR tại chốt',
};
const LABELS: Record<string, string> = {
  building_id: 'Mã tòa',
  period_code: 'Kỳ',
  scope: 'Phạm vi',
  current: 'Chưa quá hạn',
  d1_30: 'Quá hạn 1–30 ngày',
  d31_60: 'Quá hạn 31–60 ngày',
  d61_90: 'Quá hạn 61–90 ngày',
  d90_plus: 'Quá hạn trên 90 ngày',
  total: 'Tổng công nợ',
  open: 'Đang mở',
  overdue: 'Quá hạn',
  missing_reading: 'Thiếu chỉ số',
  rejected_reading: 'Chỉ số bị từ chối',
  corrected_reading: 'Chỉ số đính chính',
  meter_replaced: 'Thay đồng hồ',
  blocked_decrease: 'Chỉ số giảm bị chặn',
  master_m3_x1000: 'Đồng hồ tổng (m³)',
  units_m3_x1000: 'Tổng các căn (m³)',
  loss_m3_x1000: 'Thất thoát (m³)',
  missing_units: 'Căn thiếu chỉ số',
  loss_pct: 'Tỷ lệ thất thoát',
  month: 'Tháng',
  allowed: 'Cho vào',
  denied: 'Từ chối',
  recorded_out: 'Ghi nhận ra',
  backfill: 'Trong đó nhập bù',
};
/** `total` is money in the debt report and a count of scans in the gate report. */
const labelOf = (name: string, column: string) =>
  name === 'qr-scans' && column === 'total' ? 'Tổng lượt' : (LABELS[column] ?? column);
/** `*` is the server's padding for a split column on a totals-only row. */
const SCOPES: Record<string, string> = {
  '*': 'Tất cả',
  private: 'Riêng',
  common: 'Chung',
  out_of_scope: 'Ngoài phạm vi',
};

export function ReportsPage() {
  return (
    <OpsGate area="reports">
      {(user, access) => <Reports key={JSON.stringify(user)} access={access} />}
    </OpsGate>
  );
}

function Reports({ access }: { access: OpsAccess }) {
  const api = useMemo(createOpsApi, []);
  const [filter, setFilter] = useState<{ name: ReportName; building?: string }>({
    name: access.technicalOnly ? 'overdue-tickets' : 'debt-aging-summary',
  });
  const [revision, setRevision] = useState(0);
  const [data, setData] = useState<Report | null>(null);
  const [loading, setLoading] = useState(true);
  const [problem, setProblem] = useState<UiProblem | null>(null);
  const [exportProblem, setExportProblem] = useState<UiProblem | null>(null);
  const [exporting, setExporting] = useState(false);
  const locked = useRef(false);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    api
      .report(filter.name, filter.building, controller.signal)
      .then((report) => {
        if (!controller.signal.aborted) setData(report);
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setProblem(problemOf(error, 'GET'));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [api, filter, revision]);
  // Names of the buildings the viewer may read (Hành chính, BQL, Kế toán). Others keep the numeric code.
  const [buildings, setBuildings] = useState<ReadonlyMap<string, string>>(new Map());
  useEffect(() => {
    const abort = new AbortController();
    api
      .buildings(abort.signal)
      .then((items) => {
        if (!abort.signal.aborted) setBuildings(new Map(items.map((b) => [b.id, b.name])));
      })
      .catch(() => undefined);
    return () => abort.abort();
  }, [api]);
  async function exportReport() {
    if (locked.current) return;
    locked.current = true;
    setExporting(true);
    setExportProblem(null);
    try {
      const blob = await api.exportCsv(filter.name, filter.building);
      if (mounted.current) downloadCsv(blob, filter.name);
    } catch (error) {
      if (mounted.current) setExportProblem(problemOf(error));
    } finally {
      locked.current = false;
      if (mounted.current) setExporting(false);
    }
  }
  function retry() {
    setLoading(true);
    setProblem(null);
    setRevision((n) => n + 1);
  }
  const value = (column: string, item: unknown) => {
    if (typeof item === 'number') {
      if (data?.name === 'debt-aging-summary') return formatVnd(item);
      if (column.endsWith('_m3_x1000')) return (item / 1000).toLocaleString('vi-VN');
      return `${item.toLocaleString('vi-VN')}${column === 'loss_pct' ? '%' : ''}`;
    }
    if (column === 'building_id' && typeof item === 'string')
      return buildings.get(item) ?? `Tòa #${item}`;
    // The server sends '' where a figure does not exist (no master or unit reading).
    return typeof item === 'string' && item !== '' ? (SCOPES[item] ?? item) : '—';
  };
  return (
    <OpsLayout title="Báo cáo vận hành" access={access}>
      <form
        className="grid items-end gap-4 sm:grid-cols-3"
        onSubmit={(e) => {
          e.preventDefault();
          const form = new FormData(e.currentTarget);
          setLoading(true);
          setData(null);
          setProblem(null);
          setExportProblem(null);
          setFilter({
            name: String(form.get('name')) as ReportName,
            building: String(form.get('building_id')).trim() || undefined,
          });
        }}
      >
        <SelectField label="Báo cáo" name="name" defaultValue={filter.name} disabled={exporting}>
          {(Object.keys(NAMES) as ReportName[])
            .filter(
              (name) =>
                !access.technicalOnly ||
                name === 'overdue-tickets' ||
                name === 'overdue-maintenance',
            )
            .map((name) => (
              <option key={name} value={name}>
                {NAMES[name]}
              </option>
            ))}
        </SelectField>
        {buildings.size > 0 ? (
          <SelectField label="Tòa" name="building_id" defaultValue="" disabled={exporting}>
            <option value="">Tất cả tòa được cấp</option>
            {[...buildings].map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </SelectField>
        ) : (
          <TextField
            label="Mã tòa"
            name="building_id"
            pattern="[1-9][0-9]{0,18}"
            inputMode="numeric"
            disabled={exporting}
          />
        )}
        <Button type="submit" disabled={exporting}>
          Xem báo cáo
        </Button>
      </form>
      <p className="text-muted">
        Không chọn tòa (hoặc để trống mã tòa) để xem toàn bộ phạm vi được cấp.
      </p>
      <DataRegion
        state={
          loading
            ? { kind: 'loading' }
            : problem
              ? { kind: 'error', ...problem, onRetry: retry }
              : !data?.rows.length
                ? {
                    kind: 'empty',
                    message: 'Không có số liệu trong phạm vi đã chọn. Hãy đổi bộ lọc.',
                  }
                : { kind: 'ready' }
        }
      >
        {data && (
          <>
            <p>
              Số liệu ngày {data.as_of.split('-').reverse().join('/')} ·{' '}
              {data.detail === 'summary' ? 'Chỉ tổng hợp theo tòa' : 'Theo phạm vi được cấp'}
            </p>
            <DataTable
              caption={NAMES[data.name]}
              columns={data.columns.map((column) => ({
                key: column,
                header: labelOf(data.name, column),
                render: (row: Report['rows'][number]) => value(column, row[column]),
              }))}
              rows={data.rows}
              rowKey={(row) => data.columns.map((c) => String(row[c])).join('|')}
            />
            <dl className="flex flex-wrap gap-6" aria-label="Tổng số liệu">
              {Object.entries(data.totals)
                // The server adds up every numeric column; a sum of percentages means nothing.
                .filter(([column]) => column !== 'loss_pct')
                .map(([column, total]) => (
                  <div key={column}>
                    <dt className="text-muted">{labelOf(data.name, column)}</dt>
                    <dd className="font-semibold">{value(column, total)}</dd>
                  </div>
                ))}
            </dl>
          </>
        )}
      </DataRegion>
      {access.export && (
        <Button
          variant="secondary"
          disabled={loading || !!problem || !data || exporting}
          onClick={() => void exportReport()}
        >
          {exporting ? 'Đang tải CSV…' : 'Tải CSV'}
        </Button>
      )}
      <ProblemNotice problem={exportProblem} />
    </OpsLayout>
  );
}
