// @vitest-environment node
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, it, vi } from 'vitest';

function harness() {
  const origin = 'https://smart-apartment.local';
  const handlers: Record<string, (event: object) => void> = {};
  const entries = new Map<string, Response>();
  const cache = {
    addAll: vi.fn(async (requests: Request[]) => {
      requests.forEach((request) =>
        entries.set(new URL(request.url).pathname, new Response('public-shell')),
      );
    }),
    match: vi.fn(async (key: string) => entries.get(key)),
    put: vi.fn(async (key: string, response: Response) => {
      entries.set(key, response);
    }),
  };
  const fetch = vi.fn(async () => {
    const response = new Response('new-static-content');
    Object.defineProperty(response, 'type', { value: 'basic' });
    return response;
  });
  const caches = {
    open: vi.fn(async () => cache),
    keys: vi.fn(async () => ['sa-shell-old', 'other-app']),
    delete: vi.fn(),
  };
  const self = {
    location: { origin },
    addEventListener: (name: string, handler: (event: object) => void) => {
      handlers[name] = handler;
    },
    skipWaiting: vi.fn(),
    registration: { showNotification: vi.fn(async () => undefined) },
    clients: {
      claim: vi.fn(),
      matchAll: vi.fn(async (): Promise<{ url: string; focus: () => unknown }[]> => []),
      openWindow: vi.fn(async () => undefined),
    },
  };
  const source = readFileSync(new URL('./worker.js', import.meta.url), 'utf8')
    .replace('__SHELL_VERSION__', 'test')
    .replace(
      '__SHELL_ASSETS__',
      JSON.stringify([
        '/index.html',
        '/assets/app.js',
        '/assets/app.css',
        '/manifest.webmanifest',
        '/icon-192.png',
        '/icon-512.png',
      ]),
    );
  runInNewContext(source, {
    self,
    caches,
    fetch,
    URL,
    Set,
    Request: class extends Request {
      constructor(input: string | Request, init?: RequestInit) {
        super(typeof input === 'string' ? new URL(input, origin) : input, init);
      }
    },
  });
  const dispatch = (type: string, extras: object = {}) => {
    const waiting: Promise<unknown>[] = [];
    const event = {
      ...extras,
      waitUntil: (promise: Promise<unknown>) => {
        waiting.push(promise);
      },
      respondWith: vi.fn(),
    };
    handlers[type]!(event);
    return { event, done: Promise.all(waiting) };
  };
  const get = (path: string, method = 'GET', mode = 'cors') => {
    const request = new Request(new URL(path, origin), { method });
    Object.defineProperty(request, 'mode', { value: mode });
    return dispatch('fetch', { request });
  };
  return { cache, caches, self, fetch, entries, dispatch, get };
}

describe('service worker shell boundary', () => {
  it('pre-caches only the public build allowlist without credentials and waits for explicit activation', async () => {
    const h = harness();
    await h.dispatch('install').done;
    expect([...h.entries.keys()]).toEqual([
      '/index.html',
      '/assets/app.js',
      '/assets/app.css',
      '/manifest.webmanifest',
      '/icon-192.png',
      '/icon-512.png',
    ]);
    for (const request of h.cache.addAll.mock.calls[0]![0])
      expect(request.credentials).toBe('omit');
    expect(h.self.skipWaiting).not.toHaveBeenCalled();
    await h.dispatch('message', { data: { type: 'ACTIVATE_UPDATE' } }).done;
    expect(h.self.skipWaiting).toHaveBeenCalledOnce();
    await h.dispatch('activate').done;
    expect(h.caches.delete).toHaveBeenCalledExactlyOnceWith('sa-shell-old');
  });

  it('never intercepts API/files, writes, third parties, query URLs or unknown assets, even with a poisoned cache', async () => {
    const h = harness();
    h.entries.set('/api/v1/auth/me', new Response('must-never-be-served'));
    for (const path of [
      '/api',
      '/api/v1/auth/me',
      '/api/v1/health',
      '/files/abc',
      'https://other.invalid/assets/app.js',
      '/assets/unknown.js',
      '/assets/app.js?secret=x',
    ]) {
      for (const mode of ['cors', 'navigate'])
        expect(h.get(path, 'GET', mode).event.respondWith).not.toHaveBeenCalled();
    }
    expect(h.get('/assets/app.js', 'POST').event.respondWith).not.toHaveBeenCalled();
    expect(h.cache.match).not.toHaveBeenCalled();
    expect(h.cache.put).not.toHaveBeenCalled();
  });

  it('serves only the pinned shell for offline navigation and revalidates allowlisted assets', async () => {
    const h = harness();
    await h.dispatch('install').done;
    h.fetch.mockRejectedValueOnce(new TypeError('Offline'));
    const asset = h.get('/assets/app.js');
    const cached = await asset.event.respondWith.mock.calls[0]![0];
    expect(await cached.text()).toBe('public-shell');
    await asset.done;
    const nav = h.get('/admin/accounts', 'GET', 'navigate');
    expect(await (await nav.event.respondWith.mock.calls[0]![0]).text()).toBe('public-shell');
    expect(h.fetch).toHaveBeenCalledTimes(1);
    // Supply a real Request for the revalidation path.
    const request = new Request('https://smart-apartment.local/assets/app.css');
    const fresh = h.dispatch('fetch', { request });
    await fresh.done;
    expect(h.cache.put).toHaveBeenCalledWith('/assets/app.css', expect.any(Response));
    expect([...h.entries.keys()].every((key) => !/^\/(api|files)/.test(key))).toBe(true);
  });
});

describe('service worker web push (D-135)', () => {
  it('shows the pushed text and keeps its path for the click', async () => {
    const h = harness();
    const payload = { title: 'Nhắc phí', body: 'Mở ứng dụng.', url: '/notifications', tag: 'd-1' };
    await h.dispatch('push', { data: { json: () => payload } }).done;
    expect(h.self.registration.showNotification).toHaveBeenCalledWith('Nhắc phí', {
      body: 'Mở ứng dụng.',
      tag: 'd-1',
      icon: '/icon-192.png',
      data: { url: '/notifications' },
    });
  });

  const unreadable = () => {
    throw new SyntaxError('synthetic');
  };

  it.each([
    ['unreadable', { json: unreadable }],
    ['null', { json: () => null }],
    ['absent', null],
  ])('still shows a generic notice for a %s payload', async (_name, data) => {
    const h = harness();
    await h.dispatch('push', { data }).done;
    expect(h.self.registration.showNotification).toHaveBeenCalledWith(
      'Smart Apartment',
      expect.objectContaining({
        body: 'Bạn có thông báo mới. Mở ứng dụng để xem.',
        icon: '/icon-192.png',
      }),
    );
  });

  const click = async (h: ReturnType<typeof harness>, url: unknown) => {
    const notification = { close: vi.fn(), data: { url } };
    await h.dispatch('notificationclick', { notification }).done;
    expect(notification.close).toHaveBeenCalledOnce();
  };

  it('focuses a window already on the path and opens a new one otherwise, without navigating', async () => {
    const h = harness();
    const origin = h.self.location.origin;
    const other = { url: `${origin}/meters`, focus: vi.fn(), navigate: vi.fn() };
    const ticket = { url: `${origin}/tickets/7`, focus: vi.fn() };
    h.self.clients.matchAll.mockResolvedValue([other, ticket]);
    await click(h, '/tickets/7');
    expect(ticket.focus).toHaveBeenCalledOnce();
    expect(h.self.clients.openWindow).not.toHaveBeenCalled();
    await click(h, '/tickets/8');
    expect(h.self.clients.openWindow).toHaveBeenCalledExactlyOnceWith(`${origin}/tickets/8`);
    expect(other.focus).not.toHaveBeenCalled();
    expect(other.navigate).not.toHaveBeenCalled();
  });

  it.each([
    'https://other.invalid/x',
    '//other.invalid/x',
    '/\\other.invalid/x',
    '/\t/other.invalid/x',
    '/\\[',
    'tickets/7',
    undefined,
    7,
  ])('opens the notice list for the unsafe or missing url %j', async (url) => {
    const h = harness();
    await click(h, url);
    expect(h.self.clients.openWindow).toHaveBeenCalledExactlyOnceWith(
      `${h.self.location.origin}/notifications`,
    );
  });
});
