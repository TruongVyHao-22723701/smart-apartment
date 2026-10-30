import { useEffect, useState } from 'react';

type ApiState = 'checking' | 'ready' | 'unavailable';

const LABEL: Record<ApiState, string> = {
  checking: 'Đang kiểm tra kết nối…',
  ready: 'API và cơ sở dữ liệu sẵn sàng',
  unavailable: 'Không kết nối được API hoặc cơ sở dữ liệu',
};

/** Placeholder page for the skeleton (T08-L0A-1); the real shell arrives in T08-L0A-10. */
export function App() {
  const [api, setApi] = useState<ApiState>('checking');

  useEffect(() => {
    fetch('/api/v1/ready')
      .then((res) => setApi(res.ok ? 'ready' : 'unavailable'))
      .catch(() => setApi('unavailable'));
  }, []);

  return (
    <main className="mx-auto max-w-xl p-6">
      <h1 className="text-2xl font-semibold">Smart Apartment</h1>
      <p className="mt-2 text-slate-600">Hệ thống thông tin quản lý chung cư (bản khung)</p>
      <p role="status" className="mt-4 text-sm">
        {LABEL[api]}
      </p>
    </main>
  );
}
