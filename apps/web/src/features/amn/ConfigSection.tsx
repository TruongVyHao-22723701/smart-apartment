import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { components } from '../../api/schema';
import { ApiProblem, ProblemNotice, problemOf, type UiProblem } from '../../app/problems';
import { Button, SelectField, TextArea, TextField, formatVietnamDate } from '../../ui';
import type { createSessionApi } from '../auth/session-api';
import { vietnamToday, type Amenity } from './labels';

type Api = ReturnType<typeof createSessionApi>;
type RuleBody = components['schemas']['CreateAmenityRuleDto'];
type Mode = RuleBody['mode'];

const MODE_LABEL: Record<Mode, string> = {
  slot: 'Theo khung giờ (mỗi khung một lượt)',
  capacity: 'Theo sức chứa mỗi khung',
  none: 'Không cần đặt chỗ',
};

/**
 * One write at a time with its Idempotency-Key: the same content after an unknown result reuses the
 * key; after an answer (success or 4xx) the next send is a new request.
 */
function useSend(onChanged: () => void) {
  const attempt = useRef<{ body: string; key: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<UiProblem | null>(null);
  const [message, setMessage] = useState('');
  const send = async (content: unknown, run: (key: string) => Promise<string>) => {
    const signature = JSON.stringify(content);
    if (attempt.current?.body !== signature)
      attempt.current = { body: signature, key: crypto.randomUUID() };
    setBusy(true);
    setProblem(null);
    setMessage('');
    try {
      setMessage(await run(attempt.current.key));
      attempt.current = null;
      onChanged();
    } catch (error) {
      setProblem(problemOf(error));
      if (error instanceof ApiProblem && error.status < 500) attempt.current = null;
    } finally {
      setBusy(false);
    }
  };
  const refuse = (text: string) => {
    setMessage('');
    setProblem({ message: text });
  };
  return { busy, problem, message, send, refuse };
}

function Result({ problem, message }: { problem: UiProblem | null; message: string }) {
  return (
    <>
      <ProblemNotice problem={problem} />
      {message && (
        <p role="status" className="rounded-lg bg-teal-50 p-3 text-teal-900">
          {message}
        </p>
      )}
    </>
  );
}

const ruleLine = (a: Amenity) => {
  const parts: string[] = [];
  if (a.rule) parts.push(`Đang áp dụng: ${MODE_LABEL[a.rule.mode]}`);
  if (a.next_rule)
    parts.push(
      `Bản mới từ ngày ${formatVietnamDate(`${a.next_rule.effective_from}T00:00:00+07:00`)}`,
    );
  return parts.length ? parts.join('. ') : 'Chưa có quy định';
};

/**
 * FR-AMN-01 (QA-31): Quản trị hệ thống adds amenities and dated rule versions. The API checks
 * `amenity.configure` and every rule field again.
 */
export function ConfigSection({
  api,
  amenities,
  onChanged,
}: {
  api: Api;
  amenities: Amenity[];
  onChanged: () => void;
}) {
  const [chosen, setChosen] = useState('');
  const amenityId = chosen || (amenities[0]?.id ?? '');
  return (
    <section aria-labelledby="config-h" className="space-y-6">
      <h2 id="config-h" className="text-xl font-semibold">
        Cấu hình tiện ích
      </h2>
      {amenities.length === 0 ? (
        <p className="text-muted">Chưa có tiện ích nào. Thêm tiện ích rồi khai báo quy định.</p>
      ) : (
        <ul className="divide-y divide-slate-200 rounded-control border border-slate-300 bg-surface">
          {amenities.map((a) => (
            <li key={a.id} className="flex flex-wrap justify-between gap-3 px-4 py-3">
              <span className="font-medium">{a.name}</span>
              <span className="text-muted">{ruleLine(a)}</span>
            </li>
          ))}
        </ul>
      )}
      <CreateForm
        api={api}
        onCreated={(id) => {
          setChosen(id);
          onChanged();
        }}
      />
      {amenities.length > 0 && (
        <RuleForm
          api={api}
          amenities={amenities}
          amenityId={amenityId}
          onAmenity={setChosen}
          onChanged={onChanged}
        />
      )}
    </section>
  );
}

function CreateForm({ api, onCreated }: { api: Api; onCreated: (id: string) => void }) {
  const [name, setName] = useState('');
  const [building, setBuilding] = useState('');
  const [buildings, setBuildings] = useState<{ id: string; name: string }[]>([]);
  const created = useRef('');
  const { busy, problem, message, send, refuse } = useSend(() => onCreated(created.current));

  // Names are a convenience: only roles that read units get them, others type the building number.
  useEffect(() => {
    const abort = new AbortController();
    api.client
      .GET('/buildings', { signal: abort.signal })
      .then(({ data }) => {
        if (!abort.signal.aborted) setBuildings(data?.items ?? []);
      })
      .catch(() => undefined);
    return () => abort.abort();
  }, [api]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (!name.trim()) return refuse('Vui lòng nhập tên tiện ích.');
    const id = building.trim();
    if (id && !/^\d{1,18}$/.test(id)) return refuse('Mã tòa chỉ gồm chữ số.');
    const body = { name: name.trim(), ...(id ? { building_id: id } : {}) };
    void send(body, async (key) => {
      const { data } = await api.client.POST('/amenities', {
        body,
        params: { header: { 'Idempotency-Key': key } },
      });
      created.current = data?.id ?? '';
      setName('');
      return `Đã thêm tiện ích ${body.name}. Cư dân đặt được sau khi có quy định.`;
    });
  };

  return (
    <form noValidate className="space-y-3" onSubmit={submit} aria-label="Thêm tiện ích">
      <h3 className="font-semibold">Thêm tiện ích</h3>
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField
          label="Tên tiện ích"
          required
          maxLength={200}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        {buildings.length > 0 ? (
          <SelectField label="Tòa" value={building} onChange={(e) => setBuilding(e.target.value)}>
            <option value="">Dùng chung toàn dự án</option>
            {buildings.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </SelectField>
        ) : (
          <TextField
            label="Mã tòa"
            hint="Bỏ trống nếu dùng chung toàn dự án."
            inputMode="numeric"
            value={building}
            onChange={(e) => setBuilding(e.target.value)}
          />
        )}
      </div>
      <Result problem={problem} message={message} />
      <Button type="submit" disabled={busy}>
        {busy ? 'Đang gửi…' : 'Thêm tiện ích'}
      </Button>
    </form>
  );
}

const EMPTY_RULE = {
  open_time: '06:00',
  close_time: '22:00',
  slot_minutes: '60',
  capacity: '',
  quota_count: '',
  buffer_minutes: '0',
  cancel_before_minutes: '',
  noshow_threshold: '',
  rules_text: '',
};
type Field = keyof typeof EMPTY_RULE;

const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

function RuleForm({
  api,
  amenities,
  amenityId,
  onAmenity,
  onChanged,
}: {
  api: Api;
  amenities: Amenity[];
  amenityId: string;
  onAmenity: (id: string) => void;
  onChanged: () => void;
}) {
  const [from, setFrom] = useState(vietnamToday);
  const [mode, setMode] = useState<Mode>('slot');
  const [period, setPeriod] = useState<'week' | 'month'>('week');
  const [approval, setApproval] = useState(false);
  const [values, setValues] = useState(EMPTY_RULE);
  const { busy, problem, message, send, refuse } = useSend(onChanged);

  const field = (name: Field) => ({
    value: values[name],
    onChange: (e: { target: { value: string } }) =>
      setValues((v) => ({ ...v, [name]: e.target.value })),
  });
  const numberField = (name: Field, label: string, min: number, max: number) => (
    <TextField
      label={label}
      type="number"
      min={min}
      max={max}
      inputMode="numeric"
      {...field(name)}
    />
  );

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (!from || from < vietnamToday()) return refuse('Ngày hiệu lực phải từ hôm nay trở đi.');
    const booked = mode !== 'none';
    if (booked) {
      if (!values.open_time || !values.close_time || !values.slot_minutes)
        return refuse('Vui lòng nhập giờ mở, giờ đóng và độ dài khung giờ.');
      const span = minutes(values.close_time) - minutes(values.open_time);
      if (span <= 0) return refuse('Giờ đóng phải sau giờ mở.');
      if (span < Number(values.slot_minutes)) return refuse('Khung giờ dài hơn thời gian mở cửa.');
      if (mode === 'capacity' && !values.capacity) return refuse('Vui lòng nhập sức chứa.');
    }
    // [field, smallest, largest] as the API accepts them; a blank optional field is not sent.
    const ranges: [Field, string, number, number][] = booked
      ? [
          ['slot_minutes', 'Độ dài khung giờ', 5, 1440],
          ...(mode === 'capacity'
            ? [['capacity', 'Sức chứa', 1, 10000] as [Field, string, number, number]]
            : []),
          ['quota_count', 'Số lượt mỗi căn', 1, 1000],
          ['buffer_minutes', 'Thời gian đệm', 0, 720],
          ['cancel_before_minutes', 'Hạn hủy', 0, 43200],
          ['noshow_threshold', 'Ngưỡng không đến', 1, 1000],
        ]
      : [];
    const numbers: Partial<Record<Field, number>> = {};
    for (const [name, label, min, max] of ranges) {
      if (!values[name]) continue;
      const n = Number(values[name]);
      if (!Number.isInteger(n) || n < min || n > max)
        return refuse(`${label} phải là số nguyên từ ${min} đến ${max}.`);
      numbers[name] = n;
    }
    const text = values.rules_text.trim();
    const body: RuleBody = {
      effective_from: from,
      mode,
      ...(booked
        ? {
            open_time: values.open_time,
            close_time: values.close_time,
            requires_approval: approval,
          }
        : {}),
      ...numbers,
      ...(numbers.quota_count !== undefined ? { quota_period: period } : {}),
      ...(text ? { rules_text: text } : {}),
    } as RuleBody;
    void send({ amenityId, ...body }, async (key) => {
      await api.client.POST('/amenities/{id}/rules', {
        body,
        params: { path: { id: amenityId }, header: { 'Idempotency-Key': key } },
      });
      return 'Đã lưu quy định mới.';
    });
  };

  return (
    <form noValidate className="space-y-3" onSubmit={submit} aria-label="Thêm quy định">
      <h3 className="font-semibold">Thêm quy định</h3>
      <p className="text-muted">
        Quy định có ngày hiệu lực và không sửa được; lượt đã đặt giữ quy định lúc đặt.
      </p>
      <div className="grid gap-3 sm:grid-cols-3">
        <SelectField
          label="Tiện ích cần cấu hình"
          value={amenityId}
          onChange={(e) => onAmenity(e.target.value)}
        >
          {amenities.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </SelectField>
        <TextField
          label="Hiệu lực từ ngày"
          type="date"
          min={vietnamToday()}
          value={from}
          onChange={(e) => setFrom(e.target.value)}
        />
        <SelectField
          label="Cách đặt"
          value={mode}
          onChange={(e) => setMode(e.target.value as Mode)}
        >
          {Object.entries(MODE_LABEL).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </SelectField>
        {mode !== 'none' && (
          <>
            <TextField label="Giờ mở" type="time" {...field('open_time')} />
            <TextField label="Giờ đóng" type="time" {...field('close_time')} />
            {numberField('slot_minutes', 'Độ dài khung giờ (phút)', 5, 1440)}
            {mode === 'capacity' && numberField('capacity', 'Sức chứa mỗi khung', 1, 10000)}
            {numberField('quota_count', 'Số lượt mỗi căn (bỏ trống: không giới hạn)', 1, 1000)}
            <SelectField
              label="Kỳ tính lượt"
              value={period}
              onChange={(e) => setPeriod(e.target.value as 'week' | 'month')}
            >
              <option value="week">Mỗi tuần</option>
              <option value="month">Mỗi tháng</option>
            </SelectField>
            {numberField('buffer_minutes', 'Thời gian đệm (phút)', 0, 720)}
            {numberField('cancel_before_minutes', 'Hủy chậm nhất trước giờ (phút)', 0, 43200)}
            {numberField('noshow_threshold', 'Ngưỡng số lần không đến', 1, 1000)}
          </>
        )}
      </div>
      {mode !== 'none' && (
        <label className="flex min-h-12 items-center gap-3">
          <input
            type="checkbox"
            checked={approval}
            onChange={(e) => setApproval(e.target.checked)}
          />
          Lượt đặt cần Hành chính duyệt
        </label>
      )}
      <TextArea label="Nội quy (không bắt buộc)" maxLength={4000} {...field('rules_text')} />
      <Result problem={problem} message={message} />
      <Button type="submit" disabled={busy || !amenityId}>
        {busy ? 'Đang gửi…' : 'Lưu quy định'}
      </Button>
    </form>
  );
}
