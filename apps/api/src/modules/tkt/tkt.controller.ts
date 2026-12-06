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
  ApiCreatedResponse,
  ApiHeader,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { type Actor, CurrentActor, RequireAction, SessionOnly } from '../../auth';
import { ApiProblemResponses } from '../../platform';
import { TicketReportService } from './ticket-report.service';
import { TicketService } from './ticket.service';
import { type RequestInfo, badField } from './tkt.common';
import {
  AssignTicketDto,
  AssigneeListDto,
  ConfirmTicketDto,
  ContractorRecordDto,
  ContractorRecordViewDto,
  CreateTicketCommentDto,
  CreateTicketDto,
  HandoverCheckDto,
  ListTicketsQuery,
  MergeDto,
  PatchTicketDto,
  ProgressDto,
  ReopenDto,
  ReportQuery,
  TicketCommentDto,
  TicketCommentListDto,
  TicketDetailDto,
  TicketDto,
  TicketListDto,
  TicketReportDto,
} from './tkt.dto';

interface TktRequest {
  id?: unknown;
  method: string;
  originalUrl: string;
}

const info = (req: TktRequest, idempotencyKey?: string): RequestInfo => ({
  method: req.method,
  url: req.originalUrl,
  requestId: req.id === undefined ? undefined : String(req.id),
  idempotencyKey,
});

/** api-contract §8.7 (FR-TKT-01…10). */
@ApiTags('tkt')
@Controller()
export class TicketController {
  constructor(
    private readonly tickets: TicketService,
    private readonly reports: TicketReportService,
  ) {}

  /** Resident (`ticket.create`) or Hành chính on their behalf (`ticket.create_on_behalf`): the service picks by role. */
  @SessionOnly()
  @Post('tickets')
  @HttpCode(201)
  @ApiOperation({ summary: 'Tạo phản ánh (cư dân hoặc nhập hộ)' })
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiCreatedResponse({ type: TicketDto })
  @ApiProblemResponses(400, 401, 403, 404, 409, 422)
  create(
    @CurrentActor() actor: Actor,
    @Body() body: CreateTicketDto,
    @Req() req: TktRequest,
    @Headers('idempotency-key') key: string | undefined,
  ): Promise<TicketDto> {
    return this.tickets.create(actor, body, info(req, key));
  }

  @SessionOnly()
  @Get('tickets')
  @ApiOperation({ summary: 'Danh sách phản ánh theo phạm vi người gọi' })
  @ApiOkResponse({ type: TicketListDto })
  @ApiProblemResponses(400, 401, 403)
  list(
    @CurrentActor() actor: Actor,
    @Query() query: ListTicketsQuery,
    @Req() req: TktRequest,
  ): Promise<TicketListDto> {
    return this.tickets.list(actor, query, info(req).requestId);
  }

  @SessionOnly()
  @Get('tickets/:id')
  @ApiOperation({ summary: 'Chi tiết phản ánh, lịch sử trạng thái, work order' })
  @ApiOkResponse({ type: TicketDetailDto })
  @ApiProblemResponses(401, 403, 404)
  get(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Req() req: TktRequest,
  ): Promise<TicketDetailDto> {
    return this.tickets.get(actor, id, info(req).requestId);
  }

  @RequireAction('ticket.triage')
  @Patch('tickets/:id')
  @ApiOperation({
    summary: 'Tiếp nhận, phân loại phạm vi/ưu tiên; không thuộc BQL thì đóng kèm hướng dẫn',
  })
  @ApiHeader({ name: 'If-Match', required: false })
  @ApiOkResponse({ type: TicketDto })
  @ApiProblemResponses(400, 401, 403, 404, 409, 412, 422)
  patch(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Body() body: PatchTicketDto,
    @Req() req: TktRequest,
    @Headers('if-match') ifMatch: string | undefined,
    @Headers('idempotency-key') key: string | undefined,
  ): Promise<TicketDto> {
    return this.tickets.patch(actor, id, body, parseVersion(ifMatch), info(req, key));
  }

  @RequireAction('ticket.assign')
  @Get('tickets/:id/assignees')
  @ApiOperation({ summary: 'Kỹ thuật phân công được cho ticket: mã tài khoản và họ tên' })
  @ApiOkResponse({ type: AssigneeListDto })
  @ApiProblemResponses(401, 403, 404, 409)
  assignees(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Req() req: TktRequest,
  ): Promise<AssigneeListDto> {
    return this.tickets.assignees(actor, id, info(req).requestId);
  }

  @RequireAction('ticket.assign')
  @Post('tickets/:id/assign')
  @HttpCode(200)
  @ApiOperation({ summary: 'Phân công Kỹ thuật (tạo work order) hoặc ghi người phụ trách ngoài' })
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiOkResponse({ type: TicketDto })
  @ApiProblemResponses(400, 401, 403, 404, 409, 422)
  assign(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Body() body: AssignTicketDto,
    @Req() req: TktRequest,
    @Headers('idempotency-key') key: string | undefined,
  ): Promise<TicketDto> {
    return this.tickets.assign(actor, id, body, info(req, key));
  }

  @RequireAction('ticket.assign_approve')
  @Post('tickets/:id/assign-approve')
  @HttpCode(200)
  @ApiOperation({ summary: 'BQL duyệt phân công' })
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiOkResponse({ type: TicketDto })
  @ApiProblemResponses(401, 403, 404, 409)
  approve(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Req() req: TktRequest,
    @Headers('idempotency-key') key: string | undefined,
  ): Promise<TicketDto> {
    return this.tickets.approveAssignment(actor, id, info(req, key));
  }

  @RequireAction('ticket.update_progress')
  @Post('tickets/:id/progress')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Kỹ thuật cập nhật tiến độ: bắt đầu, chờ vật tư, tiếp tục, xong (ảnh trước/sau)',
  })
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiOkResponse({ type: TicketDto })
  @ApiProblemResponses(400, 401, 403, 404, 409, 422)
  progress(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Body() body: ProgressDto,
    @Req() req: TktRequest,
    @Headers('idempotency-key') key: string | undefined,
  ): Promise<TicketDto> {
    return this.tickets.progress(actor, id, body, info(req, key));
  }

  @RequireAction('ticket.confirm_handover')
  @Post('tickets/:id/handover-check')
  @HttpCode(200)
  @ApiOperation({ summary: 'BQL kiểm sơ bộ trước khi bàn giao lại cho cư dân' })
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiOkResponse({ type: TicketDto })
  @ApiProblemResponses(400, 401, 403, 404, 409)
  handover(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Body() body: HandoverCheckDto,
    @Req() req: TktRequest,
    @Headers('idempotency-key') key: string | undefined,
  ): Promise<TicketDto> {
    return this.tickets.handoverCheck(actor, id, body, info(req, key));
  }

  @RequireAction('ticket.confirm')
  @Post('tickets/:id/confirm')
  @HttpCode(200)
  @ApiOperation({ summary: 'Cư dân xác nhận đạt; ticket đóng' })
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiOkResponse({ type: TicketDto })
  @ApiProblemResponses(400, 401, 403, 404, 409)
  confirm(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Body() body: ConfirmTicketDto,
    @Req() req: TktRequest,
    @Headers('idempotency-key') key: string | undefined,
  ): Promise<TicketDto> {
    return this.tickets.confirm(actor, id, body, info(req, key));
  }

  /** Whoever may read the ticket may read and write its thread; the service decides. */
  @SessionOnly()
  @Get('tickets/:id/comments')
  @ApiOperation({ summary: 'Trao đổi trên phản ánh' })
  @ApiOkResponse({ type: TicketCommentListDto })
  @ApiProblemResponses(401, 403, 404)
  comments(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Req() req: TktRequest,
  ): Promise<TicketCommentListDto> {
    return this.tickets.comments(actor, id, info(req).requestId);
  }

  @SessionOnly()
  @Post('tickets/:id/comments')
  @HttpCode(201)
  @ApiOperation({ summary: 'Gửi bình luận trên phản ánh chưa đóng' })
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiCreatedResponse({ type: TicketCommentDto })
  @ApiProblemResponses(400, 401, 403, 404, 409)
  addComment(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Body() body: CreateTicketCommentDto,
    @Req() req: TktRequest,
    @Headers('idempotency-key') key: string | undefined,
  ): Promise<TicketCommentDto> {
    return this.tickets.addComment(actor, id, body, info(req, key));
  }

  @RequireAction('ticket.reopen')
  @Post('tickets/:id/reopen')
  @HttpCode(200)
  @ApiOperation({ summary: 'Cư dân không đạt: mở lại trong hạn' })
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiOkResponse({ type: TicketDto })
  @ApiProblemResponses(400, 401, 403, 404, 409)
  reopen(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Body() body: ReopenDto,
    @Req() req: TktRequest,
    @Headers('idempotency-key') key: string | undefined,
  ): Promise<TicketDto> {
    return this.tickets.reopen(actor, id, body, info(req, key));
  }

  @RequireAction('ticket.triage')
  @Post('tickets/:id/merge')
  @HttpCode(200)
  @ApiOperation({ summary: 'Gắn ticket trùng vào ticket gốc' })
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiOkResponse({ type: TicketDto })
  @ApiProblemResponses(400, 401, 403, 404, 409, 422)
  merge(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Body() body: MergeDto,
    @Req() req: TktRequest,
    @Headers('idempotency-key') key: string | undefined,
  ): Promise<TicketDto> {
    return this.tickets.merge(actor, id, body, info(req, key));
  }

  @RequireAction('contractor_record.write')
  @Post('tickets/:id/contractor-records')
  @HttpCode(201)
  @ApiOperation({ summary: 'BQL nhập biên bản của nhà thầu (không có tài khoản)' })
  @ApiCreatedResponse({ type: ContractorRecordViewDto })
  @ApiProblemResponses(400, 401, 403, 404, 422)
  contractor(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Body() body: ContractorRecordDto,
    @Req() req: TktRequest,
  ): Promise<ContractorRecordViewDto> {
    return this.tickets.addContractorRecord(actor, id, body, info(req));
  }

  /** `report.read` (BQL head, accountant…) or `report.read_technical` (Kỹ thuật): the service reads both scopes. */
  @SessionOnly()
  @Get('reports/tickets')
  @ApiOperation({ summary: 'Báo cáo phản ánh theo tuần/tháng' })
  @ApiOkResponse({ type: TicketReportDto })
  @ApiProblemResponses(400, 401, 403)
  report(
    @CurrentActor() actor: Actor,
    @Query() query: ReportQuery,
    @Req() req: TktRequest,
  ): Promise<TicketReportDto> {
    return this.reports.report(actor, query, info(req).requestId);
  }
}

/** `If-Match: "3"` or `3`; anything else is a malformed header (400). */
function parseVersion(header: string | undefined): number | undefined {
  if (header === undefined) return undefined;
  const n = Number(header.replace(/^W\//, '').replace(/"/g, ''));
  if (!Number.isInteger(n) || n < 1) throw badField('If-Match', 'invalid');
  return n;
}
