import { Injectable, type OnModuleInit } from '@nestjs/common';
import { TxRunner, type TxContext } from '../../../platform';
import { NotificationPort } from '../../ntf';
import { TicketBoardReader, TicketHooks } from '../../tkt';

/** Stages residents of an incident cluster hear about, once each (ai_incident_cluster_notice). */
export type ClusterStage = 'assigned' | 'resolved';

/** Text shown to residents: the cluster title is templated from category + building, never resident text (D-022). */
export const STAGE_TEXT: Record<ClusterStage, (title: string) => { title: string; body: string }> =
  {
    assigned: (t) => ({
      title: `Sự cố chung đang được xử lý: ${t}`,
      body: 'Ban quản lý đã phân công người xử lý sự cố mà bạn và các cư dân khác cùng phản ánh.',
    }),
    resolved: (t) => ({
      title: `Sự cố chung đã xử lý xong: ${t}`,
      body: 'Ban quản lý đã đóng sự cố mà bạn cùng phản ánh. Nếu vẫn còn lỗi, hãy mở lại phản ánh của bạn.',
    }),
  };

/**
 * F5 (flagship, D-176): when an incident cluster reaches a stage (a member ticket was assigned, staff closed the
 * cluster) every resident who reported a ticket still in the cluster gets one in-app notification (D-171). The
 * (cluster, stage) row is inserted first with ON CONFLICT DO NOTHING, so a stage is told once even under retries or
 * concurrent requests. Nothing calls an AI service; the message holds no other person's data.
 */
@Injectable()
export class ClusterNoticeService implements OnModuleInit {
  constructor(
    private readonly tx: TxRunner,
    private readonly reader: TicketBoardReader,
    private readonly hooks: TicketHooks,
    private readonly notify: NotificationPort,
  ) {}

  onModuleInit(): void {
    this.hooks.onStatusChanged(async (e) => {
      await this.tx.run(async (tx) => {
        const member = await tx.db
          .selectFrom('ai_incident_cluster_member as m')
          .innerJoin('ai_incident_cluster as c', 'c.id', 'm.cluster_id')
          .select('m.cluster_id')
          .where('m.ticket_id', '=', e.ticketId)
          .where('m.detached_at', 'is', null)
          .where('c.status', '=', 'open')
          .executeTakeFirst();
        if (member) await this.tell(tx, member.cluster_id, e.status, e.actorUserId);
      });
    });
  }

  /** Tells the residents of `clusterId` about `stage` unless they were already told; returns how many were told. */
  async tell(
    tx: TxContext,
    clusterId: string,
    stage: ClusterStage,
    actorUserId: string | null,
  ): Promise<number> {
    const cluster = await tx.db
      .selectFrom('ai_incident_cluster')
      .select('title')
      .where('id', '=', clusterId)
      .executeTakeFirst();
    if (!cluster) return 0;
    const members = await tx.db
      .selectFrom('ai_incident_cluster_member')
      .select('ticket_id')
      .where('cluster_id', '=', clusterId)
      .where('detached_at', 'is', null)
      .execute();
    const residencies = await this.reader.reporterResidencies(
      tx,
      members.map((m) => String(m.ticket_id)),
    );
    const claimed = await tx.db
      .insertInto('ai_incident_cluster_notice')
      .values({ cluster_id: clusterId, stage, recipients: residencies.length })
      .onConflict((oc) => oc.columns(['cluster_id', 'stage']).doNothing())
      .returning('cluster_id')
      .executeTakeFirst();
    if (!claimed) return 0;
    const text = STAGE_TEXT[stage](cluster.title);
    let told = 0;
    for (const residencyId of residencies) {
      told += await this.notify.notifyUser(tx, {
        residencyId,
        kind: 'incident_cluster',
        title: text.title.slice(0, 200),
        body: text.body,
        link: '/tickets',
        actorUserId,
      });
    }
    return told;
  }
}
