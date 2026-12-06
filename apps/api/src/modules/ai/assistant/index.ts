export { AiAssistantModule } from './assistant.module';
export { AssistantService } from './assistant.service';
export { KnowledgeService } from './knowledge.service';
export { LlmClient, type ChatMessage, type LlmReply, type LlmRequest } from './llm/llm.client';
export {
  IntentClassifier,
  classifyVector,
  type IntentExample,
  type IntentResult,
} from './intent/intent.classifier';
export { LlmModule } from './llm/llm.module';
export { LlmSettings } from './llm/llm.config';
export {
  LlmExplainer,
  type Explanation,
  type ExplanationSource,
  type LocalReason,
} from './llm/llm-explainer';
export { AiExplanationDto } from './llm/explanation.dto';
