/** Order matches ui-flows §2 (KT precedes TQ within their shared row). */
// U1 / D-100: shell selection is UI convenience; the server always decides authorization.
export const ROLE_SHELLS = [
  { code: 'RESIDENT', label: 'Cư dân', mobile: true },
  { code: 'ADMIN_CSKH', label: 'Hành chính / CSKH', mobile: false },
  { code: 'BQL_HEAD', label: 'Trưởng / phó ban quản lý', mobile: false },
  { code: 'BQT_REP', label: 'Ban quản trị', mobile: false },
  { code: 'ACCOUNTANT', label: 'Kế toán', mobile: false },
  { code: 'TREASURER', label: 'Thủ quỹ', mobile: false },
  { code: 'TECH', label: 'Kỹ thuật', mobile: true },
  { code: 'GUARD', label: 'Bảo vệ', mobile: true },
  { code: 'SYSADMIN', label: 'Quản trị hệ thống', mobile: false },
] as const;

export type ShellRole = (typeof ROLE_SHELLS)[number];
