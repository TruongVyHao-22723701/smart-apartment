import { useState } from 'react';
import { Link } from 'react-router';
import { useSession } from '../auth/session';
import { ASSISTANT_METRICS, isNotRun, type AssistantMetrics } from './assistantMetrics';
import { METRICS, type Binary, type Metrics, type Scored } from './metrics';
import { RetrainPanel } from './RetrainPanel';

const FP_KIND = 'same_cat_same_loc';

const MODEL: Record<string, string> = {
  tfidf_lr: 'TF-IDF + hồi quy (mốc so sánh)',
  e5_lr: 'e5 nhúng + hồi quy',
  ensemble_tfidf_e5: 'Kết hợp TF-IDF và e5',
  tfidf_cosine: 'TF-IDF cosine (mốc so sánh)',
  e5_cosine: 'e5 cosine',
  hybrid_e5_gram: 'e5 + 3-gram ký tự (thiết kế cũ)',
  served_mix: 'Triển khai: TF-IDF + e5 (trộn xác suất)',
  gram_cosine: 'Cosine 3-gram ký tự',
  pair_lr: 'Bộ phân loại cặp (triển khai)',
  pair_lr_no_gap: 'Bộ phân loại cặp, bỏ khoảng thời gian',
  pair_lr_no_location: 'Bộ phân loại cặp, bỏ vị trí',
  mix: 'TF-IDF + e5 (trung bình xác suất)',
  rules: 'Luật từ khóa khẩn (đang chạy)',
  rules_or_tfidf_lr: 'Luật HOẶC TF-IDF',
  rules_or_e5_lr: 'Luật HOẶC e5',
  rules_or_mix: 'Luật HOẶC mô hình trộn',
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
      <table className="text-sm" aria-label="Ma trận nhầm lẫn">
        <caption className="pb-1 text-left text-muted">Hàng: nhóm đúng · cột: nhóm dự đoán</caption>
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
          <Th>Mô hình</Th>
          <Th>Precision</Th>
          <Th>Recall</Th>
          <Th>F1</Th>
          <Th>Số mẫu dương</Th>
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
  const urgRule = metrics.urgent.rules?.test_all;
  const urgOld = b.urgent.e5_lr?.test_all;
  const fp = (v?: { negatives_by_kind?: Record<string, { false_positive_rate: number }> }) =>
    v?.negatives_by_kind?.[FP_KIND] ? pct(v.negatives_by_kind[FP_KIND].false_positive_rate) : '–';
  const sel = metrics.category_selection;
  return (
    <section aria-labelledby="me-ba" className="space-y-3">
      <h2 id="me-ba" className="text-2xl">
        Trước và sau cải tiến
      </h2>
      <table className="w-full text-sm" aria-label="So sánh trước sau">
        <thead>
          <tr>
            <Th>Chỉ số (tập thử)</Th>
            <Th>Trước</Th>
            <Th>Sau</Th>
          </tr>
        </thead>
        <tbody>
          <Row
            label="Nhóm phản ánh: độ chính xác"
            cells={[pct(bc.accuracy), pct(after.accuracy)]}
          />
          <Row label="Nhóm phản ánh: macro-F1" cells={[pct(bc.macro_f1), pct(after.macro_f1)]} />
          <Row
            label="Trùng: precision / recall (ngưỡng cũ chọn theo F1, cặp thử cũ)"
            cells={[
              dupOld ? `${pct(dupOld.test.precision)} / ${pct(dupOld.test.recall)}` : '–',
              '–',
            ]}
          />
          <Row
            label="Trùng: precision / recall (cặp thử mới, ngưỡng chọn trên val, precision ≥ 0,95)"
            cells={[
              dupOldDesign
                ? `${pct(dupOldDesign.test.precision)} / ${pct(dupOldDesign.test.recall)} (thiết kế cũ)`
                : '–',
              dupNew ? `${pct(dupNew.test.precision)} / ${pct(dupNew.test.recall)}` : '–',
            ]}
          />
          <Row
            label="Trùng: báo nhầm ở cặp cùng loại cùng vị trí (trước: cosine ở ngưỡng chọn theo F1)"
            cells={[
              `e5 ${fp(b.duplicate.e5_cosine)} · TF-IDF ${fp(b.duplicate.tfidf_cosine)}`,
              fp(dupNew),
            ]}
          />
          <Row
            label="Khẩn: recall (precision)"
            cells={[
              urgOld ? `${pct(urgOld.recall)} (${pct(urgOld.precision)})` : '–',
              urg ? `${pct(urg.recall)} (${pct(urg.precision)})` : '–',
            ]}
          />
        </tbody>
      </table>
      <ul className="list-disc space-y-1 pl-5 text-sm">
        <li>
          Mô hình nhóm trộn xác suất của hai mô hình (TF-IDF và e5); trọng số TF-IDF{' '}
          {sel ? pct(sel.chosen_w_tfidf) : ''} chọn chỉ trên tập kiểm định khó (giữ riêng một phần
          mệnh đề sự cố, khung câu lạ, nhiễu không dấu, viết tắt, sai chính tả). Tập kiểm định cũ
          đạt 1,0 vì cùng mẫu với tập huấn luyện nên không còn dùng để chọn.
        </li>
        <li>
          Cải thiện nhóm phản ánh chỉ nhỏ: TF-IDF đã mạnh trên văn bản mẫu, e5 đóng băng yếu hơn khi
          gặp chữ không dấu và lỗi chính tả. Tập thử chỉ {metrics.meta.test_n} câu nên chênh lệch
          dưới 0,05 chưa đủ chắc chắn.
        </li>
        <li>
          Bộ phân loại cặp học từ đặc trưng: cosine e5, cosine TF-IDF, cosine 3-gram, cùng nhóm,
          trùng số căn/tầng/tòa, khoảng thời gian, từ khóa sự cố khác nhau. Hàng “Khẩn” là luật từ
          khóa đang chạy hoặc mô hình; mô hình chưa được dùng để tự nâng mức ưu tiên.
        </li>
        {urgRule && (
          <li>
            Riêng luật từ khóa khẩn: recall {pct(urgRule.recall)}, precision{' '}
            {pct(urgRule.precision)}.
          </li>
        )}
        {metrics.human_test && (
          <li>
            Tập thử do người viết:{' '}
            {metrics.human_test.n > 0
              ? `${metrics.human_test.n} câu đã chấm (xem ml/README.md).`
              : 'chưa có dữ liệu; nhóm điền ml/dataset/test_human.csv rồi chạy lại ml/train.py.'}
          </li>
        )}
      </ul>
    </section>
  );
}

export function AssistantEvaluation({ metrics }: { metrics: AssistantMetrics | null }) {
  if (!metrics) return null;
  const rows = Object.entries(metrics.systems);
  return (
    <section aria-labelledby="me-assistant" className="space-y-2">
      <h2 id="me-assistant" className="text-2xl">
        Trợ lý trò chuyện: truy xuất tri thức
      </h2>
      <p className="text-sm text-muted">
        {metrics.meta.corpus_entries} mục tri thức × {metrics.meta.paraphrases_per_entry} cách diễn
        đạt và {metrics.meta.refusal_cases} câu phải từ chối. {metrics.meta.warning}
      </p>
      <table className="w-full text-sm" aria-label="Truy xuất của trợ lý">
        <thead>
          <tr>
            <Th>Cách truy xuất</Th>
            <Th>Recall@1</Th>
            <Th>Recall@5</Th>
            <Th>MRR</Th>
            <Th>Trả lời được</Th>
            <Th>Đúng nguồn</Th>
            <Th>Từ chối đúng</Th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([k, s]) =>
            isNotRun(s) ? (
              <tr key={k} className="border-t border-line">
                <td className="px-2 py-1">{s.label}</td>
                <td colSpan={6} className="px-2 py-1 text-muted">
                  NOT RUN: {s.reason}
                </td>
              </tr>
            ) : (
              <tr key={k} className="border-t border-line">
                <td className="px-2 py-1">{s.label}</td>
                <td className="px-2 py-1 tabular-nums">{pct(s.recall_at_1)}</td>
                <td className="px-2 py-1 tabular-nums">{pct(s.recall_at_5)}</td>
                <td className="px-2 py-1 tabular-nums font-semibold">{pct(s.mrr)}</td>
                <td className="px-2 py-1 tabular-nums">{pct(s.answer_coverage)}</td>
                <td className="px-2 py-1 tabular-nums">{pct(s.source_accuracy)}</td>
                <td className="px-2 py-1 tabular-nums">{pct(s.refusal_accuracy)}</td>
              </tr>
            ),
          )}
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
        Chưa có số liệu đánh giá mô hình.
      </p>
    );
  const withMatrix = categories.filter(([, v]) => v.test_all.confusion_matrix);
  const chosen = withMatrix.find(([k]) => k === picked) ?? withMatrix[withMatrix.length - 1];
  return (
    <div className="space-y-8">
      {metrics.meta.warning && (
        <p role="note" className="rounded-control border border-line bg-surface p-3 text-sm">
          {metrics.meta.warning}. Tập thử {metrics.meta.test_n} câu, tập huấn luyện{' '}
          {metrics.meta.train_n} câu; chênh lệch dưới 0,05 chưa đủ chắc chắn.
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
              <Th>Mô hình</Th>
              <Th>Độ chính xác</Th>
              <Th>Macro-F1</Th>
              <Th>Số câu thử</Th>
            </tr>
          </thead>
          <tbody>
            {categories.map(([k, v]) => (
              <tr key={k} className="border-t border-line">
                <td className="px-2 py-1">
                  {name(k)}
                  {BASELINE.has(k) && <span className="ml-2 text-muted">(mốc)</span>}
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
              Mô hình xem chi tiết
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
              <ul aria-label="F1 theo nhóm" className="flex flex-wrap gap-2 text-sm">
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
              <Th>Mô hình</Th>
              <Th>Precision</Th>
              <Th>Recall</Th>
              <Th>F1</Th>
              <Th>ROC-AUC</Th>
              <Th>Cặp thử</Th>
            </tr>
          </thead>
          <tbody>
            {Object.entries(metrics.duplicate).map(([k, v]) => (
              <tr key={k} className="border-t border-line">
                <td className="px-2 py-1">
                  {name(k)}
                  {BASELINE.has(k) && <span className="ml-2 text-muted">(mốc)</span>}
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
          Gắn cờ khẩn và ưu tiên cao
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
      <h1 className="text-4xl">Đánh giá mô hình</h1>
      {allowed ? (
        <>
          <ModelEvaluation metrics={METRICS} />
          <RetrainPanel />
        </>
      ) : (
        <p role="alert">Trang này dành cho ban quản lý, CSKH và quản trị hệ thống.</p>
      )}
    </main>
  );
}
