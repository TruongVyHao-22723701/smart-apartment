import { Injectable, type OnModuleInit } from '@nestjs/common';
import { JobScheduler, JobWorker, type JobResult, type TxContext } from '../../platform';
import { ParcelService } from './parcel.service';

export const PARCEL_REMIND_JOB = 'qr.parcel_remind';

/** G8: once a day, tell the unit again about a parcel that has waited too long. A second run in the slot changes nothing. */
@Injectable()
export class ParcelJobsService implements OnModuleInit {
  constructor(
    private readonly worker: JobWorker,
    private readonly scheduler: JobScheduler,
    private readonly parcels: ParcelService,
  ) {}

  onModuleInit(): void {
    this.worker.register(PARCEL_REMIND_JOB, (tx) => this.run(tx));
    this.scheduler.register({ kind: PARCEL_REMIND_JOB, every: 'day', offsetMinutes: 90 });
  }

  async run(tx: TxContext): Promise<JobResult> {
    return { reminded: await this.parcels.remindOverdue(tx) };
  }
}
