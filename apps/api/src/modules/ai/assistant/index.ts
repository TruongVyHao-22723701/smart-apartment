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
