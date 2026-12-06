import { Injectable, Logger } from '@nestjs/common';
import { type Actor, PolicyEnforcer } from '../../../auth';
import { AppError, AuditService, Clock, TxRunner } from '../../../platform';
import { type BoardTicket, TICKET_OBJECT_TYPE, TicketBoardReader } from '../../tkt';
import { type AiExplanationDto, LlmExplainer } from '../assistant';
import { AiRunGate } from '../control';
import { EmbeddingPort } from '../embedding';
import { AiUsageLogger } from '../gateway';
import { ClusterNoticeService } from './cluster-notice.service';
import { E5_WEIGHTS } from './e5-lr-weights';
import {
  CLUSTER_WINDOW_HOURS,
  PAIR_MAX_GAP_HOURS,
  RISK_ORDER,
  advisePriority,
  categoryLabel,
  clusterTitle,
  groupingSentence,
  groupPairs,
  incidentCategory,
  latenessRisk,
  majority,
  sameIncident,
  sameIncidentByRules,
} from './incident-center.logic';
import type {
  BoardItemDto,
  BoardTicketDto,
  ClusterActionDto,
  IncidentBoardDto,
} from './incident-center.dto';
import { sparseCosine, tfidfRow } from './tfidf';
import { SemanticTriageService, type TicketAnalysis } from './triage.service';

const READ = `${TICKET_OBJECT_TYPE}.read`;
const WRITE = `${TICKET_OBJECT_TYPE}.triage`;
const MODEL_NAME = 'e5-pair-cluster';
const MAX_ANALYSED = 80;
const EXCERPT = 120;
const PRIORITY_TEXT: Record<'urgent' | 'high' | 'normal', string> = {
  urgent: 'khẩn',
  high: 'cao',
  normal: 'thường',
};
const RISK_TEXT: Record<BoardItemDto['risk']['level'], string> = {
  overdue: 'đã quá hạn',
  high: 'cao',
  medium: 'trung bình',
  low: 'thấp',
};

type Mode = IncidentBoardDto['mode'];
interface Membership {
  clusterId: string;
  clusterStatus: string;
  detached: boolean;
}
interface ClusterRow {
  id: string;
  building_id: string;
  category: string;
  title: string;
  status: string;
  origin: string;
  opened_at: Date;
}

const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;
const hoursBetween = (a: Date, b: Date): number => Math.abs(a.getTime() - b.getTime()) / 3_600_000;

/**
 * Incident coordination center (flagship): groups reports about one fault into an incident, advises a priority and
 * a lateness risk for each, and lets staff take a report out of a cluster or close the incident. Everything runs in
 * this process (D-022), nothing calls a language model, and a stopped or disabled AI still shows what was stored.
 * Reading needs `ticket.read` (CSKH, BQL head); changing a cluster needs `ticket.triage` (CSKH): no new grants.
 */
@Injectable()
export class IncidentCenterService {
  private readonly log = new Logger('incident-center');

  constructor(
    private readonly tx: TxRunner,
    private readonly enforcer: PolicyEnforcer,
    private readonly reader: TicketBoardReader,
    private readonly triage: SemanticTriageService,
    private readonly gate: AiRunGate,
    private readonly embedding: EmbeddingPort,
    private readonly usage: AiUsageLogger,
    private readonly audit: AuditService,
    private readonly clock: Clock,
    private readonly notices: ClusterNoticeService,
    private readonly explainer: LlmExplainer,
  ) {}

  async board(
    actor: Actor,
    buildingId: string | undefined,
    requestId?: string,
  ): Promise<IncidentBoardDto> {
    await this.enforcer.authorizeAction(actor, READ, requestId);
    const buildings = await this.buildingsInScope(actor, READ, buildingId);
    const now = this.clock.now();
    const tickets = await this.reader.openTickets(buildings, 7);
    const mode = await this.mode();
    const t0 = performance.now();
    const analysis = new Map<string, TicketAnalysis>();
    const similarity = new Map<string, number>();
    const memberships = await this.memberships(tickets.map((t) => t.id));

    if (mode === 'ai' || mode === 'rules') {
      const eligible = tickets
        .filter((t) => !t.emergency && !this.blocked(memberships.get(t.id)))
        .slice(-MAX_ANALYSED);
      if (mode === 'ai') {
        for (const t of eligible) {
          const a = await this.triage.analyse(t.id, t.description);
          if (a) analysis.set(t.id, a);
        }
      }
      const pairs = this.acceptedPairs(mode, eligible, analysis, similarity);
      await this.persistClusters(
        actor,
        groupPairs(
          eligible.map((t) => t.id),
          pairs,
        ),
        eligible,
        memberships,
        similarity,
        analysis,
      );
      if (mode === 'ai') {
        await this.usage.record({
          feature: 'a1',
          branch: 'local',
          status: 'ok',
          requestedBy: String(actor.userId),
          modelName: MODEL_NAME,
          modelVersion: this.embedding.model.version.slice(0, 50),
          latencyMs: Math.round(performance.now() - t0),
        });
      }
    }

    const fresh = await this.memberships(tickets.map((t) => t.id));
    const clusters = await this.clusterRows([
      ...new Set([...fresh.values()].map((m) => m.clusterId)),
    ]);
    const medians = await this.reader.typicalHoursByCategory();
    const byId = new Map(tickets.map((t) => [t.id, t]));
    const items: BoardItemDto[] = [];
    const clustered = new Set<string>();

    for (const c of clusters) {
      if (c.status !== 'open') continue;
      const members = tickets.filter((t) => {
        const m = fresh.get(t.id);
        return m !== undefined && m.clusterId === c.id && !m.detached;
      });
      if (members.length < 2) continue;
      for (const m of members) clustered.add(m.id);
      items.push(
        this.item({ kind: 'cluster', cluster: c, members, analysis, similarity, medians, now }),
      );
    }
    for (const t of tickets) {
      if (clustered.has(t.id) || !byId.has(t.id)) continue;
      items.push(this.item({ kind: 'single', members: [t], analysis, similarity, medians, now }));
    }
    items.sort((a, b) => b.score - a.score || a.opened_at.localeCompare(b.opened_at));
    return {
      mode,
      generated_at: now.toISOString(),
      summary: {
        open_tickets: tickets.length,
        clusters: items.filter((i) => i.kind === 'cluster').length,
        at_risk: items.filter((i) => RISK_ORDER[i.risk.level] >= RISK_ORDER.high).length,
        grouped_tickets: clustered.size,
      },
      items,
    };
  }

  /** Staff takes a report out of a cluster; the next run does not put it back. */
  async detach(
    actor: Actor,
    clusterId: string,
    ticketId: string,
    requestId?: string,
  ): Promise<ClusterActionDto> {
    await this.enforcer.authorizeAction(actor, WRITE, requestId);
    const cluster = await this.loadCluster(clusterId);
    await this.assertBuilding(actor, cluster.building_id);
    await this.tx.run(async (tx) => {
      const now = this.clock.now();
      const res = await tx.db
        .updateTable('ai_incident_cluster_member')
        .set({ detached_by: actor.userId, detached_at: now })
        .where('cluster_id', '=', clusterId)
        .where('ticket_id', '=', ticketId)
        .where('detached_by', 'is', null)
        .executeTakeFirst();
      if (Number(res.numUpdatedRows) === 0)
        throw new AppError(404, 'NOT_FOUND', 'Không có phản ánh này trong cụm');
      await this.audit.record(tx, {
        actorUserId: actor.userId,
        action: 'ai.cluster_detach',
        objectType: 'ai_incident_cluster',
        objectId: clusterId,
        buildingId: cluster.building_id,
        after: { ticket_id: ticketId },
        correlationId: requestId,
      });
    });
    return this.state(clusterId);
  }

  /** Staff closes the incident: the group stays as history and no longer appears on the board. */
  async resolve(actor: Actor, clusterId: string, requestId?: string): Promise<ClusterActionDto> {
    await this.enforcer.authorizeAction(actor, WRITE, requestId);
    const cluster = await this.loadCluster(clusterId);
    await this.assertBuilding(actor, cluster.building_id);
    await this.tx.run(async (tx) => {
      const closed = await tx.db
        .updateTable('ai_incident_cluster')
        .set({ status: 'resolved', resolved_at: this.clock.now() })
        .where('id', '=', clusterId)
        .where('status', '=', 'open')
        .executeTakeFirst();
      // F5: residents of the cluster hear once that it is done (only when this call closed it).
      if (closed.numUpdatedRows > 0n)
        await this.notices.tell(tx, clusterId, 'resolved', actor.userId);
      await this.audit.record(tx, {
        actorUserId: actor.userId,
        action: 'ai.cluster_resolve',
        objectType: 'ai_incident_cluster',
        objectId: clusterId,
        buildingId: cluster.building_id,
        correlationId: requestId,
      });
    });
    return this.state(clusterId);
  }

  /**
   * D-181: on-demand plain-language summary of one open incident (the board itself never calls the LLM, so loading
   * it costs no external call). Only aggregate figures and fixed labels go out: group, report and household counts,
   * time span, priority and risk labels, model certainty; never resident text, unit codes, floors or names (D-022).
   */
  async clusterSummary(
    actor: Actor,
    clusterId: string,
    requestId?: string,
  ): Promise<AiExplanationDto> {
    await this.enforcer.authorizeAction(actor, READ, requestId);
    const cluster = await this.loadCluster(clusterId);
    const allowed = await this.buildingsInScope(actor, READ);
    if (allowed !== null && !allowed.includes(cluster.building_id))
      throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy cụm');
    if (cluster.status !== 'open') throw new AppError(404, 'NOT_FOUND', 'Cụm đã đóng');
    const rows = await this.tx.run(({ db }) =>
      db
        .selectFrom('ai_incident_cluster_member')
        .select(['ticket_id', 'similarity'])
        .where('cluster_id', '=', clusterId)
        .where('detached_by', 'is', null)
        .execute(),
    );
    const members = (await this.reader.byIds(rows.map((r) => r.ticket_id))).sort(
      (a, b) => a.createdAt.getTime() - b.createdAt.getTime() || Number(a.id) - Number(b.id),
    );
    if (members.length === 0) throw new AppError(404, 'NOT_FOUND', 'Cụm không còn phản ánh');
    const similarity = new Map(
      rows.filter((r) => r.similarity !== null).map((r) => [r.ticket_id, Number(r.similarity)]),
    );
    const now = this.clock.now();
    const item = this.item({
      kind: 'cluster',
      cluster,
      members,
      analysis: new Map(),
      similarity,
      medians: await this.reader.typicalHoursByCategory(),
      now,
    });
    const first = members[0]!.createdAt;
    const last = members[members.length - 1]!.createdAt;
    const sims = [...similarity.values()];
    const facts: Array<readonly [string, string | number]> = [
      ['Loại', 'sự cố gộp từ nhiều phản ánh trong cùng một tòa'],
      ['Nhóm', categoryLabel(item.category)],
      ['Số phản ánh', members.length],
      ['Số hộ báo', item.households],
      ['Khoảng thời gian gửi (giờ)', Math.max(1, Math.round(hoursBetween(last, first)))],
      ['Phản ánh cũ nhất đã chờ (giờ)', Math.floor(hoursBetween(now, first))],
      ['Cách gộp', item.origin === 'staff' ? 'nhân viên gộp tay' : 'AI cục bộ gộp'],
      ['Ưu tiên AI gợi ý', PRIORITY_TEXT[item.ai_priority]],
      ['Lý do ưu tiên', item.reasons.join('; ') || 'không có'],
      ['Nguy cơ trễ hạn', RISK_TEXT[item.risk.level]],
      ['Giải thích nguy cơ', item.risk.reason],
    ];
    if (sims.length)
      facts.push(['Độ chắc mô hình trùng lặp (%)', Math.round(Math.max(...sims) * 100)]);
    const local = [
      item.grouping === null ? null : `${item.grouping}.`,
      `Ưu tiên ${PRIORITY_TEXT[item.ai_priority]}${item.reasons.length ? `: ${item.reasons.join(', ')}` : ''}.`,
      `${item.risk.reason}.`,
    ]
      .filter((s): s is string => !!s)
      .join(' ');
    const e = await this.explainer.explain({
      feature: 'a1',
      requestedBy: String(actor.userId),
      facts,
      local,
    });
    return { text: e.text, explanation_source: e.source, local_reason: e.localReason };
  }

  // ---------------------------------------------------------------------------------------- building

  private item(args: {
    kind: 'cluster' | 'single';
    cluster?: ClusterRow;
    members: BoardTicket[];
    analysis: Map<string, TicketAnalysis>;
    similarity: Map<string, number>;
    medians: ReadonlyMap<string, number>;
    now: Date;
  }): BoardItemDto {
    const { members, analysis, similarity, now } = args;
    const households = new Set(members.map((m) => m.unitId ?? `t${m.id}`)).size;
    const category =
      args.cluster?.category ??
      majority(members.map((m) => incidentCategory(m.category, analysis.get(m.id)?.prediction)));
    const oldest = members.reduce((a, b) => (a.createdAt <= b.createdAt ? a : b));
    const ageHours = hoursBetween(now, oldest.createdAt);
    const chose = members.some((m) => m.prioritySelected === 'high') ? 'high' : null;
    const advice = advisePriority({ category, households, ageHours, residentChose: chose });
    const risks = members.map((m) =>
      latenessRisk({
        createdAt: m.createdAt,
        dueAt: m.dueAt,
        now,
        priority: advice.priority,
        category: m.category ?? category,
        medianHours: args.medians,
      }),
    );
    const risk = risks.reduce((a, b) =>
      RISK_ORDER[b.level] > RISK_ORDER[a.level] || b.ratio > a.ratio ? b : a,
    );
    const emergency = members.some((m) => m.emergency);
    const sims = members
      .map((m) => similarity.get(m.id))
      .filter((v): v is number => v !== undefined);
    const grouping =
      args.kind === 'cluster'
        ? groupingSentence({
            reports: members.length,
            households,
            category,
            hours: hoursBetween(members[members.length - 1]!.createdAt, oldest.createdAt),
            similarities: sims,
          })
        : null;
    const score = advice.score * 10 + RISK_ORDER[risk.level] * 5 + (emergency ? 100 : 0);
    const id = args.cluster?.id ?? null;
    return {
      kind: args.kind,
      key: id === null ? `t${members[0]!.id}` : `c${id}`,
      cluster_id: id,
      building_id: members[0]!.buildingId,
      title:
        args.cluster?.title ??
        `${categoryLabel(category)}${members[0]!.unitCode === null ? '' : ` · ${members[0]!.unitCode}`}`,
      category,
      households,
      origin: (args.cluster?.origin as 'ai' | 'staff' | undefined) ?? 'ai',
      ai_priority: advice.priority,
      score,
      reasons: emergency ? ['Báo khẩn cấp: xử lý ngoài AI'] : advice.reasons,
      grouping,
      risk: {
        level: risk.level,
        ratio: risk.ratio,
        target_hours: risk.targetHours,
        basis: risk.basis,
        reason: risk.reason,
      },
      suggestion: { category, priority: advice.priority },
      opened_at: (args.cluster?.opened_at ?? oldest.createdAt).toISOString(),
      tickets: members.map((m) => this.ticketDto(m, analysis.get(m.id), similarity.get(m.id))),
    };
  }

  private ticketDto(
    t: BoardTicket,
    a: TicketAnalysis | undefined,
    sim: number | undefined,
  ): BoardTicketDto {
    return {
      ticket_id: t.id,
      unit_code: t.unitCode,
      status: t.status,
      created_at: t.createdAt.toISOString(),
      due_at: t.dueAt?.toISOString() ?? null,
      excerpt: t.description.slice(0, EXCERPT),
      category: t.category,
      priority_selected: t.prioritySelected,
      ai_category: a?.prediction.category ?? null,
      ai_confidence: a ? round4(a.prediction.confidence) : null,
      similarity: sim ?? null,
      emergency: t.emergency,
    };
  }

  // ---------------------------------------------------------------------------------------- grouping

  /** Pairs of reports in one building, close in time, that the model (or the keyword fallback) says are one fault. */
  private acceptedPairs(
    mode: Mode,
    list: BoardTicket[],
    analysis: Map<string, TicketAnalysis>,
    similarity: Map<string, number>,
  ): Array<[string, string]> {
    const out: Array<[string, string]> = [];
    const rows =
      mode === 'rules'
        ? new Map(list.map((t) => [t.id, tfidfRow(E5_WEIGHTS.category.tfidf, t.description)]))
        : undefined;
    const cutoff = this.clock.now().getTime() - CLUSTER_WINDOW_HOURS * 3_600_000;
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i]!;
        const b = list[j]!;
        if (a.buildingId !== b.buildingId) continue;
        if (a.createdAt.getTime() < cutoff || b.createdAt.getTime() < cutoff) continue;
        const gap = hoursBetween(a.createdAt, b.createdAt);
        if (gap > PAIR_MAX_GAP_HOURS) continue;
        let sim: number | undefined;
        if (mode === 'ai') {
          const x = analysis.get(a.id);
          const y = analysis.get(b.id);
          if (!x || !y) continue;
          const s = this.triage.pairScore(x, y, gap);
          const joined = sameIncident({
            categoryA: incidentCategory(a.category, x.prediction),
            categoryB: incidentCategory(b.category, y.prediction),
            duplicate: s.duplicate,
            logit: s.logit,
            similarity: s.similarity,
          });
          if (joined) sim = s.similarity;
        } else {
          const cos = sparseCosine(rows!.get(a.id)!, rows!.get(b.id)!);
          if (sameIncidentByRules({ categoryA: a.category, categoryB: b.category, cosine: cos }))
            sim = cos;
        }
        if (sim === undefined) continue;
        out.push([a.id, b.id]);
        for (const id of [a.id, b.id])
          similarity.set(id, Math.max(similarity.get(id) ?? 0, round4(sim)));
      }
    }
    return out;
  }

  /** Writes the groups: new groups become clusters, groups touching a stored cluster join it. */
  private async persistClusters(
    actor: Actor,
    groups: string[][],
    list: BoardTicket[],
    memberships: Map<string, Membership>,
    similarity: Map<string, number>,
    analysis: Map<string, TicketAnalysis>,
  ): Promise<void> {
    if (groups.length === 0) return;
    const byId = new Map(list.map((t) => [t.id, t]));
    await this.tx.run(async (tx) => {
      const now = this.clock.now();
      for (const ids of groups) {
        const members = ids.map((id) => byId.get(id)!);
        const open = [
          ...new Set(
            ids.flatMap((id) => {
              const m = memberships.get(id);
              return m && m.clusterStatus === 'open' && !m.detached ? [m.clusterId] : [];
            }),
          ),
        ].sort((a, b) => Number(a) - Number(b));
        const category =
          majority(
            members.map((m) => incidentCategory(m.category, analysis.get(m.id)?.prediction)),
          ) ?? 'other';
        const title = clusterTitle(
          category,
          new Set(members.map((m) => m.unitId ?? m.id)).size,
          members.map((m) => m.unitCode),
        );
        let target = open[0];
        if (target === undefined) {
          const row = await tx.db
            .insertInto('ai_incident_cluster')
            .values({
              building_id: members[0]!.buildingId,
              category,
              title,
              origin: 'ai',
              headline_ticket_id: members[0]!.id,
              opened_at: members.reduce((a, b) => (a.createdAt <= b.createdAt ? a : b)).createdAt,
              created_by: actor.userId,
            })
            .returning('id')
            .executeTakeFirstOrThrow();
          target = row.id;
          await this.audit.record(tx, {
            actorUserId: actor.userId,
            action: 'ai.cluster_create',
            objectType: 'ai_incident_cluster',
            objectId: target,
            buildingId: members[0]!.buildingId,
            after: { tickets: ids.length, category },
          });
        } else {
          await tx.db
            .updateTable('ai_incident_cluster')
            .set({ title, category })
            .where('id', '=', target)
            .execute();
        }
        for (const m of members) {
          const existing = memberships.get(m.id);
          const sim = similarity.get(m.id);
          const values = {
            cluster_id: target,
            similarity: sim === undefined ? null : sim.toFixed(4),
            added_by: 'ai',
            added_at: now,
          };
          if (existing === undefined) {
            await tx.db
              .insertInto('ai_incident_cluster_member')
              .values({ ticket_id: m.id, ...values })
              .execute();
          } else if (existing.clusterId !== target && !existing.detached) {
            await tx.db
              .updateTable('ai_incident_cluster_member')
              .set(values)
              .where('ticket_id', '=', m.id)
              .execute();
          } else if (existing.clusterId === target && sim !== undefined) {
            await tx.db
              .updateTable('ai_incident_cluster_member')
              .set({ similarity: sim.toFixed(4) })
              .where('ticket_id', '=', m.id)
              .execute();
          }
        }
      }
    });
  }

  // ---------------------------------------------------------------------------------------- storage

  private blocked(m: Membership | undefined): boolean {
    return m !== undefined && (m.detached || m.clusterStatus !== 'open');
  }

  private async memberships(ticketIds: readonly string[]): Promise<Map<string, Membership>> {
    if (ticketIds.length === 0) return new Map();
    const rows = await this.tx.run(({ db }) =>
      db
        .selectFrom('ai_incident_cluster_member as m')
        .innerJoin('ai_incident_cluster as c', 'c.id', 'm.cluster_id')
        .select(['m.ticket_id', 'm.cluster_id', 'm.detached_by', 'c.status'])
        .where('m.ticket_id', 'in', [...ticketIds])
        .execute(),
    );
    return new Map(
      rows.map((r) => [
        r.ticket_id,
        { clusterId: r.cluster_id, clusterStatus: r.status, detached: r.detached_by !== null },
      ]),
    );
  }

  private async clusterRows(ids: readonly string[]): Promise<ClusterRow[]> {
    if (ids.length === 0) return [];
    return this.tx.run(({ db }) =>
      db
        .selectFrom('ai_incident_cluster')
        .select(['id', 'building_id', 'category', 'title', 'status', 'origin', 'opened_at'])
        .where('id', 'in', [...ids])
        .execute(),
    );
  }

  private async loadCluster(id: string): Promise<ClusterRow> {
    if (!/^[0-9]{1,18}$/.test(id)) throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy cụm');
    const [row] = await this.clusterRows([id]);
    if (!row) throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy cụm');
    return row;
  }

  private async state(clusterId: string): Promise<ClusterActionDto> {
    const [c] = await this.clusterRows([clusterId]);
    const n = await this.tx.run(({ db }) =>
      db
        .selectFrom('ai_incident_cluster_member')
        .select(({ fn }) => fn.countAll<string>().as('n'))
        .where('cluster_id', '=', clusterId)
        .where('detached_by', 'is', null)
        .executeTakeFirstOrThrow(),
    );
    return {
      cluster_id: clusterId,
      status: c!.status as ClusterActionDto['status'],
      active_tickets: Number(n.n),
    };
  }

  // ---------------------------------------------------------------------------------------- policy

  /** Building ids the actor may see for `action` (null = every building), narrowed to `buildingId` when given. */
  private async buildingsInScope(
    actor: Actor,
    action: string,
    buildingId?: string,
  ): Promise<string[] | null> {
    const scope = await this.enforcer.scopeFor(actor, action);
    if (scope.kind === 'all') return buildingId === undefined ? null : [buildingId];
    if (scope.kind !== 'buildings') return [];
    if (buildingId === undefined) return scope.ids;
    if (!scope.ids.includes(buildingId)) throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy tòa');
    return [buildingId];
  }

  private async assertBuilding(actor: Actor, buildingId: string): Promise<void> {
    const allowed = await this.buildingsInScope(actor, WRITE);
    if (allowed !== null && !allowed.includes(buildingId))
      throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy cụm');
  }

  /** `stopped` (Kill Switch) and `off` (flag) keep the stored view; `rules` = no embedding model. */
  private async mode(): Promise<Mode> {
    try {
      await this.gate.assertCanRun('a1');
    } catch (e) {
      if (e instanceof AppError && e.code === 'AI_STOPPED') return 'stopped';
      if (e instanceof AppError && e.code === 'AI_DISABLED') return 'off';
      this.log.warn(`gate check failed: ${e instanceof Error ? e.message : 'unknown'}`);
      return 'off';
    }
    return this.embedding.available() ? 'ai' : 'rules';
  }
}
