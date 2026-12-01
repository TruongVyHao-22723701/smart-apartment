import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';
import { ocrAssets } from './src/features/meter/ocr/build';
import { pwaShell } from './src/pwa/build';

export default defineConfig({
  plugins: [react(), tailwindcss(), pwaShell(), ocrAssets()],
  server: {
    host: process.env.VITE_HOST ?? '127.0.0.1',
    port: 5173,
    strictPort: true,
    proxy: { '/api': process.env.API_PROXY_TARGET ?? 'http://127.0.0.1:3000' },
    // Bind mounts from a Windows host do not deliver file events into the container.
    watch: process.env.VITE_POLLING === '1' ? { usePolling: true } : undefined,
  },
  test: {
    include: ['src/**/*.test.{ts,tsx}'],
    environment: 'jsdom',
    environmentOptions: { jsdom: { url: 'https://smart-apartment.local' } },
  },
});
