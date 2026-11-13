import { Body, Controller, Get, Headers, HttpCode, Param, Post, Query, Req } from '@nestjs/common';
import { ApiHeader, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { type Actor, CurrentActor, RequireAction, SessionOnly } from '../../../auth';
import { ApiProblemResponses } from '../../../platform';
import {
  AnomalyFlagDto,
  CloseFlagDto,
  FlagListDto,
  ListFlagsQuery,
  RunA3Dto,
  RunA3ResultDto,
} from './anomaly.dto';
import { AnomalyService } from './anomaly.service';

interface Req0 {
  id?: unknown;
}
const rid = (req: Req0) => (req.id === undefined ? undefined : String(req.id));

/** api-contract §8.13 (A3): FR-AI-12…15, UC-46. Flags are labelled "cần kiểm tra", never a leak verdict (BR-773). */
@ApiTags('ai-a3')
@ApiProblemResponses(400, 401, 403, 404, 409, 422, 503)
@Controller()
export class AnomalyController {
  constructor(private readonly service: AnomalyService) {}

  @Get('anomaly-flags')
  @SessionOnly()
  @ApiOperation({ summary: 'Cờ bất thường A3; BQT chỉ thấy tổng hợp (FR-AI-12, FR-AI-14)' })
  @ApiOkResponse({ type: FlagListDto })
  list(@CurrentActor() actor: Actor, @Query() query: ListFlagsQuery, @Req() req: Req0) {
    return this.service.list(actor, query, rid(req));
  }

  @Post('anomaly-flags/:id/close')
  @HttpCode(200)
  @SessionOnly()
  @ApiOperation({ summary: 'Đóng cờ kèm kết luận đúng/sai/không rõ (FR-AI-13)' })
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiOkResponse({ type: AnomalyFlagDto })
  close(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Body() body: CloseFlagDto,
    @Headers('idempotency-key') key: string | undefined,
    @Req() req: Req0,
  ) {
    return this.service.close(actor, /^\d{1,18}$/.test(id) ? id : '0', body, {
      idempotencyKey: key,
      requestId: rid(req),
    });
  }

  @Post('ai/a3/run')
  @HttpCode(200)
  @RequireAction('config.system')
  @ApiOperation({ summary: 'Chạy A3 cho kỳ đã khóa chỉ số (FR-AI-12, FR-AI-14, FR-AI-15)' })
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiOkResponse({ type: RunA3ResultDto })
  run(
    @CurrentActor() actor: Actor,
    @Body() body: RunA3Dto,
    @Headers('idempotency-key') key: string | undefined,
    @Req() req: Req0,
  ) {
    return this.service.run(actor, body, { idempotencyKey: key, requestId: rid(req) });
  }
}
