// Downloads the pinned e5-small ONNX model + tokenizer listed in ml/model-manifest.json and checks SHA-256.
// Build time only (Dockerfile stage `model`, local dev, CI); the API never downloads anything at run time.
// Usage: node scripts/ml/fetch-e5.mjs [targetDir]   (default: models/e5-small)
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const manifest = JSON.parse(readFileSync(join(root, 'ml', 'model-manifest.json'), 'utf8'));
const target = resolve(process.argv[2] ?? join(root, 'models', 'e5-small'));
mkdirSync(target, { recursive: true });
const sha = (buf) => createHash('sha256').update(buf).digest('hex');

for (const f of manifest.files) {
  const out = join(target, f.local);
  if (existsSync(out) && sha(readFileSync(out)) === f.sha256) {
    console.log(`ok ${f.local}`);
    continue;
  }
  const url = `https://huggingface.co/${manifest.repo}/resolve/${manifest.revision}/${f.remote}`;
  console.log(`get ${url}`);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`download failed ${res.status} ${f.remote}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (sha(buf) !== f.sha256) throw new Error(`sha256 mismatch for ${f.local}`);
  writeFileSync(`${out}.part`, buf);
  renameSync(`${out}.part`, out);
  console.log(`ok ${f.local}`);
}
