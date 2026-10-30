import 'reflect-metadata';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { buildOpenApiDocument } from './build-document';

// npm run openapi        writes apps/api/openapi.json
// npm run openapi:check  fails when the committed file differs from what the code generates
const target = resolve(__dirname, '../../openapi.json');

async function main(): Promise<void> {
  const text = `${JSON.stringify(await buildOpenApiDocument(), null, 2)}\n`;
  if (process.argv.includes('--check')) {
    const current = readFileSync(target, 'utf8').replaceAll('\r\n', '\n');
    if (current !== text) {
      console.error('apps/api/openapi.json is stale: run `npm run openapi` and commit the result');
      process.exit(1);
    }
    console.log('apps/api/openapi.json is up to date');
    return;
  }
  writeFileSync(target, text);
  console.log(`wrote ${target}`);
}

void main();
