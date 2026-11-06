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
import type { RequestInfo } from './pay.common';
import { PaymentDto, ReceiptDto, RecordPaymentDto } from './payment.dto';
import { PaymentService } from './payment.service';
import {
  AssignPaymentDto,
  ConfirmStatementLineDto,
  ImportStatementDto,
  ListPaymentsQuery,
  PaymentListDto,
  StatementImportDto,
} from './queue.dto';
import { QueueService } from './queue.service';
import { StatementService } from './statement.service';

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
  constructor(
    private readonly payments: PaymentService,
    private readonly queue: QueueService,
    private readonly statements: StatementService,
  ) {}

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

  @RequireAction('payment.record')
  @Get('payments')
  @ApiOperation({
    summary: 'Danh sách giao dịch thu, gồm hàng chờ chưa định danh (status=unidentified)',
  })
  @ApiOkResponse({ type: PaymentListDto })
  @ApiProblemResponses(400, 401, 403)
  list(
    @CurrentActor() actor: Actor,
    @Query() query: ListPaymentsQuery,
    @Req() req: PayRequest,
  ): Promise<PaymentListDto> {
    return this.queue.list(actor, query, info(req).requestId);
  }

  @RequireAction('payment.assign')
  @Post('payments/:id/assign')
  @HttpCode(200)
  @ApiOperation({ summary: 'Gán giao dịch chưa định danh vào căn (cần bằng chứng), rồi gạch nợ' })
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiOkResponse({ type: PaymentDto })
  @ApiProblemResponses(400, 401, 403, 404, 409, 422)
  assign(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Body() body: AssignPaymentDto,
    @Req() req: PayRequest,
    @Headers('idempotency-key') key: string | undefined,
  ): Promise<PaymentDto> {
    return this.queue.assign(actor, id, body, info(req, key));
  }

  @RequireAction('payment.record')
  @Post('statement-imports')
  @HttpCode(201)
  @ApiOperation({ summary: 'Nhập sao kê thủ công (adapter ngân hàng mô phỏng): dòng + gợi ý căn' })
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiCreatedResponse({ type: StatementImportDto })
  @ApiProblemResponses(400, 401, 403, 404, 409)
  importStatement(
    @CurrentActor() actor: Actor,
    @Body() body: ImportStatementDto,
    @Req() req: PayRequest,
    @Headers('idempotency-key') key: string | undefined,
  ): Promise<StatementImportDto> {
    return this.statements.importStatement(actor, body, info(req, key));
  }

  @RequireAction('payment.record')
  @Get('statement-imports/:id')
  @ApiOperation({ summary: 'Một lần nhập sao kê và các dòng của nó' })
  @ApiOkResponse({ type: StatementImportDto })
  @ApiProblemResponses(401, 403, 404)
  getImport(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Req() req: PayRequest,
  ): Promise<StatementImportDto> {
    return this.statements.getImport(actor, id, info(req).requestId);
  }

  @RequireAction('payment.record')
  @Post('statement-lines/:id/confirm')
  @HttpCode(201)
  @ApiOperation({ summary: 'Xác nhận ghép dòng sao kê → ghi thu (hoặc chưa định danh)' })
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiCreatedResponse({ type: PaymentDto })
  @ApiProblemResponses(400, 401, 403, 404, 409, 422)
  confirmLine(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Body() body: ConfirmStatementLineDto,
    @Req() req: PayRequest,
    @Headers('idempotency-key') key: string | undefined,
  ): Promise<PaymentDto> {
    return this.statements.confirmLine(actor, id, body, info(req, key));
  }
}
