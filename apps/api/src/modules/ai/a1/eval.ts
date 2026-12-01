import { KeywordBaseline } from '../gateway/keyword-baseline';
import { A1Model, type Sample } from './model';
import { features } from './text';

/**
 * A1 evaluation against the keyword baseline (success-criteria §5.1, BR-755, SC-302). Pure: it trains on the
 * earlier batch, tests on the later one and never touches the database. The result feeds the evaluation report
 * `docs/reports/a1-evaluation-v0.1.md` and the regression test.
 */
export const URGENT_PROB_THRESHOLD = 0.5;

/** Jaccard similarity of two texts' feature sets. */
function jaccard(a: string, b: string): number {
  const sa = new Set(features(a));
  const sb = new Set(features(b));
  let inter = 0;
  for (const t of sa) if (sb.has(t)) inter++;
  const union = sa.size + sb.size - inter;
  return union === 0 ? 0 : inter / union;
}

/** Drops test samples that nearly repeat a training text (BR-755 / §5.1: remove near-duplicates between learn and test). */
export function dedupe(
  train: readonly Sample[],
  test: readonly Sample[],
  maxJaccard = 0.8,
): { test: Sample[]; removed: number } {
  const kept = test.filter((t) => !train.some((s) => jaccard(s.text, t.text) >= maxJaccard));
  return { test: kept, removed: test.length - kept.length };
}

export interface ClassScore {
  category: string;
  support: number;
  precision: number;
  recall: number;
  f1: number;
}

const ratio = (a: number, b: number): number => (b === 0 ? 0 : a / b);

/** Per-class precision/recall/F1 where `pred` null means "no suggestion" (counts as a miss, never as a hit). */
export function scores(
  classes: readonly string[],
  truth: readonly string[],
  pred: readonly (string | null)[],
): { perClass: ClassScore[]; macroF1: number } {
  const perClass = classes.map((c) => {
    let tp = 0;
    let fp = 0;
    let fn = 0;
    truth.forEach((t, i) => {
      const p = pred[i];
      if (t === c && p === c) tp++;
      else if (t === c) fn++;
      else if (p === c) fp++;
    });
    const precision = ratio(tp, tp + fp);
    const recall = ratio(tp, tp + fn);
    return {
      category: c,
      support: tp + fn,
      precision,
      recall,
      f1: ratio(2 * precision * recall, precision + recall),
    };
  });
  return { perClass, macroF1: perClass.reduce((a, s) => a + s.f1, 0) / perClass.length };
}

export interface ThresholdRow {
  threshold: number;
  /** Share of test tickets that would show a suggestion. */
  coverage: number;
  /** Accuracy among the shown suggestions. */
  accuracyShown: number;
  /** FR-AI / §5.1 "tỷ lệ người sửa gợi ý": shown suggestions the person would change. */
  correctionRate: number;
  macroF1: number;
}

export interface UrgentScore {
  positives: number;
  recall: number;
  precision: number;
  falseAlarms: number;
  negatives: number;
}

export interface A1Evaluation {
  modelVersion: string;
  trainSize: number;
  testSize: number;
  duplicatesRemoved: number;
  categories: readonly string[];
  baselineCategory: { macroF1: number; perClass: ClassScore[]; coverage: number };
  a1Category: { macroF1: number; perClass: ClassScore[] };
  thresholds: ThresholdRow[];
  /** Accuracy of the plain argmax category (no threshold) for both engines, for the sign test. */
  accuracy: { baseline: number; a1: number };
  priority: { positives: number; a1Recall: number; a1Precision: number; baselineRecall: number };
  urgent: { baseline: UrgentScore; a1: UrgentScore; urgentProbThreshold: number };
}

function urgentScore(truth: boolean[], pred: boolean[]): UrgentScore {
  let tp = 0;
  let fp = 0;
  let fn = 0;
  let tn = 0;
  truth.forEach((t, i) => {
    if (t && pred[i]) tp++;
    else if (t) fn++;
    else if (pred[i]) fp++;
    else tn++;
  });
  return {
    positives: tp + fn,
    recall: ratio(tp, tp + fn),
    precision: ratio(tp, tp + fp),
    falseAlarms: fp,
    negatives: fp + tn,
  };
}

export function evaluateA1(
  train: readonly Sample[],
  testRaw: readonly Sample[],
  thresholds: readonly number[] = [0.3, 0.4, 0.5, 0.6, 0.7],
): A1Evaluation {
  const { test, removed } = dedupe(train, testRaw);
  const model = A1Model.train(train);
  const baseline = new KeywordBaseline();
  const classes = model.categories;
  const truth = test.map((s) => s.category);
  const preds = test.map((s) => model.predict(s.text));
  const base = test.map((s) => baseline.classify(s.text));

  const baseScore = scores(
    classes,
    truth,
    base.map((b) => b.category),
  );
  const a1Score = scores(
    classes,
    truth,
    preds.map((p) => p.category),
  );

  const rows = thresholds.map((threshold): ThresholdRow => {
    const shown = preds.map((p) => (p.confidence >= threshold ? p.category : null));
    const n = shown.filter((p) => p !== null).length;
    const right = shown.filter((p, i) => p !== null && p === truth[i]).length;
    return {
      threshold,
      coverage: ratio(n, test.length),
      accuracyShown: ratio(right, n),
      correctionRate: n === 0 ? 0 : 1 - ratio(right, n),
      macroF1: scores(classes, truth, shown).macroF1,
    };
  });

  const high = test.map((s) => s.priority === 'high');
  const highPred = preds.map((p) => p.priority === 'high');
  const tpHigh = high.filter((h, i) => h && highPred[i]).length;
  const urgentTruth = test.map((s) => s.urgent);
  const baseUrgent = base.map((b) => b.urgent_hint);
  // The A1 warning only ever ADDS to the baseline one (FR-AI-03: AI may not hide an emergency sign).
  const a1Urgent = preds.map((p, i) => baseUrgent[i]! || p.urgentProb >= URGENT_PROB_THRESHOLD);

  return {
    modelVersion: model.version,
    trainSize: train.length,
    testSize: test.length,
    duplicatesRemoved: removed,
    categories: classes,
    baselineCategory: {
      ...baseScore,
      coverage: ratio(base.filter((b) => b.category !== null).length, test.length),
    },
    a1Category: a1Score,
    thresholds: rows,
    accuracy: {
      baseline: ratio(base.filter((b, i) => b.category === truth[i]).length, test.length),
      a1: ratio(preds.filter((p, i) => p.category === truth[i]).length, test.length),
    },
    priority: {
      positives: high.filter(Boolean).length,
      a1Recall: ratio(tpHigh, high.filter(Boolean).length),
      a1Precision: ratio(tpHigh, highPred.filter(Boolean).length),
      baselineRecall: 0, // the keyword baseline proposes no priority (BR-753), so it never matches a "high"
    },
    urgent: {
      baseline: urgentScore(urgentTruth, baseUrgent),
      a1: urgentScore(urgentTruth, a1Urgent),
      urgentProbThreshold: URGENT_PROB_THRESHOLD,
    },
  };
}

const pct = (x: number): string => `${(x * 100).toFixed(1)}%`;

/** Vietnamese Markdown report (AGENTS.md: documents in Vietnamese). */
export function renderReport(e: A1Evaluation, date: string): string {
  const byClass = e.categories
    .map((c, i) => {
      const b = e.baselineCategory.perClass[i]!;
      const a = e.a1Category.perClass[i]!;
      return `| ${c} | ${a.support} | ${b.f1.toFixed(2)} | ${a.f1.toFixed(2)} |`;
    })
    .join('\n');
  const thr = e.thresholds
    .map(
      (t) =>
        `| ${t.threshold.toFixed(2)} | ${pct(t.coverage)} | ${pct(t.accuracyShown)} | ${pct(t.correctionRate)} | ${t.macroF1.toFixed(3)} |`,
    )
    .join('\n');
  const u = e.urgent;
  return `# Báo cáo đánh giá A1 — phân loại phản ánh (S16-2)

**Ngày:** ${date} · **Mô hình:** \`${e.modelVersion}\` (TF-IDF + hồi quy logistic viết tay, chạy cục bộ, không gói ngoài) · **Baseline:** quy tắc từ khóa (\`KeywordBaseline\`)
**Dữ liệu:** DS-6 **tổng hợp, tự soạn và tự gán nhãn** (success-criteria §9; không có tập chung cư công khai, không dữ liệu thật). Tách theo thời gian: lô soạn trước = học (${e.trainSize}), lô soạn sau = thử (${e.testSize} sau khi loại ${e.duplicatesRemoved} câu gần trùng, Jaccard ≥ 0,8).
**Phạm vi kết luận:** chỉ áp dụng cho dữ liệu tự soạn này; không suy ra hiệu quả thực tế (success-criteria §5.1 ghi chú). Cỡ mẫu nhỏ: chênh lệch vài điểm phần trăm không có ý nghĩa thống kê.

## 1. Nhóm sự cố (macro-F1, ${e.categories.length} nhóm)

| Chỉ số | Baseline từ khóa | A1 (cục bộ) |
|---|---|---|
| **Macro-F1** | ${e.baselineCategory.macroF1.toFixed(3)} | **${e.a1Category.macroF1.toFixed(3)}** |
| Độ chính xác (argmax, không ngưỡng) | ${pct(e.accuracy.baseline)} | ${pct(e.accuracy.a1)} |
| Tỷ lệ có gợi ý | ${pct(e.baselineCategory.coverage)} | 100% (trước ngưỡng) |

F1 theo nhóm (baseline không có nhóm \`facility\`, \`other\`: luôn trả "không rõ"):

| Nhóm | Số mẫu thử | F1 baseline | F1 A1 |
|---|---|---|---|
${byClass}

## 2. Ngưỡng tin cậy (FR-AI-05, BR-756) và tỷ lệ người sửa gợi ý

Dưới ngưỡng thì không hiển thị gợi ý (người phân loại); "macro-F1" ở đây coi ca bị ẩn là chưa phân loại. Ngưỡng mặc định là PROPOSAL (cấu hình \`ai.a1.confidence_threshold\`), **không được chỉnh theo tập thử**.

| Ngưỡng | Có gợi ý | Chính xác khi có gợi ý | Tỷ lệ người sửa | Macro-F1 |
|---|---|---|---|---|
${thr}

## 3. Dấu hiệu khẩn (recall — chỉ số quan trọng nhất)

Cảnh báo của A1 = cảnh báo từ khóa **hoặc** bộ dò học máy (xác suất ≥ ${u.urgentProbThreshold}); AI chỉ **thêm** cảnh báo, không bao giờ bỏ cảnh báo của baseline (FR-AI-03). Ca khẩn không bị AI chặn hay nâng ưu tiên.

| Chỉ số | Baseline | A1 |
|---|---|---|
| Ca khẩn trong tập thử | ${u.baseline.positives} | ${u.a1.positives} |
| **Recall ca khẩn** | **${pct(u.baseline.recall)}** | **${pct(u.a1.recall)}** |
| Precision | ${pct(u.baseline.precision)} | ${pct(u.a1.precision)} |
| Cảnh báo nhầm / ca không khẩn (${u.a1.negatives}) | ${u.baseline.falseAlarms} | ${u.a1.falseAlarms} |

## 4. Mức ưu tiên (cao / thường)

A1 chỉ gợi ý \`high\` hoặc \`normal\`, không bao giờ \`urgent\` (BR-753). Baseline không gợi ý mức ưu tiên nên recall \`high\` = 0.

| Chỉ số | Giá trị |
|---|---|
| Ca ưu tiên cao trong tập thử | ${e.priority.positives} |
| Recall \`high\` của A1 | ${pct(e.priority.a1Recall)} |
| Precision \`high\` của A1 | ${pct(e.priority.a1Precision)} |

## 5. Đối chiếu tiêu chí đạt (success-criteria §5.1, PROPOSAL giữ chỗ)

${verdict(e)}

## 6. Hạn chế

- Dữ liệu do một người soạn, cả học lẫn thử; kiểu diễn đạt giống nhau hơn dữ liệu thật. Số đo có thể lạc quan.
- Baseline là danh sách từ khóa giữ chỗ (PROPOSAL); danh sách nhóm và từ khẩn do BQL duyệt có thể đổi kết quả.
- Tái lập (trong \`apps/api\`): \`A1_EVAL_OUT=<tệp.md> npx vitest run test/ai/a1-eval.test.ts\`; cùng dữ liệu cho cùng số (huấn luyện tất định).
`;
}

function verdict(e: A1Evaluation): string {
  const lines: string[] = [];
  const better = e.a1Category.macroF1 > e.baselineCategory.macroF1;
  lines.push(
    `- **Macro-F1 so baseline:** ${better ? 'A1 cao hơn' : 'A1 không cao hơn'} (${e.a1Category.macroF1.toFixed(3)} so với ${e.baselineCategory.macroF1.toFixed(3)}).` +
      (better ? '' : ' Nguyên nhân phải nêu rõ trước khi dùng.'),
  );
  const keep = e.urgent.a1.recall >= e.urgent.baseline.recall;
  lines.push(
    `- **Recall khẩn không thấp hơn baseline:** ${keep ? 'ĐẠT' : 'KHÔNG ĐẠT'} (${pct(e.urgent.a1.recall)} so với ${pct(e.urgent.baseline.recall)}).`,
  );
  lines.push(
    '- **Không có ca khẩn bị chặn bởi AI:** ĐẠT theo thiết kế (cảnh báo A1 là hợp của cảnh báo baseline và bộ dò; ca khẩn đã chọn mức khẩn không đi qua mô hình) và có test.',
  );
  return lines.join('\n');
}
