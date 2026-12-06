import { type DynamicModule, Module, type OnModuleInit } from '@nestjs/common';
import { type Actor, PolicyPort } from '../../auth';
import { AttachmentPort, FileAccessRegistry } from '../../files';
import { NtfModule } from '../ntf';
import { PersonNameModule } from '../res';
import { IncidentController } from './incident.controller';
import { IncidentService } from './incident.service';
import { TicketHooks } from './ticket-hooks';
import { TicketBoardReader } from './ticket-board.reader';
import { TicketJobsService } from './ticket-jobs.service';
import { TicketReportService } from './ticket-report.service';
import { TicketService } from './ticket.service';
import { TicketController } from './tkt.controller';
import { TicketFileReferences } from './tkt.files';
import { WorkOrderService } from './work-order.service';

/**
 * TKT/EMG (layer L3, data-model §6A): tickets, work orders, contractor records, SLA and auto-close jobs,
 * and incidents (S10).
 * `auth`, `files`, `cfg` and `ntf` are the app's module instances.
 */
@Module({})
export class TktModule implements OnModuleInit {
  constructor(
    private readonly access: FileAccessRegistry,
    private readonly attachments: AttachmentPort,
    private readonly policy: PolicyPort,
  ) {}

  static register(
    auth: DynamicModule,
    files: DynamicModule,
    cfg: DynamicModule,
    space: DynamicModule,
    ntf: DynamicModule = NtfModule.register(auth, files),
  ): DynamicModule {
    return {
      module: TktModule,
      imports: [auth, files, cfg, space, ntf, PersonNameModule],
      controllers: [TicketController, IncidentController],
      providers: [
        TicketService,
        TicketJobsService,
        TicketReportService,
        TicketFileReferences,
        IncidentService,
        WorkOrderService,
        TicketHooks,
        TicketBoardReader,
      ],
      exports: [TicketService, WorkOrderService, TicketHooks, TicketBoardReader],
    };
  }

  /**
   * Who may download a ticket photo, a work-order photo or a contractor report once attached: staff
   * who may read the ticket, the unit's resident (their own tickets), and the assigned Kỹ thuật.
   * Anyone else gets the same 404 as for a missing file.
   */
  onModuleInit(): void {
    const resolve =
      (ownerType: string, contractor = false) =>
      async ({
        tx,
        caller,
        file,
      }: Parameters<Parameters<FileAccessRegistry['register']>[1]>[0]) => {
        const owner = await this.attachments.ownerOf(tx, file.id, ownerType);
        if (!owner) return false;
        const actor = caller.actor as Actor | undefined;
        if (!actor) return false;
        let ticketId: string | undefined;
        if (ownerType === 'ticket') ticketId = owner.ownerId;
        else if (ownerType === 'work_order') {
          ticketId =
            (
              await tx.db
                .selectFrom('work_order')
                .select('ticket_id')
                .where('id', '=', owner.ownerId)
                .executeTakeFirst()
            )?.ticket_id ?? undefined;
        }
        if (ticketId === undefined) return false;
        const t = await tx.db
          .selectFrom('ticket')
          .select(['id', 'building_id', 'unit_id'])
          .where('id', '=', ticketId)
          .executeTakeFirst();
        if (!t) return false;
        const res = {
          type: 'ticket',
          id: t.id,
          buildingId: t.building_id,
          ...(t.unit_id === null ? {} : { unitId: t.unit_id }),
        };
        const actions = contractor
          ? ['ticket.read', 'contractor_record.write']
          : ['ticket.read', 'ticket.read_own', 'ticket.read_assigned'];
        for (const action of actions) {
          if ((await this.policy.decide(actor, action, res)).effect !== 'allow') continue;
          if (action !== 'ticket.read_assigned') return true;
          const wo = await tx.db
            .selectFrom('work_order')
            .select('id')
            .where('ticket_id', '=', t.id)
            .where('assignee_id', '=', actor.userId)
            .limit(1)
            .executeTakeFirst();
          if (wo) return true;
        }
        return false;
      };
    this.access.register(['ticket_photo'], resolve('ticket'));
    this.access.register(['wo_photo'], resolve('work_order'));
    this.access.register(['contractor_report'], resolve('ticket', true));
    // Incident evidence (FR-EMG-02): the staff who may read the incident; BQT sees the summary only.
    this.access.register(['incident_evidence'], async ({ tx, caller, file }) => {
      const owner = await this.attachments.ownerOf(tx, file.id, 'incident');
      const actor = caller.actor as Actor | undefined;
      if (!owner || !actor) return false;
      const inc = await tx.db
        .selectFrom('incident')
        .select(['id', 'building_id'])
        .where('id', '=', owner.ownerId)
        .executeTakeFirst();
      if (!inc) return false;
      const decision = await this.policy.decide(actor, 'incident.open', {
        type: 'incident',
        id: inc.id,
        buildingId: inc.building_id,
      });
      return decision.effect === 'allow';
    });
  }
}
