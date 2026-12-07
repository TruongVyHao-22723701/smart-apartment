import type { createSessionApi } from '../auth/session-api';
import type {
  AnomaliesDto,
  BuildingSeriesDto,
  HeatmapDto,
  MyUsageDto,
  OverviewDto,
  UnitDetailDto,
  Utility,
} from './types';

type SessionApi = ReturnType<typeof createSessionApi>;

interface Init {
  params?: { query?: Record<string, string | number | undefined>; path?: Record<string, string> };
  body?: unknown;
  headers?: Record<string, string>;
  signal?: AbortSignal;
}
interface Loose {
  GET(path: string, init?: Init): Promise<{ data?: unknown }>;
  POST(path: string, init?: Init): Promise<{ data?: unknown }>;
}

/**
 * TODO(S2 merge): the paths below are not in the generated schema yet, so the typed client is used
 * through a loose view. After `sync:main`, call `api.client.GET('/analytics/…')` directly and delete this.
 * The session client still adds the CSRF header and maps problems exactly as for typed calls.
 */
export function analytics(api: SessionApi) {
  const c = api.client as unknown as Loose;
  const get = async <T>(path: string, init: Init): Promise<T> => {
    const { data } = await c.GET(path, init);
    if (!data) throw new Error('Missing analytics response');
    return data as T;
  };
  return {
    overview: (q: { building_id: string; period_code?: string }, signal?: AbortSignal) =>
      get<OverviewDto>('/analytics/overview', { params: { query: q }, signal }),
    series: (q: { building_id: string; utility: Utility }, signal?: AbortSignal) =>
      get<BuildingSeriesDto>('/analytics/building-series', {
        params: { query: { ...q, periods: 24 } },
        signal,
      }),
    heatmap: (
      q: { building_id: string; period_code?: string; metric: 'u4' | 'u5'; utility: Utility },
      signal?: AbortSignal,
    ) => get<HeatmapDto>('/analytics/heatmap', { params: { query: q }, signal }),
    unit: (unitId: string, q: { utility: Utility; period_code?: string }, signal?: AbortSignal) =>
      get<UnitDetailDto>('/analytics/units/{unit_id}', {
        params: { path: { unit_id: unitId }, query: { ...q, periods: 24 } },
        signal,
      }),
    anomalies: (
      q: { building_id: string; period_code?: string; status?: 'open' | 'closed' },
      signal?: AbortSignal,
    ) => get<AnomaliesDto>('/analytics/anomalies', { params: { query: q }, signal }),
    createTicket: async (flagId: string, key: string) => {
      const { data } = await c.POST('/analytics/anomalies/{flag_id}/ticket', {
        params: { path: { flag_id: flagId } },
        headers: { 'Idempotency-Key': key },
      });
      return data as { ticket_id: string } | undefined;
    },
    /** Resident's “Báo rò rỉ”: the ordinary ticket flow with the figures already in the description. */
    reportLeak: async (b: { unit_id: string; description: string; key: string }) => {
      const { data } = await api.client.POST('/tickets', {
        body: { unit_id: b.unit_id, description: b.description },
        headers: { 'Idempotency-Key': b.key },
      });
      return data;
    },
    myUsage: (q: { utility: Utility; unit_id?: string }, signal?: AbortSignal) =>
      get<MyUsageDto>('/me/usage', { params: { query: { ...q, periods: 13 } }, signal }),
  };
}
export type AnalyticsApi = ReturnType<typeof analytics>;
