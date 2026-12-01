import type { RouteObject } from 'react-router';
import { AuditLogsPage } from './AuditLogsPage';
import { ReportsPage } from './ReportsPage';

/** Mount under the existing session/password guard when integrating the shared router. */
export const opsRoutes: RouteObject[] = [
  { path: '/reports', element: <ReportsPage /> },
  { path: '/audit-logs', element: <AuditLogsPage /> },
];
