import { Injectable } from '@nestjs/common';

/**
 * PayloadGuard (ADR-P15 #4, FR-AI-04, SC-305, D-022): decides whether a payload may leave the system for an
 * external AI service. It only ever BLOCKS; "no finding" is never a licence to send (detection is not
 * permission, ADR-P15 #4). An external call additionally needs an approved payload schema, which does not
 * exist yet (Payload Approval Policy NOT APPROVED), so every external payload is blocked today.
 * Pure: no database, no network, never logs or returns the payload itself.
 */
export type GuardReason =
  | 'no_approved_schema'
  | 'unapproved_field'
  | 'phone'
  | 'email'
  | 'national_id'
  | 'unit_reference'
  | 'binary_or_image'
  | 'too_large';

export interface GuardVerdict {
  ok: boolean;
  /** Distinct reason codes only; never the offending value. */
  reasons: GuardReason[];
}

const MAX_NODES = 2_000;
const MAX_DEPTH = 8;
const MAX_STRING = 8_000;

// Vietnamese mobile/landline numbers, with or without +84, brackets and separators (matched on NFKC text,
// so full-width digits count). Bounded quantifiers only: no input can make a pattern backtrack badly.
const PHONE = /(?<![\d])(?:\+?84|0)[\s.\-()]{0,2}(?:\d[\s.\-()]{0,2}){8,10}(?![\d])/;
const EMAIL = /[^\s@]{1,64}@[^\s@]{1,255}\.[^\s@]{1,63}/;
// CCCD (12 digits) / CMND (9 digits), also written in groups.
const NATIONAL_ID = /(?<![\d])(?:\d{12}|\d{9}|\d{3,4}[\s.\-]\d{3,4}[\s.\-]\d{3,4})(?![\d])/;
// "A-0101" / "A0101" style unit codes and "căn hộ 502", "phòng 1203", "P.1203", "unit 5".
const UNIT_CODE = /(?<![a-z0-9])[a-z]{1,2}[.\-\s]?\d{3,4}(?![a-z0-9])/;
const UNIT_WORDS =
  /(?<![a-z0-9])(?:can\s*ho|can|phong|unit|apartment|flat|p)[\s.]*(?:so\s*)?[a-z]?-?\d{1,4}(?![a-z0-9])/;
const DATA_URI = /^data:[\w/+.-]+;base64,/i;
const LONG_BASE64 = /^[A-Za-z0-9+/=_\s-]{200,}$/;
const MARKS = /[\u0300-\u036f]/g;

@Injectable()
export class PayloadGuard {
  /**
   * @param approvedKeys field names of an approved payload schema. `undefined` = no approved schema
   *   exists for this feature, which is itself a reason to block.
   */
  inspect(payload: unknown, approvedKeys?: ReadonlySet<string>): GuardVerdict {
    const reasons = new Set<GuardReason>();
    if (approvedKeys === undefined) reasons.add('no_approved_schema');
    let nodes = 0;
    const walk = (value: unknown, depth: number): void => {
      if (++nodes > MAX_NODES || depth > MAX_DEPTH) {
        reasons.add('too_large');
        return;
      }
      if (value === null || value === undefined || typeof value === 'number') return;
      if (typeof value === 'boolean') return;
      if (typeof value === 'string') return this.text(value, reasons);
      if (ArrayBuffer.isView(value) || value instanceof ArrayBuffer || value instanceof Blob) {
        reasons.add('binary_or_image');
        return;
      }
      if (Array.isArray(value)) {
        for (const v of value) walk(v, depth + 1);
        return;
      }
      if (typeof value === 'object') {
        // Only plain data is inspectable: a Map/Set/class instance/`toJSON` object could hide values from this walk
        // or serialise differently from what was inspected.
        const proto = Object.getPrototypeOf(value) as unknown;
        if ((proto !== Object.prototype && proto !== null) || 'toJSON' in value) {
          reasons.add('unapproved_field');
          return;
        }
        for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
          if (approvedKeys !== undefined && !approvedKeys.has(k)) reasons.add('unapproved_field');
          this.text(k, reasons); // a key such as "0912345678" is still a leak
          walk(v, depth + 1);
        }
        return;
      }
      reasons.add('unapproved_field'); // function, symbol, bigint …
    };
    walk(payload, 0);
    return { ok: reasons.size === 0, reasons: [...reasons] };
  }

  private text(raw: string, reasons: Set<GuardReason>): void {
    let s = raw;
    if (s.length > MAX_STRING) {
      reasons.add('too_large');
      s = s.slice(0, MAX_STRING);
    }
    if (DATA_URI.test(s) || LONG_BASE64.test(s)) reasons.add('binary_or_image');
    // Match on NFKC text without diacritics, lower-cased: "căn hộ", NFD forms and full-width digits all fold.
    const t = s
      .normalize('NFKC')
      .normalize('NFD')
      .replace(MARKS, '')
      .replace(/đ/gi, 'd')
      .toLowerCase();
    if (t.includes('@') && EMAIL.test(t)) reasons.add('email');
    if (PHONE.test(t)) reasons.add('phone');
    if (NATIONAL_ID.test(t)) reasons.add('national_id');
    if (UNIT_CODE.test(t) || UNIT_WORDS.test(t)) reasons.add('unit_reference');
    // Names and addresses cannot be detected reliably: the approved-schema allow-list is the real control.
  }
}
