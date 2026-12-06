import type { RoleCode } from './roles';

/**
 * Field ids are plain words (not table.column) so the table-access scan does not read them as
 * tables. PII shown per role (security-design §9, data-model §9, FR-AUTH-06, SC-413). The role table below
 * is a PROPOSAL taken from the "Hiển thị cho (đề xuất)" column; it is not an approved list.
 * Pure functions: no I/O, so they are tested without a database.
 */
export type PiiField =
  'full_name' | 'phone' | 'email' | 'plate_no' | 'guest_label' | 'payer_name' | 'national_id';

export type Visibility = 'full' | 'masked' | 'hidden';

const RANK: Readonly<Record<Visibility, number>> = { hidden: 0, masked: 1, full: 2 };

/** Roles not listed see nothing. RESIDENT counts only for the person's own data (`self`). */
const TABLE: Readonly<Record<PiiField, Partial<Record<RoleCode, Visibility>>>> = {
  // L6-05 (PROPOSAL, awaiting the user): the stricter of security §9 and data-model §9, which says
  // accountant/treasurer see "tên và căn" only. So their phone, email and plate stay hidden.
  full_name: {
    RESIDENT: 'full',
    ADMIN_CSKH: 'full',
    BQL_HEAD: 'full',
    ACCOUNTANT: 'full',
    TREASURER: 'full',
  },
  phone: {
    RESIDENT: 'full',
    ADMIN_CSKH: 'full',
    BQL_HEAD: 'full',
  },
  email: { RESIDENT: 'full', ADMIN_CSKH: 'full', BQL_HEAD: 'full' },
  // Guard looks up plate + unit only (FR-RES-15).
  plate_no: {
    RESIDENT: 'full',
    ADMIN_CSKH: 'full',
    BQL_HEAD: 'full',
    GUARD: 'full',
  },
  guest_label: { RESIDENT: 'full', BQL_HEAD: 'full', GUARD: 'full' },
  // data-model §9 names the accountant (and BQL by flow); treasurer waits for the user's answer.
  payer_name: { ACCOUNTANT: 'full', BQL_HEAD: 'full' },
  // D-171: a citizen id is never shown whole, not even to its owner.
  national_id: { RESIDENT: 'masked', ADMIN_CSKH: 'masked', BQL_HEAD: 'masked' },
};

export interface PiiContext {
  /** The data belongs to the caller (own person, own unit, own pass). Lifts RESIDENT only. */
  self?: boolean;
}

/** The most that any of the caller's roles may see of the field. */
export function visibility(
  roles: readonly RoleCode[],
  field: PiiField,
  ctx: PiiContext = {},
): Visibility {
  let best: Visibility = 'hidden';
  for (const role of roles) {
    if (role === 'RESIDENT' && !ctx.self) continue;
    const v = TABLE[field][role] ?? 'hidden';
    if (RANK[v] > RANK[best]) best = v;
  }
  return best;
}

/** Partial hiding of one value; a value too short to hide a part is hidden whole. */
export function maskValue(field: PiiField, value: string): string {
  const stars = (n: number) => '*'.repeat(Math.max(n, 3));
  switch (field) {
    case 'phone': {
      return value.length > 6 ? stars(value.length - 3) + value.slice(-3) : stars(value.length);
    }
    case 'email': {
      const at = value.lastIndexOf('@');
      return at > 1 ? `${value[0]}***${value.slice(at)}` : '***';
    }
    case 'national_id': {
      return value.length > 4 ? stars(value.length - 4) + value.slice(-4) : stars(value.length);
    }
    case 'plate_no': {
      return value.length > 4 ? stars(value.length - 2) + value.slice(-2) : stars(value.length);
    }
    default: {
      return value.length > 1 ? `${value[0]}***` : '***';
    }
  }
}

/** The value as the caller may see it: whole, partly hidden, or `null`. */
export function presentPii(
  roles: readonly RoleCode[],
  field: PiiField,
  value: string | null | undefined,
  ctx: PiiContext = {},
): string | null {
  if (value === null || value === undefined) return null;
  const v = visibility(roles, field, ctx);
  if (v === 'full') return value;
  return v === 'masked' ? maskValue(field, value) : null;
}
