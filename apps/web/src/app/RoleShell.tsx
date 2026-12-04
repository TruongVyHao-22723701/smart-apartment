import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import { ProblemNotice, problemOf, type UiProblem } from './problems';
import { useSession } from '../features/auth/session';
import { createSessionApi } from '../features/auth/session-api';
import { ResidentArea } from '../features/res/HistoryPage';
import { EmergencyContact, UrgentReport } from '../features/tkt/IncidentPage';
import { UnreadSummary } from '../features/ntf/UnreadSummary';
import { PayMenu } from '../features/pay/routes';

/** Order matches ui-flows §2 (KT precedes TQ within their shared row). */
// U1 / D-100: shell selection is UI convenience; the server always decides authorization.
export const ROLE_SHELLS = [
  { code: 'RESIDENT', label: 'Cư dân', mobile: true },
  { code: 'ADMIN_CSKH', label: 'Hành chính / CSKH', mobile: false },
  { code: 'BQL_HEAD', label: 'Trưởng / phó ban quản lý', mobile: false },
  { code: 'BQT_REP', label: 'Ban quản trị', mobile: false },
  { code: 'ACCOUNTANT', label: 'Kế toán', mobile: false },
  { code: 'TREASURER', label: 'Thủ quỹ', mobile: false },
  { code: 'TECH', label: 'Kỹ thuật', mobile: true },
  { code: 'GUARD', label: 'Bảo vệ', mobile: true },
  { code: 'SYSADMIN', label: 'Quản trị hệ thống', mobile: false },
] as const;

// Sidebar links: cream on dark ink, terracotta rule on hover/focus (D-168). Links from other modules
// (PayMenu) keep their own class; the nav's descendant rule below restyles them the same way.
const navLink =
  'block min-h-12 border-l-2 border-transparent py-3 pl-3 text-sidebar-text no-underline transition-colors duration-100 hover:border-sidebar-accent hover:text-white';

export function RoleShell() {
  const { user, logout } = useSession();
  const roles = ROLE_SHELLS.filter((role) => user?.roles.some((r) => r.role_code === role.code));
  const [selected, setSelected] = useState<string>();
  const [hasCurrentResidency, setHasCurrentResidency] = useState(false);
  const api = useMemo(() => createSessionApi(() => window.location.assign('/login')), []);
  const role = roles.find((r) => r.code === selected) ?? roles[0];
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus();
  }, [role?.code]);
  const [pending, setPending] = useState(false);
  const [problem, setProblem] = useState<UiProblem | null>(null);
  async function signOut() {
    if (pending) return;
    setPending(true);
    setProblem(null);
    try {
      await logout();
    } catch (error) {
      setProblem(problemOf(error));
    } finally {
      setPending(false);
    }
  }
  return (
    <div
      className={`min-h-dvh bg-canvas text-ink ${role?.code === 'GUARD' || role?.code === 'TECH' ? 'text-lg' : 'text-base'} ${role?.mobile ? 'mx-auto max-w-2xl' : 'lg:grid lg:grid-cols-[16rem_1fr]'}`}
      data-layout={role?.mobile ? 'mobile' : 'desktop'}
    >
      <aside
        aria-label="Khu vực và tài khoản"
        className="bg-sidebar p-6 text-sidebar-text lg:min-h-dvh [&_*:focus-visible]:outline-sidebar-accent"
      >
        <p className="font-display text-3xl font-semibold italic leading-none">Smart Apartment</p>
        <p className="mt-2 text-xs font-semibold uppercase tracking-[0.14em] text-sidebar-accent">
          Quản lý chung cư
        </p>
        <p className="mt-6 border-t border-sidebar-muted/25 pt-5 text-lg font-semibold">
          {role?.label ?? 'Tài khoản'}
        </p>
        {roles.length > 1 && (
          <div className="mt-5">
            <label htmlFor="role" className="block text-sm font-medium text-sidebar-muted">
              Vào với tư cách…
            </label>
            <select
              id="role"
              value={role?.code}
              onChange={(e) => {
                setSelected(e.target.value);
                setProblem(null);
              }}
              className="mt-2 min-h-12 w-full rounded-control border border-sidebar-muted/60 bg-sidebar px-3 text-sidebar-text"
            >
              {roles.map((r) => (
                <option key={r.code} value={r.code}>
                  {r.label}
                </option>
              ))}
            </select>
          </div>
        )}
        <nav
          aria-label="Menu khu vực"
          className="mt-6 min-h-12 border-t border-sidebar-muted/25 pt-3 [&_a]:block [&_a]:min-h-12 [&_a]:border-l-2 [&_a]:border-transparent [&_a]:py-3 [&_a]:pl-3 [&_a]:text-sidebar-text [&_a]:no-underline [&_a:hover]:border-sidebar-accent [&_a:hover]:text-white"
        >
          {(role?.code === 'SYSADMIN' || role?.code === 'BQL_HEAD') &&
            user?.roles.some((r) => r.role_code === role.code && r.scope === 'global') && (
              <Link className={navLink} to="/admin/ai">
                Điều khiển AI
              </Link>
            )}
          {(role?.code === 'ADMIN_CSKH' || role?.code === 'BQL_HEAD') && (
            <Link className={navLink} to="/res">
              Hồ sơ căn và cư trú
            </Link>
          )}
          {/* Staff may have lived here before (RS-23). /auth/me lists only current residencies, so the
              page itself says when there is no history; the server decides who may read it. */}
          {(role?.code === 'RESIDENT' || !user?.roles.some((r) => r.role_code === 'RESIDENT')) && (
            <Link className={navLink} to="/history">
              Lịch sử của tôi
            </Link>
          )}
          {role?.code === 'SYSADMIN' && (
            <Link className={navLink} to="/admin/accounts">
              Tài khoản và vai trò
            </Link>
          )}
          {role?.code === 'SYSADMIN' && (
            <Link className={navLink} to="/dev/qr-poc">
              Trang thử QR (PoC-6)
            </Link>
          )}
          {role?.code === 'RESIDENT' && hasCurrentResidency && (
            <Link className={navLink} to="/notices">
              Thông báo của tôi
            </Link>
          )}
          {(role?.code === 'ADMIN_CSKH' || role?.code === 'BQL_HEAD') && (
            <Link className={navLink} to="/staff/notices">
              Soạn và duyệt thông báo
            </Link>
          )}
          {role && role.code !== 'RESIDENT' && (
            <Link className={navLink} to="/alerts">
              Cảnh báo nhân viên
            </Link>
          )}
          {role && ['ADMIN_CSKH', 'BQL_HEAD', 'BQT_REP', 'TECH', 'GUARD'].includes(role.code) && (
            <Link className={navLink} to="/incidents">
              Sự cố khẩn
            </Link>
          )}
          {role && ['RESIDENT', 'ADMIN_CSKH', 'BQL_HEAD', 'TECH'].includes(role.code) && (
            <Link className={navLink} to="/tickets">
              {role.code === 'RESIDENT'
                ? 'Phản ánh của tôi'
                : role.code === 'TECH'
                  ? 'Việc được giao'
                  : 'Phản ánh sự cố'}
            </Link>
          )}
          {role && ['TECH', 'BQL_HEAD', 'BQT_REP'].includes(role.code) && (
            <Link className={navLink} to="/maintenance">
              {role.code === 'TECH' ? 'Việc bảo trì của tôi' : 'Bảo trì định kỳ'}
            </Link>
          )}
          {role?.code === 'TECH' && (
            <Link className={navLink} to="/maintenance/scan">
              Quét QR thiết bị
            </Link>
          )}
          {role &&
            ['RESIDENT', 'ADMIN_CSKH', 'BQL_HEAD', 'ACCOUNTANT', 'GUARD'].includes(role.code) && (
              <Link className={navLink} to="/vehicles">
                {role.code === 'GUARD' ? 'Tra cứu xe và thẻ' : 'Xe và thẻ'}
              </Link>
            )}
          {role && ['RESIDENT', 'BQL_HEAD'].includes(role.code) && (
            <Link className={navLink} to="/access-passes">
              {role.code === 'RESIDENT' ? 'QR khách và shipper' : 'Thu hồi QR trong tòa'}
            </Link>
          )}
          {role?.code === 'GUARD' && (
            <Link className={navLink} to="/gate">
              Quét QR tại chốt
            </Link>
          )}
          {role && ['GUARD', 'BQL_HEAD', 'ADMIN_CSKH', 'SYSADMIN'].includes(role.code) && (
            <Link className={navLink} to="/gate/logs">
              {role.code === 'GUARD' ? 'Nhật ký chốt và nhập bù' : 'Nhật ký ra vào'}
            </Link>
          )}
          {role?.code === 'RESIDENT' && (
            <Link className={navLink} to="/my-fees">
              Thông báo phí của tôi
            </Link>
          )}
          {role && ['ACCOUNTANT', 'BQL_HEAD', 'BQT_REP'].includes(role.code) && (
            <Link className={navLink} to="/fee-batches">
              Thông báo phí
            </Link>
          )}
          {role &&
            ['TECH', 'ACCOUNTANT', 'TREASURER', 'BQL_HEAD', 'SYSADMIN'].includes(role.code) && (
              <Link className={navLink} to="/meters">
                Chỉ số nước
              </Link>
            )}
          {role &&
            ['BQL_HEAD', 'BQT_REP', 'ACCOUNTANT', 'TREASURER', 'TECH', 'SYSADMIN'].includes(
              role.code,
            ) && (
              <Link className={navLink} to="/reports">
                Báo cáo vận hành
              </Link>
            )}
          {role && ['BQL_HEAD', 'BQT_REP', 'SYSADMIN'].includes(role.code) && (
            <Link className={navLink} to="/audit-logs">
              Nhật ký thao tác
            </Link>
          )}
          {role?.code === 'SYSADMIN' &&
            user?.roles.some((r) => r.role_code === 'SYSADMIN' && r.scope === 'global') && (
              <Link className={navLink} to="/admin/staff">
                Danh sách nhân viên
              </Link>
            )}
          <PayMenu role={role?.code} />
          {role && ['RESIDENT', 'ADMIN_CSKH', 'BQL_HEAD', 'SYSADMIN'].includes(role.code) && (
            <Link className={navLink} to="/amenities">
              {role.code === 'RESIDENT'
                ? 'Đặt tiện ích'
                : role.code === 'SYSADMIN'
                  ? 'Cấu hình tiện ích'
                  : 'Quản lý đặt tiện ích'}
            </Link>
          )}
          {role?.code === 'RESIDENT' && (
            <Link className={navLink} to="/faq">
              Hỏi đáp nội quy
            </Link>
          )}
          {role?.code === 'ADMIN_CSKH' && (
            <Link className={navLink} to="/access-passes">
              Duyệt chuyển đồ, thi công
            </Link>
          )}
          {role &&
            ['BQL_HEAD', 'BQT_REP', 'ACCOUNTANT', 'TECH', 'SYSADMIN'].includes(role.code) && (
              <Link className={navLink} to="/anomalies">
                Cảnh báo bất thường nước
              </Link>
            )}
          {(role?.code === 'ADMIN_CSKH' || role?.code === 'BQL_HEAD') && (
            <Link className={navLink} to="/staff/faq-documents">
              Tài liệu hỏi đáp
            </Link>
          )}
          <Link className={navLink} to="/change-password">
            Đổi mật khẩu
          </Link>
        </nav>
        <button
          type="button"
          onClick={signOut}
          disabled={pending}
          className="mt-6 min-h-12 w-full rounded-control border border-sidebar-muted/60 px-4 font-medium text-sidebar-text transition-colors duration-100 hover:bg-sidebar-text hover:text-sidebar disabled:opacity-60"
        >
          {pending ? 'Đang đăng xuất…' : 'Đăng xuất'}
        </button>
      </aside>
      <main className="p-6 lg:px-14 lg:py-12">
        <ProblemNotice problem={problem} />
        <>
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
              <EmergencyContact api={api} />
              <UrgentReport
                api={api}
                units={(user?.roles ?? [])
                  .filter((r) => r.role_code === 'RESIDENT' && r.unit_id !== null)
                  .map((r) => r.unit_id as string)}
              />
              {hasCurrentResidency && <UnreadSummary api={api} />}
              <ResidentArea embedded onCurrentRights={setHasCurrentResidency} />
            </div>
          ) : (
            <p className="mt-5 max-w-xl text-muted">
              {role
                ? 'Bạn đã đăng nhập. Các chức năng nghiệp vụ sẽ được bổ sung trong các lát tiếp theo.'
                : 'Tài khoản chưa có vai trò hiệu lực được hỗ trợ. Vui lòng liên hệ ban quản lý.'}
            </p>
          )}
        </>
      </main>
    </div>
  );
}
