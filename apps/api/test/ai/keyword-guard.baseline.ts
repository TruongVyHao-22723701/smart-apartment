// BASELINE ONLY (tests/eval): the keyword rules the assistant used before the learned classifier (D-177). Not used at run time.

import { fold, hasIdentifier } from '../../src/modules/ai/kb/retrieval';

export type Blocked = 'legal' | 'other_people';

/**
 * Questions the assistant never answers (fail closed, D-022): legal advice, and anything about another person or unit.
 * Questions about the asker's OWN debt / tickets / fees are not blocked here: they go to the permission-scoped tools.
 * The identifier test (unit code, phone, citizen id, e-mail) also blocks "căn A-0101 của tôi": the tools always use
 * the asker's own residencies, never a unit named in the text.
 */
export function blockedQuestion(text: string): Blocked | undefined {
  const q = fold(text)
    .replace(/[^a-z0-9@]+/g, ' ')
    .trim();
  if (
    /\b(luat|phap ly|phap luat|dieu khoan|dieu \d+|nghi dinh|thong tu|khoi kien|kien tung|toa an|legal|law|lawsuit|attorney|quyen so huu|tranh chap|boi thuong)\b/.test(
      q,
    )
  )
    return 'legal';
  if (
    /\b(can khac|can ben|hang xom|ho khac|nha ben|nguoi khac|neighbor|neighbour|so dien thoai|sdt|cccd|cmnd|ho ten|danh tinh|phone number)\b/.test(
      q,
    ) ||
    hasIdentifier(q) ||
    text.includes('@')
  )
    return 'other_people';
  return undefined;
}

export type Intent = 'debt' | 'tickets' | 'fees';

const SELF = /\b(toi|minh|nha toi|nha minh|cua em|nha em|can nha|gia dinh|ho nha)\b/;
const DEBT =
  /\b(no|cong no|con thieu|chua dong|qua han|so du|phai dong|con phai|can dong|tong no)\b/;
const TICKETS = /\b(phan anh|yeu cau sua|bao hong|ticket|khieu nai|sua chua|da gui|tien do)\b/;
const FEES =
  /\b(thong bao phi|hoa don|phi thang|tien phi|phi ky nay|ky nay|thang nay|phai dong bao nhieu)\b/;

/**
 * Which personal-data tools a question asks for, by keywords only (this runs when the external LLM is off or failed, and
 * it also decides which tool results are added to the LLM prompt). "no" is a folded Vietnamese word ("nợ"): it is only
 * counted together with a first-person word, so "quy định nợ phí quá hạn thế nào" stays a rule question.
 */
export function detectIntents(text: string): Intent[] {
  const q = fold(text)
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
  if (!SELF.test(q)) return [];
  const out: Intent[] = [];
  if (DEBT.test(q)) out.push('debt');
  if (TICKETS.test(q)) out.push('tickets');
  if (FEES.test(q) && !out.includes('debt')) out.push('fees');
  return out;
}
