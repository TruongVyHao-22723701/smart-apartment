// F4 (flagship, D-176): "Học lại" scores LR alone against LR + kNN memory by leave-one-out and keeps the numbers.
import { createHash } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { AppError } from '../../src/platform';
import { E5_WEIGHTS } from '../../src/modules/ai/triage/e5-lr-weights';
import { leaveOneOut } from '../../src/modules/ai/triage/retrain.logic';
import { RetrainService } from '../../src/modules/ai/triage/retrain.service';
import { predictCategory } from '../../src/modules/ai/triage/semantic';

const DIM = E5_WEIGHTS.embedding_dim;
function vec(text: string): Float32Array {
  const v = new Float32Array(DIM);
  let seed = createHash('sha256').update(text).digest().readUInt32LE(0);
  let norm = 0;
  for (let i = 0; i < DIM; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    v[i] = seed / 0xffffffff - 0.5;
    norm += v[i]! * v[i]!;
  }
  for (let i = 0; i < DIM; i++) v[i] = v[i]! / Math.sqrt(norm);
  return v;
}

/** Two corrections with the same text and a label the LR model does not pick: memory fixes both. */
function pair() {
  const text = 'Tiếng ồn đêm khuya từ căn bên cạnh';
  const lr = predictCategory(E5_WEIGHTS, vec(text), text, []).category;
  const label = lr === 'parking' ? 'water' : 'parking';
  return [
    { ticketId: '1', category: label, text, vector: vec(text) },
    { ticketId: '2', category: label, text, vector: vec(text) },
  ];
}

describe('leaveOneOut', () => {
  it('counts what the memory fixes without letting a ticket see itself', () => {
    expect(leaveOneOut(E5_WEIGHTS, pair())).toEqual({
      examples: 2,
      accuracyBefore: 0,
      accuracyAfter: 1,
      fixed: 2,
      broken: 0,
    });
    // One example alone has no other memory: nothing changes.
    expect(leaveOneOut(E5_WEIGHTS, pair().slice(0, 1))).toMatchObject({
      accuracyAfter: 0,
      fixed: 0,
    });
    expect(leaveOneOut(E5_WEIGHTS, [])).toMatchObject({ examples: 0, accuracyBefore: null });
  });
});

function make(opts: { deny?: boolean; gate?: string } = {}) {
  const rows = pair().map((p) => ({
    ticket_id: p.ticketId,
    category: p.category,
    text_masked: p.text,
    embedding: Array.from(p.vector),
  }));
  const inserted: unknown[] = [];
  const chain: Record<string, unknown> = {};
  const self = new Proxy(chain, {
    get(_t, prop: string) {
      if (prop === 'values') return (v: unknown) => (inserted.push(v), self);
      if (prop === 'execute') return async () => rows;
      if (prop === 'executeTakeFirstOrThrow') return async () => ({ id: '77' });
      return () => self;
    },
  });
  const db = { selectFrom: () => self, insertInto: () => self };
  const tx = { run: vi.fn(async (fn: (t: unknown) => unknown) => fn({ db })) };
  const policy = {
    authorizeAction: vi.fn(async () => {
      if (opts.deny) throw new AppError(403, 'FORBIDDEN', 'Không có quyền');
    }),
  };
  const gate = {
    assertCanRun: vi.fn(async () => {
      if (opts.gate) throw new AppError(403, opts.gate, 'off');
    }),
  };
  const triage = { forgetExamples: vi.fn() };
  const audit = { record: vi.fn(async () => undefined) };
  const clock = { now: () => new Date('2026-12-06T10:00:00Z') };
  const svc = new RetrainService(
    tx as never,
    policy as never,
    gate as never,
    { model: { version: 'v1' } } as never,
    triage as never,
    audit as never,
    clock as never,
  );
  return { svc, policy, triage, audit, inserted };
}

const actor = { userId: '3', assignments: [] } as never;

describe('RetrainService (F4)', () => {
  it('stores the run, audits it and reloads the memory', async () => {
    const m = make();
    await expect(m.svc.run(actor, 'r1')).resolves.toMatchObject({
      id: '77',
      examples: 2,
      accuracy_before: 0,
      accuracy_after: 1,
      fixed: 2,
    });
    expect(m.policy.authorizeAction).toHaveBeenCalledWith(actor, 'ai.control.flags_write', 'r1');
    expect(m.inserted[0]).toMatchObject({ run_by: '3', examples: 2, accuracy_after: 1 });
    expect(m.audit.record).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ action: 'ai.triage_retrain', objectId: '77' }),
    );
    expect(m.triage.forgetExamples).toHaveBeenCalled();
  });

  it('refuses a non-admin (403) and a stopped AI (409)', async () => {
    await expect(make({ deny: true }).svc.run(actor)).rejects.toMatchObject({ status: 403 });
    const stopped = make({ gate: 'AI_STOPPED' });
    await expect(stopped.svc.run(actor)).rejects.toMatchObject({ status: 409 });
    expect(stopped.triage.forgetExamples).not.toHaveBeenCalled();
  });
});
