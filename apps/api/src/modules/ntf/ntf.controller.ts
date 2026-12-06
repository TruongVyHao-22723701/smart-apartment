import { Body, Controller, Get, Headers, HttpCode, Param, Post, Query, Req } from '@nestjs/common';
import {
  ApiCreatedResponse,
  ApiHeader,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { type Actor, CurrentActor, RequireAction, SessionOnly } from '../../auth';
import { ApiProblemResponses } from '../../platform';
import { AlertService } from './alert.service';
import { AnnouncementService } from './announcement.service';
import { InboxService } from './inbox.service';
import { RESIDENCY_CREATE_ACTION, type RequestInfo } from './ntf.common';
import {
  AnnouncementDto,
  AnnouncementListDto,
  CorrectAnnouncementDto,
  CreateAnnouncementDto,
  CreateResidencyReviewDto,
  DeliveryListDto,
  ListAlertsQuery,
  ListAnnouncementsQuery,
  ListDeliveriesQuery,
  ListMyNotificationsQuery,
  NotificationListDto,
  PublishResultDto,
  ReadResultDto,
  RejectAnnouncementDto,
  ReadAllResultDto,
  ResidencyReviewDto,
  StaffAlertListDto,
  StaffAlertReadDto,
  UnreadCountDto,
  UserNotificationReadDto,
} from './ntf.dto';

interface NtfRequest {
  id?: unknown;
  method: string;
  originalUrl: string;
}

const info = (req: NtfRequest, idempotencyKey?: string): RequestInfo => ({
  method: req.method,
  url: req.originalUrl,
  requestId: req.id === undefined ? undefined : String(req.id),
  idempotencyKey,
});

/** api-contract §8.10 (FR-NTF-01…08). */
@ApiTags('ntf')
@Controller()
export class AnnouncementController {
  constructor(private readonly announcements: AnnouncementService) {}

  @RequireAction('announcement.write')
  @Post('announcements')
  @HttpCode(201)
  @ApiOperation({ summary: 'Soạn thông báo (phạm vi dự án/tòa/tầng/căn, đính kèm)' })
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiCreatedResponse({ type: AnnouncementDto })
  @ApiProblemResponses(400, 401, 403, 404, 409, 422)
  create(
    @CurrentActor() actor: Actor,
    @Body() body: CreateAnnouncementDto,
    @Req() req: NtfRequest,
    @Headers('idempotency-key') key: string | undefined,
  ): Promise<AnnouncementDto> {
    return this.announcements.create(actor, body, info(req, key));
  }

  /** Three actions share the route (HC, BQL, resident), so the service checks them (`@SessionOnly`). */
  @SessionOnly()
  @Get('announcements')
  @ApiOperation({ summary: 'Bảng tin, lịch sử và bản chờ duyệt, theo phạm vi người gọi' })
  @ApiOkResponse({ type: AnnouncementListDto })
  @ApiProblemResponses(400, 401, 403)
  list(
    @CurrentActor() actor: Actor,
    @Query() query: ListAnnouncementsQuery,
    @Req() req: NtfRequest,
  ): Promise<AnnouncementListDto> {
    return this.announcements.list(actor, query, info(req).requestId);
  }

  @RequireAction('announcement.approve')
  @Post('announcements/:id/approve')
  @HttpCode(200)
  @ApiOperation({ summary: 'BQL duyệt thông báo chung (người soạn không tự duyệt)' })
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiOkResponse({ type: AnnouncementDto })
  @ApiProblemResponses(401, 403, 404, 409)
  approve(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Req() req: NtfRequest,
    @Headers('idempotency-key') key: string | undefined,
  ): Promise<AnnouncementDto> {
    return this.announcements.approve(actor, id, info(req, key));
  }

  @RequireAction('announcement.approve')
  @Post('announcements/:id/reject')
  @HttpCode(200)
  @ApiOperation({
    summary: 'BQL từ chối thông báo chung (cần lý do); thông báo chuyển sang thu hồi',
  })
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiOkResponse({ type: AnnouncementDto })
  @ApiProblemResponses(400, 401, 403, 404, 409)
  reject(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Body() body: RejectAnnouncementDto,
    @Req() req: NtfRequest,
    @Headers('idempotency-key') key: string | undefined,
  ): Promise<AnnouncementDto> {
    return this.announcements.reject(actor, id, body.reason, info(req, key));
  }

  @RequireAction('announcement.publish')
  @Post('announcements/:id/publish')
  @HttpCode(200)
  @ApiOperation({ summary: 'Phát hành (khẩn không cần duyệt); chụp người nhận và sinh bản gửi' })
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiOkResponse({ type: PublishResultDto })
  @ApiProblemResponses(401, 403, 404, 409, 422)
  publish(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Req() req: NtfRequest,
    @Headers('idempotency-key') key: string | undefined,
  ): Promise<PublishResultDto> {
    return this.announcements.publish(actor, id, info(req, key));
  }

  @RequireAction('announcement.publish')
  @Post('announcements/:id/correct')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Thu hồi hoặc đính chính thông báo đã phát hành (gửi lại đúng người đã nhận)',
  })
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiOkResponse({ type: AnnouncementDto })
  @ApiProblemResponses(400, 401, 403, 404, 409)
  correct(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Body() body: CorrectAnnouncementDto,
    @Req() req: NtfRequest,
    @Headers('idempotency-key') key: string | undefined,
  ): Promise<AnnouncementDto> {
    return this.announcements.correct(actor, id, body, info(req, key));
  }

  @RequireAction('announcement.publish')
  @Post('announcements/:id/paper-posted')
  @HttpCode(200)
  @ApiOperation({ summary: 'Ghi nhận đã dán giấy tại sảnh' })
  @ApiOkResponse({ type: AnnouncementDto })
  @ApiProblemResponses(401, 403, 404, 409)
  paperPosted(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Req() req: NtfRequest,
  ): Promise<AnnouncementDto> {
    return this.announcements.paperPosted(actor, id, info(req));
  }

  @RequireAction('announcement.write')
  @Get('announcements/:id/deliveries')
  @ApiOperation({ summary: 'Trạng thái gửi, nhận, đọc từng người nhận' })
  @ApiOkResponse({ type: DeliveryListDto })
  @ApiProblemResponses(400, 401, 403, 404)
  deliveries(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Query() query: ListDeliveriesQuery,
    @Req() req: NtfRequest,
  ): Promise<DeliveryListDto> {
    return this.announcements.deliveriesOf(actor, id, query, info(req).requestId);
  }

  @RequireAction('announcement.read_own')
  @Post('announcements/:id/read')
  @HttpCode(200)
  @ApiOperation({ summary: 'Cư dân ghi nhận đã đọc thông báo gửi cho mình' })
  @ApiOkResponse({ type: ReadResultDto })
  @ApiProblemResponses(401, 403, 404)
  read(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Req() req: NtfRequest,
  ): Promise<ReadResultDto> {
    return this.announcements.markRead(actor, id, info(req));
  }
}

/** D-171: every signed-in account has its own notification list; rows are filtered by the session user. */
@ApiTags('ntf')
@Controller()
export class UserNotificationController {
  constructor(private readonly inbox: InboxService) {}

  @SessionOnly()
  @Get('me/notifications')
  @ApiOperation({
    summary: 'Thông báo của tôi: thông báo chung chưa đọc (đánh dấu đã nhận) và thông báo cá nhân',
  })
  @ApiOkResponse({ type: NotificationListDto })
  @ApiProblemResponses(400, 401)
  mine(
    @CurrentActor() actor: Actor,
    @Query() query: ListMyNotificationsQuery,
  ): Promise<NotificationListDto> {
    return this.inbox.mine(actor, query);
  }

  @SessionOnly()
  @Get('me/notifications/unread-count')
  @ApiOperation({ summary: 'Số thông báo chưa đọc cho biểu tượng chuông (không đổi trạng thái)' })
  @ApiOkResponse({ type: UnreadCountDto })
  @ApiProblemResponses(401)
  unread(@CurrentActor() actor: Actor): Promise<UnreadCountDto> {
    return this.inbox.unreadCount(actor);
  }

  @SessionOnly()
  @Post('me/notifications/read-all')
  @HttpCode(200)
  @ApiOperation({ summary: 'Đánh dấu đã đọc toàn bộ thông báo cá nhân của tôi' })
  @ApiOkResponse({ type: ReadAllResultDto })
  @ApiProblemResponses(401)
  readAll(@CurrentActor() actor: Actor): Promise<ReadAllResultDto> {
    return this.inbox.markAllRead(actor);
  }

  @SessionOnly()
  @Post('me/notifications/:id/read')
  @HttpCode(200)
  @ApiOperation({ summary: 'Đánh dấu đã đọc một thông báo cá nhân của tôi' })
  @ApiOkResponse({ type: UserNotificationReadDto })
  @ApiProblemResponses(401, 404)
  readOne(@CurrentActor() actor: Actor, @Param('id') id: string): Promise<UserNotificationReadDto> {
    return this.inbox.markRead(actor, id);
  }
}

/** Staff alerts (AF-011) and the residency review (FR-RES-08). */
@ApiTags('ntf')
@Controller()
export class AlertController {
  constructor(private readonly alerts: AlertService) {}

  @SessionOnly()
  @Get('me/alerts')
  @ApiOperation({ summary: 'Cảnh báo cho nhân viên của tôi (chỉ dòng của người gọi)' })
  @ApiOkResponse({ type: StaffAlertListDto })
  @ApiProblemResponses(400, 401)
  mine(@CurrentActor() actor: Actor, @Query() query: ListAlertsQuery): Promise<StaffAlertListDto> {
    return this.alerts.mine(actor, query);
  }

  @SessionOnly()
  @Post('me/alerts/:id/read')
  @HttpCode(200)
  @ApiOperation({ summary: 'Đánh dấu đã đọc cảnh báo của mình' })
  @ApiOkResponse({ type: StaffAlertReadDto })
  @ApiProblemResponses(401, 404)
  read(@CurrentActor() actor: Actor, @Param('id') id: string): Promise<StaffAlertReadDto> {
    return this.alerts.markRead(actor, id);
  }

  @RequireAction(RESIDENCY_CREATE_ACTION)
  @Post('residency-reviews')
  @HttpCode(201)
  @ApiOperation({ summary: 'Ghi hoàn thành rà soát danh sách cư dân của tòa (FR-RES-08)' })
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiCreatedResponse({ type: ResidencyReviewDto })
  @ApiProblemResponses(400, 401, 403, 404)
  review(
    @CurrentActor() actor: Actor,
    @Body() body: CreateResidencyReviewDto,
    @Req() req: NtfRequest,
  ): Promise<ResidencyReviewDto> {
    return this.alerts.completeReview(actor, body.building_id, info(req));
  }
}
