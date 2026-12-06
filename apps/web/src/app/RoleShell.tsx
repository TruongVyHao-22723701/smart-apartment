import { useEffect, useMemo, useRef } from 'react';
import { AppShell, useShell } from './AppShell';
import { useSession } from '../features/auth/session';
import { createSessionApi } from '../features/auth/session-api';
import { ResidentArea } from '../features/res/HistoryPage';
import { EmergencyContact, UrgentReport } from '../features/tkt/IncidentPage';
import { UnreadSummary } from '../features/ntf/UnreadSummary';
import { Dashboard } from '../features/dashboard/Dashboard';

export { ROLE_SHELLS } from './roles';

/** The home page of the selected role; the sidebar comes from AppShell (also when rendered alone). */
export function RoleShell() {
  return (
    <AppShell>
      <Home />
    </AppShell>
  );
}

function Home() {
  const { user } = useSession();
  const shell = useShell()!;
  const role = shell.role;
  const api = useMemo(() => createSessionApi(() => window.location.assign('/login')), []);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus();
  }, [role?.code]);
  return (
    <main className="p-6 lg:px-14 lg:py-12">
      <p className="kicker mt-4">Khu vực làm việc</p>
      <h1
        ref={heading}
        tabIndex={-1}
        className="mt-3 border-b border-line pb-5 text-4xl lg:text-5xl"
      >
        {role ? `Trang chủ · ${role.label}` : 'Chưa có vai trò được hỗ trợ'}
      </h1>
      {role?.code === 'RESIDENT' ? (
        <div className="mt-6 space-y-4">
          {/* The duty phone is configured per building (FR-EMG-04). */}
          <EmergencyContact
            api={api}
            buildingId={
              user?.roles.find((r) => r.role_code === 'RESIDENT' && r.building_id)?.building_id ??
              undefined
            }
          />
          <UrgentReport
            api={api}
            units={(user?.roles ?? [])
              .filter((r) => r.role_code === 'RESIDENT' && r.unit_id !== null)
              .map((r) => r.unit_id as string)}
          />
          {shell.hasCurrentResidency && (
            <Dashboard key={role.code} client={api.client} role={role.code} />
          )}
          {shell.hasCurrentResidency && <UnreadSummary api={api} />}
          <ResidentArea embedded onCurrentRights={shell.setHasCurrentResidency} />
        </div>
      ) : role ? (
        <div className="mt-6">
          <Dashboard key={role.code} client={api.client} role={role.code} />
        </div>
      ) : (
        <p className="mt-5 max-w-xl text-muted">
          Tài khoản chưa có vai trò hiệu lực được hỗ trợ. Vui lòng liên hệ ban quản lý.
        </p>
      )}
    </main>
  );
}
