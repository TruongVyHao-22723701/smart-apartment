// Checks of the "next month" loader (DEMO-2), made before any database connection. Pure: no database, no file.
// The loader adds the readings of period 2026-12 to a demo database. It must never reach production data, so on top
// of the confirmation of the online seed (online-guard.mjs) an online run is accepted only for a host whose first
// label is `staging`; a local run is accepted only for a dev/CI database (guard.mjs, checked by the caller).
import { checkConfirmation, OnlineSeedRefused } from './online-guard.mjs';

export const STAGING_LABEL = 'staging';

/** Throws OnlineSeedRefused unless this is a confirmed staging host. Call only when APP_ORIGINS is set. */
export function checkStagingOnly(argv, env) {
  checkConfirmation(argv, env);
  const host = new URL(env.APP_ORIGINS).host;
  if (host.split('.')[0] !== STAGING_LABEL) {
    throw new OnlineSeedRefused(
      `chỉ chạy trên staging (host đầu tiên phải là "${STAGING_LABEL}"), không chạy trên ${host}`,
    );
  }
}
