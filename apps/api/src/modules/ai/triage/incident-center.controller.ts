import { Body, Controller, Get, HttpCode, Param, Post, Query, Req } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { type Actor, CurrentActor, SessionOnly } from '../../../auth';
import { ApiProblemResponses } from '../../../platform';
import { AiExplanationDto } from '../assistant';
import { ClusterActionDto, DetachTicketBodyDto, IncidentBoardDto } from './incident-center.dto';
import { IncidentCenterService } from './incident-center.service';

interface AiRequest {
  id?: unknown;
}
const rid = (req: AiRequest) => (req.id === undefined ? undefined : String(req.id));

/** Flagship: incident coordination center. Authorization is inside the service (`ticket.read` / `ticket.triage`). */
@ApiTags('ai')
@Controller()
export class IncidentCenterController {
  constructor(private readonly service: IncidentCenterService) {}

  @Get('ai/incident-center/board')
  @SessionOnly()
  @ApiOperation({
    summary:
      'Bảng điều phối: phản ánh mở được gộp thành sự cố, xếp theo ưu tiên AI và nguy cơ trễ hạn',
  })
  @ApiQuery({ name: 'building_id', required: false })
  @ApiOkResponse({ type: IncidentBoardDto })
  @ApiProblemResponses(401, 403, 404)
  board(
    @CurrentActor() actor: Actor,
    @Query('building_id') buildingId: string | undefined,
    @Req() req: AiRequest,
  ): Promise<IncidentBoardDto> {
    return this.service.board(actor, buildingId || undefined, rid(req));
  }

  @Post('ai/incident-center/clusters/:id/detach')
  @HttpCode(200)
  @SessionOnly()
  @ApiOperation({ summary: 'Tách một phản ánh khỏi cụm (lần chạy sau không gộp lại)' })
  @ApiOkResponse({ type: ClusterActionDto })
  @ApiProblemResponses(400, 401, 403, 404)
  detach(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Body() body: DetachTicketBodyDto,
    @Req() req: AiRequest,
  ): Promise<ClusterActionDto> {
    return this.service.detach(actor, id, body.ticket_id, rid(req));
  }

  @Post('ai/incident-center/clusters/:id/resolve')
  @HttpCode(200)
  @SessionOnly()
  @ApiOperation({ summary: 'Đóng sự cố gộp: cụm rời bảng điều phối, các phản ánh vẫn xử lý riêng' })
  @ApiOkResponse({ type: ClusterActionDto })
  @ApiProblemResponses(401, 403, 404)
  resolve(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Req() req: AiRequest,
  ): Promise<ClusterActionDto> {
    return this.service.resolve(actor, id, rid(req));
  }

  @Get('ai/incident-center/clusters/:id/summary')
  @SessionOnly()
  @ApiOperation({
    summary:
      'Giải thích sự cố gộp bằng ngôn ngữ thường (gọi khi bấm nút; chỉ gửi số liệu tổng hợp cho LLM, lỗi thì dùng câu cục bộ)',
  })
  @ApiOkResponse({ type: AiExplanationDto })
  @ApiProblemResponses(401, 403, 404)
  summary(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Req() req: AiRequest,
  ): Promise<AiExplanationDto> {
    return this.service.clusterSummary(actor, id, rid(req));
  }
}
