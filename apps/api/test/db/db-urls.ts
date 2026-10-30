/** Connection URLs for DB-backed tests: sa_app (runtime) and sa_owner (migrations, object owner). */
export const appUrl = process.env.DATABASE_URL;
export const ownerUrl = process.env.OWNER_DATABASE_URL;

// Only a local run without a database may skip DB-backed tests; CI must run them.
if (process.env.CI && (!appUrl || !ownerUrl)) {
  throw new Error('DATABASE_URL and OWNER_DATABASE_URL must be set in CI');
}

export const hasDb = Boolean(appUrl && ownerUrl);

/** Runs `fn` and returns the PostgreSQL SQLSTATE it failed with (undefined if it succeeded). */
export async function sqlState(fn: () => Promise<unknown>): Promise<string | undefined> {
  try {
    await fn();
    return undefined;
  } catch (err) {
    return (err as { code?: string }).code;
  }
}
