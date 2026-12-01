// Safety checks shared by db:reset and seed. Both are dev/CI tools: no image packages seed.mjs, this
// guard or db/tools/reset.mjs (the online seed of DEP-03 is online.mjs, with its own checks). NODE_ENV=production is refused whatever the host,
// because production is also Docker Compose and its database host may also be called `db`.
const LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '[::1]', 'db']);

/** Throws on production or on a non-local host (CI=true allows the CI service host, not production). */
export function assertDevOrCi(urls, tool) {
  if (process.env.NODE_ENV === 'production') {
    throw new Error(`${tool} is refused when NODE_ENV=production`);
  }
  for (const url of urls) {
    if (!LOCAL_HOSTS.has(url.hostname) && process.env.CI !== 'true') {
      throw new Error(`${tool} only runs on a local or CI database, not ${url.hostname}`);
    }
  }
}

/** SEED_QUIET=1 (or CI=true) keeps the generated passwords out of the console. */
export const quiet = () => process.env.CI === 'true' || process.env.SEED_QUIET === '1';
