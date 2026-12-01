import { Body, Controller, Get, Headers, HttpCode, Post, Query, Req } from '@nestjs/common';
import { ApiHeader, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { type Actor, CurrentActor, SessionOnly } from '../../auth';
import { ApiProblemResponses } from '../../platform';
import {
  GateBackfillDto,
  GateBackfillOutcomeDto,
  ListScanLogsQuery,
  ScanLogListDto,
} from './gate-log.dto';
import { GateLogService } from './gate-log.service';
import { GateScanService } from './gate-scan.service';

interface LogRequest {
  id?: unknown;
  method: string;
  originalUrl: string;
}
const requestId = (req: LogRequest) => (req.id === undefined ? undefined : String(req.id));

/** Offline backfill and the gate log (api-contract §8.9, FR-QR-10/11). */
@ApiTags('qr')
@Controller()
export class GateLogController {
  constructor(
    private readonly scans: GateScanService,
    private readonly logs: GateLogService,
  ) {}

  @SessionOnly()
  @Post('gate/backfill')
  @HttpCode(200)
  @ApiOperation({
    summary:
      'Nhập bù một sự kiện lúc mất mạng: ghi một dòng nhật ký đánh dấu nhập bù, không trừ lượt',
  })
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiOkResponse({ type: GateBackfillOutcomeDto })
  @ApiProblemResponses(400, 401, 403, 404, 409, 422)
  backfill(
    @CurrentActor() actor: Actor,
    @Body() body: GateBackfillDto,
    @Req() req: LogRequest,
    @Headers('idempotency-key') key: string | undefined,
  ): Promise<GateBackfillOutcomeDto> {
    return this.scans.backfill(actor, body, {
      method: req.method,
      url: req.originalUrl,
      requestId: requestId(req),
      idempotencyKey: key,
    });
  }

  @SessionOnly()
  @Get('gate/scan-logs')
  @ApiOperation({
    summary:
      'Nhật ký ra vào của các tòa trong phạm vi; dữ liệu khách chỉ cho vai xem QR hoặc tại chốt',
  })
  @ApiOkResponse({ type: ScanLogListDto })
  @ApiProblemResponses(400, 401, 403, 422)
  list(
    @CurrentActor() actor: Actor,
    @Query() query: ListScanLogsQuery,
    @Req() req: LogRequest,
  ): Promise<ScanLogListDto> {
    return this.logs.list(actor, query, requestId(req));
  }
}
