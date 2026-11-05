import { createApiClient } from '../../api/client';
import type { components } from '../../api/schema';
import { ApiProblem, mapProblem } from '../../app/problems';

export type CurrentUser = components['schemas']['MeDto'];
export type LoginInput = components['schemas']['LoginDto'];
export type ChangePasswordInput = components['schemas']['ChangePasswordDto'];

function csrfCookie(): string | undefined {
  const value = document.cookie
    .split(';')
    .map((s) => s.trim())
    .find((s) => s.startsWith('__Host-sa_csrf='));
  if (!value) return undefined;
  try {
    return decodeURIComponent(value.slice('__Host-sa_csrf='.length));
  } catch {
    return undefined;
  }
}

/** Session/CSRF stay in cookies and memory only. Every caller uses the typed generated client. */
export function createSessionApi(
  onExpired: () => void,
  /** 403 PASSWORD_CHANGE_REQUIRED (CR-004): the account was flagged since the screen last loaded. */
  onPasswordChangeRequired?: () => void,
) {
  const client = createApiClient(new URL('/api/v1', window.location.origin).href);
  let csrf: string | undefined;
  let generation = 0;
  const requests = new WeakMap<Request, number>();
  const reset = () => {
    generation++;
    csrf = undefined;
  };

  client.use({
    onRequest({ request }) {
      const outgoing = new Request(request, { credentials: 'same-origin' });
      if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(outgoing.method)) {
        const token = csrf ?? csrfCookie();
        if (token) outgoing.headers.set('X-CSRF-Token', token);
      }
      requests.set(outgoing, generation);
      return outgoing;
    },
    async onResponse({ request, response }) {
      if (response.ok) return response;
      let body: unknown;
      try {
        body = await response.clone().json();
      } catch {
        /* A proxy may return HTML. */
      }
      if (
        response.status === 401 &&
        !new URL(request.url).pathname.endsWith('/auth/login') &&
        requests.get(request) === generation
      ) {
        reset();
        onExpired();
      }
      if (
        response.status === 403 &&
        (body as { code?: unknown } | undefined)?.code === 'PASSWORD_CHANGE_REQUIRED'
      )
        onPasswordChangeRequired?.();
      throw mapProblem(response.status, body, request.method);
    },
  });

  return {
    client,
    reset,
    async me(signal?: AbortSignal): Promise<CurrentUser> {
      const { data } = await client.GET('/auth/me', { signal });
      if (!data) throw new Error('Missing me response');
      return data;
    },
    async login(body: LoginInput): Promise<void> {
      const { data } = await client.POST('/auth/login', { body });
      if (!data) throw new Error('Missing login response');
      generation++;
      csrf = data.csrf_token;
    },
    /** The server ends every session and opens a new one; its CSRF token replaces the old one. */
    async changePassword(body: ChangePasswordInput): Promise<void> {
      const { data } = await client.POST('/auth/password', { body });
      if (!data) throw new Error('Missing change-password response');
      generation++;
      csrf = data.csrf_token;
    },
    async logout(expectedUserId: string): Promise<void> {
      try {
        await client.POST('/auth/logout');
      } catch (error) {
        if (!(error instanceof ApiProblem) || error.code !== 'CSRF_INVALID') throw error;
        // Refresh session/cookie once. No business payload is automatically replayed here.
        const { data: refreshed } = await client.GET('/auth/me');
        if (refreshed?.id !== expectedUserId) {
          reset();
          onExpired();
          throw mapProblem(401, { code: 'UNAUTHENTICATED' });
        }
        csrf = undefined;
        try {
          await client.POST('/auth/logout');
        } catch (retryError) {
          if (retryError instanceof ApiProblem && retryError.code === 'CSRF_INVALID') {
            reset();
            onExpired();
          }
          throw retryError;
        }
      }
      reset();
    },
  };
}
