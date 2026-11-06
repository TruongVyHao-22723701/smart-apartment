import { Body, Controller, Get, Headers, HttpCode, Param, Post, Query, Req } from '@nestjs/common';
import {
  ApiCreatedResponse,
  ApiHeader,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { type Actor, CurrentActor, RequireAction, SessionOnly } from '../../auth';
import { ApiProblemResponses } from '../../platform';
import {
  AdjustmentDto,
  AdjustmentListDto,
  CreateAdjustmentDto,
  ListAdjustmentsQuery,
  RejectAdjustmentDto,
} from './adjustment.dto';
import { AdjustmentService } from './adjustment.service';
import type { RequestInfo } from './pay.common';

interface PayRequest {
  id?: unknown;
  method: string;
  originalUrl: string;
}

const info = (req: PayRequest, idempotencyKey?: string): RequestInfo => ({
  method: req.method,
  url: req.originalUrl,
  requestId: req.id === undefined ? undefined : String(req.id),
  idempotencyKey,
});

/**
 * api-contract §8.6 / §9.4 (FR-PAY-11, 13, 14, 16, 17). Approve/reject/list check several actions (BQL step,
 * BQT step, BQT read), so the route only requires a session and the service authorizes the loaded object.
 */
@ApiTags('pay')
@Controller('adjustments')
export class AdjustmentController {
  constructor(private readonly adjustments: AdjustmentService) {}

  @RequireAction('adjustment.request')
  @Post()
  @HttpCode(201)
  @ApiOperation({ summary: 'Đề nghị điều chỉnh thông báo phí (lý do + chứng cứ); chờ duyệt' })
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiCreatedResponse({ type: AdjustmentDto })
  @ApiProblemResponses(400, 401, 403, 404, 409, 422)
  request(
    @CurrentActor() actor: Actor,
    @Body() body: CreateAdjustmentDto,
    @Req() req: PayRequest,
    @Headers('idempotency-key') key: string | undefined,
  ): Promise<AdjustmentDto> {
    return this.adjustments.request(actor, body, info(req, key));
  }

  @SessionOnly()
  @Post(':id/approve')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Duyệt bước hiện tại (BQL, rồi BQT nếu bật); bước cuối sinh bút toán cùng giao dịch',
  })
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiOkResponse({ type: AdjustmentDto })
  @ApiProblemResponses(400, 401, 403, 404, 409, 422)
  approve(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Req() req: PayRequest,
    @Headers('idempotency-key') key: string | undefined,
  ): Promise<AdjustmentDto> {
    return this.adjustments.approve(actor, id, info(req, key));
  }

  @SessionOnly()
  @Post(':id/reject')
  @HttpCode(200)
  @ApiOperation({ summary: 'Từ chối bước hiện tại, kèm lý do' })
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiOkResponse({ type: AdjustmentDto })
  @ApiProblemResponses(400, 401, 403, 404, 409, 422)
  reject(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Body() body: RejectAdjustmentDto,
    @Req() req: PayRequest,
    @Headers('idempotency-key') key: string | undefined,
  ): Promise<AdjustmentDto> {
    return this.adjustments.reject(actor, id, body.reason, info(req, key));
  }

  @SessionOnly()
  @Get()
  @ApiOperation({ summary: 'Danh sách đề nghị điều chỉnh trong phạm vi người gọi' })
  @ApiOkResponse({ type: AdjustmentListDto })
  @ApiProblemResponses(400, 401, 403)
  list(
    @CurrentActor() actor: Actor,
    @Query() query: ListAdjustmentsQuery,
    @Req() req: PayRequest,
  ): Promise<AdjustmentListDto> {
    return this.adjustments.list(actor, query, info(req).requestId);
  }
}
