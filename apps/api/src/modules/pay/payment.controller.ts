import { Body, Controller, Get, Headers, HttpCode, Param, Post, Req } from '@nestjs/common';
import {
  ApiCreatedResponse,
  ApiHeader,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { type Actor, CurrentActor, RequireAction } from '../../auth';
import { ApiProblemResponses } from '../../platform';
import type { RequestInfo } from './pay.common';
import { PaymentDto, ReceiptDto, RecordPaymentDto } from './payment.dto';
import { PaymentService } from './payment.service';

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

/** api-contract §8.6 / §9.1 (FR-PAY-01…06, 08). Queue, assign, statements and reports follow in S07-2/3. */
@ApiTags('pay')
@Controller()
export class PaymentController {
  constructor(private readonly payments: PaymentService) {}

  @RequireAction('payment.record')
  @Post('payments')
  @HttpCode(201)
  @ApiOperation({
    summary: 'Ghi thu: chứng từ bắt buộc, phân bổ nợ cũ nhất trước, phần dư thành Dư có',
  })
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiCreatedResponse({ type: PaymentDto })
  @ApiProblemResponses(400, 401, 403, 404, 409, 422)
  record(
    @CurrentActor() actor: Actor,
    @Body() body: RecordPaymentDto,
    @Req() req: PayRequest,
    @Headers('idempotency-key') key: string | undefined,
  ): Promise<PaymentDto> {
    return this.payments.record(actor, body, info(req, key));
  }

  @RequireAction('payment.record')
  @Get('payments/:id/receipt')
  @ApiOperation({ summary: 'Biên nhận của một giao dịch thu (in/xuất)' })
  @ApiOkResponse({ type: ReceiptDto })
  @ApiProblemResponses(401, 403, 404)
  receipt(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Req() req: PayRequest,
  ): Promise<ReceiptDto> {
    return this.payments.receipt(actor, id, info(req).requestId);
  }
}
