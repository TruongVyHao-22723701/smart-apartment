import { useState } from 'react';
import { Link } from 'react-router';
import { useSession } from '../auth/session';
import { AssistantEvaluation, IntentEvaluation, IntentRetrainPanel } from './AssistantEvaluation';
import { ANALYTICS_METRICS } from './analyticsMetrics';
import { ASSISTANT_METRICS } from './assistantMetrics';
import { INTENT_METRICS } from './intentMetrics';
import { OperationsAnalysis } from './OperationsAnalysis';
import { METRICS, type Binary, type Metrics, type Scored } from './metrics';
import { RetrainPanel } from './RetrainPanel';

const FP_KIND = 'same_cat_same_loc';

const MODEL: Record<string, string> = {
  tfidf_lr: 'So từ khóa',
  e5_lr: 'So nghĩa câu',
  ensemble_tfidf_e5: 'Kết hợp so từ khóa và so nghĩa',
  tfidf_cosine: 'So từ khóa',
  e5_cosine: 'So nghĩa câu',
  hybrid_e5_gram: 'So nghĩa và ký tự (thiết kế cũ)',
  served_mix: 'Đang dùng: kết hợp so từ khóa và so nghĩa',
  gram_cosine: 'So chuỗi ký tự',
  pair_lr: 'Bộ so sánh từng cặp (đang dùng)',
  pair_lr_no_gap: 'Bộ so sánh từng cặp, bỏ khoảng thời gian',
  pair_lr_no_location: 'Bộ so sánh từng cặp, bỏ vị trí',
  mix: 'Kết hợp so từ khóa và so nghĩa (trung bình)',
  rules: 'Luật từ khóa khẩn (đang chạy)',
  rules_or_tfidf_lr: 'Luật từ khóa hoặc so từ khóa',
  rules_or_e5_lr: 'Luật từ khóa hoặc so nghĩa',
  rules_or_mix: 'Luật từ khóa hoặc kết hợp',
};
const BASELINE = new Set(['tfidf_lr', 'tfidf_cosine']);
const CATEGORY: Record<string, string> = {
  electric: 'Điện',
  water: 'Nước',
  elevator: 'Thang máy',
  security: 'An ninh',
  cleaning: 'Vệ sinh',
  noise: 'Tiếng ồn',
  parking: 'Gửi xe',
  facility: 'Cơ sở vật chất',
  other: 'Khác',
};
const SHOWN_ROLES = ['BQL_HEAD', 'ADMIN_CSKH', 'SYSADMIN'];
const name = (k: string) => MODEL[k] ?? k;
const cat = (k: string) => CATEGORY[k] ?? k;
const pct = (v: number) =>
  v.toLocaleString('vi-VN', { minimumFractionDigits: 3, maximumFractionDigits: 3 });

function Th({ children }: { children?: React.ReactNode }) {
  return (
    <th scope="col" className="px-2 py-1 text-left font-semibold">
      {children}
    </th>
  );
}

function Confusion({ run }: { run: Scored }) {
  const m = run.confusion_matrix;
  if (!m) return null;
  const max = Math.max(1, ...m.rows_true_cols_pred.flat());
  return (
    <div className="overflow-x-auto">
      <table className="text-sm" aria-label="Bảng đối chiếu nhóm">
        <caption className="pb-1 text-left text-muted">
          Hàng: nhóm đúng · cột: nhóm hệ thống chọn
        </caption>
        <thead>
          <tr>
            <Th />
            {m.labels.map((l) => (
              <Th key={l}>{cat(l)}</Th>
            ))}
          </tr>
        </thead>
        <tbody>
          {m.rows_true_cols_pred.map((row, i) => (
            <tr key={m.labels[i]}>
              <th scope="row" className="px-2 py-1 text-left font-semibold">
                {cat(m.labels[i] ?? '')}
              </th>
              {row.map((v, j) => (
                <td
                  key={m.labels[j]}
                  className="px-2 py-1 text-center tabular-nums"
                  style={{
                    background: `color-mix(in srgb, var(--color-accent, #2563eb) ${Math.round((v / max) * (i === j ? 60 : 85))}%, transparent)`,
                    fontWeight: i === j ? 700 : 400,
                  }}
                >
                  {v}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function BinaryTable({ title, rows }: { title: string; rows: [string, Binary][] }) {
  return (
    <table className="w-full text-sm" aria-label={title}>
      <caption className="pb-1 text-left font-semibold">{title}</caption>
      <thead>
        <tr>
          <Th>Cách làm</Th>
          <Th>Báo đúng (precision)</Th>
          <Th>Bắt đủ (recall)</Th>
          <Th>Điểm cân bằng (F1)</Th>
          <Th>Số trường hợp thật</Th>
        </tr>
      </thead>
      <tbody>
        {rows.map(([k, b]) => (
          <tr key={k} className="border-t border-line">
            <td className="px-2 py-1">{name(k)}</td>
            <td className="px-2 py-1 tabular-nums">{pct(b.precision)}</td>
            <td className="px-2 py-1 tabular-nums">{pct(b.recall)}</td>
            <td className="px-2 py-1 tabular-nums font-semibold">{pct(b.f1)}</td>
            <td className="px-2 py-1 tabular-nums">{b.positives}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Row({ label, cells }: { label: string; cells: string[] }) {
  return (
    <tr className="border-t border-line">
      <th scope="row" className="px-2 py-1 text-left font-semibold">
        {label}
      </th>
      {cells.map((c, i) => (
        <td key={i} className="px-2 py-1 tabular-nums">
          {c}
        </td>
      ))}
    </tr>
  );
}

/** Before (I1 as first merged) vs after (this round), every number read from metrics.json. */
function BeforeAfter({ metrics }: { metrics: Metrics }) {
  const b = metrics.before;
  const after = metrics.category.served_mix?.test_all;
  const bc = b?.category.e5_lr?.test_all;
  if (!b || !after || !bc) return null;
  const dupNew = metrics.duplicate.pair_lr;
  const dupOldDesign = metrics.duplicate.hybrid_e5_gram;
  const dupOld = b.duplicate.hybrid_e5_gram;
  const urg = metrics.urgent.rules_or_mix?.test_all;
  const urgOld = b.urgent.e5_lr?.test_all;
  const fp = (v?: { negatives_by_kind?: Record<string, { false_positive_rate: number }> }) =>
    v?.negatives_by_kind?.[FP_KIND] ? pct(v.negatives_by_kind[FP_KIND].false_positive_rate) : '–';
  return (
    <section aria-labelledby="me-ba" className="space-y-3">
      <h2 id="me-ba" className="text-2xl">
        So sánh trước và sau khi cải tiến
      </h2>
      <table className="w-full text-sm" aria-label="So sánh trước sau">
        <thead>
          <tr>
            <Th>Chỉ số (bộ câu thử)</Th>
            <Th>Trước</Th>
            <Th>Sau</Th>
          </tr>
        </thead>
        <tbody>
          <Row
            label="Nhóm phản ánh: độ chính xác"
            cells={[pct(bc.accuracy), pct(after.accuracy)]}
          />
          <Row
            label="Nhóm phản ánh: điểm cân bằng trung bình"
            cells={[pct(bc.macro_f1), pct(after.macro_f1)]}
          />
          <Row
            label="Trùng: báo đúng / bắt đủ (cách cũ)"
            cells={[
              dupOld ? `${pct(dupOld.test.precision)} / ${pct(dupOld.test.recall)}` : '–',
              '–',
            ]}
          />
          <Row
            label="Trùng: báo đúng / bắt đủ (cách mới)"
            cells={[
              dupOldDesign
                ? `${pct(dupOldDesign.test.precision)} / ${pct(dupOldDesign.test.recall)} (cách cũ)`
                : '–',
              dupNew ? `${pct(dupNew.test.precision)} / ${pct(dupNew.test.recall)}` : '–',
            ]}
          />
          <Row
            label="Trùng: tỉ lệ báo nhầm ở cặp cùng loại, cùng vị trí"
            cells={[
              `So nghĩa ${fp(b.duplicate.e5_cosine)} · So từ khóa ${fp(b.duplicate.tfidf_cosine)}`,
              fp(dupNew),
            ]}
          />
          <Row
            label="Khẩn: bắt đủ (báo đúng)"
            cells={[
              urgOld ? `${pct(urgOld.recall)} (${pct(urgOld.precision)})` : '–',
              urg ? `${pct(urg.recall)} (${pct(urg.precision)})` : '–',
            ]}
          />
        </tbody>
      </table>
    </section>
  );
}

export function ModelEvaluation({ metrics }: { metrics: Metrics | null }) {
  const categories = metrics ? Object.entries(metrics.category) : [];
  const [picked, setPicked] = useState('');
  if (!metrics)
    return (
      <p role="status" className="text-muted">
        Chưa có số liệu đánh giá AI.
      </p>
    );
  const withMatrix = categories.filter(([, v]) => v.test_all.confusion_matrix);
  const chosen = withMatrix.find(([k]) => k === picked) ?? withMatrix[withMatrix.length - 1];
  return (
    <div className="space-y-8">
      {metrics.meta.warning && (
        <p role="note" className="rounded-control border border-line bg-surface p-3 text-sm">
          {metrics.meta.warning}. Bộ câu thử {metrics.meta.test_n} câu; chênh lệch dưới 0,05 chưa đủ
          chắc chắn.
        </p>
      )}
      <BeforeAfter metrics={metrics} />
      <section aria-labelledby="me-cat" className="space-y-2">
        <h2 id="me-cat" className="text-2xl">
          Phân loại nhóm phản ánh
        </h2>
        <table className="w-full text-sm" aria-label="Phân loại nhóm">
          <thead>
            <tr>
              <Th>Cách làm</Th>
              <Th>Độ chính xác</Th>
              <Th>Điểm cân bằng trung bình</Th>
              <Th>Số câu thử</Th>
            </tr>
          </thead>
          <tbody>
            {categories.map(([k, v]) => (
              <tr key={k} className="border-t border-line">
                <td className="px-2 py-1">
                  {name(k)}
                  {BASELINE.has(k) && <span className="ml-2 text-muted">(mốc so sánh)</span>}
                </td>
                <td className="px-2 py-1 tabular-nums">{pct(v.test_all.accuracy)}</td>
                <td className="px-2 py-1 tabular-nums font-semibold">{pct(v.test_all.macro_f1)}</td>
                <td className="px-2 py-1 tabular-nums">{v.test_all.n}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {chosen && (
          <div className="space-y-3 pt-2">
            <label className="flex items-center gap-2 text-sm">
              Cách làm xem chi tiết
              <select
                className="rounded-control border border-line bg-surface px-2 py-1"
                value={chosen[0]}
                onChange={(e) => setPicked(e.target.value)}
              >
                {withMatrix.map(([k]) => (
                  <option key={k} value={k}>
                    {name(k)}
                  </option>
                ))}
              </select>
            </label>
            <Confusion run={chosen[1].test_all} />
            {chosen[1].test_all.per_class_f1 && (
              <ul aria-label="Điểm cân bằng theo nhóm" className="flex flex-wrap gap-2 text-sm">
                {Object.entries(chosen[1].test_all.per_class_f1).map(([k, v]) => (
                  <li key={k} className="rounded-control border border-line px-2 py-1">
                    {cat(k)}: <span className="tabular-nums">{pct(v)}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </section>
      <section aria-labelledby="me-dup" className="space-y-2">
        <h2 id="me-dup" className="text-2xl">
          Phát hiện phản ánh trùng
        </h2>
        <table className="w-full text-sm" aria-label="Phát hiện trùng">
          <thead>
            <tr>
              <Th>Cách làm</Th>
              <Th>Báo đúng (precision)</Th>
              <Th>Bắt đủ (recall)</Th>
              <Th>Điểm cân bằng (F1)</Th>
              <Th>Khả năng phân biệt</Th>
              <Th>Cặp thử</Th>
            </tr>
          </thead>
          <tbody>
            {Object.entries(metrics.duplicate).map(([k, v]) => (
              <tr key={k} className="border-t border-line">
                <td className="px-2 py-1">
                  {name(k)}
                  {BASELINE.has(k) && <span className="ml-2 text-muted">(mốc so sánh)</span>}
                </td>
                <td className="px-2 py-1 tabular-nums">{pct(v.test.precision)}</td>
                <td className="px-2 py-1 tabular-nums">{pct(v.test.recall)}</td>
                <td className="px-2 py-1 tabular-nums font-semibold">{pct(v.test.f1)}</td>
                <td className="px-2 py-1 tabular-nums">{pct(v.test_roc_auc)}</td>
                <td className="px-2 py-1 tabular-nums">{v.test_pairs}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {Object.entries(metrics.duplicate).map(([k, v]) =>
          v.negatives_by_kind ? (
            <p key={k} className="text-sm text-muted">
              {name(k)}, tỉ lệ báo trùng nhầm:{' '}
              {Object.entries(v.negatives_by_kind)
                .map(([kind, x]) => `${kind} ${pct(x.false_positive_rate)} (n=${x.n})`)
                .join(' · ')}
            </p>
          ) : null,
        )}
      </section>
      <section aria-labelledby="me-flags" className="space-y-4">
        <h2 id="me-flags" className="text-2xl">
          Nhận diện phản ánh khẩn và ưu tiên cao
        </h2>
        <BinaryTable
          title="Khẩn"
          rows={Object.entries(metrics.urgent).map(([k, v]) => [k, v.test_all])}
        />
        <BinaryTable
          title="Ưu tiên cao"
          rows={Object.entries(metrics.high).map(([k, v]) => [k, v.test_all])}
        />
      </section>
      <AssistantEvaluation metrics={ASSISTANT_METRICS} />
      <IntentEvaluation metrics={INTENT_METRICS} />
    </div>
  );
}

/** FR-AI-class evidence for the thesis: figures measured offline by `ml/` on synthetic text (D-022, D-171). */
export function ModelEvalPage() {
  const { user } = useSession();
  const allowed = user?.roles.some((r) => SHOWN_ROLES.includes(r.role_code));
  return (
    <main className="mx-auto max-w-4xl space-y-6 p-4 lg:p-8">
      <Link
        to="/"
        className="kicker inline-flex min-h-12 items-center underline-offset-4 hover:underline"
      >
        Về trang chủ
      </Link>
      <h1 className="text-4xl">Đánh giá độ chính xác của AI</h1>
      {allowed ? (
        <>
          <OperationsAnalysis metrics={ANALYTICS_METRICS} />
          <ModelEvaluation metrics={METRICS} />
          {user?.roles.some((r) => r.role_code === 'SYSADMIN') ? <IntentRetrainPanel /> : null}
          <RetrainPanel />
        </>
      ) : (
        <p role="alert">Trang này dành cho ban quản lý, CSKH và quản trị hệ thống.</p>
      )}
    </main>
  );
}
