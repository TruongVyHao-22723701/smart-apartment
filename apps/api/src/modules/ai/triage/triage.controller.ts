import { Body, Controller, Get, HttpCode, Param, Post, Req } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { type Actor, CurrentActor, SessionOnly } from '../../../auth';
import { ApiProblemResponses } from '../../../platform';
import { CategoryPreviewBodyDto, CategoryPreviewDto, TicketTriageDto } from './triage.dto';
import { SemanticTriageService } from './triage.service';

interface AiRequest {
  id?: unknown;
}
const rid = (req: AiRequest) => (req.id === undefined ? undefined : String(req.id));

/** P1-2 (audit I1). Authorization is inside the service; the model runs in this process. */
@ApiTags('ai')
@Controller()
export class SemanticTriageController {
  constructor(private readonly service: SemanticTriageService) {}

  @Post('ai/ticket-category-preview')
  @HttpCode(200)
  @SessionOnly()
  @ApiOperation({
    summary: 'Đoán nhóm sự cố từ nội dung đang soạn (cư dân chọn lại được); không lưu gì',
  })
  @ApiOkResponse({ type: CategoryPreviewDto })
  @ApiProblemResponses(400, 401, 403)
  preview(
    @CurrentActor() actor: Actor,
    @Body() body: CategoryPreviewBodyDto,
    @Req() req: AiRequest,
  ): Promise<CategoryPreviewDto> {
    return this.service.preview(actor, body.text, rid(req));
  }

  @Get('tickets/:id/ai-triage')
  @SessionOnly()
  @ApiOperation({
    summary: 'Gợi ý nhóm (LR + kNN học từ CSKH) và phản ánh có thể trùng của một ticket',
  })
  @ApiOkResponse({ type: TicketTriageDto })
  @ApiProblemResponses(401, 403, 404)
  forTicket(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Req() req: AiRequest,
  ): Promise<TicketTriageDto> {
    return this.service.forTicket(actor, id, rid(req));
  }
}
