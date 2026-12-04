import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import type { components } from '../../api/schema';
import { problemOf, type UiProblem } from '../../app/problems';
import {
  Button,
  DataRegion,
  DataTable,
  LoadMore,
  SelectField,
  StatusBadge,
  TextField,
} from '../../ui';
import { useSession } from '../auth/session';
import { createSessionApi } from '../auth/session-api';

type Account = components['schemas']['AccountViewDto'];
type Assignment = components['schemas']['AssignmentViewDto'];
type StaffRole = Exclude<Assignment['role_code'], 'RESIDENT'>;
type Staff = Account & { roles: Assignment[] };

const ROLE_LABEL: Record<StaffRole, string> = {
  ADMIN_CSKH: 'Hành chính / CSKH',
  BQL_HEAD: 'Trưởng / phó BQL',
  ACCOUNTANT: 'Kế toán',
  TREASURER: 'Thủ quỹ',
  TECH: 'Kỹ thuật',
  GUARD: 'Bảo vệ',
  SYSADMIN: 'Quản trị hệ thống',
  BQT_REP: 'Đại diện BQT',
};
const STATUS = { active: 'Hoạt động', locked: 'Đã khóa', disabled: 'Ngừng sử dụng' };
const STATUS_TONE = { active: 'success', locked: 'warning', disabled: 'neutral' } as const;

/** Business dates are Vietnam calendar days; `en-CA` prints them as YYYY-MM-DD. */
const vietnamToday = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date());
const day = (value: string) => value.split('-').reverse().join('/');
const where = (r: Assignment) =>
  r.scope === 'global'
    ? 'Toàn dự án'
    : r.scope === 'building'
      ? `Tòa #${r.building_id}`
      : `Căn #${r.unit_id}`;

/** QT-02: staff accounts with their roles still in force or not yet started. Read only. */
export function StaffListPage() {
  const { user } = useSession();
  if (!user?.roles.some((r) => r.role_code === 'SYSADMIN' && r.scope === 'global')) {
    return (
      <main className="p-6">
        <h1 className="text-4xl">Không có quyền xem danh sách nhân viên</h1>
        <Link
          to="/"
          className="kicker inline-flex min-h-12 items-center underline-offset-4 hover:underline"
        >
          Về trang chủ
        </Link>
      </main>
    );
  }
  return <StaffList key={user.id} />;
}

function StaffList() {
  const api = useMemo(() => createSessionApi(() => window.location.assign('/login')), []);
  const [q, setQ] = useState('');
  const [role, setRole] = useState('');
  const [rows, setRows] = useState<Staff[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [problem, setProblem] = useState<UiProblem | null>(null);
  const [revision, setRevision] = useState(0);
  const generation = useRef(0);

  /** One account page, then the roles of each account on it (no staff endpoint exists yet). */
  const load = useCallback(
    async (cursor?: string) => {
      const { data } = await api.client.GET('/accounts', {
        params: { query: { limit: 25, ...(q ? { q } : {}), ...(cursor ? { cursor } : {}) } },
      });
      if (!data) throw new Error('Missing accounts');
      const today = vietnamToday();
      const staff = await Promise.all(
        data.items.map(async (account) => {
          const res = await api.client.GET('/accounts/{id}/roles', {
            params: { path: { id: account.id }, query: { limit: 100 } },
          });
          if (!res.data) throw new Error('Missing roles');
          // `valid_to` is the last day the role is in force.
          const roles = res.data.items.filter(
            (r) => r.role_code !== 'RESIDENT' && (r.valid_to === null || r.valid_to >= today),
          );
          return { ...account, roles };
        }),
      );
      return { items: staff.filter((s) => s.roles.length > 0), next_cursor: data.next_cursor };
    },
    [api, q],
  );

  useEffect(() => {
    const current = ++generation.current;
    setRows([]);
    setNext(null);
    setProblem(null);
    setLoading(true);
    load()
      .then((page) => {
        if (current !== generation.current) return;
        setRows(page.items);
        setNext(page.next_cursor);
      })
      .catch((error: unknown) => {
        if (current === generation.current) setProblem(problemOf(error, 'GET'));
      })
      .finally(() => {
        if (current === generation.current) setLoading(false);
      });
    return () => {
      generation.current++;
    };
  }, [load, revision]);

  async function more(cursor: string) {
    if (loading) return;
    const current = generation.current;
    setLoading(true);
    setProblem(null);
    try {
      const page = await load(cursor);
      if (current !== generation.current) return;
      setRows((old) => [...old, ...page.items]);
      setNext(page.next_cursor);
    } catch (error) {
      if (current === generation.current) setProblem(problemOf(error, 'GET'));
    } finally {
      if (current === generation.current) setLoading(false);
    }
  }

  const today = vietnamToday();
  const shown = role ? rows.filter((s) => s.roles.some((r) => r.role_code === role)) : rows;
  // A failed first page is the only full-page error; a failed "load more" keeps what is on screen.
  const failedFirst = problem && rows.length === 0 && next === null;

  function search(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setQ(String(new FormData(e.currentTarget).get('q') ?? '').trim());
    setRevision((n) => n + 1);
  }

  return (
    <main className="mx-auto max-w-5xl space-y-6 p-4 lg:p-8">
      <Link
        to="/"
        className="kicker inline-flex min-h-12 items-center underline-offset-4 hover:underline"
      >
        Về trang chủ
      </Link>
      <h1 className="text-4xl">Danh sách nhân viên</h1>
      <p className="text-muted">
        Tài khoản có vai trò nhân viên còn hiệu lực. Tạo tài khoản và đổi vai trò tại{' '}
        <Link
          to="/admin/accounts"
          className="text-accent-strong underline decoration-1 underline-offset-4 hover:decoration-2"
        >
          Tài khoản và vai trò
        </Link>
        .
      </p>
      <div className="flex flex-wrap items-end gap-3">
        <form onSubmit={search} className="flex flex-wrap items-end gap-3">
          <TextField label="Tìm theo tên đăng nhập" name="q" maxLength={100} />
          <Button type="submit" variant="secondary">
            Tìm
          </Button>
        </form>
        <SelectField label="Vai trò" value={role} onChange={(e) => setRole(e.target.value)}>
          <option value="">Tất cả vai trò</option>
          {Object.entries(ROLE_LABEL).map(([code, label]) => (
            <option key={code} value={code}>
              {label}
            </option>
          ))}
        </SelectField>
      </div>
      <DataRegion
        state={
          shown.length
            ? { kind: 'ready' }
            : loading
              ? { kind: 'loading' }
              : failedFirst
                ? { kind: 'error', ...problem, onRetry: () => setRevision((n) => n + 1) }
                : {
                    kind: 'empty',
                    message: next
                      ? 'Chưa thấy nhân viên phù hợp trong phần đã tải. Chọn Tải thêm để xem tiếp.'
                      : 'Không có nhân viên phù hợp.',
                  }
        }
      >
        <DataTable
          caption="Nhân viên"
          rows={shown}
          rowKey={(s) => s.id}
          columns={[
            {
              key: 'login',
              header: 'Tên đăng nhập',
              render: (s) => <span className="break-all font-medium">{s.login_id}</span>,
            },
            {
              key: 'status',
              header: 'Tài khoản',
              render: (s) => (
                <StatusBadge tone={STATUS_TONE[s.status]}>{STATUS[s.status]}</StatusBadge>
              ),
            },
            {
              key: 'roles',
              header: 'Vai trò và phạm vi',
              render: (s) => (
                <ul className="space-y-1">
                  {s.roles.map((r) => (
                    <li key={r.id}>
                      {ROLE_LABEL[r.role_code as StaffRole] ?? r.role_code} · {where(r)}
                      {r.valid_to ? ` · đến ${day(r.valid_to)}` : ''}
                      {r.valid_from > today ? ` · chưa hiệu lực (từ ${day(r.valid_from)})` : ''}
                    </li>
                  ))}
                </ul>
              ),
            },
          ]}
        />
      </DataRegion>
      {!failedFirst && (next !== null || rows.length > 0) && (
        <LoadMore
          nextCursor={next}
          loading={loading}
          onLoad={(c) => void more(c)}
          error={problem?.message}
        />
      )}
    </main>
  );
}
