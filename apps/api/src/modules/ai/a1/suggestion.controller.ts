import { Body, Controller, Get, Headers, HttpCode, Param, Post, Req } from '@nestjs/common';
import { ApiHeader, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { type Actor, CurrentActor, SessionOnly } from '../../../auth';
import { ApiProblemResponses } from '../../../platform';
import { AiDecisionBodyDto, TicketAiSuggestionsDto } from './a1.dto';
import { A1SuggestionService } from './suggestion.service';

interface AiRequest {
  id?: unknown;
  method: string;
  originalUrl: string;
}

/** api-contract §8.13 (A1): UF-H3. Authorization (`ticket.triage`, object-level) is inside the service. */
@ApiTags('ai')
@Controller()
export class A1SuggestionController {
  constructor(private readonly service: A1SuggestionService) {}

  @Get('tickets/:id/ai-suggestions')
  @SessionOnly()
  @ApiOperation({
    summary:
      'Gợi ý A1 cho ticket (nhóm, ưu tiên, độ tin cậy, cảnh báo khẩn); lần đầu chạy mô hình rồi lưu',
  })
  @ApiOkResponse({ type: TicketAiSuggestionsDto })
  @ApiProblemResponses(401, 403, 404, 503)
  forTicket(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Req() req: AiRequest,
  ): Promise<TicketAiSuggestionsDto> {
    return this.service.forTicket(actor, id, req.id === undefined ? undefined : String(req.id));
  }

  @Post('ai-suggestions/:id/decision')
  @HttpCode(200)
  @SessionOnly()
  @ApiOperation({
    summary: 'Người chốt nhóm/ưu tiên; lưu cặp (gợi ý, quyết định), không đổi ticket',
  })
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiOkResponse({ type: TicketAiSuggestionsDto })
  @ApiProblemResponses(400, 401, 403, 404, 409, 422)
  decide(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Body() body: AiDecisionBodyDto,
    @Req() req: AiRequest,
    @Headers('idempotency-key') key: string | undefined,
  ): Promise<TicketAiSuggestionsDto> {
    return this.service.decide(actor, id, body, {
      method: req.method,
      url: req.originalUrl,
      requestId: req.id === undefined ? undefined : String(req.id),
      idempotencyKey: key,
    });
  }
}
