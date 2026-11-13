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
  /**
   * RV-12 "inspect what you send": the JSON-normalised copy that was inspected (present only when `ok`). A caller
   * that ever sends a payload must send THIS value, not the original object (getters, Proxies and `toJSON` could
   * serialise differently from what was checked).
   */
  payload?: unknown;
}

const MAX_NODES = 2_000;
const MAX_DEPTH = 8;
const MAX_STRING = 8_000;
/** RV-13: total characters inspected per payload; more is `too_large` and the scan stops (bounds the CPU spent). */
const MAX_TOTAL_CHARS = 32_000;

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
    try {
      this.structure(payload, reasons);
    } catch {
      reasons.add('unapproved_field'); // a throwing getter/Proxy: not inspectable, so blocked
    }
    // RV-12: the content check runs on the JSON copy, the one that would actually be serialised and sent.
    let normalized: unknown = null;
    try {
      const json = JSON.stringify(payload);
      normalized = json === undefined ? null : (JSON.parse(json) as unknown);
    } catch {
      reasons.add('unapproved_field'); // circular, BigInt, throwing getter/toJSON: not inspectable
    }
    const budget = { chars: 0 };
    if (!reasons.has('unapproved_field')) this.content(normalized, approvedKeys, reasons, budget);
    const ok = reasons.size === 0;
    return { ok, reasons: [...reasons], ...(ok ? { payload: normalized } : {}) };
  }

  /** Shape of the ORIGINAL value: binary data, non-plain objects and size limits. No text is read here. */
  private structure(root: unknown, reasons: Set<GuardReason>): void {
    let nodes = 0;
    const walk = (value: unknown, depth: number): void => {
      if (++nodes > MAX_NODES || depth > MAX_DEPTH) {
        reasons.add('too_large');
        return;
      }
      if (value === null || value === undefined) return;
      if (typeof value !== 'object') {
        if (typeof value === 'function' || typeof value === 'symbol' || typeof value === 'bigint')
          reasons.add('unapproved_field');
        return;
      }
      if (ArrayBuffer.isView(value) || value instanceof ArrayBuffer || value instanceof Blob) {
        reasons.add('binary_or_image');
        return;
      }
      if (Array.isArray(value)) {
        // A subclass or an array with `toJSON` could serialise differently from what is walked.
        if (Object.getPrototypeOf(value) !== Array.prototype || 'toJSON' in value) {
          reasons.add('unapproved_field');
          return;
        }
        for (const v of value) walk(v, depth + 1);
        return;
      }
      // Only plain data is inspectable: a Map/Set/class instance/`toJSON` object could hide values from this walk.
      const proto = Object.getPrototypeOf(value) as unknown;
      if ((proto !== Object.prototype && proto !== null) || 'toJSON' in value) {
        reasons.add('unapproved_field');
        return;
      }
      for (const v of Object.values(value as Record<string, unknown>)) walk(v, depth + 1);
    };
    walk(root, 0);
  }

  /** Text of the JSON copy: keys and strings, within a total budget (RV-13). */
  private content(
    root: unknown,
    approvedKeys: ReadonlySet<string> | undefined,
    reasons: Set<GuardReason>,
    budget: { chars: number },
  ): void {
    const walk = (value: unknown): void => {
      if (budget.chars > MAX_TOTAL_CHARS) return;
      if (typeof value === 'string') return this.text(value, reasons, budget);
      if (Array.isArray(value)) {
        for (const v of value) walk(v);
        return;
      }
      if (typeof value === 'object' && value !== null) {
        for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
          if (approvedKeys !== undefined && !approvedKeys.has(k)) reasons.add('unapproved_field');
          this.text(k, reasons, budget); // a key such as "0912345678" is still a leak
          walk(v);
        }
      }
    };
    walk(root);
  }

  private text(raw: string, reasons: Set<GuardReason>, budget: { chars: number }): void {
    let s = raw;
    if (s.length > MAX_STRING) {
      reasons.add('too_large');
      s = s.slice(0, MAX_STRING);
    }
    budget.chars += s.length;
    if (budget.chars > MAX_TOTAL_CHARS) {
      reasons.add('too_large'); // the scan stops here: a blocked payload needs no further reading
      return;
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
