import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiProblem } from '../../app/problems';
import { createOpsApi } from './ops-api';

const fetchMock = vi.fn();
const json = (value: unknown, status = 200) =>
  new Response(JSON.stringify(value), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal('fetch', fetchMock);
  document.cookie = '__Host-sa_csrf=synthetic-csrf; Secure; Path=/';
});
afterEach(() => {
  document.cookie = '__Host-sa_csrf=; Secure; Path=/; Max-Age=0';
  vi.unstubAllGlobals();
});

describe('OPS wire contract through the session client', () => {
  it('reads reports using the generated path, building query and abort signal', async () => {
    fetchMock.mockResolvedValue(json({ name: 'overdue-tickets', rows: [] }));
    const controller = new AbortController();
    await createOpsApi().report('overdue-tickets', '101', controller.signal);
    const request = fetchMock.mock.calls[0]?.[0] as Request;
    expect(request.url).toBe(
      'https://smart-apartment.local/api/v1/reports/overdue-tickets?building_id=101',
    );
    expect(request.method).toBe('GET');
    expect(request.credentials).toBe('same-origin');
    controller.abort();
    expect(request.signal.aborted).toBe(true);
  });
  it('POSTs CSV export with CSRF and preserves server BOM and bytes as a blob', async () => {
    const csv = '\uFEFFbuilding_id,total\r\n101,1500000\r\n';
    fetchMock.mockResolvedValue(
      new Response(csv, { headers: { 'Content-Type': 'text/csv; charset=utf-8' } }),
    );
    const blob = await createOpsApi().exportCsv('debt-aging-summary', '101');
    const request = fetchMock.mock.calls[0]?.[0] as Request;
    expect(request.method).toBe('POST');
    expect(request.url).toBe(
      'https://smart-apartment.local/api/v1/reports/debt-aging-summary/export?building_id=101',
    );
    expect(request.headers.get('X-CSRF-Token')).toBe('synthetic-csrf');
    const bytes = new Uint8Array(await blob.arrayBuffer());
    expect(Array.from(bytes.slice(0, 3))).toEqual([239, 187, 191]);
    expect(Array.from(bytes)).toEqual(Array.from(new TextEncoder().encode(csv)));
  });
  it('passes opaque cursor and filters without rewriting them', async () => {
    fetchMock.mockResolvedValue(json({ items: [], summary: null, next_cursor: null }));
    await createOpsApi().logs({
      cursor: 'opaque+/=',
      action: 'synthetic.update',
      from: '2026-11-01',
      limit: 25,
    });
    const request = fetchMock.mock.calls[0]?.[0] as Request;
    const url = new URL(request.url);
    expect(url.pathname).toBe('/api/v1/audit-logs');
    expect(url.searchParams.get('cursor')).toBe('opaque+/=');
    expect(url.searchParams.get('from')).toBe('2026-11-01');
  });
  it('POSTs a linked correction with CSRF, exact body and idempotency key', async () => {
    fetchMock.mockResolvedValue(json({ id: '31', corrects_audit_id: '30' }, 201));
    const body = { reason: 'Lý do tổng hợp', note: 'Nội dung tổng hợp' };
    expect(await createOpsApi().correct('30', body, 'synthetic-idempotency')).toEqual({
      id: '31',
      corrects_audit_id: '30',
    });
    const request = fetchMock.mock.calls[0]?.[0] as Request;
    expect(request.url).toBe('https://smart-apartment.local/api/v1/audit-logs/30/corrections');
    expect(request.method).toBe('POST');
    expect(request.headers.get('Idempotency-Key')).toBe('synthetic-idempotency');
    expect(request.headers.get('X-CSRF-Token')).toBe('synthetic-csrf');
    expect(await request.json()).toEqual(body);
  });
  it('surfaces 403 and 422 through the shared problem mapper with no automatic write retry', async () => {
    fetchMock.mockResolvedValueOnce(
      json({ code: 'FORBIDDEN', request_id: 'synthetic-request' }, 403),
    );
    await expect(createOpsApi().exportCsv('meter-anomalies')).rejects.toBeInstanceOf(ApiProblem);
    fetchMock.mockResolvedValueOnce(
      json({ code: 'AUDIT_CORRECTION_OF_CORRECTION', detail: 'Đính chính bản ghi gốc' }, 422),
    );
    await expect(
      createOpsApi().correct('31', { reason: 'Tổng hợp' }, 'synthetic-key'),
    ).rejects.toMatchObject({ status: 422, problem: { message: 'Đính chính bản ghi gốc' } });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
