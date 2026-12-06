import { useCallback, useEffect, useMemo, useState } from 'react';
import type { components } from '../../api/schema';
import { ProblemNotice, problemOf, type UiProblem } from '../../app/problems';
import { Button, formatVietnamDate } from '../../ui';
import { createSessionApi } from '../auth/session-api';
import { INTENT_NAMES, type Intent } from '../assistant/intentNames';
import { isNotRun, type AssistantMetrics } from './assistantMetrics';
import type { IntentMetrics, IntentReport } from './intentMetrics';

type IntentModel = components['schemas']['IntentModelDto'];

const pct = (v: number | undefined) =>
  v === undefined
    ? '—'
    : v.toLocaleString('vi-VN', { minimumFractionDigits: 3, maximumFractionDigits: 3 });
const intentName = (k: string) => INTENT_NAMES[k as Intent] ?? k;

function Th({ children }: { children?: React.ReactNode }) {
  return (
    <th scope="col" className="px-2 py-1 text-left font-semibold">
      {children}
    </th>
  );
}

/** Retrieval of the assistant on the TEST split (thresholds were picked on DEV), D-173/D-178. */
export function AssistantEvaluation({ metrics }: { metrics: AssistantMetrics | null }) {
  if (!metrics) return null;
  const rows = Object.entries(metrics.systems);
  return (
    <section aria-labelledby="me-assistant" className="space-y-2">
      <h2 id="me-assistant" className="text-2xl">
        Trợ lý trò chuyện: tìm đúng nội dung trả lời
      </h2>
      <p className="text-sm text-muted">{metrics.meta.corpus_entries} mục tri thức.</p>
      <table className="w-full text-sm" aria-label="Truy xuất của trợ lý">
        <thead>
          <tr>
            <Th>Cách trả lời</Th>
            <Th>Trả đúng mục</Th>
            <Th>Câu viết lệch kiểu</Th>
            <Th>Đúng nguồn</Th>
            <Th>Từ chối đúng</Th>
            <Th>Có trong 5 kết quả đầu</Th>
            <Th>Thứ hạng trung bình</Th>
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
                <td className="px-2 py-1">
                  {s.label}
                  {s.llm_calls !== undefined ? (
                    <span className="block text-xs text-muted">
                      {s.llm_calls} lượt dùng AI nâng cao; {s.fallbacks_to_local ?? 0} lượt không có
                      nguồn hợp lệ, quay về chế độ cơ bản
                    </span>
                  ) : null}
                </td>
                <td className="px-2 py-1 tabular-nums font-semibold">{pct(s.answer_coverage)}</td>
                <td className="px-2 py-1 tabular-nums">
                  {pct(s.by_variant?.skewed?.answer_coverage)}
                </td>
                <td className="px-2 py-1 tabular-nums">{pct(s.source_accuracy)}</td>
                <td className="px-2 py-1 tabular-nums">{pct(s.refusal_accuracy)}</td>
                <td className="px-2 py-1 tabular-nums">{pct(s.recall_at_5)}</td>
                <td className="px-2 py-1 tabular-nums">{pct(s.mrr)}</td>
              </tr>
            ),
          )}
        </tbody>
      </table>
    </section>
  );
}

function IntentConfusion({ report }: { report: IntentReport }) {
  return (
    <div className="overflow-x-auto">
      <table className="text-xs" aria-label="Bảng đối chiếu ý định">
        <caption className="pb-1 text-left text-sm text-muted">
          Hàng: ý định đúng; cột: ý định hệ thống chọn ({report.n} câu kiểm tra).
        </caption>
        <thead>
          <tr>
            <th scope="col" className="px-1" />
            {report.labels.map((l) => (
              <th key={l} scope="col" className="px-1 text-left font-semibold">
                {intentName(l)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {report.matrix.map((row, i) => (
            <tr key={report.labels[i]} className="border-t border-line">
              <th scope="row" className="px-1 text-left font-semibold">
                {intentName(report.labels[i]!)}
              </th>
              {row.map((v, j) => (
                <td
                  key={j}
                  className={`px-1 tabular-nums ${i === j ? 'font-semibold' : v ? 'text-danger' : 'text-muted'}`}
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

/** What a question is about: learned (e5 + softmax) against the old keyword rules, D-178. */
export function IntentEvaluation({ metrics }: { metrics: IntentMetrics | null }) {
  if (!metrics) return null;
  const rows: [string, { test: IntentReport; skewed: IntentReport }][] = [
    ['Luật từ khóa cũ (mốc so sánh)', metrics.keyword_rules],
    ['Học từ ví dụ (cách mới)', metrics.learned],
  ];
  return (
    <section aria-labelledby="me-intent" className="space-y-2">
      <h2 id="me-intent" className="text-2xl">
        Trợ lý trò chuyện: hiểu ý định câu hỏi
      </h2>
      <p className="text-sm text-muted">
        Kết quả đo trên {metrics.meta.test_n} câu kiểm tra và {metrics.meta.skewed_n} câu viết lệch
        kiểu.
      </p>
      <table className="w-full text-sm" aria-label="Phân loại ý định">
        <thead>
          <tr>
            <Th>Cách phân loại</Th>
            <Th>Tỉ lệ đúng</Th>
            <Th>Điểm cân bằng trung bình</Th>
            <Th>Tỉ lệ đúng ở câu lệch kiểu</Th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([label, r]) => (
            <tr key={label} className="border-t border-line">
              <td className="px-2 py-1">{label}</td>
              <td className="px-2 py-1 tabular-nums font-semibold">{pct(r.test.accuracy)}</td>
              <td className="px-2 py-1 tabular-nums">{pct(r.test.macro_f1)}</td>
              <td className="px-2 py-1 tabular-nums">{pct(r.skewed.accuracy)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <IntentConfusion report={metrics.learned.test} />
    </section>
  );
}

/**
 * System administrator: retrain the intent classifier in the API process from the shipped synthetic sentences plus
 * the corrections management made in the thumbs-down queue (D-178 step C); shows test accuracy before and after.
 */
export function IntentRetrainPanel() {
  const api = useMemo(() => createSessionApi(() => window.location.assign('/login')), []);
  const [model, setModel] = useState<IntentModel | null>(null);
  const [problem, setProblem] = useState<UiProblem | null>(null);
  const [pending, setPending] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await api.client.GET('/ai/intent-model');
      setModel(r.data ?? null);
      setProblem(null);
    } catch (err) {
      setProblem(problemOf(err, 'GET'));
    }
  }, [api]);
  useEffect(() => {
    void load();
  }, [load]);
  // While the server trains, read the state again every few seconds.
  useEffect(() => {
    if (model?.status !== 'training') return;
    const t = setTimeout(() => void load(), 3000);
    return () => clearTimeout(t);
  }, [model, load]);

  async function retrain() {
    setPending(true);
    setProblem(null);
    try {
      const r = await api.client.POST('/ai/intent-model/retrain', {});
      setModel(r.data ?? null);
    } catch (err) {
      setProblem(problemOf(err, 'POST'));
    } finally {
      setPending(false);
    }
  }

  return (
    <section aria-labelledby="me-retrain" className="space-y-2">
      <h2 id="me-retrain" className="text-2xl">
        Học lại cách hiểu ý định câu hỏi
      </h2>
      {problem && <ProblemNotice problem={problem} />}
      {model ? (
        <>
          <p className="text-sm">
            Đang dùng:{' '}
            {model.source === 'retrained'
              ? `bản học lại lúc ${formatVietnamDate(model.trained_at ?? '', true)} (${model.train_n} câu)`
              : 'bản mặc định đi kèm hệ thống'}
            . Mẫu BQL/CSKH đã sửa nhãn: {model.examples_n}.
          </p>
          {model.before && model.after ? (
            <table className="text-sm" aria-label="Tỉ lệ đúng trước và sau khi học lại">
              <thead>
                <tr>
                  <Th>Câu kiểm tra ({model.test_n} câu)</Th>
                  <Th>Trước</Th>
                  <Th>Sau</Th>
                </tr>
              </thead>
              <tbody>
                <tr className="border-t border-line">
                  <td className="px-2 py-1">Tỉ lệ đúng</td>
                  <td className="px-2 py-1 tabular-nums">{pct(model.before.accuracy)}</td>
                  <td className="px-2 py-1 tabular-nums font-semibold">
                    {pct(model.after.accuracy)}
                  </td>
                </tr>
                <tr className="border-t border-line">
                  <td className="px-2 py-1">Điểm cân bằng trung bình</td>
                  <td className="px-2 py-1 tabular-nums">{pct(model.before.macro_f1)}</td>
                  <td className="px-2 py-1 tabular-nums font-semibold">
                    {pct(model.after.macro_f1)}
                  </td>
                </tr>
              </tbody>
            </table>
          ) : null}
          {model.status === 'training' ? (
            <p role="status">Đang học lại…</p>
          ) : model.status === 'failed' ? (
            <p role="alert">Lần học lại gần nhất thất bại; bản cũ vẫn được dùng.</p>
          ) : null}
          <Button onClick={() => void retrain()} disabled={pending || model.status === 'training'}>
            Học lại
          </Button>
        </>
      ) : null}
    </section>
  );
}
