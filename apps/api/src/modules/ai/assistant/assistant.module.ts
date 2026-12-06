import { type DynamicModule, Module } from '@nestjs/common';
import { PersonNameModule } from '../../res';
import { AssistantController } from './assistant.controller';
import { AssistantService } from './assistant.service';
import { IntentClassifier } from './intent/intent.classifier';
import { IntentLearning } from './intent/intent-learning.service';
import { KnowledgeService } from './knowledge.service';
import { PublicContext } from './public-context';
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
    amn: DynamicModule,
    cfg: DynamicModule,
  ): DynamicModule {
    return {
      module: AiAssistantModule,
      imports: [auth, control, kb, pay, tkt, fee, amn, cfg, PersonNameModule],
      controllers: [AssistantController],
      providers: [
        AssistantService,
        KnowledgeService,
        PublicContext,
        AssistantTools,
        IntentClassifier,
        IntentLearning,
        // LlmClient, LlmSettings and LlmBudget come from the global LlmModule (shared daily cap, D-182).
      ],
    };
  }
}
