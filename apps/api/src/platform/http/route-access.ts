import { SetMetadata } from '@nestjs/common';

/** Metadata read by the auth PolicyGuard; kept in the platform so platform routes can declare it. */
export const ACTION_KEY = 'sa:action';
/** Marker for routes that only need a live session and act on the caller's own data. */
export const SESSION_ONLY = Symbol('session-only');

/**
 * "Session" in the api-contract: no role is needed. Either the answer holds the caller's own data only
 * (`/auth/me`, `/auth/logout`, `GET /me/alerts`, `GET /jobs/{id}`), or the route is "by object" and the
 * service checks the loaded object itself (`GET /files/{id}`). Never use it for data of other people
 * without such an object check.
 */
export const SessionOnly = () => SetMetadata(ACTION_KEY, SESSION_ONLY);
