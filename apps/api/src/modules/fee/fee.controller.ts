import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import {
  ApiAcceptedResponse,
  ApiCreatedResponse,
  ApiHeader,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { type Actor, CurrentActor, RequireAction, SessionOnly } from '../../auth';
import { ApiProblemResponses } from '../../platform';
import { BatchService } from './batch.service';
import { APPROVE_ACTION, CorrectionApprovalService } from './correction-approval.service';
import type { RequestInfo } from './fee.common';
import {
  AddManualLineDto,
  BatchDto,
  BatchListDto,
  DraftBatchDto,
  DraftBatchResultDto,
  IssueResultDto,
  ListBatchesQuery,
  ListNoticesQuery,
  NoticeDto,
  NoticeListDto,
  PatchNoticeDto,
  RejectDto,
  CorrectionApprovalDto,
} from './fee.dto';
import { NoticeService } from './notice.service';
import { ReplacementService } from './replacement.service';

interface FeeRequest {
  id?: unknown;
  method: string;
  originalUrl: string;
}

const info = (req: FeeRequest, idempotencyKey?: string): RequestInfo => ({
  method: req.method,
  url: req.originalUrl,
  requestId: req.id === undefined ? undefined : String(req.id),
  idempotencyKey,
});

/**
 * api-contract §8.5 (FR-FEE-05…07, FR-FEE-11). `GET /fee-batches` and `GET /fee-batches/{id}` are an
 * addition (PROPOSAL) the batch screens need. The per-notice routes (replacement, submit … issue) are the
 * replacement chain of FR-PAY-12 (S08-2, D-075): only a notice outside a batch goes through them.
 */
@ApiTags('fee')
@Controller()
export class FeeController {
  constructor(
    private readonly batches: BatchService,
    private readonly notices: NoticeService,
    private readonly replacements: ReplacementService,
    private readonly corrections: CorrectionApprovalService,
  ) {}

  // ---------------------------------------------------------------- draft
  @RequireAction('fee_notice.draft')
  @Post('fee-notices/draft-batch')
  @HttpCode(202)
  @ApiOperation({ summary: 'Lập dự thảo hàng loạt theo kỳ × tòa (job nền)' })
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiAcceptedResponse({ type: DraftBatchResultDto })
  @ApiProblemResponses(400, 401, 403, 404, 409)
  draft(
    @CurrentActor() actor: Actor,
    @Body() body: DraftBatchDto,
    @Req() req: FeeRequest,
    @Headers('idempotency-key') key: string | undefined,
  ): Promise<DraftBatchResultDto> {
    return this.batches.draft(actor, body, info(req, key));
  }

  // ---------------------------------------------------------------- batches
  @SessionOnly()
  @Get('fee-batches')
  @ApiOperation({ summary: 'Danh sách lô kỳ × tòa' })
  @ApiOkResponse({ type: BatchListDto })
  @ApiProblemResponses(400, 401, 403)
  listBatches(
    @CurrentActor() actor: Actor,
    @Query() query: ListBatchesQuery,
    @Req() req: FeeRequest,
  ): Promise<BatchListDto> {
    return this.batches.list(actor, query, info(req).requestId);
  }

  @SessionOnly()
  @Get('fee-batches/:id')
  @ApiOperation({ summary: 'Chi tiết lô, các bước duyệt' })
  @ApiOkResponse({ type: BatchDto })
  @ApiProblemResponses(401, 403, 404)
  getBatch(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Req() req: FeeRequest,
  ): Promise<BatchDto> {
    return this.batches.get(actor, id, info(req).requestId);
  }

  @SessionOnly()
  @Get('fee-batches/:id/blocked-units')
  @ApiOperation({ summary: 'Căn bị chặn vì chưa có diện tích (FR-FEE-09)' })
  @ApiOkResponse({
    schema: { properties: { unit_ids: { type: 'array', items: { type: 'string' } } } },
  })
  @ApiProblemResponses(401, 403, 404)
  blocked(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Req() req: FeeRequest,
  ): Promise<{ unit_ids: string[] }> {
    return this.batches.blockedUnits(actor, id, info(req).requestId);
  }

  @RequireAction('fee_notice.submit')
  @Post('fee-batches/:id/submit')
  @HttpCode(200)
  @ApiOperation({ summary: 'Trình lô (cố định danh sách và phiên bản)' })
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiOkResponse({ type: BatchDto })
  @ApiProblemResponses(401, 403, 404, 409, 422)
  submit(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Req() req: FeeRequest,
    @Headers('idempotency-key') key: string | undefined,
  ): Promise<BatchDto> {
    return this.batches.submit(actor, id, info(req, key));
  }

  @RequireAction('fee_notice.review')
  @Post('fee-batches/:id/review')
  @HttpCode(200)
  @ApiOperation({ summary: 'Kế toán/BQL kiểm lô' })
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiOkResponse({ type: BatchDto })
  @ApiProblemResponses(401, 403, 404, 409)
  review(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Req() req: FeeRequest,
    @Headers('idempotency-key') key: string | undefined,
  ): Promise<BatchDto> {
    return this.batches.review(actor, id, info(req, key));
  }

  @RequireAction('fee_notice.approve')
  @Post('fee-batches/:id/approve')
  @HttpCode(200)
  @ApiOperation({ summary: 'BQL duyệt lô (người trình ≠ người duyệt)' })
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiOkResponse({ type: BatchDto })
  @ApiProblemResponses(401, 403, 404, 409)
  approve(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Req() req: FeeRequest,
    @Headers('idempotency-key') key: string | undefined,
  ): Promise<BatchDto> {
    return this.batches.approve(actor, id, info(req, key));
  }

  @RequireAction('fee_notice.approve_bqt')
  @Post('fee-batches/:id/approve-bqt')
  @HttpCode(200)
  @ApiOperation({ summary: 'BQT duyệt lô (nếu bước BQT bật)' })
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiOkResponse({ type: BatchDto })
  @ApiProblemResponses(401, 403, 404, 409)
  approveBqt(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Req() req: FeeRequest,
    @Headers('idempotency-key') key: string | undefined,
  ): Promise<BatchDto> {
    return this.batches.approveBqt(actor, id, info(req, key));
  }

  @RequireAction('fee_notice.approve')
  @Post('fee-batches/:id/issue')
  @HttpCode(202)
  @ApiOperation({
    summary: 'Phát hành lô đã duyệt (job cha/con: khoản phải thu, Dư có, thông báo)',
  })
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiAcceptedResponse({ type: IssueResultDto })
  @ApiProblemResponses(400, 401, 403, 404, 409, 422)
  issue(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Req() req: FeeRequest,
    @Headers('idempotency-key') key: string | undefined,
  ): Promise<IssueResultDto> {
    return this.batches.issue(actor, id, info(req, key));
  }

  /** Three actions may reject; the service picks the first one the caller holds. */
  @SessionOnly()
  @Post('fee-batches/:id/reject')
  @HttpCode(200)
  @ApiOperation({ summary: 'Trả lô về dự thảo kèm lý do' })
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiOkResponse({ type: BatchDto })
  @ApiProblemResponses(400, 401, 403, 404, 409)
  reject(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Body() body: RejectDto,
    @Req() req: FeeRequest,
    @Headers('idempotency-key') key: string | undefined,
  ): Promise<BatchDto> {
    return this.batches.reject(actor, id, body.reason, info(req, key));
  }

  // ---------------------------------------------------------------- notices
  /** Three read actions (staff / BQT / resident); the service filters by the union of their scopes. */
  @SessionOnly()
  @Get('fee-notices')
  @ApiOperation({ summary: 'Danh sách thông báo phí (nhãn không phải hóa đơn thuế)' })
  @ApiOkResponse({ type: NoticeListDto })
  @ApiProblemResponses(400, 401, 403)
  listNotices(
    @CurrentActor() actor: Actor,
    @Query() query: ListNoticesQuery,
    @Req() req: FeeRequest,
  ): Promise<NoticeListDto> {
    return this.notices.list(actor, query, info(req).requestId);
  }

  @SessionOnly()
  @Get('fee-notices/:id')
  @ApiOperation({ summary: 'Chi tiết thông báo phí từng dòng' })
  @ApiOkResponse({ type: NoticeDto })
  @ApiProblemResponses(401, 403, 404)
  getNotice(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Req() req: FeeRequest,
  ): Promise<NoticeDto> {
    return this.notices.get(actor, id, info(req).requestId);
  }

  @RequireAction('fee_notice.draft')
  @Patch('fee-notices/:id')
  @ApiOperation({ summary: 'Sửa dự thảo (hạn thanh toán, số tiền dòng kèm lý do)' })
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiOkResponse({ type: NoticeDto })
  @ApiProblemResponses(400, 401, 403, 404, 409, 422)
  patch(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Body() body: PatchNoticeDto,
    @Req() req: FeeRequest,
    @Headers('idempotency-key') key: string | undefined,
  ): Promise<NoticeDto> {
    return this.notices.patch(actor, id, body, info(req, key));
  }

  @RequireAction('fee_notice.draft')
  @Post('fee-notices/:id/lines')
  @HttpCode(201)
  @ApiOperation({ summary: 'Thêm khoản thủ công kèm lý do (FR-FEE-05)' })
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiCreatedResponse({ type: NoticeDto })
  @ApiProblemResponses(400, 401, 403, 404, 409, 422)
  addLine(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Body() body: AddManualLineDto,
    @Req() req: FeeRequest,
    @Headers('idempotency-key') key: string | undefined,
  ): Promise<NoticeDto> {
    return this.notices.addManualLine(actor, id, body, info(req, key));
  }

  @RequireAction('fee_notice.draft')
  @Post('fee-notices/:id/replacement')
  @HttpCode(201)
  @ApiOperation({
    summary:
      'Lập dự thảo bản thay thế cho thông báo đã phát hành chưa có thu (FR-PAY-12); bản cũ giữ đến khi bản mới phát hành',
  })
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiCreatedResponse({ type: NoticeDto })
  @ApiProblemResponses(401, 403, 404, 409)
  createReplacement(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Req() req: FeeRequest,
    @Headers('idempotency-key') key: string | undefined,
  ): Promise<NoticeDto> {
    return this.replacements.createDraft(actor, id, info(req, key));
  }

  @RequireAction('fee_notice.submit')
  @Post('fee-notices/:id/submit')
  @HttpCode(200)
  @ApiOperation({ summary: 'Trình riêng bản thay thế (không thuộc lô)' })
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiOkResponse({ type: NoticeDto })
  @ApiProblemResponses(401, 403, 404, 409, 422)
  submitNotice(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Req() req: FeeRequest,
    @Headers('idempotency-key') key: string | undefined,
  ): Promise<NoticeDto> {
    return this.replacements.submit(actor, id, info(req, key));
  }

  @RequireAction('fee_notice.review')
  @Post('fee-notices/:id/review')
  @HttpCode(200)
  @ApiOperation({ summary: 'Kế toán/BQL kiểm bản thay thế' })
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiOkResponse({ type: NoticeDto })
  @ApiProblemResponses(401, 403, 404, 409)
  reviewNotice(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Req() req: FeeRequest,
    @Headers('idempotency-key') key: string | undefined,
  ): Promise<NoticeDto> {
    return this.replacements.review(actor, id, info(req, key));
  }

  @RequireAction('fee_notice.approve')
  @Post('fee-notices/:id/approve')
  @HttpCode(200)
  @ApiOperation({ summary: 'BQL duyệt bản thay thế (người lập/trình ≠ người duyệt)' })
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiOkResponse({ type: NoticeDto })
  @ApiProblemResponses(401, 403, 404, 409)
  approveNotice(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Req() req: FeeRequest,
    @Headers('idempotency-key') key: string | undefined,
  ): Promise<NoticeDto> {
    return this.replacements.approve(actor, id, info(req, key));
  }

  @RequireAction('fee_notice.approve_bqt')
  @Post('fee-notices/:id/approve-bqt')
  @HttpCode(200)
  @ApiOperation({ summary: 'BQT duyệt bản thay thế (nếu bước BQT bật)' })
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiOkResponse({ type: NoticeDto })
  @ApiProblemResponses(401, 403, 404, 409)
  approveNoticeBqt(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Req() req: FeeRequest,
    @Headers('idempotency-key') key: string | undefined,
  ): Promise<NoticeDto> {
    return this.replacements.approveBqt(actor, id, info(req, key));
  }

  /** Three actions may reject; the service picks the first one the caller holds. */
  @SessionOnly()
  @Post('fee-notices/:id/reject')
  @HttpCode(200)
  @ApiOperation({ summary: 'Trả bản thay thế về dự thảo kèm lý do' })
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiOkResponse({ type: NoticeDto })
  @ApiProblemResponses(400, 401, 403, 404, 409)
  rejectNotice(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Body() body: RejectDto,
    @Req() req: FeeRequest,
    @Headers('idempotency-key') key: string | undefined,
  ): Promise<NoticeDto> {
    return this.replacements.reject(actor, id, body.reason, info(req, key));
  }

  /** Two actions may cancel (drafter or BQL head); the service picks the one held in the building. */
  @SessionOnly()
  @Post('fee-notices/:id/cancel')
  @HttpCode(200)
  @ApiOperation({ summary: 'Hủy bản thay thế chưa phát hành kèm lý do (bản cũ giữ nguyên)' })
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiOkResponse({ type: NoticeDto })
  @ApiProblemResponses(400, 401, 403, 404, 409)
  cancelNotice(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Body() body: RejectDto,
    @Req() req: FeeRequest,
    @Headers('idempotency-key') key: string | undefined,
  ): Promise<NoticeDto> {
    return this.replacements.cancel(actor, id, body.reason, info(req, key));
  }

  @RequireAction('fee_notice.approve')
  @Post('fee-notices/:id/issue')
  @HttpCode(200)
  @ApiOperation({
    summary:
      'Phát hành riêng: bản thay thế đã duyệt (kiểm lại chưa có thu, đảo khoản phải thu cũ, bản cũ → replaced) hoặc thông báo bị giữ vì thiếu chỉ số trong lô đã phát hành (FR-FEE-09)',
  })
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiOkResponse({ type: NoticeDto })
  @ApiProblemResponses(400, 401, 403, 404, 409)
  issueNotice(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Req() req: FeeRequest,
    @Headers('idempotency-key') key: string | undefined,
  ): Promise<NoticeDto> {
    return this.replacements.issue(actor, id, info(req, key));
  }

  // ---------------------------------------------------------------- meter-reading correction (S08-4)
  /** api §8.4: served by FEE because it moves money (data-model §6A: FEE orchestrates MTR → PAY). */
  @RequireAction(APPROVE_ACTION)
  @Post('meter-reading-corrections/:id/approve')
  @HttpCode(200)
  @ApiOperation({
    summary: 'BQL duyệt đính chính chỉ số; tính lại tiền nước mọi kỳ bị ảnh hưởng, ghi chênh lệch',
  })
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiOkResponse({ type: CorrectionApprovalDto })
  @ApiProblemResponses(400, 401, 403, 404, 409, 422)
  approveCorrection(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Req() req: FeeRequest,
    @Headers('idempotency-key') key: string | undefined,
  ): Promise<CorrectionApprovalDto> {
    return this.corrections.approve(actor, id, info(req, key));
  }
}
