import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { ProblemNotice, problemOf, type UiProblem } from '../../app/problems';
import { Button, ImagePicker, SelectField, TextField } from '../../ui';
import { QrScanner } from '../qr-scan/QrScanner';
import { useSession } from '../auth/session';
import { createSessionApi } from '../auth/session-api';
import { MAX_PHOTO, idem, type Task } from './labels';
import { uploadFile } from './upload';

type Api = ReturnType<typeof createSessionApi>;

/** UF-Y2 / KY-04 (FR-QR-02, FR-QR-03): the Kỹ thuật scans the equipment code to open the work order. */
export function AssetScanPage() {
  const { user } = useSession();
  const api = useMemo(() => createSessionApi(() => window.location.assign('/login')), []);
  if (!user?.roles.some((r) => r.role_code === 'TECH')) {
    return (
      <main className="p-6">
        <h1 className="text-4xl">Không có quyền quét QR thiết bị</h1>
        <Link
          to="/"
          className="kicker inline-flex min-h-12 items-center underline-offset-4 hover:underline"
        >
          Về trang chủ
        </Link>
      </main>
    );
  }
  return <AssetScan key={user.id} api={api} />;
}

function AssetScan({ api }: { api: Api }) {
  const navigate = useNavigate();
  // Set when coming from a work order, so a code with several open work orders opens that one.
  const wanted = useSearchParams()[0].get('work_order') ?? undefined;
  const [problem, setProblem] = useState<UiProblem | null>(null);
  const [busy, setBusy] = useState(false);
  const [damaged, setDamaged] = useState(false);
  const open = (workOrderId: string) => void navigate(`/maintenance/work-orders/${workOrderId}`);

  async function scan(token: string) {
    if (busy) return;
    setBusy(true);
    setProblem(null);
    try {
      const { data } = await api.client.POST('/asset-scans', {
        body: { token, ...(wanted ? { work_order_id: wanted } : {}) },
      });
      if (data) open(data.work_order_id);
    } catch (error) {
      setProblem(problemOf(error, 'POST'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto max-w-md space-y-6 p-4">
      <Link
        to="/maintenance"
        className="inline-block min-h-12 py-3 text-accent-strong underline decoration-1 underline-offset-4 hover:decoration-2"
      >
        Về danh sách việc bảo trì
      </Link>
      <h1 className="text-4xl">Quét QR thiết bị</h1>
      <ProblemNotice problem={problem} />
      <QrScanner
        onCode={(value) => void scan(value)}
        disabled={busy}
        manualLabel="Nhập chuỗi mã QR"
        hint="Đưa mã QR trên thiết bị vào khung"
      />
      <Button variant="secondary" className="w-full" onClick={() => setDamaged(!damaged)}>
        {damaged ? 'Đóng nhập tay' : 'QR hỏng: nhập mã thiết bị và ảnh'}
      </Button>
      {damaged && <ManualScanForm api={api} initial={wanted} onOpen={open} />}
    </main>
  );
}

async function allTasks(api: Api, status: 'assigned' | 'overdue', wanted: () => boolean) {
  const items: Task[] = [];
  let cursor: string | undefined;
  do {
    const { data } = await api.client.GET('/maintenance-tasks', {
      params: { query: { status, limit: 100, ...(cursor ? { cursor } : {}) } },
    });
    items.push(...(data?.items ?? []));
    cursor = data?.next_cursor ?? undefined;
  } while (cursor && wanted());
  return items;
}

function ManualScanForm({
  api,
  initial = '',
  onOpen,
}: {
  api: Api;
  initial?: string;
  onOpen: (workOrderId: string) => void;
}) {
  const [tasks, setTasks] = useState<Task[] | null>(null);
  const [selected, setSelected] = useState(initial);
  const [code, setCode] = useState('');
  const [photo, setPhoto] = useState<File | null>(null);
  const [error, setError] = useState('');
  const [problem, setProblem] = useState<UiProblem | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    // Asked per status, so finished tasks do not use up the pages; every page, so none is left out.
    Promise.all(
      (['assigned', 'overdue'] as const).map((status) => allTasks(api, status, () => active)),
    )
      .then((lists) => {
        if (!active) return;
        setTasks(lists.flat().filter((t) => t.work_order_id));
      })
      .catch((e: unknown) => {
        if (active) setProblem(problemOf(e, 'GET'));
      });
    return () => {
      active = false;
    };
  }, [api]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    const task = tasks?.find((t) => t.work_order_id === selected);
    if (!task) return setError('Vui lòng chọn công việc.');
    if (!code.trim()) return setError('Vui lòng nhập mã thiết bị.');
    if (!photo) return setError('Vui lòng chụp ảnh tại thiết bị.');
    setError('');
    setBusy(true);
    setProblem(null);
    try {
      const fileId = await uploadFile(api, photo, 'checklist_photo', task.building_id);
      const { data } = await api.client.POST('/asset-scans/manual', {
        body: { work_order_id: selected, asset_code: code.trim(), photo_file_id: fileId },
        headers: idem(),
      });
      if (data) onOpen(data.work_order_id);
    } catch (err) {
      setProblem(problemOf(err, 'POST'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={(e) => void submit(e)}
      aria-label="Nhập tay khi QR hỏng"
      noValidate
      className="space-y-3 rounded-control border border-line bg-surface p-4"
    >
      <p>Ngoại lệ này chờ Ban quản lý xác nhận khi duyệt kết quả công việc.</p>
      <ProblemNotice problem={problem} />
      <SelectField
        label="Công việc"
        value={selected}
        onChange={(e) => setSelected(e.target.value)}
        disabled={tasks === null || busy}
      >
        <option value="">Chọn công việc</option>
        {(tasks ?? []).map((t) => (
          <option key={t.id} value={t.work_order_id ?? ''}>
            {t.asset_name} · hạn {t.due_date.split('-').reverse().join('/')}
          </option>
        ))}
      </SelectField>
      <TextField
        label="Mã thiết bị (ghi trên thiết bị)"
        maxLength={40}
        value={code}
        onChange={(e) => setCode(e.target.value)}
        autoComplete="off"
      />
      <ImagePicker
        label="Ảnh tại thiết bị (bắt buộc)"
        maxBytes={MAX_PHOTO}
        onChange={setPhoto}
        disabled={busy}
      />
      {error && (
        <p role="alert" className="text-danger-text">
          {error}
        </p>
      )}
      <Button type="submit" disabled={busy}>
        {busy ? 'Đang gửi…' : 'Mở checklist'}
      </Button>
    </form>
  );
}
