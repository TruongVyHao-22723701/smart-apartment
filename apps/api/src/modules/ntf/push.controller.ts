import { Body, Controller, Get, HttpCode, Post, Req } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { type Actor, CurrentActor, SessionOnly } from '../../auth';
import { ApiProblemResponses } from '../../platform';
import type { RequestInfo } from './ntf.common';
import {
  CreatePushSubscriptionDto,
  PushConfigDto,
  PushEndpointDto,
  PushStateDto,
} from './push.dto';
import { PushService } from './push.service';

interface PushRequest {
  id?: unknown;
  method: string;
  originalUrl: string;
}

const info = (req: PushRequest): RequestInfo => ({
  method: req.method,
  url: req.originalUrl,
  requestId: req.id === undefined ? undefined : String(req.id),
});

/**
 * Web Push of the caller's own devices (D-135, FR-NTF-05). `@SessionOnly`: every route acts on the
 * caller's own rows; the service checks that they are a resident. The endpoint travels in the body so it
 * never lands in a URL log.
 */
@ApiTags('ntf')
@Controller()
export class PushController {
  constructor(private readonly push: PushService) {}

  @SessionOnly()
  @Get('me/push')
  @ApiOperation({ summary: 'Trạng thái thông báo đẩy và khóa công khai VAPID' })
  @ApiOkResponse({ type: PushConfigDto })
  @ApiProblemResponses(401)
  config(@CurrentActor() actor: Actor): Promise<PushConfigDto> {
    return this.push.config(actor);
  }

  @SessionOnly()
  @Post('me/push-subscriptions')
  @HttpCode(200)
  @ApiOperation({ summary: 'Bật thông báo đẩy cho thiết bị này (cư dân tự chọn)' })
  @ApiOkResponse({ type: PushStateDto })
  @ApiProblemResponses(400, 401, 403, 409)
  subscribe(
    @CurrentActor() actor: Actor,
    @Body() body: CreatePushSubscriptionDto,
    @Req() req: PushRequest,
  ): Promise<PushStateDto> {
    return this.push.subscribe(actor, body, info(req));
  }

  @SessionOnly()
  @Post('me/push-subscriptions/check')
  @HttpCode(200)
  @ApiOperation({ summary: 'Thiết bị này có đang bật thông báo đẩy cho tôi không' })
  @ApiOkResponse({ type: PushStateDto })
  @ApiProblemResponses(400, 401)
  check(@CurrentActor() actor: Actor, @Body() body: PushEndpointDto): Promise<PushStateDto> {
    return this.push.check(actor, body.endpoint);
  }

  @SessionOnly()
  @Post('me/push-subscriptions/remove')
  @HttpCode(200)
  @ApiOperation({ summary: 'Tắt thông báo đẩy trên thiết bị này' })
  @ApiOkResponse({ type: PushStateDto })
  @ApiProblemResponses(400, 401)
  remove(
    @CurrentActor() actor: Actor,
    @Body() body: PushEndpointDto,
    @Req() req: PushRequest,
  ): Promise<PushStateDto> {
    return this.push.unsubscribe(actor, body.endpoint, info(req));
  }
}
