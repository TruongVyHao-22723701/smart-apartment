import type { createSessionApi } from '../auth/session-api';

type Api = ReturnType<typeof createSessionApi>;

/** How long sign-out waits for this device to stop receiving push before it goes on anyway. */
export const RELEASE_TIMEOUT_MS = 3_000;

export function pushSupported(): boolean {
  return (
    window.isSecureContext &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

/**
 * The registered shell worker, if any. Only production builds register one (`pwa/register.ts`), so
 * this never waits for `serviceWorker.ready`, which would stay pending forever without a worker.
 */
export async function pushRegistration(): Promise<ServiceWorkerRegistration | undefined> {
  if (!pushSupported()) return undefined;
  try {
    return await navigator.serviceWorker.getRegistration();
  } catch {
    return undefined;
  }
}

export async function deviceSubscription(): Promise<PushSubscription | null> {
  return (await (await pushRegistration())?.pushManager.getSubscription()) ?? null;
}

/** VAPID public key (base64url) in the form `pushManager.subscribe` takes in every browser. */
export function applicationServerKey(publicKey: string) {
  const base64 = publicKey.replaceAll('-', '+').replaceAll('_', '/');
  return Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
}

/**
 * Before sign-out (D-135): the next person on this device must not get these notifications. Best
 * effort and bounded: it never throws and never holds sign-out longer than the timeout.
 */
export async function releaseDevicePush(api: Api): Promise<void> {
  // A plain abort (not `AbortSignal.timeout`): the PWA runtime reads any other error as "offline",
  // which would block the sign-out that follows.
  const abort = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const expired = new Promise<void>((resolve) => {
    timer = setTimeout(() => {
      abort.abort();
      resolve();
    }, RELEASE_TIMEOUT_MS);
  });
  const release = async () => {
    const subscription = await deviceSubscription();
    if (!subscription) return;
    // Side by side: a slow server must not keep the browser subscription alive.
    await Promise.allSettled([
      api.client.POST('/me/push-subscriptions/remove', {
        body: { endpoint: subscription.endpoint },
        signal: abort.signal,
      }),
      subscription.unsubscribe(),
    ]);
  };
  try {
    await Promise.race([release(), expired]);
  } catch {
    // Sign-out goes on; a subscription left on the server is revoked when a send finds it gone.
  } finally {
    clearTimeout(timer);
  }
}
