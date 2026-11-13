import { Body, Controller, Headers, HttpCode, Param, Post, Req } from '@nestjs/common';
import { ApiHeader, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { type Actor, CurrentActor, RequireAction } from '../../auth';
import { ApiProblemResponses } from '../../platform';
import type { RequestInfo } from './pay.common';
import { PeriodFinanceDto, PrepareReconciliationDto } from './period-close.dto';
import { PERIOD_CLOSE, PERIOD_RECONCILE, PeriodCloseService } from './period-close.service';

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
 * api-contract §8.4 (FR-PAY-14, FR-PAY-18): the reconciliation report and the financial close of a period. The
 * period routes live in MTR (`/billing-periods`); these two are PAY's because the close is a ledger decision.
 */
@ApiTags('pay')
@Controller('billing-periods')
export class PeriodCloseController {
  constructor(private readonly closes: PeriodCloseService) {}

  @RequireAction(PERIOD_RECONCILE)
  @Post(':id/reconciliation')
  @HttpCode(200)
  @ApiOperation({
    summary:
      'Lập báo cáo đối soát kỳ: đính kèm tệp báo cáo khi sổ cái không lệch bất biến (FR-PAY-18)',
  })
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiOkResponse({ type: PeriodFinanceDto })
  @ApiProblemResponses(400, 401, 403, 404, 409, 422)
  reconciliation(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Body() body: PrepareReconciliationDto,
    @Req() req: PayRequest,
    @Headers('idempotency-key') key: string | undefined,
  ): Promise<PeriodFinanceDto> {
    return this.closes.prepareReconciliation(actor, id, body, info(req, key));
  }

  @RequireAction(PERIOD_CLOSE)
  @Post(':id/close')
  @HttpCode(200)
  @ApiOperation({
    summary:
      'Đóng sổ tài chính kỳ (checklist 4 điều kiện; nợ chưa thu không chặn, vẫn thu ở kỳ chưa đóng sớm nhất)',
  })
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiOkResponse({ type: PeriodFinanceDto })
  @ApiProblemResponses(401, 403, 404, 409)
  close(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Req() req: PayRequest,
    @Headers('idempotency-key') key: string | undefined,
  ): Promise<PeriodFinanceDto> {
    return this.closes.close(actor, id, info(req, key));
  }
}
