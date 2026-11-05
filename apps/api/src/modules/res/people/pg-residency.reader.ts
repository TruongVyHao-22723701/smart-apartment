import { Injectable } from '@nestjs/common';
import { ResidencyReader, type ResidencyView } from '../../../auth';
import { TxRunner } from '../../../platform';
import { dateText } from './people.common';

/**
 * The real `ResidencyReader` (T08-S01-2, replaces the L0A stub): every relation of the person, any
 * status, with plain `YYYY-MM-DD` dates. Policy applies the day rules (active and today inside
 * [valid_from, valid_to], FR-AUTH-03) on every request, so a relation ends at 00:00 the day after
 * `valid_to` without waiting for a job. `auth` cannot import `res` (layers), so the app wires this
 * class into `AuthModule.forRoot` as the provider of the abstract `ResidencyReader`.
 */
@Injectable()
export class PgResidencyReader extends ResidencyReader {
  constructor(private readonly tx: TxRunner) {
    super();
  }

  async forPerson(personId: string): Promise<readonly ResidencyView[]> {
    if (!/^\d{1,18}$/.test(personId)) return [];
    const rows = await this.tx.run(({ db }) =>
      db
        .selectFrom('residency')
        .select([
          'id',
          'person_id',
          'unit_id',
          'building_id',
          'type',
          'status',
          dateText('valid_from').as('valid_from'),
          dateText('valid_to').as('valid_to'),
        ])
        .where('person_id', '=', personId)
        .orderBy('id')
        .execute(),
    );
    return rows.map((r) => ({
      id: r.id,
      personId: r.person_id,
      unitId: r.unit_id,
      buildingId: r.building_id,
      type: r.type,
      status: r.status,
      validFrom: r.valid_from,
      validTo: r.valid_to,
    }));
  }
}
