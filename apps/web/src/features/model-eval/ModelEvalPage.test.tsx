import { cleanup, render, screen, within } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { METRICS, parseMetrics } from './metrics';
import { ASSISTANT_METRICS, parseAssistantMetrics } from './assistantMetrics';
import { ModelEvaluation } from './ModelEvalPage';
import { INTENT_METRICS, parseIntentMetrics } from './intentMetrics';

afterEach(cleanup);

describe('ModelEvaluation', () => {
  it('shows no figures when there are no metrics', () => {
    render(<ModelEvaluation metrics={null} />);
    expect(screen.getByRole('status').textContent).toMatch(/Chưa có số liệu/);
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('rejects a half-written file instead of showing made-up numbers', () => {
    expect(parseMetrics({})).toBeNull();
    expect(
      parseMetrics({ meta: { test_n: 1 }, category: {}, duplicate: {}, urgent: {}, high: {} }),
    ).toBeNull();
    expect(parseMetrics(null)).toBeNull();
  });

  it('reads the real file: accuracy, macro-F1, baseline, matrix, duplicate F1', () => {
    expect(METRICS).not.toBeNull();
    render(<ModelEvaluation metrics={METRICS} />);
    const table = screen.getByRole('table', { name: 'Phân loại nhóm' });
    const base = within(table)
      .getByText(/mốc so sánh/)
      .closest('tr') as HTMLElement;
    const tfidf = METRICS!.category.tfidf_lr!.test_all;
    expect(base.textContent).toMatch(
      tfidf.accuracy.toLocaleString('vi-VN', { minimumFractionDigits: 3 }),
    );
    expect(screen.getByRole('table', { name: 'Bảng đối chiếu nhóm' })).toBeTruthy();
    expect(screen.getByRole('table', { name: 'Phát hiện trùng' })).toBeTruthy();
    expect(screen.getByRole('note').textContent).toMatch(/Dữ liệu tổng hợp|Synthetic/i);
  });

  it('shows before and after side by side, both read from the file', () => {
    expect(METRICS?.before).toBeTruthy();
    render(<ModelEvaluation metrics={METRICS} />);
    const table = screen.getByRole('table', { name: 'So sánh trước sau' });
    const row = within(table)
      .getByText('Nhóm phản ánh: điểm cân bằng trung bình')
      .closest('tr') as HTMLElement;
    const fmt = (v: number) =>
      v.toLocaleString('vi-VN', { minimumFractionDigits: 3, maximumFractionDigits: 3 });
    expect(row.textContent).toContain(fmt(METRICS!.before!.category.e5_lr!.test_all.macro_f1));
    expect(row.textContent).toContain(fmt(METRICS!.category.served_mix!.test_all.macro_f1));
  });

  it('keeps the web copy equal to ml/out/metrics.json', () => {
    const source = resolve(__dirname, '../../../../../ml/out/metrics.json');
    expect(JSON.parse(readFileSync(source, 'utf8'))).toEqual(METRICS);
  });

  it('shows the assistant retrieval table and marks the external LLM NOT RUN', () => {
    expect(parseAssistantMetrics({})).toBeNull();
    expect(ASSISTANT_METRICS).not.toBeNull();
    render(<ModelEvaluation metrics={METRICS} />);
    const t = screen.getByRole('table', { name: 'Truy xuất của trợ lý' });
    expect(within(t).getAllByText(/NOT RUN/).length).toBeGreaterThan(0);
    expect(within(t).getByText(/Hỏi đáp cũ/)).toBeTruthy();
  });

  it('keeps the assistant web copy equal to ml/out/assistant-metrics.json', () => {
    const source = resolve(__dirname, '../../../../../ml/out/assistant-metrics.json');
    expect(JSON.parse(readFileSync(source, 'utf8'))).toEqual(ASSISTANT_METRICS);
  });

  it('shows learned intent against the keyword rules with a confusion matrix (D-178)', () => {
    expect(parseIntentMetrics({ meta: {}, learned: {}, keyword_rules: {} })).toBeNull();
    expect(INTENT_METRICS).not.toBeNull();
    render(<ModelEvaluation metrics={METRICS} />);
    const t = screen.getByRole('table', { name: 'Phân loại ý định' });
    const fmt = (v: number) =>
      v.toLocaleString('vi-VN', { minimumFractionDigits: 3, maximumFractionDigits: 3 });
    expect(t.textContent).toContain(fmt(INTENT_METRICS!.learned.test.accuracy));
    expect(t.textContent).toContain(fmt(INTENT_METRICS!.keyword_rules.test.accuracy));
    expect(screen.getByRole('table', { name: 'Bảng đối chiếu ý định' })).toBeTruthy();
  });

  it('keeps the intent web copy equal to ml/out/assistant-intent-metrics.json', () => {
    const source = resolve(__dirname, '../../../../../ml/out/assistant-intent-metrics.json');
    expect(JSON.parse(readFileSync(source, 'utf8'))).toEqual(INTENT_METRICS);
  });
});
