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
} from '@nestjs/common';
import {
  ApiCreatedResponse,
  ApiHeader,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { type Actor, CurrentActor, RequireAction, SessionOnly } from '../../../auth';
import { ApiProblemResponses } from '../../../platform';
import {
  BuildingListDto,
  CreateUnitDto,
  ListUnitsQuery,
  UnitDto,
  UnitListDto,
  UpdateUnitDto,
} from './space.dto';
import { type RequestInfo, SpaceService } from './space.service';

interface SpaceRequest {
  id?: unknown;
  method: string;
  originalUrl: string;
}

const info = (req: SpaceRequest, idempotencyKey?: string): RequestInfo => ({
  method: req.method,
  url: req.originalUrl,
  requestId: req.id === undefined ? undefined : String(req.id),
  idempotencyKey,
});

/** api-contract §8.2, space part (FR-RES-01). No route writes a project or a building (AF-026). */
@ApiTags('res')
@Controller()
export class SpaceController {
  constructor(private readonly space: SpaceService) {}

  @RequireAction('unit.read')
  @Get('buildings')
  @ApiOperation({ summary: 'Dự án và tòa trong phạm vi người gọi' })
  @ApiOkResponse({ type: BuildingListDto })
  @ApiProblemResponses(401, 403)
  async buildings(@CurrentActor() actor: Actor): Promise<BuildingListDto> {
    return { items: await this.space.listBuildings(actor) };
  }

  /**
   * `@SessionOnly()` because the route serves two actions (`unit.read` for staff, `unit.read_own`
   * for residents) and a route declares one; the service checks both and answers 403 to a caller
   * who holds neither.
   */
  @SessionOnly()
  @Get('units')
  @ApiOperation({ summary: 'Danh sách căn (lọc tòa, tầng), theo phạm vi người gọi' })
  @ApiOkResponse({ type: UnitListDto })
  @ApiProblemResponses(400, 401, 403)
  units(
    @CurrentActor() actor: Actor,
    @Query() query: ListUnitsQuery,
    @Req() req: SpaceRequest,
  ): Promise<UnitListDto> {
    return this.space.listUnits(actor, query, info(req).requestId);
  }

  @RequireAction('unit.write')
  @Post('units')
  @HttpCode(201)
  @ApiOperation({ summary: 'Tạo căn (diện tích, loại diện tích có thể để trống)' })
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiCreatedResponse({ type: UnitDto })
  @ApiProblemResponses(400, 401, 403, 404, 409, 422)
  create(
    @CurrentActor() actor: Actor,
    @Body() body: CreateUnitDto,
    @Req() req: SpaceRequest,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
  ): Promise<UnitDto> {
    return this.space.createUnit(actor, body, info(req, idempotencyKey));
  }

  @RequireAction('unit.write')
  @Patch('units/:id')
  @ApiOperation({ summary: 'Cập nhật căn (không đổi tòa)' })
  @ApiOkResponse({ type: UnitDto })
  @ApiProblemResponses(400, 401, 403, 404, 409)
  update(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Body() body: UpdateUnitDto,
    @Req() req: SpaceRequest,
  ): Promise<UnitDto> {
    return this.space.updateUnit(actor, id, body, info(req));
  }
}
