import { type DynamicModule } from '@nestjs/common';
import { AiRunGate } from './modules/ai/control';
import { OcrGate } from './modules/mtr';

/** App wiring (MTR may not import AI): the OCR gate of meter readings is the AI run gate for `ocr`. */
export function ocrGate(aiControl: DynamicModule) {
  return {
    imports: [aiControl],
    provider: {
      provide: OcrGate,
      inject: [AiRunGate],
      useFactory: (gate: AiRunGate): OcrGate => ({
        assertEnabled: () => gate.assertCanRun('ocr'),
      }),
    },
  };
}
