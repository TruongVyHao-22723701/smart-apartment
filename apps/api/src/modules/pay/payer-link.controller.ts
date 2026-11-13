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
import type { RequestInfo } from './pay.common';
import {
  CreatePayerLinkDto,
  ListPayerLinksQuery,
  PayerLinkDto,
  PayerLinkListDto,
  VerifyPayerLinkDto,
} from './payer-link.dto';
import { PayerLinkService } from './payer-link.service';

interface PayRequest {
  id?: unknown;
  method: string;
  originalUrl: string;
}

const info = (req: PayRequest, idempotencyKey?: string): RequestInfo => ({
  method: req.method,
  url: req.originalUrl,
  requestId: req.id === undefined ? undefined : String(req.id),
  idempotencyKey,
});

/**
 * api-contract §8.6 (FR-RES-16, FR-AUTH-04). Each route checks its action on the loaded object (the building of
 * the receipt), so the routes only require a session.
 */
@ApiTags('pay')
@Controller()
export class PayerLinkController {
  constructor(private readonly links: PayerLinkService) {}

  @SessionOnly()
  @Post('payments/:id/payer-links')
  @HttpCode(201)
  @ApiOperation({ summary: 'Đề nghị liên kết giao dịch ↔ người nộp kèm chứng từ (KT/TQ)' })
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiCreatedResponse({ type: PayerLinkDto })
  @ApiProblemResponses(400, 401, 403, 404, 409, 422)
  request(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Body() body: CreatePayerLinkDto,
    @Req() req: PayRequest,
    @Headers('idempotency-key') key: string | undefined,
  ): Promise<PayerLinkDto> {
    return this.links.request(actor, id, body, info(req, key));
  }

  @SessionOnly()
  @Get('payer-links')
  @ApiOperation({
    summary: 'Danh sách đề nghị liên kết người nộp (người đề nghị: của mình; BQL: cùng tòa)',
  })
  @ApiOkResponse({ type: PayerLinkListDto })
  @ApiProblemResponses(400, 401, 403)
  list(
    @CurrentActor() actor: Actor,
    @Query() query: ListPayerLinksQuery,
    @Req() req: PayRequest,
  ): Promise<PayerLinkListDto> {
    return this.links.list(actor, query, info(req).requestId);
  }

  @SessionOnly()
  @Get('payer-links/:id')
  @ApiOperation({ summary: 'Chi tiết một đề nghị liên kết người nộp (cùng giới hạn)' })
  @ApiOkResponse({ type: PayerLinkDto })
  @ApiProblemResponses(401, 403, 404)
  get(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Req() req: PayRequest,
  ): Promise<PayerLinkDto> {
    return this.links.get(actor, id, info(req).requestId);
  }

  @SessionOnly()
  @Post('payer-links/:id/verify')
  @HttpCode(200)
  @ApiOperation({
    summary: 'BQL xác minh hoặc từ chối liên kết người nộp; người đề nghị ≠ người xác minh',
  })
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiOkResponse({ type: PayerLinkDto })
  @ApiProblemResponses(400, 401, 403, 404, 409, 422)
  verify(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Body() body: VerifyPayerLinkDto,
    @Req() req: PayRequest,
    @Headers('idempotency-key') key: string | undefined,
  ): Promise<PayerLinkDto> {
    return this.links.verify(actor, id, body, info(req, key));
  }
}
