/**
 * Pure rules of the incident coordination center (flagship, docs/plan/flagship-ai-0612.md): grouping reports into
 * incidents, the AI priority and the lateness risk, and the template sentences that explain them. No I/O, no Nest.
 * Nothing here calls a language model: every sentence is a template filled with numbers from the data
 * (user decision 06/12/2026, "Giữ không LLM").
 */

export const CATEGORY_LABELS: Record<string, string> = {
  electric: 'Điện',
  water: 'Cấp thoát nước',
  elevator: 'Thang máy',
  security: 'An ninh',
  cleaning: 'Vệ sinh',
  noise: 'Tiếng ồn',
  parking: 'Giữ xe',
  facility: 'Tiện ích chung',
  other: 'Khác',
};
export const categoryLabel = (c: string | null): string =>
  c === null ? 'Chưa phân nhóm' : (CATEGORY_LABELS[c] ?? c);

/** Reports older than this are not grouped any more (they are a different story). */
export const CLUSTER_WINDOW_HOURS = 48;
/** Hours between two reports beyond which they are never one incident, whatever the text says. */
export const PAIR_MAX_GAP_HOURS = 36;

export type Priority = 'urgent' | 'high' | 'normal';
export type RiskLevel = 'overdue' | 'high' | 'medium' | 'low';

/** Categories where a fault stops a service for several households at once. */
const OUTAGE_CATEGORIES = new Set(['water', 'electric', 'elevator', 'security']);
/** Fallback target hours (filing to close) when the building has no closed history for the category yet. */
export const DEFAULT_TARGET_HOURS: Record<Priority, number> = { urgent: 4, high: 24, normal: 72 };

// ------------------------------------------------------------------------------------------ grouping

/** Connected components of size >= 2 over the accepted pairs (union-find). Order inside a group follows `ids`. */
export function groupPairs(
  ids: readonly string[],
  pairs: ReadonlyArray<readonly [string, string]>,
): string[][] {
  const parent = new Map(ids.map((i) => [i, i] as const));
  const find = (x: string): string => {
    let r = x;
    while (parent.get(r) !== r) r = parent.get(r)!;
    let c = x;
    while (parent.get(c) !== r) {
      const n = parent.get(c)!;
      parent.set(c, r);
      c = n;
    }
    return r;
  };
  for (const [a, b] of pairs) {
    if (!parent.has(a) || !parent.has(b)) continue;
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent.set(rb, ra);
  }
  const groups = new Map<string, string[]>();
  for (const id of ids) {
    const r = find(id);
    groups.set(r, [...(groups.get(r) ?? []), id]);
  }
  return [...groups.values()].filter((g) => g.length >= 2);
}

/** Most frequent non-null value; ties go to the earliest in the list. */
export function majority(values: ReadonlyArray<string | null>): string | null {
  const count = new Map<string, number>();
  for (const v of values) if (v !== null) count.set(v, (count.get(v) ?? 0) + 1);
  let best: string | null = null;
  let n = 0;
  for (const [v, c] of count) {
    if (c > n) {
      best = v;
      n = c;
    }
  }
  return best;
}

/** `A-0203` → { building: 'A', floor: 2 }; anything else → null. */
export function parseUnitCode(code: string | null): { building: string; floor: number } | null {
  const m = code === null ? null : /^([A-Za-z]+)-(\d{2})\d{2}$/.exec(code);
  return m ? { building: m[1]!.toUpperCase(), floor: Number(m[2]) } : null;
}

/** "tầng 2", "tầng 2–3" or "tầng 2, 5" from the unit codes of a group; empty when no code parses. */
export function floorSummary(codes: ReadonlyArray<string | null>): string {
  const floors = [
    ...new Set(
      codes.map((c) => parseUnitCode(c)?.floor).filter((f): f is number => f !== undefined),
    ),
  ].sort((a, b) => a - b);
  if (floors.length === 0) return '';
  if (floors.length === 1) return `tầng ${floors[0]}`;
  const contiguous = floors.every((f, i) => i === 0 || f === floors[i - 1]! + 1);
  return contiguous
    ? `tầng ${floors[0]}–${floors[floors.length - 1]}`
    : `tầng ${floors.join(', ')}`;
}

/** "Cấp thoát nước: 4 hộ cùng báo (tầng 2–3)". */
export function clusterTitle(
  category: string | null,
  households: number,
  codes: ReadonlyArray<string | null>,
): string {
  const where = floorSummary(codes);
  return `${categoryLabel(category)}: ${households} hộ cùng báo${where === '' ? '' : ` (${where})`}`;
}

// ------------------------------------------------------------------------------------------ priority

export interface PriorityAdvice {
  priority: 'high' | 'normal';
  /** Sort key: bigger = handle first. */
  score: number;
  reasons: string[];
}

/**
 * AI priority of one report or of a cluster. Never `urgent`: an urgent report is an emergency and stays outside
 * the AI (BR-753), the board only ever proposes `high` or `normal`.
 */
export function advisePriority(input: {
  category: string | null;
  households: number;
  ageHours: number;
  residentChose: Priority | null;
}): PriorityAdvice {
  const reasons: string[] = [];
  let score = 0;
  const outage = input.category !== null && OUTAGE_CATEGORIES.has(input.category);
  if (outage) {
    score += 3;
    reasons.push(
      `${categoryLabel(input.category)} là dịch vụ dùng chung, lỗi thường ảnh hưởng nhiều hộ`,
    );
  }
  if (input.households >= 2) {
    score += Math.min(input.households, 6);
    reasons.push(`${input.households} hộ cùng báo`);
  }
  if (input.residentChose === 'high') {
    score += 2;
    reasons.push('cư dân chọn mức cao');
  }
  if (input.ageHours >= 6) {
    score += Math.min(Math.floor(input.ageHours / 6), 4);
    reasons.push(`đã chờ ${Math.floor(input.ageHours)} giờ`);
  }
  const high = (outage && input.households >= 2) || score >= 5 || input.residentChose === 'high';
  return { priority: high ? 'high' : 'normal', score, reasons };
}

// ------------------------------------------------------------------------------------------ lateness

export interface LatenessRisk {
  level: RiskLevel;
  /** elapsed / target, 1.0 = at the due time. */
  ratio: number;
  /** Hours from filing to the due time, and where it came from. */
  targetHours: number;
  basis: 'due_at' | 'median_group' | 'default';
  reason: string;
}

/**
 * I5 lateness risk: how much of the time allowed has gone. The allowed time is the ticket's own due time when the
 * desk already set one, else the median close time of its category in this building (when there are enough closed
 * tickets), else a fixed default per priority.
 */
export function latenessRisk(input: {
  createdAt: Date;
  dueAt: Date | null;
  now: Date;
  priority: Priority;
  category: string | null;
  medianHours: ReadonlyMap<string, number>;
}): LatenessRisk {
  const elapsed = Math.max(0, (input.now.getTime() - input.createdAt.getTime()) / 3_600_000);
  let targetHours: number;
  let basis: LatenessRisk['basis'];
  const median = input.category === null ? undefined : input.medianHours.get(input.category);
  if (input.dueAt !== null) {
    targetHours = Math.max(0.5, (input.dueAt.getTime() - input.createdAt.getTime()) / 3_600_000);
    basis = 'due_at';
  } else if (median !== undefined && median > 0) {
    targetHours = median;
    basis = 'median_group';
  } else {
    targetHours = DEFAULT_TARGET_HOURS[input.priority];
    basis = 'default';
  }
  const ratio = elapsed / targetHours;
  const level: RiskLevel =
    ratio >= 1 ? 'overdue' : ratio >= 0.75 ? 'high' : ratio >= 0.5 ? 'medium' : 'low';
  const source =
    basis === 'due_at'
      ? 'hạn xử lý đã đặt'
      : basis === 'median_group'
        ? 'trung vị xử lý của nhóm này'
        : 'mức mặc định theo ưu tiên';
  const reason =
    level === 'overdue'
      ? `Đã quá hạn (${Math.floor(elapsed)}/${Math.round(targetHours)} giờ, theo ${source})`
      : `Đã dùng ${Math.round(ratio * 100)}% thời gian cho phép (${Math.floor(elapsed)}/${Math.round(targetHours)} giờ, theo ${source})`;
  return {
    level,
    ratio: Math.round(ratio * 1000) / 1000,
    targetHours: Math.round(targetHours * 10) / 10,
    basis,
    reason,
  };
}

export const RISK_ORDER: Record<RiskLevel, number> = { overdue: 3, high: 2, medium: 1, low: 0 };

// ------------------------------------------------------------------------------------------ incident membership

/** A model guess at or above this replaces the category the resident picked (residents often pick a near group). */
export const AI_CATEGORY_SURE = 0.8;
/**
 * Shared services: one fault silences many homes at once, so two reports of the same service, in one building and
 * a few hours apart, are one incident even when worded very differently. The learned duplicate classifier
 * (trained to find re-sent reports, precision first) is still consulted, at a looser floor, to keep a clearly
 * different fault out.
 */
const SHARED_SERVICES = new Set(['water', 'electric', 'elevator']);
/** Pair-classifier logit floor for shared-service reports (validation: same-incident pairs of the seed >= -3.8). */
export const SHARED_SERVICE_LOGIT_FLOOR = -4.5;
/** A duplicate verdict with this similarity joins two reports even when their categories differ. */
export const STRONG_SIMILARITY = 0.9;

/** Category the incident center uses for one report: a sure model guess, else the resident's choice, else the guess. */
export function incidentCategory(
  declared: string | null,
  ai: { category: string; confidence: number } | undefined,
): string | null {
  if (ai && ai.confidence >= AI_CATEGORY_SURE) return ai.category;
  return declared ?? ai?.category ?? null;
}

/** Whether two reports (same building, inside the time window) belong to one incident. */
export function sameIncident(input: {
  categoryA: string | null;
  categoryB: string | null;
  duplicate: boolean;
  logit: number;
  similarity: number;
}): boolean {
  const same = input.categoryA !== null && input.categoryA === input.categoryB;
  if (input.duplicate && (same || input.similarity >= STRONG_SIMILARITY)) return true;
  return same && SHARED_SERVICES.has(input.categoryA!) && input.logit >= SHARED_SERVICE_LOGIT_FLOOR;
}

/** Keyword fallback (no embedding model): same declared shared service, or same category and close wording. */
export function sameIncidentByRules(input: {
  categoryA: string | null;
  categoryB: string | null;
  cosine: number;
}): boolean {
  const same = input.categoryA !== null && input.categoryA === input.categoryB;
  return same && (SHARED_SERVICES.has(input.categoryA!) || input.cosine >= 0.5);
}

/** "4 phản ánh từ 4 hộ, cùng nhóm Cấp thoát nước, cùng tòa, gửi trong 2 giờ (mô hình trùng lặp chắc chắn 93%)". */
export function groupingSentence(input: {
  reports: number;
  households: number;
  category: string | null;
  hours: number;
  similarities: readonly number[];
}): string {
  const best = input.similarities.length === 0 ? 0 : Math.max(...input.similarities);
  return (
    `${input.reports} phản ánh từ ${input.households} hộ, cùng nhóm ${categoryLabel(input.category)}, cùng tòa, ` +
    `gửi trong ${Math.max(1, Math.round(input.hours))} giờ` +
    (best >= 0.5 ? ` (mô hình trùng lặp chắc chắn ${Math.round(best * 100)}%)` : '')
  );
}

// ------------------------------------------------------------------------------------- llm payload

const PRIORITY_TEXT: Record<Priority, string> = { urgent: 'khẩn', high: 'cao', normal: 'thường' };
const RISK_TEXT: Record<RiskLevel, string> = {
  overdue: 'đã quá hạn',
  high: 'cao',
  medium: 'trung bình',
  low: 'thấp',
};
export const priorityText = (p: Priority): string => PRIORITY_TEXT[p];

/**
 * D-182: the ONLY data sent to the external LLM for one incident: counts, hours and fixed labels. The category goes
 * out only as a label of the fixed list (a free-text category, which staff or residents may type, becomes "Khác");
 * no title, floor, unit code, resident text or id (D-022).
 */
export function clusterExplainFacts(input: {
  category: string | null;
  reports: number;
  households: number;
  spanHours: number;
  waitHours: number;
  origin: 'ai' | 'staff';
  priority: Priority;
  reasons: readonly string[];
  risk: { level: RiskLevel; reason: string };
  bestSimilarity: number | null;
}): Array<readonly [string, string | number]> {
  const label =
    input.category === null ? 'Chưa phân nhóm' : (CATEGORY_LABELS[input.category] ?? 'Khác');
  const facts: Array<readonly [string, string | number]> = [
    ['Loại', 'sự cố gộp từ nhiều phản ánh trong cùng một tòa'],
    ['Nhóm', label],
    ['Số phản ánh', input.reports],
    ['Số hộ báo', input.households],
    ['Khoảng thời gian gửi (giờ)', Math.max(1, Math.round(input.spanHours))],
    ['Phản ánh cũ nhất đã chờ (giờ)', Math.floor(input.waitHours)],
    ['Cách gộp', input.origin === 'staff' ? 'nhân viên gộp tay' : 'AI cục bộ gộp'],
    ['Ưu tiên AI gợi ý', PRIORITY_TEXT[input.priority]],
    ['Lý do ưu tiên', input.reasons.join('; ') || 'không có'],
    ['Nguy cơ trễ hạn', RISK_TEXT[input.risk.level]],
    ['Giải thích nguy cơ', input.risk.reason],
  ];
  if (input.bestSimilarity !== null)
    facts.push(['Độ chắc mô hình trùng lặp (%)', Math.round(input.bestSimilarity * 100)]);
  return facts;
}
