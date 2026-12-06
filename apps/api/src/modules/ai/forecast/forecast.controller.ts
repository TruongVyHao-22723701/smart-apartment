import { Body, Controller, Get, HttpCode, Post, Query, Req } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { type Actor, CurrentActor, SessionOnly } from '../../../auth';
import { ApiProblemResponses } from '../../../platform';
import { AiExplanationDto } from '../assistant';
import { WaterExplainBody, WaterForecastDto, WaterForecastQuery } from './forecast.dto';
import { WaterForecastService } from './forecast.service';

interface Req0 {
  id?: unknown;
}

/** STANDOUT-01 (nguồn cảnh báo nước của trung tâm điều phối sự cố): dự báo + điểm lệch nước theo tháng, chạy cục bộ, chỉ đọc. */
@ApiTags('ai-water-forecast')
@ApiProblemResponses(400, 401, 403, 404)
@Controller()
export class WaterForecastController {
  constructor(private readonly service: WaterForecastService) {}

  @Get('ai/water-forecast')
  @SessionOnly()
  @ApiOperation({
    summary: 'Dự báo tiêu thụ nước và mức lệch từng căn của một tòa (mô hình học, cạnh luật A3)',
  })
  @ApiOkResponse({ type: WaterForecastDto })
  get(@CurrentActor() actor: Actor, @Query() query: WaterForecastQuery, @Req() req: Req0) {
    return this.service.building(actor, query, req.id === undefined ? undefined : String(req.id));
  }

  @Post('ai/water-forecast/explain')
  @HttpCode(200)
  @SessionOnly()
  @ApiOperation({
    summary:
      'Giải thích một căn bị đánh dấu "cần kiểm tra" (gọi khi bấm nút; chỉ gửi số m³, z cho LLM, lỗi thì dùng lý do cục bộ)',
  })
  @ApiOkResponse({ type: AiExplanationDto })
  explain(@CurrentActor() actor: Actor, @Body() body: WaterExplainBody, @Req() req: Req0) {
    return this.service.explain(actor, body, req.id === undefined ? undefined : String(req.id));
  }
}
