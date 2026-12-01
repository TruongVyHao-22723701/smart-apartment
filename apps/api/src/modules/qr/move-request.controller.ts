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
import { MoveRequestService } from './move-request.service';
import type { RequestInfo } from './qr.common';
import {
  ApproveMoveRequestDto,
  CreateMoveRequestDto,
  ListMoveRequestsQuery,
  MoveRequestDto,
  MoveRequestListDto,
  RejectMoveRequestDto,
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

/** api-contract §8.9, move/construction part (FR-QR-05). Each route checks its action in the service. */
@ApiTags('qr')
@Controller()
export class MoveRequestController {
  constructor(private readonly moves: MoveRequestService) {}

  @SessionOnly()
  @Get('move-requests')
  @ApiOperation({
    summary:
      'Yêu cầu chuyển đồ/thi công: của căn (cư dân), của tòa (Hành chính, BQL) hoặc đã duyệt hôm nay (bảo vệ)',
  })
  @ApiOkResponse({ type: MoveRequestListDto })
  @ApiProblemResponses(400, 401, 403)
  list(
    @CurrentActor() actor: Actor,
    @Query() query: ListMoveRequestsQuery,
    @Req() req: QrRequest,
  ): Promise<MoveRequestListDto> {
    return this.moves.list(actor, query, info(req).requestId);
  }

  @SessionOnly()
  @Post('move-requests')
  @HttpCode(201)
  @ApiOperation({ summary: 'Cư dân gửi yêu cầu chuyển đồ/thi công (chờ duyệt, chưa có QR)' })
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiCreatedResponse({ type: MoveRequestDto })
  @ApiProblemResponses(400, 401, 403, 404, 409, 422)
  create(
    @CurrentActor() actor: Actor,
    @Body() body: CreateMoveRequestDto,
    @Req() req: QrRequest,
    @Headers('idempotency-key') key: string | undefined,
  ): Promise<MoveRequestDto> {
    return this.moves.create(actor, body, info(req, key));
  }

  @SessionOnly()
  @Post('move-requests/:id/approve')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Hành chính/BQL duyệt: cấp QR theo ngày, ca và cổng trong cùng giao dịch',
  })
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiOkResponse({ type: MoveRequestDto })
  @ApiProblemResponses(400, 401, 403, 404, 409, 422)
  approve(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Body() body: ApproveMoveRequestDto,
    @Req() req: QrRequest,
    @Headers('idempotency-key') key: string | undefined,
  ): Promise<MoveRequestDto> {
    return this.moves.approve(actor, id, body, info(req, key));
  }

  @SessionOnly()
  @Post('move-requests/:id/reject')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Hành chính/BQL từ chối yêu cầu đang chờ (bắt buộc lý do, không cấp QR)',
  })
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiOkResponse({ type: MoveRequestDto })
  @ApiProblemResponses(400, 401, 403, 404, 409)
  reject(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Body() body: RejectMoveRequestDto,
    @Req() req: QrRequest,
    @Headers('idempotency-key') key: string | undefined,
  ): Promise<MoveRequestDto> {
    return this.moves.reject(actor, id, body, info(req, key));
  }
}
