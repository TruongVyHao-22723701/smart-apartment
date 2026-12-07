import {
  createContext,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import { ProblemNotice, problemOf, type UiProblem } from './problems';
import { ROLE_SHELLS, type ShellRole } from './roles';
import { useSession } from '../features/auth/session';
import { PAY_ROUTES } from '../features/pay/routes';
import { NotificationBell } from '../features/ntf/NotificationBell';
import { DESKTOP_INSTALL_STEPS, INSTALL_STEPS, isStandalone } from '../pwa/install-hint';

interface ShellState {
  role: ShellRole | undefined;
  hasCurrentResidency: boolean;
  setHasCurrentResidency: (active: boolean) => void;
}

const ShellContext = createContext<ShellState | null>(null);

/** The shell around the current page, or null when a screen is rendered on its own (tests). */
export const useShell = () => useContext(ShellContext);

interface MenuItem {
  to: string;
  label: string;
  /** Exact match only: another item lives under this path (e.g. /gate and /gate/logs). */
  end?: boolean;
}

interface MenuGroup {
  title: string;
  items: MenuItem[];
}

const is = (role: ShellRole | undefined, ...codes: string[]) =>
  role !== undefined && codes.includes(role.code);

/**
 * The menu of one role, grouped by area of work (FE-UI-01 round 2). Same entries and conditions as the
 * flat list before; only the order and the group titles are new. The server still decides every request.
 */
function menuFor(
  role: ShellRole | undefined,
  user: ReturnType<typeof useSession>['user'],
  hasCurrentResidency: boolean,
): MenuGroup[] {
  const global = (code: string) =>
    user?.roles.some((r) => r.role_code === code && r.scope === 'global') ?? false;
  const code = role?.code;
  const groups: MenuGroup[] = [
    { title: 'Tổng quan', items: [{ to: '/', label: 'Trang chủ', end: true }] },
    {
      title: 'Cư dân và căn hộ',
      items: [
        ...(is(role, 'ADMIN_CSKH', 'BQL_HEAD')
          ? [{ to: '/res', label: 'Hồ sơ căn và cư trú' }]
          : []),
        // Staff work screens carry no personal history (D-171). An account with no current role may be a former
        // resident (RS-23): the page itself says when there is none, and the server decides who may read it.
        ...(code === 'RESIDENT' || role === undefined
          ? [{ to: '/history', label: 'Lịch sử của tôi' }]
          : []),
        ...(is(role, 'RESIDENT', 'ADMIN_CSKH', 'BQL_HEAD', 'ACCOUNTANT', 'GUARD')
          ? [{ to: '/vehicles', label: code === 'GUARD' ? 'Tra cứu xe và thẻ' : 'Xe và thẻ' }]
          : []),
        ...(is(role, 'RESIDENT', 'ADMIN_CSKH', 'BQL_HEAD', 'SYSADMIN')
          ? [
              {
                to: '/amenities',
                label:
                  code === 'RESIDENT'
                    ? 'Đặt tiện ích'
                    : code === 'SYSADMIN'
                      ? 'Cấu hình tiện ích'
                      : 'Quản lý đặt tiện ích',
              },
            ]
          : []),
        ...(is(role, 'ADMIN_CSKH', 'BQL_HEAD')
          ? [{ to: '/staff/faq-documents', label: 'Tài liệu hỏi đáp' }]
          : []),
        ...(is(role, 'RESIDENT', 'ADMIN_CSKH', 'BQL_HEAD')
          ? [{ to: '/assistant', label: 'Trợ lý hỏi đáp' }]
          : []),
        ...(is(role, 'ADMIN_CSKH', 'BQL_HEAD')
          ? [{ to: '/staff/assistant-knowledge', label: 'Tri thức trợ lý' }]
          : []),
        ...(code === 'RESIDENT' ? [{ to: '/household', label: 'Khai báo cư trú hộ' }] : []),
        ...(is(role, 'ADMIN_CSKH', 'BQL_HEAD')
          ? [{ to: '/households', label: 'Hồ sơ khai báo hộ' }]
          : []),
      ],
    },
    {
      title: 'Thông báo và phản ánh',
      items: [
        ...(code === 'RESIDENT' && hasCurrentResidency
          ? [{ to: '/notices', label: 'Thông báo của tôi' }]
          : []),
        ...(is(role, 'ADMIN_CSKH', 'BQL_HEAD')
          ? [{ to: '/staff/notices', label: 'Soạn và duyệt thông báo' }]
          : []),
        ...(role && code !== 'RESIDENT' ? [{ to: '/alerts', label: 'Cảnh báo nhân viên' }] : []),
        ...(is(role, 'RESIDENT', 'ADMIN_CSKH', 'BQL_HEAD', 'TECH')
          ? [
              {
                to: '/tickets',
                label:
                  code === 'RESIDENT'
                    ? 'Phản ánh của tôi'
                    : code === 'TECH'
                      ? 'Việc được giao'
                      : 'Phản ánh sự cố',
              },
            ]
          : []),
        ...(is(role, 'ADMIN_CSKH', 'BQL_HEAD', 'BQT_REP', 'TECH', 'GUARD')
          ? [{ to: '/incidents', label: 'Sự cố khẩn' }]
          : []),
        ...(code === 'RESIDENT' ? [{ to: '/contacts', label: 'Liên hệ Ban quản lý' }] : []),
        ...(is(role, 'ADMIN_CSKH', 'BQL_HEAD')
          ? [{ to: '/incident-center', label: 'Điều phối sự cố (AI)' }]
          : []),
        ...(is(role, 'RESIDENT', 'ADMIN_CSKH', 'BQL_HEAD', 'GUARD')
          ? [{ to: '/parcels', label: 'Bưu phẩm tại sảnh' }]
          : []),
      ],
    },
    {
      title: 'Kỹ thuật và chỉ số',
      items: [
        ...(is(role, 'TECH', 'BQL_HEAD', 'BQT_REP')
          ? [
              {
                to: '/maintenance',
                label: code === 'TECH' ? 'Việc bảo trì của tôi' : 'Bảo trì định kỳ',
                end: true,
              },
            ]
          : []),
        ...(code === 'TECH' ? [{ to: '/maintenance/scan', label: 'Quét QR thiết bị' }] : []),
        ...(is(role, 'TECH', 'ACCOUNTANT', 'TREASURER', 'BQL_HEAD', 'SYSADMIN')
          ? [{ to: '/meters', label: 'Chỉ số nước' }]
          : []),
        ...(is(role, 'BQL_HEAD', 'BQT_REP', 'ACCOUNTANT', 'TECH', 'SYSADMIN')
          ? [{ to: '/anomalies', label: 'Cảnh báo bất thường nước' }]
          : []),
        ...(is(role, 'BQL_HEAD', 'ACCOUNTANT', 'TECH')
          ? [{ to: '/water-forecast', label: 'Theo dõi tiêu thụ nước' }]
          : []),
        ...(is(role, 'BQL_HEAD', 'BQT_REP')
          ? [{ to: '/analytics', label: 'Tổng quan vận hành' }]
          : []),
        ...(code === 'RESIDENT' ? [{ to: '/my-usage', label: 'Điện nước của tôi' }] : []),
        ...(is(role, 'ACCOUNTANT', 'ADMIN_CSKH')
          ? [
              {
                to: '/analytics',
                label: code === 'ADMIN_CSKH' ? 'Phản ánh theo tháng' : 'Tổng quan vận hành',
              },
            ]
          : []),
        ...(is(role, 'BQL_HEAD', 'BQT_REP', 'ACCOUNTANT', 'ADMIN_CSKH', 'TECH', 'RESIDENT')
          ? [{ to: '/analytics/guide', label: 'Cách đọc các số liệu' }]
          : []),
      ],
    },
    {
      title: 'Ra vào và an ninh',
      items: [
        ...(is(role, 'RESIDENT', 'BQL_HEAD')
          ? [
              {
                to: '/access-passes',
                label: code === 'RESIDENT' ? 'QR khách và shipper' : 'Thu hồi QR trong tòa',
              },
            ]
          : []),
        ...(code === 'ADMIN_CSKH'
          ? [{ to: '/access-passes', label: 'Duyệt chuyển đồ, thi công' }]
          : []),
        ...(code === 'GUARD' ? [{ to: '/gate', label: 'Quét QR tại chốt', end: true }] : []),
        ...(is(role, 'GUARD', 'BQL_HEAD', 'ADMIN_CSKH', 'SYSADMIN')
          ? [
              {
                to: '/gate/logs',
                label: code === 'GUARD' ? 'Nhật ký chốt và nhập bù' : 'Nhật ký ra vào',
              },
            ]
          : []),
      ],
    },
    {
      title: 'Phí và thanh toán',
      items: [
        ...(code === 'RESIDENT' ? [{ to: '/my-fees', label: 'Thông báo phí của tôi' }] : []),
        ...(is(role, 'ACCOUNTANT', 'BQL_HEAD', 'BQT_REP')
          ? [{ to: '/fee-batches', label: 'Thông báo phí' }]
          : []),
        ...PAY_ROUTES.filter((r) => code !== undefined && r.roles.includes(code)).map((r) => ({
          to: r.path,
          label: r.label,
        })),
      ],
    },
    {
      title: 'Báo cáo và giám sát',
      items: [
        ...(is(role, 'BQL_HEAD', 'BQT_REP', 'ACCOUNTANT', 'TREASURER', 'TECH', 'SYSADMIN')
          ? [{ to: '/reports', label: 'Báo cáo vận hành' }]
          : []),
        ...(is(role, 'BQL_HEAD', 'BQT_REP', 'SYSADMIN')
          ? [{ to: '/audit-logs', label: 'Nhật ký thao tác' }]
          : []),
        ...(is(role, 'BQL_HEAD', 'ADMIN_CSKH', 'SYSADMIN')
          ? [{ to: '/model-evaluation', label: 'Đánh giá mô hình' }]
          : []),
      ],
    },
    {
      title: 'Quản trị hệ thống',
      items: [
        ...(is(role, 'SYSADMIN', 'BQL_HEAD') && global(code!)
          ? [{ to: '/admin/ai', label: 'Điều khiển AI' }]
          : []),
        ...(code === 'SYSADMIN' ? [{ to: '/admin/accounts', label: 'Tài khoản và vai trò' }] : []),
        ...(code === 'SYSADMIN' && global('SYSADMIN')
          ? [{ to: '/admin/staff', label: 'Danh sách nhân viên' }]
          : []),
      ],
    },
    { title: 'Tài khoản', items: [{ to: '/change-password', label: 'Đổi mật khẩu' }] },
  ];
  return groups.filter((g) => g.items.length > 0);
}

// Sidebar links: cream on dark ink; the current page and hover get a terracotta rule (D-168).
const navLink = ({ isActive }: { isActive: boolean }) =>
  `flex min-h-12 items-center border-l-2 py-2 pl-3 pr-2 text-[0.95rem] leading-snug no-underline transition-colors duration-100 ${
    isActive
      ? 'border-sidebar-accent bg-white/[0.06] font-semibold text-white'
      : 'border-transparent text-sidebar-text hover:border-sidebar-accent hover:text-white'
  }`;

/**
 * The sidebar every signed-in screen keeps (FE-UI-01 round 2). Used as a layout route around the pages, or
 * around one screen when it is rendered alone; a nested call renders only its content.
 */
export function AppShell({ children }: { children?: ReactNode }) {
  const outer = useShell();
  if (outer) return <>{children ?? <Outlet />}</>;
  return <Shell>{children ?? <Outlet />}</Shell>;
}

function Shell({ children }: { children: ReactNode }) {
  const { user, logout } = useSession();
  const roles = ROLE_SHELLS.filter((role) => user?.roles.some((r) => r.role_code === role.code));
  const [selected, setSelected] = useState<string>();
  const role = roles.find((r) => r.code === selected) ?? roles[0];
  // /auth/me lists only current residencies; the home page refines this from the residency history.
  const [hasCurrentResidency, setHasCurrentResidency] = useState(
    () => user?.roles.some((r) => r.role_code === 'RESIDENT' && !!r.unit_id) ?? false,
  );
  // LC-02: the session is read again in the background; when the resident units change (approved,
  // ended) the menu follows without a reload.
  const residentUnits = (user?.roles ?? [])
    .filter((r) => r.role_code === 'RESIDENT' && !!r.unit_id)
    .map((r) => r.unit_id)
    .join(',');
  const firstUnits = useRef(residentUnits);
  useEffect(() => {
    if (firstUnits.current === residentUnits) return;
    firstUnits.current = residentUnits;
    setHasCurrentResidency(residentUnits !== '');
  }, [residentUnits]);
  const navigate = useNavigate();
  const [pending, setPending] = useState(false);
  const [problem, setProblem] = useState<UiProblem | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [installed] = useState(isStandalone);
  const { pathname } = useLocation();
  const menuId = useId();
  // A new page closes the phone menu.
  useEffect(() => setMenuOpen(false), [pathname]);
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
  const groups = menuFor(role, user, hasCurrentResidency);
  return (
    <ShellContext.Provider value={{ role, hasCurrentResidency, setHasCurrentResidency }}>
      <div
        className={`min-h-dvh bg-canvas text-ink lg:grid lg:grid-cols-[17rem_minmax(0,1fr)] ${role?.code === 'GUARD' || role?.code === 'TECH' ? 'text-lg' : 'text-base'}`}
        data-layout={role?.mobile ? 'mobile' : 'desktop'}
      >
        <aside
          aria-label="Khu vực và tài khoản"
          className="bg-sidebar text-sidebar-text lg:sticky lg:top-0 lg:flex lg:h-dvh lg:flex-col lg:overflow-y-auto [&_*:focus-visible]:outline-sidebar-accent"
        >
          <div className="flex items-center justify-between gap-4 px-6 py-4 lg:block lg:px-6 lg:pb-0 lg:pt-7">
            <div>
              <p className="font-display text-2xl font-semibold italic leading-none lg:text-3xl">
                Smart Apartment
              </p>
              <p className="mt-1.5 text-[0.7rem] font-semibold uppercase tracking-[0.14em] text-sidebar-accent">
                {role?.label ?? 'Tài khoản'}
              </p>
              {/* LC-07: who is signed in, so switching accounts during a demo is never ambiguous. */}
              {user && (
                <p
                  className="mt-1 max-w-[14rem] truncate text-xs text-sidebar-muted"
                  title={user.login_id}
                >
                  Đăng nhập: {user.login_id}
                </p>
              )}
            </div>
            <div className="ml-auto lg:mt-4">
              <NotificationBell />
            </div>
            <button
              type="button"
              aria-expanded={menuOpen}
              aria-controls={menuId}
              onClick={() => setMenuOpen((open) => !open)}
              className="min-h-12 border border-sidebar-muted/60 px-4 text-sm font-semibold uppercase tracking-[0.1em] lg:hidden"
            >
              {menuOpen ? 'Đóng' : 'Menu'}
            </button>
          </div>
          <div
            id={menuId}
            className={`${menuOpen ? 'block' : 'hidden'} px-6 pb-6 lg:flex lg:flex-1 lg:flex-col`}
          >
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
                    // LC-06: a page of the previous role must not stay open under the new one.
                    navigate('/');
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
              className="mt-5 space-y-5 border-t border-sidebar-muted/25 pt-4"
            >
              {groups.map((group) => (
                <MenuSection key={group.title} group={group} />
              ))}
            </nav>
            <div className="mt-6 border-t border-sidebar-muted/25 pt-5 lg:mt-auto">
              {!installed && (
                <details className="mb-4 text-sm">
                  <summary className="flex min-h-12 cursor-pointer items-center font-medium text-sidebar-text">
                    Cách cài ứng dụng
                  </summary>
                  <p className="pb-2 text-sidebar-muted">{DESKTOP_INSTALL_STEPS}</p>
                  <p className="pb-2 text-sidebar-muted">{INSTALL_STEPS}</p>
                </details>
              )}
              <button
                type="button"
                onClick={signOut}
                disabled={pending}
                className="min-h-12 w-full rounded-control border border-sidebar-muted/60 px-4 font-medium text-sidebar-text transition-colors duration-100 hover:bg-sidebar-text hover:text-sidebar disabled:opacity-60"
              >
                {pending ? 'Đang đăng xuất…' : 'Đăng xuất'}
              </button>
            </div>
          </div>
        </aside>
        <div className="min-w-0">
          {problem && (
            <div className="px-6 pt-6 lg:px-14">
              <ProblemNotice problem={problem} />
            </div>
          )}
          {children}
        </div>
      </div>
    </ShellContext.Provider>
  );
}

function MenuSection({ group }: { group: MenuGroup }) {
  const id = useId();
  return (
    <div role="group" aria-labelledby={id}>
      <p
        id={id}
        className="mb-1 text-[0.68rem] font-semibold uppercase tracking-[0.16em] text-sidebar-muted"
      >
        {group.title}
      </p>
      {group.items.map((item) => (
        <NavLink key={`${item.to}:${item.label}`} to={item.to} end={item.end} className={navLink}>
          {item.label}
        </NavLink>
      ))}
    </div>
  );
}
