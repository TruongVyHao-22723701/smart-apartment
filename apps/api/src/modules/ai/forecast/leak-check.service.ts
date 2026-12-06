import { Injectable } from '@nestjs/common';
import { type Actor, PolicyEnforcer } from '../../../auth';
import { AppError, AuditService, TxRunner } from '../../../platform';
import { TICKET_OBJECT_TYPE, TicketBoardReader, TicketService } from '../../tkt';
import type { LeakCheckBodyDto, LeakCheckDto } from './leak-check.dto';
import { WaterForecastService } from './forecast.service';

/** Narrow grant for F6 (user decision 06/12/2026, D-176 amended): BQL head, building scope. */
export const LEAK_CHECK_ACTION = `${TICKET_OBJECT_TYPE}.create_leak_check`;
/** Start of the ticket text; also the key that stops a second open leak-check ticket for the same unit. */
export const LEAK_CHECK_PREFIX = '[Kiểm tra rò rỉ]';

type RequestInfo = Parameters<TicketService['create']>[2];
const f1 = (n: number | null) => (n === null ? '—' : n.toFixed(1));

/**
 * F6 (flagship, D-176): from the water forecast page, the BQL head opens a "check for a leak" ticket for a unit the
 * model currently flags. The server re-checks everything: the narrow action and its building scope, that the
 * forecast (A3 reader set, Kill Switch, flag) is running and flags this very unit now, and that no leak-check
 * ticket of the unit is still open. The ticket is an ordinary report filed on behalf (water, high), so it lands in
 * the CSKH queue and on the incident board. The text holds numbers only, no personal data (D-022); no LLM.
 */
@Injectable()
export class LeakCheckService {
  constructor(
    private readonly tx: TxRunner,
    private readonly policy: PolicyEnforcer,
    private readonly forecast: WaterForecastService,
    private readonly tickets: TicketService,
    private readonly board: TicketBoardReader,
    private readonly audit: AuditService,
  ) {}

  async create(actor: Actor, body: LeakCheckBodyDto, req: RequestInfo): Promise<LeakCheckDto> {
    await this.policy.authorizeAction(actor, LEAK_CHECK_ACTION, req.requestId);
    const scope = await this.policy.scopeFor(actor, LEAK_CHECK_ACTION);
    const inScope =
      scope.kind === 'all' || (scope.kind === 'buildings' && scope.ids.includes(body.building_id));
    if (!inScope) throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy tòa');

    const result = await this.forecast.building(
      actor,
      { building_id: body.building_id },
      req.requestId,
    );
    if (result.status !== 'ok')
      throw new AppError(409, 'STATE_CONFLICT', 'Dự báo nước đang tắt: tạo phiếu thủ công');
    const unit = result.items.find((u) => u.unit_id === body.unit_id);
    if (!unit || !unit.check)
      throw new AppError(
        409,
        'STATE_CONFLICT',
        'Căn này không bị dự báo đánh dấu cần kiểm tra ở kỳ mới nhất',
      );

    const open = await this.board.openForUnitWithPrefix(body.unit_id, LEAK_CHECK_PREFIX);
    if (open !== undefined) return { ticket_id: open, created: false };

    const description =
      `${LEAK_CHECK_PREFIX} Kỳ ${result.period_code ?? '—'}: dùng ${f1(unit.actual_m3)} m³, ` +
      `dự báo ${f1(unit.forecast_m3)} m³ (khoảng thường ${f1(unit.low_m3)}–${f1(unit.high_m3)}), ` +
      `mức lệch z = ${unit.z === null ? '—' : unit.z.toFixed(2)}. ` +
      (unit.reasons.length > 0 ? `${unit.reasons.join('; ')}. ` : '') +
      'Đề nghị kỹ thuật kiểm tra rò rỉ (phiếu tạo từ trang Dự báo nước).';
    const ticket = await this.tickets.create(
      actor,
      {
        unit_id: body.unit_id,
        description: description.slice(0, 2000),
        category: 'water',
        priority_selected: 'high',
      },
      req,
      { action: LEAK_CHECK_ACTION },
    );
    await this.tx.run((tx) =>
      this.audit.record(tx, {
        actorUserId: actor.userId,
        action: 'ai.leak_check_ticket',
        objectType: TICKET_OBJECT_TYPE,
        objectId: ticket.id,
        buildingId: body.building_id,
        after: { unit_id: body.unit_id, period: result.period_code, z: unit.z },
        correlationId: req.requestId,
      }),
    );
    return { ticket_id: ticket.id, created: true };
  }
}
