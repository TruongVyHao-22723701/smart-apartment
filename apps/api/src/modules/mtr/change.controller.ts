import { Body, Controller, Get, Headers, HttpCode, Param, Post, Query, Req } from '@nestjs/common';
import {
  ApiCreatedResponse,
  ApiHeader,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { type Actor, CurrentActor, RequireAction } from '../../auth';
import { ApiProblemResponses } from '../../platform';
import {
  ApproveMeterChangeDto,
  ListMeterChangesQuery,
  MeterChangeDto,
  MeterChangeListDto,
  RequestMeterChangeDto,
} from './change.dto';
import { MeterChangeService } from './change.service';
import type { RequestInfo } from './mtr.common';

interface ChangeRequest {
  id?: unknown;
  method: string;
  originalUrl: string;
}
const info = (req: ChangeRequest, idempotencyKey?: string): RequestInfo => ({
  method: req.method,
  url: req.originalUrl,
  requestId: req.id === undefined ? undefined : String(req.id),
  idempotencyKey,
});

@ApiTags('mtr')
@Controller('meter-changes')
export class MeterChangeController {
  constructor(private readonly changes: MeterChangeService) {}

  @RequireAction('meter.request')
  @Post()
  @HttpCode(201)
  @ApiOperation({ summary: 'Đề nghị tạo/sửa/ngừng đồng hồ (FR-MTR-05, D-077)' })
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiCreatedResponse({ type: MeterChangeDto })
  @ApiProblemResponses(400, 401, 403, 404, 409, 422)
  request(
    @CurrentActor() actor: Actor,
    @Body() body: RequestMeterChangeDto,
    @Req() req: ChangeRequest,
    @Headers('idempotency-key') key?: string,
  ): Promise<MeterChangeDto> {
    return this.changes.request(actor, body, info(req, key));
  }

  @RequireAction('meter.change_read')
  @Get()
  @ApiOperation({ summary: 'Người đề nghị xem của mình; BQL xem bản chờ trong phạm vi' })
  @ApiOkResponse({ type: MeterChangeListDto })
  @ApiProblemResponses(400, 401, 403)
  list(
    @CurrentActor() actor: Actor,
    @Query() query: ListMeterChangesQuery,
    @Req() req: ChangeRequest,
  ): Promise<MeterChangeListDto> {
    return this.changes.list(actor, query, info(req).requestId);
  }

  @RequireAction('meter.approve')
  @Post(':id/approve')
  @HttpCode(200)
  @ApiOperation({ summary: 'Trưởng/phó BQL duyệt; luôn khác người đề nghị (FR-AUTH-04)' })
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiOkResponse({ type: MeterChangeDto })
  @ApiProblemResponses(400, 401, 403, 404, 409, 422)
  approve(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Body() body: ApproveMeterChangeDto,
    @Req() req: ChangeRequest,
    @Headers('idempotency-key') key?: string,
  ): Promise<MeterChangeDto> {
    return this.changes.approve(actor, id, body, info(req, key));
  }
}
