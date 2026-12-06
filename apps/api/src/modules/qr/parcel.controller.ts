import { Body, Controller, Get, Headers, HttpCode, Param, Post, Query, Req } from '@nestjs/common';
import { ApiCreatedResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { type Actor, CurrentActor, SessionOnly } from '../../auth';
import { ApiProblemResponses } from '../../platform';
import {
  DeliverParcelDto,
  ListParcelsQuery,
  ParcelDto,
  ParcelListDto,
  RecordParcelDto,
} from './parcel.dto';
import { ParcelService } from './parcel.service';
import type { RequestInfo } from './qr.common';

interface ParcelRequest {
  id?: unknown;
  method: string;
  originalUrl: string;
}

const info = (req: ParcelRequest, idempotencyKey?: string): RequestInfo => ({
  method: req.method,
  url: req.originalUrl,
  requestId: req.id === undefined ? undefined : String(req.id),
  idempotencyKey,
});

/** G8: parcels at the lobby. Each route checks its action in the service. */
@ApiTags('qr')
@Controller()
export class ParcelController {
  constructor(private readonly parcels: ParcelService) {}

  @SessionOnly()
  @Get('parcels')
  @ApiOperation({
    summary: 'Bưu phẩm: của tòa (bảo vệ, Hành chính, BQL) hoặc của căn mình (cư dân, kèm mã nhận)',
  })
  @ApiOkResponse({ type: ParcelListDto })
  @ApiProblemResponses(400, 401, 403)
  list(
    @CurrentActor() actor: Actor,
    @Query() query: ListParcelsQuery,
    @Req() req: ParcelRequest,
  ): Promise<ParcelListDto> {
    return this.parcels.list(actor, query, info(req).requestId);
  }

  @SessionOnly()
  @Post('parcels')
  @HttpCode(201)
  @ApiOperation({
    summary: 'Bảo vệ/Hành chính ghi nhận bưu phẩm cho một căn; cư dân nhận thông báo kèm mã nhận',
  })
  @ApiCreatedResponse({ type: ParcelDto })
  @ApiProblemResponses(400, 401, 403, 404, 409)
  record(
    @CurrentActor() actor: Actor,
    @Body() body: RecordParcelDto,
    @Req() req: ParcelRequest,
  ): Promise<ParcelDto> {
    return this.parcels.record(actor, body, info(req));
  }

  @SessionOnly()
  @Post('parcels/:id/deliver')
  @HttpCode(200)
  @ApiOperation({ summary: 'Giao bưu phẩm theo mã nhận do cư dân đưa, ghi tên người nhận' })
  @ApiOkResponse({ type: ParcelDto })
  @ApiProblemResponses(400, 401, 403, 404, 409, 422)
  deliver(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Body() body: DeliverParcelDto,
    @Req() req: ParcelRequest,
    @Headers('idempotency-key') key: string | undefined,
  ): Promise<ParcelDto> {
    return this.parcels.deliver(actor, id, body, info(req, key));
  }
}
