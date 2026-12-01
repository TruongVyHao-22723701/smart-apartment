/**
 * Whether OCR may be used right now (FR-AI-02, FR-AI-16): kill switch, local AI and the `feature_ocr` flag,
 * which is off by default. AI owns that state; the app wires this port (`ocr-gate.ts`).
 */
export abstract class OcrGate {
  /** Throws `AI_STOPPED` or `AI_DISABLED` (403) when OCR must not be used. */
  abstract assertEnabled(): Promise<void>;
}
