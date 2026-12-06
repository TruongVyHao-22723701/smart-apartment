import { Body, Controller, Get, Headers, HttpCode, Param, Post, Query, Req } from '@nestjs/common';
import { ApiHeader, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { type Actor, CurrentActor, RequireAction, SessionOnly } from '../../auth';
import { ApiProblemResponses } from '../../platform';
import {
  ConfirmClaimDto,
  ListClaimsQuery,
  PaymentClaimDto,
  PaymentClaimListDto,
  RejectClaimDto,
  SubmitClaimDto,
} from './claim.dto';
import { ClaimService } from './claim.service';
import type { RequestInfo } from './pay.common';

interface ClaimRequest {
  id?: unknown;
  method: string;
  originalUrl: string;
}

const info = (req: ClaimRequest, idempotencyKey?: string): RequestInfo => ({
  method: req.method,
  url: req.originalUrl,
  requestId: req.id === undefined ? undefined : String(req.id),
  idempotencyKey,
});

/** P0-5 (D-171): residents report a transfer with proof; the accountant/treasurer confirms or rejects it. */
@ApiTags('pay')
@Controller()
export class ClaimController {
  constructor(private readonly claims: ClaimService) {}

  // Residents: the service checks `receivable.read_own` on the unit (effective residency only).
  @SessionOnly()
  @Post('units/:id/payment-claims')
  @HttpCode(201)
  @ApiOperation({ summary: 'Cư dân báo đã chuyển khoản kèm minh chứng (không ghi thu)' })
  @ApiOkResponse({ type: PaymentClaimDto })
  @ApiProblemResponses(400, 401, 403, 404, 409, 422)
  submit(
    @CurrentActor() actor: Actor,
    @Param('id') unitId: string,
    @Body() body: SubmitClaimDto,
    @Req() req: ClaimRequest,
  ): Promise<PaymentClaimDto> {
    return this.claims.submit(actor, unitId, body, info(req).requestId);
  }

  @SessionOnly()
  @Get('units/:id/payment-claims')
  @ApiOperation({ summary: 'Lịch sử báo chuyển khoản của căn (cư dân)' })
  @ApiOkResponse({ type: PaymentClaimListDto })
  @ApiProblemResponses(400, 401, 403, 404)
  listOwn(
    @CurrentActor() actor: Actor,
    @Param('id') unitId: string,
    @Query() query: ListClaimsQuery,
    @Req() req: ClaimRequest,
  ): Promise<PaymentClaimListDto> {
    return this.claims.listOwn(actor, unitId, query, info(req).requestId);
  }

  @RequireAction('payment.record')
  @Get('payment-claims')
  @ApiOperation({
    summary: 'Hàng "Chờ xác nhận" chuyển khoản do cư dân báo (lọc trạng thái, tòa, mã căn)',
  })
  @ApiOkResponse({ type: PaymentClaimListDto })
  @ApiProblemResponses(400, 401, 403, 422)
  list(
    @CurrentActor() actor: Actor,
    @Query() query: ListClaimsQuery,
    @Req() req: ClaimRequest,
  ): Promise<PaymentClaimListDto> {
    return this.claims.list(actor, query, info(req).requestId);
  }

  @RequireAction('payment.record')
  @Get('payment-claims/:id')
  @ApiOperation({ summary: 'Chi tiết một báo chuyển khoản' })
  @ApiOkResponse({ type: PaymentClaimDto })
  @ApiProblemResponses(401, 403, 404)
  get(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Req() req: ClaimRequest,
  ): Promise<PaymentClaimDto> {
    return this.claims.get(actor, id, info(req).requestId);
  }

  @RequireAction('payment.record')
  @Post('payment-claims/:id/confirm')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Xác nhận: ghi thu qua luồng thu tiền chuẩn (phân bổ nợ cũ nhất trước), đóng báo',
  })
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiOkResponse({ type: PaymentClaimDto })
  @ApiProblemResponses(400, 401, 403, 404, 409, 422)
  confirm(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Body() body: ConfirmClaimDto,
    @Req() req: ClaimRequest,
    @Headers('idempotency-key') key: string | undefined,
  ): Promise<PaymentClaimDto> {
    return this.claims.confirm(actor, id, body, info(req, key));
  }

  @RequireAction('payment.record')
  @Post('payment-claims/:id/reject')
  @HttpCode(200)
  @ApiOperation({ summary: 'Từ chối báo chuyển khoản (bắt buộc lý do, cư dân được báo)' })
  @ApiOkResponse({ type: PaymentClaimDto })
  @ApiProblemResponses(400, 401, 403, 404, 409, 422)
  reject(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Body() body: RejectClaimDto,
    @Req() req: ClaimRequest,
  ): Promise<PaymentClaimDto> {
    return this.claims.reject(actor, id, body, info(req).requestId);
  }
}
