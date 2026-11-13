import { Body, Controller, Get, Headers, HttpCode, Param, Post, Query, Req } from '@nestjs/common';
import {
  ApiCreatedResponse,
  ApiHeader,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { type Actor, CurrentActor, SessionOnly } from '../../auth';
import { ApiProblemResponses } from '../../platform';
import { AccessPassService } from './access-pass.service';
import type { RequestInfo } from './qr.common';
import {
  AccessPassDto,
  AccessPassListDto,
  CreateAccessPassDto,
  CreateAccessPassResultDto,
  ListAccessPassesQuery,
  RevokeAccessPassDto,
} from './qr.dto';

interface QrRequest {
  id?: unknown;
  method: string;
  originalUrl: string;
}

const info = (req: QrRequest, idempotencyKey?: string): RequestInfo => ({
  method: req.method,
  url: req.originalUrl,
  requestId: req.id === undefined ? undefined : String(req.id),
  idempotencyKey,
});

/**
 * api-contract §8.9, resident and BQL part (FR-QR-04, FR-QR-06). Every route is `SessionOnly` and checks its
 * action in the service against the stored object. No route opens a door or calls a device (D-010).
 */
@ApiTags('qr')
@Controller()
export class AccessPassController {
  constructor(private readonly passes: AccessPassService) {}

  @SessionOnly()
  @Get('access-passes')
  @ApiOperation({ summary: 'QR của căn (cư dân) hoặc của tòa (BQL, Hành chính)' })
  @ApiOkResponse({ type: AccessPassListDto })
  @ApiProblemResponses(400, 401, 403)
  list(
    @CurrentActor() actor: Actor,
    @Query() query: ListAccessPassesQuery,
    @Req() req: QrRequest,
  ): Promise<AccessPassListDto> {
    return this.passes.list(actor, query, info(req).requestId);
  }

  @SessionOnly()
  @Post('access-passes')
  @HttpCode(201)
  @ApiOperation({
    summary:
      'Tạo QR khách/shipper (giới hạn QR hiệu lực mỗi căn); mã chỉ trả lúc tạo (gửi lại cùng Idempotency-Key trong 24 giờ nhận lại đúng mã)',
  })
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiCreatedResponse({ type: CreateAccessPassResultDto })
  @ApiProblemResponses(400, 401, 403, 404, 409, 422)
  create(
    @CurrentActor() actor: Actor,
    @Body() body: CreateAccessPassDto,
    @Req() req: QrRequest,
    @Headers('idempotency-key') key: string | undefined,
  ): Promise<CreateAccessPassResultDto> {
    return this.passes.create(actor, body, info(req, key));
  }

  @SessionOnly()
  @Post('access-passes/:id/revoke')
  @HttpCode(200)
  @ApiOperation({ summary: 'Thu hồi QR, hiệu lực ngay (người tạo hoặc BQL; BQL phải ghi lý do)' })
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiOkResponse({ type: AccessPassDto })
  @ApiProblemResponses(400, 401, 403, 404, 422)
  revoke(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Body() body: RevokeAccessPassDto,
    @Req() req: QrRequest,
    @Headers('idempotency-key') key: string | undefined,
  ): Promise<AccessPassDto> {
    return this.passes.revoke(actor, id, body, info(req, key));
  }
}
