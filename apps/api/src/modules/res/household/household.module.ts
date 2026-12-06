import { type DynamicModule, Module, type OnModuleInit } from '@nestjs/common';
import { type Actor, PolicyPort } from '../../../auth';
import { FileAccessRegistry, FileReferenceRegistry } from '../../../files';
import { AuditService } from '../../../platform';
import { HouseholdController } from './household.controller';
import { HouseholdImageExpiryService } from './household-image-expiry.service';
import { HouseholdService } from './household.service';

/**
 * RES / household declaration (D-171). Citizen id images are private files: only customer care and
 * the BQL of the building open them, and every read is audited.
 */
@Module({})
export class HouseholdModule implements OnModuleInit {
  constructor(
    private readonly access: FileAccessRegistry,
    private readonly references: FileReferenceRegistry,
    private readonly policy: PolicyPort,
    private readonly audit: AuditService,
  ) {}

  static register(auth: DynamicModule, files: DynamicModule): DynamicModule {
    return {
      module: HouseholdModule,
      imports: [auth, files],
      controllers: [HouseholdController],
      providers: [HouseholdService, HouseholdImageExpiryService],
    };
  }

  onModuleInit(): void {
    this.access.register(['identity_document'], async ({ tx, caller, file }) => {
      const actor = caller.actor as Actor | undefined;
      if (!actor) return false;
      const member = await tx.db
        .selectFrom('household_request_member as m')
        .innerJoin('household_request as r', 'r.id', 'm.request_id')
        .select(['r.id', 'r.building_id'])
        .where((eb) =>
          eb.or([eb('m.id_front_file_id', '=', file.id), eb('m.id_back_file_id', '=', file.id)]),
        )
        .executeTakeFirst();
      if (!member) return false;
      const resource = {
        type: 'household_request',
        id: String(member.id),
        buildingId: String(member.building_id),
      };
      const decision = await this.policy.decide(actor, 'household_request.read', resource);
      if (decision.effect !== 'allow') return false;
      await this.audit.record(tx, {
        actorUserId: actor.userId,
        action: 'household_request.identity_read',
        objectType: 'identity_document',
        objectId: file.id,
        buildingId: resource.buildingId,
        after: { household_request_id: resource.id },
      });
      return true;
    });
    for (const column of ['id_front_file_id', 'id_back_file_id'] as const) {
      this.references.register({
        name: `household_request_member.${column}`,
        isReferenced: async (tx, fileId) =>
          (await tx.db
            .selectFrom('household_request_member')
            .select('id')
            .where(column, '=', fileId)
            .limit(1)
            .executeTakeFirst()) !== undefined,
      });
    }
  }
}
