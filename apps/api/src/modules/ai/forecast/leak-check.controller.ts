import { Body, Controller, Headers, HttpCode, Post, Req } from '@nestjs/common';
import { ApiHeader, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { type Actor, CurrentActor, SessionOnly } from '../../../auth';
import { ApiProblemResponses } from '../../../platform';
import { LeakCheckBodyDto, LeakCheckDto } from './leak-check.dto';
import { LeakCheckService } from './leak-check.service';

interface Req1 {
  id?: unknown;
  method: string;
  originalUrl: string;
}

/** F6 (flagship, D-176): one-tap leak-check ticket from the water forecast page; authorization in the service. */
@ApiTags('ai-water-forecast')
@Controller()
export class LeakCheckController {
  constructor(private readonly service: LeakCheckService) {}

  @Post('ai/water-forecast/leak-check')
  @HttpCode(200)
  @SessionOnly()
  @ApiOperation({
    summary:
      'Tạo phiếu kiểm tra rò rỉ (nhóm nước, ưu tiên cao) cho căn đang bị dự báo đánh dấu; trùng thì trả phiếu đang mở',
  })
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiOkResponse({ type: LeakCheckDto })
  @ApiProblemResponses(400, 401, 403, 404, 409)
  create(
    @CurrentActor() actor: Actor,
    @Body() body: LeakCheckBodyDto,
    @Req() req: Req1,
    @Headers('idempotency-key') key: string | undefined,
  ): Promise<LeakCheckDto> {
    return this.service.create(actor, body, {
      method: req.method,
      url: req.originalUrl,
      requestId: req.id === undefined ? undefined : String(req.id),
      idempotencyKey: key,
    });
  }
}
