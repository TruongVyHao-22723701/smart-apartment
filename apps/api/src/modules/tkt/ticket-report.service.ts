import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { type Actor, PolicyEnforcer } from '../../auth';
import { Clock, TxRunner } from '../../platform';
import { badField } from './tkt.common';
import type { CountByDto, ReportQuery, TicketReportDto } from './tkt.dto';

const DAY = 86_400_000;

/** Monday–Sunday or calendar month containing `date` (`YYYY-MM-DD`), end inclusive. */
export function reportPeriod(period: 'week' | 'month', date: string): { from: string; to: string } {
  const d = new Date(`${date}T00:00:00Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== date)
    throw badField('date', 'invalid');
  if (period === 'month') {
    const from = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));
    const to = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0));
    return { from: from.toISOString().slice(0, 10), to: to.toISOString().slice(0, 10) };
  }
  const monday = new Date(d.getTime() - ((d.getUTCDay() + 6) % 7) * DAY);
  return {
    from: monday.toISOString().slice(0, 10),
    to: new Date(monday.getTime() + 6 * DAY).toISOString().slice(0, 10),
  };
}

/**
 * `GET /reports/tickets` (FR-TKT-10, BR-709): counts by group, average handling time, overdue and
 * open warranty tickets for a week or month. Counts only: no description text leaves this service.
 */
@Injectable()
export class TicketReportService {
  constructor(
    private readonly tx: TxRunner,
    private readonly enforcer: PolicyEnforcer,
    private readonly clock: Clock,
  ) {}

  async report(actor: Actor, query: ReportQuery, requestId?: string): Promise<TicketReportDto> {
    const [full, technical] = await Promise.all([
      this.enforcer.scopeFor(actor, 'report.read'),
      this.enforcer.scopeFor(actor, 'report.read_technical'),
    ]);
    const all = full.kind === 'all' || technical.kind === 'all';
    const ids = [
      ...(full.kind === 'buildings' ? full.ids : []),
      ...(technical.kind === 'buildings' ? technical.ids : []),
    ];
    if (!all && ids.length === 0) {
      await this.enforcer.authorizeAction(actor, 'report.read', requestId);
      return emptyReport(reportPeriod(query.period, query.date ?? this.clock.today()));
    }
    if (query.building_id !== undefined && !all && !ids.includes(query.building_id)) {
      return emptyReport(reportPeriod(query.period, query.date ?? this.clock.today()));
    }
    const { from, to } = reportPeriod(query.period, query.date ?? this.clock.today());
    // Vietnam day boundaries: [from 00:00, to+1 00:00).
    const start = new Date(`${from}T00:00:00+07:00`);
    const end = new Date(new Date(`${to}T00:00:00+07:00`).getTime() + DAY);
    const now = this.clock.now();
    return this.tx.run(async ({ db }) => {
      const base = () => {
        let q = db.selectFrom('ticket as t');
        if (query.building_id !== undefined) q = q.where('t.building_id', '=', query.building_id);
        else if (!all) q = q.where('t.building_id', 'in', ids);
        return q;
      };
      const created = await base()
        .select(sql<string>`count(*)`.as('n'))
        .where('t.created_at', '>=', start)
        .where('t.created_at', '<', end)
        .executeTakeFirstOrThrow();
      const group = async (column: 'category' | 'scope'): Promise<CountByDto[]> => {
        const rows = await base()
          .select([
            sql<string>`coalesce(t.${sql.ref(column)}::text, '-')`.as('key'),
            sql<string>`count(*)`.as('n'),
          ])
          .where('t.created_at', '>=', start)
          .where('t.created_at', '<', end)
          .groupBy(sql`1`)
          .orderBy(sql`1`)
          .execute();
        return rows.map((r) => ({ key: r.key, count: Number(r.n) }));
      };
      // Time to close: from creation to the last move into `closed` in the period.
      const closedRows = await base()
        .innerJoin('ticket_status_history as h', (j) =>
          j.onRef('h.ticket_id', '=', 't.id').on('h.to_status', '=', 'closed'),
        )
        .select([
          sql<string>`count(distinct t.id)`.as('n'),
          sql<string | null>`avg(extract(epoch from (h.at - t.created_at)) / 3600)`.as('hours'),
        ])
        .where('h.at', '>=', start)
        .where('h.at', '<', end)
        .where('t.closed_reason', 'in', ['resident_confirmed', 'no_response'])
        .executeTakeFirstOrThrow();
      const overdue = await base()
        .select(sql<string>`count(*)`.as('n'))
        .where('t.due_at', '<', now)
        .where('t.status', 'in', ['triaged', 'assigned', 'in_progress', 'reopened'])
        .executeTakeFirstOrThrow();
      const warranty = await base()
        .select(sql<string>`count(*)`.as('n'))
        .where('t.scope', '=', 'warranty')
        .where('t.status', '<>', 'closed')
        .executeTakeFirstOrThrow();
      // A snapshot, not a period figure: the home page shows where every ticket stands now (D-171).
      const status = await base()
        .select(['t.status as key', sql<string>`count(*)`.as('n')])
        .groupBy('t.status')
        .orderBy('t.status')
        .execute();
      return {
        from,
        to,
        by_status: status.map((r) => ({ key: r.key, count: Number(r.n) })),
        created: Number(created.n),
        closed: Number(closedRows.n),
        by_category: await group('category'),
        by_scope: await group('scope'),
        avg_resolution_hours:
          closedRows.hours === null ? null : Math.round(Number(closedRows.hours) * 10) / 10,
        overdue_open: Number(overdue.n),
        warranty_open: Number(warranty.n),
      };
    });
  }
}

const emptyReport = ({ from, to }: { from: string; to: string }): TicketReportDto => ({
  from,
  to,
  created: 0,
  closed: 0,
  by_category: [],
  by_scope: [],
  by_status: [],
  avg_resolution_hours: null,
  overdue_open: 0,
  warranty_open: 0,
});
