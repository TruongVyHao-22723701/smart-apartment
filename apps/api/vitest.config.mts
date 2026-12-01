import { existsSync } from 'node:fs';
import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

// Local runs pick up DATABASE_URL from the repo .env; CI sets it directly.
const envFile = new URL('../../.env', import.meta.url);
if (existsSync(envFile)) process.loadEnvFile(envFile);

export default defineConfig({
  // esbuild does not emit decorator metadata, which NestJS dependency injection needs.
  plugins: [swc.vite({ module: { type: 'es6' } })],
  test: {
    // Module suites under src/** need a clean database: `npm run test:modules` (CI runs it after a reset).
    include: ['test/**/*.test.ts'],
    environment: 'node',
  },
});
