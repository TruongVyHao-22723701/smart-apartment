import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';
const envFile = new URL('../../../../../../.env', import.meta.url);
if (existsSync(envFile)) process.loadEnvFile(envFile);
export default defineConfig({
  root: fileURLToPath(new URL('../../../../', import.meta.url)),
  plugins: [swc.vite({ module: { type: 'es6' } })],
  test: {
    include: ['src/modules/ai/kb/**/*.test.ts'],
    environment: 'node',
    maxWorkers: 1,
    hookTimeout: 60_000,
  },
});
