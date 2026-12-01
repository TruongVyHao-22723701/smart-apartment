import { Injectable } from '@nestjs/common';
import { type Actor, PolicyEnforcer, type ScopeFilter } from '../../auth';
import { TxRunner } from '../../platform';
import { UnitCodeReader } from '../res';
import type { ListScanLogsQuery, ScanLogListDto } from './gate-log.dto';
import { invalid } from './qr.common';
import { DEFAULT_LIMIT } from './qr.dto';

/** Roles that may read the log at all (api-contract §8.9). The last one sees no guest data. */
const READ_ACTIONS = ['access_pass.read', 'gate.scan', 'audit.read'] as const;
const PII_ACTIONS: readonly string[] = ['access_pass.read', 'gate.scan'];

const encode = (at: Date, id: string) =>
  Buffer.from(`g:${at.toISOString()}|${id}`).toString('base64url');
function decode(cursor: string): { at: Date; id: string } {
  const m = /^g:([^|]+)\|(\d{1,18})$/.exec(Buffer.from(cursor, 'base64url').toString());
  const at = m ? new Date(m[1]!) : undefined;
  if (!m || !at || Number.isNaN(at.getTime())) throw invalid('cursor', 'invalid');
  return { at, id: m[2]! };
}

const buildingsOf = (scope: ScopeFilter): 'all' | string[] =>
  scope.kind === 'all' ? 'all' : scope.kind === 'buildings' ? scope.ids : [];

/**
 * `GET /gate/scan-logs` (FR-QR-11, BR-749): who passed, at which gate, when, with what result. A guard reads the log of
 * the gates of their buildings (there is no guard-to-gate assignment table). The presented code hash is never returned.
 */
@Injectable()
export class GateLogService {
  constructor(
    private readonly tx: TxRunner,
    private readonly enforcer: PolicyEnforcer,
    private readonly unitCodes: UnitCodeReader,
  ) {}

  async list(actor: Actor, query: ListScanLogsQuery, requestId?: string): Promise<ScanLogListDto> {
    const scopes = await Promise.all(
      READ_ACTIONS.map(async (action) => ({
        action,
        buildings: buildingsOf(await this.enforcer.scopeFor(actor, action)),
      })),
    );
    const collect = (of: typeof scopes): 'all' | string[] =>
      of.some((s) => s.buildings === 'all')
        ? 'all'
        : [...new Set(of.flatMap((s) => s.buildings as string[]))];
    const visible = collect(scopes);
    if (visible !== 'all' && visible.length === 0) {
      // Throws 403 (audited) for a role without the action; a role with no building today sees nothing.
      await this.enforcer.authorizeAction(actor, 'gate.scan', requestId);
      return { items: [], next_cursor: null };
    }
    const pii = collect(scopes.filter((s) => PII_ACTIONS.includes(s.action)));
    const limit = query.limit ?? DEFAULT_LIMIT;
    const after = query.cursor === undefined ? undefined : decode(query.cursor);

    return this.tx.run(async (tx) => {
      let q = tx.db
        .selectFrom('gate_scan_log as l')
        .innerJoin('gate as g', 'g.id', 'l.gate_id')
        .leftJoin('access_pass as p', 'p.id', 'l.pass_id')
        .select([
          'l.id',
          'l.building_id',
          'l.gate_id',
          'g.name as gate_name',
          'l.guard_user_id',
          'l.direction',
          'l.result',
          'l.deny_reason',
          'l.pass_id',
          'p.guest_label',
          'p.unit_id',
          'l.occurred_at',
          'l.recorded_at',
          'l.is_backfill',
        ])
        .orderBy('l.occurred_at', 'desc')
        .orderBy('l.id', 'desc')
        .limit(limit + 1);
      if (visible !== 'all') q = q.where('l.building_id', 'in', visible);
      if (query.building_id !== undefined) q = q.where('l.building_id', '=', query.building_id);
      if (query.gate_id !== undefined) q = q.where('l.gate_id', '=', query.gate_id);
      if (query.from !== undefined) q = q.where('l.occurred_at', '>=', new Date(query.from));
      if (query.to !== undefined) q = q.where('l.occurred_at', '<=', new Date(query.to));
      if (query.direction !== undefined) q = q.where('l.direction', '=', query.direction);
      if (query.result !== undefined) q = q.where('l.result', '=', query.result);
      if (query.is_backfill !== undefined) {
        q = q.where('l.is_backfill', '=', query.is_backfill === 'true');
      }
      if (after) {
        q = q.where((eb) =>
          eb.or([
            eb('l.occurred_at', '<', after.at),
            eb.and([eb('l.occurred_at', '=', after.at), eb('l.id', '<', after.id)]),
          ]),
        );
      }
      const rows = await q.execute();
      const page = rows.slice(0, limit);
      const maySee = (buildingId: string) => pii === 'all' || pii.includes(buildingId);
      const units = page.flatMap((r) =>
        r.unit_id !== null && maySee(r.building_id) ? [r.unit_id] : [],
      );
      const codes =
        units.length === 0
          ? new Map<string, string>()
          : await this.unitCodes.codesOf(tx, [...new Set(units)]);
      const last = page[page.length - 1];
      return {
        items: page.map((r) => ({
          id: r.id,
          building_id: r.building_id,
          gate_id: r.gate_id,
          gate_name: r.gate_name,
          guard_user_id: r.guard_user_id,
          direction: r.direction,
          result: r.result,
          deny_reason: r.deny_reason,
          pass_id: r.pass_id,
          guest_label: maySee(r.building_id) ? r.guest_label : null,
          unit_label:
            r.unit_id !== null && maySee(r.building_id) ? (codes.get(r.unit_id) ?? null) : null,
          occurred_at: r.occurred_at.toISOString(),
          recorded_at: r.recorded_at.toISOString(),
          is_backfill: r.is_backfill,
        })),
        next_cursor: rows.length > limit && last ? encode(last.occurred_at, last.id) : null,
      };
    });
  }
}
