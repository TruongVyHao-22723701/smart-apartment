/**
 * Masks personal data in text BEFORE it leaves the system for the external LLM (D-022, D-173): names, phone numbers,
 * flat codes, citizen ids and e-mail addresses. Pure, no I/O. Detection is a best effort and never a licence to
 * send: `findPii` re-checks the final payload and the caller drops the external call if anything still matches.
 * Names of free text cannot be found reliably, so three layers apply: known names (the asker's own, passed in),
 * honorific + capitalised words ("anh Nguyễn Văn A"), and the tool results, which carry no names at all.
 */
const MARK = {
  phone: '[SĐT]',
  email: '[EMAIL]',
  id: '[SỐ ĐỊNH DANH]',
  unit: '[CĂN]',
  name: '[TÊN]',
} as const;

const PHONE = /(?<![\d])(?:\+?84|0)[\s.\-()]{0,2}(?:\d[\s.\-()]{0,2}){8,10}(?![\d])/g;
const EMAIL = /[^\s@]{1,64}@[^\s@]{1,255}\.[^\s@]{1,63}/g;
const NATIONAL_ID = /(?<![\d])(?:\d{12}|\d{9}|\d{3,4}[\s.\-]\d{3,4}[\s.\-]\d{3,4})(?![\d])/g;
// Four groups of 3-4 digits ("079 123 456 789") are a citizen id, never a phone: matched before PHONE.
const ID_GROUPED = /(?<![\d])\d{3,4}(?:[\s.\-]\d{3,4}){3}(?![\d])/g;
// "A-0101", "A0101", "B 1203" (letters + 3-4 digits) and "căn hộ 502", "phòng 1203", "P.1203", "unit 5".
const UNIT_CODE = /(?<![\p{L}\d])[A-Za-z]{1,2}[.\-\s]?\d{3,4}(?![\p{L}\d])/gu;
const UNIT_WORDS =
  /(?<![\p{L}\d])(?:căn\s*hộ|căn|phòng|unit|apartment|flat|p)[\s.]*(?:số\s*)?[A-Za-z]?-?\d{1,4}(?![\p{L}\d])/giu;
const HONORIFIC =
  /(?<![\p{L}])(?:[Aa]nh|[Cc]hị|[Ôô]ng|[Bb]à|[Cc]ô|[Cc]hú|[Bb]ác|[Bb]ạn|[Ee]m|[Cc]ậu|[Dd]ì|[Mm]r|[Mm]rs|[Mm]s)\.?\s+(?:[A-ZĐ][\p{Ll}]+)(?:\s+[A-ZĐ][\p{Ll}]+){0,3}/gu;
const SELF_NAME =
  /(?:tên\s+(?:tôi|mình|em)\s+là|tôi\s+tên\s+là|tôi\s+là)\s+(?:[A-ZĐ][\p{Ll}]+)(?:\s+[A-ZĐ][\p{Ll}]+){0,3}/giu;

const escape = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Mask `text`; `names` are known full names (the asker's own and anyone the caller knows) matched case-insensitively. */
export function maskText(text: string, names: readonly string[] = []): string {
  let out = text.normalize('NFC');
  for (const name of names) {
    const n = name.normalize('NFC').trim();
    if (n.length < 3) continue;
    out = out.replace(new RegExp(`(?<![\\p{L}])${escape(n)}(?![\\p{L}])`, 'giu'), MARK.name);
  }
  out = out.replace(EMAIL, MARK.email);
  // Units before phones/ids: "căn hộ 502" must not survive as a 3-digit number.
  out = out.replace(UNIT_WORDS, MARK.unit);
  out = out.replace(SELF_NAME, (m) =>
    m.replace(/\s+[A-ZĐ][\p{Ll}]+(?:\s+[A-ZĐ][\p{Ll}]+){0,3}$/iu, ` ${MARK.name}`),
  );
  out = out.replace(HONORIFIC, (m) => `${m.split(/\s+/)[0]} ${MARK.name}`);
  out = out.replace(ID_GROUPED, MARK.id);
  out = out.replace(PHONE, MARK.phone);
  out = out.replace(NATIONAL_ID, MARK.id);
  out = out.replace(UNIT_CODE, MARK.unit);
  return out;
}

/** Which kinds of personal data still appear in `text` (empty = nothing found). Used as the last gate. */
export function findPii(text: string): string[] {
  const t = text.normalize('NFKC');
  const found: string[] = [];
  const test = (re: RegExp, kind: string) => {
    re.lastIndex = 0;
    if (re.test(t)) found.push(kind);
    re.lastIndex = 0;
  };
  test(PHONE, 'phone');
  test(EMAIL, 'email');
  test(NATIONAL_ID, 'national_id');
  test(UNIT_CODE, 'flat');
  test(UNIT_WORDS, 'flat');
  return found;
}

/**
 * Last gate before a request leaves: only the texts WE wrote are inspected (message contents and tool-call
 * arguments); ids and the provider's own opaque fields (thought signatures) are not text of ours and may hold digits.
 */
export function contentsAreClean(
  messages: readonly { content?: unknown; tool_calls?: unknown }[],
  names: readonly string[] = [],
): boolean {
  const known = names
    .map((n) => n.trim())
    .filter((n) => n.length >= 3)
    .map((n) => new RegExp(`(?<![\\p{L}])${escape(n.normalize('NFC'))}(?![\\p{L}])`, 'iu'));
  const hasName = (t: string) => known.some((re) => re.test(t.normalize('NFC')));
  for (const m of messages) {
    if (typeof m.content === 'string' && (findPii(m.content).length || hasName(m.content)))
      return false;
    if (Array.isArray(m.tool_calls))
      for (const c of m.tool_calls as { function?: { arguments?: unknown } }[])
        if (typeof c.function?.arguments === 'string' && findPii(c.function.arguments).length)
          return false;
  }
  return true;
}
