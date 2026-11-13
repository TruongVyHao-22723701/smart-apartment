import { Injectable } from '@nestjs/common';
import { LocalAiProvider, LocalAiUnavailableError, type LocalAiResult } from './types';

/** Default binding until a local model is chosen (S16-2): always unavailable, so the manual path runs. */
@Injectable()
export class UnconfiguredLocalAi extends LocalAiProvider {
  infer(): Promise<LocalAiResult> {
    return Promise.reject(new LocalAiUnavailableError());
  }
}
