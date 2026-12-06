import { Body, Controller, Get, Headers, HttpCode, Param, Post, Query, Req } from '@nestjs/common';
import {
  ApiCreatedResponse,
  ApiHeader,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { type Actor, CurrentActor, RequireAction, SessionOnly } from '../../../auth';
import { ApiProblemResponses } from '../../../platform';
import type { RequestInfo } from '../people/people.common';
import {
  CreateHouseholdRequestDto,
  HouseholdRequestDto,
  HouseholdRequestPageDto,
  HouseholdUnitListDto,
  ListHouseholdRequestsQuery,
  RejectHouseholdRequestDto,
} from './household.dto';
import { HouseholdService } from './household.service';

interface HouseholdHttpRequest {
  id?: unknown;
  method: string;
  originalUrl: string;
}

const info = (req: HouseholdHttpRequest, idempotencyKey?: string): RequestInfo => ({
  method: req.method,
  url: req.originalUrl,
  requestId: req.id === undefined ? undefined : String(req.id),
  idempotencyKey,
});

/** Household declaration by the owner, checked by customer care, decided by the BQL (D-171). */
@ApiTags('res')
@Controller()
export class HouseholdController {
  constructor(private readonly households: HouseholdService) {}

  @RequireAction('household_request.create')
  @Get('me/household-units')
  @ApiOperation({ summary: 'Căn tôi là chủ hộ (được khai báo hộ)' })
  @ApiOkResponse({ type: HouseholdUnitListDto })
  @ApiProblemResponses(401, 403)
  myUnits(@CurrentActor() actor: Actor): Promise<HouseholdUnitListDto> {
    return this.households.myUnits(actor);
  }

  /** `@SessionOnly()`: staff (`household_request.read`) or resident (`read_own`); the service checks. */
  @SessionOnly()
  @Get('household-requests')
  @ApiOperation({ summary: 'Hồ sơ khai báo cư trú hộ (theo quyền của người gọi)' })
  @ApiOkResponse({ type: HouseholdRequestPageDto })
  @ApiProblemResponses(400, 401, 403)
  list(
    @CurrentActor() actor: Actor,
    @Query() query: ListHouseholdRequestsQuery,
    @Req() req: HouseholdHttpRequest,
  ): Promise<HouseholdRequestPageDto> {
    return this.households.list(actor, query, info(req).requestId);
  }

  @SessionOnly()
  @Get('household-requests/:id')
  @ApiOperation({ summary: 'Một hồ sơ khai báo hộ (số CCCD luôn che)' })
  @ApiOkResponse({ type: HouseholdRequestDto })
  @ApiProblemResponses(401, 403, 404)
  get(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Req() req: HouseholdHttpRequest,
  ): Promise<HouseholdRequestDto> {
    return this.households.get(actor, id, info(req).requestId);
  }

  @RequireAction('household_request.create')
  @Post('household-requests')
  @HttpCode(201)
  @ApiOperation({ summary: 'Chủ hộ khai báo cư trú cả hộ (dữ liệu tổng hợp, D-022)' })
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiCreatedResponse({ type: HouseholdRequestDto })
  @ApiProblemResponses(400, 401, 403, 404, 409, 422)
  create(
    @CurrentActor() actor: Actor,
    @Body() body: CreateHouseholdRequestDto,
    @Req() req: HouseholdHttpRequest,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
  ): Promise<HouseholdRequestDto> {
    return this.households.create(actor, body, info(req, idempotencyKey));
  }

  @RequireAction('household_request.verify')
  @Post('household-requests/:id/verify')
  @HttpCode(200)
  @ApiOperation({ summary: 'CSKH xác nhận đã kiểm hồ sơ' })
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiOkResponse({ type: HouseholdRequestDto })
  @ApiProblemResponses(401, 403, 404, 409)
  verify(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Req() req: HouseholdHttpRequest,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
  ): Promise<HouseholdRequestDto> {
    return this.households.verify(actor, id, info(req, idempotencyKey));
  }

  @RequireAction('household_request.approve')
  @Post('household-requests/:id/approve')
  @HttpCode(200)
  @ApiOperation({ summary: 'BQL duyệt: tạo cá nhân và quan hệ cư trú hiệu lực' })
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiOkResponse({ type: HouseholdRequestDto })
  @ApiProblemResponses(401, 403, 404, 409)
  approve(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Req() req: HouseholdHttpRequest,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
  ): Promise<HouseholdRequestDto> {
    return this.households.approve(actor, id, info(req, idempotencyKey));
  }

  @RequireAction('household_request.reject')
  @Post('household-requests/:id/reject')
  @HttpCode(200)
  @ApiOperation({ summary: 'Trả lại (CSKH) hoặc từ chối (BQL) kèm lý do' })
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiOkResponse({ type: HouseholdRequestDto })
  @ApiProblemResponses(400, 401, 403, 404, 409, 422)
  reject(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Body() body: RejectHouseholdRequestDto,
    @Req() req: HouseholdHttpRequest,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
  ): Promise<HouseholdRequestDto> {
    return this.households.reject(actor, id, body.reason, info(req, idempotencyKey));
  }
}
