import { Injectable, Module } from '@nestjs/common';
import type { TxContext } from '../../../platform';

/**
 * RES port for other modules (QA-12): the full name of persons they already hold an id of, nothing
 * else about them. It checks no permission: the caller authorizes the request and applies the
 * field rule (`presentPii`) before the name leaves the API. Read only, in the caller's transaction.
 */
export abstract class PersonNameReader {
  /** Person id → full name, for every person that exists. */
  abstract namesOf(tx: TxContext, personIds: readonly string[]): Promise<Map<string, string>>;
}

@Injectable()
export class PgPersonNameReader extends PersonNameReader {
  async namesOf(tx: TxContext, personIds: readonly string[]): Promise<Map<string, string>> {
    if (personIds.length === 0) return new Map();
    const rows = await tx.db
      .selectFrom('person')
      .select(['id', 'full_name'])
      .where('id', 'in', [...personIds])
      .execute();
    return new Map(rows.map((r) => [String(r.id), r.full_name] as const));
  }
}

@Module({
  providers: [{ provide: PersonNameReader, useClass: PgPersonNameReader }],
  exports: [PersonNameReader],
})
export class PersonNameModule {}
