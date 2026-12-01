// S19 (FR-OCR-01, D-022): OCR runs in this browser. Worker, WebAssembly core and language data come from
// this origin (/ocr/, see build.ts); the photo is never sent anywhere by this module.
import { extractDigitStrip, type DigitStrip } from './segment';

export interface MeterSuggestion {
  /** The digits as read, leading zeros kept. Whole units only: red decimal wheels are not read. */
  digits: string;
  /** Engine confidence, 0–100. */
  confidence: number;
}

/** Longest side the photo is reduced to before analysis. */
const MAX_SIDE = 960;
const TIMEOUT_MS = 45_000;
export const OCR_PATH = '/ocr';

async function stripOf(photo: Blob): Promise<DigitStrip | null> {
  const bitmap = await createImageBitmap(photo);
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('canvas unavailable');
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return extractDigitStrip(context.getImageData(0, 0, canvas.width, canvas.height));
}

function toCanvas(strip: DigitStrip): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = strip.width;
  canvas.height = strip.height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('canvas unavailable');
  const image = context.createImageData(strip.width, strip.height);
  strip.gray.forEach((value, i) => image.data.set([value, value, value, 255], i * 4));
  context.putImageData(image, 0, 0);
  return canvas;
}

async function recognize(strip: DigitStrip): Promise<MeterSuggestion | null> {
  const tesseract = (await import('tesseract.js')).default;
  // Every path is set: the library's defaults point at a public CDN.
  const worker = await tesseract.createWorker('eng', tesseract.OEM.LSTM_ONLY, {
    workerPath: `${OCR_PATH}/worker.min.js`,
    corePath: OCR_PATH,
    langPath: OCR_PATH,
    workerBlobURL: false,
    cacheMethod: 'none',
  });
  try {
    await worker.setParameters({
      tessedit_pageseg_mode: tesseract.PSM.SINGLE_LINE,
      tessedit_char_whitelist: '0123456789',
    });
    const { data } = await worker.recognize(toCanvas(strip));
    const digits = data.text.replace(/\D/g, '');
    return digits.length >= 3 ? { digits, confidence: data.confidence } : null;
  } finally {
    await worker.terminate();
  }
}

/** `null` = no usable number: the person types it in. Throws when the engine cannot run. */
export async function readMeterPhoto(photo: Blob): Promise<MeterSuggestion | null> {
  const strip = await stripOf(photo);
  if (!strip) return null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('ocr timeout')), TIMEOUT_MS);
  });
  try {
    return await Promise.race([recognize(strip), timeout]);
  } finally {
    clearTimeout(timer);
  }
}
