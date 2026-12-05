import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import type { components } from '../../api/schema';
import { ProblemNotice, problemOf, type UiProblem } from '../../app/problems';
import { Button, Dialog, SelectField, TextField } from '../../ui';
import { useSession } from '../auth/session';
import { createSessionApi } from '../auth/session-api';

type Account = components['schemas']['AccountViewDto'];
type Assignment = components['schemas']['AssignmentViewDto'];
type Grant = components['schemas']['GrantRoleDto'];
type AdminApi = ReturnType<typeof createSessionApi>;
const ROLES = [
  ['ADMIN_CSKH', 'Hành chính / CSKH'],
  ['BQL_HEAD', 'Trưởng / phó BQL'],
  ['ACCOUNTANT', 'Kế toán'],
  ['TREASURER', 'Thủ quỹ'],
  ['TECH', 'Kỹ thuật'],
  ['GUARD', 'Bảo vệ'],
  ['SYSADMIN', 'Quản trị hệ thống'],
  ['BQT_REP', 'Đại diện BQT'],
] as const;
// Resident rights come from residency, not from this screen; these roles only make sense project-wide.
const GLOBAL_ONLY = ['SYSADMIN', 'BQT_REP'];
const STATUS = { active: 'Hoạt động', locked: 'Đã khóa', disabled: 'Ngừng sử dụng' };

/** QT-01/02. API remains the authority; no query cache, browser storage or saved credentials. */
export function AccountAdminPage() {
  const { user } = useSession();
  if (!user?.roles.some((r) => r.role_code === 'SYSADMIN' && r.scope === 'global')) {
    return (
      <main className="p-6">
        <h1 className="text-4xl">Không có quyền quản trị tài khoản</h1>
        <Link
          to="/"
          className="kicker inline-flex min-h-12 items-center underline-offset-4 hover:underline"
        >
          Về trang chủ
        </Link>
      </main>
    );
  }
  return <Accounts key={user.id} ownId={user.id} />;
}

function Accounts({ ownId }: { ownId: string }) {
  const api = useMemo(() => createSessionApi(() => window.location.assign('/login')), []);
  const [rows, setRows] = useState<Account[]>([]);
  const [selected, setSelected] = useState<Account | null>(null);
  const [filter, setFilter] = useState('');
  const [cursor, setCursor] = useState<string>();
  const [next, setNext] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [problem, setProblem] = useState<UiProblem | null>(null);
  const [message, setMessage] = useState('');
  const createAttempt = useRef<{ body: string; key: string } | null>(null);
  useEffect(() => {
    const abort = new AbortController();
    api.client
      .GET('/accounts', {
        params: { query: { q: filter, cursor, limit: 25 } },
        signal: abort.signal,
      })
      .then(({ data }) => {
        if (!abort.signal.aborted && data) {
          setRows(data.items);
          setNext(data.next_cursor);
        }
      })
      .catch((error: unknown) => {
        if (!abort.signal.aborted) setProblem(problemOf(error, 'GET'));
      })
      .finally(() => {
        if (!abort.signal.aborted) setLoading(false);
      });
    return () => abort.abort();
  }, [api, filter, cursor, revision]);
  function refresh() {
    setLoading(true);
    setRevision((n) => n + 1);
  }
  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const values = new FormData(form);
    const body = {
      person_id: String(values.get('person_id')),
      login_id: String(values.get('login_id')),
    };
    const signature = JSON.stringify(body);
    if (createAttempt.current?.body !== signature)
      createAttempt.current = { body: signature, key: crypto.randomUUID() };
    setBusy(true);
    setProblem(null);
    setMessage('');
    try {
      const { data } = await api.client.POST('/accounts', {
        body,
        headers: { 'Idempotency-Key': createAttempt.current.key },
      });
      if (data) {
        setSelected(data.account);
        form.reset();
        setMessage('Đã tạo tài khoản. Dùng Đặt lại mật khẩu để lấy mật khẩu tạm đầu tiên.');
        refresh();
      }
      createAttempt.current = null;
    } catch (error) {
      setProblem(problemOf(error));
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="mx-auto max-w-7xl space-y-6 p-4 text-ink sm:p-8">
      <Link
        className="inline-block min-h-12 py-3 text-accent-strong underline decoration-1 underline-offset-4 hover:decoration-2"
        to="/"
      >
        ← Trang chủ
      </Link>
      <h1 className="text-4xl">Tài khoản và vai trò</h1>
      <ProblemNotice problem={problem} />
      {message && (
        <p role="status" className="rounded-control bg-accent-soft p-4">
          {message}
        </p>
      )}
      <section
        className="rounded-control border border-line bg-surface p-5"
        aria-labelledby="create-title"
      >
        <h2 id="create-title" className="mb-4 text-2xl">
          Tạo tài khoản
        </h2>
        <form onSubmit={create} className="grid gap-4 sm:grid-cols-3">
          <TextField
            label="Mã cá nhân"
            name="person_id"
            inputMode="numeric"
            pattern="[1-9][0-9]{0,18}"
            required
            disabled={busy}
            hint="Mã hồ sơ cá nhân cần gắn với tài khoản."
          />
          <TextField
            label="Tên đăng nhập"
            name="login_id"
            maxLength={100}
            required
            disabled={busy}
            autoComplete="off"
          />
          <Button type="submit" disabled={busy} className="self-end">
            {busy ? 'Đang lưu…' : 'Tạo tài khoản'}
          </Button>
        </form>
      </section>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        <section className="min-w-0 space-y-4" aria-labelledby="accounts-title">
          <h2 id="accounts-title" className="text-2xl">
            Danh sách tài khoản
          </h2>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const form = new FormData(e.currentTarget);
              setProblem(null);
              setLoading(true);
              setCursor(undefined);
              setFilter(String(form.get('q')));
              setRevision((n) => n + 1);
            }}
            className="flex items-end gap-3"
          >
            <TextField label="Tìm theo tên đăng nhập" name="q" maxLength={100} />
            <Button type="submit" variant="secondary">
              Tìm
            </Button>
          </form>
          {loading ? (
            <p role="status">Đang tải danh sách…</p>
          ) : rows.length === 0 ? (
            <p>Không có tài khoản phù hợp.</p>
          ) : (
            <ul className="space-y-2">
              {rows.map((row) => (
                <li key={row.id}>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setSelected(row);
                      setMessage('');
                    }}
                    className={`w-full break-words rounded-control border p-4 text-left hover:bg-accent-soft ${selected?.id === row.id ? 'border-accent-strong bg-accent-soft' : 'border-line bg-surface'}`}
                  >
                    <span className="block font-semibold">{row.login_id}</span>
                    <span className="text-sm">
                      #{row.id} · {STATUS[row.status]}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className="flex gap-3">
            {cursor && (
              <Button
                variant="secondary"
                disabled={loading}
                onClick={() => {
                  setCursor(undefined);
                  setLoading(true);
                }}
              >
                Về đầu
              </Button>
            )}
            {next && (
              <Button
                variant="secondary"
                disabled={loading}
                onClick={() => {
                  setCursor(next);
                  setLoading(true);
                }}
              >
                Trang tiếp
              </Button>
            )}
          </div>
        </section>
        {selected ? (
          <AccountEditor
            key={selected.id}
            initial={selected}
            ownId={ownId}
            api={api}
            onChange={refresh}
          />
        ) : (
          <p className="rounded-control border border-dashed border-line p-6">
            Chọn tài khoản để quản lý trạng thái và vai trò.
          </p>
        )}
      </div>
    </main>
  );
}

function AccountEditor({
  initial,
  ownId,
  api,
  onChange,
}: {
  initial: Account;
  ownId: string;
  api: AdminApi;
  onChange: () => void;
}) {
  const [account, setAccount] = useState(initial);
  const [roles, setRoles] = useState<Assignment[]>([]);
  const [cursor, setCursor] = useState<string>();
  const [next, setNext] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<UiProblem | null>(null);
  const [message, setMessage] = useState('');
  const [scope, setScope] = useState<Grant['scope']>('global');
  const [roleCode, setRoleCode] = useState<string>(ROLES[0][0]);
  const [temporary, setTemporary] = useState<string | null>(null);
  const grantAttempt = useRef<{ body: string; key: string } | null>(null);
  useEffect(() => {
    if (!temporary) return;
    const timer = setTimeout(() => setTemporary(null), 60_000);
    return () => clearTimeout(timer);
  }, [temporary]);
  useEffect(() => {
    const abort = new AbortController();
    api.client
      .GET('/accounts/{id}/roles', {
        params: { path: { id: account.id }, query: { limit: 25, cursor } },
        signal: abort.signal,
      })
      .then(({ data }) => {
        if (!abort.signal.aborted && data) {
          setRoles(data.items);
          setNext(data.next_cursor);
        }
      })
      .catch((error: unknown) => {
        if (!abort.signal.aborted) setProblem(problemOf(error, 'GET'));
      })
      .finally(() => {
        if (!abort.signal.aborted) setLoading(false);
      });
    return () => abort.abort();
  }, [api, account.id, cursor, revision]);
  async function patch(body: components['schemas']['PatchAccountDto']) {
    if (busy) return;
    if (!window.confirm('Thao tác này thu hồi mọi phiên của tài khoản. Tiếp tục?')) return;
    setBusy(true);
    setProblem(null);
    setTemporary(null);
    setMessage('');
    try {
      const { data } = await api.client.PATCH('/accounts/{id}', {
        params: { path: { id: account.id } },
        body,
      });
      if (data) {
        setAccount(data.account);
        setTemporary(data.temporary_password ?? null);
        setMessage('Đã lưu và thu hồi mọi phiên.');
        onChange();
      }
    } catch (error) {
      setProblem(problemOf(error, 'PATCH'));
    } finally {
      setBusy(false);
    }
  }
  async function grant(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const values = new FormData(form);
    const body: Grant = {
      role_code: String(values.get('role_code')) as Grant['role_code'],
      scope,
      valid_from: String(values.get('valid_from')),
      ...(values.get('valid_to') ? { valid_to: String(values.get('valid_to')) } : {}),
      ...(scope === 'building' ? { building_id: String(values.get('building_id')) } : {}),
      ...(scope === 'unit'
        ? {
            unit_id: String(values.get('unit_id')),
            ...(values.get('building_id')
              ? { building_id: String(values.get('building_id')) }
              : {}),
          }
        : {}),
    };
    const signature = JSON.stringify(body);
    if (grantAttempt.current?.body !== signature)
      grantAttempt.current = { body: signature, key: crypto.randomUUID() };
    setBusy(true);
    setProblem(null);
    setTemporary(null);
    setMessage('');
    try {
      await api.client.POST('/accounts/{id}/roles', {
        params: { path: { id: account.id } },
        body,
        headers: { 'Idempotency-Key': grantAttempt.current.key },
      });
      grantAttempt.current = null;
      setMessage('Đã gán vai trò và thu hồi mọi phiên.');
      setLoading(true);
      setRevision((n) => n + 1);
      form.reset();
      setScope('global');
    } catch (error) {
      setProblem(problemOf(error));
    } finally {
      setBusy(false);
    }
  }
  async function end(event: FormEvent<HTMLFormElement>, role: Assignment) {
    event.preventDefault();
    if (busy) return;
    const valid_to = String(new FormData(event.currentTarget).get('valid_to'));
    if (
      !window.confirm(
        `Vai trò còn hiệu lực hết ngày ${valid_to}; mọi phiên hiện tại sẽ bị thu hồi. Tiếp tục?`,
      )
    )
      return;
    setBusy(true);
    setProblem(null);
    setTemporary(null);
    try {
      await api.client.DELETE('/accounts/{id}/roles/{rid}', {
        params: { path: { id: account.id, rid: role.id } },
        body: { valid_to },
      });
      setMessage(`Đã đặt ngày cuối hiệu lực ${valid_to} và thu hồi mọi phiên.`);
      setLoading(true);
      setRevision((n) => n + 1);
    } catch (error) {
      setProblem(problemOf(error, 'DELETE'));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section
      className="min-w-0 space-y-5 rounded-control border border-line bg-surface p-5"
      aria-labelledby="account-title"
    >
      <h2 id="account-title" className="break-words text-2xl">
        {account.login_id}
      </h2>
      <p>
        #{account.id} · Cá nhân #{account.person_id} · {STATUS[account.status]}
      </p>
      <ProblemNotice problem={problem} />
      {message && <p role="status">{message}</p>}
      <div className="flex flex-wrap gap-3">
        <Button
          variant="secondary"
          disabled={busy || (account.id === ownId && account.status === 'active')}
          onClick={() => void patch({ status: account.status === 'active' ? 'locked' : 'active' })}
        >
          {account.status === 'active' ? 'Khóa tài khoản' : 'Mở khóa tài khoản'}
        </Button>
        <Button
          variant="danger"
          disabled={busy || account.id === ownId}
          onClick={() => void patch({ reset_password: true })}
        >
          Đặt lại mật khẩu
        </Button>
      </div>
      {account.id === ownId && (
        <p className="text-sm text-muted">
          Không khóa, đặt lại mật khẩu hoặc đổi vai trò của chính mình.
        </p>
      )}
      <h3 className="text-lg font-semibold">Vai trò và phạm vi</h3>
      <p className="text-sm text-muted">
        Ngày kết thúc vẫn còn hiệu lực trong cả ngày đó. Thay đổi vai trò thu hồi mọi phiên hiện
        tại.
      </p>
      {loading ? (
        <p role="status">Đang tải vai trò…</p>
      ) : roles.length === 0 ? (
        <p>Chưa có vai trò được gán.</p>
      ) : (
        <ul className="space-y-4">
          {roles.map((role) => (
            <li key={role.id} className="space-y-3 rounded-control border border-line p-4">
              <p className="font-semibold">
                {ROLES.find(([code]) => code === role.role_code)?.[1] ?? role.role_code}
              </p>
              <p>
                {role.scope === 'global'
                  ? 'Toàn dự án'
                  : role.scope === 'building'
                    ? `Tòa #${role.building_id}`
                    : `Căn #${role.unit_id}`}{' '}
                · {role.valid_from} → {role.valid_to ?? 'Chưa kết thúc'}
              </p>
              <form onSubmit={(e) => void end(e, role)} className="flex flex-wrap items-end gap-3">
                <TextField
                  label="Ngày cuối hiệu lực"
                  name="valid_to"
                  type="date"
                  required
                  min={role.valid_from}
                  max={role.valid_to ?? undefined}
                  disabled={busy}
                />
                <Button type="submit" variant="secondary" disabled={busy || account.id === ownId}>
                  Kết thúc gán
                </Button>
              </form>
            </li>
          ))}
        </ul>
      )}
      <div className="flex gap-3">
        {cursor && (
          <Button
            variant="secondary"
            disabled={busy}
            onClick={() => {
              setCursor(undefined);
              setLoading(true);
            }}
          >
            Về đầu vai trò
          </Button>
        )}
        {next && (
          <Button
            variant="secondary"
            disabled={busy}
            onClick={() => {
              setCursor(next);
              setLoading(true);
            }}
          >
            Vai trò tiếp
          </Button>
        )}
      </div>
      <form
        onSubmit={(e) => void grant(e)}
        className="grid gap-4 border-t border-line pt-5 sm:grid-cols-2"
      >
        <h3 className="text-lg font-semibold sm:col-span-2">Gán vai trò</h3>
        <SelectField
          label="Vai trò"
          name="role_code"
          value={roleCode}
          onChange={(e) => {
            setRoleCode(e.target.value);
            if (GLOBAL_ONLY.includes(e.target.value)) setScope('global');
          }}
          disabled={busy}
        >
          {ROLES.map(([code, label]) => (
            <option key={code} value={code}>
              {label}
            </option>
          ))}
        </SelectField>
        <SelectField
          label="Phạm vi"
          value={scope}
          onChange={(e) => setScope(e.target.value as Grant['scope'])}
          disabled={busy}
        >
          <option value="global">Toàn dự án</option>
          <option value="building" disabled={GLOBAL_ONLY.includes(roleCode)}>
            Theo tòa
          </option>
          <option value="unit" disabled={GLOBAL_ONLY.includes(roleCode)}>
            Theo căn
          </option>
        </SelectField>
        {scope !== 'global' && (
          <TextField
            label="Mã tòa"
            name="building_id"
            inputMode="numeric"
            pattern="[1-9][0-9]{0,18}"
            required={scope === 'building'}
            disabled={busy}
          />
        )}
        {scope === 'unit' && (
          <TextField
            label="Mã căn"
            name="unit_id"
            inputMode="numeric"
            pattern="[1-9][0-9]{0,18}"
            required
            disabled={busy}
          />
        )}
        <TextField label="Ngày bắt đầu" name="valid_from" type="date" required disabled={busy} />
        <TextField
          label="Ngày cuối hiệu lực (tùy chọn)"
          name="valid_to"
          type="date"
          disabled={busy}
        />
        <Button type="submit" disabled={busy || account.id === ownId}>
          Gán vai trò
        </Button>
      </form>
      <Dialog
        open={temporary !== null}
        title="Mật khẩu tạm — chỉ hiện một lần"
        onClose={() => setTemporary(null)}
      >
        <p className="mb-4">
          Tự ẩn sau một phút. Giao trực tiếp cho người dùng qua kênh an toàn; không chụp ảnh hoặc
          lưu trong hồ sơ.
        </p>
        <p className="mb-4">Người dùng phải đặt mật khẩu mới ngay lần đăng nhập đầu tiên.</p>
        <TextField label="Mật khẩu tạm" value={temporary ?? ''} readOnly autoComplete="off" />
        <Button className="mt-4" onClick={() => setTemporary(null)}>
          Đã ghi nhận, đóng
        </Button>
      </Dialog>
    </section>
  );
}
