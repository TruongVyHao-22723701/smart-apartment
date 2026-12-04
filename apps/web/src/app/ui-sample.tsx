import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import '../ui/fonts.css';
import '../index.css';
import {
  Button,
  DataRegion,
  DataTable,
  Dialog,
  ImagePicker,
  LoadMore,
  ReasonDialog,
  SelectField,
  StatusBadge,
  TextArea,
  TextField,
  formatVietnamDate,
  formatVnd,
  type DataState,
} from '../ui';

function UiSample() {
  const [reasonOpen, setReasonOpen] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);
  const [result, setResult] = useState('');
  const [image, setImage] = useState('');
  const [state, setState] = useState<DataState>({ kind: 'ready' });
  const [cursor, setCursor] = useState<string | null>('next-synthetic');
  const [building, setBuilding] = useState('a');
  return (
    <div className="min-h-dvh bg-canvas text-base text-ink">
      <header className="border-b border-slate-200 bg-surface px-5 py-5 sm:px-10">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3">
          <p className="font-bold tracking-wide text-brand-900">SMART APARTMENT</p>
          <StatusBadge>Trang mẫu · dữ liệu tổng hợp</StatusBadge>
        </div>
      </header>
      <main className="mx-auto max-w-6xl space-y-8 px-4 py-8 sm:px-10">
        <div>
          <p className="font-semibold text-brand-700">NỀN GIAO DIỆN</p>
          <h1 className="mt-2 text-3xl font-semibold">Rõ ràng trong từng thao tác</h1>
          <p className="mt-3 max-w-2xl text-muted">
            Các thành phần dùng chung cho cư dân và ban quản lý. Mọi thao tác ở đây chỉ minh họa
            trong bộ nhớ trang.
          </p>
        </div>
        <div className="grid items-start gap-6 lg:grid-cols-[1fr_1.3fr]">
          <section
            className="space-y-5 rounded-2xl border border-slate-200 bg-surface p-5 sm:p-6"
            aria-labelledby="form-title"
          >
            <h2 id="form-title" className="text-2xl font-semibold">
              Thông tin phản ánh
            </h2>
            <TextField
              label="Tiêu đề"
              placeholder="Ví dụ: Đèn hành lang cần kiểm tra"
              hint="Mô tả ngắn để bộ phận phụ trách dễ nhận biết."
            />
            <SelectField
              label="Tòa nhà"
              value={building}
              onChange={(e) => setBuilding(e.target.value)}
            >
              <option value="a">Tòa A</option>
              <option value="b">Tòa B</option>
            </SelectField>
            <TextArea label="Mô tả" placeholder="Vị trí và tình trạng cần xử lý…" />
            <ImagePicker
              label="Ảnh minh họa"
              maxBytes={5 * 1024 * 1024}
              onChange={(f) => setImage(f ? 'Đã chọn ảnh, chưa tải lên.' : '')}
            />
            <p role="status" className="text-muted">
              {image}
            </p>
            <div className="flex flex-wrap gap-3">
              <Button onClick={() => setInfoOpen(true)}>Xem hướng dẫn</Button>
              <Button variant="secondary" onClick={() => setReasonOpen(true)}>
                Nhập lý do
              </Button>
            </div>
          </section>
          <div className="space-y-6">
            <section
              className="space-y-5 rounded-2xl border border-slate-200 bg-surface p-5 sm:p-6"
              aria-labelledby="list-title"
            >
              <h2 id="list-title" className="text-2xl font-semibold">
                Thông báo phí
              </h2>
              <p className="text-muted">
                Minh họa định dạng và trạng thái; không phải hóa đơn thuế/biên nhận.
              </p>
              <SelectField
                label="Trạng thái danh sách mẫu"
                value={state.kind}
                onChange={(e) => {
                  const kind = e.target.value;
                  setState(
                    kind === 'error'
                      ? {
                          kind,
                          message: 'Không kết nối được máy chủ.',
                          requestId: 'demo-ui',
                          onRetry: () => setState({ kind: 'ready' }),
                        }
                      : kind === 'empty'
                        ? {
                            kind,
                            message: 'Chưa có thông báo phí trong kỳ này.',
                            action: (
                              <Button
                                variant="secondary"
                                onClick={() => setState({ kind: 'ready' })}
                              >
                                Xem dữ liệu mẫu
                              </Button>
                            ),
                          }
                        : kind === 'loading'
                          ? { kind }
                          : { kind: 'ready' },
                  );
                }}
              >
                <option value="ready">Có dữ liệu</option>
                <option value="loading">Đang tải</option>
                <option value="empty">Rỗng</option>
                <option value="error">Lỗi kết nối</option>
              </SelectField>
              <DataRegion state={state}>
                <DataTable
                  caption="Kỳ phí tháng 10 · Tòa mẫu"
                  rows={[
                    { id: '1', name: 'Phí quản lý', amount: 1250000 },
                    { id: '2', name: 'Phí gửi xe', amount: 150000 },
                  ]}
                  rowKey={(r) => r.id}
                  columns={[
                    { key: 'name', header: 'Nội dung', render: (r) => r.name },
                    {
                      key: 'amount',
                      header: 'Số tiền',
                      render: (r) => (
                        <span className="whitespace-nowrap font-semibold tabular-nums">
                          {formatVnd(r.amount)}
                        </span>
                      ),
                    },
                  ]}
                />
                <LoadMore nextCursor={cursor} onLoad={() => setCursor(null)} />
              </DataRegion>
              <p className="text-muted">
                Cập nhật: {formatVietnamDate('2026-10-30T17:05:00Z', true)}
              </p>
            </section>
            <section className="space-y-4 rounded-2xl border border-slate-200 bg-surface p-5 sm:p-6">
              <h2 className="text-2xl font-semibold">Trạng thái và phản hồi</h2>
              <div className="flex flex-wrap gap-2">
                <StatusBadge>Dự thảo</StatusBadge>
                <StatusBadge tone="warning">Chờ duyệt</StatusBadge>
                <StatusBadge tone="success">Đã duyệt</StatusBadge>
                <StatusBadge tone="danger">Từ chối</StatusBadge>
              </div>
              <TextField
                label="Lý do minh họa lỗi"
                error="Vui lòng nhập lý do."
                aria-required="true"
              />
              <p role="status" className="break-words text-brand-900">
                {result}
              </p>
            </section>
          </div>
        </div>
        <Dialog open={infoOpen} title="Hướng dẫn gửi phản ánh" onClose={() => setInfoOpen(false)}>
          <p className="mb-5 text-muted">
            Chọn vị trí, mô tả tình trạng và đính kèm ảnh phù hợp. Trang mẫu chưa gửi dữ liệu tới
            máy chủ.
          </p>
          <Button onClick={() => setInfoOpen(false)}>Đã hiểu</Button>
        </Dialog>
        <ReasonDialog
          open={reasonOpen}
          title="Xác nhận thao tác mẫu"
          onClose={() => setReasonOpen(false)}
          onConfirm={(reason) => {
            setResult(`Đã xác nhận lý do mẫu: ${reason}`);
            setReasonOpen(false);
          }}
        />
      </main>
    </div>
  );
}

// Separate Vite development entry; not imported by the app or included in production build.
if (import.meta.env.DEV) createRoot(document.getElementById('ui-sample')!).render(<UiSample />);
