import { Body, Controller, Get, Headers, HttpCode, Param, Post, Query, Req } from '@nestjs/common';
import {
  ApiCreatedResponse,
  ApiHeader,
  ApiOkResponse,
  ApiOperation,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import { type Actor, CurrentActor, RequireAction, SessionOnly } from '../../auth';
import { ApiProblemResponses } from '../../platform';
import {
  AssignResponderDto,
  CloseIncidentDto,
  ConfirmerListDto,
  DesignateConfirmerDto,
  DowngradeDecisionDto,
  DowngradeRequestDto,
  ReopenIncidentDto,
  EmergencyContactDto,
  ManagementContactsDto,
  IncidentDetailDto,
  IncidentListDto,
  IncidentLogDto,
  LinkTicketDto,
  ListIncidentsQuery,
  LogIncidentDto,
  OpenIncidentDto,
  ReportIncidentDto,
} from './emg.dto';
import { IncidentService } from './incident.service';
import { TicketService } from './ticket.service';
import type { RequestInfo } from './tkt.common';
import { TicketDto } from './tkt.dto';

interface EmgRequest {
  id?: unknown;
  method: string;
  originalUrl: string;
}

const info = (req: EmgRequest, idempotencyKey?: string): RequestInfo => ({
  method: req.method,
  url: req.originalUrl,
  requestId: req.id === undefined ? undefined : String(req.id),
  idempotencyKey,
});

/** api-contract §8.7 (EMG part; FR-EMG-01…05). No route here calls AI (BR-711, SC-111). */
@ApiTags('emg')
@Controller()
export class IncidentController {
  constructor(
    private readonly incidents: IncidentService,
    private readonly tickets: TicketService,
  ) {}

  @RequireAction('incident.open')
  @Post('incidents')
  @HttpCode(201)
  @ApiOperation({ summary: 'Mở hồ sơ sự cố, bắt buộc người phụ trách; không qua AI' })
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiCreatedResponse({ type: IncidentDetailDto })
  @ApiProblemResponses(400, 401, 403, 404, 409, 422)
  open(
    @CurrentActor() actor: Actor,
    @Body() body: OpenIncidentDto,
    @Req() req: EmgRequest,
    @Headers('idempotency-key') key: string | undefined,
  ): Promise<IncidentDetailDto> {
    return this.incidents.open(actor, body, info(req, key));
  }

  @SessionOnly()
  @Get('incidents')
  @ApiOperation({ summary: 'Danh sách sự cố theo phạm vi; BQT chỉ thấy tổng hợp' })
  @ApiOkResponse({ type: IncidentListDto })
  @ApiProblemResponses(400, 401, 403)
  list(
    @CurrentActor() actor: Actor,
    @Query() query: ListIncidentsQuery,
    @Req() req: EmgRequest,
  ): Promise<IncidentListDto> {
    return this.incidents.list(actor, query, info(req).requestId);
  }

  @SessionOnly()
  @Get('incidents/:id')
  @ApiOperation({ summary: 'Hồ sơ sự cố: diễn biến, người xử lý, liên kết' })
  @ApiOkResponse({ type: IncidentDetailDto })
  @ApiProblemResponses(401, 403, 404)
  get(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Req() req: EmgRequest,
  ): Promise<IncidentDetailDto> {
    return this.incidents.get(actor, id, info(req).requestId);
  }

  /** `incident.log` (board) or `incident.log_assigned` (a responder): the service tells them apart. */
  @SessionOnly()
  @Post('incidents/:id/log')
  @HttpCode(201)
  @ApiOperation({ summary: 'Ghi diễn biến (kể cả nhập bù khi mất mạng, bằng chứng)' })
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiCreatedResponse({ type: IncidentLogDto })
  @ApiProblemResponses(400, 401, 403, 404, 409, 422)
  log(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Body() body: LogIncidentDto,
    @Req() req: EmgRequest,
    @Headers('idempotency-key') key: string | undefined,
  ): Promise<IncidentLogDto> {
    return this.incidents.log(actor, id, body, info(req, key));
  }

  @RequireAction('incident.confirm_recovery')
  @Post('incidents/:id/confirm-recovery')
  @HttpCode(200)
  @ApiOperation({ summary: 'Xác nhận phục hồi (chỉ người được BQL chỉ định)' })
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiOkResponse({ type: IncidentDetailDto })
  @ApiProblemResponses(401, 403, 404, 409)
  confirmRecovery(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Req() req: EmgRequest,
    @Headers('idempotency-key') key: string | undefined,
  ): Promise<IncidentDetailDto> {
    return this.incidents.confirmRecovery(actor, id, info(req, key));
  }

  @RequireAction('incident.close')
  @Post('incidents/:id/close')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Đóng sự cố (BQL; chặn nếu chưa xác nhận phục hồi hoặc thiếu bằng chứng bên ngoài)',
  })
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiOkResponse({ type: IncidentDetailDto })
  @ApiProblemResponses(401, 403, 404, 409)
  close(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Body() body: CloseIncidentDto,
    @Req() req: EmgRequest,
    @Headers('idempotency-key') key: string | undefined,
  ): Promise<IncidentDetailDto> {
    return this.incidents.close(actor, id, body, info(req, key));
  }

  /** The board (`incident.assign`) or the opener while the board is away (`incident.assign_when_bql_absent`). */
  @RequireAction('incident.close')
  @Post('incidents/:id/reopen')
  @HttpCode(200)
  @ApiOperation({ summary: 'BQL mở lại xử lý khi đã xác nhận phục hồi nhưng chưa đóng, kèm lý do' })
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiOkResponse({ type: IncidentDetailDto })
  @ApiProblemResponses(400, 401, 403, 404, 409)
  reopen(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Body() body: ReopenIncidentDto,
    @Req() req: EmgRequest,
    @Headers('idempotency-key') key: string | undefined,
  ): Promise<IncidentDetailDto> {
    return this.incidents.reopen(actor, id, body, info(req, key));
  }

  @SessionOnly()
  @Post('incidents/:id/responders')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Phân công người xử lý (BQL; người mở khi BQL vắng: cùng tòa, lý do bắt buộc)',
  })
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiOkResponse({ type: IncidentDetailDto })
  @ApiProblemResponses(400, 401, 403, 404, 409, 422)
  assign(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Body() body: AssignResponderDto,
    @Req() req: EmgRequest,
    @Headers('idempotency-key') key: string | undefined,
  ): Promise<IncidentDetailDto> {
    return this.incidents.assign(actor, id, body, info(req, key));
  }

  @RequireAction('incident.designate_confirmer')
  @Get('incidents/:id/confirmers')
  @ApiOperation({
    summary: 'BQL/Kỹ thuật chỉ định xác nhận phục hồi được: mã tài khoản và họ tên',
  })
  @ApiOkResponse({ type: ConfirmerListDto })
  @ApiProblemResponses(401, 403, 404, 409)
  confirmers(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Req() req: EmgRequest,
  ): Promise<ConfirmerListDto> {
    return this.incidents.confirmers(actor, id, info(req).requestId);
  }

  @RequireAction('incident.designate_confirmer')
  @Post('incidents/:id/recovery-confirmer')
  @HttpCode(200)
  @ApiOperation({ summary: 'BQL chỉ định người xác nhận phục hồi (có thể từ xa)' })
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiOkResponse({ type: IncidentDetailDto })
  @ApiProblemResponses(400, 401, 403, 404, 409, 422)
  designate(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Body() body: DesignateConfirmerDto,
    @Req() req: EmgRequest,
    @Headers('idempotency-key') key: string | undefined,
  ): Promise<IncidentDetailDto> {
    return this.incidents.designateConfirmer(actor, id, body, info(req, key));
  }

  @SessionOnly()
  @Post('incidents/:id/links')
  @HttpCode(200)
  @ApiOperation({ summary: 'Liên kết ticket/báo cáo cùng tòa vào hồ sơ' })
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiOkResponse({ type: IncidentDetailDto })
  @ApiProblemResponses(400, 401, 403, 404, 409)
  link(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Body() body: LinkTicketDto,
    @Req() req: EmgRequest,
    @Headers('idempotency-key') key: string | undefined,
  ): Promise<IncidentDetailDto> {
    return this.incidents.link(actor, id, body, info(req, key));
  }

  @RequireAction('incident.downgrade_request')
  @Post('incidents/:id/downgrade-request')
  @HttpCode(200)
  @ApiOperation({ summary: 'Đề nghị hạ mức thành ticket, kèm lý do' })
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiOkResponse({ type: IncidentDetailDto })
  @ApiProblemResponses(400, 401, 403, 404, 409)
  requestDowngrade(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Body() body: DowngradeRequestDto,
    @Req() req: EmgRequest,
    @Headers('idempotency-key') key: string | undefined,
  ): Promise<IncidentDetailDto> {
    return this.incidents.requestDowngrade(actor, id, body, info(req, key));
  }

  @RequireAction('incident.downgrade_decide')
  @Post('incidents/:id/downgrade')
  @HttpCode(200)
  @ApiOperation({
    summary: 'BQL quyết định hạ mức (chặn nếu cần xác nhận ngoài mà thiếu bằng chứng)',
  })
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiOkResponse({ type: IncidentDetailDto })
  @ApiProblemResponses(400, 401, 403, 404, 409)
  decideDowngrade(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Body() body: DowngradeDecisionDto,
    @Req() req: EmgRequest,
    @Headers('idempotency-key') key: string | undefined,
  ): Promise<IncidentDetailDto> {
    return this.incidents.decideDowngrade(actor, id, body, info(req, key));
  }

  @RequireAction('incident.report')
  @Post('incident-reports')
  @HttpCode(201)
  @ApiOperation({
    summary: 'Cư dân/nhân viên báo khẩn: tạo ticket khẩn và cảnh báo nhân viên, không mở hồ sơ',
  })
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiCreatedResponse({ type: TicketDto })
  @ApiProblemResponses(400, 401, 403, 404, 409, 422)
  report(
    @CurrentActor() actor: Actor,
    @Body() body: ReportIncidentDto,
    @Req() req: EmgRequest,
    @Headers('idempotency-key') key: string | undefined,
  ): Promise<TicketDto> {
    return this.tickets.create(actor, body, info(req, key), {
      action: 'incident.report',
      urgent: true,
    });
  }

  @SessionOnly()
  @Get('emergency-contact')
  @ApiOperation({ summary: 'Số điện thoại trực (cấu hình) và lưu ý kênh khẩn chính' })
  @ApiQuery({ name: 'building_id', required: false })
  @ApiOkResponse({ type: EmergencyContactDto })
  @ApiProblemResponses(400, 401)
  contact(@Query('building_id') buildingId?: string): Promise<EmergencyContactDto> {
    return this.incidents.emergencyContact(buildingId);
  }

  @SessionOnly()
  @Get('management-contacts')
  @ApiOperation({
    summary: 'Danh bạ Ban quản lý: số trực, điện thoại văn phòng, giờ làm việc (G10)',
  })
  @ApiQuery({ name: 'building_id', required: false })
  @ApiOkResponse({ type: ManagementContactsDto })
  @ApiProblemResponses(400, 401)
  contacts(@Query('building_id') buildingId?: string): Promise<ManagementContactsDto> {
    return this.incidents.managementContacts(buildingId);
  }
}
