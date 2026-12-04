import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { ProblemNotice, problemOf, type UiProblem } from '../../app/problems';
import {
  Button,
  DataRegion,
  ImagePicker,
  StatusBadge,
  TextArea,
  TextField,
  formatVietnamDate,
  type DataState,
} from '../../ui';
import type { createSessionApi } from '../auth/session-api';
import {
  MAX_DOC,
  MAX_PHOTO,
  TASK_LABEL,
  TASK_TONE,
  WO_LABEL,
  idem,
  type WorkOrder,
} from './labels';
import { uploadFile } from './upload';

type Api = ReturnType<typeof createSessionApi>;

/** UF-Y5 (Kỹ thuật: checklist), UF-B10 (BQL: confirm, contractor record). */
export function WorkOrderDetail({
  api,
  id,
  roles,
  onChanged,
}: {
  api: Api;
  id: string;
  roles: string[];
  onChanged?: () => void;
}) {
  const [wo, setWo] = useState<WorkOrder | null>(null);
  const [state, setState] = useState<DataState>({ kind: 'loading' });
  const [revision, setRevision] = useState(0);
  const [problem, setProblem] = useState<UiProblem | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const reload = useCallback(() => setRevision((n) => n + 1), []);
  const tech = roles.includes('TECH');
  const head = roles.includes('BQL_HEAD');
  // `ticket.read` is for the desk and the BQL head. A Kỹ thuật reads only tickets assigned to them, and the
  // one a failed item opens is not assigned yet (404), so they get its number as plain text.
  const readsTickets = head || roles.includes('ADMIN_CSKH');

  useEffect(() => {
    let active = true;
    api.client
      .GET('/work-orders/{id}', { params: { path: { id } } })
      .then(({ data }) => {
        if (!active) return;
        setWo(data ?? null);
        setState(
          data ? { kind: 'ready' } : { kind: 'empty', message: 'Không tìm thấy công việc.' },
        );
      })
      .catch((error: unknown) => {
        if (!active) return;
        const p = problemOf(error, 'GET');
        setState({ kind: 'error', message: p.message, requestId: p.requestId, onRetry: reload });
      });
    return () => {
      active = false;
    };
  }, [api, id, revision, reload]);

  async function confirm() {
    if (busy) return;
    setBusy(true);
    setProblem(null);
    setNotice('');
    try {
      const { data } = await api.client.POST('/work-orders/{id}/confirm', {
        params: { path: { id } },
        headers: idem(),
      });
      if (data) setWo(data);
      setNotice('Đã xác nhận hoàn tất công việc.');
      onChanged?.();
    } catch (error) {
      setProblem(problemOf(error, 'POST'));
    } finally {
      setBusy(false);
    }
  }

  const submitted = wo?.status === 'submitted';
  // D-081: the checklist opens only once the equipment code was scanned (`assigned → in_progress`).
  const toScan = tech && wo?.status === 'assigned';
  const filling = tech && wo?.status === 'in_progress';
  return (
    <section
      aria-labelledby="wo-h"
      className="space-y-4 rounded-control border border-line bg-surface p-4"
    >
      <h2 id="wo-h" className="text-2xl">
        Công việc bảo trì #{id}
      </h2>
      <Link
        to="/maintenance"
        className="inline-block min-h-12 py-3 text-accent-strong underline decoration-1 underline-offset-4 hover:decoration-2"
      >
        Về danh sách việc bảo trì
      </Link>
      <ProblemNotice problem={problem} />
      {notice && <p role="status">{notice}</p>}
      <DataRegion state={state}>
        {wo && (
          <div className="space-y-4">
            <p className="flex flex-wrap items-center gap-2">
              <strong>
                {wo.task.asset_code} · {wo.task.asset_name}
              </strong>
              <StatusBadge>{WO_LABEL[wo.status]}</StatusBadge>
              <StatusBadge tone={TASK_TONE[wo.task.status]}>
                {TASK_LABEL[wo.task.status]}
              </StatusBadge>
            </p>
            <p>
              Hạn: {wo.task.due_date.split('-').reverse().join('/')}
              {wo.shift ? ` · Ca ${wo.shift}` : ''}
            </p>
            {wo.result && <p>Ghi chú: {wo.result}</p>}
            {wo.qr_exception && (
              <p className="flex flex-wrap items-center gap-2">
                <StatusBadge tone={wo.qr_exception_confirmed_by ? 'success' : 'warning'}>
                  {wo.qr_exception_confirmed_by
                    ? 'Ngoại lệ QR: BQL đã xác nhận'
                    : 'Ngoại lệ QR: chờ BQL xác nhận'}
                </StatusBadge>
                {wo.qr_photo_file_id && (
                  <a
                    className="inline-block min-h-12 py-3 text-accent-strong underline decoration-1 underline-offset-4 hover:decoration-2"
                    href={`/api/v1/files/${wo.qr_photo_file_id}`}
                  >
                    Xem ảnh tại thiết bị
                  </a>
                )}
              </p>
            )}
            {toScan ? (
              <Link
                className="inline-block min-h-12 py-3 font-medium text-accent-strong underline decoration-1 underline-offset-4 hover:decoration-2"
                to={`/maintenance/scan?work_order=${wo.id}`}
              >
                Quét QR để mở checklist
              </Link>
            ) : filling ? (
              <ChecklistForm
                key={wo.id}
                api={api}
                wo={wo}
                onDone={(next) => {
                  setWo(next);
                  setNotice(
                    next.checklist.some((c) => c.passed === false)
                      ? 'Đã gửi checklist. Mỗi mục không đạt đã tạo một phản ánh liên kết.'
                      : 'Đã gửi checklist.',
                  );
                  onChanged?.();
                }}
              />
            ) : (
              <ChecklistView wo={wo} readsTickets={readsTickets} />
            )}
            {head && submitted && (
              <Button disabled={busy} onClick={() => void confirm()}>
                {busy ? 'Đang xác nhận…' : 'Xác nhận hoàn tất'}
              </Button>
            )}
            <section aria-labelledby="wo-contractor-h" className="space-y-3">
              <h3 id="wo-contractor-h" className="text-lg font-semibold">
                Biên bản nhà thầu
              </h3>
              {wo.contractor_records.length === 0 && <p>Chưa có biên bản.</p>}
              <ul className="list-disc pl-6">
                {wo.contractor_records.map((r) => (
                  <li key={r.id}>
                    {r.contractor_name} · {formatVietnamDate(r.entered_at, true)}
                    {head && (
                      <>
                        {' '}
                        ·{' '}
                        <a
                          className="inline-block min-h-12 py-3 text-accent-strong underline decoration-1 underline-offset-4 hover:decoration-2"
                          href={`/api/v1/files/${r.report_file_id}`}
                          target="_blank"
                          rel="noreferrer"
                          aria-label={`Xem biên bản của ${r.contractor_name}`}
                        >
                          Xem biên bản
                        </a>
                      </>
                    )}
                  </li>
                ))}
              </ul>
              {head && (
                <ContractorForm
                  api={api}
                  workOrderId={wo.id}
                  buildingId={wo.building_id}
                  onDone={reload}
                />
              )}
            </section>
          </div>
        )}
      </DataRegion>
    </section>
  );
}

function ChecklistView({ wo, readsTickets }: { wo: WorkOrder; readsTickets: boolean }) {
  return (
    <ul className="space-y-2" aria-label="Kết quả checklist">
      {wo.checklist.map((c) => (
        <li key={c.item_id} className="rounded-control border border-line p-3">
          <p className="font-medium">
            {c.seq}. {c.text}
          </p>
          <p>
            {c.passed === null ? 'Chưa trả lời' : c.passed ? 'Đạt' : 'Không đạt'}
            {c.photo_required ? ' · Bắt buộc ảnh' : ''}
          </p>
          {c.note && <p>Ghi chú: {c.note}</p>}
          {c.linked_ticket_id &&
            (readsTickets ? (
              <Link
                className="inline-block min-h-12 py-3 text-accent-strong underline decoration-1 underline-offset-4 hover:decoration-2"
                to={`/tickets/${c.linked_ticket_id}`}
              >
                Phản ánh liên kết #{c.linked_ticket_id}
              </Link>
            ) : (
              <p>Phản ánh liên kết #{c.linked_ticket_id}</p>
            ))}
        </li>
      ))}
    </ul>
  );
}

interface Answer {
  passed: boolean | null;
  photo: File | null;
  note: string;
}

function ChecklistForm({
  api,
  wo,
  onDone,
}: {
  api: Api;
  wo: WorkOrder;
  onDone: (next: WorkOrder) => void;
}) {
  const [answers, setAnswers] = useState<Record<string, Answer>>({});
  const [general, setGeneral] = useState('');
  const [error, setError] = useState('');
  const [problem, setProblem] = useState<UiProblem | null>(null);
  const [busy, setBusy] = useState(false);
  const get = (id: string): Answer => answers[id] ?? { passed: null, photo: null, note: '' };
  const patch = (id: string, p: Partial<Answer>) =>
    setAnswers((old) => ({ ...old, [id]: { ...get(id), ...p } }));

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setProblem(null);
    if (wo.checklist.some((c) => get(c.item_id).passed === null)) {
      setError('Chưa trả lời hết các mục của checklist (CHECKLIST_INCOMPLETE).');
      return;
    }
    if (wo.checklist.some((c) => c.photo_required && !get(c.item_id).photo)) {
      setError('Mục bắt buộc ảnh chưa có ảnh (PHOTO_REQUIRED).');
      return;
    }
    setError('');
    setBusy(true);
    try {
      const results = [];
      for (const c of wo.checklist) {
        const a = get(c.item_id);
        const photo = a.photo
          ? await uploadFile(api, a.photo, 'checklist_photo', wo.building_id)
          : null;
        results.push({
          item_id: c.item_id,
          passed: a.passed === true,
          ...(photo ? { photo_file_id: photo } : {}),
          ...(a.note.trim() ? { note: a.note.trim() } : {}),
        });
      }
      const { data } = await api.client.POST('/work-orders/{id}/checklist', {
        params: { path: { id: wo.id } },
        body: { results, ...(general.trim() ? { result: general.trim() } : {}) },
        headers: idem(),
      });
      if (data) onDone(data);
    } catch (err) {
      setProblem(problemOf(err, 'POST'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={(e) => void submit(e)}
      aria-label="Checklist bảo trì"
      noValidate
      className="space-y-4"
    >
      <ProblemNotice problem={problem} />
      {error && (
        <p role="alert" className="text-danger-text">
          {error}
        </p>
      )}
      {wo.checklist.map((c) => {
        const a = get(c.item_id);
        return (
          <fieldset key={c.item_id} className="space-y-3 rounded-control border border-line p-3">
            <legend className="px-1 font-medium">
              {c.seq}. {c.text}
              {c.photo_required ? ' (bắt buộc ảnh)' : ''}
            </legend>
            <div className="flex flex-wrap gap-4">
              <label className="flex min-h-12 items-center gap-3">
                <input
                  type="radio"
                  className="size-6"
                  name={`item-${c.item_id}`}
                  checked={a.passed === true}
                  onChange={() => patch(c.item_id, { passed: true })}
                />
                Đạt
              </label>
              <label className="flex min-h-12 items-center gap-3">
                <input
                  type="radio"
                  className="size-6"
                  name={`item-${c.item_id}`}
                  checked={a.passed === false}
                  onChange={() => patch(c.item_id, { passed: false })}
                />
                Không đạt
              </label>
            </div>
            <ImagePicker
              label={`Ảnh mục ${c.seq}${c.photo_required ? ' (bắt buộc)' : ' (tùy chọn)'}`}
              maxBytes={MAX_PHOTO}
              onChange={(f) => patch(c.item_id, { photo: f })}
              disabled={busy}
            />
            <TextArea
              label={`Ghi chú mục ${c.seq}`}
              maxLength={1000}
              value={a.note}
              onChange={(e) => patch(c.item_id, { note: e.target.value })}
            />
          </fieldset>
        );
      })}
      <TextArea
        label="Ghi chú chung (tùy chọn)"
        maxLength={2000}
        value={general}
        onChange={(e) => setGeneral(e.target.value)}
      />
      <Button type="submit" disabled={busy}>
        {busy ? 'Đang gửi…' : 'Gửi checklist'}
      </Button>
    </form>
  );
}

function ContractorForm({
  api,
  workOrderId,
  buildingId,
  onDone,
}: {
  api: Api;
  workOrderId: string;
  buildingId: string;
  onDone: () => void;
}) {
  const [name, setName] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState('');
  const [problem, setProblem] = useState<UiProblem | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (name.trim().length < 2) return setError('Vui lòng nhập tên nhà thầu (ít nhất 2 ký tự).');
    if (!file) return setError('Vui lòng chọn tệp biên bản (PDF hoặc ảnh).');
    if (file.size > MAX_DOC) return setError('Tệp vượt quá 10 MB.');
    setError('');
    setBusy(true);
    setProblem(null);
    try {
      const fileId = await uploadFile(api, file, 'contractor_report', buildingId);
      await api.client.POST('/work-orders/{id}/contractor-records', {
        params: { path: { id: workOrderId } },
        body: { contractor_name: name.trim(), report_file_id: fileId },
        headers: idem(),
      });
      setName('');
      setFile(null);
      onDone();
    } catch (err) {
      setProblem(problemOf(err, 'POST'));
    } finally {
      setBusy(false);
    }
  }
  return (
    <form
      onSubmit={(e) => void submit(e)}
      aria-label="Ghi biên bản nhà thầu"
      noValidate
      className="space-y-3"
    >
      <ProblemNotice problem={problem} />
      <TextField
        label="Tên nhà thầu"
        maxLength={200}
        value={name}
        onChange={(e) => setName(e.target.value)}
      />
      <div className="space-y-1">
        <label htmlFor="ctr-file" className="block font-medium">
          Biên bản (PDF hoặc ảnh, tối đa 10 MB)
        </label>
        <input
          id="ctr-file"
          type="file"
          accept="application/pdf,image/jpeg,image/png,image/webp"
          className="min-h-12 w-full"
          onChange={(e) => setFile(e.target.files?.[0] ?? null)}
        />
      </div>
      {error && (
        <p role="alert" className="text-danger-text">
          {error}
        </p>
      )}
      <Button type="submit" variant="secondary" disabled={busy}>
        {busy ? 'Đang gửi…' : 'Ghi biên bản'}
      </Button>
    </form>
  );
}
