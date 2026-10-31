import type { ClaimedJob, JobQueuePort } from '../../../src/platform';
import type { TxRunner } from '../../../src/platform';

/**
 * Skeleton of the chunk benchmark (plan §5.3 PoC-2). It only proves the harness works; real numbers
 * (50 units per chunk against ~1,000 synthetic units, with payments in parallel) are taken in S06-4.
 */
export interface ChunkBenchOptions {
  kind: string;
  units: number;
  chunkSize: number;
  /** Stand-in for the per-chunk business work (lock units, write receivables). */
  work: (chunk: ClaimedJob) => Promise<void>;
}

export interface ChunkBenchResult {
  chunks: number;
  processed: number;
  /** Wall-clock milliseconds; interpret only in S06-4 on the agreed dataset. */
  elapsedMs: number;
}

export async function runChunkBenchmark(
  queue: JobQueuePort,
  txr: TxRunner,
  options: ChunkBenchOptions,
): Promise<ChunkBenchResult> {
  const chunks = Math.ceil(options.units / options.chunkSize);
  const started = performance.now();
  await txr.run(async (tx) => {
    for (let chunk = 0; chunk < chunks; chunk++) {
      await queue.enqueue(tx, { kind: options.kind, payload: { batch_id: 1, chunk } });
    }
  });
  let processed = 0;
  for (;;) {
    const jobs = await txr.run((tx) =>
      queue.claim(tx, { workerId: 'bench', kinds: [options.kind], limit: 5, leaseMs: 60_000 }),
    );
    if (jobs.length === 0) break;
    for (const job of jobs) {
      await options.work(job);
      await txr.run((tx) => queue.complete(tx, job));
      processed++;
    }
  }
  return { chunks, processed, elapsedMs: performance.now() - started };
}
