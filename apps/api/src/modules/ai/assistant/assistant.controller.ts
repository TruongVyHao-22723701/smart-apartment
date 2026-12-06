import { Body, Controller, Get, HttpCode, Param, Patch, Post } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { type Actor, CurrentActor, RequireAction } from '../../../auth';
import { ApiProblemResponses, RateLimit } from '../../../platform';
import {
  AskAssistantDto,
  AskResultDto,
  AssistantStatusDto,
  CorrectIntentDto,
  IntentCorrectionDto,
  IntentModelDto,
  ConversationDetailDto,
  ConversationListDto,
  CreateKnowledgeDto,
  FeedbackDto,
  KnowledgeDto,
  KnowledgeListDto,
  LlmStatusDto,
  MessageDto,
  QueueListDto,
  ResolveQueueDto,
  UpdateKnowledgeDto,
} from './assistant.dto';
import { AssistantService } from './assistant.service';
import { IntentLearning } from './intent/intent-learning.service';
import { KnowledgeService } from './knowledge.service';
import { LlmBudget } from './llm/llm.budget';
import { LlmSettings } from './llm/llm.config';
import { AiRunGate } from '../control';

/** D-173: multi-turn assistant (residents, CSKH, BQL head), knowledge upkeep and the LLM status for the system admin. */
@ApiTags('assistant')
@Controller()
export class AssistantController {
  constructor(
    private readonly assistant: AssistantService,
    private readonly knowledge: KnowledgeService,
    private readonly gate: AiRunGate,
    private readonly settings: LlmSettings,
    private readonly budget: LlmBudget,
    private readonly learning: IntentLearning,
  ) {}

  @RequireAction('ai.assistant.ask')
  @Get('assistant/status')
  @ApiOperation({ summary: 'Trợ lý có đang chạy không, và có dùng LLM ngoài không' })
  @ApiOkResponse({ type: AssistantStatusDto })
  @ApiProblemResponses(401, 403)
  status(@CurrentActor() actor: Actor): Promise<AssistantStatusDto> {
    return this.assistant.status(actor);
  }

  @RequireAction('ai.assistant.ask')
  @RateLimit('ai_ask')
  @Post('assistant/ask')
  @HttpCode(200)
  @ApiOperation({ summary: 'Hỏi trợ lý (nhiều lượt, có nguồn; tra dữ liệu của chính người hỏi)' })
  @ApiOkResponse({ type: AskResultDto })
  @ApiProblemResponses(400, 401, 403, 404, 422, 429)
  ask(@CurrentActor() actor: Actor, @Body() input: AskAssistantDto): Promise<AskResultDto> {
    return this.assistant.ask(actor, input.question, input.conversation_id);
  }

  @RequireAction('ai.assistant.ask')
  @Get('assistant/conversations')
  @ApiOperation({ summary: 'Các cuộc trò chuyện của chính người gọi' })
  @ApiOkResponse({ type: ConversationListDto })
  @ApiProblemResponses(401, 403)
  async conversations(@CurrentActor() actor: Actor): Promise<ConversationListDto> {
    return { items: await this.assistant.conversations(actor) };
  }

  @RequireAction('ai.assistant.ask')
  @Get('assistant/conversations/:id')
  @ApiOperation({ summary: 'Một cuộc trò chuyện của chính người gọi' })
  @ApiOkResponse({ type: ConversationDetailDto })
  @ApiProblemResponses(401, 403, 404)
  conversation(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
  ): Promise<ConversationDetailDto> {
    return this.assistant.conversation(actor, id);
  }

  @RequireAction('ai.assistant.ask')
  @Post('assistant/messages/:id/feedback')
  @HttpCode(200)
  @ApiOperation({ summary: '👍/👎 một câu trả lời; 👎 vào hàng chờ của BQL' })
  @ApiOkResponse({ type: MessageDto })
  @ApiProblemResponses(400, 401, 403, 404)
  feedback(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Body() input: FeedbackDto,
  ): Promise<MessageDto> {
    return this.assistant.feedback(actor, id, input.value);
  }

  // ------------------------------------------------------------------ knowledge
  @RequireAction('ai.assistant.manage')
  @Get('assistant/knowledge')
  @ApiOperation({ summary: 'Mục tri thức của trợ lý' })
  @ApiOkResponse({ type: KnowledgeListDto })
  @ApiProblemResponses(401, 403)
  async knowledgeList(@CurrentActor() actor: Actor): Promise<KnowledgeListDto> {
    return { items: await this.knowledge.list(actor) };
  }

  @RequireAction('ai.assistant.manage')
  @Post('assistant/knowledge')
  @HttpCode(201)
  @ApiOperation({ summary: 'Thêm mục tri thức; lập chỉ mục ngay' })
  @ApiOkResponse({ type: KnowledgeDto })
  @ApiProblemResponses(400, 401, 403, 422)
  knowledgeCreate(
    @CurrentActor() actor: Actor,
    @Body() input: CreateKnowledgeDto,
  ): Promise<KnowledgeDto> {
    return this.knowledge.create(actor, input);
  }

  @RequireAction('ai.assistant.manage')
  @Patch('assistant/knowledge/:id')
  @ApiOperation({ summary: 'Sửa hoặc tắt mục tri thức; lập lại chỉ mục ngay' })
  @ApiOkResponse({ type: KnowledgeDto })
  @ApiProblemResponses(400, 401, 403, 404, 422)
  knowledgeUpdate(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Body() input: UpdateKnowledgeDto,
  ): Promise<KnowledgeDto> {
    return this.knowledge.update(actor, id, input);
  }

  @RequireAction('ai.assistant.manage')
  @Get('assistant/feedback-queue')
  @ApiOperation({
    summary: 'Câu trả lời bị 👎 đang chờ câu trả lời chuẩn (câu hỏi đã che dữ liệu cá nhân)',
  })
  @ApiOkResponse({ type: QueueListDto })
  @ApiProblemResponses(401, 403)
  async queue(@CurrentActor() actor: Actor): Promise<QueueListDto> {
    return { items: await this.knowledge.queue(actor) };
  }

  @RequireAction('ai.assistant.manage')
  @Post('assistant/feedback-queue/:id/resolve')
  @HttpCode(201)
  @ApiOperation({ summary: 'Viết câu trả lời chuẩn cho một câu bị 👎 → mục tri thức mới' })
  @ApiOkResponse({ type: KnowledgeDto })
  @ApiProblemResponses(400, 401, 403, 404, 409, 422)
  resolve(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Body() input: ResolveQueueDto,
  ): Promise<KnowledgeDto> {
    return this.knowledge.resolve(actor, id, input);
  }

  // ------------------------------------------------------------------ intent learning (D-178 step C)
  @RequireAction('ai.assistant.manage')
  @Post('assistant/feedback-queue/:id/intent')
  @HttpCode(201)
  @ApiOperation({
    summary:
      'Sửa nhãn ý định của một câu bị 👎 (câu đã che dữ liệu cá nhân); bộ phân loại dùng ngay (kNN)',
  })
  @ApiOkResponse({ type: IntentCorrectionDto })
  @ApiProblemResponses(400, 401, 403, 404, 409, 503)
  correctIntent(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Body() input: CorrectIntentDto,
  ): Promise<IntentCorrectionDto> {
    return this.learning.correct(actor, id, input.label);
  }

  @RequireAction('ai.faq.configure')
  @Get('ai/intent-model')
  @ApiOperation({
    summary: 'Bộ phân loại ý định: trọng số đang dùng, số mẫu đã sửa, accuracy trước/sau',
  })
  @ApiOkResponse({ type: IntentModelDto })
  @ApiProblemResponses(401, 403)
  intentModel(@CurrentActor() actor: Actor): Promise<IntentModelDto> {
    return this.learning.state(actor);
  }

  @RequireAction('ai.faq.configure')
  @RateLimit('ai_ask')
  @Post('ai/intent-model/retrain')
  @HttpCode(202)
  @ApiOperation({
    summary:
      'Huấn luyện lại bộ phân loại ý định trong tiến trình (câu tổng hợp + mẫu đã sửa); chạy nền',
  })
  @ApiOkResponse({ type: IntentModelDto })
  @ApiProblemResponses(401, 403, 409, 429, 503)
  retrainIntent(@CurrentActor() actor: Actor): Promise<IntentModelDto> {
    return this.learning.retrain(actor);
  }

  // ------------------------------------------------------------------ LLM status (system admin)
  @RequireAction('ai.faq.configure')
  @Get('ai/llm-status')
  @ApiOperation({
    summary: 'Trạng thái LLM ngoài: cờ, có khóa hay không (không trả khóa), lượt đã dùng hôm nay',
  })
  @ApiOkResponse({ type: LlmStatusDto })
  @ApiProblemResponses(401, 403)
  async llmStatus(): Promise<LlmStatusDto> {
    return {
      external_llm: (await this.gate.externalLlmOn()) ? 'L1' : 'L0',
      key_configured: this.settings.configured,
      model: this.settings.model,
      used_today: await this.budget.usedToday(),
      daily_cap: this.settings.dailyCap,
    };
  }
}
