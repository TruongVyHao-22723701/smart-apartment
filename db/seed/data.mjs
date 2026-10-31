// Base seed data (T08-L0A-11, DS-1 partial). Pure and deterministic: no database, no randomness.
// Everything here is synthetic (D-022): names say so, logins use the reserved domain example.test.
// Tables project, building, user_account and role_assignment carry no data_origin column, so the
// label is in the names and the login domain.

/** Fixed instant used instead of now(), so two resets give the same rows. */
export const SEED_TIME = '2026-01-01T00:00:00Z';
export const SEED_DATE = '2026-01-01';

export const PROJECT = { name: 'Dự án Demo (dữ liệu tổng hợp)' };

export const BUILDINGS = [
  { code: 'A', name: 'Tòa A (tổng hợp)' },
  { code: 'B', name: 'Tòa B (tổng hợp)' },
];

/**
 * One account per role the base tables can hold. `building` is a building code for a building-scoped
 * assignment, absent for a global one. RESIDENT is missing on purpose: its assignment is unit-scoped
 * and table `unit` does not exist yet (module RES, a later slice).
 * person_id is a placeholder until table person exists (S01).
 */
export const ACCOUNTS = [
  { login: 'sysadmin.demo@example.test', role: 'SYSADMIN' },
  { login: 'bql.demo@example.test', role: 'BQL_HEAD' },
  { login: 'cskh.demo@example.test', role: 'ADMIN_CSKH' },
  { login: 'ketoan.demo@example.test', role: 'ACCOUNTANT' },
  { login: 'thuquy.demo@example.test', role: 'TREASURER' },
  { login: 'bqt.demo@example.test', role: 'BQT_REP' },
  { login: 'kythuat.toa-a.demo@example.test', role: 'TECH', building: 'A' },
  { login: 'kythuat.toa-b.demo@example.test', role: 'TECH', building: 'B' },
  { login: 'baove.toa-a.demo@example.test', role: 'GUARD', building: 'A' },
];

/** Fixed person_id of the n-th account (1-based order of ACCOUNTS). */
export const personId = (index) => String(1_000_000 + index);
