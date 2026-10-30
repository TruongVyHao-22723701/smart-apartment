import { Controller, Get, Param, Req } from '@nestjs/common';
import { AppError } from '../errors/app-error';
import { SessionOnly } from '../http/route-access';
import { TxRunner } from '../tx/tx-context';
import { JobQueuePort, type JobResult, type JobStatus } from './job-queue.port';

interface SessionRequest {
  session?: { userId: string };
}

export interface JobResponse {
  id: string;
  kind: string;
  status: JobStatus;
  result: JobResult | null;
  children: { total: number; active: number; done: number; failed: number; dead: number };
  created_at: string;
  finished_at: string | null;
}

/**
 * api-contract §8.17. The global AuthGuard has already required a session; the action catalogue
 * has no job action, so the route is session-only and the check below is the object check.
 * PROPOSAL: only the user who requested the job may read it; any
 * other caller, and jobs without a requester (cron), get 404 so job ids are not probeable.
 */
@Controller('jobs')
export class JobsController {
  constructor(
    private readonly queue: JobQueuePort,
    private readonly tx: TxRunner,
  ) {}

  @SessionOnly()
  @Get(':id')
  async get(@Param('id') id: string, @Req() req: SessionRequest): Promise<JobResponse> {
    const view = await this.tx.run((tx) => this.queue.getStatus(tx, id));
    if (!view || view.requestedBy === null || view.requestedBy !== req.session?.userId) {
      throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy việc nền');
    }
    return {
      id: view.id,
      kind: view.kind,
      status: view.status,
      result: view.result,
      children: view.children,
      created_at: view.createdAt.toISOString(),
      finished_at: view.finishedAt?.toISOString() ?? null,
    };
  }
}
