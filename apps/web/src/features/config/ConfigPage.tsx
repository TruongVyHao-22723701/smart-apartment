import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import type { components } from '../../api/schema';
import { ProblemNotice, problemOf, type UiProblem } from '../../app/problems';
import { Button, SelectField, TextField } from '../../ui';
import { useSession } from '../auth/session';
import { createSessionApi } from '../auth/session-api';

type Value = components['schemas']['ConfigValueItemDto'];
type Request = components['schemas']['ChangeRequestDto'];
type FeeType = components['schemas']['FeeTypeDto'];
type NewRequest = components['schemas']['CreateChangeRequestDto'];

const TYPES = ['int', 'decimal', 'bool', 'text', 'duration'] as const;
const BASIS = [
  ['contract', 'Hợp đồng'],
  ['conference_resolution', 'Nghị quyết hội nghị'],
  ['tariff_decision', 'Quyết định giá'],
  ['other', 'Khác'],
] as const;
const STATUS: Record<string, string> = {
  pending: 'Chờ duyệt',
  approved: 'Đã duyệt',
  rejected: 'Từ chối',
  cancelled: 'Đã hủy',
};
const CATEGORY: Record<string, string> = {
  money: 'Tiền',
  deadline: 'Hạn',
  resident_rights: 'Quyền cư dân',
  technical: 'Kỹ thuật',
  unclassified: 'Chưa phân loại',
};

/**
 * KE-12 / BL-12 / QT-04 / QT-05 (UF-K6, UF-B6, UF-Q2): effective configuration, proposals and the
 * approval step. The API is the authority; the screen only shows the actions the roles may try.
 * Water tier sets are shown read-only here (proposed through the API).
 */
export function ConfigPage() {
  const { user } = useSession();
  const roles = user?.roles.map((r) => r.role_code) ?? [];
  const canPropose = roles.includes('ACCOUNTANT') || roles.includes('SYSADMIN');
  const canApprove = roles.includes('BQL_HEAD');
  const canRead = canPropose || canApprove || roles.includes('BQT_REP');
  if (!user || !canRead) {
    return (
      <main className="p-6">
        <h1 className="text-4xl">Không có quyền xem cấu hình</h1>
        <Link
          to="/"
          className="kicker inline-flex min-h-12 items-center underline-offset-4 hover:underline"
        >
          Về trang chủ
        </Link>
      </main>
    );
  }
  return (
    <Config
      key={user.id}
      canPropose={canPropose}
      canApprove={canApprove}
      isAdmin={roles.includes('SYSADMIN')}
    />
  );
}

function Config({
  canPropose,
  canApprove,
  isAdmin,
}: {
  canPropose: boolean;
  canApprove: boolean;
  isAdmin: boolean;
}) {
  const api = useMemo(() => createSessionApi(() => window.location.assign('/login')), []);
  const [values, setValues] = useState<Value[]>([]);
  const [requests, setRequests] = useState<Request[]>([]);
  const [feeTypes, setFeeTypes] = useState<FeeType[]>([]);
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [problem, setProblem] = useState<UiProblem | null>(null);
  const [message, setMessage] = useState('');
  const [reason, setReason] = useState('');
  const attempt = useRef<{ body: string; key: string } | null>(null);

  useEffect(() => {
    const abort = new AbortController();
    const signal = abort.signal;
    Promise.all([
      api.client.GET('/config/values', { signal }),
      api.client.GET('/config/change-requests', { params: { query: { limit: 50 } }, signal }),
      isAdmin || canPropose ? api.client.GET('/fee-types', { signal }) : Promise.resolve(undefined),
    ])
      .then(([v, r, f]) => {
        if (signal.aborted) return;
        setValues(v.data?.items ?? []);
        setRequests(r.data?.items ?? []);
        setFeeTypes(f?.data?.items ?? []);
      })
      .catch((error: unknown) => {
        if (!signal.aborted) setProblem(problemOf(error, 'GET'));
      })
      .finally(() => {
        if (!signal.aborted) setLoading(false);
      });
    return () => abort.abort();
  }, [api, canPropose, isAdmin, revision]);
  const refresh = () => {
    setLoading(true);
    setRevision((n) => n + 1);
  };

  async function propose(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const f = new FormData(form);
    const basis = String(f.get('basis_type') ?? '');
    const body: NewRequest = {
      param_key: String(f.get('param_key')).trim(),
      value_type: String(f.get('value_type')) as NewRequest['value_type'],
      value_text: String(f.get('value_text')).trim(),
      effective_from: String(f.get('effective_from')),
      ...(basis ? { basis_type: basis as NonNullable<NewRequest['basis_type']> } : {}),
    };
    const signature = JSON.stringify(body);
    if (attempt.current?.body !== signature)
      attempt.current = { body: signature, key: crypto.randomUUID() };
    setBusy(true);
    setProblem(null);
    setMessage('');
    try {
      const { data } = await api.client.POST('/config/change-requests', {
        body,
        headers: { 'Idempotency-Key': attempt.current.key },
      });
      if (data) {
        form.reset();
        setMessage(
          data.request
            ? 'Đã gửi đề nghị, chờ Trưởng BQL duyệt. Giá trị cũ vẫn áp dụng cho đến ngày hiệu lực.'
            : 'Đã ghi giá trị kỹ thuật (có ghi nhật ký).',
        );
        refresh();
      }
      attempt.current = null;
    } catch (error) {
      setProblem(problemOf(error));
    } finally {
      setBusy(false);
    }
  }

  async function decide(id: string, decision: 'approved' | 'rejected') {
    if (busy) return;
    setBusy(true);
    setProblem(null);
    setMessage('');
    try {
      const { data } = await api.client.POST('/config/change-requests/{id}/approve', {
        params: { path: { id } },
        body: { decision, ...(reason.trim() ? { reason: reason.trim() } : {}) },
        headers: { 'Idempotency-Key': crypto.randomUUID() },
      });
      if (data) {
        setReason('');
        setMessage(decision === 'approved' ? 'Đã duyệt đề nghị.' : 'Đã từ chối đề nghị.');
        refresh();
      }
    } catch (error) {
      setProblem(problemOf(error));
    } finally {
      setBusy(false);
    }
  }

  async function toggleFee(fee: FeeType) {
    if (busy) return;
    setBusy(true);
    setProblem(null);
    try {
      await api.client.PATCH('/fee-types/{id}', {
        params: { path: { id: fee.id } },
        body: { enabled: !fee.enabled },
      });
      refresh();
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
      <h1 className="text-4xl">Cấu hình và đề nghị thay đổi</h1>
      <ProblemNotice problem={problem} />
      {message && (
        <p role="status" className="rounded-control bg-accent-soft p-4">
          {message}
        </p>
      )}
      {loading && <p role="status">Đang tải…</p>}

      <section
        className="rounded-control border border-line bg-surface p-5"
        aria-labelledby="values"
      >
        <h2 id="values" className="mb-4 text-2xl">
          Giá trị đang hiệu lực
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr>
                <th scope="col">Khóa</th>
                <th scope="col">Nhóm</th>
                <th scope="col">Giá trị</th>
                <th scope="col">Hiệu lực từ</th>
              </tr>
            </thead>
            <tbody>
              {values.map((v) => (
                <tr key={`${v.param_key}-${v.building_id ?? 'all'}`}>
                  <td className="py-1 pr-4 font-mono">{v.param_key}</td>
                  <td className="pr-4">{CATEGORY[v.category] ?? v.category}</td>
                  <td className="pr-4">{v.value_text}</td>
                  <td>{v.effective_from}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {canPropose && (
        <section
          className="rounded-control border border-line bg-surface p-5"
          aria-labelledby="propose"
        >
          <h2 id="propose" className="mb-4 text-2xl">
            Đề nghị thay đổi
          </h2>
          <p className="mb-4 text-sm">
            Khóa tiền, hạn và quyền cư dân cần Trưởng BQL duyệt; ngày hiệu lực không lùi về quá khứ.
            Khóa kỹ thuật chỉ Quản trị hệ thống đổi, có ghi nhật ký.
          </p>
          <form onSubmit={propose} className="grid gap-4 sm:grid-cols-3">
            <TextField
              label="Khóa"
              name="param_key"
              list="known-keys"
              required
              disabled={busy}
              maxLength={80}
            />
            <datalist id="known-keys">
              {values.map((v) => (
                <option key={v.param_key} value={v.param_key} />
              ))}
            </datalist>
            <TextField label="Giá trị" name="value_text" required disabled={busy} maxLength={500} />
            <SelectField label="Kiểu" name="value_type" defaultValue="int" disabled={busy}>
              {TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </SelectField>
            <TextField
              label="Hiệu lực từ"
              name="effective_from"
              type="date"
              required
              disabled={busy}
            />
            <SelectField
              label="Căn cứ (bắt buộc với khóa tiền)"
              name="basis_type"
              defaultValue=""
              disabled={busy}
            >
              <option value="">— không —</option>
              {BASIS.map(([v, label]) => (
                <option key={v} value={v}>
                  {label}
                </option>
              ))}
            </SelectField>
            <div className="flex items-end">
              <Button type="submit" disabled={busy}>
                Gửi đề nghị
              </Button>
            </div>
          </form>
        </section>
      )}

      <section className="rounded-control border border-line bg-surface p-5" aria-labelledby="reqs">
        <h2 id="reqs" className="mb-4 text-2xl">
          Đề nghị
        </h2>
        {canApprove && (
          <TextField
            label="Lý do (bắt buộc khi từ chối)"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            maxLength={1000}
          />
        )}
        <ul className="mt-4 space-y-3">
          {requests.map((r) => (
            <li key={r.id} className="rounded-control border border-line p-3">
              <p className="font-mono">{r.param_key}</p>
              <p>
                {r.value_text ?? `${r.tiers.length} bậc nước`} · hiệu lực {r.effective_from} ·{' '}
                {STATUS[r.status] ?? r.status}
              </p>
              {canApprove && r.status === 'pending' && (
                <div className="mt-2 flex gap-3">
                  <Button disabled={busy} onClick={() => decide(r.id, 'approved')}>
                    Duyệt
                  </Button>
                  <Button
                    variant="danger"
                    disabled={busy || !reason.trim()}
                    onClick={() => decide(r.id, 'rejected')}
                  >
                    Từ chối
                  </Button>
                </div>
              )}
            </li>
          ))}
          {requests.length === 0 && !loading && <li>Chưa có đề nghị.</li>}
        </ul>
      </section>

      {(isAdmin || canPropose) && feeTypes.length > 0 && (
        <section
          className="rounded-control border border-line bg-surface p-5"
          aria-labelledby="fees"
        >
          <h2 id="fees" className="mb-4 text-2xl">
            Loại phí
          </h2>
          <ul className="space-y-2">
            {feeTypes.map((f) => (
              <li key={f.id} className="flex items-center justify-between gap-3">
                <span>
                  {f.name} — {f.enabled ? 'đang bật' : 'đang tắt'}
                </span>
                {isAdmin && (
                  <Button variant="secondary" disabled={busy} onClick={() => toggleFee(f)}>
                    {f.enabled ? 'Tắt' : 'Bật'}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}
