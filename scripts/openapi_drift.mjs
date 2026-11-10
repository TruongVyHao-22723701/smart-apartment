#!/usr/bin/env node
// T08-L0B-9: so openapi.json (sinh từ mã) với bảng endpoint api-contract §8.
// Dùng: node scripts/openapi_drift.mjs [--contract F] [--openapi F] [--json] [--strict]
// Mặc định chỉ báo cáo (exit 0); --strict thoát 1 khi có thiếu/lệch mã trạng thái.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const norm = (p) => p.replace(/\{[^}]+\}/g, '{}').replace(/\/+$/, '') || '/';

/** Đọc các hàng bảng trong §8 (từ "## 8." đến "## 9."). */
export function parseContract(md) {
  const lines = md.split(/\r?\n/);
  const start = lines.findIndex((l) => /^## 8\./.test(l));
  const end = lines.findIndex((l, i) => i > start && /^## 9\./.test(l));
  const out = [];
  let section = '';
  for (const l of lines.slice(start, end < 0 ? undefined : end)) {
    const h = /^### (8\.\d+[a-z]?)\./.exec(l);
    if (h) section = h[1];
    const m = /^\| `([A-Z]+) (\/[^`]*)` \|(.*)$/.exec(l);
    if (!m) continue;
    const cells = m[3].split('|').map((c) => c.trim());
    const desc = cells[0] ?? '';
    const statuses = new Set();
    // Mã trạng thái nêu rõ trong mô tả: "403 `FORBIDDEN`", "409 `X`", "trả 202", "(job)".
    for (const s of desc.matchAll(/\b(4\d\d)\s*`?[A-Z_]{3,}`?/g)) statuses.add(s[1]);
    for (const s of desc.matchAll(/\b(?:trả|=>|⇒)\s*(20[0-9])\b/g)) statuses.add(s[1]);
    out.push({ section, method: m[1].toLowerCase(), path: m[2], key: `${m[1].toLowerCase()} ${norm(m[2])}`, statuses: [...statuses] });
  }
  return out;
}

export function parseOpenapi(json) {
  const out = [];
  for (const [p, item] of Object.entries(json.paths ?? {}))
    for (const [method, op] of Object.entries(item)) {
      if (!['get', 'post', 'put', 'patch', 'delete'].includes(method)) continue;
      out.push({ method, path: p, key: `${method} ${norm(p)}`, statuses: Object.keys(op.responses ?? {}) });
    }
  return out;
}

export function compare(contract, openapi) {
  const api = new Map(openapi.map((e) => [e.key, e]));
  const doc = new Map(contract.map((e) => [e.key, e]));
  const missing = contract.filter((e) => !api.has(e.key)); // có trong api-contract, chưa có trong mã
  const extra = openapi.filter((e) => !doc.has(e.key)); // có trong mã, không có trong api-contract
  const status = [];
  for (const e of contract) {
    const a = api.get(e.key);
    if (!a) continue;
    const lack = e.statuses.filter((s) => !a.statuses.includes(s));
    if (lack.length) status.push({ ...e, lack, actual: a.statuses });
  }
  return { missing, extra, status, matched: contract.length - missing.length };
}

function main() {
  const arg = (n, d) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : d; };
  const contract = parseContract(readFileSync(arg('--contract', 'docs/design/api-contract-v0.1.md'), 'utf8'));
  const openapi = parseOpenapi(JSON.parse(readFileSync(arg('--openapi', 'apps/api/openapi.json'), 'utf8')));
  const r = compare(contract, openapi);
  if (process.argv.includes('--json')) console.log(JSON.stringify(r, null, 2));
  else {
    console.log(`api §8: ${contract.length} endpoint; openapi: ${openapi.length}; khớp: ${r.matched}`);
    console.log(`\nThiếu trong mã (${r.missing.length}):`);
    for (const e of r.missing) console.log(`  [${e.section}] ${e.method.toUpperCase()} ${e.path}`);
    console.log(`\nThừa so với api §8 (${r.extra.length}):`);
    for (const e of r.extra) console.log(`  ${e.method.toUpperCase()} ${e.path}`);
    console.log(`\nLệch mã trạng thái (${r.status.length}):`);
    for (const e of r.status) console.log(`  ${e.method.toUpperCase()} ${e.path}: api nêu ${e.lack.join(',')}; mã có ${e.actual.join(',')}`);
  }
  if (process.argv.includes('--strict') && (r.missing.length || r.extra.length || r.status.length)) process.exit(1);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
