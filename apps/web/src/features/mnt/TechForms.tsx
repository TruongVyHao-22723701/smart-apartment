import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ProblemNotice, problemOf, type UiProblem } from '../../app/problems';
import { Button, SelectField, TextField } from '../../ui';
import type { createSessionApi } from '../auth/session-api';
import { ACTION_LABEL, idem, type Asset, type AssetChange } from './labels';

type Api = ReturnType<typeof createSessionApi>;

/** Loads the building's active assets (FR-MNT-01) for the pickers. */
function useAssets(api: Api, buildingId: string) {
  const [assets, setAssets] = useState<Asset[]>([]);
  useEffect(() => {
    let active = true;
    api.client
      .GET('/assets', {
        params: {
          query: { limit: 100, active: true, ...(buildingId ? { building_id: buildingId } : {}) },
        },
      })
      .then(({ data }) => active && setAssets(data?.items ?? []))
      .catch(() => active && setAssets([]));
    return () => {
      active = false;
    };
  }, [api, buildingId]);
  return assets;
}

interface Item {
  key: number;
  text: string;
  photo_required: boolean;
}

/** UF-Y1: Kỹ thuật proposes a maintenance plan (FR-MNT-02/03). */
export function PlanForm({
  api,
  buildingId,
  onDone,
}: {
  api: Api;
  buildingId: string;
  onDone: () => void;
}) {
  const assets = useAssets(api, buildingId);
  const [assetId, setAssetId] = useState('');
  const [interval, setIntervalDays] = useState('30');
  const [effective, setEffective] = useState('');
  const [shift, setShift] = useState<'' | 'morning' | 'afternoon' | 'night'>('');
  const [items, setItems] = useState<Item[]>([{ key: 1, text: '', photo_required: false }]);
  const next = useRef(2);
  const [error, setError] = useState('');
  const [problem, setProblem] = useState<UiProblem | null>(null);
  const [busy, setBusy] = useState(false);
  const patch = (key: number, p: Partial<Item>) =>
    setItems((old) => old.map((i) => (i.key === key ? { ...i, ...p } : i)));

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    const days = Number(interval);
    if (!assetId) return setError('Vui lòng chọn thiết bị.');
    if (!Number.isInteger(days) || days < 1 || days > 3650)
      return setError('Chu kỳ phải từ 1 đến 3650 ngày.');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(effective)) return setError('Vui lòng chọn ngày hiệu lực.');
    if (items.some((i) => !i.text.trim())) return setError('Mỗi mục checklist cần có nội dung.');
    setError('');
    setBusy(true);
    setProblem(null);
    try {
      await api.client.POST('/maintenance-plans', {
        body: {
          asset_id: assetId,
          interval_days: days,
          effective_from: effective,
          ...(shift ? { shift } : {}),
          items: items.map((i) => ({ text: i.text.trim(), photo_required: i.photo_required })),
        },
        headers: idem(),
      });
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
      aria-label="Lập kế hoạch bảo trì"
      noValidate
      className="mt-3 space-y-4 rounded-control border border-slate-300 bg-white p-4"
    >
      <ProblemNotice problem={problem} />
      <SelectField label="Thiết bị" value={assetId} onChange={(e) => setAssetId(e.target.value)}>
        <option value="">Chọn thiết bị</option>
        {assets.map((a) => (
          <option key={a.id} value={a.id}>
            {a.code} · {a.name}
          </option>
        ))}
      </SelectField>
      <TextField
        label="Chu kỳ (ngày)"
        inputMode="numeric"
        value={interval}
        onChange={(e) => setIntervalDays(e.target.value)}
      />
      <TextField
        label="Ngày hiệu lực"
        type="date"
        value={effective}
        onChange={(e) => setEffective(e.target.value)}
      />
      <SelectField
        label="Ca giao việc (tùy chọn)"
        value={shift}
        onChange={(e) => setShift(e.target.value as typeof shift)}
      >
        <option value="">Cả ngày</option>
        <option value="morning">Ca sáng</option>
        <option value="afternoon">Ca chiều</option>
        <option value="night">Ca đêm</option>
      </SelectField>
      <fieldset className="space-y-3">
        <legend className="font-medium">Checklist</legend>
        {items.map((i, idx) => (
          <div key={i.key} className="space-y-2 rounded-control border border-slate-200 p-3">
            <TextField
              label={`Mục ${idx + 1}`}
              maxLength={300}
              value={i.text}
              onChange={(e) => patch(i.key, { text: e.target.value })}
            />
            <label className="flex min-h-12 items-center gap-3">
              <input
                type="checkbox"
                className="size-6"
                checked={i.photo_required}
                onChange={(e) => patch(i.key, { photo_required: e.target.checked })}
              />
              Bắt buộc chụp ảnh
            </label>
            {items.length > 1 && (
              <Button
                variant="secondary"
                onClick={() => setItems((old) => old.filter((x) => x.key !== i.key))}
              >
                Xóa mục {idx + 1}
              </Button>
            )}
          </div>
        ))}
        <Button
          variant="secondary"
          disabled={items.length >= 50}
          onClick={() =>
            setItems((old) => [...old, { key: next.current++, text: '', photo_required: false }])
          }
        >
          Thêm mục checklist
        </Button>
      </fieldset>
      {error && (
        <p role="alert" className="text-red-800">
          {error}
        </p>
      )}
      <Button type="submit" disabled={busy}>
        {busy ? 'Đang gửi…' : 'Gửi kế hoạch chờ duyệt'}
      </Button>
    </form>
  );
}

/** UF-Y1: asset change request create/update/end (FR-MNT-01). */
export function AssetChangeForm({
  api,
  buildingId,
  onDone,
}: {
  api: Api;
  buildingId: string;
  onDone: () => void;
}) {
  const assets = useAssets(api, buildingId);
  const [action, setAction] = useState<AssetChange['action']>('create');
  const [assetId, setAssetId] = useState('');
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [area, setArea] = useState('');
  const [error, setError] = useState('');
  const [problem, setProblem] = useState<UiProblem | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (action === 'create' && !buildingId) return setError('Vui lòng chọn tòa ở đầu trang.');
    if (action === 'create' && (!code.trim() || !name.trim()))
      return setError('Vui lòng nhập mã và tên thiết bị.');
    if (action !== 'create' && !assetId) return setError('Vui lòng chọn thiết bị.');
    if (action === 'update' && !name.trim() && !area.trim())
      return setError('Vui lòng nhập tên hoặc khu vực mới.');
    setError('');
    setBusy(true);
    setProblem(null);
    try {
      await api.client.POST('/asset-changes', {
        body:
          action === 'create'
            ? {
                action,
                building_id: buildingId,
                code: code.trim(),
                name: name.trim(),
                ...(area.trim() ? { area: area.trim() } : {}),
              }
            : {
                action,
                asset_id: assetId,
                ...(action === 'update' && name.trim() ? { name: name.trim() } : {}),
                ...(action === 'update' && area.trim() ? { area: area.trim() } : {}),
              },
        headers: idem(),
      });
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
      aria-label="Đề nghị thay đổi thiết bị"
      noValidate
      className="mt-3 space-y-4 rounded-control border border-slate-300 bg-white p-4"
    >
      <ProblemNotice problem={problem} />
      <SelectField
        label="Loại đề nghị"
        value={action}
        onChange={(e) => setAction(e.target.value as AssetChange['action'])}
      >
        {Object.entries(ACTION_LABEL).map(([k, v]) => (
          <option key={k} value={k}>
            {v}
          </option>
        ))}
      </SelectField>
      {action !== 'create' && (
        <SelectField label="Thiết bị" value={assetId} onChange={(e) => setAssetId(e.target.value)}>
          <option value="">Chọn thiết bị</option>
          {assets.map((a) => (
            <option key={a.id} value={a.id}>
              {a.code} · {a.name}
            </option>
          ))}
        </SelectField>
      )}
      {action === 'create' && (
        <TextField
          label="Mã thiết bị"
          maxLength={40}
          value={code}
          onChange={(e) => setCode(e.target.value)}
        />
      )}
      {action !== 'end' && (
        <>
          <TextField
            label={action === 'update' ? 'Tên mới' : 'Tên thiết bị'}
            maxLength={200}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <TextField
            label="Khu vực (tùy chọn)"
            maxLength={100}
            value={area}
            onChange={(e) => setArea(e.target.value)}
          />
        </>
      )}
      {error && (
        <p role="alert" className="text-red-800">
          {error}
        </p>
      )}
      <Button type="submit" disabled={busy}>
        {busy ? 'Đang gửi…' : 'Gửi đề nghị'}
      </Button>
    </form>
  );
}
