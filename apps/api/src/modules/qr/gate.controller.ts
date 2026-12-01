import { Body, Controller, Get, Headers, HttpCode, Post, Query, Req } from '@nestjs/common';
import { ApiHeader, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { type Actor, CurrentActor, SessionOnly } from '../../auth';
import { ApiProblemResponses, RateLimit } from '../../platform';
import { GateScanService } from './gate-scan.service';
import { GateService } from './gate.service';
import type { RequestInfo } from './qr.common';
import {
  GateListDto,
  ListGatesQuery,
  ScanCheckDto,
  ScanCheckResultDto,
  ScanDecisionDto,
  ScanOutcomeDto,
} from './qr.dto';

interface GateRequest {
  id?: unknown;
  method: string;
  originalUrl: string;
  body?: unknown;
}

const requestId = (req: GateRequest) => (req.id === undefined ? undefined : String(req.id));
/** Per guard and gate: a guess at a pass code from one chốt cannot ride on another's allowance (L0B-3). */
const byGate = (req: { body?: unknown }): string | undefined => {
  const id = (req.body as { gate_id?: unknown } | undefined)?.gate_id;
  return typeof id === 'string' && /^\d{1,18}$/.test(id) ? BigInt(id).toString() : undefined;
};

/** Step 2 has its own bucket, so a full scan (check + decide) does not spend two hits of one allowance (review RV-01). */
const byGateDecide = (req: { body?: unknown }): string | undefined => {
  const id = byGate(req);
  return id === undefined ? undefined : `decide:${id}`;
};

/**
 * `GET /gates` (api-contract §8.9) and the guard scan (§9.2, FR-QR-07/08/09). D-130 / CR-008: a resident reads the
 * active gates of the building of their own unit; a guard (`gate.scan`) the active gates of their buildings.
 */
@ApiTags('qr')
@Controller()
export class GateController {
  constructor(
    private readonly gates: GateService,
    private readonly scans: GateScanService,
  ) {}

  @SessionOnly()
  @Get('gates')
  @ApiOperation({
    summary:
      'Cổng đang hoạt động: của tòa chứa căn (cư dân, ?unit_id=) hoặc của các tòa được phân công (bảo vệ)',
  })
  @ApiOkResponse({ type: GateListDto })
  @ApiProblemResponses(400, 401, 403, 404)
  list(
    @CurrentActor() actor: Actor,
    @Query() query: ListGatesQuery,
    @Req() req: GateRequest,
  ): Promise<GateListDto> {
    return this.gates.list(actor, query.unit_id, requestId(req));
  }

  @SessionOnly()
  @RateLimit('qr_scan', byGate)
  @Post('gate/scans/check')
  @HttpCode(200)
  @ApiOperation({
    summary:
      'Bước 1 của bảo vệ: kiểm tra mã, không tác dụng phụ (không giảm lượt, không ghi nhật ký)',
  })
  @ApiOkResponse({ type: ScanCheckResultDto })
  @ApiProblemResponses(400, 401, 403, 404, 409, 429)
  check(
    @CurrentActor() actor: Actor,
    @Body() body: ScanCheckDto,
    @Req() req: GateRequest,
  ): Promise<ScanCheckResultDto> {
    return this.scans.check(actor, body, requestId(req));
  }

  @SessionOnly()
  @RateLimit('qr_scan', byGateDecide)
  @Post('gate/scans')
  @HttpCode(200)
  @ApiOperation({
    summary:
      'Bước 2: quyết định cuối của bảo vệ (admit kiểm lại và giảm lượt nguyên tử; deny cần lý do; chiều ra chỉ ghi). Mỗi lần gọi đúng một dòng nhật ký',
  })
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiOkResponse({ type: ScanOutcomeDto })
  @ApiProblemResponses(400, 401, 403, 404, 409, 422, 429)
  decide(
    @CurrentActor() actor: Actor,
    @Body() body: ScanDecisionDto,
    @Req() req: GateRequest,
    @Headers('idempotency-key') key: string | undefined,
  ): Promise<ScanOutcomeDto> {
    const info: RequestInfo = {
      method: req.method,
      url: req.originalUrl,
      requestId: requestId(req),
      idempotencyKey: key,
    };
    return this.scans.decide(actor, body, info);
  }
}
