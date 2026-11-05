import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import {
  ApiCreatedResponse,
  ApiExtraModels,
  ApiHeader,
  ApiOkResponse,
  ApiOperation,
  ApiResponse,
  ApiTags,
  getSchemaPath,
} from '@nestjs/swagger';
import type { Response } from 'express';
import { type Actor, CurrentActor, RequireAction, SessionOnly } from '../../../auth';
import { ApiProblemResponses } from '../../../platform';
import { CardService } from './card.service';
import type { RequestInfo } from './vehicle.common';
import {
  CardDto,
  CardRequestDto,
  CreateCardDto,
  CreateVehicleDto,
  EndVehicleDto,
  ListVehiclesQuery,
  UpdateCardDto,
  VehicleCountsDto,
  VehicleCountsQuery,
  VehicleDto,
  VehicleListDto,
} from './vehicle.dto';
import { VehicleService } from './vehicle.service';

interface VehicleRequest {
  id?: unknown;
  method: string;
  originalUrl: string;
}

const info = (req: VehicleRequest, idempotencyKey?: string): RequestInfo => ({
  method: req.method,
  url: req.originalUrl,
  requestId: req.id === undefined ? undefined : String(req.id),
  idempotencyKey,
});

/** api-contract §8.2, vehicle and card part (FR-RES-11…15). */
@ApiTags('res')
@ApiExtraModels(CardDto, CardRequestDto)
@Controller()
export class VehicleController {
  constructor(
    private readonly vehicles: VehicleService,
    private readonly cards: CardService,
  ) {}

  /** `@SessionOnly()`: serves `vehicle.read` (staff), `vehicle.read_own` (resident) and `vehicle.lookup` (guard). */
  @SessionOnly()
  @Get('vehicles')
  @ApiOperation({
    summary: 'Danh sách xe theo phạm vi người gọi (Bảo vệ: trường tối thiểu, chỉ đọc)',
  })
  @ApiOkResponse({ type: VehicleListDto })
  @ApiProblemResponses(400, 401, 403)
  list(
    @CurrentActor() actor: Actor,
    @Query() query: ListVehiclesQuery,
    @Req() req: VehicleRequest,
  ): Promise<VehicleListDto> {
    return this.vehicles.list(actor, query, info(req).requestId);
  }

  @RequireAction('vehicle.register')
  @Post('vehicles')
  @HttpCode(201)
  @ApiOperation({ summary: 'Đăng ký xe (Chờ duyệt; cảnh báo trùng biển và vượt giới hạn)' })
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiCreatedResponse({ type: VehicleDto })
  @ApiProblemResponses(400, 401, 403, 404, 422)
  register(
    @CurrentActor() actor: Actor,
    @Body() body: CreateVehicleDto,
    @Req() req: VehicleRequest,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
  ): Promise<VehicleDto> {
    return this.vehicles.register(actor, body, info(req, idempotencyKey));
  }

  @RequireAction('vehicle.approve')
  @Post('vehicles/:id/approve')
  @HttpCode(200)
  @ApiOperation({ summary: 'Duyệt đăng ký xe (người lập khác người duyệt)' })
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiOkResponse({ type: VehicleDto })
  @ApiProblemResponses(401, 403, 404, 409)
  approve(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Req() req: VehicleRequest,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
  ): Promise<VehicleDto> {
    return this.vehicles.approve(actor, id, info(req, idempotencyKey));
  }

  @RequireAction('vehicle.approve')
  @Post('vehicles/:id/end')
  @HttpCode(200)
  @ApiOperation({ summary: 'Ngừng xe đang hiệu lực, hoặc từ chối xe chờ duyệt (bắt buộc lý do)' })
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiOkResponse({ type: VehicleDto })
  @ApiProblemResponses(400, 401, 403, 404, 409, 422)
  end(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Body() body: EndVehicleDto,
    @Req() req: VehicleRequest,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
  ): Promise<VehicleDto> {
    return this.vehicles.end(actor, id, body, info(req, idempotencyKey));
  }

  @RequireAction('vehicle.read')
  @Get('units/:id/vehicle-counts')
  @ApiOperation({ summary: 'Số xe theo loại tại ngày chốt kỳ (FR-RES-13)' })
  @ApiOkResponse({ type: VehicleCountsDto })
  @ApiProblemResponses(400, 401, 403, 404)
  counts(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Query() query: VehicleCountsQuery,
    @Req() req: VehicleRequest,
  ): Promise<VehicleCountsDto> {
    return this.vehicles.countsFor(actor, id, query.cutoff, info(req).requestId);
  }

  /** `@SessionOnly()`: staff issue (`card.issue`), a resident only asks (`card.request`); the service tells them apart. */
  @SessionOnly()
  @Post('cards')
  @ApiOperation({
    summary: 'Cấp thẻ (Hành chính/BQL: 201) hoặc cư dân yêu cầu thẻ (202, chỉ ghi audit)',
  })
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiCreatedResponse({ type: CardDto })
  @ApiResponse({ status: 202, schema: { $ref: getSchemaPath(CardRequestDto) } })
  @ApiProblemResponses(400, 401, 403, 404, 409, 422)
  async createCard(
    @CurrentActor() actor: Actor,
    @Body() body: CreateCardDto,
    @Req() req: VehicleRequest,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ): Promise<CardDto | CardRequestDto> {
    const out = await this.cards.create(actor, body, info(req, idempotencyKey));
    res.status('status' in out && out.status === 'requested' ? 202 : 201);
    return out;
  }

  @RequireAction('card.issue')
  @Patch('cards/:id')
  @ApiOperation({ summary: 'Khóa, báo mất hoặc cấp lại thẻ (bản ghi mới liên kết thẻ cũ)' })
  @ApiOkResponse({ type: CardDto })
  @ApiProblemResponses(400, 401, 403, 404, 409)
  updateCard(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Body() body: UpdateCardDto,
    @Req() req: VehicleRequest,
  ): Promise<CardDto> {
    return this.cards.update(actor, id, body, info(req));
  }
}
