import { Body, Controller, Get, Headers, HttpCode, Param, Post, Query, Req } from '@nestjs/common';
import { ApiHeader, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { type Actor, CurrentActor, RequireAction, SessionOnly } from '../../auth';
import { ApiProblemResponses } from '../../platform';
import {
  DebtAgingDto,
  DebtAgingQuery,
  DebtReminderRunDto,
  ListReceivablesQuery,
  ListUnitReceiptsQuery,
  ReceivableListDto,
  RunDebtRemindersDto,
  UnitCreditDto,
  UnitDebtHistoryDto,
  UnitReceiptListDto,
} from './debt.dto';
import { DebtService } from './debt.service';
import type { RequestInfo } from './pay.common';
import { ReminderService } from './reminder.service';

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

const requestId = (req: PayRequest) => (req.id === undefined ? undefined : String(req.id));

/** api-contract §8.6 / §9.1 (FR-PAY-09, FR-PAY-10, FR-RES-07): debt views, reminders and the aging report. */
@ApiTags('pay')
@Controller()
export class DebtController {
  constructor(
    private readonly debt: DebtService,
    private readonly reminders: ReminderService,
  ) {}

  // Staff and residents: the service merges `receivable.read` and `receivable.read_own` into one filter.
  @SessionOnly()
  @Get('receivables')
  @ApiOperation({ summary: 'Khoản phải thu và số còn nợ (cư dân chỉ thấy căn của mình)' })
  @ApiOkResponse({ type: ReceivableListDto })
  @ApiProblemResponses(400, 401, 403)
  listReceivables(
    @CurrentActor() actor: Actor,
    @Query() query: ListReceivablesQuery,
    @Req() req: PayRequest,
  ): Promise<ReceivableListDto> {
    return this.debt.listReceivables(actor, query, requestId(req));
  }

  @SessionOnly()
  @Get('units/:id/credit')
  @ApiOperation({ summary: 'Dư có và tổng nợ của một căn' })
  @ApiOkResponse({ type: UnitCreditDto })
  @ApiProblemResponses(401, 403, 404)
  credit(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Req() req: PayRequest,
  ): Promise<UnitCreditDto> {
    return this.debt.credit(actor, id, requestId(req));
  }

  @SessionOnly()
  @Get('units/:id/debt-history')
  @ApiOperation({ summary: 'Nợ gắn căn qua các quan hệ cư trú (FR-RES-07)' })
  @ApiOkResponse({ type: UnitDebtHistoryDto })
  @ApiProblemResponses(401, 403, 404)
  debtHistory(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Req() req: PayRequest,
  ): Promise<UnitDebtHistoryDto> {
    return this.debt.debtHistory(actor, id, requestId(req));
  }

  @SessionOnly()
  @Get('units/:id/receipts')
  @ApiOperation({
    summary: 'Biên nhận của một căn (AF-022, PROPOSAL): không có tên người nộp hay nhân viên ghi',
  })
  @ApiOkResponse({ type: UnitReceiptListDto })
  @ApiProblemResponses(400, 401, 403, 404)
  receipts(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Query() query: ListUnitReceiptsQuery,
    @Req() req: PayRequest,
  ): Promise<UnitReceiptListDto> {
    return this.debt.receipts(actor, id, query, requestId(req));
  }

  @RequireAction('report.read')
  @Get('reports/debt-aging')
  @ApiOperation({ summary: 'Báo cáo tuổi nợ (aging) theo tòa, kỳ hoặc căn' })
  @ApiOkResponse({ type: DebtAgingDto })
  @ApiProblemResponses(400, 401, 403)
  debtAging(
    @CurrentActor() actor: Actor,
    @Query() query: DebtAgingQuery,
    @Req() req: PayRequest,
  ): Promise<DebtAgingDto> {
    return this.debt.debtAging(actor, query, requestId(req));
  }

  @RequireAction('payment.record')
  @Post('debt-reminders/run')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Chạy nhắc nợ theo lịch cấu hình ngay bây giờ (cùng job chạy hằng ngày)',
  })
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiOkResponse({ type: DebtReminderRunDto })
  @ApiProblemResponses(400, 401, 403, 404)
  runReminders(
    @CurrentActor() actor: Actor,
    @Body() body: RunDebtRemindersDto,
    @Req() req: PayRequest,
    @Headers('idempotency-key') key: string | undefined,
  ): Promise<DebtReminderRunDto> {
    return this.reminders.runManually(actor, body, info(req, key));
  }
}
