import { Global, Module } from '@nestjs/common';
import { LlmBudget } from './llm.budget';
import { LlmClient, OpenAiCompatibleClient } from './llm.client';
import { LlmSettings, llmSettingsFromEnv } from './llm.config';

/**
 * One external LLM client, one settings object and one daily cap per process (D-173, D-179): the assistant and the
 * flagship explanations (D-182) share the same counter, so the cap of 200 calls a day covers every caller. Global like
 * `EmbeddingModule`; tests replace `LlmClient` / `LlmSettings` with `overrideProvider`.
 */
@Global()
@Module({
  providers: [
    LlmBudget,
    { provide: LlmSettings, useFactory: () => llmSettingsFromEnv() },
    {
      provide: LlmClient,
      useFactory: (s: LlmSettings) => new OpenAiCompatibleClient(s),
      inject: [LlmSettings],
    },
  ],
  exports: [LlmBudget, LlmSettings, LlmClient],
})
export class LlmModule {}
