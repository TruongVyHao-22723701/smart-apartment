import { Body, Controller, Headers, HttpCode, Param, Post, Req } from '@nestjs/common';
import {
  ApiCreatedResponse,
  ApiHeader,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { type Actor, CurrentActor, SessionOnly } from '../../auth';
import { ApiProblemResponses } from '../../platform';
import { AssetManualScanDto, AssetQrDto, AssetScanDto, AssetScanResultDto } from './asset-qr.dto';
import { AssetQrService } from './asset-qr.service';
import type { RequestInfo } from './mnt.common';

interface MntRequest {
  id?: unknown;
  method: string;
  originalUrl: string;
}

const info = (req: MntRequest, idempotencyKey?: string): RequestInfo => ({
  method: req.method,
  url: req.originalUrl,
  requestId: req.id === undefined ? undefined : String(req.id),
  idempotencyKey,
});

/** api-contract §8.9, equipment part (FR-QR-01…03). The service checks the action against the object. */
@ApiTags('mnt')
@Controller()
export class AssetQrController {
  constructor(private readonly qr: AssetQrService) {}

  @SessionOnly()
  @Post('assets/:id/qr')
  @HttpCode(201)
  @ApiOperation({ summary: 'Sinh hoặc thay QR thiết bị; mã cũ mất hiệu lực (FR-QR-01)' })
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiCreatedResponse({ type: AssetQrDto })
  @ApiProblemResponses(400, 401, 403, 404, 409, 422)
  issue(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Req() req: MntRequest,
    @Headers('idempotency-key') key: string | undefined,
  ): Promise<AssetQrDto> {
    return this.qr.issue(actor, id, info(req, key));
  }

  @SessionOnly()
  @Post('asset-scans')
  @HttpCode(200)
  @ApiOperation({ summary: 'Quét QR thiết bị: đúng người, đúng thiết bị, đúng ca (FR-QR-02)' })
  @ApiOkResponse({ type: AssetScanResultDto })
  @ApiProblemResponses(400, 401, 403)
  scan(
    @CurrentActor() actor: Actor,
    @Body() body: AssetScanDto,
    @Req() req: MntRequest,
  ): Promise<AssetScanResultDto> {
    return this.qr.scan(actor, body, info(req));
  }

  @SessionOnly()
  @Post('asset-scans/manual')
  @HttpCode(200)
  @ApiOperation({ summary: 'QR hỏng: nhập mã thiết bị và ảnh, chờ BQL xác nhận (FR-QR-03)' })
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiOkResponse({ type: AssetScanResultDto })
  @ApiProblemResponses(400, 401, 403, 404, 409, 422)
  manual(
    @CurrentActor() actor: Actor,
    @Body() body: AssetManualScanDto,
    @Req() req: MntRequest,
    @Headers('idempotency-key') key: string | undefined,
  ): Promise<AssetScanResultDto> {
    return this.qr.manual(actor, body, info(req, key));
  }
}
