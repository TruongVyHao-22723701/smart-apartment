import type { components, operations } from '../../api/schema';
import { createSessionApi } from '../auth/session-api';

export type Report = components['schemas']['ReportDto'];
export type ReportName = Report['name'];
export type AuditEntry = components['schemas']['AuditEntryDto'];
export type AuditPage = components['schemas']['AuditLogListDto'];
export type AuditQuery = NonNullable<operations['OpsController_list']['parameters']['query']>;
export type OpsApi = ReturnType<typeof createOpsApi>;

export function createOpsApi() {
  const { client } = createSessionApi(
    () => window.location.assign('/login'),
    () => window.location.assign('/change-password'),
  );
  return {
    /** Buildings the viewer may read; a role without the right gets an empty list (names are optional). */
    async buildings(signal?: AbortSignal) {
      const { data } = await client
        .GET('/buildings', { signal })
        .catch(() => ({ data: undefined }));
      return Array.isArray(data?.items) ? data.items : [];
    },
    async report(name: ReportName, building_id?: string, signal?: AbortSignal) {
      const { data } = await client.GET('/reports/{name}', {
        params: { path: { name }, query: { building_id } },
        signal,
      });
      if (!data) throw new Error('Missing report');
      return data;
    },
    async exportCsv(name: ReportName, building_id?: string) {
      const { data } = await client.POST('/reports/{name}/export', {
        params: { path: { name }, query: { building_id } },
        parseAs: 'blob',
      });
      if (!data) throw new Error('Missing CSV');
      return data;
    },
    async logs(query: AuditQuery, signal?: AbortSignal) {
      const { data } = await client.GET('/audit-logs', { params: { query }, signal });
      if (!data) throw new Error('Missing audit logs');
      return data;
    },
    async correct(id: string, body: components['schemas']['CorrectAuditLogDto'], key: string) {
      const { data } = await client.POST('/audit-logs/{id}/corrections', {
        params: { path: { id }, header: { 'idempotency-key': key } },
        body,
      });
      if (!data) throw new Error('Missing correction');
      return data;
    },
  };
}

/** Download exactly the server's BOM/formula-safe CSV; no client reconstruction or storage. */
export function downloadCsv(blob: Blob, name: ReportName) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${name}.csv`;
  document.body.append(link);
  link.click();
  link.remove();
  // Leave the URL alive until the browser has consumed the click.
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
