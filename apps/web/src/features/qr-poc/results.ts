export interface Profile {
  device: string;
  os: string;
  browser: string;
  mode: string;
}
export interface Result extends Profile {
  case_id: string;
  condition: string;
  branch: 'native' | 'manual';
  expected: string;
  value: string;
  elapsed_ms: number | null;
  outcome: 'match' | 'mismatch' | 'timeout' | 'cancelled' | 'error';
  secure: boolean;
  user_agent: string;
  native_support: string;
}
export const OUTCOMES = {
  match: 'Đọc đúng',
  mismatch: 'Sai nội dung',
  timeout: 'Không đọc được trong 3 giây',
  cancelled: 'Đã dừng',
  error: 'Lỗi bộ giải mã',
};
export function summary(rows: Result[]) {
  const groups = new Map<string, { label: string; cases: Map<string, Result> }>();
  for (const row of rows) {
    if (row.branch !== 'native' || row.outcome === 'cancelled') continue;
    const key = JSON.stringify([row.device, row.os, row.browser, row.mode]);
    let group = groups.get(key);
    if (!group) {
      group = {
        label: `${row.device} · ${row.os} · ${row.browser} · ${row.mode}`,
        cases: new Map(),
      };
      groups.set(key, group);
    }
    // First attempt of each physical test case; retries must not inflate the success rate.
    if (!group.cases.has(row.case_id)) group.cases.set(row.case_id, row);
  }
  return [...groups.values()].map((group) => ({
    label: group.label,
    total: group.cases.size,
    correct: [...group.cases.values()].filter(
      (r) => r.outcome === 'match' && r.elapsed_ms !== null && r.elapsed_ms <= 3000,
    ).length,
  }));
}

const FIELDS: (keyof Result)[] = [
  'device',
  'os',
  'browser',
  'mode',
  'case_id',
  'condition',
  'branch',
  'expected',
  'value',
  'elapsed_ms',
  'outcome',
  'secure',
  'native_support',
  'user_agent',
];
/** Quoted CSV, including formula protection when opened by a spreadsheet app. */
export function resultsCsv(rows: Result[]): string {
  const cell = (value: unknown) => {
    const text = value === null || value === undefined ? '' : String(value);
    const safe = /^[=+\-@]/.test(text.trimStart()) ? `'${text}` : text;
    return `"${safe.replaceAll('"', '""')}"`;
  };
  return (
    '\uFEFF' +
    [
      FIELDS.map(cell).join(','),
      ...rows.map((row) => FIELDS.map((key) => cell(row[key])).join(',')),
    ].join('\r\n')
  );
}
