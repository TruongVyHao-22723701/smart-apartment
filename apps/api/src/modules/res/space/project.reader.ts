import { Injectable } from '@nestjs/common';
import type { TxContext } from '../../../platform';

/**
 * Which project a building belongs to, for modules that keep project-level rows (billing periods,
 * S05) without naming RES tables (data-model §6A rule 3). Read in the caller's transaction.
 */
export abstract class ProjectReader {
  /** `undefined` when the building does not exist. */
  abstract projectOfBuilding(tx: TxContext, buildingId: string): Promise<string | undefined>;
  /** The project of the deployment (one project, two buildings): the one with the lowest id; `undefined` when none. */
  abstract onlyProject(tx: TxContext): Promise<string | undefined>;
  /** Ids of the buildings of a project (FR-PAY-18: the financial close checks the project's queues). */
  abstract buildingsOf(tx: TxContext, projectId: string): Promise<string[]>;
}

@Injectable()
export class PgProjectReader extends ProjectReader {
  async projectOfBuilding(tx: TxContext, buildingId: string): Promise<string | undefined> {
    const row = await tx.db
      .selectFrom('building')
      .select('project_id')
      .where('id', '=', buildingId)
      .executeTakeFirst();
    return row?.project_id;
  }

  async onlyProject(tx: TxContext): Promise<string | undefined> {
    const rows = await tx.db.selectFrom('project').select('id').orderBy('id').limit(1).execute();
    return rows[0]?.id;
  }

  async buildingsOf(tx: TxContext, projectId: string): Promise<string[]> {
    const rows = await tx.db
      .selectFrom('building')
      .select('id')
      .where('project_id', '=', projectId)
      .orderBy('id')
      .execute();
    return rows.map((r) => String(r.id));
  }
}
