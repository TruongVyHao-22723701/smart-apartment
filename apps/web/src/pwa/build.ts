import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { Plugin } from 'vite';

/** Emit an explicit build-time allowlist: runtime URLs never grow the shell cache. */
export function pwaShell(): Plugin {
  return {
    name: 'sa-pwa-shell',
    apply: 'build',
    enforce: 'post',
    generateBundle(_options, bundle) {
      for (const size of [192, 512]) {
        this.emitFile({
          type: 'asset',
          fileName: `icon-${size}.png`,
          source: readFileSync(new URL(`./icon-${size}.png`, import.meta.url)),
        });
      }
      const files = Object.keys(bundle).filter(
        (file) => file === 'index.html' || /^assets\/[^/]+\.(js|css|woff2?)$/.test(file),
      );
      const hash = createHash('sha256');
      for (const file of files.sort()) {
        const output = bundle[file]!;
        hash.update(file);
        hash.update(output.type === 'chunk' ? output.code : output.source);
      }
      const manifest = readFileSync(new URL('../../public/manifest.webmanifest', import.meta.url));
      const worker = readFileSync(new URL('./worker.js', import.meta.url), 'utf8');
      hash.update(manifest).update(worker);
      for (const size of [192, 512])
        hash.update(readFileSync(new URL(`./icon-${size}.png`, import.meta.url)));
      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source: worker
          .replace('__SHELL_VERSION__', hash.digest('hex').slice(0, 20))
          .replace(
            '__SHELL_ASSETS__',
            JSON.stringify([
              ...files.map((file) => `/${file}`),
              '/manifest.webmanifest',
              '/icon-192.png',
              '/icon-512.png',
            ]),
          ),
      });
    },
  };
}
