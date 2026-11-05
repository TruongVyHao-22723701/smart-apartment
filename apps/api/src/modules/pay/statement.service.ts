import { Injectable } from '@nestjs/common';
import { type Actor, PolicyEnforcer, type Resource } from '../../auth';
import { FileAttachPort } from '../../files';
import {
  AuditService,
  IdempotencyService,
  TxRunner,
  type TxContext,
  normalizeEndpoint,
  requestHash,
} from '../../platform';
import { UnitCodeReader } from '../res';
import {
  ID,
  type RequestInfo,
  badField,
  conflict,
  dateText,
  isRealDate,
  notFound,
  pgConstraint,
} from './pay.common';
import { PAYMENT_RECORD, PaymentService } from './payment.service';
import type { PaymentDto } from './payment.dto';
import type {
  ConfirmStatementLineDto,
  ImportStatementDto,
  StatementImportDto,
  StatementLineDto,
} from './queue.dto';

interface BuildingScope extends Resource {
  buildingId: string;
}

/** Candidate unit codes of a bank description: alphanumeric words, as printed on the unit door. */
const CODE_TOKEN = /[A-Za-z0-9][A-Za-z0-9._-]{0,19}/g;

/**
 * Simulated bank adapter (FR-PAY-07, BA-05): there is no connection to a bank. The caller supplies the lines
 * of the statement file; a line is "suggested" when exactly one word of its description is the code of a unit
 * of the building. A suggestion books nothing: only a person confirming the line writes a payment.
 */
export function candidateCodes(description: string | null | undefined): string[] {
  return [...new Set((description ?? '').match(CODE_TOKEN) ?? [])];
}

type LineRow = {
  id: string;
  import_id: string;
  line_date: string;
  amount_vnd: string;
  description: string | null;
  suggested_unit_id: string | null;
  status: string;
  confirmed_txn_id: string | null;
};

const lineView = (r: LineRow): StatementLineDto => ({
  id: String(r.id),
  import_id: String(r.import_id),
  line_date: r.line_date,
  amount_vnd: Number(r.amount_vnd),
  description: r.description,
  suggested_unit_id: r.suggested_unit_id === null ? null : String(r.suggested_unit_id),
  status: r.status,
  confirmed_txn_id: r.confirmed_txn_id === null ? null : String(r.confirmed_txn_id),
});

async function loadLines(tx: TxContext, importId: string): Promise<StatementLineDto[]> {
  const rows = await tx.db
    .selectFrom('statement_line')
    .select([
      'id',
      'import_id',
      dateText('line_date').as('line_date'),
      'amount_vnd',
      'description',
      'suggested_unit_id',
      'status',
      'confirmed_txn_id',
    ])
    .where('import_id', '=', importId)
    .orderBy('id')
    .execute();
  return rows.map(lineView);
}

/** Manual statement import and line confirmation (FR-PAY-07). */
@Injectable()
export class StatementService {
  constructor(
    private readonly tx: TxRunner,
    private readonly enforcer: PolicyEnforcer,
    private readonly audit: AuditService,
    private readonly idempotency: IdempotencyService,
    private readonly files: FileAttachPort,
    private readonly codes: UnitCodeReader,
    private readonly payments: PaymentService,
  ) {}

  private async buildingScope(
    actor: Actor,
    buildingId: string,
    requestId?: string,
  ): Promise<BuildingScope> {
    return this.enforcer.authorizeObject(
      actor,
      PAYMENT_RECORD,
      async (): Promise<BuildingScope | undefined> => {
        if (!ID.test(buildingId)) return undefined;
        const row = await this.tx.run((tx) =>
          tx.db.selectFrom('building').select('id').where('id', '=', buildingId).executeTakeFirst(),
        );
        return row ? { type: 'statement', buildingId } : undefined;
      },
      requestId,
    );
  }

  async importStatement(
    actor: Actor,
    input: ImportStatementDto,
    req: RequestInfo,
  ): Promise<StatementImportDto> {
    for (const [i, line] of input.lines.entries()) {
      if (!isRealDate(line.line_date)) throw badField(`lines[${i}].line_date`, 'invalid');
    }
    const scope = await this.buildingScope(actor, input.building_id, req.requestId);
    try {
      return await this.tx.run(async (tx) => {
        if (req.idempotencyKey !== undefined) {
          const claim = await this.idempotency.claim(tx, {
            key: req.idempotencyKey,
            userId: actor.userId,
            endpoint: normalizeEndpoint(req.method, req.url),
            requestHash: requestHash({ ...input }),
          });
          if (claim.kind === 'replay') return claim.body as StatementImportDto;
        }
        await this.files.claim(tx, {
          fileId: input.file_id,
          callerId: actor.userId,
          purpose: 'statement',
          buildingId: scope.buildingId,
        });
        const imp = await tx.db
          .insertInto('statement_import')
          .values({
            file_id: input.file_id,
            building_id: scope.buildingId,
            imported_by: String(actor.userId),
          })
          .returning(['id', 'imported_at'])
          .executeTakeFirstOrThrow();
        const byCode = await this.codes.findByCodes(
          tx,
          scope.buildingId,
          input.lines.flatMap((l) => candidateCodes(l.description)),
        );
        const values = input.lines.map((l) => {
          const hits = new Set(
            candidateCodes(l.description)
              .map((c) => byCode.get(c.toUpperCase()))
              .filter((u): u is string => u !== undefined),
          );
          const suggested = hits.size === 1 ? [...hits][0] : undefined;
          return {
            import_id: imp.id,
            line_date: l.line_date,
            amount_vnd: l.amount_vnd,
            description: l.description ?? null,
            suggested_unit_id: suggested ?? null,
            status: suggested === undefined ? 'unmatched' : 'suggested',
          };
        });
        await tx.db.insertInto('statement_line').values(values).execute();
        const dto: StatementImportDto = {
          id: String(imp.id),
          building_id: scope.buildingId,
          file_id: input.file_id,
          imported_at: imp.imported_at.toISOString(),
          lines: await loadLines(tx, imp.id),
        };
        await this.audit.record(tx, {
          actorUserId: actor.userId,
          action: 'statement.import',
          objectType: 'statement_import',
          objectId: imp.id,
          buildingId: scope.buildingId,
          after: {
            lines: values.length,
            suggested: values.filter((v) => v.suggested_unit_id).length,
          },
          correlationId: req.requestId,
        });
        if (req.idempotencyKey !== undefined) {
          await this.idempotency.complete(tx, req.idempotencyKey, 201, dto);
        }
        return dto;
      });
    } catch (err) {
      if (pgConstraint(err) === 'statement_import_file_key') {
        throw conflict('STATEMENT_ALREADY_IMPORTED', 'Tệp sao kê này đã được nhập');
      }
      throw err;
    }
  }

  async getImport(actor: Actor, id: string, requestId?: string): Promise<StatementImportDto> {
    const imp = await this.tx.run(async (tx) =>
      ID.test(id)
        ? tx.db
            .selectFrom('statement_import')
            .select(['id', 'building_id', 'file_id', 'imported_at'])
            .where('id', '=', id)
            .executeTakeFirst()
        : undefined,
    );
    await this.enforcer.authorizeObject(
      actor,
      PAYMENT_RECORD,
      async () =>
        imp
          ? ({ type: 'statement', id, buildingId: String(imp.building_id) } as BuildingScope)
          : undefined,
      requestId,
    );
    if (!imp) throw notFound();
    return {
      id: String(imp.id),
      building_id: String(imp.building_id),
      file_id: String(imp.file_id),
      imported_at: imp.imported_at.toISOString(),
      lines: await this.tx.run((tx) => loadLines(tx, id)),
    };
  }

  /** The person confirms a line: the payment is written (or stored unidentified) and the line is closed, together. */
  async confirmLine(
    actor: Actor,
    lineId: string,
    input: ConfirmStatementLineDto,
    req: RequestInfo,
  ): Promise<PaymentDto> {
    const line = await this.tx.run(async (tx) =>
      ID.test(lineId)
        ? tx.db
            .selectFrom('statement_line as l')
            .innerJoin('statement_import as i', 'i.id', 'l.import_id')
            .select([
              'l.id',
              'l.import_id',
              dateText('l.line_date').as('line_date'),
              'l.amount_vnd',
              'l.suggested_unit_id',
              'l.status',
              'i.building_id',
            ])
            .where('l.id', '=', lineId)
            .executeTakeFirst()
        : undefined,
    );
    await this.enforcer.authorizeObject(
      actor,
      PAYMENT_RECORD,
      async () =>
        line
          ? ({
              type: 'statement_line',
              id: lineId,
              buildingId: String(line.building_id),
            } as BuildingScope)
          : undefined,
      req.requestId,
    );
    if (!line) throw notFound();
    const unitId =
      input.unit_id ?? (line.suggested_unit_id ? String(line.suggested_unit_id) : undefined);
    return this.payments.record(
      actor,
      {
        unit_id: unitId,
        building_id: String(line.building_id),
        amount_vnd: Number(line.amount_vnd),
        method: input.method ?? 'bank_transfer',
        reference_no: input.reference_no ?? `SK-${line.import_id}-${line.id}`,
        received_date: line.line_date,
        confirm_duplicate: input.confirm_duplicate,
        duplicate_reason: input.duplicate_reason,
      },
      req,
      {
        statementLineId: lineId,
        // Lock the line, then refuse a second confirmation (two clicks, two staff): one payment per line.
        before: async (tx) => {
          const cur = await tx.db
            .selectFrom('statement_line')
            .select('status')
            .where('id', '=', lineId)
            .forUpdate()
            .executeTakeFirstOrThrow();
          if (cur.status === 'confirmed' || cur.status === 'ignored') {
            throw conflict('STATEMENT_LINE_HANDLED', 'Dòng sao kê đã được xử lý');
          }
        },
        after: async (tx, txnId) => {
          await tx.db
            .updateTable('statement_line')
            .set({ status: 'confirmed', confirmed_txn_id: txnId })
            .where('id', '=', lineId)
            .execute();
        },
      },
    );
  }
}
