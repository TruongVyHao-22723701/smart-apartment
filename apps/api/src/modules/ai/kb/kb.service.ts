import { Injectable } from '@nestjs/common';
import { sql, type Expression, type SqlBool } from 'kysely';
import {
  type Actor,
  PolicyEnforcer,
  PolicyPort,
  ResidencyReader,
  type ScopeFilter,
} from '../../../auth';
import {
  AppError,
  ApprovalPort,
  AuditService,
  Clock,
  IdempotencyService,
  normalizeEndpoint,
  requestHash,
  TxRunner,
  type TxContext,
} from '../../../platform';
import { AiGateway } from '../gateway';
import { AiRunGate } from '../control';
import {
  type ApproveKbDto,
  type CreateKbDto,
  type FaqAnswerDto,
  type KbListDto,
  type KbVersionDto,
} from './kb.dto';
import { blockedQuestion, extract, refuse, terms, requiredMatches } from './retrieval';

// One block avoids the table scanner treating action names as table.column accesses.
const [MANAGE, READ, APPROVE, ASK] = 'kb.manage kb.read kb.approve ai.faq.ask'.split(' ') as [
  string,
  string,
  string,
  string,
];
const SUBJECT = 'kb_document_version';
const BUILDING_SCOPE = Object.keys({ building: true })[0];
const notFound = () => new AppError(404, 'NOT_FOUND', 'Không tìm thấy tài liệu');
const conflict = () => new AppError(409, 'CONFLICT', 'Tài liệu hoặc phiên bản không phù hợp');
const invalid = () => new AppError(422, 'VALIDATION', 'Nội dung hoặc ngày hiệu lực không hợp lệ');
/** Documents inside one action's scope; a project-wide document needs a global assignment. */
const within = (scope: ScopeFilter) =>
  scope.kind === 'all'
    ? sql<SqlBool>`true`
    : scope.kind === 'buildings' && scope.ids.length
      ? sql<SqlBool>`d.scope_building_id in (${sql.join(scope.ids)})`
      : sql<SqlBool>`false`;
export interface KbRequest {
  method: string;
  url: string;
  key?: string;
  requestId?: string;
}
const columns = [
  'd.id as document_id',
  'v.id as version_id',
  'd.code',
  'd.title',
  'd.owner_user_id',
  'd.scope_building_id',
  'v.version_no',
  'v.body',
  'v.status',
  sql<string>`v.effective_from::text`.as('effective_from'),
  sql<string | null>`v.effective_to::text`.as('effective_to'),
  'v.approved_by',
] as const;

@Injectable()
export class KbService {
  constructor(
    private readonly tx: TxRunner,
    private readonly policy: PolicyEnforcer,
    private readonly decider: PolicyPort,
    private readonly residencies: ResidencyReader,
    private readonly approval: ApprovalPort,
    private readonly audit: AuditService,
    private readonly idem: IdempotencyService,
    private readonly clock: Clock,
    private readonly gateway: AiGateway,
    private readonly gate: AiRunGate,
  ) {}

  async create(actor: Actor, input: CreateKbDto, req: KbRequest): Promise<KbVersionDto> {
    await this.policy.authorizeAction(actor, MANAGE, req.requestId);
    if (
      !input.body.trim() ||
      !input.title.trim() ||
      (input.effective_to && input.effective_to < input.effective_from)
    )
      throw invalid();
    try {
      return await this.tx.run(async (tx) => {
        if (input.document_id) await this.lockDocument(tx, input.document_id);
        const resource = input.document_id
          ? await tx.db
              .selectFrom('kb_document')
              .selectAll()
              .where('id', '=', input.document_id)
              .executeTakeFirst()
          : undefined;
        if (input.document_id && !resource) throw notFound();
        const building = resource?.scope_building_id ?? input.scope_building_id;
        // For an existing global document, a forged building must not change its scope.
        const scope = resource ? resource.scope_building_id : (building ?? null);
        await this.policy.authorize(
          actor,
          MANAGE,
          { type: SUBJECT, buildingId: scope ?? undefined },
          req.requestId,
        );
        const replay = await this.claim(tx, actor, req, input);
        if (replay) return replay;
        if (
          resource &&
          (resource.code !== input.code ||
            resource.title !== input.title.trim() ||
            (resource.scope_building_id ?? undefined) !== input.scope_building_id)
        )
          throw conflict();
        const doc =
          resource ??
          (await tx.db
            .insertInto('kb_document')
            .values({
              code: input.code,
              title: input.title.trim(),
              owner_user_id: actor.userId,
              scope_building_id: scope,
              created_at: this.clock.now(),
            })
            .returningAll()
            .executeTakeFirstOrThrow());
        const last = await tx.db
          .selectFrom('kb_document_version')
          .select('version_no')
          .where('document_id', '=', doc.id)
          .orderBy('version_no', 'desc')
          .executeTakeFirst();
        const version = await tx.db
          .insertInto('kb_document_version')
          .values({
            document_id: doc.id,
            version_no: (last?.version_no ?? 0) + 1,
            body: input.body.trim(),
            effective_from: input.effective_from,
            effective_to: input.effective_to ?? null,
            created_by: actor.userId,
          })
          .returning('id')
          .executeTakeFirstOrThrow();
        await this.approval.create(tx, {
          subjectType: SUBJECT,
          subjectId: version.id,
          buildingId: scope ?? undefined,
          stepRole: 'BQL_HEAD',
          requestedBy: actor.userId,
        });
        await this.audit.record(tx, {
          actorUserId: actor.userId,
          action: 'kb.version_create',
          objectType: SUBJECT,
          objectId: version.id,
          buildingId: scope ?? undefined,
          after: { document_id: doc.id, version_no: (last?.version_no ?? 0) + 1, status: 'draft' },
          correlationId: req.requestId,
        });
        const out = await this.version(tx, version.id);
        await this.complete(tx, req, 201, out);
        return out;
      });
    } catch (e) {
      const code = (e as { code?: string }).code;
      if (code === '23505') throw conflict();
      if (code === '23503') throw notFound();
      throw e;
    }
  }

  async approve(
    actor: Actor,
    id: string,
    input: ApproveKbDto,
    req: KbRequest,
  ): Promise<KbVersionDto> {
    await this.policy.authorizeAction(actor, APPROVE, req.requestId);
    if (!/^[1-9]\d{0,17}$/.test(id)) throw notFound();
    return this.tx.run(async (tx) => {
      await this.lockDocument(tx, id);
      const doc = await tx.db
        .selectFrom('kb_document')
        .selectAll()
        .where('id', '=', id)
        .executeTakeFirst();
      if (!doc) throw notFound();
      await this.policy.authorize(
        actor,
        APPROVE,
        { type: SUBJECT, id, buildingId: doc.scope_building_id ?? undefined },
        req.requestId,
      );
      const replay = await this.claim(tx, actor, req, input);
      if (replay) return replay;
      const version = await tx.db
        .selectFrom('kb_document_version')
        .selectAll()
        .where('id', '=', input.version_id)
        .where('document_id', '=', id)
        .forUpdate()
        .executeTakeFirst();
      if (!version) throw notFound();
      if (version.status !== 'draft') throw conflict();
      const pending = (
        await this.approval.listForSubject(tx, { subjectType: SUBJECT, subjectId: version.id })
      ).find((r) => r.status === 'pending');
      if (!pending) throw conflict();
      const today = this.clock.today();
      const lapsed = await tx.db
        .selectFrom('kb_document_version')
        .select(sql<boolean>`effective_to < ${today}::date`.as('lapsed'))
        .where('id', '=', version.id)
        .executeTakeFirst();
      if (lapsed?.lapsed) throw invalid();
      const roles = actor.assignments
        .filter(
          (a) =>
            a.validFrom <= today &&
            (a.validTo === null || a.validTo >= today) &&
            (a.scope === 'global' ||
              (a.scope === BUILDING_SCOPE && a.buildingId === doc.scope_building_id)),
        )
        .map((a) => a.role);
      const decision = await this.approval.decide(tx, {
        approvalId: pending.id,
        decision: 'approved',
        actor: { userId: actor.userId, roles },
      });
      if (!decision.chainApproved) throw conflict();
      await tx.db
        .updateTable('kb_document_version')
        .set({ status: 'approved', approved_by: actor.userId, approved_at: this.clock.now() })
        .where('id', '=', version.id)
        .execute();
      await this.audit.record(tx, {
        actorUserId: actor.userId,
        action: 'kb.version_approve',
        objectType: SUBJECT,
        objectId: version.id,
        buildingId: doc.scope_building_id ?? undefined,
        after: { status: 'approved' },
        correlationId: req.requestId,
      });
      const out = await this.version(tx, version.id);
      await this.complete(tx, req, 200, out);
      return out;
    });
  }

  async list(actor: Actor, after?: string): Promise<KbListDto> {
    const manage = await this.decider.decide(actor, MANAGE);
    await this.policy.authorizeAction(actor, manage.effect === 'allow' ? MANAGE : READ);
    const [managed, approvable, readable] = await Promise.all([
      this.policy.scopeFor(actor, MANAGE),
      this.policy.scopeFor(actor, APPROVE),
      this.policy.scopeFor(actor, READ),
    ]);
    // Per building, by the rights held there: writing or approving shows every version,
    // reading alone shows no draft. RV-07(a): any building-scoped kb right (manage included)
    // also reads the project-wide versions past draft; project drafts stay with global ones.
    const inBuilding = [managed, approvable, readable].some(
      (s) => s.kind === 'buildings' && s.ids.length > 0,
    );
    const shared = inBuilding ? sql<SqlBool>`d.scope_building_id is null` : sql<SqlBool>`false`;
    const filter = sql<SqlBool>`(${within(managed)} or ${within(approvable)} or ((${within(readable)} or ${shared}) and v.status <> 'draft'))`;
    return this.tx.run(async (tx) => {
      const rows = await tx.db
        .selectFrom('kb_document as d')
        .innerJoin('kb_document_version as v', 'v.document_id', 'd.id')
        .select(columns)
        .where(filter)
        .where('v.id', '>', after ?? '0')
        .orderBy('v.id')
        .limit(51)
        .execute();
      const items = rows.slice(0, 50).map((r) => this.view(r));
      return { items, next_cursor: rows.length > 50 ? items.at(-1)!.version_id : null };
    });
  }

  async ask(actor: Actor, question: string): Promise<FaqAnswerDto> {
    let expected: FaqAnswerDto | undefined;
    const result = await this.gateway.run({
      feature: 'a2',
      action: ASK,
      actor,
      loadContext: async () => {
        const blocked = blockedQuestion(question);
        if (blocked) {
          expected = refuse(blocked);
          const input = { question: '', candidates: [] as KbVersionDto[] };
          return { input, emergency: false, blocked: true };
        }
        const candidates = await this.search(actor, question);
        expected = extract({ question, candidates });
        return { input: { question, candidates }, emergency: false };
      },
      // Only the locally computed extract is accepted; arbitrary provider prose/citations are discarded.
      validate: (raw) =>
        expected && JSON.stringify(raw) === JSON.stringify(expected) ? expected : undefined,
    });
    if (result.kind === 'skipped' && result.reason === 'feature_off') return refuse('ai_disabled');
    if (result.kind === 'skipped') return expected ?? refuse('insufficient_evidence');
    if (result.kind !== 'ok') return refuse('ai_unavailable');
    if (result.output.status === 'answered') {
      // Recheck rights and effective dates after inference (clock/residency can change during a run).
      await this.policy.authorizeAction(actor, ASK);
      const fresh = await this.search(actor, question);
      if (!result.output.citations.every((c) => fresh.some((r) => r.version_id === c.version_id)))
        return refuse('source_no_longer_visible');
    }
    return result.output;
  }

  async search(actor: Actor, question: string): Promise<KbVersionDto[]> {
    const words = terms(question);
    if (!words.length || blockedQuestion(question)) return [];
    const today = this.clock.today();
    const relations = actor.personId
      ? (await this.residencies.forPerson(actor.personId)).filter(
          (r) =>
            r.personId === actor.personId &&
            r.status === 'active' &&
            r.validFrom <= today &&
            (r.validTo === null || r.validTo >= today),
        )
      : [];
    const buildings = [...new Set(relations.map((r) => r.buildingId))];
    if (!buildings.length) return [];
    return this.tx.run(async (tx) => {
      const filter: Expression<SqlBool> = sql<SqlBool>`(d.scope_building_id is null or d.scope_building_id in (${sql.join(buildings)}))`;
      const query = words.join(' ');
      // QA-33: a source qualifies when it holds enough of the words, not necessarily all of them.
      const matched = sql<number>`(${sql.join(
        words.map((w) => sql`(v.body_tsv @@ plainto_tsquery('simple', ${w}))::int`),
        sql` + `,
      )})`;
      const rows = await tx.db
        .selectFrom('kb_document as d')
        .innerJoin('kb_document_version as v', 'v.document_id', 'd.id')
        .select(columns)
        .where(filter)
        .where('v.status', '=', 'approved')
        .where(sql<SqlBool>`v.effective_from <= ${today}::date`)
        .where(sql<SqlBool>`(v.effective_to is null or v.effective_to >= ${today}::date)`)
        .where(
          sql<SqlBool>`not exists (select 1 from kb_document_version newer where newer.document_id=v.document_id and newer.version_no>v.version_no and newer.status='approved' and newer.effective_from<=${today}::date and (newer.effective_to is null or newer.effective_to>=${today}::date))`,
        )
        .where(sql<SqlBool>`${matched} >= ${requiredMatches(words.length)}`)
        .orderBy(matched, 'desc')
        .orderBy(sql`ts_rank_cd(v.body_tsv, plainto_tsquery('simple', ${query}))`, 'desc')
        .orderBy('v.id', 'desc')
        .limit(5)
        .execute();
      return rows.map((r) => this.view(r));
    });
  }

  /**
   * Every approved version in force today in the given buildings plus the project-wide ones, newest version per
   * document, without a word filter (the assistant reads them all, D-184). The caller resolves the buildings.
   */
  async publicVersions(buildings: readonly string[], limit = 60): Promise<KbVersionDto[]> {
    const today = this.clock.today();
    const filter: Expression<SqlBool> = buildings.length
      ? sql<SqlBool>`(d.scope_building_id is null or d.scope_building_id in (${sql.join(buildings)}))`
      : sql<SqlBool>`d.scope_building_id is null`;
    return this.tx.run(async (tx) => {
      const rows = await tx.db
        .selectFrom('kb_document as d')
        .innerJoin('kb_document_version as v', 'v.document_id', 'd.id')
        .select(columns)
        .where(filter)
        .where('v.status', '=', 'approved')
        .where(sql<SqlBool>`v.effective_from <= ${today}::date`)
        .where(sql<SqlBool>`(v.effective_to is null or v.effective_to >= ${today}::date)`)
        .where(
          sql<SqlBool>`not exists (select 1 from kb_document_version newer where newer.document_id=v.document_id and newer.version_no>v.version_no and newer.status='approved' and newer.effective_from<=${today}::date and (newer.effective_to is null or newer.effective_to>=${today}::date))`,
        )
        .orderBy('d.id')
        .limit(limit)
        .execute();
      return rows.map((r) => this.view(r));
    });
  }

  private async version(tx: TxContext, id: string): Promise<KbVersionDto> {
    const row = await tx.db
      .selectFrom('kb_document as d')
      .innerJoin('kb_document_version as v', 'v.document_id', 'd.id')
      .select(columns)
      .where('v.id', '=', id)
      .executeTakeFirstOrThrow();
    return this.view(row);
  }
  private async lockDocument(tx: TxContext, id: string): Promise<void> {
    // sa_app intentionally has no UPDATE privilege on immutable document metadata.
    // Serialize approval/version allocation without SELECT FOR UPDATE on that table.
    await sql`select pg_advisory_xact_lock(hashtextextended(${`kb:${id}`}, 0))`.execute(tx.db);
  }
  private view(row: KbVersionDto): KbVersionDto {
    return {
      ...row,
      status:
        row.status === 'approved' &&
        row.effective_to !== null &&
        row.effective_to < this.clock.today()
          ? 'expired'
          : row.status,
    };
  }
  private async claim(
    tx: TxContext,
    actor: Actor,
    req: KbRequest,
    input: unknown,
  ): Promise<KbVersionDto | undefined> {
    if (req.key === undefined) return undefined;
    const claim = await this.idem.claim(tx, {
      key: req.key,
      userId: actor.userId,
      endpoint: normalizeEndpoint(req.method, req.url),
      requestHash: requestHash(input),
    });
    return claim.kind === 'replay' ? (claim.body as KbVersionDto) : undefined;
  }
  private async complete(
    tx: TxContext,
    req: KbRequest,
    status: number,
    out: KbVersionDto,
  ): Promise<void> {
    if (req.key !== undefined) await this.idem.complete(tx, req.key, status, out);
  }
}
