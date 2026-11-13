import { Body, Controller, Get, Headers, HttpCode, Param, Post, Query, Req } from '@nestjs/common';
import {
  ApiCreatedResponse,
  ApiHeader,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { type Actor, CurrentActor, RequireAction, SessionOnly } from '../../../auth';
import { ApiProblemResponses } from '../../../platform';
import {
  ApproveKbDto,
  AskFaqDto,
  CreateKbDto,
  FaqAnswerDto,
  KbListDto,
  KbVersionDto,
  ListKbQuery,
} from './kb.dto';
import { KbService, type KbRequest } from './kb.service';

interface RequestInfo {
  method: string;
  originalUrl: string;
  id?: unknown;
}
const info = (r: RequestInfo, key?: string): KbRequest => ({
  method: r.method,
  url: r.originalUrl,
  key,
  requestId: r.id === undefined ? undefined : String(r.id),
});
@ApiTags('kb')
@Controller()
export class KbController {
  constructor(private readonly kb: KbService) {}

  @SessionOnly()
  @Get('kb/documents')
  @ApiOperation({ summary: 'HC/BQL xem tài liệu và phiên bản theo phạm vi' })
  @ApiOkResponse({ type: KbListDto })
  @ApiProblemResponses(400, 401, 403)
  list(@CurrentActor() actor: Actor, @Query() query: ListKbQuery): Promise<KbListDto> {
    return this.kb.list(actor, query.after);
  }

  @RequireAction('kb.manage')
  @Post('kb/documents')
  @HttpCode(201)
  @ApiOperation({ summary: 'Tạo tài liệu hoặc phiên bản mới để BQL duyệt' })
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiCreatedResponse({ type: KbVersionDto })
  @ApiProblemResponses(400, 401, 403, 404, 409, 422)
  create(
    @CurrentActor() actor: Actor,
    @Body() input: CreateKbDto,
    @Req() req: RequestInfo,
    @Headers('idempotency-key') key?: string,
  ): Promise<KbVersionDto> {
    return this.kb.create(actor, input, info(req, key));
  }

  @RequireAction('kb.approve')
  @Post('kb/documents/:id/approve')
  @HttpCode(200)
  @ApiOperation({ summary: 'BQL duyệt đúng phiên bản, nội dung đã duyệt bất biến' })
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiOkResponse({ type: KbVersionDto })
  @ApiProblemResponses(400, 401, 403, 404, 409, 422)
  approve(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Body() input: ApproveKbDto,
    @Req() req: RequestInfo,
    @Headers('idempotency-key') key?: string,
  ): Promise<KbVersionDto> {
    return this.kb.approve(actor, id, input, info(req, key));
  }

  @RequireAction('ai.faq.ask')
  @Post('ai/faq/ask')
  @HttpCode(200)
  @ApiOperation({ summary: 'Hỏi FAQ có nguồn; từ chối thiếu căn cứ, dữ liệu căn hộ và pháp lý' })
  @ApiOkResponse({ type: FaqAnswerDto })
  @ApiProblemResponses(400, 401, 403, 503)
  ask(@CurrentActor() actor: Actor, @Body() input: AskFaqDto): Promise<FaqAnswerDto> {
    return this.kb.ask(actor, input.question);
  }
}
