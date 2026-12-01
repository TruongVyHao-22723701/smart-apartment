import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { ProblemNotice, problemOf, type UiProblem } from '../../app/problems';
import {
  Button,
  DataRegion,
  ImagePicker,
  ReasonDialog,
  SelectField,
  StatusBadge,
  TextArea,
  TextField,
  formatVietnamDate,
  type DataState,
} from '../../ui';
import type { createSessionApi } from '../auth/session-api';
import { ContractorPanel } from './ContractorPanel';
import {
  MAX_PHOTO,
  PRIORITY_LABEL,
  SCOPE_LABEL,
  STATUS_LABEL,
  STATUS_TONE,
  WO_LABEL,
  type Ticket,
  type TicketDetailData,
} from './labels';
import { uploadPhoto } from './upload';

type Api = ReturnType<typeof createSessionApi>;

export function TicketBadges({ ticket }: { ticket: Ticket }) {
  return (
    <span className="inline-flex flex-wrap gap-2">
      <StatusBadge tone={STATUS_TONE[ticket.status]}>{STATUS_LABEL[ticket.status]}</StatusBadge>
      {ticket.overdue && <StatusBadge tone="danger">Quá hạn</StatusBadge>}
    </span>
  );
}

const when = (v: string | null) => (v ? formatVietnamDate(v, true) : '—');
const idem = () => ({ 'Idempotency-Key': crypto.randomUUID() });

/**
 * One detail component for UF-R3 (resident), UF-H3 (Hành chính), UF-Y1 (Kỹ thuật), UF-B8/UF-B10 (BQL head).
 * Roles only choose which panels show; the API stays the authority and a refusal shows its problem.
 */
export function TicketDetail({
  api,
  id,
  roles,
  onChanged,
  now = () => Date.now(),
}: {
  api: Api;
  id: string;
  roles: string[];
  onChanged: () => void;
  now?: () => number;
}) {
  const can = (...wanted: string[]) => roles.some((r) => wanted.includes(r));
  const [ticket, setTicket] = useState<TicketDetailData | null>(null);
  const [state, setState] = useState<DataState>({ kind: 'loading' });
  const [problem, setProblem] = useState<UiProblem | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const [reopening, setReopening] = useState(false);

  useEffect(() => {
    const abort = new AbortController();
    setState({ kind: 'loading' });
    api.client
      .GET('/tickets/{id}', { params: { path: { id } }, signal: abort.signal })
      .then(({ data }) => {
        if (abort.signal.aborted) return;
        setTicket(data ?? null);
        setState(data ? { kind: 'ready' } : { kind: 'empty', message: 'Không tìm thấy phản ánh.' });
      })
      .catch((error: unknown) => {
        if (abort.signal.aborted) return;
        const p = problemOf(error, 'GET');
        setState({ kind: 'error', message: p.message, requestId: p.requestId });
      });
    return () => abort.abort();
  }, [api, id, revision]);

  const act = useCallback(
    async (label: string, work: () => Promise<unknown>): Promise<boolean> => {
      setBusy(true);
      setProblem(null);
      setMessage('');
      try {
        await work();
        setMessage(label);
        setRevision((n) => n + 1);
        onChanged();
        return true;
      } catch (error) {
        setProblem(problemOf(error, 'POST'));
        return false;
      } finally {
        setBusy(false);
      }
    },
    [onChanged],
  );
  const path = { path: { id } };

  const t = ticket;
  const status = t?.status;
  const resident = can('RESIDENT');
  const reopenOpen =
    !!t &&
    (status === 'pending_confirm' ||
      (status === 'closed' && !!t.reopen_until && Date.parse(t.reopen_until) > now()));

  return (
    <section aria-labelledby="tkt-detail-h" className="space-y-5">
      <h2 id="tkt-detail-h" className="text-xl font-semibold">
        Chi tiết phản ánh {t ? `#${t.id}` : ''}
      </h2>
      <ProblemNotice problem={problem} />
      {message && <p role="status">{message}</p>}
      <DataRegion state={state}>
        {t && status && (
          <div className="space-y-5">
            <div className="space-y-2 rounded-control border border-slate-300 bg-white p-4">
              <TicketBadges ticket={t} />
              <p className="whitespace-pre-wrap">{t.description}</p>
              <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
                <dt className="font-medium">Vị trí</dt>
                <dd>{t.location_text ?? '—'}</dd>
                <dt className="font-medium">Phạm vi</dt>
                <dd>{t.scope ? SCOPE_LABEL[t.scope] : 'Chưa phân loại'}</dd>
                <dt className="font-medium">Ưu tiên</dt>
                <dd>{t.priority ? PRIORITY_LABEL[t.priority] : '—'}</dd>
                <dt className="font-medium">Hạn xử lý</dt>
                <dd>{when(t.due_at)}</dd>
                {t.external_party && (
                  <>
                    <dt className="font-medium">Bên ngoài phụ trách</dt>
                    <dd>{t.external_party}</dd>
                  </>
                )}
                {t.waiting_reason && (
                  <>
                    <dt className="font-medium">Chờ vật tư</dt>
                    <dd>
                      {t.waiting_reason}
                      {t.waiting_until ? ` (dự kiến ${t.waiting_until})` : ''}
                    </dd>
                  </>
                )}
                {t.closed_reason && (
                  <>
                    <dt className="font-medium">Lý do đóng / hướng dẫn</dt>
                    <dd>{t.closed_reason}</dd>
                  </>
                )}
              </dl>
              {t.attachment_file_ids.length > 0 && (
                <ul className="flex flex-wrap gap-3">
                  {t.attachment_file_ids.map((f, i) => (
                    <li key={f}>
                      <a
                        className="inline-block min-h-12 py-3 text-teal-800 underline"
                        href={`/api/v1/files/${f}`}
                        target="_blank"
                        rel="noreferrer"
                      >
                        Ảnh đính kèm {i + 1}
                      </a>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div>
              <h3 className="font-semibold">Tiến trình</h3>
              <ol aria-label="Lịch sử trạng thái" className="mt-2 space-y-1">
                {t.history.map((h, i) => (
                  <li key={`${h.at}-${i}`} className="text-sm">
                    {formatVietnamDate(h.at, true)} · {STATUS_LABEL[h.to_status]}
                    {h.reason ? ` — ${h.reason}` : ''}
                  </li>
                ))}
              </ol>
              {t.work_orders.length > 0 && (
                <ul aria-label="Phiếu công việc" className="mt-3 space-y-1 text-sm">
                  {t.work_orders.map((w) => (
                    <li key={w.id}>
                      Phiếu #{w.id}: {WO_LABEL[w.status]}
                      {w.result ? ` — ${w.result}` : ''}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {resident && (status === 'pending_confirm' || reopenOpen) && (
              <div className="flex flex-wrap gap-3">
                {status === 'pending_confirm' && (
                  <Button
                    disabled={busy}
                    onClick={() =>
                      void act('Đã xác nhận hoàn tất', () =>
                        api.client.POST('/tickets/{id}/confirm', {
                          params: path,
                          headers: idem(),
                        }),
                      )
                    }
                  >
                    Xác nhận hoàn tất
                  </Button>
                )}
                {reopenOpen && (
                  <Button variant="secondary" disabled={busy} onClick={() => setReopening(true)}>
                    Chưa đạt
                  </Button>
                )}
              </div>
            )}
            <ReasonDialog
              open={reopening}
              title="Chưa đạt: nêu lý do mở lại"
              pending={busy}
              error={problem?.message}
              onClose={() => setReopening(false)}
              onConfirm={(reason) =>
                void act('Đã gửi yêu cầu mở lại', () =>
                  api.client.POST('/tickets/{id}/reopen', {
                    params: path,
                    body: { reason },
                    headers: idem(),
                  }),
                ).then((ok) => ok && setReopening(false))
              }
            />

            {can('ADMIN_CSKH') && ['new', 'triaged', 'reopened'].includes(status) && (
              <TriagePanel api={api} ticket={t} busy={busy} act={act} />
            )}
            {can('ADMIN_CSKH') && ['triaged', 'reopened'].includes(status) && (
              <AssignPanel api={api} ticket={t} busy={busy} act={act} />
            )}
            {can('ADMIN_CSKH') && ['new', 'triaged'].includes(status) && (
              <MergePanel api={api} ticket={t} busy={busy} act={act} />
            )}
            {can('BQL_HEAD') && ['triaged', 'assigned'].includes(status) && (
              <Button
                variant="secondary"
                disabled={busy}
                onClick={() =>
                  void act('Đã duyệt phân công', () =>
                    api.client.POST('/tickets/{id}/assign-approve', {
                      params: path,
                      headers: idem(),
                    }),
                  )
                }
              >
                Duyệt phân công
              </Button>
            )}
            {can('BQL_HEAD') && status === 'in_progress' && (
              <HandoverPanel api={api} ticket={t} busy={busy} act={act} />
            )}
            {can('BQL_HEAD') && status !== 'new' && (
              <ContractorPanel api={api} ticket={t} busy={busy} act={act} />
            )}
            {can('TECH') && ['assigned', 'in_progress', 'waiting_material'].includes(status) && (
              <ProgressPanel api={api} ticket={t} busy={busy} act={act} />
            )}
          </div>
        )}
      </DataRegion>
    </section>
  );
}

type Act = (label: string, work: () => Promise<unknown>) => Promise<boolean>;
interface PanelProps {
  api: Api;
  ticket: TicketDetailData;
  busy: boolean;
  act: Act;
}

function TriagePanel({ api, ticket, busy, act }: PanelProps) {
  const [scope, setScope] = useState<string>(ticket.scope ?? '');
  const [priority, setPriority] = useState<string>(ticket.priority ?? '');
  const [category, setCategory] = useState(ticket.category ?? '');
  const [guidance, setGuidance] = useState('');
  const [spam, setSpam] = useState(false);
  const [missing, setMissing] = useState(false);
  const needsGuidance = scope === 'outside' || spam;
  function submit(e: FormEvent) {
    e.preventDefault();
    if (!scope || (needsGuidance && !guidance.trim())) {
      setMissing(true);
      return;
    }
    setMissing(false);
    void act(needsGuidance ? 'Đã đóng kèm hướng dẫn' : 'Đã tiếp nhận', () =>
      api.client.PATCH('/tickets/{id}', {
        params: { path: { id: ticket.id } },
        body: {
          scope: scope as 'internal',
          ...(priority ? { priority: priority as 'normal' } : {}),
          ...(category.trim() ? { category: category.trim() } : {}),
          ...(needsGuidance ? { guidance: guidance.trim() } : {}),
          ...(spam ? { spam: true } : {}),
        },
        headers: { 'If-Match': String(ticket.row_version), ...idem() },
      }),
    );
  }
  return (
    <form onSubmit={submit} className="space-y-3 rounded-control border border-slate-300 p-4">
      <h3 className="font-semibold">Tiếp nhận và phân loại</h3>
      <SelectField label="Phạm vi" value={scope} onChange={(e) => setScope(e.target.value)}>
        <option value="">Chọn phạm vi</option>
        {Object.entries(SCOPE_LABEL).map(([k, v]) => (
          <option key={k} value={k}>
            {v}
          </option>
        ))}
      </SelectField>
      <SelectField label="Ưu tiên" value={priority} onChange={(e) => setPriority(e.target.value)}>
        <option value="">Giữ mức hiện tại</option>
        {Object.entries(PRIORITY_LABEL).map(([k, v]) => (
          <option key={k} value={k}>
            {v}
          </option>
        ))}
      </SelectField>
      <TextField
        label="Nhóm sự cố"
        value={category}
        maxLength={40}
        onChange={(e) => setCategory(e.target.value)}
      />
      <label className="flex min-h-12 items-center gap-3">
        <input
          type="checkbox"
          className="size-6"
          checked={spam}
          onChange={(e) => setSpam(e.target.checked)}
        />
        Đánh dấu spam hoặc phản ánh giả
      </label>
      {needsGuidance && (
        <TextArea
          label="Hướng dẫn gửi cư dân"
          value={guidance}
          maxLength={1000}
          onChange={(e) => setGuidance(e.target.value)}
          error={missing && !guidance.trim() ? 'Cần nhập hướng dẫn trước khi đóng' : undefined}
        />
      )}
      {missing && !scope && <p className="font-medium text-red-800">Vui lòng chọn phạm vi.</p>}
      <Button type="submit" disabled={busy}>
        {needsGuidance ? 'Đóng kèm hướng dẫn' : 'Lưu phân loại'}
      </Button>
    </form>
  );
}

function AssignPanel({ api, ticket, busy, act }: PanelProps) {
  const [mode, setMode] = useState<'tech' | 'external'>('tech');
  const [assignee, setAssignee] = useState('');
  const [external, setExternal] = useState('');
  const [empty, setEmpty] = useState(false);
  function submit(e: FormEvent) {
    e.preventDefault();
    const value = (mode === 'tech' ? assignee : external).trim();
    if (!value) {
      setEmpty(true);
      return;
    }
    setEmpty(false);
    void act('Đã phân công', () =>
      api.client.POST('/tickets/{id}/assign', {
        params: { path: { id: ticket.id } },
        body: mode === 'tech' ? { assignee_id: value } : { external_party: value },
        headers: idem(),
      }),
    );
  }
  return (
    <form onSubmit={submit} className="space-y-3 rounded-control border border-slate-300 p-4">
      <h3 className="font-semibold">Phân công</h3>
      <SelectField
        label="Giao cho"
        value={mode}
        onChange={(e) => setMode(e.target.value as 'tech' | 'external')}
      >
        <option value="tech">Nhân viên Kỹ thuật</option>
        <option value="external">Bên ngoài (nhà thầu, đội chủ đầu tư)</option>
      </SelectField>
      {mode === 'tech' ? (
        <TextField
          label="Mã tài khoản Kỹ thuật"
          hint="Chưa có danh sách nhân viên: nhập mã số tài khoản."
          inputMode="numeric"
          value={assignee}
          onChange={(e) => setAssignee(e.target.value)}
          error={empty ? 'Vui lòng nhập mã tài khoản' : undefined}
        />
      ) : (
        <TextField
          label="Người hoặc đơn vị phụ trách"
          maxLength={300}
          value={external}
          onChange={(e) => setExternal(e.target.value)}
          error={empty ? 'Vui lòng nhập đơn vị phụ trách' : undefined}
        />
      )}
      <Button type="submit" disabled={busy}>
        Phân công
      </Button>
    </form>
  );
}

function MergePanel({ api, ticket, busy, act }: PanelProps) {
  const [parent, setParent] = useState('');
  function submit(e: FormEvent) {
    e.preventDefault();
    if (!/^\d{1,18}$/.test(parent.trim())) return;
    void act('Đã gộp vào phản ánh gốc', () =>
      api.client.POST('/tickets/{id}/merge', {
        params: { path: { id: ticket.id } },
        body: { parent_ticket_id: parent.trim() },
        headers: idem(),
      }),
    );
  }
  return (
    <form onSubmit={submit} className="space-y-3 rounded-control border border-slate-300 p-4">
      <h3 className="font-semibold">Gộp phản ánh trùng</h3>
      <TextField
        label="Mã phản ánh gốc"
        inputMode="numeric"
        value={parent}
        onChange={(e) => setParent(e.target.value)}
      />
      <Button type="submit" variant="secondary" disabled={busy || !parent.trim()}>
        Gộp
      </Button>
    </form>
  );
}

function HandoverPanel({ api, ticket, busy, act }: PanelProps) {
  const [note, setNote] = useState('');
  const check = (passed: boolean) =>
    void act(passed ? 'Đã kiểm tra đạt, chuyển chờ xác nhận' : 'Đã trả lại làm lại', () =>
      api.client.POST('/tickets/{id}/handover-check', {
        params: { path: { id: ticket.id } },
        body: { passed, ...(note.trim() ? { note: note.trim() } : {}) },
        headers: idem(),
      }),
    );
  return (
    <div className="space-y-3 rounded-control border border-slate-300 p-4">
      <h3 className="font-semibold">Kiểm tra bàn giao</h3>
      <TextArea label="Ghi chú" value={note} onChange={(e) => setNote(e.target.value)} />
      <div className="flex flex-wrap gap-3">
        <Button disabled={busy} onClick={() => check(true)}>
          Đạt
        </Button>
        <Button variant="danger" disabled={busy} onClick={() => check(false)}>
          Không đạt, trả lại
        </Button>
      </div>
    </div>
  );
}

function ProgressPanel({ api, ticket, busy, act }: PanelProps) {
  const [reason, setReason] = useState('');
  const [until, setUntil] = useState('');
  const [result, setResult] = useState('');
  const [before, setBefore] = useState<File | null>(null);
  const [after, setAfter] = useState<File | null>(null);
  const [missing, setMissing] = useState('');
  const status = ticket.status;
  const send = (
    label: string,
    action: 'start' | 'wait_material' | 'resume' | 'done',
    extra: Record<string, string> = {},
  ) =>
    act(label, () =>
      api.client.POST('/tickets/{id}/progress', {
        params: { path: { id: ticket.id } },
        body: { action, ...extra },
        headers: idem(),
      }),
    );
  function wait() {
    if (!reason.trim()) {
      setMissing('Vui lòng nhập lý do chờ vật tư.');
      return;
    }
    setMissing('');
    void send('Đã chuyển sang chờ vật tư', 'wait_material', {
      waiting_reason: reason.trim(),
      ...(until ? { waiting_until: until } : {}),
    });
  }
  function done(e: FormEvent) {
    e.preventDefault();
    if (!before || !after) {
      setMissing('Cần ảnh trước và ảnh sau khi hoàn tất.');
      return;
    }
    setMissing('');
    void act('Đã báo hoàn tất', async () => {
      const b = await uploadPhoto(api, before, 'wo_photo', ticket.building_id);
      const a = await uploadPhoto(api, after, 'wo_photo', ticket.building_id);
      await api.client.POST('/tickets/{id}/progress', {
        params: { path: { id: ticket.id } },
        body: {
          action: 'done',
          before_file_id: b,
          after_file_id: a,
          ...(result.trim() ? { result: result.trim() } : {}),
        },
        headers: idem(),
      });
    });
  }
  return (
    <div className="space-y-4 rounded-control border border-slate-300 p-4">
      <h3 className="font-semibold">Cập nhật tiến độ</h3>
      {missing && (
        <p role="alert" className="font-medium text-red-800">
          {missing}
        </p>
      )}
      {status === 'assigned' && (
        <Button disabled={busy} onClick={() => void send('Đã bắt đầu xử lý', 'start')}>
          Bắt đầu xử lý
        </Button>
      )}
      {status === 'waiting_material' && (
        <Button disabled={busy} onClick={() => void send('Đã tiếp tục xử lý', 'resume')}>
          Đã có vật tư, tiếp tục
        </Button>
      )}
      {status === 'in_progress' && (
        <>
          <div className="space-y-3">
            <TextField
              label="Lý do chờ vật tư"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
            <TextField
              label="Ngày dự kiến có vật tư"
              type="date"
              value={until}
              onChange={(e) => setUntil(e.target.value)}
            />
            <Button variant="secondary" disabled={busy} onClick={wait}>
              Chờ vật tư
            </Button>
          </div>
          <form onSubmit={done} className="space-y-3">
            <ImagePicker label="Ảnh trước khi sửa" maxBytes={MAX_PHOTO} onChange={setBefore} />
            <ImagePicker label="Ảnh sau khi sửa" maxBytes={MAX_PHOTO} onChange={setAfter} />
            <TextArea
              label="Kết quả xử lý"
              value={result}
              maxLength={2000}
              onChange={(e) => setResult(e.target.value)}
            />
            <Button type="submit" disabled={busy}>
              Báo hoàn tất
            </Button>
          </form>
        </>
      )}
    </div>
  );
}
