import { Fragment, useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { registerShell } from '../pwa/register';
import type { PwaRuntime } from '../pwa/runtime';

export function PwaRoot({ runtime, children }: { runtime: PwaRuntime; children: ReactNode }) {
  const state = useSyncExternalStore(runtime.subscribe, runtime.snapshot, runtime.snapshot);
  const [activate, setActivate] = useState<(() => void) | null>(null);
  useEffect(() => {
    let active = true;
    let detach: (() => void) | undefined;
    runtime.start();
    window.addEventListener('beforeunload', runtime.beforeUnload);
    window.addEventListener('online', runtime.check);
    window.addEventListener('offline', runtime.check);
    void registerShell((reload) => {
      if (active) setActivate(() => reload);
    }).then((cleanup) => {
      if (active) detach = cleanup;
      else cleanup?.();
    });
    return () => {
      active = false;
      detach?.();
      runtime.stop();
      window.removeEventListener('beforeunload', runtime.beforeUnload);
      window.removeEventListener('online', runtime.check);
      window.removeEventListener('offline', runtime.check);
    };
  }, [runtime]);
  return (
    <>
      <div className="sticky top-0 z-50 bg-surface text-ink">
        {state.offline && (
          <div role="alert" className="border-b border-warning/50 bg-warning-soft p-4">
            <p className="font-semibold">Mất mạng — dữ liệu không được ghi</p>
            <p>
              Dữ liệu đang xem có thể cũ. Các nút nhập và ghi tạm khóa; thao tác không được gửi bù
              tự động.
            </p>
            <button
              type="button"
              onClick={() => void runtime.check()}
              className="mt-2 min-h-12 rounded-control border border-warning-text px-4"
            >
              Kiểm tra kết nối
            </button>
          </div>
        )}
        {state.unresolved > 0 && (
          <div role="status" className="border-b border-warning/40 bg-warning-soft p-4">
            <p>
              Có {state.unresolved} thao tác chưa rõ kết quả. Khi có mạng, thử lại cùng mã thao tác
              hoặc đối soát nhật ký trước khi nhập bù. Đóng trang sẽ mất danh sách này.
            </p>
            <button
              type="button"
              disabled={state.offline || state.inFlight > 0}
              onClick={() => {
                if (
                  window.confirm(
                    'Bạn đã đối soát toàn bộ thao tác chưa rõ kết quả trong nhật ký? Chỉ nhập bù sự kiện đã xác minh chưa có bản ghi.',
                  )
                )
                  runtime.reconciledAll();
              }}
              className="mt-2 min-h-12 rounded-control border border-warning-text px-4 disabled:opacity-50"
            >
              Đã đối soát nhật ký…
            </button>
          </div>
        )}
        {activate && (
          <div role="status" className="border-b border-accent/40 bg-accent-soft p-4">
            Có bản mới — lưu hoặc kiểm tra các thao tác đang làm trước khi tải lại.
            <button
              type="button"
              disabled={state.inFlight > 0 || state.unresolved > 0}
              onClick={activate}
              className="ml-3 min-h-12 rounded-control border border-accent-strong px-4 disabled:opacity-50"
            >
              Tải lại
            </button>
          </div>
        )}
        <details className="border-b border-line px-4 py-2">
          <summary className="min-h-11 cursor-pointer py-2">Cài ứng dụng</summary>
          <p className="pb-3">
            iPhone/iPad: mở bằng Safari → Chia sẻ → Thêm vào Màn hình chính. Android: mở menu Chrome
            → Cài đặt ứng dụng hoặc Thêm vào Màn hình chính. Nếu chưa cài được, tiếp tục dùng trình
            duyệt.
          </p>
        </details>
      </div>
      <fieldset disabled={state.offline} className="m-0 min-w-0 border-0 p-0">
        <Fragment key={state.identityVersion}>{children}</Fragment>
      </fieldset>
    </>
  );
}
