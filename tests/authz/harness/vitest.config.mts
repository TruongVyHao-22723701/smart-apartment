import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

// Same settings as apps/api: decorators need swc. DATABASE_URL comes from the repo .env locally.
const envFile = new URL('../../../.env', import.meta.url);
if (existsSync(envFile)) process.loadEnvFile(envFile);

export default defineConfig({
  root: fileURLToPath(new URL('../../../', import.meta.url)),
  plugins: [swc.vite({ module: { type: 'es6' } })],
  test: {
    include: ['tests/authz/harness/**/*.test.ts'],
    environment: 'node',
    testTimeout: 30_000,
  },
});
