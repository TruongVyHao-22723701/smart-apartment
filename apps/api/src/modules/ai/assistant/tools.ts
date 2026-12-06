import { Injectable } from '@nestjs/common';
import { type Actor, ResidencyReader } from '../../../auth';
import { Clock } from '../../../platform';
import { NoticeService } from '../../fee';
import { DebtService } from '../../pay';
import { TicketService } from '../../tkt';
import type { ToolDefinition } from './llm/llm.client';

export const TOOL_NAMES = ['get_my_debt', 'get_my_tickets', 'get_my_fee_notices'] as const;
export type ToolName = (typeof TOOL_NAMES)[number];

const noArgs = { type: 'object', properties: {}, additionalProperties: false } as const;
/**
 * The model chooses WHICH tool, never WHOSE data: the tools take no arguments, and the unit and person always come from
 * the asker's own effective residencies. The services below apply the asker's Policy scope again.
 */
export const TOOL_DEFS: readonly ToolDefinition[] = [
  {
    type: 'function',
    function: {
      name: 'get_my_debt',
      description:
        'Công nợ hiện tại của người đang hỏi (các khoản phí còn nợ, hạn nộp, quá hạn). Không nhận tham số.',
      parameters: noArgs,
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_my_tickets',
      description:
        'Các phản ánh gần đây của người đang hỏi và trạng thái xử lý. Không nhận tham số.',
      parameters: noArgs,
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_my_fee_notices',
      description:
        'Các thông báo phí gần nhất của căn hộ người đang hỏi (kỳ, tổng tiền, hạn). Không nhận tham số.',
      parameters: noArgs,
    },
  },
];

const STATUS_VI: Readonly<Record<string, string>> = {
  new: 'mới tiếp nhận',
  triaged: 'đã phân loại',
  assigned: 'đã giao người xử lý',
  in_progress: 'đang xử lý',
  waiting_material: 'chờ vật tư',
  pending_confirm: 'chờ bạn xác nhận',
  closed: 'đã đóng',
  reopened: 'mở lại',
};
const NOTICE_VI: Readonly<Record<string, string>> = {
  issued: 'đã phát hành',
  approved: 'đã duyệt',
  replaced: 'đã thay bằng bản mới',
  cancelled: 'đã hủy',
};
const vnd = (n: number): string => `${n.toLocaleString('vi-VN')} đ`;
const day = (iso: string | null): string => {
  if (!iso) return 'chưa có';
  const [y, m, d] = iso.slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
};
const cut = (s: string, n: number): string => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

export interface ToolResult {
  name: ToolName;
  /** Structured result: what goes (masked) back to the LLM. */
  data: unknown;
  /** Plain Vietnamese rendering used when no LLM answers. */
  text: string;
}

@Injectable()
export class AssistantTools {
  constructor(
    private readonly debts: DebtService,
    private readonly tickets: TicketService,
    private readonly notices: NoticeService,
    private readonly residencies: ResidencyReader,
    private readonly clock: Clock,
  ) {}

  /** Unit ids the asker lives in today (own person only; never a unit from the request). */
  private async ownUnits(actor: Actor): Promise<string[]> {
    if (!actor.personId) return [];
    const today = this.clock.today();
    const rows = await this.residencies.forPerson(actor.personId);
    return [
      ...new Set(
        rows
          .filter(
            (r) =>
              r.personId === actor.personId &&
              r.status === 'active' &&
              r.validFrom <= today &&
              (r.validTo === null || r.validTo >= today),
          )
          .map((r) => r.unitId),
      ),
    ].slice(0, 5);
  }

  /** `undefined` = not a tool of ours (an unknown name from the model is ignored, never executed). */
  async run(actor: Actor, name: string): Promise<ToolResult | undefined> {
    if (!(TOOL_NAMES as readonly string[]).includes(name)) return undefined;
    const units = await this.ownUnits(actor);
    switch (name as ToolName) {
      case 'get_my_debt':
        return this.debt(actor, units);
      case 'get_my_tickets':
        return this.ticketList(actor, units);
      case 'get_my_fee_notices':
        return this.feeList(actor, units);
    }
  }

  private async debt(actor: Actor, units: string[]): Promise<ToolResult> {
    const items: { fee: string; due_date: string; balance_vnd: number; overdue: boolean }[] = [];
    for (const unit_id of units) {
      const page = await this.debts.listReceivables(actor, { unit_id, status: 'open', limit: 20 });
      for (const r of page.items)
        if (r.balance_vnd > 0)
          items.push({
            fee: r.fee_type_name,
            due_date: r.due_date,
            balance_vnd: r.balance_vnd,
            overdue: r.overdue,
          });
    }
    const total = items.reduce((s, r) => s + r.balance_vnd, 0);
    const overdue = items.filter((r) => r.overdue).reduce((s, r) => s + r.balance_vnd, 0);
    const shown = items.sort((a, b) => a.due_date.localeCompare(b.due_date)).slice(0, 10);
    const data = { total_balance_vnd: total, overdue_vnd: overdue, open_items: shown };
    const text = units.length
      ? items.length
        ? `Tổng số tiền bạn còn nợ: ${vnd(total)}${overdue ? ` (trong đó quá hạn ${vnd(overdue)})` : ''}.\n` +
          shown
            .map(
              (r) =>
                `- ${r.fee}, hạn ${day(r.due_date)}: ${vnd(r.balance_vnd)}${r.overdue ? ' (quá hạn)' : ''}`,
            )
            .join('\n')
        : 'Hiện bạn không có khoản nợ nào.'
      : 'Tài khoản của bạn chưa gắn với căn hộ nào đang cư trú, nên mình không tra được công nợ.';
    return { name: 'get_my_debt', data, text };
  }

  private async ticketList(actor: Actor, units: string[]): Promise<ToolResult> {
    const rows: { id: string; description: string; status: string; created_at: string }[] = [];
    for (const unit_id of units) {
      const page = await this.tickets.list(actor, { unit_id, limit: 10 });
      for (const t of page.items)
        rows.push({
          id: t.id,
          description: t.description,
          status: t.status,
          created_at: t.created_at,
        });
    }
    const shown = rows.sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 5);
    const data = {
      tickets: shown.map((t) => ({
        id: t.id,
        status: STATUS_VI[t.status] ?? t.status,
        created: day(t.created_at),
        description: cut(t.description, 120),
      })),
    };
    const text = units.length
      ? shown.length
        ? `Các phản ánh gần đây của bạn:\n` +
          shown
            .map(
              (t) =>
                `- #${t.id} (${day(t.created_at)}): ${cut(t.description, 80)} — ${STATUS_VI[t.status] ?? t.status}`,
            )
            .join('\n')
        : 'Bạn chưa có phản ánh nào.'
      : 'Tài khoản của bạn chưa gắn với căn hộ nào đang cư trú, nên mình không tra được phản ánh.';
    return { name: 'get_my_tickets', data, text };
  }

  private async feeList(actor: Actor, units: string[]): Promise<ToolResult> {
    const rows: { month: string; total: number; due: string | null; status: string }[] = [];
    for (const unit_id of units) {
      const page = await this.notices.list(actor, { unit_id, limit: 6 });
      for (const n of page.items)
        rows.push({
          month: n.period_month,
          total: n.total_vnd,
          due: n.due_date,
          status: n.status,
        });
    }
    const shown = rows.sort((a, b) => b.month.localeCompare(a.month)).slice(0, 3);
    const data = {
      notices: shown.map((n) => ({
        month: n.month,
        total_vnd: n.total,
        due_date: n.due,
        status: NOTICE_VI[n.status] ?? n.status,
      })),
    };
    const text = units.length
      ? shown.length
        ? `Thông báo phí gần nhất của căn hộ bạn:\n` +
          shown
            .map(
              (n) =>
                `- Kỳ ${n.month}: ${vnd(n.total)}, hạn ${day(n.due)} (${NOTICE_VI[n.status] ?? n.status})`,
            )
            .join('\n')
        : 'Chưa có thông báo phí nào cho căn hộ của bạn.'
      : 'Tài khoản của bạn chưa gắn với căn hộ nào đang cư trú, nên mình không tra được thông báo phí.';
    return { name: 'get_my_fee_notices', data, text };
  }
}
