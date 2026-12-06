import { Injectable, type OnModuleInit } from '@nestjs/common';
import { FileAttachPort } from '../../../files';
import {
  AuditService,
  Clock,
  JobScheduler,
  JobWorker,
  type JobResult,
  type TxContext,
} from '../../../platform';
import { REJECTED_IMAGE_RETENTION_DAYS } from './household.service';

export const IMAGE_EXPIRY_JOB = 'household.image_expiry';
/** One run records this many members; a longer backlog is finished by the next daily slot. */
const BATCH = 200;
const MAX_PAGES = 25;
/** After the FILES retention sweep (02:00 Vietnam time), so the same night's deletions are recorded. */
const OFFSET_MINUTES = 180;
const DAY_MS = 86_400_000;

/**
 * RES / citizen id images of REJECTED household requests (user decision 06/12/2026, D-171). The content is
 * removed by the existing FILES retention sweep: rejection sets `retention_until` through
 * `FileAttachPort.scheduleExpiry`. This daily job only records the outcome: it finds the members whose
 * images the sweep has deleted, marks `id_images_deleted_at` and writes one audit row per member (ids and
 * counts only). The request row, the reason and the audit trail stay. It never deletes anything itself, so
 * without `RETENTION_DATABASE_URL` the images simply stay and nothing is marked.
 */
@Injectable()
export class HouseholdImageExpiryService implements OnModuleInit {
  constructor(
    private readonly worker: JobWorker,
    private readonly scheduler: JobScheduler,
    private readonly files: FileAttachPort,
    private readonly audit: AuditService,
    private readonly clock: Clock,
  ) {}

  onModuleInit(): void {
    this.worker.register(IMAGE_EXPIRY_JOB, (tx) => this.run(tx));
    this.scheduler.register({
      kind: IMAGE_EXPIRY_JOB,
      every: 'day',
      offsetMinutes: OFFSET_MINUTES,
    });
  }

  async run(tx: TxContext): Promise<JobResult> {
    const cutoff = new Date(this.clock.now().getTime() - REJECTED_IMAGE_RETENTION_DAYS * DAY_MS);
    let marked = 0;
    let pending = 0;
    let after = '0';
    // Pages by id: members whose files the sweep has not removed yet must not hide the later ones.
    for (let page = 0; page < MAX_PAGES; page += 1) {
      const done = await this.page(tx, cutoff, after);
      marked += done.marked;
      pending += done.pending;
      if (done.count < BATCH) break;
      after = done.last;
    }
    return { marked, pending };
  }

  private async page(
    tx: TxContext,
    cutoff: Date,
    after: string,
  ): Promise<{ marked: number; pending: number; count: number; last: string }> {
    const members = await tx.db
      .selectFrom('household_request_member as m')
      .innerJoin('household_request as r', 'r.id', 'm.request_id')
      .select(['m.id', 'm.request_id', 'r.building_id', 'm.id_front_file_id', 'm.id_back_file_id'])
      .where('r.status', '=', 'rejected')
      .where('r.decided_at', '<=', cutoff)
      .where('m.id_images_deleted_at', 'is', null)
      .where('m.id', '>', after)
      .where((eb) =>
        eb.or([eb('m.id_front_file_id', 'is not', null), eb('m.id_back_file_id', 'is not', null)]),
      )
      .orderBy('m.id')
      .limit(BATCH)
      .forUpdate(['m'])
      .skipLocked()
      .execute();
    if (members.length === 0) return { marked: 0, pending: 0, count: 0, last: after };
    const all = members.flatMap((m) =>
      [m.id_front_file_id, m.id_back_file_id].filter((f): f is string => f !== null),
    );
    const deleted = await this.files.deletedAmong(tx, all.map(String));
    let marked = 0;
    for (const m of members) {
      const ids = [m.id_front_file_id, m.id_back_file_id]
        .filter((f): f is string => f !== null)
        .map(String);
      const times = ids.map((id) => deleted.get(id));
      // Both sides must be gone; the sweep may still be waiting for a side or for the configuration.
      if (times.some((t) => t === undefined)) continue;
      const at = new Date(Math.max(...times.map((t) => (t as Date).getTime())));
      await tx.db
        .updateTable('household_request_member')
        .set({ id_images_deleted_at: at })
        .where('id', '=', m.id)
        .where('id_images_deleted_at', 'is', null)
        .execute();
      await this.audit.record(tx, {
        actorUserId: null,
        action: 'household_request.identity_images_expired',
        objectType: 'household_request',
        objectId: String(m.request_id),
        buildingId: String(m.building_id),
        after: {
          member_id: String(m.id),
          file_count: ids.length,
          retention_days: REJECTED_IMAGE_RETENTION_DAYS,
        },
      });
      marked += 1;
    }
    return {
      marked,
      pending: members.length - marked,
      count: members.length,
      last: String(members[members.length - 1]!.id),
    };
  }
}
