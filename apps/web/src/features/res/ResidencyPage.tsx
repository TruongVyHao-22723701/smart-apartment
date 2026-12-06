import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import type { components } from '../../api/schema';
import { ApiProblem, ProblemNotice, problemOf, type UiProblem } from '../../app/problems';
import { Button, DataTable, Dialog, SelectField, StatusBadge, TextArea, TextField } from '../../ui';
import { useSession } from '../auth/session';
import {
  PageData,
  STATUS,
  TYPES,
  day,
  usePage,
  usePersonNames,
  useResApi,
  useUnitCodes,
  type Person,
  type Residency,
  type Unit,
} from './shared';
import { PersonPicker } from './PersonPicker';

type Tab = 'units' | 'people' | 'pending';
type Editor =
  | { kind: 'unit'; row?: Unit }
  | { kind: 'person'; row?: Person }
  | { kind: 'residency' }
  | { kind: 'end' | 'note' | 'reject' | 'approve' | 'account'; row: Residency };
const field = (form: FormData, key: string) => String(form.get(key) ?? '').trim();
const optional = (form: FormData, key: string) => field(form, key) || undefined;
/** LC-01: a login id from the unit code and the person id, e.g. `a-1203.45`; the BQL head may change it. */
const suggestLogin = (unitCode: string, personId: string) =>
  `${unitCode}.${personId}`
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, '')
    .slice(0, 50);

/** HC-01…05 / BL-13. UI choices only; the API enforces the actual assignment and maker/checker. */
export function ResidencyPage() {
  const { user } = useSession();
  const api = useResApi();
  const hc = user?.roles.some((r) => r.role_code === 'ADMIN_CSKH');
  const approver = user?.roles.some((r) => r.role_code === 'BQL_HEAD');
  // LC-01: only the BQL head of the relation's building issues the resident account (the API re-checks).
  const headOf = (buildingId: string) =>
    user?.roles.some(
      (r) => r.role_code === 'BQL_HEAD' && (r.scope === 'global' || r.building_id === buildingId),
    ) ?? false;
  // The temporary password lives only in this state, is shown once and is dropped when the dialog closes.
  const [issued, setIssued] = useState<{ login_id: string; temporary_password: string }>();
  const [tab, setTab] = useState<Tab>(hc ? 'units' : 'pending');
  const [filters, setFilters] = useState({ building: '', floor: '', q: '' });
  const [chosen, setChosen] = useState<Unit>();
  const detailHeading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (chosen) detailHeading.current?.focus();
  }, [chosen]);
  const [editor, setEditor] = useState<Editor>();
  const [busy, setBusy] = useState(false);
  // New-relation form: the person typed or picked, and the relation the new one replaces (D-183).
  const [formPerson, setFormPerson] = useState('');
  const [replaceId, setReplaceId] = useState('');
  const [uncertain, setUncertain] = useState(false);
  const [problem, setProblem] = useState<UiProblem | null>(null);
  const [notice, setNotice] = useState('');
  const keys = useRef(new Map<string, string>());
  // A saved change may rename a person: names are then read again.
  const [saves, setSaves] = useState(0);
  const buildings = usePage<components['schemas']['BuildingDto']>(
    useCallback(
      async (_cursor, signal) => {
        if (!hc && !approver) return { items: [], next_cursor: null };
        const { data } = await api.GET('/buildings', { signal });
        if (!data) throw new Error('Missing buildings');
        return { ...data, next_cursor: null };
      },
      [api, hc, approver],
    ),
  );
  const units = usePage<Unit>(
    useCallback(
      async (cursor, signal) => {
        if (!hc && !approver) return { items: [], next_cursor: null };
        const { data } = await api.GET('/units', {
          params: {
            query: {
              building_id: filters.building || undefined,
              floor: filters.floor === '' ? undefined : Number(filters.floor),
              cursor,
            },
          },
          signal,
        });
        if (!data) throw new Error('Missing units');
        return data;
      },
      [api, hc, approver, filters.building, filters.floor],
    ),
  );
  const people = usePage<Person>(
    useCallback(
      async (cursor, signal) => {
        if (tab !== 'people' || !hc) return { items: [], next_cursor: null };
        const { data } = await api.GET('/persons', {
          params: { query: { q: filters.q || undefined, cursor } },
          signal,
        });
        if (!data) throw new Error('Missing people');
        return data;
      },
      [api, tab, hc, filters.q],
    ),
  );
  const residencies = usePage<Residency>(
    useCallback(
      async (cursor, signal) => {
        if ((!hc && !approver) || (tab !== 'pending' && !chosen))
          return { items: [], next_cursor: null };
        const { data } = await api.GET('/residencies', {
          params: {
            query: {
              unit_id: tab === 'pending' ? undefined : chosen?.id,
              building_id: filters.building || undefined,
              status: tab === 'pending' ? 'pending' : undefined,
              cursor,
            },
          },
          signal,
        });
        if (!data) throw new Error('Missing residencies');
        return data;
      },
      [api, hc, approver, tab, chosen, filters.building],
    ),
  );
  // QA-08: names and unit codes through the reads both roles already hold (`person.read`,
  // `unit.read`); a row the server does not answer for keeps its number.
  const personNames = usePersonNames(
    api,
    `${user?.id}:${saves}`,
    residencies.rows.map((r) => r.person_id),
  );
  const unitCodes = useUnitCodes(
    api,
    residencies.rows.map((r) => r.unit_id),
  );
  const personLabel = (id: string) => {
    const name = personNames.get(id);
    return name ? `${name} (#${id})` : `#${id}`;
  };
  const unitLabel = (id: string) => unitCodes.get(id) ?? `#${id}`;
  const sameUnitRelations =
    editor?.kind === 'residency' && formPerson && chosen
      ? residencies.rows.filter(
          (r) =>
            r.unit_id === chosen.id &&
            r.person_id === formPerson &&
            (r.status === 'active' || r.status === 'pending'),
        )
      : [];
  if (!hc && !approver)
    return (
      <main className="p-6">
        <h1>Không có quyền quản lý cư trú</h1>
        <Link
          to="/"
          className="kicker inline-flex min-h-12 items-center underline-offset-4 hover:underline"
        >
          Về trang chủ
        </Link>
      </main>
    );
  function open(value: Editor) {
    setIssued(undefined);
    setProblem(null);
    setNotice('');
    setUncertain(false);
    setFormPerson('');
    setReplaceId('');
    setEditor(value);
  }
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!editor || busy || uncertain) return;
    const f = new FormData(e.currentTarget);
    setBusy(true);
    setProblem(null);
    setNotice('');
    const headers = (path: string, body: unknown) => {
      const signature = JSON.stringify([path, body]);
      const key = keys.current.get(signature) ?? crypto.randomUUID();
      keys.current.set(signature, key);
      return { 'Idempotency-Key': key };
    };
    try {
      if (editor.kind === 'unit') {
        const body = {
          code: field(f, 'code'),
          floor: Number(field(f, 'floor')),
          area_m2_x100: field(f, 'area') ? Math.round(Number(field(f, 'area')) * 100) : null,
          area_type: (optional(f, 'area_type') ??
            null) as components['schemas']['CreateUnitDto']['area_type'],
          occupancy_status: field(f, 'occupancy_status') as Unit['occupancy_status'],
        };
        if (editor.row)
          await api.PATCH('/units/{id}', { params: { path: { id: editor.row.id } }, body });
        else {
          const create = { ...body, building_id: field(f, 'building_id') };
          await api.POST('/units', { body: create, headers: headers('/units', create) });
        }
      } else if (editor.kind === 'person') {
        const body = {
          full_name: field(f, 'full_name'),
          phone: field(f, 'phone') || null,
          email: field(f, 'email') || null,
          birth_date: field(f, 'birth_date') || null,
          gender: (field(f, 'gender') || null) as Person['gender'],
          hometown: field(f, 'hometown') || null,
          // Blank keeps the stored number; the API never returns it in clear (masked only).
          ...(field(f, 'national_id') ? { national_id: field(f, 'national_id') } : {}),
        };
        if (editor.row)
          await api.PATCH('/persons/{id}', { params: { path: { id: editor.row.id } }, body });
        else await api.POST('/persons', { body, headers: headers('/persons', body) });
      } else if (editor.kind === 'residency') {
        const body = {
          person_id: field(f, 'person_id'),
          unit_id: chosen!.id,
          type: field(f, 'type') as Residency['type'],
          valid_from: field(f, 'valid_from'),
          valid_to: optional(f, 'valid_to'),
          co_ownership_note: optional(f, 'co_ownership_note'),
          replaces_residency_id: optional(f, 'replaces_residency_id'),
        };
        await api.POST('/residencies', { body, headers: headers('/residencies', body) });
      } else {
        const params = { path: { id: editor.row.id } };
        if (editor.kind === 'account') {
          const { data } = await api.POST('/residencies/{id}/account', {
            params,
            body: { login_id: field(f, 'login_id') },
          });
          if (!data) throw new Error('Missing account response');
          // Keep the dialog open: the BQL head reads the password out once, then closes it.
          setIssued({ login_id: data.login_id, temporary_password: data.temporary_password });
          residencies.reload();
          return;
        }
        if (editor.kind === 'note')
          await api.PATCH('/residencies/{id}/tenancy-note', {
            params,
            body: { note: field(f, 'note') },
          });
        else if (editor.kind === 'approve')
          await api.POST('/residencies/{id}/approve', {
            params,
            headers: headers(`approve/${editor.row.id}`, {}),
          });
        else if (editor.kind === 'reject') {
          const body = { reason: field(f, 'reason') };
          await api.POST('/residencies/{id}/reject', {
            params,
            body,
            headers: headers(`reject/${editor.row.id}`, body),
          });
        } else {
          const body = {
            valid_to: field(f, 'valid_to'),
            retro_end_reason: optional(f, 'reason'),
            debt_reason: optional(f, 'debt_reason'),
          };
          await api.POST('/residencies/{id}/end', {
            params,
            body,
            headers: headers(`end/${editor.row.id}`, body),
          });
        }
      }
      setEditor(undefined);
      keys.current.clear();
      setNotice('Máy chủ đã lưu thay đổi.');
      setSaves((n) => n + 1);
      units.reload();
      people.reload();
      residencies.reload();
    } catch (error) {
      setProblem(problemOf(error));
      setUncertain(!(error instanceof ApiProblem) || error.status >= 500);
    } finally {
      setBusy(false);
    }
  }
  const relationTable = (
    <DataTable
      caption={tab === 'pending' ? 'Quan hệ chờ duyệt' : 'Quan hệ của căn'}
      rows={residencies.rows}
      rowKey={(r) => r.id}
      columns={[
        {
          key: 'who',
          header: 'Cá nhân / căn',
          render: (r) => (
            <span>
              {personLabel(r.person_id)} / {unitLabel(r.unit_id)}
            </span>
          ),
        },
        { key: 'type', header: 'Loại', render: (r) => TYPES[r.type] },
        {
          key: 'date',
          header: 'Hiệu lực',
          render: (r) => (
            <span>
              {day(r.valid_from)} → {day(r.valid_to)}
            </span>
          ),
        },
        {
          key: 'state',
          header: 'Trạng thái',
          render: (r) => (
            <>
              <StatusBadge
                tone={
                  r.status === 'pending'
                    ? 'warning'
                    : r.status === 'rejected'
                      ? 'danger'
                      : 'neutral'
                }
              >
                {STATUS[r.status]}
              </StatusBadge>
              <p>
                Người lập: #{r.created_by ?? '—'} · Người duyệt: #{r.approved_by ?? '—'}
              </p>
              {r.tenancy_registration_note && <p>Tạm trú: {r.tenancy_registration_note}</p>}
              {r.reject_reason && <p>Lý do từ chối: {r.reject_reason}</p>}
            </>
          ),
        },
        {
          key: 'actions',
          header: 'Thao tác',
          render: (r) => (
            <div className="flex flex-wrap gap-2">
              {approver && r.status === 'pending' && (
                <>
                  <Button
                    disabled={r.created_by === user?.id}
                    onClick={() => open({ kind: 'approve', row: r })}
                  >
                    Duyệt #{r.id}
                  </Button>
                  <Button
                    variant="secondary"
                    disabled={r.created_by === user?.id}
                    onClick={() => open({ kind: 'reject', row: r })}
                  >
                    Từ chối #{r.id}
                  </Button>
                  {r.created_by === user?.id && <p>Cần người khác duyệt.</p>}
                </>
              )}
              {r.status === 'active' && headOf(r.building_id) && (
                <Button onClick={() => open({ kind: 'account', row: r })}>
                  Cấp tài khoản #{r.id}
                </Button>
              )}
              {/* residency.end: ADMIN_CSKH and BQL_HEAD (grants.ts). */}
              {(hc || approver) && r.status === 'active' && (
                <Button variant="secondary" onClick={() => open({ kind: 'end', row: r })}>
                  Kết thúc #{r.id}
                </Button>
              )}
              {hc && r.type === 'tenant' && r.status !== 'ended' && r.status !== 'rejected' && (
                <Button variant="secondary" onClick={() => open({ kind: 'note', row: r })}>
                  Ghi tạm trú #{r.id}
                </Button>
              )}
            </div>
          ),
        },
      ]}
    />
  );
  return (
    <main className="mx-auto max-w-7xl space-y-6 p-6 text-ink">
      <Link
        className="kicker inline-flex min-h-12 items-center underline-offset-4 hover:underline"
        to="/"
      >
        Về trang chủ
      </Link>
      <h1 className="text-4xl">Hồ sơ căn và cư trú</h1>
      <nav aria-label="Hồ sơ cư trú" className="flex flex-wrap gap-3">
        {(['units', 'people', 'pending'] as const)
          .filter((t) => hc || t !== 'people')
          .map((t) => (
            <Button
              key={t}
              variant={tab === t ? 'primary' : 'secondary'}
              aria-current={tab === t ? 'page' : undefined}
              onClick={() => {
                setTab(t);
                setChosen(undefined);
              }}
            >
              {{ units: 'Căn hộ', people: 'Cá nhân', pending: 'Chờ duyệt' }[t]}
            </Button>
          ))}
      </nav>
      <p role="status">{notice}</p>
      {buildings.problem && (
        <>
          <ProblemNotice problem={buildings.problem} />
          <Button variant="secondary" onClick={buildings.reload}>
            Tải lại danh sách tòa
          </Button>
        </>
      )}
      <form
        className="flex flex-wrap items-end gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          setChosen(undefined);
          setFilters({
            building: field(f, 'building'),
            floor: field(f, 'floor'),
            q: field(f, 'q'),
          });
        }}
      >
        {tab === 'people' ? (
          <TextField label="Tìm họ tên" name="q" maxLength={100} />
        ) : (
          <>
            <SelectField label="Tòa" name="building" disabled={buildings.loading}>
              <option value="">Tất cả tòa trong phạm vi</option>
              {buildings.rows.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </SelectField>
            <TextField label="Tầng" name="floor" type="number" min={-5} max={200} />
          </>
        )}
        <Button variant="secondary" type="submit">
          Lọc
        </Button>
      </form>
      {tab === 'units' && (
        <>
          {hc && <Button onClick={() => open({ kind: 'unit' })}>Tạo căn</Button>}
          <PageData page={units}>
            <DataTable
              caption="Danh sách căn"
              rows={units.rows}
              rowKey={(r) => r.id}
              columns={[
                {
                  key: 'code',
                  header: 'Căn',
                  render: (r) => (
                    <Button variant="secondary" onClick={() => setChosen(r)}>
                      {r.code}
                    </Button>
                  ),
                },
                {
                  key: 'floor',
                  header: 'Tòa / tầng',
                  render: (r) => `${r.building_id} / ${r.floor}`,
                },
                {
                  key: 'area',
                  header: 'Diện tích / loại',
                  render: (r) =>
                    `${r.area_m2_x100 === null ? 'Chưa có' : r.area_m2_x100 / 100 + ' m²'} · ${r.area_type === 'thong_thuy' ? 'Thông thủy' : r.area_type === 'tim_tuong' ? 'Tim tường' : 'Chưa có loại'}`,
                },
                {
                  key: 'state',
                  header: 'Sử dụng',
                  render: (r) =>
                    ({ vacant: 'Trống', occupied: 'Đang ở', renovating: 'Đang sửa chữa' })[
                      r.occupancy_status
                    ],
                },
                {
                  key: 'edit',
                  header: 'Thao tác',
                  render: (r) =>
                    hc && (
                      <Button variant="secondary" onClick={() => open({ kind: 'unit', row: r })}>
                        Sửa {r.code}
                      </Button>
                    ),
                },
              ]}
            />
          </PageData>
          {chosen && (
            <section key={chosen.id} className="space-y-4 border-t border-line pt-6">
              <h2 ref={detailHeading} tabIndex={-1} className="text-3xl">
                Hồ sơ căn {chosen.code}
              </h2>
              {hc && (
                <Button onClick={() => open({ kind: 'residency' })}>Tạo quan hệ cư trú</Button>
              )}
              <PageData page={residencies}>{relationTable}</PageData>
            </section>
          )}
        </>
      )}
      {tab === 'people' && (
        <>
          <Button onClick={() => open({ kind: 'person' })}>Tạo cá nhân</Button>
          <PageData page={people}>
            <DataTable
              caption="Cá nhân — trường theo quyền máy chủ"
              rows={people.rows}
              rowKey={(r) => r.id}
              columns={[
                { key: 'name', header: 'Mã / Họ tên', render: (r) => `#${r.id} · ${r.full_name}` },
                {
                  key: 'contact',
                  header: 'Liên hệ',
                  render: (r) => (
                    <>
                      {r.phone ?? 'Không hiển thị SĐT'}
                      <br />
                      {r.email ?? 'Không hiển thị email'}
                    </>
                  ),
                },
                {
                  key: 'edit',
                  header: 'Thao tác',
                  render: (r) => (
                    <Button variant="secondary" onClick={() => open({ kind: 'person', row: r })}>
                      Sửa #{r.id}
                    </Button>
                  ),
                },
              ]}
            />
          </PageData>
        </>
      )}
      {tab === 'pending' && <PageData page={residencies}>{relationTable}</PageData>}
      <Dialog
        open={!!editor}
        title={
          editor
            ? {
                unit: 'Hồ sơ căn',
                person: 'Hồ sơ cá nhân',
                residency: 'Tạo quan hệ — chờ duyệt',
                end: 'Kết thúc quan hệ',
                note: 'Hướng dẫn / xác nhận tạm trú',
                reject: 'Từ chối quan hệ',
                approve: 'Duyệt quan hệ',
                account: 'Cấp tài khoản cư dân',
              }[editor.kind]
            : ''
        }
        onClose={() => {
          if (!busy) {
            setEditor(undefined);
            setIssued(undefined);
            setProblem(null);
          }
        }}
        busy={busy}
      >
        <form
          key={editor ? `${editor.kind}/${'row' in editor ? editor.row?.id : ''}` : 'closed'}
          onSubmit={save}
          className="space-y-4"
        >
          <ProblemNotice problem={problem} />
          {uncertain && (
            <p role="status">
              Chưa rõ kết quả. Đóng hộp thoại và tải lại danh sách để đối chiếu trước khi thao tác
              tiếp.
            </p>
          )}
          {editor?.kind === 'unit' && (
            <>
              <SelectField
                label="Tòa"
                name="building_id"
                defaultValue={editor.row?.building_id}
                disabled={busy || !!editor.row || buildings.loading}
                required
              >
                <option value="">Chọn tòa</option>
                {buildings.rows.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </SelectField>
              <TextField
                label="Mã căn"
                name="code"
                defaultValue={editor.row?.code}
                required
                pattern="[A-Za-z0-9][A-Za-z0-9.-]{0,19}"
                disabled={busy}
              />
              <TextField
                label="Tầng"
                name="floor"
                type="number"
                min={-5}
                max={200}
                defaultValue={editor.row?.floor}
                required
                disabled={busy}
              />
              <TextField
                label="Diện tích (m²)"
                name="area"
                type="number"
                min={0.01}
                max={1000000}
                step="0.01"
                defaultValue={editor.row?.area_m2_x100 ? editor.row.area_m2_x100 / 100 : ''}
                disabled={busy}
              />
              <SelectField
                label="Loại diện tích"
                name="area_type"
                defaultValue={editor.row?.area_type ?? ''}
                disabled={busy}
              >
                <option value="">Chưa có</option>
                <option value="thong_thuy">Thông thủy</option>
                <option value="tim_tuong">Tim tường</option>
              </SelectField>
              <SelectField
                label="Tình trạng sử dụng"
                name="occupancy_status"
                defaultValue={editor.row?.occupancy_status ?? 'vacant'}
                disabled={busy}
              >
                <option value="vacant">Trống</option>
                <option value="occupied">Đang ở</option>
                <option value="renovating">Đang sửa chữa</option>
              </SelectField>
            </>
          )}
          {editor?.kind === 'person' && (
            <>
              <TextField
                label="Họ tên"
                name="full_name"
                required
                maxLength={200}
                defaultValue={editor.row?.full_name}
                disabled={busy}
              />
              <TextField
                label="Số điện thoại"
                name="phone"
                type="tel"
                defaultValue={editor.row?.phone ?? ''}
                disabled={busy}
              />
              <TextField
                label="Email"
                name="email"
                type="email"
                maxLength={200}
                defaultValue={editor.row?.email ?? ''}
                disabled={busy}
              />
              <TextField
                label="Ngày sinh"
                name="birth_date"
                type="date"
                defaultValue={editor.row?.birth_date ?? ''}
                disabled={busy}
              />
              <SelectField
                label="Giới tính"
                name="gender"
                defaultValue={editor.row?.gender ?? ''}
                disabled={busy}
              >
                <option value="">Chưa ghi</option>
                <option value="male">Nam</option>
                <option value="female">Nữ</option>
                <option value="other">Khác</option>
              </SelectField>
              <TextField
                label="Số định danh (12 chữ số)"
                name="national_id"
                inputMode="numeric"
                pattern="[0-9]{12}"
                maxLength={12}
                hint={
                  editor.row?.national_id_masked
                    ? `Đang lưu ${editor.row.national_id_masked}; để trống nếu không đổi. Chỉ dùng dữ liệu tổng hợp.`
                    : 'Chỉ dùng dữ liệu tổng hợp.'
                }
                disabled={busy}
              />
              <TextField
                label="Quê quán"
                name="hometown"
                maxLength={200}
                defaultValue={editor.row?.hometown ?? ''}
                disabled={busy}
              />
            </>
          )}
          {editor?.kind === 'residency' && (
            <>
              <p>Căn {chosen?.code}</p>
              <PersonPicker api={api} disabled={busy} onChange={setFormPerson} />
              {sameUnitRelations.length > 0 && (
                <div role="alert" className="space-y-2">
                  {sameUnitRelations.map((r) => (
                    <p key={r.id}>
                      Người này đang là {TYPES[r.type].toLowerCase()} của căn (#{r.id},{' '}
                      {r.status === 'active' ? 'đang hiệu lực' : 'đang chờ duyệt'}).{' '}
                      {r.status === 'active' ? (
                        <Button
                          variant="secondary"
                          disabled={busy}
                          onClick={() => setReplaceId(replaceId === r.id ? '' : r.id)}
                        >
                          {replaceId === r.id
                            ? `Bỏ thay quan hệ #${r.id}`
                            : `Thay quan hệ #${r.id}`}
                        </Button>
                      ) : (
                        'Hãy duyệt hoặc từ chối quan hệ này trước khi tạo quan hệ mới.'
                      )}
                    </p>
                  ))}
                </div>
              )}
              <SelectField label="Loại quan hệ" name="type" disabled={busy}>
                {Object.entries(TYPES).map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </SelectField>
              <TextField label="Từ ngày" name="valid_from" type="date" required disabled={busy} />
              <TextField label="Đến hết ngày" name="valid_to" type="date" disabled={busy} />
              <TextArea
                label="Ghi chú đồng sở hữu"
                name="co_ownership_note"
                maxLength={500}
                disabled={busy}
              />
              <TextField
                label="Mã quan hệ được thay thế (nếu có)"
                name="replaces_residency_id"
                pattern="[0-9]{1,18}"
                value={replaceId}
                onChange={(e) => setReplaceId(e.target.value)}
                hint="Đổi loại (thuê → chủ...) phải thay quan hệ cũ: khi duyệt, quan hệ cũ kết thúc vào ngày trước ngày bắt đầu mới."
                disabled={busy}
              />
            </>
          )}
          {editor?.kind === 'end' && (
            <>
              <TextField
                label="Đến hết ngày"
                name="valid_to"
                type="date"
                min={editor.row.valid_from}
                required
                disabled={busy}
              />
              <TextArea
                label="Lý do hồi tố"
                name="reason"
                maxLength={500}
                hint="Bắt buộc khi ngày kết thúc đã qua; máy chủ kiểm theo giờ Việt Nam."
                disabled={busy}
              />
              <TextArea
                label="Lý do khi căn còn công nợ"
                name="debt_reason"
                maxLength={500}
                hint="Bắt buộc khi căn còn nợ: máy chủ báo số nợ còn lại. Nợ vẫn thuộc căn, không xóa."
                disabled={busy}
              />
              <p>
                Giữ lịch sử; quyền hết từ 00:00 ngày sau ngày kết thúc. Không tự sửa phí đã phát
                hành.
              </p>
            </>
          )}
          {editor?.kind === 'reject' && (
            <>
              <p>
                Quan hệ #{editor.row.id}: {personLabel(editor.row.person_id)}, căn{' '}
                {unitLabel(editor.row.unit_id)}.
              </p>
              <TextArea
                label="Lý do từ chối"
                name="reason"
                required
                maxLength={500}
                disabled={busy}
              />
            </>
          )}
          {editor?.kind === 'note' && (
            <>
              <TextArea
                label="Nội dung tạm trú"
                name="note"
                required
                maxLength={500}
                defaultValue={editor.row.tenancy_registration_note ?? ''}
                disabled={busy}
              />
              <p>Ghi chú trong phạm vi BQL, không thay thế đăng ký nhà nước.</p>
            </>
          )}
          {editor?.kind === 'account' && !issued && (
            <>
              <p>
                Quan hệ #{editor.row.id}: {personLabel(editor.row.person_id)}, căn{' '}
                {unitLabel(editor.row.unit_id)}. Tài khoản mang vai trò cư dân theo quan hệ cư trú;
                hết quan hệ thì hết quyền.
              </p>
              <TextField
                label="Tên đăng nhập"
                name="login_id"
                required
                pattern="[A-Za-z0-9._\-]{3,50}"
                defaultValue={suggestLogin(unitLabel(editor.row.unit_id), editor.row.person_id)}
                hint="3–50 ký tự: chữ, số, dấu chấm, gạch dưới, gạch ngang."
                disabled={busy}
              />
            </>
          )}
          {editor?.kind === 'account' && issued && (
            <div role="status" className="space-y-2 border border-line p-4">
              <p className="font-semibold">Đã cấp tài khoản. Mật khẩu tạm chỉ hiện lần này.</p>
              <p>
                Tên đăng nhập: <code className="text-lg">{issued.login_id}</code>
              </p>
              <p>
                Mật khẩu tạm:{' '}
                <code className="text-lg tracking-wider">{issued.temporary_password}</code>
              </p>
              <p className="text-muted">
                Đưa cho cư dân tại quầy. Lần đăng nhập đầu hệ thống buộc đổi mật khẩu. Đóng hộp
                thoại là mất mật khẩu này; nếu lỡ, nhờ quản trị viên đặt lại.
              </p>
            </div>
          )}
          {editor?.kind === 'approve' && (
            <p>
              Xác nhận duyệt quan hệ #{editor.row.id}, cá nhân {personLabel(editor.row.person_id)},
              căn {unitLabel(editor.row.unit_id)}, {day(editor.row.valid_from)} →{' '}
              {day(editor.row.valid_to)}. Người lập #{editor.row.created_by} phải khác người duyệt.
            </p>
          )}
          <div className="flex gap-3">
            {!issued && (
              <Button type="submit" disabled={busy || uncertain}>
                {busy ? 'Đang gửi…' : 'Xác nhận'}
              </Button>
            )}
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => {
                setEditor(undefined);
                setIssued(undefined);
                setProblem(null);
                units.reload();
                people.reload();
                residencies.reload();
              }}
            >
              Đóng
            </Button>
          </div>
        </form>
      </Dialog>
    </main>
  );
}
