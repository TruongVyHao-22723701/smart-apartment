import { Injectable } from '@nestjs/common';
import { type Actor, PolicyEnforcer } from '../../auth';
import { TxRunner } from '../../platform';
import { UnitAreaReader } from '../res';
import { notFound } from './qr.common';
import type { GateListDto } from './qr.dto';

@Injectable()
export class GateService {
  constructor(
    private readonly tx: TxRunner,
    private readonly enforcer: PolicyEnforcer,
    private readonly units: UnitAreaReader,
  ) {}

  /** Active gates of the unit's building, for a resident who holds a relation on the unit (`gate.list_own`). */
  async listForUnit(actor: Actor, unitId: string, requestId?: string): Promise<GateListDto> {
    await this.enforcer.authorizeAction(actor, 'gate.list_own', requestId);
    const unit = await this.tx.run((tx) => this.units.get(tx, unitId));
    if (!unit) throw notFound();
    await this.enforcer.authorize(
      actor,
      'gate.list_own',
      { type: 'apartment', id: unit.unitId, buildingId: unit.buildingId, unitId: unit.unitId },
      requestId,
    );
    return this.tx.run(async (tx) => ({
      items: (
        await tx.db
          .selectFrom('gate')
          .select(['id', 'building_id', 'code', 'name'])
          .where('building_id', '=', unit.buildingId)
          .where('active', '=', true)
          .orderBy('code')
          .execute()
      ).map((g) => ({ id: g.id, building_id: g.building_id, code: g.code, name: g.name })),
    }));
  }
}
