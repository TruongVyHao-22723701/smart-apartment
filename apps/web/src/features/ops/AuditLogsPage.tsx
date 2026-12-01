import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { ProblemNotice, problemOf, type UiProblem } from '../../app/problems';
import {
  Button,
  DataRegion,
  DataTable,
  Dialog,
  LoadMore,
  TextArea,
  TextField,
  formatVietnamDate,
} from '../../ui';
import {
  createOpsApi,
  type AuditEntry,
  type AuditPage,
  type AuditQuery,
  type OpsApi,
} from './ops-api';
import { OpsGate, OpsLayout, type OpsAccess } from './shared';

export function AuditLogsPage() {
  return (
    <OpsGate area="logs">
      {(user, access) => <AuditLogs key={JSON.stringify(user)} access={access} />}
    </OpsGate>
  );
}

function AuditLogs({ access }: { access: OpsAccess }) {
  const api = useMemo(createOpsApi, []);
  const [request, setRequest] = useState<{ query: AuditQuery; revision: number }>({
    query: { limit: 25 },
    revision: 0,
  });
  const [data, setData] = useState<AuditPage | null>(null);
  const [loading, setLoading] = useState(true);
  const [problem, setProblem] = useState<UiProblem | null>(null);
  const [selected, setSelected] = useState<AuditEntry | null>(null);
  const [message, setMessage] = useState('');
  const full = access.auditFull && data?.summary == null;
  useEffect(() => {
    const controller = new AbortController();
    api
      .logs(request.query, controller.signal)
      .then((page) => {
        if (controller.signal.aborted) return;
        setData((old) =>
          request.query.cursor && page.summary === null && old?.summary === null
            ? {
                ...page,
                items: [
                  ...old.items,
                  ...page.items.filter((item) => !old.items.some((r) => r.id === item.id)),
                ],
              }
            : page,
        );
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setProblem(problemOf(error, 'GET'));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [api, request]);
  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const query: AuditQuery = { limit: 25 };
    for (const key of [
      'building_id',
      'action',
      'object_type',
      ...(full ? ['actor_user_id', 'object_id', 'from', 'to'] : []),
    ] as const) {
      const value = String(values.get(key) ?? '').trim();
      if (value) Object.assign(query, { [key]: value });
    }
    if (query.from && query.to && query.from > query.to) {
      setProblem({ message: 'Từ ngày phải trước hoặc bằng đến ngày.' });
      return;
    }
    setLoading(true);
    setProblem(null);
    setData(null);
    setMessage('');
    setRequest((old) => ({ query, revision: old.revision + 1 }));
  }
  const summary = data?.summary;
  const empty =
    summary !== null && summary !== undefined ? summary.length === 0 : !data?.items.length;
  function retry() {
    setLoading(true);
    setProblem(null);
    setRequest((old) => ({ ...old, revision: old.revision + 1 }));
  }
  return (
    <OpsLayout title="Nhật ký thao tác" access={access}>
      <p className="text-muted">
        Nhật ký chỉ đọc. Sai sót được bổ sung bằng bản ghi đính chính liên kết; bản gốc được giữ
        nguyên.
      </p>
      {!access.auditFull && (
        <p>
          Chỉ xem số lượng theo hành động và loại đối tượng; không tra cứu cá nhân, đối tượng cụ thể
          hoặc ngày.
        </p>
      )}
      <form onSubmit={search} className="grid items-end gap-4 sm:grid-cols-3">
        <TextField
          label="Mã tòa"
          name="building_id"
          inputMode="numeric"
          pattern="[1-9][0-9]{0,18}"
        />
        <TextField label="Hành động" name="action" maxLength={60} />
        <TextField label="Loại đối tượng" name="object_type" maxLength={40} />
        {full && (
          <>
            <TextField
              label="Mã người thao tác"
              name="actor_user_id"
              inputMode="numeric"
              pattern="[1-9][0-9]{0,18}"
            />
            <TextField
              label="Mã đối tượng"
              name="object_id"
              inputMode="numeric"
              pattern="[1-9][0-9]{0,18}"
            />
            <TextField label="Từ ngày (giờ Việt Nam)" name="from" type="date" />
            <TextField label="Đến ngày (giờ Việt Nam)" name="to" type="date" />
          </>
        )}
        <Button type="submit">Tra cứu</Button>
      </form>
      <p className="text-muted">Để trống mã tòa để tra cứu toàn bộ phạm vi được cấp.</p>
      {message && <p role="status">{message}</p>}
      <ProblemNotice
        problem={data && (!data.next_cursor || empty || data.summary !== null) ? problem : null}
      />
      <DataRegion
        state={
          !data && loading
            ? { kind: 'loading' }
            : !data && problem
              ? { kind: 'error', ...problem, onRetry: retry }
              : empty
                ? { kind: 'empty', message: 'Không có nhật ký phù hợp. Hãy đổi điều kiện tra cứu.' }
                : { kind: 'ready' }
        }
      >
        {summary != null ? (
          <DataTable
            caption="Nhật ký tổng hợp"
            rows={summary}
            rowKey={(r) => `${r.action}:${r.object_type}`}
            columns={[
              { key: 'action', header: 'Hành động', render: (r) => r.action },
              { key: 'object_type', header: 'Loại đối tượng', render: (r) => r.object_type },
              {
                key: 'count',
                header: 'Số bản ghi',
                render: (r) => r.count.toLocaleString('vi-VN'),
              },
            ]}
          />
        ) : (
          data && (
            <>
              <DataTable
                caption="Nhật ký trong phạm vi được cấp"
                rows={data.items}
                rowKey={(r) => r.id}
                columns={[
                  { key: 'id', header: 'Bản ghi', render: (r) => `#${r.id}` },
                  {
                    key: 'occurred_at',
                    header: 'Thời điểm (Việt Nam)',
                    render: (r) => formatVietnamDate(r.occurred_at, true),
                  },
                  {
                    key: 'actor',
                    header: 'Người thao tác',
                    render: (r) => (r.actor_user_id ? `#${r.actor_user_id}` : 'Hệ thống'),
                  },
                  { key: 'action', header: 'Hành động', render: (r) => r.action },
                  {
                    key: 'object',
                    header: 'Đối tượng',
                    render: (r) => `${r.object_type} ${r.object_id ? `#${r.object_id}` : ''}`,
                  },
                  {
                    key: 'building',
                    header: 'Tòa',
                    render: (r) => (r.building_id ? `#${r.building_id}` : 'Toàn dự án'),
                  },
                  {
                    key: 'detail',
                    header: 'Chi tiết',
                    render: (r) => (
                      <details>
                        <summary className="min-h-12 cursor-pointer py-3 text-brand-700">
                          Xem #{r.id}
                        </summary>
                        <div className="min-w-48 space-y-3">
                          <p>Lý do: {r.reason ?? '—'}</p>
                          <p>
                            Đính chính cho: {r.corrects_audit_id ? `#${r.corrects_audit_id}` : '—'}
                          </p>
                          <p>
                            Bản đính chính:{' '}
                            {r.corrected_by.length
                              ? r.corrected_by.map((id) => `#${id}`).join(', ')
                              : 'Chưa có'}
                          </p>
                          <p>Giá trị trước</p>
                          <pre className="max-w-lg whitespace-pre-wrap break-all">
                            {JSON.stringify(r.before, null, 2)}
                          </pre>
                          <p>Giá trị sau</p>
                          <pre className="max-w-lg whitespace-pre-wrap break-all">
                            {JSON.stringify(r.after, null, 2)}
                          </pre>
                        </div>
                      </details>
                    ),
                  },
                  ...(access.correct && full
                    ? [
                        {
                          key: 'correct',
                          header: 'Đính chính',
                          render: (r: AuditEntry) =>
                            r.corrects_audit_id === null ? (
                              <Button
                                variant="secondary"
                                onClick={() => {
                                  setSelected(r);
                                  setMessage('');
                                }}
                              >
                                Đính chính #{r.id}
                              </Button>
                            ) : (
                              <span>Đính chính bản gốc #{r.corrects_audit_id}</span>
                            ),
                        },
                      ]
                    : []),
                ]}
              />
              <LoadMore
                nextCursor={data.next_cursor}
                loading={loading}
                error={
                  data.next_cursor && problem
                    ? `${problem.message}${problem.requestId ? ` Mã hỗ trợ: ${problem.requestId}` : ''}`
                    : undefined
                }
                onLoad={(cursor) => {
                  setLoading(true);
                  setProblem(null);
                  setRequest((old) => ({
                    query: { ...old.query, cursor },
                    revision: old.revision + 1,
                  }));
                }}
              />
            </>
          )
        )}
      </DataRegion>
      {selected && (
        <Correction
          key={selected.id}
          entry={selected}
          api={api}
          onClose={() => setSelected(null)}
          onSaved={(id) => {
            setData(
              (old) =>
                old && {
                  ...old,
                  items: old.items.map((row) =>
                    row.id === selected.id
                      ? { ...row, corrected_by: [...row.corrected_by, id] }
                      : row,
                  ),
                },
            );
            setMessage(
              `Đã thêm bản đính chính #${id} cho bản gốc #${selected.id}. Tra cứu lại để xem bản ghi mới.`,
            );
            setSelected(null);
          }}
        />
      )}
    </OpsLayout>
  );
}

function Correction({
  entry,
  api,
  onClose,
  onSaved,
}: {
  entry: AuditEntry;
  api: OpsApi;
  onClose: () => void;
  onSaved: (id: string) => void;
}) {
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const [pending, setPending] = useState(false);
  const [missing, setMissing] = useState(false);
  const [problem, setProblem] = useState<UiProblem | null>(null);
  const lock = useRef(false);
  const reasonInput = useRef<HTMLFormElement>(null);
  const attempt = useRef<{ signature: string; key: string } | null>(null);
  async function save(event: FormEvent) {
    event.preventDefault();
    if (lock.current) return;
    if (!reason.trim()) {
      setMissing(true);
      reasonInput.current?.querySelector('textarea')?.focus();
      return;
    }
    if (reason.trim().length > 500 || note.trim().length > 1000) {
      setProblem({ message: 'Lý do tối đa 500 ký tự; nội dung đúng tối đa 1.000 ký tự.' });
      return;
    }
    const body = { reason: reason.trim(), ...(note.trim() ? { note: note.trim() } : {}) };
    const signature = JSON.stringify(body);
    if (attempt.current?.signature !== signature)
      attempt.current = { signature, key: crypto.randomUUID() };
    lock.current = true;
    setPending(true);
    setProblem(null);
    try {
      const correction = await api.correct(entry.id, body, attempt.current.key);
      onSaved(correction.id);
    } catch (error) {
      setProblem(problemOf(error));
    } finally {
      lock.current = false;
      setPending(false);
    }
  }
  return (
    <Dialog open title={`Đính chính nhật ký #${entry.id}`} busy={pending} onClose={onClose}>
      <form
        ref={reasonInput}
        onSubmit={(event) => void save(event)}
        noValidate
        className="space-y-4"
      >
        <p>Thêm bản ghi liên kết mới. Không nhập dữ liệu cá nhân vào nội dung đính chính.</p>
        <TextArea
          label="Lý do (bắt buộc)"
          required
          maxLength={500}
          value={reason}
          disabled={pending}
          error={missing ? 'Vui lòng nhập lý do.' : undefined}
          onChange={(e) => {
            setReason(e.target.value);
            setMissing(false);
          }}
        />
        <TextArea
          label="Nội dung đúng"
          maxLength={1000}
          value={note}
          disabled={pending}
          onChange={(e) => setNote(e.target.value)}
        />
        <ProblemNotice problem={problem} />
        <div className="flex flex-wrap gap-3">
          <Button variant="secondary" onClick={onClose} disabled={pending}>
            Quay lại
          </Button>
          <Button type="submit" disabled={pending}>
            {pending ? 'Đang gửi…' : 'Thêm bản đính chính'}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
