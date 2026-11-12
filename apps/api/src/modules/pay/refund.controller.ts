import { Body, Controller, Headers, HttpCode, Param, Post, Req } from '@nestjs/common';
import { ApiCreatedResponse, ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import { type Actor, CurrentActor, RequireAction } from '../../auth';
import { ApiProblemResponses } from '../../platform';
import { AdjustmentDto, CreateRefundDto } from './adjustment.dto';
import { AdjustmentService } from './adjustment.service';

interface PayRequest {
  id?: unknown;
  method: string;
  originalUrl: string;
}

/**
 * api-contract §8.6 / §9.4a (FR-PAY-03, AF-010): a refund from Dư có is an `adjustment kind=refund`, approved
 * through `POST /adjustments/{id}/approve` like any other (the final step books it).
 */
@ApiTags('pay')
@Controller('units')
export class RefundController {
  constructor(private readonly adjustments: AdjustmentService) {}

  @RequireAction('adjustment.request')
  @Post(':id/refund-requests')
  @HttpCode(201)
  @ApiOperation({ summary: 'Đề nghị hoàn tiền từ Dư có của căn (lý do + chứng từ); chờ duyệt' })
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiCreatedResponse({ type: AdjustmentDto })
  @ApiProblemResponses(400, 401, 403, 404, 422)
  request(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Body() body: CreateRefundDto,
    @Req() req: PayRequest,
    @Headers('idempotency-key') key: string | undefined,
  ): Promise<AdjustmentDto> {
    return this.adjustments.requestRefund(actor, id, body, {
      method: req.method,
      url: req.originalUrl,
      requestId: req.id === undefined ? undefined : String(req.id),
      idempotencyKey: key,
    });
  }
}
