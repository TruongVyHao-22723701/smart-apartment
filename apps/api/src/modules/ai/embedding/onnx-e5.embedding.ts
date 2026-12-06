import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { Tokenizer } from '@huggingface/tokenizers';
import { Injectable, Logger } from '@nestjs/common';
import type { InferenceSession, Tensor } from 'onnxruntime-node';
import {
  type EmbeddingKind,
  type EmbeddingModelInfo,
  EmbeddingPort,
  EmbeddingUnavailableError,
} from './embedding.port';

/** Same settings as `ml/embed.py` (the model card of intfloat/multilingual-e5-small): the vectors must match. */
const MAX_TOKENS = 128;
/**
 * One text per run: the int8 model quantises activations per call, so padding in a batch would shift the vector
 * (measured: cosine 0.997 against the same text alone). Unbatched runs are deterministic and match `ml/embed.py`.
 */
const BATCH = 1;
const DIM = 384;
const FILES = ['model.onnx', 'tokenizer.json', 'tokenizer_config.json'] as const;
/** Pinned revision in `ml/model-manifest.json`, int8 build. */
export const E5_VERSION = 'e5-small-int8@614241f';

/** Where the model lives: `E5_MODEL_DIR`, else `models/e5-small` at the repo root (image: /repo/models/e5-small). */
export function e5ModelDir(): string | undefined {
  const candidates = [
    process.env.E5_MODEL_DIR,
    resolve(process.cwd(), 'models', 'e5-small'),
    resolve(process.cwd(), '..', '..', 'models', 'e5-small'),
  ].filter((d): d is string => typeof d === 'string' && d !== '');
  return candidates.find((d) => FILES.every((f) => existsSync(join(d, f))));
}

interface Loaded {
  session: InferenceSession;
  tokenizer: Tokenizer;
  ort: typeof import('onnxruntime-node');
  needsTypeIds: boolean;
  eos: number;
}

/**
 * multilingual-e5-small (MIT) through onnxruntime-node, CPU only, two threads. Loaded lazily once per process
 * (about a second and ~200 MB RSS), so an API without the model files starts and serves the fallbacks.
 */
@Injectable()
export class OnnxE5Embedding extends EmbeddingPort {
  readonly model: EmbeddingModelInfo = {
    name: 'multilingual-e5-small',
    version: E5_VERSION,
    dim: DIM,
  };
  private readonly log = new Logger('embedding');
  private loading: Promise<Loaded> | undefined;

  private readonly dir: string | undefined;

  /** `dir`: the model folder; omitted = `e5ModelDir()`; `null` = no model (tests of the fallback). */
  constructor(dir?: string | null) {
    super();
    this.dir = dir === null ? undefined : (dir ?? e5ModelDir());
  }

  available(): boolean {
    return this.dir !== undefined;
  }

  private load(): Promise<Loaded> {
    const dir = this.dir;
    if (dir === undefined) return Promise.reject(new EmbeddingUnavailableError());
    this.loading ??= (async () => {
      const ort = await import('onnxruntime-node');
      const session = await ort.InferenceSession.create(join(dir, 'model.onnx'), {
        intraOpNumThreads: 2,
        interOpNumThreads: 1,
        graphOptimizationLevel: 'all',
      });
      const read = (f: string): object => JSON.parse(readFileSync(join(dir, f), 'utf8')) as object;
      const tokenizer = new Tokenizer(read('tokenizer.json'), read('tokenizer_config.json'));
      const eos = tokenizer.token_to_id('</s>');
      if (eos === undefined) throw new Error('e5_tokenizer_no_eos');
      this.log.log(`loaded ${E5_VERSION} from ${dir}`);
      return {
        session,
        tokenizer,
        ort,
        needsTypeIds: session.inputNames.includes('token_type_ids'),
        eos,
      };
    })();
    // A failed load is not cached: the next call tries again (and fails the same way if the file is bad).
    this.loading.catch(() => {
      this.loading = undefined;
    });
    return this.loading;
  }

  /** Token ids with `<s>`/`</s>`, cut like the Python tokenizer's truncation: content first, `</s>` kept. */
  private ids(m: Loaded, text: string): number[] {
    const ids = m.tokenizer.encode(text).ids;
    return ids.length <= MAX_TOKENS ? ids : [...ids.slice(0, MAX_TOKENS - 1), m.eos];
  }

  async embed(
    texts: readonly string[],
    kind: EmbeddingKind = 'query',
    signal?: AbortSignal,
  ): Promise<Float32Array[]> {
    if (texts.length === 0) return [];
    const m = await this.load();
    const prefix = kind === 'query' ? 'query: ' : 'passage: ';
    const out: Float32Array[] = [];
    for (let start = 0; start < texts.length; start += BATCH) {
      if (signal?.aborted) throw new Error('embedding_aborted');
      const rows = texts
        .slice(start, start + BATCH)
        .map((t) => this.ids(m, prefix + t.slice(0, 2_000)));
      const width = Math.max(...rows.map((r) => r.length));
      const n = rows.length;
      const ids = new BigInt64Array(n * width);
      const mask = new BigInt64Array(n * width);
      rows.forEach((r, i) => {
        r.forEach((id, j) => {
          ids[i * width + j] = BigInt(id);
          mask[i * width + j] = 1n;
        });
      });
      const feeds: Record<string, Tensor> = {
        input_ids: new m.ort.Tensor('int64', ids, [n, width]),
        attention_mask: new m.ort.Tensor('int64', mask, [n, width]),
      };
      if (m.needsTypeIds) {
        feeds.token_type_ids = new m.ort.Tensor('int64', new BigInt64Array(n * width), [n, width]);
      }
      const result = await m.session.run(feeds);
      const hidden = result[m.session.outputNames[0]!]!.data as Float32Array; // [n, width, DIM]
      for (let i = 0; i < n; i++) {
        // Mean over real tokens (attention mask), then L2 normalisation.
        const v = new Float32Array(DIM);
        const len = rows[i]!.length;
        for (let j = 0; j < len; j++) {
          const base = (i * width + j) * DIM;
          for (let d = 0; d < DIM; d++) v[d]! += hidden[base + d]!;
        }
        let norm = 0;
        for (let d = 0; d < DIM; d++) {
          v[d]! /= len;
          norm += v[d]! * v[d]!;
        }
        norm = Math.sqrt(norm) || 1;
        for (let d = 0; d < DIM; d++) v[d]! /= norm;
        out.push(v);
      }
    }
    return out;
  }
}
