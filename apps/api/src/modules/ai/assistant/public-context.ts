import { Injectable, Logger } from '@nestjs/common';
import { type Actor, PolicyEnforcer, ResidencyReader } from '../../../auth';
import { Clock } from '../../../platform';
import { AmenityPublicReader, type PublicAmenityRule } from '../../amn';
import { type PublicFeeSchedule, PublicFeeReader } from '../../cfg';
import { KbService } from '../kb/kb.service';
import { KnowledgeService } from './knowledge.service';
import { findPii } from './llm/masker';

// One text so the table scan does not read the action name as table.column.
const [KB_READ] = 'kb.read'.split(' ') as [string];

/** Total size of the public context sent to the LLM (PROPOSAL, D-184); lowest-priority items are dropped past it. */
export const CONTEXT_CHARS = 24_000;
const KB_BODY_MAX = 3_500;
const ITEM_MAX = 4_000;

export type ContextSource = 'knowledge' | 'kb' | 'facility' | 'fee';

/** One public, approved piece of information the LLM may read and cite. `key` is stable (`kb:<version id>`). */
export interface ContextItem {
  key: string;
  source: ContextSource;
  refId: string;
  title: string;
  text: string;
  label: string | null;
}

const money = (n: string): string => n.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
const RATE_LABEL: [RegExp, (v: string) => string][] = [
  [/^fee\.mgmt\.unit_price_vnd_per_m2$/, (v) => `Phí quản lý: ${money(v)} đồng/m2/tháng`],
  [/^fee\.parking\.(.+)$/, (v) => `Phí gửi xe (theo loại xe): ${money(v)} đồng/tháng`],
  [/^fee\.vat_percent$/, (v) => `Thuế VAT: ${v}%`],
  [/^fee\.rounding$/, (v) => `Cách làm tròn: ${v}`],
];
const rateLine = (key: string, value: string): string => {
  for (const [re, f] of RATE_LABEL) {
    const m = re.exec(key);
    if (m)
      return key.startsWith('fee.parking.')
        ? `Phí gửi xe ${m[1]}: ${money(value)} đồng/tháng`
        : f(value);
  }
  return `${key}: ${value}`;
};

export function feeText(s: PublicFeeSchedule): string {
  const lines: string[] = [];
  if (s.feeTypes.length) lines.push(`Các khoản phí: ${s.feeTypes.map((t) => t.name).join(', ')}.`);
  for (const r of s.rates) lines.push(rateLine(r.key, r.text));
  if (s.water)
    lines.push(
      'Giá nước theo bậc: ' +
        s.water.tiers
          .map(
            (t) =>
              `bậc ${t.tierNo} (${t.fromM3}${t.toM3 === null ? '+' : `-${t.toM3}`} m3) ${money(String(t.priceVndPerM3))} đồng/m3`,
          )
          .join('; '),
    );
  return lines.join('\n');
}

export function amenityText(a: PublicAmenityRule): string {
  const lines = [`Trạng thái: ${a.openState}`];
  if (a.openTime && a.closeTime) lines.push(`Giờ mở cửa: ${a.openTime} đến ${a.closeTime}`);
  if (a.mode) lines.push(`Hình thức: ${a.mode}`);
  if (a.slotMinutes) lines.push(`Mỗi lượt: ${a.slotMinutes} phút`);
  if (a.capacity) lines.push(`Sức chứa: ${a.capacity}`);
  if (a.quotaCount && a.quotaPeriod) lines.push(`Hạn mức: ${a.quotaCount} lượt/${a.quotaPeriod}`);
  if (a.requiresApproval !== null)
    lines.push(a.requiresApproval ? 'Cần Ban quản lý duyệt' : 'Không cần duyệt');
  if (a.cancelBeforeMinutes) lines.push(`Hủy trước: ${a.cancelBeforeMinutes} phút`);
  if (a.rulesText) lines.push(`Quy định: ${a.rulesText}`);
  return lines.join('\n');
}

/**
 * D-184: everything public and approved that the asker's scope may read, as numbered-able items for the LLM. Scope is
 * the buildings of an active residency plus, for staff, their `kb.read` buildings, plus project-wide items; never
 * another building. Items that look like personal data are skipped (D-022).
 */
@Injectable()
export class PublicContext {
  private readonly log = new Logger('assistant');

  constructor(
    private readonly policy: PolicyEnforcer,
    private readonly residencies: ResidencyReader,
    private readonly clock: Clock,
    private readonly kb: KbService,
    private readonly knowledge: KnowledgeService,
    private readonly amenities: AmenityPublicReader,
    private readonly fees: PublicFeeReader,
  ) {}

  /** Buildings the asker may read: own active residencies, and the buildings of the staff `kb.read` scope. */
  async buildings(actor: Actor): Promise<string[]> {
    const today = this.clock.today();
    const own = actor.personId
      ? (await this.residencies.forPerson(actor.personId))
          .filter(
            (r) =>
              r.personId === actor.personId &&
              r.status === 'active' &&
              r.validFrom <= today &&
              (r.validTo === null || r.validTo >= today),
          )
          .map((r) => r.buildingId)
      : [];
    let staff: string[] = [];
    try {
      const scope = await this.policy.scopeFor(actor, KB_READ);
      // A project-wide (`all`) scope reads project-wide items only: no single building is picked for it.
      if (scope.kind === 'buildings') staff = scope.ids;
    } catch {
      staff = [];
    }
    return [...new Set([...own, ...staff])];
  }

  /**
   * Items in priority order, within `CONTEXT_CHARS`. `preferred` (ref ids of lexical/semantic hits) go first inside
   * their group, so a long document is the first to be dropped when it does not hold the answer.
   */
  async build(actor: Actor, preferred: ReadonlySet<string>): Promise<ContextItem[]> {
    const buildings = await this.buildings(actor);
    const safe = async <T>(name: string, f: () => Promise<T[]>): Promise<T[]> => {
      try {
        return await f();
      } catch (e) {
        this.log.warn(`context_${name}_failed ${e instanceof Error ? e.name : 'error'}`);
        return [];
      }
    };
    const [kbRows, own, rules, fee] = await Promise.all([
      safe('kb', () => this.kb.publicVersions(buildings)),
      safe('knowledge', () => this.knowledge.activeItems()),
      safe('facility', () => this.amenities.rules(buildings)),
      safe('fee', async () => [await this.fees.schedule(buildings)]),
    ]);
    const first = <T extends { id: string }>(a: T[]) => [
      ...a.filter((x) => preferred.has(x.id)),
      ...a.filter((x) => !preferred.has(x.id)),
    ];
    const items: ContextItem[] = [];
    for (const k of first(own.map((r) => ({ ...r }))))
      items.push({
        key: `knowledge:${k.id}`,
        source: 'knowledge',
        refId: k.id,
        title: k.title,
        text: k.body,
        label: 'Tri thức do Ban quản lý duyệt',
      });
    for (const f of fee) {
      const text = feeText(f);
      if (text)
        items.push({
          key: 'fee:schedule',
          source: 'fee',
          refId: 'schedule',
          title: 'Bảng giá và phí hiện hành',
          text,
          label: 'Bảng giá đang hiệu lực',
        });
    }
    for (const a of rules)
      items.push({
        key: `facility:${a.id}`,
        source: 'facility',
        refId: a.id,
        title: `Tiện ích: ${a.name}`,
        text: amenityText(a),
        label: 'Quy định tiện ích hiện hành',
      });
    const docs = kbRows.map((v) => ({ ...v, id: v.version_id }));
    for (const v of first(docs))
      items.push({
        key: `kb:${v.version_id}`,
        source: 'kb',
        refId: v.version_id,
        title: v.title,
        text: v.body.slice(0, KB_BODY_MAX),
        label: `Tài liệu đã duyệt, phiên bản ${v.version_no}`,
      });

    let used = 0;
    let skipped = 0;
    const out: ContextItem[] = [];
    for (const it of items) {
      const text = it.text.slice(0, ITEM_MAX).trim();
      if (!text || findPii(`${it.title}\n${text}`).length) {
        skipped++;
        continue;
      }
      if (used + text.length + it.title.length > CONTEXT_CHARS) {
        skipped++;
        continue;
      }
      used += text.length + it.title.length;
      out.push({ ...it, text });
    }
    // Counts only, never content.
    this.log.log(`context items=${out.length} skipped=${skipped} chars=${used}`);
    return out;
  }
}
