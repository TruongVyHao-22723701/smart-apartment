import { Injectable } from '@nestjs/common';
import { type Selectable, sql } from 'kysely';
import { UnitAreaReader, UnitCodeReader } from '../res';
import { Clock, type DB, TxRunner, type TxContext } from '../../platform';

/** One open ticket as the incident coordination board sees it (flagship, docs/plan/flagship-ai-0612.md). */
export interface BoardTicket {
  id: string;
  buildingId: string;
  unitId: string | null;
  unitCode: string | null;
  category: string | null;
  priority: string | null;
  prioritySelected: string | null;
  status: string;
  createdAt: Date;
  dueAt: Date | null;
  description: string;
  /** Urgent report, linked to an incident or at urgent priority: never goes through AI (BR-753). */
  emergency: boolean;
  reporterResidencyId: string | null;
}

/**
 * Read-only view of TKT for the AI incident center (the AI layer sits above TKT, so it reads through this class and
 * never names the `ticket` table). NO authorization here: the caller already checked `ticket.read` and passes only
 * building ids inside that scope (`null` = every building, only for a project-wide role).
 */
const COLUMNS = [
  'id',
  'building_id',
  'unit_id',
  'category',
  'priority',
  'priority_selected',
  'status',
  'created_at',
  'due_at',
  'description',
  'incident_id',
  'reporter_residency_id',
] as const;

@Injectable()
export class TicketBoardReader {
  constructor(
    private readonly tx: TxRunner,
    private readonly units: UnitCodeReader,
    private readonly clock: Clock,
    private readonly areas: UnitAreaReader,
  ) {}

  /** Buildings of the given units (F1: "similar reports in your building"); unknown units are skipped. */
  async buildingsOfUnits(unitIds: readonly string[]): Promise<string[]> {
    const out = new Set<string>();
    await this.tx.run(async (tx) => {
      for (const id of unitIds.slice(0, 10)) {
        if (!/^[0-9]{1,18}$/.test(id)) continue;
        const unit = await this.areas.get(tx, id);
        if (unit) out.add(unit.buildingId);
      }
    });
    return [...out];
  }

  /** Not closed, not folded under a root ticket, filed in the last `sinceDays` days, oldest first. */
  async openTickets(
    buildingIds: readonly string[] | null,
    sinceDays: number,
  ): Promise<BoardTicket[]> {
    const since = new Date(this.clock.now().getTime() - sinceDays * 86_400_000);
    return this.tx.run(async (tx) => {
      let q = tx.db
        .selectFrom('ticket')
        .select(COLUMNS)
        .where('status', '<>', 'closed')
        .where('parent_ticket_id', 'is', null)
        .where('created_at', '>=', since)
        .orderBy('created_at', 'asc')
        .limit(300);
      if (buildingIds !== null) {
        if (buildingIds.length === 0) return [];
        q = q.where('building_id', 'in', [...buildingIds]);
      }
      const rows = await q.execute();
      return this.build(tx, rows);
    });
  }

  /** Tickets by id (any status), same shape as `openTickets`. */
  async byIds(ids: readonly string[]): Promise<BoardTicket[]> {
    if (ids.length === 0) return [];
    return this.tx.run(async (tx) => {
      const rows = await tx.db
        .selectFrom('ticket')
        .select(COLUMNS)
        .where('id', 'in', [...ids])
        .execute();
      return this.build(tx, rows);
    });
  }

  private async build(
    tx: TxContext,
    rows: Pick<Selectable<DB['ticket']>, (typeof COLUMNS)[number]>[],
  ): Promise<BoardTicket[]> {
    const codes = await this.units.codesOf(tx, [
      ...new Set(rows.flatMap((r) => (r.unit_id === null ? [] : [r.unit_id]))),
    ]);
    return rows.map((r) => ({
      id: r.id,
      buildingId: r.building_id,
      unitId: r.unit_id,
      unitCode: r.unit_id === null ? null : (codes.get(r.unit_id) ?? null),
      category: r.category,
      priority: r.priority,
      prioritySelected: r.priority_selected,
      status: r.status,
      createdAt: r.created_at,
      dueAt: r.due_at,
      description: r.description,
      emergency:
        r.incident_id !== null || r.priority === 'urgent' || r.priority_selected === 'urgent',
      reporterResidencyId: r.reporter_residency_id,
    }));
  }

  /**
   * Median hours from filing to close per category over the last 90 days (I5: lateness baseline), only categories
   * with at least `minSamples` closed tickets.
   */
  async typicalHoursByCategory(minSamples = 3): Promise<Map<string, number>> {
    const rows = await this.tx.run(async (tx) => {
      const since = new Date(this.clock.now().getTime() - 90 * 86_400_000);
      const res = await sql<{ category: string; hours: string; n: string }>`
        SELECT t.category AS category,
               percentile_cont(0.5) WITHIN GROUP (ORDER BY EXTRACT(EPOCH FROM (h.at - t.created_at)) / 3600) AS hours,
               count(*) AS n
          FROM ticket t
          JOIN ticket_status_history h ON h.ticket_id = t.id AND h.to_status = 'closed'
         WHERE t.category IS NOT NULL AND t.created_at >= ${since}
         GROUP BY t.category`.execute(tx.db);
      return res.rows;
    });
    const out = new Map<string, number>();
    for (const r of rows) if (Number(r.n) >= minSamples) out.set(r.category, Number(r.hours));
    return out;
  }

  /**
   * UX-6: tickets filed per building, category and month (`YYYY-MM`, Vietnam time) for the given months. Counts only:
   * no ticket text, unit or person leaves. A ticket without a category counts as `other`. NO authorization here.
   */
  async createdByCategoryMonth(
    buildingIds: readonly string[],
    months: readonly string[],
  ): Promise<{ buildingId: string; category: string; month: string; n: number }[]> {
    if (buildingIds.length === 0 || months.length === 0) return [];
    const month = sql`to_char(created_at AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYY-MM')`;
    const res = await this.tx.run(async (tx) =>
      sql<{ building_id: string; category: string; month: string; n: string }>`
        SELECT building_id::text AS building_id, coalesce(category, 'other') AS category,
               ${month} AS month, count(*) AS n
          FROM ticket
         WHERE building_id IN (${sql.join(buildingIds.map((b) => sql`${b}::bigint`))})
           AND ${month} IN (${sql.join(months)})
         GROUP BY 1, 2, 3`.execute(tx.db),
    );
    return res.rows.map((r) => ({
      buildingId: r.building_id,
      category: r.category,
      month: r.month,
      n: Number(r.n),
    }));
  }

  /** F5: the residencies that reported these tickets (staff-entered tickets have none), deduplicated. */
  async reporterResidencies(tx: TxContext, ticketIds: readonly string[]): Promise<string[]> {
    if (ticketIds.length === 0) return [];
    const rows = await tx.db
      .selectFrom('ticket')
      .select('reporter_residency_id')
      .distinct()
      .where('id', 'in', [...ticketIds])
      .where('reporter_residency_id', 'is not', null)
      .execute();
    return rows.map((r) => String(r.reporter_residency_id));
  }

  /** F6: the newest open staff-filed water ticket of a unit whose description starts with `prefix` (dedup key). */
  async openForUnitWithPrefix(unitId: string, prefix: string): Promise<string | undefined> {
    const row = await this.tx.run(({ db }) =>
      db
        .selectFrom('ticket')
        .select('id')
        .where('unit_id', '=', unitId)
        .where('status', '<>', 'closed')
        // Only staff-filed water tickets count, so a resident cannot block the check by typing the prefix.
        .where('category', '=', 'water')
        .where('entered_by', 'is not', null)
        .where(sql<string>`left(description, ${prefix.length})`, '=', prefix)
        .orderBy('created_at', 'desc')
        .limit(1)
        .executeTakeFirst(),
    );
    return row?.id;
  }
}
