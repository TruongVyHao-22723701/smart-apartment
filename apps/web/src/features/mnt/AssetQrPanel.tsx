import { useEffect, useState } from 'react';
import { ProblemNotice, problemOf, type UiProblem } from '../../app/problems';
import { Button, SelectField } from '../../ui';
import { QrImage } from '../qr/QrImage';
import type { createSessionApi } from '../auth/session-api';
import { idem, type Asset, type AssetQr } from './labels';

type Api = ReturnType<typeof createSessionApi>;

/** UF-Y5 (FR-QR-01): BQL/Kỹ thuật make or replace the code of an asset. It is shown once, here only. */
export function AssetQrPanel({ api, buildingId }: { api: Api; buildingId: string }) {
  const [assets, setAssets] = useState<Asset[]>([]);
  const [assetId, setAssetId] = useState('');
  const [asking, setAsking] = useState(false);
  const [issued, setIssued] = useState<AssetQr | null>(null);
  const [problem, setProblem] = useState<UiProblem | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    api.client
      .GET('/assets', {
        params: {
          query: { active: true, limit: 100, ...(buildingId ? { building_id: buildingId } : {}) },
        },
      })
      .then(({ data }) => {
        if (active) setAssets(data?.items ?? []);
      })
      .catch((error: unknown) => {
        if (active) setProblem(problemOf(error, 'GET'));
      });
    return () => {
      active = false;
    };
  }, [api, buildingId]);

  async function issue() {
    if (busy || !assetId) return;
    setBusy(true);
    setProblem(null);
    try {
      const { data } = await api.client.POST('/assets/{id}/qr', {
        params: { path: { id: assetId } },
        headers: idem(),
      });
      if (data) setIssued(data);
      setAsking(false);
    } catch (error) {
      setProblem(problemOf(error, 'POST'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="mnt-qr-h" className="space-y-3">
      <h2 id="mnt-qr-h" className="text-xl font-semibold">
        QR thiết bị
      </h2>
      <ProblemNotice problem={problem} />
      <SelectField
        label="Thiết bị"
        value={assetId}
        disabled={busy}
        onChange={(e) => {
          setAssetId(e.target.value);
          setAsking(false);
          setIssued(null);
        }}
      >
        <option value="">Chọn thiết bị</option>
        {assets.map((a) => (
          <option key={a.id} value={a.id}>
            {a.code} · {a.name}
          </option>
        ))}
      </SelectField>
      {!asking && (
        <Button variant="secondary" disabled={!assetId || busy} onClick={() => setAsking(true)}>
          Tạo hoặc thay QR
        </Button>
      )}
      {asking && (
        <div className="space-y-3">
          <p role="status">
            Mã QR cũ của thiết bị (nếu có) sẽ mất hiệu lực ngay. Người tạo mã không tự quét được mã
            này.
          </p>
          <div className="flex flex-wrap gap-3">
            <Button disabled={busy} onClick={() => void issue()}>
              {busy ? 'Đang tạo…' : 'Xác nhận tạo mã mới'}
            </Button>
            <Button variant="secondary" disabled={busy} onClick={() => setAsking(false)}>
              Hủy
            </Button>
          </div>
        </div>
      )}
      {issued && (
        <div className="space-y-2">
          <p className="font-medium">
            Mã của {issued.asset_code}. Chỉ hiện một lần: in hoặc lưu trước khi rời trang.
          </p>
          <QrImage value={issued.token} label={`Mã QR thiết bị ${issued.asset_code}`} />
          <Button variant="secondary" onClick={() => setIssued(null)}>
            Đã lưu, ẩn mã
          </Button>
        </div>
      )}
    </section>
  );
}
