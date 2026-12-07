import type { createSessionApi } from '../auth/session-api';
import type { Utility } from './types';

type SessionApi = ReturnType<typeof createSessionApi>;

/** Thin wrappers over the generated client: one place for the paths, the period count and the “no body” check. */
export function analytics(api: SessionApi) {
  const c = api.client;
  const need = <T>(data: T | undefined): T => {
    if (!data) throw new Error('Missing analytics response');
    return data;
  };
  return {
    overview: async (q: { building_id: string; period_code?: string }, signal?: AbortSignal) =>
      need((await c.GET('/analytics/overview', { params: { query: q }, signal })).data),
    series: async (q: { building_id: string; utility: Utility }, signal?: AbortSignal) =>
      need(
        (
          await c.GET('/analytics/building-series', {
            params: { query: { ...q, periods: 24 } },
            signal,
          })
        ).data,
      ),
    heatmap: async (
      q: { building_id: string; period_code?: string; metric: 'u4' | 'u5'; utility: Utility },
      signal?: AbortSignal,
    ) => need((await c.GET('/analytics/heatmap', { params: { query: q }, signal })).data),
    unit: async (
      unitId: string,
      q: { utility: Utility; period_code?: string },
      signal?: AbortSignal,
    ) =>
      need(
        (
          await c.GET('/analytics/units/{unit_id}', {
            params: { path: { unit_id: unitId }, query: { ...q, periods: 24 } },
            signal,
          })
        ).data,
      ),
    anomalies: async (
      q: { building_id: string; period_code?: string; status?: 'open' | 'closed' },
      signal?: AbortSignal,
    ) => need((await c.GET('/analytics/anomalies', { params: { query: q }, signal })).data),
    createTicket: async (flagId: string, key: string) =>
      (
        await c.POST('/analytics/anomalies/{flag_id}/ticket', {
          params: { path: { flag_id: flagId }, header: { 'Idempotency-Key': key } },
        })
      ).data,
    /** Resident's “Báo rò rỉ”: the ordinary ticket flow with the figures already in the description. */
    reportLeak: async (b: { unit_id: string; description: string; key: string }) =>
      (
        await c.POST('/tickets', {
          body: { unit_id: b.unit_id, description: b.description },
          headers: { 'Idempotency-Key': b.key },
        })
      ).data,
    myUsage: async (q: { utility: Utility; unit_id?: string }, signal?: AbortSignal) =>
      need((await c.GET('/me/usage', { params: { query: { ...q, periods: 13 } }, signal })).data),
  };
}
export type AnalyticsApi = ReturnType<typeof analytics>;
