import { useEffect, useState } from 'react';
import { ProblemNotice, problemOf, type UiProblem } from '../../app/problems';
import { Button } from '../../ui';
import type { createSessionApi } from '../auth/session-api';
import {
  applicationServerKey,
  deviceSubscription,
  pushRegistration,
  pushSupported,
} from './push-device';

type Device = 'checking' | 'unsupported' | 'denied' | 'unknown' | 'off' | 'on';

const STATUS: Record<Device, string> = {
  checking: 'Đang kiểm tra thiết bị…',
  unsupported:
    'Thiết bị này chưa dùng được thông báo đẩy. Hãy tải lại trang; trên iPhone cần "Thêm vào Màn hình chính" rồi mở ứng dụng từ biểu tượng đó.',
  denied:
    'Bạn đang chặn thông báo. Để bật lại: mở cài đặt trang web của trình duyệt (hoặc Cài đặt điện thoại, mục Thông báo), cho phép thông báo cho Smart Apartment rồi tải lại trang.',
  unknown: 'Chưa kiểm tra được trạng thái trên thiết bị này.',
  off: 'Đang tắt trên thiết bị này.',
  on: 'Đang bật trên thiết bị này.',
};

const BROWSER_FAILED = 'Không bật được thông báo trên thiết bị này. Hãy tải lại trang rồi thử lại.';

/**
 * Opt-in Web Push of this device (D-135, the external channel of FR-NTF-05). Permission is asked only
 * when the resident presses the button. Hidden when push is off or the person is not eligible.
 */
export function PushOptIn({ api }: { api: ReturnType<typeof createSessionApi> }) {
  const [publicKey, setPublicKey] = useState<string>();
  const [device, setDevice] = useState<Device>('checking');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<UiProblem | null>(null);

  useEffect(() => {
    const abort = new AbortController();
    api.client
      .GET('/me/push', { signal: abort.signal })
      .then(({ data }) => {
        if (abort.signal.aborted || !data?.enabled || !data.eligible || !data.public_key) return;
        setPublicKey(data.public_key);
      })
      .catch((error: unknown) => {
        if (!abort.signal.aborted) setProblem(problemOf(error, 'GET'));
      });
    return () => abort.abort();
  }, [api]);

  useEffect(() => {
    if (!publicKey) return;
    let active = true;
    // On means both: the browser holds a subscription and the server has it for this account.
    // The check is a POST, so it is left to finish: the PWA runtime counts an aborted POST as unknown.
    const read = async (): Promise<Device> => {
      if (!(await pushRegistration())) return 'unsupported';
      if (Notification.permission === 'denied') return 'denied';
      const subscription = await deviceSubscription();
      if (!subscription) return 'off';
      const { data } = await api.client.POST('/me/push-subscriptions/check', {
        body: { endpoint: subscription.endpoint },
      });
      return data?.subscribed ? 'on' : 'off';
    };
    read()
      .then((state) => {
        if (active) setDevice(state);
      })
      .catch((error: unknown) => {
        if (!active) return;
        setDevice('unknown');
        setProblem(problemOf(error, 'GET'));
      });
    return () => {
      active = false;
    };
  }, [api, publicKey]);

  async function enable(key: string) {
    setBusy(true);
    setProblem(null);
    let created: PushSubscription | undefined;
    try {
      // Must stay the first await of the click: Safari only prompts during a user gesture.
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        setDevice(permission === 'denied' ? 'denied' : 'off');
        return;
      }
      const registration = await pushRegistration();
      if (!registration) {
        setDevice('unsupported');
        return;
      }
      // An older subscription may belong to another account or an older server key.
      await (await registration.pushManager.getSubscription())?.unsubscribe();
      created = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: applicationServerKey(key),
      });
      const { endpoint, keys } = created.toJSON();
      const { data } = await api.client.POST('/me/push-subscriptions', {
        body: {
          endpoint: endpoint!,
          keys: { p256dh: keys!.p256dh!, auth: keys!.auth! },
        },
      });
      setDevice(data?.subscribed ? 'on' : 'off');
    } catch (error) {
      await created?.unsubscribe().catch(() => undefined);
      setDevice('off');
      setProblem(created ? problemOf(error) : { message: BROWSER_FAILED });
    } finally {
      setBusy(false);
    }
  }

  async function disable() {
    setBusy(true);
    setProblem(null);
    try {
      const subscription = await deviceSubscription();
      if (subscription) {
        await api.client.POST('/me/push-subscriptions/remove', {
          body: { endpoint: subscription.endpoint },
        });
        // The server has already dropped it, so nothing more is sent even if this fails.
        await subscription.unsubscribe().catch(() => undefined);
      }
      setDevice('off');
    } catch (error) {
      setProblem(problemOf(error));
    } finally {
      setBusy(false);
    }
  }

  if (!publicKey) return <ProblemNotice problem={problem} />;
  const shown: Device = pushSupported() ? device : 'unsupported';
  return (
    <section
      aria-labelledby="push-title"
      className="space-y-3 rounded-control border border-slate-300 bg-white p-4"
    >
      <h2 id="push-title" className="text-lg font-semibold">
        Thông báo đẩy trên thiết bị
      </h2>
      <p className="text-muted">
        Chỉ báo khi phản ánh của bạn có cập nhật, nhắc phí và cảnh báo khẩn. Thông báo không kèm số
        tiền hay thông tin cá nhân; mở ứng dụng để xem chi tiết.
      </p>
      <p role="status">{STATUS[shown]}</p>
      <ProblemNotice problem={problem} />
      {(shown === 'off' || shown === 'unknown') && (
        <Button variant="secondary" disabled={busy} onClick={() => void enable(publicKey)}>
          {busy ? 'Đang bật…' : 'Bật thông báo đẩy'}
        </Button>
      )}
      {shown === 'on' && (
        <Button variant="secondary" disabled={busy} onClick={() => void disable()}>
          {busy ? 'Đang tắt…' : 'Tắt thông báo đẩy'}
        </Button>
      )}
    </section>
  );
}
