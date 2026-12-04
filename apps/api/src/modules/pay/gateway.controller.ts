import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Param,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import { ApiHeader, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { type Actor, CurrentActor, Public, RequireAction, SessionOnly } from '../../auth';
import { AppError, ApiProblemResponses } from '../../platform';
import {
  CreatePaymentIntentDto,
  GatewayStatusDto,
  ListExceptionsQuery,
  PaymentExceptionDto,
  PaymentExceptionListDto,
  PaymentIntentDto,
  ResolveExceptionDto,
  SetLiveDto,
  SimulateResultDto,
  SimulateTransferDto,
  WebhookAckDto,
} from './gateway.dto';
import { GatewayService } from './gateway.service';

interface GatewayRequest {
  id?: unknown;
  rawBody?: Buffer;
  body?: unknown;
}

const requestId = (req: GatewayRequest) => (req.id === undefined ? undefined : String(req.id));

/** PAY-01 (CR-006, FR-PAY-19…23): VietQR intents, the SePay webhook, the exception queue, the Live switch. */
@ApiTags('pay')
@Controller()
export class GatewayController {
  constructor(private readonly gateway: GatewayService) {}

  // Residents: the service checks `receivable.read_own` on the unit (effective residency only).
  @SessionOnly()
  @Post('units/:id/payment-intents')
  @HttpCode(200)
  @ApiOperation({ summary: 'Tạo hoặc lấy mã VietQR để chuyển khoản cho thông báo phí của một kỳ' })
  @ApiOkResponse({ type: PaymentIntentDto })
  @ApiProblemResponses(400, 401, 403, 404, 409, 422)
  createIntent(
    @CurrentActor() actor: Actor,
    @Param('id') unitId: string,
    @Body() body: CreatePaymentIntentDto,
    @Req() req: GatewayRequest,
  ): Promise<PaymentIntentDto> {
    return this.gateway.createIntent(actor, unitId, body.period_id, requestId(req));
  }

  @SessionOnly()
  @Get('payment-intents/:id')
  @ApiOperation({ summary: 'Trạng thái yêu cầu chuyển khoản (cư dân của căn)' })
  @ApiOkResponse({ type: PaymentIntentDto })
  @ApiProblemResponses(401, 403, 404)
  getIntent(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Req() req: GatewayRequest,
  ): Promise<PaymentIntentDto> {
    return this.gateway.getIntent(actor, id, requestId(req));
  }

  @SessionOnly()
  @Post('payment-intents/:id/mark-sent')
  @HttpCode(200)
  @ApiOperation({
    summary: '"Tôi đã chuyển": chỉ đổi hiển thị sang đang chờ xác nhận, không ghi thu',
  })
  @ApiOkResponse({ type: PaymentIntentDto })
  @ApiProblemResponses(401, 403, 404)
  markSent(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Req() req: GatewayRequest,
  ): Promise<PaymentIntentDto> {
    return this.gateway.markSent(actor, id, requestId(req));
  }

  /**
   * Called by SePay, not by a browser: no session, no CSRF. Authenticated by API key or HMAC signature; the raw
   * event is stored before any matching and the answer is immediate (SePay waits at most 30 s and retries).
   */
  @Public()
  @Post('payments/webhooks/sepay')
  @HttpCode(200)
  @ApiOperation({ summary: 'Webhook SePay: báo tiền vào tài khoản nhận' })
  @ApiHeader({ name: 'Authorization', required: false, description: 'Apikey <khóa>' })
  @ApiHeader({ name: 'X-SePay-Signature', required: false })
  @ApiHeader({ name: 'X-SePay-Timestamp', required: false })
  @ApiOkResponse({ type: WebhookAckDto })
  @ApiProblemResponses(400, 401)
  async sepayWebhook(
    @Req() req: GatewayRequest,
    @Headers('authorization') authorization: string | undefined,
    @Headers('x-sepay-signature') signature: string | undefined,
    @Headers('x-sepay-timestamp') timestamp: string | undefined,
  ): Promise<WebhookAckDto> {
    const result = await this.gateway.receiveSepay({
      authorization,
      signature,
      timestamp,
      rawBody: req.rawBody,
      body: req.body,
    });
    if (!result.accepted)
      throw new AppError(401, 'UNAUTHENTICATED', 'Xác thực webhook không hợp lệ');
    return { success: true };
  }

  @RequireAction('config.system')
  @Get('payment-gateway')
  @ApiOperation({ summary: 'Cấu hình cổng thanh toán (không có khóa bí mật)' })
  @ApiOkResponse({ type: GatewayStatusDto })
  @ApiProblemResponses(401, 403)
  status(@CurrentActor() actor: Actor, @Req() req: GatewayRequest): Promise<GatewayStatusDto> {
    return this.gateway.status(actor, requestId(req));
  }

  @RequireAction('config.system')
  @Put('payment-gateway/live')
  @ApiOperation({ summary: 'Bật/tắt chế độ thanh toán thật (demo), có lý do và audit' })
  @ApiOkResponse({ type: GatewayStatusDto })
  @ApiProblemResponses(400, 401, 403, 422)
  setLive(
    @CurrentActor() actor: Actor,
    @Body() body: SetLiveDto,
    @Req() req: GatewayRequest,
  ): Promise<GatewayStatusDto> {
    return this.gateway.setLive(actor, body.enabled, body.reason, requestId(req));
  }

  @RequireAction('config.system')
  @Post('payment-gateway/simulate')
  @HttpCode(200)
  @ApiOperation({ summary: 'Giả lập ngân hàng báo tiền vào (không dùng khi thanh toán thật)' })
  @ApiOkResponse({ type: SimulateResultDto })
  @ApiProblemResponses(400, 401, 403, 409)
  simulate(
    @CurrentActor() actor: Actor,
    @Body() body: SimulateTransferDto,
    @Req() req: GatewayRequest,
  ): Promise<SimulateResultDto> {
    return this.gateway.simulate(actor, body, requestId(req));
  }

  @RequireAction('payment.record')
  @Get('payment-exceptions')
  @ApiOperation({ summary: 'Hàng ngoại lệ chuyển khoản QR (thiếu/thừa/sai mã/hết hạn/trùng)' })
  @ApiOkResponse({ type: PaymentExceptionListDto })
  @ApiProblemResponses(400, 401, 403)
  listExceptions(
    @CurrentActor() actor: Actor,
    @Query() query: ListExceptionsQuery,
    @Req() req: GatewayRequest,
  ): Promise<PaymentExceptionListDto> {
    return this.gateway.listExceptions(actor, query, requestId(req));
  }

  @RequireAction('payment.assign')
  @Post('payment-exceptions/:id/resolve')
  @HttpCode(200)
  @ApiOperation({ summary: 'Xử lý ngoại lệ: ghi thu vào căn hoặc bỏ qua (có lý do)' })
  @ApiOkResponse({ type: PaymentExceptionDto })
  @ApiProblemResponses(400, 401, 403, 404, 409, 422)
  resolve(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Body() body: ResolveExceptionDto,
    @Req() req: GatewayRequest,
  ): Promise<PaymentExceptionDto> {
    return this.gateway.resolve(actor, id, body, requestId(req));
  }
}
