import { Controller, Get, Headers, HttpCode, Param, Post, Query, Req } from '@nestjs/common';
import { ApiHeader, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { type Actor, CurrentActor, SessionOnly } from '../../auth';
import { ApiProblemResponses } from '../../platform';
import {
  AnalyticsQuery,
  AnomaliesDto,
  AnomaliesQuery,
  BuildingSeriesDto,
  FlagTicketDto,
  HeatmapDto,
  HeatmapQuery,
  MyUsageDto,
  MyUsageQuery,
  OverviewDto,
  SeriesQuery,
  UnitDetailDto,
  UnitQuery,
} from './analytics.dto';
import { AnalyticsService } from './analytics.service';
import { UsageService } from './usage.service';

interface Req1 {
  id?: unknown;
  method: string;
  originalUrl: string;
}
const rid = (req: Req1) => (req.id === undefined ? undefined : String(req.id));
const ID = /^\d{1,18}$/;
const id = (v: string) => (ID.test(v) ? v : '0');

/**
 * Operating analytics for the BQL (spec docs/plan/kpi-dashboard-spec-0712.md §7): electricity/water compared with the
 * previous period, last year and similar units, plus the A3 flags. Read only; data is simulated (D-186).
 * Authorization in the service: `anomaly_flag.read` and its building scope, no new grant.
 */
@ApiTags('analytics')
@ApiProblemResponses(400, 401, 403, 404, 422)
@Controller()
export class AnalyticsController {
  constructor(
    private readonly service: AnalyticsService,
    private readonly usage: UsageService,
  ) {}

  @Get('analytics/overview')
  @SessionOnly()
  @ApiOperation({ summary: 'Thẻ KPI tổng quan của tòa/kỳ (chỉ kỳ đã khóa chỉ số)' })
  @ApiOkResponse({ type: OverviewDto })
  overview(@CurrentActor() actor: Actor, @Query() q: AnalyticsQuery, @Req() req: Req1) {
    return this.service.overview(actor, q, rid(req));
  }

  @Get('analytics/building-series')
  @SessionOnly()
  @ApiOperation({
    summary: 'Chuỗi tổng tòa tối đa 24 kỳ kèm cùng kỳ năm trước, trung bình 6 kỳ và dự báo kỳ tới',
  })
  @ApiOkResponse({ type: BuildingSeriesDto })
  series(@CurrentActor() actor: Actor, @Query() q: SeriesQuery, @Req() req: Req1) {
    return this.service.buildingSeries(actor, q, rid(req));
  }

  @Get('analytics/heatmap')
  @SessionOnly()
  @ApiOperation({
    summary: 'Bản đồ nhiệt các căn: U4 (so trung bình 6 kỳ) hoặc U5 (so căn tương tự)',
  })
  @ApiOkResponse({ type: HeatmapDto })
  heatmap(@CurrentActor() actor: Actor, @Query() q: HeatmapQuery, @Req() req: Req1) {
    return this.service.heatmap(actor, q, rid(req));
  }

  @Get('analytics/units/:unit_id')
  @SessionOnly()
  @ApiOperation({ summary: 'Chi tiết một căn: hồ sơ, chuỗi, U2…U6, cờ và gợi ý' })
  @ApiOkResponse({ type: UnitDetailDto })
  unit(
    @CurrentActor() actor: Actor,
    @Param('unit_id') unitId: string,
    @Query() q: UnitQuery,
    @Req() req: Req1,
  ) {
    return this.service.unitDetail(actor, id(unitId), q, rid(req));
  }

  @Get('analytics/anomalies')
  @SessionOnly()
  @ApiOperation({
    summary: 'Cờ A3 thật kèm gợi ý (căn trống dùng nước, lệch nhóm tương tự, dự báo)',
  })
  @ApiOkResponse({ type: AnomaliesDto })
  anomalies(@CurrentActor() actor: Actor, @Query() q: AnomaliesQuery, @Req() req: Req1) {
    return this.service.anomalies(actor, q, rid(req));
  }

  @Post('analytics/anomalies/:flag_id/ticket')
  @HttpCode(200)
  @SessionOnly()
  @ApiOperation({ summary: 'Tạo phiếu kiểm tra từ một cờ mở; cờ đã có phiếu thì trả phiếu cũ' })
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiOkResponse({ type: FlagTicketDto })
  @ApiProblemResponses(409)
  ticket(
    @CurrentActor() actor: Actor,
    @Param('flag_id') flagId: string,
    @Req() req: Req1,
    @Headers('idempotency-key') key: string | undefined,
  ) {
    return this.service.createTicket(actor, id(flagId), {
      method: req.method,
      url: req.originalUrl,
      requestId: rid(req),
      idempotencyKey: key,
    });
  }

  @Get('me/usage')
  @SessionOnly()
  @ApiOperation({
    summary: 'Điện nước của căn tôi: so kỳ trước, cùng kỳ, nhóm tương tự và phí kỳ này',
  })
  @ApiOkResponse({ type: MyUsageDto })
  mine(@CurrentActor() actor: Actor, @Query() q: MyUsageQuery, @Req() req: Req1) {
    return this.usage.mine(actor, q, rid(req));
  }
}
