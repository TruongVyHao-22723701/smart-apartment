/* Build substitutes both placeholders; this file is not served in development. */
const CACHE = 'sa-shell-__SHELL_VERSION__';
const SHELL = __SHELL_ASSETS__;
const allowed = new Set(SHELL);

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) =>
        cache.addAll(
          SHELL.map((url) => new Request(url, { cache: 'reload', credentials: 'omit' })),
        ),
      ),
  );
  // Updates wait for an explicit user action; never interrupt a form automatically.
});

self.addEventListener('message', (event) => {
  if (event.data?.type === 'ACTIVATE_UPDATE') event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then(async (names) => {
      await Promise.all(
        names
          .filter((name) => name.startsWith('sa-shell-') && name !== CACHE)
          .map((name) => caches.delete(name)),
      );
      await self.clients.claim();
    }),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  // Do not even call respondWith for sensitive/unknown requests, writes or third parties.
  if (
    request.method !== 'GET' ||
    url.origin !== self.location.origin ||
    /^\/(api|files)(\/|$)/.test(url.pathname) ||
    url.search
  )
    return;
  if (url.pathname.startsWith('/assets/') && !allowed.has(url.pathname)) return;
  if (request.mode === 'navigate' || url.pathname === '/index.html') {
    // Always the public build-time HTML, never a cached API/SSR/navigation response.
    // Keep HTML paired with its versioned chunks until the user activates an update.
    event.respondWith(
      caches
        .open(CACHE)
        .then(async (cache) => (await cache.match('/index.html')) ?? fetch(request)),
    );
    return;
  }
  if (!allowed.has(url.pathname)) return;
  // Stale-while-revalidate for build assets only; never extend the allowlist at runtime.
  const refresh = fetch(new Request(request, { cache: 'no-store', credentials: 'omit' })).then(
    async (response) => {
      if (response.ok && response.type === 'basic' && !response.redirected) {
        const cache = await caches.open(CACHE);
        await cache.put(url.pathname, response.clone());
      }
      return response;
    },
  );
  event.waitUntil(refresh.catch(() => undefined));
  event.respondWith(
    caches.open(CACHE).then(async (cache) => (await cache.match(url.pathname)) ?? refresh),
  );
});
