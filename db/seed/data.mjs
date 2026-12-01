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

/** DS-1 shape (success-criteria §7): parameters, not facts about a real building. */
export const FLOORS = 10;
export const UNITS_PER_FLOOR = 6;
/** Area (m² × 100) by position on the floor; synthetic values. */
const AREA_BY_POSITION = [6_850, 7_420, 9_160, 9_160, 7_420, 6_850];

/** Unit of the demo resident and the unit left without area (EX-302 is tested on it in S06). */
export const RESIDENT_UNIT = 'A-0101';
export const UNIT_WITHOUT_AREA = 'B-1006';

/** `A-0305` = building A, floor 3, unit 5. */
export const unitCode = (building, floor, position) =>
  `${building}-${String(floor).padStart(2, '0')}${String(position).padStart(2, '0')}`;

/** Every unit of DS-1, in insert order (building, floor, position). */
export function units() {
  const rows = [];
  for (const b of BUILDINGS) {
    for (let floor = 1; floor <= FLOORS; floor++) {
      for (let position = 1; position <= UNITS_PER_FLOOR; position++) {
        const code = unitCode(b.code, floor, position);
        const noArea = code === UNIT_WITHOUT_AREA;
        rows.push({
          building: b.code,
          floor,
          code,
          areaM2x100: noArea ? null : AREA_BY_POSITION[position - 1],
          areaType: noArea ? null : 'thong_thuy',
          occupancyStatus: code === RESIDENT_UNIT ? 'occupied' : 'vacant',
        });
      }
    }
  }
  return rows;
}

/**
 * One account per role the base tables can hold. `building` is a building code for a building-scoped
 * assignment, absent for a global one. `unit` is a unit code for the unit-scoped RESIDENT assignment
 * (a real row since S01-1). Every account has a person (PEOPLE, same order, S01-2).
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
  { login: 'cudan.demo@example.test', role: 'RESIDENT', building: 'A', unit: RESIDENT_UNIT },
  { login: 'baove.toa-a.demo@example.test', role: 'GUARD', building: 'A' },
  // CR-004 (D-107): the only account created with the forced-change flag, for the e2e of the screen.
  // A guard of building B, not a Kỹ thuật: maintenance work must never be assigned to it (QA-19).
  { login: 'doimatkhau.demo@example.test', role: 'GUARD', building: 'B', mustChangePassword: true },
];

const two = (n) => String(n).padStart(2, '0');

/** Synthetic person n (1-based): the name says so, the phone is in a fixed block, the mail is example.test. */
const person = (n, fullName) => ({
  fullName: `${fullName} Demo-${two(n)}`,
  phone: `09000000${two(n)}`,
  email: `nguoi.demo${two(n)}@example.test`,
});

/** Names for the people of the extra DS-2 cases (no login). */
const EXTRA_NAMES = ['Trần Thị', 'Lê Văn', 'Phạm Thị'];

/**
 * Persons, in insert order: the n-th person of the first ACCOUNTS.length belongs to the n-th account
 * (user_account.person_id), then people without a login (DS-2 cases below).
 */
export const PEOPLE = [
  ...ACCOUNTS.map((_, i) => person(i + 1, 'Nguyễn Văn')),
  ...EXTRA_NAMES.map((name, i) => person(ACCOUNTS.length + i + 1, name)),
];

/** 1-based index into PEOPLE of the person of an account and of the extra people. */
const ACCOUNT_COUNT = ACCOUNTS.length;
const OWNER_RENTED = ACCOUNT_COUNT + 1; // owns A-0102 and lets it
const TENANT = ACCOUNT_COUNT + 2; // rents A-0102
const TWO_UNITS = ACCOUNT_COUNT + 3; // owns two flats, A-0103 and B-0103

/**
 * Residency relations, all `active` (S01-2): created by the system admin, approved by the BQL head
 * (maker and checker differ, a CHECK in the database). `person` is an index into PEOPLE.
 * DS-2 shapes: the resident owns the demo unit; one flat with an owner and a tenant (BR-101);
 * one person with two flats (FR-RES-06). `validTo` null = open-ended.
 */
export const RESIDENCIES = [
  ...ACCOUNTS.flatMap((a, i) =>
    a.role === 'RESIDENT'
      ? [{ person: i + 1, unit: RESIDENT_UNIT, type: 'owner', validFrom: SEED_DATE, validTo: null }]
      : [],
  ),
  { person: OWNER_RENTED, unit: 'A-0102', type: 'owner', validFrom: SEED_DATE, validTo: null },
  { person: TENANT, unit: 'A-0102', type: 'tenant', validFrom: SEED_DATE, validTo: null },
  { person: TWO_UNITS, unit: 'A-0103', type: 'owner', validFrom: SEED_DATE, validTo: null },
  { person: TWO_UNITS, unit: 'B-0103', type: 'owner', validFrom: SEED_DATE, validTo: null },
];
