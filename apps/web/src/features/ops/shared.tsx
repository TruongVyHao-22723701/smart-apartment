import type { ReactNode } from 'react';
import { Link } from 'react-router';
import type { CurrentUser } from '../auth/session-api';
import { useSession } from '../auth/session';
import { DataRegion } from '../../ui';

/** Convenience only (U1); API Policy still checks every request and building. */
export function opsAccess(user: CurrentUser) {
  const has = (...codes: string[]) => user.roles.some((r) => codes.includes(r.role_code));
  const reportFull = has('BQL_HEAD', 'ACCOUNTANT', 'TREASURER', 'SYSADMIN');
  const auditFull = has('BQL_HEAD', 'SYSADMIN');
  return {
    reports: reportFull || has('BQT_REP', 'TECH'),
    technicalOnly: !reportFull && !has('BQT_REP') && has('TECH'),
    export: reportFull,
    logs: auditFull || has('BQT_REP'),
    auditFull,
    correct: has('BQL_HEAD'),
    largeText: has('TECH'),
  };
}
export type OpsAccess = ReturnType<typeof opsAccess>;

export function OpsGate({
  area,
  children,
}: {
  area: 'reports' | 'logs';
  children: (user: CurrentUser, access: OpsAccess) => ReactNode;
}) {
  const { user, loading } = useSession();
  if (loading) return <DataRegion state={{ kind: 'loading' }} />;
  if (!user || user.must_change_password)
    return <p>Vui lòng đăng nhập và hoàn tất đổi mật khẩu.</p>;
  const access = opsAccess(user);
  if (!access[area]) return <p role="alert">Bạn không có quyền xem khu vực này.</p>;
  return children(user, access);
}

export function OpsLayout({
  title,
  access,
  children,
}: {
  title: string;
  access: OpsAccess;
  children: ReactNode;
}) {
  return (
    <main
      className={`mx-auto max-w-7xl space-y-6 bg-surface p-4 text-ink sm:p-8 ${access.largeText ? 'text-lg [&_button]:text-lg [&_input]:text-lg [&_select]:text-lg [&_textarea]:text-lg' : 'text-base'}`}
    >
      <nav aria-label="Báo cáo và nhật ký" className="flex flex-wrap gap-4">
        <Link className="min-h-12 py-3 text-brand-700 underline" to="/">
          Trang chủ
        </Link>
        {access.reports && (
          <Link className="min-h-12 py-3 text-brand-700 underline" to="/reports">
            Báo cáo
          </Link>
        )}
        {access.logs && (
          <Link className="min-h-12 py-3 text-brand-700 underline" to="/audit-logs">
            Nhật ký thao tác
          </Link>
        )}
      </nav>
      <h1 className="text-2xl font-semibold">{title}</h1>
      {children}
    </main>
  );
}
