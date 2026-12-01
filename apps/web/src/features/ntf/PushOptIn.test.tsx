import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiProblem } from '../../app/problems';
import type { createSessionApi } from '../auth/session-api';
import { PushOptIn } from './PushOptIn';
import { RELEASE_TIMEOUT_MS, releaseDevicePush } from './push-device';

const get = vi.fn();
const post = vi.fn();
const api = { client: { GET: get, POST: post } } as unknown as ReturnType<typeof createSessionApi>;

const endpoint = 'https://fcm.googleapis.com/fcm/send/synthetic';
const keys = { p256dh: 'synthetic-p256dh', auth: 'synthetic-auth' };
const config = { enabled: true, eligible: true, public_key: 'AQAB' };

const subscription = {
  endpoint,
  toJSON: () => ({ endpoint, expirationTime: null, keys }),
  unsubscribe: vi.fn(async () => true),
};
const pushManager = {
  getSubscription: vi.fn(async (): Promise<typeof subscription | null> => null),
  subscribe: vi.fn(async () => subscription),
};
const getRegistration = vi.fn(async (): Promise<object | undefined> => ({ pushManager }));
const notification = {
  permission: 'default' as NotificationPermission,
  requestPermission: vi.fn(async (): Promise<NotificationPermission> => 'granted'),
};

/** jsdom has neither a service worker nor the Push API. */
function browser() {
  vi.stubGlobal('isSecureContext', true);
  vi.stubGlobal('PushManager', class {});
  vi.stubGlobal('Notification', notification);
  Object.defineProperty(navigator, 'serviceWorker', {
    configurable: true,
    value: { getRegistration },
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  notification.requestPermission.mockResolvedValue('granted');
  pushManager.getSubscription.mockResolvedValue(null);
  getRegistration.mockResolvedValue({ pushManager });
  get.mockResolvedValue({ data: config });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, 'serviceWorker');
});

const show = () => render(<PushOptIn api={api} />);
const turnOn = () => screen.findByRole('button', { name: 'Bật thông báo đẩy' });

describe('push opt-in (D-135)', () => {
  it.each([
    { ...config, enabled: false },
    { ...config, eligible: false, public_key: null },
  ])('stays hidden for %j', async (data) => {
    browser();
    get.mockResolvedValue({ data });
    const view = show();
    await waitFor(() => expect(get).toHaveBeenCalled());
    await Promise.resolve();
    expect(view.container.innerHTML).toBe('');
    expect(getRegistration).not.toHaveBeenCalled();
  });

  it('shows an API failure', async () => {
    get.mockRejectedValue(new ApiProblem(503, 'INTERNAL', { message: 'Lỗi tổng hợp' }));
    show();
    expect(await screen.findByText('Lỗi tổng hợp')).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('explains an unsupported browser', async () => {
    show();
    expect(await screen.findByText(/Thêm vào Màn hình chính/)).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('explains a missing service worker', async () => {
    browser();
    getRegistration.mockResolvedValue(undefined);
    show();
    expect(await screen.findByText(/Thêm vào Màn hình chính/)).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('asks permission only on click and sends only the endpoint and keys', async () => {
    browser();
    post.mockResolvedValue({ data: { subscribed: true } });
    show();
    const button = await turnOn();
    expect(notification.requestPermission).not.toHaveBeenCalled();
    fireEvent.click(button);
    expect(await screen.findByText('Đang bật trên thiết bị này.')).toBeTruthy();
    expect(pushManager.subscribe).toHaveBeenCalledWith({
      userVisibleOnly: true,
      applicationServerKey: new Uint8Array([1, 0, 1]),
    });
    expect(post).toHaveBeenCalledExactlyOnceWith('/me/push-subscriptions', {
      body: { endpoint, keys },
    });
  });

  it('says how to unblock a refused permission', async () => {
    browser();
    notification.requestPermission.mockResolvedValue('denied');
    show();
    fireEvent.click(await turnOn());
    expect(await screen.findByText(/Bạn đang chặn thông báo/)).toBeTruthy();
    expect(pushManager.subscribe).not.toHaveBeenCalled();
    expect(post).not.toHaveBeenCalled();
  });

  it('drops the new browser subscription when the server refuses it', async () => {
    browser();
    post.mockRejectedValue(
      new ApiProblem(409, 'STATE_CONFLICT', { message: 'Thông báo đẩy đang tắt' }),
    );
    show();
    fireEvent.click(await turnOn());
    expect(await screen.findByText('Thông báo đẩy đang tắt')).toBeTruthy();
    expect(subscription.unsubscribe).toHaveBeenCalledOnce();
    expect(screen.getByText('Đang tắt trên thiết bị này.')).toBeTruthy();
  });

  it('is off when the server does not know the browser subscription', async () => {
    browser();
    pushManager.getSubscription.mockResolvedValue(subscription);
    post.mockResolvedValue({ data: { subscribed: false } });
    show();
    expect(await turnOn()).toBeTruthy();
    expect(post).toHaveBeenCalledWith('/me/push-subscriptions/check', { body: { endpoint } });
  });

  it('turns off on the server and in the browser', async () => {
    browser();
    pushManager.getSubscription.mockResolvedValue(subscription);
    post.mockImplementation(async (path: string) => ({
      data: { subscribed: path.endsWith('/check') },
    }));
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Tắt thông báo đẩy' }));
    expect(await turnOn()).toBeTruthy();
    expect(post).toHaveBeenCalledWith('/me/push-subscriptions/remove', { body: { endpoint } });
    expect(subscription.unsubscribe).toHaveBeenCalledOnce();
  });
});

describe('releasing the device before sign-out', () => {
  it('removes the subscription on the server and in the browser', async () => {
    browser();
    pushManager.getSubscription.mockResolvedValue(subscription);
    post.mockResolvedValue({ data: { subscribed: false } });
    await releaseDevicePush(api);
    expect(post).toHaveBeenCalledWith('/me/push-subscriptions/remove', {
      body: { endpoint },
      signal: expect.any(AbortSignal),
    });
    expect(subscription.unsubscribe).toHaveBeenCalledOnce();
  });

  it('does nothing without push support and swallows every failure', async () => {
    await releaseDevicePush(api);
    expect(post).not.toHaveBeenCalled();
    browser();
    pushManager.getSubscription.mockResolvedValue(subscription);
    post.mockRejectedValue(new TypeError('Offline'));
    subscription.unsubscribe.mockRejectedValueOnce(new Error('synthetic'));
    await expect(releaseDevicePush(api)).resolves.toBeUndefined();
    getRegistration.mockRejectedValue(new Error('synthetic'));
    await expect(releaseDevicePush(api)).resolves.toBeUndefined();
  });

  it('gives up on a hanging server, aborts the request and still unsubscribes', async () => {
    browser();
    vi.useFakeTimers();
    pushManager.getSubscription.mockResolvedValue(subscription);
    post.mockReturnValue(new Promise(() => undefined));
    const done = vi.fn();
    void releaseDevicePush(api).then(done);
    await vi.advanceTimersByTimeAsync(RELEASE_TIMEOUT_MS - 1);
    expect(done).not.toHaveBeenCalled();
    expect(subscription.unsubscribe).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(1);
    expect(done).toHaveBeenCalled();
    const [, options] = post.mock.calls[0] as [string, { signal: AbortSignal }];
    expect(options.signal.aborted).toBe(true);
  });
});
