// S19 (D-022, D-133): serves the OCR worker, core and language data from this origin under /ocr/, in the
// dev server and in the build. They stay outside /assets/, so the service worker does not pre-cache them.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import type { Plugin } from 'vite';

const require = createRequire(import.meta.url);
const CORES = ['lstm', 'simd-lstm', 'relaxedsimd-lstm'];

/** Published name -> file inside the pinned npm packages. */
export const OCR_FILES: Readonly<Record<string, string>> = {
  'worker.min.js': 'tesseract.js/dist/worker.min.js',
  'eng.traineddata.gz': '@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz',
  ...Object.fromEntries(
    CORES.map((core) => [
      `tesseract-core-${core}.wasm.js`,
      `tesseract.js-core/tesseract-core-${core}.wasm.js`,
    ]),
  ),
};

const read = (name: string) => readFileSync(require.resolve(OCR_FILES[name]!));
const typeOf = (name: string) =>
  name.endsWith('.js') ? 'text/javascript' : 'application/octet-stream';

export function ocrAssets(): Plugin {
  return {
    name: 'sa-ocr-assets',
    configureServer(server) {
      server.middlewares.use('/ocr', (req, res, next) => {
        const name = (req.url ?? '').split('?')[0]!.slice(1);
        if (!Object.hasOwn(OCR_FILES, name)) return next();
        res.setHeader('Content-Type', typeOf(name));
        res.end(read(name));
      });
    },
    generateBundle() {
      for (const name of Object.keys(OCR_FILES)) {
        this.emitFile({ type: 'asset', fileName: `ocr/${name}`, source: read(name) });
      }
    },
  };
}
