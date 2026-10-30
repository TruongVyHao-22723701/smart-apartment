/** The nine roles of SRS §3 (table `role`, db/migrations/20261030180000_auth_iam.sql). */
export const ROLE_CODES = [
  'RESIDENT',
  'ADMIN_CSKH',
  'BQL_HEAD',
  'ACCOUNTANT',
  'TREASURER',
  'TECH',
  'GUARD',
  'SYSADMIN',
  'BQT_REP',
] as const;

export type RoleCode = (typeof ROLE_CODES)[number];

/** Short names used by security-design §5.2 and permission-matrix.json. */
export const ROLE_BY_ABBREVIATION: Readonly<Record<string, RoleCode>> = {
  RES: 'RESIDENT',
  HC: 'ADMIN_CSKH',
  BQL: 'BQL_HEAD',
  KT: 'ACCOUNTANT',
  TQ: 'TREASURER',
  KY: 'TECH',
  BV: 'GUARD',
  QT: 'SYSADMIN',
  BQT: 'BQT_REP',
};

export const isRoleCode = (value: string): value is RoleCode =>
  (ROLE_CODES as readonly string[]).includes(value);

/** Accepts a role code or the short name; undefined when it is neither. */
export function parseRole(value: string): RoleCode | undefined {
  if (isRoleCode(value)) return value;
  return ROLE_BY_ABBREVIATION[value];
}
