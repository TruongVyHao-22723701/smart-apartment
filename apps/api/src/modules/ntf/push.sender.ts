import { Logger } from '@nestjs/common';
import { sendNotification, WebPushError } from 'web-push';

/** Web Push settings (D-135). Keys come from the environment only (never from the repo or the DB). */
export interface PushConfig {
  publicKey: string;
  privateKey: string;
  /** `mailto:` or `https:` contact the push services ask for (RFC 8292). */
  subject: string;
}

/** Injection token; `disabled` when the flag is off or a key is missing. */
export const PUSH_CONFIG = Symbol('ntf-push-config');
export type PushSettings = PushConfig | 'disabled';

const SEND_TIMEOUT_MS = 5_000;
/** How long a push service keeps a message for a device that is offline. */
const TTL_SECONDS = 24 * 60 * 60;

/** Decoded length of a base64url text, or 0 when it is not base64url. */
export function base64urlLength(value: string): number {
  return /^[A-Za-z0-9_-]+$/.test(value) ? Buffer.from(value, 'base64url').length : 0;
}

/**
 * The notification flag: nothing is sent unless `WEB_PUSH_ENABLED=true` and the three VAPID values are
 * present and well formed. A wrong value turns push off with a warning that never shows the value.
 */
export function readPushSettings(env: NodeJS.ProcessEnv = process.env): PushSettings {
  if (env.WEB_PUSH_ENABLED !== 'true') return 'disabled';
  const publicKey = env.VAPID_PUBLIC_KEY ?? '';
  const privateKey = env.VAPID_PRIVATE_KEY ?? '';
  const subject = env.VAPID_SUBJECT ?? '';
  if (
    base64urlLength(publicKey) !== 65 ||
    base64urlLength(privateKey) !== 32 ||
    !/^(mailto:|https:\/\/)\S+$/.test(subject)
  ) {
    new Logger('WebPush').warn('Web Push is off: VAPID_* is missing or malformed');
    return 'disabled';
  }
  return { publicKey, privateKey, subject };
}

/**
 * The server posts to the address a browser gives it, so only the push services of the common browsers
 * are accepted (no request to an address of the caller's choosing).
 */
const PUSH_HOSTS = [
  /^fcm\.googleapis\.com$/,
  /^android\.googleapis\.com$/,
  /(^|\.)push\.services\.mozilla\.com$/,
  /(^|\.)push\.apple\.com$/,
  /(^|\.)notify\.windows\.com$/,
];

export function isPushEndpoint(value: string): boolean {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  return (
    url.protocol === 'https:' &&
    url.port === '' &&
    url.username === '' &&
    url.password === '' &&
    PUSH_HOSTS.some((host) => host.test(url.hostname))
  );
}

export interface PushTarget {
  endpoint: string;
  p256dh: string;
  auth: string;
}

export interface PushPayload {
  title: string;
  body: string;
  /** Same-origin path the notification opens. */
  url: string;
  /** A newer notification with the same tag replaces the older one on the device. */
  tag: string;
  urgent: boolean;
}

/** `gone`: the subscription no longer exists and must be revoked. */
export type SendOutcome = { ok: true } | { ok: false; gone: boolean; error: string };

export abstract class PushSender {
  abstract send(config: PushConfig, target: PushTarget, payload: PushPayload): Promise<SendOutcome>;
}

export class WebPushSender extends PushSender {
  async send(config: PushConfig, target: PushTarget, payload: PushPayload): Promise<SendOutcome> {
    const { urgent, ...message } = payload;
    try {
      await sendNotification(
        { endpoint: target.endpoint, keys: { p256dh: target.p256dh, auth: target.auth } },
        JSON.stringify(message),
        {
          vapidDetails: config,
          TTL: TTL_SECONDS,
          timeout: SEND_TIMEOUT_MS,
          urgency: urgent ? 'high' : 'normal',
        },
      );
      return { ok: true };
    } catch (err) {
      // Only the status code is kept: the library's message and body can quote the endpoint.
      const status = err instanceof WebPushError ? err.statusCode : undefined;
      return {
        ok: false,
        gone: status === 404 || status === 410,
        error: status === undefined ? 'PUSH_UNREACHABLE' : `PUSH_HTTP_${status}`,
      };
    }
  }
}
