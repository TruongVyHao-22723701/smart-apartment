import { type DynamicModule, Module } from '@nestjs/common';
import { PersonNameModule } from '../../res';
import { AssistantController } from './assistant.controller';
import { AssistantService } from './assistant.service';
import { IntentClassifier } from './intent/intent.classifier';
import { IntentLearning } from './intent/intent-learning.service';
import { KnowledgeService } from './knowledge.service';
import { LlmBudget } from './llm/llm.budget';
import { LlmClient, OpenAiCompatibleClient } from './llm/llm.client';
import { LlmSettings, llmSettingsFromEnv } from './llm/llm.config';
import { AssistantTools } from './tools';

/**
 * D-173 assistant. `control` exports the run gate, `kb` the approved-document search; `pay`, `tkt`, `fee` export the
 * services behind the personal-data tools (the AI layer sits above them). The embedding model comes from the global
 * EmbeddingModule. Tests replace `LlmClient`; the real one needs `LLM_API_KEY` and the L1 flag.
 */
@Module({})
export class AiAssistantModule {
  static register(
    auth: DynamicModule,
    control: DynamicModule,
    kb: DynamicModule,
    pay: DynamicModule,
    tkt: DynamicModule,
    fee: DynamicModule,
  ): DynamicModule {
    return {
      module: AiAssistantModule,
      imports: [auth, control, kb, pay, tkt, fee, PersonNameModule],
      controllers: [AssistantController],
      providers: [
        AssistantService,
        KnowledgeService,
        AssistantTools,
        IntentClassifier,
        IntentLearning,
        LlmBudget,
        { provide: LlmSettings, useFactory: () => llmSettingsFromEnv() },
        {
          provide: LlmClient,
          useFactory: (s: LlmSettings) => new OpenAiCompatibleClient(s),
          inject: [LlmSettings],
        },
      ],
    };
  }
}
