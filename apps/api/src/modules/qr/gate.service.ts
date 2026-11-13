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

  /**
   * With `unitId`: active gates of the unit's building, for a resident who holds a relation on the unit
   * (`gate.list_own`). Without it: active gates of the buildings the caller may scan at (`gate.scan`, guards).
   */
  async list(actor: Actor, unitId: string | undefined, requestId?: string): Promise<GateListDto> {
    return unitId === undefined
      ? this.listForGuard(actor, requestId)
      : this.listForUnit(actor, unitId, requestId);
  }

  private async listForGuard(actor: Actor, requestId?: string): Promise<GateListDto> {
    await this.enforcer.authorizeAction(actor, 'gate.scan', requestId);
    const scope = await this.enforcer.scopeFor(actor, 'gate.scan');
    if (scope.kind !== 'all' && scope.kind !== 'buildings') return { items: [] };
    return this.tx.run(async (tx) => {
      let q = tx.db
        .selectFrom('gate')
        .select(['id', 'building_id', 'code', 'name'])
        .where('active', '=', true)
        .orderBy('building_id')
        .orderBy('code');
      if (scope.kind === 'buildings') {
        if (scope.ids.length === 0) return { items: [] };
        q = q.where('building_id', 'in', scope.ids);
      }
      return { items: await q.execute() };
    });
  }

  private async listForUnit(
    actor: Actor,
    unitId: string,
    requestId?: string,
  ): Promise<GateListDto> {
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
